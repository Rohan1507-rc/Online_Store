import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDb = path.join(os.tmpdir(), `sss-test-${Date.now()}.db`);
process.env.SSS_DB_PATH = tmpDb;

const { createApp } = await import('./index.js');

const app = createApp();
const server = app.listen(0);
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

async function api(route, { method = 'GET', token = '', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {
    json = text;
  }
  return { status: res.status, data: json };
}

async function login(email) {
  const r = await api('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'Sudhir@123' },
  });
  assert.equal(r.status, 200, `Login failed for ${email}`);
  return r.data.token;
}

try {
  console.log('1. Testing authentication for all 6 roles...');
  const custToken = await login('customer@sudhirshop.in');
  const viewerToken = await login('viewer@sudhirshop.in');
  const invToken = await login('inventory@sudhirshop.in');
  const priceToken = await login('pricing@sudhirshop.in');
  const supportToken = await login('support@sudhirshop.in');
  const adminToken = await login('admin@sudhirshop.in');

  console.log('2. Verifying RBAC blocks unauthorized roles...');
  // Order Viewer cannot cancel orders, update delivery, edit stock, or edit prices
  const viewerOrders = await api('/api/orders', { token: viewerToken });
  assert.equal(viewerOrders.status, 200);
  assert.ok(viewerOrders.data.orders.length >= 4);
  const firstOrderNum = viewerOrders.data.orders[0].orderNumber;

  const viewerCancel = await api(`/api/orders/${firstOrderNum}/cancel`, {
    method: 'POST',
    token: viewerToken,
    body: { reason: 'Attempt' },
  });
  assert.equal(viewerCancel.status, 403);

  const viewerDelivery = await api(`/api/orders/${firstOrderNum}/delivery`, {
    method: 'PATCH',
    token: viewerToken,
    body: { status: 'delivered' },
  });
  assert.equal(viewerDelivery.status, 403);

  const viewerStock = await api('/api/inventory/products', { token: viewerToken });
  assert.equal(viewerStock.status, 403);

  const custAdmin = await api('/api/admin/analytics', { token: custToken });
  assert.equal(custAdmin.status, 403);

  console.log('3. Testing Price Change Rule (Cooking Oil ₹150 -> ₹160)...');
  const prodsRes = await api('/api/products');
  const oil = prodsRes.data.products.find((p) => p.name.includes('Sunflower Oil'));
  assert.equal(oil.sellingPrice, 150);

  // Price manager updates Cooking Oil from ₹150 to ₹160 while it's in Ananya's cart!
  const priceUpd = await api(`/api/pricing/products/${oil.id}`, {
    method: 'PATCH',
    token: priceToken,
    body: { sellingPrice: 160, mrp: 165, changeReason: 'Edible oil market rate increase' },
  });
  assert.equal(priceUpd.status, 200);
  assert.equal(priceUpd.data.product.sellingPrice, 160);

  // Customer cart detects price change!
  const cartBeforeConfirm = await api('/api/cart', { token: custToken });
  assert.equal(cartBeforeConfirm.data.hasPriceChanges, true);
  assert.equal(cartBeforeConfirm.data.priceChanges[0].oldPrice, 150);
  assert.equal(cartBeforeConfirm.data.priceChanges[0].newPrice, 160);

  // Attempting checkout without confirming MUST return 409 PRICE_CHANGED
  const blockedCheckout = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: { paymentMethod: 'UPI' },
  });
  assert.equal(blockedCheckout.status, 409);
  assert.equal(blockedCheckout.data.code, 'PRICE_CHANGED');

  // Confirm new prices and checkout succeeds with unique SSS-YYYYMMDD-XXXX ID
  const confirmedCart = await api('/api/cart/confirm-prices', { method: 'POST', token: custToken });
  assert.equal(confirmedCart.data.hasPriceChanges, false);

  const placed = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: { paymentMethod: 'UPI' },
  });
  assert.equal(placed.status, 201);
  assert.match(placed.data.order.orderNumber, /^SSS-\d{8}-\d{4}$/);

  console.log('4. Testing Stock Deduction & Expired Product Block...');
  const oilAfterOrder = (await api(`/api/products/${oil.id}`)).data.product;
  assert.equal(oilAfterOrder.stockQty, oil.stockQty - 1);

  // Inventory manager creates an expired product and customer tries to add to cart
  const expiredProd = await api('/api/inventory/products', {
    method: 'POST',
    token: invToken,
    body: {
      sku: 'SSS-EXP-999',
      name: 'Expired Test Yogurt',
      categoryId: 1,
      packSize: '200 g',
      mrp: 50,
      sellingPrice: 40,
      stockQty: 10,
      expiryDate: '2024-01-01',
    },
  });
  assert.equal(expiredProd.status, 201);
  const addExpired = await api('/api/cart', {
    method: 'POST',
    token: custToken,
    body: { productId: expiredProd.data.product.id, quantity: 1 },
  });
  assert.equal(addExpired.status, 400);

  console.log('5. Testing 3-Stage Customer Support Return Process...');
  const orderNum = placed.data.order.orderNumber;
  const orderItemId = placed.data.order.items[0].id;
  // Deliver order first
  await api(`/api/orders/${orderNum}/delivery`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'delivered', note: 'Delivered for return test' },
  });

  const retCreate = await api('/api/returns', {
    method: 'POST',
    token: custToken,
    body: {
      orderNumber: orderNum,
      orderItemId,
      issueType: 'damaged_product',
      description: 'Leaking pouch noticed at delivery.',
    },
  });
  assert.equal(retCreate.status, 201);
  const retNum = retCreate.data.returnRequest.requestNumber;
  assert.equal(retCreate.data.returnRequest.stage, 1);

  // Stage 1: Support verifies & approves
  const s1 = await api(`/api/returns/${retNum}/stage1`, {
    method: 'POST',
    token: supportToken,
    body: { decision: 'approved', reason: 'Verified leakage photo' },
  });
  assert.equal(s1.status, 200);
  assert.equal(s1.data.returnRequest.stage, 2);

  // Stage 2: Customer confirms refund preference
  const s2 = await api(`/api/returns/${retNum}/stage2`, {
    method: 'POST',
    token: custToken,
    body: { preference: 'refund', note: 'Prefer UPI refund' },
  });
  assert.equal(s2.status, 200);
  assert.equal(s2.data.returnRequest.stage, 3);

  // Stage 3: Support processes refund and closes
  const s3 = await api(`/api/returns/${retNum}/stage3`, {
    method: 'POST',
    token: supportToken,
    body: { resolutionType: 'refund', refundAmount: 54, refundMethod: 'UPI', closeRequest: true },
  });
  assert.equal(s3.status, 200);
  assert.equal(s3.data.returnRequest.status, 'closed');

  console.log('6. Testing Owner Analytics, Audit Logs & CSV Reports...');
  const analytics = await api('/api/admin/analytics?range=30d', { token: adminToken });
  assert.equal(analytics.status, 200);
  assert.ok(analytics.data.kpis.totalSales > 0);

  const report = await api('/api/admin/reports/sales', { token: adminToken });
  assert.equal(report.status, 200);
  assert.ok(String(report.data).includes('total_revenue'));

  console.log('7. Testing Registration, Invalid Password, Forgot/Reset Password, OTP & Logout...');
  // Registration outside Dhule must be rejected
  const blockedReg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Mumbai Shopper',
      email: 'mumbai@example.com',
      phone: '+91 98000 99999',
      password: 'Password@123',
      address: 'Andheri West, Mumbai',
      pincode: '400053',
    },
  });
  assert.equal(blockedReg.status, 400);
  assert.equal(blockedReg.data.code, 'OUT_OF_SERVICE_AREA');
  assert.match(blockedReg.data.error, /424001 and 424002/);

  // Registration must ignore any spoofed role field and accept Dhule PIN
  const regRes = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'New Shopper',
      email: 'newshopper@example.com',
      phone: '+91 98000 11223',
      password: 'Password@123',
      address: 'Deopur, Dhule',
      pincode: '424002',
      role: 'owner_admin',
    },
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.user.role, 'customer');
  const shopperToken = regRes.data.token;

  // Invalid password returns 401
  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'newshopper@example.com', password: 'WrongPassword' },
  });
  assert.equal(badLogin.status, 401);

  // Forgot password + reset password
  const forgotRes = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'newshopper@example.com' },
  });
  assert.equal(forgotRes.status, 200);
  assert.ok(forgotRes.data.devCode);

  const resetRes = await api('/api/auth/reset-password', {
    method: 'POST',
    body: {
      email: 'newshopper@example.com',
      code: forgotRes.data.devCode,
      newPassword: 'UpdatedPass@456',
    },
  });
  assert.equal(resetRes.status, 200);

  // Old session invalidated after password reset
  const staleMe = await api('/api/auth/me', { token: shopperToken });
  assert.equal(staleMe.data.user, null);

  // Old password rejected, new password accepted
  const oldPwLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'newshopper@example.com', password: 'Password@123' },
  });
  assert.equal(oldPwLogin.status, 401);

  const newPwLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'newshopper@example.com', password: 'UpdatedPass@456' },
  });
  assert.equal(newPwLogin.status, 200);

  // Phone OTP login
  const otpReq = await api('/api/auth/otp/request', {
    method: 'POST',
    body: { phone: '9800011223' },
  });
  assert.equal(otpReq.status, 200);
  const otpVer = await api('/api/auth/otp/verify', {
    method: 'POST',
    body: { phone: '9800011223', code: otpReq.data.devOtp },
  });
  assert.equal(otpVer.status, 200);
  assert.equal(otpVer.data.user.email, 'newshopper@example.com');

  // Logout invalidates token
  const logoutRes = await api('/api/auth/logout', { method: 'POST', token: otpVer.data.token });
  assert.equal(logoutRes.status, 200);
  const afterLogoutMe = await api('/api/auth/me', { token: otpVer.data.token });
  assert.equal(afterLogoutMe.data.user, null);

  console.log('8. Testing Owner HR Provisioning, Custom Roles, Granular Permissions, Riders & Security...');
  // Owner creates first HR account without canCreateHr
  const hrCreateRes = await api('/api/admin/hr', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Neha HR',
      email: 'hr1@sudhirshop.in',
      phone: '+91 98459 11111',
      address: 'Indiranagar Office',
      password: 'HrPass@123',
      canCreateHr: false,
    },
  });
  assert.equal(hrCreateRes.status, 201);
  const hr1Id = hrCreateRes.data.hrAccount.id;

  const hrLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'hr1@sudhirshop.in', password: 'HrPass@123' },
  });
  assert.equal(hrLogin.status, 200);
  const hrToken = hrLogin.data.token;

  // Unauthorized HR cannot create another HR
  const hr2Blocked = await api('/api/hr/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Other HR',
      email: 'hr2@sudhirshop.in',
      phone: '+91 98459 22222',
      password: 'HrPass@123',
      role: 'hr',
    },
  });
  assert.equal(hr2Blocked.status, 403);

  // Owner grants canCreateHr, then HR creates hr2, then Owner revokes hr2
  const grantHrAuth = await api(`/api/admin/hr/${hr1Id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { canCreateHr: true },
  });
  assert.equal(grantHrAuth.status, 200);

  const hr2Allowed = await api('/api/hr/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Other HR',
      email: 'hr2@sudhirshop.in',
      phone: '+91 98459 22222',
      password: 'HrPass@123',
      role: 'hr',
    },
  });
  assert.equal(hr2Allowed.status, 201);
  const hr2Id = hr2Allowed.data.employee.id;

  const revokeHr2 = await api(`/api/admin/hr/${hr2Id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { revoke: true },
  });
  assert.equal(revokeHr2.status, 200);
  const hr2LoginAfterRevoke = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'hr2@sudhirshop.in', password: 'HrPass@123' },
  });
  assert.equal(hr2LoginAfterRevoke.status, 403);

  // HR creates, edits, and deletes custom roles
  const customRoleRes = await api('/api/hr/roles', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Shift Supervisor',
      description: 'Oversees inventory and orders',
      permissions: ['orders:view', 'inventory:manage'],
    },
  });
  assert.equal(customRoleRes.status, 201);
  const roleSlug = customRoleRes.data.role.slug;

  const tempRoleRes = await api('/api/hr/roles', {
    method: 'POST',
    token: hrToken,
    body: { name: 'Temp Role', permissions: ['orders:view'] },
  });
  assert.equal(tempRoleRes.status, 201);
  const delTemp = await api(`/api/hr/roles/${tempRoleRes.data.role.slug}`, {
    method: 'DELETE',
    token: hrToken,
  });
  assert.equal(delTemp.status, 200);

  // HR assigns employee to custom role & dynamically grants/revokes permissions
  const supEmpRes = await api('/api/hr/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Arjun Supervisor',
      email: 'supervisor@sudhirshop.in',
      phone: '+91 98459 33333',
      address: 'Koramangala',
      password: 'SupPass@123',
      role: roleSlug,
      permissions: ['orders:view', 'inventory:manage'],
    },
  });
  assert.equal(supEmpRes.status, 201);
  const supId = supEmpRes.data.employee.id;
  const supLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'supervisor@sudhirshop.in', password: 'SupPass@123' },
  });
  const supToken = supLogin.data.token;

  assert.equal((await api('/api/inventory/products', { token: supToken })).status, 200);
  assert.equal((await api('/api/pricing/products', { token: supToken })).status, 403);

  // HR grants pricing:manage -> backend allows pricing; revokes -> backend blocks again
  await api(`/api/hr/employees/${supId}`, {
    method: 'PATCH',
    token: hrToken,
    body: { permissions: ['orders:view', 'inventory:manage', 'pricing:manage'] },
  });
  assert.equal((await api('/api/pricing/products', { token: supToken })).status, 200);

  await api(`/api/hr/employees/${supId}`, {
    method: 'PATCH',
    token: hrToken,
    body: { permissions: ['orders:view', 'inventory:manage'] },
  });
  assert.equal((await api('/api/pricing/products', { token: supToken })).status, 403);

  // Security boundaries: HR cannot escalate self to '*' or deactivate Owner
  const selfEsc = await api(`/api/hr/employees/${hr1Id}`, {
    method: 'PATCH',
    token: hrToken,
    body: { permissions: ['*'] },
  });
  assert.equal(selfEsc.status, 403);

  const usersAll = await api('/api/admin/users', { token: adminToken });
  const ownerRow = usersAll.data.users.find((u) => u.role === 'owner_admin');
  const deactOwner = await api(`/api/hr/employees/${ownerRow.id}`, {
    method: 'PATCH',
    token: hrToken,
    body: { isActive: false },
  });
  assert.equal(deactOwner.status, 403);

  // HR registers a new Rider, Owner assigns order, Rider completes delivery, HR deactivates Rider
  const riderRes = await api('/api/hr/riders', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Deepak Rider',
      email: 'deepak.rider@sudhirshop.in',
      phone: '+91 99111 22334',
      address: 'HSR Sector 2',
      vehicleNo: 'KA-05-RD-7788',
      riderCode: 'RDR-0099',
      password: 'Rider@123',
    },
  });
  assert.equal(riderRes.status, 201);
  const riderId = riderRes.data.rider.id;

  const riderLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'deepak.rider@sudhirshop.in', password: 'Rider@123' },
  });
  assert.equal(riderLogin.status, 200);
  const riderToken = riderLogin.data.token;

  // Rider is blocked from HR & inventory
  assert.equal((await api('/api/hr/summary', { token: riderToken })).status, 403);
  assert.equal((await api('/api/inventory/products', { token: riderToken })).status, 403);

  // Rider initially has 0 assigned orders
  const riderOrders0 = await api('/api/orders', { token: riderToken });
  assert.equal(riderOrders0.data.orders.length, 0);

  // Assign an order to Deepak Rider
  const ridersList = await api('/api/hr/riders', { token: hrToken });
  const deepakMeta = ridersList.data.riders.find((r) => r.id === riderId);
  const allOrders = await api('/api/orders', { token: adminToken });
  const targetOrd = allOrders.data.orders.find((o) => o.status !== 'cancelled' && o.status !== 'delivered');
  await api(`/api/orders/${targetOrd.orderNumber}/delivery`, {
    method: 'PATCH',
    token: adminToken,
    body: { deliveryPartnerId: deepakMeta.partnerId, status: 'out_for_delivery' },
  });

  const riderOrders1 = await api('/api/orders', { token: riderToken });
  assert.equal(riderOrders1.data.orders.length, 1);
  const riderDeliver = await api(`/api/orders/${targetOrd.orderNumber}/delivery`, {
    method: 'PATCH',
    token: riderToken,
    body: { status: 'delivered' },
  });
  assert.equal(riderDeliver.status, 200);
  assert.equal(riderDeliver.data.order.status, 'delivered');

  // HR deactivates Rider -> session invalidated
  await api(`/api/hr/riders/${riderId}`, {
    method: 'PATCH',
    token: hrToken,
    body: { isActive: false },
  });
  assert.equal((await api('/api/auth/me', { token: riderToken })).data.user, null);

  // Audit logs recorded HR & permission actions
  const hrSummary = await api('/api/hr/summary', { token: hrToken });
  assert.equal(hrSummary.status, 200);
  assert.ok(hrSummary.data.recentPermissionChanges.some((l) => l.action === 'PERMISSION_UPDATED'));
  assert.ok(hrSummary.data.recentPermissionChanges.some((l) => l.action === 'RIDER_CREATED'));

  console.log('9. Testing Dhule-Only Service Restriction (424001 & 424002)...');
  // Customer cannot add address outside Dhule
  const badAddr = await api('/api/auth/addresses', {
    method: 'POST',
    token: custToken,
    body: {
      label: 'Nashik Home',
      fullAddress: 'College Road, Nashik',
      pincode: '422005',
      isDefault: false,
    },
  });
  assert.equal(badAddr.status, 400);
  assert.equal(badAddr.data.code, 'OUT_OF_SERVICE_AREA');
  assert.equal(
    badAddr.data.error,
    'Sorry! Sudhir Super Shop currently delivers only in Dhule (424001 and 424002).'
  );

  // Add item to cart and try ordering with inline non-Dhule address -> must be blocked server-side
  await api('/api/cart', {
    method: 'POST',
    token: custToken,
    body: { productId: oil.id, quantity: 1 },
  });
  const badOrder = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: {
      paymentMethod: 'UPI',
      deliveryAddress: {
        label: 'Outside Dhule',
        fullAddress: 'Main Road, Jalgaon',
        pincode: '425001',
      },
      expectedPrices: { [oil.id]: 160 },
    },
  });
  assert.equal(badOrder.status, 400);
  assert.equal(badOrder.data.code, 'OUT_OF_SERVICE_AREA');

  // Ordering to Dhule 424002 succeeds
  const dhuleAddr = await api('/api/auth/addresses', {
    method: 'POST',
    token: custToken,
    body: {
      label: 'Deopur Shop',
      fullAddress: 'Jai Hind Colony, Deopur, Dhule',
      pincode: '424002',
      isDefault: false,
    },
  });
  assert.equal(dhuleAddr.status, 201);
  const okOrder = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: {
      addressId: dhuleAddr.data.id,
      paymentMethod: 'COD',
      expectedPrices: { [oil.id]: 160 },
    },
  });
  assert.equal(okOrder.status, 201);
  assert.equal(okOrder.data.order.deliveryAddress.pincode, '424002');

  console.log('10. Testing Rush-Hour Order Workflow (#order-view guards, out-of-stock, rider & sections)...');
  const liveOrderNum = okOrder.data.order.orderNumber;
  assert.equal(okOrder.data.order.workflowStage, 'pending_availability');
  assert.equal(okOrder.data.order.deliveryPartnerId, null);

  // Appears in LIVE ORDERS section only
  const liveList1 = await api('/api/orders?section=live', { token: viewerToken });
  assert.ok(liveList1.data.orders.some((o) => o.orderNumber === liveOrderNum));
  assert.ok(liveList1.data.counts.live >= 1);

  // Business logic: cannot pack or assign rider before availability confirmation
  const earlyPack = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'start_packing' },
  });
  assert.equal(earlyPack.status, 400);

  const partnersRes = await api('/api/delivery-partners', { token: viewerToken });
  const firstPartnerId = partnersRes.data.partners[0].id;
  const earlyRider = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'assign_rider', deliveryPartnerId: firstPartnerId },
  });
  assert.equal(earlyRider.status, 400);

  // Step 1: YES, AVAILABLE
  const availRes = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'confirm_availability', expectedStage: 'pending_availability' },
  });
  assert.equal(availRes.status, 200);
  assert.equal(availRes.data.order.workflowStage, 'order_confirmed');

  // Duplicate concurrent processing blocked (409)
  const dupRes = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'confirm_availability', expectedStage: 'pending_availability' },
  });
  assert.equal(dupRes.status, 409);

  // Step 2: Start Packing -> Packed & Ready -> Assign Rider -> Out for Delivery -> Delivered
  const packStart = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'start_packing', expectedStage: 'order_confirmed' },
  });
  assert.equal(packStart.data.order.workflowStage, 'packing_in_progress');

  const packDone = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'complete_packing', expectedStage: 'packing_in_progress' },
  });
  assert.equal(packDone.data.order.workflowStage, 'packed_ready');

  const riderAssign = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'assign_rider', expectedStage: 'packed_ready', deliveryPartnerId: firstPartnerId },
  });
  assert.equal(riderAssign.status, 200);
  assert.equal(riderAssign.data.order.workflowStage, 'rider_assigned');

  // Moved out of LIVE ORDERS and into RIDER ASSIGNED
  const liveAfterAssign = await api('/api/orders?section=live', { token: viewerToken });
  assert.equal(liveAfterAssign.data.orders.some((o) => o.orderNumber === liveOrderNum), false);
  const riderSection = await api('/api/orders?section=rider_assigned', { token: viewerToken });
  assert.equal(riderSection.data.orders.some((o) => o.orderNumber === liveOrderNum), true);

  await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'out_for_delivery', expectedStage: 'rider_assigned' },
  });
  const delivRes = await api(`/api/orders/${liveOrderNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'mark_delivered', expectedStage: 'out_for_delivery' },
  });
  assert.equal(delivRes.status, 200);
  assert.equal(delivRes.data.order.workflowStage, 'delivered');

  const completedSec = await api('/api/orders?section=completed', { token: viewerToken });
  assert.equal(completedSec.data.orders.some((o) => o.orderNumber === liveOrderNum), true);

  // Out-of-stock flagging & cancellation preserves record in CANCELLED ORDERS
  await api('/api/cart', {
    method: 'POST',
    token: custToken,
    body: { productId: oil.id, quantity: 1 },
  });
  const oosOrderRes = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: { addressId: dhuleAddr.data.id, paymentMethod: 'UPI', expectedPrices: { [oil.id]: 160 } },
  });
  const oosNum = oosOrderRes.data.order.orderNumber;
  const oosItemId = oosOrderRes.data.order.items[0].id;
  await api(`/api/orders/${oosNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'flag_out_of_stock', outOfStockItemIds: [oosItemId], note: 'Batch finished' },
  });
  // Cannot start packing while out of stock
  const packOos = await api(`/api/orders/${oosNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'start_packing' },
  });
  assert.equal(packOos.status, 400);

  const cancelOos = await api(`/api/orders/${oosNum}/workflow`, {
    method: 'POST',
    token: viewerToken,
    body: { action: 'cancel_out_of_stock' },
  });
  assert.equal(cancelOos.data.order.status, 'cancelled');
  assert.equal(cancelOos.data.order.paymentStatus, 'refunded');
  const cancelledSec = await api('/api/orders?section=cancelled', { token: viewerToken });
  assert.equal(cancelledSec.data.orders.some((o) => o.orderNumber === oosNum), true);

  console.log('11. Testing Upgraded Product Form, Image Upload, AI Description & AI Inventory System...');
  // Invalid pricing (sellingPrice > mrp) must be rejected
  const badProd = await api('/api/inventory/products', {
    method: 'POST',
    token: invToken,
    body: {
      sku: 'SSS-BAD-001',
      name: 'Invalid Price Salt',
      categoryId: 3,
      unit: 'kg',
      packSize: '1 kg',
      purchasePrice: 20,
      mrp: 30,
      sellingPrice: 35,
      stockQty: 15,
    },
  });
  assert.equal(badProd.status, 400);

  // Multipart image upload & delete
  const fd = new FormData();
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  fd.append('image', new Blob([pngBytes], { type: 'image/png' }), 'test-oil.png');
  const uploadRes = await fetch(`${BASE}/api/inventory/upload-image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${invToken}` },
    body: fd,
  });
  assert.equal(uploadRes.status, 201);
  const uploadJson = await uploadRes.json();
  assert.ok(uploadJson.imageUrl.startsWith('/uploads/prod-'));

  // Grounded AI description generation
  const aiDesc = await api('/api/inventory/ai-description', {
    method: 'POST',
    token: invToken,
    body: {
      name: 'Cold Pressed Groundnut Oil',
      brandName: 'Dhule Millers',
      categoryId: 3,
      packSize: '1 Litre',
      unit: 'litre',
      imageUrl: uploadJson.imageUrl,
    },
  });
  assert.equal(aiDesc.status, 200);
  assert.ok(aiDesc.data.description.includes('Dhule Millers'));
  assert.ok(aiDesc.data.description.includes('1 Litre'));

  // Create complete product with all new fields
  const createFull = await api('/api/inventory/products', {
    method: 'POST',
    token: invToken,
    body: {
      sku: 'SSS-DHU-777',
      barcode: '8901234567890',
      name: 'Cold Pressed Groundnut Oil',
      brandName: 'Dhule Millers',
      categoryId: 3,
      unit: 'litre',
      packSize: '1 Litre',
      description: aiDesc.data.description,
      imageUrl: uploadJson.imageUrl,
      purchasePrice: 140,
      mrp: 200,
      sellingPrice: 170,
      stockQty: 5,
      lowStockThreshold: 10,
      maxStockLevel: 60,
      supplierName: 'Khandesh Agro Suppliers',
      expiryDate: '2027-06-30',
    },
  });
  assert.equal(createFull.status, 201);
  const fullProd = createFull.data.product;
  assert.equal(fullProd.brandName, 'Dhule Millers');
  assert.equal(fullProd.discountPct, 15);
  assert.equal(fullProd.profitAmount, 30);
  assert.equal(fullProd.supplierName, 'Khandesh Agro Suppliers');

  // Edit product post-creation
  const editFull = await api(`/api/inventory/products/${fullProd.id}`, {
    method: 'PATCH',
    token: invToken,
    body: {
      ...fullProd,
      sellingPrice: 175,
      stockQty: 6,
      supplierName: 'Updated Dhule Mills',
    },
  });
  assert.equal(editFull.status, 200);
  assert.equal(editFull.data.product.stockQty, 6);
  assert.equal(editFull.data.product.supplierName, 'Updated Dhule Mills');

  // Clean up uploaded test image
  const delImg = await api('/api/inventory/upload-image', {
    method: 'DELETE',
    token: invToken,
    body: { imageUrl: uploadJson.imageUrl },
  });
  assert.equal(delImg.status, 200);

  // Run AI inventory analysis & inspect overview, charts, velocity & insufficient-data handling
  const runAi = await api('/api/inventory/ai-insights/run', { method: 'POST', token: invToken });
  assert.equal(runAi.status, 200);
  const rep = runAi.data.report;
  assert.ok(rep.lastAnalyzedAt);
  assert.ok(rep.nextScheduledAt);
  assert.ok(rep.overview.totalProducts >= 13);
  assert.ok(rep.charts.dailySales.length === 14);
  assert.ok(rep.charts.weeklySales.length === 8);
  assert.ok(rep.charts.monthlySales.length === 6);
  const newSkuInsight = rep.productInsights.find((x) => x.productId === fullProd.id);
  assert.equal(newSkuInsight.dataStatus, 'no_sales_yet');
  assert.equal(newSkuInsight.priority, 'HIGH');

  // Smart Restock Request workflow (AI recommends -> Manager fulfills)
  const rrCreate = await api('/api/inventory/restock-requests', {
    method: 'POST',
    token: invToken,
    body: { productId: fullProd.id, requestedQty: 24, note: 'Low shelf buffer' },
  });
  assert.equal(rrCreate.status, 201);
  assert.equal(rrCreate.data.restockRequest.status, 'pending');

  const rrFulfill = await api(`/api/inventory/restock-requests/${rrCreate.data.restockRequest.id}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'fulfill' },
  });
  assert.equal(rrFulfill.status, 200);
  assert.equal(rrFulfill.data.restockRequest.status, 'fulfilled');

  const prodAfterRestock = await api(`/api/products/${fullProd.id}`);
  assert.equal(prodAfterRestock.data.product.stockQty, 30);

  console.log('12. Testing Dynamic Discounts, Cart/Checkout Math, Expiry Automation & Permissions...');
  // HR cannot access pricing/discounts without explicit authorization
  const hrPricingBlocked = await api('/api/pricing/products', { token: hrToken });
  assert.equal(hrPricingBlocked.status, 403);
  const hrDiscBlocked = await api(`/api/pricing/products/${oil.id}/discount`, {
    method: 'PUT',
    token: hrToken,
    body: { discountPct: 10, discountActive: true },
  });
  assert.equal(hrDiscBlocked.status, 403);

  // Exact Prompt #2 example: Cooking Oil MRP ₹180, Selling ₹160 -> 10% discount => ₹16 off => Final ₹144
  const setBaseOil = await api(`/api/pricing/products/${oil.id}`, {
    method: 'PATCH',
    token: priceToken,
    body: { mrp: 180, sellingPrice: 160, changeReason: 'Prepare discount baseline' },
  });
  assert.equal(setBaseOil.status, 200);

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextMonthIso = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const applyOilDisc = await api(`/api/pricing/products/${oil.id}/discount`, {
    method: 'PUT',
    token: priceToken,
    body: {
      discountPct: 10,
      discountStartAt: todayIso,
      discountEndAt: nextMonthIso,
      discountActive: true,
      reason: 'Festival Cooking Oil Offer',
    },
  });
  assert.equal(applyOilDisc.status, 200);
  assert.equal(applyOilDisc.data.product.mrp, 180);
  assert.equal(applyOilDisc.data.product.baseSellingPrice, 160);
  assert.equal(applyOilDisc.data.product.promoDiscountPct, 10);
  assert.equal(applyOilDisc.data.product.promoDiscountAmount, 16);
  assert.equal(applyOilDisc.data.product.finalPrice, 144);
  assert.equal(applyOilDisc.data.product.sellingPrice, 144);
  assert.equal(applyOilDisc.data.product.strikePrice, 160);
  assert.equal(applyOilDisc.data.product.unitSavings, 16);

  // Customer sees updated discounted price on catalog & adds 2 units (₹144 * 2 = ₹288, Save ₹32)
  const pubOil = (await api(`/api/products/${oil.id}`)).data.product;
  assert.equal(pubOil.sellingPrice, 144);
  assert.equal(pubOil.unitSavings, 16);

  const kurkure = prodsRes.data.products.find((p) => p.name.includes('Kurkure'));
  await api(`/api/cart/${oil.id}`, { method: 'DELETE', token: custToken });
  await api('/api/cart', {
    method: 'POST',
    token: custToken,
    body: { productId: oil.id, quantity: 2 },
  });
  const cartWithDisc = await api('/api/cart', {
    method: 'POST',
    token: custToken,
    body: { productId: kurkure.id, quantity: 3 },
  });
  assert.equal(cartWithDisc.status, 200);
  assert.equal(cartWithDisc.data.subtotal, 144 * 2 + kurkure.sellingPrice * 3);
  assert.equal(cartWithDisc.data.totalSavings, 32);

  // Tampered expectedPrices from frontend must NOT be trusted at checkout!
  const spoofCheckout = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: {
      addressId: dhuleAddr.data.id,
      paymentMethod: 'UPI',
      expectedPrices: { [oil.id]: 50 },
    },
  });
  assert.equal(spoofCheckout.status, 409);

  // Valid checkout uses server authoritative discounted prices and stores savings
  const discOrderRes = await api('/api/orders', {
    method: 'POST',
    token: custToken,
    body: {
      addressId: dhuleAddr.data.id,
      paymentMethod: 'UPI',
      expectedPrices: { [oil.id]: 144, [kurkure.id]: kurkure.sellingPrice },
    },
  });
  assert.equal(discOrderRes.status, 201);
  const discOrd = discOrderRes.data.order;
  assert.equal(discOrd.totalSavings, 32);
  assert.equal(discOrd.subtotal, 144 * 2 + kurkure.sellingPrice * 3);

  // Changing or removing discount later MUST NOT mutate previously confirmed orders
  const delDisc = await api(`/api/pricing/products/${oil.id}/discount`, {
    method: 'DELETE',
    token: adminToken,
  });
  assert.equal(delDisc.status, 200);
  assert.equal(delDisc.data.product.sellingPrice, 160);
  const existingOrdCheck = (await api(`/api/orders/${discOrd.orderNumber}`, { token: custToken })).data.order;
  assert.equal(existingOrdCheck.totalSavings, 32);
  assert.equal(existingOrdCheck.items.find((i) => i.productId === oil.id).unitPrice, 144);

  // Discount Expiry Automation: past expiry date auto-deactivates on read & restores ₹160
  const { getDb } = await import('./db.js');
  const yestDateIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  getDb()
    .prepare(
      `UPDATE products
       SET discount_pct = 15, discount_amount = 24, discount_start_at = ?, discount_end_at = ?, discount_active = 1
       WHERE id = ?`
    )
    .run(yestDateIso, yestDateIso, oil.id);
  const afterExpiryProd = (await api(`/api/products/${oil.id}`)).data.product;
  assert.equal(afterExpiryProd.discountActive, false);
  assert.equal(afterExpiryProd.sellingPrice, 160);

  // Audit logs recorded discount changes & expiration
  const logsRes = await api('/api/admin/audit-logs', { token: adminToken });
  assert.ok(logsRes.data.logs.some((l) => l.action === 'DISCOUNT_SAVED'));
  assert.ok(logsRes.data.logs.some((l) => l.action === 'DISCOUNT_REMOVED'));
  assert.ok(logsRes.data.logs.some((l) => l.action === 'DISCOUNT_EXPIRED'));

  // 13. LIVE ORDER TRACKING CHAT, PARTNER TIP, PROFILE EDIT & MONTHLY SAVINGS
  console.log('Running Suite 13: Live Order Tracking Chat, Partner Tip & Account Dashboard APIs...');

  // Verify monthlySavings returned on /api/auth/me includes discounted order savings
  const meAfterDisc = await api('/api/auth/me', { token: custToken });
  assert.equal(meAfterDisc.status, 200);
  assert.ok(meAfterDisc.data.monthlySavings >= 32, 'Monthly savings should aggregate non-cancelled order savings');

  // Customer updates profile name, phone, WhatsApp alerts, and default UPI
  const profPatch = await api('/api/auth/profile', {
    method: 'PATCH',
    token: custToken,
    body: {
      name: 'Riya Patel Verified',
      phone: '9876501234',
      whatsappAlerts: false,
      defaultUpi: 'riya@okaxis',
    },
  });
  assert.equal(profPatch.status, 200);
  assert.equal(profPatch.data.user.name, 'Riya Patel Verified');
  assert.equal(profPatch.data.user.whatsappAlerts, false);
  assert.equal(profPatch.data.user.defaultUpi, 'riya@okaxis');

  // Customer sends live chat message on discOrd
  const custChatPost = await api(`/api/orders/${discOrd.orderNumber}/chat`, {
    method: 'POST',
    token: custToken,
    body: { message: 'Please ring the bell near Agra Road gate' },
  });
  assert.equal(custChatPost.status, 201);
  assert.equal(custChatPost.data.message.message, 'Please ring the bell near Agra Road gate');

  // Store manager/staff replies on the same live order chat
  const staffChatReply = await api(`/api/orders/${discOrd.orderNumber}/chat`, {
    method: 'POST',
    token: adminToken,
    body: { message: 'Noted! Packing your groceries fresh right now.' },
  });
  assert.equal(staffChatReply.status, 201);

  const chatHistory = await api(`/api/orders/${discOrd.orderNumber}/chat`, { token: custToken });
  assert.equal(chatHistory.status, 200);
  assert.equal(chatHistory.data.messages.length, 2);

  // Customer adds a ₹20 partner tip
  const tipRes = await api(`/api/orders/${discOrd.orderNumber}/tip`, {
    method: 'POST',
    token: custToken,
    body: { amount: 20 },
  });
  assert.equal(tipRes.status, 200);
  assert.equal(tipRes.data.order.partnerTip, 20);

  // Restore profile name cleanly
  await api('/api/auth/profile', {
    method: 'PATCH',
    token: custToken,
    body: { name: 'Riya Patel', whatsappAlerts: true },
  });

  console.log('ALL BACKEND INTEGRATION TESTS PASSED!');
} finally {
  server.close();
  try {
    fs.unlinkSync(tmpDb);
    fs.unlinkSync(`${tmpDb}-wal`);
    fs.unlinkSync(`${tmpDb}-shm`);
  } catch (_) {}
}

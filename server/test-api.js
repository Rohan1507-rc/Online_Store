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

  console.log('ALL BACKEND INTEGRATION TESTS PASSED!');
} finally {
  server.close();
  try {
    fs.unlinkSync(tmpDb);
    fs.unlinkSync(`${tmpDb}-wal`);
    fs.unlinkSync(`${tmpDb}-shm`);
  } catch (_) {}
}

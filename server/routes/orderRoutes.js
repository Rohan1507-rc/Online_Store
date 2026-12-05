import express from 'express';
import {
  getDb,
  withTransaction,
  applyDueScheduledPrices,
  computeProductPricing,
  isProductExpired,
  isProductAvailableForPurchase,
  generateUniqueOrderNumber,
  createNotification,
  logAudit,
  DHULE_RESTRICTION_MESSAGE,
  normalizePincode,
  isServiceablePincode,
} from '../db.js';
import { ROLES, requireAuth, requireAnyPermission, hasPermission } from '../auth.js';

const router = express.Router();

function formatOrderRow(db, orderRow) {
  if (!orderRow) return null;
  let deliveryAddress = {};
  try {
    deliveryAddress = JSON.parse(orderRow.delivery_address_json || '{}');
  } catch (_) {}

  const items = db
    .prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC`)
    .all(orderRow.id);

  const events = db
    .prepare(`SELECT * FROM order_delivery_events WHERE order_id = ? ORDER BY id ASC`)
    .all(orderRow.id);

  const returns = db
    .prepare(`SELECT id, request_number, product_id, issue_type, stage, status, created_at FROM return_requests WHERE order_id = ? ORDER BY id DESC`)
    .all(orderRow.id);

  let outOfStockItemIds = [];
  try {
    outOfStockItemIds = JSON.parse(orderRow.out_of_stock_items_json || '[]');
  } catch (_) {}

  const workflowStage =
    orderRow.workflow_stage ||
    (orderRow.status === 'cancelled'
      ? 'cancelled'
      : orderRow.status === 'delivered'
      ? 'delivered'
      : orderRow.status === 'out_for_delivery'
      ? 'out_for_delivery'
      : orderRow.delivery_partner_id
      ? 'rider_assigned'
      : orderRow.status === 'packed'
      ? 'packed_ready'
      : 'pending_availability');

  return {
    id: orderRow.id,
    orderNumber: orderRow.order_number,
    customerId: orderRow.customer_id,
    customerName: orderRow.customer_name,
    customerEmail: orderRow.customer_email,
    customerPhone: orderRow.customer_phone,
    deliveryAddress,
    paymentMethod: orderRow.payment_method,
    paymentStatus: orderRow.payment_status,
    subtotal: Number(orderRow.subtotal),
    totalSavings: Number(orderRow.total_savings || 0),
    handlingFee: Number(orderRow.handling_fee),
    totalAmount: Number(orderRow.total_amount),
    status: orderRow.status,
    workflowStage,
    availabilityStatus: orderRow.availability_status || 'pending',
    availabilityConfirmedAt: orderRow.availability_confirmed_at || '',
    availabilityConfirmedByName: orderRow.availability_confirmed_by_name || '',
    outOfStockItemIds,
    outOfStockNote: orderRow.out_of_stock_note || '',
    stageUpdatedAt: orderRow.stage_updated_at || orderRow.updated_at || orderRow.created_at,
    deliveryPartnerId: orderRow.delivery_partner_id,
    deliveryPartner: orderRow.dp_name
      ? {
          id: orderRow.delivery_partner_id,
          name: orderRow.dp_name,
          phone: orderRow.dp_phone,
          vehicleNo: orderRow.dp_vehicle,
          rating: Number(orderRow.dp_rating || 4.9),
          completedDeliveries:
            Number(
              db
                .prepare(
                  `SELECT COUNT(*) AS cnt FROM orders WHERE delivery_partner_id = ? AND status = 'delivered'`
                )
                .get(orderRow.delivery_partner_id)?.cnt || 0
            ) + 120,
        }
      : null,
    partnerTip: Number(orderRow.partner_tip || 0),
    estimatedDeliveryMins: Number(orderRow.estimated_delivery_mins || 10),
    cancellationReason: orderRow.cancellation_reason,
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at,
    items: items.map((it) => ({
      id: it.id,
      productId: it.product_id,
      productName: it.product_name,
      packSize: it.pack_size,
      imageUrl: it.image_url,
      quantity: Number(it.quantity),
      unitMrp: Number(it.unit_mrp),
      unitBasePrice: Number(it.unit_base_price || it.unit_price),
      unitPrice: Number(it.unit_price),
      unitDiscountAmount: Number(it.unit_discount_amount || 0),
      lineTotal: Number(it.line_total),
      isRefundable: Number(it.is_refundable) === 1,
      isExchangeable: Number(it.is_exchangeable) === 1,
      returnPolicyText: it.return_policy_text,
    })),
    timeline: events,
    returnRequests: returns,
  };
}

// Checkout & place order (Customer)
router.post('/orders', requireAuth, (req, res) => {
  const { addressId, deliveryAddress, paymentMethod = 'UPI', expectedPrices = {} } = req.body || {};
  if (!['UPI', 'COD', 'Card'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Invalid payment method. Choose UPI, COD, or Card.' });
  }

  const db = getDb();
  applyDueScheduledPrices(db);

  try {
    const result = withTransaction(db, () => {
      const cartRows = db
        .prepare(
          `SELECT ci.*, p.name, p.pack_size, p.image_url, p.mrp, p.selling_price,
                  p.discount_pct, p.discount_amount, p.discount_start_at, p.discount_end_at, p.discount_active,
                  p.stock_qty, p.low_stock_threshold, p.is_in_stock, p.is_active, p.expiry_date,
                  p.is_refundable, p.is_exchangeable, p.return_policy_text
           FROM cart_items ci
           JOIN products p ON p.id = ci.product_id
           WHERE ci.user_id = ?
           ORDER BY ci.id ASC`
        )
        .all(req.user.id);

      if (cartRows.length === 0) {
        return { status: 400, body: { error: 'Your cart is empty.' } };
      }

      // 1. Validate availability, expiry, stock, and authoritative server pricing (never trust frontend prices!)
      const stockErrors = [];
      const priceChanges = [];

      for (const row of cartRows) {
        if (Number(row.is_active) !== 1 || Number(row.is_in_stock) !== 1 || Number(row.stock_qty) <= 0) {
          stockErrors.push(`${row.name} is out of stock.`);
        } else if (isProductExpired(row)) {
          stockErrors.push(`${row.name} is expired and cannot be sold.`);
        } else if (Number(row.quantity) > Number(row.stock_qty)) {
          stockErrors.push(`Only ${row.stock_qty} unit(s) of ${row.name} left in stock.`);
        }

        const pricing = computeProductPricing(row);
        row._pricing = pricing;
        const livePrice = pricing.finalPrice;
        const cartAddedPrice = Number(row.added_price);
        const clientSeenPrice =
          expectedPrices[row.product_id] !== undefined
            ? Number(expectedPrices[row.product_id])
            : cartAddedPrice;

        if (cartAddedPrice !== livePrice || clientSeenPrice !== livePrice) {
          priceChanges.push({
            productId: row.product_id,
            productName: row.name,
            packSize: row.pack_size,
            oldPrice: clientSeenPrice !== livePrice ? clientSeenPrice : cartAddedPrice,
            newPrice: livePrice,
          });
        }
      }

      if (stockErrors.length > 0) {
        return {
          status: 400,
          body: { code: 'UNAVAILABLE_ITEMS', error: stockErrors.join(' '), issues: stockErrors },
        };
      }

      // IMPORTANT PRICE RULE: Never silently charge a different price!
      if (priceChanges.length > 0) {
        return {
          status: 409,
          body: {
            code: 'PRICE_CHANGED',
            error: 'Product prices have changed since you added them. Please review and confirm new prices before payment.',
            changes: priceChanges,
          },
        };
      }

      // Resolve delivery address
      let resolvedAddress = deliveryAddress;
      if (!resolvedAddress && addressId) {
        const addrRow = db
          .prepare(`SELECT * FROM addresses WHERE id = ? AND user_id = ?`)
          .get(Number(addressId), req.user.id);
        if (addrRow) {
          resolvedAddress = {
            label: addrRow.label,
            fullAddress: addrRow.full_address,
            pincode: addrRow.pincode,
          };
        }
      }
      if (!resolvedAddress || !resolvedAddress.fullAddress) {
        const defAddr = db
          .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`)
          .get(req.user.id);
        if (defAddr) {
          resolvedAddress = {
            label: defAddr.label,
            fullAddress: defAddr.full_address,
            pincode: defAddr.pincode,
          };
        }
      }
      if (!resolvedAddress || !resolvedAddress.fullAddress) {
        return { status: 400, body: { error: 'Please select or enter a delivery address.' } };
      }

      const resolvedPin = normalizePincode(resolvedAddress.pincode);
      if (!isServiceablePincode(resolvedPin)) {
        return {
          status: 400,
          body: {
            code: 'OUT_OF_SERVICE_AREA',
            error: DHULE_RESTRICTION_MESSAGE,
          },
        };
      }
      resolvedAddress = {
        ...resolvedAddress,
        pincode: resolvedPin,
      };

      const subtotal = Number(
        cartRows.reduce((sum, r) => sum + r._pricing.finalPrice * Number(r.quantity), 0).toFixed(2)
      );
      const totalSavings = Number(
        cartRows.reduce((sum, r) => sum + r._pricing.promoSavings * Number(r.quantity), 0).toFixed(2)
      );
      const handlingFee = 4;
      const totalAmount = Number((subtotal + handlingFee).toFixed(2));
      const paymentStatus = paymentMethod === 'COD' ? 'pending' : 'paid';
      const orderNumber = generateUniqueOrderNumber(db);
      const nowIso = new Date().toISOString();

      // Rider assignment happens only after packing is completed
      const orderInfo = db
        .prepare(
          `INSERT INTO orders (
            order_number, customer_id, delivery_address_json, payment_method, payment_status,
            subtotal, total_savings, handling_fee, total_amount, status, delivery_partner_id, estimated_delivery_mins,
            workflow_stage, availability_status, stage_updated_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', NULL, 10, 'pending_availability', 'pending', ?, ?, ?)`
        )
        .run(
          orderNumber,
          req.user.id,
          JSON.stringify(resolvedAddress),
          paymentMethod,
          paymentStatus,
          subtotal,
          totalSavings,
          handlingFee,
          totalAmount,
          nowIso,
          nowIso,
          nowIso
        );

      const orderId = orderInfo.lastInsertRowid;

      const insertItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, pack_size, image_url, quantity,
          unit_mrp, unit_base_price, unit_price, unit_discount_amount, line_total, is_refundable, is_exchangeable, return_policy_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const updateStock = db.prepare(
        `UPDATE products
         SET stock_qty = ?, is_in_stock = ?, updated_at = datetime('now')
         WHERE id = ?`
      );
      const insertStockHist = db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name)
         VALUES (?, ?, ?, ?, 'Order placed', ?, ?, ?)`
      );

      for (const row of cartRows) {
        const finalUnitPrice = row._pricing.finalPrice;
        const lineTotal = Number((finalUnitPrice * Number(row.quantity)).toFixed(2));
        insertItem.run(
          orderId,
          row.product_id,
          row.name,
          row.pack_size,
          row.image_url,
          row.quantity,
          row.mrp,
          row._pricing.baseSellingPrice,
          finalUnitPrice,
          row._pricing.promoSavings,
          lineTotal,
          row.is_refundable,
          row.is_exchangeable,
          row.return_policy_text
        );

        const prevQty = Number(row.stock_qty);
        const newQty = prevQty - Number(row.quantity);
        const stillInStock = newQty > 0 ? 1 : 0;
        updateStock.run(newQty, stillInStock, row.product_id);
        insertStockHist.run(
          row.product_id,
          -Number(row.quantity),
          prevQty,
          newQty,
          orderNumber,
          req.user.id,
          req.user.name
        );

        if (newQty <= Number(row.low_stock_threshold)) {
          createNotification(db, {
            targetRole: 'inventory_manager',
            type: 'low_stock',
            title: newQty === 0 ? `Out of stock: ${row.name}` : `Low stock alert: ${row.name}`,
            message: `${row.name} (${row.pack_size}) now has ${newQty} unit(s) remaining after order ${orderNumber}.`,
            linkPath: '/dashboard/inventory',
          });
          createNotification(db, {
            targetRole: 'owner_admin',
            type: 'low_stock',
            title: newQty === 0 ? `Out of stock: ${row.name}` : `Low stock alert: ${row.name}`,
            message: `${row.name} (${row.pack_size}) now has ${newQty} unit(s) remaining.`,
            linkPath: '/dashboard/owner',
          });
        }
      }

      db.prepare(
        `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by)
         VALUES (?, 'confirmed', 'Order Confirmed', ?, ?)`
      ).run(orderId, `Order ${orderNumber} received by Sudhir Super Shop`, req.user.id);

      // Clear customer cart
      db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(req.user.id);

      // Notifications
      createNotification(db, {
        userId: req.user.id,
        type: 'order',
        title: `Order ${orderNumber} confirmed!`,
        message: `Your order of ₹${totalAmount} is confirmed and will arrive in ~10 minutes.`,
        linkPath: `/track/${orderNumber}`,
      });
      for (const role of ['owner_admin', 'order_viewer', 'inventory_manager']) {
        createNotification(db, {
          targetRole: role,
          type: 'new_order',
          title: `New order ${orderNumber}`,
          message: `${req.user.name} placed an order of ₹${totalAmount} (${paymentMethod}).`,
          linkPath: role === 'order_viewer' ? '/dashboard/viewer' : '/dashboard/owner',
        });
      }

      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'ORDER_PLACED',
        entityType: 'order',
        entityId: orderNumber,
        details: { totalAmount, paymentMethod, itemCount: cartRows.length },
      });

      const fullRow = db
        .prepare(
          `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                  dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
           FROM orders o
           JOIN users u ON u.id = o.customer_id
           LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
           WHERE o.id = ?`
        )
        .get(orderId);

      return { status: 201, body: { order: formatOrderRow(db, fullRow) } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to place order.' });
  }
});

// List orders (Customer sees own; Staff roles with view access see all with filters & section counts)
router.get('/orders', requireAuth, (req, res) => {
  const db = getDb();
  const { search, status, workflowStage, section, paymentStatus, dateFrom, dateTo } = req.query;

  const canViewAll =
    hasPermission(req.user, 'orders:view') ||
    hasPermission(req.user, 'orders:process') ||
    hasPermission(req.user, 'orders:manage') ||
    hasPermission(req.user, 'delivery:manage');
  const isRider = !canViewAll && hasPermission(req.user, 'delivery:rider');

  if (!canViewAll && !isRider && req.user.role !== ROLES.CUSTOMER) {
    return res.status(403).json({ error: 'Not authorized to view orders.' });
  }

  const baseWhere = [];
  const baseParams = [];

  if (isRider) {
    const dp = db.prepare(`SELECT id FROM delivery_partners WHERE user_id = ?`).get(req.user.id);
    if (!dp) return res.json({ orders: [], counts: { live: 0, riderAssigned: 0, completed: 0, cancelled: 0 } });
    baseWhere.push('o.delivery_partner_id = ?');
    baseParams.push(dp.id);
  } else if (!canViewAll) {
    baseWhere.push('o.customer_id = ?');
    baseParams.push(req.user.id);
  }

  const where = [...baseWhere];
  const params = [...baseParams];

  if (search && String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    where.push('(LOWER(o.order_number) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.phone) LIKE ?)');
    params.push(q, q, q);
  }
  if (section === 'live') {
    where.push(`o.status NOT IN ('delivered', 'cancelled') AND o.workflow_stage IN ('pending_availability', 'order_confirmed', 'packing_in_progress', 'packed_ready')`);
  } else if (section === 'rider_assigned') {
    where.push(`o.status NOT IN ('delivered', 'cancelled') AND (o.workflow_stage IN ('rider_assigned', 'out_for_delivery') OR o.delivery_partner_id IS NOT NULL)`);
  } else if (section === 'completed') {
    where.push(`o.status = 'delivered'`);
  } else if (section === 'cancelled') {
    where.push(`o.status = 'cancelled'`);
  }
  if (workflowStage && workflowStage !== 'all') {
    if (workflowStage === 'out_of_stock') {
      where.push(`o.availability_status = 'out_of_stock' AND o.status NOT IN ('delivered', 'cancelled')`);
    } else {
      where.push('o.workflow_stage = ?');
      params.push(String(workflowStage));
    }
  }
  if (status && status !== 'all') {
    where.push('o.status = ?');
    params.push(String(status));
  }
  if (paymentStatus && paymentStatus !== 'all') {
    where.push('o.payment_status = ?');
    params.push(String(paymentStatus));
  }
  if (dateFrom) {
    where.push('date(o.created_at) >= date(?)');
    params.push(String(dateFrom));
  }
  if (dateTo) {
    where.push('date(o.created_at) <= date(?)');
    params.push(String(dateTo));
  }

  const baseWhereSql = baseWhere.length > 0 ? `WHERE ${baseWhere.join(' AND ')}` : '';
  const countRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN o.status NOT IN ('delivered', 'cancelled') AND o.workflow_stage IN ('pending_availability', 'order_confirmed', 'packing_in_progress', 'packed_ready') THEN 1 ELSE 0 END) AS live_cnt,
         SUM(CASE WHEN o.status NOT IN ('delivered', 'cancelled') AND (o.workflow_stage IN ('rider_assigned', 'out_for_delivery') OR o.delivery_partner_id IS NOT NULL) THEN 1 ELSE 0 END) AS rider_cnt,
         SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) AS completed_cnt,
         SUM(CASE WHEN o.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_cnt
       FROM orders o
       ${baseWhereSql}`
    )
    .get(...baseParams);

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
       FROM orders o
       JOIN users u ON u.id = o.customer_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       ${whereSql}
       ORDER BY o.created_at DESC, o.id DESC`
    )
    .all(...params);

  return res.json({
    orders: rows.map((r) => formatOrderRow(db, r)),
    counts: {
      live: Number(countRow?.live_cnt || 0),
      riderAssigned: Number(countRow?.rider_cnt || 0),
      completed: Number(countRow?.completed_cnt || 0),
      cancelled: Number(countRow?.cancelled_cnt || 0),
    },
  });
});

router.get('/orders/:orderNumber', requireAuth, (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
       FROM orders o
       JOIN users u ON u.id = o.customer_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       WHERE o.order_number = ?`
    )
    .get(req.params.orderNumber);

  if (!row) return res.status(404).json({ error: 'Order not found.' });

  const canViewAll =
    hasPermission(req.user, 'orders:view') ||
    hasPermission(req.user, 'orders:manage') ||
    hasPermission(req.user, 'delivery:manage');
  const isRider = !canViewAll && hasPermission(req.user, 'delivery:rider');
  const dpRow = isRider ? db.prepare(`SELECT id FROM delivery_partners WHERE user_id = ?`).get(req.user.id) : null;
  const riderOwnsOrder = isRider && dpRow && row.delivery_partner_id === dpRow.id;

  if (!canViewAll && !riderOwnsOrder && row.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this order.' });
  }

  return res.json({ order: formatOrderRow(db, row) });
});

// Cancel order (Customer for own order, or Owner/Admin. Strictly blocked for Order Viewer!)
router.post('/orders/:orderNumber/cancel', requireAuth, (req, res) => {
  if (req.user.role === ROLES.ORDER_VIEWER) {
    return res.status(403).json({ error: 'Order Viewer is strictly read-only and cannot modify orders.' });
  }
  const canManageOrders = hasPermission(req.user, 'orders:manage');
  if (!canManageOrders && req.user.role !== ROLES.CUSTOMER) {
    return res.status(403).json({ error: 'Only customers or authorized staff can cancel orders.' });
  }

  const { reason = 'Cancelled by request' } = req.body || {};
  const db = getDb();

  const result = withTransaction(db, () => {
    const order = db
      .prepare(`SELECT * FROM orders WHERE order_number = ?`)
      .get(req.params.orderNumber);
    if (!order) return { status: 404, body: { error: 'Order not found.' } };

    if (req.user.role === ROLES.CUSTOMER && order.customer_id !== req.user.id) {
      return { status: 403, body: { error: 'You can only cancel your own orders.' } };
    }
    if (order.status === 'delivered' || order.status === 'cancelled') {
      return {
        status: 400,
        body: { error: `Cannot cancel an order that is already ${order.status}.` },
      };
    }

    const newPaymentStatus = order.payment_status === 'paid' ? 'refunded' : order.payment_status;
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE orders
       SET status = 'cancelled', workflow_stage = 'cancelled', payment_status = ?, cancellation_reason = ?, cancelled_by = ?, stage_updated_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(newPaymentStatus, String(reason), req.user.id, nowIso, nowIso, order.id);

    // Restore stock for cancelled order
    const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(order.id);
    for (const item of items) {
      const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(item.product_id);
      if (prod) {
        const prev = Number(prod.stock_qty);
        const next = prev + Number(item.quantity);
        db.prepare(`UPDATE products SET stock_qty = ?, is_in_stock = 1, updated_at = datetime('now') WHERE id = ?`).run(
          next,
          prod.id
        );
        db.prepare(
          `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name)
           VALUES (?, ?, ?, ?, 'Order cancelled restock', ?, ?, ?)`
        ).run(prod.id, item.quantity, prev, next, order.order_number, req.user.id, req.user.name);
      }
    }

    db.prepare(
      `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by)
       VALUES (?, 'cancelled', 'Order Cancelled', ?, ?)`
    ).run(order.id, String(reason), req.user.id);

    createNotification(db, {
      userId: order.customer_id,
      type: 'order',
      title: `Order ${order.order_number} cancelled`,
      message:
        newPaymentStatus === 'refunded'
          ? `Order cancelled (${reason}). Payment refund initiated.`
          : `Order cancelled (${reason}).`,
      linkPath: `/track/${order.order_number}`,
    });

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'ORDER_CANCELLED',
      entityType: 'order',
      entityId: order.order_number,
      details: { reason },
    });

    const fullRow = db
      .prepare(
        `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
         FROM orders o
         JOIN users u ON u.id = o.customer_id
         LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
         WHERE o.id = ?`
      )
      .get(order.id);

    return { status: 200, body: { order: formatOrderRow(db, fullRow) } };
  });

  return res.status(result.status).json(result.body);
});

// Delivery Management: assign partner & update status (Owner/Admin or Inventory Manager; NEVER Order Viewer)
router.patch(
  '/orders/:orderNumber/delivery',
  requireAnyPermission('delivery:manage', 'delivery:rider', 'inventory:manage'),
  (req, res) => {
    const { status, deliveryPartnerId, estimatedDeliveryMins, note } = req.body || {};
    const validStatuses = ['confirmed', 'packed', 'out_for_delivery', 'delivered'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid delivery status.' });
    }

    const db = getDb();
    const canDispatch = hasPermission(req.user, 'delivery:manage') || hasPermission(req.user, 'inventory:manage');
    const riderPartner = !canDispatch
      ? db.prepare(`SELECT id FROM delivery_partners WHERE user_id = ?`).get(req.user.id)
      : null;

    const result = withTransaction(db, () => {
      const order = db
        .prepare(`SELECT * FROM orders WHERE order_number = ?`)
        .get(req.params.orderNumber);
      if (!order) return { status: 404, body: { error: 'Order not found.' } };
      if (!canDispatch && (!riderPartner || order.delivery_partner_id !== riderPartner.id)) {
        return { status: 403, body: { error: 'Riders can only update deliveries assigned to them.' } };
      }
      if (order.status === 'cancelled') {
        return { status: 400, body: { error: 'Cannot update delivery for a cancelled order.' } };
      }

      const nextStatus = status || order.status;
      const nextPartner =
        canDispatch && deliveryPartnerId !== undefined
          ? deliveryPartnerId
            ? Number(deliveryPartnerId)
            : null
          : order.delivery_partner_id;
      const nextEta =
        estimatedDeliveryMins !== undefined
          ? Math.max(0, Number(estimatedDeliveryMins))
          : nextStatus === 'delivered'
          ? 0
          : order.estimated_delivery_mins;

      const nextPayStatus =
        nextStatus === 'delivered' && order.payment_method === 'COD' ? 'paid' : order.payment_status;
      const nowIso = new Date().toISOString();
      const syncedStage =
        nextStatus === 'delivered'
          ? 'delivered'
          : nextStatus === 'out_for_delivery'
          ? 'out_for_delivery'
          : nextPartner
          ? 'rider_assigned'
          : nextStatus === 'packed'
          ? 'packed_ready'
          : order.workflow_stage;

      db.prepare(
        `UPDATE orders
         SET status = ?, workflow_stage = ?, availability_status = 'available', delivery_partner_id = ?, estimated_delivery_mins = ?, payment_status = ?, stage_updated_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextStatus, syncedStage, nextPartner, nextEta, nextPayStatus, nowIso, nowIso, order.id);

      const titleMap = {
        confirmed: 'Order Confirmed',
        packed: 'Packed & Quality Checked',
        out_for_delivery: 'Out for Delivery',
        delivered: 'Delivered to Doorstep',
      };

      const partnerRow = nextPartner
        ? db.prepare(`SELECT name FROM delivery_partners WHERE id = ?`).get(nextPartner)
        : null;

      const defaultDesc =
        note ||
        (nextStatus === 'out_for_delivery' && partnerRow
          ? `${partnerRow.name} picked up your order · ETA ${nextEta} mins`
          : nextStatus === 'delivered'
          ? 'Delivered safely to customer doorstep'
          : `Status updated to ${titleMap[nextStatus]}`);

      db.prepare(
        `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by)
         VALUES (?, ?, ?, ?, ?)`
      ).run(order.id, nextStatus, titleMap[nextStatus] || nextStatus, defaultDesc, req.user.id);

      createNotification(db, {
        userId: order.customer_id,
        type: 'delivery',
        title: `Order ${order.order_number}: ${titleMap[nextStatus]}`,
        message: defaultDesc,
        linkPath: `/track/${order.order_number}`,
      });

      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'DELIVERY_UPDATED',
        entityType: 'order',
        entityId: order.order_number,
        details: { status: nextStatus, deliveryPartnerId: nextPartner, estimatedDeliveryMins: nextEta },
      });

      const fullRow = db
        .prepare(
          `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                  dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
           FROM orders o
           JOIN users u ON u.id = o.customer_id
           LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
           WHERE o.id = ?`
        )
        .get(order.id);

      return { status: 200, body: { order: formatOrderRow(db, fullRow) } };
    });

    return res.status(result.status).json(result.body);
  }
);

// Rush-hour Order Fulfillment Workflow (Step 1 Availability -> Step 2 Packing -> Rider -> Delivery)
router.post(
  '/orders/:orderNumber/workflow',
  requireAnyPermission('orders:process', 'orders:manage', 'delivery:manage', 'inventory:manage'),
  (req, res) => {
    const {
      action,
      expectedStage,
      outOfStockItemIds = [],
      note = '',
      deliveryPartnerId,
    } = req.body || {};

    const validActions = [
      'confirm_availability',
      'flag_out_of_stock',
      'cancel_out_of_stock',
      'start_packing',
      'complete_packing',
      'assign_rider',
      'out_for_delivery',
      'mark_delivered',
    ];
    if (!validActions.includes(action)) {
      return res.status(400).json({ error: 'Invalid workflow action.' });
    }

    const db = getDb();
    const result = withTransaction(db, () => {
      const order = db
        .prepare(`SELECT * FROM orders WHERE order_number = ?`)
        .get(req.params.orderNumber);
      if (!order) return { status: 404, body: { error: 'Order not found.' } };

      if (order.status === 'cancelled' || order.status === 'delivered') {
        return {
          status: 400,
          body: { error: `Order is already ${order.status} and cannot be modified.` },
        };
      }

      const currentStage = order.workflow_stage || 'pending_availability';
      if (expectedStage && currentStage !== expectedStage) {
        return {
          status: 409,
          body: {
            code: 'STAGE_CONFLICT',
            error: `Order was already updated (${currentStage.replace(/_/g, ' ')}). Live queue refreshed.`,
          },
        };
      }

      const nowIso = new Date().toISOString();

      if (action === 'confirm_availability') {
        if (!['pending_availability', 'order_confirmed'].includes(currentStage)) {
          return { status: 400, body: { error: 'Availability is already confirmed for this order.' } };
        }
        const upd = db
          .prepare(
            `UPDATE orders
             SET availability_status = 'available',
                 workflow_stage = 'order_confirmed',
                 status = 'confirmed',
                 availability_confirmed_at = ?,
                 availability_confirmed_by = ?,
                 availability_confirmed_by_name = ?,
                 out_of_stock_items_json = '[]',
                 out_of_stock_note = '',
                 stage_updated_at = ?,
                 updated_at = ?
             WHERE id = ? AND workflow_stage = ?`
          )
          .run(nowIso, req.user.id, req.user.name, nowIso, nowIso, order.id, currentStage);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already updated by another staff member.' } };
        }

        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'confirmed', 'Order Confirmed', ?, ?, ?)`
        ).run(order.id, `All ordered products confirmed available by ${req.user.name}`, req.user.id, nowIso);

        createNotification(db, {
          userId: order.customer_id,
          type: 'order',
          title: `Order ${order.order_number} confirmed`,
          message: 'Store confirmed product availability and is preparing to pack your order.',
          linkPath: `/track/${order.order_number}`,
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_AVAILABILITY_CONFIRMED',
          entityType: 'order',
          entityId: order.order_number,
          details: {},
        });
      } else if (action === 'flag_out_of_stock') {
        if (!['pending_availability', 'order_confirmed'].includes(currentStage)) {
          return {
            status: 400,
            body: { error: 'Out-of-stock must be handled before packing begins.' },
          };
        }
        const items = db.prepare(`SELECT id, product_id, product_name FROM order_items WHERE order_id = ?`).all(order.id);
        const flaggedIds = Array.isArray(outOfStockItemIds) && outOfStockItemIds.length > 0
          ? outOfStockItemIds.map(Number)
          : items.map((i) => i.id);
        const flaggedNames = items.filter((i) => flaggedIds.includes(i.id)).map((i) => i.product_name);
        const noteText = String(note || '').trim() || `Out of stock: ${flaggedNames.join(', ') || 'Selected items'}`;

        db.prepare(
          `UPDATE orders
           SET availability_status = 'out_of_stock',
               workflow_stage = 'pending_availability',
               status = 'confirmed',
               out_of_stock_items_json = ?,
               out_of_stock_note = ?,
               stage_updated_at = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(JSON.stringify(flaggedIds), noteText, nowIso, nowIso, order.id);

        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'confirmed', 'Stock Issue Flagged', ?, ?, ?)`
        ).run(order.id, noteText, req.user.id, nowIso);

        createNotification(db, {
          userId: order.customer_id,
          type: 'order',
          title: `Stock alert for Order ${order.order_number}`,
          message: noteText,
          linkPath: `/track/${order.order_number}`,
        });
        createNotification(db, {
          targetRole: 'inventory_manager',
          type: 'low_stock',
          title: `Out-of-stock flagged on ${order.order_number}`,
          message: noteText,
          linkPath: '/dashboard/inventory',
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_OUT_OF_STOCK_FLAGGED',
          entityType: 'order',
          entityId: order.order_number,
          details: { flaggedIds, note: noteText },
        });
      } else if (action === 'cancel_out_of_stock') {
        if (order.availability_status !== 'out_of_stock' && currentStage !== 'pending_availability') {
          return { status: 400, body: { error: 'Only pending/out-of-stock orders can be cancelled here.' } };
        }
        const reason = String(note || '').trim() || order.out_of_stock_note || 'Cancelled due to out-of-stock item(s)';
        const newPaymentStatus = order.payment_status === 'paid' ? 'refunded' : order.payment_status;
        db.prepare(
          `UPDATE orders
           SET status = 'cancelled',
               workflow_stage = 'cancelled',
               payment_status = ?,
               cancellation_reason = ?,
               cancelled_by = ?,
               stage_updated_at = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(newPaymentStatus, reason, req.user.id, nowIso, nowIso, order.id);

        const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(order.id);
        for (const item of items) {
          const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(item.product_id);
          if (prod) {
            const prev = Number(prod.stock_qty);
            const next = prev + Number(item.quantity);
            db.prepare(`UPDATE products SET stock_qty = ?, is_in_stock = 1, updated_at = datetime('now') WHERE id = ?`).run(
              next,
              prod.id
            );
            db.prepare(
              `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name)
               VALUES (?, ?, ?, ?, 'Order cancelled (out-of-stock handling)', ?, ?, ?)`
            ).run(prod.id, item.quantity, prev, next, order.order_number, req.user.id, req.user.name);
          }
        }

        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'cancelled', 'Order Cancelled', ?, ?, ?)`
        ).run(order.id, reason, req.user.id, nowIso);

        createNotification(db, {
          userId: order.customer_id,
          type: 'order',
          title: `Order ${order.order_number} cancelled`,
          message:
            newPaymentStatus === 'refunded'
              ? `${reason}. Full refund has been initiated.`
              : reason,
          linkPath: `/track/${order.order_number}`,
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_CANCELLED_OUT_OF_STOCK',
          entityType: 'order',
          entityId: order.order_number,
          details: { reason },
        });
      } else if (action === 'start_packing') {
        if (order.availability_status !== 'available' || currentStage !== 'order_confirmed') {
          return {
            status: 400,
            body: { error: 'Confirm product availability (YES, AVAILABLE) before starting packing.' },
          };
        }
        const upd = db
          .prepare(
            `UPDATE orders
             SET workflow_stage = 'packing_in_progress', status = 'confirmed', stage_updated_at = ?, updated_at = ?
             WHERE id = ? AND workflow_stage = 'order_confirmed'`
          )
          .run(nowIso, nowIso, order.id);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already moved by another staff member.' } };
        }
        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'confirmed', 'Packing in Progress', ?, ?, ?)`
        ).run(order.id, `Packing started by ${req.user.name}`, req.user.id, nowIso);
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_PACKING_STARTED',
          entityType: 'order',
          entityId: order.order_number,
          details: {},
        });
      } else if (action === 'complete_packing') {
        if (order.availability_status !== 'available' || currentStage !== 'packing_in_progress') {
          return {
            status: 400,
            body: { error: 'Order must be in Packing in Progress before marking Packed & Ready.' },
          };
        }
        const upd = db
          .prepare(
            `UPDATE orders
             SET workflow_stage = 'packed_ready', status = 'packed', stage_updated_at = ?, updated_at = ?
             WHERE id = ? AND workflow_stage = 'packing_in_progress'`
          )
          .run(nowIso, nowIso, order.id);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already moved by another staff member.' } };
        }
        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'packed', 'Packed & Ready', ?, ?, ?)`
        ).run(order.id, `Order sealed and ready for rider dispatch (${req.user.name})`, req.user.id, nowIso);

        createNotification(db, {
          userId: order.customer_id,
          type: 'delivery',
          title: `Order ${order.order_number} packed & ready`,
          message: 'Your groceries are packed and awaiting rider pickup.',
          linkPath: `/track/${order.order_number}`,
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_PACKED',
          entityType: 'order',
          entityId: order.order_number,
          details: {},
        });
      } else if (action === 'assign_rider') {
        if (currentStage !== 'packed_ready') {
          return {
            status: 400,
            body: { error: 'Rider assignment is only allowed after packing is completed.' },
          };
        }
        if (!deliveryPartnerId) {
          return { status: 400, body: { error: 'Select a delivery rider to assign.' } };
        }
        const partner = db.prepare(`SELECT * FROM delivery_partners WHERE id = ?`).get(Number(deliveryPartnerId));
        if (!partner) return { status: 404, body: { error: 'Selected delivery rider not found.' } };

        const upd = db
          .prepare(
            `UPDATE orders
             SET delivery_partner_id = ?, workflow_stage = 'rider_assigned', status = 'packed', stage_updated_at = ?, updated_at = ?
             WHERE id = ? AND workflow_stage = 'packed_ready'`
          )
          .run(partner.id, nowIso, nowIso, order.id);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already assigned by another staff member.' } };
        }

        const msg = `${partner.name} (${partner.vehicle_no}) assigned for delivery`;
        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'packed', 'Rider Assigned', ?, ?, ?)`
        ).run(order.id, msg, req.user.id, nowIso);

        createNotification(db, {
          userId: order.customer_id,
          type: 'delivery',
          title: `Rider assigned for Order ${order.order_number}`,
          message: msg,
          linkPath: `/track/${order.order_number}`,
        });
        if (partner.user_id) {
          createNotification(db, {
            userId: partner.user_id,
            type: 'delivery',
            title: `New delivery assigned: ${order.order_number}`,
            message: 'Packed order ready at Sudhir Super Shop Dhule for pickup.',
            linkPath: '/dashboard/rider',
          });
        }
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_RIDER_ASSIGNED',
          entityType: 'order',
          entityId: order.order_number,
          details: { deliveryPartnerId: partner.id, riderName: partner.name },
        });
      } else if (action === 'out_for_delivery') {
        if (currentStage !== 'rider_assigned' || !order.delivery_partner_id) {
          return { status: 400, body: { error: 'Assign a rider before marking Out for Delivery.' } };
        }
        const partner = db.prepare(`SELECT name FROM delivery_partners WHERE id = ?`).get(order.delivery_partner_id);
        const upd = db
          .prepare(
            `UPDATE orders
             SET workflow_stage = 'out_for_delivery', status = 'out_for_delivery', stage_updated_at = ?, updated_at = ?
             WHERE id = ? AND workflow_stage = 'rider_assigned'`
          )
          .run(nowIso, nowIso, order.id);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already dispatched.' } };
        }
        const desc = `${partner?.name || 'Rider'} is on the way · ETA ${order.estimated_delivery_mins || 10} mins`;
        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'out_for_delivery', 'Out for Delivery', ?, ?, ?)`
        ).run(order.id, desc, req.user.id, nowIso);
        createNotification(db, {
          userId: order.customer_id,
          type: 'delivery',
          title: `Order ${order.order_number} is Out for Delivery`,
          message: desc,
          linkPath: `/track/${order.order_number}`,
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_OUT_FOR_DELIVERY',
          entityType: 'order',
          entityId: order.order_number,
          details: {},
        });
      } else if (action === 'mark_delivered') {
        if (currentStage !== 'out_for_delivery') {
          return { status: 400, body: { error: 'Order must be Out for Delivery before marking Delivered.' } };
        }
        const nextPayStatus = order.payment_method === 'COD' ? 'paid' : order.payment_status;
        const upd = db
          .prepare(
            `UPDATE orders
             SET workflow_stage = 'delivered', status = 'delivered', estimated_delivery_mins = 0, payment_status = ?, stage_updated_at = ?, updated_at = ?
             WHERE id = ? AND workflow_stage = 'out_for_delivery'`
          )
          .run(nextPayStatus, nowIso, nowIso, order.id);
        if (upd.changes === 0) {
          return { status: 409, body: { code: 'STAGE_CONFLICT', error: 'Order already marked delivered.' } };
        }
        db.prepare(
          `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
           VALUES (?, 'delivered', 'Delivered to Doorstep', 'Delivered safely to customer doorstep', ?, ?)`
        ).run(order.id, req.user.id, nowIso);
        createNotification(db, {
          userId: order.customer_id,
          type: 'delivery',
          title: `Order ${order.order_number} delivered`,
          message: 'Thank you for shopping with Sudhir Super Shop Dhule!',
          linkPath: `/track/${order.order_number}`,
        });
        logAudit(db, {
          actorId: req.user.id,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'ORDER_DELIVERED',
          entityType: 'order',
          entityId: order.order_number,
          details: { paymentStatus: nextPayStatus },
        });
      }

      const fullRow = db
        .prepare(
          `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                  dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
           FROM orders o
           JOIN users u ON u.id = o.customer_id
           LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
           WHERE o.id = ?`
        )
        .get(order.id);

      return { status: 200, body: { order: formatOrderRow(db, fullRow) } };
    });

    return res.status(result.status).json(result.body);
  }
);

router.get('/delivery-partners', requireAuth, (req, res) => {
  const db = getDb();
  const partners = db.prepare(`SELECT * FROM delivery_partners ORDER BY id ASC`).all();
  return res.json({ partners });
});

router.post('/delivery-partners', requireAnyPermission('delivery:manage', 'riders:manage'), (req, res) => {
  const { name, phone, vehicleNo } = req.body || {};
  if (!name || !phone || !vehicleNo) {
    return res.status(400).json({ error: 'Name, phone, and vehicleNo are required.' });
  }
  const db = getDb();
  const info = db
    .prepare(`INSERT INTO delivery_partners (name, phone, vehicle_no) VALUES (?, ?, ?)`)
    .run(String(name).trim(), String(phone).trim(), String(vehicleNo).trim());
  return res.status(201).json({
    partner: db.prepare(`SELECT * FROM delivery_partners WHERE id = ?`).get(info.lastInsertRowid),
  });
});

function canAccessOrderChat(db, user, order) {
  if (!order) return false;
  if (order.customer_id === user.id) return true;
  if (
    hasPermission(user, 'orders:view') ||
    hasPermission(user, 'orders:process') ||
    hasPermission(user, 'orders:manage') ||
    hasPermission(user, 'delivery:manage')
  ) {
    return true;
  }
  if (hasPermission(user, 'delivery:rider') && order.delivery_partner_id) {
    const dp = db.prepare(`SELECT user_id FROM delivery_partners WHERE id = ?`).get(order.delivery_partner_id);
    if (dp && dp.user_id === user.id) return true;
  }
  return false;
}

// Live Chat messages for an order (Customer <-> Assigned Rider / Store Staff)
router.get('/orders/:orderNumber/chat', requireAuth, (req, res) => {
  const db = getDb();
  const order = db
    .prepare(`SELECT * FROM orders WHERE order_number = ?`)
    .get(req.params.orderNumber);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (!canAccessOrderChat(db, req.user, order)) {
    return res.status(403).json({ error: 'Not authorized to view order chat.' });
  }
  const messages = db
    .prepare(
      `SELECT id, order_id, sender_id, sender_role, sender_name, message, created_at
       FROM order_chat_messages
       WHERE order_id = ?
       ORDER BY id ASC`
    )
    .all(order.id);
  return res.json({ messages });
});

router.post('/orders/:orderNumber/chat', requireAuth, (req, res) => {
  const messageText = String(req.body?.message || '').trim();
  if (!messageText || messageText.length > 500) {
    return res.status(400).json({ error: 'Message must be between 1 and 500 characters.' });
  }
  const db = getDb();
  const order = db
    .prepare(`SELECT * FROM orders WHERE order_number = ?`)
    .get(req.params.orderNumber);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (!canAccessOrderChat(db, req.user, order)) {
    return res.status(403).json({ error: 'Not authorized to post in order chat.' });
  }

  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO order_chat_messages (order_id, sender_id, sender_role, sender_name, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(order.id, req.user.id, req.user.role, req.user.name, messageText, nowIso);

  const created = db
    .prepare(`SELECT id, order_id, sender_id, sender_role, sender_name, message, created_at FROM order_chat_messages WHERE id = ?`)
    .get(info.lastInsertRowid);

  // Notify the other party when chat message arrives
  if (req.user.id === order.customer_id && order.delivery_partner_id) {
    const dp = db.prepare(`SELECT user_id FROM delivery_partners WHERE id = ?`).get(order.delivery_partner_id);
    if (dp?.user_id) {
      createNotification(db, {
        userId: dp.user_id,
        type: 'chat',
        title: `Message on ${order.order_number}`,
        message: `${req.user.name}: ${messageText}`,
        linkPath: '/dashboard/rider',
      });
    }
  } else if (req.user.id !== order.customer_id) {
    createNotification(db, {
      userId: order.customer_id,
      type: 'chat',
      title: `Delivery update on ${order.order_number}`,
      message: `${req.user.name}: ${messageText}`,
      linkPath: `/track/${order.order_number}?view=chat`,
    });
  }

  return res.status(201).json({ message: created });
});

// Add Delivery Partner Tip (Customer)
router.post('/orders/:orderNumber/tip', requireAuth, (req, res) => {
  const tipAmount = Number(req.body?.amount || 0);
  if (!Number.isFinite(tipAmount) || tipAmount <= 0 || tipAmount > 500) {
    return res.status(400).json({ error: 'Tip amount must be between ₹1 and ₹500.' });
  }
  const db = getDb();
  const order = db
    .prepare(`SELECT * FROM orders WHERE order_number = ?`)
    .get(req.params.orderNumber);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (order.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the customer who placed the order can add a partner tip.' });
  }
  if (order.status === 'cancelled') {
    return res.status(400).json({ error: 'Cannot tip a cancelled order.' });
  }

  db.prepare(
    `UPDATE orders SET partner_tip = COALESCE(partner_tip, 0) + ?, updated_at = datetime('now') WHERE id = ?`
  ).run(tipAmount, order.id);

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'PARTNER_TIP_ADDED',
    entityType: 'order',
    entityId: order.order_number,
    details: { tipAmount },
  });

  const fullRow = db
    .prepare(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              dp.name AS dp_name, dp.phone AS dp_phone, dp.vehicle_no AS dp_vehicle, dp.rating AS dp_rating
       FROM orders o
       JOIN users u ON u.id = o.customer_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       WHERE o.id = ?`
    )
    .get(order.id);
  return res.json({ order: formatOrderRow(db, fullRow) });
});

export default router;

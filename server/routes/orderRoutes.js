import express from 'express';
import {
  getDb,
  withTransaction,
  applyDueScheduledPrices,
  isProductExpired,
  isProductAvailableForPurchase,
  generateUniqueOrderNumber,
  createNotification,
  logAudit,
} from '../db.js';
import { ROLES, requireAuth, requireRole } from '../auth.js';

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
    handlingFee: Number(orderRow.handling_fee),
    totalAmount: Number(orderRow.total_amount),
    status: orderRow.status,
    deliveryPartnerId: orderRow.delivery_partner_id,
    deliveryPartner: orderRow.dp_name
      ? {
          id: orderRow.delivery_partner_id,
          name: orderRow.dp_name,
          phone: orderRow.dp_phone,
          vehicleNo: orderRow.dp_vehicle,
          rating: orderRow.dp_rating,
        }
      : null,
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
      unitPrice: Number(it.unit_price),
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

      // 1. Validate availability, expiry, and stock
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

        const livePrice = Number(row.selling_price);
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

      const subtotal = Number(
        cartRows.reduce((sum, r) => sum + Number(r.selling_price) * Number(r.quantity), 0).toFixed(2)
      );
      const handlingFee = 4;
      const totalAmount = Number((subtotal + handlingFee).toFixed(2));
      const paymentStatus = paymentMethod === 'COD' ? 'pending' : 'paid';
      const orderNumber = generateUniqueOrderNumber(db);

      // Assign an available delivery partner automatically if one exists
      const partner = db
        .prepare(`SELECT * FROM delivery_partners WHERE is_available = 1 ORDER BY id ASC LIMIT 1`)
        .get();

      const orderInfo = db
        .prepare(
          `INSERT INTO orders (
            order_number, customer_id, delivery_address_json, payment_method, payment_status,
            subtotal, handling_fee, total_amount, status, delivery_partner_id, estimated_delivery_mins
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, 10)`
        )
        .run(
          orderNumber,
          req.user.id,
          JSON.stringify(resolvedAddress),
          paymentMethod,
          paymentStatus,
          subtotal,
          handlingFee,
          totalAmount,
          partner ? partner.id : null
        );

      const orderId = orderInfo.lastInsertRowid;

      const insertItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, pack_size, image_url, quantity,
          unit_mrp, unit_price, line_total, is_refundable, is_exchangeable, return_policy_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        const lineTotal = Number((Number(row.selling_price) * Number(row.quantity)).toFixed(2));
        insertItem.run(
          orderId,
          row.product_id,
          row.name,
          row.pack_size,
          row.image_url,
          row.quantity,
          row.mrp,
          row.selling_price,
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

// List orders (Customer sees own; Staff roles with view access see all with filters)
router.get('/orders', requireAuth, (req, res) => {
  const db = getDb();
  const { search, status, paymentStatus, dateFrom, dateTo } = req.query;

  const canViewAll = [
    ROLES.ORDER_VIEWER,
    ROLES.INVENTORY_MANAGER,
    ROLES.CUSTOMER_SUPPORT,
    ROLES.OWNER_ADMIN,
  ].includes(req.user.role);

  if (!canViewAll && req.user.role !== ROLES.CUSTOMER) {
    return res.status(403).json({ error: 'Not authorized to view orders.' });
  }

  const where = [];
  const params = [];

  if (!canViewAll) {
    where.push('o.customer_id = ?');
    params.push(req.user.id);
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    where.push('(LOWER(o.order_number) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.phone) LIKE ?)');
    params.push(q, q, q);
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

  return res.json({ orders: rows.map((r) => formatOrderRow(db, r)) });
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

  const canViewAll = [
    ROLES.ORDER_VIEWER,
    ROLES.INVENTORY_MANAGER,
    ROLES.CUSTOMER_SUPPORT,
    ROLES.OWNER_ADMIN,
  ].includes(req.user.role);

  if (!canViewAll && row.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this order.' });
  }

  return res.json({ order: formatOrderRow(db, row) });
});

// Cancel order (Customer for own order, or Owner/Admin. Strictly blocked for Order Viewer!)
router.post('/orders/:orderNumber/cancel', requireAuth, (req, res) => {
  if (req.user.role === ROLES.ORDER_VIEWER) {
    return res.status(403).json({ error: 'Order Viewer is strictly read-only and cannot modify orders.' });
  }
  if (![ROLES.CUSTOMER, ROLES.OWNER_ADMIN].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only customers or Owner/Admin can cancel orders.' });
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
    db.prepare(
      `UPDATE orders
       SET status = 'cancelled', payment_status = ?, cancellation_reason = ?, cancelled_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(newPaymentStatus, String(reason), req.user.id, order.id);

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
  requireRole(ROLES.OWNER_ADMIN, ROLES.INVENTORY_MANAGER),
  (req, res) => {
    const { status, deliveryPartnerId, estimatedDeliveryMins, note } = req.body || {};
    const validStatuses = ['confirmed', 'packed', 'out_for_delivery', 'delivered'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid delivery status.' });
    }

    const db = getDb();
    const result = withTransaction(db, () => {
      const order = db
        .prepare(`SELECT * FROM orders WHERE order_number = ?`)
        .get(req.params.orderNumber);
      if (!order) return { status: 404, body: { error: 'Order not found.' } };
      if (order.status === 'cancelled') {
        return { status: 400, body: { error: 'Cannot update delivery for a cancelled order.' } };
      }

      const nextStatus = status || order.status;
      const nextPartner =
        deliveryPartnerId !== undefined ? (deliveryPartnerId ? Number(deliveryPartnerId) : null) : order.delivery_partner_id;
      const nextEta =
        estimatedDeliveryMins !== undefined
          ? Math.max(0, Number(estimatedDeliveryMins))
          : nextStatus === 'delivered'
          ? 0
          : order.estimated_delivery_mins;

      const nextPayStatus =
        nextStatus === 'delivered' && order.payment_method === 'COD' ? 'paid' : order.payment_status;

      db.prepare(
        `UPDATE orders
         SET status = ?, delivery_partner_id = ?, estimated_delivery_mins = ?, payment_status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, nextPartner, nextEta, nextPayStatus, order.id);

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

router.get('/delivery-partners', requireAuth, (req, res) => {
  const db = getDb();
  const partners = db.prepare(`SELECT * FROM delivery_partners ORDER BY id ASC`).all();
  return res.json({ partners });
});

router.post('/delivery-partners', requireRole(ROLES.OWNER_ADMIN), (req, res) => {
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

export default router;

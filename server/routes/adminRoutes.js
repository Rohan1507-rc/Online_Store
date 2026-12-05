import express from 'express';
import { getDb, logAudit } from '../db.js';
import {
  ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  ALL_PERMISSIONS,
  PERMISSION_CATALOG,
  hashPassword,
  sanitizeUser,
  requireRole,
} from '../auth.js';

const router = express.Router();

router.use(requireRole(ROLES.OWNER_ADMIN));

// Role metadata (database-backed system + custom roles)
router.get('/roles', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM roles ORDER BY is_system DESC, name ASC`).all();
  return res.json({
    roles: rows.map((r) => ({
      role: r.slug,
      label: r.name,
      description: r.description,
      isSystem: Number(r.is_system) === 1,
      defaultPermissions: JSON.parse(r.permissions_json || '[]'),
    })),
    allPermissions: ALL_PERMISSIONS,
    permissionCatalog: PERMISSION_CATALOG,
  });
});

// List users / employees
router.get('/users', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM users ORDER BY id ASC`).all();
  return res.json({ users: rows.map((r) => sanitizeUser(r, db)) });
});

// Owner HR Account Management
router.get('/hr', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM users WHERE role = 'hr' ORDER BY id DESC`)
    .all();
  return res.json({ hrAccounts: rows.map((r) => sanitizeUser(r, db)) });
});

router.post('/hr', (req, res) => {
  const { name, email, phone, address = '', password, canCreateHr = false } = req.body || {};
  if (!name || !email || !phone || !password) {
    return res.status(400).json({ error: 'Name, email, phone, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const db = getDb();
  const exists = db.prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (exists) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = 'hr'`).get();
  const perms = roleRow ? JSON.parse(roleRow.permissions_json || '[]') : DEFAULT_ROLE_PERMISSIONS.hr;

  const info = db
    .prepare(
      `INSERT INTO users (
        name, email, phone, address, password_hash, role, permissions_json,
        is_active, can_create_hr, created_by, membership_tier
      ) VALUES (?, ?, ?, ?, ?, 'hr', ?, 1, ?, ?, 'HR')`
    )
    .run(
      String(name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(address).trim(),
      hashPassword(String(password)),
      JSON.stringify(perms),
      canCreateHr ? 1 : 0,
      req.user.id
    );

  const created = sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(info.lastInsertRowid), db);
  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'HR_ACCOUNT_CREATED',
    entityType: 'user',
    entityId: created.id,
    details: { email: created.email, canCreateHr: created.canCreateHr },
  });

  return res.status(201).json({ hrAccount: created });
});

router.patch('/hr/:id', (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const target = db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'hr'`).get(uid);
  if (!target) return res.status(404).json({ error: 'HR account not found.' });

  const { isActive, canCreateHr, revoke = false } = req.body || {};

  if (revoke) {
    db.prepare(
      `UPDATE users SET is_active = 0, can_create_hr = 0, permissions_json = '[]', updated_at = datetime('now') WHERE id = ?`
    ).run(uid);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'HR_STATUS_CHANGED',
      entityType: 'user',
      entityId: uid,
      details: { email: target.email, revoked: true },
    });
    return res.json({ hrAccount: sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db) });
  }

  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : target.is_active;
  const nextCanCreate = canCreateHr !== undefined ? (canCreateHr ? 1 : 0) : target.can_create_hr;

  db.prepare(
    `UPDATE users SET is_active = ?, can_create_hr = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextActive, nextCanCreate, uid);

  if (nextActive === 0) {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
  }

  if (nextActive !== target.is_active) {
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'HR_STATUS_CHANGED',
      entityType: 'user',
      entityId: uid,
      details: { email: target.email, isActive: nextActive === 1 },
    });
  }
  if (nextCanCreate !== target.can_create_hr) {
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'HR_AUTHORIZATION_UPDATED',
      entityType: 'user',
      entityId: uid,
      details: { email: target.email, canCreateHr: nextCanCreate === 1 },
    });
  }

  return res.json({ hrAccount: sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db) });
});

// Create employee / user account
router.post('/users', (req, res) => {
  const { name, email, phone, password, role, permissions } = req.body || {};
  if (!name || !email || !phone || !password || !role) {
    return res.status(400).json({ error: 'Name, email, phone, password, and role are required.' });
  }
  const db = getDb();
  const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(String(role));
  if (!roleRow) {
    return res.status(400).json({ error: 'Invalid role.' });
  }
  const exists = db.prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (exists) {
    return res.status(409).json({ error: 'Email already in use.' });
  }

  const perms = Array.isArray(permissions) && permissions.length > 0
    ? permissions
    : JSON.parse(roleRow.permissions_json || '[]');

  const info = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, is_active, created_by, membership_tier)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      String(name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      hashPassword(String(password)),
      roleRow.slug,
      JSON.stringify(perms),
      req.user.id,
      role === 'customer' ? 'Standard' : 'Staff'
    );

  const created = sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(info.lastInsertRowid), db);
  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'USER_CREATED',
    entityType: 'user',
    entityId: created.id,
    details: { email: created.email, role: created.role },
  });

  return res.status(201).json({ user: created });
});

// Update user role, permissions, or active state
router.patch('/users/:id', (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (uid === req.user.id && req.body?.isActive === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own Owner/Admin account.' });
  }

  let nextRole = target.role;
  let roleDefaultPerms = null;
  if (req.body?.role) {
    const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(String(req.body.role));
    if (!roleRow) return res.status(400).json({ error: 'Invalid role.' });
    nextRole = roleRow.slug;
    roleDefaultPerms = JSON.parse(roleRow.permissions_json || '[]');
  }
  let nextPerms = target.permissions_json;
  if (Array.isArray(req.body?.permissions)) {
    nextPerms = JSON.stringify(req.body.permissions);
  } else if (roleDefaultPerms && nextRole !== target.role) {
    nextPerms = JSON.stringify(roleDefaultPerms);
  }
  const nextActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : target.is_active;
  const nextName = req.body?.name ? String(req.body.name).trim() : target.name;
  const nextPhone = req.body?.phone ? String(req.body.phone).trim() : target.phone;

  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, role = ?, permissions_json = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextName, nextPhone, nextRole, nextPerms, nextActive, uid);

  if (nextActive === 0) {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
  }

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'PERMISSION_UPDATED',
    entityType: 'user',
    entityId: uid,
    details: { role: nextRole, isActive: nextActive === 1, permissions: JSON.parse(nextPerms || '[]') },
  });

  return res.json({ user: sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db) });
});

// Business Analytics (12 required metrics + graphs + date filters + comparisons)
router.get('/analytics', (req, res) => {
  const db = getDb();
  const range = String(req.query.range || '30d');
  let days = 30;
  if (range === '7d') days = 7;
  else if (range === '90d') days = 90;
  else if (range === 'all') days = 3650;

  const currentStart = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const prevStart = new Date(Date.now() - days * 2 * 86400000).toISOString().slice(0, 10);

  const summary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_orders,
         SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS completed_orders,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
         SUM(CASE WHEN status IN ('confirmed', 'packed', 'out_for_delivery') THEN 1 ELSE 0 END) AS active_orders,
         COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_sales,
         COALESCE(AVG(CASE WHEN status != 'cancelled' THEN total_amount END), 0) AS avg_order_value
       FROM orders
       WHERE date(created_at) >= date(?)`
    )
    .get(currentStart);

  const prevSummary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_orders,
         COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_sales
       FROM orders
       WHERE date(created_at) >= date(?) AND date(created_at) < date(?)`
    )
    .get(prevStart, currentStart);

  // Daily, weekly, monthly revenue snapshots
  const revPeriods = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status != 'cancelled' AND date(created_at) = date('now', 'localtime') THEN total_amount ELSE 0 END), 0) AS daily_revenue,
         COALESCE(SUM(CASE WHEN status != 'cancelled' AND date(created_at) >= date('now', '-7 days', 'localtime') THEN total_amount ELSE 0 END), 0) AS weekly_revenue,
         COALESCE(SUM(CASE WHEN status != 'cancelled' AND date(created_at) >= date('now', '-30 days', 'localtime') THEN total_amount ELSE 0 END), 0) AS monthly_revenue
       FROM orders`
    )
    .get();

  // Revenue time series
  const dailySeries = db
    .prepare(
      `SELECT date(created_at) AS day,
              COUNT(*) AS orders_count,
              COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS revenue
       FROM orders
       WHERE date(created_at) >= date(?)
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all(currentStart);

  // Most purchased products
  const mostPurchased = db
    .prepare(
      `SELECT oi.product_id, oi.product_name, SUM(oi.quantity) AS units_sold, SUM(oi.line_total) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled' AND date(o.created_at) >= date(?)
       GROUP BY oi.product_id, oi.product_name
       ORDER BY units_sold DESC
       LIMIT 8`
    )
    .all(currentStart);

  // Most added-to-cart products
  const mostAddedToCart = db
    .prepare(
      `SELECT p.id AS product_id, p.name AS product_name, COALESCE(SUM(cae.quantity), 0) AS cart_adds
       FROM cart_add_events cae
       JOIN products p ON p.id = cae.product_id
       WHERE date(cae.created_at) >= date(?)
       GROUP BY p.id, p.name
       ORDER BY cart_adds DESC
       LIMIT 8`
    )
    .all(currentStart);

  // Best-selling categories
  const bestCategories = db
    .prepare(
      `SELECT c.id, c.name AS category_name, COALESCE(SUM(oi.quantity), 0) AS units_sold, COALESCE(SUM(oi.line_total), 0) AS revenue
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.status != 'cancelled' AND date(o.created_at) >= date(?)
       GROUP BY c.id, c.name
       ORDER BY revenue DESC`
    )
    .all(currentStart);

  // Low-stock products
  const lowStockProducts = db
    .prepare(
      `SELECT id, sku, name, pack_size, stock_qty, low_stock_threshold
       FROM products
       WHERE is_active = 1 AND stock_qty <= low_stock_threshold
       ORDER BY stock_qty ASC`
    )
    .all();

  // High-demand products (combined orders + cart adds)
  const highDemandProducts = db
    .prepare(
      `SELECT p.id, p.name, p.pack_size, p.stock_qty,
              COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status != 'cancelled'), 0) AS purchased_qty,
              COALESCE((SELECT SUM(cae.quantity) FROM cart_add_events cae WHERE cae.product_id = p.id), 0) AS cart_qty
       FROM products p
       ORDER BY (purchased_qty * 2 + cart_qty) DESC
       LIMIT 6`
    )
    .all();

  // Total refunds and exchanges
  const returnsSummary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_requests,
         SUM(CASE WHEN resolution_type = 'refund' THEN 1 ELSE 0 END) AS total_refunds,
         SUM(CASE WHEN resolution_type = 'exchange' THEN 1 ELSE 0 END) AS total_exchanges,
         COALESCE(SUM(CASE WHEN resolution_type = 'refund' THEN refund_amount ELSE 0 END), 0) AS total_refund_amount,
         SUM(CASE WHEN status IN ('pending_verification', 'awaiting_customer_confirmation', 'confirmed_for_resolution') THEN 1 ELSE 0 END) AS open_requests
       FROM return_requests`
    )
    .get();

  // Customer growth
  const customerCount = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'customer'`).get().c;
  const newCustomers = db
    .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'customer' AND date(created_at) >= date(?)`)
    .get(currentStart).c;
  const customerSeries = db
    .prepare(
      `SELECT date(created_at) AS day, COUNT(*) AS new_customers
       FROM users
       WHERE role = 'customer' AND date(created_at) >= date(?)
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all(currentStart);

  const salesGrowthPct =
    prevSummary.total_sales > 0
      ? Number((((summary.total_sales - prevSummary.total_sales) / prevSummary.total_sales) * 100).toFixed(1))
      : 100;

  return res.json({
    range,
    kpis: {
      totalSales: Number(summary.total_sales || 0),
      salesGrowthPct,
      dailyRevenue: Number(revPeriods.daily_revenue || 0),
      weeklyRevenue: Number(revPeriods.weekly_revenue || 0),
      monthlyRevenue: Number(revPeriods.monthly_revenue || 0),
      totalOrders: Number(summary.total_orders || 0),
      completedOrders: Number(summary.completed_orders || 0),
      cancelledOrders: Number(summary.cancelled_orders || 0),
      activeOrders: Number(summary.active_orders || 0),
      averageOrderValue: Number((summary.avg_order_value || 0).toFixed(2)),
      totalRefunds: Number(returnsSummary.total_refunds || 0),
      totalExchanges: Number(returnsSummary.total_exchanges || 0),
      totalRefundAmount: Number(returnsSummary.total_refund_amount || 0),
      openReturnRequests: Number(returnsSummary.open_requests || 0),
      totalCustomers: customerCount,
      newCustomersInRange: newCustomers,
      lowStockCount: lowStockProducts.length,
    },
    charts: {
      dailySeries,
      customerSeries,
      mostPurchased,
      mostAddedToCart,
      bestCategories,
      lowStockProducts,
      highDemandProducts,
    },
  });
});

// Audit logs & Employee activity
router.get('/audit-logs', (req, res) => {
  const db = getDb();
  const { role, action } = req.query;
  const where = [];
  const params = [];
  if (role && role !== 'all') {
    where.push('actor_role = ?');
    params.push(String(role));
  }
  if (action && action !== 'all') {
    where.push('action = ?');
    params.push(String(action));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const logs = db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT 200`)
    .all(...params);
  return res.json({ logs });
});

// Downloadable CSV Reports (sales, inventory, orders, returns)
function toCsv(headers, rows) {
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
}

router.get('/reports/:type', (req, res) => {
  const db = getDb();
  const { type } = req.params;
  let csv = '';
  let filename = `sudhir-super-shop-${type}.csv`;

  if (type === 'sales') {
    const rows = db
      .prepare(
        `SELECT date(created_at) AS date,
                COUNT(*) AS orders,
                SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS valid_orders,
                SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN subtotal ELSE 0 END), 0) AS subtotal,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_revenue
         FROM orders
         GROUP BY date(created_at)
         ORDER BY date DESC`
      )
      .all();
    csv = toCsv(['date', 'orders', 'valid_orders', 'cancelled_orders', 'subtotal', 'total_revenue'], rows);
  } else if (type === 'inventory') {
    const rows = db
      .prepare(
        `SELECT p.sku, p.name, c.name AS category, p.pack_size, p.mrp, p.selling_price,
                p.stock_qty, p.low_stock_threshold, p.is_in_stock, p.mfg_date, p.expiry_date
         FROM products p
         JOIN categories c ON c.id = p.category_id
         ORDER BY p.id ASC`
      )
      .all();
    csv = toCsv(
      ['sku', 'name', 'category', 'pack_size', 'mrp', 'selling_price', 'stock_qty', 'low_stock_threshold', 'is_in_stock', 'mfg_date', 'expiry_date'],
      rows
    );
  } else if (type === 'orders') {
    const rows = db
      .prepare(
        `SELECT o.order_number, u.name AS customer_name, u.phone AS customer_phone,
                o.payment_method, o.payment_status, o.subtotal, o.handling_fee, o.total_amount,
                o.status, o.created_at
         FROM orders o
         JOIN users u ON u.id = o.customer_id
         ORDER BY o.id DESC`
      )
      .all();
    csv = toCsv(
      ['order_number', 'customer_name', 'customer_phone', 'payment_method', 'payment_status', 'subtotal', 'handling_fee', 'total_amount', 'status', 'created_at'],
      rows
    );
  } else if (type === 'returns') {
    const rows = db
      .prepare(
        `SELECT rr.request_number, o.order_number, u.name AS customer_name, p.name AS product_name,
                rr.issue_type, rr.stage, rr.status, rr.verification_decision, rr.customer_preference,
                rr.resolution_type, rr.refund_amount, rr.refund_method, rr.created_at
         FROM return_requests rr
         JOIN orders o ON o.id = rr.order_id
         JOIN users u ON u.id = rr.customer_id
         JOIN products p ON p.id = rr.product_id
         ORDER BY rr.id DESC`
      )
      .all();
    csv = toCsv(
      ['request_number', 'order_number', 'customer_name', 'product_name', 'issue_type', 'stage', 'status', 'verification_decision', 'customer_preference', 'resolution_type', 'refund_amount', 'refund_method', 'created_at'],
      rows
    );
  } else {
    return res.status(400).json({ error: 'Unknown report type. Use sales, inventory, orders, or returns.' });
  }

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'REPORT_DOWNLOADED',
    entityType: 'report',
    entityId: type,
    details: { filename },
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
});

export default router;

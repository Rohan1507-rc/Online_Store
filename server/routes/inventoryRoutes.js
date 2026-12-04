import express from 'express';
import {
  getDb,
  withTransaction,
  applyDueScheduledPrices,
  todayIsoDate,
  createNotification,
  logAudit,
} from '../db.js';
import { ROLES, requireRole } from '../auth.js';
import { formatProduct } from './catalogRoutes.js';

const router = express.Router();

router.use(requireRole(ROLES.INVENTORY_MANAGER, ROLES.OWNER_ADMIN));

router.get('/products', (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);

  const rows = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ORDER BY p.id DESC`
    )
    .all();

  const products = rows.map(formatProduct);
  const today = todayIsoDate();
  const soonDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const lowStock = products.filter((p) => p.stockQty <= p.lowStockThreshold && p.isActive);
  const expired = products.filter((p) => p.expiryDate && p.expiryDate <= today);
  const expiringSoon = products.filter(
    (p) => p.expiryDate && p.expiryDate > today && p.expiryDate <= soonDate
  );

  return res.json({
    products,
    alerts: {
      lowStockCount: lowStock.length,
      expiredCount: expired.length,
      expiringSoonCount: expiringSoon.length,
      lowStock,
      expired,
      expiringSoon,
    },
  });
});

router.post('/products', (req, res) => {
  const {
    sku,
    name,
    categoryId,
    packSize,
    description = '',
    imageUrl = '/assets/atta-rice-and-dal.jpg',
    badgeText = '',
    mrp,
    sellingPrice,
    stockQty = 0,
    lowStockThreshold = 10,
    isInStock = true,
    mfgDate = null,
    expiryDate = null,
  } = req.body || {};

  if (!sku || !name || !categoryId || !packSize || mrp === undefined || sellingPrice === undefined) {
    return res.status(400).json({ error: 'SKU, name, category, pack size, MRP, and selling price are required.' });
  }

  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') + '-' + Date.now().toString().slice(-4);

  const db = getDb();
  try {
    const info = withTransaction(db, () => {
      const qty = Math.max(0, Math.floor(Number(stockQty) || 0));
      const inStock = isInStock && qty > 0 ? 1 : 0;
      const resInsert = db
        .prepare(
          `INSERT INTO products (
            sku, name, slug, category_id, pack_size, description, image_url, badge_text,
            mrp, selling_price, stock_qty, low_stock_threshold, is_in_stock, mfg_date, expiry_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(sku).trim(),
          String(name).trim(),
          slug,
          Number(categoryId),
          String(packSize).trim(),
          String(description).trim(),
          String(imageUrl).trim() || '/assets/atta-rice-and-dal.jpg',
          String(badgeText).trim(),
          Number(mrp),
          Number(sellingPrice),
          qty,
          Math.max(1, Number(lowStockThreshold) || 10),
          inStock,
          mfgDate || null,
          expiryDate || null
        );

      const pid = resInsert.lastInsertRowid;
      db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, changed_by, changed_by_name)
         VALUES (?, ?, 0, ?, 'Initial product creation', ?, ?)`
      ).run(pid, qty, qty, req.user.id, req.user.name);

      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: pid,
        details: { sku, name, stockQty: qty, sellingPrice: Number(sellingPrice) },
      });

      return pid;
    });

    const row = db
      .prepare(
        `SELECT p.*, c.slug AS category_slug, c.name AS category_name
         FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
      )
      .get(info);
    return res.status(201).json({ product: formatProduct(row) });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not create product.' });
  }
});

router.patch('/products/:id', (req, res) => {
  const pid = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const {
    name = existing.name,
    sku = existing.sku,
    categoryId = existing.category_id,
    packSize = existing.pack_size,
    description = existing.description,
    imageUrl = existing.image_url,
    badgeText = existing.badge_text,
    lowStockThreshold = existing.low_stock_threshold,
    isInStock,
    isActive,
    mfgDate = existing.mfg_date,
    expiryDate = existing.expiry_date,
  } = req.body || {};

  const nextInStock =
    isInStock !== undefined
      ? isInStock && Number(existing.stock_qty) > 0
        ? 1
        : 0
      : existing.is_in_stock;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

  db.prepare(
    `UPDATE products
     SET sku = ?, name = ?, category_id = ?, pack_size = ?, description = ?, image_url = ?, badge_text = ?,
         low_stock_threshold = ?, is_in_stock = ?, is_active = ?, mfg_date = ?, expiry_date = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(sku).trim(),
    String(name).trim(),
    Number(categoryId),
    String(packSize).trim(),
    String(description).trim(),
    String(imageUrl).trim(),
    String(badgeText).trim(),
    Math.max(1, Number(lowStockThreshold) || 10),
    nextInStock,
    nextActive,
    mfgDate || null,
    expiryDate || null,
    pid
  );

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'PRODUCT_UPDATED',
    entityType: 'product',
    entityId: pid,
    details: { name, isInStock: nextInStock === 1, isActive: nextActive === 1, expiryDate },
  });

  const row = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
    )
    .get(pid);
  return res.json({ product: formatProduct(row) });
});

router.patch('/products/:id/stock', (req, res) => {
  const pid = Number(req.params.id);
  const { stockQty, deltaQty, reason = 'Manual stock adjustment', isInStock } = req.body || {};
  const db = getDb();

  const result = withTransaction(db, () => {
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    if (!existing) return { status: 404, body: { error: 'Product not found.' } };

    const prev = Number(existing.stock_qty);
    let next = prev;
    if (stockQty !== undefined && stockQty !== '') {
      next = Math.max(0, Math.floor(Number(stockQty)));
    } else if (deltaQty !== undefined && deltaQty !== '') {
      next = Math.max(0, prev + Math.floor(Number(deltaQty)));
    }
    const delta = next - prev;
    const nextInStock = isInStock !== undefined ? (isInStock && next > 0 ? 1 : 0) : next > 0 ? 1 : 0;

    db.prepare(
      `UPDATE products SET stock_qty = ?, is_in_stock = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(next, nextInStock, pid);

    if (delta !== 0) {
      db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, changed_by, changed_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(pid, delta, prev, next, String(reason), req.user.id, req.user.name);
    }

    if (next <= Number(existing.low_stock_threshold)) {
      createNotification(db, {
        targetRole: 'inventory_manager',
        type: 'low_stock',
        title: `Low stock alert: ${existing.name}`,
        message: `${existing.name} has ${next} unit(s) remaining.`,
        linkPath: '/dashboard/inventory',
      });
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'STOCK_UPDATED',
      entityType: 'product',
      entityId: pid,
      details: { productName: existing.name, prev, next, delta, reason },
    });

    const row = db
      .prepare(
        `SELECT p.*, c.slug AS category_slug, c.name AS category_name
         FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
      )
      .get(pid);

    return { status: 200, body: { product: formatProduct(row) } };
  });

  return res.status(result.status).json(result.body);
});

router.get('/stock-history', (req, res) => {
  const db = getDb();
  const history = db
    .prepare(
      `SELECT sh.*, p.name AS product_name, p.sku
       FROM stock_history sh
       JOIN products p ON p.id = sh.product_id
       ORDER BY sh.id DESC
       LIMIT 100`
    )
    .all();
  return res.json({ history });
});

router.get('/damaged-expired', (req, res) => {
  const db = getDb();
  const records = db
    .prepare(
      `SELECT der.*, p.name AS product_name, p.sku, p.pack_size, p.expiry_date
       FROM damaged_expired_records der
       JOIN products p ON p.id = der.product_id
       ORDER BY der.id DESC
       LIMIT 100`
    )
    .all();
  return res.json({ records });
});

router.post('/damaged-expired', (req, res) => {
  const { productId, recordType, quantity, batchNote = '', deductFromStock = true } = req.body || {};
  const pid = Number(productId);
  const qty = Math.max(1, Math.floor(Number(quantity) || 0));
  if (!pid || !['expired', 'damaged'].includes(recordType) || qty <= 0) {
    return res.status(400).json({ error: 'Valid productId, recordType (expired|damaged), and quantity are required.' });
  }

  const db = getDb();
  const result = withTransaction(db, () => {
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    if (!product) return { status: 404, body: { error: 'Product not found.' } };

    const recInfo = db
      .prepare(
        `INSERT INTO damaged_expired_records (product_id, record_type, quantity, batch_note, recorded_by, recorded_by_name)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(pid, recordType, qty, String(batchNote).trim(), req.user.id, req.user.name);

    if (deductFromStock) {
      const prev = Number(product.stock_qty);
      const next = Math.max(0, prev - qty);
      const nextInStock = next > 0 ? product.is_in_stock : 0;
      db.prepare(`UPDATE products SET stock_qty = ?, is_in_stock = ?, updated_at = datetime('now') WHERE id = ?`).run(
        next,
        nextInStock,
        pid
      );
      db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pid,
        next - prev,
        prev,
        next,
        `${recordType === 'expired' ? 'Expired' : 'Damaged'} stock write-off`,
        `REC-${recInfo.lastInsertRowid}`,
        req.user.id,
        req.user.name
      );
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: recordType === 'expired' ? 'EXPIRED_RECORDED' : 'DAMAGED_RECORDED',
      entityType: 'product',
      entityId: pid,
      details: { productName: product.name, quantity: qty, batchNote, deductFromStock },
    });

    return {
      status: 201,
      body: {
        record: db
          .prepare(
            `SELECT der.*, p.name AS product_name, p.sku, p.pack_size
             FROM damaged_expired_records der JOIN products p ON p.id = der.product_id WHERE der.id = ?`
          )
          .get(recInfo.lastInsertRowid),
      },
    };
  });

  return res.status(result.status).json(result.body);
});

// Category Management
router.get('/categories', (req, res) => {
  const db = getDb();
  const categories = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
       FROM categories c ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all();
  return res.json({ categories });
});

router.post('/categories', (req, res) => {
  const { name, subtitle = '', imageUrl = '/assets/atta-rice-and-dal.jpg', sortOrder = 10 } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Category name is required.' });
  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const db = getDb();
  try {
    const info = db
      .prepare(`INSERT INTO categories (slug, name, subtitle, image_url, sort_order) VALUES (?, ?, ?, ?, ?)`)
      .run(slug, String(name).trim(), String(subtitle).trim(), String(imageUrl).trim(), Number(sortOrder) || 10);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: info.lastInsertRowid,
      details: { name, slug },
    });

    return res.status(201).json({
      category: db.prepare(`SELECT * FROM categories WHERE id = ?`).get(info.lastInsertRowid),
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Category already exists.' });
  }
});

router.patch('/categories/:id', (req, res) => {
  const cid = Number(req.params.id);
  const db = getDb();
  const cat = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(cid);
  if (!cat) return res.status(404).json({ error: 'Category not found.' });

  const {
    name = cat.name,
    subtitle = cat.subtitle,
    sortOrder = cat.sort_order,
    isActive = Number(cat.is_active) === 1,
  } = req.body || {};

  db.prepare(`UPDATE categories SET name = ?, subtitle = ?, sort_order = ?, is_active = ? WHERE id = ?`).run(
    String(name).trim(),
    String(subtitle).trim(),
    Number(sortOrder),
    isActive ? 1 : 0,
    cid
  );
  return res.json({ category: db.prepare(`SELECT * FROM categories WHERE id = ?`).get(cid) });
});

export default router;

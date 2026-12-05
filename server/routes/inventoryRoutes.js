import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  getDb,
  withTransaction,
  applyDueScheduledPrices,
  todayIsoDate,
  createNotification,
  logAudit,
  notifyCartCustomersOfPriceChange,
  generateUniqueRestockNumber,
} from '../db.js';
import { requireAnyPermission } from '../auth.js';
import { formatProduct } from './catalogRoutes.js';
import {
  generateGroundedProductDescription,
  runInventoryIntelligenceAnalysis,
  getLatestInventoryIntelligence,
} from '../inventoryAi.js';

const router = express.Router();

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const productImgStorage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg').slice(0, 10) || '.jpg';
    const cleanBase = path
      .basename(file.originalname || 'product', ext)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 32);
    cb(null, `prod-${cleanBase || 'item'}-${Date.now()}${ext}`);
  },
});

const uploadProductImg = multer({
  storage: productImgStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files (JPG, PNG, WebP) are allowed.'));
  },
});

router.use(requireAnyPermission('inventory:manage', 'categories:manage', 'expiry:manage'));

router.post('/upload-image', uploadProductImg.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose an image file to upload.' });
  }
  return res.status(201).json({
    imageUrl: `/uploads/${req.file.filename}`,
    filename: req.file.filename,
  });
});

router.delete('/upload-image', (req, res) => {
  const imageUrl = String(req.body?.imageUrl || req.query?.imageUrl || '').trim();
  if (imageUrl.startsWith('/uploads/prod-')) {
    const filePath = path.resolve(UPLOAD_DIR, path.basename(imageUrl));
    if (filePath.startsWith(UPLOAD_DIR) && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (_) {}
    }
  }
  return res.json({ ok: true });
});

router.post('/ai-description', async (req, res) => {
  try {
    const {
      name = '',
      brandName = '',
      categoryId,
      categoryName = '',
      packSize = '',
      unit = '',
      imageUrl = '',
    } = req.body || {};

    let resolvedCategory = categoryName;
    if (!resolvedCategory && categoryId) {
      const cat = getDb().prepare(`SELECT name FROM categories WHERE id = ?`).get(Number(categoryId));
      if (cat?.name) resolvedCategory = cat.name;
    }

    const result = await generateGroundedProductDescription({
      name,
      brandName,
      categoryName: resolvedCategory,
      packSize,
      unit,
      imageUrl,
    });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not generate product description.' });
  }
});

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
    barcode = '',
    name,
    brandName = '',
    categoryId,
    packSize = '',
    unit = 'piece',
    description = '',
    imageUrl = '/assets/prod-atta.webp',
    badgeText = '',
    purchasePrice = 0,
    mrp,
    sellingPrice,
    stockQty = 0,
    lowStockThreshold = 10,
    maxStockLevel = 100,
    supplierName = '',
    isInStock = true,
    mfgDate = null,
    expiryDate = null,
  } = req.body || {};

  const finalPackSize = String(packSize || '').trim() || `1 ${String(unit || 'piece').trim()}`;
  if (!sku || !name || !categoryId || mrp === undefined || sellingPrice === undefined) {
    return res.status(400).json({ error: 'SKU, product name, category, MRP, and selling price are required.' });
  }

  const numMrp = Number(mrp);
  const numSell = Number(sellingPrice);
  const numPurchase = Number(purchasePrice || 0);
  const numQty = Math.floor(Number(stockQty ?? 0));
  const numMin = Math.max(0, Math.floor(Number(lowStockThreshold ?? 10)));
  const numMax = Math.max(numMin, Math.floor(Number(maxStockLevel ?? 100)));

  if (!Number.isFinite(numMrp) || numMrp <= 0 || !Number.isFinite(numSell) || numSell <= 0) {
    return res.status(400).json({ error: 'MRP and Selling Price must be greater than 0.' });
  }
  if (numSell > numMrp) {
    return res.status(400).json({ error: 'Selling Price cannot exceed MRP.' });
  }
  if (!Number.isFinite(numPurchase) || numPurchase < 0) {
    return res.status(400).json({ error: 'Purchase Price must be 0 or higher.' });
  }
  if (!Number.isFinite(numQty) || numQty < 0) {
    return res.status(400).json({ error: 'Stock quantity cannot be negative.' });
  }

  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') + '-' + Date.now().toString().slice(-4);

  const db = getDb();
  try {
    const info = withTransaction(db, () => {
      const inStock = isInStock && numQty > 0 ? 1 : 0;
      const resInsert = db
        .prepare(
          `INSERT INTO products (
            sku, barcode, name, brand_name, slug, category_id, pack_size, unit, description, image_url, badge_text,
            purchase_price, mrp, selling_price, stock_qty, low_stock_threshold, max_stock_level, supplier_name,
            is_in_stock, mfg_date, expiry_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(sku).trim(),
          String(barcode).trim(),
          String(name).trim(),
          String(brandName).trim(),
          slug,
          Number(categoryId),
          finalPackSize,
          String(unit || 'piece').trim(),
          String(description).trim(),
          String(imageUrl || '').trim(),
          String(badgeText).trim(),
          numPurchase,
          numMrp,
          numSell,
          numQty,
          numMin,
          numMax,
          String(supplierName).trim(),
          inStock,
          mfgDate || null,
          expiryDate || null
        );

      const pid = resInsert.lastInsertRowid;
      db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, changed_by, changed_by_name)
         VALUES (?, ?, 0, ?, 'Initial product creation', ?, ?)`
      ).run(pid, numQty, numQty, req.user.id, req.user.name);

      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: pid,
        details: { sku, name, brandName, stockQty: numQty, purchasePrice: numPurchase, sellingPrice: numSell, mrp: numMrp },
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
    brandName = existing.brand_name || '',
    sku = existing.sku,
    barcode = existing.barcode || '',
    categoryId = existing.category_id,
    packSize = existing.pack_size,
    unit = existing.unit || 'piece',
    description = existing.description,
    imageUrl = existing.image_url,
    badgeText = existing.badge_text,
    purchasePrice = existing.purchase_price ?? 0,
    mrp = existing.mrp,
    sellingPrice = existing.selling_price,
    stockQty,
    lowStockThreshold = existing.low_stock_threshold,
    maxStockLevel = existing.max_stock_level ?? 100,
    supplierName = existing.supplier_name || '',
    isInStock,
    isActive,
    mfgDate = existing.mfg_date,
    expiryDate = existing.expiry_date,
  } = req.body || {};

  const numMrp = Number(mrp);
  const numSell = Number(sellingPrice);
  const numPurchase = Number(purchasePrice || 0);
  if (!Number.isFinite(numMrp) || numMrp <= 0 || !Number.isFinite(numSell) || numSell <= 0) {
    return res.status(400).json({ error: 'MRP and Selling Price must be greater than 0.' });
  }
  if (numSell > numMrp) {
    return res.status(400).json({ error: 'Selling Price cannot exceed MRP.' });
  }
  if (!Number.isFinite(numPurchase) || numPurchase < 0) {
    return res.status(400).json({ error: 'Purchase Price must be 0 or higher.' });
  }

  const prevQty = Number(existing.stock_qty);
  const nextQty = stockQty !== undefined && stockQty !== '' ? Math.max(0, Math.floor(Number(stockQty))) : prevQty;
  const numMin = Math.max(0, Math.floor(Number(lowStockThreshold ?? 10)));
  const numMax = Math.max(numMin, Math.floor(Number(maxStockLevel ?? 100)));

  const nextInStock =
    isInStock !== undefined
      ? isInStock && nextQty > 0
        ? 1
        : 0
      : nextQty > 0 && Number(existing.is_in_stock) === 1
      ? 1
      : nextQty > prevQty
      ? 1
      : 0;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

  withTransaction(db, () => {
    db.prepare(
      `UPDATE products
       SET sku = ?, barcode = ?, name = ?, brand_name = ?, category_id = ?, pack_size = ?, unit = ?,
           description = ?, image_url = ?, badge_text = ?,
           purchase_price = ?, mrp = ?, selling_price = ?, stock_qty = ?,
           low_stock_threshold = ?, max_stock_level = ?, supplier_name = ?,
           is_in_stock = ?, is_active = ?, mfg_date = ?, expiry_date = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(sku).trim(),
      String(barcode).trim(),
      String(name).trim(),
      String(brandName).trim(),
      Number(categoryId),
      String(packSize).trim() || `1 ${String(unit || 'piece').trim()}`,
      String(unit || 'piece').trim(),
      String(description).trim(),
      String(imageUrl || '').trim(),
      String(badgeText).trim(),
      numPurchase,
      numMrp,
      numSell,
      nextQty,
      numMin,
      numMax,
      String(supplierName).trim(),
      nextInStock,
      nextActive,
      mfgDate || null,
      expiryDate || null,
      pid
    );

    if (nextQty !== prevQty) {
      db.prepare(
        `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, changed_by, changed_by_name)
         VALUES (?, ?, ?, ?, 'Product edit stock update', ?, ?)`
      ).run(pid, nextQty - prevQty, prevQty, nextQty, req.user.id, req.user.name);
    }

    if (numSell !== Number(existing.selling_price) || numMrp !== Number(existing.mrp)) {
      db.prepare(
        `INSERT INTO price_history (product_id, old_mrp, new_mrp, old_selling_price, new_selling_price, changed_by, changed_by_name, change_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Updated in Inventory Workbench')`
      ).run(pid, existing.mrp, numMrp, existing.selling_price, numSell, req.user.id, req.user.name);
      notifyCartCustomersOfPriceChange(db, existing, existing.selling_price, numSell);
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: pid,
      details: { name, sku, stockQty: nextQty, sellingPrice: numSell, mrp: numMrp, isInStock: nextInStock === 1, expiryDate },
    });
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

// AI Inventory Intelligence & Hourly Report Routes
router.get('/ai-insights', (req, res) => {
  const db = getDb();
  const report = getLatestInventoryIntelligence(db);
  const recentReports = db
    .prepare(
      `SELECT id, trigger_source, last_analyzed_at, next_scheduled_at, total_products, low_stock_count, immediate_restock_count, predicted_shortages_count
       FROM inventory_ai_reports ORDER BY id DESC LIMIT 12`
    )
    .all();
  const restockRequests = db
    .prepare(`SELECT * FROM restock_requests ORDER BY id DESC LIMIT 50`)
    .all();

  return res.json({ report, recentReports, restockRequests });
});

router.post('/ai-insights/run', (req, res) => {
  const db = getDb();
  const report = runInventoryIntelligenceAnalysis(db, { triggerSource: 'manual' });
  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'AI_INVENTORY_ANALYSIS_RUN',
    entityType: 'inventory_report',
    entityId: report.lastAnalyzedAt,
    details: {
      lowStockProducts: report.overview.lowStockProducts,
      immediateRestockCount: report.immediateRestockCount,
      predictedShortagesCount: report.predictedShortagesCount,
    },
  });
  const recentReports = db
    .prepare(
      `SELECT id, trigger_source, last_analyzed_at, next_scheduled_at, total_products, low_stock_count, immediate_restock_count, predicted_shortages_count
       FROM inventory_ai_reports ORDER BY id DESC LIMIT 12`
    )
    .all();
  return res.json({ report, recentReports });
});

// Smart Restocking Requests (AI Recommends -> Manager / Owner Approves & Fulfills)
router.get('/restock-requests', (req, res) => {
  const db = getDb();
  const restockRequests = db
    .prepare(`SELECT * FROM restock_requests ORDER BY id DESC LIMIT 100`)
    .all();
  return res.json({ restockRequests });
});

router.post('/restock-requests', (req, res) => {
  const { productId, requestedQty, note = '' } = req.body || {};
  const pid = Number(productId);
  if (!pid) return res.status(400).json({ error: 'Valid productId is required.' });

  const db = getDb();
  const product = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
    )
    .get(pid);
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const report = getLatestInventoryIntelligence(db);
  const insight = report.productInsights?.find((i) => i.productId === pid);
  const recommendedQty = insight?.recommendedRestockQty || Math.max(10, Number(product.low_stock_threshold) * 2);
  const qty = Math.max(1, Math.floor(Number(requestedQty || recommendedQty)));
  const priority = insight?.priority || 'MEDIUM';
  const avgDailySales = insight?.avgDailySales || 0;
  const reqNumber = generateUniqueRestockNumber(db);

  const info = db
    .prepare(
      `INSERT INTO restock_requests (
        request_number, product_id, product_name, sku, current_stock, avg_daily_sales,
        recommended_qty, requested_qty, priority, supplier_name, unit_cost, status, note,
        requested_by, requested_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    )
    .run(
      reqNumber,
      pid,
      product.name,
      product.sku,
      Number(product.stock_qty),
      avgDailySales,
      recommendedQty,
      qty,
      priority,
      product.supplier_name || '',
      Number(product.purchase_price || 0),
      String(note || '').trim(),
      req.user.id,
      req.user.name
    );

  createNotification(db, {
    targetRole: 'owner_admin',
    type: 'low_stock',
    title: `Restock Request ${reqNumber}: ${product.name}`,
    message: `${req.user.name} requested ${qty} units (${priority} priority).`,
    linkPath: '/dashboard/inventory',
  });

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'RESTOCK_REQUEST_CREATED',
    entityType: 'restock_request',
    entityId: reqNumber,
    details: { productId: pid, productName: product.name, requestedQty: qty, recommendedQty, priority },
  });

  return res.status(201).json({
    restockRequest: db.prepare(`SELECT * FROM restock_requests WHERE id = ?`).get(info.lastInsertRowid),
  });
});

router.post('/restock-requests/:id/decision', (req, res) => {
  const id = Number(req.params.id);
  const { decision, approvedQty, note = '' } = req.body || {};
  if (!['approve', 'fulfill', 'reject'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be approve, fulfill, or reject.' });
  }

  const db = getDb();
  const result = withTransaction(db, () => {
    const rr = db.prepare(`SELECT * FROM restock_requests WHERE id = ?`).get(id);
    if (!rr) return { status: 404, body: { error: 'Restock request not found.' } };
    if (rr.status === 'fulfilled' || rr.status === 'rejected') {
      return { status: 400, body: { error: `Restock request is already ${rr.status}.` } };
    }

    const finalQty =
      approvedQty !== undefined && Number(approvedQty) > 0
        ? Math.floor(Number(approvedQty))
        : Number(rr.requested_qty);
    const nextStatus = decision === 'reject' ? 'rejected' : decision === 'fulfill' ? 'fulfilled' : 'approved';
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE restock_requests
       SET status = ?, requested_qty = ?, note = ?, reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?
       WHERE id = ?`
    ).run(nextStatus, finalQty, note || rr.note, req.user.id, req.user.name, nowIso, id);

    if (nextStatus === 'fulfilled') {
      const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(rr.product_id);
      if (prod) {
        const prev = Number(prod.stock_qty);
        const next = prev + finalQty;
        db.prepare(`UPDATE products SET stock_qty = ?, is_in_stock = 1, updated_at = datetime('now') WHERE id = ?`).run(
          next,
          prod.id
        );
        db.prepare(
          `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name)
           VALUES (?, ?, ?, ?, 'Approved restock received', ?, ?, ?)`
        ).run(prod.id, finalQty, prev, next, rr.request_number, req.user.id, req.user.name);
      }
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: `RESTOCK_REQUEST_${nextStatus.toUpperCase()}`,
      entityType: 'restock_request',
      entityId: rr.request_number,
      details: { productId: rr.product_id, finalQty, decision },
    });

    return {
      status: 200,
      body: {
        restockRequest: db.prepare(`SELECT * FROM restock_requests WHERE id = ?`).get(id),
      },
    };
  });

  return res.status(result.status).json(result.body);
});

export default router;

import express from 'express';
import {
  getDb,
  applyDueScheduledPrices,
  computeProductPricing,
  isProductExpired,
  isProductAvailableForPurchase,
} from '../db.js';
import { requireAuth } from '../auth.js';
import { formatProduct } from './catalogRoutes.js';

const router = express.Router();

export function buildCartPayload(db, userId) {
  applyDueScheduledPrices(db);

  const rows = db
    .prepare(
      `SELECT ci.id AS cart_item_id, ci.quantity, ci.added_price, ci.added_at,
              p.*, c.slug AS category_slug, c.name AS category_name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE ci.user_id = ?
       ORDER BY ci.id ASC`
    )
    .all(userId);

  const items = [];
  const priceChanges = [];
  const stockIssues = [];
  let subtotal = 0;
  let totalSavings = 0;
  let totalMrpSavings = 0;
  let totalItems = 0;

  for (const row of rows) {
    const product = formatProduct(row);
    const qty = Number(row.quantity);
    const addedPrice = Number(row.added_price);
    const livePrice = Number(product.sellingPrice);
    const priceChanged = addedPrice !== livePrice;

    if (priceChanged) {
      priceChanges.push({
        productId: product.id,
        productName: product.name,
        packSize: product.packSize,
        oldPrice: addedPrice,
        newPrice: livePrice,
        difference: Number((livePrice - addedPrice).toFixed(2)),
      });
    }

    let issue = null;
    if (!product.isActive || !product.isInStock || product.stockQty <= 0) {
      issue = 'Out of stock';
    } else if (product.isExpired) {
      issue = 'Product expired and unavailable';
    } else if (qty > product.stockQty) {
      issue = `Only ${product.stockQty} left in stock`;
    }
    if (issue) {
      stockIssues.push({
        productId: product.id,
        productName: product.name,
        issue,
        availableQty: product.isAvailable ? product.stockQty : 0,
      });
    }

    const lineTotal = Number((livePrice * qty).toFixed(2));
    const linePromoSavings = Number(((product.promoSavings || 0) * qty).toFixed(2));
    const lineMrpSavings = Number((Math.max(0, product.mrp - livePrice) * qty).toFixed(2));
    subtotal += lineTotal;
    totalSavings += linePromoSavings;
    totalMrpSavings += lineMrpSavings;
    totalItems += qty;

    items.push({
      cartItemId: row.cart_item_id,
      productId: product.id,
      quantity: qty,
      addedPrice,
      livePrice,
      priceChanged,
      lineTotal,
      linePromoSavings,
      lineMrpSavings,
      issue,
      product,
    });
  }

  const handlingFee = items.length > 0 ? 4 : 0;
  const grandTotal = Number((subtotal + handlingFee).toFixed(2));

  return {
    items,
    totalItems,
    subtotal: Number(subtotal.toFixed(2)),
    totalSavings: Number(totalSavings.toFixed(2)),
    totalMrpSavings: Number(totalMrpSavings.toFixed(2)),
    handlingFee,
    grandTotal,
    priceChanges,
    stockIssues,
    hasPriceChanges: priceChanges.length > 0,
    hasStockIssues: stockIssues.length > 0,
  };
}

router.get('/wishlist', requireAuth, (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);
  const rows = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM wishlists w
       JOIN products p ON p.id = w.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE w.user_id = ?
       ORDER BY w.created_at DESC`
    )
    .all(req.user.id);
  return res.json({
    wishlist: rows.map(formatProduct),
    wishlistIds: rows.map((r) => r.id),
  });
});

router.post('/wishlist/toggle', requireAuth, (req, res) => {
  const { productId } = req.body || {};
  const pid = Number(productId);
  if (!pid) return res.status(400).json({ error: 'productId is required.' });

  const db = getDb();
  const exists = db
    .prepare(`SELECT 1 FROM wishlists WHERE user_id = ? AND product_id = ?`)
    .get(req.user.id, pid);

  let saved = false;
  if (exists) {
    db.prepare(`DELETE FROM wishlists WHERE user_id = ? AND product_id = ?`).run(req.user.id, pid);
  } else {
    const prod = db.prepare(`SELECT id FROM products WHERE id = ?`).get(pid);
    if (!prod) return res.status(404).json({ error: 'Product not found.' });
    db.prepare(`INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)`).run(req.user.id, pid);
    saved = true;
  }

  const rows = db.prepare(`SELECT product_id FROM wishlists WHERE user_id = ?`).all(req.user.id);
  return res.json({ saved, wishlistIds: rows.map((r) => r.product_id) });
});

router.get('/cart', requireAuth, (req, res) => {
  const db = getDb();
  return res.json(buildCartPayload(db, req.user.id));
});

router.post('/cart', requireAuth, (req, res) => {
  const { productId, quantity = 1 } = req.body || {};
  const pid = Number(productId);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));

  if (!pid) return res.status(400).json({ error: 'productId is required.' });

  const db = getDb();
  applyDueScheduledPrices(db);

  const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  if (isProductExpired(product)) {
    return res.status(400).json({ error: `${product.name} is expired and cannot be ordered.` });
  }
  if (!isProductAvailableForPurchase(product)) {
    return res.status(400).json({ error: `${product.name} is currently out of stock.` });
  }

  const existing = db
    .prepare(`SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?`)
    .get(req.user.id, pid);

  const newQty = existing ? existing.quantity + qty : qty;
  if (newQty > product.stock_qty) {
    return res.status(400).json({
      error: `Only ${product.stock_qty} unit(s) of ${product.name} available in stock.`,
    });
  }

  const finalCustomerPrice = computeProductPricing(product).finalPrice;

  if (existing) {
    db.prepare(
      `UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(newQty, existing.id);
  } else {
    db.prepare(
      `INSERT INTO cart_items (user_id, product_id, quantity, added_price) VALUES (?, ?, ?, ?)`
    ).run(req.user.id, pid, newQty, finalCustomerPrice);
  }

  db.prepare(`INSERT INTO cart_add_events (user_id, product_id, quantity) VALUES (?, ?, ?)`).run(
    req.user.id,
    pid,
    qty
  );

  return res.json(buildCartPayload(db, req.user.id));
});

router.patch('/cart/:productId', requireAuth, (req, res) => {
  const pid = Number(req.params.productId);
  const qty = Math.floor(Number(req.body?.quantity ?? 0));
  const db = getDb();
  applyDueScheduledPrices(db);

  if (qty <= 0) {
    db.prepare(`DELETE FROM cart_items WHERE user_id = ? AND product_id = ?`).run(req.user.id, pid);
    return res.json(buildCartPayload(db, req.user.id));
  }

  const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  if (isProductExpired(product)) {
    return res.status(400).json({ error: `${product.name} has expired and cannot be ordered.` });
  }
  if (!isProductAvailableForPurchase(product)) {
    return res.status(400).json({ error: `${product.name} is out of stock.` });
  }
  if (qty > product.stock_qty) {
    return res.status(400).json({
      error: `Cannot order ${qty}. Only ${product.stock_qty} available for ${product.name}.`,
    });
  }

  const existing = db
    .prepare(`SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?`)
    .get(req.user.id, pid);

  const finalCustomerPrice = computeProductPricing(product).finalPrice;

  if (existing) {
    db.prepare(`UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(
      qty,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO cart_items (user_id, product_id, quantity, added_price) VALUES (?, ?, ?, ?)`
    ).run(req.user.id, pid, qty, finalCustomerPrice);
  }

  return res.json(buildCartPayload(db, req.user.id));
});

router.delete('/cart/:productId', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(`DELETE FROM cart_items WHERE user_id = ? AND product_id = ?`).run(
    req.user.id,
    Number(req.params.productId)
  );
  return res.json(buildCartPayload(db, req.user.id));
});

router.post('/cart/confirm-prices', requireAuth, (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);

  const rows = db
    .prepare(
      `SELECT ci.id AS cart_item_id, p.*
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ?`
    )
    .all(req.user.id);

  const stmt = db.prepare(`UPDATE cart_items SET added_price = ?, updated_at = datetime('now') WHERE id = ?`);
  for (const r of rows) {
    stmt.run(computeProductPricing(r).finalPrice, r.cart_item_id);
  }
  return res.json(buildCartPayload(db, req.user.id));
});

export default router;

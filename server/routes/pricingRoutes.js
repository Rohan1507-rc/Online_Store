import express from 'express';
import {
  getDb,
  withTransaction,
  applyDueScheduledPrices,
  computeProductPricing,
  todayIsoDate,
  notifyCartCustomersOfPriceChange,
  logAudit,
} from '../db.js';
import { requireAnyPermission, requirePermission, hasPermission } from '../auth.js';
import { formatProduct } from './catalogRoutes.js';

const router = express.Router();

router.use(requireAnyPermission('pricing:manage', 'policies:manage', 'price_history:view'));

router.get('/products', (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);
  const rows = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ORDER BY p.id ASC`
    )
    .all();
  return res.json({ products: rows.map(formatProduct) });
});

router.patch('/products/:id', (req, res) => {
  const pid = Number(req.params.id);
  const db = getDb();
  applyDueScheduledPrices(db);

  const result = withTransaction(db, () => {
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    if (!product) return { status: 404, body: { error: 'Product not found.' } };

    const {
      mrp = product.mrp,
      sellingPrice = product.selling_price,
      changeReason = 'Daily price & policy update',
      isRefundable,
      isExchangeable,
      returnPolicyText = product.return_policy_text,
      returnWindowHours = product.return_window_hours,
    } = req.body || {};

    const isChangingPrice =
      Number(mrp) !== Number(product.mrp) || Number(sellingPrice) !== Number(product.selling_price);
    if (isChangingPrice && !hasPermission(req.user, 'pricing:manage')) {
      return { status: 403, body: { error: 'Permission denied (requires pricing:manage).' } };
    }
    if (
      (isRefundable !== undefined || isExchangeable !== undefined || req.body?.returnPolicyText !== undefined || req.body?.returnWindowHours !== undefined) &&
      !hasPermission(req.user, 'policies:manage') &&
      !hasPermission(req.user, 'pricing:manage')
    ) {
      return { status: 403, body: { error: 'Permission denied (requires policies:manage).' } };
    }

    const newMrp = Number(mrp);
    const newBasePrice = Number(sellingPrice);
    if (newMrp < 0 || newBasePrice <= 0 || Number.isNaN(newMrp) || Number.isNaN(newBasePrice)) {
      return { status: 400, body: { error: 'MRP and selling price must be valid positive numbers.' } };
    }
    if (newBasePrice > newMrp) {
      return { status: 400, body: { error: 'Selling price cannot exceed MRP.' } };
    }

    const prevPricing = computeProductPricing(product);
    const nextPromoPct = Number(product.discount_pct || 0);
    const nextPromoAmt =
      nextPromoPct > 0 ? Number(((newBasePrice * nextPromoPct) / 100).toFixed(2)) : 0;

    const nextRefundable = isRefundable !== undefined ? (isRefundable ? 1 : 0) : product.is_refundable;
    const nextExchangeable = isExchangeable !== undefined ? (isExchangeable ? 1 : 0) : product.is_exchangeable;

    db.prepare(
      `UPDATE products
       SET mrp = ?, selling_price = ?, discount_amount = ?, is_refundable = ?, is_exchangeable = ?,
           return_policy_text = ?, return_window_hours = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      newMrp,
      newBasePrice,
      nextPromoAmt,
      nextRefundable,
      nextExchangeable,
      String(returnPolicyText).trim(),
      Math.max(0, Number(returnWindowHours) || 0),
      pid
    );

    const updatedRow = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    const nextPricing = computeProductPricing(updatedRow);

    if (newMrp !== Number(product.mrp) || nextPricing.finalPrice !== prevPricing.finalPrice || newBasePrice !== Number(product.selling_price)) {
      db.prepare(
        `INSERT INTO price_history (
          product_id, old_mrp, new_mrp, old_selling_price, new_selling_price,
          changed_by, changed_by_name, change_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pid,
        product.mrp,
        newMrp,
        prevPricing.finalPrice,
        nextPricing.finalPrice,
        req.user.id,
        req.user.name,
        String(changeReason)
      );

      notifyCartCustomersOfPriceChange(db, product, prevPricing.finalPrice, nextPricing.finalPrice);
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'PRICE_POLICY_UPDATED',
      entityType: 'product',
      entityId: pid,
      details: {
        productName: product.name,
        oldPrice: prevPricing.finalPrice,
        newPrice: nextPricing.finalPrice,
        baseSellingPrice: newBasePrice,
        oldMrp: product.mrp,
        newMrp,
        isRefundable: nextRefundable === 1,
        isExchangeable: nextExchangeable === 1,
        changeReason,
      },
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

// Dynamic Discount Management: Add / Edit / Activate / Deactivate / Remove
function handleSaveProductDiscount(req, res) {
  const pid = Number(req.params.id);
  const {
    discountPct,
    discountStartAt = '',
    discountEndAt = '',
    discountActive = true,
    reason = 'Dynamic discount updated',
  } = req.body || {};

  const pct = Number(discountPct);
  if (Number.isNaN(pct) || pct < 0 || pct >= 100) {
    return res.status(400).json({ error: 'Discount percentage must be between 0% and 99.9%.' });
  }
  const activeFlag = Boolean(discountActive) && pct > 0;
  const startStr = String(discountStartAt || '').trim();
  const endStr = String(discountEndAt || '').trim();
  if (startStr && endStr && endStr < startStr) {
    return res.status(400).json({ error: 'Discount expiry date cannot be earlier than start date.' });
  }
  const today = todayIsoDate();
  if (activeFlag && endStr && (endStr.includes('T') ? endStr < new Date().toISOString() : endStr < today)) {
    return res.status(400).json({ error: 'Expiry date cannot be in the past when activating a discount.' });
  }

  const db = getDb();
  applyDueScheduledPrices(db);

  const result = withTransaction(db, () => {
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    if (!product) return { status: 404, body: { error: 'Product not found.' } };

    const basePrice = Number(product.selling_price);
    const discountAmount = pct > 0 ? Number(((basePrice * pct) / 100).toFixed(2)) : 0;
    const computedFinal = Number((basePrice - discountAmount).toFixed(2));
    if (computedFinal <= 0) {
      return { status: 400, body: { error: 'Discount leaves an invalid or non-positive final price.' } };
    }

    const prevPricing = computeProductPricing(product);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE products
       SET discount_pct = ?,
           discount_amount = ?,
           discount_start_at = ?,
           discount_end_at = ?,
           discount_active = ?,
           discount_updated_by = ?,
           discount_updated_by_name = ?,
           discount_updated_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      pct,
      discountAmount,
      startStr,
      endStr,
      activeFlag ? 1 : 0,
      req.user.id,
      req.user.name,
      nowIso,
      pid
    );

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    const nextPricing = computeProductPricing(updated);

    if (prevPricing.finalPrice !== nextPricing.finalPrice || prevPricing.promoDiscountPct !== nextPricing.promoDiscountPct) {
      const reasonText =
        nextPricing.discountEffectiveActive
          ? `${reason} (${pct}% OFF: ₹${basePrice} → ₹${nextPricing.finalPrice})`
          : activeFlag
          ? `${reason} (${pct}% scheduled for ${startStr})`
          : `${reason} (Discount deactivated)`;

      db.prepare(
        `INSERT INTO price_history (
          product_id, old_mrp, new_mrp, old_selling_price, new_selling_price,
          changed_by, changed_by_name, change_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pid,
        product.mrp,
        product.mrp,
        prevPricing.finalPrice,
        nextPricing.finalPrice,
        req.user.id,
        req.user.name,
        reasonText
      );

      notifyCartCustomersOfPriceChange(db, product, prevPricing.finalPrice, nextPricing.finalPrice);
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: activeFlag ? 'DISCOUNT_SAVED' : 'DISCOUNT_DEACTIVATED',
      entityType: 'product',
      entityId: pid,
      details: {
        productName: product.name,
        baseSellingPrice: basePrice,
        discountPct: pct,
        discountAmount,
        finalPrice: nextPricing.finalPrice,
        discountStartAt: startStr,
        discountEndAt: endStr,
        discountActive: activeFlag,
      },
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
}

router.put('/products/:id/discount', requirePermission('pricing:manage'), handleSaveProductDiscount);
router.post('/products/:id/discount', requirePermission('pricing:manage'), handleSaveProductDiscount);

router.delete('/products/:id/discount', requirePermission('pricing:manage'), (req, res) => {
  const pid = Number(req.params.id);
  const db = getDb();
  applyDueScheduledPrices(db);

  const result = withTransaction(db, () => {
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    if (!product) return { status: 404, body: { error: 'Product not found.' } };

    const prevPricing = computeProductPricing(product);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE products
       SET discount_pct = 0,
           discount_amount = 0,
           discount_start_at = '',
           discount_end_at = '',
           discount_active = 0,
           discount_updated_by = ?,
           discount_updated_by_name = ?,
           discount_updated_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(req.user.id, req.user.name, nowIso, pid);

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(pid);
    const nextPricing = computeProductPricing(updated);

    if (prevPricing.finalPrice !== nextPricing.finalPrice) {
      db.prepare(
        `INSERT INTO price_history (
          product_id, old_mrp, new_mrp, old_selling_price, new_selling_price,
          changed_by, changed_by_name, change_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pid,
        product.mrp,
        product.mrp,
        prevPricing.finalPrice,
        nextPricing.finalPrice,
        req.user.id,
        req.user.name,
        'Promotional discount removed'
      );
      notifyCartCustomersOfPriceChange(db, product, prevPricing.finalPrice, nextPricing.finalPrice);
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'DISCOUNT_REMOVED',
      entityType: 'product',
      entityId: pid,
      details: {
        productName: product.name,
        oldDiscountPct: product.discount_pct,
        oldFinalPrice: prevPricing.finalPrice,
        restoredPrice: nextPricing.finalPrice,
      },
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

router.post('/bulk', requirePermission('pricing:manage'), (req, res) => {
  const { updates, percentageDelta, categoryId, reason = 'Bulk price update' } = req.body || {};
  const db = getDb();
  applyDueScheduledPrices(db);

  const result = withTransaction(db, () => {
    let targetRows = [];
    if (Array.isArray(updates) && updates.length > 0) {
      for (const u of updates) {
        const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(u.productId));
        if (!prod) continue;
        const newMrp = u.mrp !== undefined ? Number(u.mrp) : Number(prod.mrp);
        const newPrice = u.sellingPrice !== undefined ? Number(u.sellingPrice) : Number(prod.selling_price);
        if (newPrice < 0 || newMrp < newPrice) continue;
        targetRows.push({ prod, newMrp, newPrice });
      }
    } else if (percentageDelta !== undefined && percentageDelta !== '') {
      const pct = Number(percentageDelta);
      if (Number.isNaN(pct) || pct <= -100) {
        return { status: 400, body: { error: 'Invalid percentage adjustment.' } };
      }
      const rows = categoryId
        ? db.prepare(`SELECT * FROM products WHERE category_id = ?`).all(Number(categoryId))
        : db.prepare(`SELECT * FROM products`).all();
      for (const prod of rows) {
        const computed = Math.max(1, Math.round(Number(prod.selling_price) * (1 + pct / 100)));
        const newMrp = Math.max(Number(prod.mrp), computed);
        targetRows.push({ prod, newMrp, newPrice: computed });
      }
    } else {
      return { status: 400, body: { error: 'Provide updates array or percentageDelta.' } };
    }

    let updatedCount = 0;
    for (const { prod, newMrp, newPrice } of targetRows) {
      if (newMrp === Number(prod.mrp) && newPrice === Number(prod.selling_price)) continue;
      db.prepare(`UPDATE products SET mrp = ?, selling_price = ?, updated_at = datetime('now') WHERE id = ?`).run(
        newMrp,
        newPrice,
        prod.id
      );
      db.prepare(
        `INSERT INTO price_history (
          product_id, old_mrp, new_mrp, old_selling_price, new_selling_price,
          changed_by, changed_by_name, change_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(prod.id, prod.mrp, newMrp, prod.selling_price, newPrice, req.user.id, req.user.name, String(reason));

      notifyCartCustomersOfPriceChange(db, prod, prod.selling_price, newPrice);
      updatedCount += 1;
    }

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'BULK_PRICE_UPDATE',
      entityType: 'product',
      entityId: 'bulk',
      details: { updatedCount, reason },
    });

    return { status: 200, body: { updatedCount } };
  });

  return res.status(result.status).json(result.body);
});

router.get('/scheduled', (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);
  const schedules = db
    .prepare(
      `SELECT s.*, p.name AS product_name, p.pack_size, p.selling_price AS current_price, u.name AS created_by_name
       FROM scheduled_price_changes s
       JOIN products p ON p.id = s.product_id
       JOIN users u ON u.id = s.created_by
       ORDER BY s.status ASC, s.effective_at ASC`
    )
    .all();
  return res.json({ schedules });
});

router.post('/scheduled', requirePermission('pricing:manage'), (req, res) => {
  const { productId, newMrp, newSellingPrice, effectiveAt, reason = 'Scheduled future price' } = req.body || {};
  if (!productId || newSellingPrice === undefined || !effectiveAt) {
    return res.status(400).json({ error: 'productId, newSellingPrice, and effectiveAt are required.' });
  }
  const db = getDb();
  const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(productId));
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const mrpVal = newMrp !== undefined && newMrp !== '' ? Number(newMrp) : Number(prod.mrp);
  const priceVal = Number(newSellingPrice);
  if (priceVal > mrpVal) {
    return res.status(400).json({ error: 'Scheduled selling price cannot exceed MRP.' });
  }

  const effectiveIso = new Date(effectiveAt).toISOString();
  const info = db
    .prepare(
      `INSERT INTO scheduled_price_changes (product_id, new_mrp, new_selling_price, effective_at, reason, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(prod.id, mrpVal, priceVal, effectiveIso, String(reason), req.user.id);

  applyDueScheduledPrices(db);

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'PRICE_SCHEDULED',
    entityType: 'product',
    entityId: prod.id,
    details: { productName: prod.name, newSellingPrice: priceVal, effectiveAt: effectiveIso },
  });

  return res.status(201).json({
    schedule: db.prepare(`SELECT * FROM scheduled_price_changes WHERE id = ?`).get(info.lastInsertRowid),
  });
});

router.delete('/scheduled/:id', requirePermission('pricing:manage'), (req, res) => {
  const db = getDb();
  db.prepare(`UPDATE scheduled_price_changes SET status = 'cancelled' WHERE id = ? AND status = 'pending'`).run(
    Number(req.params.id)
  );
  return res.json({ ok: true });
});

router.get('/history', (req, res) => {
  const db = getDb();
  const history = db
    .prepare(
      `SELECT ph.*, p.name AS product_name, p.pack_size, p.sku
       FROM price_history ph
       JOIN products p ON p.id = ph.product_id
       ORDER BY ph.id DESC
       LIMIT 150`
    )
    .all();
  return res.json({ history });
});

export default router;

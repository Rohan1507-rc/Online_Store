import express from 'express';
import {
  getDb,
  applyDueScheduledPrices,
  computeProductPricing,
  isProductExpired,
  isProductAvailableForPurchase,
} from '../db.js';

const router = express.Router();

export function formatProduct(row) {
  const expired = isProductExpired(row);
  const available = isProductAvailableForPurchase(row);
  const pricing = computeProductPricing(row);
  const purchasePrice = Number(row.purchase_price || 0);
  const profitAmount = purchasePrice > 0 ? Number((pricing.finalPrice - purchasePrice).toFixed(2)) : 0;
  const profitMarginPct =
    purchasePrice > 0 && pricing.finalPrice > 0
      ? Number((((pricing.finalPrice - purchasePrice) / pricing.finalPrice) * 100).toFixed(1))
      : 0;
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode || '',
    name: row.name,
    brandName: row.brand_name || '',
    slug: row.slug,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    packSize: row.pack_size,
    unit: row.unit || 'piece',
    description: row.description,
    imageUrl: row.image_url,
    badgeText: row.badge_text,
    purchasePrice,
    mrp: pricing.mrp,
    baseSellingPrice: pricing.baseSellingPrice,
    sellingPrice: pricing.finalPrice,
    finalPrice: pricing.finalPrice,
    strikePrice: pricing.strikePrice,
    discountPct: pricing.discountPct,
    promoDiscountPct: pricing.promoDiscountPct,
    promoDiscountAmount: pricing.promoDiscountAmount,
    activeDiscountAmount: pricing.activeDiscountAmount,
    unitSavings: pricing.unitSavings,
    promoSavings: pricing.promoSavings,
    discountStartAt: pricing.discountStartAt,
    discountEndAt: pricing.discountEndAt,
    discountActive: pricing.discountActive,
    discountEffectiveActive: pricing.discountEffectiveActive,
    discountStatusLabel: pricing.discountStatusLabel,
    discountUpdatedByName: row.discount_updated_by_name || '',
    discountUpdatedAt: row.discount_updated_at || '',
    profitAmount,
    profitMarginPct,
    stockQty: Number(row.stock_qty),
    lowStockThreshold: Number(row.low_stock_threshold),
    maxStockLevel: Number(row.max_stock_level || 100),
    supplierName: row.supplier_name || '',
    isInStock: Number(row.is_in_stock) === 1,
    isActive: Number(row.is_active) === 1,
    mfgDate: row.mfg_date,
    expiryDate: row.expiry_date,
    isExpired: expired,
    isAvailable: available,
    isLowStock: Number(row.stock_qty) > 0 && Number(row.stock_qty) <= Number(row.low_stock_threshold),
    isRefundable: Number(row.is_refundable) === 1,
    isExchangeable: Number(row.is_exchangeable) === 1,
    returnPolicyText: row.return_policy_text,
    returnWindowHours: Number(row.return_window_hours || 24),
    updatedAt: row.updated_at,
  };
}

router.get('/categories', (req, res) => {
  const db = getDb();
  const categories = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
       FROM categories c
       WHERE c.is_active = 1
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all();
  return res.json({ categories });
});

router.get('/products', (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);

  const { category, search, inStockOnly, minPrice, maxPrice, sort } = req.query;
  const where = ['p.is_active = 1'];
  const params = [];

  if (category && category !== 'all') {
    where.push('c.slug = ?');
    params.push(String(category));
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    where.push('(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(c.name) LIKE ?)');
    params.push(q, q, q);
  }
  if (minPrice !== undefined && minPrice !== '') {
    where.push('p.selling_price >= ?');
    params.push(Number(minPrice));
  }
  if (maxPrice !== undefined && maxPrice !== '') {
    where.push('p.selling_price <= ?');
    params.push(Number(maxPrice));
  }

  let orderBy = 'p.id ASC';
  if (sort === 'price_asc') orderBy = 'p.selling_price ASC';
  else if (sort === 'price_desc') orderBy = 'p.selling_price DESC';
  else if (sort === 'discount') orderBy = '(p.mrp - p.selling_price) DESC';

  const rows = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}`
    )
    .all(...params);

  let products = rows.map(formatProduct);
  if (inStockOnly === 'true') {
    products = products.filter((p) => p.isAvailable);
  }
  return res.json({ products });
});

router.get('/products/:id', (req, res) => {
  const db = getDb();
  applyDueScheduledPrices(db);
  const row = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    )
    .get(Number(req.params.id));

  if (!row) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product: formatProduct(row) });
});

export default router;

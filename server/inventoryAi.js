import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, todayIsoDate, createNotification, logAudit } from './db.js';
import { formatProduct } from './routes/catalogRoutes.js';

let hourlyTimer = null;
const ONE_HOUR_MS = 60 * 60 * 1000;

function parseIsoMs(ts) {
  if (!ts) return 0;
  const s = String(ts).trim();
  const iso = s.includes('T') ? s : `${s.replace(' ', 'T')}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getSeasonContext(monthIndex) {
  if (monthIndex >= 2 && monthIndex <= 5) {
    return { season: 'Summer', note: 'Peak demand for cold beverages, dairy curd/paneer, and seasonal mangoes.' };
  }
  if (monthIndex >= 6 && monthIndex <= 8) {
    return { season: 'Monsoon', note: 'Steady demand for packaged snacks, tea/biscuits, cooking oils, and dry staples.' };
  }
  return { season: 'Winter & Festive', note: 'Higher household demand for cooking oils, atta, rice staples, and ghee/butter.' };
}

function formatRangeDays(days) {
  if (days === null || !Number.isFinite(days)) return 'Insufficient data';
  if (days <= 0) return '0 days (Out of stock)';
  if (days <= 1.2) return 'Under 1 day';
  const low = Math.max(1, Math.floor(days));
  const high = Math.max(low + 1, Math.ceil(days));
  if (low === high) return `${low} day${low > 1 ? 's' : ''}`;
  return `${low}–${high} days`;
}

function readLocalImageForVision(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  let relPath = null;
  if (imageUrl.startsWith('/uploads/')) {
    relPath = path.resolve(process.cwd(), imageUrl.slice(1));
  } else if (imageUrl.startsWith('/assets/')) {
    relPath = path.resolve(process.cwd(), 'public', imageUrl.slice(1));
  }
  if (!relPath || !fs.existsSync(relPath)) return null;
  const ext = path.extname(relPath).toLowerCase();
  const mimeMap = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };
  const mimeType = mimeMap[ext];
  if (!mimeType) return null;
  const buf = fs.readFileSync(relPath);
  if (buf.length > 4 * 1024 * 1024) return null;
  return { mimeType, base64: buf.toString('base64') };
}

export async function generateGroundedProductDescription({
  name = '',
  brandName = '',
  categoryName = '',
  packSize = '',
  unit = '',
  imageUrl = '',
}) {
  const cleanName = String(name || '').trim();
  const cleanBrand = String(brandName || '').trim();
  const cleanCategory = String(categoryName || '').trim();
  const cleanSize = String(packSize || '').trim();
  const cleanUnit = String(unit || '').trim();

  if (!cleanName) {
    throw new Error('Enter the Product Name before generating an AI description.');
  }

  const verifiedFacts = [];
  if (cleanBrand) verifiedFacts.push(`Brand: ${cleanBrand}`);
  verifiedFacts.push(`Product: ${cleanName}`);
  if (cleanSize) verifiedFacts.push(`Pack size: ${cleanSize}`);
  if (cleanUnit) verifiedFacts.push(`Unit: ${cleanUnit}`);
  if (cleanCategory) verifiedFacts.push(`Category: ${cleanCategory}`);

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (apiKey) {
    try {
      const parts = [
        {
          text:
            `Write a short, attractive, Blinkit-style grocery product description (2 sentences, max 45 words) for Sudhir Super Shop using ONLY verified information below and what is clearly visible on the packaging image if provided.\n` +
            `STRICT RULES:\n` +
            `- NEVER invent ingredients, nutritional values, certifications (like organic/ISO/FSSAI unless visibly readable), or unverified specifications.\n` +
            `- Include product name, brand (if known), size/quantity, and category naturally.\n` +
            `Verified product details:\n${verifiedFacts.join('\n')}`,
        },
      ];
      const imgData = readLocalImageForVision(imageUrl);
      if (imgData) {
        parts.push({ inline_data: { mime_type: imgData.mimeType, data: imgData.base64 } });
      }
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 120 },
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return {
            description: text,
            source: 'gemini_vision',
            verifiedDetailsUsed: verifiedFacts,
          };
        }
      }
    } catch (_) {
      // Fall back cleanly to deterministic grounded synthesis
    }
  }

  // Deterministic grounded Blinkit-style description using strictly verified fields only
  const sizeLabel = cleanSize || (cleanUnit ? `1 ${cleanUnit}` : '');
  const titleWithBrand =
    cleanBrand && !cleanName.toLowerCase().includes(cleanBrand.toLowerCase())
      ? `${cleanBrand} ${cleanName}`
      : cleanName;

  const packClause = sizeLabel ? ` in a convenient ${sizeLabel} pack` : '';
  let categoryTone = 'selected for your everyday kitchen and household needs';
  const catLower = cleanCategory.toLowerCase();
  if (catLower.includes('dairy')) {
    categoryTone = 'stocked fresh and chilled for daily breakfast, tea, and home cooking';
  } else if (catLower.includes('fruit') || catLower.includes('veg') || catLower.includes('produce')) {
    categoryTone = 'handpicked for daily freshness and everyday family meals';
  } else if (catLower.includes('staple') || catLower.includes('atta') || catLower.includes('rice')) {
    categoryTone = 'ideal for everyday home cooking and pantry stocking';
  } else if (catLower.includes('snack') || catLower.includes('drink') || catLower.includes('beverage')) {
    categoryTone = 'ready to serve for quick refreshments and tea-time cravings';
  }

  const description = `${titleWithBrand}${packClause}, ${categoryTone}. Available at Sudhir Super Shop Dhule for quick doorstep delivery.`;

  return {
    description,
    source: 'grounded_metadata',
    verifiedDetailsUsed: verifiedFacts,
  };
}

export function runInventoryIntelligenceAnalysis(db, { triggerSource = 'manual' } = {}) {
  const now = new Date();
  const nowIso = now.toISOString();
  const nextScheduledIso = new Date(now.getTime() + ONE_HOUR_MS).toISOString();
  const today = todayIsoDate();
  const soonDate = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);

  const rawProducts = db
    .prepare(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ORDER BY p.id ASC`
    )
    .all();
  const products = rawProducts.map(formatProduct);

  // Pull real non-cancelled order line items for sales velocity & trend analytics
  const salesRows = db
    .prepare(
      `SELECT oi.product_id, oi.quantity, oi.line_total, o.id AS order_id, o.status, o.created_at
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'`
    )
    .all();

  const earliestOrderRow = db
    .prepare(`SELECT MIN(created_at) AS min_dt FROM orders WHERE status != 'cancelled'`)
    .get();
  const earliestMs = parseIsoMs(earliestOrderRow?.min_dt);
  const totalObservedDays = earliestMs
    ? Math.max(1, Math.min(30, Math.ceil((now.getTime() - earliestMs) / 86400000)))
    : 0;

  const ms1d = now.getTime() - 1 * 86400000;
  const ms7d = now.getTime() - 7 * 86400000;
  const ms14d = now.getTime() - 14 * 86400000;
  const ms30d = now.getTime() - 30 * 86400000;

  const salesStatsByProduct = new Map();
  const orderProductPairs = new Map();
  const dailyMap = new Map();
  const weeklyMap = new Map();
  const monthlyMap = new Map();

  // Seed continuous daily buckets (last 14 days) so charts never have missing dates
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, label: d.slice(5), units: 0, revenue: 0, orders: new Set() });
  }
  // Seed weekly buckets (last 8 weeks)
  for (let w = 7; w >= 0; w--) {
    const startMs = now.getTime() - (w + 1) * 7 * 86400000;
    const endMs = now.getTime() - w * 7 * 86400000;
    const key = `W${8 - w}`;
    weeklyMap.set(key, {
      week: key,
      label: `${new Date(startMs).toISOString().slice(5, 10)}`,
      startMs,
      endMs,
      units: 0,
      revenue: 0,
    });
  }
  // Seed monthly buckets (last 6 months)
  for (let m = 5; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    monthlyMap.set(key, { month: key, label, units: 0, revenue: 0 });
  }

  for (const row of salesRows) {
    const ms = parseIsoMs(row.created_at);
    const qty = Number(row.quantity || 0);
    const rev = Number(row.line_total || 0);
    const isPending = row.status !== 'delivered';

    let st = salesStatsByProduct.get(row.product_id);
    if (!st) {
      st = {
        sold1d: 0,
        sold7d: 0,
        soldPrev7d: 0,
        sold30d: 0,
        totalSold: 0,
        revenue30d: 0,
        pendingOrderQty: 0,
        orderIds: new Set(),
      };
      salesStatsByProduct.set(row.product_id, st);
    }

    st.totalSold += qty;
    st.orderIds.add(row.order_id);
    if (isPending) st.pendingOrderQty += qty;
    if (ms >= ms1d) st.sold1d += qty;
    if (ms >= ms7d) st.sold7d += qty;
    else if (ms >= ms14d) st.soldPrev7d += qty;
    if (ms >= ms30d) {
      st.sold30d += qty;
      st.revenue30d += rev;
    }

    // Track products bought in same order for Co-Purchase Intelligence
    if (!orderProductPairs.has(row.order_id)) orderProductPairs.set(row.order_id, new Set());
    orderProductPairs.get(row.order_id).add(row.product_id);

    // Chart buckets
    const dateKey = new Date(ms).toISOString().slice(0, 10);
    if (dailyMap.has(dateKey)) {
      const b = dailyMap.get(dateKey);
      b.units += qty;
      b.revenue += rev;
      b.orders.add(row.order_id);
    }

    for (const wb of weeklyMap.values()) {
      if (ms >= wb.startMs && ms < wb.endMs) {
        wb.units += qty;
        wb.revenue += rev;
        break;
      }
    }

    const monthKey = dateKey.slice(0, 7);
    if (monthlyMap.has(monthKey)) {
      const mb = monthlyMap.get(monthKey);
      mb.units += qty;
      mb.revenue += rev;
    }
  }

  // Stock Movement chart (inbound restocks vs outbound deductions from stock_history)
  const stockHistRows = db
    .prepare(`SELECT delta_qty, changed_at FROM stock_history WHERE changed_at >= ?`)
    .all(new Date(ms14d).toISOString().slice(0, 10));
  const movementMap = new Map();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
    movementMap.set(d, { date: d, label: d.slice(5), inbound: 0, outbound: 0 });
  }
  for (const h of stockHistRows) {
    const ms = parseIsoMs(h.changed_at);
    const dk = new Date(ms).toISOString().slice(0, 10);
    if (movementMap.has(dk)) {
      const delta = Number(h.delta_qty || 0);
      if (delta >= 0) movementMap.get(dk).inbound += delta;
      else movementMap.get(dk).outbound += Math.abs(delta);
    }
  }

  // Frequently Purchased Together calculation
  const prodById = new Map(products.map((p) => [p.id, p]));
  const pairCounts = new Map();
  for (const pidSet of orderProductPairs.values()) {
    const arr = Array.from(pidSet).sort((a, b) => a - b);
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const key = `${arr[i]}:${arr[j]}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
    }
  }
  const frequentlyBoughtTogether = Array.from(pairCounts.entries())
    .map(([key, count]) => {
      const [idA, idB] = key.split(':').map(Number);
      const a = prodById.get(idA);
      const b = prodById.get(idB);
      if (!a || !b) return null;
      return {
        productA: { id: a.id, name: a.name, packSize: a.packSize },
        productB: { id: b.id, name: b.name, packSize: b.packSize },
        coOrderCount: count,
      };
    })
    .filter(Boolean)
    .sort((x, y) => y.coOrderCount - x.coOrderCount)
    .slice(0, 6);

  const seasonInfo = getSeasonContext(now.getMonth());
  const divisorDays = Math.max(1, totalObservedDays);

  // Evaluate each product
  const productInsights = products.map((p) => {
    const st = salesStatsByProduct.get(p.id) || {
      sold1d: 0,
      sold7d: 0,
      soldPrev7d: 0,
      sold30d: 0,
      totalSold: 0,
      revenue30d: 0,
      pendingOrderQty: 0,
      orderIds: new Set(),
    };

    const avgDailySales =
      totalObservedDays > 0 && st.sold30d > 0
        ? Number((st.sold30d / divisorDays).toFixed(2))
        : 0;
    const dataStatus =
      totalObservedDays >= 3 && st.orderIds.size >= 2
        ? 'sufficient'
        : st.sold30d > 0
        ? 'limited'
        : 'no_sales_yet';

    const estimatedDaysLeft =
      p.stockQty <= 0
        ? 0
        : avgDailySales > 0
        ? Number((p.stockQty / avgDailySales).toFixed(1))
        : null;

    const minLevel = Math.max(1, p.lowStockThreshold || 10);
    const maxLevel = Math.max(minLevel + 10, p.maxStockLevel || 100);

    const daysToExpiry = p.expiryDate
      ? Math.ceil((parseIsoMs(p.expiryDate) - now.getTime()) / 86400000)
      : null;

    // Smart Restock Calculation based on real daily velocity + pending orders + safety buffer
    let targetBuffer = Math.max(minLevel * 2, Math.ceil(avgDailySales * 7) + minLevel);
    targetBuffer = Math.min(maxLevel, Math.max(minLevel, targetBuffer));
    if (p.isExpired || (daysToExpiry !== null && daysToExpiry <= 2 && p.stockQty > 0)) {
      targetBuffer = 0; // Do not blindly suggest restocking expired shelf batches without clearance
    }

    const effectiveAvailable = Math.max(0, p.stockQty - st.pendingOrderQty);
    const rawRestock = Math.max(0, targetBuffer - effectiveAvailable);
    const recommendedRestockQty =
      p.stockQty > minLevel && avgDailySales === 0 ? 0 : rawRestock;

    let priority = 'LOW';
    if (
      p.stockQty <= 0 ||
      p.stockQty <= minLevel ||
      (estimatedDaysLeft !== null && estimatedDaysLeft <= 3) ||
      (st.pendingOrderQty > 0 && st.pendingOrderQty >= p.stockQty)
    ) {
      priority = 'HIGH';
    } else if (
      (estimatedDaysLeft !== null && estimatedDaysLeft <= 7) ||
      p.stockQty <= Math.ceil(minLevel * 1.5)
    ) {
      priority = 'MEDIUM';
    }

    const isOverstocked =
      p.stockQty > maxLevel ||
      (avgDailySales > 0 && estimatedDaysLeft !== null && estimatedDaysLeft > 45 && p.stockQty > minLevel * 2) ||
      (daysToExpiry !== null && daysToExpiry > 0 && daysToExpiry <= 7 && p.stockQty > Math.ceil(avgDailySales * daysToExpiry + 2));

    let trend = 'steady';
    if (st.sold7d > st.soldPrev7d && st.sold7d >= 2) trend = 'rising';
    else if (st.sold7d < st.soldPrev7d) trend = 'cooling';

    let recommendationText = '';
    if (p.isExpired) {
      recommendationText = `${p.name} batch expired on ${p.expiryDate}. Remove expired shelf units before restocking fresh stock.`;
    } else if (p.stockQty === 0) {
      const qtyHint = recommendedRestockQty || minLevel * 2;
      recommendationText = `${p.name} is out of stock. Restock ${qtyHint} ${p.unit || 'units'} immediately to resume customer orders.`;
    } else if (priority === 'HIGH') {
      recommendationText =
        avgDailySales > 0
          ? `${p.name} stock is running low (${p.stockQty} left, ~${formatRangeDays(estimatedDaysLeft)} remaining at ${avgDailySales}/day). Consider restocking ${recommendedRestockQty} units.`
          : `${p.name} has reached minimum stock level (${p.stockQty} <= ${minLevel}). Consider restocking ${recommendedRestockQty || minLevel * 2} units.`;
    } else if (isOverstocked) {
      recommendationText =
        daysToExpiry !== null && daysToExpiry <= 7
          ? `Overstock & expiry risk: ${p.stockQty} units on hand with expiry in ${daysToExpiry} day(s). Hold new orders and promote clearance.`
          : `Stock (${p.stockQty} units) exceeds maximum level (${maxLevel}) or 45-day demand. Pause reorders.`;
    } else if (priority === 'MEDIUM') {
      recommendationText = `Monitor ${p.name}: ${p.stockQty} units on hand (~${formatRangeDays(estimatedDaysLeft)} left). Suggested top-up: ${recommendedRestockQty} units.`;
    } else {
      recommendationText =
        dataStatus === 'no_sales_yet'
          ? `Stock is healthy (${p.stockQty} units). No historical sales recorded yet over observed window.`
          : `Stock is sufficient (${p.stockQty} units; ~${formatRangeDays(estimatedDaysLeft)} supply).`;
    }

    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      brandName: p.brandName,
      categoryName: p.categoryName,
      packSize: p.packSize,
      unit: p.unit,
      imageUrl: p.imageUrl,
      supplierName: p.supplierName,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      currentStock: p.stockQty,
      minStockLevel: minLevel,
      maxStockLevel: maxLevel,
      expiryDate: p.expiryDate,
      daysToExpiry,
      isExpired: p.isExpired,
      isActive: p.isActive,
      // Actual observed sales metrics
      sold1d: st.sold1d,
      sold7d: st.sold7d,
      soldPrev7d: st.soldPrev7d,
      sold30d: st.sold30d,
      revenue30d: Number(st.revenue30d.toFixed(2)),
      pendingOrderQty: st.pendingOrderQty,
      // AI calculated metrics
      avgDailySales,
      estimatedDaysLeft,
      estimatedRemainingLabel: formatRangeDays(estimatedDaysLeft),
      recommendedRestockQty,
      priority,
      isOverstocked,
      trend,
      dataStatus,
      recommendationText,
    };
  });

  const activeInsights = productInsights.filter((x) => x.isActive);
  const priorityWeight = { HIGH: 3, MEDIUM: 2, LOW: 1 };

  const restockRecommendations = [...activeInsights]
    .filter((x) => x.recommendedRestockQty > 0 || x.priority !== 'LOW')
    .sort((a, b) => {
      if (priorityWeight[b.priority] !== priorityWeight[a.priority]) {
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }
      const dA = a.estimatedDaysLeft === null ? 999 : a.estimatedDaysLeft;
      const dB = b.estimatedDaysLeft === null ? 999 : b.estimatedDaysLeft;
      return dA - dB;
    });

  const fastestSelling = [...activeInsights]
    .filter((x) => x.sold30d > 0)
    .sort((a, b) => b.sold30d - a.sold30d)
    .slice(0, 6);

  const slowMoving = [...activeInsights]
    .filter((x) => x.sold30d <= 1 && x.currentStock > 0)
    .sort((a, b) => a.sold30d - b.sold30d || b.currentStock - a.currentStock)
    .slice(0, 6);

  const overstockWarnings = activeInsights.filter((x) => x.isOverstocked);
  const predictedShortages = activeInsights.filter(
    (x) => x.currentStock === 0 || (x.estimatedDaysLeft !== null && x.estimatedDaysLeft <= 5) || x.currentStock <= x.minStockLevel
  );

  const overview = {
    totalProducts: products.length,
    inStockProducts: products.filter((p) => p.isAvailable).length,
    lowStockProducts: products.filter((p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold && p.isActive).length,
    outOfStockProducts: products.filter((p) => (!p.isInStock || p.stockQty === 0) && p.isActive).length,
    expiringProducts: products.filter((p) => p.expiryDate && p.expiryDate <= soonDate).length,
  };

  const dailySalesGraph = Array.from(dailyMap.values()).map((d) => ({
    date: d.date,
    label: d.label,
    units: d.units,
    revenue: Number(d.revenue.toFixed(2)),
    orders: d.orders.size,
  }));

  const weeklySalesGraph = Array.from(weeklyMap.values()).map((w) => ({
    week: w.week,
    label: w.label,
    units: w.units,
    revenue: Number(w.revenue.toFixed(2)),
  }));

  const monthlySalesGraph = Array.from(monthlyMap.values()).map((m) => ({
    month: m.month,
    label: m.label,
    units: m.units,
    revenue: Number(m.revenue.toFixed(2)),
  }));

  const stockMovementGraph = Array.from(movementMap.values());

  const demandTrends = [...fastestSelling].slice(0, 5).map((p) => ({
    productId: p.productId,
    name: p.name,
    sold7d: p.sold7d,
    soldPrev7d: p.soldPrev7d,
    trend: p.trend,
    avgDailySales: p.avgDailySales,
  }));

  const reportPayload = {
    lastAnalyzedAt: nowIso,
    nextScheduledAt: nextScheduledIso,
    triggerSource,
    observedWindowDays: totalObservedDays,
    seasonContext: seasonInfo,
    overview,
    immediateRestockCount: activeInsights.filter((x) => x.priority === 'HIGH').length,
    predictedShortagesCount: predictedShortages.length,
    productInsights,
    restockRecommendations,
    fastestSelling,
    slowMoving,
    overstockWarnings,
    predictedShortages,
    frequentlyBoughtTogether,
    charts: {
      dailySales: dailySalesGraph,
      weeklySales: weeklySalesGraph,
      monthlySales: monthlySalesGraph,
      stockMovement: stockMovementGraph,
      demandTrends,
    },
  };

  const snapshotHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        stocks: products.map((p) => [p.id, p.stockQty, p.isAvailable]),
        salesCount: salesRows.length,
        pendingSum: activeInsights.reduce((s, i) => s + i.pendingOrderQty, 0),
      })
    )
    .digest('hex')
    .slice(0, 16);

  db.prepare(
    `INSERT INTO inventory_ai_reports (
      trigger_source, snapshot_hash, last_analyzed_at, next_scheduled_at,
      total_products, low_stock_count, immediate_restock_count, predicted_shortages_count, report_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    triggerSource,
    snapshotHash,
    nowIso,
    nextScheduledIso,
    overview.totalProducts,
    overview.lowStockProducts,
    reportPayload.immediateRestockCount,
    reportPayload.predictedShortagesCount,
    JSON.stringify(reportPayload)
  );

  // Retain latest 48 reports
  db.prepare(
    `DELETE FROM inventory_ai_reports
     WHERE id NOT IN (SELECT id FROM inventory_ai_reports ORDER BY id DESC LIMIT 48)`
  ).run();

  if (triggerSource === 'hourly' && reportPayload.immediateRestockCount > 0) {
    createNotification(db, {
      targetRole: 'inventory_manager',
      type: 'low_stock',
      title: `Hourly AI Stock Report: ${reportPayload.immediateRestockCount} urgent SKU(s)`,
      message: `${reportPayload.predictedShortagesCount} product(s) predicted low/out within 5 days.`,
      linkPath: '/dashboard/inventory',
    });
  }

  return reportPayload;
}

export function getLatestInventoryIntelligence(db) {
  const latest = db
    .prepare(`SELECT * FROM inventory_ai_reports ORDER BY id DESC LIMIT 1`)
    .get();
  if (!latest) {
    return runInventoryIntelligenceAnalysis(db, { triggerSource: 'initial' });
  }
  try {
    return JSON.parse(latest.report_json);
  } catch (_) {
    return runInventoryIntelligenceAnalysis(db, { triggerSource: 'recovery' });
  }
}

export function startHourlyInventoryScheduler() {
  if (hourlyTimer) return;
  try {
    const db = getDb();
    const latest = db.prepare(`SELECT last_analyzed_at FROM inventory_ai_reports ORDER BY id DESC LIMIT 1`).get();
    const ageMs = latest ? Date.now() - parseIsoMs(latest.last_analyzed_at) : Infinity;
    if (ageMs >= ONE_HOUR_MS * 0.9) {
      runInventoryIntelligenceAnalysis(db, { triggerSource: 'hourly' });
    }
  } catch (_) {}

  hourlyTimer = setInterval(() => {
    try {
      const db = getDb();
      runInventoryIntelligenceAnalysis(db, { triggerSource: 'hourly' });
    } catch (_) {}
  }, ONE_HOUR_MS);
  hourlyTimer.unref?.();
}

export function stopHourlyInventoryScheduler() {
  if (hourlyTimer) {
    clearInterval(hourlyTimer);
    hourlyTimer = null;
  }
}

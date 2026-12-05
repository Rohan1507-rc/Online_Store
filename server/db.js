import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.SSS_DB_PATH ? path.resolve(process.env.SSS_DB_PATH) : path.join(DATA_DIR, 'sudhir_super_shop.db');

export const DHULE_ALLOWED_PINCODES = ['424001', '424002'];
export const DHULE_RESTRICTION_MESSAGE =
  'Sorry! Sudhir Super Shop currently delivers only in Dhule (424001 and 424002).';

export function normalizePincode(pincode = '') {
  return String(pincode || '').replace(/\s+/g, '');
}

export function isServiceablePincode(pincode = '') {
  return DHULE_ALLOWED_PINCODES.includes(normalizePincode(pincode));
}

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  dbInstance = db;
  return db;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {
      // ignore rollback errors
    }
    throw err;
  }
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      can_create_hr INTEGER NOT NULL DEFAULT 0,
      address TEXT NOT NULL DEFAULT '',
      rider_code TEXT,
      vehicle_no TEXT NOT NULL DEFAULT '',
      created_by INTEGER,
      wallet_balance REAL NOT NULL DEFAULT 0,
      membership_tier TEXT NOT NULL DEFAULT 'Standard',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      full_address TEXT NOT NULL,
      pincode TEXT NOT NULL DEFAULT '424001',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      brand_name TEXT NOT NULL DEFAULT '',
      barcode TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'piece',
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      badge_text TEXT NOT NULL DEFAULT '',
      purchase_price REAL NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
      mrp REAL NOT NULL CHECK (mrp >= 0),
      selling_price REAL NOT NULL CHECK (selling_price >= 0),
      discount_pct REAL NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct < 100),
      discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
      discount_start_at TEXT NOT NULL DEFAULT '',
      discount_end_at TEXT NOT NULL DEFAULT '',
      discount_active INTEGER NOT NULL DEFAULT 0,
      discount_updated_by INTEGER,
      discount_updated_by_name TEXT NOT NULL DEFAULT '',
      discount_updated_at TEXT NOT NULL DEFAULT '',
      stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      max_stock_level INTEGER NOT NULL DEFAULT 100,
      supplier_name TEXT NOT NULL DEFAULT '',
      is_in_stock INTEGER NOT NULL DEFAULT 1,
      mfg_date TEXT,
      expiry_date TEXT,
      is_refundable INTEGER NOT NULL DEFAULT 1,
      is_exchangeable INTEGER NOT NULL DEFAULT 1,
      return_policy_text TEXT NOT NULL DEFAULT 'Eligible for return/exchange within 24 hours of delivery.',
      return_window_hours INTEGER NOT NULL DEFAULT 24,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scheduled_price_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      new_mrp REAL NOT NULL CHECK (new_mrp >= 0),
      new_selling_price REAL NOT NULL CHECK (new_selling_price >= 0),
      effective_at TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'cancelled')),
      created_by INTEGER NOT NULL REFERENCES users(id),
      applied_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      old_mrp REAL NOT NULL,
      new_mrp REAL NOT NULL,
      old_selling_price REAL NOT NULL,
      new_selling_price REAL NOT NULL,
      changed_by INTEGER NOT NULL REFERENCES users(id),
      changed_by_name TEXT NOT NULL,
      change_reason TEXT NOT NULL DEFAULT '',
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      delta_qty INTEGER NOT NULL,
      previous_qty INTEGER NOT NULL,
      new_qty INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reference_id TEXT DEFAULT '',
      changed_by INTEGER NOT NULL REFERENCES users(id),
      changed_by_name TEXT NOT NULL,
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS damaged_expired_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL CHECK (record_type IN ('expired', 'damaged')),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      batch_note TEXT NOT NULL DEFAULT '',
      recorded_by INTEGER NOT NULL REFERENCES users(id),
      recorded_by_name TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wishlists (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      added_price REAL NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS cart_add_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_partners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      vehicle_no TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.9,
      is_available INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      delivery_address_json TEXT NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'COD', 'Card')),
      payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'pending', 'refunded')),
      subtotal REAL NOT NULL,
      total_savings REAL NOT NULL DEFAULT 0,
      handling_fee REAL NOT NULL DEFAULT 4,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN (
        'confirmed',
        'packed',
        'out_for_delivery',
        'delivered',
        'cancelled'
      )),
      delivery_partner_id INTEGER REFERENCES delivery_partners(id),
      estimated_delivery_mins INTEGER NOT NULL DEFAULT 10,
      cancellation_reason TEXT DEFAULT '',
      cancelled_by INTEGER REFERENCES users(id),
      workflow_stage TEXT NOT NULL DEFAULT 'pending_availability',
      availability_status TEXT NOT NULL DEFAULT 'pending',
      availability_confirmed_at TEXT DEFAULT '',
      availability_confirmed_by INTEGER,
      availability_confirmed_by_name TEXT DEFAULT '',
      out_of_stock_items_json TEXT NOT NULL DEFAULT '[]',
      out_of_stock_note TEXT DEFAULT '',
      stage_updated_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      pack_size TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_mrp REAL NOT NULL,
      unit_base_price REAL NOT NULL DEFAULT 0,
      unit_price REAL NOT NULL,
      unit_discount_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL,
      is_refundable INTEGER NOT NULL DEFAULT 1,
      is_exchangeable INTEGER NOT NULL DEFAULT 1,
      return_policy_text TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS order_delivery_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS return_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      order_item_id INTEGER REFERENCES order_items(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      issue_type TEXT NOT NULL CHECK (issue_type IN (
        'wrong_product',
        'expired_product',
        'damaged_product',
        'missing_product',
        'incorrect_quantity',
        'other'
      )),
      description TEXT NOT NULL,
      photo_urls_json TEXT NOT NULL DEFAULT '[]',
      stage INTEGER NOT NULL DEFAULT 1 CHECK (stage IN (1, 2, 3)),
      status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN (
        'pending_verification',
        'verification_rejected',
        'awaiting_customer_confirmation',
        'confirmed_for_resolution',
        'completed',
        'closed'
      )),
      verification_decision TEXT CHECK (verification_decision IN ('approved', 'rejected')),
      verification_reason TEXT DEFAULT '',
      verified_by INTEGER REFERENCES users(id),
      verified_at TEXT,
      customer_preference TEXT CHECK (customer_preference IN ('refund', 'exchange')),
      customer_confirmation_note TEXT DEFAULT '',
      customer_confirmed_at TEXT,
      resolution_type TEXT CHECK (resolution_type IN ('refund', 'exchange')),
      refund_amount REAL DEFAULT 0,
      refund_method TEXT DEFAULT '',
      replacement_note TEXT DEFAULT '',
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TEXT,
      closed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_path TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id),
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory_ai_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_source TEXT NOT NULL DEFAULT 'hourly',
      snapshot_hash TEXT NOT NULL DEFAULT '',
      last_analyzed_at TEXT NOT NULL,
      next_scheduled_at TEXT NOT NULL,
      total_products INTEGER NOT NULL DEFAULT 0,
      low_stock_count INTEGER NOT NULL DEFAULT 0,
      immediate_restock_count INTEGER NOT NULL DEFAULT 0,
      predicted_shortages_count INTEGER NOT NULL DEFAULT 0,
      report_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restock_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_number TEXT NOT NULL UNIQUE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      current_stock INTEGER NOT NULL DEFAULT 0,
      avg_daily_sales REAL NOT NULL DEFAULT 0,
      recommended_qty INTEGER NOT NULL DEFAULT 0,
      requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
      priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('HIGH', 'MEDIUM', 'LOW')),
      supplier_name TEXT NOT NULL DEFAULT '',
      unit_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'fulfilled')),
      note TEXT NOT NULL DEFAULT '',
      requested_by INTEGER REFERENCES users(id),
      requested_by_name TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_by_name TEXT DEFAULT '',
      reviewed_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  migrateUsersAndDeliveryPartners(db);
}

function migrateUsersAndDeliveryPartners(db) {
  const userTable = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
    .get();
  if (userTable?.sql && userTable.sql.includes('CHECK (role IN')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL,
          permissions_json TEXT NOT NULL DEFAULT '[]',
          is_active INTEGER NOT NULL DEFAULT 1,
          can_create_hr INTEGER NOT NULL DEFAULT 0,
          address TEXT NOT NULL DEFAULT '',
          rider_code TEXT,
          vehicle_no TEXT NOT NULL DEFAULT '',
          created_by INTEGER,
          wallet_balance REAL NOT NULL DEFAULT 0,
          membership_tier TEXT NOT NULL DEFAULT 'Standard',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_new (
          id, name, email, phone, password_hash, role, permissions_json,
          is_active, wallet_balance, membership_tier, created_at, updated_at
        )
        SELECT id, name, email, phone, password_hash, role, permissions_json,
               is_active, wallet_balance, membership_tier, created_at, updated_at
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } else {
    const userCols = db.prepare(`PRAGMA table_info(users)`).all().map((c) => c.name);
    if (!userCols.includes('can_create_hr')) db.exec(`ALTER TABLE users ADD COLUMN can_create_hr INTEGER NOT NULL DEFAULT 0`);
    if (!userCols.includes('address')) db.exec(`ALTER TABLE users ADD COLUMN address TEXT NOT NULL DEFAULT ''`);
    if (!userCols.includes('rider_code')) db.exec(`ALTER TABLE users ADD COLUMN rider_code TEXT`);
    if (!userCols.includes('vehicle_no')) db.exec(`ALTER TABLE users ADD COLUMN vehicle_no TEXT NOT NULL DEFAULT ''`);
    if (!userCols.includes('created_by')) db.exec(`ALTER TABLE users ADD COLUMN created_by INTEGER`);
    if (!userCols.includes('whatsapp_alerts')) db.exec(`ALTER TABLE users ADD COLUMN whatsapp_alerts INTEGER NOT NULL DEFAULT 1`);
    if (!userCols.includes('default_upi')) db.exec(`ALTER TABLE users ADD COLUMN default_upi TEXT NOT NULL DEFAULT ''`);
  }

  // Ensure newer user preference columns exist even if table was migrated earlier
  const freshUserCols = db.prepare(`PRAGMA table_info(users)`).all().map((c) => c.name);
  if (!freshUserCols.includes('whatsapp_alerts')) db.exec(`ALTER TABLE users ADD COLUMN whatsapp_alerts INTEGER NOT NULL DEFAULT 1`);
  if (!freshUserCols.includes('default_upi')) db.exec(`ALTER TABLE users ADD COLUMN default_upi TEXT NOT NULL DEFAULT ''`);

  const dpCols = db.prepare(`PRAGMA table_info(delivery_partners)`).all().map((c) => c.name);
  if (!dpCols.includes('user_id')) db.exec(`ALTER TABLE delivery_partners ADD COLUMN user_id INTEGER`);
  if (!dpCols.includes('rider_code')) db.exec(`ALTER TABLE delivery_partners ADD COLUMN rider_code TEXT DEFAULT ''`);

  const orderCols = db.prepare(`PRAGMA table_info(orders)`).all().map((c) => c.name);
  let migratedOrders = false;
  if (!orderCols.includes('workflow_stage')) {
    db.exec(`ALTER TABLE orders ADD COLUMN workflow_stage TEXT NOT NULL DEFAULT 'pending_availability'`);
    migratedOrders = true;
  }
  if (!orderCols.includes('availability_status')) {
    db.exec(`ALTER TABLE orders ADD COLUMN availability_status TEXT NOT NULL DEFAULT 'pending'`);
    migratedOrders = true;
  }
  if (!orderCols.includes('availability_confirmed_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN availability_confirmed_at TEXT DEFAULT ''`);
  }
  if (!orderCols.includes('availability_confirmed_by')) {
    db.exec(`ALTER TABLE orders ADD COLUMN availability_confirmed_by INTEGER`);
  }
  if (!orderCols.includes('availability_confirmed_by_name')) {
    db.exec(`ALTER TABLE orders ADD COLUMN availability_confirmed_by_name TEXT DEFAULT ''`);
  }
  if (!orderCols.includes('out_of_stock_items_json')) {
    db.exec(`ALTER TABLE orders ADD COLUMN out_of_stock_items_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!orderCols.includes('out_of_stock_note')) {
    db.exec(`ALTER TABLE orders ADD COLUMN out_of_stock_note TEXT DEFAULT ''`);
  }
  if (!orderCols.includes('stage_updated_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN stage_updated_at TEXT DEFAULT ''`);
    migratedOrders = true;
  }
  if (!orderCols.includes('partner_tip')) {
    db.exec(`ALTER TABLE orders ADD COLUMN partner_tip REAL NOT NULL DEFAULT 0`);
  }
  if (migratedOrders) {
    db.exec(`
      UPDATE orders SET workflow_stage = 'cancelled', availability_status = 'available' WHERE status = 'cancelled';
      UPDATE orders SET workflow_stage = 'delivered', availability_status = 'available' WHERE status = 'delivered';
      UPDATE orders SET workflow_stage = 'out_for_delivery', availability_status = 'available' WHERE status = 'out_for_delivery';
      UPDATE orders SET workflow_stage = 'rider_assigned', availability_status = 'available' WHERE status = 'packed' AND delivery_partner_id IS NOT NULL;
      UPDATE orders SET workflow_stage = 'packed_ready', availability_status = 'available' WHERE status = 'packed' AND delivery_partner_id IS NULL;
      UPDATE orders SET workflow_stage = 'rider_assigned', availability_status = 'available' WHERE status = 'confirmed' AND delivery_partner_id IS NOT NULL;
      UPDATE orders SET workflow_stage = 'pending_availability', availability_status = 'pending' WHERE status = 'confirmed' AND delivery_partner_id IS NULL;
      UPDATE orders SET stage_updated_at = COALESCE(NULLIF(stage_updated_at, ''), updated_at, created_at);
    `);
  }

  const prodCols = db.prepare(`PRAGMA table_info(products)`).all().map((c) => c.name);
  if (!prodCols.includes('brand_name')) db.exec(`ALTER TABLE products ADD COLUMN brand_name TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('barcode')) db.exec(`ALTER TABLE products ADD COLUMN barcode TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('unit')) db.exec(`ALTER TABLE products ADD COLUMN unit TEXT NOT NULL DEFAULT 'piece'`);
  if (!prodCols.includes('purchase_price')) db.exec(`ALTER TABLE products ADD COLUMN purchase_price REAL NOT NULL DEFAULT 0`);
  if (!prodCols.includes('max_stock_level')) db.exec(`ALTER TABLE products ADD COLUMN max_stock_level INTEGER NOT NULL DEFAULT 100`);
  if (!prodCols.includes('supplier_name')) db.exec(`ALTER TABLE products ADD COLUMN supplier_name TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('discount_pct')) db.exec(`ALTER TABLE products ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0`);
  if (!prodCols.includes('discount_amount')) db.exec(`ALTER TABLE products ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0`);
  if (!prodCols.includes('discount_start_at')) db.exec(`ALTER TABLE products ADD COLUMN discount_start_at TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('discount_end_at')) db.exec(`ALTER TABLE products ADD COLUMN discount_end_at TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('discount_active')) db.exec(`ALTER TABLE products ADD COLUMN discount_active INTEGER NOT NULL DEFAULT 0`);
  if (!prodCols.includes('discount_updated_by')) db.exec(`ALTER TABLE products ADD COLUMN discount_updated_by INTEGER`);
  if (!prodCols.includes('discount_updated_by_name')) db.exec(`ALTER TABLE products ADD COLUMN discount_updated_by_name TEXT NOT NULL DEFAULT ''`);
  if (!prodCols.includes('discount_updated_at')) db.exec(`ALTER TABLE products ADD COLUMN discount_updated_at TEXT NOT NULL DEFAULT ''`);

  const ordExtraCols = db.prepare(`PRAGMA table_info(orders)`).all().map((c) => c.name);
  if (!ordExtraCols.includes('total_savings')) db.exec(`ALTER TABLE orders ADD COLUMN total_savings REAL NOT NULL DEFAULT 0`);
  const oiCols = db.prepare(`PRAGMA table_info(order_items)`).all().map((c) => c.name);
  if (!oiCols.includes('unit_base_price')) db.exec(`ALTER TABLE order_items ADD COLUMN unit_base_price REAL NOT NULL DEFAULT 0`);
  if (!oiCols.includes('unit_discount_amount')) db.exec(`ALTER TABLE order_items ADD COLUMN unit_discount_amount REAL NOT NULL DEFAULT 0`);
}

export function generateUniqueRestockNumber(db) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prefix = `RST-${y}${m}${d}-`;
  const row = db
    .prepare(`SELECT request_number FROM restock_requests WHERE request_number LIKE ? ORDER BY request_number DESC LIMIT 1`)
    .get(`${prefix}%`);
  let seq = 1;
  if (row?.request_number) {
    const tail = Number(row.request_number.slice(prefix.length));
    if (Number.isFinite(tail)) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isProductExpired(product) {
  if (!product?.expiry_date) return false;
  return product.expiry_date <= todayIsoDate();
}

export function isProductAvailableForPurchase(product) {
  if (!product) return false;
  return (
    Number(product.is_active) === 1 &&
    Number(product.is_in_stock) === 1 &&
    Number(product.stock_qty) > 0 &&
    !isProductExpired(product)
  );
}

export function generateUniqueOrderNumber(db) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prefix = `SSS-${y}${m}${d}-`;
  const row = db
    .prepare(`SELECT order_number FROM orders WHERE order_number LIKE ? ORDER BY order_number DESC LIMIT 1`)
    .get(`${prefix}%`);
  let seq = 1;
  if (row?.order_number) {
    const tail = Number(row.order_number.slice(prefix.length));
    if (Number.isFinite(tail)) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function generateUniqueReturnNumber(db) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prefix = `RET-${y}${m}${d}-`;
  const row = db
    .prepare(`SELECT request_number FROM return_requests WHERE request_number LIKE ? ORDER BY request_number DESC LIMIT 1`)
    .get(`${prefix}%`);
  let seq = 1;
  if (row?.request_number) {
    const tail = Number(row.request_number.slice(prefix.length));
    if (Number.isFinite(tail)) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function createNotification(db, { userId = null, targetRole = null, type, title, message, linkPath = '' }) {
  db.prepare(
    `INSERT INTO notifications (user_id, target_role, type, title, message, link_path)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(userId, targetRole, type, title, message, linkPath);
}

export function logAudit(db, { actorId = null, actorName, actorRole, action, entityType, entityId = '', details = {} }) {
  db.prepare(
    `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(actorId, actorName, actorRole, action, entityType, String(entityId), JSON.stringify(details));
}

export function notifyCartCustomersOfPriceChange(db, product, oldPrice, newPrice) {
  if (Number(oldPrice) === Number(newPrice)) return;
  const affectedCustomers = db
    .prepare(
      `SELECT DISTINCT user_id FROM (
         SELECT user_id FROM cart_items WHERE product_id = ?
         UNION
         SELECT user_id FROM wishlists WHERE product_id = ?
       )`
    )
    .all(product.id, product.id);

  for (const row of affectedCustomers) {
    createNotification(db, {
      userId: row.user_id,
      type: 'price_change',
      title: `Price updated for ${product.name}`,
      message: `${product.name} (${product.pack_size}) changed from ₹${oldPrice} to ₹${newPrice}. Please review before checkout.`,
      linkPath: '/checkout',
    });
  }
}

function isTimestampExpired(ts, today, nowIso) {
  if (!ts) return false;
  const s = String(ts).trim();
  if (!s) return false;
  return s.includes('T') ? s < nowIso : s < today;
}

function isTimestampFuture(ts, today, nowIso) {
  if (!ts) return false;
  const s = String(ts).trim();
  if (!s) return false;
  return s.includes('T') ? s > nowIso : s > today;
}

export function computeProductPricing(row) {
  const mrp = Number(row.mrp || 0);
  const baseSellingPrice = Number(row.selling_price || 0);
  const promoPct = Number(row.discount_pct || 0);
  const promoActiveFlag = Number(row.discount_active || 0) === 1;
  const startAt = String(row.discount_start_at || '').trim();
  const endAt = String(row.discount_end_at || '').trim();
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();

  const expired = isTimestampExpired(endAt, today, nowIso);
  const future = isTimestampFuture(startAt, today, nowIso);
  const discountEffectiveActive =
    promoActiveFlag && promoPct > 0 && promoPct < 100 && !expired && !future;

  const promoDiscountAmount =
    promoPct > 0 ? Number(((baseSellingPrice * promoPct) / 100).toFixed(2)) : 0;
  const activeDiscountAmount = discountEffectiveActive ? promoDiscountAmount : 0;
  const finalPrice = Number(Math.max(0, baseSellingPrice - activeDiscountAmount).toFixed(2));

  const mrpDiscountPct =
    mrp > finalPrice && mrp > 0 ? Math.round(((mrp - finalPrice) / mrp) * 100) : 0;

  const strikePrice = discountEffectiveActive
    ? baseSellingPrice
    : mrp > finalPrice
    ? mrp
    : null;
  const discountPct = discountEffectiveActive
    ? Number(promoPct.toFixed(1).replace(/\.0$/, ''))
    : mrpDiscountPct;
  const unitSavings = discountEffectiveActive
    ? Number(Math.max(0, baseSellingPrice - finalPrice).toFixed(2))
    : mrp > finalPrice
    ? Number((mrp - finalPrice).toFixed(2))
    : 0;
  const promoSavings = discountEffectiveActive ? activeDiscountAmount : 0;

  let discountStatusLabel = 'Inactive';
  if (promoActiveFlag && promoPct > 0) {
    if (expired) discountStatusLabel = 'Expired';
    else if (future) discountStatusLabel = 'Scheduled';
    else discountStatusLabel = 'Active';
  }

  return {
    mrp,
    baseSellingPrice,
    finalPrice,
    strikePrice,
    discountPct,
    promoDiscountPct: promoPct,
    promoDiscountAmount,
    activeDiscountAmount,
    unitSavings,
    promoSavings,
    discountStartAt: startAt,
    discountEndAt: endAt,
    discountActive: promoActiveFlag,
    discountEffectiveActive,
    discountStatusLabel,
  };
}

export function deactivateExpiredDiscounts(db) {
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();
  const candidates = db
    .prepare(
      `SELECT * FROM products
       WHERE discount_active = 1 AND discount_end_at != ''`
    )
    .all();

  const expiredRows = candidates.filter((p) => isTimestampExpired(p.discount_end_at, today, nowIso));
  if (expiredRows.length === 0) return 0;

  return withTransaction(db, () => {
    let deactivated = 0;
    for (const prod of expiredRows) {
      const beforePricing = computeProductPricing({ ...prod, discount_end_at: '' });
      const oldFinal = beforePricing.finalPrice;
      const restoredBase = Number(prod.selling_price);

      db.prepare(
        `UPDATE products
         SET discount_active = 0, discount_amount = 0, updated_at = datetime('now')
         WHERE id = ?`
      ).run(prod.id);

      const sysActorId = prod.discount_updated_by || 1;
      const sysActorName = prod.discount_updated_by_name || 'System Scheduler';

      db.prepare(
        `INSERT INTO price_history (product_id, old_mrp, new_mrp, old_selling_price, new_selling_price, changed_by, changed_by_name, change_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        prod.id,
        prod.mrp,
        prod.mrp,
        oldFinal,
        restoredBase,
        sysActorId,
        'System Expiry Automation',
        `Promo discount (${prod.discount_pct}%) expired on ${prod.discount_end_at}`
      );

      notifyCartCustomersOfPriceChange(db, prod, oldFinal, restoredBase);

      logAudit(db, {
        actorId: sysActorId,
        actorName: 'System Expiry Automation',
        actorRole: 'system',
        action: 'DISCOUNT_EXPIRED',
        entityType: 'product',
        entityId: prod.id,
        details: {
          productName: prod.name,
          expiredDiscountPct: prod.discount_pct,
          discountEndAt: prod.discount_end_at,
          oldFinalPrice: oldFinal,
          restoredPrice: restoredBase,
        },
      });
      deactivated += 1;
    }
    return deactivated;
  });
}

export function applyDueScheduledPrices(db) {
  deactivateExpiredDiscounts(db);
  const nowIso = new Date().toISOString();
  const due = db
    .prepare(
      `SELECT s.*, u.name AS creator_name, u.role AS creator_role
       FROM scheduled_price_changes s
       JOIN users u ON u.id = s.created_by
       WHERE s.status = 'pending' AND s.effective_at <= ?
       ORDER BY s.effective_at ASC`
    )
    .all(nowIso);

  if (due.length === 0) return 0;

  return withTransaction(db, () => {
    let applied = 0;
    for (const sched of due) {
      const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(sched.product_id);
      if (!product) continue;

      db.prepare(
        `UPDATE products SET mrp = ?, selling_price = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(sched.new_mrp, sched.new_selling_price, product.id);

      db.prepare(
        `INSERT INTO price_history (product_id, old_mrp, new_mrp, old_selling_price, new_selling_price, changed_by, changed_by_name, change_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        product.id,
        product.mrp,
        sched.new_mrp,
        product.selling_price,
        sched.new_selling_price,
        sched.created_by,
        sched.creator_name,
        sched.reason || 'Scheduled price change applied'
      );

      db.prepare(
        `UPDATE scheduled_price_changes SET status = 'applied', applied_at = datetime('now') WHERE id = ?`
      ).run(sched.id);

      notifyCartCustomersOfPriceChange(db, product, product.selling_price, sched.new_selling_price);

      logAudit(db, {
        actorId: sched.created_by,
        actorName: sched.creator_name,
        actorRole: sched.creator_role,
        action: 'SCHEDULED_PRICE_APPLIED',
        entityType: 'product',
        entityId: product.id,
        details: {
          oldSellingPrice: product.selling_price,
          newSellingPrice: sched.new_selling_price,
          oldMrp: product.mrp,
          newMrp: sched.new_mrp,
          scheduleId: sched.id,
        },
      });
      applied += 1;
    }
    return applied;
  });
}

import {
  getDb,
  withTransaction,
  createNotification,
  logAudit,
} from './db.js';
import { hashPassword, DEFAULT_ROLE_PERMISSIONS, ROLE_LABELS } from './auth.js';

export function ensureSystemRoles() {
  const db = getDb();
  const descriptions = {
    customer: 'Online grocery shopper',
    order_viewer: 'Rush-hour order verification, packing & rider dispatch desk',
    inventory_manager: 'Product catalogue, stock levels, and expiry management',
    price_policy_manager: 'Pricing, MRP, schedules, and return policy management',
    customer_support: 'Complaints and 3-stage return & refund desk',
    hr: 'Human Resources — employee roles, permissions, and rider management',
    rider: 'Delivery Rider — assigned order pickup and doorstep delivery',
    owner_admin: 'Full store ownership, HR provisioning, analytics, and audit control',
  };
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO roles (slug, name, description, permissions_json, is_system)
     VALUES (?, ?, ?, ?, 1)`
  );
  for (const [slug, label] of Object.entries(ROLE_LABELS)) {
    stmt.run(
      slug,
      label,
      descriptions[slug] || '',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS[slug] || [])
    );
  }
  db.prepare(`UPDATE roles SET name = ?, description = ?, permissions_json = ? WHERE slug = 'order_viewer'`).run(
    ROLE_LABELS.order_viewer,
    descriptions.order_viewer,
    JSON.stringify(DEFAULT_ROLE_PERMISSIONS.order_viewer)
  );
}

function addDaysIso(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function seedIfEmpty() {
  ensureSystemRoles();
  const db = getDb();
  const count = db.prepare(`SELECT COUNT(*) AS c FROM users`).get().c;
  if (count > 0) return;

  withTransaction(db, () => {
    const defaultPw = hashPassword('Sudhir@123');

    const insertUser = db.prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, is_active, wallet_balance, membership_tier)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );

    const customerId = insertUser.run(
      'Ananya Verma',
      'customer@sudhirshop.in',
      '+91 98450 23190',
      defaultPw,
      'customer',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.customer),
      240,
      'Sudhir Plus Member'
    ).lastInsertRowid;

    const customer2Id = insertUser.run(
      'Rohan Mehta',
      'rohan@sudhirshop.in',
      '+91 98451 44210',
      defaultPw,
      'customer',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.customer),
      100,
      'Standard'
    ).lastInsertRowid;

    const orderViewerId = insertUser.run(
      'Meera Iyer',
      'viewer@sudhirshop.in',
      '+91 98452 11002',
      defaultPw,
      'order_viewer',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.order_viewer),
      0,
      'Staff'
    ).lastInsertRowid;

    const inventoryId = insertUser.run(
      'Vikram Kulkarni',
      'inventory@sudhirshop.in',
      '+91 98453 22003',
      defaultPw,
      'inventory_manager',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.inventory_manager),
      0,
      'Staff'
    ).lastInsertRowid;

    const priceManagerId = insertUser.run(
      'Priya Nair',
      'pricing@sudhirshop.in',
      '+91 98454 33004',
      defaultPw,
      'price_policy_manager',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.price_policy_manager),
      0,
      'Staff'
    ).lastInsertRowid;

    const supportId = insertUser.run(
      'Karthik Rao',
      'support@sudhirshop.in',
      '+91 98455 44005',
      defaultPw,
      'customer_support',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.customer_support),
      0,
      'Staff'
    ).lastInsertRowid;

    const ownerId = insertUser.run(
      'Sudhir Sharma',
      'admin@sudhirshop.in',
      '+91 98456 55006',
      defaultPw,
      'owner_admin',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.owner_admin),
      0,
      'Owner'
    ).lastInsertRowid;

    // Customer Addresses
    const insertAddr = db.prepare(
      `INSERT INTO addresses (user_id, label, full_address, pincode, is_default) VALUES (?, ?, ?, ?, ?)`
    );
    insertAddr.run(
      customerId,
      'Home · Agra Road',
      'Flat 402, Green Park Apts, Near Sakri Road, Agra Road, Dhule',
      '424001',
      1
    );
    insertAddr.run(
      customerId,
      'Work · Deopur',
      '3rd Floor, Business Square, Deopur Main Rd, Dhule',
      '424002',
      0
    );
    insertAddr.run(
      customer2Id,
      'Home · Walwadi',
      'House 18, Vidya Nagari, Deopur, Dhule',
      '424002',
      1
    );

    // Categories (matching Stitch exactly)
    const insertCat = db.prepare(
      `INSERT INTO categories (slug, name, subtitle, image_url, sort_order) VALUES (?, ?, ?, ?, ?)`
    );
    const catDairy = insertCat.run(
      'dairy',
      'Dairy & Bread',
      'Milk, Paneer, Curd',
      '/assets/cat-dairy.webp',
      1
    ).lastInsertRowid;
    const catProduce = insertCat.run(
      'produce',
      'Fruits & Veg',
      'Farm Fresh Daily',
      '/assets/cat-produce.webp',
      2
    ).lastInsertRowid;
    const catStaples = insertCat.run(
      'staples',
      'Atta, Rice & Dal',
      'Kitchen Essentials',
      '/assets/cat-staples.webp',
      3
    ).lastInsertRowid;
    const catSnacks = insertCat.run(
      'snacks',
      'Snacks & Drinks',
      'Namkeen, Juices',
      '/assets/cat-snacks.webp',
      4
    ).lastInsertRowid;

    // Products (matching Stitch + additional realistic essentials including Cooking Oil @ ₹150)
    const insertProd = db.prepare(
      `INSERT INTO products (
        sku, name, slug, category_id, pack_size, description, image_url, badge_text,
        mrp, selling_price, stock_qty, low_stock_threshold, is_in_stock,
        mfg_date, expiry_date, is_refundable, is_exchangeable, return_policy_text, return_window_hours
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const pMilk = insertProd.run(
      'SSS-DRY-001',
      'Amul Taaza Toned Milk',
      'amul-taaza-toned-milk',
      catDairy,
      '500 ml',
      'Pasteurised toned milk, delivered chilled in insulated bags.',
      '/assets/amul-milk.webp',
      '',
      28,
      27,
      48,
      12,
      1,
      addDaysIso(-1),
      addDaysIso(3),
      0,
      1,
      'Perishable dairy: exchangeable within 4 hours if spoiled or leaked.',
      4
    ).lastInsertRowid;

    const pAtta = insertProd.run(
      'SSS-STP-002',
      'Aashirvaad Shudh Chakki Atta',
      'aashirvaad-shudh-chakki-atta',
      catStaples,
      '5 kg',
      '100% whole wheat chakki atta for soft rotis.',
      '/assets/prod-atta.webp',
      '12% OFF',
      290,
      255,
      26,
      10,
      1,
      addDaysIso(-25),
      addDaysIso(120),
      1,
      1,
      'Eligible for full refund or replacement within 48 hours if seal is broken.',
      48
    ).lastInsertRowid;

    const pPaneer = insertProd.run(
      'SSS-DRY-003',
      'Amul Malai Fresh Paneer',
      'amul-malai-fresh-paneer',
      catDairy,
      '200 g',
      'Soft, rich malai paneer block stored at 4°C.',
      '/assets/prod-paneer.webp',
      '',
      95,
      92,
      8,
      10,
      1,
      addDaysIso(-3),
      addDaysIso(6),
      1,
      1,
      'Eligible for refund/exchange within 12 hours if sour or damaged.',
      12
    ).lastInsertRowid;

    const pMango = insertProd.run(
      'SSS-PRD-004',
      'Ratnagiri Alphonso Mangoes',
      'ratnagiri-alphonso-mangoes',
      catProduce,
      '4 pcs (800 g)',
      'Naturally ripened GI-tagged Ratnagiri Alphonso mangoes.',
      '/assets/prod-mangoes.webp',
      'FRESH',
      399,
      349,
      19,
      8,
      1,
      addDaysIso(-2),
      addDaysIso(5),
      1,
      1,
      'Fresh produce: 100% freshness guarantee — instant refund or replacement within 12 hours.',
      12
    ).lastInsertRowid;

    const pRice = insertProd.run(
      'SSS-STP-005',
      'India Gate Classic Basmati Rice',
      'india-gate-classic-basmati-rice',
      catStaples,
      '1 kg',
      'Aged extra-long grain basmati rice.',
      '/assets/prod-rice.webp',
      '',
      175,
      153,
      34,
      10,
      1,
      addDaysIso(-40),
      addDaysIso(240),
      1,
      1,
      'Returnable within 48 hours in unopened packaging.',
      48
    ).lastInsertRowid;

    const pKurkure = insertProd.run(
      'SSS-SNK-006',
      'Kurkure Masala Munch',
      'kurkure-masala-munch',
      catSnacks,
      '90 g',
      'Crunchy spiced corn puffs snack.',
      '/assets/prod-kurkure.webp',
      '',
      20,
      20,
      62,
      15,
      1,
      addDaysIso(-20),
      addDaysIso(95),
      0,
      1,
      'Non-refundable snack item; exchangeable only if packet is punctured or expired.',
      24
    ).lastInsertRowid;

    const pOil = insertProd.run(
      'SSS-STP-007',
      'Fortune Sunlite Refined Sunflower Oil',
      'fortune-sunlite-sunflower-oil',
      catStaples,
      '1 L',
      'Light, healthy refined sunflower cooking oil pouch.',
      '/assets/prod-oil.webp',
      'DAILY STAPLE',
      165,
      150,
      24,
      8,
      1,
      addDaysIso(-30),
      addDaysIso(180),
      1,
      1,
      'Eligible for refund or exchange within 48 hours if pouch is leaking.',
      48
    ).lastInsertRowid;

    const pSalt = insertProd.run(
      'SSS-STP-008',
      'Tata Salt Vacuum Evaporated Iodised',
      'tata-salt-iodised',
      catStaples,
      '1 kg',
      'Desh ka namak — pure iodised cooking salt.',
      '/assets/prod-salt.webp',
      '',
      28,
      26,
      55,
      12,
      1,
      addDaysIso(-45),
      addDaysIso(365),
      1,
      1,
      'Eligible for refund or replacement within 48 hours.',
      48
    ).lastInsertRowid;

    const pButter = insertProd.run(
      'SSS-DRY-009',
      'Amul Pasteurised Salted Butter',
      'amul-salted-butter',
      catDairy,
      '100 g',
      'Utterly butterly delicious salted table butter.',
      '/assets/prod-butter.webp',
      '',
      60,
      58,
      5,
      10,
      1,
      addDaysIso(-12),
      addDaysIso(40),
      0,
      1,
      'Cold-chain dairy: exchangeable within 6 hours if melted or damaged.',
      6
    ).lastInsertRowid;

    const pGreens = insertProd.run(
      'SSS-PRD-010',
      'Farm Fresh Tomatoes & Coriander Combo',
      'farm-fresh-tomatoes-coriander',
      catProduce,
      '500 g + 100 g',
      'Locally sourced red tomatoes with aromatic dhania.',
      '/assets/prod-tomatoes.webp',
      'FARM PICK',
      48,
      39,
      30,
      10,
      1,
      addDaysIso(0),
      addDaysIso(3),
      1,
      1,
      'Fresh produce guarantee: refund/exchange within 12 hours.',
      12
    ).lastInsertRowid;

    const pCurd = insertProd.run(
      'SSS-DRY-011',
      'Nandini Thick Fresh Curd',
      'nandini-thick-curd',
      catDairy,
      '400 g',
      'Creamy homestyle dahi cup.',
      '/assets/prod-curd.webp',
      'EXPIRING SOON',
      42,
      36,
      7,
      10,
      1,
      addDaysIso(-5),
      addDaysIso(2),
      0,
      1,
      'Exchangeable within 4 hours if damaged.',
      4
    ).lastInsertRowid;

    const pJuice = insertProd.run(
      'SSS-SNK-012',
      'Real Mixed Fruit Juice',
      'real-mixed-fruit-juice',
      catSnacks,
      '1 L',
      'No added preservatives fruit beverage tetra pack.',
      '/assets/prod-juice.webp',
      'OUT OF STOCK',
      130,
      115,
      0,
      8,
      0,
      addDaysIso(-15),
      addDaysIso(90),
      1,
      1,
      'Refundable within 24 hours in sealed condition.',
      24
    ).lastInsertRowid;

    // Expired batch record for inventory demo
    db.prepare(
      `INSERT INTO damaged_expired_records (product_id, record_type, quantity, batch_note, recorded_by, recorded_by_name, recorded_at)
       VALUES (?, 'expired', 4, 'Morning cold-chain audit — removed expired packs from shelf B2', ?, 'Vikram Kulkarni', datetime('now', '-1 day'))`
    ).run(pCurd, inventoryId);

    db.prepare(
      `INSERT INTO damaged_expired_records (product_id, record_type, quantity, batch_note, recorded_by, recorded_by_name, recorded_at)
       VALUES (?, 'damaged', 2, 'Torn outer wrapper during warehouse unloading', ?, 'Vikram Kulkarni', datetime('now', '-2 days'))`
    ).run(pAtta, inventoryId);

    // Price History sample records
    const insertPriceHist = db.prepare(
      `INSERT INTO price_history (product_id, old_mrp, new_mrp, old_selling_price, new_selling_price, changed_by, changed_by_name, change_reason, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Priya Nair', ?, ?)`
    );
    insertPriceHist.run(pAtta, 290, 290, 270, 255, priceManagerId, 'Weekend staple markdown', addDaysIso(-3) + ' 09:30:00');
    insertPriceHist.run(pMango, 420, 399, 379, 349, priceManagerId, 'Direct Ratnagiri harvest discount', addDaysIso(-2) + ' 11:00:00');
    insertPriceHist.run(pOil, 165, 165, 145, 150, priceManagerId, 'Supplier wholesale revision', addDaysIso(-1) + ' 10:15:00');

    // Stock History sample records
    const insertStockHist = db.prepare(
      `INSERT INTO stock_history (product_id, delta_qty, previous_qty, new_qty, reason, reference_id, changed_by, changed_by_name, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Vikram Kulkarni', ?)`
    );
    insertStockHist.run(pMilk, 50, 0, 50, 'Morning dairy restock', 'BATCH-M01', inventoryId, addDaysIso(-1) + ' 06:00:00');
    insertStockHist.run(pButter, -3, 8, 5, 'Low stock after rush orders', '', inventoryId, addDaysIso(0) + ' 08:30:00');

    // Delivery Partners + Linked Rider User Account (RDR-0001)
    const rider1Id = db
      .prepare(
        `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, is_active, address, rider_code, vehicle_no, membership_tier)
         VALUES (?, ?, ?, ?, 'rider', ?, 1, ?, 'RDR-0001', 'KA-03-EL-4821', 'Rider')`
      )
      .run(
        'Rajesh Kumar',
        'rider@sudhirshop.in',
        '+91 99001 78231',
        defaultPw,
        JSON.stringify(DEFAULT_ROLE_PERMISSIONS.rider),
        'Agra Road, Dhule 424001'
      ).lastInsertRowid;

    const insertPartner = db.prepare(
      `INSERT INTO delivery_partners (name, phone, vehicle_no, rating, is_available, user_id, rider_code) VALUES (?, ?, ?, ?, 1, ?, ?)`
    );
    const dp1 = insertPartner.run('Rajesh Kumar', '+91 99001 78231', 'MH-18-EL-4821', 4.9, rider1Id, 'RDR-0001').lastInsertRowid;
    const dp2 = insertPartner.run('Suresh Babu', '+91 99002 65419', 'MH-18-MK-9012', 4.8, null, 'RDR-0002').lastInsertRowid;
    const dp3 = insertPartner.run('Mahesh Gowda', '+91 99003 33182', 'MH-18-HN-2190', 4.7, null, 'RDR-0003').lastInsertRowid;

    // Sample Orders across dates and statuses with unique SSS-YYYYMMDD-XXXX IDs
    const todayPrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const yestDate = addDaysIso(-1);
    const yestPrefix = yestDate.replace(/-/g, '');
    const threeDaysAgo = addDaysIso(-3);
    const threePrefix = threeDaysAgo.replace(/-/g, '');

    const addr1 = JSON.stringify({
      label: 'Home · Agra Road',
      fullAddress: 'Flat 402, Green Park Apts, Near Sakri Road, Agra Road, Dhule',
      pincode: '424001',
    });
    const addr2 = JSON.stringify({
      label: 'Home · Walwadi',
      fullAddress: 'House 18, Vidya Nagari, Deopur, Dhule',
      pincode: '424002',
    });

    const insertOrder = db.prepare(
      `INSERT INTO orders (
        order_number, customer_id, delivery_address_json, payment_method, payment_status,
        subtotal, handling_fee, total_amount, status, delivery_partner_id, estimated_delivery_mins,
        cancellation_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 4, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertOrderItem = db.prepare(
      `INSERT INTO order_items (
        order_id, product_id, product_name, pack_size, image_url, quantity, unit_mrp, unit_price, line_total,
        is_refundable, is_exchangeable, return_policy_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertEvent = db.prepare(
      `INSERT INTO order_delivery_events (order_id, status, title, description, updated_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    // Order 1: Active Out for Delivery (Ananya)
    const o1 = insertOrder.run(
      `SSS-${todayPrefix}-0001`,
      customerId,
      addr1,
      'UPI',
      'paid',
      462,
      466,
      'out_for_delivery',
      dp1,
      6,
      '',
      new Date(Date.now() - 12 * 60000).toISOString(),
      new Date(Date.now() - 4 * 60000).toISOString()
    ).lastInsertRowid;
    insertOrderItem.run(o1, pMilk, 'Amul Taaza Toned Milk', '500 ml', '/assets/amul-milk.webp', 2, 28, 27, 54, 0, 1, 'Exchangeable within 4 hours');
    insertOrderItem.run(o1, pAtta, 'Aashirvaad Shudh Chakki Atta', '5 kg', '/assets/prod-atta.webp', 1, 290, 255, 255, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o1, pRice, 'India Gate Classic Basmati Rice', '1 kg', '/assets/prod-rice.webp', 1, 175, 153, 153, 1, 1, 'Returnable within 48 hours');
    insertEvent.run(o1, 'confirmed', 'Order Confirmed', 'Received by Sudhir Super Shop Dhule', ownerId, new Date(Date.now() - 12 * 60000).toISOString());
    insertEvent.run(o1, 'packed', 'Packed & Quality Checked', 'All 4 items sealed fresh with cold-pack', inventoryId, new Date(Date.now() - 8 * 60000).toISOString());
    insertEvent.run(o1, 'out_for_delivery', 'Out for Delivery', 'Rajesh Kumar is 1.1 km away on Agra Road, Dhule', ownerId, new Date(Date.now() - 4 * 60000).toISOString());

    // Order 2: Delivered Yesterday (Ananya)
    const o2 = insertOrder.run(
      `SSS-${yestPrefix}-0001`,
      customerId,
      addr1,
      'UPI',
      'paid',
      461,
      465,
      'delivered',
      dp2,
      0,
      '',
      yestDate + ' 11:20:00',
      yestDate + ' 11:31:00'
    ).lastInsertRowid;
    const o2Item1 = insertOrderItem.run(o2, pMango, 'Ratnagiri Alphonso Mangoes', '4 pcs (800 g)', '/assets/prod-mangoes.webp', 1, 399, 349, 349, 1, 1, '12-hour freshness guarantee').lastInsertRowid;
    insertOrderItem.run(o2, pPaneer, 'Amul Malai Fresh Paneer', '200 g', '/assets/prod-paneer.webp', 1, 95, 92, 92, 1, 1, '12-hour return policy');
    insertOrderItem.run(o2, pKurkure, 'Kurkure Masala Munch', '90 g', '/assets/prod-kurkure.webp', 1, 20, 20, 20, 0, 1, 'Exchangeable if damaged');
    insertEvent.run(o2, 'confirmed', 'Order Confirmed', 'Received by store', ownerId, yestDate + ' 11:20:00');
    insertEvent.run(o2, 'packed', 'Packed & Quality Checked', 'Freshness checked & sealed', inventoryId, yestDate + ' 11:23:00');
    insertEvent.run(o2, 'out_for_delivery', 'Out for Delivery', 'Picked up by Suresh Babu', ownerId, yestDate + ' 11:25:00');
    insertEvent.run(o2, 'delivered', 'Delivered to Doorstep', 'Delivered safely at Flat 402', ownerId, yestDate + ' 11:31:00');

    // Order 3: Delivered 3 days ago (Ananya)
    const o3 = insertOrder.run(
      `SSS-${threePrefix}-0001`,
      customerId,
      addr1,
      'Card',
      'paid',
      234,
      238,
      'delivered',
      dp1,
      0,
      '',
      threeDaysAgo + ' 17:10:00',
      threeDaysAgo + ' 17:20:00'
    ).lastInsertRowid;
    insertOrderItem.run(o3, pOil, 'Fortune Sunlite Refined Sunflower Oil', '1 L', '/assets/prod-oil.webp', 1, 165, 150, 150, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o3, pSalt, 'Tata Salt Vacuum Evaporated Iodised', '1 kg', '/assets/prod-salt.webp', 1, 28, 26, 26, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o3, pButter, 'Amul Pasteurised Salted Butter', '100 g', '/assets/prod-butter.webp', 1, 60, 58, 58, 0, 1, 'Exchangeable within 6 hours');
    insertEvent.run(o3, 'confirmed', 'Order Confirmed', 'Received by store', ownerId, threeDaysAgo + ' 17:10:00');
    insertEvent.run(o3, 'delivered', 'Delivered to Doorstep', 'Handed over at reception', ownerId, threeDaysAgo + ' 17:20:00');

    // Order 4: Delivered (Rohan Mehta)
    const o4 = insertOrder.run(
      `SSS-${yestPrefix}-0002`,
      customer2Id,
      addr2,
      'COD',
      'paid',
      333,
      337,
      'delivered',
      dp3,
      0,
      '',
      yestDate + ' 19:05:00',
      yestDate + ' 19:16:00'
    ).lastInsertRowid;
    const o4Item1 = insertOrderItem.run(o4, pAtta, 'Aashirvaad Shudh Chakki Atta', '5 kg', '/assets/prod-atta.webp', 1, 290, 255, 255, 1, 1, 'Returnable within 48 hours').lastInsertRowid;
    insertOrderItem.run(o4, pGreens, 'Farm Fresh Tomatoes & Coriander Combo', '500 g + 100 g', '/assets/prod-tomatoes.webp', 2, 48, 39, 78, 1, 1, '12-hour freshness guarantee');
    insertEvent.run(o4, 'confirmed', 'Order Confirmed', 'Received by store', ownerId, yestDate + ' 19:05:00');
    insertEvent.run(o4, 'delivered', 'Delivered to Doorstep', 'COD collected by Mahesh Gowda', ownerId, yestDate + ' 19:16:00');

    // Order 5: Cancelled Order (Rohan Mehta)
    const o5 = insertOrder.run(
      `SSS-${threePrefix}-0002`,
      customer2Id,
      addr2,
      'UPI',
      'refunded',
      153,
      157,
      'cancelled',
      null,
      0,
      'Customer requested cancellation before packing',
      threeDaysAgo + ' 09:40:00',
      threeDaysAgo + ' 09:42:00'
    ).lastInsertRowid;
    insertOrderItem.run(o5, pRice, 'India Gate Classic Basmati Rice', '1 kg', '/assets/prod-rice.webp', 1, 175, 153, 153, 1, 1, 'Returnable within 48 hours');
    insertEvent.run(o5, 'confirmed', 'Order Confirmed', 'Received by store', ownerId, threeDaysAgo + ' 09:40:00');
    insertEvent.run(o5, 'cancelled', 'Order Cancelled', 'Cancelled by customer before dispatch', customer2Id, threeDaysAgo + ' 09:42:00');

    const o6Created = new Date().toISOString();
    const o6 = db
      .prepare(
        `INSERT INTO orders (
          order_number, customer_id, delivery_address_json, payment_method, payment_status,
          subtotal, handling_fee, total_amount, status, delivery_partner_id, estimated_delivery_mins,
          cancellation_reason, workflow_stage, availability_status, stage_updated_at, created_at, updated_at
        ) VALUES (?, ?, ?, 'UPI', 'paid', 150, 4, 154, 'confirmed', NULL, 10, '', 'pending_availability', 'pending', ?, ?, ?)`
      )
      .run(
        `SSS-${todayPrefix}-0002`,
        customer2Id,
        addr2,
        o6Created,
        o6Created,
        o6Created
      ).lastInsertRowid;
    insertOrderItem.run(o6, pOil, 'Fortune Sunlite Refined Sunflower Oil', '1 L', '/assets/prod-oil.webp', 1, 165, 150, 150, 1, 1, 'Returnable within 48 hours');
    insertEvent.run(o6, 'confirmed', 'Order Received', 'Awaiting store availability confirmation', customer2Id, o6Created);

    // Sync seeded workflow stages for Orders 1-5
    db.prepare(`UPDATE orders SET workflow_stage = 'out_for_delivery', availability_status = 'available', stage_updated_at = updated_at WHERE id = ?`).run(o1);
    db.prepare(`UPDATE orders SET workflow_stage = 'delivered', availability_status = 'available', stage_updated_at = updated_at WHERE id IN (?, ?, ?)`).run(o2, o3, o4);
    db.prepare(`UPDATE orders SET workflow_stage = 'cancelled', availability_status = 'available', stage_updated_at = updated_at WHERE id = ?`).run(o5);

    // Seed Cart for Ananya (with Fortune Oil at ₹150 + Milk + Rice so user can immediately test cart and price-change rule!)
    db.prepare(`INSERT INTO cart_items (user_id, product_id, quantity, added_price) VALUES (?, ?, ?, ?)`).run(customerId, pMilk, 2, 27);
    db.prepare(`INSERT INTO cart_items (user_id, product_id, quantity, added_price) VALUES (?, ?, ?, ?)`).run(customerId, pOil, 1, 150);

    // Seed cart add events for analytics ("Most added-to-cart products")
    const insertCartEvt = db.prepare(`INSERT INTO cart_add_events (user_id, product_id, quantity, created_at) VALUES (?, ?, ?, ?)`);
    insertCartEvt.run(customerId, pMilk, 2, yestDate + ' 10:00:00');
    insertCartEvt.run(customerId, pAtta, 1, yestDate + ' 10:02:00');
    insertCartEvt.run(customerId, pMango, 1, yestDate + ' 11:00:00');
    insertCartEvt.run(customerId, pOil, 1, todayPrefix + ' 08:00:00');
    insertCartEvt.run(customer2Id, pAtta, 2, yestDate + ' 18:50:00');
    insertCartEvt.run(customer2Id, pGreens, 2, yestDate + ' 18:55:00');

    // Seed Wishlist for Ananya
    db.prepare(`INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)`).run(customerId, pMango);
    db.prepare(`INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)`).run(customerId, pPaneer);

    // Seed Return Requests across Stage 1 and Stage 3 (closed) so Support Dashboard has rich initial state
    db.prepare(
      `INSERT INTO return_requests (
        request_number, order_id, order_item_id, customer_id, product_id, issue_type, description,
        photo_urls_json, stage, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'damaged_product', 'One mango had a bruised spot on arrival.', ?, 1, 'pending_verification', ?, ?)`
    ).run(
      `RET-${todayPrefix}-0001`,
      o2,
      o2Item1,
      customerId,
      pMango,
      JSON.stringify(['/assets/prod-mangoes.webp']),
      new Date(Date.now() - 45 * 60000).toISOString(),
      new Date(Date.now() - 45 * 60000).toISOString()
    );

    db.prepare(
      `INSERT INTO return_requests (
        request_number, order_id, order_item_id, customer_id, product_id, issue_type, description,
        photo_urls_json, stage, status, verification_decision, verification_reason, verified_by, verified_at,
        customer_preference, customer_confirmation_note, customer_confirmed_at,
        resolution_type, refund_amount, refund_method, resolved_by, resolved_at, closed_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'incorrect_quantity', 'Bag seal looked tampered, customer opted for partial refund.', ?, 3, 'closed', 'approved', 'Verified photo of outer bag tear.', ?, ?, 'refund', 'Customer confirmed UPI refund.', ?, 'refund', 255, 'UPI', ?, ?, ?, ?, ?)`
    ).run(
      `RET-${yestPrefix}-0001`,
      o4,
      o4Item1,
      customer2Id,
      pAtta,
      JSON.stringify(['/assets/prod-atta.webp']),
      supportId,
      yestDate + ' 20:00:00',
      yestDate + ' 20:15:00',
      supportId,
      yestDate + ' 20:30:00',
      yestDate + ' 20:35:00',
      yestDate + ' 19:45:00',
      yestDate + ' 20:35:00'
    );

    // Initial Notifications
    createNotification(db, {
      userId: customerId,
      type: 'delivery',
      title: `Order SSS-${todayPrefix}-0001 is out for delivery`,
      message: 'Rajesh Kumar is 6 minutes away with your groceries.',
      linkPath: `/track/${`SSS-${todayPrefix}-0001`}`,
    });
    createNotification(db, {
      targetRole: 'inventory_manager',
      type: 'low_stock',
      title: 'Low stock alert: Amul Butter & Paneer',
      message: 'Amul Pasteurised Salted Butter (5 left) and Amul Malai Paneer (8 left) are below threshold.',
      linkPath: '/dashboard/inventory',
    });
    createNotification(db, {
      targetRole: 'inventory_manager',
      type: 'expiry',
      title: 'Expiry alert: Nandini Thick Fresh Curd',
      message: 'Expires within 2 days. Inspect batch and mark expired items if needed.',
      linkPath: '/dashboard/inventory',
    });
    createNotification(db, {
      targetRole: 'customer_support',
      type: 'support_pending',
      title: `New return request RET-${todayPrefix}-0001`,
      message: 'Ananya Verma reported a damaged Ratnagiri Alphonso Mangoes pack.',
      linkPath: '/dashboard/support',
    });

    // Initial Audit Logs
    logAudit(db, {
      actorId: ownerId,
      actorName: 'Sudhir Sharma',
      actorRole: 'owner_admin',
      action: 'SYSTEM_INITIALIZED',
      entityType: 'system',
      entityId: '1',
      details: { message: 'Centralized Sudhir Super Shop database seeded with 6 roles and initial catalog' },
    });
    logAudit(db, {
      actorId: priceManagerId,
      actorName: 'Priya Nair',
      actorRole: 'price_policy_manager',
      action: 'PRICE_UPDATED',
      entityType: 'product',
      entityId: String(pOil),
      details: { productName: 'Fortune Sunlite Refined Sunflower Oil', oldPrice: 145, newPrice: 150 },
    });
    logAudit(db, {
      actorId: inventoryId,
      actorName: 'Vikram Kulkarni',
      actorRole: 'inventory_manager',
      action: 'EXPIRED_STOCK_LOGGED',
      entityType: 'product',
      entityId: String(pCurd),
      details: { productName: 'Nandini Thick Fresh Curd', qty: 4 },
    });
  });
}

export function syncAssetImages() {
  const db = getDb();
  const catMap = {
    dairy: '/assets/cat-dairy.webp',
    produce: '/assets/cat-produce.webp',
    staples: '/assets/cat-staples.webp',
    snacks: '/assets/cat-snacks.webp',
  };
  for (const [slug, img] of Object.entries(catMap)) {
    db.prepare(`UPDATE categories SET image_url = ? WHERE slug = ? AND image_url LIKE '%.jpg'`).run(img, slug);
  }
  const prodMap = {
    'SSS-DRY-001': '/assets/amul-milk.webp',
    'SSS-STP-002': '/assets/prod-atta.webp',
    'SSS-DRY-003': '/assets/prod-paneer.webp',
    'SSS-PRD-004': '/assets/prod-mangoes.webp',
    'SSS-STP-005': '/assets/prod-rice.webp',
    'SSS-SNK-006': '/assets/prod-kurkure.webp',
    'SSS-STP-007': '/assets/prod-oil.webp',
    'SSS-STP-008': '/assets/prod-salt.webp',
    'SSS-DRY-009': '/assets/prod-butter.webp',
    'SSS-PRD-010': '/assets/prod-tomatoes.webp',
    'SSS-DRY-011': '/assets/prod-curd.webp',
    'SSS-SNK-012': '/assets/prod-juice.webp',
  };
  for (const [sku, img] of Object.entries(prodMap)) {
    db.prepare(`UPDATE products SET image_url = ? WHERE sku = ? AND (image_url LIKE '%.jpg' OR image_url = '/assets/amul-milk.png')`).run(img, sku);
  }
  const legacyUrlMap = {
    '/assets/amul-milk.png': '/assets/amul-milk.webp',
    '/assets/aashirvaad-shudh-chakki-atta-5-kg.jpg': '/assets/prod-atta.webp',
    '/assets/amul-malai-fresh-paneer-200-g.jpg': '/assets/prod-paneer.webp',
    '/assets/ratnagiri-alphonso-mangoes-4-pcs.jpg': '/assets/prod-mangoes.webp',
    '/assets/india-gate-classic-basmati-rice-1-kg.jpg': '/assets/prod-rice.webp',
    '/assets/kurkure-masala-munch-90-g.jpg': '/assets/prod-kurkure.webp',
    '/assets/atta-rice-and-dal.jpg': '/assets/prod-oil.webp',
    '/assets/dairy-bread-and-eggs.jpg': '/assets/prod-butter.webp',
    '/assets/fruits-and-vegetables.jpg': '/assets/prod-tomatoes.webp',
    '/assets/snacks-and-beverages.jpg': '/assets/prod-juice.webp',
  };
  for (const [oldUrl, newUrl] of Object.entries(legacyUrlMap)) {
    db.prepare(`UPDATE order_items SET image_url = ? WHERE image_url = ?`).run(newUrl, oldUrl);
    db.prepare(`UPDATE return_requests SET photo_urls_json = REPLACE(photo_urls_json, ?, ?) WHERE photo_urls_json LIKE ?`).run(
      oldUrl,
      newUrl,
      `%${oldUrl}%`
    );
  }
}

export function ensureDefaultRiderLinked() {
  const db = getDb();
  ensureSystemRoles();
  const riderExists = db.prepare(`SELECT id FROM users WHERE role = 'rider'`).get();
  if (!riderExists) {
    const dp1 = db.prepare(`SELECT * FROM delivery_partners ORDER BY id ASC LIMIT 1`).get();
    const riderId = db
      .prepare(
        `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, is_active, address, rider_code, vehicle_no, membership_tier)
         VALUES (?, 'rider@sudhirshop.in', ?, ?, 'rider', ?, 1, 'Agra Road, Dhule 424001', 'RDR-0001', ?, 'Rider')`
      )
      .run(
        dp1?.name || 'Rajesh Kumar',
        dp1?.phone || '+91 99001 78231',
        hashPassword('Sudhir@123'),
        JSON.stringify(DEFAULT_ROLE_PERMISSIONS.rider),
        dp1?.vehicle_no || 'MH-18-EL-4821'
      ).lastInsertRowid;
    if (dp1) {
      db.prepare(`UPDATE delivery_partners SET user_id = ?, rider_code = 'RDR-0001' WHERE id = ?`).run(riderId, dp1.id);
    }
  }
  // Migrate legacy seeded Bengaluru demo addresses to Dhule 424001 / 424002 without touching user-added addresses
  db.prepare(
    `UPDATE addresses
     SET label = 'Home · Agra Road',
         full_address = 'Flat 402, Green Park Apts, Near Sakri Road, Agra Road, Dhule',
         pincode = '424001'
     WHERE pincode = '560038' AND full_address LIKE '%Indiranagar, Bengaluru%'`
  ).run();
  db.prepare(
    `UPDATE addresses
     SET label = 'Work · Deopur',
         full_address = '3rd Floor, Business Square, Deopur Main Rd, Dhule',
         pincode = '424002'
     WHERE pincode = '560034' AND full_address LIKE '%Koramangala, Bengaluru%'`
  ).run();
  db.prepare(
    `UPDATE addresses
     SET label = 'Home · Walwadi',
         full_address = 'House 18, Vidya Nagari, Deopur, Dhule',
         pincode = '424002'
     WHERE pincode = '560102' AND full_address LIKE '%HSR Layout, Bengaluru%'`
  ).run();
  db.prepare(
    `UPDATE users SET address = 'Agra Road, Dhule 424001'
     WHERE email = 'rider@sudhirshop.in' AND address LIKE '%Bengaluru%'`
  ).run();
  for (const [email, perms] of [
    ['viewer@sudhirshop.in', DEFAULT_ROLE_PERMISSIONS.order_viewer],
    ['inventory@sudhirshop.in', DEFAULT_ROLE_PERMISSIONS.inventory_manager],
  ]) {
    const u = db.prepare(`SELECT id, permissions_json FROM users WHERE email = ?`).get(email);
    if (u) {
      let arr = [];
      try { arr = JSON.parse(u.permissions_json || '[]'); } catch (_) {}
      if (!arr.includes('orders:process')) {
        db.prepare(`UPDATE users SET permissions_json = ? WHERE id = ?`).run(
          JSON.stringify(Array.from(new Set([...arr, ...perms]))),
          u.id
        );
      }
    }
  }
}

import {
  getDb,
  withTransaction,
  createNotification,
  logAudit,
} from './db.js';
import { hashPassword, DEFAULT_ROLE_PERMISSIONS } from './auth.js';

function addDaysIso(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function seedIfEmpty() {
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
      'Home · Indiranagar',
      'Flat 402, Green Park Apts, 12th Main, Indiranagar, Bengaluru',
      '560038',
      1
    );
    insertAddr.run(
      customerId,
      'Work · Koramangala',
      '3rd Floor, Tech Hub, 80 Feet Rd, Koramangala, Bengaluru',
      '560034',
      0
    );
    insertAddr.run(
      customer2Id,
      'Home · HSR Layout',
      'House 18, 27th Main Rd, Sector 1, HSR Layout, Bengaluru',
      '560102',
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
      '/assets/dairy-bread-and-eggs.jpg',
      1
    ).lastInsertRowid;
    const catProduce = insertCat.run(
      'produce',
      'Fruits & Veg',
      'Farm Fresh Daily',
      '/assets/fruits-and-vegetables.jpg',
      2
    ).lastInsertRowid;
    const catStaples = insertCat.run(
      'staples',
      'Atta, Rice & Dal',
      'Kitchen Essentials',
      '/assets/atta-rice-and-dal.jpg',
      3
    ).lastInsertRowid;
    const catSnacks = insertCat.run(
      'snacks',
      'Snacks & Drinks',
      'Namkeen, Juices',
      '/assets/snacks-and-beverages.jpg',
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
      '/assets/amul-milk.png',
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
      '/assets/aashirvaad-shudh-chakki-atta-5-kg.jpg',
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
      '/assets/amul-malai-fresh-paneer-200-g.jpg',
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
      '/assets/ratnagiri-alphonso-mangoes-4-pcs.jpg',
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
      '/assets/india-gate-classic-basmati-rice-1-kg.jpg',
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
      '/assets/kurkure-masala-munch-90-g.jpg',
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
      '/assets/atta-rice-and-dal.jpg',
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
      '/assets/atta-rice-and-dal.jpg',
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
      '/assets/dairy-bread-and-eggs.jpg',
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
      '/assets/fruits-and-vegetables.jpg',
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
      '/assets/dairy-bread-and-eggs.jpg',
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
      '/assets/snacks-and-beverages.jpg',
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

    // Delivery Partners
    const insertPartner = db.prepare(
      `INSERT INTO delivery_partners (name, phone, vehicle_no, rating, is_available) VALUES (?, ?, ?, ?, 1)`
    );
    const dp1 = insertPartner.run('Rajesh Kumar', '+91 99001 78231', 'KA-03-EL-4821', 4.9).lastInsertRowid;
    const dp2 = insertPartner.run('Suresh Babu', '+91 99002 65419', 'KA-01-MK-9012', 4.8).lastInsertRowid;
    const dp3 = insertPartner.run('Mahesh Gowda', '+91 99003 33182', 'KA-05-HN-2190', 4.7).lastInsertRowid;

    // Sample Orders across dates and statuses with unique SSS-YYYYMMDD-XXXX IDs
    const todayPrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const yestDate = addDaysIso(-1);
    const yestPrefix = yestDate.replace(/-/g, '');
    const threeDaysAgo = addDaysIso(-3);
    const threePrefix = threeDaysAgo.replace(/-/g, '');

    const addr1 = JSON.stringify({
      label: 'Home · Indiranagar',
      fullAddress: 'Flat 402, Green Park Apts, 12th Main, Indiranagar, Bengaluru',
      pincode: '560038',
    });
    const addr2 = JSON.stringify({
      label: 'Home · HSR Layout',
      fullAddress: 'House 18, 27th Main Rd, Sector 1, HSR Layout, Bengaluru',
      pincode: '560102',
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
    insertOrderItem.run(o1, pMilk, 'Amul Taaza Toned Milk', '500 ml', '/assets/amul-milk.png', 2, 28, 27, 54, 0, 1, 'Exchangeable within 4 hours');
    insertOrderItem.run(o1, pAtta, 'Aashirvaad Shudh Chakki Atta', '5 kg', '/assets/aashirvaad-shudh-chakki-atta-5-kg.jpg', 1, 290, 255, 255, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o1, pRice, 'India Gate Classic Basmati Rice', '1 kg', '/assets/india-gate-classic-basmati-rice-1-kg.jpg', 1, 175, 153, 153, 1, 1, 'Returnable within 48 hours');
    insertEvent.run(o1, 'confirmed', 'Order Confirmed', 'Received by Sudhir Super Shop Indiranagar', ownerId, new Date(Date.now() - 12 * 60000).toISOString());
    insertEvent.run(o1, 'packed', 'Packed & Quality Checked', 'All 4 items sealed fresh with cold-pack', inventoryId, new Date(Date.now() - 8 * 60000).toISOString());
    insertEvent.run(o1, 'out_for_delivery', 'Out for Delivery', 'Rajesh Kumar is 1.1 km away on 12th Main Rd', ownerId, new Date(Date.now() - 4 * 60000).toISOString());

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
    const o2Item1 = insertOrderItem.run(o2, pMango, 'Ratnagiri Alphonso Mangoes', '4 pcs (800 g)', '/assets/ratnagiri-alphonso-mangoes-4-pcs.jpg', 1, 399, 349, 349, 1, 1, '12-hour freshness guarantee').lastInsertRowid;
    insertOrderItem.run(o2, pPaneer, 'Amul Malai Fresh Paneer', '200 g', '/assets/amul-malai-fresh-paneer-200-g.jpg', 1, 95, 92, 92, 1, 1, '12-hour return policy');
    insertOrderItem.run(o2, pKurkure, 'Kurkure Masala Munch', '90 g', '/assets/kurkure-masala-munch-90-g.jpg', 1, 20, 20, 20, 0, 1, 'Exchangeable if damaged');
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
    insertOrderItem.run(o3, pOil, 'Fortune Sunlite Refined Sunflower Oil', '1 L', '/assets/atta-rice-and-dal.jpg', 1, 165, 150, 150, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o3, pSalt, 'Tata Salt Vacuum Evaporated Iodised', '1 kg', '/assets/atta-rice-and-dal.jpg', 1, 28, 26, 26, 1, 1, 'Returnable within 48 hours');
    insertOrderItem.run(o3, pButter, 'Amul Pasteurised Salted Butter', '100 g', '/assets/dairy-bread-and-eggs.jpg', 1, 60, 58, 58, 0, 1, 'Exchangeable within 6 hours');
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
    const o4Item1 = insertOrderItem.run(o4, pAtta, 'Aashirvaad Shudh Chakki Atta', '5 kg', '/assets/aashirvaad-shudh-chakki-atta-5-kg.jpg', 1, 290, 255, 255, 1, 1, 'Returnable within 48 hours').lastInsertRowid;
    insertOrderItem.run(o4, pGreens, 'Farm Fresh Tomatoes & Coriander Combo', '500 g + 100 g', '/assets/fruits-and-vegetables.jpg', 2, 48, 39, 78, 1, 1, '12-hour freshness guarantee');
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
    insertOrderItem.run(o5, pRice, 'India Gate Classic Basmati Rice', '1 kg', '/assets/india-gate-classic-basmati-rice-1-kg.jpg', 1, 175, 153, 153, 1, 1, 'Returnable within 48 hours');
    insertEvent.run(o5, 'confirmed', 'Order Confirmed', 'Received by store', ownerId, threeDaysAgo + ' 09:40:00');
    insertEvent.run(o5, 'cancelled', 'Order Cancelled', 'Cancelled by customer before dispatch', customer2Id, threeDaysAgo + ' 09:42:00');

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
      JSON.stringify(['/assets/ratnagiri-alphonso-mangoes-4-pcs.jpg']),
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
      JSON.stringify(['/assets/aashirvaad-shudh-chakki-atta-5-kg.jpg']),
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

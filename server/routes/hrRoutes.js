import express from 'express';
import { getDb, withTransaction, logAudit } from '../db.js';
import {
  ROLES,
  PERMISSION_CATALOG,
  OWNER_EXCLUSIVE_PERMISSIONS,
  hashPassword,
  sanitizeUser,
  requireAnyPermission,
} from '../auth.js';

const router = express.Router();

router.use(requireAnyPermission('employees:manage', 'roles:manage', 'riders:manage', 'hr:manage'));

function sanitizePermsInput(perms, actorRole) {
  if (!Array.isArray(perms)) return [];
  const validKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
  const cleaned = [];
  for (const p of perms) {
    const k = String(p).trim();
    if (actorRole !== ROLES.OWNER_ADMIN && OWNER_EXCLUSIVE_PERMISSIONS.includes(k)) {
      continue;
    }
    if (validKeys.has(k) || (actorRole === ROLES.OWNER_ADMIN && (k === '*' || k === 'hr:manage'))) {
      if (!cleaned.includes(k)) cleaned.push(k);
    }
  }
  return cleaned;
}

function generateRiderCode(db) {
  const row = db
    .prepare(`SELECT rider_code FROM users WHERE rider_code LIKE 'RDR-%' ORDER BY rider_code DESC LIMIT 1`)
    .get();
  let seq = 1;
  if (row?.rider_code) {
    const tail = Number(row.rider_code.slice(4));
    if (Number.isFinite(tail)) seq = tail + 1;
  }
  return `RDR-${String(seq).padStart(4, '0')}`;
}

// HR Dashboard Summary Metrics
router.get('/summary', (req, res) => {
  const db = getDb();
  const empCounts = db
    .prepare(
      `SELECT
         COUNT(*) AS total_employees,
         SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_employees
       FROM users
       WHERE role NOT IN ('customer', 'rider')`
    )
    .get();

  const riderCounts = db
    .prepare(
      `SELECT
         COUNT(*) AS total_riders,
         SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_riders
       FROM users
       WHERE role = 'rider'`
    )
    .get();

  const recentlyCreated = db
    .prepare(
      `SELECT * FROM users
       WHERE role != 'customer'
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 8`
    )
    .all()
    .map((u) => sanitizeUser(u, db));

  const roleDistribution = db
    .prepare(
      `SELECT r.slug, r.name, r.is_system, COUNT(u.id) AS user_count
       FROM roles r
       LEFT JOIN users u ON u.role = r.slug
       WHERE r.slug != 'customer'
       GROUP BY r.slug, r.name, r.is_system
       ORDER BY user_count DESC, r.name ASC`
    )
    .all();

  const recentPermissionChanges = db
    .prepare(
      `SELECT * FROM audit_logs
       WHERE action IN (
         'HR_ACCOUNT_CREATED', 'HR_STATUS_CHANGED', 'HR_AUTHORIZATION_UPDATED',
         'ROLE_CREATED', 'ROLE_UPDATED', 'ROLE_DELETED',
         'EMPLOYEE_CREATED', 'EMPLOYEE_UPDATED', 'EMPLOYEE_STATUS_CHANGED',
         'PERMISSION_UPDATED', 'RIDER_CREATED', 'RIDER_UPDATED', 'RIDER_STATUS_CHANGED',
         'USER_CREATED', 'USER_UPDATED'
       )
       ORDER BY id DESC
       LIMIT 15`
    )
    .all();

  return res.json({
    metrics: {
      totalEmployees: Number(empCounts.total_employees || 0),
      activeEmployees: Number(empCounts.active_employees || 0),
      totalRiders: Number(riderCounts.total_riders || 0),
      activeRiders: Number(riderCounts.active_riders || 0),
    },
    recentlyCreated,
    roleDistribution,
    recentPermissionChanges,
  });
});

// Granular permissions catalog
router.get('/permissions', (req, res) => {
  return res.json({ permissions: PERMISSION_CATALOG });
});

// Roles CRUD (built-in + custom roles)
router.get('/roles', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, COUNT(u.id) AS assigned_count
       FROM roles r
       LEFT JOIN users u ON u.role = r.slug
       GROUP BY r.slug
       ORDER BY r.is_system DESC, r.name ASC`
    )
    .all();
  return res.json({
    roles: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      description: r.description,
      permissions: JSON.parse(r.permissions_json || '[]'),
      isSystem: Number(r.is_system) === 1,
      assignedCount: Number(r.assigned_count || 0),
      createdAt: r.created_at,
    })),
  });
});

router.post('/roles', requireAnyPermission('roles:manage'), (req, res) => {
  const { name, description = '', permissions = [] } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Role name is required.' });
  }
  const cleanName = String(name).trim();
  const baseSlug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const slug = baseSlug || `role_${Date.now()}`;

  const db = getDb();
  const exists = db.prepare(`SELECT slug FROM roles WHERE slug = ? OR LOWER(name) = LOWER(?)`).get(slug, cleanName);
  if (exists) {
    return res.status(409).json({ error: 'A role with this name already exists.' });
  }

  const safePerms = sanitizePermsInput(permissions, req.user.role);
  db.prepare(
    `INSERT INTO roles (slug, name, description, permissions_json, is_system, created_by)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(slug, cleanName, String(description).trim(), JSON.stringify(safePerms), req.user.id);

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'ROLE_CREATED',
    entityType: 'role',
    entityId: slug,
    details: { name: cleanName, permissions: safePerms },
  });

  const created = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(slug);
  return res.status(201).json({
    role: {
      slug: created.slug,
      name: created.name,
      description: created.description,
      permissions: safePerms,
      isSystem: false,
      assignedCount: 0,
    },
  });
});

router.patch('/roles/:slug', requireAnyPermission('roles:manage'), (req, res) => {
  const slug = String(req.params.slug);
  const db = getDb();
  const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(slug);
  if (!roleRow) return res.status(404).json({ error: 'Role not found.' });

  if (slug === ROLES.OWNER_ADMIN && req.user.role !== ROLES.OWNER_ADMIN) {
    return res.status(403).json({ error: 'HR cannot modify Owner role permissions.' });
  }
  if (slug === ROLES.HR && req.user.role !== ROLES.OWNER_ADMIN) {
    return res.status(403).json({ error: 'Only the Owner can modify the HR role.' });
  }

  const nextName = req.body?.name ? String(req.body.name).trim() : roleRow.name;
  const nextDesc = req.body?.description !== undefined ? String(req.body.description).trim() : roleRow.description;
  const nextPerms = Array.isArray(req.body?.permissions)
    ? sanitizePermsInput(req.body.permissions, req.user.role)
    : JSON.parse(roleRow.permissions_json || '[]');

  db.prepare(
    `UPDATE roles SET name = ?, description = ?, permissions_json = ?, updated_at = datetime('now') WHERE slug = ?`
  ).run(nextName, nextDesc, JSON.stringify(nextPerms), slug);

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'ROLE_UPDATED',
    entityType: 'role',
    entityId: slug,
    details: { name: nextName, permissions: nextPerms },
  });

  return res.json({
    role: {
      slug,
      name: nextName,
      description: nextDesc,
      permissions: nextPerms,
      isSystem: Number(roleRow.is_system) === 1,
    },
  });
});

router.delete('/roles/:slug', requireAnyPermission('roles:manage'), (req, res) => {
  const slug = String(req.params.slug);
  const db = getDb();
  const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(slug);
  if (!roleRow) return res.status(404).json({ error: 'Role not found.' });
  if (Number(roleRow.is_system) === 1) {
    return res.status(400).json({ error: 'Built-in system roles cannot be deleted.' });
  }
  const assigned = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = ?`).get(slug).c;
  if (assigned > 0) {
    return res.status(409).json({ error: `Cannot delete role while ${assigned} employee(s) are assigned to it.` });
  }

  db.prepare(`DELETE FROM roles WHERE slug = ?`).run(slug);
  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'ROLE_DELETED',
    entityType: 'role',
    entityId: slug,
    details: { name: roleRow.name },
  });
  return res.json({ ok: true });
});

// Employee Management
router.get('/employees', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM users WHERE role NOT IN ('customer', 'rider') ORDER BY id ASC`)
    .all();
  return res.json({ employees: rows.map((r) => sanitizeUser(r, db)) });
});

router.get('/employees/:id', (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid);
  if (!row) return res.status(404).json({ error: 'Employee not found.' });

  const activity = db
    .prepare(
      `SELECT * FROM audit_logs
       WHERE actor_id = ? OR (entity_type = 'user' AND entity_id = ?)
       ORDER BY id DESC LIMIT 40`
    )
    .all(uid, String(uid));

  return res.json({ employee: sanitizeUser(row, db), activity });
});

router.post('/employees', requireAnyPermission('employees:manage'), (req, res) => {
  const { name, email, phone, address = '', password, role, permissions } = req.body || {};
  if (!name || !email || !phone || !password || !role) {
    return res.status(400).json({ error: 'Name, email, phone, password, and role are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (role === ROLES.OWNER_ADMIN) {
    return res.status(403).json({ error: 'HR cannot create Owner/Admin accounts.' });
  }
  if (role === ROLES.HR && req.user.role !== ROLES.OWNER_ADMIN && !req.user.canCreateHr) {
    return res.status(403).json({ error: 'Only the Owner (or Owner-authorized HR) can create HR accounts.' });
  }

  const db = getDb();
  const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(String(role));
  if (!roleRow) return res.status(400).json({ error: 'Selected role does not exist.' });

  const exists = db.prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (exists) return res.status(409).json({ error: 'Email already in use.' });

  const roleDefaultPerms = JSON.parse(roleRow.permissions_json || '[]');
  const effectivePerms = Array.isArray(permissions)
    ? sanitizePermsInput(permissions, req.user.role)
    : sanitizePermsInput(roleDefaultPerms, req.user.role);

  const info = db
    .prepare(
      `INSERT INTO users (name, email, phone, address, password_hash, role, permissions_json, is_active, created_by, membership_tier)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'Staff')`
    )
    .run(
      String(name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(address).trim(),
      hashPassword(String(password)),
      roleRow.slug,
      JSON.stringify(effectivePerms),
      req.user.id
    );

  const created = sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(info.lastInsertRowid), db);
  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'EMPLOYEE_CREATED',
    entityType: 'user',
    entityId: created.id,
    details: { email: created.email, role: created.role, permissions: effectivePerms },
  });

  return res.status(201).json({ employee: created });
});

router.patch('/employees/:id', requireAnyPermission('employees:manage', 'roles:manage'), (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid);
  if (!target) return res.status(404).json({ error: 'Employee not found.' });

  // Strict security boundaries
  if (target.role === ROLES.OWNER_ADMIN && req.user.role !== ROLES.OWNER_ADMIN) {
    return res.status(403).json({ error: 'HR cannot modify or deactivate the Owner account.' });
  }
  if (target.role === ROLES.HR && req.user.role !== ROLES.OWNER_ADMIN && !req.user.canCreateHr && target.id !== req.user.id) {
    return res.status(403).json({ error: 'Only the Owner can modify or deactivate HR accounts.' });
  }
  if (req.body?.role === ROLES.OWNER_ADMIN && req.user.role !== ROLES.OWNER_ADMIN) {
    return res.status(403).json({ error: 'HR cannot assign Owner role.' });
  }
  if (req.body?.role === ROLES.HR && req.user.role !== ROLES.OWNER_ADMIN && !req.user.canCreateHr) {
    return res.status(403).json({ error: 'HR cannot assign the HR role without Owner authorization.' });
  }

  let nextRole = target.role;
  let roleDefaultPerms = null;
  if (req.body?.role && req.body.role !== target.role) {
    const roleRow = db.prepare(`SELECT * FROM roles WHERE slug = ?`).get(String(req.body.role));
    if (!roleRow) return res.status(400).json({ error: 'Target role does not exist.' });
    nextRole = roleRow.slug;
    roleDefaultPerms = JSON.parse(roleRow.permissions_json || '[]');
  }

  const prevPerms = JSON.parse(target.permissions_json || '[]');
  let nextPerms = prevPerms;
  if (Array.isArray(req.body?.permissions)) {
    // Prevent non-owner from granting themselves or anyone '*' or 'hr:manage'
    const raw = req.body.permissions;
    if (req.user.role !== ROLES.OWNER_ADMIN && raw.some((p) => OWNER_EXCLUSIVE_PERMISSIONS.includes(p))) {
      return res.status(403).json({ error: 'HR cannot grant Owner-level permissions.' });
    }
    nextPerms = sanitizePermsInput(raw, req.user.role);
  } else if (roleDefaultPerms) {
    nextPerms = sanitizePermsInput(roleDefaultPerms, req.user.role);
  }

  const nextActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : target.is_active;
  const nextName = req.body?.name ? String(req.body.name).trim() : target.name;
  const nextPhone = req.body?.phone ? String(req.body.phone).trim() : target.phone;
  const nextAddress = req.body?.address !== undefined ? String(req.body.address).trim() : target.address;

  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, address = ?, role = ?, permissions_json = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextName, nextPhone, nextAddress, nextRole, JSON.stringify(nextPerms), nextActive, uid);

  if (nextActive === 0) {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
  }

  const permsChanged = JSON.stringify(prevPerms) !== JSON.stringify(nextPerms) || nextRole !== target.role;
  if (permsChanged) {
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'PERMISSION_UPDATED',
      entityType: 'user',
      entityId: uid,
      details: {
        targetEmail: target.email,
        oldRole: target.role,
        newRole: nextRole,
        oldPermissions: prevPerms,
        newPermissions: nextPerms,
      },
    });
  }

  if (req.body?.isActive !== undefined && nextActive !== target.is_active) {
    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'EMPLOYEE_STATUS_CHANGED',
      entityType: 'user',
      entityId: uid,
      details: { targetEmail: target.email, isActive: nextActive === 1 },
    });
  }

  return res.json({ employee: sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db) });
});

// Rider Management
router.get('/riders', requireAnyPermission('riders:manage', 'employees:manage'), (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.*,
              dp.id AS partner_id, dp.rating AS partner_rating, dp.is_available,
              (SELECT COUNT(*) FROM orders o WHERE o.delivery_partner_id = dp.id) AS total_deliveries,
              (SELECT COUNT(*) FROM orders o WHERE o.delivery_partner_id = dp.id AND o.status = 'delivered') AS completed_deliveries
       FROM users u
       LEFT JOIN delivery_partners dp ON dp.user_id = u.id
       WHERE u.role = 'rider'
       ORDER BY u.id DESC`
    )
    .all();

  return res.json({
    riders: rows.map((r) => ({
      ...sanitizeUser(r, db),
      partnerId: r.partner_id,
      rating: r.partner_rating || 4.9,
      isAvailable: Number(r.is_available ?? 1) === 1,
      totalDeliveries: Number(r.total_deliveries || 0),
      completedDeliveries: Number(r.completed_deliveries || 0),
    })),
  });
});

router.get('/riders/:id', requireAnyPermission('riders:manage', 'employees:manage'), (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.*, dp.id AS partner_id, dp.rating AS partner_rating, dp.is_available
       FROM users u
       LEFT JOIN delivery_partners dp ON dp.user_id = u.id
       WHERE u.id = ? AND u.role = 'rider'`
    )
    .get(uid);
  if (!row) return res.status(404).json({ error: 'Rider not found.' });

  const deliveries = row.partner_id
    ? db
        .prepare(
          `SELECT order_number, status, total_amount, estimated_delivery_mins, created_at, updated_at
           FROM orders WHERE delivery_partner_id = ? ORDER BY id DESC LIMIT 25`
        )
        .all(row.partner_id)
    : [];

  return res.json({
    rider: { ...sanitizeUser(row, db), partnerId: row.partner_id, rating: row.partner_rating || 4.9 },
    deliveries,
  });
});

router.post('/riders', requireAnyPermission('riders:manage', 'employees:manage'), (req, res) => {
  const {
    name,
    email,
    phone,
    address = '',
    vehicleNo = 'KA-01-SSS-0001',
    riderCode,
    password,
    permissions = ['delivery:rider'],
  } = req.body || {};

  if (!name || !email || !phone || !password) {
    return res.status(400).json({ error: 'Rider name, email, mobile number, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = getDb();
  const exists = db.prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (exists) return res.status(409).json({ error: 'A user with this email already exists.' });

  const assignedCode = riderCode && String(riderCode).trim()
    ? String(riderCode).trim().toUpperCase()
    : generateRiderCode(db);

  const dupCode = db.prepare(`SELECT id FROM users WHERE rider_code = ?`).get(assignedCode);
  if (dupCode) return res.status(409).json({ error: `Rider ID ${assignedCode} is already assigned.` });

  const safePerms = sanitizePermsInput(
    Array.isArray(permissions) && permissions.length > 0 ? permissions : ['delivery:rider'],
    req.user.role
  );

  const created = withTransaction(db, () => {
    const uInfo = db
      .prepare(
        `INSERT INTO users (
          name, email, phone, address, rider_code, vehicle_no, password_hash,
          role, permissions_json, is_active, created_by, membership_tier
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'rider', ?, 1, ?, 'Rider')`
      )
      .run(
        String(name).trim(),
        String(email).trim().toLowerCase(),
        String(phone).trim(),
        String(address).trim(),
        assignedCode,
        String(vehicleNo).trim(),
        hashPassword(String(password)),
        JSON.stringify(safePerms),
        req.user.id
      );

    const uid = uInfo.lastInsertRowid;
    db.prepare(
      `INSERT INTO delivery_partners (name, phone, vehicle_no, rating, is_available, user_id, rider_code)
       VALUES (?, ?, ?, 5.0, 1, ?, ?)`
    ).run(String(name).trim(), String(phone).trim(), String(vehicleNo).trim(), uid, assignedCode);

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'RIDER_CREATED',
      entityType: 'user',
      entityId: uid,
      details: { riderCode: assignedCode, email: String(email).trim().toLowerCase(), permissions: safePerms },
    });

    return sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db);
  });

  return res.status(201).json({ rider: created });
});

router.patch('/riders/:id', requireAnyPermission('riders:manage', 'employees:manage'), (req, res) => {
  const uid = Number(req.params.id);
  const db = getDb();
  const target = db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'rider'`).get(uid);
  if (!target) return res.status(404).json({ error: 'Rider not found.' });

  const nextActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : target.is_active;
  const nextName = req.body?.name ? String(req.body.name).trim() : target.name;
  const nextPhone = req.body?.phone ? String(req.body.phone).trim() : target.phone;
  const nextAddress = req.body?.address !== undefined ? String(req.body.address).trim() : target.address;
  const nextVehicle = req.body?.vehicleNo !== undefined ? String(req.body.vehicleNo).trim() : target.vehicle_no;
  const prevPerms = JSON.parse(target.permissions_json || '[]');
  const nextPerms = Array.isArray(req.body?.permissions)
    ? sanitizePermsInput(req.body.permissions, req.user.role)
    : prevPerms;

  withTransaction(db, () => {
    db.prepare(
      `UPDATE users
       SET name = ?, phone = ?, address = ?, vehicle_no = ?, permissions_json = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextName, nextPhone, nextAddress, nextVehicle, JSON.stringify(nextPerms), nextActive, uid);

    db.prepare(
      `UPDATE delivery_partners SET name = ?, phone = ?, vehicle_no = ?, is_available = ? WHERE user_id = ?`
    ).run(nextName, nextPhone, nextVehicle, nextActive, uid);

    if (nextActive === 0) {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
    }

    if (nextActive !== target.is_active) {
      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'RIDER_STATUS_CHANGED',
        entityType: 'user',
        entityId: uid,
        details: { riderCode: target.rider_code, isActive: nextActive === 1 },
      });
    }
    if (JSON.stringify(prevPerms) !== JSON.stringify(nextPerms)) {
      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'PERMISSION_UPDATED',
        entityType: 'user',
        entityId: uid,
        details: { riderCode: target.rider_code, oldPermissions: prevPerms, newPermissions: nextPerms },
      });
    }
  });

  return res.json({ rider: sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(uid), db) });
});

router.get('/audit-logs', (req, res) => {
  const db = getDb();
  const logs = db.prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120`).all();
  return res.json({ logs });
});

export default router;

import crypto from 'node:crypto';
import { getDb } from './db.js';

export const ROLES = {
  CUSTOMER: 'customer',
  ORDER_VIEWER: 'order_viewer',
  INVENTORY_MANAGER: 'inventory_manager',
  PRICE_POLICY_MANAGER: 'price_policy_manager',
  CUSTOMER_SUPPORT: 'customer_support',
  HR: 'hr',
  RIDER: 'rider',
  OWNER_ADMIN: 'owner_admin',
};

export const ROLE_LABELS = {
  customer: 'Customer',
  order_viewer: 'Order Viewer',
  inventory_manager: 'Inventory Manager',
  price_policy_manager: 'Price & Product Policy Manager',
  customer_support: 'Customer Support',
  hr: 'Human Resources (HR)',
  rider: 'Delivery Rider',
  owner_admin: 'Owner / Admin',
};

export const DEFAULT_ROLE_PERMISSIONS = {
  customer: ['shop', 'cart', 'orders:own', 'returns:own', 'wishlist'],
  order_viewer: ['orders:view', 'orders:process'],
  inventory_manager: ['inventory:manage', 'categories:manage', 'expiry:manage', 'orders:view', 'orders:process'],
  price_policy_manager: ['pricing:manage', 'policies:manage', 'price_history:view'],
  customer_support: ['returns:manage', 'orders:view', 'complaints:manage'],
  hr: ['employees:manage', 'roles:manage', 'riders:manage', 'orders:view', 'audit:view'],
  rider: ['delivery:rider'],
  owner_admin: [
    '*',
    'hr:manage',
    'users:manage',
    'employees:manage',
    'roles:manage',
    'riders:manage',
    'analytics:view',
    'reports:download',
    'audit:view',
    'delivery:manage',
    'orders:view',
    'orders:process',
    'orders:manage',
    'inventory:manage',
    'pricing:manage',
    'returns:manage',
    'customers:manage',
  ],
};

export const OWNER_EXCLUSIVE_PERMISSIONS = ['*', 'hr:manage'];

export const PERMISSION_CATALOG = [
  { key: 'orders:view', label: 'View orders', group: 'Orders' },
  { key: 'orders:process', label: 'Process live orders (availability, packing & dispatch)', group: 'Orders' },
  { key: 'orders:manage', label: 'Manage / cancel orders', group: 'Orders' },
  { key: 'delivery:manage', label: 'Manage deliveries & dispatch', group: 'Delivery' },
  { key: 'delivery:rider', label: 'Rider assigned deliveries', group: 'Delivery' },
  { key: 'inventory:manage', label: 'Update inventory & products', group: 'Inventory' },
  { key: 'categories:manage', label: 'Manage categories', group: 'Inventory' },
  { key: 'expiry:manage', label: 'Manage product expiry & write-offs', group: 'Inventory' },
  { key: 'pricing:manage', label: 'Change product prices', group: 'Pricing' },
  { key: 'policies:manage', label: 'Manage return policies', group: 'Pricing' },
  { key: 'price_history:view', label: 'View price history', group: 'Pricing' },
  { key: 'returns:manage', label: 'Process returns & refunds', group: 'Support' },
  { key: 'complaints:manage', label: 'Manage complaints', group: 'Support' },
  { key: 'customers:manage', label: 'Manage customers', group: 'Customers' },
  { key: 'analytics:view', label: 'View analytics', group: 'Analytics' },
  { key: 'reports:download', label: 'Download reports', group: 'Analytics' },
  { key: 'audit:view', label: 'View audit logs', group: 'Security' },
  { key: 'employees:manage', label: 'Manage employees', group: 'HR' },
  { key: 'roles:manage', label: 'Manage custom roles & permissions', group: 'HR' },
  { key: 'riders:manage', label: 'Manage delivery riders', group: 'HR' },
];

export const ALL_PERMISSIONS = PERMISSION_CATALOG.map((p) => p.key);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, hex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function createSession(db, userId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).run(
    tokenHash,
    userId,
    expiresAt
  );
  return { rawToken, expiresAt };
}

export function destroySession(db, rawToken) {
  if (!rawToken) return;
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(rawToken));
}

export function sanitizeUser(row, dbOverride = null) {
  if (!row) return null;
  let permissions = [];
  try {
    permissions = JSON.parse(row.permissions_json || '[]');
  } catch (_) {
    permissions = DEFAULT_ROLE_PERMISSIONS[row.role] || [];
  }
  let roleLabel = ROLE_LABELS[row.role] || row.role;
  try {
    const db = dbOverride || getDb();
    const roleRow = db.prepare(`SELECT name FROM roles WHERE slug = ?`).get(row.role);
    if (roleRow?.name) roleLabel = roleRow.name;
  } catch (_) {}

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    roleLabel,
    permissions,
    isActive: Number(row.is_active) === 1,
    canCreateHr: Number(row.can_create_hr || 0) === 1,
    address: row.address || '',
    riderCode: row.rider_code || '',
    vehicleNo: row.vehicle_no || '',
    walletBalance: Number(row.wallet_balance || 0),
    membershipTier: row.membership_tier || 'Standard',
    whatsappAlerts: row.whatsapp_alerts === undefined ? true : Number(row.whatsapp_alerts) === 1,
    defaultUpi: row.default_upi || '',
    createdAt: row.created_at,
  };
}

export function attachUser(req, res, next) {
  const db = getDb();
  const cookies = parseCookies(req.headers.cookie || '');
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const rawToken = bearer || cookies.sss_session || '';

  if (!rawToken) {
    req.user = null;
    return next();
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);

  if (!row || row.expires_at < new Date().toISOString() || Number(row.is_active) !== 1) {
    if (row) db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    req.user = null;
    return next();
  }

  req.sessionToken = rawToken;
  req.user = sanitizeUser(row);
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    return next();
  };
}

export function hasPermission(user, perm) {
  if (!user) return false;
  if (user.role === ROLES.OWNER_ADMIN) return true;
  if (Array.isArray(user.permissions) && (user.permissions.includes('*') || user.permissions.includes(perm))) {
    return true;
  }
  return false;
}

export function requirePermission(perm) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!hasPermission(req.user, perm)) {
      return res.status(403).json({ error: `Permission denied (${perm}).` });
    }
    return next();
  };
}

export function requireAnyPermission(...perms) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (perms.some((p) => hasPermission(req.user, p))) {
      return next();
    }
    return res.status(403).json({ error: `Permission denied (requires ${perms.join(' or ')}).` });
  };
}

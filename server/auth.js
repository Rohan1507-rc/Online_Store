import crypto from 'node:crypto';
import { getDb } from './db.js';

export const ROLES = {
  CUSTOMER: 'customer',
  ORDER_VIEWER: 'order_viewer',
  INVENTORY_MANAGER: 'inventory_manager',
  PRICE_POLICY_MANAGER: 'price_policy_manager',
  CUSTOMER_SUPPORT: 'customer_support',
  OWNER_ADMIN: 'owner_admin',
};

export const ROLE_LABELS = {
  customer: 'Customer',
  order_viewer: 'Order Viewer (Read-Only)',
  inventory_manager: 'Inventory Manager',
  price_policy_manager: 'Price & Product Policy Manager',
  customer_support: 'Customer Support',
  owner_admin: 'Owner / Admin',
};

export const DEFAULT_ROLE_PERMISSIONS = {
  customer: ['shop', 'cart', 'orders:own', 'returns:own', 'wishlist'],
  order_viewer: ['orders:view'],
  inventory_manager: ['inventory:manage', 'categories:manage', 'expiry:manage', 'orders:view'],
  price_policy_manager: ['pricing:manage', 'policies:manage', 'price_history:view'],
  customer_support: ['returns:manage', 'orders:view', 'complaints:manage'],
  owner_admin: [
    '*',
    'users:manage',
    'roles:manage',
    'analytics:view',
    'reports:download',
    'audit:view',
    'delivery:manage',
    'orders:view',
    'orders:manage',
    'inventory:manage',
    'pricing:manage',
    'returns:manage',
  ],
};

export const ALL_PERMISSIONS = [
  'orders:view',
  'orders:manage',
  'delivery:manage',
  'inventory:manage',
  'categories:manage',
  'expiry:manage',
  'pricing:manage',
  'policies:manage',
  'price_history:view',
  'returns:manage',
  'complaints:manage',
  'users:manage',
  'roles:manage',
  'analytics:view',
  'reports:download',
  'audit:view',
];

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

export function sanitizeUser(row) {
  if (!row) return null;
  let permissions = [];
  try {
    permissions = JSON.parse(row.permissions_json || '[]');
  } catch (_) {
    permissions = DEFAULT_ROLE_PERMISSIONS[row.role] || [];
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    permissions,
    isActive: Number(row.is_active) === 1,
    walletBalance: Number(row.wallet_balance || 0),
    membershipTier: row.membership_tier || 'Standard',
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

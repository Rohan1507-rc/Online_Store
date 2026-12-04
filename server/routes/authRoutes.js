import express from 'express';
import { getDb, createNotification, logAudit } from '../db.js';
import {
  ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  sanitizeUser,
  requireAuth,
} from '../auth.js';

const router = express.Router();

function setSessionCookie(res, token) {
  res.cookie('sss_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(String(email).trim());

  if (!row || !verifyPassword(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (Number(row.is_active) !== 1) {
    return res.status(403).json({ error: 'This account has been deactivated. Contact Owner/Admin.' });
  }

  const { rawToken } = createSession(db, row.id);
  setSessionCookie(res, rawToken);

  const user = sanitizeUser(row);
  logAudit(db, {
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: user.id,
    details: { email: user.email },
  });

  return res.json({ user, token: rawToken });
});

router.post('/register', (req, res) => {
  const { name, email, phone, password, address, pincode } = req.body || {};
  if (!name || !email || !phone || !password) {
    return res.status(400).json({ error: 'Name, email, phone, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = getDb();
  const existing = db.prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const pwHash = hashPassword(String(password));
  const result = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, is_active, wallet_balance, membership_tier)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'Standard')`
    )
    .run(
      String(name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      pwHash,
      ROLES.CUSTOMER,
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.customer)
    );

  const userId = result.lastInsertRowid;
  if (address && String(address).trim()) {
    db.prepare(
      `INSERT INTO addresses (user_id, label, full_address, pincode, is_default) VALUES (?, 'Home', ?, ?, 1)`
    ).run(userId, String(address).trim(), String(pincode || '560038').trim());
  }

  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  const { rawToken } = createSession(db, userId);
  setSessionCookie(res, rawToken);

  createNotification(db, {
    userId,
    type: 'order',
    title: 'Welcome to Sudhir Super Shop!',
    message: 'Enjoy 10-minute delivery on fresh Indian groceries.',
    linkPath: '/',
  });

  logAudit(db, {
    actorId: userId,
    actorName: userRow.name,
    actorRole: 'customer',
    action: 'CUSTOMER_REGISTERED',
    entityType: 'user',
    entityId: userId,
    details: { email: userRow.email },
  });

  return res.status(201).json({ user: sanitizeUser(userRow), token: rawToken });
});

router.post('/logout', (req, res) => {
  const db = getDb();
  if (req.sessionToken) {
    destroySession(db, req.sessionToken);
  }
  res.clearCookie('sss_session', { path: '/' });
  return res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) {
    return res.json({ user: null, addresses: [] });
  }
  const db = getDb();
  const addresses = db
    .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
    .all(req.user.id);
  return res.json({ user: req.user, addresses });
});

router.post('/addresses', requireAuth, (req, res) => {
  const { label, fullAddress, pincode, isDefault } = req.body || {};
  if (!label || !fullAddress) {
    return res.status(400).json({ error: 'Label and full address are required.' });
  }
  const db = getDb();
  if (isDefault) {
    db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(req.user.id);
  }
  const info = db
    .prepare(`INSERT INTO addresses (user_id, label, full_address, pincode, is_default) VALUES (?, ?, ?, ?, ?)`)
    .run(req.user.id, String(label).trim(), String(fullAddress).trim(), String(pincode || '560038').trim(), isDefault ? 1 : 0);

  const addresses = db
    .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
    .all(req.user.id);
  return res.status(201).json({ id: info.lastInsertRowid, addresses });
});

router.delete('/addresses/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(`DELETE FROM addresses WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  const addresses = db
    .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
    .all(req.user.id);
  return res.json({ addresses });
});

router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ? OR target_role = ?
       ORDER BY is_read ASC, id DESC
       LIMIT 50`
    )
    .all(req.user.id, req.user.role);
  const unreadCount = rows.filter((n) => Number(n.is_read) === 0).length;
  return res.json({ notifications: rows, unreadCount });
});

router.post('/notifications/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(
    `UPDATE notifications SET is_read = 1
     WHERE id = ? AND (user_id = ? OR target_role = ?)`
  ).run(Number(req.params.id), req.user.id, req.user.role);
  return res.json({ ok: true });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(
    `UPDATE notifications SET is_read = 1
     WHERE user_id = ? OR target_role = ?`
  ).run(req.user.id, req.user.role);
  return res.json({ ok: true });
});

export default router;

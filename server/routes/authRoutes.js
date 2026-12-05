import crypto from 'node:crypto';
import express from 'express';
import {
  getDb,
  createNotification,
  logAudit,
  DHULE_RESTRICTION_MESSAGE,
  normalizePincode,
  isServiceablePincode,
} from '../db.js';
import {
  ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  hashPassword,
  verifyPassword,
  hashToken,
  createSession,
  destroySession,
  sanitizeUser,
  requireAuth,
} from '../auth.js';

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePhone(phone = '') {
  return String(phone).replace(/\D/g, '').slice(-10);
}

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
  if (!EMAIL_RE.test(String(email).trim())) {
    return res.status(400).json({ error: 'Check your email address format.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  const normalizedPin = normalizePincode(pincode);
  if (!isServiceablePincode(normalizedPin)) {
    return res.status(400).json({
      code: 'OUT_OF_SERVICE_AREA',
      error: DHULE_RESTRICTION_MESSAGE,
    });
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
    ).run(userId, String(address).trim(), normalizedPin);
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

router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Check your email address format.' });
  }

  const db = getDb();
  const userRow = db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(email);

  if (!userRow || Number(userRow.is_active) !== 1) {
    return res.json({
      ok: true,
      message: 'If an active account exists for this email, a 6-digit verification code has been issued.',
    });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare(`UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0`).run(userRow.id);
  db.prepare(
    `INSERT INTO password_resets (user_id, code_hash, expires_at, used) VALUES (?, ?, ?, 0)`
  ).run(userRow.id, codeHash, expiresAt);

  logAudit(db, {
    actorId: userRow.id,
    actorName: userRow.name,
    actorRole: userRow.role,
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'user',
    entityId: userRow.id,
    details: { email: userRow.email },
  });

  return res.json({
    ok: true,
    message: 'Verification code issued. Enter the 6-digit code and choose a new password.',
    ...(process.env.SMTP_HOST ? {} : { devCode: code }),
  });
});

router.post('/reset-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Check your email address format.' });
  }
  if (!code || code.length !== 6) {
    return res.status(400).json({ error: 'Enter the 6-digit verification code.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const db = getDb();
  const userRow = db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(email);
  if (!userRow || Number(userRow.is_active) !== 1) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }

  const resetRow = db
    .prepare(
      `SELECT * FROM password_resets
       WHERE user_id = ? AND code_hash = ? AND used = 0
       ORDER BY id DESC LIMIT 1`
    )
    .get(userRow.id, hashToken(code));

  if (!resetRow || resetRow.expires_at < new Date().toISOString()) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(newPassword),
    userRow.id
  );
  db.prepare(`UPDATE password_resets SET used = 1 WHERE id = ?`).run(resetRow.id);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userRow.id);

  logAudit(db, {
    actorId: userRow.id,
    actorName: userRow.name,
    actorRole: userRow.role,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'user',
    entityId: userRow.id,
    details: { email: userRow.email },
  });

  return res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
});

router.post('/otp/request', (req, res) => {
  const norm = normalizePhone(req.body?.phone || '');
  if (norm.length < 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  }

  const db = getDb();
  const users = db.prepare(`SELECT * FROM users WHERE is_active = 1`).all();
  const userRow = users.find((u) => normalizePhone(u.phone) === norm);
  if (!userRow) {
    return res.status(404).json({ error: 'No active account found for this mobile number.' });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.prepare(`UPDATE otp_challenges SET used = 1 WHERE user_id = ? AND used = 0`).run(userRow.id);
  db.prepare(
    `INSERT INTO otp_challenges (phone, user_id, code_hash, expires_at, used) VALUES (?, ?, ?, ?, 0)`
  ).run(norm, userRow.id, hashToken(code), expiresAt);

  return res.json({
    ok: true,
    message: `OTP sent to +91 ${norm}.`,
    ...(process.env.SMS_GATEWAY ? {} : { devOtp: code }),
  });
});

router.post('/otp/verify', (req, res) => {
  const norm = normalizePhone(req.body?.phone || '');
  const code = String(req.body?.code || '').trim();
  if (norm.length < 10 || code.length !== 6) {
    return res.status(400).json({ error: 'Enter your 10-digit mobile number and 6-digit OTP.' });
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT oc.*, u.*
       FROM otp_challenges oc
       JOIN users u ON u.id = oc.user_id
       WHERE oc.phone = ? AND oc.code_hash = ? AND oc.used = 0
       ORDER BY oc.id DESC LIMIT 1`
    )
    .get(norm, hashToken(code));

  if (!row || row.expires_at < new Date().toISOString() || Number(row.is_active) !== 1) {
    return res.status(401).json({ error: 'Invalid or expired OTP.' });
  }

  db.prepare(`UPDATE otp_challenges SET used = 1 WHERE id = ?`).run(row.id);
  const { rawToken } = createSession(db, row.user_id);
  setSessionCookie(res, rawToken);

  const user = sanitizeUser(row);
  logAudit(db, {
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'USER_OTP_LOGIN',
    entityType: 'user',
    entityId: user.id,
    details: { phone: norm },
  });

  return res.json({ user, token: rawToken });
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
    return res.json({ user: null, addresses: [], monthlySavings: 0 });
  }
  const db = getDb();
  const addresses = db
    .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
    .all(req.user.id);
  const savingsRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_savings), 0) AS total
       FROM orders
       WHERE customer_id = ?
         AND status != 'cancelled'
         AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`
    )
    .get(req.user.id);
  return res.json({
    user: req.user,
    addresses,
    monthlySavings: Number(savingsRow?.total || 0),
  });
});

router.patch('/profile', requireAuth, (req, res) => {
  const { name, phone, whatsappAlerts, defaultUpi } = req.body || {};
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const nextName = name !== undefined ? String(name).trim() : existing.name;
  if (!nextName || nextName.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }

  let nextPhone = existing.phone;
  if (phone !== undefined) {
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    }
    nextPhone = cleanPhone;
  }

  const nextWhatsapp =
    whatsappAlerts !== undefined
      ? whatsappAlerts
        ? 1
        : 0
      : existing.whatsapp_alerts !== undefined
      ? Number(existing.whatsapp_alerts)
      : 1;

  const nextUpi = defaultUpi !== undefined ? String(defaultUpi).trim().slice(0, 80) : existing.default_upi || '';

  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, whatsapp_alerts = ?, default_upi = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextName, nextPhone, nextWhatsapp, nextUpi, req.user.id);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  return res.json({ user: sanitizeUser(updated, db) });
});

router.post('/addresses', requireAuth, (req, res) => {
  const { label, fullAddress, pincode, isDefault } = req.body || {};
  if (!label || !fullAddress) {
    return res.status(400).json({ error: 'Label and full address are required.' });
  }
  const normalizedPin = normalizePincode(pincode);
  if (!isServiceablePincode(normalizedPin)) {
    return res.status(400).json({
      code: 'OUT_OF_SERVICE_AREA',
      error: DHULE_RESTRICTION_MESSAGE,
    });
  }
  const db = getDb();
  if (isDefault) {
    db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(req.user.id);
  }
  const info = db
    .prepare(`INSERT INTO addresses (user_id, label, full_address, pincode, is_default) VALUES (?, ?, ?, ?, ?)`)
    .run(req.user.id, String(label).trim(), String(fullAddress).trim(), normalizedPin, isDefault ? 1 : 0);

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

import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  getDb,
  withTransaction,
  generateUniqueReturnNumber,
  createNotification,
  logAudit,
} from '../db.js';
import { ROLES, requireAuth, requireAnyPermission, hasPermission } from '../auth.js';

const router = express.Router();

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg').slice(0, 10) || '.jpg';
    cb(null, `ret-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 4 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image uploads are allowed.'));
  },
});

function formatReturnRow(row) {
  let photos = [];
  try {
    photos = JSON.parse(row.photo_urls_json || '[]');
  } catch (_) {}
  return {
    id: row.id,
    requestNumber: row.request_number,
    orderId: row.order_id,
    orderNumber: row.order_number,
    orderItemId: row.order_item_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    productId: row.product_id,
    productName: row.product_name,
    packSize: row.pack_size,
    productImage: row.product_image,
    unitPrice: Number(row.unit_price || 0),
    isRefundable: Number(row.is_refundable) === 1,
    isExchangeable: Number(row.is_exchangeable) === 1,
    returnPolicyText: row.return_policy_text || '',
    issueType: row.issue_type,
    description: row.description,
    photos,
    stage: Number(row.stage),
    status: row.status,
    verificationDecision: row.verification_decision,
    verificationReason: row.verification_reason,
    verifiedAt: row.verified_at,
    customerPreference: row.customer_preference,
    customerConfirmationNote: row.customer_confirmation_note,
    customerConfirmedAt: row.customer_confirmed_at,
    resolutionType: row.resolution_type,
    refundAmount: Number(row.refund_amount || 0),
    refundMethod: row.refund_method,
    replacementNote: row.replacement_note,
    resolvedAt: row.resolved_at,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Create return / complaint request (Customer)
router.post('/returns', requireAuth, upload.array('photos', 4), (req, res) => {
  const { orderNumber, orderItemId, productId, issueType, description } = req.body || {};
  const validIssues = [
    'wrong_product',
    'expired_product',
    'damaged_product',
    'missing_product',
    'incorrect_quantity',
    'other',
  ];

  if (!orderNumber || !issueType || !validIssues.includes(issueType) || !description) {
    return res.status(400).json({ error: 'Order number, valid issue type, and complaint description are required.' });
  }

  const db = getDb();
  const order = db.prepare(`SELECT * FROM orders WHERE order_number = ?`).get(String(orderNumber).trim());
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (req.user.role === ROLES.CUSTOMER && order.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only raise return requests on your own orders.' });
  }

  let itemRow = null;
  if (orderItemId) {
    itemRow = db
      .prepare(`SELECT * FROM order_items WHERE id = ? AND order_id = ?`)
      .get(Number(orderItemId), order.id);
  } else if (productId) {
    itemRow = db
      .prepare(`SELECT * FROM order_items WHERE product_id = ? AND order_id = ? LIMIT 1`)
      .get(Number(productId), order.id);
  } else {
    itemRow = db.prepare(`SELECT * FROM order_items WHERE order_id = ? LIMIT 1`).get(order.id);
  }

  if (!itemRow) {
    return res.status(400).json({ error: 'Selected product was not found in this order.' });
  }

  const uploadedUrls = Array.isArray(req.files)
    ? req.files.map((f) => `/uploads/${f.filename}`)
    : [];
  const extraUrls = Array.isArray(req.body?.photoUrls) ? req.body.photoUrls : [];
  const photos = [...uploadedUrls, ...extraUrls];

  const requestNumber = generateUniqueReturnNumber(db);

  const info = db
    .prepare(
      `INSERT INTO return_requests (
        request_number, order_id, order_item_id, customer_id, product_id, issue_type, description,
        photo_urls_json, stage, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_verification')`
    )
    .run(
      requestNumber,
      order.id,
      itemRow.id,
      order.customer_id,
      itemRow.product_id,
      issueType,
      String(description).trim(),
      JSON.stringify(photos)
    );

  createNotification(db, {
    targetRole: 'customer_support',
    type: 'support_pending',
    title: `New return request ${requestNumber}`,
    message: `${req.user.name} reported ${issueType.replace('_', ' ')} for ${itemRow.product_name} (${order.order_number}).`,
    linkPath: '/dashboard/support',
  });
  createNotification(db, {
    targetRole: 'owner_admin',
    type: 'support_pending',
    title: `New return request ${requestNumber}`,
    message: `Complaint on order ${order.order_number} awaiting Stage 1 verification.`,
    linkPath: '/dashboard/support',
  });

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'RETURN_REQUEST_CREATED',
    entityType: 'return_request',
    entityId: requestNumber,
    details: { orderNumber: order.order_number, productName: itemRow.product_name, issueType },
  });

  const row = db
    .prepare(
      `SELECT rr.*, o.order_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              p.name AS product_name, p.pack_size, p.image_url AS product_image, p.is_refundable, p.is_exchangeable, p.return_policy_text,
              oi.unit_price
       FROM return_requests rr
       JOIN orders o ON o.id = rr.order_id
       JOIN users u ON u.id = rr.customer_id
       JOIN products p ON p.id = rr.product_id
       LEFT JOIN order_items oi ON oi.id = rr.order_item_id
       WHERE rr.id = ?`
    )
    .get(info.lastInsertRowid);

  return res.status(201).json({ returnRequest: formatReturnRow(row) });
});

router.get('/returns', requireAuth, (req, res) => {
  const db = getDb();
  const isStaff = hasPermission(req.user, 'returns:manage') || hasPermission(req.user, 'complaints:manage');
  if (!isStaff && req.user.role !== ROLES.CUSTOMER) {
    return res.status(403).json({ error: 'Not authorized to view return requests.' });
  }

  const { status, stage, issueType, search } = req.query;
  const where = [];
  const params = [];

  if (!isStaff) {
    where.push('rr.customer_id = ?');
    params.push(req.user.id);
  }
  if (status && status !== 'all') {
    where.push('rr.status = ?');
    params.push(String(status));
  }
  if (stage && stage !== 'all') {
    where.push('rr.stage = ?');
    params.push(Number(stage));
  }
  if (issueType && issueType !== 'all') {
    where.push('rr.issue_type = ?');
    params.push(String(issueType));
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    where.push('(LOWER(rr.request_number) LIKE ? OR LOWER(o.order_number) LIKE ? OR LOWER(u.name) LIKE ?)');
    params.push(q, q, q);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT rr.*, o.order_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              p.name AS product_name, p.pack_size, p.image_url AS product_image, p.is_refundable, p.is_exchangeable, p.return_policy_text,
              oi.unit_price
       FROM return_requests rr
       JOIN orders o ON o.id = rr.order_id
       JOIN users u ON u.id = rr.customer_id
       JOIN products p ON p.id = rr.product_id
       LEFT JOIN order_items oi ON oi.id = rr.order_item_id
       ${whereSql}
       ORDER BY rr.id DESC`
    )
    .all(...params);

  return res.json({ returns: rows.map(formatReturnRow) });
});

// STAGE 1: Product Verification (Customer Support / Owner)
router.post(
  '/returns/:requestNumber/stage1',
  requireAnyPermission('returns:manage', 'complaints:manage'),
  (req, res) => {
    const { decision, reason = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be approved or rejected.' });
    }
    if (decision === 'rejected' && !String(reason).trim()) {
      return res.status(400).json({ error: 'A rejection reason is required.' });
    }

    const db = getDb();
    const rr = db
      .prepare(`SELECT * FROM return_requests WHERE request_number = ?`)
      .get(req.params.requestNumber);
    if (!rr) return res.status(404).json({ error: 'Return request not found.' });
    if (rr.stage !== 1 || rr.status !== 'pending_verification') {
      return res.status(400).json({ error: 'Return request is not awaiting Stage 1 verification.' });
    }

    const nextStage = decision === 'approved' ? 2 : 1;
    const nextStatus = decision === 'approved' ? 'awaiting_customer_confirmation' : 'verification_rejected';

    db.prepare(
      `UPDATE return_requests
       SET verification_decision = ?, verification_reason = ?, verified_by = ?, verified_at = datetime('now'),
           stage = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(decision, String(reason).trim(), req.user.id, nextStage, nextStatus, rr.id);

    createNotification(db, {
      userId: rr.customer_id,
      type: 'return',
      title:
        decision === 'approved'
          ? `Return ${rr.request_number} verified — confirm preference`
          : `Return ${rr.request_number} rejected`,
      message:
        decision === 'approved'
          ? 'Stage 1 verification approved. Choose Refund or Exchange to proceed.'
          : `Verification rejected: ${reason}`,
      linkPath: '/returns',
    });

    logAudit(db, {
      actorId: req.user.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'RETURN_STAGE1_VERIFIED',
      entityType: 'return_request',
      entityId: rr.request_number,
      details: { decision, reason },
    });

    const updated = db
      .prepare(
        `SELECT rr.*, o.order_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                p.name AS product_name, p.pack_size, p.image_url AS product_image, p.is_refundable, p.is_exchangeable, p.return_policy_text,
                oi.unit_price
         FROM return_requests rr
         JOIN orders o ON o.id = rr.order_id
         JOIN users u ON u.id = rr.customer_id
         JOIN products p ON p.id = rr.product_id
         LEFT JOIN order_items oi ON oi.id = rr.order_item_id
         WHERE rr.id = ?`
      )
      .get(rr.id);

    return res.json({ returnRequest: formatReturnRow(updated) });
  }
);

// STAGE 2: Customer Confirmation (Support records after contacting customer, OR Customer confirms directly)
router.post('/returns/:requestNumber/stage2', requireAuth, (req, res) => {
  const { preference, note = '' } = req.body || {};
  if (!['refund', 'exchange'].includes(preference)) {
    return res.status(400).json({ error: 'Preference must be refund or exchange.' });
  }

  const db = getDb();
  const rr = db
    .prepare(
      `SELECT rr.*, p.is_refundable, p.is_exchangeable, p.name AS product_name
       FROM return_requests rr
       JOIN products p ON p.id = rr.product_id
       WHERE rr.request_number = ?`
    )
    .get(req.params.requestNumber);

  if (!rr) return res.status(404).json({ error: 'Return request not found.' });

  const isStaff = hasPermission(req.user, 'returns:manage') || hasPermission(req.user, 'complaints:manage');
  const isOwnerCustomer = req.user.role === ROLES.CUSTOMER && rr.customer_id === req.user.id;
  if (!isStaff && !isOwnerCustomer) {
    return res.status(403).json({ error: 'Not authorized to confirm this return request.' });
  }
  if (rr.stage !== 2 || rr.status !== 'awaiting_customer_confirmation') {
    return res.status(400).json({ error: 'Return request is not awaiting Stage 2 confirmation.' });
  }

  db.prepare(
    `UPDATE return_requests
     SET customer_preference = ?, customer_confirmation_note = ?, customer_confirmed_at = datetime('now'),
         stage = 3, status = 'confirmed_for_resolution', updated_at = datetime('now')
     WHERE id = ?`
  ).run(preference, String(note).trim(), rr.id);

  createNotification(db, {
    targetRole: 'customer_support',
    type: 'support_pending',
    title: `Customer confirmed ${preference} for ${rr.request_number}`,
    message: `Ready for Stage 3 ${preference} processing.`,
    linkPath: '/dashboard/support',
  });
  createNotification(db, {
    userId: rr.customer_id,
    type: 'return',
    title: `Return ${rr.request_number}: ${preference} confirmed`,
    message: `Your ${preference} preference has been recorded. Resolution is in progress.`,
    linkPath: '/returns',
  });

  logAudit(db, {
    actorId: req.user.id,
    actorName: req.user.name,
    actorRole: req.user.role,
    action: 'RETURN_STAGE2_CONFIRMED',
    entityType: 'return_request',
    entityId: rr.request_number,
    details: { preference, note },
  });

  const updated = db
    .prepare(
      `SELECT rr.*, o.order_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              p.name AS product_name, p.pack_size, p.image_url AS product_image, p.is_refundable, p.is_exchangeable, p.return_policy_text,
              oi.unit_price
       FROM return_requests rr
       JOIN orders o ON o.id = rr.order_id
       JOIN users u ON u.id = rr.customer_id
       JOIN products p ON p.id = rr.product_id
       LEFT JOIN order_items oi ON oi.id = rr.order_item_id
       WHERE rr.id = ?`
    )
    .get(rr.id);

  return res.json({ returnRequest: formatReturnRow(updated) });
});

// STAGE 3: Refund or Exchange & Close Request (Customer Support / Owner)
router.post(
  '/returns/:requestNumber/stage3',
  requireAnyPermission('returns:manage', 'complaints:manage'),
  (req, res) => {
    const {
      resolutionType,
      refundAmount = 0,
      refundMethod = 'UPI',
      replacementNote = '',
      closeRequest = true,
    } = req.body || {};

    if (!['refund', 'exchange'].includes(resolutionType)) {
      return res.status(400).json({ error: 'Resolution type must be refund or exchange.' });
    }
    if (resolutionType === 'refund' && Number(refundAmount) <= 0) {
      return res.status(400).json({ error: 'Refund amount must be greater than 0.' });
    }

    const db = getDb();
    const result = withTransaction(db, () => {
      const rr = db
        .prepare(`SELECT * FROM return_requests WHERE request_number = ?`)
        .get(req.params.requestNumber);
      if (!rr) return { status: 404, body: { error: 'Return request not found.' } };
      if (rr.stage !== 3 || !['confirmed_for_resolution', 'completed'].includes(rr.status)) {
        return { status: 400, body: { error: 'Return request must complete Stage 2 before Stage 3.' } };
      }

      const nextStatus = closeRequest ? 'closed' : 'completed';
      const closedSql = closeRequest ? `datetime('now')` : `NULL`;

      db.prepare(
        `UPDATE return_requests
         SET resolution_type = ?, refund_amount = ?, refund_method = ?, replacement_note = ?,
             resolved_by = ?, resolved_at = datetime('now'), closed_at = ${closedSql},
             status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        resolutionType,
        resolutionType === 'refund' ? Number(refundAmount) : 0,
        resolutionType === 'refund' ? String(refundMethod) : '',
        resolutionType === 'exchange' ? String(replacementNote || 'Replacement dispatched') : '',
        req.user.id,
        nextStatus,
        rr.id
      );

      if (resolutionType === 'refund' && refundMethod === 'Sudhir Cash Wallet') {
        db.prepare(`UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?`).run(
          Number(refundAmount),
          rr.customer_id
        );
      }

      createNotification(db, {
        userId: rr.customer_id,
        type: 'return',
        title: `Return ${rr.request_number} ${closeRequest ? 'completed & closed' : 'processed'}`,
        message:
          resolutionType === 'refund'
            ? `Refund of ₹${refundAmount} processed via ${refundMethod}.`
            : `Replacement product arranged: ${replacementNote || 'Dispatched'}.`,
        linkPath: '/returns',
      });

      logAudit(db, {
        actorId: req.user.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'RETURN_STAGE3_RESOLVED',
        entityType: 'return_request',
        entityId: rr.request_number,
        details: { resolutionType, refundAmount, refundMethod, replacementNote, closed: closeRequest },
      });

      const updated = db
        .prepare(
          `SELECT rr.*, o.order_number, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                  p.name AS product_name, p.pack_size, p.image_url AS product_image, p.is_refundable, p.is_exchangeable, p.return_policy_text,
                  oi.unit_price
           FROM return_requests rr
           JOIN orders o ON o.id = rr.order_id
           JOIN users u ON u.id = rr.customer_id
           JOIN products p ON p.id = rr.product_id
           LEFT JOIN order_items oi ON oi.id = rr.order_item_id
           WHERE rr.id = ?`
        )
        .get(rr.id);

      return { status: 200, body: { returnRequest: formatReturnRow(updated) } };
    });

    return res.status(result.status).json(result.body);
  }
);

export default router;

/**
 * security.js
 * -----------------------------------------------------------------------
 * Central place for everything that keeps a ticket from being forged,
 * duplicated, resold, or re-priced by a tampered client.
 *
 * Ticket anti-fraud design:
 *   1. Every ticket gets a server-generated UUID (ticketId) - never
 *      chosen by the client.
 *   2. We compute an HMAC-SHA256 signature over
 *      (ticketId + userId + routeId + passType + price + issuedAt)
 *      using a server-only secret (TICKET_SIGNING_SECRET). The QR code
 *      encodes {ticketId, signature} — not the raw fare, so a copied /
 *      screenshotted QR cannot be edited to change the price or route.
 *   3. On scan, the conductor/validator endpoint recomputes the HMAC
 *      from the *stored* ticket record and compares it to the one
 *      presented. Any mismatch = tampering => reject.
 *   4. Tickets carry a `status` (active -> used / expired / cancelled).
 *      First successful scan flips status to "used" and stamps
 *      usedAt + validatorId. A second scan of the same QR (theft of a
 *      photographed ticket, sharing a single pass among many riders,
 *      etc.) is rejected because status is no longer "active".
 *   5. All scan attempts (success or failure) are written to an
 *      immutable audit log for fraud investigation.
 * -----------------------------------------------------------------------
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-change-me-jwt-secret';
const TICKET_SIGNING_SECRET =
  process.env.TICKET_SIGNING_SECRET || 'dev-only-change-me-ticket-secret';

function signTicketPayload({ ticketId, userId, routeId, passType, price, issuedAt }) {
  const payload = `${ticketId}|${userId}|${routeId}|${passType}|${price}|${issuedAt}`;
  return crypto.createHmac('sha256', TICKET_SIGNING_SECRET).update(payload).digest('hex');
}

function verifyTicketSignature(ticketRecord, presentedSignature) {
  const expected = signTicketPayload(ticketRecord);
  // Timing-safe comparison to avoid signature-guessing side channels.
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(presentedSignature || '', 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function issueAuthToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing auth token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function adminRequired(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }
  next();
}

module.exports = {
  signTicketPayload,
  verifyTicketSignature,
  issueAuthToken,
  authRequired,
  adminRequired,
};

const express = require('express');
const { store } = require('../db/store');
const { verifyTicketSignature, authRequired } = require('../utils/security');

const router = express.Router();

// POST /api/tickets/verify   { ticketId, signature, validatorId }
// Called by the conductor / gate-scanner app when a QR is scanned.
router.post('/verify', authRequired, (req, res) => {
  const { ticketId, signature } = req.body || {};
  const validatorId = req.user.sub;

  if (!ticketId || !signature) {
    return res.status(400).json({ error: 'ticketId and signature are required' });
  }

  const ticket = store.find('tickets', (t) => t.ticketId === ticketId);
  if (!ticket) {
    store.appendAudit({ event: 'SCAN_REJECTED', reason: 'NOT_FOUND', ticketId, validatorId });
    return res.status(404).json({ valid: false, reason: 'Ticket does not exist' });
  }

  // 1. Signature check - catches forged/edited QR payloads.
  const sigOk = verifyTicketSignature(ticket, signature);
  if (!sigOk) {
    store.appendAudit({ event: 'SCAN_REJECTED', reason: 'BAD_SIGNATURE', ticketId, validatorId });
    return res.status(409).json({ valid: false, reason: 'Ticket signature invalid — possible tampering' });
  }

  // 2. Status check - catches re-use / theft of a photographed ticket.
  if (ticket.status === 'used') {
    store.appendAudit({ event: 'SCAN_REJECTED', reason: 'ALREADY_USED', ticketId, validatorId });
    return res.status(409).json({
      valid: false,
      reason: `Ticket already used at ${ticket.usedAt} by validator ${ticket.usedByValidator}`,
    });
  }
  if (ticket.status === 'cancelled') {
    store.appendAudit({ event: 'SCAN_REJECTED', reason: 'CANCELLED', ticketId, validatorId });
    return res.status(409).json({ valid: false, reason: 'Ticket was cancelled' });
  }

  // 3. Validity window check.
  const now = new Date();
  if (now > new Date(ticket.validUntil)) {
    store.update('tickets', (t) => t.ticketId === ticketId, { status: 'expired' });
    store.appendAudit({ event: 'SCAN_REJECTED', reason: 'EXPIRED', ticketId, validatorId });
    return res.status(409).json({ valid: false, reason: 'Ticket has expired' });
  }

  // All checks passed. For single-ride passes, mark used immediately.
  // Daily/monthly passes remain active for repeat scans until they expire.
  let updated = ticket;
  if (ticket.passType === 'single') {
    updated = store.update('tickets', (t) => t.ticketId === ticketId, {
      status: 'used',
      usedAt: now.toISOString(),
      usedByValidator: validatorId,
    });
  }

  store.appendAudit({ event: 'SCAN_ACCEPTED', ticketId, validatorId, passType: ticket.passType });
  return res.json({ valid: true, ticket: updated });
});

// GET /api/tickets/:ticketId - ticket details (owner or admin only)
router.get('/:ticketId', authRequired, (req, res) => {
  const ticket = store.find('tickets', (t) => t.ticketId === req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.userId !== req.user.sub && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to view this ticket' });
  }
  res.json({ ticket });
});

module.exports = router;

const express = require('express');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const { store } = require('../db/store');
const { calculateFare } = require('../utils/pricing');
const { signTicketPayload, authRequired } = require('../utils/security');

const router = express.Router();

// POST /api/bookings  { routeId, passType }
// Note: price is NEVER accepted from the client - it is always derived
// server-side from the route + passType, which is what prevents
// "incorrect pricing" via a tampered request.
router.post('/', authRequired, async (req, res) => {
  try {
    const { routeId, passType } = req.body || {};
    if (!routeId || !passType) {
      return res.status(400).json({ error: 'routeId and passType are required' });
    }
    const route = store.find('routes', (r) => r.id === routeId);
    if (!route) return res.status(404).json({ error: 'Route not found' });
    if (!route.passTypes.includes(passType)) {
      return res.status(400).json({ error: `passType must be one of: ${route.passTypes.join(', ')}` });
    }

    const issuedAt = new Date().toISOString();
    const price = calculateFare(route, passType, new Date(issuedAt));
    const ticketId = uuidv4();

    const validity = computeValidity(passType, issuedAt);

    const ticketCore = {
      ticketId,
      userId: req.user.sub,
      routeId,
      passType,
      price,
      issuedAt,
    };
    const signature = signTicketPayload(ticketCore);

    const qrPayload = JSON.stringify({ ticketId, signature });
    const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, { errorCorrectionLevel: 'H' });

    const ticket = {
      ...ticketCore,
      signature,
      status: 'active', // active -> used | expired | cancelled
      validFrom: issuedAt,
      validUntil: validity,
      routeSnapshot: { code: route.code, origin: route.origin, destination: route.destination },
      qrCodeDataUrl,
      usedAt: null,
      usedByValidator: null,
    };

    store.insert('tickets', ticket);
    store.appendAudit({ event: 'TICKET_ISSUED', ticketId, userId: req.user.sub, price });

    return res.status(201).json({ ticket });
  } catch (err) {
    console.error('booking error', err);
    return res.status(500).json({ error: 'Booking failed' });
  }
});

function computeValidity(passType, issuedAtIso) {
  const issued = new Date(issuedAtIso);
  const until = new Date(issued);
  if (passType === 'single') until.setHours(until.getHours() + 3);
  else if (passType === 'daily') until.setDate(until.getDate() + 1);
  else if (passType === 'monthly') until.setMonth(until.getMonth() + 1);
  return until.toISOString();
}

// GET /api/bookings/mine - list current user's tickets
router.get('/mine', authRequired, (req, res) => {
  const tickets = store
    .filter('tickets', (t) => t.userId === req.user.sub)
    .sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt));
  res.json({ tickets });
});

// POST /api/bookings/:ticketId/cancel - user-initiated cancellation
router.post('/:ticketId/cancel', authRequired, (req, res) => {
  const ticket = store.find('tickets', (t) => t.ticketId === req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.userId !== req.user.sub) return res.status(403).json({ error: 'Not your ticket' });
  if (ticket.status !== 'active') {
    return res.status(409).json({ error: `Ticket cannot be cancelled (status: ${ticket.status})` });
  }
  const updated = store.update('tickets', (t) => t.ticketId === ticket.ticketId, { status: 'cancelled' });
  store.appendAudit({ event: 'TICKET_CANCELLED', ticketId: ticket.ticketId, userId: req.user.sub });
  res.json({ ticket: updated });
});

module.exports = router;

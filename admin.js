const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { store } = require('../db/store');
const { authRequired, adminRequired } = require('../utils/security');

const router = express.Router();
router.use(authRequired, adminRequired);

// GET /api/admin/stats - basic operational dashboard
router.get('/stats', (req, res) => {
  const tickets = store.getAll('tickets');
  const users = store.getAll('users');
  const revenue = tickets
    .filter((t) => t.status !== 'cancelled')
    .reduce((sum, t) => sum + t.price, 0);

  const byStatus = tickets.reduce((acc, t) => {
    acc[t.status] = (acc[t.status] || 0) + 1;
    return acc;
  }, {});

  res.json({
    totalUsers: users.filter((u) => u.role !== 'admin').length,
    totalTicketsIssued: tickets.length,
    ticketsByStatus: byStatus,
    totalRevenue: Math.round(revenue * 100) / 100,
  });
});

// GET /api/admin/audit-log - fraud investigation trail
router.get('/audit-log', (req, res) => {
  const log = store.getAll('auditLog').slice(-500).reverse();
  res.json({ log });
});

// POST /api/admin/routes - add a new bus route
router.post('/routes', (req, res) => {
  const { code, origin, destination, distanceKm, basePricePerKm, passTypes } = req.body || {};
  if (!code || !origin || !destination || !distanceKm || !basePricePerKm) {
    return res.status(400).json({ error: 'code, origin, destination, distanceKm, basePricePerKm are required' });
  }
  const route = {
    id: uuidv4(),
    code,
    origin,
    destination,
    distanceKm: Number(distanceKm),
    basePricePerKm: Number(basePricePerKm),
    passTypes: passTypes && passTypes.length ? passTypes : ['single', 'daily', 'monthly'],
  };
  store.insert('routes', route);
  res.status(201).json({ route });
});

module.exports = router;

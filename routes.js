const express = require('express');
const { store } = require('../db/store');
const { calculateFare, PASS_MULTIPLIERS } = require('../utils/pricing');

const router = express.Router();

// GET /api/routes - list all bus routes with live, server-computed quotes
router.get('/', (req, res) => {
  const routes = store.getAll('routes');
  const enriched = routes.map((r) => ({
    ...r,
    quote: Object.keys(PASS_MULTIPLIERS).reduce((acc, passType) => {
      acc[passType] = calculateFare(r, passType);
      return acc;
    }, {}),
  }));
  res.json({ routes: enriched });
});

// GET /api/routes/:id
router.get('/:id', (req, res) => {
  const route = store.find('routes', (r) => r.id === req.params.id);
  if (!route) return res.status(404).json({ error: 'Route not found' });
  const quote = Object.keys(PASS_MULTIPLIERS).reduce((acc, passType) => {
    acc[passType] = calculateFare(route, passType);
    return acc;
  }, {});
  res.json({ route, quote });
});

module.exports = router;

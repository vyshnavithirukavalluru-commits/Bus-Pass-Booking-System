require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const busRoutes = require('./routes/routes');
const bookingRoutes = require('./routes/booking');
const ticketRoutes = require('./routes/tickets');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 4000;

// --- Reliability / hardening middleware -------------------------------
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '200kb' }));

// Global rate limit: protects against traffic spikes / scripted abuse.
// In production this is the *last* line of defense - the real traffic
// shaping happens at the load balancer / API Gateway layer (see
// docs/Architecture_Report.docx, "Scalability" section).
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120, // 120 requests/min/IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests — please slow down.' },
});
app.use(globalLimiter);

// Stricter limiter for auth endpoints to slow down credential stuffing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts — try again later.' },
});

// --- Health checks -------------------------------------------------------
// Used by the load balancer / auto-scaling group to decide whether an
// instance is healthy and should keep receiving traffic.
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptimeSeconds: process.uptime(), timestamp: new Date().toISOString() });
});
app.get('/ready', (req, res) => {
  // A readiness probe could also check DB connectivity here.
  res.status(200).json({ status: 'ready' });
});

// --- API routes -----------------------------------------------------------
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/routes', busRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/admin', adminRoutes);

// --- 404 + error handling -------------------------------------------------
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚌  Bus Pass API listening on port ${PORT}`);
    console.log(`    Health check: http://localhost:${PORT}/health`);
  });
}

module.exports = app;

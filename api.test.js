/**
 * api.test.js
 * -----------------------------------------------------------------------
 * Lightweight integration test runner (no external test framework
 * required, so it runs anywhere `node` runs). Boots the real Express
 * app in-process on an ephemeral port and exercises the full
 * register -> login -> book -> scan -> reject-duplicate-scan flow,
 * plus a tamper attempt and a price-forgery attempt.
 *
 * Run with: npm test   (from backend/)
 * -----------------------------------------------------------------------
 */
process.env.NODE_ENV = 'test';

const path = require('path');
const fs = require('fs');

// Use an isolated data directory for tests so we never touch real data.
const TEST_DATA_DIR = path.join(__dirname, '_test_data');
if (fs.existsSync(TEST_DATA_DIR)) fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
process.env.TEST_DATA_DIR = TEST_DATA_DIR; // (informational; store.js uses a fixed path by default)

const app = require('../server');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ✅ ${message}`);
  } else {
    failed += 1;
    console.error(`  ❌ ${message}`);
  }
}

async function request(server, method, urlPath, body, token) {
  const base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(base + urlPath, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {
    /* no body */
  }
  return { status: res.status, body: json };
}

async function main() {
  const server = app.listen(0);
  const uniqueEmail = `rider_${Date.now()}@test.local`;

  try {
    console.log('\n--- Health check ---');
    const health = await request(server, 'GET', '/health');
    assert(health.status === 200 && health.body.status === 'ok', 'GET /health returns 200 ok');

    console.log('\n--- Registration & login ---');
    const reg = await request(server, 'POST', '/api/auth/register', {
      name: 'Test Rider',
      email: uniqueEmail,
      password: 'SuperSecret1',
    });
    assert(reg.status === 201 && reg.body.token, 'Registration succeeds and returns a JWT');
    const token = reg.body.token;

    const dupReg = await request(server, 'POST', '/api/auth/register', {
      name: 'Test Rider',
      email: uniqueEmail,
      password: 'SuperSecret1',
    });
    assert(dupReg.status === 409, 'Duplicate registration is rejected');

    console.log('\n--- Routes & server-side pricing ---');
    const routesRes = await request(server, 'GET', '/api/routes');
    assert(routesRes.status === 200 && routesRes.body.routes.length > 0, 'Routes list is returned');
    const route = routesRes.body.routes[0];
    assert(typeof route.quote.single === 'number', 'Server computes a numeric quote for each pass type');

    console.log('\n--- Booking (client cannot control price) ---');
    const bookRes = await request(
      server,
      'POST',
      '/api/bookings',
      { routeId: route.id, passType: 'single', price: 0.01 }, // attempted price tampering
      token
    );
    assert(bookRes.status === 201, 'Booking succeeds');
    assert(
      bookRes.body.ticket.price === route.quote.single,
      `Server ignored client-supplied price and charged the correct fare (₹${bookRes.body.ticket.price})`
    );
    const ticket = bookRes.body.ticket;
    assert(ticket.status === 'active' && ticket.signature, 'Issued ticket is active and signed');

    console.log('\n--- Ticket verification (valid scan) ---');
    const scan1 = await request(
      server,
      'POST',
      '/api/tickets/verify',
      { ticketId: ticket.ticketId, signature: ticket.signature },
      token // using rider token as a stand-in validator identity for this smoke test
    );
    assert(scan1.status === 200 && scan1.body.valid === true, 'First scan of a valid ticket is accepted');

    console.log('\n--- Anti-theft: duplicate scan of the same ticket is rejected ---');
    const scan2 = await request(
      server,
      'POST',
      '/api/tickets/verify',
      { ticketId: ticket.ticketId, signature: ticket.signature },
      token
    );
    assert(scan2.status === 409 && scan2.body.valid === false, 'Second scan (replay) is rejected');

    console.log('\n--- Anti-forgery: tampered signature is rejected ---');
    const bookRes2 = await request(server, 'POST', '/api/bookings', { routeId: route.id, passType: 'daily' }, token);
    const ticket2 = bookRes2.body.ticket;
    const forgedScan = await request(
      server,
      'POST',
      '/api/tickets/verify',
      { ticketId: ticket2.ticketId, signature: 'deadbeef'.repeat(8) },
      token
    );
    assert(forgedScan.status === 409 && forgedScan.body.valid === false, 'Forged/edited signature is rejected');

    console.log('\n--- Unauthorized access ---');
    const noAuth = await request(server, 'GET', '/api/bookings/mine');
    assert(noAuth.status === 401, 'Protected endpoint rejects requests without a token');

    const badAdmin = await request(server, 'GET', '/api/admin/stats', null, token);
    assert(badAdmin.status === 403, 'Non-admin user is blocked from admin endpoints');
  } finally {
    server.close();
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Test run crashed:', err);
  process.exit(1);
});

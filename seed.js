/**
 * seed.js — populates demo bus routes + an admin account.
 * Run with: npm run seed
 */
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { store } = require('./store');

function seedRoutes() {
  const existing = store.getAll('routes');
  if (existing.length > 0) {
    console.log(`Routes already seeded (${existing.length} routes). Skipping.`);
    return;
  }
  const routes = [
    { id: uuidv4(), code: 'R101', origin: 'Andheri', destination: 'Colaba', distanceKm: 28, basePricePerKm: 2.5, passTypes: ['single', 'daily', 'monthly'] },
    { id: uuidv4(), code: 'R202', origin: 'Dadar', destination: 'Borivali', distanceKm: 22, basePricePerKm: 2.5, passTypes: ['single', 'daily', 'monthly'] },
    { id: uuidv4(), code: 'R303', origin: 'Thane', destination: 'CST', distanceKm: 35, basePricePerKm: 2.2, passTypes: ['single', 'daily', 'monthly'] },
    { id: uuidv4(), code: 'R404', origin: 'Bandra', destination: 'Panvel', distanceKm: 45, basePricePerKm: 2.0, passTypes: ['single', 'daily', 'monthly'] },
  ];
  routes.forEach((r) => store.insert('routes', r));
  console.log(`Seeded ${routes.length} bus routes.`);
}

async function seedAdmin() {
  const users = store.getAll('users');
  if (users.some((u) => u.role === 'admin')) {
    console.log('Admin already exists. Skipping.');
    return;
  }
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  store.insert('users', {
    id: uuidv4(),
    name: 'System Admin',
    email: 'admin@buspass.local',
    passwordHash,
    role: 'admin',
    createdAt: new Date().toISOString(),
  });
  console.log('Seeded admin user -> email: admin@buspass.local  password: Admin@123');
}

(async () => {
  seedRoutes();
  await seedAdmin();
  console.log('Seeding complete.');
})();

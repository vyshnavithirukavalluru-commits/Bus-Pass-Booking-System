/**
 * pricing.js
 * -----------------------------------------------------------------------
 * The single source of truth for fares. The client NEVER sends a price;
 * it only sends a routeId + passType. This function looks up the route
 * from the datastore and calculates the fare itself, which is what
 * prevents "incorrect pricing" via a tampered request body (e.g. a user
 * editing the network request to say price: 1).
 * -----------------------------------------------------------------------
 */
const PASS_MULTIPLIERS = {
  single: 1,      // one ride
  daily: 3.2,     // unlimited rides for a day ≈ 3.2x a single fare
  monthly: 45,    // unlimited rides for a month ≈ 45x a single fare
};

const SURGE_WINDOW = {
  // simple deterministic "peak hour" pricing rule, demonstrates dynamic
  // pricing without letting the client control it
  peakHours: [[8, 11], [17, 20]],
  peakMultiplier: 1.15,
};

function isPeakHour(date = new Date()) {
  const hour = date.getHours();
  return SURGE_WINDOW.peakHours.some(([start, end]) => hour >= start && hour < end);
}

function calculateFare(route, passType, when = new Date()) {
  if (!route) throw new Error('Unknown route');
  if (!PASS_MULTIPLIERS[passType]) throw new Error('Unknown pass type');

  let fare = route.distanceKm * route.basePricePerKm * PASS_MULTIPLIERS[passType];

  // Peak surcharge only applies to single-ride fares, not day/month passes
  if (passType === 'single' && isPeakHour(when)) {
    fare *= SURGE_WINDOW.peakMultiplier;
  }

  return Math.round(fare * 100) / 100; // round to 2 decimals (currency)
}

module.exports = { calculateFare, PASS_MULTIPLIERS, isPeakHour };

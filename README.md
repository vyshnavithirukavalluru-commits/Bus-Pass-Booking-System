# TransitPass — Cloud-Based Bus Pass Booking System

An online bus pass / ticket booking system built to satisfy the internship
brief: cloud-hosted, cryptographically fraud-resistant tickets, server-side
pricing, and an architecture designed to auto-scale under high traffic.

Full design writeup: **`docs/Architecture_Report.docx`** (read this for the
cloud deployment, scalability, security, and testing sections your
internship submission will likely be graded on).

## What's inside

```
bus-pass-system/
├── backend/          Express REST API (auth, routes, bookings, tickets, admin)
│   ├── routes/        Route handlers
│   ├── utils/         Security (HMAC ticket signing, JWT) & pricing engine
│   ├── db/            JSON-file data store (swap-in point for AWS RDS) + seed script
│   ├── tests/         Integration test suite (13 automated checks)
│   └── Dockerfile
├── frontend/         Static HTML/CSS/JS commuter + admin UI
├── docker-compose.yml
└── docs/
    └── Architecture_Report.docx
```

## Quick start (local)

```bash
cd backend
npm install
cp .env.example .env        # then edit the two secrets inside
npm run seed                # creates demo routes + admin login
npm start                   # http://localhost:4000
```

In a second terminal, serve the frontend (any static server works):

```bash
cd frontend
python3 -m http.server 8080 # http://localhost:8080
```

Open `http://localhost:8080`. Demo admin login: `admin@buspass.local` /
`Admin@123`.

Run the automated test suite:

```bash
cd backend
npm test
```

## Quick start (Docker)

```bash
docker compose up --build
# frontend: http://localhost:8080
# backend:  http://localhost:4000
```

## Core features (mapped to the brief)

| Brief requirement | How it's implemented |
|---|---|
| Online ticket booking, cloud-hosted | REST API + static frontend, containerized for deployment to any cloud (AWS/Azure/GCP) — see docs for the reference architecture |
| Prevent ticket loss | Tickets live server-side and are always retrievable from "My tickets" with any logged-in device — nothing depends on a physical paper ticket |
| Prevent ticket theft | Every ticket is HMAC-signed by the server; QR replay/duplication is blocked because a ticket's status flips to `used` on first valid scan |
| Prevent incorrect pricing | Fare is always computed server-side from route + pass type; the client can never submit a price (see `backend/utils/pricing.js`) |
| Handle high traffic / dynamic provisioning | Stateless API design + containerized deploy behind a load balancer and Auto Scaling Group (see docs, "Scalability") |
| Scalability & reliability vs traditional sites | Health/readiness probes, rate limiting, horizontal scaling, and a managed-DB migration path documented in `docs/Architecture_Report.docx` |
| Test and deploy | `backend/tests/api.test.js` (13 passing checks), Dockerfile + docker-compose, CI/CD pipeline documented in `docs/Architecture_Report.docx` |

## Before you submit this

This ships with a JSON-file datastore so it runs anywhere with zero setup —
that's clearly labelled in the code as the swap-in point for a real
database. If your internship expects an actual cloud deployment, follow the
"Deployment Walkthrough" section in the architecture doc to stand it up on
AWS free tier (or your provider of choice) and take screenshots of it
running there — that will make your submission much stronger than the code
alone.

# Setup (stage 1: skeleton, not yet functionally complete)

All services: `cp .env.example .env`, edit the password, `docker compose up --build`, open http://localhost:3000

One at a time (Java 21, Maven, Node 22, MySQL 8):
- Each service: `DB_PASSWORD=... mvn spring-boot:run` inside its folder (gateway needs no DB)
- Frontend: `npm install && npm run dev` (http://localhost:5173; pages behind sign-in open only in dev mode)

Ported: UI source (TS to JS), routing, styles, `GET /api/v1/people`.
Not ported: sign-in, people writes, loans, interest, ledger, reports, import, audit.
Original business rules to port: drizzle/migrations/*.sql, lib/interest.server.ts.
No authentication yet: do not expose to a network.


docker compose up -d
docker compose ps -a
# QueueFlow

QueueFlow is a smart queue management system for ICT Expo 5.0. The hospital, bank, and government demonstrations reuse the same queue engine, with one counter per service.

## Run locally

Install [Node.js 24 LTS](https://nodejs.org/en/download), [Git](https://git-scm.com/downloads), and optionally [VS Code](https://code.visualstudio.com/download). From the project directory, run:

```sh
npm install
npm run dev
```

The default local workspace uses a seeded PostgreSQL database in the browser. It persists across refreshes and synchronizes tabs of the same browser profile. It is for rehearsal and testing. To practice, open the staff overview and the customer and public routes in separate tabs.

| Module | Route | Main workflow |
| --- | --- | --- |
| Counter staff | /staff | Issue walk-in tickets, call and serve, manage missed turns, and review history |
| Customer | /customer | Choose a service, get a ticket, and track the queue |
| Facility administration | /admin | Manage service and staff settings, create QR posters, and review reports and audit events |
| Public display | /display/hospital/opd-registration | Show the current call and counter status |
| Research | /research | Compare wait estimators and collect usability evaluations |

The local fixture includes a hospital administrator, three staff assignments, a called hospital token, and labeled sample activity. Demo records stay in the current browser. Use Supabase for a shared, authenticated deployment across devices.

## Shared deployment

1. Create a free Supabase project. In Authentication, enable the email provider and anonymous sign-ins.
2. Open the Supabase SQL Editor. Run [the migration](supabase/migrations/202612080001_queue.sql), then [the facility seed](supabase/seed.sql). The migration adds the public projection to the `supabase_realtime` publication. In the database replication settings, verify that `public_queue_status` is the QueueFlow table available to Realtime.
3. In Authentication → Users, create each initial staff or administrator account with a unique temporary password and a confirmed email or send a dashboard invitation. Use the actual UUIDs in the provisioning examples in [the deployment guide](docs/deployment.md).
4. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to its publishable key. Restart Vite after editing the file.
5. Sign in at `/sign-in`, scan or open a service QR link in a separate browser and issue a test ticket. Follow [the rehearsal steps](docs/expo.md) before presenting.
6. Push the project to a GitHub repository and import it into Vercel. The committed `vercel.json` sets the Vite framework, SPA rewrites, and security headers. Set the same public environment values in the Vercel project and use Node 24. Add the Vercel URL and password recovery redirect to Supabase Authentication. See [cloud deployment and free-plan details](docs/deployment.md).

A production build served from an HTTPS Vercel domain can be installed from compatible Android and desktop browsers, or through Safari’s Add to Home Screen on iOS. The app shell remains available offline after its first visit. Live actions require a connection.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
npx playwright install chromium
npm run build -- --mode demo
npm run test:e2e
```

The test suite uses Node’s test runner for deterministic simulation, Vitest and React Testing Library for UI states, PostgreSQL via PGlite for migrations and secured RPCs, and Playwright for the local multi-tab workflows. Stop Preview before running Playwright if it is already serving a connected build on port 4173. To use an installed Microsoft Edge browser, set `PLAYWRIGHT_CHANNEL=msedge`. For the simulation checks alone on Node 24, run `node --test tests/simulation.test.mjs`. Use [the hosted verification checklist](docs/deployment.md#hosted-verification) for Supabase Auth, Postgres Changes, and cross-device tests.

- [Architecture, ER diagram, state machine, and security](docs/architecture.md)
- [Research methodology and usability targets](docs/research.md)
- [Deployment and initial account provisioning](docs/deployment.md)
- [Expo demonstration](docs/expo.md)

## Security notes

Digital tokens require a NIC number (old 9-digit + V/X or new 12-digit) and a mobile number; both are stored only as SHA-256 hashes, with the mobile shown masked, and only one active token is allowed per NIC or mobile per service. Staff and administrator accounts use email/password with a minimum 8-character password policy. New staff sign up on the sign-in page first; a facility administrator then adds their email under Administration → Staff assignments — sign-up alone grants no access. CAPTCHA (Cloudflare Turnstile) support is built in but is only enabled once the project owner supplies Turnstile keys in Supabase Auth and `VITE_TURNSTILE_SITE_KEY`.

Usability evaluation starts pending and uses only submitted participant results. Research records and alerts use browser storage. Optional foreground sound follows the user’s device settings and interaction. Supabase and Vercel hosting require account configuration.

## Project status

QueueFlow is feature-complete for the university demonstration and deployed on Vercel with Supabase as the live backend.

Completed:

- Digital tokens protected by NIC + mobile number (hashed storage, masked mobile, one active token per NIC/mobile per service)
- Old-format NIC support (9 digits + V/X), normalized to the equivalent 12-digit NIC so both formats count as the same person
- Priority tokens for elderly, disabled and pregnant customers, issued and toggled by staff
- English, Sinhala and Tamil interfaces
- Facility administrator tools: add staff by email, create services, facility settings, QR posters, reports and audit log
- Customer notifications when the turn is near, while the app is open
- Responsive layout verified from 320px phones to 1920px displays, with an automated responsive test
- CI on GitHub Actions (lint, typecheck, tests, demo build) plus unit, simulation and browser tests

Known limitations:

- OTP/SMS verification is not active; it needs a paid SMS gateway account. Until then the NIC is an identifier claim, checked by staff at the counter.
- CAPTCHA is built in but not enabled; the project owner must supply Cloudflare Turnstile keys.
- Leaked-password protection needs a Supabase Pro plan; the free plan enforces the 8-character minimum only.
- Browser notifications work only while the app is open; there is no server push.
- Usability evaluation results must come from real participants; the research page starts at "Evaluation pending" and no results are pre-filled.

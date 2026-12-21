# Expo demonstration

1. In the connected Supabase deployment, sign in as a hospital operator on the computer. Open the hospital public display on a second screen. Open Administration with the hospital administrator and print the Outpatient Registration QR poster.
2. Scan the code on a phone, open the service in the browser, and select Get My Token. Open Track My Queue and keep it visible.
3. Issue a walk-in ticket at the counter and use the print dialogue. Show both tickets in the same waiting list.
4. Call next. Check that the phone and public display show the call. Start service, then complete the ticket.
5. Call another ticket, wait for the two-minute grace period, and mark the call missed. Keep at least three customers waiting for the reorder demonstration.
6. Call and serve the next customer. When the missed customer returns, open Missed Tokens, choose Rejoin Token, and confirm the return. Show the original label and its new place behind up to two waiting tickets.
7. Complete three genuine demonstration services before showing a numeric estimate in a fresh database. Use Check-in, Paused, and Offline states to show the difference between an unavailable estimate and a delayed call.
8. Show daily reports and the audit log. Export a CSV and verify the timestamp and service.
9. Run one or two research scenarios. Show the simulation replay and compare the two estimators on matched observations. Present usability results only after real sessions have been logged.
10. Switch the customer flow to Sinhala, then repeat QR access for the bank and government services.
11. For a repeatable rehearsal before cloud setup, use the local demo in one browser profile with multiple tabs. Demo settings and records persist until you clear site data for the local origin.

The demo starts with an existing hospital call (A-049) and a populated waiting list. Serve or mark the current call missed before calling the next customer. The hospital admin assignment and seeded token history are for local rehearsal. The Supabase seed installs the three facilities and their services.


# Architecture

QueueFlow is a React and TypeScript SPA built with Vite, Tailwind, an adapted shadcn/ui Button, Radix Dialog, and Lucide icons. React Router splits portal code by route. TanStack Query reads and refreshes backend state. Zustand stores UI preferences. React Hook Form and Zod validate staff authentication and form data. Recharts displays reports and research results, react-i18next switches languages, and qrcode.react generates service posters. Vite PWA precaches static application assets. [shadcn/ui Button](https://ui.shadcn.com/docs/components/radix/button)

```mermaid
flowchart LR
    C["Customer browser"] -->|Anonymous Auth| Auth["Supabase Auth"]
    S["Counter and admin browsers"] -->|Email/password| Auth
    C -->|Own tickets| API["PostgreSQL RPC"]
    S -->|Assigned services| API
    D["Public display"] -->|Catalog and public snapshot| API
    API --> DB["Queue tables, events, and projections"]
    DB -->|Public projection only| RT["Supabase Realtime"]
    RT --> C & S & D
    R["Research Lab"] --> W["Seeded simulation worker"]
    W --> IDB["Research IndexedDB"]
```

## Data model

```mermaid
erDiagram
    FACILITIES ||--o{ SERVICES : configures
    FACILITIES ||--o{ FACILITY_ADMINS : authorizes
    PROFILES ||--o{ FACILITY_ADMINS : holds
    SERVICES ||--o{ STAFF_ASSIGNMENTS : scopes
    PROFILES ||--o{ STAFF_ASSIGNMENTS : holds
    SERVICES ||--o{ SERVICE_DAYS : numbers
    SERVICES ||--o{ TOKENS : owns
    SERVICES ||--|| PUBLIC_QUEUE_STATUS : projects
    SERVICES ||--o{ QUEUE_REQUESTS : deduplicates
    SERVICES ||--o{ QUEUE_EVENTS : audits
    TOKENS ||--o{ TOKEN_CALL_HISTORY : records
    TOKENS o|--o{ QUEUE_EVENTS : references
```

Every service owns one counter label, a business timezone inherited from its facility, and a live version. The current activity and duration history are derived from the token and call records. Service-day numbering never resets or discards unresolved tokens. Timezone configuration is checked against the database timezone catalog, and changing a service’s identity fields requires an empty waiting list and counter.

## Use cases and user flows

```mermaid
flowchart TD
    Customer --> Join["Scan QR or pick a service"]
    Join --> Ticket["Get a ticket"]
    Ticket --> Track["Track position and call"]
    Track --> Cancel["Cancel while waiting"]
    Operator --> W["Issue and print walk-in ticket"]
    Operator --> Call["Call next or resolve active token"]
    Operator --> M["Approve eligible rejoin"]
    Admin --> Reports["Review reports and audit"]
    Admin --> Manage["Configure services and assignments"]
    Admin --> QR["Generate QR poster"]
    Display --> Project["Show public queue status"]
    Researcher --> Run["Configure, run and export simulation"]
    Researcher --> Evaluation["Record task outcomes and SUS"]
```

```mermaid
stateDiagram-v2
    [*] --> Waiting: issue
    Waiting --> Called: call next
    Waiting --> Cancelled: authorized cancellation
    Called --> InService: staff checks in customer
    Called --> Missed: staff confirmation after grace
    Missed --> Waiting: approved first rejoin
    InService --> Completed: staff completes service
    Cancelled --> [*]
    Completed --> [*]
```

## Transactions and access

RPC functions set an empty search path and qualify database objects. The service row lock serializes queue changes, including queue position, numbering and projection publication. Uniqueness constraints independently enforce one active counter token, one active digital ticket per customer and service, and unique daily labels. Successful operation receipts are stored under the actor, service and request ID. The database returns the stored receipt for a matching retry and rejects a reused ID with different inputs.

All operational tables use RLS with direct reads and writes denied to normal API roles. The restricted published projection exposes service status, waiting count, displayed token label and version. Privileged frontend routes still require enabled database assignments. Anonymous Auth is a customer identity with narrower behavior enforced in RPCs. Audit events are append-only from application roles. Staff sign-in and customer sessions have independent browser storage keys. Private API responses are held in memory and are excluded from the service worker cache.

The current projection is subscribed to once per tab. Every successful event invalidates queries so the next render uses a current authoritative read. Multiple events are coalesced. Polling runs more often when Realtime is unavailable, and recovery triggers a new fetch. Public and customer countdown views suppress stale data. Local rehearsal uses the same migration in a browser PostgreSQL worker with local demo identities.

## Waiting-time calculation

The server uses the last ten valid completed durations for the service across business days, with at least three observations. For a waiting ticket, multiply the rolling mean by the number of waiting tickets ahead and add the remaining active service time, bounded below by zero. The remaining time for an idle counter is zero. A called ticket that is awaiting check-in and a paused service suppress numeric estimates.

The browser counts down from the server’s estimate timestamp against the server-estimated target. A counter call is always issued through a staff command. At the estimated deadline, the customer interface shows a delay when the ticket is still behind others. Pause state and stale information suspend the countdown.


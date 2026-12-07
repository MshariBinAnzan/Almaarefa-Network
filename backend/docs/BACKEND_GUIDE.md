# Almaarefa Network — Backend Developer Guide

This guide explains how the **Almaarefa Network** backend works from top to bottom: its architecture, directory layout, request lifecycle, dual-mode PostgreSQL engine, database schema, authentication/RBAC model, domain modules, API endpoints, configuration, and test suite.

---

## 1. Overview & Tech Stack

The Almaarefa Network backend is a **modular service-oriented monolith** powering a private, verified digital campus community for **Almaarefa University** (`@student.um.edu.sa`).

| Component | Technology / Version | Role |
| :--- | :--- | :--- |
| **Runtime** | Node.js `>=18.0.0` (ESM `"type": "module"`) | Server runtime |
| **Language** | TypeScript `5.7.3` (`strict: true`) | Static typing + shared contracts via `shared/types/index.ts` |
| **Web Framework** | Express `4.21.2` | Routing, middleware pipeline, JSON & static asset serving |
| **Database** | PostgreSQL (`pg` `8.13.3` + `@electric-sql/pglite` `0.2.17`) | External PostgreSQL/Supabase or zero-config embedded PG 16 |
| **Validation** | Zod `3.24.2` | Request `params`, `query`, and `body` schema validation |
| **Authentication** | `jsonwebtoken` `9.0.2` + `bcryptjs` `2.4.3` | Stateless JWT access tokens + DB-backed refresh tokens |
| **Security** | `helmet` `8.0.0`, `cors` `2.8.5`, `express-rate-limit` `7.5.0` | HTTP headers, CORS policy, API rate limiting |
| **Testing** | Vitest `3.0.6` + Supertest `7.0.0` | Integration testing against in-memory PostgreSQL (PGlite) |

- **Base API Prefix:** `/api/v1` (default server port: `5000`)
- **Shared Contracts:** [`shared/types/index.ts`](../../shared/types/index.ts) defines the TypeScript interfaces shared between backend and frontend.

---

## 2. Project Structure (`backend/`)

```text
backend/
├── .env.example                 # Template environment variables
├── docker-compose.yml           # Local PostgreSQL 16 Docker service (with migration mounts)
├── package.json                 # Scripts, dependencies, ESM entrypoint
├── tsconfig.json                # Full TypeScript config (includes src/, tests/, ../shared/)
├── tsconfig.build.json          # Production build config (compiles src/ & ../shared/ into dist/)
├── README.md                    # Quick-start guide and seeded credentials
├── database/
│   ├── schema.sql               # Copy of base PostgreSQL schema
│   ├── migrations/
│   │   ├── 001_base_schema.sql              # 15 core domain tables + indexes
│   │   └── 002_complete_platform_schema.sql # 9 extension tables + column alterations
│   └── .pgdata/                 # Auto-created embedded PGlite storage (gitignored)
├── docs/
│   ├── ARCHITECTURE_AND_DATABASE.md         # Architecture decisions & ER diagram
│   ├── API_REFERENCE_AND_INTEGRATION.md     # Endpoint payloads & frontend guide
│   └── BACKEND_GUIDE.md                     # This complete backend guide
├── uploads/                     # Local file storage served statically at /uploads
├── tests/
│   └── api.integration.test.ts  # 33 end-to-end Supertest integration tests
└── src/
    ├── server.ts                # Process bootstrap, DB init/migrate/seed, graceful shutdown
    ├── app.ts                   # Express app factory (createApp), middleware & router mounting
    ├── config/
    │   ├── env.ts               # Dotenv loading and typed EnvConfig defaults
    │   └── db.ts                # Dual-mode DatabaseManager (pg.Pool / PGlite) + migrations
    ├── database/
    │   ├── migrate.ts           # CLI migration runner (`npm run db:migrate`)
    │   ├── seed.ts              # Idempotent campus seed data + CLI runner (`npm run db:seed`)
    │   └── reset.ts             # Local PGlite reset + migrate + seed (`npm run db:reset`)
    ├── middlewares/
    │   ├── auth.ts              # `authenticate`, `optionalAuthenticate`, `authorize(...roles)`
    │   ├── validate.ts          # Zod `validate({ params, query, body })` middleware
    │   └── errorHandler.ts      # `notFoundHandler` (404) & centralized `errorHandler`
    ├── utils/
    │   ├── errors.ts            # `AppError` hierarchy (400, 401, 403, 404, 409, 422)
    │   └── response.ts          # `sendSuccess`, `sendCreated`, `sendPaginated`, pagination parser
    └── modules/
        ├── auth/                # Register, login, refresh token, logout, `/auth/me`
        ├── profiles/            # Own & public student profile retrieval/updates
        ├── verification/        # Student ID verification submission & status
        ├── academic/            # Departments, courses, class groups & membership
        ├── clubs/               # Clubs, creation proposals, join requests, members, feedback
        ├── events/              # Campus calendar events & RSVPs
        ├── posts/               # General/group/club feeds, posts, comments, reactions
        ├── moderation/          # Student post reports + `/admin/*` moderation & governance
        ├── uploads/             # 2-step presigned upload tickets + binary PUT storage
        └── notifications/       # Notification feed, preferences, read state & `NotificationsService`
```

---

## 3. Startup & Request Lifecycle

### 3.1 Server Bootstrap (`src/server.ts`)

When starting via `npm run dev` (`tsx watch src/server.ts`) or `npm start` (`node dist/backend/src/server.js`):

1. `db.init()` connects to external PostgreSQL (`pg.Pool`) or boots embedded `PGlite`.
2. If `AUTO_MIGRATE=true` (default), `db.runMigrations()` executes any unapplied `.sql` files in `database/migrations/`.
3. If `AUTO_SEED=true` (default), `seedDatabase()` seeds demo accounts and campus data if `departments` is empty.
4. `app.listen(env.port)` binds HTTP traffic and registers `SIGINT`/`SIGTERM` handlers to close the HTTP server and database pool/instance.

### 3.2 Express Middleware Pipeline (`src/app.ts`)

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> Helmet["helmet (crossOriginResourcePolicy: cross-origin)"]
    Helmet --> Cors["cors (credentials: true)"]
    Cors --> RateLimit["express-rate-limit on /api/v1 (skipped when NODE_ENV=test)"]
    RateLimit --> Parsers["express.json & express.urlencoded (5MB limit)"]
    Parsers --> Static["GET /uploads -> express.static(uploadStorageDir)"]
    Static --> Health{"/health or /api/v1/health?"}
    Health -->|Yes| HealthRes["200 OK { service, status, databaseMode }"]
    Health -->|No| ApiRouter["/api/v1 Domain Routers"]
    ApiRouter --> RouteMW["Route Middleware: authenticate / optionalAuthenticate / authorize / validate"]
    RouteMW --> Handler["Route Handler -> db.query / db.withTransaction"]
    Handler -->|Success| Envelope["sendSuccess / sendCreated / sendPaginated"]
    Handler -->|Error via next| ErrHandler["errorHandler"]
    ApiRouter -->|Unmatched| NotFound["notFoundHandler (404)"]
    NotFound --> ErrHandler
```

### 3.3 Standard Response Envelopes & Error Handling

All endpoints return a consistent JSON contract (`src/utils/response.ts` and `src/middlewares/errorHandler.ts`):

- **Success / Created:**

  ```json
  { "success": true, "message": "Optional message", "data": { ... } }
  ```

- **Paginated List (`sendPaginated`):**

  ```json
  {
    "success": true,
    "data": [ ... ],
    "meta": {
      "page": 1,
      "limit": 20,
      "totalCount": 42,
      "totalPages": 3,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
  ```

- **Error (`errorHandler`):**

  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_FAILED",
      "message": "Human-readable message",
      "details": [{ "field": "universityEmail", "issue": "..." }]
    }
  }
  ```

`errorHandler` automatically maps:

- `AppError` subclasses (`BadRequestError` `400`, `UnauthorizedError` `401`, `ForbiddenError` `403`, `NotFoundError` `404`, `ConflictError` `409`, `ValidationError` `422`)
- `ZodError` → `422 VALIDATION_FAILED` with per-field `details`
- `SyntaxError` (malformed JSON body) → `400 BAD_REQUEST`
- PostgreSQL error codes: `23505` (unique violation) → `409 CONFLICT`, `23503` (foreign key violation) → `422 VALIDATION_FAILED`, `22P02` (invalid text/UUID representation) → `400 BAD_REQUEST`
- Unhandled errors → `500 INTERNAL_ERROR` (stack traces are never returned to clients)

---

## 4. Dual-Mode Database Engine & Schema

### 4.1 `DatabaseManager` (`src/config/db.ts`)

The database layer implements a unified `DbClient` interface (`query(sql, params)` and `exec(sql)`) plus `withTransaction(fn)` across two engines:

| Mode | Trigger Condition | Storage / Driver |
| :--- | :--- | :--- |
| **`pg` (External PostgreSQL)** | `DB_MODE=pg`, or `DB_MODE=auto` with a `DATABASE_URL` not starting with `pglite://` or `memory://` | `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`) |
| **`pglite` (Embedded PostgreSQL 16 WASM)** | Default when `DATABASE_URL` is empty, `DB_MODE=pglite`, or `NODE_ENV=test` / `memory://` | Persistent directory `./database/.pgdata` in dev, or `memory://` in tests |

When executing raw SQL in `PGlite`, `db.exec()` strips `CREATE EXTENSION IF NOT EXISTS "pgcrypto";` because PostgreSQL 16 already includes `gen_random_uuid()` natively.

### 4.2 Schema & Migrations (`database/migrations/`)

`db.runMigrations()` creates a `_schema_migrations` tracking table and runs `.sql` files in sorted filename order:

1. `001_base_schema.sql` — 15 base relational tables + 19 indexes.
2. `002_complete_platform_schema.sql` — extends `users` (`password_hash`) and `profiles` (`academic_year`), extends `posts` (`class_group_id`, `content`, `attachments` JSONB), and adds 9 platform tables + indexes.

In total, the schema defines **24 domain tables** (plus `_schema_migrations` = **25 tables**):

| Domain Area | Tables |
| :--- | :--- |
| **Identity & Auth (4)** | `users`, `profiles`, `refresh_tokens`, `student_verification_requests` |
| **Academics (4)** | `departments`, `courses`, `class_group`, `class_group_members` |
| **Clubs & Events (7)** | `club_creation_requests`, `clubs`, `club_members`, `club_join_requests`, `club_feedback`, `campus_events`, `event_rsvps` |
| **Posts & Engagement (3)** | `posts`, `post_comments`, `post_reactions` |
| **Moderation & Governance (3)** | `post_reports`, `post_moderation_actions`, `admin_audit_logs` |
| **Notifications & Uploads (3)** | `notifications`, `notification_preferences`, `upload_tickets` |

### 4.3 Casing & Parameter Conventions

- **Database columns:** `snake_case` (e.g., `user_id`, `university_email`).
- **JSON payloads:** `camelCase` (e.g., `userId`, `universityEmail`).
- **Query parameters:** Routes accept both `camelCase` and `snake_case` variants (e.g., `departmentId` / `department_id`, `feedType` / `feed_type`, `joinedOnly` / `joined_only`).

---

## 5. Authentication, Security & RBAC

1. **University Domain Enforcement (`src/modules/auth/auth.routes.ts`):**
   - Registration validates emails against `ALLOWED_EMAIL_DOMAINS` (default `student.um.edu.sa`).
   - Passwords require `>= 8` characters with at least one letter and one number, hashed with `bcryptjs` (cost `12` on registration, `10` in `seed.ts`).
2. **JWT Access & Refresh Lifecycle:**
   - **Access Token:** Signed with `JWT_ACCESS_SECRET`, default expiry `3600` seconds (1 hour), payload `{ sub, email, role, type: 'access' }`.
   - **Refresh Token:** Signed with `JWT_REFRESH_SECRET`, default expiry `7d`, includes a random `jti`, and its SHA-256 hash is stored in `refresh_tokens` so it can be revoked on `POST /auth/logout` or user suspension.
3. **Request Authentication (`src/middlewares/auth.ts`):**
   - `authenticate` verifies the Bearer token, queries `users` by `user_id`, rejects deleted users (`401`) and suspended accounts where `is_active = FALSE` (`403 ACCOUNT_SUSPENDED`), and attaches `req.user`.
   - `optionalAuthenticate` attaches `req.user` if a valid Bearer token is present and active, otherwise continues anonymously (used on `GET /departments`).
4. **Role-Based Access Control (RBAC):**
   - Supported roles (`UserRole`): `STUDENT`, `CLUB_LEADER`, `FACULTY`, `ADMIN`.
   - `authorize(...allowedRoles)` guards role-restricted routes (e.g., `ADMIN` for `/api/v1/admin/*` and `POST /departments`; `ADMIN` or `FACULTY` for `POST /courses` and `POST /class-groups`).
   - `canManageClub(clubId, userId, userRole)` in `clubs.routes.ts` authorizes club updates, join-request reviews, feedback reading, and event management if the user is `ADMIN`, the club's `created_by` user, or an `ACTIVE` member in `club_members` with `member_role` in `['PRESIDENT', 'LEADER', 'OFFICER', 'ADMIN']`.

---

## 6. Domain Modules & Complete Endpoint Map

All domain routes are mounted under `/api/v1` in `src/app.ts` (plus `/health` at root). Across the application there are **73 route registrations** (69 distinct operations + 4 HTTP/path aliases).

### 6.1 Health (`src/app.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Root health check (`service`, `version`, `status`, `databaseMode`, `timestamp`) |
| `GET` | `/api/v1/health` | Public | API-prefixed health check |

### 6.2 Authentication (`src/modules/auth/auth.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Register a new `STUDENT` account (`@student.um.edu.sa` required) + profile + default notification preferences |
| `POST` | `/api/v1/auth/login` | Public | Verify credentials, issue JWT access & refresh tokens, persist hashed refresh token |
| `POST` | `/api/v1/auth/refresh-token` | Public | Validate refresh token against DB (`revoked_at IS NULL`) and issue a new access token |
| `POST` | `/api/v1/auth/logout` | Bearer | Revoke a specific refresh token or all active refresh tokens for the user |
| `GET` | `/api/v1/auth/me` | Bearer | Return current user, profile, and department details |

### 6.3 Profiles & Student Verification (`src/modules/profiles/`, `src/modules/verification/`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/profiles/me` | Bearer | Fetch authenticated user's profile |
| `PATCH` | `/api/v1/profiles/me` | Bearer | Update `fullName`, `username`, `bio`, `avatarUrl`, `departmentId`, `academicYear` |
| `GET` | `/api/v1/profiles/:userId` | Bearer | Fetch public profile for a given user UUID |
| `POST` | `/api/v1/verification/submit` | Bearer | Submit student ID number + proof document URL (`PENDING` request) |
| `GET` | `/api/v1/verification/status` | Bearer | Get current `isVerified` flag and latest verification request |
| `GET` | `/api/v1/verification/me` | Bearer | Alias for `/api/v1/verification/status` |

### 6.4 Academic Structure & Class Groups (`src/modules/academic/academic.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/departments` | Optional | List all academic departments ordered by name |
| `POST` | `/api/v1/departments` | `ADMIN` | Create a new academic department |
| `GET` | `/api/v1/courses` | Bearer | List courses with optional `departmentId` and `search` filters |
| `POST` | `/api/v1/courses` | `ADMIN` / `FACULTY` | Create a new course under an existing department |
| `GET` | `/api/v1/class-groups` | Bearer | Paginated class groups with `courseId`, `departmentId`, `semester`, `academicYear`, `search`, `joinedOnly` filters |
| `GET` | `/api/v1/class-groups/:groupId` | Bearer | Get class group details with `membersCount` and `isMember` |
| `POST` | `/api/v1/class-groups` | `ADMIN` / `FACULTY` | Create a class group for a course |
| `POST` | `/api/v1/class-groups/:groupId/join` | Bearer | Join an `ACTIVE` class group (idempotent) |
| `DELETE` / `POST` | `/api/v1/class-groups/:groupId/leave` | Bearer | Leave a class group (`DELETE` and `POST` alias) |
| `GET` | `/api/v1/class-groups/:groupId/members` | Bearer | Paginated list of class group members |

### 6.5 Student Clubs (`src/modules/clubs/clubs.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/clubs` | Bearer | Paginated club directory (`category`, `search`, `status` defaults to `ACTIVE`) |
| `POST` | `/api/v1/clubs/request` | Bearer | Submit a proposal to create a new student club |
| `GET` | `/api/v1/clubs/requests/me` | Bearer | List club creation proposals submitted by current user |
| `GET` | `/api/v1/clubs/:clubId` | Bearer | Get club details with `membersCount`, `isMember`, and `membershipStatus` |
| `PATCH` | `/api/v1/clubs/:clubId` | Club Manager / `ADMIN` | Update club `name`, `category`, `description`, `logoUrl` |
| `POST` | `/api/v1/clubs/:clubId/join` | Bearer | Submit a `PENDING` join request for an `ACTIVE` club |
| `DELETE` / `POST` | `/api/v1/clubs/:clubId/leave` | Bearer | Leave a club or cancel a pending join request (`DELETE` and `POST` alias) |
| `GET` | `/api/v1/clubs/:clubId/members` | Bearer | Paginated list of `ACTIVE` club members |
| `GET` | `/api/v1/clubs/:clubId/join-requests` | Club Manager / `ADMIN` | List join requests (optionally filtered by `status`) |
| `PATCH` | `/api/v1/clubs/:clubId/join-requests/:requestId` | Club Manager / `ADMIN` | Approve or reject join request; adds active member and notifies student |
| `POST` | `/api/v1/clubs/:clubId/feedback` | Bearer | Submit 1–5 star rating and comment (`isAnonymous` supported) |
| `GET` | `/api/v1/clubs/:clubId/feedback` | Club Manager / `ADMIN` | View club feedback (strips author identity when `isAnonymous = true`) |

### 6.6 Campus Events (`src/modules/events/events.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/events` | Bearer | List events filtered by `from`, `to` ISO dates and `clubId`, with `rsvpCount` and `hasRsvp` |
| `GET` | `/api/v1/events/:eventId` | Bearer | Get single event details |
| `POST` | `/api/v1/events` | Club Manager / `ADMIN` | Create event (`endTime > startTime`) and notify active club members (`CLUB_EVENT`) |
| `PATCH` | `/api/v1/events/:eventId` | Club Manager / `ADMIN` | Update event details or schedule |
| `DELETE` | `/api/v1/events/:eventId` | Club Manager / `ADMIN` | Delete an event |
| `POST` | `/api/v1/events/:eventId/rsvp` | Bearer | RSVP as `GOING` (idempotent) |
| `DELETE` | `/api/v1/events/:eventId/rsvp` | Bearer | Cancel RSVP |

### 6.7 Posts, Comments & Reactions (`src/modules/posts/posts.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/posts` | Bearer | Paginated feed (`feedType`: `general`, `class_group`, `club`; `targetId`, `postType`, `search` across content & attachments) |
| `POST` | `/api/v1/posts` | Bearer | Create post (`GENERAL`, `ACADEMIC`, `CLUB_EVENT`) with up to 10 attachments (`IMAGE` or `DOCUMENT`) |
| `GET` | `/api/v1/posts/:postId` | Bearer | Fetch a non-deleted post with author, attachments, and reaction/comment counts |
| `PATCH` | `/api/v1/posts/:postId` | Author / `ADMIN` | Edit post `content`, `postType`, or `attachments` |
| `DELETE` | `/api/v1/posts/:postId` | Author / `ADMIN` | Soft-delete post (`is_deleted = TRUE`) |
| `GET` | `/api/v1/posts/:postId/comments` | Bearer | List non-deleted comments on a post |
| `POST` | `/api/v1/posts/:postId/comments` | Bearer | Add a comment and notify post author (`THREAD_REPLY`) |
| `DELETE` | `/api/v1/posts/:postId/comments/:commentId` | Comment Author / Post Author / `ADMIN` | Soft-delete a comment |
| `POST` | `/api/v1/posts/:postId/reactions` | Bearer | Toggle or switch reaction (`LIKE`, `HELPFUL`, `CELEBRATE`) |

### 6.8 Reporting, Moderation & Admin Governance (`src/modules/moderation/moderation.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/reports` | Bearer | Report a post (`PENDING` report; prevents duplicate pending reports by same user) |
| `GET` | `/api/v1/admin/reports` | `ADMIN` | Paginated report queue filtered by `status` (`PENDING`, `RESOLVED`, `DISMISSED`) |
| `POST` | `/api/v1/admin/moderation/action` | `ADMIN` | Execute `DELETE_POST`, `APPROVE_POST`, `DISMISS_REPORT`, or `KEEP_POST`, optionally suspend author, log audit trail, and notify author |
| `GET` | `/api/v1/admin/verifications` | `ADMIN` | Paginated student ID verification queue |
| `PATCH` | `/api/v1/admin/verifications/:requestId` | `ADMIN` | Approve or reject verification; sets `users.is_verified` & `email_verified`, logs audit trail, notifies student |
| `GET` | `/api/v1/admin/club-requests` | `ADMIN` | Paginated club creation proposal queue |
| `PATCH` | `/api/v1/admin/club-requests/:requestId` | `ADMIN` | Approve or reject club proposal; creates club, assigns `PRESIDENT`, promotes `STUDENT` to `CLUB_LEADER`, logs & notifies |
| `GET` | `/api/v1/admin/users` | `ADMIN` | Paginated user directory with `role` and `search` filters |
| `PATCH` | `/api/v1/admin/users/:userId/status` | `ADMIN` | Suspend (`isActive: false`, revoking refresh tokens) or reactivate user + audit log |
| `PATCH` | `/api/v1/admin/users/:userId/role` | `ADMIN` | Change user role + audit log |
| `DELETE` | `/api/v1/admin/users/:userId` | `ADMIN` | Permanently delete user + audit log |
| `GET` | `/api/v1/admin/audit-logs` | `ADMIN` | Paginated admin accountability audit trail |
| `GET` | `/api/v1/admin/stats` | `ADMIN` | Aggregate platform counts (users, verified users, pending queues, active clubs, posts, upcoming events) |

### 6.9 File Uploads (`src/modules/uploads/uploads.routes.ts`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/uploads/presigned-url` | Bearer | Validate extension/MIME/size and create an `upload_tickets` record returning `uploadUrl` and `publicUrl` |
| `PUT` | `/api/v1/uploads/put/:uploadId` | Ticket ID | Accept raw binary payload (`express.raw`), save to `uploads/<category>/<storedName>`, mark ticket uploaded |

Supported upload categories: `verification`, `avatar`, `attachment`, `proposal`, `club_logo`, `event_banner`.  
Allowed extensions: `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, `.pdf`, `.doc`, `.docx`, `.ppt`, `.pptx`, `.xls`, `.xlsx`, `.txt`, `.zip`.

### 6.10 Smart Notifications (`src/modules/notifications/`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/notifications` | Bearer | Paginated user notifications (`unreadOnly=true` supported) |
| `GET` | `/api/v1/notifications/preferences` | Bearer | Get (or lazily initialize) notification preferences |
| `PATCH` | `/api/v1/notifications/preferences` | Bearer | Update `emailNotifications`, `pushNotifications`, `threadReplies`, `clubEvents`, `campusAnnouncements` |
| `PATCH` | `/api/v1/notifications/read-all` | Bearer | Mark all unread notifications as read |
| `PATCH` | `/api/v1/notifications/:notificationId/read` | Bearer | Mark a single notification as read |

`NotificationsService.createNotification` respects `threadReplies`, `clubEvents`, and `campusAnnouncements` preference toggles before inserting into `notifications`. Active triggers include:

- `THREAD_REPLY` (on post comments)
- `CLUB_EVENT` (on club event creation)
- `CLUB_REQUEST_UPDATE` (on club join or club creation review)
- `VERIFICATION_UPDATE` (on admin verification review)
- `MODERATION_NOTICE` (on admin `DELETE_POST`)

---

## 7. Configuration, Scripts, Seed Data & Testing

### 7.1 Environment Variables (`src/config/env.ts` / `.env.example`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `5000` | HTTP server port |
| `API_PREFIX` | `/api/v1` | Router mount prefix |
| `PUBLIC_BASE_URL` | `http://localhost:5000` | Base URL used in generated upload URLs |
| `CORS_ORIGIN` | `http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173` | Allowed CORS origins in production |
| `DB_MODE` | `auto` | `auto`, `pg`, or `pglite` |
| `DATABASE_URL` | `""` | External PostgreSQL URL (empty uses embedded `PGlite`) |
| `PGLITE_DATA_DIR` | `./database/.pgdata` | Embedded PGlite persistence directory |
| `AUTO_MIGRATE` / `AUTO_SEED` | `true` / `true` | Auto-run migrations and seed on `server.ts` startup |
| `ALLOWED_EMAIL_DOMAINS` | `student.um.edu.sa` | Comma-separated email domains permitted at registration |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Dev fallback strings | Signing secrets for access and refresh JWTs |
| `JWT_ACCESS_EXPIRES_IN` | `3600` | Access token lifetime in seconds |
| `JWT_REFRESH_EXPIRES_IN_DAYS` | `7` | Refresh token lifetime in days |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | `900000` / `300` | Global `/api/v1` rate-limit window (15m) and request cap |
| `UPLOAD_STORAGE_DIR` / `UPLOAD_MAX_SIZE_BYTES` | `./uploads` / `26214400` | Upload directory and 25 MB size limit |
| `UPLOAD_PRESIGNED_EXPIRES_SECONDS` | `900` | Presigned upload ticket TTL (15 minutes) |

### 7.2 NPM Scripts (`package.json`) & Docker

- `npm run dev` — Hot-reload server (`tsx watch src/server.ts`)
- `npm run build` — Compile production JS/d.ts (`tsc -p tsconfig.build.json`)
- `npm start` — Run compiled production server (`node dist/backend/src/server.js`)
- `npm run typecheck` — Type-check `src/`, `tests/`, and `../shared/` (`tsc --noEmit`)
- `npm run db:migrate` / `npm run db:seed` / `npm run db:reset` — Database lifecycle scripts
- `npm test` / `npm run test:watch` — Run Vitest integration suite
- `docker-compose.yml` — Spins up `postgres:16-alpine` (`almaarefa_network`) on port `5432` and mounts both SQL migrations.

### 7.3 Pre-Seeded Demo Accounts (`src/database/seed.ts`)

| Role | Email | Password |
| :--- | :--- | :--- |
| `ADMIN` | `admin@student.um.edu.sa` | `AdminPassword123!` |
| `CLUB_LEADER` | `leader@student.um.edu.sa` | `LeaderPassword123!` |
| `STUDENT` | `sarah@student.um.edu.sa` | `StrongPassword123!` |
| `STUDENT` | `student@student.um.edu.sa` | `StrongPassword123!` |

### 7.4 Automated Testing (`tests/api.integration.test.ts`)

The test suite executes **33 integration tests** via Supertest against an isolated in-memory PGlite database (`db.resetForTests()` + `seedDatabase()`), covering health & 404 envelopes, auth lifecycle, profiles & verification approval, departments/courses/class groups, club proposals/join approvals/feedback, campus events & RSVPs, posts/search/comments/reactions, reporting/moderation/audit logs, presigned uploads, notifications, and account suspension/reactivation.

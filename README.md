# Project & Task Management API

A production-ready REST API for managing projects and their nested tasks. Built with Express.js and TypeScript, it features JWT authentication, role-based access control, paginated queries, and full OpenAPI 3.0 documentation.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 18 (LTS) |
| Language | TypeScript 5 (strict, CommonJS) |
| Framework | Express 4 |
| ORM | TypeORM 0.3 |
| Database | PostgreSQL 15 |
| Auth | JSON Web Tokens (jsonwebtoken) |
| Validation | Zod |
| Password hashing | bcryptjs (cost factor 12) |
| API docs | swagger-jsdoc + swagger-ui-express |
| Testing | Jest + ts-jest + Supertest |
| Containerisation | Docker + Docker Compose |

---

## Prerequisites

- **Docker** and **Docker Compose** — that's it

---

## Running the Project

> **The only supported way to run this project is with Docker Compose.**  
> It handles PostgreSQL, migrations, and the app automatically — no local Node.js or PostgreSQL installation required.

```bash
# 1. Copy env file — defaults work out of the box, no edits needed
cp .env.example .env

# 2. Build and start everything (app + database)
docker compose up --build
```

The API is now available at `http://localhost:3000`.  
Interactive docs: `http://localhost:3000/api/docs`

On first run Docker will:
1. Pull the PostgreSQL 15 image and start the database
2. Build the Node.js app image
3. Run all database migrations automatically
4. Start the server

**Optional — seed sample data** (admin user + 2 projects + 5 tasks):
```bash
docker compose exec app npm run seed
```

**Stop the project:**
```bash
docker compose down
```

**Stop and wipe the database volume** (full reset):
```bash
docker compose down -v
```

---

## Local Development (advanced)

Only needed if you want hot-reload while editing code. Requires Node.js ≥ 18 and npm ≥ 9 installed locally.

```bash
# 1. Install dependencies
npm install

# 2. Copy env file
cp .env.example .env

# 3. Start only the database container
docker compose up db -d

# 4. Run migrations
npm run migration:run

# 5. (Optional) Seed sample data
npm run seed

# 6. Start the dev server with hot-reload
npm run dev
```

The app service waits for the `db` health check to pass, then runs migrations automatically before starting the server.

Tear down (including database volume):
```bash
docker compose down -v
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port the server listens on |
| `NODE_ENV` | `development` | `development` \| `production` \| `test` |
| `DB_HOST` | `localhost` | PostgreSQL host (use `db` inside Docker) |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_NAME` | `electro_pi` | Database name |
| `DB_USER` | `postgres` | Database user |
| `DB_PASS` | `postgres` | Database password |
| `JWT_SECRET` | — | **Required.** Secret key used to sign JWTs |
| `JWT_EXPIRES_IN` | `7d` | Token expiry — any value accepted by the `ms` library |

> **Note:** `JWT_SECRET` has no default and must be set before starting the server. Use a long random string in production (e.g. `openssl rand -hex 64`).

---

## API Overview

All routes are prefixed with `/api`.

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | No | Register a new user; returns JWT |
| `POST` | `/auth/login` | No | Authenticate; returns JWT |
| `GET` | `/auth/me` | JWT | Get the authenticated user's profile |
| `GET` | `/projects` | JWT | List projects (paginated, filterable) |
| `POST` | `/projects` | JWT | Create a project |
| `GET` | `/projects/:id` | JWT | Get a project by ID |
| `PATCH` | `/projects/:id` | JWT | Partially update a project |
| `DELETE` | `/projects/:id` | JWT | Delete a project (cascades tasks) |
| `GET` | `/projects/:projectId/tasks` | JWT | List tasks in a project (paginated, filterable) |
| `POST` | `/projects/:projectId/tasks` | JWT | Create a task inside a project |
| `GET` | `/projects/:projectId/tasks/:id` | JWT | Get a task by ID |
| `PATCH` | `/projects/:projectId/tasks/:id` | JWT | Partially update a task |
| `DELETE` | `/projects/:projectId/tasks/:id` | JWT | Delete a task |

**Utility endpoints**

| Method | Route | Description |
|---|---|---|
| `GET` | `/health` | Liveness probe — returns `{ status: "ok" }` |
| `GET` | `/api/docs` | Swagger UI |
| `GET` | `/api/docs.json` | Raw OpenAPI 3.0 JSON spec |

All authenticated endpoints accept the token as:
```
Authorization: Bearer <token>
```

**Query parameters for list endpoints**

| Param | Type | Default | Notes |
|---|---|---|---|
| `page` | integer | `1` | 1-based page number |
| `limit` | integer | `10` | Max `100` |
| `status` | string | — | Project: `active`\|`archived`; Task: `pending`\|`in_progress`\|`done` |
| `priority` | string | — | Task only: `low`\|`medium`\|`high` |
| `sortBy` | string | `createdAt` | Allowlisted columns only (prevents ORDER BY injection) |
| `order` | string | `desc` | `asc` \| `desc` |

---

## Postman Collection

A ready-to-use Postman collection covering all 13 endpoints is included at:

```
electropi-api.postman_collection.json
```

**How to import:**

1. Open Postman → click **Import**
2. Drag and drop `electropi-api.postman_collection.json` or browse to it
3. The collection appears with all endpoints pre-configured

**How to use:**

- `{{base_url}}` is pre-set to `http://localhost:3000/api`
- Run **Auth → Login** first — the test script automatically saves the returned JWT to `{{token}}`
- All protected requests inherit `{{token}}` automatically — no manual copy-paste needed
- **Create Project** saves `{{project_id}}` and **Create Task** saves `{{task_id}}` the same way, so you can run the collection top-to-bottom without editing anything

---

## Running Tests

```bash
# Run all test suites (7 suites, ~197 tests)
npm test

# With coverage report
npm run test:coverage
```

Tests use Jest + Supertest with mocked TypeORM repositories — no real database connection is needed.

---

## Notes & Decisions

**Nested routing with `mergeParams`**  
Tasks live under `/api/projects/:projectId/tasks`. The tasks router uses `Router({ mergeParams: true })` so it inherits `:projectId` from the parent. Auth middleware is applied once on the projects router and covers all nested task routes automatically.

**`verifyProjectAccess` on every task operation**  
Every task endpoint verifies that the project exists and belongs to the caller before touching the task. This prevents indirect object reference attacks — a user cannot access tasks of a project they don't own even if they know the task UUID.

**ORDER BY injection prevention**  
Both projects and tasks services maintain an explicit `QB_SORT_MAP` allowlist that maps valid `sortBy` values to their qualified column names. Unknown sort columns fall back to the default, so no user-supplied string ever reaches the SQL `ORDER BY` clause directly.

**No user enumeration on login**  
The login endpoint returns the same `401 Invalid email or password` response for both "email not found" and "wrong password" cases. This prevents attackers from probing which emails are registered.

**Password isolation**  
The `User` entity marks `password` with `{ select: false }`. Repositories never return it unless the password is explicitly selected (only in the login flow). The `strip()` helper removes it from the JWT payload and any serialised response.

**`synchronize: false` in production**  
Schema synchronisation is disabled except in `NODE_ENV=development`. In Docker the migration is run explicitly before the server starts (`typeorm migration:run -d dist/config/database.js`), keeping the schema in version control.

**ON DELETE CASCADE**  
The `Task` entity FK to `Project` is defined with `onDelete: 'CASCADE'`. Deleting a project removes all its tasks in a single database operation without needing application-level cleanup.

**Local development without Docker**  
The `.env.example` defaults (`DB_PASS=postgres`) match the credentials the `docker compose up db` container creates automatically. If you choose to run against a local PostgreSQL installation instead, update `DB_PASS` in `.env` to match the password set during your PostgreSQL installation.

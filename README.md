# Secure Customer Management System

A Node.js, Express, and MongoDB backend API for securely managing user authentication, role-based access control (RBAC), and customer records.

---

## 1. Project Overview

The **Secure Customer Management System** is a RESTful backend application built with Express 5 and Mongoose. It implements custom password-based authentication using `bcryptjs` and JSON Web Tokens (JWT), enforces role-based permissions (`admin` and `user`), validates all incoming requests with `express-validator`, and applies defense-in-depth protections including Helmet security headers, strict CORS allowlisting, rate limiting, JSON payload size limits, environment validation, and database-first startup.

---

## 2. Problem Statement

Basic CRUD backends often suffer from common security and reliability flaws:
- Storing plain-text passwords or leaking password hashes in API responses.
- Trusting client-supplied fields such as `role` or `createdBy`.
- Accepting expired, tampered, or cross-service JWTs without verifying live user status.
- Allowing unrestricted CORS origins, unlimited request rates, or oversized payloads.
- Exposing internal stack traces and file paths on unexpected errors.

This project addresses these issues by building a structured, validated, and security-hardened backend API with reproducible automated and manual test coverage.

---

## 3. Project Objectives

- Implement secure user registration and login using `bcryptjs` password hashing and HS256 JWTs.
- Enforce role-based authorization (`admin` vs `user`) backed by live MongoDB user lookups.
- Provide full Customer Management CRUD (`Create`, `Read`, `Update`, `Delete`) with ownership tracking (`createdBy`).
- Validate all incoming payloads and route parameters using `express-validator`.
- Centralize error handling to return safe, consistent JSON responses without stack traces.
- Harden the Express server with Helmet, CORS allowlisting, rate limiting, body size limits, environment validation, and database-first startup.
- Verify all functionality and security controls through automated integration tests and Postman collections.

---

## 4. Implemented Features

- **User Authentication:** Public registration (`role` locked to `"user"`) and login with bcrypt password verification and HS256 JWT issuance.
- **Role-Based Authorization:** Protected routes distinguishing `admin` and `user` permissions, reading live roles from MongoDB on every request.
- **Customer CRUD:** Create, list, view by ID, partial update, and delete customer records in MongoDB Atlas.
- **Input Validation:** Strict field, length, email, 10-digit phone, status enum, MongoDB ObjectId, and unknown-field rejection rules.
- **Centralized Error Handling:** Clean JSON responses for `400`, `401`, `403`, `404`, `409`, `413`, `429`, and `500` errors.
- **Backend Security:** Helmet headers, `X-Powered-By` disabled, CORS allowlist, general API rate limiter (`100` req / 15 min), login brute-force limiter (`5` failed attempts / 15 min), `100kb` JSON body limit, startup `.env` validation, and database-first startup.

---

## 5. Technology Stack

| Category | Technology / Package | Purpose |
| --- | --- | --- |
| Runtime | Node.js | JavaScript server runtime & built-in `node:test` runner |
| Web Framework | `express` (`^5.3.0`) | HTTP server, routing, and middleware pipeline |
| Database & ODM | `mongoose` (`^9.13.4`) | MongoDB Atlas connection, schemas, and queries |
| Authentication | `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`) | Password hashing and HS256 JWT signing/verification |
| Validation | `express-validator` (`^7.3.2`) | Request body and URL parameter validation |
| Security | `helmet` (`^9.0.0`), `cors` (`^2.8.6`), `express-rate-limit` (`^8.7.6`) | Security headers, origin allowlisting, and rate limiting |
| Environment | `dotenv` (`^18.0.10`) | Environment variable loading |
| Development | `nodemon` (`^3.1.11`) | Auto-restart during local development |

---

## 6. Backend Architecture

```mermaid
flowchart TD
    A["Incoming HTTP Request"] --> B["Helmet Security Headers & Disable X-Powered-By"]
    B --> C["CORS Origin Allowlist (corsConfig.js)"]
    C --> D{"Route Prefix"}
    D -->|"GET / (Public Root)"| E["Root Health Handler (200)"]
    D -->|"/api/*"| F["General API Rate Limiter (100 req / 15 min)"]
    F --> G["JSON Body Parser (100kb limit)"]
    G --> H{"Endpoint Group"}
    H -->|"POST /api/auth/register (Public)"| I["Auth Validator + validateRequest"]
    H -->|"POST /api/auth/login (Public)"| J["Login Rate Limiter (5 failures / 15 min)"]
    J --> I
    I --> K["Auth Controller (bcrypt / JWT)"]
    H -->|"GET /api/profile (Authenticated)"| L["protect Middleware (JWT + Live MongoDB User)"]
    L --> M["Profile Handler (200)"]
    H -->|"GET /api/admin (Admin Only)"| N["protect -> authorizeRoles('admin')"]
    N --> O["Admin Handler (200)"]
    H -->|"/api/customers/* (Customer CRUD)"| P["protect -> authorizeRoles('admin' or 'admin, user')"]
    P --> Q["Customer Validator + validateRequest"]
    Q --> R["Customer Controller (Mongoose CRUD)"]
    K --> S["MongoDB Atlas"]
    R --> S
    G -.->|"Error / Unmatched Route"| T["notFound (404) & errorHandler"]
```

---

## 7. Complete Project Folder Structure

```text
secure-customer-management/
├── .env.example
├── .gitignore
├── package-lock.json
├── package.json
├── README.md
├── server.js
├── config/
│   ├── corsConfig.js
│   ├── db.js
│   └── envConfig.js
├── controllers/
│   ├── authController.js
│   └── customerController.js
├── middleware/
│   ├── authMiddleware.js
│   ├── errorMiddleware.js
│   ├── rateLimitMiddleware.js
│   ├── roleMiddleware.js
│   └── validationMiddleware.js
├── models/
│   ├── Customer.js
│   └── User.js
├── routes/
│   ├── authRoutes.js
│   ├── customerRoutes.js
│   └── protectedRoutes.js
├── tests/
│   ├── auth.test.js
│   ├── customer.test.js
│   └── security.test.js
└── validators/
    ├── authValidator.js
    └── customerValidator.js
```

---

## 8. Installation and Setup Instructions

1. **Navigate to the project directory:**
   ```bash
   cd ~/Desktop/secure-customer-management
   ```
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Create your local `.env` file** from `.env.example` (do **not** overwrite an existing `.env` file if one is already configured):
   ```bash
   cp -n .env.example .env
   ```
   Update `.env` with your MongoDB Atlas URI and a securely generated random `JWT_SECRET` (minimum 32 bytes).
4. **Verify startup:**
   ```bash
   npm run dev
   ```
   Expected console output:
   ```text
   MongoDB Connected Successfully!
   Server running on port 5001
   ```

---

## 9. Environment Variable Configuration

Create `.env` in the project root using safe placeholders as shown in `.env.example` (never commit `.env` to Git):

```env
PORT=5001
MONGODB_URI=your_mongodb_connection_uri
JWT_SECRET=replace_with_a_secure_random_secret
CORS_ORIGINS=http://localhost:5173,http://localhost:3000
NODE_ENV=development
```

All variables are validated at startup by `config/envConfig.js` before Express initializes:
- `PORT`: integer between `1` and `65535` (defaults to `5001`).
- `MONGODB_URI`: required `mongodb://` or `mongodb+srv://` URI.
- `JWT_SECRET`: required string with a minimum length of `32` UTF-8 bytes.
- `CORS_ORIGINS`: required comma-separated `http://` or `https://` origins without wildcards.
- `NODE_ENV`: `development`, `test`, or `production` (defaults to `development`).

---

## 10. MongoDB Database Schemas and Relationships

### `User` (`models/User.js`)
| Field | Type | Constraints |
| --- | --- | --- |
| `fullName` | `String` | Required, trimmed |
| `email` | `String` | Required, unique, lowercase, trimmed |
| `password` | `String` | Required (stored as `bcryptjs` hash) |
| `role` | `String` | Enum `["admin", "user"]`, default `"user"` |
| `timestamps` | `Date` | Auto-managed `createdAt` and `updatedAt` |

### `Customer` (`models/Customer.js`)
| Field | Type | Constraints |
| --- | --- | --- |
| `fullName` | `String` | Required, trimmed |
| `email` | `String` | Required, unique, lowercase, trimmed |
| `phone` | `String` | Required, trimmed |
| `address` | `String` | Optional, trimmed |
| `status` | `String` | Enum `["active", "inactive"]`, default `"active"` |
| `createdBy` | `ObjectId` | References `User`, required (set from verified `req.user.id`) |
| `timestamps` | `Date` | Auto-managed `createdAt` and `updatedAt` |

**Relationship:** One `User` can create many `Customer` records (`Customer.createdBy` → `User._id`).

---

## 11. API Endpoints

Base URL: `http://localhost:5001`

| # | Method | Endpoint | Purpose | Access Permission |
| --- | --- | --- | --- | --- |
| 1 | `GET` | `/` | API health check | Public |
| 2 | `POST` | `/api/auth/register` | Register a new user (`role: "user"`) | Public |
| 3 | `POST` | `/api/auth/login` | Authenticate user and issue JWT | Public |
| 4 | `GET` | `/api/profile` | Retrieve authenticated user profile | Authenticated (`admin`, `user`) |
| 5 | `GET` | `/api/admin` | Admin-only verification route | `admin` only |
| 6 | `POST` | `/api/customers` | Create a new customer | `admin` only |
| 7 | `GET` | `/api/customers` | Retrieve all customers (newest first) | `admin` & `user` |
| 8 | `GET` | `/api/customers/:id` | Retrieve a single customer by ID | `admin` & `user` |
| 9 | `PUT` | `/api/customers/:id` | Partially update a customer | `admin` only |
| 10 | `DELETE` | `/api/customers/:id` | Permanently delete a customer | `admin` only |

---

## 12. Authentication and JWT Workflow

1. **Registration (`POST /api/auth/register`):** Validates `fullName`, `email`, and strong `password` (8–64 chars, ≤72 UTF-8 bytes, upper/lower/number/special), rejects client-supplied `role`, checks for duplicate email (`409`), hashes password with `bcrypt.hash(password, 10)`, and saves the user with `role: "user"`.
2. **Login (`POST /api/auth/login`):** Protected by `loginLimiter` (5 failed attempts / 15 min). Verifies password with `bcrypt.compare()`, then signs a JWT with `HS256`, `expiresIn: "1h"`, `issuer: "secure-customer-management"`, and `audience: "secure-customer-api"`.
3. **Protected Requests (`middleware/authMiddleware.js`):** Extracts `Authorization: Bearer <token>`, verifies signature, `HS256` algorithm, `exp`, `issuer`, and `audience`, validates `decoded.id`, and queries `User.findById(decoded.id).select("_id role")` so deleted users or demoted admins cannot retain stale privileges.

---

## 13. Admin and User Permission Matrix

| Operation | Endpoint | Without JWT | Normal User (`user`) | Admin (`admin`) |
| --- | --- | --- | --- | --- |
| View Profile | `GET /api/profile` | `401` | `200` | `200` |
| Admin Test Route | `GET /api/admin` | `401` | `403` | `200` |
| Create Customer | `POST /api/customers` | `401` | `403` | `201` |
| Read All Customers | `GET /api/customers` | `401` | `200` | `200` |
| Read Customer by ID | `GET /api/customers/:id` | `401` | `200` | `200` |
| Update Customer | `PUT /api/customers/:id` | `401` | `403` | `200` |
| Delete Customer | `DELETE /api/customers/:id` | `401` | `403` | `200` |

---

## 14. Customer CRUD Operations

- **Create (`POST /api/customers`):** Validates `fullName` (2–100 chars), `email`, `phone` (exactly 10 digits), and optional `address` (≤250 chars); rejects unknown or protected fields (`createdBy`, `status`, `_id`); prevents duplicate emails (`409`).
- **Read All (`GET /api/customers`):** Returns all customer documents sorted by `createdAt: -1` along with `totalCustomers`.
- **Read By ID (`GET /api/customers/:id`):** Validates `id` as a MongoDB ObjectId (`400` if invalid) and returns `404` if not found.
- **Update (`PUT /api/customers/:id`):** Allows partial updates of `fullName`, `email`, `phone`, `address`, and `status` (`"active"` | `"inactive"`) using `{ returnDocument: "after", runValidators: true }`; rejects empty updates and protected fields.
- **Delete (`DELETE /api/customers/:id`):** Permanently removes the customer document by ID (`200` with `deletedCustomerId`, or `404` if not found).

---

## 15. Implemented Security Mechanisms

- **Password Hashing:** `bcryptjs` with cost factor 10; passwords never returned in API responses.
- **Hardened JWTs:** `HS256` algorithm enforcement, 1-hour expiry, `issuer`/`audience` validation, and live MongoDB user/role lookup.
- **Helmet & Header Hardening:** Sets `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `HSTS`, and disables `X-Powered-By`.
- **Strict CORS Policy:** Exact origin allowlist (`CORS_ORIGINS`), blocks unlisted browser origins with `403`, supports Postman/curl without `Origin`, and handles `OPTIONS` preflight (`204`).
- **Rate Limiting:** `100` requests per 15 minutes on `/api` (`generalLimiter`) and `5` failed login attempts per 15 minutes on `/api/auth/login` (`loginLimiter` with `skipSuccessfulRequests: true`).
- **Payload Size Protection:** `express.json({ limit: "100kb" })` returning `413 Payload too large`.
- **Centralized Error Handling:** Safe JSON errors (`400`, `403`, `404`, `409`, `413`, `500`) with zero stack traces or internal path leaks.
- **Environment & Startup Protection:** Startup validation of `.env` variables and `await connectDB()` before `app.listen()`.

---

## 16. Running the Application & Automated Tests

- **Start in production/standard mode:**
  ```bash
  npm start
  ```
- **Start in development mode (with `nodemon`):**
  ```bash
  npm run dev
  ```
- **Run the automated integration test suite (isolated test DB `secure_customer_test_db`):**
  ```bash
  npm test
  ```
- **Check dependency vulnerabilities:**
  ```bash
  npm audit
  ```

---

## 17. Postman Testing Instructions

1. Start the backend locally with `npm run dev` and confirm `MongoDB Connected Successfully!` and `Server running on port 5001`.
2. In Postman, select **Desktop Agent** (so `localhost:5001` is reachable) and choose the **Secure Customer Local** environment.
3. Ensure the local environment defines safe placeholder variables for your local admin account (keep actual credentials local and never share or commit them):
   - `admin_email`: e.g. `admin@example.com`
   - `admin_password`: `replace_with_your_admin_password`
4. Run the **API Tests** collection (18 requests, 22 assertions).
5. Restart the server (`Ctrl + C`, then `npm run dev`) to clear in-memory rate-limit counters.
6. Run the **Lesson 4 — Validation Tests** collection (16 requests, 32 assertions).

---

## 18. Final Testing Results

| Test Suite | Passed | Total | Status |
| --- | --- | --- | --- |
| Automated Authentication & Authorization (`tests/auth.test.js`) | 20 | 20 | Passed |
| Automated Customer CRUD & Edge Cases (`tests/customer.test.js`) | 25 | 25 | Passed |
| Automated Dedicated Security (`tests/security.test.js`) | 20 | 20 | Passed |
| Postman API Tests Collection | 22 | 22 | Passed |
| Postman Validation Tests Collection | 32 | 32 | Passed |
| **Combined Successful Checks** | **119** | **119** | **100% Passed** |

- **Combined breakdown:** `119` successful checks consist of `65` automated integration tests (`npm test`) and `54` Postman assertions, which include overlapping coverage across authentication, validation, and CRUD flows.
- **`npm audit`:** `0` reported vulnerabilities (note: zero reported `npm audit` vulnerabilities does not guarantee complete application security).

---

## 19. Current Limitations and Future Enhancements

- **In-memory rate limiting:** Counters reset on server restart and apply per server instance; a distributed store such as Redis would be needed for multi-instance production deployments.
- **Customer read scope:** Normal authenticated users can currently read all customers; production privacy rules may require scoping reads to `createdBy` or assigned records.
- **No pagination or search filtering:** `GET /api/customers` returns all records at once; pagination (`page`, `limit`) and query filters should be added for larger datasets.
- **No dedicated registration rate limiter:** `POST /api/auth/register` uses only the general API rate limiter.
- **Hard delete & token lifecycle:** Customers are permanently deleted (soft delete could be added), and tokens rely on 1-hour expiry rather than refresh tokens or explicit revocation lists.

---

## 20. Conclusion

The **Secure Customer Management System** demonstrates how to build a structured, security-conscious Node.js and Express backend from scratch. Authentication and role-based authorization protect all `/api/profile`, `/api/admin`, and `/api/customers` endpoints, while `GET /`, `POST /api/auth/register`, and `POST /api/auth/login` remain intentionally public with input validation and rate limiting. All 119 automated and Postman verification checks pass with zero reported dependency vulnerabilities.

---

## 21. Author Details

- **Name:** Majji Jaswanth
- **Registration Number:** 252U1R5093
- **Class and Section:** 313 AI/DE-2B
- **Course:** B.Tech CSE — AI & Data Engineering

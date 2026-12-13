const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const crypto = require("node:crypto");
const path = require("node:path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

dotenv.config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });

const PROJECT_ROOT = path.resolve(__dirname, "..");

const buildTestMongoUri = () => {
    const baseUri = process.env.MONGODB_URI;
    if (!baseUri) {
        throw new Error("MONGODB_URI is required to derive an isolated test database URI");
    }
    const parsed = new URL(baseUri);
    parsed.pathname = "/secure_customer_test_db";
    return parsed.toString();
};

const getAvailablePort = () =>
    new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on("error", reject);
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
    });

const waitForServer = async (baseUrl, proc, timeoutMs = 15000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (proc.exitCode !== null) {
            throw new Error(`Test server exited early with code ${proc.exitCode}`);
        }
        try {
            const res = await fetch(`${baseUrl}/`);
            if (res.status === 200) {
                return;
            }
        } catch {
            // Retry until listening
        }
        await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("Timed out waiting for test server");
};

const stopProcess = async (proc) => {
    if (!proc || proc.exitCode !== null) {
        return;
    }
    proc.kill("SIGTERM");
    await new Promise((resolve) => {
        const timer = setTimeout(() => {
            if (proc.exitCode === null) {
                proc.kill("SIGKILL");
            }
            resolve();
        }, 3000);
        proc.once("exit", () => {
            clearTimeout(timer);
            resolve();
        });
    });
};

const runStartupProcess = (envOverrides, timeoutMs = 20000) =>
    new Promise((resolve, reject) => {
        const proc = spawn("node", ["server.js"], {
            cwd: PROJECT_ROOT,
            env: {
                ...process.env,
                ...envOverrides
            },
            stdio: ["ignore", "pipe", "pipe"]
        });

        let stdout = "";
        let stderr = "";
        proc.stdout.on("data", (chunk) => {
            stdout += chunk.toString();
        });
        proc.stderr.on("data", (chunk) => {
            stderr += chunk.toString();
        });

        const timer = setTimeout(async () => {
            await stopProcess(proc);
            reject(new Error(`Startup process timed out after ${timeoutMs}ms`));
        }, timeoutMs);

        proc.once("exit", (code) => {
            clearTimeout(timer);
            resolve({ code, stdout, stderr });
        });
    });

describe("Dedicated Security Integration Tests", () => {
    let baseUrl;
    let mainProc;
    let mainStdout = "";
    let testMongoUri;
    let testJwtSecret;

    const spawnedProcs = [];
    const createdUserIds = [];
    const runId = `${Date.now()}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;

    const startIsolatedServer = async () => {
        const port = await getAvailablePort();
        const url = `http://127.0.0.1:${port}`;
        const proc = spawn("node", ["server.js"], {
            cwd: PROJECT_ROOT,
            env: {
                ...process.env,
                PORT: String(port),
                MONGODB_URI: testMongoUri,
                JWT_SECRET: testJwtSecret,
                CORS_ORIGINS: "http://localhost:5173,http://localhost:3000",
                NODE_ENV: "test"
            },
            stdio: ["ignore", "pipe", "pipe"]
        });
        spawnedProcs.push(proc);
        let stdout = "";
        proc.stdout.on("data", (chunk) => {
            stdout += chunk.toString();
        });
        await waitForServer(url, proc);
        return { proc, url, getStdout: () => stdout };
    };

    before(async () => {
        testMongoUri = buildTestMongoUri();
        testJwtSecret = crypto.randomBytes(64).toString("hex");
        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });

        const started = await startIsolatedServer();
        mainProc = started.proc;
        baseUrl = started.url;
        mainStdout = started.getStdout();
        mainProc.stdout.on("data", (chunk) => {
            mainStdout += chunk.toString();
        });
    });

    after(async () => {
        try {
            if (mongoose.connection.readyState === 1 && createdUserIds.length > 0) {
                await User.deleteMany({ _id: { $in: createdUserIds } });
            }
        } finally {
            if (mongoose.connection.readyState !== 0) {
                await mongoose.disconnect();
            }
            await Promise.all(spawnedProcs.map((p) => stopProcess(p)));
        }
    });

    // --- Helmet security headers (4) ---

    it("1. Helmet sets Content-Security-Policy header", async () => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.status, 200);
        assert.ok(res.headers.get("content-security-policy"));
    });

    it("2. Helmet sets X-Frame-Options to SAMEORIGIN", async () => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
    });

    it("3. Helmet sets X-Content-Type-Options to nosniff", async () => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    });

    it("4. X-Powered-By header is absent", async () => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.headers.get("x-powered-by"), null);
    });

    // --- CORS security (5) ---

    it("5. CORS allows http://localhost:5173 origin", async () => {
        const res = await fetch(`${baseUrl}/`, {
            headers: { Origin: "http://localhost:5173" }
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
    });

    it("6. CORS allows http://localhost:3000 origin", async () => {
        const res = await fetch(`${baseUrl}/`, {
            headers: { Origin: "http://localhost:3000" }
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3000");
    });

    it("7. CORS rejects untrusted origin with 403", async () => {
        const res = await fetch(`${baseUrl}/`, {
            headers: { Origin: "https://untrusted.example" }
        });
        const body = await res.json();
        assert.equal(res.status, 403);
        assert.equal(body.message, "Invalid request");
    });

    it("8. Requests without an Origin header are allowed", async () => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), null);
    });

    it("9. Valid OPTIONS preflight returns 204 with expected headers", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "OPTIONS",
            headers: {
                Origin: "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type, Authorization"
            }
        });
        assert.equal(res.status, 204);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
        assert.ok(res.headers.get("access-control-allow-methods")?.includes("POST"));
        assert.ok(res.headers.get("access-control-allow-headers")?.includes("Authorization"));
    });

    // --- Request body and error handling (3) ---

    it("10. Oversized JSON request (>100kb) returns 413", async () => {
        const oversizedBody = JSON.stringify({ data: "a".repeat(120 * 1024) });
        const res = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: oversizedBody
        });
        const body = await res.json();
        assert.equal(res.status, 413);
        assert.equal(body.message, "Payload too large");
    });

    it("11. Malformed JSON request returns 400", async () => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{malformed json"
        });
        const body = await res.json();
        assert.equal(res.status, 400);
        assert.equal(body.message, "Invalid JSON format");
    });

    it("12. Unknown route returns 404 with safe JSON response", async () => {
        const res = await fetch(`${baseUrl}/api/non-existent-route-${runId}`);
        const body = await res.json();
        assert.equal(res.status, 404);
        assert.equal(body.message, "Route not found");
        assert.equal("stack" in body, false);
    });

    // --- Rate limiting (3) ---

    it("13. General API limiter rejects request 101 with 429", async () => {
        const { proc, url } = await startIsolatedServer();
        try {
            for (let i = 1; i <= 100; i++) {
                const res = await fetch(`${url}/api/profile`);
                assert.equal(res.status, 401);
            }
            const blocked = await fetch(`${url}/api/profile`);
            const body = await blocked.json();
            assert.equal(blocked.status, 429);
            assert.equal(body.message, "Too many requests. Please try again later.");
            assert.ok(blocked.headers.get("retry-after"));
        } finally {
            await stopProcess(proc);
        }
    });

    it("14. Successful logins do not consume the login failure quota", async () => {
        const { proc, url } = await startIsolatedServer();
        const email = `sec-login-${runId}@example.com`;
        const password = "TempUser@1234";
        const hashedPassword = await bcrypt.hash(password, 10);
        const userDoc = await User.create({
            fullName: "Security Test User",
            email,
            password: hashedPassword,
            role: "user"
        });
        createdUserIds.push(userDoc._id.toString());

        try {
            for (let i = 1; i <= 6; i++) {
                const res = await fetch(`${url}/api/auth/login`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email, password })
                });
                assert.equal(res.status, 200);
            }
            // Still has full 5-failure quota available after 6 successful logins
            const firstFail = await fetch(`${url}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password: "WrongPassword@1" })
            });
            assert.equal(firstFail.status, 401);
        } finally {
            await stopProcess(proc);
        }
    });

    it("15. Login limiter rejects the sixth failed login with 429", async () => {
        const { proc, url } = await startIsolatedServer();
        try {
            for (let i = 1; i <= 5; i++) {
                const res = await fetch(`${url}/api/auth/login`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        email: `fictional-${runId}@example.com`,
                        password: "WrongPassword@123"
                    })
                });
                assert.equal(res.status, 401);
            }
            const blocked = await fetch(`${url}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: `fictional-${runId}@example.com`,
                    password: "WrongPassword@123"
                })
            });
            const body = await blocked.json();
            assert.equal(blocked.status, 429);
            assert.equal(body.message, "Too many login attempts. Please try again after 15 minutes.");
            assert.ok(blocked.headers.get("retry-after"));
        } finally {
            await stopProcess(proc);
        }
    });

    // --- Environment protection (3) ---

    it("16. Missing JWT_SECRET prevents startup", async () => {
        const port = await getAvailablePort();
        const result = await runStartupProcess({
            PORT: String(port),
            MONGODB_URI: testMongoUri,
            JWT_SECRET: "",
            CORS_ORIGINS: "http://localhost:5173",
            NODE_ENV: "test"
        });
        assert.equal(result.code, 1);
        assert.match(result.stderr, /JWT_SECRET/);
    });

    it("17. Missing MONGODB_URI prevents startup", async () => {
        const port = await getAvailablePort();
        const result = await runStartupProcess({
            PORT: String(port),
            MONGODB_URI: "",
            JWT_SECRET: testJwtSecret,
            CORS_ORIGINS: "http://localhost:5173",
            NODE_ENV: "test"
        });
        assert.equal(result.code, 1);
        assert.match(result.stderr, /MONGODB_URI/);
    });

    it("18. Weak JWT_SECRET (<32 bytes) prevents startup", async () => {
        const port = await getAvailablePort();
        const result = await runStartupProcess({
            PORT: String(port),
            MONGODB_URI: testMongoUri,
            JWT_SECRET: "weak_secret",
            CORS_ORIGINS: "http://localhost:5173",
            NODE_ENV: "test"
        });
        assert.equal(result.code, 1);
        assert.match(result.stderr, /JWT_SECRET/);
    });

    // --- Database startup (2) ---

    it("19. Successful database connection occurs before HTTP server startup", () => {
        const dbIndex = mainStdout.indexOf("MongoDB Connected Successfully!");
        const serverIndex = mainStdout.indexOf("Server running on port");
        assert.ok(dbIndex !== -1, "Expected MongoDB connection log");
        assert.ok(serverIndex !== -1, "Expected server listening log");
        assert.ok(dbIndex < serverIndex, "Expected MongoDB connection log before server listening log");
    });

    it("20. Failed database connection prevents HTTP server startup and exits with code 1", async () => {
        const port = await getAvailablePort();
        const result = await runStartupProcess({
            PORT: String(port),
            MONGODB_URI: "mongodb://127.0.0.1:27999/test_db",
            JWT_SECRET: testJwtSecret,
            CORS_ORIGINS: "http://localhost:5173",
            NODE_ENV: "test"
        });
        assert.equal(result.code, 1);
        assert.equal(result.stdout.includes("Server running on port"), false);
        assert.match(result.stderr, /MongoDB connection failed\. Server startup aborted\./);
    });
});

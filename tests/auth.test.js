const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const crypto = require("node:crypto");
const path = require("node:path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

dotenv.config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });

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

describe("Authentication & Authorization Integration Tests", () => {
    let baseUrl;
    let serverProc;
    let testJwtSecret;
    let testMongoUri;
    const createdUserIds = [];

    const runId = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const userEmail = `user-${runId}@example.com`;
    const userPassword = "TestUser@1234";
    const adminEmail = `admin-${runId}@example.com`;
    const adminPassword = "TestAdmin@1234";
    const disposableEmail = `disposable-${runId}@example.com`;
    const disposablePassword = "TempUser@1234";

    let userToken;
    let adminToken;
    let disposableUserId;
    let disposableToken;

    before(async () => {
        testMongoUri = buildTestMongoUri();
        testJwtSecret = crypto.randomBytes(64).toString("hex");
        const port = await getAvailablePort();
        baseUrl = `http://127.0.0.1:${port}`;

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });

        serverProc = spawn("node", ["server.js"], {
            cwd: path.resolve(__dirname, ".."),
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

        await waitForServer(baseUrl, serverProc);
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
            if (serverProc && serverProc.exitCode === null) {
                serverProc.kill("SIGTERM");
                await new Promise((resolve) => {
                    const timer = setTimeout(() => {
                        if (serverProc.exitCode === null) {
                            serverProc.kill("SIGKILL");
                        }
                        resolve();
                    }, 3000);
                    serverProc.once("exit", () => {
                        clearTimeout(timer);
                        resolve();
                    });
                });
            }
        }
    });

    it("1. Successful registration returns 201 and creates user", async () => {
        const res = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Test Standard User",
                email: userEmail,
                password: userPassword
            })
        });
        const body = await res.json();

        assert.equal(res.status, 201);
        assert.equal(body.message, "User registered successfully");
        assert.ok(body.user.id);
        createdUserIds.push(body.user.id);
    });

    it("2. Duplicate registration is rejected with 409", async () => {
        const res = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Duplicate User",
                email: userEmail,
                password: userPassword
            })
        });
        const body = await res.json();

        assert.equal(res.status, 409);
        assert.equal(body.message, "Email is already registered");
    });

    it("3. Password is stored as a bcrypt hash in MongoDB", async () => {
        const dbUser = await User.findOne({ email: userEmail });
        assert.ok(dbUser);
        assert.notEqual(dbUser.password, userPassword);
        assert.match(dbUser.password, /^\$2[aby]\$/);
        const matches = await bcrypt.compare(userPassword, dbUser.password);
        assert.equal(matches, true);
    });

    it("4. Default registered user role is 'user'", async () => {
        const dbUser = await User.findOne({ email: userEmail });
        assert.equal(dbUser.role, "user");
    });

    it("5. Admin role injection during registration is rejected with 400", async () => {
        const res = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "Injected Admin",
                email: `injected-${runId}@example.com`,
                password: userPassword,
                role: "admin"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
        const dbUser = await User.findOne({ email: `injected-${runId}@example.com` });
        assert.equal(dbUser, null);
    });

    it("6. Successful login returns 200 and a JWT token", async () => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: userEmail,
                password: userPassword
            })
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Login successful");
        assert.equal(typeof body.token, "string");
        assert.equal(body.token.split(".").length, 3);
        userToken = body.token;
    });

    it("7. Login with incorrect password returns 401", async () => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: userEmail,
                password: "WrongPassword@999"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid email or password");
    });

    it("8. Login with unregistered email returns 401", async () => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: `nonexistent-${runId}@example.com`,
                password: userPassword
            })
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid email or password");
    });

    it("9. Missing JWT on protected route returns 401", async () => {
        const res = await fetch(`${baseUrl}/api/profile`);
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Access denied. No token provided.");
    });

    it("10. Tampered JWT returns 401", async () => {
        const parts = userToken.split(".");
        const tampered = `${parts[0]}.${parts[1]}.tamperedSignature123`;
        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${tampered}` }
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid or expired token");
    });

    it("11. Expired JWT returns 401", async () => {
        const dbUser = await User.findOne({ email: userEmail });
        const expired = jwt.sign(
            { id: dbUser._id.toString(), role: "user" },
            testJwtSecret,
            {
                algorithm: "HS256",
                expiresIn: -10,
                issuer: "secure-customer-management",
                audience: "secure-customer-api"
            }
        );
        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${expired}` }
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid or expired token");
    });

    it("12. JWT with incorrect issuer returns 401", async () => {
        const dbUser = await User.findOne({ email: userEmail });
        const badIssuer = jwt.sign(
            { id: dbUser._id.toString(), role: "user" },
            testJwtSecret,
            {
                algorithm: "HS256",
                expiresIn: "1h",
                issuer: "untrusted-issuer",
                audience: "secure-customer-api"
            }
        );
        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${badIssuer}` }
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid or expired token");
    });

    it("13. JWT with incorrect audience returns 401", async () => {
        const dbUser = await User.findOne({ email: userEmail });
        const badAudience = jwt.sign(
            { id: dbUser._id.toString(), role: "user" },
            testJwtSecret,
            {
                algorithm: "HS256",
                expiresIn: "1h",
                issuer: "secure-customer-management",
                audience: "wrong-audience"
            }
        );
        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${badAudience}` }
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid or expired token");
    });

    it("14. Valid JWT grants access to /api/profile with 200", async () => {
        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${userToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Access granted! You are authenticated.");
        assert.equal(body.user.role, "user");
    });

    it("15. Normal user accessing /api/admin is denied with 403", async () => {
        const res = await fetch(`${baseUrl}/api/admin`, {
            headers: { Authorization: `Bearer ${userToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.message, "Access denied. You do not have permission.");
    });

    it("16. Admin accessing /api/admin succeeds with 200", async () => {
        const hashedPassword = await bcrypt.hash(adminPassword, 10);
        const adminDoc = await User.create({
            fullName: "Test Admin",
            email: adminEmail,
            password: hashedPassword,
            role: "admin"
        });
        createdUserIds.push(adminDoc._id.toString());

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: adminEmail, password: adminPassword })
        });
        const loginBody = await loginRes.json();
        assert.equal(loginRes.status, 200);
        adminToken = loginBody.token;

        const res = await fetch(`${baseUrl}/api/admin`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Welcome Admin! Access granted.");
        assert.equal(body.user.role, "admin");
    });

    it("17. Previously issued Admin token returns 403 after demoting account to user", async () => {
        const hashedPassword = await bcrypt.hash(disposablePassword, 10);
        const tempAdmin = await User.create({
            fullName: "Disposable Admin",
            email: disposableEmail,
            password: hashedPassword,
            role: "admin"
        });
        disposableUserId = tempAdmin._id.toString();
        createdUserIds.push(disposableUserId);

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: disposableEmail, password: disposablePassword })
        });
        const loginBody = await loginRes.json();
        assert.equal(loginRes.status, 200);
        disposableToken = loginBody.token;

        // Demote in MongoDB
        await User.findByIdAndUpdate(disposableUserId, { role: "user" });

        const res = await fetch(`${baseUrl}/api/admin`, {
            headers: { Authorization: `Bearer ${disposableToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.message, "Access denied. You do not have permission.");
    });

    it("18. JWT belonging to a deleted user returns 401", async () => {
        await User.findByIdAndDelete(disposableUserId);

        const res = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${disposableToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Invalid or expired token");
    });

    it("19. Customer endpoint access without JWT returns 401", async () => {
        const res = await fetch(`${baseUrl}/api/customers`);
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Access denied. No token provided.");
    });

    it("20. Passwords are excluded from registration, login, profile, and admin API responses", async () => {
        const checkEmail = `nopass-${runId}@example.com`;
        const regRes = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "No Password Leak",
                email: checkEmail,
                password: userPassword
            })
        });
        const regBody = await regRes.json();
        assert.equal(regRes.status, 201);
        createdUserIds.push(regBody.user.id);
        assert.equal("password" in regBody.user, false);

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: checkEmail, password: userPassword })
        });
        const loginBody = await loginRes.json();
        assert.equal(loginRes.status, 200);
        assert.equal("password" in loginBody.user, false);

        const profileRes = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${loginBody.token}` }
        });
        const profileBody = await profileRes.json();
        assert.equal(profileRes.status, 200);
        assert.equal("password" in profileBody.user, false);

        const adminRes = await fetch(`${baseUrl}/api/admin`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const adminBody = await adminRes.json();
        assert.equal(adminRes.status, 200);
        assert.equal("password" in adminBody.user, false);
    });
});

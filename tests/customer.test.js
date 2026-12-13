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
const Customer = require("../models/Customer");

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

describe("Customer CRUD & Edge-Case Integration Tests", () => {
    let baseUrl;
    let serverProc;
    let testJwtSecret;
    let testMongoUri;

    const createdUserIds = [];
    const createdCustomerIds = [];

    const runId = `${Date.now()}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
    const adminEmail = `cust-admin-${runId}@example.com`;
    const userEmail = `cust-user-${runId}@example.com`;
    const testPassword = "TempUser@1234";

    const primaryCustomerEmail = `cust-primary-${runId}@example.com`;
    const secondaryCustomerEmail = `cust-secondary-${runId}@example.com`;
    const updatedCustomerEmail = `cust-updated-${runId}@example.com`;
    const nonExistentId = new mongoose.Types.ObjectId().toString();

    let adminToken;
    let userToken;
    let adminUserId;
    let primaryCustomerId;
    let secondaryCustomerId;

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

        const hashedPassword = await bcrypt.hash(testPassword, 10);
        const adminDoc = await User.create({
            fullName: "Customer Suite Admin",
            email: adminEmail,
            password: hashedPassword,
            role: "admin"
        });
        adminUserId = adminDoc._id.toString();
        createdUserIds.push(adminUserId);

        const userDoc = await User.create({
            fullName: "Customer Suite User",
            email: userEmail,
            password: hashedPassword,
            role: "user"
        });
        createdUserIds.push(userDoc._id.toString());

        const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: adminEmail, password: testPassword })
        });
        adminToken = (await adminLogin.json()).token;

        const userLogin = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: userEmail, password: testPassword })
        });
        userToken = (await userLogin.json()).token;
    });

    after(async () => {
        try {
            if (mongoose.connection.readyState === 1) {
                if (createdCustomerIds.length > 0) {
                    await Customer.deleteMany({ _id: { $in: createdCustomerIds } });
                }
                if (createdUserIds.length > 0) {
                    await User.deleteMany({ _id: { $in: createdUserIds } });
                }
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

    // --- Customer creation (5) ---

    it("1. Admin successfully creates a customer (201)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Primary Test Customer",
                email: primaryCustomerEmail,
                phone: "9000000001",
                address: "Hyderabad, Telangana"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 201);
        assert.equal(body.message, "Customer created successfully");
        assert.equal(body.customer.email, primaryCustomerEmail);
        assert.equal(body.customer.createdBy, adminUserId);
        primaryCustomerId = body.customer._id;
        createdCustomerIds.push(primaryCustomerId);
    });

    it("2. Duplicate customer email is rejected (409)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Duplicate Email Customer",
                email: primaryCustomerEmail,
                phone: "9000000002"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 409);
        assert.equal(body.message, "Customer already exists");
    });

    it("3. Invalid customer phone is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Bad Phone Customer",
                email: `badphone-${runId}@example.com`,
                phone: "12345"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("4. Missing required customer fields are rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Incomplete Customer"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("5. Client-supplied createdBy is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Spoofed Creator",
                email: `spoof-${runId}@example.com`,
                phone: "9000000003",
                createdBy: adminUserId
            })
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    // --- Customer retrieval (5) ---

    it("6. Admin retrieves customer list (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Customers retrieved successfully");
        assert.ok(Array.isArray(body.customers));
        assert.ok(body.customers.some((c) => c._id === primaryCustomerId));
    });

    it("7. Normal user retrieves customer list (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            headers: { Authorization: `Bearer ${userToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Customers retrieved successfully");
        assert.ok(body.customers.some((c) => c._id === primaryCustomerId));
    });

    it("8. Retrieve existing customer by ID (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            headers: { Authorization: `Bearer ${userToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Customer retrieved successfully");
        assert.equal(body.customer._id, primaryCustomerId);
    });

    it("9. Invalid MongoDB ObjectId is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/invalid-object-id`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("10. Non-existent customer ID returns 404", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${nonExistentId}`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.equal(body.message, "Customer not found");
    });

    // --- Customer updates (6) ---

    it("11. Admin successfully updates customer details (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Updated Primary Customer",
                email: updatedCustomerEmail,
                phone: "9111111111",
                address: "Updated Address"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Customer updated successfully");
        assert.equal(body.customer.fullName, "Updated Primary Customer");
        assert.equal(body.customer.email, updatedCustomerEmail);
        assert.equal(body.customer.phone, "9111111111");
    });

    it("12. Admin successfully updates customer status (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({ status: "inactive" })
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.customer.status, "inactive");
    });

    it("13. Invalid status is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({ status: "archived" })
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("14. Empty update is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({})
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("15. Duplicate email update is rejected (409)", async () => {
        const secondRes = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({
                fullName: "Secondary Test Customer",
                email: secondaryCustomerEmail,
                phone: "9222222222"
            })
        });
        const secondBody = await secondRes.json();
        assert.equal(secondRes.status, 201);
        secondaryCustomerId = secondBody.customer._id;
        createdCustomerIds.push(secondaryCustomerId);

        const dupRes = await fetch(`${baseUrl}/api/customers/${secondaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({ email: updatedCustomerEmail })
        });
        const dupBody = await dupRes.json();

        assert.equal(dupRes.status, 409);
        assert.equal(dupBody.message, "Customer email already exists");
    });

    it("16. Updating a non-existent customer returns 404", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${nonExistentId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({ fullName: "Ghost Customer" })
        });
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.equal(body.message, "Customer not found");
    });

    // --- Customer deletion (4) ---

    it("17. Admin successfully deletes a customer (200)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${secondaryCustomerId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.message, "Customer deleted successfully");
        assert.equal(body.deletedCustomerId, secondaryCustomerId);
    });

    it("18. Deleted customer cannot be retrieved (404)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${secondaryCustomerId}`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.equal(body.message, "Customer not found");
    });

    it("19. Invalid deletion ID is rejected (400)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/not-a-valid-id`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.message, "Validation failed");
    });

    it("20. Deleting a non-existent customer returns 404", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${nonExistentId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.equal(body.message, "Customer not found");
    });

    // --- Authorization and data integrity (5) ---

    it("21. Normal user cannot create customers (403)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${userToken}`
            },
            body: JSON.stringify({
                fullName: "Forbidden Customer",
                email: `forbidden-${runId}@example.com`,
                phone: "9333333333"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.message, "Access denied. You do not have permission.");
    });

    it("22. Normal user cannot update customers (403)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${userToken}`
            },
            body: JSON.stringify({ fullName: "Unauthorized Edit" })
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.message, "Access denied. You do not have permission.");
    });

    it("23. Normal user cannot delete customers (403)", async () => {
        const res = await fetch(`${baseUrl}/api/customers/${primaryCustomerId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${userToken}` }
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.message, "Access denied. You do not have permission.");
    });

    it("24. Unauthenticated customer access is rejected (401)", async () => {
        const res = await fetch(`${baseUrl}/api/customers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fullName: "No Auth Customer",
                email: `noauth-${runId}@example.com`,
                phone: "9444444444"
            })
        });
        const body = await res.json();

        assert.equal(res.status, 401);
        assert.equal(body.message, "Access denied. No token provided.");
    });

    it("25. Failed or unauthorized writes do not modify database records", async () => {
        const forbiddenCreated = await Customer.findOne({ email: `forbidden-${runId}@example.com` });
        assert.equal(forbiddenCreated, null);

        const spoofCreated = await Customer.findOne({ email: `spoof-${runId}@example.com` });
        assert.equal(spoofCreated, null);

        const noAuthCreated = await Customer.findOne({ email: `noauth-${runId}@example.com` });
        assert.equal(noAuthCreated, null);

        const primaryInDb = await Customer.findById(primaryCustomerId);
        assert.ok(primaryInDb);
        assert.equal(primaryInDb.fullName, "Updated Primary Customer");
        assert.equal(primaryInDb.email, updatedCustomerEmail);
        assert.equal(primaryInDb.status, "inactive");
    });
});

const express = require("express");
const dotenv = require("dotenv");
const validateEnv = require("./config/envConfig");

dotenv.config();
validateEnv();

const cors = require("cors");
const helmet = require("helmet");
const corsOptions = require("./config/corsConfig");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const protectedRoutes = require("./routes/protectedRoutes");
const customerRoutes = require("./routes/customerRoutes");
const { notFound, errorHandler } = require("./middleware/errorMiddleware");
const { generalLimiter } = require("./middleware/rateLimitMiddleware");

const app = express();
app.disable("x-powered-by");

app.use(helmet());
app.use(cors(corsOptions));
app.use("/api", generalLimiter);
app.use(express.json({ limit: "100kb" }));

// Authentication routes
app.use("/api/auth", authRoutes);

// Protected routes
app.use("/api", protectedRoutes);

// Customer routes
app.use("/api/customers", customerRoutes);

// Test route
app.get("/", (req, res) => {
    res.send("Secure Customer Management System API is running!");
});

// 404 and centralized error handling
app.use(notFound);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5001;

const startServer = async () => {
    try {
        await connectDB();
    } catch {
        console.error("MongoDB connection failed. Server startup aborted.");
        process.exit(1);
    }

    const server = app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });

    server.on("error", (err) => {
        if (err && err.code === "EADDRINUSE") {
            console.error(`Port ${PORT} is already in use. Server startup aborted.`);
        } else {
            console.error("HTTP server error. Server startup aborted.");
        }
        process.exit(1);
    });
};

startServer();
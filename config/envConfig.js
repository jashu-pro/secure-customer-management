const VALID_NODE_ENVS = ["development", "test", "production"];

const failConfig = (varName) => {
    console.error(`Environment configuration error: missing or invalid ${varName}`);
    process.exit(1);
};

const validateEnv = () => {
    // PORT: integer 1..65535, default 5001 if absent
    const rawPort = process.env.PORT;
    if (rawPort !== undefined && rawPort !== "") {
        const port = Number(rawPort);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            failConfig("PORT");
        }
    } else {
        process.env.PORT = "5001";
    }

    // MONGODB_URI: required, non-empty, valid mongodb:// or mongodb+srv:// URI
    const mongoUri = process.env.MONGODB_URI;
    if (typeof mongoUri !== "string" || !mongoUri.trim()) {
        failConfig("MONGODB_URI");
    }
    const trimmedMongoUri = mongoUri.trim();
    if (!trimmedMongoUri.startsWith("mongodb://") && !trimmedMongoUri.startsWith("mongodb+srv://")) {
        failConfig("MONGODB_URI");
    }
    try {
        new URL(trimmedMongoUri);
    } catch {
        failConfig("MONGODB_URI");
    }

    // JWT_SECRET: required, minimum length 32 bytes
    const jwtSecret = process.env.JWT_SECRET;
    if (typeof jwtSecret !== "string" || Buffer.byteLength(jwtSecret, "utf8") < 32) {
        failConfig("JWT_SECRET");
    }

    // CORS_ORIGINS: required, comma-separated HTTP/HTTPS origins without wildcards
    const rawOrigins = process.env.CORS_ORIGINS;
    if (typeof rawOrigins !== "string" || !rawOrigins.trim()) {
        failConfig("CORS_ORIGINS");
    }
    const origins = rawOrigins
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    if (origins.length === 0) {
        failConfig("CORS_ORIGINS");
    }
    for (const origin of origins) {
        if (origin.includes("*")) {
            failConfig("CORS_ORIGINS");
        }
        try {
            const parsed = new URL(origin);
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
                failConfig("CORS_ORIGINS");
            }
        } catch {
            failConfig("CORS_ORIGINS");
        }
    }

    // NODE_ENV: development, test or production; default development
    const nodeEnv = process.env.NODE_ENV;
    if (nodeEnv === undefined || nodeEnv === "") {
        process.env.NODE_ENV = "development";
    } else if (!VALID_NODE_ENVS.includes(nodeEnv)) {
        failConfig("NODE_ENV");
    }
};

module.exports = validateEnv;

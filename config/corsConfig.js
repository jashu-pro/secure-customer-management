const getAllowedOrigins = () => {
    const raw = process.env.CORS_ORIGINS || "";
    return raw
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
};

const corsOptions = {
    origin: (origin, callback) => {
        // Allow non-browser requests (Postman Desktop, curl) without an Origin header
        if (!origin) {
            return callback(null, true);
        }

        const allowedOrigins = getAllowedOrigins();
        if (allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        const error = new Error("CORS policy: Origin not allowed");
        error.status = 403;
        return callback(error);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
    optionsSuccessStatus: 204
};

module.exports = corsOptions;

const notFound = (req, res) => {
    return res.status(404).json({
        message: "Route not found"
    });
};

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Malformed JSON payload from express.json()
    if (err.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400 && "body" in err)) {
        return res.status(400).json({
            message: "Invalid JSON format"
        });
    }

    // Oversized request payload
    if (err.type === "entity.too.large" || err.status === 413 || err.statusCode === 413) {
        return res.status(413).json({
            message: "Payload too large"
        });
    }

    // Mongoose validation error
    if (err.name === "ValidationError") {
        return res.status(400).json({
            message: "Validation failed"
        });
    }

    // Mongoose invalid ObjectId / cast error
    if (err.name === "CastError") {
        return res.status(400).json({
            message: "Invalid ID format"
        });
    }

    // MongoDB duplicate key error
    if (err.code === 11000) {
        return res.status(409).json({
            message: "Record already exists"
        });
    }

    // Other recognized 4xx request errors (safe generic message only)
    const status = err.statusCode || err.status;
    if (typeof status === "number" && status >= 400 && status < 500) {
        return res.status(status).json({
            message: "Invalid request"
        });
    }

    // Log only error name without stack traces, paths, bodies, or credentials
    console.error("Unhandled Server Error:", err && err.name ? err.name : "UnknownError");

    return res.status(500).json({
        message: "Internal server error"
    });
};

module.exports = {
    notFound,
    errorHandler
};

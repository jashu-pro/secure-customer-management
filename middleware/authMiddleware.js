const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");

const protect = async (req, res, next) => {
    // Get token from request header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Access denied. No token provided."
        });
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
        return res.status(401).json({
            message: "Access denied. No token provided."
        });
    }

    if (!process.env.JWT_SECRET) {
        return next(new Error("Authentication configuration error"));
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"],
            issuer: "secure-customer-management",
            audience: "secure-customer-api"
        });
    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }

    // Require a valid expiration claim and valid user ID
    if (
        !decoded ||
        typeof decoded !== "object" ||
        typeof decoded.exp !== "number" ||
        typeof decoded.id !== "string" ||
        !mongoose.Types.ObjectId.isValid(decoded.id)
    ) {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }

    try {
        // Retrieve current user and role from MongoDB without password
        const user = await User.findById(decoded.id).select("_id role");

        if (!user) {
            return res.status(401).json({
                message: "Invalid or expired token"
            });
        }

        req.user = {
            id: user._id.toString(),
            role: user.role
        };

        return next();
    } catch (error) {
        // Delegate database errors to centralized error handler
        return next(error);
    }
};

module.exports = protect;

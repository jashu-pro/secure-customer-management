const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

// Protected profile route
router.get("/profile", protect, (req, res) => {
    res.status(200).json({
        message: "Access granted! You are authenticated.",
        user: req.user
    });
});

// Admin-only protected route
router.get("/admin", protect, authorizeRoles("admin"), (req, res) => {
    res.status(200).json({
        message: "Welcome Admin! Access granted.",
        user: req.user
    });
});

module.exports = router;

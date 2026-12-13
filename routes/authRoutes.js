const express = require("express");
const router = express.Router();

const {
    registerUser,
    loginUser
} = require("../controllers/authController");

const validateRequest = require("../middleware/validationMiddleware");
const { loginLimiter } = require("../middleware/rateLimitMiddleware");
const {
    registerValidation,
    loginValidation
} = require("../validators/authValidator");

// Registration
router.post("/register", registerValidation, validateRequest, registerUser);

// Login
router.post("/login", loginLimiter, loginValidation, validateRequest, loginUser);

module.exports = router;

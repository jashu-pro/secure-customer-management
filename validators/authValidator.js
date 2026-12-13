const { body } = require("express-validator");

const registerValidation = [
    body("fullName")
        .isString()
        .withMessage("Full name must be a string")
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage("Full name must be between 2 and 100 characters"),

    body("email")
        .isString()
        .withMessage("Email must be a string")
        .trim()
        .toLowerCase()
        .isEmail()
        .withMessage("Please provide a valid email address"),

    body("password")
        .isString()
        .withMessage("Password must be a string")
        .isLength({ min: 8, max: 64 })
        .withMessage("Password must be between 8 and 64 characters")
        .custom((value) => {
            if (Buffer.byteLength(value, "utf8") > 72) {
                throw new Error("Password must not exceed 72 UTF-8 bytes");
            }
            return true;
        })
        .matches(/[A-Z]/)
        .withMessage("Password must contain at least one uppercase letter")
        .matches(/[a-z]/)
        .withMessage("Password must contain at least one lowercase letter")
        .matches(/[0-9]/)
        .withMessage("Password must contain at least one number")
        .matches(/[^A-Za-z0-9]/)
        .withMessage("Password must contain at least one special character"),

    body("role").custom((_, { req }) => {
        if (req.body && Object.prototype.hasOwnProperty.call(req.body, "role")) {
            throw new Error("Role cannot be set during registration");
        }
        return true;
    })
];

const loginValidation = [
    body("email")
        .isString()
        .withMessage("Email must be a string")
        .trim()
        .toLowerCase()
        .isEmail()
        .withMessage("Please provide a valid email address"),

    body("password")
        .isString()
        .withMessage("Password must be a string")
        .notEmpty()
        .withMessage("Password is required")
];

module.exports = {
    registerValidation,
    loginValidation
};

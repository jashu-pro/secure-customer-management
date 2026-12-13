const { body, param } = require("express-validator");

const CREATE_ALLOWED_FIELDS = ["fullName", "email", "phone", "address"];
const UPDATE_ALLOWED_FIELDS = ["fullName", "email", "phone", "address", "status"];

const rejectUnknownFields = (allowedFields) =>
    body().custom((_, { req }) => {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new Error("Request body must be a JSON object");
        }
        const unknownFields = Object.keys(req.body).filter(
            (key) => !allowedFields.includes(key)
        );
        if (unknownFields.length > 0) {
            throw new Error(`Unsupported fields: ${unknownFields.join(", ")}`);
        }
        return true;
    });

const createCustomerValidation = [
    rejectUnknownFields(CREATE_ALLOWED_FIELDS),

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

    body("phone")
        .isString()
        .withMessage("Phone number must be a string")
        .trim()
        .matches(/^\d{10}$/)
        .withMessage("Phone number must be exactly 10 digits"),

    body("address")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Address must be a string")
        .trim()
        .isLength({ max: 250 })
        .withMessage("Address must not exceed 250 characters")
];

const updateCustomerValidation = [
    rejectUnknownFields(UPDATE_ALLOWED_FIELDS),

    body().custom((_, { req }) => {
        const providedFields = Object.keys(req.body || {}).filter((key) =>
            UPDATE_ALLOWED_FIELDS.includes(key)
        );
        if (providedFields.length === 0) {
            throw new Error("At least one valid update field is required");
        }
        return true;
    }),

    body("fullName")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Full name must be a string")
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage("Full name must be between 2 and 100 characters"),

    body("email")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Email must be a string")
        .trim()
        .toLowerCase()
        .isEmail()
        .withMessage("Please provide a valid email address"),

    body("phone")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Phone number must be a string")
        .trim()
        .matches(/^\d{10}$/)
        .withMessage("Phone number must be exactly 10 digits"),

    body("address")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Address must be a string")
        .trim()
        .isLength({ max: 250 })
        .withMessage("Address must not exceed 250 characters"),

    body("status")
        .optional({ values: "undefined" })
        .isString()
        .withMessage("Status must be a string")
        .trim()
        .isIn(["active", "inactive"])
        .withMessage("Status must be either active or inactive")
];

const customerIdValidation = [
    param("id")
        .isMongoId()
        .withMessage("Invalid customer ID")
];

module.exports = {
    createCustomerValidation,
    updateCustomerValidation,
    customerIdValidation
};

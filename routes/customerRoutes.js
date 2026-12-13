const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const validateRequest = require("../middleware/validationMiddleware");

const {
    createCustomerValidation,
    updateCustomerValidation,
    customerIdValidation
} = require("../validators/customerValidator");

const {
    createCustomer,
    getAllCustomers,
    getCustomerById,
    updateCustomer,
    deleteCustomer
} = require("../controllers/customerController");

// Create customer - Admin only
router.post(
    "/",
    protect,
    authorizeRoles("admin"),
    createCustomerValidation,
    validateRequest,
    createCustomer
);

// Get all customers - Admin and User
router.get(
    "/",
    protect,
    authorizeRoles("admin", "user"),
    getAllCustomers
);

// Get customer by ID - Admin and User
router.get(
    "/:id",
    protect,
    authorizeRoles("admin", "user"),
    customerIdValidation,
    validateRequest,
    getCustomerById
);

// Update customer - Admin only
router.put(
    "/:id",
    protect,
    authorizeRoles("admin"),
    customerIdValidation,
    updateCustomerValidation,
    validateRequest,
    updateCustomer
);

// Delete customer - Admin only
router.delete(
    "/:id",
    protect,
    authorizeRoles("admin"),
    customerIdValidation,
    validateRequest,
    deleteCustomer
);

module.exports = router;

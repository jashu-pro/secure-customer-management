const Customer = require("../models/Customer");

// Create a new customer
const createCustomer = async (req, res) => {
    try {
        const { fullName, email, phone, address } = req.body || {};

        // Validate required fields
        if (
            typeof fullName !== "string" || !fullName.trim() ||
            typeof email !== "string" || !email.trim() ||
            typeof phone !== "string" || !phone.trim()
        ) {
            return res.status(400).json({
                message: "Full name, email and phone are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Check if customer already exists
        const existingCustomer = await Customer.findOne({
            email: normalizedEmail
        });

        if (existingCustomer) {
            return res.status(409).json({
                message: "Customer already exists"
            });
        }

        // Save customer in MongoDB
        const customer = await Customer.create({
            fullName,
            email: normalizedEmail,
            phone,
            address,
            createdBy: req.user.id
        });

        return res.status(201).json({
            message: "Customer created successfully",
            customer
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "Customer already exists"
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Invalid customer data"
            });
        }

        console.error("Create Customer Error:", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

// Get all customers
const getAllCustomers = async (req, res) => {
    try {
        const customers = await Customer.find()
            .sort({ createdAt: -1 });

        return res.status(200).json({
            message: "Customers retrieved successfully",
            totalCustomers: customers.length,
            customers
        });

    } catch (error) {
        console.error("Get Customers Error:", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

// Get a single customer by ID
const getCustomerById = async (req, res) => {
    try {
        const customer = await Customer.findById(req.params.id);

        if (!customer) {
            return res.status(404).json({
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            message: "Customer retrieved successfully",
            customer
        });

    } catch (error) {
        if (error.name === "CastError") {
            return res.status(400).json({
                message: "Invalid customer ID"
            });
        }

        console.error("Get Customer Error:", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

// Update an existing customer
const updateCustomer = async (req, res) => {
    try {
        const { fullName, email, phone, address, status } = req.body || {};

        const updatedData = {};

        if (fullName !== undefined) {
            updatedData.fullName = fullName;
        }

        if (email !== undefined) {
            updatedData.email = email;
        }

        if (phone !== undefined) {
            updatedData.phone = phone;
        }

        if (address !== undefined) {
            updatedData.address = address;
        }

        if (status !== undefined) {
            updatedData.status = status;
        }

        if (Object.keys(updatedData).length === 0) {
            return res.status(400).json({
                message: "No valid fields provided for update"
            });
        }

        const customer = await Customer.findByIdAndUpdate(
            req.params.id,
            { $set: updatedData },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!customer) {
            return res.status(404).json({
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            message: "Customer updated successfully",
            customer
        });

    } catch (error) {
        if (error.name === "CastError") {
            return res.status(400).json({
                message: "Invalid customer ID or data"
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Customer email already exists"
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Invalid customer data"
            });
        }

        console.error("Update Customer Error:", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

// Delete an existing customer
const deleteCustomer = async (req, res) => {
    try {
        const customer = await Customer.findByIdAndDelete(
            req.params.id
        );

        if (!customer) {
            return res.status(404).json({
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            message: "Customer deleted successfully",
            deletedCustomerId: customer._id
        });

    } catch (error) {
        if (error.name === "CastError") {
            return res.status(400).json({
                message: "Invalid customer ID"
            });
        }

        console.error("Delete Customer Error:", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

module.exports = {
    createCustomer,
    getAllCustomers,
    getCustomerById,
    updateCustomer,
    deleteCustomer
};

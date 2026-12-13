const mongoose = require("mongoose");

const connectDB = async () => {
    await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000
    });
    console.log("MongoDB Connected Successfully!");
};

module.exports = connectDB;

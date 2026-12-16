const mongoose = require("mongoose");

async function connectDB() {
  const uri = process.env.MONGO_CONNECTION_STRING;
  if (!uri) {
    throw new Error(
      "MONGO_CONNECTION_STRING is not set. Copy .env.example to .env and add your Atlas connection string."
    );
  }
  await mongoose.connect(uri, {
    dbName: process.env.MONGO_DB_NAME || "jobtrail",
  });
  console.log("Connected to MongoDB");
}

module.exports = connectDB;

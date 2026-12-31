import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const mongoUrl = process.env.MONGODB;

mongoose.set("bufferCommands", false);

let lastError = null;

export const getDbStatus = () => ({
  configured: Boolean(mongoUrl),
  connected: mongoose.connection.readyState === 1,
  error: mongoose.connection.readyState === 1 ? null : lastError,
});

export const initializeDatabase = async () => {
  const uri = process.env.MONGODB;
  if (!uri) {
    lastError = "MONGODB environment variable is not set.";
    console.warn("MONGODB not configured — set MONGODB in .env to connect to MongoDB Atlas.");
    return false;
  }
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    lastError = null;
    console.log("Connected to MongoDB Atlas");
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    lastError = message;
    console.error("Failed to connect to MongoDB Atlas:", message);
    return false;
  }
};

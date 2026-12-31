import express from "express";
import cors from "cors";
import { initializeDatabase } from "./db/db.connect.js";
import { createApiRouter } from "./server/api.ts";

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      try {
        const parsed = new URL(origin);
        if (
          parsed.hostname === "localhost" ||
          parsed.hostname === "127.0.0.1" ||
          parsed.hostname.endsWith(".run.app")
        ) {
          return callback(null, true);
        }
      } catch {
        // Reject malformed Origin headers
      }
      return callback(null, false);
    },
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })
);
app.use(express.json());

initializeDatabase();
app.use("/", createApiRouter());

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Anvaya CRM API running on port ${PORT}`);
});

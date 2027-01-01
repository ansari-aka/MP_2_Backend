import express, { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import SalesAgent from "../models/SalesAgent.js";
import Lead from "../models/lead.js";
import Comment from "../models/comment.js";
import Tag from "../models/tag.js";
import User from "../models/User.js";
import ActivityLog from "../models/ActivityLog.js";
import { getDbStatus, initializeDatabase } from "../db/db.connect.js";

const VALID_SOURCES = [
  "Website",
  "Referral",
  "Cold Call",
  "Advertisement",
  "Email",
  "Other",
] as const;

const VALID_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Closed",
] as const;

const VALID_PRIORITIES = ["High", "Medium", "Low"] as const;
const VALID_ROLES = ["Admin", "Sales Agent"] as const;
const VALID_ACTIVITY_ACTIONS = [
  "lead.created",
  "lead.status_changed",
  "lead.updated",
  "lead.reassigned",
  "lead.deleted",
  "lead.bulk_updated",
  "lead.imported",
  "comment.created",
  "comment.deleted",
  "agent.created",
  "agent.deleted",
  "user.registered",
  "user.role_updated",
  "user.deleted",
] as const;

const STAGE_WEIGHTS: Record<(typeof VALID_STATUSES)[number], number> = {
  New: 0.1,
  Contacted: 0.25,
  Qualified: 0.5,
  "Proposal Sent": 0.75,
  Closed: 1,
};

const EMAIL_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Session secret comes from env, falling back to an ephemeral CSPRNG key in memory.
const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

const JWT_EXPIRES_IN = "12h";

interface AuthUser {
  _id: string;
  name: string;
  email: string;
  role: "Admin" | "Sales Agent";
  salesAgent: string | null;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

const paramStr = (val: string | string[] | undefined): string =>
  Array.isArray(val) ? val[0] || "" : val || "";

const escapeRegex = (val: string): string =>
  val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isMongoReady = (): boolean => mongoose.connection.readyState === 1;

const signToken = (user: AuthUser): string =>
  jwt.sign(
    {
      sub: user._id,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

const formatUser = (doc: {
  _id: unknown;
  name: string;
  email: string;
  role: "Admin" | "Sales Agent";
  salesAgent?: unknown;
  createdAt?: Date | string;
}): AuthUser & { createdAt?: Date | string } => ({
  _id: String(doc._id),
  name: doc.name,
  email: doc.email,
  role: doc.role,
  salesAgent:
    doc.salesAgent && typeof doc.salesAgent === "object" && "_id" in doc.salesAgent
      ? String((doc.salesAgent as { _id: unknown })._id)
      : doc.salesAgent
      ? String(doc.salesAgent)
      : null,
  createdAt: doc.createdAt,
});

const logActivity = async (params: {
  action: (typeof VALID_ACTIVITY_ACTIONS)[number];
  entityType: "lead" | "comment" | "agent" | "user";
  entityId?: string;
  entityName?: string;
  user: AuthUser;
  summary: string;
  metadata?: Record<string, unknown>;
}) => {
  try {
    await new ActivityLog({
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId || "",
      entityName: params.entityName || "",
      actor: mongoose.Types.ObjectId.isValid(params.user._id)
        ? params.user._id
        : null,
      actorName: params.user.name,
      actorRole: params.user.role,
      summary: params.summary,
      metadata: params.metadata || {},
    }).save();
  } catch (err) {
    console.error("Failed to record activity log:", err);
  }
};

const requireDatabase = (req: Request, res: Response, next: NextFunction) => {
  if (!isMongoReady()) {
    const status = getDbStatus();
    res.status(503).json({
      error: status.configured
        ? "MongoDB Atlas is currently unreachable. Verify your MONGODB connection string and network access."
        : "MongoDB Atlas is not configured. Add your MONGODB connection string to .env and restart the server.",
      dbStatus: status,
    });
    return;
  }
  next();
};

const requireAuth = async (
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: "Authentication token missing." });
      return;
    }
    const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
    if (!decoded?.sub || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
      res.status(401).json({ error: "Invalid session token." });
      return;
    }
    const userDoc = await User.findById(decoded.sub).lean();
    if (!userDoc) {
      res.status(401).json({ error: "Account no longer exists." });
      return;
    }
    req.user = formatUser(
      userDoc as unknown as {
        _id: unknown;
        name: string;
        email: string;
        role: "Admin" | "Sales Agent";
        salesAgent?: unknown;
      }
    );
    next();
  } catch {
    res.status(401).json({ error: "Session expired or invalid token." });
  }
};

const requireRole =
  (...allowed: Array<"Admin" | "Sales Agent">) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      res.status(403).json({
        error: "You do not have permission to perform this action.",
      });
      return;
    }
    next();
  };

const isAdminUser = (user?: AuthUser): boolean => user?.role === "Admin";

const getScopedAgentId = (user?: AuthUser): string | null => {
  if (!user || isAdminUser(user)) return null;
  if (user.salesAgent && mongoose.Types.ObjectId.isValid(user.salesAgent)) {
    return user.salesAgent;
  }
  return null;
};

const extractRefId = (val: unknown): string => {
  if (!val) return "";
  if (typeof val === "object" && "_id" in val) {
    return String((val as { _id: unknown })._id);
  }
  return String(val);
};

const canAccessLead = (user: AuthUser, leadSalesAgent: unknown): boolean => {
  if (isAdminUser(user)) return true;
  const ownAgentId = getScopedAgentId(user);
  if (!ownAgentId) return false;
  return extractRefId(leadSalesAgent) === ownAgentId;
};

export const createApiRouter = () => {
  const router = express.Router();

  // ==================== PUBLIC HEALTH & SETUP ====================

  router.get("/", (_req: Request, res: Response) => {
    res.json({ message: "Anvaya CRM API" });
  });

  router.get("/health", (_req: Request, res: Response) => {
    const db = getDbStatus();
    res.status(db.connected ? 200 : 503).json({
      status: db.connected ? "ok" : "database_offline",
      storage: "mongodb",
      configured: db.configured,
      connected: db.connected,
    });
  });

  router.post("/db/reconnect", async (_req: Request, res: Response) => {
    const connected = await initializeDatabase();
    const db = getDbStatus();
    res.status(connected ? 200 : 503).json(db);
  });

  router.get("/auth/setup-status", async (_req: Request, res: Response) => {
    const db = getDbStatus();
    if (!db.connected) {
      res.status(200).json({
        mongoConfigured: db.configured,
        mongoConnected: false,
        dbError: db.error,
        hasAdmin: false,
        userCount: 0,
      });
      return;
    }
    try {
      const [userCount, adminCount] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "Admin" }),
      ]);
      res.status(200).json({
        mongoConfigured: true,
        mongoConnected: true,
        dbError: null,
        hasAdmin: adminCount > 0,
        userCount,
      });
    } catch (error) {
      console.error("Setup status check failed:", error);
      res.status(500).json({ error: "Failed to check setup status." });
    }
  });

  // Require live MongoDB Atlas connection for all data & auth endpoints below
  router.use(requireDatabase);

  // ==================== AUTH ROUTES ====================

  router.post("/auth/register", async (req: Request, res: Response) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email =
        typeof req.body?.email === "string"
          ? req.body.email.trim().toLowerCase()
          : "";
      const password =
        typeof req.body?.password === "string" ? req.body.password : "";

      if (name.length < 2) {
        res.status(400).json({ error: "Name must be at least 2 characters." });
        return;
      }
      if (!email || !EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: "A valid email address is required." });
        return;
      }
      if (password.length < 8) {
        res
          .status(400)
          .json({ error: "Password must be at least 8 characters long." });
        return;
      }

      const existing = await User.findOne({ email });
      if (existing) {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }

      // First user ever created atomically bootstraps Admin; subsequent public signups are Sales Agent.
      const adminExists = (await User.countDocuments({ role: "Admin" })) > 0;
      const role: "Admin" | "Sales Agent" = adminExists ? "Sales Agent" : "Admin";

      // Ensure a matching SalesAgent profile exists so the user can own leads and author comments.
      let agentDoc = await SalesAgent.findOne({ email });
      if (!agentDoc) {
        agentDoc = await new SalesAgent({ name, email }).save();
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const userDoc = await new User({
        name,
        email,
        passwordHash,
        role,
        salesAgent: agentDoc._id,
      }).save();

      const authUser = formatUser(userDoc);
      const token = signToken(authUser);

      await logActivity({
        action: "user.registered",
        entityType: "user",
        entityId: authUser._id,
        entityName: authUser.name,
        user: authUser,
        summary: `${authUser.name} registered as ${authUser.role}`,
        metadata: { email: authUser.email, role: authUser.role },
      });

      res.status(201).json({
        token,
        user: authUser,
      });
    } catch (error) {
      console.error("Registration failed:", error);
      res.status(500).json({ error: "Failed to register account." });
    }
  });

  router.post("/auth/login", async (req: Request, res: Response) => {
    try {
      const email =
        typeof req.body?.email === "string"
          ? req.body.email.trim().toLowerCase()
          : "";
      const password =
        typeof req.body?.password === "string" ? req.body.password : "";

      if (!email || !password) {
        res.status(400).json({ error: "Email and password are required." });
        return;
      }

      const userDoc = await User.findOne({ email }).select("+passwordHash");
      if (!userDoc) {
        res.status(401).json({ error: "Invalid email or password." });
        return;
      }

      const valid = await bcrypt.compare(password, userDoc.passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Invalid email or password." });
        return;
      }

      const authUser = formatUser(userDoc);
      const token = signToken(authUser);

      res.status(200).json({
        token,
        user: authUser,
      });
    } catch (error) {
      console.error("Login failed:", error);
      res.status(500).json({ error: "Failed to sign in." });
    }
  });

  // ==================== PROTECTED ROUTES ====================
  router.use(requireAuth);

  router.get("/auth/me", (req: AuthedRequest, res: Response) => {
    res.status(200).json({ user: req.user });
  });

  router.get(
    "/auth/users",
    requireRole("Admin"),
    async (_req: AuthedRequest, res: Response) => {
      try {
        const users = await User.find()
          .populate("salesAgent")
          .sort({ createdAt: -1 })
          .lean();
        res.status(200).json(
          users.map((u) =>
            formatUser(
              u as unknown as {
                _id: unknown;
                name: string;
                email: string;
                role: "Admin" | "Sales Agent";
                salesAgent?: unknown;
                createdAt?: Date;
              }
            )
          )
        );
      } catch (error) {
        console.error("Error fetching users:", error);
        res.status(500).json({ error: "Failed to fetch users." });
      }
    }
  );

  router.post(
    "/auth/users",
    requireRole("Admin"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        const email =
          typeof req.body?.email === "string"
            ? req.body.email.trim().toLowerCase()
            : "";
        const password =
          typeof req.body?.password === "string" ? req.body.password : "";
        const role = req.body?.role;

        if (name.length < 2) {
          res.status(400).json({ error: "Name must be at least 2 characters." });
          return;
        }
        if (!email || !EMAIL_REGEX.test(email)) {
          res.status(400).json({ error: "Valid email is required." });
          return;
        }
        if (password.length < 8) {
          res
            .status(400)
            .json({ error: "Password must be at least 8 characters long." });
          return;
        }
        if (!VALID_ROLES.includes(role)) {
          res.status(400).json({ error: "Role must be Admin or Sales Agent." });
          return;
        }

        const existing = await User.findOne({ email });
        if (existing) {
          res.status(409).json({ error: "Account with this email already exists." });
          return;
        }

        let agentDoc = await SalesAgent.findOne({ email });
        if (!agentDoc) {
          agentDoc = await new SalesAgent({ name, email }).save();
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const created = await new User({
          name,
          email,
          passwordHash,
          role,
          salesAgent: agentDoc._id,
        }).save();

        const formatted = formatUser(created);
        await logActivity({
          action: "user.registered",
          entityType: "user",
          entityId: formatted._id,
          entityName: formatted.name,
          user: req.user!,
          summary: `${req.user!.name} created ${role} account for ${formatted.name}`,
          metadata: { email: formatted.email, role },
        });

        res.status(201).json(formatted);
      } catch (error) {
        console.error("Error creating user:", error);
        res.status(500).json({ error: "Failed to create user." });
      }
    }
  );

  router.patch(
    "/auth/users/:userId",
    requireRole("Admin"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const userId = paramStr(req.params.userId);
        const role = req.body?.role;
        if (!mongoose.Types.ObjectId.isValid(userId)) {
          res.status(400).json({ error: "Invalid user ID." });
          return;
        }
        if (!VALID_ROLES.includes(role)) {
          res.status(400).json({ error: "Role must be Admin or Sales Agent." });
          return;
        }
        const target = await User.findById(userId);
        if (!target) {
          res.status(404).json({ error: "User account not found." });
          return;
        }
        if (String(target._id) === req.user!._id && role !== "Admin") {
          res.status(400).json({ error: "You cannot remove your own Admin role." });
          return;
        }
        if (target.role === "Admin" && role !== "Admin") {
          const adminCount = await User.countDocuments({ role: "Admin" });
          if (adminCount <= 1) {
            res.status(409).json({
              error: "At least one Admin account is required in the workspace.",
            });
            return;
          }
        }
        const prevRole = target.role;
        target.role = role;
        await target.save();
        const formatted = formatUser(target);
        if (prevRole !== role) {
          await logActivity({
            action: "user.role_updated",
            entityType: "user",
            entityId: formatted._id,
            entityName: formatted.name,
            user: req.user!,
            summary: `${req.user!.name} changed ${formatted.name}'s role from ${prevRole} to ${role}`,
            metadata: { from: prevRole, to: role, email: formatted.email },
          });
        }
        res.status(200).json(formatted);
      } catch (error) {
        console.error("Error updating user role:", error);
        res.status(500).json({ error: "Failed to update user role." });
      }
    }
  );

  router.delete(
    "/auth/users/:userId",
    requireRole("Admin"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const userId = paramStr(req.params.userId);
        if (!mongoose.Types.ObjectId.isValid(userId)) {
          res.status(400).json({ error: "Invalid user ID." });
          return;
        }
        if (userId === req.user!._id) {
          res.status(400).json({ error: "You cannot delete your own account." });
          return;
        }
        const target = await User.findById(userId);
        if (!target) {
          res.status(404).json({ error: "User account not found." });
          return;
        }
        if (target.role === "Admin") {
          const adminCount = await User.countDocuments({ role: "Admin" });
          if (adminCount <= 1) {
            res.status(409).json({
              error: "Cannot delete the last remaining Admin account.",
            });
            return;
          }
        }
        await User.findByIdAndDelete(userId);
        await logActivity({
          action: "user.deleted",
          entityType: "user",
          entityId: userId,
          entityName: target.name,
          user: req.user!,
          summary: `${req.user!.name} removed user account ${target.name} (${target.role})`,
          metadata: { email: target.email, role: target.role },
        });
        res.status(200).json({ deleted: true, _id: userId });
      } catch (error) {
        console.error("Error deleting user:", error);
        res.status(500).json({ error: "Failed to delete user account." });
      }
    }
  );

  // ==================== AGENTS ====================

  router.get("/agents", async (req: AuthedRequest, res: Response) => {
    try {
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(200).json([]);
          return;
        }
        const ownAgent = await SalesAgent.findById(ownAgentId);
        res.status(200).json(ownAgent ? [ownAgent] : []);
        return;
      }
      const agents = await SalesAgent.find().sort({ createdAt: -1 });
      res.status(200).json(agents);
    } catch (error) {
      console.error("Error fetching agents:", error);
      res.status(500).json({ error: "Failed to fetch agents." });
    }
  });

  router.post(
    "/agents",
    requireRole("Admin"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        const email =
          typeof req.body?.email === "string"
            ? req.body.email.trim().toLowerCase()
            : "";

        if (!name) {
          res.status(400).json({ error: "Name is required and must be a string." });
          return;
        }
        if (!email || !EMAIL_REGEX.test(email)) {
          res
            .status(400)
            .json({ error: "Email is required and must be a valid email format." });
          return;
        }

        const existing = await SalesAgent.findOne({ email });
        if (existing) {
          res
            .status(409)
            .json({ error: `Sales agent with email '${email}' already exists.` });
          return;
        }

        const saved = await new SalesAgent({ name, email }).save();

        await logActivity({
          action: "agent.created",
          entityType: "agent",
          entityId: String(saved._id),
          entityName: saved.name,
          user: req.user!,
          summary: `${req.user!.name} added sales agent ${saved.name}`,
          metadata: { email: saved.email },
        });

        res.status(201).json(saved);
      } catch (error) {
        console.error("Error creating agent:", error);
        res.status(500).json({ error: "Failed to create sales agent." });
      }
    }
  );

  router.delete(
    "/agents/:agentId",
    requireRole("Admin"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const agentId = paramStr(req.params.agentId);
        if (!mongoose.Types.ObjectId.isValid(agentId)) {
          res.status(400).json({ error: "Invalid sales agent ID." });
          return;
        }
        const assignedCount = await Lead.countDocuments({ salesAgent: agentId });
        if (assignedCount > 0) {
          res.status(409).json({
            error: `Cannot delete agent with ${assignedCount} assigned lead(s). Reassign them first.`,
          });
          return;
        }
        const deleted = await SalesAgent.findByIdAndDelete(agentId);
        if (!deleted) {
          res.status(404).json({ error: "Sales agent not found." });
          return;
        }

        await logActivity({
          action: "agent.deleted",
          entityType: "agent",
          entityId: String(deleted._id),
          entityName: deleted.name,
          user: req.user!,
          summary: `${req.user!.name} removed sales agent ${deleted.name}`,
          metadata: { email: deleted.email },
        });

        res.status(200).json(deleted);
      } catch (error) {
        console.error("Error deleting agent:", error);
        res.status(500).json({ error: "Failed to delete sales agent." });
      }
    }
  );

  // ==================== TAGS ====================

  router.get("/tags", async (_req: AuthedRequest, res: Response) => {
    try {
      const tags = await Tag.find().sort({ name: 1 });
      res.status(200).json(tags);
    } catch (error) {
      console.error("Error fetching tags:", error);
      res.status(500).json({ error: "Failed to fetch tags." });
    }
  });

  router.post("/tags", async (req: AuthedRequest, res: Response) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name || name.length > 40) {
        res.status(400).json({ error: "Tag name must be 1 to 40 characters." });
        return;
      }

      const existing = await Tag.findOne({ name });
      if (existing) {
        res.status(200).json(existing);
        return;
      }
      const saved = await new Tag({ name }).save();
      res.status(201).json(saved);
    } catch (error) {
      console.error("Error creating tag:", error);
      res.status(500).json({ error: "Failed to create tag." });
    }
  });

  // ==================== LEADS ====================

  router.get("/leads", async (req: AuthedRequest, res: Response) => {
    try {
      const salesAgent =
        typeof req.query.salesAgent === "string"
          ? req.query.salesAgent.trim()
          : "";
      const status =
        typeof req.query.status === "string" ? req.query.status.trim() : "";
      const source =
        typeof req.query.source === "string" ? req.query.source.trim() : "";
      const priority =
        typeof req.query.priority === "string" ? req.query.priority.trim() : "";
      const tag = typeof req.query.tag === "string" ? req.query.tag.trim() : "";
      const search =
        typeof req.query.search === "string" ? req.query.search.trim() : "";

      const filter: Record<string, unknown> = {};
      if (status && (VALID_STATUSES as readonly string[]).includes(status)) {
        filter.status = status;
      }
      if (source && (VALID_SOURCES as readonly string[]).includes(source)) {
        filter.source = source;
      }
      if (
        priority &&
        (VALID_PRIORITIES as readonly string[]).includes(priority)
      ) {
        filter.priority = priority;
      }
      if (tag) {
        filter.tags = tag;
      }
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(200).json([]);
          return;
        }
        if (salesAgent) {
          if (mongoose.Types.ObjectId.isValid(salesAgent)) {
            if (salesAgent !== ownAgentId) {
              res.status(200).json([]);
              return;
            }
          } else {
            const matchedAgent = await SalesAgent.findOne({ name: salesAgent });
            if (!matchedAgent || String(matchedAgent._id) !== ownAgentId) {
              res.status(200).json([]);
              return;
            }
          }
        }
        filter.salesAgent = ownAgentId;
      } else if (salesAgent) {
        if (mongoose.Types.ObjectId.isValid(salesAgent)) {
          filter.salesAgent = salesAgent;
        } else {
          const matchedAgent = await SalesAgent.findOne({ name: salesAgent });
          if (!matchedAgent) {
            res.status(200).json([]);
            return;
          }
          filter.salesAgent = matchedAgent._id;
        }
      }
      if (search) {
        filter.name = { $regex: escapeRegex(search), $options: "i" };
      }

      const leads = await Lead.find(filter)
        .populate("salesAgent")
        .sort({ updatedAt: -1 });
      res.status(200).json(leads);
    } catch (error) {
      console.error("Error fetching leads:", error);
      res.status(500).json({ error: "Failed to fetch leads." });
    }
  });

  router.post("/leads", async (req: AuthedRequest, res: Response) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const source = req.body?.source;
      const requestedAgent =
        typeof req.body?.salesAgent === "string"
          ? req.body.salesAgent.trim()
          : "";
      let salesAgent = requestedAgent || req.user?.salesAgent || "";
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(403).json({
            error: "Your account is not linked to a sales agent profile.",
          });
          return;
        }
        if (requestedAgent && requestedAgent !== ownAgentId) {
          res.status(403).json({
            error: "Sales Agents can only create leads assigned to themselves.",
          });
          return;
        }
        salesAgent = ownAgentId;
      }
      const status = req.body?.status || "New";
      const priority = req.body?.priority || "Medium";
      const timeToClose = Number(req.body?.timeToClose);
      const rawDealValue = req.body?.dealValue;
      const dealValue =
        rawDealValue === undefined || rawDealValue === null || rawDealValue === ""
          ? 0
          : Number(rawDealValue);
      const company =
        typeof req.body?.company === "string" ? req.body.company.trim().slice(0, 120) : "";
      const email =
        typeof req.body?.email === "string" ? req.body.email.trim().slice(0, 160) : "";
      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 40) : "";
      const tags = Array.isArray(req.body?.tags)
        ? req.body.tags
            .filter(
              (t: unknown): t is string =>
                typeof t === "string" && t.trim().length > 0
            )
            .map((t: string) => t.trim())
            .slice(0, 12)
        : [];

      if (!name) {
        res.status(400).json({ error: "Name is required and must be a string." });
        return;
      }
      if (!(VALID_SOURCES as readonly string[]).includes(source)) {
        res.status(400).json({
          error: `Source must be one of: ${VALID_SOURCES.join(", ")}.`,
        });
        return;
      }
      if (!(VALID_STATUSES as readonly string[]).includes(status)) {
        res.status(400).json({
          error: `Status must be one of: ${VALID_STATUSES.join(", ")}.`,
        });
        return;
      }
      if (!Number.isInteger(timeToClose) || timeToClose <= 0 || timeToClose > 3650) {
        res
          .status(400)
          .json({ error: "Time to close must be a whole number between 1 and 3,650 days." });
        return;
      }
      if (!Number.isFinite(dealValue) || dealValue < 0 || dealValue > 999_999_999) {
        res
          .status(400)
          .json({ error: "Deal value must be between 0 and 999,999,999." });
        return;
      }
      if (email && !EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: "Enter a valid contact email address." });
        return;
      }
      if (!(VALID_PRIORITIES as readonly string[]).includes(priority)) {
        res.status(400).json({
          error: `Priority must be one of: ${VALID_PRIORITIES.join(", ")}.`,
        });
        return;
      }
      if (!mongoose.Types.ObjectId.isValid(salesAgent)) {
        res.status(400).json({ error: "A valid sales agent ID is required." });
        return;
      }

      const agentDoc = await SalesAgent.findById(salesAgent);
      if (!agentDoc) {
        res.status(404).json({ error: "Sales agent not found." });
        return;
      }

      const now = new Date();
      const saved = await new Lead({
        name,
        source,
        salesAgent,
        status,
        priority,
        timeToClose,
        dealValue,
        company,
        email,
        phone,
        tags,
        createdAt: now,
        updatedAt: now,
        ...(status === "Closed" ? { closedAt: now } : {}),
      }).save();

      for (const tagName of tags) {
        const exists = await Tag.findOne({ name: tagName });
        if (!exists) {
          await new Tag({ name: tagName }).save().catch(() => null);
        }
      }

      const populated = await Lead.findById(saved._id).populate("salesAgent");

      await logActivity({
        action: "lead.created",
        entityType: "lead",
        entityId: String(saved._id),
        entityName: saved.name,
        user: req.user!,
        summary: `${req.user!.name} created lead "${saved.name}" assigned to ${agentDoc.name} (${status})`,
        metadata: {
          status,
          priority,
          source,
          dealValue,
          salesAgentName: agentDoc.name,
        },
      });

      res.status(201).json(populated);
    } catch (error) {
      console.error("Error creating lead:", error);
      res.status(500).json({ error: "Failed to create lead." });
    }
  });

  router.post("/leads/bulk-status", async (req: AuthedRequest, res: Response) => {
    try {
      const leadIds = Array.isArray(req.body?.leadIds)
        ? Array.from(
            new Set(
              req.body.leadIds.filter(
                (id: unknown): id is string =>
                  typeof id === "string" && mongoose.Types.ObjectId.isValid(id)
              )
            )
          )
        : [];
      const status = req.body?.status;

      if (leadIds.length === 0) {
        res.status(400).json({ error: "Select at least one valid lead." });
        return;
      }
      if (leadIds.length > 200) {
        res.status(400).json({ error: "Maximum 200 leads per bulk update." });
        return;
      }
      if (!(VALID_STATUSES as readonly string[]).includes(status)) {
        res.status(400).json({
          error: `Status must be one of: ${VALID_STATUSES.join(", ")}.`,
        });
        return;
      }

      const docs = await Lead.find({ _id: { $in: leadIds } });
      if (docs.length === 0) {
        res.status(404).json({ error: "No matching leads found." });
        return;
      }
      if (!isAdminUser(req.user)) {
        const unauthorized = docs.some(
          (doc) => !canAccessLead(req.user!, doc.salesAgent)
        );
        if (unauthorized) {
          res.status(403).json({
            error: "Sales Agents can only bulk-update leads assigned to them.",
          });
          return;
        }
      }

      const now = new Date();
      const updatePayload: Record<string, unknown> = {
        status,
        updatedAt: now,
        closedAt: status === "Closed" ? now : null,
      };
      const result = await Lead.updateMany(
        { _id: { $in: docs.map((d) => d._id) } },
        { $set: updatePayload }
      );

      await logActivity({
        action: "lead.bulk_updated",
        entityType: "lead",
        entityId: "",
        entityName: `${result.modifiedCount} leads`,
        user: req.user!,
        summary: `${req.user!.name} moved ${result.modifiedCount} lead(s) to ${status}`,
        metadata: { status, count: result.modifiedCount },
      });

      res.status(200).json({
        updatedCount: result.modifiedCount,
        status,
      });
    } catch (error) {
      console.error("Error bulk-updating leads:", error);
      res.status(500).json({ error: "Failed to bulk-update leads." });
    }
  });

  router.post("/leads/import", async (req: AuthedRequest, res: Response) => {
    try {
      const rows = Array.isArray(req.body?.leads) ? req.body.leads : [];
      if (rows.length === 0) {
        res.status(400).json({ error: "Provide at least one lead row to import." });
        return;
      }
      if (rows.length > 100) {
        res.status(400).json({ error: "You can import up to 100 leads per batch." });
        return;
      }

      const ownAgentId = req.user?.salesAgent || null;
      if (!isAdminUser(req.user) && !getScopedAgentId(req.user)) {
        res.status(403).json({
          error: "Your account is not linked to a sales agent profile.",
        });
        return;
      }

      const allAgents = isAdminUser(req.user)
        ? await SalesAgent.find().lean()
        : ownAgentId
        ? await SalesAgent.find({ _id: ownAgentId }).lean()
        : [];

      const findAgentId = (raw?: unknown): string | null => {
        if (!isAdminUser(req.user)) {
          return getScopedAgentId(req.user);
        }
        const ref = typeof raw === "string" ? raw.trim() : "";
        if (ref && mongoose.Types.ObjectId.isValid(ref)) {
          const hit = allAgents.find((a) => String(a._id) === ref);
          if (hit) return String(hit._id);
        }
        if (ref) {
          const lower = ref.toLowerCase();
          const hit = allAgents.find((a) => {
            const typed = a as unknown as {
              _id: unknown;
              name?: string;
              email?: string;
            };
            return (
              (typed.email && typed.email.toLowerCase() === lower) ||
              (typed.name && typed.name.toLowerCase() === lower)
            );
          });
          if (hit) return String(hit._id);
        }
        if (ownAgentId && mongoose.Types.ObjectId.isValid(ownAgentId)) {
          return ownAgentId;
        }
        return allAgents[0] ? String(allAgents[0]._id) : null;
      };

      const errors: Array<{ row: number; message: string }> = [];
      const docsToInsert: Array<Record<string, unknown>> = [];
      const discoveredTags = new Set<string>();
      const now = new Date();

      rows.forEach((rawRow: unknown, idx: number) => {
        const rowNum = idx + 1;
        const row =
          rawRow && typeof rawRow === "object"
            ? (rawRow as Record<string, unknown>)
            : {};
        const name = typeof row.name === "string" ? row.name.trim() : "";
        if (!name) {
          errors.push({ row: rowNum, message: "Missing lead name." });
          return;
        }

        const rawSource =
          typeof row.source === "string" && row.source.trim()
            ? row.source.trim()
            : "Website";
        const matchedSource = VALID_SOURCES.find(
          (s) => s.toLowerCase() === rawSource.toLowerCase()
        );
        const source = matchedSource || "Website";

        const rawStatus =
          typeof row.status === "string" && row.status.trim()
            ? row.status.trim()
            : "New";
        const matchedStatus = VALID_STATUSES.find(
          (s) => s.toLowerCase() === rawStatus.toLowerCase()
        );
        const status = matchedStatus || "New";

        const rawPriority =
          typeof row.priority === "string" && row.priority.trim()
            ? row.priority.trim()
            : "Medium";
        const matchedPriority = VALID_PRIORITIES.find(
          (p) => p.toLowerCase() === rawPriority.toLowerCase()
        );
        const priority = matchedPriority || "Medium";

        const ttcNum = Number(row.timeToClose);
        const timeToClose =
          Number.isFinite(ttcNum) && ttcNum >= 1 ? Math.round(ttcNum) : 14;

        const valNum = Number(row.dealValue);
        if (
          row.dealValue !== undefined &&
          row.dealValue !== null &&
          row.dealValue !== "" &&
          (!Number.isFinite(valNum) || valNum < 0)
        ) {
          errors.push({ row: rowNum, message: "Deal value must be 0 or greater." });
          return;
        }
        const dealValue = Number.isFinite(valNum) && valNum > 0 ? valNum : 0;

        const email =
          typeof row.email === "string" ? row.email.trim().slice(0, 160) : "";
        if (email && !EMAIL_REGEX.test(email)) {
          errors.push({ row: rowNum, message: `Invalid email "${email}".` });
          return;
        }

        const company =
          typeof row.company === "string"
            ? row.company.trim().slice(0, 120)
            : "";
        const phone =
          typeof row.phone === "string" ? row.phone.trim().slice(0, 40) : "";
        const assignedAgentId = findAgentId(row.salesAgent);
        if (!assignedAgentId) {
          errors.push({
            row: rowNum,
            message: "No valid sales agent available for assignment.",
          });
          return;
        }

        const tags = Array.isArray(row.tags)
          ? row.tags
              .filter(
                (t): t is string => typeof t === "string" && t.trim().length > 0
              )
              .map((t) => t.trim().slice(0, 40))
              .slice(0, 12)
          : [];
        tags.forEach((t) => discoveredTags.add(t));

        docsToInsert.push({
          name: name.slice(0, 160),
          company,
          email,
          phone,
          source,
          status,
          priority,
          dealValue,
          timeToClose,
          salesAgent: assignedAgentId,
          tags,
          createdAt: now,
          updatedAt: now,
          ...(status === "Closed" ? { closedAt: now } : {}),
        });
      });

      const inserted =
        docsToInsert.length > 0 ? await Lead.insertMany(docsToInsert) : [];

      for (const tagName of discoveredTags) {
        const exists = await Tag.findOne({ name: tagName });
        if (!exists) {
          await new Tag({ name: tagName }).save().catch(() => null);
        }
      }

      const populated =
        inserted.length > 0
          ? await Lead.find({
              _id: { $in: inserted.map((d) => d._id) },
            }).populate("salesAgent")
          : [];

      if (inserted.length > 0) {
        await logActivity({
          action: "lead.imported",
          entityType: "lead",
          entityId: "",
          entityName: `${inserted.length} imported leads`,
          user: req.user!,
          summary: `${req.user!.name} imported ${inserted.length} lead(s) via CSV`,
          metadata: { importedCount: inserted.length, skippedCount: errors.length },
        });
      }

      res.status(201).json({
        importedCount: inserted.length,
        skippedCount: errors.length,
        errors,
        leads: populated,
      });
    } catch (error) {
      console.error("Error importing leads:", error);
      res.status(500).json({ error: "Failed to import leads." });
    }
  });

  router.get("/leads/:leadId", async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.leadId);
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }
      const leadDoc = await Lead.findById(leadId).populate("salesAgent");
      if (!leadDoc) {
        res.status(404).json({ error: "No lead found." });
        return;
      }
      if (!canAccessLead(req.user!, leadDoc.salesAgent)) {
        res.status(403).json({
          error: "You do not have permission to view this lead.",
        });
        return;
      }
      res.status(200).json(leadDoc);
    } catch (error) {
      console.error("Error fetching lead:", error);
      res.status(500).json({ error: "Failed to fetch lead." });
    }
  });

  const handleUpdateLead = async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.leadId);
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }

      const current = await Lead.findById(leadId).populate("salesAgent");
      if (!current) {
        res.status(404).json({ error: "No lead found." });
        return;
      }

      const currentAgentId =
        current.salesAgent && typeof current.salesAgent === "object"
          ? String((current.salesAgent as { _id: unknown })._id)
          : String(current.salesAgent || "");

      // RBAC: Sales Agents can only update leads assigned to them.
      if (
        req.user!.role !== "Admin" &&
        req.user!.salesAgent !== currentAgentId
      ) {
        res.status(403).json({
          error: "Sales Agents can only edit leads assigned to them.",
        });
        return;
      }

      const body = req.body || {};
      const updates: Record<string, unknown> = {};
      const changedFields: string[] = [];

      if (body.name !== undefined) {
        if (typeof body.name !== "string" || !body.name.trim()) {
          res.status(400).json({ error: "Name must be a non-empty string." });
          return;
        }
        const trimmed = body.name.trim();
        if (trimmed !== current.name) changedFields.push(`name to "${trimmed}"`);
        updates.name = trimmed;
      }
      if (body.source !== undefined) {
        if (!(VALID_SOURCES as readonly string[]).includes(body.source)) {
          res.status(400).json({ error: "Invalid lead source." });
          return;
        }
        if (body.source !== current.source)
          changedFields.push(`source to ${body.source}`);
        updates.source = body.source;
      }
      if (body.status !== undefined) {
        if (!(VALID_STATUSES as readonly string[]).includes(body.status)) {
          res.status(400).json({ error: "Invalid lead status." });
          return;
        }
        updates.status = body.status;
      }
      if (body.priority !== undefined) {
        if (!(VALID_PRIORITIES as readonly string[]).includes(body.priority)) {
          res.status(400).json({ error: "Invalid lead priority." });
          return;
        }
        if (body.priority !== current.priority)
          changedFields.push(`priority to ${body.priority}`);
        updates.priority = body.priority;
      }
      if (body.timeToClose !== undefined) {
        const ttc = Number(body.timeToClose);
        if (!Number.isInteger(ttc) || ttc <= 0 || ttc > 3650) {
          res
            .status(400)
            .json({ error: "Time to close must be a whole number between 1 and 3,650 days." });
          return;
        }
        if (ttc !== current.timeToClose)
          changedFields.push(`time to close to ${ttc}d`);
        updates.timeToClose = ttc;
      }
      if (body.dealValue !== undefined) {
        const dv =
          body.dealValue === null || body.dealValue === ""
            ? 0
            : Number(body.dealValue);
        if (!Number.isFinite(dv) || dv < 0 || dv > 999_999_999) {
          res
            .status(400)
            .json({ error: "Deal value must be between 0 and 999,999,999." });
          return;
        }
        if (dv !== (Number(current.dealValue) || 0)) {
          changedFields.push(`deal value to $${dv.toLocaleString("en-US")}`);
        }
        updates.dealValue = dv;
      }
      if (body.company !== undefined) {
        if (typeof body.company !== "string") {
          res.status(400).json({ error: "Company must be a string." });
          return;
        }
        const trimmedCompany = body.company.trim().slice(0, 120);
        if (trimmedCompany !== (current.company || "")) {
          changedFields.push("company");
        }
        updates.company = trimmedCompany;
      }
      if (body.email !== undefined) {
        if (typeof body.email !== "string") {
          res.status(400).json({ error: "Email must be a string." });
          return;
        }
        const trimmedEmail = body.email.trim().slice(0, 160);
        if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
          res.status(400).json({ error: "Enter a valid contact email address." });
          return;
        }
        if (trimmedEmail !== (current.email || "")) {
          changedFields.push("contact email");
        }
        updates.email = trimmedEmail;
      }
      if (body.phone !== undefined) {
        if (typeof body.phone !== "string") {
          res.status(400).json({ error: "Phone must be a string." });
          return;
        }
        const trimmedPhone = body.phone.trim().slice(0, 40);
        if (trimmedPhone !== (current.phone || "")) {
          changedFields.push("contact phone");
        }
        updates.phone = trimmedPhone;
      }
      if (body.tags !== undefined) {
        if (!Array.isArray(body.tags)) {
          res.status(400).json({ error: "Tags must be an array of strings." });
          return;
        }
        const cleanTags = body.tags
          .filter(
            (t: unknown): t is string =>
              typeof t === "string" && t.trim().length > 0
          )
          .map((t: string) => t.trim())
          .slice(0, 12);
        updates.tags = cleanTags;
        if (
          JSON.stringify(cleanTags) !== JSON.stringify(current.tags || [])
        ) {
          changedFields.push("tags");
        }
      }

      let newAgentDoc: { _id: unknown; name: string } | null = null;
      if (body.salesAgent !== undefined) {
        const targetAgentId =
          typeof body.salesAgent === "string"
            ? body.salesAgent.trim()
            : typeof body.salesAgent === "object" &&
              body.salesAgent?._id &&
              typeof body.salesAgent._id === "string"
            ? body.salesAgent._id.trim()
            : "";

        if (!mongoose.Types.ObjectId.isValid(targetAgentId)) {
          res.status(400).json({ error: "Invalid sales agent ID." });
          return;
        }
        if (targetAgentId !== currentAgentId) {
          if (req.user!.role !== "Admin") {
            res.status(403).json({
              error: "Only Admins can reassign leads to another sales agent.",
            });
            return;
          }
          const found = await SalesAgent.findById(targetAgentId);
          if (!found) {
            res.status(404).json({ error: "Sales agent not found." });
            return;
          }
          newAgentDoc = found;
          updates.salesAgent = found._id;
        }
      }

      const now = new Date();
      updates.updatedAt = now;
      if (updates.status === "Closed" && current.status !== "Closed") {
        updates.closedAt = now;
      } else if (updates.status && updates.status !== "Closed") {
        updates.closedAt = null;
      }

      const updated = await Lead.findByIdAndUpdate(leadId, updates, {
        new: true,
      }).populate("salesAgent");

      if (!updated) {
        res.status(404).json({ error: "No lead found." });
        return;
      }

      // Sync custom tags
      if (Array.isArray(updates.tags)) {
        for (const tagName of updates.tags as string[]) {
          const exists = await Tag.findOne({ name: tagName });
          if (!exists) {
            await new Tag({ name: tagName }).save().catch(() => null);
          }
        }
      }

      // Record granular activity logs
      if (updates.status && updates.status !== current.status) {
        await logActivity({
          action: "lead.status_changed",
          entityType: "lead",
          entityId: leadId,
          entityName: updated.name,
          user: req.user!,
          summary: `${req.user!.name} moved "${updated.name}" from ${current.status} to ${updates.status}`,
          metadata: { from: current.status, to: updates.status },
        });
      }

      if (newAgentDoc) {
        const prevName =
          current.salesAgent &&
          typeof current.salesAgent === "object" &&
          "name" in current.salesAgent
            ? String((current.salesAgent as { name: string }).name)
            : "Unassigned";
        await logActivity({
          action: "lead.reassigned",
          entityType: "lead",
          entityId: leadId,
          entityName: updated.name,
          user: req.user!,
          summary: `${req.user!.name} reassigned "${updated.name}" from ${prevName} to ${newAgentDoc.name}`,
          metadata: { from: prevName, to: newAgentDoc.name },
        });
      }

      if (changedFields.length > 0) {
        await logActivity({
          action: "lead.updated",
          entityType: "lead",
          entityId: leadId,
          entityName: updated.name,
          user: req.user!,
          summary: `${req.user!.name} updated ${changedFields.join(", ")} on "${updated.name}"`,
          metadata: { fields: changedFields },
        });
      }

      res.status(200).json(updated);
    } catch (error) {
      console.error("Error updating lead:", error);
      res.status(500).json({ error: "Failed to update lead." });
    }
  };

  router.post("/leads/:leadId", handleUpdateLead);
  router.patch("/leads/:leadId", handleUpdateLead);
  router.put("/leads/:leadId", handleUpdateLead);

  router.delete("/leads/:leadId", async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.leadId);
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }

      const existing = await Lead.findById(leadId);
      if (!existing) {
        res.status(404).json({ error: "No lead found." });
        return;
      }

      if (
        req.user!.role !== "Admin" &&
        req.user!.salesAgent !== String(existing.salesAgent)
      ) {
        res.status(403).json({
          error: "Only Admins or the assigned Sales Agent can delete this lead.",
        });
        return;
      }

      await Lead.findByIdAndDelete(leadId);
      await Comment.deleteMany({ lead: leadId });

      await logActivity({
        action: "lead.deleted",
        entityType: "lead",
        entityId: leadId,
        entityName: existing.name,
        user: req.user!,
        summary: `${req.user!.name} deleted lead "${existing.name}"`,
      });

      res.status(200).json(existing);
    } catch (error) {
      console.error("Error deleting lead:", error);
      res.status(500).json({ error: "Failed to delete lead." });
    }
  });

  // ==================== COMMENTS ====================

  router.get("/leads/:id/comments", async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.id);
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }
      const leadDoc = await Lead.findById(leadId);
      if (!leadDoc) {
        res.status(404).json({ error: "Lead not found." });
        return;
      }
      if (!canAccessLead(req.user!, leadDoc.salesAgent)) {
        res.status(403).json({
          error: "You do not have permission to view comments for this lead.",
        });
        return;
      }
      const comments = await Comment.find({ lead: leadId })
        .populate("lead")
        .populate("author")
        .sort({ createdAt: -1 });
      res.status(200).json(comments);
    } catch (error) {
      console.error("Error fetching comments:", error);
      res.status(500).json({ error: "Failed to fetch comments." });
    }
  });

  router.post("/leads/:id/comments", async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.id);
      const requestedAuthor =
        typeof req.body?.author === "string" ? req.body.author.trim() : "";
      let author = requestedAuthor || req.user?.salesAgent || "";
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(403).json({
            error: "Your account is not linked to a sales agent profile.",
          });
          return;
        }
        if (requestedAuthor && requestedAuthor !== ownAgentId) {
          res.status(403).json({
            error: "Sales Agents can only post comments as themselves.",
          });
          return;
        }
        author = ownAgentId;
      }
      const commentText =
        typeof req.body?.commentText === "string"
          ? req.body.commentText.trim()
          : typeof req.body?.text === "string"
          ? req.body.text.trim()
          : "";

      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }
      if (!mongoose.Types.ObjectId.isValid(author)) {
        res.status(400).json({ error: "A valid author sales agent ID is required." });
        return;
      }
      if (!commentText) {
        res.status(400).json({ error: "Comment text is required." });
        return;
      }

      const [leadDoc, agentDoc] = await Promise.all([
        Lead.findById(leadId),
        SalesAgent.findById(author),
      ]);
      if (!leadDoc) {
        res.status(404).json({ error: "Lead not found." });
        return;
      }
      if (!canAccessLead(req.user!, leadDoc.salesAgent)) {
        res.status(403).json({
          error: "Sales Agents can only comment on leads assigned to them.",
        });
        return;
      }
      if (!agentDoc) {
        res.status(404).json({ error: "Author sales agent not found." });
        return;
      }

      const saved = await new Comment({
        lead: leadId,
        author,
        createdBy: req.user!._id,
        commentText,
      }).save();

      const populated = await Comment.findById(saved._id)
        .populate("lead")
        .populate("author");

      await logActivity({
        action: "comment.created",
        entityType: "comment",
        entityId: leadId,
        entityName: leadDoc.name,
        user: req.user!,
        summary: `${req.user!.name} commented on "${leadDoc.name}"`,
        metadata: {
          commentId: String(saved._id),
          preview: commentText.slice(0, 80),
        },
      });

      res.status(201).json(populated);
    } catch (error) {
      console.error("Error creating comment:", error);
      res.status(500).json({ error: "Failed to create comment." });
    }
  });

  router.delete(
    "/leads/:id/comments/:commentId",
    async (req: AuthedRequest, res: Response) => {
      try {
        const leadId = paramStr(req.params.id);
        const commentId = paramStr(req.params.commentId);
        if (
          !mongoose.Types.ObjectId.isValid(leadId) ||
          !mongoose.Types.ObjectId.isValid(commentId)
        ) {
          res.status(400).json({ error: "Invalid lead or comment ID." });
          return;
        }
        const [existing, leadDoc] = await Promise.all([
          Comment.findOne({ _id: commentId, lead: leadId }),
          Lead.findById(leadId),
        ]);
        if (!leadDoc) {
          res.status(404).json({ error: "Lead not found." });
          return;
        }
        if (!canAccessLead(req.user!, leadDoc.salesAgent)) {
          res.status(403).json({
            error: "You do not have permission to delete comments on this lead.",
          });
          return;
        }
        if (!existing) {
          res.status(404).json({ error: "Comment not found." });
          return;
        }
        const isOwner =
          existing.createdBy && String(existing.createdBy) === req.user!._id;
        if (req.user!.role !== "Admin" && !isOwner) {
          res.status(403).json({
            error: "You can only delete your own comments.",
          });
          return;
        }
        await Comment.findByIdAndDelete(commentId);
        await logActivity({
          action: "comment.deleted",
          entityType: "comment",
          entityId: leadId,
          entityName: leadDoc.name || "",
          user: req.user!,
          summary: `${req.user!.name} deleted a comment on "${leadDoc.name || "lead"}"`,
        });
        res.status(200).json({ deleted: true, _id: commentId });
      } catch (error) {
        console.error("Error deleting comment:", error);
        res.status(500).json({ error: "Failed to delete comment." });
      }
    }
  );

  // ==================== ACTIVITY LOG ====================

  router.get("/activity", async (req: AuthedRequest, res: Response) => {
    try {
      const entityType =
        typeof req.query.entityType === "string"
          ? req.query.entityType.trim()
          : "";
      const action =
        typeof req.query.action === "string" ? req.query.action.trim() : "";
      const leadId =
        typeof req.query.leadId === "string" ? req.query.leadId.trim() : "";
      const rawLimit = Number(req.query.limit);
      const limit =
        Number.isInteger(rawLimit) && rawLimit > 0 && rawLimit <= 200
          ? rawLimit
          : 100;

      const filter: Record<string, unknown> = {};
      if (["lead", "comment", "agent", "user"].includes(entityType)) {
        filter.entityType = entityType;
      }
      if ((VALID_ACTIVITY_ACTIONS as readonly string[]).includes(action)) {
        filter.action = action;
      }
      if (leadId && mongoose.Types.ObjectId.isValid(leadId)) {
        filter.entityId = leadId;
      }

      if (!isAdminUser(req.user)) {
        // Sales Agents only see activity on their own assigned leads or their own actions.
        if (entityType === "agent" || entityType === "user") {
          res.status(200).json([]);
          return;
        }
        const ownAgentId = getScopedAgentId(req.user);
        const ownedLeadIds = ownAgentId
          ? (await Lead.find({ salesAgent: ownAgentId }).select("_id").lean()).map(
              (l) => String(l._id)
            )
          : [];

        if (leadId && mongoose.Types.ObjectId.isValid(leadId)) {
          if (!ownedLeadIds.includes(leadId)) {
            res.status(403).json({
              error: "You do not have permission to view activity for this lead.",
            });
            return;
          }
        }

        const scopeFilter: Record<string, unknown> = {
          entityType: { $in: ["lead", "comment"] },
          $or: [
            { entityId: { $in: ownedLeadIds } },
            { actor: req.user!._id },
          ],
        };
        if (filter.entityType) {
          scopeFilter.entityType = filter.entityType;
        }
        if (filter.action) {
          scopeFilter.action = filter.action;
        }
        if (filter.entityId) {
          scopeFilter.entityId = filter.entityId;
        }

        const items = await ActivityLog.find(scopeFilter)
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean();
        res.status(200).json(items);
        return;
      }

      const items = await ActivityLog.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      res.status(200).json(items);
    } catch (error) {
      console.error("Error fetching activity log:", error);
      res.status(500).json({ error: "Failed to fetch activity log." });
    }
  });

  router.get("/leads/:id/activity", async (req: AuthedRequest, res: Response) => {
    try {
      const leadId = paramStr(req.params.id);
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(400).json({ error: "Invalid lead ID." });
        return;
      }
      const leadDoc = await Lead.findById(leadId).select("salesAgent");
      if (!leadDoc) {
        res.status(404).json({ error: "Lead not found." });
        return;
      }
      if (!canAccessLead(req.user!, leadDoc.salesAgent)) {
        res.status(403).json({
          error: "You do not have permission to view activity for this lead.",
        });
        return;
      }
      const items = await ActivityLog.find({ entityId: leadId })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      res.status(200).json(items);
    } catch (error) {
      console.error("Error fetching lead activity:", error);
      res.status(500).json({ error: "Failed to fetch lead activity." });
    }
  });

  // ==================== REPORTS ====================

  router.get("/report/last-week", async (req: AuthedRequest, res: Response) => {
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const filter: Record<string, unknown> = {
        status: "Closed",
        updatedAt: { $gte: sevenDaysAgo },
      };
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(200).json([]);
          return;
        }
        filter.salesAgent = ownAgentId;
      }
      const closedLeads = await Lead.find(filter).populate("salesAgent");
      res.status(200).json(closedLeads);
    } catch (error) {
      console.error("Error fetching last-week report:", error);
      res.status(500).json({ error: "Failed to fetch closed leads report." });
    }
  });

  router.get("/report/pipeline", async (req: AuthedRequest, res: Response) => {
    try {
      const rawFrom =
        typeof req.query.from === "string" ? req.query.from.trim() : "";
      const rawTo = typeof req.query.to === "string" ? req.query.to.trim() : "";
      const parseIsoDay = (value: string, endOfDay: boolean): Date | null => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const year = Number(value.slice(0, 4));
        if (year < 2000 || year > 2099) return null;
        const date = new Date(
          `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
        );
        if (Number.isNaN(date.getTime())) return null;
        if (date.toISOString().slice(0, 10) !== value) return null;
        return date;
      };
      const validFrom = parseIsoDay(rawFrom, false);
      const validTo = parseIsoDay(rawTo, true);
      if (rawFrom && !validFrom) {
        res.status(400).json({ error: "Invalid 'from' date. Use YYYY-MM-DD (2000–2099)." });
        return;
      }
      if (rawTo && !validTo) {
        res.status(400).json({ error: "Invalid 'to' date. Use YYYY-MM-DD (2000–2099)." });
        return;
      }
      if (validFrom && validTo && validFrom > validTo) {
        res.status(400).json({ error: "'From' date cannot be after 'To' date." });
        return;
      }

      let agentFilter: Record<string, unknown> = {};
      let leadFilter: Record<string, unknown> = {};
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(200).json({
            totalLeads: 0,
            pipelineCount: 0,
            closedCount: 0,
            totalValue: 0,
            pipelineValue: 0,
            closedValue: 0,
            weightedForecast: 0,
            avgTimeToClose: 0,
            closedLastWeekCount: 0,
            closedLastWeek: [],
            dateRange: {
              from: validFrom ? rawFrom : null,
              to: validTo ? rawTo : null,
            },
            byStatus: VALID_STATUSES.map((status) => ({
              status,
              count: 0,
              value: 0,
            })),
            bySource: VALID_SOURCES.map((source) => ({
              source,
              count: 0,
              value: 0,
            })),
            byAgent: [],
          });
          return;
        }
        agentFilter = { _id: ownAgentId };
        leadFilter = { salesAgent: ownAgentId };
      }

      if (validFrom || validTo) {
        const createdAtFilter: Record<string, Date> = {};
        if (validFrom) createdAtFilter.$gte = validFrom;
        if (validTo) createdAtFilter.$lte = validTo;
        leadFilter.createdAt = createdAtFilter;
      }

      const [agents, leads] = await Promise.all([
        SalesAgent.find(agentFilter).lean(),
        Lead.find(leadFilter).populate("salesAgent").lean(),
      ]);

      const totalLeads = leads.length;
      const closedLeads = leads.filter((l) => l.status === "Closed");
      const openLeads = leads.filter((l) => l.status !== "Closed");
      const closedCount = closedLeads.length;
      const pipelineCount = totalLeads - closedCount;
      const valOf = (l: Record<string, unknown>) =>
        Math.max(0, Number(l.dealValue) || 0);
      const totalValue = leads.reduce((sum, l) => sum + valOf(l), 0);
      const closedValue = closedLeads.reduce((sum, l) => sum + valOf(l), 0);
      const pipelineValue = openLeads.reduce((sum, l) => sum + valOf(l), 0);
      const weightedForecast = Math.round(
        openLeads.reduce((sum, l) => {
          const weight =
            STAGE_WEIGHTS[l.status as (typeof VALID_STATUSES)[number]] ?? 0.1;
          return sum + valOf(l) * weight;
        }, 0)
      );
      const avgTimeToClose =
        totalLeads > 0
          ? Number(
              (
                leads.reduce(
                  (sum, l) => sum + (Number(l.timeToClose) || 0),
                  0
                ) / totalLeads
              ).toFixed(1)
            )
          : 0;

      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const closedLastWeek = closedLeads.filter((l) => {
        const ref = new Date(
          (l.closedAt as Date | string | undefined) ||
            (l.updatedAt as Date | string | undefined) ||
            0
        ).getTime();
        return ref >= sevenDaysAgo;
      });

      const byStatus = VALID_STATUSES.map((status) => {
        const group = leads.filter((l) => l.status === status);
        return {
          status,
          count: group.length,
          value: group.reduce((sum, l) => sum + valOf(l), 0),
        };
      });

      const bySource = VALID_SOURCES.map((source) => {
        const group = leads.filter((l) => l.source === source);
        return {
          source,
          count: group.length,
          value: group.reduce((sum, l) => sum + valOf(l), 0),
        };
      });

      const byAgent = agents.map((agent) => {
        const typed = agent as unknown as {
          _id: unknown;
          name: string;
          email: string;
          avatar?: string;
        };
        const agentLeads = leads.filter((l) => {
          if (!l.salesAgent) return false;
          if (typeof l.salesAgent === "object" && "_id" in l.salesAgent) {
            return (
              String((l.salesAgent as { _id: unknown })._id) === String(typed._id)
            );
          }
          return String(l.salesAgent) === String(typed._id);
        });
        const closedGroup = agentLeads.filter((l) => l.status === "Closed");
        const closed = closedGroup.length;
        return {
          _id: String(typed._id),
          name: typed.name,
          email: typed.email,
          avatar: typed.avatar || "",
          total: agentLeads.length,
          closed,
          open: agentLeads.length - closed,
          winRate:
            agentLeads.length > 0
              ? Math.round((closed / agentLeads.length) * 100)
              : 0,
          totalValue: agentLeads.reduce((sum, l) => sum + valOf(l), 0),
          closedValue: closedGroup.reduce((sum, l) => sum + valOf(l), 0),
        };
      });

      res.status(200).json({
        totalLeads,
        pipelineCount,
        closedCount,
        totalValue,
        pipelineValue,
        closedValue,
        weightedForecast,
        avgTimeToClose,
        closedLastWeekCount: closedLastWeek.length,
        closedLastWeek,
        dateRange: {
          from: validFrom ? rawFrom : null,
          to: validTo ? rawTo : null,
        },
        byStatus,
        bySource,
        byAgent,
      });
    } catch (error) {
      console.error("Error fetching pipeline report:", error);
      res.status(500).json({ error: "Failed to fetch pipeline report." });
    }
  });

  return router;
};

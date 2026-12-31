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
  "comment.created",
  "comment.deleted",
  "agent.created",
  "agent.deleted",
  "user.registered",
] as const;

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
      if (!Number.isInteger(timeToClose) || timeToClose <= 0) {
        res
          .status(400)
          .json({ error: "Time to close must be a positive integer." });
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
        metadata: { status, priority, source, salesAgentName: agentDoc.name },
      });

      res.status(201).json(populated);
    } catch (error) {
      console.error("Error creating lead:", error);
      res.status(500).json({ error: "Failed to create lead." });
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
        if (!Number.isInteger(ttc) || ttc <= 0) {
          res
            .status(400)
            .json({ error: "Time to close must be a positive integer." });
          return;
        }
        if (ttc !== current.timeToClose)
          changedFields.push(`time to close to ${ttc}d`);
        updates.timeToClose = ttc;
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
      let agentFilter: Record<string, unknown> = {};
      let leadFilter: Record<string, unknown> = {};
      if (!isAdminUser(req.user)) {
        const ownAgentId = getScopedAgentId(req.user);
        if (!ownAgentId) {
          res.status(200).json({
            totalLeads: 0,
            pipelineCount: 0,
            closedCount: 0,
            avgTimeToClose: 0,
            closedLastWeekCount: 0,
            closedLastWeek: [],
            byStatus: VALID_STATUSES.map((status) => ({ status, count: 0 })),
            bySource: VALID_SOURCES.map((source) => ({ source, count: 0 })),
            byAgent: [],
          });
          return;
        }
        agentFilter = { _id: ownAgentId };
        leadFilter = { salesAgent: ownAgentId };
      }

      const [agents, leads] = await Promise.all([
        SalesAgent.find(agentFilter).lean(),
        Lead.find(leadFilter).populate("salesAgent").lean(),
      ]);

      const totalLeads = leads.length;
      const closedLeads = leads.filter((l) => l.status === "Closed");
      const closedCount = closedLeads.length;
      const pipelineCount = totalLeads - closedCount;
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

      const byStatus = VALID_STATUSES.map((status) => ({
        status,
        count: leads.filter((l) => l.status === status).length,
      }));

      const bySource = VALID_SOURCES.map((source) => ({
        source,
        count: leads.filter((l) => l.source === source).length,
      }));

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
        const closed = agentLeads.filter((l) => l.status === "Closed").length;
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
        };
      });

      res.status(200).json({
        totalLeads,
        pipelineCount,
        closedCount,
        avgTimeToClose,
        closedLastWeekCount: closedLastWeek.length,
        closedLastWeek,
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

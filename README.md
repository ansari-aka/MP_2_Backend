# Anvaya CRM — Full-Stack Lead Management Platform

A full-stack sales CRM connecting the **MP_2_Frontend** React experience with the **MP_2_Backend** Express REST API, upgraded with cohesive typography, interactive pipeline views, live analytics charts, and instant seeded fallback storage when MongoDB is not configured.

## Key Features

- **Sales Pipeline Overview**: Live KPI strip (Total Leads, In Pipeline, Closed Deals, Avg. Time to Close), stage distribution bars, instant segmented status filtering, and search.
- **Full Lead CRUD**: Create, inspect, edit, and delete leads with validation across `name`, `source`, `salesAgent`, `status`, `priority`, `timeToClose`, and reusable `tags`.
- **Leads by Status (Board & List)**: Switch between a stage-by-stage board with inline status progression and a URL-synced filtered table view.
- **Leads by Sales Agent**: Track individual workload, open deals, average close window, and win rates per agent.
- **Comments & Activity Thread**: Post and view timestamped notes on any lead, linked to sales agent authors.
- **Sales Agents Directory**: Add and safely remove sales agents (prevents orphaned leads with clear conflict feedback).
- **Pipeline Reports**: Interactive Recharts visualizations (Closed vs. Active Pipeline, Leads by Sales Agent, Status Distribution, Acquisition Source breakdown, and Closed in the Last 7 Days).
- **CSV Export**: Export any filtered lead view directly from the browser.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, Lucide React
- **Backend**: Express 5, TypeScript (`server.ts` / `server/api.ts`), Mongoose 8 models (`/models/*`)
- **Dual Storage Mode**: Connects automatically to MongoDB when `MONGODB` is set in `.env`. Without `MONGODB`, runs seamlessly on an in-memory pre-seeded dataset with identical `_id` shapes and API contracts so every feature works immediately out of the box.

## REST API Endpoints

All endpoints are served under `/api` (and also available from the standalone `index.js` entry point):

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | API health and active storage mode |
| `GET` | `/api/agents` | List all sales agents |
| `POST` | `/api/agents` | Create a new sales agent |
| `DELETE` | `/api/agents/:agentId` | Delete a sales agent (requires zero assigned leads) |
| `GET` | `/api/leads` | List leads (supports `salesAgent`, `status`, `source`, `priority`, `tag`, `search`) |
| `POST` | `/api/leads` | Create a new lead |
| `GET` | `/api/leads/:leadId` | Get a single populated lead |
| `PATCH` / `POST` / `PUT` | `/api/leads/:leadId` | Update a lead (auto-manages `updatedAt` and `closedAt`) |
| `DELETE` | `/api/leads/:leadId` | Delete a lead and its comments |
| `GET` | `/api/leads/:id/comments` | List comments for a lead |
| `POST` | `/api/leads/:id/comments` | Add a comment to a lead |
| `GET` | `/api/tags` | List reusable tags |
| `POST` | `/api/tags` | Create a tag |
| `GET` | `/api/report/last-week` | Leads closed in the trailing 7 days |
| `GET` | `/api/report/pipeline` | Aggregated pipeline analytics |

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Optionally set `MONGODB=<your-mongodb-uri>` in `.env` to persist data in MongoDB.

## Scripts

- `npm run dev` — Starts Express + Vite middleware on port `3000`
- `npm run build` — Builds the production frontend bundle (`dist/`)
- `npm run start` — Starts the production server serving `dist/` and `/api`
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`)

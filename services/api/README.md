# CounselFlow Express API

The React/Vite candidate app calls this Node/Express service. Strategy generation and
conflict rules use the existing deterministic engine. MongoDB stores the most recent
server audit per anonymous workspace and immutable locked snapshots.

## Run

From repository root, use Node 24, `npm ci`, `npm run contracts:build`, and set
`MONGODB_URI` to a MongoDB connection string. Start the API with `npm run dev:api`
and the frontend with `npm run dev` in another terminal. Vite proxies `/api` to
`http://localhost:4000`. In production set `VITE_API_URL` in the frontend build to
the public API origin, and `FRONTEND_ORIGIN` on the API to the frontend origin.

`npm run api:test` exercises generation, forged-fact rejection, re-audit, server
lock validation and token-restricted snapshot retrieval using in-memory collection
fakes. `npm run check` runs these tests and the frontend checks.

## Endpoints

- `GET /api/health`
- `POST /api/strategy/generate`
- `POST /api/strategy/audit`
- `POST /api/strategy/lock`
- `GET /api/strategy/lock/:id` — requires the workspace token used to lock it.
- `DELETE /api/workspace` — removes that token's saved audits and locked snapshots; idempotent.

This MVP uses an anonymous random workspace token stored in browser localStorage.
Possession of that token grants access to its snapshot; do not put real sensitive
candidate information into a shared browser. Anonymous workspace deletion is available in the UI. A browser reset or lost token
cannot recover or erase server records; authentication and a retention policy remain
necessary before broader use with real sensitive candidate data.

# Chymera

Chymera is a full-stack AI assistant. The frontend and backend remain separate Node.js apps with independent dependencies, scripts, and deployment roots.

## Repository layout

```text
frontend/  React app, frontend tests, Netlify/Vercel configuration
backend/   Express API, backend tests, Railway Procfile
```

## Requirements

- Node.js 22.x (used for validation; the existing frontend dependency tree does not support Node 26)
- npm
- Service credentials for Groq, Google AI, Tavily, Mem0, and Supabase to use the live API

## Install

Install each app independently from its own directory:

```bash
cd backend
npm ci

cd ../frontend
npm ci
```

Each app includes an `.npmrc` setting to keep npm's peer-dependency handling compatible with its existing dependency tree.

## Configure environment

Copy `backend/.env.example` to `backend/.env` and add credentials for the services you use. Copy `frontend/.env.example` to `frontend/.env.local`; set the API URL to `http://localhost:8080` for local development and provide the Supabase project URL and anon key.

Never commit `.env` or `.env.local` files. The example files contain placeholders only.

## Run, build, and test

Run each app from its own directory:

```bash
# Terminal 1: API
cd backend
npm start
```

```bash
# Terminal 2: frontend
cd frontend
npm start
```

Run builds and tests from the repository root:

```bash
npm --prefix backend run build
npm --prefix backend test
npm --prefix frontend run build
npm --prefix frontend test -- --watchAll=false
```

The backend runs on port 8080 by default; the React development server runs on port 3000. The backend is plain Node.js, so its build script checks the server entry point for syntax errors rather than emitting compiled files.

## Deployment

The app deployment files live with their respective apps: Netlify and Vercel configuration is in `frontend/`; the Railway `Procfile` is in `backend/`. No GitHub Actions workflows were present in either source repository.

Manual hosting-dashboard settings after moving to the monorepo:

- **Netlify:** use `frontend` as the base directory; use `npm run build` as the build command and `build` as the publish directory. `frontend/netlify.toml` sets the base and build settings.
- **Vercel:** set the project Root Directory to `frontend`; use the React build output directory `build`.
- **Railway:** set the service Root Directory to `backend`; use `npm start` (or the included `Procfile`).
- Update any saved repository selection or GitHub integration in each host to point to the new monorepo after it is created. Keep required environment variables configured in the hosting dashboard; do not copy local `.env` files.

## History

Both apps' original commit histories are retained in this repository. The frontend is relocated under `frontend/`; the backend was imported under `backend/` with Git subtree, without squashing its history.

# RentFlow Pro

Unified rental management suite built on Next.js 14 (App Router) with one shared product workspace:

- Tenant directory and profile management
- Invoice Studio with meter-based billing and dues
- Quick Receipt generator with QR and export
- Maintenance + unpaid tracking
- Reports, trends, and top-tenant analytics

`/dashboard`, `/invoice`, and `/receipt` now open the same unified app surface with contextual defaults.

## Tech Stack

- Next.js 14 (App Router)
- React 18
- Firebase Web SDK
- Tailwind + shadcn-style reusable UI components (`components/ui/*`)
- QR code + export utilities: `qrcode`, `html2canvas`, `jspdf`

## Data Interconnection

The app uses a single state model and key:

- `rentflow_app_v2` (property, tenants, invoices, receipts, monthly, unpaid, maintenance)

Backend persistence:

- `GET /api/workspace?workspaceId=<id>`
- `PUT /api/workspace?workspaceId=<id>`

The API stores workspace data server-side in `data/workspaces.json`.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (auto-redirects to `/dashboard`).

## Build Check

```bash
npm run lint
npm run build
```

## Firebase

Firebase config is wired in:

- `lib/firebase.js` (project config)
- `components/FirebaseProvider.js` (auth session)
- `components/RentflowWorkspace.js` (frontend state + backend sync)
- `app/api/workspace/route.js` (backend API persistence)

Auth controls are in the top navbar (Google Sign-In / Sign-Out).

## Deploy (Firebase Hosting)

```bash
npm install -g firebase-tools
firebase login
firebase init
firebase deploy
```

# Birth Monitoring System — Web Portal (`ap-silang`)

Offline-capable Progressive Web App (PWA) for the **Birth Monitoring System (BMS)** serving Silang Rural Health Units (RHUs), Barangay Health Stations (BHS), healthcare providers, and municipal SuperAdmins.

## Overview

The web portal provides two primary operational domains:

- **Clinic Healthcare Provider Portal (`/dashboard/*`)**: Maternal record management, prenatal vitals tracking, Clinical Decision Support System (CDSS) risk triage, laboratory screenings, prescriptions, delivery logging, appointment scheduling, inter-clinic referrals, QR patient intake, and real-time mother-staff messaging.
- **Municipal SuperAdmin Portal (`/superadmin/*`)**: Multi-tenant RHU and BHS facility management, staff roster and transfers, read-only maternal record oversight, municipal health reports, database maintenance, and security audit logs.
- **Public & Gateway Routes**: Secure clinical referral handover (`/referral/:identifier`) and read-only shared pregnancy journey (`/shared-journey/:token`, `/m/:token`).

## Tech Stack

- **Framework**: React 19, TypeScript, Vite
- **UI & Styling**: Tailwind CSS v4, shadcn/ui, Radix UI, Lucide React, Recharts, React Big Calendar
- **Forms & Validation**: React Hook Form, Zod
- **Offline-First & PWA**: Dexie (IndexedDB), `vite-plugin-pwa`, custom outbox sync engine (`src/lib/sync/silangSyncEngine.ts`)
- **Real-Time & QR**: Socket.IO Client, `html5-qrcode`

## Project Structure

```text
src/
├── components/        # Shared UI primitives & cached-data banners
├── context/           # SocketContext & global providers
├── features/
│   ├── auth/          # Clinic login, SuperAdmin login, legal governance modals
│   ├── calendar/      # Appointment calendar & closed-dates management
│   ├── dashboard/     # Clinic & SuperAdmin layouts, overviews, facility/staff pages
│   ├── maternal-records/ # Patient roster, profile, vitals, labs, deliveries, prescriptions
│   ├── messages/      # Real-time mother-staff messaging
│   ├── referrals/     # Inter-clinic referrals & Referral Gateway
│   ├── settings/      # Facility settings
│   ├── shared-journey/# Read-only mother-shared pregnancy journey
│   └── team/          # Staff management & profiles
├── hooks/             # Custom React hooks (e.g., PWA install)
└── lib/               # Dexie DB, sync engine, offline prefetch, CDSS risk engine
```

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Create a `.env` file in `ap-silang/` with the required API base URL and client configuration variables.

3. **Run the development server**

   ```bash
   npm run dev
   ```

## Available Scripts

| Script | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server with HMR |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run preview` | Preview production build locally |
| `npm run typecheck` | Run TypeScript compiler check without emitting files |
| `npm run lint` | Run ESLint across the codebase |
| `npm run format` | Format TypeScript/TSX files with Prettier |

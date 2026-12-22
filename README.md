# Forge

Forge is a gym management web app. Each gym gets its own private workspace, with a separate dashboard for the owner, the trainers and the members.

## What each role can do

| Role | Main features |
| --- | --- |
| **Owner** | Members, trainers, leads, revenue, renewals, schedule, attendance, challenges, analytics, reports, notifications, member import and export, gym settings and the Forge subscription |
| **Trainer** | Clients, leads, workout and diet builders, progress tracking and photos, sessions, messages |
| **Member** | Workout log, calories, diet plan, QR check-in, sessions, points and leaderboards, challenges, weekly goal, progress, refer a friend |
| **Forge admin** | One page at `/admin`: see all gyms, add a gym, mark a founding gym, change a gym's member limit |

### Accounts

- Gym owners don't sign up. The Forge admin adds the gym, and the owner gets a login by email.
- Owners add their trainers and members. A trainer or member who signs up is linked to the record with the same email address.
- One person belongs to one gym.
- Everyone accepts the terms and privacy policy. Members also agree to the use of their health data; progress photos are a separate, optional choice.
- Members under 18 can't use the app until the gym records a parent's signed consent.

## Tech stack

React 19, Vite 7, JavaScript (JSX), React Router 7, Supabase (Postgres, Auth, Realtime, Edge Functions), Recharts, Framer Motion, Lucide icons and jsQR. Hosted on Vercel.

## Run it locally

```bash
npm install
cp .env.example .env
npm run dev
```

Set these in `.env`, from your Supabase project's API settings:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Public (anon) key. Never use the service role key here |

**Demo mode:** leave both values empty. The app then uses local demo accounts, starts with no data and saves almost nothing. The admin page isn't available.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | Run ESLint |

## Supabase setup

1. Run `supabase/schema.sql` in the Supabase SQL Editor. It creates the tables, functions and row-level security policies, and is written to be safe to run again.
2. Deploy the Edge Functions in `supabase/functions/`:

   | Function | Purpose |
   | --- | --- |
   | `create-gym-account` | Admin adds a gym and its owner |
   | `create-member-account` | Owner creates a member's login |
   | `change-account-email` | Owner changes a member's or trainer's login email |
   | `create-subscription` | Owner starts the gym's Forge subscription |
   | `razorpay-webhook` | Receives payment events from Razorpay. Deploy with JWT verification off; it checks Razorpay's signature instead |

3. Add the Edge Function secrets: `RESEND_API_KEY`, `FROM_EMAIL` (optional), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_MONTHLY`, `RAZORPAY_PLAN_YEARLY` and `RAZORPAY_WEBHOOK_SECRET`.
4. To create the Forge admin, set `role` to `admin` and `gym_id` to null on that login's row in `profiles`, from the SQL Editor.

### Data separation and billing

- Every gym's data is separated by `gym_id` and enforced by row-level security in the database.
- A gym whose trial or subscription has lapsed becomes read-only. This is also enforced by the database.

### Database checks

There is no automated test suite. Two SQL scripts check the database rules. Each one creates temporary data, reports its results as an error message and rolls everything back:

- `supabase/gym_isolation_check.sql`: gym separation, roles, points, leads and billing rules
- `supabase/accounts_and_consent_check.sql`: admin access, gym creation, consent, photos, owner alerts and small-gym leaderboards

## Project structure

```
src/
  App.jsx        Routes and role checks
  context/       Signed-in user (AuthContext) and app data (AppContext)
  services/      Supabase reads, writes and field mapping
  pages/         Screens, grouped by owner, trainer and member
  components/    Shared UI
  utils/         Dates, reports, leads, goals, CSV import
  data/          Legal texts and reference data
supabase/
  schema.sql     Tables, functions and security policies
  functions/     Edge Functions
```

## Not finished yet

- Razorpay billing is built but not yet tested with real test keys.
- The terms and privacy texts are drafts awaiting legal review.
- WhatsApp messages are not built.

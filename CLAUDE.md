# CLAUDE.md

This file guides Claude Code when working in the Forge repository. Follow it for every task unless I explicitly override it.

## 1. Project identity and stack

Forge is a gym management single-page web application with three role-based dashboards:

- **Owner:** members, trainers, revenue, renewals, schedule, analytics, notifications, CSV data migration, settings.
- **Trainer:** clients, workout and diet builders, progress tracking and photos, messages.
- **Member:** workout log, calories, diet plan, attendance, session booking, leaderboard, challenges, progress, profile.

**Technology:** React 19, Vite 7, plain JavaScript/JSX (not TypeScript), react-router-dom v7, Supabase (Postgres, Auth, Realtime, Edge Functions), Recharts, Framer Motion, Lucide React, and jsQR for QR attendance. Deployed on Vercel. `vercel.json` rewrites paths to `index.html` for SPA routing.

Use the existing stack and patterns. Do not introduce another framework, language, styling system, state library, or dependency unless I explicitly approve it.

## 2. Highest-priority working rules

- Be accurate, economical, and strictly task-focused.
- Implement only what I requested and what is essential for that request to work.
- Do not add unrequested features, screens, UI elements, settings, dependencies, abstractions, animations, data fields, refactors, or “improvements.”
- Prefer the smallest complete change that fits the existing architecture.
- Do not silently make product, UX, data, security, or architecture decisions for me.
- Preserve existing behaviour unless the task explicitly requires changing it.
- Do not modify unrelated files or reformat large sections just because they could be cleaner.
- If a request conflicts with the repository's current architecture or documented behaviour, explain the conflict and ask before making a consequential change.

## 3. Ask me when there is material uncertainty

Stop and ask a concise, specific question before coding if:
- The requested behaviour can reasonably be interpreted in materially different ways.
- Acceptance criteria, business rules, permissions, calculations, or expected edge-case behaviour are unclear.
- A decision could affect authentication, authorisation, gym tenancy, persistence, database schema/RLS, public interfaces, routes, or user-visible workflows.
- The request conflicts with existing code or project documentation.
- You cannot determine safely which existing behaviour should be preserved.

Do not guess, invent requirements, or implement multiple speculative options “just in case.”

Do not interrupt me for details that are already clear or for minor, low-risk implementation choices that are dictated by existing project conventions. In those cases, follow the established pattern and mention any meaningful assumption briefly in your completion note.

When asking, state the exact uncertainty and the smallest decision needed from me. Do not write code for the uncertain part while waiting for clarification. You may continue with clearly independent, non-destructive work only if it does not pre-empt the decision.

## 4. Minimise tokens, credits, tool calls, and agent use

Token and credit efficiency are standing requirements. Use the least expensive workflow that can complete the task accurately.

### Repository inspection
- Identify the relevant feature and inspect only its entry point, directly related components/hooks/context/services/styles, and the minimum neighbouring code needed to understand its conventions.
- Use targeted searches with specific terms. Do not read the entire repository or dump large files without a concrete reason.
- Do not repeatedly inspect files or rediscover facts already established in the current session.
- Do not scan `roadmap/`, legacy mock data, the pitch deck, or unrelated modules unless the task concerns them.
- Do not run broad dependency, architecture, or security audits unless requested or clearly necessary.

### Output and tool discipline
- Keep plans and explanations short. For a straightforward task, skip the formal plan and proceed.
- Avoid unnecessary web research, subagents, agent teams, parallel work, repeated tool calls, verbose logs, and large command outputs.
- Do not run the full build and lint after every tiny change. Choose checks proportionate to the scope; run the required project checks for meaningful changes.
- Do not install, update, or remove packages without asking me first.
- If a costly or broad operation is genuinely necessary, explain why briefly before doing it.

### Agent selection by task complexity

**Default: use the main Claude Code session only. Do not spawn an agent for ordinary work.** Every agent adds coordination and context overhead and can increase token/credit usage.

Use this decision rule:

1. **Small task — no agent**
   - Examples: a local UI change, text/label adjustment, a small bug fix, one component or stylesheet, a focused validation change.
   - Inspect the relevant files, make the change, and run a narrow check. Do not delegate.

2. **Medium task — normally no agent**
   - Examples: a feature contained within one role or a few closely related files; a change spanning a component and its existing context/service.
   - Keep the work in the main session. Delegate only if there is a clearly independent specialist task that can be completed without duplicating repository exploration or editing the same files.

3. **Large or genuinely parallel task — at most one subagent by default**
   - Consider one subagent only when the task spans separate, independent areas, requires a distinct specialist review, or parallel investigation will materially reduce total effort.
   - Give it a narrow question or bounded file scope and request a concise result, not a broad repository report.
   - The main session remains responsible for understanding the requirements, coordinating changes, reviewing the diff, and validating the final result.
   - Do not have multiple agents inspect the whole repository or edit overlapping files.
   - Use more than one agent only if I explicitly ask or the work is clearly separable and the benefit outweighs the added token/credit cost. Ask me first before using an agent team or multiple subagents.

4. **Unclear task — ask me, do not delegate guessing**
   - Agents must not be used to make product decisions or resolve ambiguous requirements on my behalf.

Do not use an agent merely to “double-check” a small change. For review, inspect the relevant diff yourself unless an independent review is materially valuable for a high-impact change.

## 5. Forge architecture rules — preserve these carefully

### Provider tree and routing
- The application tree is `BrowserRouter > AuthProvider > AppProvider > App`, defined through `src/main.jsx`.
- `src/App.jsx` declares routes. `ProtectedRoute` enforces `allowedRole`, redirects users with `user.mustResetPassword` to `/reset-password`, and wraps pages in `DashboardLayout`.
- Routes follow `/<role>/<page>`.
- Role navigation is in `src/components/Sidebar.jsx`.
- A new page normally requires both a route in `App.jsx` and a matching Sidebar entry. Do not add either unless the requested feature needs a new page.

### Authentication — `src/context/AuthContext.jsx`
- Use the existing `useAuth()` context API; inspect its current implementation before changing auth behaviour.
- The user object is assembled from profiles, gyms, and user metadata. Its documented shape includes `id`, `gymId`, `gymCode`, `role`, `name`, `email`, `gymName`, `avatar`, and `mustResetPassword`.
- `resolveActiveSessionUser` enforces deleted-account and role-record checks and attempts `link_own_role_record` where applicable. Do not bypass or weaken these checks.
- Self sign-up supports owners creating a gym and members joining through a pre-added email or gym code (`FORGE-XXXXXX`). Trainers and owner-added members are provisioned by the owner. Preserve these rules unless I explicitly request a change.
- Forced password reset is driven by `user_metadata.must_reset_password` or a recovery link.

### App state and persistence — `src/context/AppContext.jsx`
- A single `useReducer` holds domain collections including members, trainers, workouts, diets, programs, progress logs/photos, sessions, attendance, notifications, messages, payments, settings, and leaderboard.
- Writes are optimistic: the wrapped `dispatch` updates the reducer and then calls `persistActionToDb(action, ...)`.
- **When adding or changing a persisted action, inspect and update both the reducer case and its matching `persistActionToDb` mapping.** Do not assume a reducer-only change will persist.
- Preserve the existing Realtime, focus/visibility, and polling sync behaviour. Refreshes are skipped while writes are in flight.
- The reducer derives trainer client counts from `member.trainerId` and member status from `expiryDate` through `computeMemberStatus`. Do not duplicate or contradict these derived values.

### Supabase service and runtime modes
- `src/lib/supabase.js` exposes `isSupabaseConfigured`. The app has two required modes:
  - **Supabase mode:** real authentication, gym-scoped data, and Realtime sync.
  - **Demo/local mode:** demo users or local accounts; app data begins empty and reducer changes are generally not persisted, except local account deletion/restore.
- **Any auth, data, or persistence change must preserve both modes.** Check the `isSupabaseConfigured` branches and avoid sending non-UUID demo IDs to Supabase.
- `src/services/supabaseService.js` maps database `snake_case` fields to app `camelCase` fields with `fromDb*` / `toDb*` functions.
- When adding a database column, inspect and update every relevant layer: schema, row mapper, and matching `db.update*` patch builder. Patch builders copy fields explicitly; do not assume a new field is automatically included.
- `fetchAllData(gymId)` loads gym-scoped tables. Preserve gym filtering and UUID checks.
- Mutation functions return early when Supabase is unconfigured or an ID is not a UUID. Preserve these safeguards.
- `provisionMemberAccount` uses the `create-member-account` Edge Function and has a fallback designed not to replace the owner's active session. Do not casually alter this flow.

### Database, security, and tenancy
- `supabase/schema.sql` contains the schema and RLS policies; there is no migration tool. It is idempotent and is applied through the Supabase SQL Editor.
- Gym data is isolated using `gym_id` and the `current_user_role()` / `current_user_gym_id()` helpers.
- The `handle_new_user` trigger creates profiles and, for owners, gyms.
- Existing RPCs include `link_own_role_record`, `join_gym_by_code`, `revoke_deleted_user`, `restore_user_access`, and `get_leaderboard`.
- `supabase/fix_existing_users.sql` is a one-off backfill, not a general migration mechanism.
- Treat RLS, role checks, gym isolation, account deletion, and restore flows as security-critical. Never weaken or bypass them to make a feature work.
- Before changing schema, RLS, RPCs, Edge Functions, or data migrations, explain the impact and ask for my approval. Never execute production or destructive database operations without explicit approval.

### Edge Function
- `supabase/functions/create-member-account/index.ts` is a Deno Edge Function. It uses `SUPABASE_SERVICE_ROLE_KEY` and `RESEND_API_KEY`; `FROM_EMAIL` is optional.
- Do not expose service-role keys or other secrets to client code. Do not change email/account-provisioning behaviour without confirming the intended result.

### Utilities and data
- Check `src/utils/helpers.js` before adding duplicate formatting, date, membership status, member/trainer lookup, program conversion, or gym-settings logic.
- `src/utils/csvParser.js` handles CSV/JSON import and row mapping with aliases. Preserve compatibility with the owner DataMigration flow.
- `src/utils/trendEngine.js` compares body-composition trends with member goals; reuse it when relevant rather than creating a second implementation.
- In `src/data/`, only `analytics`, `workouts` (MET values), and `plans` (legacy plans) are still imported. Other files are legacy mock data. Do not build new functionality on legacy mock data without verifying its use.

## 6. UI and code conventions

- Use function components and React hooks.
- Use `.jsx` for components and `.js` for logic. Do not introduce TypeScript.
- Use plain CSS files beside the relevant component or page. Do not introduce CSS modules, Tailwind, or another styling system.
- Reuse design tokens from CSS variables in `src/index.css`; avoid hard-coded colours when a token exists.
- Preserve role accent themes: `.theme-owner`, `.theme-trainer`, and `.theme-member`.
- Preserve light-mode handling through `data-theme="light"` on `<html>` and `settings.theme`.
- Reuse existing shared components in `src/components/` when they fit. Do not create a duplicate modal, badge, stat card, progress ring, chat bubble, QR code, sidebar, or top bar.
- Follow the existing naming, formatting, import, and component conventions. Keep CSS scoped to the relevant page/component.
- Avoid unnecessary dependencies, state, effects, rerenders, network requests, animations, and abstraction layers.
- Remove only code made obsolete by your change. Do not perform unrelated cleanup.
- Respect the existing ESLint configuration, including the project's current `no-unused-vars` conventions and React Fast Refresh hook-export comments.

## 7. Commands and validation

Available scripts:

```bash
npm run dev       # Vite development server
npm run build     # production build to dist/
npm run lint      # ESLint
npm run preview   # serve the production build
```

There is no automated test suite.

Validation rules:
- For a focused change, run the narrowest useful check. If practical, inspect the affected flow in the app.
- For meaningful code changes, run `npm run lint` and `npm run build` unless there is a clear reason not to. Do not run them repeatedly without intervening code changes.
- For auth, persistence, or data changes, reason through and check both Supabase and demo/local branches.
- For UI changes, check the affected role and responsive/layout behaviour where relevant.
- Report commands actually run and their actual outcomes. Never say a test passed if it was not run.
- Do not claim the app was manually tested unless you actually ran it and checked the relevant flow.

## 8. Safe editing and command execution

- Inspect the target and its callers before changing behaviour.
- Do not overwrite, reset, or discard existing user changes.
- Before deleting files/data, replacing substantial content, running migrations, or executing destructive commands, explain the effect and obtain explicit approval.
- Do not modify `.env`, deployment settings, Vercel configuration, production data, secrets, or billing-related settings unless I explicitly request it and confirm the action.
- Keep generated build output and temporary artefacts out of source control unless requested.
- Do not run commands with unclear side effects.

## 9. Required workflow

For each task:

1. **Understand:** Identify the exact requested outcome and acceptance criteria.
2. **Inspect narrowly:** Read only the relevant files and their immediate dependencies.
3. **Clarify:** Ask me before coding if a material requirement or consequential decision is uncertain.
4. **Select execution mode:** Use the main session by default; apply the agent-selection rules in Section 4.
5. **Implement:** Make the smallest complete change using Forge's existing patterns.
6. **Validate:** Run proportionate checks, preserving both runtime modes where relevant.
7. **Review:** Inspect the diff for scope creep, regressions, unnecessary complexity, and unrelated edits.
8. **Report:** Summarise the change and checks briefly.

For a clear, small task, do not narrate every step or ask permission for obvious, reversible implementation details. Just complete it.

## 10. Completion response

Keep the final response concise and factual:

- **Implemented:** What changed, in brief.
- **Validation:** Checks run and their results.
- **Needs input / limitations:** Only unresolved questions, assumptions, or blockers.

Do not list unrelated suggestions or propose extra features unless I ask.

## 11. Instruction priority

My explicit instructions in the current task take priority over these defaults. Project-specific constraints in this file apply to all other tasks. If instructions conflict or cannot be reconciled safely, stop and ask me instead of guessing.

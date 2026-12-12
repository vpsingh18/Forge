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

### Automatic agent, skill, plugin, and MCP selection

**Default: the main Claude Code session handles the task.** Specialist agents and tools are available for automatic selection, not mandatory execution. Select them only when they materially improve accuracy or reduce total effort.

The user should be able to describe a task in ordinary language. Do not require the user to name an agent, plugin, skill, MCP server, or tool.

### Automatic specialist delegation

Use the available project subagents in `.claude/agents/` automatically when their descriptions match the task and delegation provides a meaningful benefit.

- Do not require the user to explicitly name an agent.
- Use the smallest number of relevant specialists.
- Respect each agent's declared tool restrictions and responsibilities.
- Do not delegate small or straightforward tasks.
- The main session remains responsible for decisions, implementation coordination, final review, and validation.
- If a suitable agent is unavailable, continue in the main session when safe.
- Never claim an agent was used unless it was actually invoked.

#### Complexity-based execution

1. **Small tasks — main session only**
   - Examples: text or label changes, a local CSS adjustment, a small bug fix, one component, a focused validation.
   - Do not spawn subagents.
   - Do not perform broad documentation research or repository scans.
   - Make the smallest relevant change and run a narrow check.

2. **Medium tasks — main session by default**
   - Examples: a feature contained within one role or a few closely related files.
   - Use the main session unless a specialist provides a clear benefit.
   - At most one specialist subagent by default.
   - Avoid parallel work when tasks share files or require the same context.

3. **Large tasks — selective delegation**
   - Examples: changes spanning multiple independent modules, complex cross-role workflows, or substantial authentication/data-flow work.
   - The main session remains responsible for requirements, architecture, coordination, final review, and validation.
   - Use one or two relevant specialists only when their work is genuinely separable and the expected benefit exceeds the token/context overhead.
   - Do not have agents independently scan the entire repository.
   - Do not let multiple agents edit overlapping files.
   - Use more agents only when the user explicitly requests it or approves a clear justification.

4. **Unclear tasks — ask the user**
   - Do not delegate ambiguity or ask agents to invent product decisions.
   - Ask the smallest specific question needed before implementing any materially uncertain behaviour.

#### Forge specialist-agent roles

Use these roles when relevant. They are selection guidelines, not a requirement to create or invoke every agent on every task.

- **Forge Architect:** Cross-module investigation, architecture impact, and dependency tracing.
- **Supabase Specialist:** Supabase Auth, PostgreSQL, RLS, Realtime, Edge Functions, schema mapping, and persistence.
- **Frontend Specialist:** React components, JSX, CSS, responsive layouts, and role-dashboard consistency.
- **QA Specialist:** Targeted validation, regression testing, and browser-based workflows.
- **Security Reviewer:** Authentication, authorisation, gym data isolation, RLS, account lifecycle, and security-sensitive changes.

Prefer a single relevant specialist. Do not invoke several specialists merely to obtain multiple opinions on a small task.

#### Automatic tool and skill selection

Use only integrations that are actually installed, connected, available, and relevant. Never assume availability from a mention in this file.

- **Ponytail:** Follow its installed coding-discipline guidance when available. Prefer existing code, native platform capabilities, and minimal implementations. Do not invoke extra Ponytail workflows unless useful. Its test rule applies here only as small inline assert-style self-checks for non-trivial logic; do not add test files or test frameworks.
- **Context7:** Consult it when current or version-specific library documentation is important, when an API may have changed, or when implementation details are uncertain. Do not query documentation for routine changes whose correct pattern is already clear in the repository.
- **Supabase integration:** Use for relevant Supabase documentation or operations when connected and authorised. Prefer read-only inspection first. Ask before consequential database, schema, RLS, production, or destructive operations.
- **Playwright MCP:** Use when real browser interaction is needed to verify a user-visible workflow. Do not launch a browser for simple code edits or claim browser testing unless it was performed.
- **Graphify:** Use only when code relationship mapping or cross-module dependency tracing would materially help. Do not regenerate or query graphs for ordinary local changes.
- **Code Review:** Means the built-in `/code-review` for local diffs; use the `code-review` plugin only for GitHub pull requests. Use for significant changes, high-impact workflows, or when an independent review is likely to find issues. Do not run it after every trivial edit.
- **Feature Dev:** Use only for substantial, multi-stage feature work when its workflow adds value. Do not use it for routine bug fixes or small changes. Prefer the Forge agents over feature-dev's `code-architect`, `code-explorer`, and `code-reviewer` agents.
- **Frontend Design:** Use for substantial UI design work when needed. Preserve Forge's existing design system and role themes; do not redesign unrelated screens.
- **Security Guidance:** Use for authentication, authorisation, permissions, data isolation, account lifecycle, and other security-sensitive changes.

If an integration is missing or disconnected, do not repeatedly retry it or pretend it was used. Continue with available repository evidence when safe, or tell the user what is unavailable if it materially blocks the task.

#### Model and provider restrictions

- Do not install, configure, invoke, or route requests through OmniRoute.
- Do not configure third-party model routers, gateways, or alternative providers.
- Use the user's existing Claude Code subscription and native Claude Code model selection.
- Do not change models or providers without the user's explicit approval.
- Use the least expensive suitable native model for the task when model choice is available.
- Use a stronger model when complexity, uncertainty, security, or correctness warrants it. Never sacrifice correctness or security merely to reduce token usage.

#### Token and context efficiency

- Keep the set of active tools and loaded context as small as practical.
- Do not invoke every connected MCP server on every turn.
- Avoid unnecessary subagents, agent teams, parallel execution, repeated tool calls, broad scans, and verbose outputs.
- Give agents bounded questions, narrow file scopes, and concise output requirements.
- Reuse findings already established in the current session.
- Do not use a specialist just to restate information the main session already knows.
- Tool selection should be automatic but selective: relevance and expected value must justify the context and execution cost.

## 5. Forge architecture rules — preserve these carefully

### Provider tree and routing
- The application tree is `BrowserRouter > AuthProvider > AppProvider > App`, defined through `src/main.jsx`.
- `src/App.jsx` declares routes. `ProtectedRoute` enforces `allowedRole`, redirects users with `user.mustResetPassword` to `/reset-password`, and wraps pages in `DashboardLayout`.
- Routes follow `/<role>/<page>`.
- Role navigation is in `src/components/Sidebar.jsx`.
- A new page normally requires both a route in `App.jsx` and a matching Sidebar entry. Do not add either unless the requested feature needs a new page.

### Authentication — `src/context/AuthContext.jsx`
- Use the existing `useAuth()` context API; inspect its current implementation before changing auth behaviour.
- The user object is assembled from `profiles` and auth user metadata. Its shape includes `id`, `role`, `name`, `email`, `gymName` (a text field on the profile), `avatar`, `phone` (owner phone, stored in user metadata), `mustResetPassword`, `deletedAt`, and `roleRecordCreated`.
- `resolveActiveSessionUser` enforces deleted-account and role-record checks and attempts `link_own_role_record` where applicable. Do not bypass or weaken these checks.
- Beta only: testers choose their role at sign-up; members/trainers link to an owner-added record through a matching email. Preserve this until I request the production flow.
- Production intent (not built yet): members never self-register. The owner adds them in owner/members, the email is the username, and a temporary password is emailed with a forced reset on first login. Trainers are also provisioned by the owner.
- Gym-code joining (`gym_code` column, `join_gym_by_code`, a sign-up code field) does not exist and is deliberately deferred. Do not implement it or flag it as missing unless I ask.
- Forced password reset is driven by `user_metadata.must_reset_password` or a recovery link.

### App state and persistence — `src/context/AppContext.jsx`
- A single `useReducer` holds domain collections including members, trainers, workouts, diets, programs, progress logs/photos, sessions, attendance, notifications, messages, payments, settings, and leaderboard.
- Writes are optimistic: the wrapped `dispatch` updates the reducer and then calls `persistActionToDb(action, ...)`.
- **When adding or changing a persisted action, inspect and update both the reducer case and its matching `persistActionToDb` mapping.** Do not assume a reducer-only change will persist.
- Preserve the existing Realtime, focus/visibility, and polling sync behaviour. Refreshes are skipped while writes are in flight.
- The reducer derives trainer client counts from `member.trainerId` and member status from `expiryDate` through `computeMemberStatus`. Do not duplicate or contradict these derived values.

### Supabase service and runtime modes
- `src/lib/supabase.js` exposes `isSupabaseConfigured`. The app has two required modes:
  - **Supabase mode:** real authentication, RLS-restricted data, and Realtime sync.
  - **Demo/local mode:** demo users or local accounts; app data begins empty and reducer changes are generally not persisted, except local account deletion/restore.
- **Any auth, data, or persistence change must preserve both modes.** Check the `isSupabaseConfigured` branches and avoid sending non-UUID demo IDs to Supabase.
- `src/services/supabaseService.js` maps database `snake_case` fields to app `camelCase` fields with `fromDb*` / `toDb*` functions.
- When adding a database column, inspect and update every relevant layer: schema, row mapper, and matching `db.update*` patch builder. Patch builders copy fields explicitly; do not assume a new field is automatically included.
- `fetchAllData()` loads all tables the signed-in user can read; RLS decides which rows. Preserve the UUID checks.
- Mutation functions return early when Supabase is unconfigured or an ID is not a UUID. Preserve these safeguards.
- `provisionMemberAccount` uses the `create-member-account` Edge Function and has a fallback designed not to replace the owner's active session. Do not casually alter this flow.

### Database, security, and tenancy
- `supabase/schema.sql` contains the schema and RLS policies; there is no migration tool. It is idempotent and is applied through the Supabase SQL Editor.
- **There is no gym tenancy yet:** no `gyms` table, no `gym_id` columns, no `current_user_gym_id()`. The app behaves as a single gym; RLS is role-based via `current_user_role()` plus ownership checks (`profile_id = auth.uid()`, trainer–client links). Owner policies are therefore not gym-scoped. Adding tenancy and gym-scoping the policies is deliberately deferred to the production release; do not build it or flag it as missing unless I ask.
- The `handle_new_user` trigger creates the profile and, for trainer/member sign-ups, links or creates the matching trainer/member record by email. Gym name/settings live in `profiles.gym_name` and `gym_settings`.
- Existing RPCs include `link_own_role_record`, `revoke_deleted_user`, `restore_user_access`, and `get_leaderboard`.
- `supabase/fix_existing_users.sql` is a one-off backfill, not a general migration mechanism.
- Treat RLS, role checks, account deletion, and restore flows as security-critical. Never weaken or bypass them to make a feature work.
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


## 12. Explicit provider restriction

Do not install, configure, or use OmniRoute or any third-party model router/gateway. Use native Claude Code model selection and the user's existing Claude Code subscription. Do not change providers or introduce separate provider billing without explicit approval.


## 13. Presentation & Pitch Deck Creation

When a task involves creating, editing, or reviewing PowerPoint presentations:

1. Automatically activate the Anthropic PPTX skill.
2. Use PptxGenJS for generating editable PowerPoint decks.
3. For startup pitch decks, follow an investor-focused narrative:
   Problem → Solution → Product → Market → Business Model → Traction → Competition → Team → Financials → Ask.
4. Prioritize strong visual storytelling over text-heavy slides.
5. Use consistent typography, spacing, colours and visual hierarchy.
6. Include relevant charts, diagrams, product mockups and illustrations.
7. Render every slide and perform visual QA before delivery.
8. Fix overflow, alignment, clipping and inconsistent layouts.
9. Deliver the final editable .pptx and supporting source files.
10. Do not activate presentation tools for unrelated coding tasks.

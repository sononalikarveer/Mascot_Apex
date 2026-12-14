> **Note for this repo (Mascot_Apex):** the files described here sit at the repo root in their Apex OS paths. This repo has no `changed-files-only/` or `apex-os/` folder, and `package-lock.json` is left out. Start with the root `README.md`.

# Apex OS: Axel mascot + Quick access, handover manual

This package contains a finished, locally tested frontend feature for Apex OS, plus
one small backend change. It was built outside GitHub on a downloaded copy of
`main`. Your job is to move these changes into the real repository as normal pull
requests.

**Do not unzip `apex-os/` over the repository.** It is a whole snapshot of an
older `main` with our changes on top. Copying it over current `staging` would roll
back everyone else's newer work. Only the files listed in `CHANGED_FILES.txt` are
ours. The steps in section 3 explain how to apply them safely.

---

## 1. What is in this zip

| Item | What it is |
|---|---|
| `HANDOVER.md` | This manual. |
| `PROMPT_FOR_CLAUDE.md` | The prompt for the Claude that applies this to GitHub. |
| `CHANGED_FILES.txt` | All 167 changed paths: 16 **modified** (they existed before), 151 **new** (39 code files, 112 mascot images and animation files). No file was deleted. |
| `changed-files-only/` | Only those 167 files, in their repo paths. Use this to copy changes in. |
| `apex-os/` | A full, clean copy of the working folder: the old `main` snapshot plus our changes. Use it as a reference, and to confirm the base commit (step 3.2). Excluded: `.env` files, `node_modules`, build output, local settings. |
| `mascot-sources/` | Optional. The drawing sheets and scripts that produced Axel's images. You only need them to redraw Axel. Not part of the app. |

## 2. What the feature does (user view)

**Axel, the mascot.** A small animated character floats on every dashboard page.
- He idles, waves, thinks, and reacts to events such as raising a ticket or applying
  for leave.
- Drag him and he dangles, then lands at the nearest side edge.
- Hold the right mouse button on him and he flies with a jetpack, following the
  cursor.
- Users can turn him off or tune him in **Settings → Mascot**: on/off, size, motion,
  tips, keyboard shortcuts and reminders.

**Axel's wheel.** Double-click Axel (or press Alt+W) to open a radial menu with 8 slots.
- Defaults: Daily essentials, Notes, Daily priorities, Reminders, Ticket (New /
  Default), Apply leave, and 2 free "+" slots.
- Every slot can be changed in the Customise sheet.
- Hovering a slot opens an inner ring of shortcuts: the first 4 saved links, up to 3
  saved notes, upcoming reminders, and New ticket / Default ticket.
- In the centre, Axel turns his head to look at the slot you aim at (8 drawn frames),
  with the slot name on a glass label. A Customise button sits under the wheel.

**Quick access panel** (home page drawer, now a slim side panel). Sections:
- **Daily essentials:** 4 main link cards, plus a "More links" dropdown that holds up
  to 20 links in total, saved on the server.
- **Notes | Brain dump** tabs. Notes appear as a stack of sticky notes.
- **Daily priorities:** an add row with High / Medium / Low.
- **Reminders** (red accent).
- **Get things done:** Raise a ticket (New / Default), Apply leave, Create project,
  Add user.

**Quick pop-ups.** Small windows that open over any page (from the panel or the wheel):
tickets, default tickets, notes, priorities, links, work clock, leave, brain dump,
reminders and customise.
- A **default ticket** is a compact list. Picking one opens a pre-filled form, then
  Raise.
- **Create project** and **Add user** go to the existing pages (`/users?create=1`
  opens the Add User form straight away).

**One shared reminders feature.** A reminder added in Quick access shows up in
Settings → Mascot, and the reverse. When a reminder is due:
- with Axel on: Axel shows a card first, then a desktop notification follows 3 seconds
  later;
- with Axel off: the desktop notification only (or an in-app toast if notifications
  are blocked).

**Privacy.** Notes, priorities and links are per user. The existing
`/home/workspace` endpoint only returns the signed-in user's own data, and managers
cannot see them. See section 9 for one exception that still needs a decision.

## 3. How to apply the changes (step by step)

### 3.1 Base
The snapshot is `main` as downloaded from GitHub on **2026-11-26 at about 14:30 IST
(about 09:00 UTC)**. `staging` has changed since then. For example, it has extra
sales-crm aliases in `architecture-boundaries.json` and view-scope code in
`home-experience.service.ts`. Our changes must be replayed on top of current
staging, not pasted over it.

### 3.2 Find the base commit and confirm it
```bash
git fetch origin
git log origin/main --until="2026-11-26 09:05 UTC" -1 --format="%H %ad %s"
git switch -c feature/axel-quick-access <that-commit>   # follow the team's branch naming
```
To confirm the base, copy everything from `apex-os/` over this branch and run
`git status`:
- **Right base:** only the 167 paths in `CHANGED_FILES.txt` show up, apart from
  possible line-ending noise.
- **Wrong base:** many other files show up. Try the neighbouring commits on `main`.

Then undo anything that is not in the list:
```bash
git checkout -- <file>
```

### 3.3 Commit on the base
1. Keep only the 167 listed files. An easy way: start from a clean branch at the base
   commit and copy in `changed-files-only/`.
2. For `package-lock.json`, do not keep our copy. Restore the base version, then run:
   ```bash
   npm install lottie-react@3.1.2 --workspace frontend
   ```
   This adds the package and updates the lockfile properly.
3. Commit.

### 3.4 Rebase onto staging
```bash
git rebase origin/staging
```
Resolve conflicts by **keeping staging's newer code and re-adding only our part**.
Likely conflict spots:

| File | Our part (re-add only this) |
|---|---|
| `architecture-boundaries.json` | 3 new public subpaths: `@apex/operations-tickets-lifecycle/components/default-ticket-quick`, `@apex/shared-ui/components/floating-mascot`, `@apex/shared-ui/components/mascot-signal`. Keep every staging alias. |
| `backend/.../dashboard/home-experience.service.ts` | Essentials limits only (section 5). Keep staging's view-scope code. |
| `frontend/app/(dashboard)/layout.tsx` | Mascot mount, notices, wheel, QuickAccessHost, QuickAccessSlotsProvider (section 6). |
| `frontend/app/globals.css` | `.apex-workspace-drawer-slim` rules and the `apex-quick-popup-in` keyframes. |
| `platforms/intelligence/dashboard/overview/frontend/index.ts`, `shared/ui/frontend/index.ts` | New exports only. |
| `package.json` / `package-lock.json` | Take staging's, then rerun the `npm install lottie-react@3.1.2 --workspace frontend` above. |

### 3.5 Run the checks
```bash
npm run typecheck --workspace frontend
npm run build --workspace frontend
npm run architecture:check
# backend unit test for the essentials change:
npm run test:unit --workspace backend -- home-workspace-essentials
```
Note: the first `next build` on our machine stopped with a Next.js
"SecurityFatalError" upgrade notice, and a re-run built fine. We did **not** run
`next upgrade`; that is the team's decision.

### 3.6 Suggested pull requests (one concern per PR)
1. **Backend: Quick access links 5 → 20.** Files: `home-experience.service.ts` and
   `home-workspace-essentials.spec.ts`. Merge this first: with more than 5 links, the
   frontend's save is rejected by the old backend rule.
2. **Frontend: Axel mascot + Quick access.** Everything else. It is one feature, wired
   together through `layout.tsx`. If reviewers want it smaller, split in this order;
   each part must pass the checks on its own:
   - (a) small page hooks: `tickets/new?defaultTicket=<templateId>` and
     `users?create=1`;
   - (b) mascot core: `shared/ui` mascot files, `frontend/public/mascots`,
     `frontend/components/mascot`, Settings → Mascot, `lottie-react`;
   - (c) Quick access panel and pop-ups.

   This split means splitting `layout.tsx` and `tickets/new/page.tsx` by hand.

Open the PRs against **staging**, following the repo's normal flow. Do not push to
`main` directly.

## 4. Where the code lives

| Area | Path |
|---|---|
| Floating Axel, flight, wheel, animations | `shared/ui/frontend/components/` (`floating-mascot*.tsx`, `mascot-flight-pilot.ts`, `mascot-jump-wheel.tsx`, `mascot-quick-wheel.tsx`, `mascot-signal.ts`) |
| Axel logic: settings, reminders, tips, shortcuts, wheel config | `frontend/components/mascot/` |
| Settings → Mascot tab | `frontend/components/settings/Mascot*.tsx`, `SettingsCenter.tsx` |
| Quick access panel and pop-ups | `platforms/intelligence/dashboard/overview/frontend/screens/` (`QuickAccessPanel`, `QuickAccessHost`, `*Quick.tsx`, `quick-access-*.ts(x)`, `EssentialsSection`) |
| Default ticket pop-up | `platforms/operations/tickets/lifecycle/frontend/components/default-ticket-quick.tsx` |
| Mascot art | `frontend/public/mascots/`: `axel-idle.webp`, `axel.lottie.json`, `axel/` (frames, `fly8/` 8-angle flight, `look/` wheel-centre faces) |
| App wiring | `frontend/app/(dashboard)/layout.tsx` |

**How pop-ups are opened.** Call `openQuickAccess(popup, opts)`, which fires the
window event `apex:quick-access-open`. `QuickAccessHost`, mounted in the dashboard
layout, shows the pop-up.
- Pop-up names: `tickets | notes | todo | links | work | leave | dump | reminders | customise`.
- The app's own pop-ups (`customise`, `reminders`) come in through the host's `extra`
  render prop.

**Mascot signals.** `signalMascot(...)` from `@apex/shared-ui/components/mascot-signal`
lets pages tell Axel that something happened. It is used in `tickets/new`,
`tickets/[id]` and `LeaveScreen`.

## 5. Backend change
File: `backend/src/modules/platform/dashboard/home-experience.service.ts`
```ts
const WORKSPACE_ESSENTIALS_LIMIT = 5;  // always at least these five places (the cards)
const WORKSPACE_ESSENTIALS_MAX = 20;   // more links after the five ("More links" in Quick access)
```
- Saving essentials now accepts **5 to 20** items. Before, it accepted exactly 5. The
  error message is `Workspace must contain 5 to 20 essentials`.
- Reading returns the first 5, plus any complete extra links (positions 6 to 20, URL
  required).

Test file: `backend/test/unit/home-workspace-essentials.spec.ts`. It covers "rejects
fewer than five or more than twenty" and "keeps complete links after the first five".
6 of 6 tests pass.

**Database:** no Prisma schema change and no migration. The data uses the existing
DashboardWorkspace JSON.

## 6. Packages, settings and storage
- **New npm package:** `lottie-react@^3.1.2` in `frontend/package.json`. `motion`
  was already there.
- **Environment:** no new env variables.
- **Server-side (existing `/home/workspace`, per user):** 6 notes, a checklist of up
  to 30 items, and essentials (5 to 20 links).
- **Browser-side (localStorage, per user id; does not follow the user to another
  device):**

  | Key | Holds |
  |---|---|
  | `apex.braindump.<id>` | Brain dump |
  | `apex.mascot.timed.<id>` | One-time reminders |
  | `apex.mascot.reminders.<id>` | Repeating-reminder state |
  | `apex.notes.pinned.<id>` | Note pins |
  | `apex.mascot.wheel.<id>` | Wheel slots |
  | `apex.mascot.wheel-v3.<id>` | One-time migration flag for the new default wheel |
  | `apex.mascot.settings.<id>` | Mascot settings |
  | `apex.mascot.tips.<id>` | Tips |
  | `apex.mascot.dnd.<id>` | Do-not-disturb |
  | `apex.mascot.used.<id>` | Usage counts |
  | `apex.mascot.<id>` | Placement |

  These are good candidates to move to the server later, so they sync across devices.

## 7. Architecture rules
- Three public subpaths were added (section 3.4).
- The dashboard component's existing legacy-import allowlist covers the new imports:
  - `frontend/components/workday/`: `WorkdayBar` in `WorkClockQuick.tsx`, and the
    Break/Meeting modals in `HeroQuickActions.tsx`;
  - `frontend/lib/api.ts`.
- The dashboard's legacy-import count went from 8 to 9.
- `npm run architecture:check` passes.

## 8. How to test by hand
Sign in as any user and open the dashboard home page.
1. Axel appears. Drag him to the other side and reload: he stays on that side.
2. Double-click him (or press Alt+W) to open his wheel:
   - 8 slots appear, and the centre Axel looks toward each slot you hover.
   - Hover Daily essentials, Notes and Ticket: inner shortcuts appear.
   - Customise: swap a slot, then use "Reset to default".
3. Quick access drawer:
   - Add more than 4 links: "More links" shows them, up to 20.
   - Write a note and pin it.
   - Add a Brain dump line.
   - Add a priority with High.
   - Add a reminder 1 minute ahead and wait: Axel's card appears, then the desktop
     notification.
4. Settings → Mascot:
   - The same reminder is listed there.
   - Turn Axel off: the next reminder comes as a desktop notification only.
5. Get things done:
   - Default ticket → pick one → the form is pre-filled.
   - Add user opens the Add User form.
   - Apply leave goes to the apply page.
6. Press Esc inside a pop-up that has a dialog open on top (for example, Break): only
   the top dialog closes.

## 9. Known gaps and open questions
- **Not tested end to end locally:**
  - Raising a ticket: the local database had no task types.
  - Sending a leave request: this would notify approvers.
  - Desktop notifications: blocked in our test browser; the in-app toast fallback
    worked.
  - Starting a break or do-not-disturb from the work-clock pop-up.
- **Privacy question for the team:** the offboarding archive workbook (user
  lifecycle) exports `DashboardWorkspace`, which now holds private notes, priorities
  and links. Decide whether that export should leave out notes. Not changed in this
  package.
- **localStorage data** (section 6) stays on one browser. Moving it to the server is a
  follow-up.
- The Next.js security upgrade notice from section 3.5 is still open.

## 10. Mascot sources (optional)
These are only needed to redraw or re-cut Axel. Run the scripts from the repo root;
they use the `sharp` package that is already installed with Next.js:
- `rig/sprite-cut.mjs <repoRoot> <sheet> <outDir> [floorY] [minRed]`: cuts a
  horizontal sheet into frames. The cut frames are included in
  `sprites/*-frames/`.
- `rig/build-lottie-frames.mjs <repoRoot> <out.json> <outStill.webp>`: builds
  `axel.lottie.json` and its frames. It uses `rig-config-frames.mjs`.
- `rig/build-fly8.mjs <repoRoot>`: builds the 8-angle flight frames
  (`axel/fly8/`) and `axel-flight.ts` from `sprites/fly8/v2/`.
- `rig/build-look.cjs <sheet> <outDir>`: cuts `sprites/look/axel-look-sheet.webp`
  (2 rows × 4 columns) into `axel/look/look-0..7.webp`.

## 11. What is deliberately not included
- `.env` and `.env.local` (secrets), and the local `RENAME-TO-*` helper files.
- `node_modules`, `.next`, `backend/dist`, `*.tsbuildinfo`, `next-env.d.ts`, logs.
- `.claude/` (local editor settings) and the local test database.

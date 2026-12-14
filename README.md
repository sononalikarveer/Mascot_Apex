# Mascot_Apex: Axel mascot + Quick access for Apex OS

This repo holds **only the files for the Axel mascot feature** (Axel, his quick-access
wheel, the Quick access panel and pop-ups, Settings → Mascot, shared reminders, and
one small backend change). It is not a full Apex OS. Every file sits at the same path
it has in the Apex OS repo, so it can be dropped into a running Apex OS.

- **151 new files.** They don't exist in Apex OS yet, so they can be copied in as-is.
- **15 existing Apex files that were edited.** Do **not** copy these over blindly.
  Apex has moved on since this work was based on it (`main` from 2026-11-26), so merge
  only the mascot additions into your current version of each file.
- **Not included:** `package-lock.json`. Install the one new package instead (step 3).
- **Full guide:** [`docs/HANDOVER.md`](docs/HANDOVER.md). It covers what every change
  does, where the code lives, the backend change, storage keys, test steps and known
  gaps. [`docs/CHANGED_FILES.txt`](docs/CHANGED_FILES.txt) lists every file.

## How to integrate into the Apex OS you already run

Run these from the root of your Apex OS checkout. A new branch from the latest
`staging` is recommended.

**1. Get this repo next to it**
```bash
git clone https://github.com/sononalikarveer/Mascot_Apex.git ../Mascot_Apex
```

**2. Copy the new files** (everything except the 15 edited files listed below)
```bash
cd ../Mascot_Apex
for f in $(git ls-files | grep -v -x -F -f <(sed 's/\r$//' docs/CHANGED_FILES.txt | sed -n '/== MODIFIED/,/^$/p' | grep -v '==') | grep -v -E '^(README.md|docs/)'); do
  mkdir -p "../apex-os/$(dirname "$f")" && cp "$f" "../apex-os/$f"
done
cd ../apex-os
```
(Change `../apex-os` to your Apex OS folder name.)

**3. Install the one new package**
```bash
npm install lottie-react@3.1.2 --workspace frontend
```

**4. Merge the 15 edited files by hand.** For each one, compare this repo's version
with yours and add only the mascot parts. Keep everything else from your version.

| File | What to add |
|---|---|
| `architecture-boundaries.json` | 3 public subpaths: `@apex/operations-tickets-lifecycle/components/default-ticket-quick`, `@apex/shared-ui/components/floating-mascot`, `@apex/shared-ui/components/mascot-signal` |
| `backend/src/modules/platform/dashboard/home-experience.service.ts` | Quick access links: 5 → up to 20 (`WORKSPACE_ESSENTIALS_MAX = 20`; see HANDOVER §5) |
| `backend/test/unit/home-workspace-essentials.spec.ts` | Tests for the 5–20 rule |
| `frontend/app/(dashboard)/layout.tsx` | Mounting Axel, his notices and wheel, `QuickAccessHost`, `QuickAccessSlotsProvider` |
| `frontend/app/globals.css` | `.apex-workspace-drawer-slim` rules and `apex-quick-popup-in` keyframes |
| `frontend/app/(dashboard)/(operations)/tickets/new/page.tsx` | `?defaultTicket=` auto-fill and `signalMascot` calls |
| `frontend/app/(dashboard)/(operations)/tickets/[id]/page.tsx` | `signalMascot` calls |
| `frontend/components/settings/SettingsCenter.tsx` | The Mascot tab |
| `frontend/package.json` | `lottie-react` (step 3 already does this) |
| `platforms/core/users/administration/frontend/screens/UsersScreen.tsx` | `?create=1` opens Add User |
| `platforms/intelligence/dashboard/overview/frontend/index.ts` | New Quick access exports |
| `platforms/intelligence/dashboard/overview/frontend/screens/HeroQuickActions.tsx` | Drawer shows the new `QuickAccessPanel` |
| `platforms/intelligence/dashboard/overview/frontend/screens/WorkspaceSection.tsx` | `only` prop |
| `platforms/workforce/leave/applications/frontend/screens/LeaveScreen.tsx` | `signalMascot` calls |
| `shared/ui/frontend/index.ts` | `mascot-signal` exports |

Tip: to see exactly what the mascot work changed in a file, compare this repo's
version with the same file at the Apex `main` commit from 2026-11-26 (about 09:00 UTC):
```bash
git log origin/main --until="2026-11-26 09:05 UTC" -1 --format=%H
```
That shows the mascot lines on their own, which you then add to your current file.

**5. Run the checks**
```bash
npm run typecheck --workspace frontend
npm run build --workspace frontend
npm run architecture:check
npm run test:unit --workspace backend -- home-workspace-essentials
```

There's no database migration and no new environment variable.

## Using Claude Code to integrate it

Open Claude Code in your Apex OS folder and paste:

> Integrate the Axel mascot feature from https://github.com/sononalikarveer/Mascot_Apex
> into this repo, on a new branch from the latest `staging`. Clone it next to this
> repo and read its `README.md` and `docs/HANDOVER.md` in full first.
>
> - Copy the 151 new files as they are.
> - For the 15 edited files in `docs/CHANGED_FILES.txt` (MODIFIED section; `package-lock.json` is not in this repo), keep our
>   current code and add only the mascot parts. To isolate those parts, compare each
>   file with the `main` commit from 2026-11-26 09:05 UTC.
> - Run `npm install lottie-react@3.1.2 --workspace frontend`.
> - Run the typecheck, build, `architecture:check` and the backend unit test, and fix
>   only what the merge broke.
> - Don't create migrations, don't touch any database other than local, don't push to
>   `main`, and don't merge. Ask me if a conflict is unclear.
> - Then open a PR to `staging`, with the manual test steps from HANDOVER §8.

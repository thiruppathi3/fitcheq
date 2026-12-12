# Fitcheq, React Native app (Android, iOS and web)

The same gym app as the web app in the repository root (`index.html`, `js/`, `style.css`), rebuilt with Expo and React Native so one codebase
gives an Android app, an iOS app and a web app. The goal is **no change in what the app does**: the same screens, numbers, messages and rules,
on the same Supabase backend. The old web app stays where it is and keeps serving users until this one reaches parity and is switched over.

Status: all three roles (owner, trainer, member) are ported and tested on the web build. Nothing has been run on a real Android or iOS device yet.

## Run it

```bash
cd native
npm install
npm run web                 # dev server with the web app, http://localhost:8081
npm start                   # Expo dev server for a phone (Expo Go) or an emulator
```

Open `http://localhost:8081/#preview=owner` (or `trainer`, `member`) for **sample data, nothing is saved or sent**. This is the safe way to look around.
The walkthrough (`/start/`) and demo pages (`/demo/`) are the current site's own. `scripts/site-pages.mjs` copies them into `public/` before
`npm run web` and the web exports, so edit them in the repository root. On staging the walkthrough lists the staging logins.

## Staging and live

| How you run or build it | Supabase project |
|---|---|
| `npm start`, `npm run web`, `npm run android`, `npm run ios`, debug builds | **staging** |
| EAS `development` and `preview` builds | **staging** |
| EAS `production` builds, `npm run export:web`, local release builds | **live** (shared with Plotskart; changes are real) |

To choose explicitly, set `EXPO_PUBLIC_APP_ENV=staging` or `live` (`npm run web:live`, `npm run export:web:staging`). Both sets of public
settings are in `src/config.ts`. The sign-in screen says "(staging)" on staging.

For the trial-login buttons on staging, run `npm run staging:logins` once. It copies the three passwords from `../.secrets/trial-logins.test.md`
into `.env.development.local` (git-ignored). Only development runs read that file, so installed staging builds have no trial buttons.
`scripts/staging-setup.mjs` (in the repository root) sets up an empty staging project.

## Staging site

`.github/workflows/deploy-staging.yml` publishes the web app with staging settings to the GitHub Pages site of a fork (it never runs in the
main repository, whose Pages site is live). Merge into the fork's `main` to deploy. The site has no trial-login buttons; give testers a login.

## Check it

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint (`expo lint`) |
| `npm test` | Jest component and logic tests, all on sample data, with a fixed clock (Sunday 6 Dec 2026, 10:00) |
| `npm run export:web` | Builds the web app into `dist/` |
| `npm run smoke:web` | Opens `dist/` in headless Chrome as each role, visits every menu item, reloads on a deep link, and fails on any page error. Run `export:web` first. `DUMP=1` prints each page's visible text |

The same steps run on every pull request in `.github/workflows/test.yml` (job `native`). Those tests never touch Supabase.

Two checks that do, run by hand only: `npm run staging:check` signs in to staging and exercises the saves and admin actions, and
`npm run live:read` sends the app's read queries to live with every write refused.

The expected values in the tests were read from the **old app** running on the same sample data, not from this app's own output, so a test that
passes means the new screen agrees with the old one. Where the old app has a quirk that looks like a bug, the test keeps it and says so
(search the tests for `CURRENT BEHAVIOR`).

## Where things are

| Folder | What is in it |
|---|---|
| `src/app/` | Routes (Expo Router). `(member)` is the five-tab member app, `(staff)` is the trainer and owner app. Each route file just points at a screen and exports the error page |
| `src/screens/member/`, `src/screens/staff/` | The screens. `staff/member/` is the staff view of one member (Plan, Progress, Membership) |
| `src/sheets/` | The pop-up forms (member, trainer, fee plan, payment, reminder, and so on) |
| `src/ui/` | The shared building blocks: text, buttons, fields, the bottom sheet, toast, charts, tables |
| `src/lib/` | Logic ported from `js/core.js` (goal maths, opening hours, fee status, consistency) and the sample-data client `mockClient.ts` (ported from `js/mock.js`) |
| `src/data/` | Reads and writes against Supabase, one module per area, with row types written from `supabase/migrations/` |
| `src/auth/`, `src/session/` | Sign-in, session restore and the sample-data preview |
| `src/theme/tokens.ts` | Colours, fonts and breakpoints copied from `style.css` |
| `scripts/smoke-web.mjs` | The browser smoke test |

Layout switches follow the old stylesheet: the staff sidebar from 900 px up (a scrolling strip below), tables become cards under 600 px.

## Differences from the old app

Deliberate or unavoidable, and all small:

- **Try again.** The "Something went wrong" page has a Try again button, because a phone has no refresh button.
- **Pickers.** The goal dropdown opens a pop-up list and time fields use the system picker on phones.
- **Android back button.** Back from a member's page goes to Members, from any other staff page to Home, and on Home it leaves the app.
- **Staff URLs.** The staff Today and Workouts pages are `/daily` and `/library`, because the member app already uses `/today` and `/workouts`.
- **Messages for checks the browser used to do.** Where the old forms relied on the browser's own validation (for example a negative quantity),
  the new forms show a short message instead. These wordings are new.
- **Icons and splash** are stand-ins generated from the logo style, not designed artwork.

## Not done yet

- **Native builds.** `eas.json` and the bundle ids (`com.inraasolution.fitcheq`) are set, but no Android or iOS build has been made. Android can be built
  locally once the Android SDK and JDK are installed; iOS needs a Mac or an EAS cloud build, and a paid Apple Developer account to install on a phone.
- **Replacing the old web app.** The web build is not deployed. Switching GitHub Pages over is a separate step.
- **Known issues carried over unchanged.** The public live trial passwords in `src/config.ts`, the trial-login pattern that misses `9000000101` to `9000000104`,
  and the Supabase rule gaps are the same as in the old app; they are tracked in the root tests and are not fixed here.

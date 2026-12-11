# INFRA.md — Platform Safety Nets

These 7 items came from comparing this project's agent/skill setup against real industry practice. `CLAUDE.md` and the skills encode discipline Claude Code is expected to follow — these make some of that discipline **impossible to bypass**, whether the bypass is Claude Code forgetting a step or a human pushing straight to `main` by habit. Set up once per repo (most are files that travel with the repo; branch protection is a GitHub setting and does not).

Keys, environments and secrets are not here — they have their own reference, [`ENVIRONMENTS.md`](ENVIRONMENTS.md).

## 1. CI — `.github/workflows/ci.yml`

Already created. Runs `npm run lint` and `npm run test` on every push to `main` and every PR. This is the platform-enforced version of what `small-commit-flow` already does locally — it exists so a step skipped locally (or a push that bypassed the skill entirely) still gets caught before merge.

## 2. Branch protection — a GitHub _setting_, not a file

`CLAUDE.md`'s Branching Policy ("never commit directly to `main`") is currently just an instruction Claude Code is trusted to follow. This step makes GitHub itself refuse a direct push.

**Via the web UI** (safest first time): repo → Settings → Branches → Add branch ruleset → target `main` → enable:

- Require a pull request before merging
- Require status checks to pass before merging → select the `lint-and-test` job from CI
- Do not allow bypassing the above settings (include yourself, if the option exists — otherwise it's easy to forget and push directly out of habit)

**Via `gh` CLI**, once you know the repo has CI passing at least once already (so the check name exists to reference):

```bash
gh api repos/{owner}/{repo}/rulesets --method POST -f name="main-protection" -f target="branch" \
  -f "enforcement=active" -f "conditions[ref_name][include][]=~DEFAULT_BRANCH" \
  -f "rules[][type]=pull_request" -f "rules[][type]=required_status_checks"
```

The exact payload shape for rulesets has changed across GitHub API versions — have `docs-verifier` confirm the current field names before running this rather than trusting the snippet above verbatim.

## 3. Sentry (crash/error monitoring) — ⏸ Deferred, not set up yet

Skipped for now by choice, not forgotten. Keeping the research here so it doesn't need re-doing later — do this whenever it's actually time.

Official current package is **`@sentry/react-native`** — the older `sentry-expo` package is deprecated, don't install it if a search result or old tutorial suggests it.

1. Create a free account/project at sentry.io (free tier: 5,000 errors/month — plenty for pre-launch).
2. `npx expo install @sentry/react-native`
3. Add the config plugin to `app.json`:
   ```json
   {
     "expo": {
       "plugins": [
         [
           "@sentry/react-native/expo",
           {
             "url": "https://sentry.io/",
             "project": "___PROJECT_SLUG___",
             "organization": "___ORG_SLUG___"
           }
         ]
       ]
     }
   }
   ```
4. `Sentry.init({ dsn: "___DSN___" })` once, at the app's entry point.
5. **`SENTRY_AUTH_TOKEN`** (used for source-map upload during EAS builds) is a secret — set it as an EAS secret (`eas secret:create`) and, if used in CI too, a GitHub Actions secret. Never in `app.json` directly. `security-reviewer`'s existing hardcoded-secrets check already covers this pattern; no change needed there beyond knowing this token exists.
6. `app-store-reviewer`: Sentry collects device/crash data — make sure the App Privacy questionnaire declares this (crash data, diagnostics) alongside whatever the app already collects.
7. There's an official Sentry-maintained Claude Code skill for this exact setup (`npx skills add https://github.com/getsentry/sentry-agent-skills --skill sentry-react-native-sdk`) — if installed, `docs-verifier` should prefer it over general web search for anything Sentry-specific, same reasoning as the Expo/Convex official-skill preference already in place.

## 4. Dependabot

Already created at `.github/dependabot.yml`. Free, built into GitHub, opens a PR automatically when a dependency has a known vulnerability or a new version. These PRs still go through the normal Branching Policy (review before merge) — don't auto-merge Dependabot PRs just because they're automated.

### Ignoring a dependency silences its security PRs too — unless you scope it

The one thing about this file that is easy to get wrong and expensive to miss.
GitHub's docs: Dependabot ignores a dependency *"when it opens pull requests for
**version updates and security updates**"*. A bare `dependency-name:` entry
means a CVE in `react-native` produces **no pull request**.

The documented escape is naming the version-update types explicitly:
*"`update-types` only affects version updates, not security updates. Security
updates will always be created regardless of the `update-types` setting."*

So every entry in `.github/dependabot.yml` lists all three
`version-update:semver-*` levels rather than being bare. **If you add an entry,
copy that shape.** Dependabot *alerts* in the Security tab fire either way —
they never read this file — but an alert with no PR is one nobody acts on.

[Controlling which dependencies are updated by Dependabot](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/controlling-dependencies-updated)

### A merged native update needs a new dev app build

A Dependabot (or any) PR that moves a package with native code — `@clerk/expo`,
an `expo-*` package, `react-native` — passes CI and still breaks `npm run dev`
the moment it merges: the dev app installed on the simulator or phone carries
the old native code. #222 did exactly that on 2026-11-05 ("The native Clerk
module in this app binary is incompatible…"). Rebuild before running:
`npm run build:ios` → `npm run ios:install` (simulator), or
`npm run build:ios:device` (phone). `small-commit-flow` requires the PR to say so.

### What it must not propose, and why CI cannot help

`.github/dependabot.yml` ignores every Expo-pinned package. Dependabot reads
`package.json` and has no idea that `node_modules/expo/bundledNativeModules.json`
pins native versions to the SDK.

**CI cannot catch a bad bump here.** `npm run lint` and `npm run test` never
build the native app — jest renders into a fake React Native and vitest runs an
in-memory database. A version the SDK does not support passes both and fails at
`eas build`, eight minutes and a queue later.

Observed 2026-09-08: Dependabot proposed `react-native-gesture-handler`
2.32.0 → 3.2.1 while the SDK pins `~2.32.0`. **CI was green.** That is the
whole argument for the ignore list.

Expo-pinned packages move when the SDK moves — `npx expo install --fix` during
an SDK upgrade — never on Dependabot's weekly schedule.

### Version skew — resolved 2026-11-05 (#232)

The skew noted on 2026-09-08 (`jest-expo` 57.0.4, `react-native` 0.86.2) had
grown to 22 packages behind SDK 57's expected versions by 2026-11-04. #232 ran
`npx expo install --fix`; `npx expo install --check` now says up to date.

What it cost to find out, for next time:
- **The lockfile can refuse the move.** `react-native@0.86.3` and
  `jest-expo@57.0.6` both want `@react-native/jest-preset` ^0.86.3, but the old
  lockfile pinned 0.86.2, and npm reported a peer conflict instead of moving it.
  The fix was to delete the three stale entries
  (`node_modules/react-native`, `node_modules/jest-expo`,
  `node_modules/@react-native/jest-preset`) from `package-lock.json` and run
  `npm install --package-lock-only` — never `--force` or `--legacy-peer-deps`,
  which would accept a broken set.
- **Prove it with a plain `npm ci`**, which is what CI and EAS run. An
  `npm install` that succeeds locally can leave a lockfile `npm ci` rejects
  (Dependabot #223 shipped exactly that).
- **Expo publishes patches often** — new ones appeared between the first pass and
  the merge a day later. Re-run `npx expo install --check` right before an EAS
  build.
- It changes native code, so it needs a new EAS build and a device pass before
  it is trusted (the five checks in #232).

### `expo-speech-recognition` has an SDK 57 release now

Day 2 pinned `56.0.3` and recorded why: the package had no SDK 57 release and
its dist-tag stopped at `sdk-55`. **`57.0.0` now exists.**

It is ignored by Dependabot for the same reason as everything else native — CI
cannot build the app, so a green check would prove nothing — not because the
SDK pins it. It does not; the package is third-party (jamsch).

Taking it is its own slice: it is the module the entire capture flow depends
on, so it needs an EAS build, an install, and the §1 rows of `QA.md` run on the
device. **Trigger:** the next EAS build, alongside the `react-native` pair
above — one build can verify both.

## 5. PR preview builds — ⏸ Deferred, workflow removed

`.github/workflows/preview.yml` existed and was deleted on 2026-09-04 after it
failed on its first run. Keeping the research so it doesn't need re-doing.

It ran `eas update --auto`, which publishes a JS bundle over the air. The
failure was `An Expo user account is required` — no `EXPO_TOKEN` secret — but
adding the token would not have fixed it, because **this app has no way to
receive an OTA update**: `expo-updates` is not installed, and `app.json` has
no `updates` block and no `runtimeVersion`. The workflow was publishing to an
address where nobody lives. (Whether `eas update` would also have failed for
the missing `runtimeVersion` was not tested — it does not change the outcome.)

Reviving it is not one package install. `expo-updates` is a native module, so
it needs a fresh `eas build` before it does anything at all, plus a
`runtimeVersion` policy (which builds a given update is compatible with),
channel configuration so preview and production updates don't mix, and a read
of Apple's rules on what an OTA update is allowed to change — an update that
alters the app's purpose is a guideline violation, not just a bad idea.

**Trigger:** wanting a real on-device preview per PR badly enough to pay for
the above. Until then, verification is `npm run build:ios` + `npm run
ios:install`, which is a real build of the real app.

- **Native changes** (a new native module, a new Expo config plugin, anything touching `app.json`'s native config — e.g. the Share Extension itself): OTA update does **not** cover this. These need an actual `eas build` and a physical/simulator install to verify, same as this project's existing "simulator isn't sufficient for CallKit/Siri/widgets" rule in `eas-release-checklist`. Don't trust a green PR-preview-OTA check as proof a native-touching PR works — which is the second reason the OTA workflow was not worth keeping green: it could never have covered the changes most likely to break.

## 6. Feature flags / remote kill switch — ✅ Built 2026-10-08

A `featureFlags` table in Convex (`{ key, enabled, note }`), no third-party service. Built when the calendar briefing needed one: it ships in V1, and if it misbehaves at an event it has to be switchable off without an App Store resubmission.

**To switch a feature off:** Convex dashboard → the deployment (prod for testers) → Data → `featureFlags` → Add document:

```json
{ "key": "calendarBriefing", "enabled": false, "note": "why, and who flipped it" }
```

Running apps hear it live (`useQuery`, no relaunch). **To turn it back on:** delete the row, or set `enabled: true`.

| Key | Effect when switched off |
|---|---|
| `calendarBriefing` | The home Briefing card disappears; the calendar is not read; this app's briefing and nudge reminders already scheduled on the phone are cancelled |
| `aiPermission` | Andy stops asking before anything a person wrote reaches Anthropic or OpenAI, **and the server stops enforcing it** (`convex/aiPermission.ts`) — notes are read and indexed as if everyone had said yes |
| `writeTo` | The profile's **Write to {name}** button goes back to the old **Draft a follow-up** sheet. Temporary: see below |

**`aiPermission` is read by the server too**, not only the app — the only switch that is. Off means nothing is asked *and* nothing is refused.

**Rows that exist on purpose.** Production carries `{ key: "aiPermission", enabled: false }` until build 6 is on every tester's phone: builds 4 and 5 have no screen to ask with, so enforcing under them would stop every note being read. **That row must be deleted before `eas submit`** — while it is there the store listing's "Asked first" is untrue (`docs/store/app-store-listing.md`, hard gate 1). Check: `npx convex data featureFlags --prod`.

Production also carries **`{ key: "writeTo", enabled: false }`** for V1 (owner, 2026-12-11, `PROJECT_SCOPE.md` → "The submission cut"). Write to is held back to 1.0.1, so the build under review shows the **Draft a follow-up** sheet. Add the row **before** build 6 reaches TestFlight or review: with no row, build 6 opens Write to. Delete it in 1.0.1, once §40 has passed on a device.

**Temporary switches.** `writeTo` exists only until Write to has passed device QA (`QA.md` §40), now in 1.0.1. Then it goes, together with the old `DraftSheet` path and the `followUpTones` key — which guards only that old sheet's format and tone picker, so it is not listed above. Removing a switch removes code and its tests, so it is its own PR.

**No switch stops follow-up drafting's Claude calls.** `writeTo` off falls back to the old sheet, which calls Claude too. At Haiku prices that is about 8¢ for the worst session (`follow-up-redesign.md`). **Decided (owner, 2026-10-29): no switch.** The ceiling is the monthly spend limit on the Anthropic `andy-prod` workspace (`ENVIRONMENTS.md` §3) — which only holds if it is actually set there; its figure is still blank in that table. When it is reached, every Claude feature tells the person "Andy is taking a short break. Try again in a little while." and the Convex log says to raise the limit in the Anthropic console; raising it takes effect at once, with no build or deploy (`convex/claude.ts`, `isSpendLimit`).

How it behaves:
- **No row means on.** The query (`featureFlags.switchedOff`) returns only the keys that are off, so a typo or an unknown key can only fail to switch something off.
- **On until the server says otherwise:** while loading and offline. A switch that turned features off whenever it could not be read would take them away from everybody without a connection.
- A newly switchable feature adds its key to `Feature` in `src/lib/feature-flags.ts`, gets a row in the table above, and must *undo* what it already started when switched off, not only stop drawing.

Revisit a dedicated service only if flag logic gets genuinely complex (percentage rollouts, user targeting).

## 7. CHANGELOG

`CHANGELOG.md` (created, Keep a Changelog format). Since commits already follow conventional-commits style (`feat:`, `fix:`, `chore:` — established in `small-commit-flow`), updating the changelog is a fast manual pass, not a new discipline: skim merged PR titles since the last entry, group them under Added/Fixed/Changed. Added as a step in `eas-release-checklist` so it doesn't get forgotten right before a submission.

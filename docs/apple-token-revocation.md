# Sign in with Apple — revoking tokens on account deletion

Apple requires an app that offers Sign in with Apple to **revoke the person's
Apple tokens when they delete their account** (App Review Guideline 5.1.1(v);
technote TN3194, Oct 2025). Clerk deletes its own user but does not do this,
and its native Apple hook does not give the app the authorization code it
would need (researched 2026-10-11).

## What is built (server)

- `convex/appleSignIn.ts`
  - `rememberAppleSignIn({ authorizationCode })` — exchanges Apple's one-time
    code (valid 5 minutes) at `appleid.apple.com/auth/token` for a refresh
    token.
  - `revokeForCurrentUser` — called by `account.deleteMyAccount` **before**
    the data is deleted; posts the refresh token to `/auth/revoke`. Apple
    being down never blocks a deletion.
- `appleTokens` table — the refresh token only, read and written by internal
  functions, never returned to the app, deleted with the account.
- **Inert until configured:** without all four variables below nothing is
  exchanged or revoked, and sign-in and deletion behave as before.

## What you set up (once)

1. developer.apple.com → Certificates, IDs & Profiles → **Keys** → **+**.
   Name it (e.g. "Andy Sign in with Apple"), tick **Sign in with Apple**,
   **Configure** → primary App ID **`com.houseofhuynh.andy`** → Save →
   Continue → Register.
2. **Download** the `.p8` file — Apple lets you do this only once. Keep it
   out of the repo.
3. Note the **Key ID** (on the key's page) and your **Team ID** (Membership
   details, top right of the developer site).
4. Set the four variables on **both** deployments (dev, then `--prod`):

   ```sh
   npx convex env set APPLE_TEAM_ID <TEAM_ID>
   npx convex env set APPLE_KEY_ID <KEY_ID>
   npx convex env set APPLE_CLIENT_ID com.houseofhuynh.andy
   npx convex env set APPLE_PRIVATE_KEY "$(awk '{printf "%s\\n", $0}' AuthKey_<KEY_ID>.p8)"
   ```

   The last line stores the key on one line with literal `\n`s, which the
   code turns back into line breaks. Repeat each with `--prod` before the
   build that uses it (README → "backend first").

## What is built (app)

- **At sign-in** (`src/lib/apple-sign-in.ts`, `useAppleSignIn`): Andy calls
  Apple's sheet itself (`expo-apple-authentication`'s `signInAsync`). It hands
  the identity token to Clerk exactly as `useSignInWithApple` does: still one
  sheet, still Clerk's sign-up → sign-in transfer. It keeps the
  `authorizationCode` in memory. The flow is a copy of `@clerk/expo` 4.14.5's
  `useSignInWithApple.ios.js`, so **re-read that file on a Clerk upgrade**.
- **Once the server has the session** (`src/app/(app)/_layout.tsx`): after
  `ensureUser`, the code goes to `rememberAppleSignIn`, which keeps the
  refresh token. A code older than five minutes is dropped, since Apple's
  expire. A sign-out before it is sent drops it too.

**No fallback at deletion (decided 2026-12-14).** The doc first planned to ask
people who signed in before this shipped to confirm with Apple again on
**Delete account**. It is not built. Production signs in to a **new** Clerk
production instance (`ENVIRONMENTS.md` §6), so everyone who uses the released
app signs in on a build that keeps the code. Only TestFlight testers on the
development instance have no kept token. Their deletion still works; it just
revokes nothing.

## Still to do (owner)

The four `APPLE_*` variables are not set (dev checked 2026-12-14; prod per
`ENVIRONMENTS.md`), so today nothing is exchanged or revoked. Follow "What you set up"
above, dev first, then `--prod`, then the device check in `QA.md` §22.

import * as AppleAuthentication from "expo-apple-authentication";
import { randomUUID } from "expo-crypto";
import { isClerkAPIResponseError } from "@clerk/expo";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import { onForgetOnThisPhone } from "./on-phone";

/**
 * Sign in with Apple, keeping Apple's one-time authorization code so that
 * deleting the account can revoke Andy's Apple tokens (App Review 5.1.1(v);
 * `docs/apple-token-revocation.md`).
 *
 * `useSignInWithApple` from `@clerk/expo/apple` throws the code away: it reads
 * only the identity token. So this is that hook's flow, read in `@clerk/expo`
 * 4.14.5 (`dist/hooks/useSignInWithApple.ios.js`), with the code kept. Still
 * one Apple sheet, still Clerk's own sign-up → sign-in transfer. **Re-read that
 * file on a Clerk upgrade** — a change there does not reach this copy.
 *
 * The code cannot be sent at once: `appleSignIn.rememberAppleSignIn` needs the
 * server to have accepted the session, and the person's `users` row to exist.
 * So it waits here, in memory only, for `(app)/_layout.tsx` to send it after
 * `ensureUser`. Apple's codes expire in five minutes; an older one is dropped.
 */

/** Apple's authorization codes are good for five minutes. */
export const APPLE_CODE_TTL_MS = 5 * 60_000;

let waiting: { code: string; at: number } | null = null;

// Signing out before it was sent: the next account must not send this one's.
onForgetOnThisPhone(() => {
  waiting = null;
});

/** Module-level, not in the hook: React's lint rule forbids writing a module variable there. */
function setWaiting(next: { code: string; at: number } | null): void {
  waiting = next;
}

/** The code from the last sign-in, once, if it is still fresh. */
export function takeAppleCode(now = Date.now()): string | null {
  const kept = waiting;
  waiting = null;
  if (kept === null || now - kept.at > APPLE_CODE_TTL_MS) return null;
  return kept.code;
}

type Result = {
  createdSessionId: string | null;
  setActive?: (params: { session: string }) => Promise<void>;
};

export function useAppleSignIn(): { startAppleAuthenticationFlow: () => Promise<Result> } {
  const { signIn, setActive, isLoaded: signInLoaded } = useSignIn();
  const { signUp, isLoaded: signUpLoaded } = useSignUp();

  async function startAppleAuthenticationFlow(): Promise<Result> {
    if (!signInLoaded || !signUpLoaded) return { createdSessionId: null };
    // A new sign-in never inherits the last one's code, sent or not: it could
    // belong to an account whose session merely expired.
    setWaiting(null);
    if (!(await AppleAuthentication.isAvailableAsync())) {
      throw new Error("Apple Authentication is not available on this device.");
    }
    let credential: AppleAuthentication.AppleAuthenticationCredential;
    try {
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: randomUUID(),
      });
    } catch (error) {
      // Dismissing the sheet is a choice, not a failure (as Clerk's hook).
      if ((error as { code?: string })?.code === "ERR_REQUEST_CANCELED") return { createdSessionId: null };
      throw error;
    }
    const { identityToken, authorizationCode, fullName } = credential;
    if (!identityToken) throw new Error("No identity token received from Apple Sign-In.");

    try {
      await signUp.create({
        strategy: "oauth_token_apple",
        token: identityToken,
        firstName: fullName?.givenName ?? undefined,
        lastName: fullName?.familyName ?? undefined,
      });
    } catch (signUpError) {
      if (
        isClerkAPIResponseError(signUpError) &&
        signUpError.errors?.some((e) => e.code === "sign_up_mode_restricted" || e.code === "sign_up_restricted_waitlist")
      ) {
        await signIn.create({ strategy: "oauth_token_apple", token: identityToken });
        if (signIn.firstFactorVerification.status === "transferable") throw signUpError;
        return finish(signIn.createdSessionId, authorizationCode);
      }
      throw signUpError;
    }
    // Already has an account: the sign-up becomes a sign-in.
    if (signUp.verifications.externalAccount.status === "transferable") {
      await signIn.create({ transfer: true });
      return finish(signIn.createdSessionId, authorizationCode);
    }
    return finish(signUp.createdSessionId, authorizationCode);
  }

  function finish(createdSessionId: string | null, authorizationCode: string | null): Result {
    if (createdSessionId && authorizationCode) setWaiting({ code: authorizationCode, at: Date.now() });
    return { createdSessionId, setActive };
  }

  return { startAppleAuthenticationFlow };
}

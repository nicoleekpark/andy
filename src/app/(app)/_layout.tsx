import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, Stack, router } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Connecting } from "@/components/connecting";
import { ConfirmHost, ConfirmProvider } from "@/components/confirm-dialog";
import { LockScreen } from "@/components/lock-screen";
import { colors } from "@/constants/theme";
import { LockedContext } from "@/lib/lock-context";
import { OutboxProvider } from "@/lib/outbox";
import { OfflineCopyProvider } from "@/lib/offline-copy";
import { AiGoAheadProvider } from "@/lib/ai-go-ahead";
import { takeAppleCode } from "@/lib/apple-sign-in";
import { PendingProvider } from "@/lib/pending-changes";
import { useOffline } from "@/lib/connection";
import { forgetOnThisPhone, outboxStore } from "@/lib/on-phone";
import { useAppLock } from "@/lib/use-app-lock";
import { onNudgeOpened, showWhileOpen } from "@/lib/notifications";

/**
 * The gate for everything that reads user data.
 *
 * Two questions, asked of two different parties:
 *
 * - **Who is signed in** is Clerk's answer, and only Clerk's "signed out" sends
 *   anyone to sign-in. Clerk can answer offline (its resource cache — see
 *   `src/app/_layout.tsx`); Convex cannot.
 * - **Whether the server has accepted that session** is Convex's answer, and
 *   nothing that reads user data shows until it has said yes once — unless
 *   Andy is offline, when there is no one to ask and the screens show only the
 *   phone's own copy (see `offline` below). "Signed in to
 *   Clerk" is not the same as "Convex accepts this token" — a misconfigured JWT
 *   template leaves Clerk reporting a session while every query returns nothing
 *   — so that state waits on <Connecting />, which offers sign-out once it gives
 *   up, rather than getting through.
 *
 * This used to gate on Convex alone and send anything unconfirmed to sign-in.
 * Offline, Convex's token refresh fails and reports "not authenticated", so a
 * signed-in person who lost their connection mid-use was thrown out to the
 * sign-in screen and lost whatever they were doing (device QA, 2026-10-06; the
 * path traced through convex 1.46.0's authentication_manager.js).
 */
/**
 * How long a session let in offline waits, once the connection is back, for
 * the server to confirm it — the same twenty seconds <Connecting /> takes to
 * give up.
 */
export const RECONNECT_GRACE_MS = 20_000;

export default function AppLayout() {
  const { isLoaded: clerkLoaded, isSignedIn, userId, signOut } = useAuth();
  const { isAuthenticated } = useConvexAuth();

  // Once the server has accepted this session, a later "not authenticated" is
  // a dropped connection, not a different person: identity changes remount this
  // whole tree (`ConvexScopedToIdentity` keys on the Clerk user id), and signing
  // out is caught by the Clerk check below. So the screens stay up, keeping
  // their state, instead of being swapped for a waiting screen. Set during
  // render rather than in an effect, so there is never a frame that unmounts
  // them first.
  const [confirmed, setConfirmed] = useState(false);
  if (isAuthenticated && !confirmed) {
    setConfirmed(true);
  }
  // Opened with no connection at all (decided 2026-10-07: a convention hall
  // with no signal): Clerk's saved session is all there is, and the server
  // cannot be asked. It is enough to let a person in — Face ID still stands
  // in front of everything, and offline the screens show only the copy this
  // account already kept on the phone (`offline-copy.tsx`). A *connected*
  // socket whose session the server refuses is not offline, so a broken token
  // still waits on <Connecting /> with Sign out.
  const offline = useOffline();
  // Let in offline, then the connection comes back: the socket opens a moment
  // before the server confirms the session, and without a grace period that
  // moment would drop the person to <Connecting /> — unmounting what they
  // were doing and asking for Face ID again (code-reviewer, 2026-10-07). So a
  // session let in offline stays in while the server is given
  // `RECONNECT_GRACE_MS` to say yes. Not for good: a session the server never
  // accepts (revoked, a broken token) still ends on <Connecting /> with Sign out.
  const [admittedOffline, setAdmittedOffline] = useState(false);
  if (offline && isSignedIn === true && !admittedOffline) {
    setAdmittedOffline(true);
  }
  const [graceOver, setGraceOver] = useState(false);
  if (offline && graceOver) {
    setGraceOver(false);
  }
  useEffect(() => {
    if (!admittedOffline || offline || isAuthenticated) return;
    const timer = setTimeout(() => setGraceOver(true), RECONNECT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [admittedOffline, offline, isAuthenticated]);
  // A first sign-in has no users row until `ensureUser` below makes one, and
  // every screen's query refuses until then ("Your account isn't set up yet")
  // — an error thrown in render, which closes a release build. Every sign-in
  // is a first one after a move to a new Clerk instance (build 7, 2026-12-14:
  // it closed on the first launch). So the screens wait for the row. Once
  // seen, a row merely loading again (a reconnect) keeps them up, like
  // `confirmed`; a session already let in offline is not taken back while the
  // row loads. But the server answering "no row" always takes them down: that
  // is the row gone, as Delete account does before its sign-out lands (build 8
  // closed there). Not a cue to run `ensureUser` again — that would bring a
  // deleted account back.
  const user = useQuery(api.users.current, isAuthenticated ? {} : "skip");
  const [hasUser, setHasUser] = useState(false);
  if (user != null && !hasUser) {
    setHasUser(true);
  }
  const waitingForUser =
    isAuthenticated && (user === null || (!hasUser && !(admittedOffline && !graceOver)));

  const inApp =
    isSignedIn === true &&
    !waitingForUser &&
    (isAuthenticated || confirmed || offline || (admittedOffline && !graceOver));

  // A row seen and then gone is a deleted account: only Delete account removes
  // it. Its own sign-out normally follows, but if anything after the deletion
  // fails (Clerk's half), Settings — and its error line — is already gone, and
  // <Connecting />'s Try again would run `ensureUser` and hand the person an
  // empty account in place of the one they deleted. So the sign-out happens
  // here too; the person chose it by deleting.
  const accountGone = hasUser && user === null;
  useEffect(() => {
    if (!accountGone) return;
    forgetOnThisPhone();
    void signOut().catch(() => {});
  }, [accountGone, signOut]);

  const ensureUser = useMutation(api.users.ensureUser);
  const rememberAppleSignIn = useAction(api.appleSignIn.rememberAppleSignIn);
  // `inApp`, not unconditionally: `useAppLock`'s effect fires whether or not
  // this component's *render output* was the lock screen, and a signed-out
  // visitor must never see a biometric prompt for a session that doesn't exist
  // yet.
  const lock = useAppLock(inApp);

  // Bootstrapping here rather than in a sign-in callback: a user who is signed
  // in but has no users row — interrupted first launch, cleared data — repairs
  // themselves on next open instead of being locked out. ensureUser is
  // idempotent, so running it on every authenticated mount is safe.
  useEffect(() => {
    if (isAuthenticated) {
      // Swallowed on purpose: without the catch it would be an unhandled
      // rejection. A first sign-in that fails here waits on <Connecting />
      // (`waitingForUser`), whose Try again remounts this layout and so runs
      // it again; an account that already has its row goes on as before.
      // Then Apple's code from this sign-in, if one is waiting: the server
      // keeps the refresh token it buys, so deleting the account can revoke it
      // (`apple-sign-in.ts`). After ensureUser, because the token is kept
      // against the users row. A failure only means no revocation later.
      ensureUser({})
        .then(() => {
          const authorizationCode = takeAppleCode();
          if (authorizationCode !== null) return rememberAppleSignIn({ authorizationCode });
        })
        .catch(() => {});
    }
  }, [isAuthenticated, ensureUser, rememberAppleSignIn]);

  // The nudge after a meeting ("Anything to remember about Marcus?") opens that person's capture
  // screen — the briefing flow's last step (PROJECT_SCOPE.md). Only once the
  // app is unlocked: subscribed while it is, so a tap that arrived behind the
  // lock screen is picked up the moment Face ID succeeds, and never shows a
  // person's page to whoever is holding a locked phone. A person deleted since
  // the nudge was scheduled lands on the capture screen's own "doesn't have
  // anyone by that link".
  // Reminders show while Andy is open, for as long as somebody is signed in
  // (device QA #13). They say only a name and a meeting, which the lock
  // screen shows anyway.
  useEffect(() => {
    if (!inApp) return;
    return showWhileOpen();
  }, [inApp]);

  const unlocked = inApp && lock.state.phase === "unlocked";
  useEffect(() => {
    if (!unlocked) return;
    return onNudgeOpened((profileId) => router.push(`/profile/${profileId}/capture`));
  }, [unlocked]);

  // Restoring the session takes a moment. Rendering the signed-out branch
  // during it would flash the sign-in screen on every launch.
  if (!clerkLoaded) {
    return <Connecting />;
  }

  if (!isSignedIn) {
    return <Redirect href="/sign-in" />;
  }

  // Signed in, not yet accepted by the server: still connecting, or offline
  // since launch. Fails closed — nothing of the user's shows — and <Connecting />
  // escalates to an explanation, a retry and a way out.
  if (!inApp) {
    return (
      <Connecting
        onSignOut={() => {
          // A sign-out the person chose: what Andy keeps on this phone goes with it.
          forgetOnThisPhone();
          void signOut().catch(() => {});
        }}
      />
    );
  }

  // A device with Face ID / Touch ID / a passcode gates the notes behind it,
  // re-checked on every return to the foreground — see `useAppLock`. A device
  // with none of those (or under jest, where the native module isn't in the
  // binary) fails open: `lock.state.phase` goes straight to "unlocked" for it,
  // since there would be nothing to unlock.
  //
  // "checking" covers too, not just "locked" — it is the state between a
  // return to the foreground and `lockAvailability`/`authenticateAsync`
  // resolving. Uncovering during it would show real content before the
  // prompt appears, which is exactly the leak this whole feature exists to
  // close.
  //
  // The lock is drawn *over* the <Stack>, never in place of it. Returning the
  // lock screen instead unmounted every screen, so a trip to another app threw
  // away a half-checked note or a typed question and landed on home (device QA,
  // 2026-10-06). Underneath the cover the app is hidden from VoiceOver and
  // takes no touches; native modals, which sit above any overlay, hide
  // themselves through `LockedContext`.
  const covered = lock.state.phase !== "unlocked";

  return (
    <LockedContext.Provider value={covered}>
      <ConfirmProvider>
      <OutboxProvider ownerId={userId!} store={outboxStore}>
      <PendingProvider ownerId={userId!}>
      <OfflineCopyProvider ownerId={userId!}>
      {/* Asks before anything reaches an AI service, and only while unlocked. */}
      <AiGoAheadProvider active={unlocked}>
        <View style={styles.fill}>
          <View
            style={styles.fill}
            pointerEvents={covered ? "none" : "auto"}
            accessibilityElementsHidden={covered}
            importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
          >
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.paper },
                headerTintColor: colors.ink,
                contentStyle: { backgroundColor: colors.paper },
                // Back is the chevron alone, on every screen (owner's choice,
                // docs/design/decisions/copy-build-4.md #27/#37). "‹ Andy"
                // read as the app or the assistant rather than home, and
                // "‹ Check this over" named a task, not a place. VoiceOver
                // still says "Back". iOS only; Android already shows no title.
                headerBackButtonDisplayMode: "minimal",
              }}
            >
              <Stack.Screen name="index" options={{ title: "Andy" }} />
              <Stack.Screen name="capture" options={{ title: "New note" }} />
              <Stack.Screen name="search" options={{ title: "Advanced search" }} />
              <Stack.Screen name="settings" options={{ title: "Settings" }} />
              {/* Titled from the note's own profile once it loads, so this is only the
                placeholder shown for the moment before the query lands. */}
              <Stack.Screen name="note/[id]" options={{ title: "Note" }} />
            </Stack>
            {/*
              Inside what the lock covers, not beside it: a confirmation left
              open across a trip to another app must be hidden by the lock and
              still be there after it (device QA build 4 #51).
            */}
            <ConfirmHost />
          </View>

          {lock.state.phase === "locked" ? (
            <View style={styles.cover}>
              <LockScreen
                kind={lock.state.kind}
                authenticating={lock.state.authenticating}
                onUnlock={lock.retry}
              />
            </View>
          ) : covered ? (
            <View style={styles.cover} testID="lock-cover" />
          ) : null}
        </View>
      </AiGoAheadProvider>
      </OfflineCopyProvider>
      </PendingProvider>
      </OutboxProvider>
      </ConfirmProvider>
    </LockedContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Opaque, on top of everything, and the same paper ground the
  // splash/connecting screens use, so the brief gap while `useAppLock`
  // decides reads as one surface rather than a flash.
  cover: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.paper,
  },
});

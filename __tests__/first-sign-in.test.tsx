import React from "react";
import { act, screen, waitFor } from "@testing-library/react-native";
import { useAuth } from "@clerk/expo";
import { useConvexAuth, useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { renderRouter } from "expo-router/testing-library";
import { answerByName, nameOf, SIGNED_UP_USER } from "../test-support/convex-mocks";

/**
 * A first sign-in has no users row until `ensureUser` makes one, and every
 * screen's query refuses until then ("Your account isn't set up yet") — thrown
 * in render, which closes a release build (build 7, 2026-12-14).
 * `(app)/_layout.tsx` therefore keeps the screens behind <Connecting /> until
 * `users.current` returns a row.
 *
 * The global `useQuery` mock answers `users.current` with a row so that route
 * tests need not care; every test here drives it from a store of its own, so
 * "no row yet" and "row arrived" are really different states.
 */
type Row = typeof SIGNED_UP_USER | null | undefined;

let user: Row;
let connected: boolean;
const listeners = new Set<() => void>();

function change(next: { user?: Row; connected?: boolean }) {
  if ("user" in next) user = next.user;
  if ("connected" in next) connected = next.connected!;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function wire(authenticated: boolean) {
  (useConvexAuth as jest.Mock).mockImplementation(() => {
    React.useSyncExternalStore(subscribe, () => user ?? connected);
    return { isLoading: false, isAuthenticated: authenticated };
  });
  (useQuery as jest.Mock).mockImplementation((reference: unknown) => {
    React.useSyncExternalStore(subscribe, () => user ?? connected);
    return nameOf(reference) === "users:current" ? user : undefined;
  });
  (useConvexConnectionState as jest.Mock).mockImplementation(() => {
    React.useSyncExternalStore(subscribe, () => connected);
    return {
      hasInflightRequests: false,
      isWebSocketConnected: connected,
      timeOfOldestInflightRequest: null,
      hasEverConnected: !connected ? false : true,
      connectionRetries: connected ? 0 : 1,
    };
  });
}

const newNote = () => screen.queryByRole("button", { name: "New note" });

beforeEach(() => {
  user = undefined;
  connected = true;
  (useAuth as jest.Mock).mockReturnValue({
    isLoaded: true,
    isSignedIn: true,
    userId: "user_a",
    getToken: jest.fn(async () => null),
    signOut: jest.fn(async () => undefined),
  });
  (useMutation as jest.Mock).mockReturnValue(jest.fn(async () => undefined));
});

afterEach(() => {
  jest.useRealTimers();
  listeners.clear();
  answerByName(useQuery, {});
  (useConvexAuth as jest.Mock).mockReturnValue({ isLoading: false, isAuthenticated: true });
  (useConvexConnectionState as jest.Mock).mockReturnValue({
    hasInflightRequests: false,
    isWebSocketConnected: true,
    timeOfOldestInflightRequest: null,
    hasEverConnected: true,
    connectionCount: 1,
  });
});

describe("first sign-in", () => {
  test("should keep the screens away and show Connecting when the server accepted the session but there is no users row", async () => {
    wire(true);
    change({ user: null });

    await renderRouter("src/app", { initialUrl: "/" });

    expect(newNote()).toBeNull();
  });

  test("should keep the screens away while the users row is still loading", async () => {
    wire(true);
    change({ user: undefined });

    await renderRouter("src/app", { initialUrl: "/" });

    expect(newNote()).toBeNull();
  });

  test("should show the screens once the users row arrives", async () => {
    wire(true);
    change({ user: null });
    await renderRouter("src/app", { initialUrl: "/" });
    expect(newNote()).toBeNull();

    await act(async () => change({ user: SIGNED_UP_USER }));

    expect(newNote()).toBeTruthy();
  });

  test("should keep the screens when the users row is lost to a reconnect after it was seen", async () => {
    wire(true);
    change({ user: SIGNED_UP_USER });
    await renderRouter("src/app", { initialUrl: "/" });
    expect(newNote()).toBeTruthy();

    await act(async () => change({ user: undefined }));
    expect(newNote()).toBeTruthy();
  });

  // Build 8 closed on Delete account: the users row went, and home's queries
  // threw "Your account isn't set up yet" before the sign-out landed. The
  // server saying "no row" is never a reconnect.
  test("should take the screens away when the server says the users row is gone", async () => {
    wire(true);
    change({ user: SIGNED_UP_USER });
    await renderRouter("src/app", { initialUrl: "/" });
    expect(newNote()).toBeTruthy();

    await act(async () => change({ user: null }));
    expect(newNote()).toBeNull();
    // And signed out, so Try again cannot make the deleted account anew.
    const { signOut } = (useAuth as jest.Mock)();
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  test("should not sign out a first sign-in that is still waiting for its row", async () => {
    wire(true);
    change({ user: null });
    await renderRouter("src/app", { initialUrl: "/" });

    expect(newNote()).toBeNull();
    const { signOut } = (useAuth as jest.Mock)();
    expect(signOut).not.toHaveBeenCalled();
  });

  test("should not hold back a session let in offline while the users row loads after the connection returns", async () => {
    jest.useFakeTimers();
    // Opened with no signal: the server has not accepted anything.
    wire(false);
    change({ user: undefined, connected: false });
    await renderRouter("src/app", { initialUrl: "/" });
    expect(newNote()).toBeTruthy();

    // The connection returns and the server accepts, but no row has been read.
    wire(true);
    await act(async () => change({ connected: true }));

    expect(newNote()).toBeTruthy();
  });
});

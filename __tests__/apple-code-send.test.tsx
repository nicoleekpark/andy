import { screen, waitFor, act, renderHook } from "@testing-library/react-native";
import { useAction, useConvexAuth, useMutation } from "convex/react";
import { getFunctionName } from "convex/server";
import * as AppleAuthentication from "expo-apple-authentication";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import { renderRouter } from "expo-router/testing-library";
import { useAppleSignIn } from "@/lib/apple-sign-in";
import { forgetOnThisPhone } from "@/lib/on-phone";

/**
 * (app)/_layout.tsx sends Apple's waiting authorization code to
 * `appleSignIn.rememberAppleSignIn`, and only after `ensureUser` has
 * resolved: the token is kept against the users row, which ensureUser makes.
 * The code is put in waiting by the real `useAppleSignIn`, as a sign-in would.
 */
async function codeWaiting(code: string) {
  (AppleAuthentication.signInAsync as jest.Mock).mockResolvedValue({
    identityToken: "id-token",
    authorizationCode: code,
    fullName: null,
  });
  (useSignIn as jest.Mock).mockReturnValue({ isLoaded: true, signIn: {}, setActive: jest.fn() });
  (useSignUp as jest.Mock).mockReturnValue({
    isLoaded: true,
    signUp: {
      create: jest.fn(async () => undefined),
      createdSessionId: "sess",
      verifications: { externalAccount: { status: "verified" } },
    },
  });
  const { result } = await renderHook(() => useAppleSignIn());
  await result.current.startAppleAuthenticationFlow();
}

function wire(ensureUser: jest.Mock, remember: jest.Mock) {
  (useConvexAuth as jest.Mock).mockReturnValue({ isLoading: false, isAuthenticated: true });
  (useMutation as jest.Mock).mockReturnValue(ensureUser);
  // `api` is a Proxy that makes a new object per access: compare by name.
  (useAction as jest.Mock).mockImplementation((ref) =>
    getFunctionName(ref) === "appleSignIn:rememberAppleSignIn" ? remember : jest.fn(async () => undefined),
  );
}

describe("sending Apple's code from the app layout", () => {
  afterEach(() => {
    forgetOnThisPhone();
  });

  test("should send the waiting code only after ensureUser has resolved", async () => {
    await codeWaiting("code-9");
    let finishEnsureUser!: () => void;
    const ensureUser = jest.fn(() => new Promise<void>((resolve) => (finishEnsureUser = resolve)));
    const remember = jest.fn(async () => undefined);
    wire(ensureUser, remember);

    await renderRouter("src/app", { initialUrl: "/" });
    await waitFor(() => expect(ensureUser).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(remember).not.toHaveBeenCalled();

    await act(async () => finishEnsureUser());

    await waitFor(() => expect(remember).toHaveBeenCalledTimes(1));
    expect(remember).toHaveBeenCalledWith({ authorizationCode: "code-9" });
  });

  test("should not call rememberAppleSignIn when no code is waiting", async () => {
    const ensureUser = jest.fn(async () => "id");
    const remember = jest.fn(async () => undefined);
    wire(ensureUser, remember);

    await renderRouter("src/app", { initialUrl: "/" });
    await waitFor(() => expect(ensureUser).toHaveBeenCalledTimes(1));
    await act(async () => {});

    expect(remember).not.toHaveBeenCalled();
  });

  test("should still render the app when rememberAppleSignIn rejects", async () => {
    await codeWaiting("code-3");
    const remember = jest.fn(async () => {
      throw new Error("apple said no");
    });
    wire(
      jest.fn(async () => "id"),
      remember,
    );

    await renderRouter("src/app", { initialUrl: "/" });

    await waitFor(() => expect(remember).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "New note" })).toBeTruthy();
  });

  test("should still render the app and send nothing when ensureUser rejects", async () => {
    await codeWaiting("code-4");
    const ensureUser = jest.fn(async () => {
      throw new Error("network error");
    });
    const remember = jest.fn(async () => undefined);
    wire(ensureUser, remember);

    await renderRouter("src/app", { initialUrl: "/" });

    await waitFor(() => expect(ensureUser).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(remember).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "New note" })).toBeTruthy();
  });
});

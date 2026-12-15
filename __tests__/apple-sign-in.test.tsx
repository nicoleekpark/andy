import { renderHook } from "@testing-library/react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import { APPLE_CODE_TTL_MS, takeAppleCode, useAppleSignIn } from "@/lib/apple-sign-in";
import { forgetOnThisPhone } from "@/lib/on-phone";

/**
 * The real `useAppleSignIn`, driven through mocked Apple and Clerk legacy
 * hooks (jest.setup.ts). What matters here is that Apple's authorization code
 * is kept in memory exactly when a session was created, handed over once, and
 * never outlives five minutes or a sign-out. Sending it is tested with the
 * app layout in auth-gate.test.tsx.
 */
const signInAsync = AppleAuthentication.signInAsync as jest.Mock;

function credential(over: Record<string, unknown> = {}) {
  return { identityToken: "id-token", authorizationCode: "code-1", fullName: null, ...over };
}

function clerk(signUp: object, signIn: object = {}) {
  const setActive = jest.fn();
  (useSignIn as jest.Mock).mockReturnValue({ isLoaded: true, signIn, setActive });
  (useSignUp as jest.Mock).mockReturnValue({ isLoaded: true, signUp });
  return setActive;
}

async function runFlow() {
  const { result } = await renderHook(() => useAppleSignIn());
  return result.current.startAppleAuthenticationFlow();
}

describe("useAppleSignIn", () => {
  afterEach(() => {
    forgetOnThisPhone();
  });

  test("should keep Apple's code once when a new account is created", async () => {
    signInAsync.mockResolvedValue(credential());
    clerk({
      create: jest.fn(async () => undefined),
      createdSessionId: "sess_new",
      verifications: { externalAccount: { status: "verified" } },
    });

    const result = await runFlow();

    expect(result.createdSessionId).toBe("sess_new");
    expect(takeAppleCode()).toBe("code-1");
    expect(takeAppleCode()).toBeNull();
  });

  test("should keep Apple's code when an existing account is signed in by transfer", async () => {
    signInAsync.mockResolvedValue(credential({ authorizationCode: "code-2" }));
    const signIn = { create: jest.fn(async () => undefined), createdSessionId: "sess_old" };
    clerk(
      {
        create: jest.fn(async () => undefined),
        createdSessionId: null,
        verifications: { externalAccount: { status: "transferable" } },
      },
      signIn,
    );

    const result = await runFlow();

    expect(signIn.create).toHaveBeenCalledWith({ transfer: true });
    expect(result.createdSessionId).toBe("sess_old");
    expect(takeAppleCode()).toBe("code-2");
  });

  test("should keep nothing when the person dismisses the Apple sheet", async () => {
    signInAsync.mockRejectedValue(Object.assign(new Error("x"), { code: "ERR_REQUEST_CANCELED" }));
    clerk({});

    const result = await runFlow();

    expect(result.createdSessionId).toBeNull();
    expect(takeAppleCode()).toBeNull();
  });

  test("should drop a code older than five minutes when it is taken", async () => {
    signInAsync.mockResolvedValue(credential());
    clerk({
      create: jest.fn(async () => undefined),
      createdSessionId: "sess_new",
      verifications: { externalAccount: { status: "verified" } },
    });
    await runFlow();

    expect(takeAppleCode(Date.now() + APPLE_CODE_TTL_MS + 1000)).toBeNull();
  });

  test("should drop a waiting code when the person signs out", async () => {
    signInAsync.mockResolvedValue(credential());
    clerk({
      create: jest.fn(async () => undefined),
      createdSessionId: "sess_new",
      verifications: { externalAccount: { status: "verified" } },
    });
    await runFlow();

    forgetOnThisPhone();

    expect(takeAppleCode()).toBeNull();
  });

  test("should not hand over an earlier unsent code when a later sign-in ends without one", async () => {
    signInAsync.mockResolvedValue(credential({ authorizationCode: "code-A" }));
    clerk({
      create: jest.fn(async () => undefined),
      createdSessionId: "sess_a",
      verifications: { externalAccount: { status: "verified" } },
    });
    await runFlow(); // code A is kept and not taken

    signInAsync.mockRejectedValue(Object.assign(new Error("x"), { code: "ERR_REQUEST_CANCELED" }));
    await runFlow();

    expect(takeAppleCode()).toBeNull();
  });

  test("should not hand over an earlier unsent code when a later session has no code", async () => {
    signInAsync.mockResolvedValue(credential({ authorizationCode: "code-A" }));
    clerk({
      create: jest.fn(async () => undefined),
      createdSessionId: "sess_a",
      verifications: { externalAccount: { status: "verified" } },
    });
    await runFlow();

    signInAsync.mockResolvedValue(credential({ authorizationCode: null }));
    await runFlow();

    expect(takeAppleCode()).toBeNull();
  });
});

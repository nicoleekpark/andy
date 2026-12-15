import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useAuth } from "@clerk/expo";
import { useAction, useConvexAuth, useConvexConnectionState } from "convex/react";
import { renderRouter } from "expo-router/testing-library";
import { fileStore, loadOutbox, type OutboxNote, type OutboxStore } from "../src/lib/outbox";
import { answerDialog, spyOnConfirm } from "../test-support/dialog";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as native from "@/lib/native";
import { fingerprintOf, forgetOnThisPhone } from "@/lib/on-phone";
import { useWriteTo } from "@/components/write-to";
import { ConfirmProvider } from "@/components/confirm-dialog";

/**
 * Notes kept on this phone while offline (`src/lib/outbox.tsx`): what is kept,
 * who sees it, and that it goes when its owner signs out. "On disk" is
 * jest.setup.ts's in-memory `expo-file-system`, emptied before every test.
 */

const files = () =>
  (jest.requireMock("expo-file-system") as { __files: Map<string, string> }).__files;
const fs = () =>
  jest.requireMock("expo-file-system") as { __files: Map<string, string>; __folders: Set<string> };
const OUTBOX = "file:///documents/outbox/notes.json";
const COPIED = "file:///documents/clipboard/copied.json";
const DRAFT = "file:///documents/capture-draft/draft.json";

function note(ownerId: string, text: string): OutboxNote {
  return { id: `${ownerId}-${text}`, ownerId, keptAt: 1, today: "2026-10-07", text, kind: "typed" };
}

function memory(initial: string | null): OutboxStore & { contents: string | null; aside: string[] } {
  const store = {
    contents: initial,
    aside: [] as string[],
    read: () => store.contents,
    write: (next: string) => {
      store.contents = next;
    },
    setAside: () => {
      if (store.contents !== null) store.aside.push(store.contents);
      store.contents = null;
    },
    remove: () => {
      store.contents = null;
      store.aside = [];
    },
  };
  return store;
}

function signedInAs(userId: string | undefined, signOut = jest.fn(async () => undefined)) {
  (useAuth as jest.Mock).mockReturnValue({
    isLoaded: true,
    isSignedIn: userId !== undefined,
    userId,
    getToken: jest.fn(async () => null),
    signOut,
  });
  return signOut;
}

function online(isWebSocketConnected: boolean) {
  (useConvexConnectionState as jest.Mock).mockReturnValue({
    hasInflightRequests: false,
    isWebSocketConnected,
    timeOfOldestInflightRequest: null,
    hasEverConnected: true,
    connectionCount: 1,
    connectionRetries: 0,
    inflightMutations: 0,
    inflightActions: 0,
  });
}

afterEach(() => {
  jest.restoreAllMocks();
  signedInAs("user_default");
  online(true);
  (useAction as jest.Mock).mockReturnValue(jest.fn(async () => undefined));
});

/**
 * This app's meeting reminders, pending with iOS. They carry a person's name,
 * so a sign-out the person chose takes them too (R15 in
 * docs/design/decisions/calendar-connection.md). The module is mocked whole —
 * its exports cannot be spied on — with only what the app calls.
 */
jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  dismissNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => "id"),
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

function remindersPending() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const notifications = require("expo-notifications");
  (notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue([
    { identifier: "ours", content: { data: { kind: "andy.briefing" } } },
    { identifier: "someone-else", content: { data: {} } },
  ]);
  (notifications.getPresentedNotificationsAsync as jest.Mock).mockResolvedValue([
    { request: { identifier: "shown-ours", content: { data: { kind: "andy.briefing" } } } },
    { request: { identifier: "shown-else", content: { data: {} } } },
  ]);
  jest.spyOn(Image, "clearDiskCache").mockResolvedValue(true);
  jest.spyOn(Image, "clearMemoryCache").mockResolvedValue(true);
  return notifications.cancelScheduledNotificationAsync as jest.Mock;
}

/** The delivered ones, in Notification Center, after `remindersPending`. */
function dismissed() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-notifications").dismissNotificationAsync as jest.Mock;
}

describe("outbox store", () => {
  test("should give each account only its own notes, and remove anyone else's from the phone", () => {
    const store = memory(JSON.stringify([note("me", "mine"), note("someone-else", "theirs")]));

    expect(loadOutbox(store, "me").map((n) => n.text)).toEqual(["mine"]);
    expect(JSON.parse(store.contents!)).toEqual([note("me", "mine")]);
  });

  test("should remove the file outright when nothing in it is this account's", () => {
    const store = memory(JSON.stringify([note("someone-else", "theirs")]));

    expect(loadOutbox(store, "me")).toEqual([]);
    expect(store.contents).toBeNull();
  });

  test("should set a damaged file aside, never overwrite it", () => {
    const store = memory("{not json");

    expect(loadOutbox(store, "me")).toEqual([]);
    // Kept, out of the way: the next note must not land on top of it.
    expect(store.aside).toEqual(["{not json"]);
    expect(store.contents).toBeNull();
  });

  test("should not take the app down when cleaning up the file fails", () => {
    const store = memory(JSON.stringify([note("me", "mine"), note("someone-else", "theirs")]));
    store.write = () => {
      throw new Error("disk full");
    };

    expect(loadOutbox(store, "me").map((n) => n.text)).toEqual(["mine"]);
  });
});

describe("outbox file", () => {
  const fs = () => files();

  test("should write whole or not at all — a write cut off between its two steps still reads back", () => {
    const store = fileStore();
    store.write(JSON.stringify([note("me", "first")]));
    // Killed after the new contents were written aside but before the swap.
    fs().set("file:///documents/outbox/notes.next.json", JSON.stringify([note("me", "first"), note("me", "second")]));
    fs().delete(OUTBOX);

    expect(loadOutbox(store, "me").map((n) => n.text)).toEqual(["first", "second"]);
  });

  test("should keep a damaged file's bytes when the next note is kept", () => {
    const store = fileStore();
    fs().set(OUTBOX, "{half a fi");

    expect(loadOutbox(store, "me")).toEqual([]);
    store.write(JSON.stringify([note("me", "new")]));

    expect(JSON.parse(fs().get(OUTBOX)!)).toEqual([note("me", "new")]);
    expect([...fs().values()]).toContain("{half a fi");
  });

  test("should remove everything, set-aside files included, when forgotten", () => {
    const store = fileStore();
    fs().set(OUTBOX, "{half a fi");
    loadOutbox(store, "me");
    store.write(JSON.stringify([note("me", "new")]));

    store.remove();

    expect(fs().size).toBe(0);
  });
});

describe("outbox in the app", () => {
  test("should say on home how many notes are waiting, offline", async () => {
    files().set(OUTBOX, JSON.stringify([note("user_default", "one"), note("user_default", "two")]));
    online(false);

    await renderRouter("src/app", { initialUrl: "/" });

    expect(screen.getByText("2 notes kept on this phone, waiting for Andy to read them.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Read the first now/ })).toBeNull();
  });

  test("should open the oldest waiting note to be read, once online", async () => {
    // Only where the tap leads is under test; the reading it starts never ends.
    (useAction as jest.Mock).mockReturnValue(jest.fn(() => new Promise(() => {})));
    files().set(OUTBOX, JSON.stringify([note("user_default", "one"), note("user_default", "two")]));

    const result = renderRouter("src/app", { initialUrl: "/" });
    await result;
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: /2 notes kept on this phone\. Read the first now/ }));
    });

    expect(result.getPathname()).toBe("/capture");
    expect(result.getSearchParams()).toEqual({ outbox: "user_default-one" });
  });

  test("should open a waiting note recorded on someone's page from that page", async () => {
    // Only where the tap leads is under test; the reading it starts never ends.
    (useAction as jest.Mock).mockReturnValue(jest.fn(() => new Promise(() => {})));
    files().set(OUTBOX, JSON.stringify([{ ...note("user_default", "one"), aboutProfileId: "contact-1" }]));

    const result = renderRouter("src/app", { initialUrl: "/" });
    await result;
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: /Read it now/ }));
    });

    expect(result.getPathname()).toBe("/profile/contact-1/capture");
  });

  test("should not show another account's waiting notes, and should remove them", async () => {
    files().set(OUTBOX, JSON.stringify([note("someone-else", "theirs")]));

    await renderRouter("src/app", { initialUrl: "/" });

    expect(screen.queryByTestId("outbox-line")).toBeNull();
    expect(files().has(OUTBOX)).toBe(false);
  });

  test("should keep the notes when the session merely ends (expired, revoked) — only a chosen sign-out forgets them", async () => {
    files().set(OUTBOX, JSON.stringify([note("user_default", "one")]));
    signedInAs(undefined);

    const result = renderRouter("src/app", { initialUrl: "/" });
    await result;

    await waitFor(() => expect(result.getPathname()).toBe("/sign-in"));
    expect(files().has(OUTBOX)).toBe(true);
  });

  test("should forget the notes kept on this phone when its owner chooses to sign out", async () => {
    files().set(OUTBOX, JSON.stringify([note("user_default", "one")]));
    // A note left half-written on the capture screen (device QA #52).
    files().set(DRAFT, JSON.stringify([{ id: "d1", ownerId: "user_default", keptAt: 1, today: "2026-10-13", source: "manual", words: "Priya moved" }]));
    const signOut = signedInAs("user_default");
    const cancel = remindersPending();
    fs().__folders.add("file:///caches/ImagePicker");
    files().set("file:///caches/ImagePicker/card.jpg", "jpeg bytes");
    // Andy's own camera: the frame it takes, and the copy made small to read.
    files().set("file:///caches/Camera/frame.jpg", "jpeg bytes");
    files().set("file:///caches/ImageManipulator/small.jpg", "jpeg bytes");
    spyOnConfirm().mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === "Sign out")?.onPress?.();
    });

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(files().has(OUTBOX)).toBe(false);
    expect(files().has(DRAFT)).toBe(false);
    // A reminder naming somebody must not outlive the account on this phone —
    // pending, or already delivered and sitting in Notification Center.
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("ours"));
    expect(cancel).not.toHaveBeenCalledWith("someone-else");
    await waitFor(() => expect(dismissed()).toHaveBeenCalledWith("shown-ours"));
    expect(dismissed()).not.toHaveBeenCalledWith("shown-else");
    // Nor a photo: picked copies (profile photos, business cards) and the
    // image cache go too.
    expect(fs().__folders.has("file:///caches/ImagePicker")).toBe(false);
    expect(files().has("file:///caches/ImagePicker/card.jpg")).toBe(false);
    expect(files().has("file:///caches/Camera/frame.jpg")).toBe(false);
    expect(files().has("file:///caches/ImageManipulator/small.jpg")).toBe(false);
    expect(Image.clearDiskCache).toHaveBeenCalled();
    expect(Image.clearMemoryCache).toHaveBeenCalled();
  });

  test("should ask before signing out while notes are still waiting", async () => {
    files().set(OUTBOX, JSON.stringify([note("user_default", "one")]));
    const signOut = signedInAs("user_default");
    const alert = spyOnConfirm().mockImplementation(() => {});

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    });

    expect(signOut).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      "Sign out?",
      "This phone has 1 note Andy hasn't read yet. Signing out deletes it.",
      expect.any(Array),
    );
  });

  // The clipboard: Andy's copy of a follow-up draft goes; anything copied
  // since, in any app, is the person's (owner's decision, 2026-10-11).
  function clipboardHolds(text: string) {
    jest.spyOn(native, "hasNativeModule").mockReturnValue(true);
    jest.spyOn(Clipboard, "getStringAsync").mockResolvedValue(text);
    return jest.spyOn(Clipboard, "setStringAsync").mockResolvedValue(true);
  }

  test("should clear the clipboard on sign-out while it still holds Andy's copy", async () => {
    signedInAs("user_default");
    files().set(COPIED, JSON.stringify({ fingerprint: fingerprintOf("Hope Berlin is treating you well.") }));
    const set = clipboardHolds("Hope Berlin is treating you well.");

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    });

    await waitFor(() => expect(set).toHaveBeenCalledWith(""));
    expect(files().has(COPIED)).toBe(false);
  });

  test("should leave the clipboard alone when something else was copied since", async () => {
    signedInAs("user_default");
    files().set(COPIED, JSON.stringify({ fingerprint: fingerprintOf("Hope Berlin is treating you well.") }));
    const set = clipboardHolds("a link the person copied in Safari");

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    });

    await waitFor(() => expect(Clipboard.getStringAsync).toHaveBeenCalled());
    expect(set).not.toHaveBeenCalled();
    expect(files().has(COPIED)).toBe(false);
  });

  test("should sign straight out when nothing is waiting", async () => {
    const signOut = signedInAs("user_default");
    const alert = spyOnConfirm();

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });

  test("should forget the notes when signing out from the connecting screen", async () => {
    jest.useFakeTimers();
    try {
      files().set(OUTBOX, JSON.stringify([note("user_default", "one")]));
      const signOut = signedInAs("user_default");
      const cancel = remindersPending();
      (useConvexAuth as jest.Mock).mockReturnValue({ isLoading: false, isAuthenticated: false });

      await renderRouter("src/app", { initialUrl: "/" });
      await act(async () => {
        jest.advanceTimersByTime(20_000);
      });
      await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(files().has(OUTBOX)).toBe(false);
      await act(async () => {});
      expect(cancel).toHaveBeenCalledWith("ours");
    } finally {
      (useConvexAuth as jest.Mock).mockReturnValue({ isLoading: false, isAuthenticated: true });
      jest.useRealTimers();
    }
  });

  test("should forget the notes when the account is deleted", async () => {
    files().set(OUTBOX, JSON.stringify([note("user_default", "one")]));
    const signOut = signedInAs("user_default");
    (useAction as jest.Mock).mockReturnValue(jest.fn(async () => undefined));
    const cancel = remindersPending();

    await renderRouter("src/app", { initialUrl: "/settings" });
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    });
    await answerDialog("Delete account");

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(files().has(OUTBOX)).toBe(false);
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("ours"));
  });
});

describe("Write to sheet, tucked away", () => {
  const { Pressable, Text } = jest.requireActual("react-native") as typeof import("react-native");
  function Tucked() {
    const sheet = useWriteTo("profile-1");
    return (
      <>
        <Text testID="kept-text">{sheet.request}</Text>
        <Pressable testID="type-it" onPress={() => sheet.setRequest("ask if she is free Thursday")}>
          <Text>type</Text>
        </Pressable>
        <Pressable testID="tuck-it" onPress={sheet.tuck}>
          <Text>tuck</Text>
        </Pressable>
      </>
    );
  }
  const tree = () => (
    <ConfirmProvider>
      <Tucked />
    </ConfirmProvider>
  );

  test("should open empty on a remounted screen when the phone was forgotten after the sheet was tucked away", async () => {
    const first = await render(tree());
    await fireEvent.press(screen.getByTestId("type-it"));
    await fireEvent.press(screen.getByTestId("tuck-it"));
    await first.unmount();

    // Control: left alone, the text is still there on the next mount.
    const second = await render(tree());
    expect(screen.getByTestId("kept-text")).toHaveTextContent("ask if she is free Thursday");
    await second.unmount();

    forgetOnThisPhone();
    await render(tree());

    expect(screen.getByTestId("kept-text")).toHaveTextContent("");
    expect(screen.getByTestId("kept-text").props.children).toBe("");
  });
});

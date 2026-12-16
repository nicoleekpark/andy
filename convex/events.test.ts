/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { matchEventsIn } from "./calendarMatch";
import schema from "./schema";

/**
 * Event notes, server half (`docs/design/decisions/event-notes.md`): one
 * recording about a gathering, saved as one note on an `entityType: "event"`
 * profile, with each person's details on their own `noteMentions` row.
 */

const modules = import.meta.glob("./**/*.ts");

// An explicit `subject` on every identity: without one, convex-test hashes the
// whole identity and one user silently becomes two.
const ALICE = { subject: "alice", name: "Alice", email: "alice@example.com" };
const BOB = { subject: "bob", name: "Bob", email: "bob@example.com" };

async function setup() {
  const t = convexTest(schema, modules);
  await t.withIdentity(ALICE).mutation(api.users.ensureUser, {});
  await t.withIdentity(BOB).mutation(api.users.ensureUser, {});
  return t;
}

type T = Awaited<ReturnType<typeof setup>>;

/** A person Alice chose to keep, with a note of their own. */
async function keep(
  t: T,
  name: string,
  opts: { newOne?: boolean; who?: typeof ALICE; relationshipContext?: string } = {},
) {
  const result = await t.withIdentity(opts.who ?? ALICE).mutation(api.notes.saveCapture, {
    transcript: `A note about ${name}.`,
    draft: {
      primary: {
        name,
        entityType: "person",
        relationshipContext: opts.relationshipContext ?? null,
        tags: [],
        firstMetDate: null,
        keyFacts: [],
      },
      mentions: [],
    },
    source: "manual",
    ...(opts.newOne ? { resolutions: [{ name, profileId: null }] } : {}),
  });
  return result.profileId;
}

/** saveEvent's arguments for a party where Priya and Marcus came up. */
function party(
  overrides: {
    transcript?: string;
    eventName?: string;
    keyFacts?: string[];
    people?: { name: string; quote: string; facts: string[] }[];
    resolutions?: { name: string; profileId: string | null }[];
  } = {},
) {
  return {
    transcript:
      overrides.transcript ??
      "Holiday party at Sam's. Priya is training for a marathon. Marcus just moved to Denver.",
    eventName: overrides.eventName ?? "Holiday party",
    keyFacts: overrides.keyFacts ?? ["At Sam's place"],
    people: overrides.people ?? [
      { name: "Priya", quote: "Priya is training for a marathon.", facts: ["Training for a marathon"] },
      { name: "Marcus", quote: "Marcus just moved to Denver.", facts: ["Just moved to Denver"] },
    ],
    source: "voice" as const,
    ...(overrides.resolutions ? { resolutions: overrides.resolutions } : {}),
  };
}

async function linksOf(t: T, noteId: Id<"notes">) {
  return t.run(async (ctx) =>
    (await ctx.db.query("noteMentions").collect()).filter((l) => l.noteId === noteId),
  );
}

test("saveEvent keeps one note on an event profile, each person's details on their own link", async () => {
  const t = await setup();
  const priya = await keep(t, "Priya", { relationshipContext: "friend" });

  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());
  expect(saved.createdMentionCount).toBe(1);

  await t.run(async (ctx) => {
    const event = await ctx.db.get(saved.profileId);
    expect(event).toMatchObject({
      name: "Holiday party",
      entityType: "event",
      tags: [],
      autoCreated: false,
    });
    expect(event?.relationshipContext).toBeUndefined();
    expect(event?.firstMetDate).toBeUndefined();

    const notes = (await ctx.db.query("notes").collect()).filter(
      (n) => n.profileId === saved.profileId,
    );
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      _id: saved.noteId,
      text: "Holiday party at Sam's. Priya is training for a marathon. Marcus just moved to Denver.",
      keyFacts: ["At Sam's place"],
    });

    // Search is scheduled for the note, the same as any capture.
    const scheduled = await ctx.db.system.query("_scheduled_functions").collect();
    expect(
      scheduled.some(
        (job) =>
          job.name.includes("embedNotes") &&
          JSON.stringify(job.args).includes(saved.noteId),
      ),
    ).toBe(true);
  });

  const links = await linksOf(t, saved.noteId);
  expect(links).toHaveLength(2);
  const priyaLink = links.find((l) => l.profileId === priya);
  expect(priyaLink).toMatchObject({
    name: "Priya",
    quote: "Priya is training for a marathon.",
    facts: ["Training for a marathon"],
  });
  const marcusLink = links.find((l) => l.profileId !== priya);
  expect(marcusLink?.facts).toEqual(["Just moved to Denver"]);

  await t.run(async (ctx) => {
    // Somebody new: a person Andy made, with a name and nothing inferred (R2).
    const marcus = await ctx.db.get(marcusLink!.profileId);
    expect(marcus).toMatchObject({
      name: "Marcus",
      entityType: "person",
      tags: [],
      autoCreated: true,
    });
    expect(marcus?.relationshipContext).toBeUndefined();
    expect(marcus?.firstMetDate).toBeUndefined();
    // Somebody kept: unchanged by the event.
    const kept = await ctx.db.get(priya);
    expect(kept).toMatchObject({ relationshipContext: "friend", tags: [] });
  });
});

test("saveEvent asks which one when two people share a name, and honours the answer", async () => {
  const t = await setup();
  const first = await keep(t, "Priya");
  const second = await keep(t, "Priya", { newOne: true });
  expect(second).not.toBe(first);

  const people = [{ name: "Priya", quote: "Priya came.", facts: ["Came"] }];

  await expect(
    t.withIdentity(ALICE).mutation(api.notes.saveEvent, party({ people })),
  ).rejects.toThrow(/more than one Priya/);

  const picked = await t.withIdentity(ALICE).mutation(
    api.notes.saveEvent,
    party({ people, resolutions: [{ name: "Priya", profileId: second }] }),
  );
  expect((await linksOf(t, picked.noteId))[0]?.profileId).toBe(second);

  const fresh = await t.withIdentity(ALICE).mutation(
    api.notes.saveEvent,
    party({ people, resolutions: [{ name: "Priya", profileId: null }] }),
  );
  expect(fresh.createdMentionCount).toBe(1);
  const freshId = (await linksOf(t, fresh.noteId))[0]?.profileId;
  expect([first, second]).not.toContain(freshId);
});

test("saveEvent refuses another user's profile id in resolutions", async () => {
  const t = await setup();
  const bobsPriya = await keep(t, "Priya", { who: BOB });
  await keep(t, "Priya");

  await expect(
    t.withIdentity(ALICE).mutation(
      api.notes.saveEvent,
      party({
        people: [{ name: "Priya", quote: "Priya came.", facts: [] }],
        resolutions: [{ name: "Priya", profileId: bobsPriya }],
      }),
    ),
  ).rejects.toThrow(/couldn't tell who/);

  // And nothing of Alice's was half-written.
  await t.run(async (ctx) => {
    const events = (await ctx.db.query("profiles").collect()).filter(
      (p) => p.entityType === "event",
    );
    expect(events).toHaveLength(0);
  });
});

test("an event is never offered for a spoken name, a capture's subject or a calendar match", async () => {
  const t = await setup();
  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());

  const asked = await t
    .withIdentity(ALICE)
    .query(api.profiles.resolveNames, { names: ["Holiday party", "Holiday"] });
  expect(asked.every((q) => q.candidates.length === 0)).toBe(true);

  // A note "about" Holiday party files under a new person, never the event.
  const capture = await t.withIdentity(ALICE).mutation(api.notes.saveCapture, {
    transcript: "Holiday party again.",
    draft: {
      primary: {
        name: "Holiday party",
        entityType: "person",
        relationshipContext: null,
        tags: [],
        firstMetDate: null,
        keyFacts: [],
      },
      mentions: [],
    },
    source: "manual",
  });
  expect(capture.profileId).not.toBe(saved.profileId);

  // And a resolution naming the event's id is refused, not followed.
  await expect(
    t.withIdentity(ALICE).mutation(
      api.notes.saveEvent,
      party({
        people: [{ name: "Holiday party", quote: "x", facts: [] }],
        resolutions: [{ name: "Holiday party", profileId: saved.profileId }],
      }),
    ),
  ).rejects.toThrow(/couldn't tell who/);

  const event = await t.run(async (ctx) => ctx.db.get(saved.profileId));
  const [matched] = matchEventsIn(
    [event!],
    [],
    [{ eventId: "e1", title: "Holiday party", startsAt: 0, endsAt: 1, attendeeNames: ["Holiday party"] }],
  );
  expect(matched?.people).toEqual([]);
  expect(matched?.ambiguous).toEqual([]);
});

test("saveEvent enforces its ceilings", async () => {
  const t = await setup();
  const asAlice = t.withIdentity(ALICE);

  const many = Array.from({ length: 33 }, (_, i) => ({
    name: `Person ${i}`,
    quote: "came",
    facts: [],
  }));
  await expect(asAlice.mutation(api.notes.saveEvent, party({ people: many }))).rejects.toThrow(
    /32 people/,
  );
  await expect(
    asAlice.mutation(
      api.notes.saveEvent,
      party({ people: [{ name: "Priya", quote: "q", facts: ["x".repeat(501)] }] }),
    ),
  ).rejects.toThrow(/longer than a fact/);
  await expect(
    asAlice.mutation(api.notes.saveEvent, party({ keyFacts: ["x".repeat(501)] })),
  ).rejects.toThrow(/longer than a fact/);
  await expect(
    asAlice.mutation(api.notes.saveEvent, party({ transcript: "x".repeat(12_001) })),
  ).rejects.toThrow(/longer than Andy can take/);
  await expect(
    asAlice.mutation(api.notes.saveEvent, party({ eventName: "  \n " })),
  ).rejects.toThrow(/Name the event/);
  await expect(
    asAlice.mutation(api.notes.saveEvent, party({ eventName: "x".repeat(121) })),
  ).rejects.toThrow(/longer than Andy can store/);
  await expect(
    asAlice.mutation(
      api.notes.saveEvent,
      party({
        resolutions: Array.from({ length: 33 }, (_, i) => ({ name: `P${i}`, profileId: null })),
      }),
    ),
  ).rejects.toThrow(/too many people/);
  await expect(
    asAlice.mutation(
      api.notes.saveEvent,
      party({
        people: Array.from({ length: 30 }, (_, i) => ({
          name: `Person ${i}`,
          quote: "q",
          facts: Array.from({ length: 2 }, () => "y".repeat(400)),
        })),
      }),
    ),
  ).rejects.toThrow(/more detail/);

  // A multi-line name is kept as one line.
  const saved = await asAlice.mutation(
    api.notes.saveEvent,
    party({ eventName: "Holiday\n  party" }),
  );
  const event = await t.run(async (ctx) => ctx.db.get(saved.profileId));
  expect(event?.name).toBe("Holiday party");
});

test("deleting an event removes its note, links, and the people only it named — not the people kept", async () => {
  const t = await setup();
  const priya = await keep(t, "Priya");
  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());
  const marcus = (await linksOf(t, saved.noteId)).find((l) => l.profileId !== priya)!.profileId;

  const removed = await t
    .withIdentity(ALICE)
    .mutation(api.profiles.remove, { profileId: saved.profileId });
  expect(removed).toEqual({ removedNoteCount: 1, removedAutoCreatedCount: 1 });

  await t.run(async (ctx) => {
    expect(await ctx.db.get(saved.profileId)).toBeNull();
    expect(await ctx.db.get(saved.noteId)).toBeNull();
    expect(await ctx.db.get(marcus)).toBeNull();
    expect(await ctx.db.get(priya)).not.toBeNull();
  });
  expect(await linksOf(t, saved.noteId)).toHaveLength(0);
});

test("deleting a person clears their details on event links; the link keeps its name and quote", async () => {
  const t = await setup();
  const priya = await keep(t, "Priya");
  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());

  await t.withIdentity(ALICE).mutation(api.profiles.remove, { profileId: priya });

  const links = await linksOf(t, saved.noteId);
  const priyaLink = links.find((l) => l.profileId === priya);
  expect(priyaLink).toMatchObject({ name: "Priya", quote: "Priya is training for a marathon." });
  expect(priyaLink?.facts).toBeUndefined();
  // Everyone else's details are untouched.
  expect(links.find((l) => l.profileId !== priya)?.facts).toEqual(["Just moved to Denver"]);
});

test("the person edit refuses an event rather than turning it into a person", async () => {
  const t = await setup();
  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());

  await expect(
    t.withIdentity(ALICE).mutation(api.profiles.updateProfile, {
      profileId: saved.profileId,
      name: "Holiday party",
      entityType: "person",
      relationshipContext: "",
      firstMetDate: "",
      tags: [],
      aliases: [],
    }),
  ).rejects.toThrow(/can't edit an event/);
  const event = await t.run(async (ctx) => ctx.db.get(saved.profileId));
  expect(event?.entityType).toBe("event");
});

test("a name said twice in one event is one person, with both details kept", async () => {
  const t = await setup();
  const saved = await t.withIdentity(ALICE).mutation(
    api.notes.saveEvent,
    party({
      people: [
        { name: "Priya", quote: "Priya is training.", facts: ["Training for a marathon"] },
        { name: "priya", quote: "Priya's son plays.", facts: ["Her son plays cello"] },
      ],
    }),
  );
  const links = await linksOf(t, saved.noteId);
  expect(links).toHaveLength(1);
  expect(links[0]?.facts).toEqual(["Training for a marathon", "Her son plays cello"]);
});

test("two spellings that reach one person make one link, with both details kept", async () => {
  const t = await setup();
  const maisie = await keep(t, "Maisie Park");
  const saved = await t.withIdentity(ALICE).mutation(
    api.notes.saveEvent,
    party({
      people: [
        { name: "Maisie Park", quote: "Maisie Park was there.", facts: ["Back from Seoul"] },
        { name: "Maisie", quote: "Maisie said hi.", facts: ["Starting a new job"] },
      ],
    }),
  );
  const links = await linksOf(t, saved.noteId);
  expect(links).toHaveLength(1);
  expect(links[0]).toMatchObject({
    profileId: maisie,
    quote: "Maisie Park was there.",
    facts: ["Back from Seoul", "Starting a new job"],
  });
});

test("deleting an event's note from the note screen takes the event with it, and only an event", async () => {
  const t = await setup();
  const priya = await keep(t, "Priya");
  const saved = await t.withIdentity(ALICE).mutation(api.notes.saveEvent, party());
  const marcus = (await linksOf(t, saved.noteId)).find((l) => l.profileId !== priya)!.profileId;

  const removed = await t.withIdentity(ALICE).mutation(api.notes.remove, { noteId: saved.noteId });
  expect(removed).toMatchObject({ removedEvent: true, removedStubCount: 1 });

  await t.run(async (ctx) => {
    expect(await ctx.db.get(saved.profileId)).toBeNull();
    expect(await ctx.db.get(marcus)).toBeNull();
    expect(await ctx.db.get(priya)).not.toBeNull();
  });

  // A person left with no notes is still kept: they were chosen.
  const priyaNote = await t.run(async (ctx) =>
    (await ctx.db.query("notes").collect()).find((n) => n.profileId === priya)!._id,
  );
  const again = await t.withIdentity(ALICE).mutation(api.notes.remove, { noteId: priyaNote });
  expect(again.removedEvent).toBe(false);
  expect(await t.run(async (ctx) => ctx.db.get(priya))).not.toBeNull();
});

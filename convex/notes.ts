import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { removeEmptyEvent, removeOrphanedAutoCreated } from "./cleanup";
import {
  candidatesForSpokenName,
  MAX_ALIASES,
  matchKey,
  mergeTags,
  nameUpdateFor,
  withNameUpdate,
} from "./naming";
import { nameToFileUnder, possessiveBases } from "./possessive";
import { withoutEmbedding } from "./offlineViews";
import schema from "./schema";
import { getAuthenticatedUser } from "./users";
import {
  MAX_DRAFT_CHARS,
  MAX_NAME_CHARS,
  MAX_TRANSCRIPT_CHARS,
  draftValidator,
} from "./extractionPrompt";

/**
 * Writing a capture to the database — the step where an extracted draft stops
 * being a suggestion and becomes the user's data.
 *
 * The shape of this file is set by one rule from CLAUDE.md: Convex has no
 * row-level security, so ownership is enforced here, by hand, on every read and
 * every write. The strongest version of that is not to *check* ids but to never
 * accept them: this mutation takes people's **names**, resolves them against
 * the caller's own profiles, and creates what is missing. There is no argument
 * through which one user could reach another user's row, so there is nothing to
 * forget to check.
 */

const MAX_MENTIONS = 32;

/** How far back a kept-offline note may be dated. */
export const MAX_KEPT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The date a note is filed under: when it was kept, if that is believable,
 * otherwise now. Believable means not in the future (a phone clock ahead of
 * the server's must not file a note under tomorrow) and no older than
 * `MAX_KEPT_AGE_MS` — a client is a public caller, and backdating years would
 * let any note slide anywhere in a timeline. The fallback is the save time
 * rather than an error: the note itself is fine, and refusing it would lose
 * what someone was told over a clock.
 */
export function noteDate(keptAt: number | undefined, now: number): number {
  if (keptAt === undefined || !Number.isFinite(keptAt)) return now;
  if (keptAt > now || now - keptAt > MAX_KEPT_AGE_MS) return now;
  return keptAt;
}

/**
 * Which person a name means, when the caller keeps more than one by it.
 *
 * Keyed by name rather than by position, so the same mechanism settles the
 * primary and any mention without a second shape to keep in step with the
 * draft's array.
 *
 * This is the first id these mutations accept, and it is worth saying why
 * the old rule bends rather than breaks. Taking names only was the strongest
 * form of ownership safety — nothing to check, because nothing could be
 * reached. It held while names were unique, and they are not: people share
 * them, and refusing to save the second 치선 was the app telling the user
 * their friend does not exist. A name that matches two profiles simply is not
 * an answer, so something has to carry the choice. Every id here is
 * normalised and proven to belong to the caller *and* to match the name it
 * resolves (`nameResolver`), so it can select among their own rows and
 * nothing else.
 */
const resolutionsValidator = v.optional(
  v.array(
    v.object({
      name: v.string(),
      /**
       * Which person, or `null` for "none of them — a new one".
       *
       * The null case is not a convenience. A name that matches exactly one
       * profile used to join it silently, and there was no way to say the
       * Priya just met is not the Priya already kept. Two people sharing a
       * name is asked about; one person sharing a name with somebody new
       * was not, even though that is the moment the second one appears.
       */
      profileId: v.union(v.string(), v.null()),
    }),
  ),
);

type Resolution = { name: string; profileId: string | null };

/**
 * Turning spoken names into the caller's people, one way for every capture.
 *
 * Shared by `saveCapture` and `saveEvent` because both answer the same
 * question with the same screen (`profiles.resolveNames`): a second copy
 * would agree with the first until one of them was fixed, and a screen
 * asking about a different set of names than the mutation acts on is how a
 * note gets filed against somebody nobody offered (`CLAUDE.md`).
 *
 * An event never answers to a name — `namesOf` gives it none — so neither
 * path can file a person's words under one.
 */
async function nameResolver(
  ctx: MutationCtx,
  userId: Id<"users">,
  resolutions: Resolution[],
) {
  // One scan of the caller's own profiles, reused for the primary and every
  // mention. `by_user` is the only way in, so nothing outside this user's
  // data is ever in scope to be matched against.
  // Mutable: a profile created partway through this call — the subject, or
  // an earlier mention — has to be visible to whatever is resolved next, the
  // same way it always was for an exact repeat of its own name.
  const owned: Doc<"profiles">[] = await ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();

  // Every match, not the first, and every one a spoken name could mean —
  // exactly, or the way "Maisie" means "Maisie Park". A name two people
  // answer to is not an answer, and picking whichever row was written first
  // files the note on a coin toss, which is the failure this path exists to
  // avoid. See `candidatesForSpokenName` in `naming.ts` for the relation and
  // why it still keeps 지선 away from 지선희.
  const byName = (spokenName: string): Doc<"profiles">[] =>
    candidatesForSpokenName(owned, spokenName);

  /**
   * The caller's answer for a name: a profile of theirs that goes by it, or
   * `null` meaning "make a new person even though that name is taken".
   */
  const chosen = new Map<string, Doc<"profiles"> | null>();
  for (const resolution of resolutions) {
    if (resolution.profileId === null) {
      chosen.set(matchKey(resolution.name), null);
      continue;
    }
    const id = ctx.db.normalizeId("profiles", resolution.profileId);
    const picked = id === null ? null : await ctx.db.get("profiles", id);
    // The name the screen offered this profile for, and **only** that.
    //
    // The resolution's own name always. The name it is a possessive of only
    // when nobody answers to the name itself — which is the same condition
    // `profiles.resolveNames` uses to decide whether to offer a possessive
    // candidate at all. The two have to agree: a caller keeping both "Mark"
    // and "Marks" is only ever offered Marks for "Marks", so accepting Mark
    // here would accept a choice no screen made.
    //
    // `security-reviewer` found them disagreeing and reproduced it. Not
    // reachable through the app — the screen only ever sends back an id
    // `resolveNames` returned — but a guard whose reason is "the screen
    // offered it" has to mean that.
    const offered = byName(resolution.name);
    // The possessive fallback only when the name itself reached nobody —
    // the same condition `profiles.resolveNames` uses to decide whether to
    // offer one, so the two cannot drift into disagreeing about what a
    // screen was allowed to send back. They did once; `security-reviewer`
    // found it.
    const alsoOffered =
      offered.length > 0
        ? []
        : possessiveBases(resolution.name).flatMap((base) => byName(base));
    const wasOffered = (profile: Doc<"profiles">) =>
      offered.some((one) => one._id === profile._id) ||
      alsoOffered.some((one) => one._id === profile._id);
    if (
      picked === null ||
      picked.userId !== userId ||
      !wasOffered(picked)
    ) {
      // Not "which of these did you mean" but "that is not one of these" —
      // a stale screen, or an id that was never on offer.
      throw new ConvexError(
        "Andy couldn't tell who that note was about. Try recording it again.",
      );
    }
    chosen.set(matchKey(resolution.name), picked);
  }

  /**
   * The profile a spoken name refers to: the only match, the one the caller
   * picked, or `null` when nobody by that name exists yet.
   *
   * Throws rather than guesses when several people answer to it and no
   * choice came with the note. The screen asks before saving, so reaching
   * this means the question was skipped — a client calling the mutation
   * directly, or a draft edited after the check.
   */
  function resolve(name: string): Doc<"profiles"> | null {
    const key = matchKey(name);

    // An answer is checked before the count, so "not any of them" works when
    // the name matches one person as well as when it matches several. That
    // one-match case is the whole point: it is where a second person by an
    // existing name is born, and it used to be the case with no way out.
    if (chosen.has(key)) {
      return chosen.get(key) ?? null;
    }

    const matches = byName(name);
    if (matches.length <= 1) {
      return matches[0] ?? null;
    }
    throw new ConvexError(
      `You've written about more than one ${name.trim()}. Say which one this note is about.`,
    );
  }


  return { owned, byName, resolve };
}

type Resolver = Pick<Awaited<ReturnType<typeof nameResolver>>, "owned" | "resolve">;

type Link = {
  profileId: Id<"profiles">;
  name: string;
  quote: string;
  facts?: string[];
};

/**
 * The people a note names, each resolved to somebody kept or created.
 *
 * Those created are marked `autoCreated` — Andy made them up from a name,
 * rather than the user choosing to keep somebody. That is what decides
 * whether they survive the note being deleted.
 *
 * Name, kind and nothing else on a new person: no relationship, first-met
 * date or tags, ever. Whatever the note implied about how the speaker knows
 * them was never confirmed as that, and the link's quote already records how
 * they came up, in the note's own words (and for an event, R2 of
 * `event-notes.md` says the same in so many words).
 */
async function resolvePeople(
  ctx: MutationCtx,
  userId: Id<"users">,
  { owned, resolve }: Resolver,
  people: {
    name: string;
    entityType: "person" | "animal";
    quote: string;
    facts?: string[];
  }[],
  /** Names already spoken for — the subject of a note about one person. */
  seen: Set<string>,
): Promise<{ links: Link[]; createdMentionCount: number }> {
  const links: Link[] = [];
  const linkByKey = new Map<string, Link>();
  const linkByProfile = new Map<Id<"profiles">, Link>();
  let createdMentionCount = 0;

  // One link per person per note, however many ways they were named: the
  // same name twice, or two spellings that reach one person ("Maisie" and
  // "Maisie Park"). Their details join the first link — the first quote is
  // kept, being verbatim — rather than being dropped or split across two
  // rows that render as the same person twice.
  const mergeInto = (first: Link, facts: string[] | undefined) => {
    if (facts !== undefined) {
      first.facts = [...new Set([...(first.facts ?? []), ...facts])];
    }
  };

  for (const person of people) {
    const name = person.name.trim();
    const key = matchKey(name);
    if (name === "") {
      continue;
    }
    if (seen.has(key)) {
      // The same name twice in one event is one answer (resolutions are
      // keyed by name), so its details join the first rather than being
      // dropped: a person's details are never lost silently. In a note about
      // one person, a repeat — or the subject — carries no details and is
      // skipped as it always was.
      const first = linkByKey.get(key);
      if (first !== undefined) {
        mergeInto(first, person.facts);
      }
      continue;
    }
    seen.add(key);

    const quote = person.quote.trim();
    const facts = person.facts;

    const found = resolve(name);
    const already = found === null ? undefined : linkByProfile.get(found._id);
    if (already !== undefined) {
      mergeInto(already, facts);
      linkByKey.set(key, already);
      continue;
    }
    if (found !== null) {
      // The profile's own spelling, not the one heard: while the profile
      // exists this is unused, and if it is ever deleted the note should read
      // the way the rest of the app read it, not the way it was first misheard.
      const link = { profileId: found._id, name: found.name, quote, facts };
      links.push(link);
      linkByKey.set(key, link);
      linkByProfile.set(found._id, link);
      continue;
    }

    // Filed under the name, not the grammar: "see Prisley's show" reaches here
    // as a mention, and a person called "Prisley's" is how it used to be
    // stored.
    const filedAs = nameToFileUnder(name);
    const stubId = await ctx.db.insert("profiles", {
      userId,
      name: filedAs,
      entityType: person.entityType,
      tags: [],
      autoCreated: true,
    });
    const link = { profileId: stubId, name: filedAs, quote, facts };
    links.push(link);
    linkByKey.set(key, link);
    linkByProfile.set(stubId, link);
    createdMentionCount += 1;

    // So a second mention of the same new person in this same note resolves
    // to the row just created instead of inserting them twice, and so an
    // overlapping later mention — "Maisie" after "Maisie Park" — finds them
    // too.
    const inserted = await ctx.db.get("profiles", stubId);
    if (inserted !== null) {
      owned.push(inserted);
    }
  }

  return { links, createdMentionCount };
}

/**
 * The links themselves, once the note they point at exists. `userId` is
 * stamped on the link as well as on both ends: Convex has no foreign keys, so
 * a read filtering by owner must be able to do so without first loading the
 * note.
 */
async function insertLinks(
  ctx: MutationCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
  links: Link[],
) {
  for (const link of links) {
    await ctx.db.insert("noteMentions", {
      userId,
      noteId,
      profileId: link.profileId,
      name: link.name,
      quote: link.quote,
      // Absent rather than empty, so a mention in a note about one person
      // looks the way every link written before events does.
      ...(link.facts !== undefined && link.facts.length > 0
        ? { facts: link.facts }
        : {}),
    });
  }
}

export const saveCapture = mutation({
  args: {
    /** What was actually said. Stored verbatim as the note's body. */
    transcript: v.string(),
    /** The draft, as the user confirmed it — not necessarily as Claude wrote it. */
    draft: draftValidator,
    source: v.union(
      v.literal("voice"),
      v.literal("manual"),
      v.literal("business_card"),
      v.literal("photo"),
      v.literal("calendar_nudge"),
    ),
    /** Which person a name means — see `resolutionsValidator`. */
    resolutions: resolutionsValidator,
    /**
     * When the note was kept on the phone, for a note written offline and
     * saved later (`src/lib/outbox.tsx`): the timeline should say the day it
     * was said, not the day the hall's Wi-Fi came back. Honoured only when it
     * is in the past and recent — see `noteDate`.
     */
    keptAt: v.optional(v.number()),
    /**
     * The person ticked "Update {name}'s name" (or "Add … as another name")
     * on review (device QA B5-8, part 2). Only the *kind* of change travels:
     * what to change it to is the subject's name as written, and whether that
     * change is still the one on offer is re-derived here by `nameUpdateFor`,
     * the function that made the offer — so the screen can only say yes to it.
     */
    nameChange: v.optional(v.union(v.literal("rename"), v.literal("alias"))),
  },
  returns: v.object({
    profileId: v.id("profiles"),
    noteId: v.id("notes"),
    /** True when this capture created the primary profile rather than appending. */
    createdProfile: v.boolean(),
    /** How many mentioned people were new, so the UI can say what it did. */
    createdMentionCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const text = args.transcript.trim();
    if (text === "") {
      throw new ConvexError("There's nothing to save yet.");
    }
    // Same ceiling the extraction action applies. Repeated rather than assumed:
    // this is a separate public entry point, and a client could call it without
    // ever going through extraction.
    if (text.length > MAX_TRANSCRIPT_CHARS) {
      throw new ConvexError(
        "That note is longer than Andy can take in one go. Try splitting it into two.",
      );
    }

    // A fact the user blanked out instead of deleting is a fact they removed.
    // Filtered here rather than on the screen because this mutation is a public
    // entry point in its own right.
    const keyFacts = args.draft.primary.keyFacts
      .map((fact) => fact.trim())
      .filter((fact) => fact !== "");

    const relationshipContext =
      args.draft.primary.relationshipContext?.trim() || null;

    const primaryName = args.draft.primary.name.trim();
    if (primaryName === "") {
      // Extraction returns an empty name when a note is too garbled to identify
      // anyone. Saving that would create a nameless profile nobody can ever
      // find again.
      throw new ConvexError(
        "Andy couldn't tell who this note is about. Add a name and try again.",
      );
    }

    if (JSON.stringify(args.draft).length > MAX_DRAFT_CHARS) {
      throw new ConvexError(
        "There's more detail in that note than Andy can save at once. Try splitting it into two.",
      );
    }

    // One answer per name a draft can carry, plus the subject. Unbounded before
    // this — every non-null entry costs a `ctx.db.get` before it is ever used,
    // and a caller reaching the mutation directly is not held to what the
    // screen would send. Same reasoning as MAX_MENTIONS, one line above.
    if ((args.resolutions ?? []).length > MAX_MENTIONS + 1) {
      throw new ConvexError(
        "That note names too many people at once. Try splitting it into two.",
      );
    }

    if (args.draft.mentions.length > MAX_MENTIONS) {
      throw new ConvexError(
        "That note mentions too many people at once. Try splitting it into two.",
      );
    }

    const { owned, byName, resolve } = await nameResolver(
      ctx,
      user._id,
      args.resolutions ?? [],
    );

    const { primary } = args.draft;
    const existing = resolve(primaryName);

    let profileId: Id<"profiles">;
    let createdProfile = false;

    if (existing === null) {
      profileId = await ctx.db.insert("profiles", {
        userId: user._id,
        // Filed under the name, not the grammar. `nameToFileUnder` only ever
        // changes a written possessive — "Prisley's" is Prisley — because an
        // apostrophe-possessive is never somebody's name. A bare trailing s is
        // left alone: Parks is a surname, and that case gets a question.
        name: nameToFileUnder(primaryName),
        entityType: primary.entityType,
        // `null` is extraction's "the note didn't say"; the table spells that
        // as an absent field. Converting here keeps the two conventions from
        // leaking into each other.
        relationshipContext: relationshipContext ?? undefined,
        tags: mergeTags([], primary.tags),
        firstMetDate: primary.firstMetDate ?? undefined,
        autoCreated: false,
      });
      createdProfile = true;
      // Visible to whatever this note resolves next — a mention naming the
      // short form of the person just created as the subject, in this same
      // note, the same reason a mention's own stub is pushed below.
      const created = await ctx.db.get("profiles", profileId);
      if (created !== null) {
        owned.push(created);
      }
    } else {
      profileId = existing._id;

      // Appending to someone who already exists must not overwrite what is
      // already known about them. A later note that simply doesn't repeat a
      // detail is not a statement that the detail was wrong — so fields are
      // only filled in when empty, and tags accumulate.
      const patch: Partial<Doc<"profiles">> = {};

      if (existing.autoCreated) {
        // They were created from a passing mention and now have a note of their
        // own, so they are a real profile from here on.
        patch.autoCreated = false;
        // The one field promotion overwrites rather than fills, and only
        // because the table requires it: a stub had to be inserted with some
        // entityType before anybody had said what this person is, so the value
        // sitting there is a guess made from somebody else's note. A note about
        // them is a direct statement and outranks it.
        //
        // Nothing else needs an exception. A stub carries no relationship, no
        // tags and no dates — a mention no longer claims any of those — so the
        // ordinary fill-when-empty rules below are already right for it.
        //
        // Except an animal. V1 files every subject as a person (`peopleOnly`,
        // extractionPrompt.ts), so "person" here is no longer the note's
        // statement — it is the rule's. A dog created from a passing mention
        // before that rule must not be turned into a person by the first
        // note about it.
        if (existing.entityType !== "animal") {
          patch.entityType = primary.entityType;
        }
      }

      if (
        existing.relationshipContext === undefined &&
        relationshipContext !== null
      ) {
        patch.relationshipContext = relationshipContext;
      }
      if (existing.firstMetDate === undefined && primary.firstMetDate !== null) {
        patch.firstMetDate = primary.firstMetDate;
      }

      const merged = mergeTags(existing.tags, primary.tags);
      if (merged.length !== existing.tags.length) {
        patch.tags = merged;
      }

      if (args.nameChange !== undefined) {
        // Offered only for a person the name itself reached — never through a
        // possessive guess — so the same holds here.
        const spoken = nameToFileUnder(primaryName);
        const update = byName(primaryName).some((one) => one._id === existing._id)
          ? nameUpdateFor(existing, spoken)
          : null;
        // `null` means there is nothing left to change — she answers to the
        // name already — so the tick is already true and there is nothing to
        // refuse. A *different* change than the one ticked is a stale screen.
        if (update !== null) {
          if (update !== args.nameChange) {
            throw new ConvexError(
              "Andy couldn't update that name. Look at it again and save.",
            );
          }
          const next = withNameUpdate(existing, spoken, update);
          if (
            next.name.length > MAX_NAME_CHARS ||
            next.aliases.some((alias) => alias.length > MAX_NAME_CHARS)
          ) {
            throw new ConvexError("That name is longer than Andy can store.");
          }
          if (next.aliases.length > MAX_ALIASES) {
            throw new ConvexError(
              "That is more names than Andy can keep for one person.",
            );
          }
          patch.name = next.name;
          patch.aliases = next.aliases;
        }
      }

      if (Object.keys(patch).length > 0) {
        await ctx.db.patch("profiles", profileId, patch);
      }
    }

    // Mentions become real rows so that "who was at that dinner" is answerable
    // later. The link itself is written after the note exists, since it needs
    // the note's id. A note must never list its own subject as a mention of
    // itself, hence the subject's name starting `seen`.
    const { links, createdMentionCount } = await resolvePeople(
      ctx,
      user._id,
      { owned, resolve },
      args.draft.mentions,
      new Set<string>([matchKey(primaryName)]),
    );

    const noteId = await ctx.db.insert("notes", {
      userId: user._id,
      profileId,
      text,
      // Empty rather than absent would claim "extraction ran and found nothing",
      // which is a different thing from a note that never had an extraction.
      keyFacts: keyFacts.length > 0 ? keyFacts : undefined,
      source: args.source,
      // The moment of capture. `createdAt` exists separately from
      // `_creationTime` so a note can be backdated to when the conversation
      // actually happened — a note kept offline carries that moment.
      createdAt: noteDate(args.keptAt, Date.now()),
    });

    // After the note, because each link points at it. `userId` is stamped on
    // the link as well as on both ends: Convex has no foreign keys, so a read
    // filtering by owner must be able to do so without first loading the note.
    await insertLinks(ctx, user._id, noteId, links);

    // Search is a consequence of saving, not a step in it. Scheduled rather
    // than awaited because embedding is a network call to OpenAI and a mutation
    // cannot make one — and because a note the user just confirmed must be
    // saved whether or not a third party is reachable this second. If the embed
    // fails the note is simply not findable yet; `embeddings:backfillEmbeddings`
    // is what repairs that.
    await ctx.scheduler.runAfter(0, internal.embeddings.embedNotes, {
      noteIds: [noteId],
    });

    return { profileId, noteId, createdProfile, createdMentionCount };
  },
});

/**
 * How long a single fact may run.
 *
 * `MAX_DRAFT_CHARS` bounded a whole draft on the way in, but that ceiling lived
 * on the capture path and this is a second public door into the same rows. A
 * fact is a short sentence; anything past this is somebody pasting a document
 * into a field, which costs them storage and costs every later read.
 */
const MAX_FACT_CHARS = 500;

/**
 * Saving an event: one recording about a gathering, with each person's part
 * kept on their own link (`docs/design/decisions/event-notes.md`, Final
 * design).
 *
 * The event is a profile of its own (`entityType: "event"`) so the note keeps
 * a required `profileId`; the words are stored once, on one note, with one
 * embedding. Every person named goes through the same name resolution as
 * `saveCapture` — the same `resolutions`, the same `profiles.resolveNames`
 * question on review — and each one's details go on their `noteMentions` row.
 *
 * R2: only what was said. Nobody in an event gains a relationship, a first-met
 * date or a tag from it, whether they are new or already kept; the event's own
 * details (where, when, what happened) go on the note's `keyFacts`.
 */
export const saveEvent = mutation({
  args: {
    /** What was actually said. Stored verbatim as the note's body. */
    transcript: v.string(),
    /** What the event is called — Andy suggests it, review can change it. */
    eventName: v.string(),
    /** The event's own details: where, when, what happened (R2). */
    keyFacts: v.optional(v.array(v.string())),
    /** Who was there, as confirmed on review. */
    people: v.array(
      v.object({
        name: v.string(),
        /** Where they came up, copied verbatim out of the note. */
        quote: v.string(),
        /** What was said about them — only that (R2). */
        facts: v.array(v.string()),
      }),
    ),
    /** Which person a name means — see `resolutionsValidator`. */
    resolutions: resolutionsValidator,
    /** Event mode reads words; a photo is one person's card or page. */
    source: v.union(v.literal("voice"), v.literal("manual")),
    /** When it happened or was kept, honoured only if believable — `noteDate`. */
    keptAt: v.optional(v.number()),
  },
  returns: v.object({
    /** The event's own profile. */
    profileId: v.id("profiles"),
    noteId: v.id("notes"),
    /** How many people were new, so the UI can say what it did. */
    createdMentionCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    // The same ceilings `saveCapture` applies, repeated because this is its
    // own public entry point and a caller need not have come through review.
    const text = args.transcript.trim();
    if (text === "") {
      throw new ConvexError("There's nothing to save yet.");
    }
    if (text.length > MAX_TRANSCRIPT_CHARS) {
      throw new ConvexError(
        "That note is longer than Andy can take in one go. Try splitting it into two.",
      );
    }

    // One line by contract: it is a title on a page and a line in a prompt.
    const eventName = args.eventName.replace(/\s+/g, " ").trim();
    if (eventName === "") {
      throw new ConvexError("Name the event.");
    }
    if (eventName.length > MAX_NAME_CHARS) {
      throw new ConvexError("That name is longer than Andy can store.");
    }

    // R4: the cap is said on review, never applied here by dropping people.
    if (args.people.length > MAX_MENTIONS) {
      throw new ConvexError(
        "Andy can keep 32 people from one note. Save this, then add the rest in another note.",
      );
    }
    if ((args.resolutions ?? []).length > MAX_MENTIONS) {
      throw new ConvexError(
        "That note names too many people at once. Try splitting it into two.",
      );
    }
    if (
      JSON.stringify({ people: args.people, keyFacts: args.keyFacts }).length >
      MAX_DRAFT_CHARS
    ) {
      throw new ConvexError(
        "There's more detail in that note than Andy can save at once. Try splitting it into two.",
      );
    }

    // A detail blanked out instead of deleted is a detail removed.
    const clean = (facts: string[]) =>
      facts.map((fact) => fact.trim()).filter((fact) => fact !== "");
    const keyFacts = clean(args.keyFacts ?? []);
    const people = args.people.map((person) => ({
      name: person.name,
      // An event's people are people: an animal at a party is a later
      // question, and V1 files nobody new as an animal (`peopleOnly`).
      entityType: "person" as const,
      quote: person.quote,
      facts: clean(person.facts),
    }));
    if (
      [...keyFacts, ...people.flatMap((person) => person.facts)].some(
        (fact) => fact.length > MAX_FACT_CHARS,
      )
    ) {
      throw new ConvexError("That's longer than a fact. Try splitting it up.");
    }

    // A name several people answer to throws, and the throw rolls back every
    // write this mutation made — so no event is left with half its people.
    const resolver = await nameResolver(ctx, user._id, args.resolutions ?? []);
    const { links, createdMentionCount } = await resolvePeople(
      ctx,
      user._id,
      resolver,
      people,
      new Set<string>(),
    );

    // Chosen, not invented: the person named it and saved it, so it is never
    // swept up as somebody Andy made from a passing name.
    const profileId = await ctx.db.insert("profiles", {
      userId: user._id,
      name: eventName,
      entityType: "event",
      tags: [],
      autoCreated: false,
    });

    const noteId = await ctx.db.insert("notes", {
      userId: user._id,
      profileId,
      text,
      // Absent rather than empty, as `saveCapture` writes it.
      keyFacts: keyFacts.length > 0 ? keyFacts : undefined,
      source: args.source,
      createdAt: noteDate(args.keptAt, Date.now()),
    });

    await insertLinks(ctx, user._id, noteId, links);

    // Exactly as `saveCapture`: search is a consequence of saving, scheduled
    // so the note is kept whether or not OpenAI answers this second.
    await ctx.scheduler.runAfter(0, internal.embeddings.embedNotes, {
      noteIds: [noteId],
    });

    return { profileId, noteId, createdMentionCount };
  },
});

/**
 * One saved note, for the screen that edits it.
 *
 * The note's id arrives from a route the way `profiles.withNotes`'s does, so it
 * gets the same treatment: normalised, fetched, and proven to belong to the
 * caller before any field of it is returned. One `null` covers "no such note"
 * and "not yours", so a guessed id cannot be used to learn which of the two it
 * was.
 */
export const byId = query({
  args: { noteId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      note: schema.doc("notes"),
      /** Whose timeline this note sits on, for the screen's title. */
      profileName: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const noteId = ctx.db.normalizeId("notes", args.noteId);
    if (noteId === null) {
      return null;
    }

    const note = await ctx.db.get("notes", noteId);
    if (note === null || note.userId !== user._id) {
      return null;
    }

    // Checked in its own right rather than trusted because the note pointed at
    // it: Convex has no foreign keys, so "a note's profile has the same owner"
    // is an invariant this code keeps, not one the database enforces.
    const profile = await ctx.db.get("profiles", note.profileId);
    const profileName =
      profile !== null && profile.userId === user._id ? profile.name : "";

    // Without its search vector, like every note a screen receives.
    return { note: withoutEmbedding(note), profileName };
  },
});

/**
 * Correcting a note that is already saved.
 *
 * This is the missing half of the confirm step. Extraction can attribute a fact
 * to the wrong person — measured on 2026-08-31, "어머니가 많이 힘들어하신다"
 * came back as "어머니 때문에 힘들어한다", moving the hardship onto the person
 * the note was filed under — and recognition mishears a syllable that changes a
 * sentence's grammar. Both are caught by a person reading the review screen,
 * and until now both were permanent the moment they were saved: the review
 * screen is reachable exactly once, before the write.
 *
 * Text and facts only. The note's subject, its date and its source are not
 * editable here: moving a note to another person is a different operation with
 * its own consequences for the mention links, and rewriting when something
 * happened is a feature the schema is ready for but nothing asks for yet.
 */
export const updateNote = mutation({
  // `text` was refused here for a long time, on the grounds that a record you
  // can rewrite is not one. Device QA #48 showed the cost: "Hot coffee" for
  // "hot coffee" stayed wrong for good. The owner's decision (2026-10-12) is
  // that the words can be corrected and the note says so — `textEditedAt` —
  // so a corrected record is still an honest one. The facts are not re-read:
  // fixing a typo must not rewrite what someone confirmed. Search re-embeds
  // below, which matters for a note with no facts, where the words are what
  // search reads.
  args: {
    noteId: v.string(),
    keyFacts: v.array(v.string()),
    /** The corrected words, or absent to leave them as they are. */
    text: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const noteId = ctx.db.normalizeId("notes", args.noteId);
    if (noteId === null) {
      throw new ConvexError("Andy couldn't find that note.");
    }

    const note = await ctx.db.get("notes", noteId);
    if (note === null || note.userId !== user._id) {
      // Same message either way, for the same reason `byId` returns one `null`.
      throw new ConvexError("Andy couldn't find that note.");
    }

    // The same two guards `saveCapture` applies: an emptied record would be a
    // note with nothing in it (deleting is its own, confirmed, action), and the
    // ceiling is the one every other path into a note's text respects.
    const text = args.text?.trim();
    if (text === "") {
      throw new ConvexError(
        "A note needs some words. To remove it, delete the note instead.",
      );
    }
    if (text !== undefined && text.length > MAX_TRANSCRIPT_CHARS) {
      throw new ConvexError(
        "That note is longer than Andy can take in one go. Try splitting it into two.",
      );
    }
    // Marked only when the words actually changed: saving the facts with the
    // record untouched is not an edit of it.
    const textChanged = text !== undefined && text !== note.text;

    // A fact blanked out is a fact removed — the same rule the capture path
    // applies, repeated here because this is its own public entry point rather
    // than a step in that one.
    const keyFacts = args.keyFacts
      .map((fact) => fact.trim())
      .filter((fact) => fact !== "");
    if (keyFacts.some((fact) => fact.length > MAX_FACT_CHARS)) {
      throw new ConvexError("That's longer than a fact. Try splitting it up.");
    }

    await ctx.db.patch("notes", noteId, {
      // Absent rather than an empty array, matching what `saveCapture` writes:
      // an empty array would claim extraction ran and found nothing, which is a
      // different thing from a note that never had facts.
      keyFacts: keyFacts.length > 0 ? keyFacts : undefined,
      ...(textChanged ? { text, textEditedAt: Date.now() } : {}),
      // `embedding` is still left alone here, and now that the pipeline exists
      // that is a decision rather than a deferral. Clearing it would drop the
      // note out of search until a network call succeeded; leaving it means the
      // note stays findable, ranked by what it used to say, for the second or
      // so until the job below replaces it. The reader never sees the stale
      // text — results are hydrated live — so only the ranking is dated.
    });

    // Recomputed immediately rather than lazily at search time: the note's
    // facts are what the user just corrected, and a correction that does not
    // reach search is the same class of bug as one that does not reach the
    // screen. `writeEmbedding` drops its result if a newer edit has already
    // landed, so two fast edits cannot leave the older vector on top.
    await ctx.scheduler.runAfter(0, internal.embeddings.embedNotes, {
      noteIds: [noteId],
    });

    return null;
  },
});

/**
 * Deleting a note, and the links that only existed to describe it.
 *
 * A note is not a leaf: every person it mentioned has a row in `noteMentions`
 * pointing at it, and Convex has no foreign keys or cascading deletes, so
 * removing the note alone would leave links pointing at nothing. Those links
 * are what `profiles.withNotes` reads to build both "who came up in this note"
 * and "where this person was mentioned", so a dangling one is not inert — it is
 * a row on somebody's profile that can no longer be opened.
 *
 * People Andy invented and this note was the last reason to keep go with it —
 * see `removeOrphanedAutoCreated`, which `profiles.remove` shares.
 */
export const remove = mutation({
  args: { noteId: v.string() },
  returns: v.object({
    /** Whose timeline this note left, so the screen knows where to go. */
    profileId: v.id("profiles"),
    /** Auto-created people the note was the last reason to keep. */
    removedStubCount: v.number(),
    /**
     * True when the note was an event's, so the event went with it and
     * `profileId` no longer opens anything. Additive.
     */
    removedEvent: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const noteId = ctx.db.normalizeId("notes", args.noteId);
    if (noteId === null) {
      throw new ConvexError("Andy couldn't find that note.");
    }

    const note = await ctx.db.get("notes", noteId);
    if (note === null || note.userId !== user._id) {
      throw new ConvexError("Andy couldn't find that note.");
    }

    // Pinned on both `userId` and `noteId`, so this cannot reach another
    // user's links even if one somehow carried this note's id.
    const links = await ctx.db
      .query("noteMentions")
      .withIndex("by_user_and_note", (q) =>
        q.eq("userId", user._id).eq("noteId", noteId),
      )
      .collect();

    const mentioned = new Set(links.map((link) => link.profileId));

    for (const link of links) {
      await ctx.db.delete("noteMentions", link._id);
    }
    await ctx.db.delete("notes", noteId);

    // After both deletions, so this sees the world as it now is rather than as
    // it was a moment ago.
    const removedStubCount = await removeOrphanedAutoCreated(
      ctx,
      user._id,
      mentioned,
    );

    // An event is its one note; without it the event is an empty page.
    const removedEvent = await removeEmptyEvent(ctx, user._id, note.profileId);

    return { profileId: note.profileId, removedStubCount, removedEvent };
  },
});

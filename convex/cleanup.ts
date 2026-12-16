import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

/**
 * Removing people Andy invented and nothing refers to any more.
 *
 * Shared by the two things that can strand them: deleting a note, and deleting
 * a whole person along with their notes. Convex has no cascading delete, so
 * every path that removes a row has to think about what pointed at it, and two
 * copies of this reasoning would agree right up until one of them was fixed.
 *
 * An `autoCreated` profile exists because a note named somebody in passing.
 * Once nothing names them, they have no notes, no mentions, and no screen that
 * can reach them — an invisible row holding a real person's name. A profile the
 * user chose is left alone however empty it becomes: deciding to stop keeping
 * somebody is theirs to make, not a side effect of tidying a note.
 */
export async function removeOrphanedAutoCreated(
  ctx: MutationCtx,
  userId: Id<"users">,
  candidates: Iterable<Id<"profiles">>,
): Promise<number> {
  let removed = 0;

  for (const profileId of candidates) {
    const profile = await ctx.db.get("profiles", profileId);
    // Ownership re-checked here rather than trusted from the caller: this
    // deletes rows, and it is reached from two places that each arrived at the
    // id a different way.
    if (
      profile === null ||
      profile.userId !== userId ||
      profile.autoCreated !== true
    ) {
      continue;
    }

    const ownNotes = await ctx.db
      .query("notes")
      .withIndex("by_user_and_profile_and_createdAt", (q) =>
        q.eq("userId", userId).eq("profileId", profileId),
      )
      .take(1);
    if (ownNotes.length > 0) {
      continue;
    }

    const stillMentioned = await ctx.db
      .query("noteMentions")
      .withIndex("by_user_and_profile", (q) =>
        q.eq("userId", userId).eq("profileId", profileId),
      )
      .take(1);
    if (stillMentioned.length > 0) {
      continue;
    }

    // The photo goes with them. `profiles.remove` already did this; this path
    // did not, and it is reachable through ordinary use: a mention link is
    // tappable, nothing stops a photo being added to the person behind it, and
    // deleting the note that invented them comes through here.
    //
    // Left out, the file survives with no row pointing at it and no route in
    // the app to remove it — a photograph of a real person, retained
    // indefinitely, that its subject and the user both have no way to delete.
    // That is a different kind of failure from the storage bill.
    if (profile.photoStorageId !== undefined) {
      await ctx.storage.delete(profile.photoStorageId);
    }
    await ctx.db.delete("profiles", profileId);
    removed += 1;
  }

  return removed;
}

/**
 * What other notes kept *about* somebody who is being deleted.
 *
 * Deleting a person leaves the links pointing at them in place — they carry
 * the name and quote of somebody else's note, and rewriting that note is not
 * what deleting this person asked for (`CLAUDE.md`). But an event link also
 * carries that person's own details (`noteMentions.facts`), and those are
 * about them, not about the note: promise 5, "gone when you say", means they
 * go with them (`docs/design/decisions/event-notes.md`, R6). The name and the
 * quote stay, and the link stops opening, as every link to a deleted person
 * does.
 */
export async function forgetDetailsOnLinksTo(
  ctx: MutationCtx,
  userId: Id<"users">,
  profileId: Id<"profiles">,
): Promise<void> {
  // Pinned on `userId` as well as the profile, so this cannot reach another
  // user's links even if one somehow carried this id.
  for await (const link of ctx.db
    .query("noteMentions")
    .withIndex("by_user_and_profile", (q) =>
      q.eq("userId", userId).eq("profileId", profileId),
    )) {
    if (link.facts !== undefined) {
      await ctx.db.patch("noteMentions", link._id, { facts: undefined });
    }
  }
}

/**
 * An event whose note is gone.
 *
 * An event holds exactly one note (`notes.saveEvent`); it is the note's page,
 * not a person somebody chose to keep. Deleting that note through the note's
 * own screen would otherwise leave "Holiday party" on home with nothing in it
 * — a ghost row that opens an empty page. A person is never removed here: an
 * empty person the user chose is still theirs to keep.
 *
 * Returns whether the event went, so the screen knows not to go back to it.
 */
export async function removeEmptyEvent(
  ctx: MutationCtx,
  userId: Id<"users">,
  profileId: Id<"profiles">,
): Promise<boolean> {
  const profile = await ctx.db.get("profiles", profileId);
  if (
    profile === null ||
    profile.userId !== userId ||
    profile.entityType !== "event"
  ) {
    return false;
  }
  const remaining = await ctx.db
    .query("notes")
    .withIndex("by_user_and_profile_and_createdAt", (q) =>
      q.eq("userId", userId).eq("profileId", profileId),
    )
    .take(1);
  if (remaining.length > 0) {
    return false;
  }
  // Nothing else hangs off an event: no photo (`photos.attach` refuses one),
  // no metrics or calendar links, and no link points at it because it answers
  // to no name. Kept defensive for the photo all the same — a stored file
  // with no row is a file nobody can delete.
  if (profile.photoStorageId !== undefined) {
    await ctx.storage.delete(profile.photoStorageId);
  }
  await ctx.db.delete("profiles", profileId);
  return true;
}

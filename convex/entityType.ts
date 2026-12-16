import { v, type Infer } from "convex/values";

/**
 * What kind of thing a stored profile is: a person, an animal, or an event —
 * a gathering kept as one note, with each person's part on their own
 * `noteMentions` row (`docs/design/decisions/event-notes.md`, Final design).
 *
 * One definition for the table and every `returns` validator that hands a
 * stored profile back. Spelled out in each file, a new kind reaches the table
 * and not the validators, and the first read of an event fails its own
 * `returns` check at runtime — tsc cannot see that, because it is a value
 * check, not a type.
 *
 * Not the extraction output: a draft is about a person or an animal, and an
 * event is never something Andy is asked to file a note under by name
 * (`draftValidator` keeps its own two-member union).
 *
 * Imported by the app for the type as well, so nothing here may need a server.
 */
export const entityTypeValidator = v.union(
  v.literal("person"),
  v.literal("animal"),
  v.literal("event"),
);

export type EntityType = Infer<typeof entityTypeValidator>;

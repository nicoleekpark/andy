# Event notes — one recording, many people

## Brief

### Already decided by the owner (2026-12-15) — do not reopen

1. Before `read-button` ("Let Andy read it") the person picks **About a person | About an event**. Default: person, today's behaviour.
2. Event mode saves **one note** (words stored once, one embedding). Each person's details live on their own `noteMentions` row (new optional field). Every person named goes through the existing name resolution on `review` (`name-choice-new`, `name-choice`), not only people already in Andy.
3. The event is a profile with `entityType: "event"` (additive), so `notes.profileId` stays required. Andy suggests the name; it can be changed on `review`.
4. On each person's page, the event shows as a source line ("Holiday party · Dec 14") above that person's details from it. Tapping it opens the event's note.
5. Home separates People and Events **visually only**. Search, links, delete, name resolution, the offline copy and the briefing keep one code path.

### Problem

Device QA, 2026-12-15: after a holiday party a tester recorded one note about the whole evening. Andy made one person the subject. Everyone else got a single quote and no details. The person did the work and Andy kept a fraction of it.

### Who, when

Someone just leaving a gathering. Motivation is high, time is short, and recording each person separately is too much effort (Fogg: ability). One recording is the realistic behaviour, so Andy should fit it rather than fight it.

### Success (no analytics — checked in QA)

Hypothesis: in the party case, every person named ends up with their own details, checked on `review`, in one save. It is confirmed if a QA tester can save a note naming 6 people and open each page to find only what was said about that person. It fails if testers drop people, or give up on `review`, to get past a long form (peak-end: a slow `review` is what they will remember).

### Rules

- **R1 Default.** Every new note starts on *About a person*. The choice is never carried over from the last note (default effect: one party should not turn every later note into an event).
- **R2 Only what was said.** A person's details come only from words about that person in the note. Andy does not infer a relationship, a first-met date or tags for anyone in event mode. The event's own details (where, when, what happened) go on `notes.keyFacts`.
- **R3 Check everyone.** `review` shows every person with their details. Each detail can be edited or removed, and each person can be removed entirely, which saves nothing about them. `remember-button--disabled` holds until every name is resolved. Duplicate names are never refused or merged.
- **R4 Cap.** At most 32 people (`MAX_MENTIONS`). If Andy finds more, `review` says so. It never drops people silently.
- **R5 Delete the event.** Deleting it walks every reference: the note, its `noteMentions` rows and their details, and the people Andy created (`convex/cleanup.ts`). People the person chose stay.
- **R6 Delete a person.** Their details on event links go, because promise 5 says "gone when you say". The link keeps its name and quote and stops opening, as it does today.
- **R7 Promises.** No new promise and no new service. The extraction call is the same one, with the same consent (`ai-permission-sheet`).

### Proposed copy (owner to confirm)

| Part | String |
|---|---|
| `about-kind-toggle` **(new)** | About a person · About an event |
| `event-name-field` **(new)** label | What was it? |
| `event-people-label` **(new)** | Who was there |
| too many people | Andy can check 32 people in one note. Save this, then add the rest in another note. |
| `profile-event-source-line` **(new)** | {event name} · {date} |

### Questions for product-designer

1. Where `about-kind-toggle` goes: on `record--transcript` and `record--typing` before `read-button`, or earlier. What `photo-words` does.
2. `review` layout for 1 to 32 people: collapsed blocks, a "checked" state, and how far to scroll before `remember-button`.
3. `profile-event-source-line` next to the existing `mentioned-in-*` parts. Does a person with event details still show under MENTIONED IN?
4. Home: a section or a tab (owner picks). Is `home-index` for People only? Where do events go when there are no people yet?
5. Edge cases: an event naming one person (suggest *About a person*?), a person-mode note that is obviously an event (suggest switching, never switch silently), an event with zero people, deleting from the event's page.
6. Tags per person: my lean is none in 1.0.1 (R2). Show what is lost either way.
7. Should an event ever be offered as a `name-choice` for a spoken person's name? My lean is no.

### Out of scope

Linking calendar events to event profiles, briefings for events, attendee import, and per-person tags (pending Q6).

## Options

Mock (all three side by side, one row each): `docs/design/mocks/event-notes.html`. HTML approximation of native screens, not production code. Every colour, size and radius in it is a `theme.ts` token under the same name.

### Design read

**Patterns to preserve.**
- `draft-format-picker` (Message | Email) is already a two-way radio group: `edge` border, `moss` selected, `paper` text on `moss` (4.58:1), 44pt tall. `about-kind-toggle` and a home tab reuse it. It lives inside `draft-sheet.tsx` today, so the cheapest honest move is to extract it as `segmented-picker` (one component, two new users). Not a new look.
- `name-choice` and `name-choice-new` stay exactly as they are, inside a person's block (rule: one code path for name resolution).
- `home` today is a `SectionList` with no heading until 20 people (`home-letter-heading`, `home-index`). Whatever is added must leave a home with no events looking exactly as it does now.
- Names are `moss` when they open something (`briefing-card-person-link`, `note-entry-came-up-link`). `profile-event-source-line` follows that.
- `record-card` ends in `read-button`; scoped capture (`record-prompt--scoped`) and `photo-words` already carry a fixed subject.

**The task.** Leaving a party, thumbs, 30 seconds of patience. They talked for two minutes about six people and want it kept. On `review` they want to see "did it get everyone, and did it get them right", not do data entry six times.

**Constraints.** No new tokens. No new promise. `remember-button--disabled` until every name is resolved (R3). 32 people max (R4). WCAG 2.2 AA.

**UX risks.**
1. A long `review` is what testers will remember (peak-end). 32 fully open blocks is about 8 screens at normal text size.
2. A second control on `record--transcript` costs everyone a decision, including the 95% who write about one person (Hick). It must be cheap to ignore.
3. Home gaining a control or a section changes the screen people open most. It must cost nothing until the first event exists.
4. Checking is easy to skip when it is long (automation complacency). R3 asks that everyone can be checked, not that everyone must be opened.
5. Events in a *person* list invite "Who is Holiday party?" Events must never read as a person (Q7).

### Option A — "Same list, same flow, one more section"

**Concept.** Events are a labelled section under People on the one home list. The person/event choice is a two-way `segmented-picker` between the words and `read-button`. `review` is a stack of person blocks: the first 3 open, the rest collapsed to one line.

- **Home.** Nothing changes until an event exists. Then an **Events** heading (`home-events-heading`, Lora, same style as `home-letter-heading`) appears under the last person, and `event-row`s follow, newest first: a 40pt circle with the `calendar` SF Symbol in place of initials (`event-row-avatar`, decorative, hidden from VoiceOver), the event name in Lora, a meta line `6 people · Dec 14`. `home-index` stays People only, so A–Z keeps meaning "a person's first letter". It does not list events. At 20+ people, events are below the Z and are reached by scrolling to the bottom or by `home-search-field`, which already searches across everything and now also returns events (labelled "Event" in `home-search-results`). Weak point, and named below.
- **Toggle.** `about-kind-toggle` sits directly above `read-button` on `record--transcript` and `write`, after the words, with a one-line `about-kind-hint` under it: "One person, or an evening with several?" Default *About a person*, reset on every new note (R1). Hidden on `record--scoped` (the note already has its subject) and on `photo-words` (a photo is of one card or page; revisit if testers photograph group-chat screenshots).
- **Review.** `event-name-field` ("What was it?", Andy's suggestion filled in), then `event-people-label` ("Who was there", with the count), then `event-person-block`s. A block that needs a decision (two Marcuses) is always open and sorted first; others follow in the order they were said. The first 3 open, the rest collapsed to an `event-person-row`: name, "3 details", the first detail cut to one line. `event-people-summary` above the list says "6 people · 1 needs you" and scrolls to it. Each open block: name + resolution (`name-choice` / `name-choice-new`) + its `note-detail-field`s + `note-details-add-button` + "Leave {name} out". `remember-blocked-reason` names what is left ("Choose which Marcus."). Order beneath: `note-source-label` and `reread-button` as today.
- **Profile.** `profile-event-source-line` is the first line of that note's `note-entry` in `note-timeline`: `Holiday party · Dec 14 ›`, event name `moss`, date in `fonts.utility`, a `chevron.right` symbol (decorative). Their details sit directly under it as `note-entry-detail`. The line opens the event's `profile--event`, whose one note shows the words. A person from an event does **not** also appear under `mentioned-in-label`: that section stays for people who only came up in a note about someone else, and doubling the same evening in two places reads as two evenings. (A person named in an event with no details of their own still gets the entry, with their quote.)

**Why it may work.** Jakob's law: Contacts and Notes put kinds in one list under a heading, so nobody has to learn a control. Recognition over recall: the event sits next to the people in it. Hypothesis: people finding an event on a 40-person home scroll to it or search; test: QA task "open the holiday party from home" with 25+ people, count taps and time.

**Strengths.** Zero cost until the first event; one list, one code path; no new navigation; the smallest build.
**Weaknesses.** Events are buried under the Z with a long list; the strip cannot reach them; collapsed rows hide details (R3's "check everyone" is by looking, not by a gate).
**System impact.** New: `segmented-picker` (extracted), `event-person-block`, `event-person-row`, `event-row` (a `profile-row` with a symbol avatar), `home-events-heading`, `profile-event-source-line`. Build cost: low to medium.
**Right when** events are occasional (a few a year) and people are the point.

### Option B — "A tab, and review that works by exception"

**Concept.** Home gets a `home-kind-toggle` (People | Events), the same `segmented-picker`. The person/event choice is the first thing on the screen, above the words. `review` opens only the people who need you.

- **Home.** `home-kind-toggle` sits between `briefing-card` and the list, **only once at least one event exists** (before that, home is today's home). It always opens on People (not remembered across launches; the choice is held in memory while you open and come back, like the search text). People tab: today's list and `home-index`, unchanged. Events tab: the same `event-row`s, newest first, under month headings in `home-letter-heading` style when there are 20 or more; no strip (the strip is a name index, and a date list has no letters). Searching ignores the tab and finds both; the results say which is which. `home-index` only exists on People, so it never promises events. With no people yet and an event saved by "About an event" naming no one, Events opens by itself the one time (empty People would say "No one yet", which is true but unhelpful).
- **Toggle.** At the top of `record-card` on `record--transcript`/`write`, **above** the words (`about-kind-toggle` as a labelled row "This note is about"). For a voice note it appears after the person taps Done, so they choose at the moment they read their own words, still before Read. It sits above `note-source-label` so the choice is read in order: what is this, then the words. Hidden on `record--scoped` and `photo-words`.
- **Review.** Triage. `event-people-summary` first: "6 people · 1 needs you". Then people who need a choice, open (two Marcuses, a name Andy could not place). Then a group "Ready · 5" of collapsed `event-person-row`s, each showing its first two details so scanning is possible without opening. Open one only to fix something. "Check everyone" in R3 becomes "everyone is shown, nobody is hidden", not "everyone must be opened".
- **Profile.** Event contributions get their own section, `profile-events-label` ("At events"), above `mentioned-in-label`, with `profile-event-source-line` as a heading and the details under it. Notes about them stay in `note-timeline`, which keeps its meaning ("what you wrote about them, in order"). The thread-line timeline is genuinely sequential (STYLE.md); event contributions sit outside it.

**Why it may work.** Hick's law and progressive disclosure on `review`: show only the decisions. Gestalt grouping on the profile: things of one kind in one place. Peak-end: the end of the flow is short. Hypothesis: with 6+ people, opening only the ones that need you cuts `review` time at least in half; test: time-to-Remember with 8 people, 1 ambiguous, A vs B.

**Strengths.** Events are one tap from home at any list length; `review` scales best; the timeline stays pure.
**Weaknesses.** A permanent control on the screen people open most, for a feature most notes never use; People is the default so the tab is the least-visited half (a hidden feature once created); a collapsed "Ready" group invites skipping the check (complacency, risk 4); a second profile section means two places to look for what someone said.
**System impact.** New: `segmented-picker` (extracted), `home-kind-toggle`, `event-person-block`, `event-person-row` (with two-detail preview), `event-row`, `profile-events-label`, `profile-event-source-line`. Medium.
**Right when** events become frequent, or the owner wants the feature to feel like part of Andy's structure and not an add-on.

### Option C — "A door, a suggestion, and one person at a time"

**Concept.** Home gets one quiet row to events instead of a section or tab; the choice is never a toggle but a suggestion Andy makes; `review` walks person by person.

- **Home.** `home-events-row` at the top of `profile-list`, shown only once an event exists: calendar symbol, "Events", the count, a `chevron.right`, in the shape of `profile-row`. It opens `events-list`, an ordinary pushed screen (back via `nav-bar-back`) of `event-row`s, newest first, title "Events". The strip, the letters and the People list stay pure. No empty state is needed (the row does not exist until there is one).
- **Toggle.** There is none on screen by default. Under `read-button` a quiet text button, `about-kind-switch` ("About an evening with several people?"), flips the note to event mode and relabels the buttons (read-button unchanged; `about-kind-hint` "Andy will keep what you said about each person on their own page."). When `write-about-suggestions` finds 3 or more saved names in the words, the same line becomes the primary suggestion above `read-button`: "Several people came up. Keep each one's part?" with **Yes, an event** and the default staying a person note. Never switched silently. Same line appears on `review` for a person note where 3+ people came up ("Read it as an event?" re-reads, once).
- **Review.** `review-person-pager`: one `event-person-block` at a time, `‹ 2 of 6 ›` in the shape of `briefing-card-pager` (text, not dots), and a last page "All set" that lists everyone in one line each with their detail count. `remember-button` is fixed below the pager so it is never scrolled to; it stays `--disabled` with `remember-blocked-reason` ("Choose which Marcus on page 3") until every name is resolved. Constant height, so 6 and 32 look the same; the cost is 32 steps for 32 people.
- **Profile.** `profile-event-source-line` as in A, in the timeline; with `mentioned-in-label` left for people who only came up.

**Why it may work.** Choice architecture: the default does not need a decision, and a suggestion appears only when there is evidence. Von Restorff: the one door row is distinct without changing the list. Chunking on review: one decision at a time, no scroll. Hypothesis: testers who write about 3+ people accept the suggestion more than they would find a toggle; test: QA with 3 testers, count who find event mode unprompted under A/B vs C.

**Strengths.** No new chrome for anyone who never has an event; People list never changes; `review` is calm at any size and works at the largest Dynamic Type with no long scroll.
**Weaknesses.** A second path to learn (suggestion + manual switch); name-matching for suggestions only works for people already in Andy, so a party of strangers gets no suggestion (it still has the manual line, which is less discoverable than a toggle); 32 people is 32 steps; a pager hides everyone but one, against R3's spirit of seeing everyone; a new screen (`events-list`) and a navigation hop for events.
**System impact.** New: `home-events-row`, `events-list`, `about-kind-switch`, `review-person-pager`, `event-person-block`, `event-row`, `profile-event-source-line`. Highest.
**Right when** events stay rare and the owner wants the core flows left untouched.

### Side by side

| | A: section | B: tab | C: door |
|---|---|---|---|
| Home cost before first event | none | none | none |
| Home cost after | one heading, rows at the bottom | a control above the list, always | one row at the top, a screen |
| `home-index` | People only | People tab only | People only |
| Events reachable at 40 people | scroll or search | 1 tap | 1 tap + 1 push |
| Toggle | segmented, above `read-button` | segmented, top of card | none; a suggestion line |
| `review` at 6 / 32 people | 3 open, rest collapsed / ~2,700pt | triage, ~2,300pt | pager, constant / 32 steps |
| Profile | in timeline, not under MENTIONED IN | "At events" section | in timeline |
| New components | 6 | 7 | 7 |

### Edge cases (all options)

- **Event naming one person.** Not blocked. On `review`, a quiet `event-single-person-line`: "Only Priya came up. Keep it as a note about Priya?" with **About a person instead** (re-reads once, and says so). Never switches silently, never refuses to save as an event.
- **Person note that is clearly an event.** On `review`, 3 or more people under `also-came-up-label` shows `event-suggestion-line` "Several people came up. Read it as an event?" with **Read as an event**. The note is already read; the action re-reads once. The default stays person. (This is C's suggestion line; it is cheap enough to add to A or B.)
- **Event with zero people.** Allowed. `event-people-empty`: "No one named. Add someone, or save it as it is." with `mention-add-button` "Add someone". `remember-button` is enabled with an event name.
- **Event with no name.** `remember-button--disabled`, reason "Name the event." `event-name-field` is focused. Andy normally fills it.
- **Over 32.** `event-too-many-line` above the list with the brief's sentence; the first 32 shown; `remember-button` works. Nothing dropped silently.
- **Deleting from the event's page.** `profile--event` has `note-delete-button` as "Delete this event" (the same `confirm-dialog`, `alert` weight like the other deletions; STYLE.md's list of three destructive uses becomes four, a one-line change). Body: "The note, and what Andy kept for each person from it, go. People Andy added only for this event go too. People you chose stay." It has no `add-note-button` and no `follow-up-button`: you do not write to an event. Its page shows `event-people-label` "Who was there" (each a `profile-row`-style link, tapping opens that person), `note-details-label` for the event's own details (`keyFacts`), then the words.
- **Delete a person.** Their event details go (R6). In the event's "Who was there", their name stays, no longer a link, as `mentioned-in-link` does today (VoiceOver: "Priya, deleted").
- **Q7: events as a `name-choice`.** No. Agree with the lean. `name-choice`, `name-also-known`, `briefing-card-pick` and `write-about-suggestions` all exclude `entityType: "event"`. Search results (`home-search-results`, `ask`) include events with the label "Event" in the meta line, since finding one is a real need.
- **Q6: tags per person.** None in 1.0.1. What is lost: the person from a party has no relationship line and no chips, so `profile-row-meta` reads `1 note · Dec 14` where a person-mode note would give `friend · 1 note · Dec 14`. What it costs: tag filters are out of V1 anyway, so the loss is only visible on the person's own page. It is recoverable in `profile-edit`. Do not infer.

### Accessibility notes (all options)

- **Contrast.** No new pairing. `moss` text on `paper` 4.58:1 (`profile-event-source-line`, `event-row` names where tappable); `paper` on `moss` 4.58:1 (selected `segmented-picker`); `ink` on `paper` for body; meta lines at `textOpacity.quiet` 5.0:1. Collapsed-row chevron and calendar symbol are decorative; the row's name carries the meaning.
- **Targets.** Every control 44pt: picker segments, `event-person-row`, "Leave {name} out" (a 44pt line), pager buttons, `profile-event-source-line` (grows a 44pt target with `hitSlop` like the other line actions).
- **Dynamic Type.** Picker labels wrap to two lines and the picker grows; `event-person-row` wraps its detail preview to two lines; no fixed heights; `event-row-avatar` stays 40pt like `profile-row-avatar`. At the largest sizes, A and B stay a scroll; C's pager block is a scroll inside one page.
- **VoiceOver.** `segmented-picker` is a `radiogroup` with "About" as its label ("About a person, selected, 1 of 2"); `event-person-row` is a button with `expanded` state: "Priya, 3 details, collapsed"; opening moves focus to the block's first field; `event-people-summary` is a header and live-region announced when the count of needs-you changes ("Choose which Marcus. 0 left."); `profile-event-source-line` reads "From the event Holiday party, December 14. Opens the event."; `event-row-avatar` hidden.
- **Reduce Motion.** Expand and collapse use no animation under Reduce Motion (a plain swap); the pager changes page without a slide. Nothing animates the thread (STYLE.md: everywhere else, still).
- **Meaning without colour.** "Needs you" is words and an open block, not a colour. A removed ("left out") person shows struck text and the words "Left out", with an Undo, so `review` does not lose a person on a stray tap (user control).
- **Offline.** The words and the toggle work offline. `keep-note-button` keeps the note with its mode, and the mode is part of what the outbox keeps (add to `forgetOnThisPhone`'s coverage, same PR).
- **States for the new screens.** `events-list` (C) and the Events tab (B): loading as `profile-list`; offline shows `offline-copy-line` and the phone's copy; empty is unreachable by design (the control or row does not exist without an event; if the last event is deleted while it is open, return to People). AI declined: the toggle is still shown; Read opens `ai-permission-sheet` as today, and `save-as-written-button` is not offered in event mode because it cannot split people (say so in the hint: "Reading is needed to keep each person's part").

### Recommendation

**Home: A (section).** For a feature the brief calls occasional and for an owner who wants no change until it exists, a section gives zero chrome and one list, and it keeps the strip honest. The tab (B) is the better tool only if events turn out to be common; it is cheap to move to B later because `event-row` and the search are shared, so this choice is not a trap. I would put a second look at the tab in QA after real use rather than build it first. The one cost I accept is that at 40 people the events are at the bottom, mitigated by search.

**Toggle: A** (above `read-button`, after the words), hidden on scoped and photo. **Plus C's suggestion line** on `review`, since the person who does not notice the toggle is exactly the tester who recorded the party in person mode.

**Review: B's triage ordering inside A's blocks.** People who need you are open and first; everyone else is a collapsed row that shows their first two details so skimming is possible; the first 3 open when nobody needs a decision. A pager (C) is calmer but takes 32 steps at 32 and hides everyone but one, which is the opposite of R3.

**Profile: source line in the timeline, not under MENTIONED IN** (A). The evening is one thing in one place; the person's details are what they said, in order.

**Trade-off.** I give up B's one-tap path to events and C's near-zero chrome. Hypotheses to check in QA: (1) testers find an event on a 25+ person home within 10 seconds; (2) a tester saves 6 people in under 90 seconds on `review`; (3) a tester who recorded a party in person mode accepts `event-suggestion-line`.

**Assumptions to confirm.** The `calendar` SF Symbol exists on the builds we support (always has a worded `fallback`: "Event"). The owner's wording "Andy can check 32 people in one note" works for the "too many" line (Voice: "check" is fine).

### Proposed tokens

None. Everything is existing tokens: `colors.moss`, `colors.edge`, `colors.line`, `colors.paper`, `colors.ink`, `fonts.display`, `fonts.utility`, `space.*`, `radius.control` / `radius.pill`, `size.avatar`, `size.touch`, `size.icon`, `textSize.*`, `textOpacity.*`.

**New names to add to `docs/design/component-names.md` (proposed):** `about-kind-toggle`, `about-kind-hint`, `about-kind-switch` (C), `segmented-picker`, `event-name-field`, `event-people-label`, `event-people-summary`, `event-person-block`, `event-person-row`, `event-person-leave-button`, `event-people-empty`, `event-single-person-line`, `event-suggestion-line`, `event-too-many-line`, `event-row`, `event-row-avatar`, `home-events-heading` (A), `home-kind-toggle` (B), `home-events-row` and `events-list` (C), `review-person-pager` (C), `profile--event`, `profile-event-source-line`, `profile-events-label` (B).

**Suggested refactor (not in this slice).** `draft-sheet.tsx` picks its picker's look from local styles (`formatOption`, `optionLabelOn`); extracting `segmented-picker` removes that duplication before a second user copies it. Several `lineHeight: 20`-style numbers in `draft-sheet.tsx` are raw and should move to a token when that file is touched.

### Revision 2026-12-16 — owner chose B (tab), checkbox, and asked for the event page, Priya, and search

The mock now shows B in full: B0 label candidates, B3a-c capture, B4 review, B5 Priya, B6/B6b event page, B7 search answer. Recommendation changes to B for home. Not changed: review ordering (triage), hiding on scoped capture and photo-words.

**Tab label.** Events, Gatherings, Occasions.
- **Events** (pick): plain, one word with the checkbox "It's an event", matches iOS Calendar and the later calendar link, and covers a dinner, a conference or a party. Trade-off: cooler than Andy's voice, and it will sit near calendar "meetings" in the briefing; fine, since the briefing says "meeting" and this says "event".
- **Gatherings:** warmest and says "several people". Trade-off: excludes a talk or a 1:1, and means renaming the checkbox "It's a gathering" and then diverging from Calendar later.
- **Occasions:** reads formal, party or ceremony only, longest, wraps first at large text.
Pick Events. One word everywhere (STYLE.md Terminology gets a row: a gathering of several people kept as one note is an **event**; never occasion, gathering, party).

**Checkbox replaces the segmented toggle.** "It's an event" in `about-kind-toggle`'s place, directly above `read-button`: a 22pt box (`size.icon`, `colors.edge` 3.2:1) with the label, the whole row at least 44pt, `accessibilityRole="checkbox"` and `checked` state ("It's an event, checkbox, not checked"). Always unchecked on a new note (R1). Checked shows ✓ on `moss` (`paper` on `moss` 4.58:1; shape and fill, not colour alone) and one quiet line: "Andy keeps what you said about each person on their own page." If reading is not allowed, the checked line is "Andy has to read it to keep each person's part. Reading is off until you allow it." and `save-as-written-button` is not shown (it cannot split people); Let Andy read it opens `ai-permission-sheet`. A checkbox is lighter than the segmented picker and removes the need for `segmented-picker` on this screen; the tab (`home-kind-toggle`) is now its only new user. Reuse `first-met-checkbox`'s box so there is one checkbox in the app (its radius is not a token: a 4pt corner I used in the mock; reuse the existing box rather than adding one).

**Event page** (`profile--event`, B6/B6b): name, date and count, the event's own details, "Who was there" with every person as a 44pt `moss` link and under it their details from this event, the words in full, Delete this event. No Add a note, no Write to. Edit changes the name, details and words.

**Priya** (B5): the source line is the first line of that note's entry in her timeline, replacing the date line (the date is in it), with her details from the event under it. An existing person with an earlier note keeps it as the next entry. Tapping the line opens the event page. This supersedes B's earlier "At events" section: it is the timeline that matches the owner's description, and A and B now agree here.

**Search** (B7): the answer names Priya and cites the event. `source-note` for an event shows the event name as subject, "used in the answer · event · Dec 14", the matching person line, and two 44pt chips: the event (opens B6) and the person (opens B5). **Server requirement (`convex/answerPrompt.ts`):** for an event note, the `about:` line is the event name, followed by one line per person (`Priya: training for a marathon; her son plays cello`), each through `singleLineValue`, placed outside the 4,000-char (`MAX_NOTE_CHARS`) cut, capped at 32 lines, so a long party cannot cut Priya off. The answer's citation carries the event id and the person id. Retrieval note: one embedding for a whole party may rank below a note about one person for "marathon"; hypothesis to test in QA with a 6-person party and a one-person marathon note. A Korean query ("누가 마라톤 준비해?") depends on the embedding model's multilingual handling and on the answer's language; not verified, add to `QA.md`.

### Restyle 2026-12-16

The owner decided the label is **Events** and asked for the B screens to drop boxed cards and chips. In `docs/design/mocks/event-notes.html`, B3a-c, B5, B6, B6b and B7 now use Settings' language: `paper` ground, `line` hairlines between rows, Lora section headers (`fonts.displayMedium`, `textSize.xl`), `moss` text for links. The words in B3 and B6b are plain text above a rule (no `record-card` box), and the two sources in B7 are text rows ("Holiday party · Dec 14 ›", "Priya ›"), not pills. The Briefing card stays the only card. B0a (tab) and B0b (section) are the two homes in that language. Information and order are unchanged. The segmented control in B0a is the existing `draft-format-picker` look; it is the one bordered control left.

### Search with several people (B7b) and person dividers, 2026-12-16

- **The answer names everyone** who fits. People from the same event are grouped under that event's row in Sources. Two people with the same name each get "· how you know them" on their row (the `describePerson` line, as in `name-choice`). Beyond N names (suggest 5, to test) the sentence says "and N others" while Sources lists all.
- **Dividers.** Wherever people stack (B4 review, B6 event page, B7b sources) each person is a separate row: bold name (Lora), a full-width `line` hairline between people, and `space.md` above and below. The same rule applies to any later list of people on one screen.

## Product review

### From product-strategist (review)

**Gate first.** `PROJECT_SCOPE.md` line 269 still says 1.0.1 is *finishing* a feature V1 has. It has not been amended. Nothing below should be built until the owner amends it (with `PROJECT_SCOPE.ko.md`) or queues this behind the widget.

**Home: section (A) vs tab (B). The owner chooses.** Both meet decision 5 (the split is visual only). On the brief, A fits better:
- It costs nothing for the large majority of notes, which are about one person. B adds a control to the screen people open most, for a feature the brief expects to be used now and then.
- Hick's law and default effects both say a control nobody needs still costs a glance. A puts its one cost (events under the Z at 40+ people) where search already helps.
- B's tab opens on People, and per R1 nothing about the event choice is remembered, so the Events tab will be the half people visit least.

B is the better tool only if QA shows events are common. The designer's point holds: `event-row` and search are shared, so moving from A to B later costs little. Hypothesis: a tester finds an event on a home with 25+ people within 10 seconds. If they don't, that points to B.

**Toggle: A's placement (after the words, above `read-button`).** This is the Fogg prompt at the right moment: the person decides once they can see what they said. B's placement asks before the words are on screen. Add C's `event-suggestion-line` on `review` as well, because it catches the exact tester from the QA report. It never switches on its own and re-reads once, so R1 still holds.

**Review: the designer's mix (B's triage inside A's blocks).** This meets R3 because everyone is shown, nobody is hidden, and anyone can be removed. It also meets the success metric, a short `review` (peak-end). Each collapsed `event-person-row` must show its details as a preview, as proposed. "Leave {name} out" with Undo is right.

**Option C: I would not ship it.** The pager shows one person at a time, which goes against R3's "see everyone". 32 people means 32 steps. Its suggestion only works for names already in Andy, so a party of strangers, the most common case, gets nothing.

**Profile: A.** The source line goes in `note-timeline`, not under `mentioned-in-label`. B's "At events" section creates a second place to look for what someone said.

**Edge cases, Q6 (no tags), Q7 (events never a `name-choice`), offline mode in the outbox and `forgetOnThisPhone`:** agree as written.

**Answers to the designer's disagreements**
1. **AI declined: agree.** No split without reading, and the toggle stays visible. Hint in event mode: "Andy needs to read it to keep each person's part." If the person declines on `ai-permission-sheet`, the note goes back to *About a person* and `save-as-written-button` is offered as it is today. The words are never lost.
2. **Tap opens `profile--event`: agree.** It shows the note, so it matches the intent of decision 4. Still flag it to the owner as a reading of their words, not a change to them.
3. **"keep" not "check": agree.** Final string: "Andy can keep 32 people from one note. Save this, then add the rest in another note."
4. **Fourth `alert` use: agree.** Change the line in `STYLE.md` in the same slice. The dialog body passes Voice.
5. **Toggle hidden on `photo-words`: agree.** Keep it hidden until QA shows a real group photo or screenshot case. Showing it is a later, separate decision.

## Open disagreements

**Scope change, needs the owner.** `PROJECT_SCOPE.md` says 1.0.1 means "finishing a feature V1 already contains, not starting the V1.1 queue". Event notes is a new capture mode with a schema change, so it does not fit that line. Either amend `PROJECT_SCOPE.md` and `PROJECT_SCOPE.ko.md` together, or move this to the V1.1 queue behind the widget.

### From product-designer (2026-12-15)

1. **Event mode needs the AI.** Splitting people is a read, so a person who declined `ai-permission-sheet` cannot use event mode (`save-as-written-button` cannot split). R7 keeps the same consent, which is right, but the brief does not say what these people see. I have hidden the toggle's effect behind the same sheet and put a line in the hint. Needs the strategist's sentence.
2. **"Tapping it opens the event's note" (decision 4).** An event is a profile, so the tap opens `profile--event`, which shows the note. If the owner means the `note` screen directly, the event page is skipped and "Who was there" has no home. I recommend the event page.
3. **Copy, "Andy can check 32 people in one note."** "Check" reads as Andy verifying them; `review` is where the person checks. Suggest "Andy can keep 32 people from one note. Save this, then add the rest in another note."
4. **STYLE.md list of `alert` uses.** "Delete this event" is a fourth destructive use; one line in `STYLE.md`'s list of three, same slice.
5. **Photos.** Hiding the toggle on `photo-words` is my assumption (a card or page is one person's). If a group-chat screenshot is a real case, it is cheap to show it there too.

## Final design

The owner chose this on 2026-12-15 and 2026-12-16. **Build order (owner, 2026-12-16):** in V1, built now and shipped in this submission. 1.0.1 is the home widget, then Write to (`PROJECT_SCOPE.md`, "The submission cut").

- **Name: Events.** One word everywhere ("It's an event", the Events tab, iOS Calendar later).
- **Capture (B3a–c):** an **It's an event** checkbox directly above **Let Andy read it**, unticked on every new note. If AI reading was declined, the hint says "Andy needs to read it to keep each person's part." Declining sends the note back to a person note with Save as written. The checkbox is hidden on `photo-words` until QA shows a real group photo.
- **Review (B4):** one block per person, separated by full-width `line` hairlines with the name bold. People who need a choice come first; the rest are collapsed with a two-detail preview. Anyone can be removed so nothing is saved about them. The cap reads "Andy can keep 32 people from one note. Save this, then add the rest in another note."
- **Data:** one note on an `entityType: "event"` profile, and each person's details on their `noteMentions` row (additive). Every name goes through the existing name check.
- **Person's profile (B5):** "Holiday party · Dec 14" sits in the timeline with that person's details from it. Tapping it opens the **event page**, which holds the note; this reads decision 4 as "the event's page".
- **Event page (B6):** name and date, then the people (each tappable, details under them, hairline between people), then the full note, then **Delete this event**. Delete is the fourth `alert` use, so `STYLE.md` is updated in the same slice.
- **Home (B0a):** a **People | Events** tab that appears only once an event exists. With no events, home is unchanged. The A–Z strip is on People only. Search, links, deletion, name checks, the offline copy and the briefing all use the same code paths as today; only home groups by `entityType`.
- **Search (B7, B7b):**
  - The answer names everyone. People from the same event are grouped under the event row; other notes get rows of their own; people get rows too.
  - Every person is separated by a full-width hairline.
  - People with the same name get "· how you know them".
  - Beyond 5 names, the sentence says "and N others", while SOURCES lists everyone.
  - Server: the answer prompt carries each person's details from an event (one line each), because a note's text is cut at `MAX_NOTE_CHARS`.
- **Visual language:** no boxes or chips. Settings' language (#266): `paper` background, hairlines, Lora headers, a bold state line and `moss` links. The Briefing card stays the only card.
- **To prove while building:**
  - whether one embedding per event note finds "marathon" against a note about one person (if it doesn't, embed each person's details as well);
  - a Korean question against English notes;
  - the cutoff of 5 names.

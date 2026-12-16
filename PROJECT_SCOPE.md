# PROJECT_SCOPE.md

_(app name: "Andy")_

## Mission Alignment

Wealth/product-building here is a means, not the end. This app itself is also a direct-impact tool: same architecture serves networking recall, client recall, **and cat-fostering notes** — i.e. it generalizes to "remember anything about anyone/anything I interact with." Keep that generalization in the data model (don't hardcode "contact" — use "entity" internally where cheap to do so).

## Success Signal

_(the one PRD element this scope doc was missing — Problem/User already lives in the One-liner below, Non-goals already live in "Won't Have")_

Don't fill this with a guessed KPI number before you have real usage. For Week 1, the signal is a question, not a metric:

> After 7 days of actually using it: am I reaching for this app **unprompted**, or am I reminding myself to use it?

If it's the former — convert this into a real number (D7 retention, # of voice notes/week, recall-search "found the right person" rate) and track it from V1.1 onward. If it's the latter, that's a real signal too: the core loop isn't sticky yet, and the fix is UX/friction, not more features.

## One-liner

Voice-note a person (or a foster cat) → LLM structures it into a searchable profile → ask for it back in plain language, and get briefed before you walk into the meeting — without needing to remember a name.

_(Until day 4 this line ended "…via natural-language search, Siri Shortcut, or a home-screen widget". Siri and the widget were cut from V1 that day and are the first two items in the V1.1 queue; the line now names what V1 actually does.)_

## Product Narrative — "The Briefing"

Andy whispering the ambassador's name and key facts into Miranda's ear before she has to greet him. The app's job is to surface exactly what you need to know about someone, exactly when you need it — before a meeting (calendar-triggered briefing) and right after (a nudge to capture what's new) — without you having to go dig for it.

**Timeline: extended to 10–12 days** (from the original 7) to properly fit Calendar-triggered briefing/nudge and cross-profile mention search — both are Must-have, not stretch goals. **Day-4 update:** the day count did not hold (measured: one plan-day has been costing ~2.5 working days), so on day 4 the *scope* was cut instead of the date being moved again. Briefing and recall survived the cut precisely because they are the two things this extension was bought for — see "The V1 scope cut" below.

## Decision Framework Recap

```
Goal       : Ship a complete, real product to the App Store in ~1 week, solo.
Constraints: Solo dev, 1 week, Apple Individual account already approved,
             Claude Code as primary dev tool.
Leverage   : Semantic (vector) search over voice-derived notes = core moat.
             TypeScript-unified stack (Expo + Convex) = smallest surface
             area for an AI coding agent to make mistakes in.
Risk       : iOS cannot auto-surface caller profiles during a real cellular
             call (confirmed infeasible — see below). Scope replaced this
             with Siri Shortcut + widget — both cut from V1 on day 4 (new
             native targets, and this machine cannot build native locally),
             so V1 answers "recall it fast" with Advanced search (called Ask Andy until 2026-10-19) and the Calendar
             briefing instead. Widget is first back in V1.1.
```

## Reality Checks Baked Into This Scope

1. **No iOS call-time auto-popup.** Call Directory Extensions only fire for
   numbers _not already in system Contacts_, and custom CallKit UI is
   VoIP-only — neither applies to a real cellular call from a known
   contact. Do not build toward this; it will not work no matter how much
   time is spent on it.
2. **Android call overlay is deferred to V1.1**, pending a real read of
   current Play Console policy on `READ_CALL_LOG`/`READ_PHONE_STATE`
   (Core App declaration risk). Don't start this mid-week without
   re-verifying policy first.
3. **Apple review time is not in your control.** Budget for review
   turnaround after "code complete" — code-complete ≠ submitted ≠ live.
4. **SMS/문자 reading is infeasible on iOS, same category as the call
   popup.** There is no public API for a third-party app to read Messages
   content. Do not build toward this. Android's SMS permission group is
   Play's most heavily restricted — not worth the risk either.
5. **Gmail inbox auto-read requires Google OAuth "sensitive scope"
   verification (CASA security assessment)** — this can take days to
   weeks and is outside your control, same failure mode as an
   unpredictable App Store review. Deferred to V1.1+ specifically so it
   never blocks this submission. Follow-up **email drafting** (using
   your own already-stored notes, shown in the app to edit, copy, or open
   in Messages for the person to send) needs
   **no OAuth at all** and ships in V1.
6. **Calendar (EventKit) is the actual answer to the "phone call" vision.**
   Unlike a phone number, a calendar event already has the person's name
   on it — no identity-guessing problem, no CallKit restriction, no
   special entitlement. This is the highest-leverage addition in this
   revision.
7. **iOS caps local notifications at 64 pending per app.** Don't schedule
   a briefing/nudge pair for every calendar event indefinitely — schedule
   only for the next ~20–25 upcoming matched meetings and refresh on
   each app foreground/calendar sync.
8. **No separate Google Calendar integration needed.** EventKit reads
   every calendar synced into the iOS Calendar app, including Google
   Calendar if the user has added their Google account under
   Settings → Calendar → Accounts. One permission prompt, one API,
   covers Apple + Google + most CalDAV calendars. Don't build a second
   OAuth-based Google Calendar integration — it would be redundant.
9. **No custom Siri wake word ("Hey Andy") is possible.** iOS has no
   API for third-party apps to register their own always-listening wake
   phrase — "Hey Siri"/"Siri" is the only system wake word, by design.
   The Siri Shortcut ("Hey Siri, look up John Doe from Andy", now V1.1) is the correct pattern via App Intents — the app name is
   part of the spoken phrase. Don't chase a true custom wake word.
10. **True end-to-end encryption is not compatible with this
    architecture, on purpose — not an oversight.** Extraction requires
    Claude (server-side, in a Convex action) to read note content in
    plaintext, and **as of day 5 that is no longer only at save time**:
    Advanced search sends the notes a question retrieved to Claude on every
    question, and embeddings send every note to OpenAI once. So content
    leaves the device on *read* as well as on write, and one Advanced search
    request bundles notes about **several different third parties** who
    never consented to any of it. The privacy policy has to describe both
    moments, not just the first — a policy that says "when you save a
    note" while the app also sends on every question is the kind of gap
    that becomes a problem at review.
    The underlying trade-off is unchanged: a Day-One-style scheme where the server literally cannot
    decrypt the data would break the core extraction pipeline unless
    extraction moved to an on-device model (out of scope). V1 uses
    standard encryption in transit and at rest, not zero-knowledge E2E.
    Be ready to explain this distinction if asked — it's a deliberate
    trade-off for the LLM-extraction feature, not a security shortcut.

11. **Local iOS builds are impossible on this machine; EAS is the path.**
    Confirmed Day 1, not a guess: Expo SDK 57's `expo-modules-jsi` uses
    `weak let` (SE-0481), which no Swift before 6.3 accepts and no flag
    unlocks earlier. Swift 6.3 ships with Xcode 26.4, and every Xcode from
    26.4 on requires macOS Tahoe 26.2+ per Apple's release notes. This
    machine runs Sequoia, whose ceiling is Xcode 26.3 / Swift 6.2.3.
    Upgrading the package does not help — 57.0.6 has the same 16
    occurrences as 57.0.5. EAS builds on `macos-tahoe-26.5-xcode-26.6`,
    so the local toolchain stops mattering; the simulator profile needs no
    Apple Developer account. Budget ~8 min per native config change, and
    do not let anyone "fix" this by attempting a local build.
12. **Dashboard setup outside the repo is not done until it is verified.**
    Day 1 lost hours to two silent misconfigurations: a missing `convex`
    JWT template in Clerk (`ConvexProviderWithClerk` swallows the failure
    and returns null, so the app is simply never authenticated), and an
    `auth.config.ts` that was committed but never pushed to the deployment
    (`convex codegen` does **not** apply it — only `convex dev`/`deploy`
    does). Neither produced an error. Ask for evidence that names the
    thing, not a value that merely coexists with it.
13. **V1 launches in the US App Store only (owner, 2026-10-15).** The
    privacy policy (`docs/privacy/index.html`) is written against US rules:
    App Review 5.1.x, COPPA (not for under-13s), and CCPA thresholds Andy is
    far below. Korea (PIPA) and the EU (GDPR) each require a cross-border
    transfer section first (recipient, country, items, purpose, retention),
    because Anthropic, OpenAI, Convex and Clerk are all in the US. Set
    availability to the United States in App Store Connect; widening it is a
    policy change before it is a checkbox.

### Precedent — this trade-off is standard, not a shortcut unique to us

Researched directly rather than assumed:

- **Day One itself** (our own benchmark, see below) states in its own AI-features documentation that content from an end-to-end encrypted journal is temporarily _not_ end-to-end encrypted while AI processes it — it's decrypted on-device, sent over HTTPS to the AI service, processed, and deleted from both Day One's and the AI provider's servers afterward. Same underlying trade-off we're making, just without persisting the extraction — ours persists it because structured recall _is_ the product. (dayoneapp.com/guides/ai-features)
- **WhatsApp/Meta AI** draws the identical line: person-to-person messages stay end-to-end encrypted, but a message sent _to_ Meta AI (or tagging it in a chat) is explicitly not covered by that guarantee — Meta can read what you send the assistant. Same pattern: E2E for storage/transport, an explicit carve-out the moment AI needs to read the content.
- **Mainstream health-adjacent AI apps** (photo-based food logging, AI wellness coaches, etc.) generally use standard encryption-in-transit/at-rest plus access controls, not zero-knowledge E2E, for the same structural reason.
- **Regulatory note, not legal advice**: most consumer health-adjacent apps in the US fall outside HIPAA (which covers healthcare providers/insurers/clearinghouses and their business associates, not general consumer apps), but are increasingly in scope for state consumer-health-data laws (e.g. Washington's My Health My Data Act). Given this app stores pet health metrics and notes that may reference other people's health/personal circumstances, get an actual legal read on this before any wide public launch — this note is informational, not a compliance judgment.

## V1 Feature Scope (MoSCoW)

### Must Have

- [x] Auth via **Clerk** — Apple Sign-In only for V1 (see README Tech Stack Decisions)
- [x] Voice recording → on-device/API transcription → Claude extraction into structured profile (name, relationship context, key facts, tags, first-met date) — day 2–3; typed entry is a second door into the same pipeline
- [x] Manual profile create/edit (fallback when voice isn't used) — day 3: type a note, edit and delete a note, edit and delete a person, and name a person's aliases
- [x] **Photo → note: business cards and notes — widened 2026-10-13 (owner, `docs/design/decisions/capture-doors.md`, scope S-a).** The orbit's Photo door takes a business card, a page of handwritten or typed notes, or a screenshot — taken with Andy's camera or chosen from the album. Claude reads the **words** off the picture (and whose card or page it plainly is); the person checks and corrects them, exactly as written, and then Andy reads them like any other note — one rule for every picture, a card included. One photo per note. **The photo itself is not kept** — only the words. Needs a connection (said before the camera opens).
- [x] **Advanced search (called Ask Andy until 2026-10-19, device QA B5-2) — semantic recall across every note, answered in prose over its own sources.** One screen, not two. Retrieval runs over every _note_ (not just profile-primary fields), so "the Meta developer I met at X's birthday" surfaces a person who exists only as a mention inside somebody else's note. The same retrieval then feeds a Claude call that answers in a sentence **and shows the notes it used, tappable**. Absorbed the Should-Have "simple RAG chatbot" (day-04 scope cut): retrieval *is* that feature's expensive half, so what remains is one action and no second screen — and two boxes would make the user guess which one to ask. The citations are not polish: Day 2 measured extraction laundering a mistranscription into a confident false fact, and an answer with no visible source is that same failure with the evidence removed. See schema note below.
- [x] Timeline per profile — chronological list of notes/interactions — day 3, newest first, with who came up in each note
- [x] **Calendar Briefing** — read calendar (EventKit — covers Apple + Google + CalDAV in one API, see Reality Checks), match names in the event's title and attendees to people you keep — strictly, not fuzzy as first planned (day 7, `dev-reports/day-07.dev.md` §5-1), and on the phone so the calendar never leaves it (#127), schedule a local pre-meeting notification (**the person's name and the meeting — never the notes**, see below) and a post-meeting nudge — **"Anything to remember about {name}?"** since 2026-10-21 (#193, device QA B5-11); first planned as "오늘 A랑 어땠어? 새로 기억할 것?", then "How was {name}?"
- [x] **Follow-up — Write to {name} (redesigned 2026-10-30, owner, `docs/design/decisions/draft-editing.md` → Final design).** One sheet, one entrance. The person writes what they want to say, tells Andy what to write, or both — or adds a screenshot of a message they got in another app, which Andy reads into a quote they can check (the picture is never kept, only the words). Andy's answer comes back as text they edit directly; they ask again with their edited text, an optional line for Andy, or both — up to **10 times**. Every version is kept while the sheet is open (‹ › steps through them); swiping down keeps the sheet; **Close** (after asking) deletes everything — nothing stored on the server, nothing kept on the phone. Andy writes from the **saved details of the person's newest 3 notes** (all of them if 3 or fewer) — never a note's own wording, never notes where they only came up; it never changes a day, date, time, number or link the person wrote (checked in code); and it uses the tone and format of the person's last finished message unless told otherwise (an email gets a "Subject:" line). Then **Copy**, or **Open Messages** with the text filled in — the person adds the number and sends it themselves. Never an inbox read, never a clipboard read Andy didn't ask for, never sent by Andy. Replaces the 2026-10-12 format and tone controls and the 2026-10-21 Reply / Reach out flow (Reach out built in #194–#199). Was `mailto:` until day 6, an in-app sheet since. **Built 2026-11-03–06** (server #227, #230, #237–#240; sheet #241–#244; Open Messages #245; screenshot #246). **Not yet checked on a device:** it needs a dev build with `expo-sms` (build 6) and the `QA.md` §40 pass. The old **Draft a follow-up** sheet stays behind the `writeTo` switch until then (`INFRA.md`). **→ Held back to 1.0.1 (2026-12-11, "The submission cut" below):** V1 ships with `writeTo` off in production, which gives the Draft a follow-up sheet from builds 4–5.
- [x] Manual photo attachment per profile (expo-image-picker)
- [x] **Home list like Contacts — added 2026-10-11 after device QA (#7, #8).** Each row shows the person's photo, or their initials in a circle when there is none, so names stay lined up and a row reads as a person. From about 20 people, an **A–Z index** down the right side (A–Z, then # for everything else, Korean included — V1 launches English-only) with a letter heading over each group; a shorter list shows neither. Home only, no new permission and no new server data — photos already exist on profiles.
- [x] **Passcode/biometric app lock** (expo-local-authentication) — this app stores notes about other people without their consent; a lock screen is table stakes for trust, cheap to add
- [x] Realtime sync across the user's own devices
- [x] **iPad support, free** — don't restrict device family in `app.json`; the iPhone UI runs in scaled/compatibility mode on iPad automatically. No dedicated iPad layout in V1, but full functionality.
- [x] **Offline notes — added 2026-10-07 after device QA.** At a convention there is often no signal, and that is exactly when someone tells you something worth remembering. With no connection, a recorded, typed (and later, card) note is **kept on this phone, word for word**, and home says how many are waiting. Back online, Andy reads them by itself; each then waits for one tap of "Remember this" in the usual check step, because names clash most where you meet the most people. Kept in Andy's own app storage, tagged with the account that wrote it, and removed when you sign out (asked first) or delete your account — not when a session merely expires, and never shown to another account. **Reading offline (decided 2026-10-07, later the same day):** a copy of everyone and every note is kept on the phone under the same rules and refreshed whenever online, so people, notes and finding someone by name **or by a word in what you kept about them** (tags, details, how you know them, a note's own words — added 2026-10-08, online too) all work with no connection (saying how fresh the copy is). Asking in your own words and drafting a follow-up need Claude, so they say they need a connection. **Changing things offline (decided 2026-10-08):** edits and deletes are kept on the phone, shown at once, and saved for good when the person presses **Sync** online; anything changed elsewhere in the meantime is asked about, never silently overwritten — notes and people alike. **Still later:** photos offline. Built in slices (`dev-reports/qa-device-build-4.dev.md` → PR plan).
- [x] **Asking before AI reads anything — added 2026-10-14 (owner, `docs/design/decisions/pre-submission-privacy.md`; App Review 5.1.2(i) requires explicit permission before personal data goes to a third-party AI).** Never asked by itself: the first time someone reaches for something that reads (Let Andy read it, a photo, Advanced search, Write to), a sheet says what is sent, to Anthropic and OpenAI, and why. They don't train on it (the 30-day line was dropped on 2026-12-16: a retention period isn't Andy's to promise). **Allow** or **Not now**. Not now is remembered on the server and never re-asked unless they reach for one of those again; the server refuses every AI call until Allow. **A no still keeps notes:** Write opens with a one-line **About** (who it's about, then the words as prose), and **Save as written** files the words under that person with nothing read, asking which one when the name is shared. Settings → What Andy sends allows or stops it; the privacy policy is linked from Settings and the sheet. Behind the `aiPermission` switch, off in production until build 6 is on every phone. Built in #175–#178.

### Should Have

**Empty, deliberately** — emptied by the day-04 scope cut (see "The V1 scope cut" below).

The RAG chatbot was *promoted* into Must Have, folded into Ask Andy above (now Advanced search), because retrieval pays for most of it. The other three were moved down to Could Have rather than kept as a maybe: a Should Have that will not be reached is a Must Have's competitor for attention, and this list is read as the agreed boundary of V1. If something earns its way back, it comes back as a Must Have with a day against it.

### Could Have (V1.1+)

> **The queue starts here, and the first item is settled.** Everything below was cut from V1 on day 4; the widget is the one with a decision already attached to it, so it does not get re-argued later.

- [ ] **Home screen widget — ⭐ the first thing built once V1's scope above is complete.** Both variants, as originally specified: a glance widget (pinned + 5 most-recent profiles) and a quick-record variant (tap → app opens straight into an armed capture screen, recording already running; true zero-app-open widget recording stays out, see the entry below). **Decided on day 4, at the same time as the cut, so that "what's next" is not a fresh argument after launch.** It was cut for one reason and it is not a doubt about the feature: WidgetKit is a *new native target* (App Group, extension, shared container), and `npx expo run:ios` does not work in this environment — Expo SDK 57 needs Swift 6.3 → Xcode 26.4 → macOS Tahoe (`README.md` Commands). Every iteration is an ~8-minute EAS cloud build plus queue. That turns the fiddliest work in the project into its slowest loop, which is a bad trade *against a deadline* and a fine one without. It comes back first because it is the only cut feature that changes the **capture** half of the loop rather than the recall half: the Success Signal asks whether the app gets reached for unprompted, and a widget is the shortest path from "I should note this" to a running microphone.
- [ ] **Event notes — added to V1 (owner, 2026-12-16; `docs/design/decisions/event-notes.md`; see "The submission cut").** One recording about a whole gathering, such as a holiday party where many people each said something. Today Andy picks one person and keeps only a short quote for everyone else. With **It's an event** ticked above Let Andy read it, the recording stays one note on an `event` profile, and each person's details from it go on their link to that note. Every name goes through the usual name check. Each person's page shows **Holiday party · Dec 14** in their timeline, and tapping it opens the event. Search reads each person's details, so "Who's training for a marathon?" names them. Home gets a **People | Events** tab once an event exists; search, links and deletion stay one list. Designed 2026-12-16; being built for this submission.
- [ ] **Siri Shortcut** — "Hey Siri, look up John Doe from Andy" → spoken/text summary of the latest note. Cut alongside the widget on day 4 and for the same reason (App Intents is a native target, same 8-minute loop). Worth recording *why it was ever Must*: it entered the scope as the **substitute** for the iOS call-time popup, which is infeasible (see Reality Checks) — a replacement for something absent, not a pillar of its own. Second in the queue, after the widget.
- [ ] **iOS Contacts sync** — per-profile opt-in, read an existing contact + optionally write back a note/tag (expo-contacts). Cut on day 4: it is an import convenience sitting outside the capture → recall loop, and it costs a new permission (so an `app-store-reviewer` pass) for a job the user can do by speaking a name once.
- [ ] **Pet/animal metrics log** — structured time-series per profile (date, metric type, value, unit) for weight/health tracking, plus quick-entry buttons for common types ("weight", "vet visit") on animal profiles. Cut on day 4. The `metrics` table already exists in the schema and the entity model already carries `entityType: "animal"`, so the *generalisation* this project cares about (Mission Alignment) is intact — a foster cat is a first-class profile with notes and a timeline today. What is deferred is the structured chart on top of it; until then "Mochi was 3.2kg today" is a note like any other, which is degraded but not missing.
- [ ] **Tag/category filters** (client / friend / networking / foster-animal / other) with search filterable by tag and date range. Cut on day 4. Tags themselves already exist, are extracted, and are editable on the profile screen — this is the *filtering UI* over them, and Advanced search answers most of what it would be used for.
- [ ] vCard export per profile — cut on day 4, lowest-value item on the list.
- [ ] Google Sign-In (alongside the Android build, where it actually matters — see README Tech Stack Decisions)
- [ ] **Multilingual capture, Korean first** — ⚠ carries a known bug that only becomes reachable here: `capture-screen.tsx`'s `error` handler starts with `if (!recordingRef.current) return;`, and `recordingRef` is only set by the `start` event. An unsupported locale makes the native module send `language-not-supported` *before* `start` fires, so the error is dropped and the screen sits on "Starting…" forever with no way out. Unreachable today — `en-US` and `ko-KR` are both universally supported — and reachable the moment a locale picker exists. Fix is to drop the guard from the `error` handler only; it belongs on `end`, where a stale event after review has already begun is the thing being kept out. — a locale picker (or reading the device's preferred locale) instead of a constant, plus a re-measurement of extraction quality in each language the way day 2 measured Korean. The embedding model chosen for launch (`text-embedding-3-large`) is already multilingual and scored highest of any commercial API on the one benchmark that isolates Korean, so **the stored vectors do not have to be rebuilt** — this is a capture-side change, not a search-side one. Trigger: launch, or a user who cannot use the app in English.
- [ ] Gmail inbox auto-read (blocked on Google OAuth sensitive-scope verification — start that process early if pursuing this, it has its own multi-week lead time)
- [ ] **Inbound email-to-note** (BCC/forward a message into a dedicated address, à la Day One) — needs inbound-email infra (domain + parse webhook), real but non-trivial setup
- [ ] **Inbound SMS-to-note via a dedicated Twilio number** (different from reading the user's own Messages, which stays infeasible) — technically approachable, deferred for cost/time
- [ ] **iOS Share Extension** — appears in the system share sheet from Photos, Safari, Files, etc. ("share to Andy"). Photos shared in reuse the same Claude vision extraction built for business cards (Day 2); URLs shared in are simply attached to a note (don't build automatic webpage scraping/extraction — that's a separate, bigger feature). Genuinely worth prioritizing first in V1.1: reuses the widget's App Group + extension-target pattern, and reuses the Day 2 extraction pipeline — cheaper than the watch app or a native Mac app, but still a new native target, so it's not free enough to fold into the current 10–12 days without trading something else out.
- [ ] **"Often with" on a profile** — the people this person usually comes up alongside, counted and ranked, sitting above the timeline. Mentions are shown per note, which answers "who was at this one" and stops answering "who does this person come up with" the moment a profile holds a hundred notes with fifty different names scattered through them — the question scrolling cannot answer. **Trigger: build it once a single profile passes roughly ten notes.** Not the work — the data is already loaded and it is around half an hour — but the display decisions (rank by frequency or recency, how many to show, whether a single mention counts) have no basis until a real profile has repeat mentions to look at. Built against two notes it would render "often with 민호 1". Same data as the graph below, listed instead of drawn; there is a matching TODO at the site in `convex/profiles.ts`.
- [ ] **Interactive relationship graph** — nodes are profiles, edges are one person being mentioned in a note about another, in the shape Obsidian's graph view has. Explicitly wanted later. The data model already carries it: once mentions are stored as their own rows (see the DB Schema section's `noteMentions` note) the graph *is* that table, so nothing extra needs collecting for it — this is a view, not a new kind of data. Not V1: it earns its place once there are enough people and notes for a shape to emerge, which is not true on day one of using the app.
- [ ] **Unlinked mentions** — a name that appears in a note's text but was never linked to a profile, surfaced the way Obsidian surfaces them, so a connection the extraction missed can be found and made afterwards. Cheap once full-text search exists; it is the safety net for the fact that our links are inferred by a model rather than typed by a person.
- [ ] Automatic photo-to-profile face matching (on-device ML, separate privacy review)
- [ ] Android call-time overlay (post Play policy re-verification)
- [ ] Multi-user / shared profiles (e.g. shared foster-cat log with a partner)
- [ ] Map view / calendar view of entries, streak-style reminders — lower priority for this app specifically: recall here is person-first, not place/date-first, and the calendar-triggered nudge already covers the "remember to log something" job better than a generic streak reminder would
- [ ] **True interactive-widget recording** (start and hold a recording entirely without the app ever opening) — technically possible in principle but the widget extension process isn't built to hold a live long-running mic session reliably; revisit only if the deep-link version (now the first Could Have entry above, not Must Have) feels too slow in practice
- [ ] **Apple Watch companion app** — confirmed this requires a genuinely separate native Swift/SwiftUI codebase (React Native doesn't run on watchOS at all), plus watchOS's own interactive-widget/complication APIs have documented reliability issues on Apple's developer forums. This is a real fourth platform, not an extension of the phone app. Validate the Success Signal on the core phone experience first — don't build a watch app for a loop that isn't sticky yet on the phone.
- [ ] **Laptop capture via a lightweight web page** (not a native Mac app) — a minimal browser page hitting the same Convex functions (type a note, or record via the Web Audio API) covers most of the "capture from my laptop" need at a fraction of the cost of Mac Catalyst or React Native macOS, which would each be a genuine separate platform effort

### Won't Have (V1)

- iOS call-time auto popup (infeasible, see Reality Checks)
- SMS/문자 reading of the user's own Messages (infeasible on iOS, high policy risk on Android)
- True end-to-end (zero-knowledge) encryption — incompatible with server-side LLM extraction, see Reality Checks
- Video notes
- Non-Korean/English transcription
- **Any language but English at launch.** V1 ships English-only: `DEFAULT_LOCALE` is `en-US`, and the embedding model is chosen for English retrieval. Korean was the development default for days 1–3 and is the first language V1.1 adds back — nothing in the pipeline is English-specific (the extraction prompt writes in whatever language the note is in), so this is a default and a benchmark choice, not an architecture. See Could Have.

## The V1 scope cut — decided day 4 (2026-09-10)

The 10–12 day plan stopped describing reality, so the scope was cut rather than the date moved a second time.

### The measurement that forced it

```
started            2026-08-25
decided            2026-09-10        16 calendar days
days with commits  10
plan-days done     4  (Day 1–4)
                   ────────────────────────────────
                   1 plan-day ≈ 2.5 working days
```

Days 5–12 are eight plan-days: about four more working weeks at the measured rate. Commit density has fallen too (22 · 23 · 16 early, 3 · 3 · 6 recently) — expected, since slices got harder and the review gates landed, but it means the early rate is not coming back.

### What survived, and why it was not a preference

Three lines already in this document decided most of it:

| This document already said | Consequence |
| --- | --- |
| "Semantic (vector) search over voice-derived notes = **core moat**" (Decision Framework) | Recall cannot be cut — it is the reason the app exists |
| "Timeline **extended from 7 to 10–12 days** to properly fit Calendar briefing and mention search" (Product Narrative) | The extension was *bought* for these two; cutting them would spend the extension on nothing |
| "Scope **replaces** [the infeasible call popup] **with Siri Shortcut + widget**" (Decision Framework, Risk) | Siri and the widget entered as a substitute for an absent feature, not as pillars — the weakest claim on V1 |

**Kept:** Ask Andy, now Advanced search (recall + answers with sources) · Calendar briefing and nudge · app lock · business-card photo · manual photo attach · follow-up email draft (now Write to {name}) · realtime sync and iPad (both free).

**Cut to V1.1, in queue order:** home widget ⭐ · Siri Shortcut · Contacts sync · pet metrics UI · tag filters · vCard export.

### The environment cost that decided the widget and Siri

`npx expo run:ios` **does not work on this machine** — Expo SDK 57 needs Swift 6.3 → Xcode 26.4 → macOS Tahoe (`README.md`, Commands). Every native-touching iteration is an ~8-minute EAS cloud build plus queue.

WidgetKit and App Intents are both *new native targets*. Cutting them removes the project's fiddliest work from its slowest loop. This is a measured property of this environment, not a judgement about the features — which is why the widget is scheduled back in first rather than left to a later argument.

### AI is not what was cut

Worth stating plainly, because the cut list is long enough to read as a retreat from the AI surface. It is the opposite — the RAG chatbot was **promoted** out of Should Have into Must Have, and V1 ships four distinct model-powered capabilities:

| | Where |
| --- | --- |
| Claude extraction — transcript → structured profile + who was mentioned | ✅ `convex/extraction.ts` |
| Claude vision — business card photo through the same action | day 8 |
| Embeddings + vector recall — find a person with no name, from any note | day 5 |
| Claude answers over retrieved notes, with the notes shown | day 5, same screen |

### What would reopen this

A hard external date, or Ask Andy (now Advanced search) and the Briefing both landing early enough that a native target fits before the buffer. Neither is true today.

## The submission cut — decided 2026-12-11 (owner)

Submission is set for **2026-12-14**. On 2026-12-11 every Must-have was audited against the code (`main` @ `c4b98ac`; lint clean, jest 788, vitest 543). Each one is done, except four small gaps and two items that do not fit in three days. V1 is now **the loop and the promises around it**:

> meet someone → keep it (voice, typing, photo) → find it again (by name, by a word, Advanced search) → be reminded before the next meeting (Briefing, nudge) — locked, asked before AI reads anything, and gone from the phone and the server when you leave.

**Held back to 1.0.1: Write to {name}.** It is built and on `main`, but it has never been checked on a device. `QA.md` §40 is 45 rows, and six PRs on it (#252–#256) are still open. V1 ships the **Draft a follow-up** sheet that builds 4 and 5 already carried: production gets `{ key: "writeTo", enabled: false }` (`INFRA.md`). 1.0.1 means *finishing a feature V1 already contains*, not starting the V1.1 queue. The home widget is still first there.

**Added to V1 on 2026-12-16 (owner): Event notes** (Could Have entry and `docs/design/decisions/event-notes.md`). A tester recorded one note about a whole holiday party, and Andy kept one person and only a quote for everyone else. Submission moves until it is built and checked; build 9 is not submitted. **1.0.1 is now the home widget, then Write to** (owner, 2026-12-16). This replaces "1.0.1 means finishing a feature V1 already contains" above.

**Also added to V1 on 2026-12-16 (owner): keeping never needs AI or a connection.** Only Andy reading a note (pulling out details) and Advanced search need either.
- **AI declined:** an event can be kept by typing its name and who was there. It gets no per-person details; the note is saved as written.
- **Offline, anything (typed or spoken, person or event):** kept as a **draft** on the phone, word for word, with whether it is an event. Home says how many drafts are waiting.
- **Reopening a draft is like writing it just now.** Names are checked against who is kept *now* (This X? / Someone new). Then the person chooses Let Andy read it, or Save as written. So saving always happens online and against the current list, and nothing has to be merged or synced. A draft is not on anyone's page until it is saved.
- The two stores become one **Drafts** list: the offline outbox, which Andy used to read by itself, and the capture screen's drafts. It holds up to **20**, up from 3.

This replaces how "Offline notes" above worked: Andy reading waiting notes by itself, and its own count on home.

**Known issue, not fixed for V1: opening a new build offline for the first time.** Read from the code but not reproduced on a device (`dev-reports/day-16.dev.md` §3.1): Clerk 4.14 keys its session cache differently from 4.6. A phone that opens build 6 with no connection before it has opened it online may land on sign-in. The release note says to open the update once online. App Review tests online.

**Small gaps, each its own PR, all before submission:**

| # | Gap | Why it blocks |
|---|---|---|
| A | Photos taken with Andy's own camera stay in its cache after sign-out or deletion (`photo-camera.tsx`, `photo-size.ts`; `forgetOnThisPhone` clears only `ImagePicker`) | Breaks "the photo itself is not kept" and the sign-out rule (`CLAUDE.md`) |
| B | Apple token revocation: the server half exists, but the app never sends Apple's authorization code (`docs/apple-token-revocation.md`) | App Review 5.1.1(v) |
| C | AI permission is switched off in production (`aiPermission` row) | App Review 5.1.2(i); listing hard gate 1. Deleted once build 6 is checked |
| D | Clerk production instance, policy dates and Pages, privacy manifest | Listing hard gates 2–3; not features, but nothing ships without them |

## User Flow (lightweight — enough to remove Day 1 ambiguity, not a full IA doc)

**Capture flow**

```
Tap record (or type it) → speak → see extracted draft (name, tags, key facts) →
confirm/edit → save

   The subject was **declared** — recorded on that person's own page, so the
   route already named them:
       nothing is asked. Walking to her page was the answer, and it is a tap
       rather than a word, so nothing was lost on the way.

   The subject was **inferred** from what was said:
       matches anybody at all → the screen asks, and saving waits for it.
       One person answering to a name is not the same as this being them —
       somebody kept months ago is easy to forget, and a note about a
       different person of that name does not create a wrong person, it
       writes into a real one. "This Priya?" for one, "Which Priya?" for
       several, each candidate openable before choosing;
       matches nobody → create, and the screen says so before it happens.

   A **mention** (anyone else the note names):
       matches one → append, and the screen says whose, with "Different
       person?" beside it. Not blocking: a misheard mention invents somebody
       who stays off the home list and goes when the note does;
       matches several, or only through a possessive → asked, like a subject.

   Any of those pickers can answer "someone new" instead.
```

**Home has a search field that filters in place; asking is a separate, labelled
step** (owner, 2026-10-12, `docs/design/decisions/home-actions.md`). On day 5 home
got an Ask Andy button instead of a search bar, because every question then cost
a paid embedding call and a field that looked live could not be. Free name and
word search (`people.search`, offline from the phone's copy) changed that: typing
in home's field now narrows the list at once, for nothing, with no connection.
Only the row labelled "Advanced search: “…”" (was "Ask Andy: “…”") spends a call, and it hands the words to the search screen
rather than asking on its own.

The three outcomes are named on screen because two of them used to be silent
and each failed in the opposite direction: a misheard name invented a person
nobody had met, and a shared name merged two. Aliases stop the same question
being asked about the same person twice — see `convex/naming.ts`.

**Recall flow**

```
Search bar → natural-language query → ranked results
   (own profile matches AND "mentioned in X's profile" matches, labeled
    differently) → tap into profile → timeline view
```

**Briefing flow**

```
Calendar event matched to profile → pre-meeting local notification
(who you are meeting; the notes stay behind the tap) → meeting time
passes → post-meeting nudge → tap nudge → opens capture flow
pre-scoped to that profile

The notification deliberately carries no digest. A lock screen is read by
whoever is holding the phone, which is not always its owner, and this app's
notes are things like a third party's health — "Judy's mother is in hospital"
on a lock screen is the app leaking somebody's private business to a room.
Decided on day 8, when the notification was built; the earlier wording here
said "last-notes digest" and described a worse app.
```

**Screens (minimum for V1, Expo Router)**

```
/sign-in               → Sign in with Apple
/ (home)               → everyone you keep, A→Z then 가→힣 (was most-recent-first until 2026-09-29), a photo or
                         initials beside each name, an A–Z index once the list is long, the Briefing card,
                         the round Record button (opens Voice, Write and Photo), and a bottom search field
                         that filters the list in place (see below)
/profile/[id]          → photo, details, tags, timeline, who they came up with, Write to {name}
                         (was: metrics if animal — cut to V1.1; follow-up email button — now Write to)
/profile/[id]/capture  → Voice, Write or Photo, pre-scoped to this person
/profile/[id]/edit     → name, also known as, how you know them, first met, tags; delete
                         (no person/animal choice since 2026-10-01 — V1 is people only)
/note/[id]             → read, correct or delete a saved note
/capture               → Voice, Write or Photo from home; who it is about decided from what is said
/search                → Advanced search: people and notes that match, and an answer over them
/settings              → calendar, What Andy sends, privacy policy, sign out, delete account
                         (contacts toggle returns with contacts sync, V1.1)
```

## Entry-Input Channels

Every channel below is just a different front door into the _same_ capture → extract → store pipeline — the Claude extraction action doesn't know or care which door the input came from. Text-based channels (SMS, email, web page) skip the transcription step and go straight to extraction.

| Channel                           | Status        | Notes                                                                       |
| --------------------------------- | ------------- | --------------------------------------------------------------------------- |
| In-app record button              | V1            | Core flow                                                                   |
| Home widget — glance              | **V1.1 ⭐**   | Pinned/recent profiles. Cut day 4; first thing back                         |
| Home widget — quick record        | **V1.1 ⭐**   | Tap → app opens to armed capture screen. Cut day 4, returns with the glance variant |
| Photo: card, notes, screenshot    | V1            | Words read off the picture, checked, then the same extraction (2026-10-13)  |
| iPad                              | V1, free      | Compatibility-mode, no extra work                                           |
| Siri Shortcut                     | **V1.1**      | "Hey Siri, search John Doe from Andy". Cut day 4; second in the queue       |
| SMS to a dedicated number         | V1.1          | Needs Twilio number + webhook                                               |
| Email to a dedicated address      | V1.1          | Needs inbound-parse webhook                                                 |
| Laptop web capture page           | V1.1          | Cheaper than a native Mac app                                               |
| Apple Watch app                   | V1.1+         | Separate native Swift/SwiftUI codebase, real scope — see Could Have         |
| True interactive-widget recording | V1.1+ stretch | Only if the deep-link version proves too slow                               |

## DB Schema (Convex) — implemented Day 1, deviations recorded below

```typescript
// convex/schema.ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  profiles: defineTable({
    userId: v.id("users"),
    name: v.string(),
    entityType: v.union(v.literal("person"), v.literal("animal")),
    relationshipContext: v.optional(v.string()), // "client" | "friend" | "networking" | "foster" | ...
    tags: v.array(v.string()),
    firstMetDate: v.optional(v.string()),
    contactId: v.optional(v.string()), // linked iOS Contacts identifier
    photoStorageId: v.optional(v.id("_storage")),
    isStub: v.boolean(), // true = auto-created purely from a mention, no direct note yet
  })
    .index("by_user", ["userId"])
    .searchIndex("search_name", { searchField: "name" }),

  notes: defineTable({
    userId: v.id("users"),
    profileId: v.id("profiles"), // primary profile
    mentionedEntityIds: v.array(v.id("profiles")), // secondary mentions
    text: v.string(),
    embedding: v.array(v.float64()),
    source: v.union(
      v.literal("voice"),
      v.literal("manual"),
      v.literal("calendar_nudge"),
    ),
    createdAt: v.number(),
  })
    .index("by_profile", ["profileId"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 1536,
      filterFields: ["userId"],
    }),

  metrics: defineTable({
    userId: v.id("users"),
    profileId: v.id("profiles"),
    date: v.string(),
    metricType: v.string(), // "weight" | "vet_visit" | ...
    value: v.number(),
    unit: v.string(),
  }).index("by_profile", ["profileId"]),

  calendarLinks: defineTable({
    userId: v.id("users"),
    profileId: v.id("profiles"),
    calendarEventId: v.string(), // EventKit event identifier
    meetingStart: v.number(),
    meetingEnd: v.number(),
    briefingNotificationId: v.optional(v.string()),
    nudgeNotificationId: v.optional(v.string()),
  })
    .index("by_profile", ["profileId"])
    .index("by_event", ["calendarEventId"]),
});
```

**Implemented on Day 1** (`convex/schema.ts`, commit `59758d0`) with five deviations from the draft above, each validated in plan mode before writing:

1. **A `users` table was added.** The draft referenced `v.id("users")` without ever defining that table — Clerk does not create one. Keyed on `tokenIdentifier` (not `subject`), per `convex/_generated/ai/guidelines.md`.
2. **Child-table indexes lead with `userId`** — `by_user`, `by_user_and_profile_and_createdAt`, `by_user_and_profile_and_date`, `by_user_and_event`. The draft indexed only by `profileId`, which cannot satisfy the rule that every function filters through `by_user`, since Convex only queries index fields in declared order.
3. **`notes.embedding` is `v.optional`** — the embedding pipeline is Day 4 and manual notes (Day 3) must be insertable without a vector. The vector index is declared now at `dimensions: 1536`, so an embedding model must produce that width or the index has to be recreated. Changed to 1024 on 2026-09-10 (`4f8b888`), when `text-embedding-3-large` was chosen; the width now lives once, as `EMBEDDING_DIMENSIONS` in `convex/embeddingModel.ts`, and the draft above keeps 1536 as a record of what was planned.
4. **`metrics.value`/`unit` are optional, plus a `note` field** — the draft's own example, `"vet_visit"`, has no numeric value.
5. **`profiles.search_name` gained `filterFields: ["userId"]`** so name search cannot cross users.

`mentionedEntityIds` shipped as drafted and was **replaced on Day 3 by a `noteMentions` table** — the join table this section called the fix, brought forward. Three things forced it: Convex cannot index inside an array, so "every note mentioning profile X" was a scan of the caller's whole history; deleting a note has to delete its mentions, which rows make a query rather than a search through arrays; and the verbatim quote of where someone came up belongs to the *link*, which an array of bare ids has nowhere to put. Indexed both ways, because a note asks "who came up in me" and a profile asks "where was I mentioned", and both are screens. Existing rows were migrated rather than dropped, by a one-off internal mutation that was removed in the same change — it reads a field that no longer exists, so keeping it would not typecheck. What it moved is recorded in that commit's message, which is where CLAUDE.md puts the note for a non-additive schema change.

## Architecture

```
Voice/Photo Input (expo-speech-recognition captures the mic, expo-image-picker for business card photo)
   → Transcription (expo-speech-recognition, on-device — settled Day 2, see Open Risks)
   → Claude extraction (Convex action, server-side key) — accepts voice transcript
     OR business card image as input
       → identifies primary profile + secondary mentions
   → Structured write to Convex (profile + note + embedding + noteMentions)
   → Convex vector index (per-note, not per-profile)
   → Recall: natural-language query → embed → vector search → results
       (grouped by profile, mention-hits labeled separately)
   → Surfaces: Advanced search (one screen: results + an answer over them)
                (V1.1 adds the home widget, then the Siri Shortcut)

Calendar Briefing (parallel path)
   EventKit calendar read (covers Apple + Google + CalDAV, one API) →
   match attendee/title names → person (strict, on the phone)
   → schedule 2 local notifications per matched upcoming meeting:
       (a) pre-meeting: who you are meeting (never the notes)
       (b) post-meeting: "Anything to remember about {name}?" nudge
   → nudge response → voice/text capture → same extraction pipeline above

Write to {name} (on demand; was "Follow-up Email", then "Draft a follow-up")
   What the person writes, asks, or screenshots + saved details of their newest 3 notes
   → Claude drafts → editable box → ask again (edited text, a line for Andy, or both)
   → Copy or Open Messages (no inbox access, no OAuth, nothing sent by Andy)
```

## Tech Stack

- **Frontend**: Expo (React Native) + TypeScript
- **Backend**: Convex (DB, functions, realtime, vector search, file storage)
- **Auth**: Clerk — Apple Sign-In only for V1 (see README Tech Stack Decisions for why, and why not Convex Auth/Firebase/Supabase)
- **LLM**: Claude Haiku 4.5 for every call — reading a note or a card photo (multimodal), Advanced search's answer, follow-up drafts. Each feature keeps its own constant (`EXTRACTION_MODEL`, `ANSWER_MODEL`, `EMAIL_MODEL`) so one can change tier without the others; the model ids themselves are written once, in `convex/claudeModels.ts`. Sonnet was planned for answers and dropped on 2026-09-10 (`f7337bf`): the notes arrive already found and structured, so the job is smaller than extraction's, and inventing a fact is a risk a bigger model reduces but does not remove — which is why sources are shown rather than trusted. Called only from Convex actions, key never on-device
- **Embeddings**: OpenAI `text-embedding-3-large` at 1024 dimensions — also Convex-actions-only. Chosen for English retrieval at launch and because it is multilingual enough that V1.1's Korean support will **not** require re-embedding stored notes
- **Voice**: expo-speech-recognition — it captures the microphone *and* transcribes, so no separate recorder is needed (expo-audio was installed Day 2 as a fallback hedge and removed once on-device recognition was proven; expo-av is removed as of Expo SDK 55 — do not use it). If the audio file itself is ever wanted, this same library writes one via `recordingOptions.persist`. expo-speech is text-to-speech only and is **not a V1 dependency** — it existed for the Siri Shortcut's spoken response, which was cut on day 4
- **Security**: expo-local-authentication (passcode/biometric app lock)
- **Shortcuts/Widgets (V1.1, not V1)**: native iOS App Intents + WidgetKit, each a new native target with its own config plugin. Budget real time: this is the least "just works" part of the stack, and on this machine every iteration is an ~8-minute EAS cloud build because `npx expo run:ios` does not work here. That cost is what moved both out of V1 on day 4 — see "The V1 scope cut"

## 10–12 Day Plan

_Rewritten on day 4. The original table is preserved in `dev-reports/day-04.dev.md`; what changed and why is "The V1 scope cut" below._

**Day 4 was not the day the table said it was.** It went to branch/PR discipline, CI, the switch to an English launch and the extraction bugs that surfaced, dependency triage, and retroactively running the review gates four slices had skipped. None of the planned search work happened, which is what forced the cut.

**Read the day numbers as sequence, not as dates.** Measured across days 1–4: one plan-day has cost about 2.5 working days (16 calendar days, 10 days with commits, 4 plan-days done). Days 5–12 are eight plan-days; at the measured rate that is roughly four more working weeks, and no reordering of this table changes that.

| Day   | Focus                                                                                                                                                                       |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 ✅  | Expo + Convex project init, Clerk auth (Apple Sign-In), schema, CI skeleton                                                                                                  |
| 2 ✅  | Voice capture → transcription → Claude extraction pipeline (primary profile + secondary mentions). _Business-card photo did **not** slip — it shipped this same day (`2175774`), ahead of its planned day-8 slot._ |
| 3 ✅  | Profile CRUD + timeline UI + manual entry fallback + the mention graph, aliases, duplicate-name disambiguation. _Pet metrics UI cut to V1.1._                                |
| 4 ✅  | _Not the planned work._ Branch/PR discipline + CI, English launch and the extraction bugs it exposed, dependency triage, retroactive review gates, **this scope cut**         |
| 5 ✅  | **Ask Andy** (now Advanced search) — per-note embeddings + vector recall + the answer-with-sources screen (one screen, both halves)                                                                |
| 6 ✅  | Calendar read (EventKit) + attendee/profile matching. _Shipped **exact**, not fuzzy — day 7 reversed the fuzzy-matching call this row originally assumed; see `dev-reports/day-07.dev.md` §5-1._ |
| 7 ✅  | Local notification scheduling (pre-meeting briefing, post-meeting nudge) + the 64-pending guardrail. _Capture-from-nudge deferred, not built: the notification carries who it's about and nothing reads it yet — `QA.md` §19.5, tracked as a slice boundary, not a bug._ |
| 8 ✅  | _Not the planned work, again._ Business-card photo already shipped day 2, so this slot went to hardening the capture-flow name resolution a live test session surfaced instead: possessive names, subject/mention confirmation, word-boundary overlap matching (`Maisie` reaching `Maisie Park`). Nine stacked PRs, #37–#45, none of them in the original plan. Full account: `dev-reports/day-08.dev.md`. |
| 9 ✅  | ~~Follow-up draft~~ _(done day 6 — in-app sheet, not `mailto:`)_, **passcode/biometric lock** (#47), bug bash (device QA, build 4)                                                                     |
| 10 ✅ | Privacy strings, `app-store-reviewer` pass, polish _(#173–#178; app-store-reviewer ran 2026-10-15)_                                                                                                                          |
| 11–12 | Buffer — physical-device end-to-end test, `QA.md` full pass, EAS build, TestFlight, submit (buffer absorbs whatever slipped, don't skip it). _Open: TestFlight done (build 5); device QA and submission not yet. Submission set for 2026-12-14, see "The submission cut"._                                |

## Open Risks to Revisit

- ~~Transcription accuracy for Korean speech (test early, Day 2, not Day 9)~~ — **measured Day 2 on device.** `ko-KR` has an on-device model (`supported:true installed:true`), so audio need not leave the phone. Sentence structure and personal names transcribe correctly; **domain terms do not** — "브랜딩 디자이너" came back as "브랜든 집 디자인". Punctuation is inconsistent — requested on both runs, absent from the first and present in the second. **The same sentence transcribes differently run to run**: the first run mangled a job title and got the names right, the second got the job title right and heard one name as a different real name. Name errors are the worse class, because they create a profile for a person who does not exist and split that person's history in two. **Day 3 update:** the launch language is now English (see Won't Have), so this measurement describes the language V1.1 adds back rather than the one shipping. It stays here because the failure mode it found is not Korean-specific — a name heard as a different real name is the same defect in any language, and it is why the review screen now says whether a note is joining somebody or inventing them. **English extraction has not been measured the way Korean was.**
- **Transcription errors are laundered into confident false facts** (new, Day 2). Extraction is robust in *structure* — it did not invent a person from the mangled words, and it repaired a broken clause from context — but it recorded the mangled job as a fact and inferred a specialisation ("인테리어 디자인") that appears nowhere in the transcript. Since these facts are read back before a meeting as if true, **the confirm/edit step in the Capture flow is load-bearing, not polish**: nothing may be saved without a human seeing it first.
- Per-extraction Claude API cost at scale (fine for MVP, model before scaling)
- App Store privacy review for contacts + microphone + **calendar + photos** access — write precise, honest usage-description strings (see `app-store-reviewer` subagent)
- Calendar attendee/title name-matching quality — test with your actual messy real calendar early (Day 6), not synthetic data
- Mention-graph extraction quality — Claude needs to reliably distinguish "this note is about person A" vs "this note mentions person B in passing"; validate on real voice transcripts before trusting it, not just clean typed text
- **What the AI services keep (added 2026-10-14).** Anthropic and OpenAI do not train on API data and keep it only for a limited period under their published policies, with exceptions for misuse investigation and law. **Andy names no period (2026-12-16, legal review):** the providers' terms can change, so the sheet, listing and policy say only "they don't train on it" and the policy links to their terms. "They don't keep it at all" would need zero-data-retention agreements with both, which go through each company's sales team. Revisit after launch, before the copy promises more.

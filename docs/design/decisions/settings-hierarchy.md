# settings-hierarchy

Mock: `docs/design/mocks/settings-hierarchy.html` (current vs A / B / C).

## Brief
Owner, device build 7: "everything is the same tone, hard to tell apart or read." Settings has one ink tone and one size for labels, state lines, notes and buttons. Constraints: existing tokens only, no copy change, WCAG 2.2 AA, small diff, ships tomorrow. (Brief written by the owner's message; product-strategist did not review: time-boxed.)

## Options

**Design read.** Only the section label (`textSize.sm`, quiet, uppercase) and the hairlines separate things; state line, note and buttons share `textSize.base`. Reader cannot find the section or the state at a glance.

**A — Stronger headers and state line.** Header becomes a real header, state line is the heaviest text in its section; notes and Quiet stay quiet.
- Code: `sectionStyles.label` -> `fontFamily: fonts.displayMedium`, `textSize.xl`, drop `opacity` and `textTransform` (display role is "section headers", STYLE.md). `sectionStyles.status` -> `textSize.lg`, bold weight. `settings.tsx`: remove the `ScreenPlaceholder` duplicate (nav bar already says Settings; it is a removal of a repeated line, owner to confirm).
- Trade-off: smallest diff, fixes the complaint directly, still flat (no grouping). Header loses uppercase: words identical, case differs.

**B — Grouped cards.** Each section is a bordered card.
- Code: `sectionStyles.section` -> `padding: space.lg`, `marginBottom: space.lg`, `borderWidth: 1`, `borderColor: colors.line`, `borderRadius: radius.card`, drop `borderBottom*`; Privacy policy view in `settings.tsx` same style.
- Trade-off: strongest "this belongs together", but no fill token exists, so card = outline on `paper` only (`line` is decoration, exempt from 3:1). Costs 32pt of width at large Dynamic Type; more scrolling. Text tones still all same.

**C — Button weights.** Make buttons look pressable and distinct from notes.
- Code in `section-buttons.tsx`: `styles.textButton` for `Secondary` gets `borderWidth: 1`, `borderColor: colors.edge`, `borderRadius: radius.control`, `paddingHorizontal: space.lg`; `quietLabel` gets `textDecorationLine: "underline"`.
- Trade-off: clearest tap targets, but outlined Secondary now matches Sign out's shape (loses its "heaviest" rank), and does nothing for header/state reading, which is the actual complaint.

## Recommendation
**A**, optionally plus C's underline on `Quiet` (one line). Cheapest, addresses "same tone" at the source (header and state tone), and keeps one design across all sections via `sectionStyles`. B is the fallback if the owner wants grouping; C alone misses the complaint. Hypothesis: owners find section and state in one glance; test by showing build screenshot to the owner.

Accessibility: all text stays `ink`/`moss` on `paper` (existing pairs in `contrast.test.ts`); removing the opacity from the label only raises contrast; no new pairs; targets stay `size.touch`; Lora scales with Dynamic Type. Update `component-names.md` rows only if the page heading is removed.

## Final design

**A** (owner, 2026-12-14). The in-page "Settings / Manage your account." heading is removed (the nav bar says Settings).
- `sectionStyles.label`: `fonts.displayMedium`, `textSize.xl`, ink at full opacity, no uppercase.
- `sectionStyles.status`: `textSize.lg`, weight 600. Used for state lines only: "On — …", "Off — …", "Muted until tomorrow", "Calendar access is off…", "Reminders on — …", "Notifications are off…", "You've allowed this.", "Not allowed — …".
- New `sectionStyles.note`: `textSize.base`, regular, for the paragraphs that explain (calendar before connecting, the reminders offer, What Andy sends). Without this split the long What Andy sends paragraph would have turned bold.
- No underline on `Quiet` (owner picked A alone).

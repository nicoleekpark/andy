import { readFileSync } from "node:fs";

/**
 * The copy deck (`npm run copy-deck`) lists every sentence a person reads. A
 * server sentence kept in a constant and thrown later — `new ConvexError(NAME)`
 * — is one of them; a prompt, a schema description or a log label is not.
 * Read from the committed deck, so a generator change that drops either kind
 * shows up the moment the deck is regenerated.
 */
const deck = readFileSync("docs/copy-deck.md", "utf8");

test("should list server sentences thrown from a constant", () => {
  expect(deck).toContain("| That's too long for Andy to read at once. | server error |");
  expect(deck).toContain("| Edit the text above, or tell Andy what to change. | server error |");
});

test("should not list what only a model or a log reads", () => {
  expect(deck).not.toContain("You help the sender write a message");
  expect(deck).not.toContain("| Write to screenshot | server error |");
});

// The capture screen's measurement panel sits on the true side of
// `{__DEV__ ? (…) : null}`. A release build never shows it, so neither does
// the deck: the legal review read "not started yet" as text shipped to people.
test("should not list text only a development build shows", () => {
  expect(deck).not.toContain("| not started yet |");
  expect(deck).not.toContain("| scoped to: {…} |");
  expect(deck).not.toContain("| lang: {…} |");
  expect(deck).not.toContain("| on-device: {…} |");
});

// The name mark and the launch loop are drawn from SVG path strings. Nobody
// reads "M-4 118 C 24 114, …"; the legal review asked the script to skip them.
test("should not list an SVG path", () => {
  expect(deck).not.toMatch(/^\| M-4 /m);
  // Words that start with M are still sentences.
  expect(deck).toContain("| Message |");
});

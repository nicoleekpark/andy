import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts, radius, size, space, textOpacity, textSize } from "@/constants/theme";

/**
 * The three button weights of a `settings` section, as
 * `docs/design/decisions/calendar-connection.md` names them: a `moss` pill for
 * the one way forward, `moss` text for a reversible choice, quiet `ink` text
 * for the rare way out. Shared by every section so they stay one design.
 */

/** The one way forward: a filled `moss` pill. */
export function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.pill}>
      <Text style={styles.pillLabel}>{label}</Text>
    </Pressable>
  );
}

/** A reversible choice: `moss` text. */
export function Secondary({
  label,
  onPress,
  role = "button",
  testID,
}: {
  label: string;
  onPress: () => void;
  /** `link` when it opens a page outside Andy (the privacy policy). */
  role?: "button" | "link";
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.textButton}
      testID={testID}
    >
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  );
}

/** The rare way out: quiet `ink` text. */
export function Quiet({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.textButton}>
      <Text style={styles.quietLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * A section's frame, header, state line and note — one reading order in every
 * section (`docs/design/decisions/settings-hierarchy.md`, A): the header in
 * Lora (STYLE.md: section headers), the state ("On", "You've allowed this.")
 * as the heaviest text, then the note that explains it at body weight. Before,
 * all three were one ink tone at one size (owner, build 7).
 */
export const sectionStyles = StyleSheet.create({
  section: {
    marginHorizontal: space.xl,
    paddingVertical: space.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: space.sm,
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.displayMedium,
    fontSize: textSize.xl,
  },
  status: { color: colors.ink, fontSize: textSize.lg, fontWeight: "600" },
  note: { color: colors.ink, fontSize: textSize.base },
});

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.moss,
  },
  pillLabel: { color: colors.paper, fontSize: textSize.base },
  textButton: { alignSelf: "flex-start", minHeight: size.touch, justifyContent: "center" },
  secondaryLabel: { color: colors.moss, fontSize: textSize.base },
  quietLabel: { color: colors.ink, fontSize: textSize.base, opacity: textOpacity.quiet },
});

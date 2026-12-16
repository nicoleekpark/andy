import { render, screen } from "@testing-library/react-native";
import { ConfirmProvider } from "../src/components/confirm-dialog";
import { DraftSheet } from "../src/components/draft-sheet";

/**
 * A follow-up draft is Andy's words about a real person, sent under the
 * person's own name. The sheet says it can be wrong, next to the reminder
 * that Andy sends nothing (Terms of Use §7, legal review 2026-12-16).
 */
test("should say the draft can be wrong and needs checking before it is sent", async () => {
  await render(
    <ConfirmProvider>
      <DraftSheet
        draft={{ personName: "Rowan", subject: "Checking in", body: "Hi Rowan" }}
        onClose={jest.fn()}
        onRewrite={jest.fn()}
        rewriting={false}
        error={null}
      />
    </ConfirmProvider>,
  );

  expect(screen.getByTestId("draft-footnote")).toHaveTextContent(
    /^Andy can get things wrong\. Check it before you send\. Nothing is sent by Andy\./,
  );
});

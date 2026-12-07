import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { appearanceOf, SaveOutcome } from "./toolbar-button.ts";

it.each([
  SaveOutcome.Failed({ reason: "Couldn't reach Readwise" }),
  SaveOutcome.Saved(),
  SaveOutcome.Saving(),
])("the $_tag outcome's icon exists at every size it names", (outcome) => {
  for (const path of Object.values(appearanceOf(outcome).path)) {
    expect(existsSync(new URL(`../${path}`, import.meta.url)), path).toBe(true);
  }
});

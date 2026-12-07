import { expect, it } from "vitest";
import { manifestFor } from "./manifest.ts";

it("the Firefox manifest keeps the base action, places it on the toolbar, and carries the version", () => {
  expect(manifestFor("firefox", "1.2.3")).toMatchObject({
    action: {
      default_area: "navbar",
      default_icon: {
        16: "icons/16.png",
        32: "icons/32.png",
        48: "icons/48.png",
        96: "icons/96.png",
        128: "icons/128.png",
      },
      default_title: "Save to Reader Later",
    },
    version: "1.2.3",
  });
});

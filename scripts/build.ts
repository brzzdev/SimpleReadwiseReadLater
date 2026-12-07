import { build } from "esbuild";
import { cp, rm, writeFile } from "node:fs/promises";
import chrome from "../manifest/chrome.json" with { type: "json" };
import firefox from "../manifest/firefox.json" with { type: "json" };
import packageJson from "../package.json" with { type: "json" };
import { type Browser, browsers, manifestFor } from "./manifest.ts";

const esbuildTargets: Record<Browser, string> = {
  chrome: `chrome${chrome.minimum_chrome_version}`,
  firefox: `firefox${firefox.browser_specific_settings.gecko.strict_min_version}`,
};

for (const browser of browsers) {
  const outdir = `dist/${browser}`;
  await rm(outdir, { force: true, recursive: true });
  const { warnings } = await build({
    bundle: true,
    entryPoints: ["src/background.ts", "src/settings.ts"],
    format: "iife",
    outdir,
    target: esbuildTargets[browser],
  });
  if (warnings.length > 0) {
    throw new Error(`esbuild reported ${warnings.length} warning(s) for ${browser}`);
  }
  await cp("icons", `${outdir}/icons`, { recursive: true });
  await cp("src/settings.html", `${outdir}/settings.html`);
  const manifest = manifestFor(browser, packageJson.version);
  await writeFile(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
}

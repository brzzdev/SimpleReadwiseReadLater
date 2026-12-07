import { build } from "esbuild";
import { cp, rm, writeFile } from "node:fs/promises";
import packageJson from "../package.json" with { type: "json" };
import { browsers, manifestFor } from "./manifest.ts";

for (const browser of browsers) {
  const outdir = `dist/${browser}`;
  await rm(outdir, { force: true, recursive: true });
  await build({
    bundle: true,
    entryPoints: ["src/background.ts"],
    format: "iife",
    logLevel: "warning",
    outdir,
    target: ["chrome148", "firefox140"],
  });
  await cp("icons", `${outdir}/icons`, { recursive: true });
  const manifest = manifestFor(browser, packageJson.version);
  await writeFile(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
}

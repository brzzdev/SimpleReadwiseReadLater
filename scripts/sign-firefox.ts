import { execFileSync, spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import packageJson from "../package.json" with { type: "json" };

const artifactsDir = "web-ext-artifacts";
const sourceArchive = `${artifactsDir}/source-${packageJson.version}.zip`;

const run = (command: string, args: readonly string[]) => {
  const { error, status } = spawnSync(command, args, { stdio: "inherit" });
  if (error) {
    throw error;
  }
  if (status !== 0) {
    process.exit(status ?? 1);
  }
};

const changes = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
  encoding: "utf8",
});
if (changes !== "") {
  console.error(`Commit your changes first, so the source archive matches the build:\n${changes}`);
  process.exit(1);
}

run("pnpm", ["install", "--frozen-lockfile"]);
run("pnpm", ["build"]);
await mkdir(artifactsDir, { recursive: true });
run("git", ["archive", `--output=${sourceArchive}`, "HEAD"]);
run("web-ext", [
  "sign",
  `--artifacts-dir=${artifactsDir}`,
  "--channel=unlisted",
  "--source-dir=dist/firefox",
  `--upload-source-code=${sourceArchive}`,
]);

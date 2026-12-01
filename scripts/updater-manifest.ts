/**
 * Write the updater's `latest.json` for bundles the release workflow built.
 *
 * Used by `.github/workflows/release.yml` after every platform's bundles and
 * their `.sig` files are downloaded into one flat directory. The platform keys
 * match `scripts/release.ts`, which writes the same manifest for local releases.
 *
 *   bun scripts/updater-manifest.ts <dir> <X.Y.Z> <owner/repo> [notes.md]
 *
 * `notes.md` is the release body release-please wrote. The app shows the notes as
 * plain text, so headings, links and commit hashes are stripped.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

/** File suffix → the `latest.json` platforms that bundle serves. */
const PLATFORMS: [suffix: string, platforms: string[]][] = [
  // The plugin looks up `<os>-<arch>-<installer>`, then `<os>-<arch>`.
  ["-setup.exe", ["windows-x86_64-nsis", "windows-x86_64"]],
  [".AppImage", ["linux-x86_64-appimage", "linux-x86_64"]],
  [".deb", ["linux-x86_64-deb"]],
  [".rpm", ["linux-x86_64-rpm"]],
]

const [dir, version, repo, notesFile] = process.argv.slice(2)
if (!dir || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !/^[^/]+\/[^/]+$/.test(repo ?? "")) {
  console.error("Usage: bun scripts/updater-manifest.ts <dir> <X.Y.Z> <owner/repo> [notes.md]")
  process.exit(1)
}

/** release-please Markdown → the plain text the update card shows. */
function plainNotes(markdown: string): string {
  return markdown
    .split("\n")
    .filter((line) => !/^##?\s/.test(line)) // the "## [3.1.0](compare-url) (date)" title
    .map((line) =>
      line
        .replace(/^###\s+(.*)$/, "$1:")
        .replace(/^\*\s+/, "- ")
        .replace(/\s*\(\[[0-9a-f]{7,}\]\([^)]*\)\)/g, "") // " ([abc1234](commit-url))"
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1"),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const notes = notesFile ? plainNotes(readFileSync(notesFile, "utf8")) : ""
const files = readdirSync(dir)
const platforms: Record<string, { signature: string; url: string }> = {}
for (const [suffix, keys] of PLATFORMS) {
  const name = files.find((file) => file.includes(version) && file.endsWith(suffix))
  if (!name || !files.includes(`${name}.sig`)) {
    console.error(`No ${version} *${suffix} with a .sig next to it in ${dir}.`)
    process.exit(1)
  }
  const entry = {
    signature: readFileSync(join(dir, `${name}.sig`), "utf8").trim(),
    url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
  }
  for (const key of keys) platforms[key] = entry
}

const manifest = {
  version,
  ...(notes ? { notes } : {}),
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms,
}
writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`Wrote ${join(dir, "latest.json")} for ${Object.keys(platforms).join(", ")}`)

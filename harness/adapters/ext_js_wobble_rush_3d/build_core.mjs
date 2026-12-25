import { execFileSync } from "node:child_process"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const upstream = join(here, "..", "code-yeongyu__wobble-rush-3d")
const esbuildBin = join(upstream, "node_modules", ".bin", "esbuild")
const entry = join(here, "core", "entry.ts")
const outfile = join(here, "core", "wobble_rush_3d.mjs")

execFileSync(esbuildBin, [
  entry,
  "--bundle",
  "--format=esm",
  "--platform=node",
  "--target=node22",
  `--outfile=${outfile}`,
], { stdio: "inherit" })

console.log(`Built ${outfile}`)

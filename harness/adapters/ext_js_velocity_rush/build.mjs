import { createRequire } from "node:module"
import { resolve } from "node:path"
const ROOT = "/tmp/open-tas-ext-batch34/hunghdvn__car-racing"
const require = createRequire(resolve(ROOT, "package.json"))
const { build } = require("esbuild")
await build({
  entryPoints: ["/tmp/open-tas-ext-batch34/ext_js_velocity_rush/adapter.ts"],
  bundle: true,
  outfile: "/tmp/open-tas-ext-batch34/ext_js_velocity_rush/adapter.mjs",
  format: "esm",
  platform: "node",
  target: "node20",
  define: { __VR_HARNESS__: "false" },
  absWorkingDir: ROOT,
  nodePaths: [resolve(ROOT, "node_modules")],
  logLevel: "warning",
})
console.log("Built adapter.mjs")

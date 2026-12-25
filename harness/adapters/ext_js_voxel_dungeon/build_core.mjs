import path from "node:path";
import fs from "node:fs";

const repoDir = "/dev/shm/voxel_dungeon_work/repo";
const outDir = "/dev/shm/voxel_dungeon_work/out";
const stubsDir = "/dev/shm/voxel_dungeon_work/stubs";
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(stubsDir, { recursive: true });

const threeEntry = path.join(repoDir, "node_modules/three/build/three.module.js");

const { rolldown } = await import(path.join(repoDir, "node_modules/rolldown/dist/index.mjs"));

const stubPlugin = {
  name: "headless-stubs",
  resolveId(source, importer) {
    if (source === "three") return threeEntry;
    if (!importer) return null;
    if (source.endsWith("/render/DungeonMesh") || source === "../render/DungeonMesh") return path.join(stubsDir, "DungeonMesh.ts");
    if (source.endsWith("/render/Effects") || source === "../render/Effects") return path.join(stubsDir, "Effects.ts");
    if (source.endsWith("/render/PlayerView") || source === "../render/PlayerView") return path.join(stubsDir, "PlayerView.ts");
    if (source.endsWith("/render/Torches") || source === "../render/Torches") return path.join(stubsDir, "Torches.ts");
    if (source.endsWith("/audio/Audio") || source === "../audio/Audio") return path.join(stubsDir, "Audio.ts");
    return null;
  }
};

const bundle = await rolldown({
  input: path.join(stubsDir, "entry.ts"),
  plugins: [stubPlugin],
});

await bundle.write({
  file: path.join(outDir, "voxel_dungeon_core.mjs"),
  format: "esm",
  minify: true,
});
await bundle.close();

const stat = fs.statSync(path.join(outDir, "voxel_dungeon_core.mjs"));
console.log("Built voxel_dungeon_core.mjs:", (stat.size / 1024).toFixed(1), "KB");

import { existsSync, readFileSync, statSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const STUB_AUDIO = `
export function resumeAudio() {}
export function bindAudioUnlock() {}
export function playShoot() {}
export function playEnemyShoot() {}
export function playHit() {}
export function playExplosion() {}
export function playBigExplosion() {}
export function playPowerUp() {}
export function playHeal() {}
export function playCombo() {}
export function playGraze() {}
export function playMenuSelect() {}
export function playGameOver() {}
`;

const STUB_HIGHSCORES = `
export function getHighScores() { return []; }
export function saveHighScore() {}
`;

const STUB_RENDER = new Proxy({}, {
  get: () => "export function noop() {}\n",
});

function isRenderPath(p) {
  return p.includes("/game/render/");
}

function makeRenderStub(p) {
  if (p.endsWith("/menu.ts")) return "export function drawMenu() {}";
  if (p.endsWith("/hud.ts")) return "export function drawHUD() {}";
  if (p.endsWith("/gameover.ts")) return "export function drawGameOver() {}";
  if (p.endsWith("/achievement-toast.ts")) return "export function drawAchievementToast() {}";
  if (p.endsWith("/world.ts")) return "export function drawLaserBeam() {} export function drawPlayer() {} export function drawBullet() {} export function drawPowerUp() {}";
  if (p.endsWith("/enemies.ts")) return "export function drawEnemy() {}";
  if (p.endsWith("/overlays.ts")) return "export function drawParticles() {} export function drawFlashOverlay() {} export function drawDangerVignette() {} export function drawGrazeIndicator() {} export function drawComboBanner() {} export function drawWaveAnnounce() {} export function drawPausedOverlay() {} export function drawSlowMotionOverlay() {}";
  return "";
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && context.parentURL && context.parentURL.startsWith("file:")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const base = path.resolve(parentDir, specifier);
    const candidates = [
      base + ".ts",
      base + "/index.ts",
      base,
    ];
    for (const c of candidates) {
      if (existsSync(c) && statSync(c).isFile()) {
        return { url: pathToFileURL(c).href, shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".ts")) {
    const filePath = fileURLToPath(url);
    if (filePath.endsWith("/src/game/audio.ts")) {
      return { format: "module", source: STUB_AUDIO, shortCircuit: true };
    }
    if (filePath.endsWith("/src/game/storage/highscores.ts")) {
      return { format: "module", source: STUB_HIGHSCORES, shortCircuit: true };
    }
    if (isRenderPath(filePath)) {
      return { format: "module", source: makeRenderStub(filePath), shortCircuit: true };
    }
    const raw = readFileSync(filePath, "utf8");
    const stripped = stripTypeScriptTypes(raw, { mode: "strip" });
    return { format: "module", source: stripped, shortCircuit: true };
  }
  return nextLoad(url, context);
}

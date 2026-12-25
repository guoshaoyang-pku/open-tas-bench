import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const UPSTREAM_REPO = "https://github.com/johnmorrisdotca/kazu";
export const UPSTREAM_COMMIT = "e0127ded214cc68ff2ff3e4f541ab474a3161ec1";
export const UPSTREAM_VERSION = "2.4.2";
export const UPSTREAM_LICENSE = "MIT";

export function sha256Hex(value) {
  return "sha256:" + crypto.createHash("sha256").update(value).digest("hex");
}

export async function loadKazuModules(kazuSrcDir) {
  const base = path.resolve(kazuSrcDir);
  const akari = await import(pathToFileURL(path.join(base, "akari-entry.ts")).href);
  const loop = await import(pathToFileURL(path.join(base, "loop-entry.ts")).href);
  const kakuro = await import(pathToFileURL(path.join(base, "cross-sums-entry.ts")).href);
  const akariLogic = await import(pathToFileURL(path.join(base, "akari-logic.ts")).href);
  const loopLogic = await import(pathToFileURL(path.join(base, "loop-logic.ts")).href);
  const kakuroLogic = await import(pathToFileURL(path.join(base, "cross-sums-logic.ts")).href);
  const csp = await import(pathToFileURL(path.join(base, "csp.ts")).href);
  return { akari, loop, kakuro, akariLogic, loopLogic, kakuroLogic, csp };
}

export function replayPuzzle(mods, puzzle, actions) {
  if (puzzle.game === "akari") {
    let game = mods.akari.newAkari(puzzle.board);
    for (const act of actions) {
      if (!act.startsWith("B:")) throw new Error(`Invalid Akari action: ${act}`);
      const cell = Number(act.slice(2));
      game = mods.akari.toggleAkari(game, cell);
    }
    const check = mods.akari.checkAkari(game.board, game.bulbs);
    const solved = mods.akari.akariFinished(game);
    const stateObj = {
      game: "akari",
      width: game.board.width,
      height: game.board.height,
      bulbs: [...game.bulbs].sort((a, b) => a - b),
      ok: check.ok,
      solved,
    };
    const errors = (check.unlit?.length ?? 0) + (check.clashes?.length ?? 0) + (check.wrongClues?.length ?? 0);
    return {
      solved,
      errors,
      stateObj,
      stateSha256: sha256Hex(JSON.stringify(stateObj)),
      actionsSha256: sha256Hex(JSON.stringify(actions)),
    };
  }

  if (puzzle.game === "slitherlink") {
    let game = mods.loop.newLoop(puzzle.board);
    for (const act of actions) {
      if (!act.startsWith("E:")) throw new Error(`Invalid Slitherlink action: ${act}`);
      const edge = Number(act.slice(2));
      game = mods.loop.toggleLoop(game, edge);
    }
    const check = mods.loop.checkLoop(game.board, game.edges);
    const solved = mods.loop.loopFinished(game);
    const stateObj = {
      game: "slitherlink",
      width: game.board.width,
      height: game.board.height,
      edges: [...game.edges].sort((a, b) => a - b),
      ok: check.ok,
      solved,
    };
    const errors = check.ok ? 0 : (check.issues?.length ?? 1);
    return {
      solved,
      errors,
      stateObj,
      stateSha256: sha256Hex(JSON.stringify(stateObj)),
      actionsSha256: sha256Hex(JSON.stringify(actions)),
    };
  }

  if (puzzle.game === "kakuro") {
    let game = mods.kakuro.newCrossSums(puzzle.board);
    for (const act of actions) {
      if (!act.startsWith("D:")) throw new Error(`Invalid Kakuro action: ${act}`);
      const parts = act.split(":");
      const cell = Number(parts[1]);
      const digit = Number(parts[2]);
      game = mods.kakuro.enterCrossSums(game, cell, digit, false);
    }
    const check = mods.kakuro.checkCrossSums(game.board, game.values);
    const solved = Boolean(check.ok);
    const stateObj = {
      game: "kakuro",
      width: game.board.width,
      height: game.board.height,
      values: [...game.values],
      ok: check.ok,
      solved,
    };
    const errors = check.ok ? 0 : (check.issues?.length ?? 1);
    return {
      solved,
      errors,
      stateObj,
      stateSha256: sha256Hex(JSON.stringify(stateObj)),
      actionsSha256: sha256Hex(JSON.stringify(actions)),
    };
  }

  throw new Error(`Unsupported game: ${puzzle.game}`);
}

export function computeDeterminismHash(levelId, rngSeed, actions, stateSha256) {
  return sha256Hex(JSON.stringify({ level_id: levelId, rng_seed: rngSeed, actions, state_sha256: stateSha256 }));
}

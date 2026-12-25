export function solveBaselineLocalProp(mods, puzzle) {
  const t0 = performance.now();
  if (puzzle.game === "akari") {
    const { csp, whites } = mods.akariLogic.akariModel(puzzle.board);
    const start = mods.csp.openSlots(csp);
    const res = mods.csp.logicCsp(csp, start, 0);
    const bulbs = [];
    for (let i = 0; i < whites.length; i += 1) {
      if (mods.csp.decidedSlot(csp, res.alive, i) === 2 * i + 1) bulbs.push(whites[i]);
    }
    bulbs.sort((a, b) => a - b);
    const actions = bulbs.map((c) => `B:${c}`);
    return {
      agentId: "baseline_local_prop_v1",
      actions,
      solverNodes: res.probes ?? 0,
      propSolved: Boolean(res.solved),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  if (puzzle.game === "slitherlink") {
    const { csp } = mods.loopLogic.loopModel(puzzle.board);
    const start = mods.csp.openSlots(csp);
    const res = mods.csp.logicCsp(csp, start, 0);
    const edgeCount = mods.loop.loopEdgeCount(puzzle.board);
    const edges = [];
    for (let e = 0; e < edgeCount; e += 1) {
      if (mods.csp.decidedSlot(csp, res.alive, e) === 2 * e + 1) edges.push(e);
    }
    edges.sort((a, b) => a - b);
    const actions = edges.map((e) => `E:${e}`);
    return {
      agentId: "baseline_local_prop_v1",
      actions,
      solverNodes: res.probes ?? 0,
      propSolved: Boolean(res.solved),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  if (puzzle.game === "kakuro") {
    const { csp, whites } = mods.kakuroLogic.crossSumsModel(puzzle.board, 0);
    const start = mods.csp.openSlots(csp);
    const res = mods.csp.logicCsp(csp, start, 0);
    const pairs = [];
    for (let i = 0; i < whites.length; i += 1) {
      const slot = mods.csp.decidedSlot(csp, res.alive, i);
      if (slot >= 0) pairs.push([whites[i], slot - 9 * i + 1]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    const actions = pairs.map(([cell, digit]) => `D:${cell}:${digit}`);
    return {
      agentId: "baseline_local_prop_v1",
      actions,
      solverNodes: res.probes ?? 0,
      propSolved: Boolean(res.solved),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  throw new Error(`Unsupported game: ${puzzle.game}`);
}

export function solveTasExactCspBt(mods, puzzle) {
  const t0 = performance.now();
  if (puzzle.game === "akari") {
    const res = mods.akari.solveAkari(puzzle.board, { limit: 2 });
    const bulbs = res.solution ? [...res.solution].sort((a, b) => a - b) : [];
    const actions = bulbs.map((c) => `B:${c}`);
    return {
      agentId: "tas_exact_csp_bt_v1",
      actions,
      solverNodes: res.nodes ?? 0,
      uniqueComplete: Boolean(res.complete && res.count === 1),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  if (puzzle.game === "slitherlink") {
    const res = mods.loop.solveLoop(puzzle.board, { limit: 2 });
    const edges = res.solution ? [...res.solution].sort((a, b) => a - b) : [];
    const actions = edges.map((e) => `E:${e}`);
    return {
      agentId: "tas_exact_csp_bt_v1",
      actions,
      solverNodes: res.nodes ?? 0,
      uniqueComplete: Boolean(res.complete && res.count === 1),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  if (puzzle.game === "kakuro") {
    const res = mods.kakuro.solveCrossSums(puzzle.board, undefined, { limit: 2 });
    const actions = [];
    if (res.solution) {
      for (let cell = 0; cell < res.solution.length; cell += 1) {
        const digit = res.solution[cell];
        if (digit > 0) actions.push(`D:${cell}:${digit}`);
      }
    }
    return {
      agentId: "tas_exact_csp_bt_v1",
      actions,
      solverNodes: res.nodes ?? 0,
      uniqueComplete: Boolean(res.complete && res.count === 1),
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(6)),
    };
  }

  throw new Error(`Unsupported game: ${puzzle.game}`);
}

import { findSolutions } from "./solver.mjs";

/**
 * Pure-JS shim matching the `bridges-solver` API required by
 * `tonivrbic/bridges-generator` (solver(puzzle, limit, checkMultiple)).
 */
export function solver(puzzle, limit = 2) {
  const res = findSolutions(puzzle, limit, 5000);
  if (res.aborted) {
    return { solved: false, solution: null, multipleSolutions: false };
  }
  return {
    solved: res.solved,
    solution: res.solutionGrid,
    multipleSolutions: res.multipleSolutions,
  };
}

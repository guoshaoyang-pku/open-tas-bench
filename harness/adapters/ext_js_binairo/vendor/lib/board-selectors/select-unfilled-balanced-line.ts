import type { Board } from '../board/index.ts';

export function selectUnfilledBalancedLine(target: Board) {
  for (const board of target.toDoubleRotation()) {
    for (const line of board) {
      if (!line.isFilled) {
        const length = Math.max(line.lengthOf('R'), line.lengthOf('B'));

        if (length === line.length / 2) {
          return { line, orientation: board.orientation };
        }
      }
    }
  }

  return;
}

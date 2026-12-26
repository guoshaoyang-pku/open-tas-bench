import { Board, BoardCell } from '../board/index.ts';
import {
  selectFilledImbalancedLine,
  selectLineThatIsEqualToOthers,
  selectThreeOrMoreIdenticalSequentialCells,
} from '../board-selectors/index.ts';
import { MatrixSelection } from '../matrix/index.ts';
import { expectToBeDefined } from '../../shared/expect.ts';
import { type Random, shuffle } from '../../shared/random.ts';

import { generateBoardLines } from './generate-board-lines.ts';

export function generateBoard(size: number, progress: number, random: Random) {
  const lines = generateBoardLines(size);
  const combinations = shuffle(lines, random);

  let attempt = 0;
  let board = Board.blank(size);
  let index = 0;

  do {
    const combination = expectToBeDefined(combinations.shift());
    const target = board.replace(index, () => combination);

    attempt++;

    if (isValidBoard(target)) {
      board = target;
      index++;
      attempt = 0;
    } else {
      combinations.push(combination);

      if (attempt >= combinations.length) {
        for (const line of board) {
          if (lines.includes(line)) {
            combinations.push(line);
          }
        }

        board = Board.blank(size);
        index = 0;
        attempt = 0;
      }
    }
  } while (index < size);

  do {
    const x = random.next(0, size - 1);
    const y = random.next(0, size - 1);

    if (expectToBeDefined(expectToBeDefined(board.at(y)).at(x)).isEmpty) {
      continue;
    }

    board = board.replaceBy(new MatrixSelection([{ x, y }]), () => BoardCell.create('E'));
  } while (board.progress > progress);

  return board;
}

function isValidBoard(target: Board) {
  if (selectFilledImbalancedLine(target) !== undefined) {
    return false;
  }

  if (selectLineThatIsEqualToOthers(target) !== undefined) {
    return false;
  }

  if (selectThreeOrMoreIdenticalSequentialCells(target) !== undefined) {
    return false;
  }

  return true;
}

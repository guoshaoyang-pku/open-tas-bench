import type { Board } from '../board/index.ts';
import type { Random } from '../../shared/random.ts';

import { analyzeBoardByKind } from './analyze-board-by-kind.ts';

export function analyzeBoard(target: Board, random: Random) {
  return analyzeBoardByKind('correction', target, random) ?? analyzeBoardByKind('suggestion', target, random);
}

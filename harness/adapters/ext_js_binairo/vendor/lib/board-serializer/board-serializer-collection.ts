import type { Board } from '../board/board.ts';

import { unreachable } from '../../shared/assert.ts';
import { expectToBeDefined } from '../../shared/expect.ts';

import { type BoardSerializer, BoardSerializerDeserializeError } from './board-serializer.ts';
import { BoardSerializerV1 } from './board-serializer-v1.ts';
import { BoardSerializerV2 } from './board-serializer-v2.ts';

const BOARD_SERIALIZERS: readonly BoardSerializer[] = [new BoardSerializerV2(), new BoardSerializerV1()];

export function deserializeBoard(data: string): Board {
  for (const serializer of BOARD_SERIALIZERS) {
    try {
      return serializer.deserialize(data);
    } catch (error) {
      if (error instanceof BoardSerializerDeserializeError) {
        continue;
      }

      throw error;
    }
  }

  unreachable();
}

export function serializeBoard(board: Board) {
  return expectToBeDefined(BOARD_SERIALIZERS.at(0)).serialize(board);
}

import type { MatrixSelection } from '../matrix/index.ts';

import { unreachable } from '../../shared/assert.ts';
import { expectToBeDefined } from '../../shared/expect.ts';

import {
  type MatrixSelectionSerializer,
  MatrixSelectionSerializerDeserializeError,
} from './matrix-selection-serializer.ts';
import { MatrixSelectionSerializerV1 } from './matrix-selection-serializer-v1.ts';
import { MatrixSelectionSerializerV2 } from './matrix-selection-serializer-v2.ts';

const MATRIX_SELECTION_SERIALIZERS: readonly MatrixSelectionSerializer[] = [
  new MatrixSelectionSerializerV2(),
  new MatrixSelectionSerializerV1(),
];

export function deserializeMatrixSelection(data: string): MatrixSelection {
  for (const serializer of MATRIX_SELECTION_SERIALIZERS) {
    try {
      return serializer.deserialize(data);
    } catch (error) {
      if (error instanceof MatrixSelectionSerializerDeserializeError) {
        continue;
      }

      throw error;
    }
  }

  unreachable();
}

export function serializeMatrixSelection(selection: MatrixSelection) {
  return expectToBeDefined(MATRIX_SELECTION_SERIALIZERS.at(0)).serialize(selection);
}

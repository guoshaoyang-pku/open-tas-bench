import { WORLD_HEIGHT, WORLD_WIDTH } from '../../constants/dimensions.ts';
import type { LevelDefinition, LevelObject } from '../types.ts';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const inBounds = (x: number, y: number, margin = 0): boolean =>
  x >= margin && x <= WORLD_WIDTH - margin && y >= margin && y <= WORLD_HEIGHT - margin;

const validateObject = (obj: LevelObject, errors: string[], allObjects: LevelObject[]) => {
  switch (obj.type) {
    case 'wall':
    case 'spike':
    case 'lockedDoor':
    case 'gravityZone':
    case 'disappearingPlatform':
    case 'movingObstacle': {
      if (obj.width <= 0 || obj.height <= 0) {
        errors.push(`${obj.type} "${obj.id}" has non-positive dimensions`);
      }
      if ('from' in obj && 'to' in obj && obj.speed <= 0) {
        errors.push(`movingObstacle "${obj.id}" must have speed > 0`);
      }
      break;
    }
    case 'switch': {
      const doorExists = allObjects.some((o) => o.type === 'lockedDoor' && o.id === obj.targetDoorId);
      if (!doorExists) errors.push(`switch "${obj.id}" targets missing door "${obj.targetDoorId}"`);
      break;
    }
    case 'teleporter': {
      const partners = allObjects.filter(
        (o) => o.type === 'teleporter' && o.id !== obj.id && o.pairId === obj.pairId
      );
      if (partners.length !== 1) {
        errors.push(`teleporter "${obj.id}" must have exactly one pair with id "${obj.pairId}"`);
      }
      break;
    }
    case 'laser': {
      if (obj.onDurationMs <= 0 || obj.offDurationMs < 0) {
        errors.push(`laser "${obj.id}" has invalid on/off durations`);
      }
      break;
    }
    case 'fakePortal':
      break;
  }
};

export const validateLevel = (level: LevelDefinition): ValidationResult => {
  const errors: string[] = [];

  if (!Number.isInteger(level.id) || level.id <= 0) errors.push('id must be a positive integer');
  if (level.parMoves < 1) errors.push('parMoves must be >= 1');
  if (!inBounds(level.ball.x, level.ball.y, 30)) errors.push('ball start is outside world bounds');
  if (!inBounds(level.portal.x, level.portal.y, 30)) errors.push('portal is outside world bounds');

  const ids = new Set<string>();
  for (const obj of level.objects) {
    if (ids.has(obj.id)) errors.push(`duplicate object id "${obj.id}"`);
    ids.add(obj.id);
    validateObject(obj, errors, level.objects);
  }

  return { valid: errors.length === 0, errors };
};

export const validateLevels = (levels: LevelDefinition[]): void => {
  if (!__DEV__) return;
  for (const level of levels) {
    const result = validateLevel(level);
    if (!result.valid) {
      console.warn(`[levelValidator] Level ${level.id} is invalid:`, result.errors);
    }
  }
};

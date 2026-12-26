import { State, applyAct, checkReachability, isGameOver } from './upstream/src/quoridor_core.ts';

function pos(y, x) {
  return y * 17 + x;
}

function addWall(state, y, x, owner) {
  const dir = (y % 2 === 0) ? 17 : 1;
  let now = y * 17 + x;
  for (let i = 0; i < 3; i++) {
    if (now < 0 || now >= 289 || state.field[now] >= 0) {
      throw new Error(`Invalid/overlapping wall at (${y},${x}) step ${i}`);
    }
    state.field[now] = 9;
    now += dir;
  }
  state.walls[owner] -= 1;
}

export const SCENARIOS = [
  {
    level_id: 'opening_p0_standard',
    seed: 101,
    phase: 'opening',
    difficulty: 'medium',
    agent_side: 0,
    max_plies: 120,
    description: 'Standard 9x9 opening position; agent plays Black (P0) moving first with 10 walls each.',
    build() {
      return new State(0);
    },
  },
  {
    level_id: 'opening_p1_mirror',
    seed: 102,
    phase: 'opening',
    difficulty: 'medium',
    agent_side: 1,
    max_plies: 120,
    description: 'Standard 9x9 opening mirror; agent plays White (P1) moving first from top row with 10 walls each.',
    build() {
      return new State(1);
    },
  },
  {
    level_id: 'midgame_center_duel',
    seed: 201,
    phase: 'midgame',
    difficulty: 'medium',
    agent_side: 0,
    max_plies: 110,
    description: 'Pawns clash near the center behind two staggered horizontal walls; 7 walls each, Black (P0) to move.',
    build() {
      const s = new State(0);
      s.poses = [pos(10, 8), pos(6, 8)];
      s.walls = [9, 9];
      addWall(s, 7, 6, 0);
      addWall(s, 9, 8, 1);
      addWall(s, 5, 10, 0);
      addWall(s, 11, 4, 1);
      return s;
    },
  },
  {
    level_id: 'midgame_corridor_maze',
    seed: 202,
    phase: 'midgame',
    difficulty: 'hard',
    agent_side: 0,
    max_plies: 120,
    description: 'Staggered horizontal wall maze forcing deep flanking detours; 5 walls each, Black (P0) to move.',
    build() {
      const s = new State(0);
      s.poses = [pos(12, 8), pos(4, 8)];
      s.walls = [8, 8];
      addWall(s, 5, 6, 0);
      addWall(s, 5, 10, 0);
      addWall(s, 7, 2, 0);
      addWall(s, 11, 6, 1);
      addWall(s, 11, 10, 1);
      addWall(s, 9, 12, 1);
      return s;
    },
  },
  {
    level_id: 'midgame_trapped_flank',
    seed: 203,
    phase: 'midgame',
    difficulty: 'hard',
    agent_side: 0,
    max_plies: 110,
    description: 'White pressured on the east flank by vertical/horizontal walls while Black pivots west; 4 walls each.',
    build() {
      const s = new State(0);
      s.poses = [pos(10, 4), pos(6, 12)];
      s.walls = [6, 6];
      addWall(s, 8, 11, 0);
      addWall(s, 7, 12, 0);
      addWall(s, 9, 2, 1);
      addWall(s, 11, 5, 1);
      return s;
    },
  },
  {
    level_id: 'midgame_wall_pressure_p1',
    seed: 204,
    phase: 'midgame',
    difficulty: 'hard',
    agent_side: 1,
    max_plies: 110,
    description: 'Agent plays White (P1) slightly behind in pawn distance but holding a 6-vs-2 wall advantage.',
    build() {
      const s = new State(1);
      s.poses = [pos(6, 8), pos(4, 6)];
      s.walls = [3, 7];
      addWall(s, 9, 6, 1);
      addWall(s, 5, 8, 0);
      return s;
    },
  },
  {
    level_id: 'endgame_race_narrow',
    seed: 301,
    phase: 'endgame',
    difficulty: 'easy',
    agent_side: 0,
    max_plies: 60,
    description: 'Zero walls remaining on both sides; pure shortest-path race across staggered endgame barriers.',
    build() {
      const s = new State(0);
      s.poses = [pos(8, 8), pos(10, 8)];
      s.walls = [2, 2];
      addWall(s, 3, 6, 0);
      addWall(s, 3, 10, 0);
      addWall(s, 13, 6, 1);
      addWall(s, 13, 10, 1);
      return s;
    },
  },
  {
    level_id: 'endgame_wall_finish',
    seed: 302,
    phase: 'endgame',
    difficulty: 'hard',
    agent_side: 0,
    max_plies: 80,
    description: 'Close endgame finish where Black (P0) trails by distance but holds 2 blocking walls against White (1 wall).',
    build() {
      const s = new State(0);
      s.poses = [pos(6, 4), pos(12, 8)];
      s.walls = [3, 2];
      addWall(s, 5, 2, 1);
      addWall(s, 13, 8, 0);
      return s;
    },
  },
];

export function validateScenarios() {
  for (const sc of SCENARIOS) {
    const s = sc.build();
    if (!checkReachability(s)) {
      throw new Error(`Scenario ${sc.level_id} fails reachability!`);
    }
    if (isGameOver(s) !== -1) {
      throw new Error(`Scenario ${sc.level_id} starts already game over!`);
    }
    if (s.walls[0] < 0 || s.walls[1] < 0) {
      throw new Error(`Scenario ${sc.level_id} has negative wall count!`);
    }
    if (s.turn !== sc.agent_side) {
      throw new Error(`Scenario ${sc.level_id} turn (${s.turn}) != agent_side (${sc.agent_side})`);
    }
  }
  return true;
}

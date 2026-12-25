import {
  shooterCore,
  createShooterGame,
  SHP_LEFT,
  SHP_RIGHT,
  SHP_UP,
  SHP_DOWN,
  SHP_FIRE,
  SHOOTER_MAX_TICKS,
} from "../adapter.mjs";

const cfg = shooterCore.config;
const DT = 1 / 60;

export function solveShooterBaseline(seed, maxTicks = SHOOTER_MAX_TICKS) {
  const actions = [];
  let dir = 1;
  let x = cfg.GAME_WIDTH / 2;
  for (let i = 0; i < maxTicks; i++) {
    x += dir * cfg.PLAYER_SPEED * DT;
    if (x > cfg.GAME_WIDTH - 40) dir = -1;
    else if (x < 40) dir = 1;
    actions.push(SHP_FIRE | (dir > 0 ? SHP_RIGHT : SHP_LEFT));
  }
  return actions;
}

export function solveShooterTAS(seed, maxTicks = SHOOTER_MAX_TICKS) {
  const game = createShooterGame(seed);
  const actions = [];

  const dirs = [
    { mask: 0, dx: 0, dy: 0 },
    { mask: SHP_LEFT, dx: -1, dy: 0 },
    { mask: SHP_RIGHT, dx: 1, dy: 0 },
    { mask: SHP_UP, dx: 0, dy: -1 },
    { mask: SHP_DOWN, dx: 0, dy: 1 },
    { mask: SHP_LEFT | SHP_UP, dx: -0.7071, dy: -0.7071 },
    { mask: SHP_RIGHT | SHP_UP, dx: 0.7071, dy: -0.7071 },
    { mask: SHP_LEFT | SHP_DOWN, dx: -0.7071, dy: 0.7071 },
    { mask: SHP_RIGHT | SHP_DOWN, dx: 0.7071, dy: 0.7071 },
  ];

  for (let i = 0; i < maxTicks; i++) {
    if (game.currentScene instanceof shooterCore.GameOverScene) break;
    const scene = game.currentScene;
    const player = scene.findByType(shooterCore.Player);
    let mask = SHP_FIRE;

    if (player) {
      const px = player.position.x;
      const py = player.position.y;
      const bullets = scene.findAllByType(shooterCore.EnemyBullet);
      const powerUps = scene.findAllByType(shooterCore.PowerUp);
      const enemies = scene.findAll("enemy");

      // Pick best firing target: prioritize boss/bomber/lowest enemy in front of player
      let target = null;
      let bestTargetScore = -Infinity;
      for (const e of enemies) {
        if (e.position.y < -40 || e.position.y > py - 10) continue;
        const val =
          (e.hasTag("boss") ? 400 : 0) +
          (e.points || 10) * 3.0 +
          e.position.y * 0.4 -
          Math.abs(e.position.x - px) * 0.45;
        if (val > bestTargetScore) {
          bestTargetScore = val;
          target = e;
        }
      }

      const desiredY = cfg.GAME_HEIGHT - 100;
      let bestScore = -Infinity;
      let bestMask = SHP_FIRE;

      for (const d of dirs) {
        const nx = px + d.dx * cfg.PLAYER_SPEED * DT * 5;
        const ny = py + d.dy * cfg.PLAYER_SPEED * DT * 5;
        if (nx < 22 || nx > cfg.GAME_WIDTH - 22 || ny < 260 || ny > cfg.GAME_HEIGHT - 28) continue;

        let score = 0;

        // Threat repulsion from enemy bullets (ignore bullets already below player)
        if (!player.shieldActive) {
          for (const b of bullets) {
            if (b.position.y > py + 18) continue;
            const bvx = b.velocity ? b.velocity.x : 0;
            const bvy = b.velocity ? b.velocity.y : cfg.ENEMY_BULLET_SPEED;
            for (const t of [0.04, 0.1, 0.18, 0.28]) {
              const bx = b.position.x + bvx * t;
              const by = b.position.y + bvy * t;
              const tx = px + d.dx * cfg.PLAYER_SPEED * t;
              const ty = py + d.dy * cfg.PLAYER_SPEED * t;
              const dist = Math.hypot(tx - bx, ty - by);
              if (dist < 24) score -= 80000 / (dist + 1.5);
              else if (dist < 38) score -= 2200 / (dist + 3);
            }
          }

          // Threat repulsion from enemy bodies
          for (const e of enemies) {
            const dist = Math.hypot(nx - e.position.x, ny - e.position.y);
            const safeR = e.hasTag("boss") ? 90 : 48;
            if (dist < safeR) score -= 18000 / (dist + 2);
            else if (dist < safeR + 28) score -= 350 / (dist + 4);
          }
        }

        // Strong aim alignment directly beneath target enemy
        if (target) {
          const dx = Math.abs(nx - target.position.x);
          score -= dx * 4.5;
          // Slight preference to close vertical distance safely when shooting boss/high enemies
          if (target.hasTag("boss")) {
            score -= Math.abs(ny - (cfg.GAME_HEIGHT - 130)) * 0.6;
          } else {
            score -= Math.abs(ny - desiredY) * 0.5;
          }
        } else {
          score -= Math.abs(nx - cfg.GAME_WIDTH / 2) * 0.5;
          score -= Math.abs(ny - desiredY) * 0.5;
        }

        // Strong pull toward safe power-ups (rapid/spread/shield dramatically accelerate score)
        for (const pu of powerUps) {
          if (pu.position.y > py + 24) continue;
          const dist = Math.hypot(nx - pu.position.x, ny - pu.position.y);
          score += 550 / (dist + 12);
        }

        if (score > bestScore) {
          bestScore = score;
          bestMask = SHP_FIRE | d.mask;
        }
      }
      mask = bestMask;
    }

    game.input.inject("left", Boolean(mask & SHP_LEFT));
    game.input.inject("right", Boolean(mask & SHP_RIGHT));
    game.input.inject("up", Boolean(mask & SHP_UP));
    game.input.inject("down", Boolean(mask & SHP_DOWN));
    game.input.inject("fire", Boolean(mask & SHP_FIRE));
    actions.push(mask);
    game.step();
  }
  return actions;
}

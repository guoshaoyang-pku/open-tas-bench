// Headless deterministic runner for bridge-mind/claude-opus-5.5-zombies-game (MIT, 9805c3ef6297).
// Wraps Math.random (Mulberry32) and performance.now (virtual 1/60s clock) without altering game physics.

function installCanvasStub(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.document !== 'undefined') return;
  const noop = () => {};
  const grad = { addColorStop: noop };
  const makeCtx = (w: number, h: number) => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowColor: '#000',
    shadowBlur: 0,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (s: string) => ({ width: (s ? s.length : 0) * 8 }),
    drawImage: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    getImageData: (_x: number, _y: number, iw = w, ih = h) => ({
      data: new Uint8ClampedArray(Math.max(1, iw * ih * 4)),
      width: iw,
      height: ih,
    }),
    putImageData: noop,
    createImageData: (iw = w, ih = h) => ({
      data: new Uint8ClampedArray(Math.max(1, iw * ih * 4)),
      width: iw,
      height: ih,
    }),
    setLineDash: noop,
  });
  const makeCanvas = () => {
    const c = {
      width: 256,
      height: 256,
      style: {},
      getContext: () => makeCtx(c.width, c.height),
      addEventListener: noop,
      removeEventListener: noop,
      toDataURL: () => '',
    };
    return c;
  };
  g.document = {
    createElement: (tag: string) => (tag.toLowerCase() === 'canvas' ? makeCanvas() : { style: {}, addEventListener: noop, removeEventListener: noop }),
    addEventListener: noop,
    removeEventListener: noop,
    pointerLockElement: null,
    hidden: false,
    getElementById: () => ({ style: {} }),
  };
  if (typeof g.ImageData === 'undefined') {
    g.ImageData = class ImageData { data: Uint8ClampedArray; width: number; height: number; constructor(a: Uint8ClampedArray | number, b: number, c?: number) { if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } else { this.data = a; this.width = b; this.height = c ?? Math.floor(a.length / (4 * b)); } } };
  }
  if (typeof g.window === 'undefined') {
    g.window = {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      addEventListener: noop,
      removeEventListener: noop,
    };
  }
}

installCanvasStub();

import * as THREE from 'three';
import { ENEMIES, GRENADE, MISSION, PLAYER, SIM_DT, WEAPONS, regionAt } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/config';
import { EnemyManager } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/EnemyManager';
import { Spawner } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/Spawner';
import type { Zombie } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/Zombie';
import { addCash, applyPurchase, purchaseCost, validatePurchase, type Loadout, type PurchaseId } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Economy';
import { Interactables, rollLoot, type Crate } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Interactables';
import { Mission } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Mission';
import { Player } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/player/Player';
import { applyDamage, beginPlate, updateVitals } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/player/Vitals';
import { Materials } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/render/materials';
import { TextureLib } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/render/textures';
import { Grenades } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/Grenades';
import { WeaponSystem } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/WeaponSystem';
import { addReserve, cancelReload, createWeapon, effectiveStats } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/WeaponState';
import { Level } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/Level';
import { NavGrid } from '/tmp/open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/NavGrid';

export { SIM_DT, MISSION, PLAYER, WEAPONS, ENEMIES, GRENADE, regionAt, NavGrid, effectiveStats, validatePurchase, purchaseCost };

export const BIT = {
  FORWARD:  1 << 0,
  BACK:     1 << 1,
  LEFT:     1 << 2,
  RIGHT:    1 << 3,
  SPRINT:   1 << 4,
  JUMP:     1 << 5,
  CROUCH:   1 << 6,
  RELOAD:   1 << 7,
  INTERACT: 1 << 8,
  WEAPON1:  1 << 9,
  WEAPON2:  1 << 10,
  GRENADE:  1 << 11,
  PLATE:    1 << 12,
  FIRE:     1 << 13,
  AIM:      1 << 14,
  BUY3:     1 << 15,
  BUY4:     1 << 16,
  BUY5:     1 << 17,
  BUY6:     1 << 18,
} as const;

type ActionName =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'crouch' | 'reload' | 'interact'
  | 'weapon1' | 'weapon2' | 'grenade' | 'plate' | 'map' | 'buy3' | 'buy4' | 'buy5' | 'buy6' | 'buy7';

class VirtualInput {
  private held = new Set<ActionName>();
  private pressed = new Set<ActionName>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  fireHeld = false;
  firePressed = false;
  aimHeld = false;
  locked = true;
  virtualLock = true;
  get active(): boolean { return true; }
  get canFire(): boolean { return this.fireHeld; }
  isHeld(a: ActionName): boolean { return this.held.has(a); }
  consume(a: ActionName): boolean {
    if (this.pressed.has(a)) { this.pressed.delete(a); return true; }
    return false;
  }
  consumeFire(): boolean {
    const p = this.firePressed;
    this.firePressed = false;
    return p;
  }
  clear(): void {
    this.held.clear();
    this.pressed.clear();
    this.mouseDX = this.mouseDY = this.wheel = 0;
    this.fireHeld = this.firePressed = this.aimHeld = false;
  }
  endFrame(): void { this.mouseDX = 0; this.mouseDY = 0; }
  endStep(): void { this.wheel = 0; this.pressed.clear(); this.firePressed = false; }
  applyMask(mask: number, dx: number, dy: number): void {
    const pairs: [number, ActionName][] = [
      [BIT.FORWARD, 'forward'], [BIT.BACK, 'back'], [BIT.LEFT, 'left'], [BIT.RIGHT, 'right'],
      [BIT.SPRINT, 'sprint'], [BIT.JUMP, 'jump'], [BIT.CROUCH, 'crouch'], [BIT.RELOAD, 'reload'],
      [BIT.INTERACT, 'interact'], [BIT.WEAPON1, 'weapon1'], [BIT.WEAPON2, 'weapon2'],
      [BIT.GRENADE, 'grenade'], [BIT.PLATE, 'plate'],
      [BIT.BUY3, 'buy3'], [BIT.BUY4, 'buy4'], [BIT.BUY5, 'buy5'], [BIT.BUY6, 'buy6'],
    ];
    for (const [b, name] of pairs) {
      const on = (mask & b) !== 0;
      if (on) {
        if (!this.held.has(name)) this.pressed.add(name);
        this.held.add(name);
      } else {
        this.held.delete(name);
      }
    }
    const wantFire = (mask & BIT.FIRE) !== 0;
    if (wantFire && !this.fireHeld) this.firePressed = true;
    this.fireHeld = wantFire;
    this.aimHeld = (mask & BIT.AIM) !== 0;
    this.mouseDX = dx;
    this.mouseDY = dy;
  }
}

function makeMulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noop = () => {};
function makeAudioStub() {
  return new Proxy({}, { get: () => noop });
}
function makeFxStub() {
  return new Proxy({ group: new THREE.Group() }, {
    get: (t: Record<string, unknown>, prop: string) => (prop in t ? t[prop] : noop),
  });
}
function makeVmStub() {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    setWeapon: noop,
    setTier: noop,
    fire: noop,
    resize: noop,
    update: noop,
    muzzleCameraSpace: (out: THREE.Vector3) => out.set(0.2, -0.15, -0.6),
  };
}

type Interaction =
  | { kind: 'crate'; crate: Crate }
  | { kind: 'station'; station: 'buy' | 'upgrade' }
  | { kind: 'transmitter' }
  | { kind: 'radio' }
  | { kind: 'board' };

export class HeadlessGame {
  readonly tex = new TextureLib();
  readonly M: Materials;
  readonly level: Level;
  readonly player = new Player();
  readonly enemies: EnemyManager;
  readonly spawner: Spawner;
  readonly grenades = new Grenades();
  readonly interact: Interactables;
  readonly input = new VirtualInput();
  readonly vm = makeVmStub();
  readonly audio = makeAudioStub();
  readonly fx = makeFxStub();
  weapons: WeaponSystem;
  mission!: Mission;
  loadout!: Loadout;
  state: 'playing' | 'dead' | 'timeout' | 'victory' = 'playing';
  station: 'buy' | 'upgrade' | null = null;
  currentInteraction: Interaction | null = null;
  simTime = 0;
  ticks = 0;
  damageTaken = 0;
  hitsReceived = 0;
  private rng = makeMulberry32(42);
  private virtualNow = 0;
  private camPos = new THREE.Vector3();
  private camQuat = new THREE.Quaternion();
  private camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private origRandom = Math.random;
  private origPerfNow = performance.now.bind(performance);
  private origDateNow = Date.now;
  private patchDepth = 0;
  seed = 42;

  constructor(seed = 42) {
    this.seed = seed >>> 0;
    this.rng = makeMulberry32(this.seed);
    this.virtualNow = 1000;
    this.patchGlobals();
    try {
      this.tex.build();
      this.M = new Materials(this.tex);
      this.level = new Level(this.M);
      this.enemies = new EnemyManager(
        this.tex,
        this.level,
        this.fx as never,
        this.audio as never,
        {
          onKill: (z, head) => this.onKill(z, head),
          onPlayerHit: (dmg) => this.onPlayerHit(dmg),
        },
      );
      this.spawner = new Spawner(this.level, this.enemies);
      this.interact = new Interactables(this.M, this.level.poi.crates, this.level.poi.stations);
      this.loadout = this.newLoadout();
      this.weapons = new WeaponSystem(this.loadout, this.vm as never, this.audio as never, this.fx as never, {
        onHit: () => {},
        onShot: () => { this.mission.stats.shots++; },
      });
      this.reset(this.seed);
    } finally {
      this.unpatchGlobals();
    }
  }

  private patchGlobals(): void {
    if (this.patchDepth === 0) {
      this.origRandom = Math.random;
      this.origPerfNow = performance.now.bind(performance);
      this.origDateNow = Date.now;
      Math.random = () => this.rng();
      Object.defineProperty(performance, 'now', { value: () => this.virtualNow, configurable: true, writable: true });
      Date.now = () => Math.floor(this.virtualNow);
    }
    this.patchDepth++;
  }

  private unpatchGlobals(): void {
    this.patchDepth--;
    if (this.patchDepth <= 0) {
      this.patchDepth = 0;
      Math.random = this.origRandom;
      Object.defineProperty(performance, 'now', { value: this.origPerfNow, configurable: true, writable: true });
      Date.now = this.origDateNow;
    }
  }

  private newLoadout(): Loadout {
    return {
      cash: PLAYER.startCash,
      slots: [createWeapon('rifle'), createWeapon('pistol')],
      active: 0,
      grenades: PLAYER.startGrenades,
    };
  }

  reset(seed = this.seed): void {
    this.seed = seed >>> 0;
    this.rng = makeMulberry32(this.seed);
    this.virtualNow = 1000;
    this.patchGlobals();
    try {
      const poi = this.level.poi;
      this.enemies.reset();
      this.spawner.reset();
      this.grenades.reset();
      this.interact.reset();
      this.mission = new Mission(poi.compoundCenter, poi.lzPad, poi.radio, poi.boardPoint);
      this.mission.defenseCenter = poi.transmitter;
      this.loadout = this.newLoadout();
      this.weapons.reset(this.loadout);
      this.player.reset(poi.playerSpawn.x, poi.playerSpawn.z, poi.playerSpawn.yaw);
      this.spawner.populate();
      this.enemies.group.updateMatrixWorld(true);
      for (const z of this.enemies.zombies) {
        if (z.alive && z.bones && z.bones[1]) {
          z.bones[1].getWorldPosition(z.headPos);
          z.headPos.y += 0.07 * z.scale;
        }
      }
      this.station = null;
      this.currentInteraction = null;
      this.input.clear();
      this.simTime = 0;
      this.ticks = 0;
      this.damageTaken = 0;
      this.hitsReceived = 0;
      this.state = 'playing';
      this.updateCamera();
    } finally {
      this.unpatchGlobals();
    }
  }

  private updateCamera(): void {
    const p = this.player;
    this.camPos.set(p.pos.x, p.eyeY, p.pos.z);
    this.camEuler.set(p.pitch, p.yaw, 0, 'YXZ');
    this.camQuat.setFromEuler(this.camEuler);
  }

  step(mask: number, dx = 0, dy = 0): void {
    if (this.state !== 'playing') return;
    this.patchGlobals();
    try {
      const dt = SIM_DT;
      this.virtualNow += dt * 1000;
      this.simTime += dt;
      this.ticks++;

      this.input.applyMask(mask, dx, dy);
      this.player.look(this.input.mouseDX, this.input.mouseDY, 1.0);

      const p = this.player;
      const v = p.vitals;
      const input = this.input;
      const world = this.level.world;

      if (input.consume('plate')) {
        if (beginPlate(v)) {
          const w = this.weapons.active;
          if (w) cancelReload(w);
        }
      }
      const plating = v.plateT > 0;

      p.update(dt, input as never, world, { canSprintExtra: !input.fireHeld && !plating, speedMult: plating ? 0.65 : 1 });
      for (const z of this.enemies.zombies) {
        if (!z.alive) continue;
        if (Math.abs(z.pos.x - p.pos.x) < 1.5 && Math.abs(z.pos.z - p.pos.z) < 1.5 && Math.abs(z.pos.y - p.pos.y) < 1.5) {
          p.pushOut(z.pos.x, z.pos.z, z.radius, world);
        }
      }

      if (updateVitals(v, dt, p.sprinting)) {
        this.mission.stats.platesUsed++;
      }

      this.updateCamera();
      this.weapons.update(dt, input as never, p, { plating, menu: false }, world, this.enemies, this.camPos, this.camQuat);

      if (input.consume('grenade')) {
        if (this.loadout.grenades > 0 && !plating && !this.weapons.switching && this.weapons.throwT <= 0) {
          this.loadout.grenades--;
          const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camQuat);
          const o = this.camPos.clone().addScaledVector(f, 0.4);
          o.y -= 0.1;
          this.grenades.throw(o.x, o.y, o.z, f.x, f.y, f.z, p.vel.x, p.vel.z);
          this.weapons.throwT = 0.5;
        }
      }
      const blasts = this.grenades.update(dt, world, noop);
      for (const b of blasts) this.explode(b.x, b.y, b.z);

      this.enemies.update(dt, { x: p.pos.x, y: p.pos.y, z: p.pos.z, eyeY: p.eyeY, alive: v.alive && this.state === 'playing' });
      this.enemies.group.updateMatrixWorld(true);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camQuat);
      const fl = Math.hypot(fwd.x, fwd.z) || 1;
      this.spawner.update(dt, {
        px: p.pos.x, pz: p.pos.z, eyeY: p.eyeY, fx: fwd.x / fl, fz: fwd.z / fl,
        pressure: this.mission.pressure,
        defenseActive: this.mission.defense.status === 'active',
        finalHorde: this.mission.extraction.state === 'called' || this.mission.extraction.state === 'landed',
      });
      this.enemies.animate(dt, this.camPos.x, this.camPos.z);

      this.mission.update(dt, { x: p.pos.x, z: p.pos.z }, v.alive);
      if (this.mission.inContamination(p.pos.x, p.pos.z) && v.alive) {
        applyDamage(v, MISSION.contaminationDps * dt, true);
      }

      this.updateInteraction();
      this.updateStation();

      const drops = this.interact.collectDrops(p.pos.x, p.pos.z);
      if (drops > 0) {
        for (const s of this.loadout.slots) if (s) addReserve(s, effectiveStats(s.id, s.tier).magSize);
      }

      if (!v.alive) {
        this.mission.outcome = 'dead';
        this.state = 'dead';
      } else if (this.mission.outcome === 'timeout') {
        this.state = 'timeout';
      }

      input.endStep();
      input.endFrame();
    } finally {
      this.unpatchGlobals();
    }
  }

  private explode(x: number, y: number, z: number): void {
    this.enemies.radiusDamage(x, y, z, GRENADE.radius, GRENADE.maxDamage);
    this.enemies.noise(x, z, 40);
    const p = this.player;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z, p.pos.y + 1 - y);
    if (d < GRENADE.radius && p.vitals.alive) {
      const blocked = this.level.world.segmentBlocked(x, y + 0.3, z, p.pos.x, p.eyeY, p.pos.z) &&
        this.level.world.segmentBlocked(x, y + 0.3, z, p.pos.x, p.pos.y + 0.8, p.pos.z);
      if (!blocked) {
        const dmg = GRENADE.maxDamage * GRENADE.playerDamageMult * (1 - d / GRENADE.radius);
        applyDamage(p.vitals, dmg);
        this.damageTaken += dmg;
      }
    }
  }

  findInteraction(): Interaction | null {
    const p = this.player.pos;
    const poi = this.level.poi;
    const near = (x: number, z: number, r: number, y = 0) => Math.hypot(x - p.x, z - p.z) < r && Math.abs(p.y - y) < 1.6;
    const ex = this.mission.extraction;
    if (ex.state === 'landed' && ex.canBoard({ x: p.x, z: p.z }, this.player.vitals.alive)) return { kind: 'board' };
    if (near(poi.radio.x, poi.radio.z, MISSION.radioRadius)) return { kind: 'radio' };
    if (near(poi.transmitter.x, poi.transmitter.z, 3.6, 0.3) && this.mission.defense.status === 'inactive') return { kind: 'transmitter' };
    for (const s of poi.stations) if (near(s.x, s.z, 2.4)) return { kind: 'station', station: s.kind };
    let best: Crate | null = null, bd = 2.0;
    for (const c of this.interact.crates) {
      if (c.opened) continue;
      const d = Math.hypot(c.spot.x - p.x, c.spot.z - p.z);
      if (d < bd && Math.abs(p.y - c.spot.y) < 1.4) { bd = d; best = c; }
    }
    return best ? { kind: 'crate', crate: best } : null;
  }

  private updateInteraction(): void {
    const it = this.findInteraction();
    this.currentInteraction = it;
    const pressed = this.input.consume('interact');
    if (!it) {
      if (pressed && this.station) this.station = null;
      return;
    }
    if (!pressed) return;
    switch (it.kind) {
      case 'crate': this.lootCrate(it.crate); break;
      case 'station': this.station = this.station === it.station ? null : it.station; break;
      case 'transmitter':
        if (this.mission.defense.activate()) {
          this.enemies.noise(this.player.pos.x, this.player.pos.z, 70);
        }
        break;
      case 'radio': {
        const ex = this.mission.extraction;
        if (ex.state !== 'locked' && ex.call({ x: this.player.pos.x, z: this.player.pos.z })) {
          this.enemies.noise(this.player.pos.x, this.player.pos.z, 120);
        }
        break;
      }
      case 'board':
        if (this.mission.extraction.board({ x: this.player.pos.x, z: this.player.pos.z }, this.player.vitals.alive)) {
          this.mission.outcome = 'victory';
          this.state = 'victory';
        }
        break;
    }
  }

  private lootCrate(c: Crate): void {
    if (!this.interact.open(c)) return;
    const loot = rollLoot(c.spot.region);
    const v = this.player.vitals;
    let cash = loot.cash;
    for (let i = 0; i < loot.plates; i++) {
      if (v.plates < PLAYER.maxPlateInventory) v.plates++;
      else cash += 100;
    }
    for (let i = 0; i < loot.grenades; i++) {
      if (this.loadout.grenades < PLAYER.maxGrenades) this.loadout.grenades++;
      else cash += 100;
    }
    for (const s of this.loadout.slots) if (s) addReserve(s, effectiveStats(s.id, s.tier).magSize * loot.ammoMags);
    addCash(this.loadout, cash);
    this.mission.stats.salvageEarned += cash;
    this.mission.stats.cratesLooted++;
  }

  private updateStation(): void {
    if (this.station) {
      const it = this.currentInteraction;
      if (!it || it.kind !== 'station' || it.station !== this.station) this.station = null;
    }
    if (!this.station) return;
    const ids: PurchaseId[] = this.station === 'buy'
      ? ['ammo', 'plate', 'grenade', 'shotgun']
      : ['upgrade0', 'upgrade1'];
    const keys = ['buy3', 'buy4', 'buy5', 'buy6'] as const;
    for (let i = 0; i < ids.length; i++) {
      if (this.input.consume(keys[i])) {
        applyPurchase(this.loadout, this.player.vitals, ids[i]);
      }
    }
  }

  private onKill(z: Zombie, head: boolean): void {
    if (this.state !== 'playing') return;
    this.mission.stats.kills++;
    if (head) this.mission.stats.headshots++;
    if (z.elite) {
      if (this.mission.onEliteKilled()) {
        addCash(this.loadout, MISSION.huntReward);
        this.mission.stats.salvageEarned += MISSION.huntReward;
        this.player.vitals.plates = Math.min(PLAYER.maxPlateInventory, this.player.vitals.plates + 2);
      }
      return;
    }
    const reward = Math.round(z.reward + (head ? ENEMIES.headshotBonus : 0));
    addCash(this.loadout, reward);
    this.mission.stats.salvageEarned += reward;
    if (Math.random() < ENEMIES.ammoDropChance) this.interact.spawnDrop(z.pos.x, z.pos.z);
  }

  private onPlayerHit(dmg: number): void {
    if (this.state !== 'playing') return;
    this.hitsReceived++;
    this.damageTaken += dmg;
    applyDamage(this.player.vitals, dmg);
  }

  getSummary() {
    const p = this.player;
    const v = p.vitals;
    const m = this.mission;
    const w0 = this.loadout.slots[0];
    const w1 = this.loadout.slots[1];
    return {
      state: this.state,
      outcome: m.outcome,
      ticks: this.ticks,
      sim_time: Number(this.simTime.toFixed(4)),
      px: Number(p.pos.x.toFixed(4)),
      py: Number(p.pos.y.toFixed(4)),
      pz: Number(p.pos.z.toFixed(4)),
      yaw: Number(p.yaw.toFixed(4)),
      pitch: Number(p.pitch.toFixed(4)),
      hp: Number(v.health.toFixed(2)),
      armor: Number(v.armor.toFixed(2)),
      plates: v.plates,
      cash: this.loadout.cash,
      grenades: this.loadout.grenades,
      kills: m.stats.kills,
      headshots: m.stats.headshots,
      salvage_earned: m.stats.salvageEarned,
      crates_looted: m.stats.cratesLooted,
      plates_used: m.stats.platesUsed,
      shots: m.stats.shots,
      hits: this.weapons.stats.hits,
      damage_taken: Number(this.damageTaken.toFixed(2)),
      hits_received: this.hitsReceived,
      defense_status: m.defense.status,
      defense_progress: Number(m.defense.progress.toFixed(4)),
      hunt_status: m.hunt.status,
      extraction_state: m.extraction.state,
      contracts_done: m.contractsDone,
      alive_zombies: this.enemies.aliveCount,
      elite_alive: !!(this.enemies.elite && this.enemies.elite.alive),
      elite_hp: this.enemies.elite && this.enemies.elite.alive ? Number(this.enemies.elite.hp.toFixed(1)) : 0,
      rifle_tier: w0 ? w0.tier : -1,
      sidearm_id: w1 ? w1.id : null,
      sidearm_tier: w1 ? w1.tier : -1,
    };
  }

  getCanonicalStateString(): string {
    return JSON.stringify(this.getSummary());
  }
}

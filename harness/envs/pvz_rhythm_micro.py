#!/usr/bin/env python3
"""Deterministic zero-dependency PvZ1 Endless wave-rhythm & cob-cannon timing optimizer.

Models real PvZ1 community timing mechanics from `harness/adapters/pvz_specs/pvz1_propositions.json`:
- Pool Endless 6-row arena (lanes 0-1 land, 2-3 pool, 4-5 land) at native 100 Hz (1 tick = 1 cs)
- Cob Cannon 34.75s (3475 cs) recharge slots and 373 cs flight time
- Ice-shroom daytime wake/freeze/slow timing (298 cs wake, 400 cs freeze, 2000 cs chill slow)
- Instant-kill splash coverage (cob, cherry_bomb, doom_shroom, jalapeno)
- Wave spawn windows inspired by P6 (601 cs), ch6, and I3 rhythm families
- Sun budget tracking and strict zero-loss objective (0 plants lost, 0 lawnmowers lost)
- Two named scenarios: `pe_p6_cycle` and `no_cob_ch6_ice`
- Baseline reactive policy vs deterministic timing-search optimizer
- Double-run SHA-256 verification and canonical replay JSON export
"""
from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

ROWS = 6
COLS = 9
TICK_HZ = 100  # 1 tick = 1 centisecond (PvZ1 native simulation rate)

# Real PvZ1-scaled timing constants (in centiseconds)
COB_RECHARGE_CS = 3475
COB_FLIGHT_CS = 373
COB_SPLASH_ROWS = 1
COB_SPLASH_COLS = 1.65
COB_DAMAGE = 1800

ICE_WAKE_DELAY_CS = 298  # Daytime Coffee Bean wake + fuse
ICE_FREEZE_CS = 400
ICE_SLOW_CS = 2000
ICE_COOLDOWN_CS = 5000
ICE_COST_DAY = 150  # 75 Ice-shroom + 75 Coffee Bean

CHERRY_FUSE_CS = 100
CHERRY_COOLDOWN_CS = 5000
CHERRY_COST = 150
CHERRY_DAMAGE = 1800

JALAPENO_FUSE_CS = 100
JALAPENO_COOLDOWN_CS = 5000
JALAPENO_COST = 125
JALAPENO_DAMAGE = 1800

DOOM_WAKE_DELAY_CS = 298
DOOM_COOLDOWN_CS = 5000
DOOM_COST_DAY = 200  # 125 Doom-shroom + 75 Coffee Bean
DOOM_DAMAGE = 1800

INSTANTS: dict[str, dict[str, Any]] = {
    "cherry_bomb": {
        "cost": CHERRY_COST,
        "cooldown": CHERRY_COOLDOWN_CS,
        "delay": CHERRY_FUSE_CS,
        "row_radius": 1,
        "col_radius": 1.6,
        "dmg": CHERRY_DAMAGE,
    },
    "jalapeno": {
        "cost": JALAPENO_COST,
        "cooldown": JALAPENO_COOLDOWN_CS,
        "delay": JALAPENO_FUSE_CS,
        "row_radius": 0,
        "col_radius": 9.5,
        "dmg": JALAPENO_DAMAGE,
    },
    "doom_shroom": {
        "cost": DOOM_COST_DAY,
        "cooldown": DOOM_COOLDOWN_CS,
        "delay": DOOM_WAKE_DELAY_CS,
        "row_radius": 2,
        "col_radius": 3.4,
        "dmg": DOOM_DAMAGE,
    },
    "ice_shroom": {
        "cost": ICE_COST_DAY,
        "cooldown": ICE_COOLDOWN_CS,
        "delay": ICE_WAKE_DELAY_CS,
        "row_radius": ROWS,
        "col_radius": 12.0,
        "dmg": 20,
        "freeze_cs": ICE_FREEZE_CS,
        "slow_cs": ICE_SLOW_CS,
    },
}

ZOMBIES: dict[str, dict[str, Any]] = {
    "normal": {"hp": 270, "speed_cs": 0.0022, "threat": 1.0},
    "bucket": {"hp": 1370, "speed_cs": 0.0022, "threat": 2.0},
    "jack_in_box": {"hp": 500, "speed_cs": 0.0044, "threat": 4.0, "explode_x": 6.4},
    "gargantuar": {"hp": 3000, "speed_cs": 0.0020, "threat": 5.0},
    "giga_gargantuar": {"hp": 6000, "speed_cs": 0.0020, "threat": 7.5},
    "zomboni": {"hp": 1350, "speed_cs": 0.0028, "threat": 4.5, "ice_trail": True},
    "football": {"hp": 1670, "speed_cs": 0.0046, "threat": 3.5},
    "ladder": {"hp": 500, "ladder_hp": 500, "speed_cs": 0.0036, "threat": 3.0},
    "balloon": {"hp": 270, "speed_cs": 0.0034, "threat": 3.2, "airborne": True},
    "dolphin": {"hp": 500, "speed_cs": 0.0052, "threat": 3.8, "pool_only": True},
}


@dataclass
class WaveSpec:
    wave_index: int
    spawn_tick: int
    window_start: int
    window_end: int
    is_flag: bool
    spawns: list[tuple[int, str, float]]  # (row, kind, x_offset)


@dataclass
class ZombieState:
    wave_index: int
    kind: str
    row: int
    x: float
    hp: float
    speed_cs: float
    freeze_cs: int = 0
    slow_cs: int = 0
    exploded: bool = False


@dataclass
class PendingEvent:
    impact_tick: int
    kind: str  # "cob", "cherry_bomb", "jalapeno", "doom_shroom", "ice_shroom"
    row: int
    col: float
    wave_index: int


@dataclass
class RhythmScenario:
    level_id: str
    proposition_ids: list[str]
    rhythm_label: str
    num_cobs: int
    starting_sun: int
    sky_sun_interval_cs: int
    passive_dps_per_row: float  # Established Gloom/Winter-Melon board firepower (HP per cs)
    passive_slow_per_row: bool
    defense_line_x: float
    max_ticks: int
    waves: list[WaveSpec] = field(default_factory=list)


def get_scenario(level_id: str, seed: int = 42) -> RhythmScenario:
    rng = random.Random(seed)
    if level_id == "pe_p6_cycle":
        # 6-Cob Pool Endless P6 cycle (601 cs wave interval; 6 cobs * 601 = 3606 >= 3475 cs recharge)
        waves: list[WaveSpec] = []
        base = 420  # Leaves room for first cob flight (373 cs)
        interval = 601
        for w in range(8):
            st = base + w * interval
            is_flag = w == 7
            spawns: list[tuple[int, str, float]] = []
            # Symmetric land + pool pressure
            for r in (0, 1, 2, 3, 4, 5):
                if is_flag:
                    spawns.append((r, "gargantuar", 0.0 + rng.uniform(-0.15, 0.15)))
                    spawns.append((r, "jack_in_box" if r in (0, 1, 4, 5) else "bucket", 0.35))
                else:
                    if r in (0, 5) and w % 2 == 0:
                        spawns.append((r, "gargantuar", rng.uniform(-0.12, 0.12)))
                    elif r in (1, 4) and w % 2 == 1:
                        spawns.append((r, "jack_in_box", rng.uniform(-0.10, 0.10)))
                    else:
                        spawns.append((r, "bucket" if (w + r) % 2 == 0 else "normal", rng.uniform(-0.15, 0.15)))
            waves.append(
                WaveSpec(
                    wave_index=w,
                    spawn_tick=st,
                    window_start=st + 60,
                    window_end=st + 240,
                    is_flag=is_flag,
                    spawns=spawns,
                )
            )
        return RhythmScenario(
            level_id="pe_p6_cycle",
            proposition_ids=["prop_pe_6_cob", "prop_rhythm_p6_p5_p4", "prop_zero_loss"],
            rhythm_label="P6",
            num_cobs=6,
            starting_sun=1200,
            sky_sun_interval_cs=750,
            passive_dps_per_row=1.35,  # Gloom/Melon cleanup after cob blast
            passive_slow_per_row=False,
            defense_line_x=5.0,
            max_ticks=base + 8 * interval + 900,
            waves=waves,
        )

    if level_id == "no_cob_ch6_ice":
        # No-Cob Pool Endless ch6 / I3 ice-dominant cycle (0 cobs, Ice-shroom + instants + Gloom/Winter-Melon)
        waves = []
        base = 350
        interval = 900  # Stretched ice-control cadence
        for w in range(8):
            st = base + w * interval
            is_flag = w == 7
            spawns = []
            for r in (0, 1, 2, 3, 4, 5):
                if is_flag:
                    spawns.append((r, "giga_gargantuar" if r in (1, 4) else "gargantuar", 0.05 * (r % 2)))
                    spawns.append((r, "jack_in_box" if r in (0, 5) else "bucket", 0.3))
                else:
                    if r in (0, 1, 4, 5) and (w + r) % 3 == 0:
                        spawns.append((r, "gargantuar", rng.uniform(-0.1, 0.1)))
                    elif r in (0, 1, 4, 5) and w % 2 == 1:
                        spawns.append((r, "jack_in_box", rng.uniform(-0.08, 0.08)))
                    else:
                        spawns.append((r, "bucket" if w % 2 == 0 else "normal", rng.uniform(-0.12, 0.12)))
            waves.append(
                WaveSpec(
                    wave_index=w,
                    spawn_tick=st,
                    window_start=st + 40,
                    window_end=st + 260,
                    is_flag=is_flag,
                    spawns=spawns,
                )
            )
        return RhythmScenario(
            level_id="no_cob_ch6_ice",
            proposition_ids=["prop_pe_no_cob", "prop_rhythm_ch6", "prop_rhythm_i3_c2u", "prop_zero_loss"],
            rhythm_label="ch6/I3",
            num_cobs=0,
            starting_sun=1800,
            sky_sun_interval_cs=650,
            passive_dps_per_row=1.55,  # Gloom + Winter Melon sustained defense
            passive_slow_per_row=False,  # Ice-shroom drives wave freeze/slow timing in ch6/I3
            defense_line_x=4.8,
            max_ticks=base + 8 * interval + 2200,
            waves=waves,
        )

    if level_id == "pe_endless_peak_20w":
        # High-flag Peak Survival Endless: Pool 8-Cob (泳池八炮 P6), full 20-wave flag cycle
        # Flag 1 at Wave 10 (w=9), Final Huge Wave at Wave 20 (w=19), 650+ total zombies
        waves = []
        land_rows = (0, 1, 4, 5)
        pool_rows = (2, 3)
        all_rows = (0, 1, 2, 3, 4, 5)

        # Authentic P6/8-Cob wave cadence: 601 cs regular rhythm with Ice-stall wave extensions
        # after Ice-control waves (w=4, w=8, w=13, w=18) so 4 cob pairs cycle cleanly on 3475 cs recharge.
        cur_tick = 420
        for w in range(20):
            if w > 0:
                if w in (5, 9, 13, 19):
                    cur_tick += 1080
                else:
                    cur_tick += 601
            st = cur_tick
            is_flag = w in (9, 19)
            spawns: list[tuple[int, str, float]] = []

            def add_group(kind: str, count: int, rows: tuple[int, ...], x_lo: float, x_hi: float) -> None:
                for i in range(count):
                    r = rows[(w * 3 + i + rng.randrange(len(rows))) % len(rows)]
                    spawns.append((r, kind, round(rng.uniform(x_lo, x_hi), 3)))

            if w == 9:
                # Wave 10: Flag 1 Huge Wave (60 zombies)
                add_group("giga_gargantuar", 6, land_rows, -0.05, 0.55)
                add_group("gargantuar", 6, land_rows, -0.10, 0.60)
                add_group("zomboni", 6, land_rows, -0.15, 0.50)
                add_group("football", 8, land_rows, -0.20, 0.65)
                add_group("jack_in_box", 6, land_rows, -0.10, 0.55)
                add_group("ladder", 6, land_rows, -0.15, 0.60)
                add_group("balloon", 6, all_rows, -0.10, 0.65)
                add_group("dolphin", 8, pool_rows, -0.20, 0.65)
                add_group("bucket", 5, all_rows, -0.15, 0.70)
                add_group("normal", 3, all_rows, -0.15, 0.70)
            elif w == 19:
                # Wave 20: Final Huge Wave (72 zombies)
                add_group("giga_gargantuar", 8, land_rows, -0.05, 0.55)
                add_group("gargantuar", 8, land_rows, -0.10, 0.60)
                add_group("zomboni", 6, land_rows, -0.15, 0.50)
                add_group("football", 10, land_rows, -0.20, 0.65)
                add_group("jack_in_box", 8, land_rows, -0.10, 0.55)
                add_group("ladder", 6, land_rows, -0.15, 0.60)
                add_group("balloon", 6, all_rows, -0.10, 0.65)
                add_group("dolphin", 10, pool_rows, -0.20, 0.65)
                add_group("bucket", 6, all_rows, -0.15, 0.70)
                add_group("normal", 4, all_rows, -0.15, 0.70)
            else:
                # Escalating Peak Endless regular waves: 24 -> 28 -> 30 -> 33 zombies
                tier = 0 if w < 4 else (1 if w < 9 else (2 if w < 14 else 3))
                giga_n = (1, 2, 3, 4)[tier]
                garg_n = (2, 2, 3, 3)[tier]
                zomb_n = (2, 3, 3, 3)[tier]
                foot_n = (3, 4, 4, 4)[tier]
                jack_n = (2, 3, 3, 4)[tier]
                ladd_n = (2, 2, 3, 3)[tier]
                ball_n = (2, 2, 2, 3)[tier]
                dolp_n = (4, 4, 4, 4)[tier]
                buck_n = (4, 4, 3, 3)[tier]
                norm_n = (2, 2, 2, 2)[tier]

                add_group("giga_gargantuar", giga_n, land_rows, -0.05, 0.50)
                add_group("gargantuar", garg_n, land_rows, -0.10, 0.55)
                add_group("zomboni", zomb_n, land_rows, -0.15, 0.45)
                add_group("football", foot_n, land_rows, -0.18, 0.60)
                add_group("jack_in_box", jack_n, land_rows, -0.10, 0.50)
                add_group("ladder", ladd_n, land_rows, -0.15, 0.55)
                add_group("balloon", ball_n, all_rows, -0.10, 0.60)
                add_group("dolphin", dolp_n, pool_rows, -0.18, 0.60)
                add_group("bucket", buck_n, all_rows, -0.15, 0.65)
                add_group("normal", norm_n, all_rows, -0.15, 0.65)

            waves.append(
                WaveSpec(
                    wave_index=w,
                    spawn_tick=st,
                    window_start=st + 60,
                    window_end=st + 240,
                    is_flag=is_flag,
                    spawns=spawns,
                )
            )

        return RhythmScenario(
            level_id="pe_endless_peak_20w",
            proposition_ids=["prop_pe_8_cob", "prop_rhythm_p6_p5_p4", "prop_peak_endless_20w", "prop_zero_loss"],
            rhythm_label="P6/8-Cob",
            num_cobs=8,
            starting_sun=2400,
            sky_sun_interval_cs=600,
            passive_dps_per_row=1.55,  # Winter Melons + Gloom-shrooms + Spikerocks sustained board DPS
            passive_slow_per_row=True,  # Winter Melons apply continuous chill slow
            defense_line_x=5.0,
            max_ticks=cur_tick + 3200,
            waves=waves,
        )

    raise ValueError(f"Unknown rhythm scenario: {level_id}")


class PvZRhythmMicroEnv:
    def __init__(self, level_id: str, seed: int = 42, step_cs: int = 1) -> None:
        self.scenario = get_scenario(level_id, seed)
        self.seed = seed
        self.step_cs = step_cs
        self.reset()

    def reset(self) -> None:
        self.tick = 0
        self.sun = self.scenario.starting_sun
        self.sun_spent = 0
        self.cob_ready_at: list[int] = [0 for _ in range(self.scenario.num_cobs)]
        self.instant_ready_at: dict[str, int] = {k: 0 for k in INSTANTS}
        self.zombies: list[ZombieState] = []
        self.pending: list[PendingEvent] = []
        self.wave_idx = 0
        self.kills = 0
        self.total_spawned = 0
        self.window_hits = 0
        self.plants_lost = 0
        self.lawnmowers_lost = 0
        self.ice_activations = 0
        self.cob_shots = 0
        self.instant_uses = 0
        self.done = False
        self.won = False

    def next_free_cob(self) -> int | None:
        for i, ready in enumerate(self.cob_ready_at):
            if ready <= self.tick:
                return i
        return None

    def can_fire_cob(self, slot: int | None = None) -> bool:
        if self.scenario.num_cobs <= 0:
            return False
        if slot is None:
            return self.next_free_cob() is not None
        return 0 <= slot < self.scenario.num_cobs and self.cob_ready_at[slot] <= self.tick

    def can_use_instant(self, kind: str) -> bool:
        spec = INSTANTS.get(kind)
        if spec is None:
            return False
        return self.instant_ready_at[kind] <= self.tick and self.sun >= spec["cost"]

    def issue_action(self, action: dict[str, Any]) -> bool:
        kind = action.get("action")
        if kind == "cob":
            slot = action.get("slot")
            if slot is None:
                slot = self.next_free_cob()
            if slot is None or not self.can_fire_cob(slot):
                return False
            row = int(action["row"])
            col = float(action["col"])
            wave_index = int(action.get("wave_index", -1))
            self.cob_ready_at[slot] = self.tick + COB_RECHARGE_CS
            self.cob_shots += 1
            self.pending.append(
                PendingEvent(
                    impact_tick=self.tick + COB_FLIGHT_CS,
                    kind="cob",
                    row=row,
                    col=col,
                    wave_index=wave_index,
                )
            )
            return True

        if kind in INSTANTS:
            if not self.can_use_instant(kind):
                return False
            spec = INSTANTS[kind]
            self.sun -= spec["cost"]
            self.sun_spent += spec["cost"]
            self.instant_ready_at[kind] = self.tick + spec["cooldown"]
            self.instant_uses += 1
            if kind == "ice_shroom":
                self.ice_activations += 1
            self.pending.append(
                PendingEvent(
                    impact_tick=self.tick + spec["delay"],
                    kind=kind,
                    row=int(action.get("row", 2)),
                    col=float(action.get("col", 6.5)),
                    wave_index=int(action.get("wave_index", -1)),
                )
            )
            return True
        return False

    def _apply_event(self, ev: PendingEvent) -> None:
        in_window = False
        if 0 <= ev.wave_index < len(self.scenario.waves):
            w = self.scenario.waves[ev.wave_index]
            if w.window_start <= self.tick <= w.window_end:
                in_window = True

        if ev.kind == "cob":
            hit_any = False
            for z in self.zombies:
                if abs(z.row - ev.row) <= COB_SPLASH_ROWS and abs(z.x - ev.col) <= COB_SPLASH_COLS:
                    z.hp -= COB_DAMAGE
                    hit_any = True
            if hit_any and in_window:
                self.window_hits += 1
            return

        spec = INSTANTS[ev.kind]
        hit_any = False
        for z in self.zombies:
            if abs(z.row - ev.row) <= spec["row_radius"] and abs(z.x - ev.col) <= spec["col_radius"]:
                z.hp -= spec["dmg"]
                hit_any = True
                if ev.kind == "ice_shroom" and z.kind != "zomboni":
                    z.freeze_cs = max(z.freeze_cs, spec["freeze_cs"])
                    z.slow_cs = max(z.slow_cs, spec["slow_cs"])
        if hit_any and in_window:
            self.window_hits += 1

    def get_causal_state(self, tick: int | None = None) -> dict[str, Any]:
        """Return strictly causal, history-only observation masking all waves with spawn_tick > tick."""
        obs_tick = self.tick if tick is None else int(tick)
        observed_waves = [
            {
                "wave_index": w.wave_index,
                "spawn_tick": w.spawn_tick,
                "window_start": w.window_start,
                "window_end": w.window_end,
                "is_flag": w.is_flag,
                "spawn_count": len(w.spawns),
            }
            for w in self.scenario.waves
            if w.spawn_tick <= obs_tick
        ]
        observed_wave_ids = {w["wave_index"] for w in observed_waves}
        return {
            "level_id": self.scenario.level_id,
            "rhythm_label": self.scenario.rhythm_label,
            "tick_cs": obs_tick,
            "sun": self.sun,
            "defense_line_x": self.scenario.defense_line_x,
            "num_cobs": self.scenario.num_cobs,
            "cob_cooldowns_cs": [max(0, ready - obs_tick) for ready in self.cob_ready_at],
            "instant_cooldowns_cs": {k: max(0, ready - obs_tick) for k, ready in self.instant_ready_at.items()},
            "observed_waves": observed_waves,
            "observed_wave_count": len(observed_waves),
            "live_zombies": [
                {
                    "wave_index": z.wave_index,
                    "kind": z.kind,
                    "row": z.row,
                    "x": round(z.x, 4),
                    "hp": round(z.hp, 2),
                    "freeze_cs": z.freeze_cs,
                    "slow_cs": z.slow_cs,
                }
                for z in self.zombies
                if z.hp > 0 and z.wave_index in observed_wave_ids
            ],
            "pending_impacts": [
                {
                    "impact_tick": ev.impact_tick,
                    "kind": ev.kind,
                    "row": ev.row,
                    "col": ev.col,
                    "wave_index": ev.wave_index,
                }
                for ev in self.pending
            ],
            "kills": self.kills,
            "total_spawned": self.total_spawned,
            "plants_lost": self.plants_lost,
            "lawnmowers_lost": self.lawnmowers_lost,
            "done": self.done,
            "won": self.won,
        }

    def step(self, actions: list[dict[str, Any]] | None = None) -> None:
        if self.done:
            return
        if actions:
            for act in actions:
                self.issue_action(act)

        # Spawn waves
        while self.wave_idx < len(self.scenario.waves):
            w = self.scenario.waves[self.wave_idx]
            if w.spawn_tick <= self.tick:
                for row, zkind, x_off in w.spawns:
                    zs = ZOMBIES[zkind]
                    self.zombies.append(
                        ZombieState(
                            wave_index=w.wave_index,
                            kind=zkind,
                            row=row,
                            x=8.55 + x_off,
                            hp=float(zs["hp"] + zs.get("ladder_hp", 0)),
                            speed_cs=zs["speed_cs"],
                        )
                    )
                    self.total_spawned += 1
                self.wave_idx += 1
            else:
                break

        # Passive sky sun
        if self.scenario.sky_sun_interval_cs > 0 and self.tick > 0 and self.tick % self.scenario.sky_sun_interval_cs == 0:
            self.sun += 25

        # Resolve pending impacts
        if self.pending:
            ready = [ev for ev in self.pending if ev.impact_tick <= self.tick]
            if ready:
                self.pending = [ev for ev in self.pending if ev.impact_tick > self.tick]
                for ev in ready:
                    self._apply_event(ev)

        # Passive board DPS + zombie movement
        row_front: dict[int, ZombieState] = {}
        for z in self.zombies:
            if z.hp <= 0:
                continue
            prev = row_front.get(z.row)
            if prev is None or z.x < prev.x:
                row_front[z.row] = z

        # Sustained AoE DPS (Gloom/Winter-Melon approximation)
        for z in self.zombies:
            if z.hp <= 0:
                continue
            z.hp -= self.scenario.passive_dps_per_row
            if self.scenario.passive_slow_per_row and z.x <= 8.8 and z.kind != "zomboni":
                z.slow_cs = max(z.slow_cs, 200)

            if z.freeze_cs > 0:
                z.freeze_cs -= 1
                spd = 0.0
            elif z.slow_cs > 0:
                z.slow_cs -= 1
                spd = z.speed_cs * 0.5
            else:
                spd = z.speed_cs

            z.x -= spd

            # Jack-in-the-box early explosion risk if unkilled & unfrozen inside defense line
            if z.kind == "jack_in_box" and not z.exploded and z.x <= ZOMBIES["jack_in_box"]["explode_x"]:
                z.exploded = True
                z.hp = 0
                self.plants_lost += 1

            # Defense breach -> plant / lawnmower loss
            if z.hp > 0 and z.x <= self.scenario.defense_line_x:
                self.plants_lost += 1
                z.x = self.scenario.defense_line_x + 0.45  # Pushed back slightly at cost of a Pumpkin/plant
                z.hp -= 1200  # Emergency crush
                if z.x < 1.0:
                    self.lawnmowers_lost += 1
                    z.hp = 0

        # Reap dead zombies
        alive: list[ZombieState] = []
        for z in self.zombies:
            if z.hp <= 0:
                self.kills += 1
            else:
                alive.append(z)
        self.zombies = alive

        self.tick += 1
        if self.wave_idx >= len(self.scenario.waves) and not self.zombies and not self.pending:
            self.done = True
            self.won = True
        elif self.tick >= self.scenario.max_ticks:
            self.done = True
            self.won = False

    def state_digest(self) -> str:
        payload = {
            "level_id": self.scenario.level_id,
            "tick": self.tick,
            "sun": self.sun,
            "sun_spent": self.sun_spent,
            "kills": self.kills,
            "window_hits": self.window_hits,
            "plants_lost": self.plants_lost,
            "lawnmowers_lost": self.lawnmowers_lost,
            "cob_shots": self.cob_shots,
            "ice_activations": self.ice_activations,
            "instant_uses": self.instant_uses,
            "won": self.won,
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()

    def summary(self) -> dict[str, Any]:
        zero_loss = self.won and self.plants_lost == 0 and self.lawnmowers_lost == 0
        # Higher is better: reward zero-loss clear, timing-window hits, kills, remaining sun; penalize losses
        score = (
            (1500.0 if zero_loss else (400.0 if self.won else 0.0))
            + self.kills * 25.0
            + self.window_hits * 120.0
            + self.sun * 0.5
            - self.plants_lost * 350.0
            - self.lawnmowers_lost * 800.0
        )
        return {
            "level_id": self.scenario.level_id,
            "rhythm_label": self.scenario.rhythm_label,
            "proposition_ids": self.scenario.proposition_ids,
            "won": self.won,
            "zero_loss": zero_loss,
            "tick_cs": self.tick,
            "kills": self.kills,
            "total_spawned": self.total_spawned,
            "window_hits": self.window_hits,
            "sun_remaining": self.sun,
            "sun_spent": self.sun_spent,
            "cob_shots": self.cob_shots,
            "ice_activations": self.ice_activations,
            "instant_uses": self.instant_uses,
            "plants_lost": self.plants_lost,
            "lawnmowers_lost": self.lawnmowers_lost,
            "score": round(score, 2),
        }


def baseline_reactive_policy(env: PvZRhythmMicroEnv) -> list[dict[str, Any]]:
    """Naive reactive baseline: fires cobs/instants only after zombies threaten defense line."""
    actions: list[dict[str, Any]] = []
    threats = sorted((z for z in env.zombies if z.hp > 0), key=lambda z: z.x)
    if not threats:
        return actions

    front = threats[0]
    if env.scenario.num_cobs > 0 and front.x <= 6.8 and env.can_fire_cob():
        actions.append(
            {
                "action": "cob",
                "row": front.row,
                "col": round(max(5.5, min(8.2, front.x - 0.6)), 2),
                "wave_index": front.wave_index,
            }
        )
    elif front.x <= 6.2 and env.can_use_instant("ice_shroom"):
        actions.append(
            {
                "action": "ice_shroom",
                "row": 2,
                "col": 6.5,
                "wave_index": front.wave_index,
            }
        )
    elif front.x <= 5.9 and env.can_use_instant("cherry_bomb"):
        actions.append(
            {
                "action": "cherry_bomb",
                "row": front.row,
                "col": round(max(5.0, min(8.0, front.x - 0.2)), 2),
                "wave_index": front.wave_index,
            }
        )
    elif front.x <= 5.7 and env.can_use_instant("jalapeno"):
        actions.append(
            {
                "action": "jalapeno",
                "row": front.row,
                "col": 7.0,
                "wave_index": front.wave_index,
            }
        )
    return actions


def _build_schedule_plan(
    scenario: RhythmScenario,
    impact_offset_cs: int,
    ice_lead_offset_cs: int,
    col_aim: float,
) -> dict[int, list[dict[str, Any]]]:
    """Build a deterministic wave-aligned action schedule respecting cooldowns & flight/wake delays."""
    plan: dict[int, list[dict[str, Any]]] = {}

    def add(tick: int, act: dict[str, Any]) -> None:
        t = max(0, int(tick))
        plan.setdefault(t, []).append(act)

    if scenario.level_id == "pe_endless_peak_20w":
        # Pool 8-Cob (泳池八炮 P6) rhythm: 4 cob pairs + Ice/Ash control waves + Flag Huge Wave bursts
        cob_ready = [0] * scenario.num_cobs
        ice_ready = 0
        doom_ready = 0
        cherry_ready = 0
        jala_ready = 0

        def schedule_cob_pair(launch_t: int, aim_col: float, wave_i: int) -> int:
            fired = 0
            for target_row in (1, 4):
                slot = next((i for i, r in enumerate(cob_ready) if r <= launch_t), None)
                if slot is not None:
                    add(
                        launch_t,
                        {
                            "action": "cob",
                            "slot": slot,
                            "row": target_row,
                            "col": round(aim_col, 2),
                            "wave_index": wave_i,
                        },
                    )
                    cob_ready[slot] = launch_t + COB_RECHARGE_CS
                    fired += 1
            return fired

        ice_waves = {4, 12}
        ash_waves = {8, 18}
        for w in scenario.waves:
            target_impact = w.spawn_tick + impact_offset_cs
            launch_tick = max(0, target_impact - COB_FLIGHT_CS)

            if w.wave_index in ice_waves:
                # Ice-shroom full-board freeze + Cherry/Jalapeno clear to stall wave timer and align cob cycles
                ice_tick = max(0, w.spawn_tick + ice_lead_offset_cs - ICE_WAKE_DELAY_CS)
                if ice_tick >= ice_ready:
                    add(ice_tick, {"action": "ice_shroom", "row": 2, "col": 6.5, "wave_index": w.wave_index})
                    ice_ready = ice_tick + ICE_COOLDOWN_CS
                ch_tick = max(0, w.spawn_tick + impact_offset_cs + 10 - CHERRY_FUSE_CS)
                if ch_tick >= cherry_ready:
                    add(ch_tick, {"action": "cherry_bomb", "row": 1, "col": round(col_aim, 2), "wave_index": w.wave_index})
                    cherry_ready = ch_tick + CHERRY_COOLDOWN_CS
                jl_tick = max(0, w.spawn_tick + impact_offset_cs + 20 - JALAPENO_FUSE_CS)
                if jl_tick >= jala_ready:
                    add(jl_tick, {"action": "jalapeno", "row": 5, "col": round(col_aim, 2), "wave_index": w.wave_index})
                    jala_ready = jl_tick + JALAPENO_COOLDOWN_CS
                continue

            if w.wave_index in ash_waves:
                # Pre-flag wave: fire a cob pair if >=4 cobs are ready, otherwise conserve Pair 3 for the Flag Huge Wave
                ready_now = sum(1 for r in cob_ready if r <= launch_tick)
                if ready_now >= 4:
                    schedule_cob_pair(launch_tick, col_aim, w.wave_index)
                else:
                    # Half-salvo + reactive ash backup while keeping Pair 3 primed for Flag Huge Wave
                    slot = next((i for i, r in enumerate(cob_ready) if r <= launch_tick), None)
                    if slot is not None:
                        add(
                            launch_tick,
                            {"action": "cob", "slot": slot, "row": 1, "col": round(col_aim, 2), "wave_index": w.wave_index},
                        )
                        cob_ready[slot] = launch_tick + COB_RECHARGE_CS
                    ch_tick = max(0, w.spawn_tick + impact_offset_cs + 10 - CHERRY_FUSE_CS)
                    if ch_tick >= cherry_ready:
                        add(ch_tick, {"action": "cherry_bomb", "row": 4, "col": round(col_aim, 2), "wave_index": w.wave_index})
                        cherry_ready = ch_tick + CHERRY_COOLDOWN_CS
                    jl_tick = max(0, w.spawn_tick + impact_offset_cs + 20 - JALAPENO_FUSE_CS)
                    if jl_tick >= jala_ready:
                        add(jl_tick, {"action": "jalapeno", "row": 5, "col": round(col_aim, 2), "wave_index": w.wave_index})
                        jala_ready = jl_tick + JALAPENO_COOLDOWN_CS
                continue

            fired = schedule_cob_pair(launch_tick, col_aim, w.wave_index)

            if w.is_flag:
                # Huge Flag Waves (Wave 10 & Wave 20): Double-Cob + Ice (W20) + Doom + Cherry/Jalapeno + follow-up Double-Cob
                ice_tick = max(0, w.spawn_tick + ice_lead_offset_cs - ICE_WAKE_DELAY_CS)
                if ice_tick >= ice_ready:
                    add(ice_tick, {"action": "ice_shroom", "row": 2, "col": 6.5, "wave_index": w.wave_index})
                    ice_ready = ice_tick + ICE_COOLDOWN_CS
                doom_tick = max(0, w.spawn_tick + impact_offset_cs + 35 - DOOM_WAKE_DELAY_CS)
                if doom_tick >= doom_ready:
                    add(doom_tick, {"action": "doom_shroom", "row": 2, "col": round(col_aim - 0.2, 2), "wave_index": w.wave_index})
                    doom_ready = doom_tick + DOOM_COOLDOWN_CS
                ch_tick = max(0, w.spawn_tick + impact_offset_cs + 15 - CHERRY_FUSE_CS)
                if ch_tick >= cherry_ready:
                    add(ch_tick, {"action": "cherry_bomb", "row": 4, "col": round(col_aim - 0.1, 2), "wave_index": w.wave_index})
                    cherry_ready = ch_tick + CHERRY_COOLDOWN_CS
                jl_tick = max(0, w.spawn_tick + impact_offset_cs + 25 - JALAPENO_FUSE_CS)
                if jl_tick >= jala_ready:
                    add(jl_tick, {"action": "jalapeno", "row": 0, "col": round(col_aim, 2), "wave_index": w.wave_index})
                    jala_ready = jl_tick + JALAPENO_COOLDOWN_CS
                # Follow-up synchronized double-cob salvo to finish Flag Wave Giga-Gargantuars
                followup_launch = max(0, w.spawn_tick + 780 - COB_FLIGHT_CS)
                schedule_cob_pair(followup_launch, max(6.6, col_aim - 0.8), w.wave_index)
            elif fired < 2:
                ice_tick = max(0, w.spawn_tick + ice_lead_offset_cs - ICE_WAKE_DELAY_CS)
                if ice_tick >= ice_ready:
                    add(ice_tick, {"action": "ice_shroom", "row": 2, "col": 6.5, "wave_index": w.wave_index})
                    ice_ready = ice_tick + ICE_COOLDOWN_CS
                ch_tick = max(0, w.spawn_tick + impact_offset_cs + 10 - CHERRY_FUSE_CS)
                if ch_tick >= cherry_ready:
                    add(ch_tick, {"action": "cherry_bomb", "row": 1, "col": round(col_aim, 2), "wave_index": w.wave_index})
                    cherry_ready = ch_tick + CHERRY_COOLDOWN_CS
        return plan
    if scenario.num_cobs > 0:
        # P6-style paired cob rhythm with 3475 cs recharge tracking
        cob_ready = [0] * scenario.num_cobs
        ice_ready = 0
        doom_ready = 0
        cherry_ready = 0

        for w in scenario.waves:
            target_impact = w.spawn_tick + impact_offset_cs
            launch_tick = max(0, target_impact - COB_FLIGHT_CS)

            # Prefer paired cob coverage on upper (row 1 -> covers 0,1,2) and lower (row 4 -> covers 3,4,5)
            fired_count = 0
            for target_row in (1, 4):
                slot = next((i for i, r in enumerate(cob_ready) if r <= launch_tick), None)
                if slot is not None:
                    add(
                        launch_tick,
                        {
                            "action": "cob",
                            "slot": slot,
                            "row": target_row,
                            "col": col_aim,
                            "wave_index": w.wave_index,
                        },
                    )
                    cob_ready[slot] = launch_tick + COB_RECHARGE_CS
                    fired_count += 1

            # Flag wave or uncovered wave: layer Ice-shroom / Doom / Cherry aligned to impact window
            if w.is_flag or fired_count < 2:
                ice_tick = max(0, w.spawn_tick + ice_lead_offset_cs - ICE_WAKE_DELAY_CS)
                if ice_tick >= ice_ready:
                    add(ice_tick, {"action": "ice_shroom", "row": 2, "col": 6.5, "wave_index": w.wave_index})
                    ice_ready = ice_tick + ICE_COOLDOWN_CS
                doom_tick = max(0, w.spawn_tick + impact_offset_cs + 30 - DOOM_WAKE_DELAY_CS)
                if doom_tick >= doom_ready:
                    add(doom_tick, {"action": "doom_shroom", "row": 2, "col": col_aim - 0.3, "wave_index": w.wave_index})
                    doom_ready = doom_tick + DOOM_COOLDOWN_CS
                elif w.is_flag:
                    ch_tick = max(0, w.spawn_tick + impact_offset_cs + 10 - CHERRY_FUSE_CS)
                    if ch_tick >= cherry_ready:
                        add(ch_tick, {"action": "cherry_bomb", "row": 4, "col": col_aim - 0.2, "wave_index": w.wave_index})
                        cherry_ready = ch_tick + CHERRY_COOLDOWN_CS
    else:
        # No-Cob ch6 / I3 ice-dominant rhythm: rotate Ice-shroom + Doom + Cherry + Jalapeno
        ice_ready = 0
        doom_ready = 0
        cherry_ready = 0
        jala_ready = 0

        for w in scenario.waves:
            # Schedule Ice-shroom so wake+freeze lands inside wave window to stop Jack-in-the-box early
            ice_tick = max(0, w.spawn_tick + ice_lead_offset_cs - ICE_WAKE_DELAY_CS)
            if ice_tick >= ice_ready:
                add(ice_tick, {"action": "ice_shroom", "row": 2, "col": 6.5, "wave_index": w.wave_index})
                ice_ready = ice_tick + ICE_COOLDOWN_CS

            has_garg = any(z in ("gargantuar", "giga_gargantuar") for _, z, _ in w.spawns)
            has_jack = any(z == "jack_in_box" for _, z, _ in w.spawns)
            if has_garg or has_jack or w.is_flag:
                doom_tick = max(0, w.spawn_tick + impact_offset_cs - DOOM_WAKE_DELAY_CS)
                cherry_tick = max(0, w.spawn_tick + impact_offset_cs - CHERRY_FUSE_CS)
                jala_tick = max(0, w.spawn_tick + impact_offset_cs - JALAPENO_FUSE_CS)
                if doom_tick >= doom_ready and (w.is_flag or w.wave_index in (0, 6)):
                    add(doom_tick, {"action": "doom_shroom", "row": 2, "col": col_aim, "wave_index": w.wave_index})
                    doom_ready = doom_tick + DOOM_COOLDOWN_CS
                elif cherry_tick >= cherry_ready:
                    # Target row with most threats in wave
                    counts = {r: 0 for r in range(ROWS)}
                    for r, z, _ in w.spawns:
                        counts[r] += 3 if z in ("jack_in_box", "gargantuar", "giga_gargantuar") else 1
                    best_r = max((1, 4), key=lambda rr: sum(counts.get(rr + d, 0) for d in (-1, 0, 1)))
                    add(cherry_tick, {"action": "cherry_bomb", "row": best_r, "col": col_aim, "wave_index": w.wave_index})
                    cherry_ready = cherry_tick + CHERRY_COOLDOWN_CS
                elif jala_tick >= jala_ready:
                    heavy_row = max(
                        range(ROWS),
                        key=lambda rr: sum(
                            3 if z in ("jack_in_box", "gargantuar", "giga_gargantuar") else 1
                            for r, z, _ in w.spawns
                            if r == rr
                        ),
                    )
                    add(jala_tick, {"action": "jalapeno", "row": heavy_row, "col": col_aim, "wave_index": w.wave_index})
                    jala_ready = jala_tick + JALAPENO_COOLDOWN_CS

    return plan


def make_timing_search_policy(level_id: str, seed: int = 42) -> tuple[Callable[[PvZRhythmMicroEnv], list[dict[str, Any]]], dict[str, Any]]:
    """Deterministic grid search over (impact_offset_cs, ice_lead_offset_cs, col_aim)."""
    scenario = get_scenario(level_id, seed=seed)
    candidates = [
        (imp, ice, col)
        for imp in (100, 140, 180)
        for ice in (70, 120)
        for col in (7.4, 7.9)
    ]

    best_key: tuple[float, float, int] | None = None
    best_params: dict[str, Any] = {}
    best_plan: dict[int, list[dict[str, Any]]] = {}

    for imp, ice, col in candidates:
        plan = _build_schedule_plan(scenario, imp, ice, col)
        sim = PvZRhythmMicroEnv(level_id, seed=seed)
        while not sim.done:
            sim.step(plan.get(sim.tick))
        s = sim.summary()
        key = (s["score"], s["sun_remaining"], -s["tick_cs"])
        if best_key is None or key > best_key:
            best_key = key
            best_params = {
                "impact_offset_cs": imp,
                "ice_lead_offset_cs": ice,
                "col_aim": col,
                "candidates_evaluated": len(candidates),
            }
            best_plan = plan

    def policy(env: PvZRhythmMicroEnv) -> list[dict[str, Any]]:
        acts = list(best_plan.get(env.tick, []))
        # Reactive safety net only if a zombie breaches near defense line
        if not acts:
            danger = [z for z in env.zombies if z.hp > 0 and z.x <= env.scenario.defense_line_x + 0.9]
            if danger:
                d = min(danger, key=lambda z: z.x)
                if env.can_use_instant("jalapeno"):
                    acts.append({"action": "jalapeno", "row": d.row, "col": 6.0, "wave_index": d.wave_index})
                elif env.can_use_instant("cherry_bomb"):
                    acts.append({"action": "cherry_bomb", "row": d.row, "col": max(5.0, d.x), "wave_index": d.wave_index})
        return acts

    return policy, best_params


def run_and_verify(
    level_id: str,
    agent_id: str,
    policy_fn: Callable[[PvZRhythmMicroEnv], list[dict[str, Any]]],
    seed: int = 42,
    commit_sha: str = "a2d7705ab61085669e2c7aa92de686a13f97134e",
    solver_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    def execute() -> tuple[list[dict[str, Any]], dict[str, Any], str]:
        env = PvZRhythmMicroEnv(level_id, seed=seed)
        recorded: list[dict[str, Any]] = []
        while not env.done:
            acts = policy_fn(env)
            accepted: list[dict[str, Any]] = []
            for act in acts:
                if act.get("action") == "cob" and env.can_fire_cob(act.get("slot")):
                    accepted.append(act)
                elif act.get("action") in INSTANTS and env.can_use_instant(act["action"]):
                    accepted.append(act)
            if accepted:
                for act in accepted:
                    rec = {"tick_cs": env.tick, **act}
                    recorded.append(rec)
            env.step(accepted if accepted else None)
        summary = env.summary()
        digest = env.state_digest()
        return recorded, summary, digest

    a1, s1, d1 = execute()
    a2, s2, d2 = execute()
    assert a1 == a2 and s1 == s2 and d1 == d2, f"Determinism failure on {level_id}/{agent_id}"

    extra = dict(s1)
    if solver_meta:
        extra["solver_meta"] = solver_meta

    replay_payload = {
        "schema_version": "1.0",
        "game_id": "pvz_rhythm_micro",
        "commit_sha": commit_sha,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": TICK_HZ,
        "actions": a1,
        "final_score": float(s1["score"]),
        "frames_or_moves": int(s1["tick_cs"]),
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{d1}",
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "notes": (
            f"Double-run SHA-256 verified pvz_rhythm_micro run ({level_id}, {agent_id}, "
            f"rhythm={s1['rhythm_label']}, zero_loss={s1['zero_loss']})."
        ),
        "extra": extra,
    }
    return replay_payload


def main() -> int:
    repo_root = Path(__file__).resolve().parents[2]
    out_dir = repo_root / "submissions" / "runs"
    out_dir.mkdir(parents=True, exist_ok=True)

    results = []
    for level_id in ("pe_p6_cycle", "no_cob_ch6_ice"):
        opt_policy, opt_meta = make_timing_search_policy(level_id, seed=42)
        for agent_id, fn, meta in (
            ("baseline_reactive", baseline_reactive_policy, None),
            ("timing_search", opt_policy, opt_meta),
        ):
            replay = run_and_verify(level_id, agent_id, fn, seed=42, solver_meta=meta)
            out_path = out_dir / f"pvz_rhythm_{level_id}__{agent_id}_seed42.json"
            out_path.write_text(json.dumps(replay, indent=2), encoding="utf-8")
            ex = replay["extra"]
            results.append(
                {
                    "file": str(out_path.relative_to(repo_root)),
                    "level_id": level_id,
                    "agent_id": agent_id,
                    "won": ex["won"],
                    "zero_loss": ex["zero_loss"],
                    "kills": ex["kills"],
                    "total_spawned": ex["total_spawned"],
                    "window_hits": ex["window_hits"],
                    "plants_lost": ex["plants_lost"],
                    "lawnmowers_lost": ex["lawnmowers_lost"],
                    "cob_shots": ex["cob_shots"],
                    "ice_activations": ex["ice_activations"],
                    "instant_uses": ex["instant_uses"],
                    "sun_spent": ex["sun_spent"],
                    "sun_remaining": ex["sun_remaining"],
                    "tick_cs": ex["tick_cs"],
                    "score": replay["final_score"],
                    "determinism_hash": replay["determinism_hash"],
                }
            )
    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

import { runTasV3 } from './solver_v3.mjs';

const configs = [
  { id: 'c0_base', opts: {} },
  { id: 'c1_lzkite', opts: { lzKiteOnly: true } },
  { id: 'c2_def_tight', opts: { lzKiteOnly: true, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 90, defMaxFightCount: 2 } },
  { id: 'c3_def_hold', opts: { lzKiteOnly: true, defEscapeDist: 4.5, defEscapeCount: 5, defEscapeTimer: 55, defMaxFightCount: 4 } },
  { id: 'c4_early_t2_fast', opts: { lzKiteOnly: true, farmT1TimeLimit: 180, forceDefenseTime: 360, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
  { id: 'c5_no_t2_wait', opts: { lzKiteOnly: true, buyTier2: true, farmForTier2AfterHunt: false, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
  { id: 'c6_t1_fast', opts: { lzKiteOnly: true, buyTier2: false, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
  { id: 'c7_aggro_kite', opts: { lzKiteOnly: true, engageRangeGo: 16, kiteSprintDist: 8.5, defEscapeDist: 6.2, defEscapeCount: 3, defEscapeTimer: 85 } },
  { id: 'c8_def_outer22', opts: { lzKiteOnly: true, defOuterR: 22, defInnerR: 8.0, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 85 } },
  { id: 'c9_burst_tight', opts: { lzKiteOnly: true, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
  { id: 'c10_hunt_close', opts: { lzKiteOnly: true, huntMinDist: 12, huntMaxDist: 20, engageRangeGo: 20, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
  { id: 'c11_def_first', opts: { lzKiteOnly: true, defFirst: true, buyTier2: true, defEscapeDist: 6.0, defEscapeCount: 3, defEscapeTimer: 80 } },
];

const targetId = process.argv[2];
const list = targetId ? configs.filter((c) => c.id === targetId) : configs;

for (const c of list) {
  const out = {};
  for (const seed of [42, 99]) {
    const t0 = Date.now();
    const r = runTasV3(seed, c.opts);
    const s = r.summary;
    out[`s${seed}`] = {
      out: s.outcome,
      t: Number(s.sim_time.toFixed(1)),
      T: s.rifle_tier,
      c: s.contracts_done,
      def: `${s.defense_status}:${s.defense_progress.toFixed(2)}`,
      hunt: s.hunt_status,
      ex: s.extraction_state,
      hp: s.hp,
      ar: s.armor,
      pl: s.plates,
      k: s.kills,
      hs: s.headshots,
      $: s.salvage_earned,
      cr: s.crates_looted,
      acc: s.shots ? `${s.hits}/${s.shots}` : '0/0',
      ms: Date.now() - t0,
    };
  }
  console.log(c.id, JSON.stringify(out));
}

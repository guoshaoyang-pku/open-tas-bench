import { runTasV3 } from './solver_v3.mjs';

const configs = [
  { id: 'b0_run0_t2', opts: { lzKiteOnly: true, engageRangeGo: 0, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b1_run5_t2', opts: { lzKiteOnly: true, engageRangeGo: 5, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b2_run8_t2', opts: { lzKiteOnly: true, engageRangeGo: 8, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b3_run12_t2', opts: { lzKiteOnly: true, engageRangeGo: 12, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b4_run0_t1', opts: { lzKiteOnly: true, buyTier2: false, engageRangeGo: 0, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b5_run5_t1', opts: { lzKiteOnly: true, buyTier2: false, engageRangeGo: 5, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b6_run0_t2_hold', opts: { lzKiteOnly: true, engageRangeGo: 0, defEscapeDist: 4.5, defEscapeCount: 5, defEscapeTimer: 45, defMaxFightCount: 4, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b7_run0_t2_kite', opts: { lzKiteOnly: true, engageRangeGo: 0, defEscapeDist: 6.5, defEscapeCount: 3, defEscapeTimer: 60, defMaxFightCount: 2, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b8_run5_t2_def1', opts: { lzKiteOnly: true, defFirst: true, engageRangeGo: 5, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b9_run0_t2_def1', opts: { lzKiteOnly: true, defFirst: true, engageRangeGo: 0, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b10_run0_t2_fast', opts: { lzKiteOnly: true, engageRangeGo: 0, farmForTier2AfterHunt: false, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'b11_run0_t2_burst6', opts: { lzKiteOnly: true, engageRangeGo: 0, burstMod: 6, burstOn: 4, fireErrMid: 0.035, fireErrFar: 0.02 } },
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

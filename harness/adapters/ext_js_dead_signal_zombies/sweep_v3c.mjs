import { runTasV3 } from './solver_v3.mjs';

const configs = [
  { id: 'c0_r12_t2', opts: { lzKiteOnly: true, engageRangeGo: 12, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c1_r16_t2', opts: { lzKiteOnly: true, engageRangeGo: 16, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c2_r20_t2', opts: { lzKiteOnly: true, engageRangeGo: 20, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c3_r8_t2', opts: { lzKiteOnly: true, engageRangeGo: 8, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c4_r12_t2_hold', opts: { lzKiteOnly: true, engageRangeGo: 12, defEscapeDist: 3.8, defEscapeCount: 6, defEscapeTimer: 35, defMaxFightCount: 5, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c5_r12_t2_kite', opts: { lzKiteOnly: true, engageRangeGo: 12, defEscapeDist: 5.0, defEscapeCount: 4, defEscapeTimer: 50, defMaxFightCount: 3, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c6_r12_t2_fast', opts: { lzKiteOnly: true, engageRangeGo: 12, farmForTier2AfterHunt: false, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c7_r12_t1', opts: { lzKiteOnly: true, engageRangeGo: 12, buyTier2: false, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c8_r16_t2_auto', opts: { lzKiteOnly: true, engageRangeGo: 16, burstMod: 4, burstOn: 3, fireErrMid: 0.04, fireErrFar: 0.025 } },
  { id: 'c9_r12_t2_auto', opts: { lzKiteOnly: true, engageRangeGo: 12, burstMod: 4, burstOn: 3, fireErrMid: 0.04, fireErrFar: 0.025 } },
  { id: 'c10_r12_t2_nolk', opts: { lzKiteOnly: false, engageRangeGo: 12, burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 } },
  { id: 'c11_r12_t2_b6', opts: { lzKiteOnly: true, engageRangeGo: 12, burstMod: 6, burstOn: 4, fireErrMid: 0.036, fireErrFar: 0.022, defEscapeDist: 4.2, defEscapeCount: 5, defEscapeTimer: 40 } },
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

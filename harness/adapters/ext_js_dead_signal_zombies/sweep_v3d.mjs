import { runTasV3 } from './solver_v3.mjs';

const configs = [];
const ranges = [16, 20, 26, 34];
const kites = [6.5, 8.2];
const bursts = [
  { name: 'b8_4', burstMod: 8, burstOn: 4, fireErrMid: 0.032, fireErrFar: 0.018 },
  { name: 'b10_4', burstMod: 10, burstOn: 4, fireErrMid: 0.03, fireErrFar: 0.018 },
  { name: 'b6_4', burstMod: 6, burstOn: 4, fireErrMid: 0.038, fireErrFar: 0.022 },
  { name: 'b12_5', burstMod: 12, burstOn: 5, fireErrMid: 0.028, fireErrFar: 0.016 },
];

let idx = 0;
for (const r of ranges) {
  for (const k of kites) {
    for (const b of bursts) {
      configs.push({
        id: `d${idx++}_r${r}_k${k}_${b.name}`,
        opts: {
          lzKiteOnly: true,
          buyTier1: true,
          buyTier2: true,
          engageRangeGo: r,
          kiteSprintDist: k,
          burstMod: b.burstMod,
          burstOn: b.burstOn,
          fireErrMid: b.fireErrMid,
          fireErrFar: b.fireErrFar,
          defEscapeDist: 5.0,
          defEscapeCount: 4,
          defEscapeTimer: 55,
          defMaxFightCount: 3,
        },
      });
    }
  }
}

const targetId = process.argv[2];
if (targetId === '--list') {
  console.log(configs.map((c) => c.id).join('\n'));
  process.exit(0);
}
const list = targetId ? configs.filter((c) => c.id === targetId) : configs;

for (const c of list) {
  const out = {};
  for (const seed of [42, 99]) {
    const t0 = Date.now();
    const r = runTasV3(seed, c.opts);
    const s = r.summary;
    const victoryBonus = s.outcome === 'victory' ? 10000 : 0;
    const score = victoryBonus + s.contracts_done * 2000 + s.kills * 100 + s.headshots * 50 + s.crates_looted * 150 + Math.floor(s.salvage_earned * 0.5) + (s.outcome === 'victory' ? Math.max(0, Math.round((900 - s.sim_time) * 2)) : 0) + Math.round(Math.max(0, s.hp) * 5);
    out[`s${seed}`] = {
      out: s.outcome,
      sc: score,
      t: Number(s.sim_time.toFixed(1)),
      T: s.rifle_tier,
      c: s.contracts_done,
      def: `${s.defense_status}:${s.defense_progress.toFixed(2)}`,
      hunt: s.hunt_status,
      ex: s.extraction_state,
      k: s.kills,
      hs: s.headshots,
      $: s.salvage_earned,
      cr: s.crates_looted,
      acc: s.shots ? `${s.hits}/${s.shots}` : '0/0',
    };
  }
  console.log(c.id, JSON.stringify(out));
}

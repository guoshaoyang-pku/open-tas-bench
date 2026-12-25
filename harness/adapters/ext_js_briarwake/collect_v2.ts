import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { loadUpstream, replayActions, verifyDoubleRun } from './adapter.ts'

const IN_DIR = process.env.V2_IN_DIR ?? '/tmp/open-tas-ext-batch38-work/runs_v2'
const OUT_DIR = process.env.V2_OUT_DIR ?? '/tmp/open-tas-ext-batch38-work/final_v2'
const V1_SUMMARY = path.join(path.dirname(new URL(import.meta.url).pathname), 'summary.json')
const OUT_SUMMARY = path.join(path.dirname(new URL(import.meta.url).pathname), 'summary_v2.json')

async function main() {
  const mods = await loadUpstream()
  const v1 = JSON.parse(readFileSync(V1_SUMMARY, 'utf8'))
  const files = readdirSync(IN_DIR).filter((f) => f.endsWith('.json'))
  const subs = files.map((f) => ({
    file: f,
    data: JSON.parse(readFileSync(path.join(IN_DIR, f), 'utf8')),
  }))

  const report: any[] = []
  for (const seed of [42, 99]) {
    const v1Row = v1.runs.find((r: any) => r.seed === seed).tas_optimal
    const eligible = subs.filter(
      (s) =>
        s.data.rng_seed === seed &&
        s.data.extra?.waves_cleared === 3 &&
        s.data.extra?.deaths === 0 &&
        s.data.extra?.solved === true
    )
    if (eligible.length === 0) {
      throw new Error(`No eligible 3/3 0-death v2 run found for seed ${seed}`)
    }

    const bestFast = [...eligible].sort(
      (a, b) => a.data.frames_or_moves - b.data.frames_or_moves || b.data.score - a.data.score
    )[0]
    const bestScore = [...eligible].sort(
      (a, b) => b.data.score - a.data.score || a.data.frames_or_moves - b.data.frames_or_moves
    )[0]

    const picks = [
      { label: 'tas_v2_fast', pick: bestFast },
      ...(bestScore.data.determinism_hash !== bestFast.data.determinism_hash
        ? [{ label: 'tas_v2_score', pick: bestScore }]
        : []),
    ]

    const outPicks: any[] = []
    for (const { label, pick } of picks) {
      const d = pick.data
      const r1 = replayActions(mods, seed, d.actions, {
        gameMode: d.extra?.game_mode ?? 'classic',
        targetWaves: d.extra?.target_waves ?? 3,
      })
      verifyDoubleRun(mods, r1)
      if (
        r1.determinismHash !== d.determinism_hash ||
        r1.actionsSha256 !== d.extra.actions_sha256 ||
        r1.score !== d.score ||
        r1.framesOrMoves !== d.frames_or_moves ||
        r1.wavesCleared !== 3 ||
        r1.deaths !== 0
      ) {
        throw new Error(`Verification mismatch for ${label} seed=${seed} (${pick.file})`)
      }

      const outName = `ext_js_briarwake_${label}_seed${seed}.json`
      const { score: _dropScore, ...rest } = d
      const cleanSub = {
        ...rest,
        final_score: r1.score,
        agent_id: label,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes: `v2 (${label}): waves_cleared=${r1.wavesCleared}/3, deaths=0, lives=${r1.livesRemaining}, shots=${r1.shotsFired}, powerups=${r1.powerUpsCollected}, frames=${r1.framesOrMoves} (delta vs v1: ${r1.framesOrMoves - v1Row.frames_or_moves}), score=${r1.score} (delta vs v1: ${r1.score - v1Row.score})`,
      }
      writeFileSync(path.join(OUT_DIR, outName), JSON.stringify(cleanSub, null, 2))
      outPicks.push({
        agent_id: label,
        file: outName,
        source_candidate: pick.file,
        waves_cleared: r1.wavesCleared,
        deaths: r1.deaths,
        lives_remaining: r1.livesRemaining,
        frames_or_moves: r1.framesOrMoves,
        score: r1.score,
        shots_fired: r1.shotsFired,
        powerups_collected: r1.powerUpsCollected,
        wave_clear_ticks: r1.waveClearTicks,
        determinism_hash: r1.determinismHash,
        actions_sha256: r1.actionsSha256,
        verified_double_run: true,
        delta_vs_v1: {
          frames_or_moves: r1.framesOrMoves - v1Row.frames_or_moves,
          score: r1.score - v1Row.score,
          deaths: r1.deaths - v1Row.deaths,
          waves_cleared: r1.wavesCleared - v1Row.waves_cleared,
        },
        solver_params: d.extra.solver_params,
      })
    }

    report.push({
      seed,
      v1: {
        file: v1Row.file,
        frames_or_moves: v1Row.frames_or_moves,
        score: v1Row.score,
        deaths: v1Row.deaths,
        waves_cleared: v1Row.waves_cleared,
        wave_clear_ticks: v1Row.wave_clear_ticks,
        determinism_hash: v1Row.determinism_hash,
        actions_sha256: v1Row.actions_sha256,
      },
      v2_candidates_checked: eligible.length,
      v2_selected: outPicks,
    })
  }

  writeFileSync(
    OUT_SUMMARY,
    JSON.stringify(
      {
        game_id: 'ext_js_briarwake',
        level_id: 'classic_3waves_0death_fast',
        generated_at: new Date().toISOString(),
        runs: report,
      },
      null,
      2
    )
  )
  console.log(JSON.stringify(report, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

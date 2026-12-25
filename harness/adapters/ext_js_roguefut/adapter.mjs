import crypto from 'node:crypto';
import * as rf from './core_bundle.mjs';

export function sha256(str) {
  return `sha256:${crypto.createHash('sha256').update(str).digest('hex')}`;
}

export function computeScore(resumen) {
  const matchesWon = resumen?.partidosGanados ?? 0;
  const divisionsCleared = resumen?.divisionesSuperadas ?? 0;
  const totalGoals = resumen?.golesTotales ?? 0;
  const totalPeligro = Math.round(resumen?.peligroAcumulado ?? 0);
  return matchesWon * 1000 + divisionsCleared * 2500 + totalGoals * 10 + totalPeligro;
}

export function replayAndHash(scenario, actions) {
  const verification = rf.verifyRun({
    versionContenido: rf.CONTENT_VERSION,
    versionReglas: rf.RULES_VERSION,
    semilla: scenario.runSeed,
    esRetoDiario: false,
    decisiones: actions,
  });

  if (!verification.valida) {
    throw new Error(
      `Upstream verifyRun FAILED for ${scenario.id}: ${verification.motivoInvalidez} (at decision ${verification.decisionesValidadas})`
    );
  }

  const res = verification.resumenVerificado;
  const st = verification.finalRunState;
  const solved = Boolean(st?.hasContinentalTrophy || res.divisionesSuperadas >= 4);
  const finalScore = computeScore(res);

  const canonicalState = JSON.stringify({
    runSeed: scenario.runSeed,
    rulesVersion: rf.RULES_VERSION,
    contentVersion: rf.CONTENT_VERSION,
    upstreamHash: verification.hashCriptografico,
    phase: res.faseFinal,
    division: st?.division ?? null,
    matchNumber: st?.matchNumber ?? null,
    matchesWon: res.partidosGanados,
    divisionsCleared: res.divisionesSuperadas,
    totalGoals: res.golesTotales,
    totalPeligro: Number((res.peligroAcumulado ?? 0).toFixed(4)),
    hasContinentalTrophy: Boolean(st?.hasContinentalTrophy),
    lives: st?.lives ?? null,
    coins: st?.coins ?? null,
    formation: st?.formation ?? scenario.formation,
    perks: (st?.perks ?? []).map((p) => p.id),
    solved,
    finalScore,
    decisionesValidadas: verification.decisionesValidadas,
  });

  const actionsSha256 = sha256(JSON.stringify(actions));
  const stateSha256 = sha256(canonicalState);
  const determinismHash = sha256(`${actionsSha256}:${stateSha256}`);

  return {
    solved,
    finalScore,
    totalActions: actions.length,
    matchesWon: res.partidosGanados,
    divisionsCleared: res.divisionesSuperadas,
    totalGoals: res.golesTotales,
    totalPeligro: Number((res.peligroAcumulado ?? 0).toFixed(2)),
    finalPhase: res.faseFinal,
    finalDivision: st?.division ?? null,
    finalMatchNumber: st?.matchNumber ?? null,
    finalFormation: st?.formation ?? scenario.formation,
    finalLives: st?.lives ?? null,
    finalCoins: st?.coins ?? null,
    finalPerks: (st?.perks ?? []).map((p) => p.id),
    upstreamHash: verification.hashCriptografico,
    upstreamValid: verification.valida,
    decisionesValidadas: verification.decisionesValidadas,
    actionsSha256,
    stateSha256,
    determinismHash,
  };
}

export function doubleRunVerify(scenario, actions) {
  const run1 = replayAndHash(scenario, actions);
  const run2 = replayAndHash(scenario, actions);
  const match =
    run1.determinismHash === run2.determinismHash &&
    run1.actionsSha256 === run2.actionsSha256 &&
    run1.stateSha256 === run2.stateSha256 &&
    run1.upstreamHash === run2.upstreamHash &&
    run1.finalScore === run2.finalScore &&
    run1.solved === run2.solved;
  return { match, run1, run2 };
}

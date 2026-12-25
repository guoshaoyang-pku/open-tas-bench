import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
const ARTIFACTS_DIR = join(process.cwd(), 'artifacts');
export function saveFailingRun(log, result) {
    if (!existsSync(ARTIFACTS_DIR)) {
        mkdirSync(ARTIFACTS_DIR, {
            recursive: true
        });
    }
    const filename = `failing-seed-${log.seed}.json`;
    const path = join(ARTIFACTS_DIR, filename);
    const artifact = {
        ...log,
        _meta: {
            savedAt: new Date().toISOString(),
            divergedAt: result?.divergedAt ?? null,
            divergedTurn: result?.divergedTurn ?? null,
            eventsReplayed: result?.eventsReplayed ?? log.events.length
        }
    };
    writeFileSync(path, JSON.stringify(artifact, null, 2));
    return path;
}
export function loadArtifact(seed) {
    const path = join(ARTIFACTS_DIR, `failing-seed-${seed}.json`);
    if (!existsSync(path)) return null;
    const raw = require('fs').readFileSync(path, 'utf-8');
    return JSON.parse(raw);
}

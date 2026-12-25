import { createGame } from '../runtime/executor.mjs';
export function replayGame(log) {
    const faults = {
        bleedOffByOne: !!log.faults.bleedOffByOne,
        ignoreStun: !!log.faults.ignoreStun
    };
    const game = createGame({
        seed: log.seed,
        heroClass: log.heroClass,
        enemyType: log.enemyType,
        faults
    });
    let eventsReplayed = 0;
    for (const event of log.events){
        if (event.type === 'play_card') {
            game.playCard(event.cardId ?? '', event.targetId ?? '');
            eventsReplayed++;
            const mismatch = verifyHash(game.getState(), event.postStateHash);
            if (mismatch) {
                return {
                    success: false,
                    finalState: game.getState(),
                    eventsReplayed,
                    divergedAt: event,
                    divergedTurn: event.turn
                };
            }
        }
        if (event.type === 'turn_end') {
            game.endTurn();
            eventsReplayed++;
            const mismatch = verifyHash(game.getState(), event.postStateHash);
            if (mismatch) {
                return {
                    success: false,
                    finalState: game.getState(),
                    eventsReplayed,
                    divergedAt: event,
                    divergedTurn: event.turn
                };
            }
        }
    }
    return {
        success: true,
        finalState: game.getState(),
        eventsReplayed
    };
}
function hashState(state) {
    const str = JSON.stringify({
        hero: state.hero,
        enemies: state.enemies
    });
    let h = 0;
    for(let i = 0; i < str.length; i++){
        h = Math.imul(31, h) + str.charCodeAt(i) | 0;
    }
    return (h >>> 0).toString(16).slice(0, 6).padStart(6, '0');
}
function verifyHash(state, expected) {
    return hashState(state) !== expected;
}

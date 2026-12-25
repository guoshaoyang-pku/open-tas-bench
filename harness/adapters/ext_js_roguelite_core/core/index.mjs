export const ENGINE_VERSION = "0.2.0";

export { mulberry32,          } from "./rng/mulberry32.mjs";
export { deriveSeed, fnv1a } from "./rng/hash.mjs";

export {
  DIGIVOLVE_LEVEL,
  effectiveMaxHp,
  effectiveStat,
  MAX_LEVEL,
  MAX_STAT_STAGE,
  maxHpAt,
  naturalStageForLevel,
  staleStageMultiplier,
  stageMultiplier,
  statAt,
} from "./stats/stats.mjs";

export {
  attributeMultiplier,
  elementMultiplier,
  STAB_MULTIPLIER,
  totalMultiplier,
} from "./battle/effectiveness.mjs";
export { BASE_CRIT_CHANCE, computeDamage, CRIT_MULTIPLIER } from "./battle/damage.mjs";
export { bestMove, MOVE_UNLOCK_LEVEL } from "./battle/moveSelect.mjs";
export {
  FREEZE_CHANCE,
  POISON_CHANCE,
  POISON_DAMAGE_FRAC,
  statusForElement,
  THAW_CHANCE,
} from "./battle/status.mjs";
export {
  computeTeamTraits,
  traitMultiplierFor,
  TRAIT_TIER1_COUNT,
  TRAIT_TIER2_COUNT,
} from "./battle/traits.mjs";
export {
  HARD_STOP_ROUNDS,
  MAX_ROUNDS,
  OVERTIME_MULTIPLIER,
  simulateBattle,
} from "./battle/simulateBattle.mjs";

export { generateMap, TOTAL_LAYERS } from "./map/generateMap.mjs";

export {
  generateBossTeam,
  generateItemOptions,
  generateRareRecruitOption,
  generateRecruitOptions,
  generateRivalTeam,
  generateTradeOffer,
  generateWildTeam,
  makeInstance,
  recruitLevel,
  TOTAL_MAPS,
  wildLevel,
} from "./run/encounters.mjs";
export {
  acceptRareRecruit,
  digivolve,
  dismissEncounter,
  enterNode,
  equip,
  MAX_TEAM_SIZE,
  pickItem,
  recruit,
  reorderTeam,
  startRun,
  trade,
} from "./run/reducers.mjs";

export { runMassSimulation, simulateRun } from "./sim/simulateRun.mjs";
                                                               

export { buildGameData } from "./types/index.mjs";
             
              
               
                    
       
                  
            
           
          
          
           
                
          
           
           
       
                  
             
             
            
             
                 


//# sourceURL=index.mjs
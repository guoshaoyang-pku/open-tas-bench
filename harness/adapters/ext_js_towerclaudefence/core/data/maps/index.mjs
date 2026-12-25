import { blackwaterSluice } from './blackwater-sluice.mjs';
import { cinderForge } from './cinder-forge.mjs';
import { dustRidgeOutpost } from './dust-ridge-outpost.mjs';
import { hollowSpire } from './hollow-spire.mjs';
import { ossuaryDeep } from './ossuary-deep.mjs';
import { whiteoutRelay } from './whiteout-relay.mjs';
export const MAPS = {
    'dust-ridge-outpost': dustRidgeOutpost,
    'whiteout-relay': whiteoutRelay,
    'cinder-forge': cinderForge,
    'blackwater-sluice': blackwaterSluice,
    'hollow-spire': hollowSpire,
    'ossuary-deep': ossuaryDeep
};
export const MAP_LIST = [
    dustRidgeOutpost,
    whiteoutRelay,
    cinderForge,
    blackwaterSluice,
    hollowSpire,
    ossuaryDeep
];

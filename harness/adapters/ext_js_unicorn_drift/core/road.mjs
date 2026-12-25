
import { PAD_HALF, PAD_LEN } from './constants.mjs';
import { pads, wrapS } from './path.mjs';

export function onBoostPad(ps        , px        , ang        )         {
  const c = Math.cos(ang);
  const sn = Math.sin(ang);
  for (let i = 0; i < pads.length; i += 2) {
    const s0 = pads[i];
    const xc = pads[i + 1];
    for (let k = 0; k < 5; k++) {
      const lx = k ? (k & 1 ? 0.35 : -0.35) : 0;
      const lz = k ? (k < 3 ? 0.9 : -1.2) : 0;
      if (
        wrapS(ps + lz * c - lx * sn - s0) < PAD_LEN + 0.7 &&
        Math.abs(px + lx * c + lz * sn - xc) < PAD_HALF + 0.12
      ) {
        return i;
      }
    }
  }
  return -1;
}

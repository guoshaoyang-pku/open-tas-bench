// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/types.ts
function rngSeedFrom(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function createFx() {
  const events = [];
  return {
    events,
    emit(kind, payload, at) {
      events.push(at === void 0 ? { kind, payload } : { kind, payload, at });
    }
  };
}
var Fx = {
  DealCard: "card.fly",
  // {card, from:'stock'|'discard', to:`hand:${seat}`, dur}
  DrawCard: "card.draw",
  // {card, seat, from:'stock'|'discard'}
  DiscardCard: "card.discard",
  // {card, seat, to:'discard'}
  FlipCard: "card.flip",
  // {card, seat|'discard'}
  ShuffleStock: "stock.shuffle",
  // {}
  TurnRing: "turn.ring",
  // {seat}
  Knock: "burst.knock",
  // {seat}
  Blitz: "burst.blitz",
  // {seat, handValue}
  ChipLoss: "chip.loss",
  // {seat, livesLeft}
  ShowdownReveal: "showdown.reveal",
  // {seat, handValue}
  RoundEnd: "round.end"
  // {reason}
};
function actingSeats(phase) {
  if (phase.actors && phase.actors.length > 0) return phase.actors;
  return phase.actor === null ? [] : [phase.actor];
}
function isActingSeat(phase, seat) {
  return actingSeats(phase).includes(seat);
}
function stdDeck() {
  const suits = ["S", "H", "D", "C"];
  const suitNames = {
    S: "spades",
    H: "hearts",
    D: "diamonds",
    C: "clubs"
  };
  const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const cardIds = [];
  const faces = {};
  for (const s of suits) {
    for (let r = 0; r < ranks.length; r++) {
      const id = `${s}${r + 1}`;
      cardIds.push(id);
      faces[id] = {
        label: `${ranks[r]}${s}`,
        short: String(ranks[r]),
        suit: suitNames[s],
        rank: r + 1,
        color: s === "H" || s === "D" ? "red" : "black"
      };
    }
  }
  return { id: "std-52", cardIds, faces };
}
function defineGameCatalog(entry) {
  return entry;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/zones.ts
function removeFrom(zone, id) {
  const at = zone.indexOf(id);
  if (at < 0) return zone.slice();
  return [...zone.slice(0, at), ...zone.slice(at + 1)];
}
function shuffledIds(deck, rng) {
  return rng.shuffle(deck.cardIds);
}
function stableCardOrder(cards, compare) {
  return cards.map((card, index) => ({ card, index })).sort((left, right) => compare(left.card, right.card) || left.index - right.index).map(({ card }) => card);
}
var keepHandOrder = (cards) => [...cards];

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/veil.ts
var VEIL_HANDLE_PREFIX = "v#";
function isVeilHandle(value) {
  return typeof value === "string" && value.startsWith(VEIL_HANDLE_PREFIX);
}
function veilHandleIndex(value) {
  if (!isVeilHandle(value)) return null;
  const raw = value.slice(VEIL_HANDLE_PREFIX.length);
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) return null;
  return Number(raw);
}
function hasVeiledCard(cards) {
  return cards.some(isVeilHandle);
}
function substituteCardIds(value, mapping) {
  if (mapping.size === 0) return value;
  return substitute(value, mapping);
}
function substitute(value, mapping) {
  if (typeof value === "string") return mapping.get(value) ?? value;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    let changed2 = false;
    const next2 = value.map((entry) => {
      const mapped = substitute(entry, mapping);
      if (mapped !== entry) changed2 = true;
      return mapped;
    });
    return changed2 ? next2 : value;
  }
  const source = value;
  let changed = false;
  const next = {};
  for (const [key, entry] of Object.entries(source)) {
    const mapped = substitute(entry, mapping);
    if (mapped !== entry) changed = true;
    next[key] = mapped;
  }
  return changed ? next : value;
}
function stateContainsCardId(value, id) {
  const pending = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (typeof current === "string") {
      if (current === id) return true;
      continue;
    }
    if (current === null || typeof current !== "object") continue;
    if (Array.isArray(current)) {
      for (const entry of current) pending.push(entry);
      continue;
    }
    for (const entry of Object.values(current)) pending.push(entry);
  }
  return false;
}
function revealError(code, message) {
  return { code, message };
}
function validateReveals(state, reveals) {
  const handles = /* @__PURE__ */ new Set();
  const cards = /* @__PURE__ */ new Set();
  for (const reveal of reveals) {
    if (!Array.isArray(reveal) || reveal.length !== 2) {
      return revealError("bad-reveal", "each reveal must be a [handle, card] pair");
    }
    const [handle, card] = reveal;
    if (typeof handle !== "string" || typeof card !== "string" || card.length === 0) {
      return revealError("bad-reveal", "reveal entries must be card ids");
    }
    if (veilHandleIndex(handle) === null) {
      return revealError("not-a-handle", `${handle} is not a veil handle`);
    }
    if (isVeilHandle(card)) {
      return revealError("reveal-to-handle", `${handle} cannot be opened to another handle`);
    }
    if (handles.has(handle)) {
      return revealError("duplicate-reveal", `${handle} is opened twice in one move`);
    }
    if (cards.has(card)) {
      return revealError("duplicate-card", `${card} is revealed twice in one move`);
    }
    if (!stateContainsCardId(state, handle)) {
      return revealError("unknown-handle", `${handle} is not in play`);
    }
    if (stateContainsCardId(state, card)) {
      return revealError("card-already-open", `${card} is already visible at the table`);
    }
    handles.add(handle);
    cards.add(card);
  }
  return null;
}
function applyReveals(state, reveals) {
  if (reveals.length === 0) return state;
  return substituteCardIds(state, new Map(reveals));
}
function validateRecycle(state, recycle, minHandleIndex = 0) {
  const { retire, issue } = recycle;
  if (!Array.isArray(retire) || !Array.isArray(issue)) {
    return revealError("bad-recycle", "a recycle needs a retire list and an issue list");
  }
  if (retire.length === 0) {
    return revealError("empty-recycle", "a recycle must retire at least one card");
  }
  if (retire.length !== issue.length) {
    return revealError(
      "recycle-not-conserved",
      `retiring ${retire.length} cards cannot issue ${issue.length} handles`
    );
  }
  const seenCards = /* @__PURE__ */ new Set();
  for (const card of retire) {
    if (typeof card !== "string" || card.length === 0 || isVeilHandle(card)) {
      return revealError("bad-recycle", `${String(card)} is not a public card`);
    }
    if (seenCards.has(card)) {
      return revealError("duplicate-retire", `${card} is retired twice`);
    }
    if (!stateContainsCardId(state, card)) {
      return revealError("unknown-card", `${card} is not in play`);
    }
    seenCards.add(card);
  }
  const seenHandles = /* @__PURE__ */ new Set();
  for (const handle of issue) {
    const index = veilHandleIndex(handle);
    if (index === null) {
      return revealError("not-a-handle", `${String(handle)} is not a veil handle`);
    }
    if (index < minHandleIndex) {
      return revealError(
        "stale-handle",
        `${handle} reuses a handle from an earlier deck epoch (need index \u2265 ${minHandleIndex})`
      );
    }
    if (seenHandles.has(handle)) {
      return revealError("duplicate-handle", `${handle} is issued twice`);
    }
    if (stateContainsCardId(state, handle)) {
      return revealError("handle-in-use", `${handle} is already in play`);
    }
    seenHandles.add(handle);
  }
  return null;
}
function recycleSettled(state, recycle) {
  for (const card of recycle.retire) {
    if (stateContainsCardId(state, card)) {
      return revealError("retire-not-applied", `${card} is still on the table after the recycle`);
    }
  }
  for (const handle of recycle.issue) {
    if (!stateContainsCardId(state, handle)) {
      return revealError("issue-not-applied", `${handle} never reached the table`);
    }
  }
  return null;
}
function dealOrder(ctx, deck) {
  if (!ctx.deckOrder) return shuffledIds(deck, ctx.rng);
  if (ctx.deckOrder.length !== deck.cardIds.length) {
    throw new Error(
      `veiled deck order has ${ctx.deckOrder.length} entries, expected ${deck.cardIds.length}`
    );
  }
  return [...ctx.deckOrder];
}
var VEILED_REDEAL_PENDING = "no-veiled-deck";
function isVeiledDealPayload(payload) {
  if (payload === null || typeof payload !== "object") return false;
  const order = payload.deckOrder;
  return Array.isArray(order) && order.length > 0 && order.every((id) => typeof id === "string");
}
function resolveDeck(pack, config) {
  return typeof pack.deck === "function" ? pack.deck(config) : pack.deck;
}
function veilSupport(pack) {
  const mode = pack.publicSetup ?? "none";
  return {
    deck: (config) => resolveDeck(pack, config),
    redealMove: pack.redealMove,
    publicOpens: pack.publicOpens,
    selfOpens: pack.selfOpens,
    publicSetupFrom(seats, config) {
      if (mode === "none") return resolveDeck(pack, config).cardIds.length;
      const size = typeof pack.handSize === "function" ? pack.handSize(config, seats) : pack.handSize ?? 0;
      return seats * size;
    },
    publicSetupReady(opened, _seats, config) {
      if (mode === "none") return opened.length === 0;
      if (mode === "one") return opened.length === 1;
      return mode(opened, config);
    }
  };
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/seats.ts
function advanceSeat(from, seats, steps = 1, direction = 1) {
  if (!Number.isInteger(seats) || seats < 1) {
    throw new Error(`seat ring requires a positive seat count, got ${seats}`);
  }
  const offset = direction * steps;
  return ((from + offset) % seats + seats) % seats;
}
function seatOrder(start, seats) {
  if (seats <= 0) return [];
  return Array.from({ length: seats }, (_, step) => advanceSeat(start, seats, step));
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/generator/LinearCongruential.js
var MULTIPLIER = 214013;
var INCREMENT = 2531011;
var MASK = 4294967295;
var MASK_2 = (1 << 31) - 1;
var computeNextSeed = function(seed) {
  return seed * MULTIPLIER + INCREMENT & MASK;
};
var computeValueFromNextSeed = function(nextseed) {
  return (nextseed & MASK_2) >> 16;
};
var LinearCongruential32 = (function() {
  function LinearCongruential322(seed) {
    this.seed = seed;
  }
  LinearCongruential322.prototype.clone = function() {
    return new LinearCongruential322(this.seed);
  };
  LinearCongruential322.prototype.next = function() {
    var nextRng = new LinearCongruential322(this.seed);
    var out = nextRng.unsafeNext();
    return [out, nextRng];
  };
  LinearCongruential322.prototype.unsafeNext = function() {
    var s1 = computeNextSeed(this.seed);
    var v1 = computeValueFromNextSeed(s1);
    var s2 = computeNextSeed(s1);
    var v2 = computeValueFromNextSeed(s2);
    this.seed = computeNextSeed(s2);
    var v3 = computeValueFromNextSeed(this.seed);
    var vnext = v3 + (v2 + (v1 << 15) << 15);
    return vnext | 0;
  };
  LinearCongruential322.prototype.getState = function() {
    return [this.seed];
  };
  return LinearCongruential322;
})();
function fromState(state) {
  var valid = state.length === 1;
  if (!valid) {
    throw new Error("The state must have been produced by a congruential32 RandomGenerator");
  }
  return new LinearCongruential32(state[0]);
}
var congruential32 = Object.assign(function(seed) {
  return new LinearCongruential32(seed);
}, { fromState });

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/generator/MersenneTwister.js
var __read = function(o, n) {
  var m = typeof Symbol === "function" && o[Symbol.iterator];
  if (!m) return o;
  var i = m.call(o), r, ar = [], e;
  try {
    while ((n === void 0 || n-- > 0) && !(r = i.next()).done) ar.push(r.value);
  } catch (error3) {
    e = { error: error3 };
  } finally {
    try {
      if (r && !r.done && (m = i["return"])) m.call(i);
    } finally {
      if (e) throw e.error;
    }
  }
  return ar;
};
var __spreadArray = function(to, from, pack) {
  if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
    if (ar || !(i in from)) {
      if (!ar) ar = Array.prototype.slice.call(from, 0, i);
      ar[i] = from[i];
    }
  }
  return to.concat(ar || Array.prototype.slice.call(from));
};
var MersenneTwister = (function() {
  function MersenneTwister2(states, index) {
    this.states = states;
    this.index = index;
  }
  MersenneTwister2.twist = function(prev) {
    var mt = prev.slice();
    for (var idx = 0; idx !== MersenneTwister2.N - MersenneTwister2.M; ++idx) {
      var y_1 = (mt[idx] & MersenneTwister2.MASK_UPPER) + (mt[idx + 1] & MersenneTwister2.MASK_LOWER);
      mt[idx] = mt[idx + MersenneTwister2.M] ^ y_1 >>> 1 ^ -(y_1 & 1) & MersenneTwister2.A;
    }
    for (var idx = MersenneTwister2.N - MersenneTwister2.M; idx !== MersenneTwister2.N - 1; ++idx) {
      var y_2 = (mt[idx] & MersenneTwister2.MASK_UPPER) + (mt[idx + 1] & MersenneTwister2.MASK_LOWER);
      mt[idx] = mt[idx + MersenneTwister2.M - MersenneTwister2.N] ^ y_2 >>> 1 ^ -(y_2 & 1) & MersenneTwister2.A;
    }
    var y = (mt[MersenneTwister2.N - 1] & MersenneTwister2.MASK_UPPER) + (mt[0] & MersenneTwister2.MASK_LOWER);
    mt[MersenneTwister2.N - 1] = mt[MersenneTwister2.M - 1] ^ y >>> 1 ^ -(y & 1) & MersenneTwister2.A;
    return mt;
  };
  MersenneTwister2.seeded = function(seed) {
    var out = Array(MersenneTwister2.N);
    out[0] = seed;
    for (var idx = 1; idx !== MersenneTwister2.N; ++idx) {
      var xored = out[idx - 1] ^ out[idx - 1] >>> 30;
      out[idx] = Math.imul(MersenneTwister2.F, xored) + idx | 0;
    }
    return out;
  };
  MersenneTwister2.from = function(seed) {
    return new MersenneTwister2(MersenneTwister2.twist(MersenneTwister2.seeded(seed)), 0);
  };
  MersenneTwister2.prototype.clone = function() {
    return new MersenneTwister2(this.states, this.index);
  };
  MersenneTwister2.prototype.next = function() {
    var nextRng = new MersenneTwister2(this.states, this.index);
    var out = nextRng.unsafeNext();
    return [out, nextRng];
  };
  MersenneTwister2.prototype.unsafeNext = function() {
    var y = this.states[this.index];
    y ^= this.states[this.index] >>> MersenneTwister2.U;
    y ^= y << MersenneTwister2.S & MersenneTwister2.B;
    y ^= y << MersenneTwister2.T & MersenneTwister2.C;
    y ^= y >>> MersenneTwister2.L;
    if (++this.index >= MersenneTwister2.N) {
      this.states = MersenneTwister2.twist(this.states);
      this.index = 0;
    }
    return y;
  };
  MersenneTwister2.prototype.getState = function() {
    return __spreadArray([this.index], __read(this.states), false);
  };
  MersenneTwister2.fromState = function(state) {
    var valid = state.length === MersenneTwister2.N + 1 && state[0] >= 0 && state[0] < MersenneTwister2.N;
    if (!valid) {
      throw new Error("The state must have been produced by a mersenne RandomGenerator");
    }
    return new MersenneTwister2(state.slice(1), state[0]);
  };
  MersenneTwister2.N = 624;
  MersenneTwister2.M = 397;
  MersenneTwister2.R = 31;
  MersenneTwister2.A = 2567483615;
  MersenneTwister2.F = 1812433253;
  MersenneTwister2.U = 11;
  MersenneTwister2.S = 7;
  MersenneTwister2.B = 2636928640;
  MersenneTwister2.T = 15;
  MersenneTwister2.C = 4022730752;
  MersenneTwister2.L = 18;
  MersenneTwister2.MASK_LOWER = Math.pow(2, MersenneTwister2.R) - 1;
  MersenneTwister2.MASK_UPPER = Math.pow(2, MersenneTwister2.R);
  return MersenneTwister2;
})();
function fromState2(state) {
  return MersenneTwister.fromState(state);
}
var mersenne = Object.assign(function(seed) {
  return MersenneTwister.from(seed);
}, { fromState: fromState2 });

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/generator/XorShift.js
var XorShift128Plus = (function() {
  function XorShift128Plus2(s01, s00, s11, s10) {
    this.s01 = s01;
    this.s00 = s00;
    this.s11 = s11;
    this.s10 = s10;
  }
  XorShift128Plus2.prototype.clone = function() {
    return new XorShift128Plus2(this.s01, this.s00, this.s11, this.s10);
  };
  XorShift128Plus2.prototype.next = function() {
    var nextRng = new XorShift128Plus2(this.s01, this.s00, this.s11, this.s10);
    var out = nextRng.unsafeNext();
    return [out, nextRng];
  };
  XorShift128Plus2.prototype.unsafeNext = function() {
    var a0 = this.s00 ^ this.s00 << 23;
    var a1 = this.s01 ^ (this.s01 << 23 | this.s00 >>> 9);
    var b0 = a0 ^ this.s10 ^ (a0 >>> 18 | a1 << 14) ^ (this.s10 >>> 5 | this.s11 << 27);
    var b1 = a1 ^ this.s11 ^ a1 >>> 18 ^ this.s11 >>> 5;
    var out = this.s00 + this.s10 | 0;
    this.s01 = this.s11;
    this.s00 = this.s10;
    this.s11 = b1;
    this.s10 = b0;
    return out;
  };
  XorShift128Plus2.prototype.jump = function() {
    var nextRng = new XorShift128Plus2(this.s01, this.s00, this.s11, this.s10);
    nextRng.unsafeJump();
    return nextRng;
  };
  XorShift128Plus2.prototype.unsafeJump = function() {
    var ns01 = 0;
    var ns00 = 0;
    var ns11 = 0;
    var ns10 = 0;
    var jump = [1667051007, 2321340297, 1548169110, 304075285];
    for (var i = 0; i !== 4; ++i) {
      for (var mask = 1; mask; mask <<= 1) {
        if (jump[i] & mask) {
          ns01 ^= this.s01;
          ns00 ^= this.s00;
          ns11 ^= this.s11;
          ns10 ^= this.s10;
        }
        this.unsafeNext();
      }
    }
    this.s01 = ns01;
    this.s00 = ns00;
    this.s11 = ns11;
    this.s10 = ns10;
  };
  XorShift128Plus2.prototype.getState = function() {
    return [this.s01, this.s00, this.s11, this.s10];
  };
  return XorShift128Plus2;
})();
function fromState3(state) {
  var valid = state.length === 4;
  if (!valid) {
    throw new Error("The state must have been produced by a xorshift128plus RandomGenerator");
  }
  return new XorShift128Plus(state[0], state[1], state[2], state[3]);
}
var xorshift128plus = Object.assign(function(seed) {
  return new XorShift128Plus(-1, ~seed, seed | 0, 0);
}, { fromState: fromState3 });

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/generator/XoroShiro.js
var XoroShiro128Plus = (function() {
  function XoroShiro128Plus2(s01, s00, s11, s10) {
    this.s01 = s01;
    this.s00 = s00;
    this.s11 = s11;
    this.s10 = s10;
  }
  XoroShiro128Plus2.prototype.clone = function() {
    return new XoroShiro128Plus2(this.s01, this.s00, this.s11, this.s10);
  };
  XoroShiro128Plus2.prototype.next = function() {
    var nextRng = new XoroShiro128Plus2(this.s01, this.s00, this.s11, this.s10);
    var out = nextRng.unsafeNext();
    return [out, nextRng];
  };
  XoroShiro128Plus2.prototype.unsafeNext = function() {
    var out = this.s00 + this.s10 | 0;
    var a0 = this.s10 ^ this.s00;
    var a1 = this.s11 ^ this.s01;
    var s00 = this.s00;
    var s01 = this.s01;
    this.s00 = s00 << 24 ^ s01 >>> 8 ^ a0 ^ a0 << 16;
    this.s01 = s01 << 24 ^ s00 >>> 8 ^ a1 ^ (a1 << 16 | a0 >>> 16);
    this.s10 = a1 << 5 ^ a0 >>> 27;
    this.s11 = a0 << 5 ^ a1 >>> 27;
    return out;
  };
  XoroShiro128Plus2.prototype.jump = function() {
    var nextRng = new XoroShiro128Plus2(this.s01, this.s00, this.s11, this.s10);
    nextRng.unsafeJump();
    return nextRng;
  };
  XoroShiro128Plus2.prototype.unsafeJump = function() {
    var ns01 = 0;
    var ns00 = 0;
    var ns11 = 0;
    var ns10 = 0;
    var jump = [3639956645, 3750757012, 1261568508, 386426335];
    for (var i = 0; i !== 4; ++i) {
      for (var mask = 1; mask; mask <<= 1) {
        if (jump[i] & mask) {
          ns01 ^= this.s01;
          ns00 ^= this.s00;
          ns11 ^= this.s11;
          ns10 ^= this.s10;
        }
        this.unsafeNext();
      }
    }
    this.s01 = ns01;
    this.s00 = ns00;
    this.s11 = ns11;
    this.s10 = ns10;
  };
  XoroShiro128Plus2.prototype.getState = function() {
    return [this.s01, this.s00, this.s11, this.s10];
  };
  return XoroShiro128Plus2;
})();
function fromState4(state) {
  var valid = state.length === 4;
  if (!valid) {
    throw new Error("The state must have been produced by a xoroshiro128plus RandomGenerator");
  }
  return new XoroShiro128Plus(state[0], state[1], state[2], state[3]);
}
var xoroshiro128plus = Object.assign(function(seed) {
  return new XoroShiro128Plus(-1, ~seed, seed | 0, 0);
}, { fromState: fromState4 });

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/distribution/internals/UnsafeUniformIntDistributionInternal.js
function unsafeUniformIntDistributionInternal(rangeSize, rng) {
  var MaxAllowed = rangeSize > 2 ? ~~(4294967296 / rangeSize) * rangeSize : 4294967296;
  var deltaV = rng.unsafeNext() + 2147483648;
  while (deltaV >= MaxAllowed) {
    deltaV = rng.unsafeNext() + 2147483648;
  }
  return deltaV % rangeSize;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/distribution/internals/UnsafeUniformArrayIntDistributionInternal.js
function unsafeUniformArrayIntDistributionInternal(out, rangeSize, rng) {
  var rangeLength = rangeSize.length;
  while (true) {
    for (var index = 0; index !== rangeLength; ++index) {
      var indexRangeSize = index === 0 ? rangeSize[0] + 1 : 4294967296;
      var g = unsafeUniformIntDistributionInternal(indexRangeSize, rng);
      out[index] = g;
    }
    for (var index = 0; index !== rangeLength; ++index) {
      var current = out[index];
      var currentInRange = rangeSize[index];
      if (current < currentInRange) {
        return out;
      } else if (current > currentInRange) {
        break;
      }
    }
  }
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/distribution/UnsafeUniformBigIntDistribution.js
var One = typeof BigInt !== "undefined" ? BigInt(1) : void 0;
var ThirtyTwo = typeof BigInt !== "undefined" ? BigInt(32) : void 0;
var NumValues = typeof BigInt !== "undefined" ? BigInt(4294967296) : void 0;

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/distribution/internals/ArrayInt64.js
function fromNumberToArrayInt64(out, n) {
  if (n < 0) {
    var posN = -n;
    out.sign = -1;
    out.data[0] = ~~(posN / 4294967296);
    out.data[1] = posN >>> 0;
  } else {
    out.sign = 1;
    out.data[0] = ~~(n / 4294967296);
    out.data[1] = n >>> 0;
  }
  return out;
}
function substractArrayInt64(out, arrayIntA, arrayIntB) {
  var lowA = arrayIntA.data[1];
  var highA = arrayIntA.data[0];
  var signA = arrayIntA.sign;
  var lowB = arrayIntB.data[1];
  var highB = arrayIntB.data[0];
  var signB = arrayIntB.sign;
  out.sign = 1;
  if (signA === 1 && signB === -1) {
    var low_1 = lowA + lowB;
    var high = highA + highB + (low_1 > 4294967295 ? 1 : 0);
    out.data[0] = high >>> 0;
    out.data[1] = low_1 >>> 0;
    return out;
  }
  var lowFirst = lowA;
  var highFirst = highA;
  var lowSecond = lowB;
  var highSecond = highB;
  if (signA === -1) {
    lowFirst = lowB;
    highFirst = highB;
    lowSecond = lowA;
    highSecond = highA;
  }
  var reminderLow = 0;
  var low = lowFirst - lowSecond;
  if (low < 0) {
    reminderLow = 1;
    low = low >>> 0;
  }
  out.data[0] = highFirst - highSecond - reminderLow;
  out.data[1] = low;
  return out;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/node_modules/.pnpm/pure-rand@7.0.1/node_modules/pure-rand/lib/esm/distribution/UnsafeUniformIntDistribution.js
var safeNumberMaxSafeInteger = Number.MAX_SAFE_INTEGER;
var sharedA = { sign: 1, data: [0, 0] };
var sharedB = { sign: 1, data: [0, 0] };
var sharedC = { sign: 1, data: [0, 0] };
var sharedData = [0, 0];
function uniformLargeIntInternal(from, to, rangeSize, rng) {
  var rangeSizeArrayIntValue = rangeSize <= safeNumberMaxSafeInteger ? fromNumberToArrayInt64(sharedC, rangeSize) : substractArrayInt64(sharedC, fromNumberToArrayInt64(sharedA, to), fromNumberToArrayInt64(sharedB, from));
  if (rangeSizeArrayIntValue.data[1] === 4294967295) {
    rangeSizeArrayIntValue.data[0] += 1;
    rangeSizeArrayIntValue.data[1] = 0;
  } else {
    rangeSizeArrayIntValue.data[1] += 1;
  }
  unsafeUniformArrayIntDistributionInternal(sharedData, rangeSizeArrayIntValue.data, rng);
  return sharedData[0] * 4294967296 + sharedData[1] + from;
}
function unsafeUniformIntDistribution(from, to, rng) {
  var rangeSize = to - from;
  if (rangeSize <= 4294967295) {
    var g = unsafeUniformIntDistributionInternal(rangeSize + 1, rng);
    return g + from;
  }
  return uniformLargeIntInternal(from, to, rangeSize, rng);
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/rng.ts
var UINT32 = 4294967296;
var POW_2_53 = 9007199254740992;
function isState(value) {
  return Array.isArray(value) && value.every((n) => typeof n === "number");
}
function makeRng(seed) {
  let gen = xoroshiro128plus(seed | 0);
  const rng = {
    int(maxExclusive) {
      if (!Number.isInteger(maxExclusive) || maxExclusive < 1) {
        throw new Error(`rng.int: maxExclusive must be a positive integer, got ${maxExclusive}`);
      }
      return unsafeUniformIntDistribution(0, maxExclusive - 1, gen);
    },
    float() {
      const hi = unsafeUniformIntDistribution(0, 2097151, gen);
      const lo = unsafeUniformIntDistribution(0, 4294967295, gen);
      return (hi * UINT32 + lo) / POW_2_53;
    },
    shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = unsafeUniformIntDistribution(0, i, gen);
        const a = out[i];
        const b = out[j];
        out[i] = b;
        out[j] = a;
      }
      return out;
    },
    pick(items) {
      if (items.length === 0) throw new Error("rng.pick: empty collection");
      return items[unsafeUniformIntDistribution(0, items.length - 1, gen)];
    },
    fork(salt) {
      return makeRng(rngSeedFrom(`${gen.getState().join(",")}|${String(salt)}`));
    },
    getState() {
      return gen.getState().slice();
    },
    setState(state) {
      if (!isState(state)) throw new Error("rng.setState: expected a number[] state");
      gen = xoroshiro128plus.fromState(state);
    }
  };
  return rng;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/runtime.ts
var MAX_AUTO_ROUNDS = 1e3;
function canonical(value) {
  if (value === null || typeof value !== "object") {
    const json = JSON.stringify(value);
    return json === void 0 ? "null" : json;
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value;
  const keys = Object.keys(obj).filter((k) => obj[k] !== void 0).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}
function stateHash(state) {
  const text = canonical(state);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
function eventRng(seed, seq) {
  return makeRng(seed).fork(`ev:${seq}`);
}
function allBots(_seat) {
  return true;
}
function createSession(def, opts) {
  const rng = makeRng(opts.seed);
  const fx = createFx();
  const config = def.configSchema.resolve(opts.config);
  if (opts.veiled && !opts.deckOrder) {
    throw new Error(`${def.id}: a veiled session needs the ceremony deck order`);
  }
  const state = def.setup({
    config,
    seats: opts.seats,
    rng,
    fx,
    veiled: opts.veiled === true,
    deckOrder: opts.deckOrder
  });
  let phase = def.flow.start(state, opts.seats);
  const initialResult = def.end(state);
  if (initialResult) phase = { ...phase, actor: null };
  return {
    def,
    seed: opts.seed,
    config,
    seats: opts.seats,
    log: [],
    state,
    phase,
    status: initialResult ? "ended" : "playing",
    result: initialResult ?? null,
    botsEnabled: allBots,
    setupFx: fx.events.slice(),
    lastAppliedHash: null,
    veiled: opts.veiled === true,
    deckOrder: opts.deckOrder ? [...opts.deckOrder] : void 0
  };
}
function applyStep(def, seed, cursor, input, fx) {
  const move = def.moves[input.moveId];
  if (!move) throw new Error(`unknown move: ${input.moveId}`);
  const seq = cursor.seq;
  const seat = input.seat ?? -1;
  const opened = applyReveals(cursor.state, input.reveals ?? []);
  const state = move.apply(opened, seat, input.payload, {
    rng: eventRng(seed, seq),
    fx,
    event: input.atMs === void 0 ? { seq } : { seq, atMs: input.atMs },
    recycle: input.recycle
  });
  if (input.recycle) {
    const fault = recycleSettled(state, input.recycle);
    if (fault) throw new Error(`${def.id}: ${fault.message}`);
  }
  const event = {
    seq,
    seat: input.seat,
    move: input.moveId,
    payload: input.payload,
    hash: stateHash(state)
  };
  if (input.automatic) event.automatic = true;
  if (input.injected) event.injected = true;
  if (input.atMs !== void 0) event.atMs = input.atMs;
  if (input.reveals && input.reveals.length > 0) {
    event.reveals = input.reveals.map(([handle, card]) => [handle, card]);
  }
  if (input.recycle) {
    event.recycle = { retire: [...input.recycle.retire], issue: [...input.recycle.issue] };
  }
  cursor.state = state;
  cursor.seq = seq + 1;
  if (input.atMs !== void 0) cursor.lastAtMs = input.atMs;
  cursor.events.push(event);
  return event;
}
function settle(def, seed, seats, cursor, trigger, fx) {
  let event = trigger;
  for (let round = 0; round < MAX_AUTO_ROUNDS; round++) {
    const advance = def.flow.advance(cursor.state, event, seats);
    cursor.phase = advance.phase;
    if (advance.ended) {
      cursor.status = "ended";
      cursor.result = advance.ended;
      return;
    }
    const autos = advance.autoMoves ?? [];
    if (autos.length === 0) {
      const ended = def.end(cursor.state);
      if (ended) {
        cursor.status = "ended";
        cursor.result = ended;
      }
      return;
    }
    for (const auto of autos) {
      event = applyStep(
        def,
        seed,
        cursor,
        {
          seat: auto.seat,
          moveId: auto.move,
          payload: auto.payload,
          automatic: true,
          atMs: event.atMs
        },
        fx
      );
    }
  }
  throw new Error(`flow.advance did not settle after ${MAX_AUTO_ROUNDS} rounds`);
}
function rejection(session, code, message) {
  return { events: [], fx: [], session, rejected: { code, message } };
}
function sessionLastAtMs(session) {
  return session.lastAtMs ?? lastAtMsOf(session.log);
}
function revealRejection(def, session, reveals, recycle) {
  if (reveals.length === 0 && !recycle) return null;
  if (!session.veiled) {
    return rejection(session, "not-veiled", "this room is not running the Veil protocol");
  }
  if (!def.veil) {
    return rejection(session, "veil-unsupported", `${def.id} does not support veiled rooms`);
  }
  const deck = def.veil.deck(session.config);
  const faces = deck.faces;
  for (const [, card] of reveals) {
    if (!Object.hasOwn(faces, card)) {
      return rejection(session, "card-not-in-deck", `${String(card)} is not a card in this deck`);
    }
  }
  const fault = validateReveals(session.state, reveals);
  if (fault) return rejection(session, fault.code, fault.message);
  if (!recycle) return null;
  const recycleFault = validateRecycle(
    applyReveals(session.state, reveals),
    recycle,
    deck.cardIds.length
  );
  return recycleFault ? rejection(session, recycleFault.code, recycleFault.message) : null;
}
function timingError(lastAtMs, meta) {
  if (meta.atMs === void 0) return null;
  if (!Number.isSafeInteger(meta.atMs) || meta.atMs < 0) {
    return {
      code: "invalid-event-time",
      message: "atMs must be a non-negative safe integer"
    };
  }
  if (lastAtMs !== void 0 && meta.atMs < lastAtMs) {
    return {
      code: "event-time-regressed",
      message: `atMs ${meta.atMs} is earlier than the previous authority time ${lastAtMs}`
    };
  }
  return null;
}
function lastAtMsOf(log) {
  for (let index = log.length - 1; index >= 0; index--) {
    const previous = log[index]?.atMs;
    if (previous !== void 0) return previous;
  }
  return void 0;
}
function legalMovesForSeat(def, state, phase, seat) {
  return def.flow.legalMovesFor ? def.flow.legalMovesFor(state, phase, seat) : def.flow.legalMoves(state, phase);
}
function sessionApply(def, session, seat, moveId, payload, meta = {}) {
  if (session.status !== "playing") {
    return rejection(session, "match-ended", "the match has already ended");
  }
  if (!isActingSeat(session.phase, seat)) {
    return rejection(session, "not-your-turn", `seat ${seat} is not an acting seat`);
  }
  const invalidTiming = timingError(sessionLastAtMs(session), meta);
  if (invalidTiming) return rejection(session, invalidTiming.code, invalidTiming.message);
  const reveals = meta.reveals ?? [];
  const revealFault = revealRejection(def, session, reveals, meta.recycle);
  if (revealFault) return revealFault;
  const opened = applyReveals(session.state, reveals);
  const legal = legalMovesForSeat(def, opened, session.phase, seat);
  const match = legal.find((m) => m.id === moveId);
  if (!match) {
    return rejection(session, "illegal-move", `move ${moveId} is not legal right now`);
  }
  const move = def.moves[moveId];
  if (!move) {
    return rejection(session, "unknown-move", `move ${moveId} is not defined by ${def.id}`);
  }
  const effectivePayload = payload === void 0 ? match.payload : payload;
  const verdict = move.validate(opened, seat, effectivePayload, { recycle: meta.recycle });
  if (verdict !== true) {
    return { events: [], fx: [], session, rejected: verdict };
  }
  const fx = createFx();
  const cursor = {
    state: session.state,
    phase: session.phase,
    status: session.status,
    result: session.result,
    seq: session.log.length,
    events: [],
    lastAtMs: sessionLastAtMs(session)
  };
  const event = applyStep(
    def,
    session.seed,
    cursor,
    {
      seat,
      moveId,
      payload: effectivePayload,
      automatic: false,
      atMs: meta.atMs,
      reveals,
      recycle: meta.recycle
    },
    fx
  );
  settle(def, session.seed, session.seats, cursor, event, fx);
  const next = {
    ...session,
    log: [...session.log, ...cursor.events],
    state: cursor.state,
    phase: cursor.phase,
    status: cursor.status,
    result: cursor.result,
    lastAppliedHash: cursor.events[cursor.events.length - 1]?.hash ?? session.lastAppliedHash ?? null,
    lastAtMs: cursor.lastAtMs
  };
  return { events: cursor.events, fx: fx.events, session: next };
}
function expectedAutoEvents(def, seed, seats, cursor, trigger) {
  const shadow = { ...cursor, events: [] };
  try {
    settle(def, seed, seats, shadow, trigger, createFx());
  } catch {
    return null;
  }
  return shadow.events;
}
function autoEventMatches(expected, logged) {
  return (expected.seat ?? null) === (logged.seat ?? null) && expected.move === logged.move && canonical(expected.payload) === canonical(logged.payload);
}
function verifyEvent(def, cursor, logged, index, owedAuto) {
  const fault = (error3) => ({
    index,
    seq: logged.seq,
    seat: logged.seat,
    move: logged.move,
    error: error3
  });
  if (!def.moves[logged.move]) {
    return fault({
      code: "unknown-move",
      message: `move ${logged.move} is not defined by ${def.id}`
    });
  }
  const timing = timingError(cursor.lastAtMs, { atMs: logged.atMs });
  if (timing) return fault(timing);
  if (logged.automatic === true) {
    if (!owedAuto) {
      return fault({
        code: "unexpected-automatic",
        message: `${logged.move} is tagged automatic, but flow.advance asked for no move here`
      });
    }
    return autoEventMatches(owedAuto, logged) ? null : fault({
      code: "forged-automatic",
      message: `automatic ${logged.move} is not the ${owedAuto.move} flow.advance produced`
    });
  }
  if (owedAuto) {
    return fault({
      code: "skipped-automatic",
      message: `${logged.move} arrived while automatic ${owedAuto.move} was still owed`
    });
  }
  const opened = applyReveals(cursor.state, logged.reveals ?? []);
  if (logged.injected === true) {
    if (!def.flow.canInject) {
      return fault({
        code: "injection-unsupported",
        message: `${def.id} does not accept injected events`
      });
    }
    const verdict2 = def.flow.canInject(opened, cursor.phase, logged.move, logged.payload, {
      atMs: logged.atMs,
      reveals: logged.reveals,
      recycle: logged.recycle
    });
    return verdict2 === true ? null : fault(verdict2);
  }
  if (logged.seat === null) {
    return fault({
      code: "seatless-player-move",
      message: `${logged.move} has no seat but is not automatic or injected`
    });
  }
  if (!isActingSeat(cursor.phase, logged.seat)) {
    return fault({
      code: "not-your-turn",
      message: `seat ${logged.seat} is not an acting seat`
    });
  }
  const legal = legalMovesForSeat(def, opened, cursor.phase, logged.seat);
  if (!legal.some((m) => m.id === logged.move)) {
    return fault({
      code: "illegal-move",
      message: `move ${logged.move} was not legal at seq ${logged.seq}`
    });
  }
  const verdict = def.moves[logged.move].validate(opened, logged.seat, logged.payload, {
    recycle: logged.recycle
  });
  return verdict === true ? null : fault(verdict);
}
function replaySession(def, seed, log, opts) {
  const config = opts?.config ?? def.configSchema.defaults();
  if (opts?.seats === void 0) {
    throw new Error(
      `${def.id}: replaySession needs opts.seats \u2014 a log does not carry the table size`
    );
  }
  const seats = opts.seats;
  const base = createSession(def, {
    seed,
    config,
    seats,
    veiled: opts?.veiled,
    deckOrder: opts?.deckOrder
  });
  const fx = createFx();
  const cursor = {
    state: base.state,
    phase: base.phase,
    status: base.status,
    result: base.result,
    seq: 0,
    events: []
  };
  let fault = null;
  const verifyFrom = opts?.verifyFrom ?? (opts?.verify === true ? 0 : null);
  const verifying = (index) => verifyFrom !== null && index >= verifyFrom;
  let owedAutos = [];
  for (const [index, logged] of log.entries()) {
    if (cursor.status !== "playing") break;
    if (verifying(index)) {
      fault = verifyEvent(def, cursor, logged, index, owedAutos[0] ?? null);
      if (fault) break;
    }
    if (logged.automatic === true) owedAutos = owedAutos.slice(1);
    const event = applyStep(
      def,
      seed,
      cursor,
      {
        seat: logged.seat,
        moveId: logged.move,
        payload: logged.payload,
        automatic: logged.automatic === true,
        injected: logged.injected === true,
        atMs: logged.atMs,
        reveals: logged.reveals,
        recycle: logged.recycle
      },
      fx
    );
    const advance = def.flow.advance(cursor.state, event, seats);
    cursor.phase = advance.phase;
    if (advance.ended) {
      cursor.status = "ended";
      cursor.result = advance.ended;
    }
    if (logged.automatic !== true && verifying(index + 1)) {
      owedAutos = expectedAutoEvents(def, seed, seats, cursor, event) ?? [];
    }
  }
  if (fault === null && owedAutos.length > 0 && cursor.status === "playing") {
    const owed = owedAutos[0];
    fault = {
      index: log.length,
      seq: owed.seq,
      seat: owed.seat,
      move: owed.move,
      error: {
        code: "truncated-settle",
        message: `log ends while automatic ${owed.move} is still owed`
      }
    };
  }
  if (cursor.status === "playing") {
    const ended = def.end(cursor.state);
    if (ended) {
      cursor.status = "ended";
      cursor.result = ended;
    }
  }
  return {
    ...base,
    log: cursor.events,
    state: cursor.state,
    phase: cursor.phase,
    status: cursor.status,
    result: cursor.result,
    lastAppliedHash: cursor.events[cursor.events.length - 1]?.hash ?? null,
    lastAtMs: cursor.lastAtMs,
    fault
  };
}
function verifyLog(def, seed, log, opts) {
  return replaySession(def, seed, log, { ...opts, verify: true }).fault ?? null;
}
function replayMatchesLog(hash, log) {
  const expected = log[log.length - 1]?.hash;
  return expected === void 0 || expected === hash;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/engine/src/config.ts
function coerce(field, value) {
  switch (field.kind) {
    case "toggle":
      return typeof value === "boolean" ? value : field.default;
    case "int": {
      if (typeof value !== "number" || !Number.isFinite(value)) return field.default;
      return Math.min(field.max, Math.max(field.min, Math.round(value)));
    }
    case "enum":
      return field.options.some((o) => o.value === value) ? value : field.default;
  }
}
function defineConfig(fields, presets = []) {
  const defaults = () => {
    const out = {};
    for (const field of fields) out[field.key] = field.default;
    return out;
  };
  return {
    fields,
    presets,
    defaults,
    resolve(values) {
      const out = defaults();
      for (const field of fields) {
        const given = values?.[field.key];
        if (given === void 0) continue;
        out[field.key] = coerce(field, given);
      }
      return out;
    }
  };
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/cards.ts
var FREECELL_SEATS = 1;
var TABLEAU_COLUMNS = 8;
var COLUMN_LENGTHS = [7, 7, 7, 7, 6, 6, 6, 6];
var DECK = stdDeck();
var SUITS = ["spades", "hearts", "diamonds", "clubs"];
function suitOfCard(card) {
  const suit = DECK.faces[card]?.suit;
  return SUITS.includes(suit) ? suit : null;
}
function rankOfCard(card) {
  const rank = DECK.faces[card]?.rank;
  return typeof rank === "number" ? rank : -1;
}
function colorOfCard(card) {
  const color = DECK.faces[card]?.color;
  return color === "red" || color === "black" ? color : null;
}
var RANK_NAMES = [
  "",
  "Ace",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "Jack",
  "Queen",
  "King"
];
function nameOfCard(card) {
  const rank = rankOfCard(card);
  const suit = suitOfCard(card);
  const rankName = rank >= 1 && rank <= 13 ? RANK_NAMES[rank] : null;
  return rankName && suit ? `${rankName} of ${suit}` : card;
}
function isPackedRun(cards) {
  for (let index = 1; index < cards.length; index++) {
    const above = cards[index - 1];
    const below = cards[index];
    if (rankOfCard(below) !== rankOfCard(above) - 1) return false;
    if (colorOfCard(below) === colorOfCard(above)) return false;
  }
  return cards.length > 0;
}
function canPlaceOnTableau(card, target) {
  if (target === null) return true;
  return rankOfCard(card) === rankOfCard(target) - 1 && colorOfCard(card) !== colorOfCard(target);
}
function canPlaceOnFoundation(card, foundation) {
  const suit = suitOfCard(card);
  if (!suit) return false;
  const top = foundation.at(-1);
  if (!top) return rankOfCard(card) === 1;
  return suitOfCard(top) === suit && rankOfCard(card) === rankOfCard(top) + 1;
}
function maxMovable(emptyFreeCells, emptyTableauColumns) {
  let power = 1;
  for (let index = 0; index < emptyTableauColumns; index++) power *= 2;
  return (emptyFreeCells + 1) * power;
}
function supermoveLimit(cells, tableau, destEmpty) {
  const emptyFreeCells = cells.filter((cell) => cell === null).length;
  const emptyTableau = tableau.filter((column) => column.length === 0).length;
  const helpers = destEmpty ? Math.max(0, emptyTableau - 1) : emptyTableau;
  return maxMovable(emptyFreeCells, helpers);
}
var orderFreecellHand = keepHandOrder;

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/config.ts
var freecellConfig = defineConfig(
  [
    {
      key: "freeCells",
      kind: "enum",
      label: "Free cells",
      group: "Deal",
      options: [
        { value: 4, label: "Four cells \u2014 classic" },
        { value: 6, label: "Six cells \u2014 relaxed" }
      ],
      default: 4,
      help: "Park one card in each cell. Relaxed adds two extra cells."
    }
  ],
  [
    { id: "classic", label: "Classic", values: {} },
    { id: "relaxed", label: "Relaxed", values: { freeCells: 6 } }
  ]
);

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/howto.ts
var freecellHowToPlay = {
  summary: "The open-card solitaire classic, dealt deterministically for a fresh table or the daily.",
  objective: "Build all four foundations from Ace to King, one suit per pile.",
  sections: [
    {
      heading: "The deal",
      body: [
        "Eight tableau columns hold every card face up. The first four columns get seven cards; the last four get six."
      ]
    },
    {
      heading: "Free cells",
      body: [
        "Park one card in each free cell. Classic has four cells; Relaxed has six. A cell holds a single card, which may move to the tableau or a foundation."
      ]
    },
    {
      heading: "Build the tableau",
      body: [
        "Place cards in descending rank and alternating colors. A packed run may move together if the free-cell supermove limit allows. Any card \u2014 not only a King \u2014 may enter an empty column."
      ]
    },
    {
      heading: "Foundations",
      body: [
        "Start each suit with its Ace, then build upward to King. A foundation card may return to the tableau if you need to unwind a line."
      ]
    },
    {
      heading: "Clear the table",
      body: ["Send every card home. Finish all four foundations to win."]
    }
  ]
};

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/catalog.ts
var freecellCatalog = defineGameCatalog({
  id: "freecell",
  gameId: "freecell",
  name: "FreeCell",
  subtitle: "the open solitaire",
  tagline: "Clear the daily table",
  description: "Eight columns, every card face up. Park extras in the free cells and send every suit home from Ace to King. The same daily deal waits for everyone.",
  facts: ["1 player", "daily seeded deal", "offline"],
  accent: "#4ba1ba",
  shade: "#25586e",
  art: [
    { label: "A\u2665", tint: ["#b8593f", "#6e2a1a"] },
    { label: "K\u2663", tint: ["#4ba1ba", "#25586e"] },
    { label: "Q\u2666", tint: ["#e2b049", "#8a6a1c"] }
  ],
  href: "/freecell",
  howToPlay: freecellHowToPlay,
  seats: [1],
  configSchema: freecellConfig,
  handOrder: orderFreecellHand,
  modes: [
    {
      id: "daily",
      preset: "classic",
      name: "Daily",
      tagline: "One table for everyone",
      description: "A date-seeded Classic deal. Replay it, share it, or come back tomorrow for a fresh table.",
      facts: ["four cells", "same daily deal", "any card to empty"],
      accent: "#e2b049",
      shade: "#8a6a1c",
      motif: "clock"
    },
    {
      id: "classic",
      preset: "classic",
      name: "Classic",
      tagline: "Four free cells",
      description: "A fresh seeded deal with four one-card free cells.",
      facts: ["four cells", "fresh deal", "any card to empty"],
      accent: "#4ba1ba",
      shade: "#25586e",
      art: [
        { label: "K\u2660", tint: ["#4ba1ba", "#25586e"] },
        { label: "Q\u2665", tint: ["#b8593f", "#6e2a1a"] }
      ]
    },
    {
      id: "relaxed",
      preset: "relaxed",
      name: "Relaxed",
      tagline: "Six free cells",
      description: "A gentler fresh deal: two extra cells make longer runs easier to move.",
      facts: ["six cells", "fresh deal", "any card to empty"],
      accent: "#3f7d62",
      shade: "#1f4b3a",
      art: [
        { label: "A\u2666", tint: ["#3f7d62", "#1f4b3a"] },
        { label: "2\u2666", tint: ["#e2b049", "#8a6a1c"] }
      ]
    }
  ]
});

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/game.ts
var GAME_ID = "freecell";
var DEAL_STAGGER_MS = 50;
var FreecellFx = {
  CardsMove: "freecell.cards-move",
  FoundationBuild: "freecell.foundation-build",
  Win: "freecell.win"
};
function error(code, message) {
  return { code, message };
}
function emptyFoundations() {
  return { spades: [], hearts: [], diamonds: [], clubs: [] };
}
function foundationCount(state) {
  return SUITS.reduce((sum, suit) => sum + state.foundations[suit].length, 0);
}
function result(state) {
  if (state.stage !== "won" && foundationCount(state) !== DECK.cardIds.length) return null;
  return {
    winner: 0,
    rankings: [
      {
        seat: 0,
        rank: 1,
        detail: { moves: state.moves }
      }
    ],
    reason: `solved in ${state.moves} moves`
  };
}
function phaseFor(state) {
  return {
    phase: state.stage,
    actor: state.stage === "playing" ? 0 : null,
    round: 1
  };
}
function cellCount(state) {
  return state.rules.freeCells;
}
function validColumn(value) {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < TABLEAU_COLUMNS;
}
function validCell(value, count) {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < count;
}
function validSuit(value) {
  return typeof value === "string" && SUITS.includes(value);
}
function tableauMovePayload(payload) {
  const input = payload;
  return input && validColumn(input.from) && validColumn(input.to) && input.from !== input.to && typeof input.card === "string" ? { from: input.from, card: input.card, to: input.to } : null;
}
function tableauSourcePayload(payload) {
  const from = payload?.from;
  return validColumn(from) ? { from } : null;
}
function cellToTableauPayload(payload, cells) {
  const input = payload;
  return input && validCell(input.from, cells) && validColumn(input.to) ? { from: input.from, to: input.to } : null;
}
function cellToCellPayload(payload, cells) {
  const input = payload;
  return input && validCell(input.from, cells) && validCell(input.to, cells) && input.from !== input.to ? { from: input.from, to: input.to } : null;
}
function tableauToCellPayload(payload, cells) {
  const input = payload;
  return input && validColumn(input.from) && validCell(input.to, cells) ? { from: input.from, to: input.to } : null;
}
function cellSourcePayload(payload, cells) {
  const from = payload?.from;
  return validCell(from, cells) ? { from } : null;
}
function foundationTargetPayload(payload) {
  const input = payload;
  return input && validSuit(input.suit) && validColumn(input.to) ? { suit: input.suit, to: input.to } : null;
}
function cloneTableau(tableau) {
  return tableau.map((column) => column.slice());
}
function cloneCells(cells) {
  return cells.slice();
}
function emitCardsMove(ctx, cards, from, to) {
  ctx.fx.emit(FreecellFx.CardsMove, { cards: cards.slice(), from, to, dur: 220 });
}
function acceptedAction(state, ctx) {
  const moves = state.moves + 1;
  if (foundationCount(state) !== DECK.cardIds.length) return { ...state, moves };
  ctx.fx.emit(FreecellFx.Win, { moves }, 180);
  ctx.fx.emit(Fx.RoundEnd, { reason: "foundations-complete" }, 260);
  return { ...state, moves, stage: "won" };
}
function deal(ctx) {
  const order = ctx.rng.shuffle([...DECK.cardIds]);
  const tableau = Array.from({ length: TABLEAU_COLUMNS }, () => []);
  let cursor = 0;
  const rows = Math.max(...COLUMN_LENGTHS);
  for (let row = 0; row < rows; row++) {
    for (let columnIndex = 0; columnIndex < TABLEAU_COLUMNS; columnIndex++) {
      if (row >= COLUMN_LENGTHS[columnIndex]) continue;
      const card = order[cursor++];
      tableau[columnIndex].push(card);
      ctx.fx.emit(
        Fx.DealCard,
        {
          card,
          from: "stock",
          to: `tableau:${columnIndex}`,
          faceDown: false,
          dur: 220
        },
        (cursor - 1) * DEAL_STAGGER_MS
      );
    }
  }
  return {
    rules: ctx.config,
    stage: "playing",
    tableau,
    cells: Array.from({ length: ctx.config.freeCells }, () => null),
    foundations: emptyFoundations(),
    moves: 0
  };
}
function playable(state) {
  return state.stage === "playing" ? null : error("game-over", "this deal is already complete");
}
var cellToTableau = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = cellToTableauPayload(payload, cellCount(state));
    if (!input) return error("bad-cell-tableau", "expected {from, to} with a cell and column");
    const card = state.cells[input.from];
    if (!card) return error("cell-empty", "that free cell is empty");
    const target = state.tableau[input.to]?.at(-1) ?? null;
    return canPlaceOnTableau(card, target) ? true : error("bad-tableau-target", "the cell card does not fit that column");
  },
  apply(state, _seat, payload, ctx) {
    const input = cellToTableauPayload(payload, cellCount(state));
    const cells = cloneCells(state.cells);
    const card = cells[input.from];
    cells[input.from] = null;
    const tableau = cloneTableau(state.tableau);
    tableau[input.to].push(card);
    emitCardsMove(ctx, [card], `cell:${input.from}`, `tableau:${input.to}`);
    return acceptedAction({ ...state, cells, tableau }, ctx);
  }
};
var cellToFoundation = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = cellSourcePayload(payload, cellCount(state));
    if (!input) return error("bad-source", "expected {from} with a free cell");
    const card = state.cells[input.from];
    if (!card) return error("cell-empty", "that free cell is empty");
    const suit = suitOfCard(card);
    return suit && canPlaceOnFoundation(card, state.foundations[suit]) ? true : error("bad-foundation-target", "that card cannot move to its foundation");
  },
  apply(state, _seat, payload, ctx) {
    const input = cellSourcePayload(payload, cellCount(state));
    const cells = cloneCells(state.cells);
    const card = cells[input.from];
    cells[input.from] = null;
    const suit = suitOfCard(card);
    const foundations = { ...state.foundations, [suit]: [...state.foundations[suit], card] };
    emitCardsMove(ctx, [card], `cell:${input.from}`, `foundation:${suit}`);
    ctx.fx.emit(FreecellFx.FoundationBuild, { suit, card, count: foundations[suit].length });
    return acceptedAction({ ...state, cells, foundations }, ctx);
  }
};
var cellToCell = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = cellToCellPayload(payload, cellCount(state));
    if (!input) return error("bad-cell-move", "expected {from, to} with distinct free cells");
    if (!state.cells[input.from]) return error("cell-empty", "that free cell is empty");
    return state.cells[input.to] === null ? true : error("cell-occupied", "that free cell already holds a card");
  },
  apply(state, _seat, payload, ctx) {
    const input = cellToCellPayload(payload, cellCount(state));
    const cells = cloneCells(state.cells);
    const card = cells[input.from];
    cells[input.from] = null;
    cells[input.to] = card;
    emitCardsMove(ctx, [card], `cell:${input.from}`, `cell:${input.to}`);
    return acceptedAction({ ...state, cells }, ctx);
  }
};
var tableauToCell = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = tableauToCellPayload(payload, cellCount(state));
    if (!input) return error("bad-tableau-cell", "expected {from, to} with a column and cell");
    const card = state.tableau[input.from]?.at(-1);
    if (!card) return error("tableau-empty", "that column has no card");
    return state.cells[input.to] === null ? true : error("cell-occupied", "that free cell already holds a card");
  },
  apply(state, _seat, payload, ctx) {
    const input = tableauToCellPayload(payload, cellCount(state));
    const tableau = cloneTableau(state.tableau);
    const card = tableau[input.from].pop();
    const cells = cloneCells(state.cells);
    cells[input.to] = card;
    emitCardsMove(ctx, [card], `tableau:${input.from}`, `cell:${input.to}`);
    return acceptedAction({ ...state, tableau, cells }, ctx);
  }
};
var tableauToFoundation = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = tableauSourcePayload(payload);
    if (!input) return error("bad-source", "expected {from} with a tableau column");
    const card = state.tableau[input.from]?.at(-1);
    if (!card) return error("tableau-empty", "that column has no card");
    const suit = suitOfCard(card);
    return suit && canPlaceOnFoundation(card, state.foundations[suit]) ? true : error("bad-foundation-target", "that card cannot move to its foundation");
  },
  apply(state, _seat, payload, ctx) {
    const input = tableauSourcePayload(payload);
    const tableau = cloneTableau(state.tableau);
    const card = tableau[input.from].pop();
    const suit = suitOfCard(card);
    const foundations = { ...state.foundations, [suit]: [...state.foundations[suit], card] };
    emitCardsMove(ctx, [card], `tableau:${input.from}`, `foundation:${suit}`);
    ctx.fx.emit(FreecellFx.FoundationBuild, { suit, card, count: foundations[suit].length });
    return acceptedAction({ ...state, tableau, foundations }, ctx);
  }
};
function validateTableauMove(state, _seat, payload) {
  const fault = playable(state);
  if (fault) return fault;
  const input = tableauMovePayload(payload);
  if (!input) return error("bad-tableau-move", "expected {from, card, to} with distinct columns");
  const source = state.tableau[input.from];
  const destination = state.tableau[input.to];
  const index = source.indexOf(input.card);
  if (index < 0) return error("card-not-in-column", `${input.card} is not in that column`);
  const run = source.slice(index);
  if (!isPackedRun(run)) return error("broken-run", "that suffix is not a packed run");
  const destEmpty = destination.length === 0;
  if (run.length > supermoveLimit(state.cells, state.tableau, destEmpty)) {
    return error("supermove-limit", "that run is longer than the free-cell supermove allows");
  }
  const target = destination.at(-1) ?? null;
  return canPlaceOnTableau(run[0], target) ? true : error("bad-tableau-target", "the run does not fit that column");
}
var moveTableau = {
  validate: validateTableauMove,
  apply(state, _seat, payload, ctx) {
    const input = tableauMovePayload(payload);
    const tableau = cloneTableau(state.tableau);
    const source = tableau[input.from];
    const destination = tableau[input.to];
    const index = source.indexOf(input.card);
    const run = source.splice(index);
    destination.push(...run);
    emitCardsMove(ctx, run, `tableau:${input.from}`, `tableau:${input.to}`);
    return acceptedAction({ ...state, tableau }, ctx);
  }
};
var foundationToTableau = {
  validate(state, _seat, payload) {
    const fault = playable(state);
    if (fault) return fault;
    const input = foundationTargetPayload(payload);
    if (!input) return error("bad-foundation-move", "expected {suit, to}");
    const card = state.foundations[input.suit].at(-1);
    if (!card) return error("foundation-empty", "that foundation is empty");
    const target = state.tableau[input.to]?.at(-1) ?? null;
    return canPlaceOnTableau(card, target) ? true : error("bad-tableau-target", "the foundation card does not fit that column");
  },
  apply(state, _seat, payload, ctx) {
    const input = foundationTargetPayload(payload);
    const foundations = {
      ...state.foundations,
      [input.suit]: state.foundations[input.suit].slice()
    };
    const card = foundations[input.suit].pop();
    const tableau = cloneTableau(state.tableau);
    tableau[input.to].push(card);
    emitCardsMove(ctx, [card], `foundation:${input.suit}`, `tableau:${input.to}`);
    return acceptedAction({ ...state, tableau, foundations }, ctx);
  }
};
function legalMovesFor(state) {
  if (state.stage !== "playing") return [];
  const legal = [];
  const cells = cellCount(state);
  for (let from = 0; from < cells; from++) {
    const card = state.cells[from];
    if (!card) continue;
    const suit = suitOfCard(card);
    if (suit && canPlaceOnFoundation(card, state.foundations[suit])) {
      legal.push({ id: "cell.toFoundation", payload: { from } });
    }
    for (let to = 0; to < TABLEAU_COLUMNS; to++) {
      const target = state.tableau[to]?.at(-1) ?? null;
      if (canPlaceOnTableau(card, target)) {
        legal.push({ id: "cell.toTableau", payload: { from, to } });
      }
    }
    for (let to = 0; to < cells; to++) {
      if (to === from || state.cells[to] !== null) continue;
      legal.push({ id: "cell.toCell", payload: { from, to } });
    }
  }
  for (let from = 0; from < TABLEAU_COLUMNS; from++) {
    const source = state.tableau[from];
    const top = source.at(-1);
    if (top) {
      const suit = suitOfCard(top);
      if (suit && canPlaceOnFoundation(top, state.foundations[suit])) {
        legal.push({
          id: "tableau.toFoundation",
          payload: { from }
        });
      }
      for (let to = 0; to < cells; to++) {
        if (state.cells[to] !== null) continue;
        legal.push({ id: "tableau.toCell", payload: { from, to } });
      }
    }
    for (let cardIndex3 = 0; cardIndex3 < source.length; cardIndex3++) {
      const run = source.slice(cardIndex3);
      if (!isPackedRun(run)) continue;
      for (let to = 0; to < TABLEAU_COLUMNS; to++) {
        if (to === from) continue;
        const destEmpty = (state.tableau[to]?.length ?? 0) === 0;
        if (run.length > supermoveLimit(state.cells, state.tableau, destEmpty)) continue;
        const target = state.tableau[to]?.at(-1) ?? null;
        if (!canPlaceOnTableau(run[0], target)) continue;
        legal.push({
          id: "tableau.move",
          payload: { from, card: run[0], to }
        });
      }
    }
  }
  for (const suit of SUITS) {
    const card = state.foundations[suit].at(-1);
    if (!card) continue;
    for (let to = 0; to < TABLEAU_COLUMNS; to++) {
      const target = state.tableau[to]?.at(-1) ?? null;
      if (canPlaceOnTableau(card, target)) {
        legal.push({
          id: "foundation.toTableau",
          payload: { suit, to }
        });
      }
    }
  }
  return legal;
}
function hintFor(state) {
  let best = null;
  for (const move of legalMovesFor(state)) {
    const ranked = rankHint(state, move);
    if (!ranked || ranked.score <= 0) continue;
    if (!best || ranked.score > best.score) best = { move, ...ranked };
  }
  return best ? { move: best.move, reason: hintReason(state, best.move, best.kind) } : null;
}
function rankHint(state, move) {
  switch (move.id) {
    case "tableau.toFoundation": {
      const from = move.payload.from;
      const column = state.tableau[from];
      if (!column) return null;
      const card = column.at(-1);
      const clears = column.length === 1;
      const ace = rankOfCard(card ?? "") === 1;
      return {
        score: 180 + (clears ? 20 : 0) + (ace ? 5 : 0),
        kind: clears ? "foundation-clear" : "foundation"
      };
    }
    case "cell.toFoundation": {
      const from = move.payload.from;
      const ace = rankOfCard(state.cells[from] ?? "") === 1;
      return { score: 185 + (ace ? 5 : 0), kind: "foundation-clear" };
    }
    case "cell.toTableau":
      return { score: 100, kind: "free-cell" };
    case "tableau.toCell":
      return rankParkToCell(state, move);
    case "tableau.move":
      return rankTableauMove(state, move);
    default:
      return null;
  }
}
function rankParkToCell(state, move) {
  const from = move.payload.from;
  const column = state.tableau[from];
  if (!column || column.length === 0) return null;
  if (column.length === 1) return { score: 110, kind: "free-column" };
  const exposed = column.at(-2);
  const suit = exposed ? suitOfCard(exposed) : null;
  if (exposed && suit && canPlaceOnFoundation(exposed, state.foundations[suit])) {
    return { score: 80, kind: "expose" };
  }
  return null;
}
function rankTableauMove(state, move) {
  const meta = tableauMoveMeta(state, move);
  if (!meta) return null;
  if (meta.destEmpty && meta.movingEntire) return null;
  if (meta.empties) return { score: 110, kind: "free-column" };
  if (meta.exposed) {
    const suit = suitOfCard(meta.exposed);
    if (suit && canPlaceOnFoundation(meta.exposed, state.foundations[suit])) {
      return { score: 90, kind: "expose" };
    }
  }
  if (!meta.destEmpty) return { score: 70, kind: "build" };
  return null;
}
function tableauMoveMeta(state, move) {
  if (move.id !== "tableau.move") return null;
  const input = move.payload;
  const source = state.tableau[input.from];
  const destination = state.tableau[input.to];
  if (!source || !destination) return null;
  const runIndex = source.indexOf(input.card);
  if (runIndex < 0) return null;
  const movingEntire = runIndex === 0;
  return {
    card: input.card,
    destEmpty: destination.length === 0,
    destTop: destination.at(-1) ?? null,
    empties: movingEntire,
    movingEntire,
    exposed: runIndex > 0 ? source[runIndex - 1] : null
  };
}
function moveCard(state, move) {
  const payload = move.payload;
  switch (move.id) {
    case "tableau.move":
      return typeof payload?.card === "string" ? payload.card : null;
    case "tableau.toFoundation":
    case "tableau.toCell":
      return validColumn(payload?.from) ? state.tableau[payload.from]?.at(-1) ?? null : null;
    case "cell.toTableau":
    case "cell.toFoundation":
    case "cell.toCell":
      return validCell(payload?.from, state.cells.length) ? state.cells[payload.from] ?? null : null;
    case "foundation.toTableau":
      return validSuit(payload?.suit) ? state.foundations[payload.suit].at(-1) ?? null : null;
    default:
      return null;
  }
}
function hintReason(state, move, kind) {
  const card = moveCard(state, move);
  const named = card ? nameOfCard(card) : "that card";
  const meta = tableauMoveMeta(state, move);
  const targetNamed = meta?.destTop ? nameOfCard(meta.destTop) : null;
  const exposedNamed = meta?.exposed ? nameOfCard(meta.exposed) : null;
  switch (kind) {
    case "foundation-clear":
      return move.id === "cell.toFoundation" ? `Put the ${named} up to free a cell.` : `Put the ${named} up to clear a column.`;
    case "foundation":
      return `Put the ${named} up.`;
    case "free-cell": {
      const to = move.payload?.to;
      const destTop = validColumn(to) ? state.tableau[to]?.at(-1) ?? null : null;
      return destTop ? `Play the ${named} from a free cell onto the ${nameOfCard(destTop)}.` : `Play the ${named} from a free cell onto an empty column.`;
    }
    case "free-column":
      return targetNamed ? `Move the ${named} onto the ${targetNamed} to clear a column.` : `Park the ${named} to clear a column.`;
    case "expose":
      if (move.id === "tableau.toCell") {
        const from = move.payload.from;
        const exposed = state.tableau[from]?.at(-2);
        return exposed ? `Park the ${named} to free the ${nameOfCard(exposed)}.` : `Park the ${named} in a free cell.`;
      }
      return targetNamed ? `Move the ${named} onto the ${targetNamed}${exposedNamed ? ` to free the ${exposedNamed}` : ""}.` : `Move the ${named} to an empty column${exposedNamed ? ` to free the ${exposedNamed}` : ""}.`;
    case "build":
      return targetNamed ? `Move the ${named} onto the ${targetNamed}.` : `Move the ${named} to an empty column.`;
    case "foundation-return": {
      const to = move.payload?.to;
      const destTop = validColumn(to) ? state.tableau[to]?.at(-1) ?? null : null;
      return destTop ? `Bring the ${named} back onto the ${nameOfCard(destTop)}.` : `Bring the ${named} back onto the tableau.`;
    }
    case "shift":
      return `Move the ${named} to an empty column.`;
  }
}
function canAutoFinish(state) {
  if (state.stage !== "playing") return false;
  const tableau = cloneTableau(state.tableau);
  const cells = cloneCells(state.cells);
  const foundations = {
    spades: state.foundations.spades.slice(),
    hearts: state.foundations.hearts.slice(),
    diamonds: state.foundations.diamonds.slice(),
    clubs: state.foundations.clubs.slice()
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < cells.length; index++) {
      const card = cells[index];
      if (!card) continue;
      const suit = suitOfCard(card);
      if (!suit || !canPlaceOnFoundation(card, foundations[suit])) continue;
      cells[index] = null;
      foundations[suit].push(card);
      changed = true;
    }
    for (const column of tableau) {
      const card = column.at(-1);
      if (!card) continue;
      const suit = suitOfCard(card);
      if (!suit || !canPlaceOnFoundation(card, foundations[suit])) continue;
      column.pop();
      foundations[suit].push(card);
      changed = true;
    }
  }
  const home = SUITS.reduce((sum, suit) => sum + foundations[suit].length, 0) === DECK.cardIds.length;
  return home && tableau.every((column) => column.length === 0) && cells.every((cell) => cell === null);
}
function freecellPlayerView(state) {
  return {
    rules: { ...state.rules },
    stage: state.stage,
    tableau: cloneTableau(state.tableau),
    cells: cloneCells(state.cells),
    foundations: {
      spades: state.foundations.spades.slice(),
      hearts: state.foundations.hearts.slice(),
      diamonds: state.foundations.diamonds.slice(),
      clubs: state.foundations.clubs.slice()
    },
    moves: state.moves
  };
}
var flow = {
  start: phaseFor,
  legalMoves(state) {
    return legalMovesFor(state);
  },
  legalMovesFor(state, _phase, seat) {
    return seat === 0 ? legalMovesFor(state) : [];
  },
  advance(state) {
    const ended = result(state);
    return ended ? { phase: phaseFor(state), ended } : { phase: phaseFor(state) };
  }
};
function createFreecellDef() {
  return {
    id: GAME_ID,
    configSchema: freecellConfig,
    howToPlay: freecellHowToPlay,
    setup(ctx) {
      if (!Number.isInteger(ctx.seats) || ctx.seats !== FREECELL_SEATS) {
        throw new Error("freecell requires exactly one seat");
      }
      return deal(ctx);
    },
    moves: {
      "cell.toTableau": cellToTableau,
      "cell.toFoundation": cellToFoundation,
      "cell.toCell": cellToCell,
      "tableau.toCell": tableauToCell,
      "tableau.toFoundation": tableauToFoundation,
      "tableau.move": moveTableau,
      "foundation.toTableau": foundationToTableau
    },
    flow,
    playerView: freecellPlayerView,
    end: result,
    bots: []
  };
}
var freecellGame = createFreecellDef();

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/solver.ts
var DEFAULT_WEIGHTS = {
  foundation: 8,
  freeCell: 4,
  emptyColumn: 10,
  unturned: 1,
  burden: 6,
  depth: 2
};
var DEFAULT_NODE_BUDGET = 5e5;
var FREECELL_COUNT = 52;
var SUIT_COUNT = 4;
var RANK_COUNT = 13;
var CARD_INDEX = new Map(DECK.cardIds.map((card, index) => [card, index]));
var RANK_OF = new Int8Array(FREECELL_COUNT);
var SUIT_OF = new Int8Array(FREECELL_COUNT);
var RED = new Uint8Array(FREECELL_COUNT);
for (let index = 0; index < FREECELL_COUNT; index++) {
  RANK_OF[index] = index % RANK_COUNT + 1;
  SUIT_OF[index] = Math.floor(index / RANK_COUNT);
  RED[index] = SUIT_OF[index] === 1 || SUIT_OF[index] === 2 ? 1 : 0;
}
var CARD_CHAR = Array.from(
  { length: FREECELL_COUNT },
  (_, index) => String.fromCharCode(65 + index)
);
var SUIT_NAMES = SUITS;
var EMPTY_TARGET = -1;
function cardIndex(card) {
  const index = CARD_INDEX.get(card);
  if (index === void 0) throw new Error(`solver: ${card} is not a standard deck card`);
  return index;
}
function cardOf(index) {
  const card = DECK.cardIds[index];
  if (card === void 0) throw new Error(`solver: card index ${index} out of the deck`);
  return card;
}
function boardFrom(state) {
  const foundations = new Int8Array(SUIT_COUNT);
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    foundations[suit] = state.foundations[SUIT_NAMES[suit]].length;
  }
  return {
    tableau: state.tableau.map((column) => column.map(cardIndex)),
    cells: state.cells.map((card) => card === null ? -1 : cardIndex(card)),
    foundations
  };
}
function cloneBoard(board) {
  return {
    tableau: board.tableau.map((column) => column.slice()),
    cells: board.cells.slice(),
    foundations: board.foundations.slice()
  };
}
function foundationTotal(board) {
  let total = 0;
  for (let suit = 0; suit < SUIT_COUNT; suit++) total += board.foundations[suit];
  return total;
}
function fitsTableau(card, target) {
  if (target === void 0) return true;
  return RANK_OF[card] === RANK_OF[target] - 1 && RED[card] !== RED[target];
}
function fitsFoundation(board, card) {
  return board.foundations[SUIT_OF[card]] === RANK_OF[card] - 1;
}
function isSafeToPlay(board, card) {
  const rank = RANK_OF[card];
  if (rank <= 2) return true;
  const suit = SUIT_OF[card];
  const opposite = RED[card] === 1 ? [0, 3] : [1, 2];
  const sameColourOther = RED[card] === 1 ? suit === 1 ? 2 : 1 : suit === 0 ? 3 : 0;
  for (const other of opposite) {
    if (board.foundations[other] < rank - 1) return false;
  }
  return board.foundations[sameColourOther] >= rank - 2;
}
function firstOpenCell(board) {
  for (let index = 0; index < board.cells.length; index++) {
    if (board.cells[index] < 0) return index;
  }
  return -1;
}
function openCellCount(board) {
  let count = 0;
  for (const card of board.cells) if (card < 0) count++;
  return count;
}
function emptyTableauCount(board) {
  let count = 0;
  for (const column of board.tableau) if (column.length === 0) count++;
  return count;
}
function autoplaySafe(board) {
  for (let progress = true; progress; ) {
    progress = false;
    for (let index = 0; index < board.tableau.length; index++) {
      const column = board.tableau[index];
      const card = column.at(-1);
      if (card === void 0 || !fitsFoundation(board, card) || !isSafeToPlay(board, card))
        continue;
      column.pop();
      board.foundations[SUIT_OF[card]]++;
      progress = true;
    }
    for (let cell = 0; cell < board.cells.length; cell++) {
      const card = board.cells[cell];
      if (card < 0 || !fitsFoundation(board, card) || !isSafeToPlay(board, card)) continue;
      board.cells[cell] = -1;
      board.foundations[SUIT_OF[card]]++;
      progress = true;
    }
  }
}
function normalizeTableau(tableau) {
  const keyed = tableau.map((column) => {
    let key = "";
    for (const card of column) key += CARD_CHAR[card];
    return { column, key };
  });
  keyed.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
  return keyed.map(({ column }) => column);
}
function boardKey(board) {
  let key = "";
  for (const card of board.cells) {
    key += card < 0 ? "~" : CARD_CHAR[card];
  }
  key += "#";
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    key += String.fromCharCode(48 + board.foundations[suit]);
  }
  for (const column of normalizeTableau(board.tableau)) {
    key += "|";
    for (const card of column) key += CARD_CHAR[card];
  }
  return key;
}
function boardFromKey(key) {
  const head = key.indexOf("#");
  const cells = [];
  for (let index = 0; index < head; index++) {
    const char = key.charAt(index);
    cells.push(char === "~" ? -1 : char.charCodeAt(0) - 65);
  }
  const rest = key.slice(head + 1);
  const foundations = new Int8Array(SUIT_COUNT);
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    foundations[suit] = rest.charCodeAt(suit) - 48;
  }
  const tableau = rest.slice(SUIT_COUNT + 1).split("|").map((column) => {
    const cards = [];
    for (let index = 0; index < column.length; index++) {
      cards.push(column.charCodeAt(index) - 65);
    }
    return cards;
  });
  return { tableau, cells, foundations };
}
function supermoveCap(board, destEmpty) {
  const emptyColumns = emptyTableauCount(board);
  const helpers = destEmpty ? Math.max(0, emptyColumns - 1) : emptyColumns;
  const free = openCellCount(board) + 1;
  let power = 1;
  for (let index = 0; index < helpers; index++) power *= 2;
  return free * power;
}
function resolveDestination(board, toCard) {
  return toCard === EMPTY_TARGET ? board.tableau.findIndex((column) => column.length === 0) : board.tableau.findIndex((column) => column.at(-1) === toCard);
}
function applySolverMove(board, move) {
  const next = cloneBoard(board);
  switch (move.kind) {
    case "tableauToFoundation": {
      const from = next.tableau.findIndex((column2) => column2.at(-1) === move.card);
      if (from < 0) throw new Error("solver: tableau-to-foundation lost its source column");
      const column = next.tableau[from];
      const card = column.pop();
      next.foundations[SUIT_OF[card]]++;
      break;
    }
    case "tableauToCell": {
      const from = next.tableau.findIndex((column2) => column2.at(-1) === move.card);
      if (from < 0) throw new Error("solver: tableau-to-cell lost its source column");
      const column = next.tableau[from];
      const card = column.pop();
      next.cells[firstOpenCell(next)] = card;
      break;
    }
    case "cellToFoundation": {
      const cell = next.cells.indexOf(move.card);
      if (cell < 0) throw new Error("solver: cell-to-foundation lost its card");
      next.cells[cell] = -1;
      next.foundations[SUIT_OF[move.card]]++;
      break;
    }
    case "cellToTableau": {
      const cell = next.cells.indexOf(move.card);
      if (cell < 0) throw new Error("solver: cell-to-tableau lost its card");
      next.cells[cell] = -1;
      const to = resolveDestination(next, move.toCard);
      if (to < 0) throw new Error("solver: cell-to-tableau lost its target column");
      next.tableau[to].push(move.card);
      break;
    }
    case "tableauMove": {
      const from = next.tableau.findIndex((column) => {
        const ps = packedStart(column);
        return ps >= 0 && column.indexOf(move.head) >= ps;
      });
      if (from < 0) throw new Error("solver: tableau move lost its source column");
      const source = next.tableau[from];
      const at = source.indexOf(move.head);
      const to = resolveDestination(next, move.toCard);
      if (to < 0) throw new Error("solver: tableau move lost its target column");
      const run = source.splice(at);
      next.tableau[to].push(...run);
      break;
    }
    case "foundationToTableau": {
      const rank = next.foundations[move.suit];
      if (rank === 0) throw new Error("solver: foundation pull lost its card");
      const to = resolveDestination(next, move.toCard);
      if (to < 0) throw new Error("solver: foundation pull lost its target column");
      next.foundations[move.suit]--;
      next.tableau[to].push(move.suit * RANK_COUNT + rank - 1);
      break;
    }
  }
  next.tableau = normalizeTableau(next.tableau);
  autoplaySafe(next);
  return next;
}
function packedStart(column) {
  if (column.length === 0) return -1;
  let firstAt = column.length - 1;
  while (firstAt > 0) {
    const above = column[firstAt - 1];
    const below = column[firstAt];
    if (RANK_OF[below] !== RANK_OF[above] - 1 || RED[below] === RED[above]) break;
    firstAt--;
  }
  return firstAt;
}
function destinationSlots(board) {
  const slots = [];
  const kinds = /* @__PURE__ */ new Set();
  let tookEmpty = false;
  for (let to = 0; to < board.tableau.length; to++) {
    const column = board.tableau[to];
    if (column.length === 0) {
      if (tookEmpty) continue;
      tookEmpty = true;
      slots.push({ to, card: EMPTY_TARGET });
      continue;
    }
    const top = column.at(-1);
    const kind = RANK_OF[top] * 2 + RED[top];
    if (kinds.has(kind)) continue;
    kinds.add(kind);
    slots.push({ to, card: top });
  }
  return slots;
}
function generateMoves(board) {
  const scored = [];
  const push = (move, score) => scored.push({ move, score });
  const slots = destinationSlots(board);
  const openCell = firstOpenCell(board) >= 0;
  for (let from = 0; from < board.tableau.length; from++) {
    const source = board.tableau[from];
    if (source.length === 0) continue;
    const top = source.at(-1);
    if (fitsFoundation(board, top)) push({ kind: "tableauToFoundation", card: top }, 40);
    const firstAt = packedStart(source);
    for (let at = firstAt; at < source.length; at++) {
      if (at > firstAt && !fitsFoundation(board, source[at - 1])) continue;
      const head = source[at];
      const runLength = source.length - at;
      const wholeColumn = at === 0;
      for (const slot of slots) {
        if (slot.to === from) continue;
        const destination = board.tableau[slot.to];
        const destEmpty = destination.length === 0;
        if (!fitsTableau(head, destination.at(-1))) continue;
        if (runLength > supermoveCap(board, destEmpty)) continue;
        if (wholeColumn && destEmpty) continue;
        const score = wholeColumn ? 90 : firstAt > 0 && at === firstAt ? 70 + firstAt : 30;
        push({ kind: "tableauMove", head, toCard: slot.card }, score);
      }
    }
  }
  if (openCell) {
    for (let from = 0; from < board.tableau.length; from++) {
      const column = board.tableau[from];
      if (column.length === 0) continue;
      const score = column.length === 1 ? 80 : 6;
      push({ kind: "tableauToCell", card: column.at(-1) }, score);
    }
  }
  for (let cell = 0; cell < board.cells.length; cell++) {
    const card = board.cells[cell];
    if (card < 0) continue;
    if (fitsFoundation(board, card)) push({ kind: "cellToFoundation", card }, 40);
    for (const slot of slots) {
      if (fitsTableau(card, board.tableau[slot.to].at(-1))) {
        push({ kind: "cellToTableau", card, toCard: slot.card }, 45);
      }
    }
  }
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    const rank = board.foundations[suit];
    if (rank === 0) continue;
    const card = suit * RANK_COUNT + rank - 1;
    for (const slot of slots) {
      if (slot.card === EMPTY_TARGET) continue;
      if (fitsTableau(card, board.tableau[slot.to].at(-1))) {
        push({ kind: "foundationToTableau", suit, toCard: slot.card }, 5);
      }
    }
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.map((entry) => entry.move);
}
function evaluate(board, weights) {
  let unturned = 0;
  let burden = 0;
  for (const column of board.tableau) {
    unturned += column.length;
    if (column.length > 0) burden += packedStart(column);
  }
  return foundationTotal(board) * weights.foundation + openCellCount(board) * weights.freeCell + emptyTableauCount(board) * weights.emptyColumn - unturned * weights.unturned - burden * weights.burden;
}
function better(left, right) {
  return left.score !== right.score ? left.score > right.score : left.seq < right.seq;
}
var FrontierHeap = class {
  items = [];
  get size() {
    return this.items.length;
  }
  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = index - 1 >> 1;
      if (!better(items[index], items[parent])) break;
      [items[index], items[parent]] = [items[parent], items[index]];
      index = parent;
    }
  }
  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length === 0 || last === void 0) return top;
    items[0] = last;
    let index = 0;
    for (; ; ) {
      const left = index * 2 + 1;
      const right = left + 1;
      let best = index;
      if (left < items.length && better(items[left], items[best])) best = left;
      if (right < items.length && better(items[right], items[best])) best = right;
      if (best === index) break;
      [items[index], items[best]] = [items[best], items[index]];
      index = best;
    }
    return top;
  }
};
function solveFreecell(state, options = {}) {
  const nodeBudget = options.nodeBudget ?? DEFAULT_NODE_BUDGET;
  const maxDepth = options.maxDepth ?? 2e3;
  const weights = { ...DEFAULT_WEIGHTS, ...options.weights };
  const root = boardFrom(state);
  root.tableau = normalizeTableau(root.tableau);
  autoplaySafe(root);
  if (foundationTotal(root) === FREECELL_COUNT) {
    return { outcome: "solved", nodes: 0, moves: 0, line: engineLineFor(state, []) };
  }
  const trail = [];
  const rootKey = boardKey(root);
  const seen = /* @__PURE__ */ new Set([rootKey]);
  const frontier = new FrontierHeap();
  frontier.push({ key: rootKey, score: evaluate(root, weights), depth: 0, seq: 0, trail: -1 });
  let nodes = 0;
  let seq = 1;
  const lineFor = (last, from) => {
    const path = [last];
    for (let step = from; step >= 0; step = trail[step].parent) path.push(trail[step].move);
    path.reverse();
    return engineLineFor(state, path);
  };
  while (frontier.size > 0) {
    if (nodes >= nodeBudget) return { outcome: "budget", nodes, moves: 0, line: [] };
    const current = frontier.pop();
    if (current.depth >= maxDepth) continue;
    const board = boardFromKey(current.key);
    const depth = current.depth + 1;
    for (const move of generateMoves(board)) {
      if (nodes >= nodeBudget) break;
      const next = applySolverMove(board, move);
      nodes++;
      if (foundationTotal(next) === FREECELL_COUNT) {
        return { outcome: "solved", nodes, moves: depth, line: lineFor(move, current.trail) };
      }
      const key = boardKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      trail.push({ move, parent: current.trail });
      frontier.push({
        key,
        score: evaluate(next, weights) - depth * weights.depth,
        depth,
        seq: seq++,
        trail: trail.length - 1
      });
    }
  }
  return { outcome: nodes >= nodeBudget ? "budget" : "exhausted", nodes, moves: 0, line: [] };
}
function engineLineFor(state, path) {
  const tableau = state.tableau.map((column) => column.map(cardIndex));
  const cells = state.cells.map((card) => card === null ? -1 : cardIndex(card));
  const foundations = new Int8Array(SUIT_COUNT);
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    foundations[suit] = state.foundations[SUIT_NAMES[suit]].length;
  }
  const seal = { tableau, cells, foundations };
  const line = [];
  const destination = (toCard) => toCard === EMPTY_TARGET ? seal.tableau.findIndex((column) => column.length === 0) : seal.tableau.findIndex((column) => column.at(-1) === toCard);
  const drain = () => {
    for (let progress = true; progress; ) {
      progress = false;
      for (let from = 0; from < seal.tableau.length; from++) {
        const column = seal.tableau[from];
        const card = column.at(-1);
        if (card === void 0) continue;
        if (seal.foundations[SUIT_OF[card]] !== RANK_OF[card] - 1 || !isSafeToPlay(seal, card))
          continue;
        column.pop();
        seal.foundations[SUIT_OF[card]]++;
        line.push({ id: "tableau.toFoundation", payload: { from } });
        progress = true;
      }
      for (let cell = 0; cell < seal.cells.length; cell++) {
        const card = seal.cells[cell];
        if (card < 0) continue;
        if (seal.foundations[SUIT_OF[card]] !== RANK_OF[card] - 1 || !isSafeToPlay(seal, card))
          continue;
        seal.cells[cell] = -1;
        seal.foundations[SUIT_OF[card]]++;
        line.push({ id: "cell.toFoundation", payload: { from: cell } });
        progress = true;
      }
    }
  };
  drain();
  for (const move of path) {
    switch (move.kind) {
      case "tableauToFoundation": {
        const from = seal.tableau.findIndex((column) => column.at(-1) === move.card);
        if (from < 0) throw new Error("replay: tableau-to-foundation lost its source column");
        seal.tableau[from].pop();
        seal.foundations[SUIT_OF[move.card]]++;
        line.push({ id: "tableau.toFoundation", payload: { from } });
        break;
      }
      case "tableauToCell": {
        const from = seal.tableau.findIndex((column) => column.at(-1) === move.card);
        if (from < 0) throw new Error("replay: tableau-to-cell lost its source column");
        seal.tableau[from].pop();
        const to = seal.cells.indexOf(-1);
        if (to < 0) throw new Error("replay: tableau-to-cell lost its free cell");
        seal.cells[to] = move.card;
        line.push({ id: "tableau.toCell", payload: { from, to } });
        break;
      }
      case "cellToFoundation": {
        const from = seal.cells.indexOf(move.card);
        if (from < 0) throw new Error("replay: cell-to-foundation lost its card");
        seal.cells[from] = -1;
        seal.foundations[SUIT_OF[move.card]]++;
        line.push({ id: "cell.toFoundation", payload: { from } });
        break;
      }
      case "cellToTableau": {
        const from = seal.cells.indexOf(move.card);
        if (from < 0) throw new Error("replay: cell-to-tableau lost its card");
        seal.cells[from] = -1;
        const to = destination(move.toCard);
        if (to < 0) throw new Error("replay: cell-to-tableau lost its target column");
        seal.tableau[to].push(move.card);
        line.push({ id: "cell.toTableau", payload: { from, to } });
        break;
      }
      case "tableauMove": {
        const from = seal.tableau.findIndex((column) => {
          const ps = packedStart(column);
          return ps >= 0 && column.indexOf(move.head) >= ps;
        });
        if (from < 0) throw new Error("replay: tableau move lost its source column");
        const at = seal.tableau[from].indexOf(move.head);
        const to = destination(move.toCard);
        if (to < 0) throw new Error("replay: tableau move lost its target column");
        const run = seal.tableau[from].splice(at);
        seal.tableau[to].push(...run);
        line.push({ id: "tableau.move", payload: { from, card: cardOf(move.head), to } });
        break;
      }
      case "foundationToTableau": {
        const rank = seal.foundations[move.suit];
        if (rank === 0) throw new Error("replay: foundation pull lost its card");
        const to = destination(move.toCard);
        if (to < 0) throw new Error("replay: foundation pull lost its target column");
        seal.foundations[move.suit]--;
        seal.tableau[to].push(move.suit * RANK_COUNT + rank - 1);
        line.push({
          id: "foundation.toTableau",
          payload: { suit: SUIT_NAMES[move.suit], to }
        });
        break;
      }
    }
    drain();
  }
  return line;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-freecell/src/winnable.ts
var DEFAULT_MAX_CANDIDATES = 12;
function freecellDealFor(seed, freeCells) {
  return createSession(freecellGame, {
    seed,
    config: freecellConfig.resolve({ freeCells }),
    seats: 1
  }).state;
}
function nextCandidate(seed) {
  let value = seed | 0;
  value = Math.imul(value ^ value >>> 16, 569420461);
  value = Math.imul(value ^ value >>> 15, 1935289751);
  return value ^ value >>> 15 | 0;
}
function findWinnableSeed(startSeed, freeCells, options = {}) {
  const maxCandidates = options.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  let seed = startSeed | 0;
  for (let rejected = 0; rejected < maxCandidates; rejected++) {
    const solved = solveFreecell(freecellDealFor(seed, freeCells), options);
    if (solved.outcome === "solved") {
      return { seed, rejected, winnable: true, line: solved.line };
    }
    seed = nextCandidate(seed);
  }
  return { seed: startSeed | 0, rejected: maxCandidates, winnable: false, line: [] };
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/cards.ts
var KLONDIKE_SEATS = 1;
var TABLEAU_COLUMNS2 = 7;
var DECK2 = stdDeck();
var SUITS2 = ["spades", "hearts", "diamonds", "clubs"];
function suitOfCard2(card) {
  const suit = DECK2.faces[card]?.suit;
  return SUITS2.includes(suit) ? suit : null;
}
function rankOfCard2(card) {
  const rank = DECK2.faces[card]?.rank;
  return typeof rank === "number" ? rank : -1;
}
function colorOfCard2(card) {
  const color = DECK2.faces[card]?.color;
  return color === "red" || color === "black" ? color : null;
}
function isKing2(card) {
  return rankOfCard2(card) === 13;
}
var RANK_NAMES2 = [
  "",
  "Ace",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "Jack",
  "Queen",
  "King"
];
function nameOfCard2(card) {
  const rank = rankOfCard2(card);
  const suit = suitOfCard2(card);
  const rankName = rank >= 1 && rank <= 13 ? RANK_NAMES2[rank] : null;
  return rankName && suit ? `${rankName} of ${suit}` : card;
}
function isPackedRun2(cards) {
  for (let index = 1; index < cards.length; index++) {
    const above = cards[index - 1];
    const below = cards[index];
    if (rankOfCard2(below) !== rankOfCard2(above) - 1) return false;
    if (colorOfCard2(below) === colorOfCard2(above)) return false;
  }
  return cards.length > 0;
}
function canPlaceOnTableau2(card, target) {
  if (target === null) return isKing2(card);
  return rankOfCard2(card) === rankOfCard2(target) - 1 && colorOfCard2(card) !== colorOfCard2(target);
}
function canPlaceOnFoundation2(card, foundation) {
  const suit = suitOfCard2(card);
  if (!suit) return false;
  const top = foundation.at(-1);
  if (!top) return rankOfCard2(card) === 1;
  return suitOfCard2(top) === suit && rankOfCard2(card) === rankOfCard2(top) + 1;
}
var orderKlondikeHand = keepHandOrder;

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/config.ts
var klondikeConfig = defineConfig(
  [
    {
      key: "drawCount",
      kind: "enum",
      label: "Stock draw",
      group: "Deal",
      options: [
        { value: 3, label: "Draw three \u2014 classic" },
        { value: 1, label: "Draw one \u2014 relaxed" }
      ],
      default: 3,
      help: "Turn one or three cards at a time. The waste may be recycled without a pass limit."
    }
  ],
  [
    { id: "classic", label: "Classic", values: {} },
    { id: "relaxed", label: "Relaxed", values: { drawCount: 1 } }
  ]
);

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/howto.ts
var klondikeHowToPlay = {
  summary: "The seven-column solitaire classic, dealt deterministically for a fresh table or the daily.",
  objective: "Build all four foundations from Ace to King, one suit per pile.",
  sections: [
    {
      heading: "The deal",
      body: [
        "Seven tableau columns hold one through seven cards. Only each column\u2019s top card begins face up; the other twenty-four cards form the stock."
      ]
    },
    {
      heading: "Build the tableau",
      body: [
        "Place cards in descending rank and alternating colors. A packed face-up run moves together. Only a King \u2014 alone or heading a run \u2014 may enter an empty column."
      ]
    },
    {
      heading: "Turn and recycle",
      body: [
        "Classic turns three stock cards at a time; Relaxed turns one. Only the top waste card may move. When stock empties, turn the waste back over without shuffling. There is no pass limit."
      ]
    },
    {
      heading: "Foundations",
      body: [
        "Start each suit with its Ace, then build upward to King. A foundation card may return to the tableau if you need to unwind a line."
      ]
    },
    {
      heading: "Clear the table",
      body: [
        "Moving the last face-up card from a column automatically turns the newly exposed card. Finish all four foundations to win."
      ]
    }
  ]
};

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/catalog.ts
var klondikeCatalog = defineGameCatalog({
  id: "klondike",
  gameId: "klondike",
  name: "Klondike",
  subtitle: "the solitaire classic",
  tagline: "Clear the daily table",
  description: "Build seven columns down in alternating colors, turn the stock, and send every suit home from Ace to King. The same daily deal waits for everyone.",
  facts: ["1 player", "daily seeded deal", "offline"],
  accent: "#3f7d62",
  shade: "#1f4b3a",
  art: [
    { label: "A\u2665", tint: ["#b8593f", "#6e2a1a"] },
    { label: "K\u2663", tint: ["#3f7d62", "#1f4b3a"] },
    { label: "Q\u2666", tint: ["#e2b049", "#8a6a1c"] }
  ],
  href: "/klondike",
  howToPlay: klondikeHowToPlay,
  seats: [1],
  configSchema: klondikeConfig,
  handOrder: orderKlondikeHand,
  modes: [
    {
      id: "daily",
      preset: "classic",
      name: "Daily",
      tagline: "One table for everyone",
      description: "A date-seeded Draw Three deal. Replay it, share it, or come back tomorrow for a fresh table.",
      facts: ["draw three", "same daily deal", "unlimited passes"],
      accent: "#e2b049",
      shade: "#8a6a1c",
      motif: "clock"
    },
    {
      id: "classic",
      preset: "classic",
      name: "Classic",
      tagline: "Turn three",
      description: "A fresh seeded deal with three cards turned from the stock at a time.",
      facts: ["draw three", "fresh deal", "unlimited passes"],
      accent: "#3f7d62",
      shade: "#1f4b3a",
      art: [
        { label: "K\u2660", tint: ["#3f7d62", "#1f4b3a"] },
        { label: "Q\u2665", tint: ["#b8593f", "#6e2a1a"] }
      ]
    },
    {
      id: "relaxed",
      preset: "relaxed",
      name: "Relaxed",
      tagline: "Turn one",
      description: "A gentler fresh deal: every stock card arrives one at a time.",
      facts: ["draw one", "fresh deal", "unlimited passes"],
      accent: "#4ba1ba",
      shade: "#25586e",
      art: [
        { label: "A\u2666", tint: ["#4ba1ba", "#25586e"] },
        { label: "2\u2666", tint: ["#e2b049", "#8a6a1c"] }
      ]
    }
  ]
});

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/game.ts
var GAME_ID2 = "klondike";
var DEAL_STAGGER_MS2 = 55;
var KlondikeFx = {
  StockDraw: "klondike.stock-draw",
  StockRecycle: "klondike.stock-recycle",
  CardsMove: "klondike.cards-move",
  TableauFlip: "klondike.tableau-flip",
  FoundationBuild: "klondike.foundation-build",
  Win: "klondike.win"
};
function error2(code, message) {
  return { code, message };
}
function emptyFoundations2() {
  return { spades: [], hearts: [], diamonds: [], clubs: [] };
}
function foundationCount2(state) {
  return SUITS2.reduce((sum, suit) => sum + state.foundations[suit].length, 0);
}
function result2(state) {
  if (state.stage !== "won" && foundationCount2(state) !== DECK2.cardIds.length) return null;
  return {
    winner: 0,
    rankings: [
      {
        seat: 0,
        rank: 1,
        detail: { moves: state.moves, recycles: state.recycles }
      }
    ],
    reason: `solved in ${state.moves} moves`
  };
}
function phaseFor2(state) {
  return {
    phase: state.stage,
    actor: state.stage === "playing" ? 0 : null,
    round: 1
  };
}
function validColumn2(value) {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < TABLEAU_COLUMNS2;
}
function validSuit2(value) {
  return typeof value === "string" && SUITS2.includes(value);
}
function tableauMovePayload2(payload) {
  const input = payload;
  return input && validColumn2(input.from) && validColumn2(input.to) && input.from !== input.to && typeof input.card === "string" ? { from: input.from, card: input.card, to: input.to } : null;
}
function tableauTargetPayload(payload) {
  const to = payload?.to;
  return validColumn2(to) ? { to } : null;
}
function tableauSourcePayload2(payload) {
  const from = payload?.from;
  return validColumn2(from) ? { from } : null;
}
function foundationTargetPayload2(payload) {
  const input = payload;
  return input && validSuit2(input.suit) && validColumn2(input.to) ? { suit: input.suit, to: input.to } : null;
}
function cloneTableau2(tableau) {
  return tableau.map((column) => ({ down: column.down.slice(), up: column.up.slice() }));
}
function emitCardsMove2(ctx, cards, from, to) {
  ctx.fx.emit(KlondikeFx.CardsMove, { cards: cards.slice(), from, to, dur: 220 });
}
function autoFlip(tableau, columnIndex, ctx) {
  const column = tableau[columnIndex];
  if (!column || column.up.length > 0 || column.down.length === 0) return;
  const card = column.down.pop();
  column.up.push(card);
  ctx.fx.emit(Fx.FlipCard, { card, from: `tableau:${columnIndex}`, to: `tableau:${columnIndex}` });
  ctx.fx.emit(KlondikeFx.TableauFlip, { column: columnIndex, card }, 40);
}
function acceptedAction2(state, ctx) {
  const moves = state.moves + 1;
  if (foundationCount2(state) !== DECK2.cardIds.length) return { ...state, moves };
  ctx.fx.emit(KlondikeFx.Win, { moves, recycles: state.recycles }, 180);
  ctx.fx.emit(Fx.RoundEnd, { reason: "foundations-complete" }, 260);
  return { ...state, moves, stage: "won" };
}
function deal2(ctx) {
  const order = ctx.rng.shuffle([...DECK2.cardIds]);
  const tableau = Array.from({ length: TABLEAU_COLUMNS2 }, () => ({
    down: [],
    up: []
  }));
  let cursor = 0;
  for (let pass = 0; pass < TABLEAU_COLUMNS2; pass++) {
    for (let columnIndex = pass; columnIndex < TABLEAU_COLUMNS2; columnIndex++) {
      const card = order[cursor++];
      const faceUp = pass === columnIndex;
      const column = tableau[columnIndex];
      (faceUp ? column.up : column.down).push(card);
      ctx.fx.emit(
        Fx.DealCard,
        {
          card: faceUp ? card : "??",
          from: "stock",
          to: `tableau:${columnIndex}`,
          faceDown: !faceUp,
          dur: 220
        },
        (cursor - 1) * DEAL_STAGGER_MS2
      );
    }
  }
  return {
    rules: ctx.config,
    stage: "playing",
    stock: order.slice(cursor),
    waste: [],
    tableau,
    foundations: emptyFoundations2(),
    moves: 0,
    recycles: 0
  };
}
function playable2(state) {
  return state.stage === "playing" ? null : error2("game-over", "this deal is already complete");
}
var drawStock = {
  validate(state) {
    return playable2(state) ?? (state.stock.length > 0 ? true : error2("stock-empty", "recycle the waste first"));
  },
  apply(state, _seat, _payload, ctx) {
    const stock = state.stock.slice();
    const waste = state.waste.slice();
    const drawn = [];
    const count = Math.min(state.rules.drawCount, stock.length);
    for (let index = 0; index < count; index++) {
      const card = stock.pop();
      drawn.push(card);
      waste.push(card);
    }
    ctx.fx.emit(KlondikeFx.StockDraw, { cards: drawn, count: drawn.length, drawCount: count });
    for (let index = 0; index < drawn.length; index++) {
      ctx.fx.emit(
        Fx.DrawCard,
        { card: drawn[index], seat: 0, from: "stock", to: "waste", dur: 180 },
        index * 55
      );
    }
    return acceptedAction2({ ...state, stock, waste }, ctx);
  }
};
var recycleStock = {
  validate(state) {
    const fault = playable2(state);
    if (fault) return fault;
    if (state.stock.length > 0)
      return error2("stock-not-empty", "finish the stock before recycling");
    return state.waste.length > 0 ? true : error2("waste-empty", "there are no waste cards to recycle");
  },
  apply(state, _seat, _payload, ctx) {
    const stock = state.waste.slice().reverse();
    ctx.fx.emit(Fx.ShuffleStock, { count: stock.length, shuffled: false });
    ctx.fx.emit(KlondikeFx.StockRecycle, { count: stock.length, pass: state.recycles + 1 });
    return acceptedAction2({ ...state, stock, waste: [], recycles: state.recycles + 1 }, ctx);
  }
};
function validateTableauMove2(state, _seat, payload) {
  const fault = playable2(state);
  if (fault) return fault;
  const input = tableauMovePayload2(payload);
  if (!input) return error2("bad-tableau-move", "expected {from, card, to} with distinct columns");
  const source = state.tableau[input.from];
  const destination = state.tableau[input.to];
  const index = source.up.indexOf(input.card);
  if (index < 0) return error2("card-not-face-up", `${input.card} is not face up in that column`);
  const run = source.up.slice(index);
  if (!isPackedRun2(run)) return error2("broken-run", "that face-up suffix is not a packed run");
  const target = destination.up.at(-1) ?? null;
  return canPlaceOnTableau2(run[0], target) ? true : error2("bad-tableau-target", "the run does not fit that column");
}
var moveTableau2 = {
  validate: validateTableauMove2,
  apply(state, _seat, payload, ctx) {
    const input = tableauMovePayload2(payload);
    const tableau = cloneTableau2(state.tableau);
    const source = tableau[input.from];
    const destination = tableau[input.to];
    const index = source.up.indexOf(input.card);
    const run = source.up.splice(index);
    destination.up.push(...run);
    emitCardsMove2(ctx, run, `tableau:${input.from}`, `tableau:${input.to}`);
    autoFlip(tableau, input.from, ctx);
    return acceptedAction2({ ...state, tableau }, ctx);
  }
};
var wasteToTableau = {
  validate(state, _seat, payload) {
    const fault = playable2(state);
    if (fault) return fault;
    const input = tableauTargetPayload(payload);
    if (!input) return error2("bad-target", "expected {to} with a tableau column");
    const card = state.waste.at(-1);
    if (!card) return error2("waste-empty", "there is no waste card to move");
    const target = state.tableau[input.to]?.up.at(-1) ?? null;
    return canPlaceOnTableau2(card, target) ? true : error2("bad-tableau-target", "the waste card does not fit that column");
  },
  apply(state, _seat, payload, ctx) {
    const input = tableauTargetPayload(payload);
    const waste = state.waste.slice();
    const card = waste.pop();
    const tableau = cloneTableau2(state.tableau);
    tableau[input.to].up.push(card);
    emitCardsMove2(ctx, [card], "waste", `tableau:${input.to}`);
    return acceptedAction2({ ...state, waste, tableau }, ctx);
  }
};
var wasteToFoundation = {
  validate(state) {
    const fault = playable2(state);
    if (fault) return fault;
    const card = state.waste.at(-1);
    if (!card) return error2("waste-empty", "there is no waste card to move");
    const suit = suitOfCard2(card);
    return suit && canPlaceOnFoundation2(card, state.foundations[suit]) ? true : error2("bad-foundation-target", "the waste card cannot move to its foundation");
  },
  apply(state, _seat, _payload, ctx) {
    const waste = state.waste.slice();
    const card = waste.pop();
    const suit = suitOfCard2(card);
    const foundations = { ...state.foundations, [suit]: [...state.foundations[suit], card] };
    emitCardsMove2(ctx, [card], "waste", `foundation:${suit}`);
    ctx.fx.emit(KlondikeFx.FoundationBuild, { suit, card, count: foundations[suit].length });
    return acceptedAction2({ ...state, waste, foundations }, ctx);
  }
};
var tableauToFoundation2 = {
  validate(state, _seat, payload) {
    const fault = playable2(state);
    if (fault) return fault;
    const input = tableauSourcePayload2(payload);
    if (!input) return error2("bad-source", "expected {from} with a tableau column");
    const card = state.tableau[input.from]?.up.at(-1);
    if (!card) return error2("tableau-empty", "that column has no face-up card");
    const suit = suitOfCard2(card);
    return suit && canPlaceOnFoundation2(card, state.foundations[suit]) ? true : error2("bad-foundation-target", "that card cannot move to its foundation");
  },
  apply(state, _seat, payload, ctx) {
    const input = tableauSourcePayload2(payload);
    const tableau = cloneTableau2(state.tableau);
    const card = tableau[input.from].up.pop();
    const suit = suitOfCard2(card);
    const foundations = { ...state.foundations, [suit]: [...state.foundations[suit], card] };
    emitCardsMove2(ctx, [card], `tableau:${input.from}`, `foundation:${suit}`);
    ctx.fx.emit(KlondikeFx.FoundationBuild, { suit, card, count: foundations[suit].length });
    autoFlip(tableau, input.from, ctx);
    return acceptedAction2({ ...state, tableau, foundations }, ctx);
  }
};
var foundationToTableau2 = {
  validate(state, _seat, payload) {
    const fault = playable2(state);
    if (fault) return fault;
    const input = foundationTargetPayload2(payload);
    if (!input) return error2("bad-foundation-move", "expected {suit, to}");
    const card = state.foundations[input.suit].at(-1);
    if (!card) return error2("foundation-empty", "that foundation is empty");
    const target = state.tableau[input.to]?.up.at(-1) ?? null;
    return canPlaceOnTableau2(card, target) ? true : error2("bad-tableau-target", "the foundation card does not fit that column");
  },
  apply(state, _seat, payload, ctx) {
    const input = foundationTargetPayload2(payload);
    const foundations = {
      ...state.foundations,
      [input.suit]: state.foundations[input.suit].slice()
    };
    const card = foundations[input.suit].pop();
    const tableau = cloneTableau2(state.tableau);
    tableau[input.to].up.push(card);
    emitCardsMove2(ctx, [card], `foundation:${input.suit}`, `tableau:${input.to}`);
    return acceptedAction2({ ...state, tableau, foundations }, ctx);
  }
};
function legalMovesFor2(state) {
  if (state.stage !== "playing") return [];
  const legal = [];
  if (state.stock.length > 0) legal.push({ id: "stock.draw" });
  else if (state.waste.length > 0) legal.push({ id: "stock.recycle" });
  const wasteCard = state.waste.at(-1);
  if (wasteCard) {
    const suit = suitOfCard2(wasteCard);
    if (suit && canPlaceOnFoundation2(wasteCard, state.foundations[suit])) {
      legal.push({ id: "waste.toFoundation", hint: `Move ${wasteCard} to its foundation` });
    }
    for (let to = 0; to < TABLEAU_COLUMNS2; to++) {
      const target = state.tableau[to]?.up.at(-1) ?? null;
      if (canPlaceOnTableau2(wasteCard, target)) {
        legal.push({ id: "waste.toTableau", payload: { to } });
      }
    }
  }
  for (let from = 0; from < TABLEAU_COLUMNS2; from++) {
    const source = state.tableau[from];
    const top = source.up.at(-1);
    if (top) {
      const suit = suitOfCard2(top);
      if (suit && canPlaceOnFoundation2(top, state.foundations[suit])) {
        legal.push({
          id: "tableau.toFoundation",
          payload: { from }
        });
      }
    }
    for (let cardIndex3 = 0; cardIndex3 < source.up.length; cardIndex3++) {
      const run = source.up.slice(cardIndex3);
      if (!isPackedRun2(run)) continue;
      for (let to = 0; to < TABLEAU_COLUMNS2; to++) {
        if (to === from) continue;
        const target = state.tableau[to]?.up.at(-1) ?? null;
        if (!canPlaceOnTableau2(run[0], target)) continue;
        legal.push({
          id: "tableau.move",
          payload: { from, card: run[0], to }
        });
      }
    }
  }
  for (const suit of SUITS2) {
    const card = state.foundations[suit].at(-1);
    if (!card) continue;
    for (let to = 0; to < TABLEAU_COLUMNS2; to++) {
      const target = state.tableau[to]?.up.at(-1) ?? null;
      if (canPlaceOnTableau2(card, target)) {
        legal.push({
          id: "foundation.toTableau",
          payload: { suit, to }
        });
      }
    }
  }
  return legal;
}
function hintFor2(state) {
  let best = null;
  for (const move of legalMovesFor2(state)) {
    const ranked = rankHint2(state, move);
    if (!ranked || ranked.score <= 0) continue;
    if (!best || ranked.score > best.score) best = { move, ...ranked };
  }
  return best ? { move: best.move, reason: hintReason2(state, best.move, best.kind) } : null;
}
function rankHint2(state, move) {
  switch (move.id) {
    case "tableau.toFoundation": {
      const from = move.payload.from;
      const column = state.tableau[from];
      if (!column) return null;
      const uncovers = column.up.length === 1 && column.down.length > 0;
      const ace = rankOfCard2(column.up.at(-1) ?? "") === 1;
      return {
        score: 180 + (uncovers ? 20 + column.down.length : 0) + (ace ? 5 : 0),
        kind: uncovers ? "foundation-uncover" : "foundation"
      };
    }
    case "waste.toFoundation":
      return {
        score: 180 + (rankOfCard2(state.waste.at(-1) ?? "") === 1 ? 5 : 0),
        kind: "foundation"
      };
    case "tableau.move":
      return rankTableauMove2(state, move);
    case "waste.toTableau":
      return { score: 80, kind: "waste-tableau" };
    case "stock.draw":
      return { score: 10, kind: "draw" };
    case "stock.recycle":
      return recycleUnlocksPlay(state) ? { score: 10, kind: "recycle" } : null;
    default:
      return null;
  }
}
function wasteCardHasHome(state, card) {
  const suit = suitOfCard2(card);
  if (suit && canPlaceOnFoundation2(card, state.foundations[suit])) return true;
  for (let to = 0; to < TABLEAU_COLUMNS2; to++) {
    if (canPlaceOnTableau2(card, state.tableau[to]?.up.at(-1) ?? null)) return true;
  }
  return false;
}
function recycleUnlocksPlay(state) {
  if (state.waste.length === 0) return false;
  const stock = state.waste.slice().reverse();
  const waste = [];
  const drawCount = state.rules.drawCount;
  while (stock.length > 0) {
    const count = Math.min(drawCount, stock.length);
    for (let index = 0; index < count; index++) waste.push(stock.pop());
    const top = waste.at(-1);
    if (top && wasteCardHasHome(state, top)) return true;
  }
  return false;
}
function rankTableauMove2(state, move) {
  const meta = tableauMoveMeta2(state, move);
  if (!meta) return null;
  if (meta.destEmpty && isKing2(meta.card) && meta.empties) return null;
  if (meta.uncovers) return { score: 100 + meta.downs, kind: "uncover" };
  if (meta.exposed) {
    const suit = suitOfCard2(meta.exposed);
    if (!suit || !canPlaceOnFoundation2(meta.exposed, state.foundations[suit])) return null;
    return { score: 90, kind: "expose" };
  }
  if (meta.empties && !hasEmptyColumn(state) && kingNeedsEmpty(state)) {
    return { score: 60, kind: "empty-for-king" };
  }
  return null;
}
function tableauMoveMeta2(state, move) {
  if (move.id !== "tableau.move") return null;
  const input = move.payload;
  const source = state.tableau[input.from];
  const destination = state.tableau[input.to];
  if (!source || !destination) return null;
  const runIndex = source.up.indexOf(input.card);
  if (runIndex < 0) return null;
  const movingEntireUp = runIndex === 0;
  return {
    card: input.card,
    downs: source.down.length,
    destEmpty: destination.up.length === 0,
    destTop: destination.up.at(-1) ?? null,
    empties: movingEntireUp && source.down.length === 0,
    exposed: runIndex > 0 ? source.up[runIndex - 1] : null,
    uncovers: movingEntireUp && source.down.length > 0
  };
}
function hasEmptyColumn(state) {
  return state.tableau.some((column) => column.down.length === 0 && column.up.length === 0);
}
function kingNeedsEmpty(state) {
  const waste = state.waste.at(-1);
  if (waste && isKing2(waste)) return true;
  return state.tableau.some((column) => {
    const index = column.up.findIndex((card) => isKing2(card));
    if (index < 0) return false;
    return !(index === 0 && column.down.length === 0);
  });
}
function moveCard2(state, move) {
  const payload = move.payload;
  switch (move.id) {
    case "tableau.move":
      return typeof payload?.card === "string" ? payload.card : null;
    case "tableau.toFoundation":
      return validColumn2(payload?.from) ? state.tableau[payload.from]?.up.at(-1) ?? null : null;
    case "waste.toTableau":
    case "waste.toFoundation":
      return state.waste.at(-1) ?? null;
    case "foundation.toTableau":
      return validSuit2(payload?.suit) ? state.foundations[payload.suit].at(-1) ?? null : null;
    default:
      return null;
  }
}
function hintReason2(state, move, kind) {
  const card = moveCard2(state, move);
  const named = card ? nameOfCard2(card) : "that card";
  const meta = tableauMoveMeta2(state, move);
  const targetNamed = meta?.destTop ? nameOfCard2(meta.destTop) : null;
  const exposedNamed = meta?.exposed ? nameOfCard2(meta.exposed) : null;
  switch (kind) {
    case "foundation-uncover":
      return `Put the ${named} up to turn a hidden card.`;
    case "foundation":
      return `Put the ${named} up.`;
    case "uncover":
      return targetNamed ? `Move the ${named} onto the ${targetNamed} to turn a hidden card.` : `Move the ${named} to an empty column to turn a hidden card.`;
    case "expose":
      return targetNamed ? `Move the ${named} onto the ${targetNamed}${exposedNamed ? ` to free the ${exposedNamed}` : ""}.` : `Move the ${named} to an empty column${exposedNamed ? ` to free the ${exposedNamed}` : ""}.`;
    case "waste-tableau": {
      const to = move.payload?.to;
      const destTop = validColumn2(to) ? state.tableau[to]?.up.at(-1) ?? null : null;
      return destTop ? `Play the ${named} from the waste onto the ${nameOfCard2(destTop)}.` : `Play the ${named} from the waste onto an empty column.`;
    }
    case "empty-for-king":
      return targetNamed ? `Move the ${named} onto the ${targetNamed} so a King has a home.` : `Clear a column so a King has a home.`;
    case "foundation-return": {
      const to = move.payload?.to;
      const destTop = validColumn2(to) ? state.tableau[to]?.up.at(-1) ?? null : null;
      return destTop ? `Bring the ${named} back onto the ${nameOfCard2(destTop)}.` : `Bring the ${named} back onto the tableau.`;
    }
    case "shift":
      return targetNamed ? `Move the ${named} onto the ${targetNamed}.` : `Move the ${named} to an empty column.`;
    case "draw":
      return state.rules.drawCount === 3 && state.stock.length >= 3 ? "Turn three from the stock." : "Turn the stock.";
    case "recycle":
      return "Flip the waste back into the stock.";
  }
}
function canAutoFinish2(state) {
  if (state.stage !== "playing") return false;
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  if (state.tableau.some((column) => column.down.length > 0)) return false;
  const tableau = cloneTableau2(state.tableau);
  const foundations = {
    spades: state.foundations.spades.slice(),
    hearts: state.foundations.hearts.slice(),
    diamonds: state.foundations.diamonds.slice(),
    clubs: state.foundations.clubs.slice()
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const column of tableau) {
      const card = column.up.at(-1);
      if (!card) continue;
      const suit = suitOfCard2(card);
      if (!suit || !canPlaceOnFoundation2(card, foundations[suit])) continue;
      column.up.pop();
      foundations[suit].push(card);
      changed = true;
    }
  }
  return SUITS2.reduce((sum, suit) => sum + foundations[suit].length, 0) === DECK2.cardIds.length;
}
function klondikePlayerView(state) {
  return {
    ...state,
    stock: state.stock.map(() => "??"),
    waste: state.waste.slice(),
    tableau: state.tableau.map((column) => ({
      down: column.down.map(() => "??"),
      up: column.up.slice()
    })),
    foundations: {
      spades: state.foundations.spades.slice(),
      hearts: state.foundations.hearts.slice(),
      diamonds: state.foundations.diamonds.slice(),
      clubs: state.foundations.clubs.slice()
    }
  };
}
var flow2 = {
  start: phaseFor2,
  legalMoves(state) {
    return legalMovesFor2(state);
  },
  legalMovesFor(state, _phase, seat) {
    return seat === 0 ? legalMovesFor2(state) : [];
  },
  advance(state) {
    const ended = result2(state);
    return ended ? { phase: phaseFor2(state), ended } : { phase: phaseFor2(state) };
  }
};
function createKlondikeDef() {
  return {
    id: GAME_ID2,
    configSchema: klondikeConfig,
    howToPlay: klondikeHowToPlay,
    setup(ctx) {
      if (!Number.isInteger(ctx.seats) || ctx.seats !== KLONDIKE_SEATS) {
        throw new Error("klondike requires exactly one seat");
      }
      return deal2(ctx);
    },
    moves: {
      "stock.draw": drawStock,
      "stock.recycle": recycleStock,
      "tableau.move": moveTableau2,
      "waste.toTableau": wasteToTableau,
      "waste.toFoundation": wasteToFoundation,
      "tableau.toFoundation": tableauToFoundation2,
      "foundation.toTableau": foundationToTableau2
    },
    flow: flow2,
    playerView: klondikePlayerView,
    end: result2,
    bots: []
  };
}
var klondikeGame = createKlondikeDef();

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/solver.ts
var DEFAULT_WEIGHTS2 = {
  foundation: 6,
  hidden: 12,
  emptyColumn: 5,
  unturned: 1,
  depth: 6
};
var DEFAULT_NODE_BUDGET2 = 2e5;
var DEFAULT_MAX_DEPTH = 2e3;
var SUIT_COUNT2 = 4;
var RANK_COUNT2 = 13;
var CARD_COUNT = SUIT_COUNT2 * RANK_COUNT2;
var KING = 13;
var CARD_INDEX2 = new Map(DECK2.cardIds.map((card, index) => [card, index]));
var RANK_OF2 = new Int8Array(CARD_COUNT);
var SUIT_OF2 = new Int8Array(CARD_COUNT);
var RED2 = new Uint8Array(CARD_COUNT);
for (let index = 0; index < CARD_COUNT; index++) {
  RANK_OF2[index] = index % RANK_COUNT2 + 1;
  SUIT_OF2[index] = Math.floor(index / RANK_COUNT2);
  RED2[index] = SUIT_OF2[index] === 1 || SUIT_OF2[index] === 2 ? 1 : 0;
}
var CARD_CHAR2 = Array.from(
  { length: CARD_COUNT },
  (_, index) => String.fromCharCode(65 + index)
);
function cardIndex2(card) {
  const index = CARD_INDEX2.get(card);
  if (index === void 0) throw new Error(`solver: ${card} is not a standard deck card`);
  return index;
}
function boardFrom2(state) {
  const foundations = new Int8Array(SUIT_COUNT2);
  const suits = ["spades", "hearts", "diamonds", "clubs"];
  for (let suit = 0; suit < SUIT_COUNT2; suit++) {
    foundations[suit] = state.foundations[suits[suit]].length;
  }
  return {
    tableau: state.tableau.map((column) => ({
      down: column.down.map(cardIndex2),
      up: column.up.map(cardIndex2)
    })),
    foundations,
    stock: state.stock.map(cardIndex2),
    waste: state.waste.map(cardIndex2)
  };
}
function cloneBoard2(board) {
  return {
    tableau: board.tableau.map((column) => ({ down: column.down.slice(), up: column.up.slice() })),
    foundations: board.foundations.slice(),
    stock: board.stock.slice(),
    waste: board.waste.slice()
  };
}
function foundationTotal2(board) {
  let total = 0;
  for (let suit = 0; suit < SUIT_COUNT2; suit++) total += board.foundations[suit];
  return total;
}
function fitsTableau2(card, target) {
  if (target === void 0) return RANK_OF2[card] === KING;
  return RANK_OF2[card] === RANK_OF2[target] - 1 && RED2[card] !== RED2[target];
}
function fitsFoundation2(board, card) {
  return board.foundations[SUIT_OF2[card]] === RANK_OF2[card] - 1;
}
function isSafeToPlay2(board, card) {
  const rank = RANK_OF2[card];
  if (rank <= 2) return true;
  const suit = SUIT_OF2[card];
  const opposite = RED2[card] === 1 ? [0, 3] : [1, 2];
  const sameColourOther = RED2[card] === 1 ? suit === 1 ? 2 : 1 : suit === 0 ? 3 : 0;
  for (const other of opposite) {
    if (board.foundations[other] < rank - 1) return false;
  }
  return board.foundations[sameColourOther] >= rank - 2;
}
function flipIfNeeded(column) {
  if (column.up.length === 0 && column.down.length > 0) column.up.push(column.down.pop());
}
function autoplaySafe2(board, line) {
  for (let progress = true; progress; ) {
    progress = false;
    for (let index = 0; index < board.tableau.length; index++) {
      const column = board.tableau[index];
      const card = column.up.at(-1);
      if (card === void 0 || !fitsFoundation2(board, card) || !isSafeToPlay2(board, card))
        continue;
      column.up.pop();
      board.foundations[SUIT_OF2[card]]++;
      flipIfNeeded(column);
      line?.push({ id: "tableau.toFoundation", payload: { from: index } });
      progress = true;
    }
    const wasteCard = board.waste.at(-1);
    if (wasteCard !== void 0 && fitsFoundation2(board, wasteCard) && isSafeToPlay2(board, wasteCard)) {
      board.waste.pop();
      board.foundations[SUIT_OF2[wasteCard]]++;
      line?.push({ id: "waste.toFoundation" });
      progress = true;
    }
  }
}
function boardKey2(board) {
  const columns = [];
  for (const column of board.tableau) {
    let encoded = "";
    for (const card of column.down) encoded += CARD_CHAR2[card];
    encoded += "/";
    for (const card of column.up) encoded += CARD_CHAR2[card];
    columns.push(encoded);
  }
  let key = columns.join("|");
  key += "!";
  for (let suit = 0; suit < SUIT_COUNT2; suit++) {
    key += String.fromCharCode(48 + board.foundations[suit]);
  }
  key += "#";
  for (const card of board.stock) key += CARD_CHAR2[card];
  key += "#";
  for (const card of board.waste) key += CARD_CHAR2[card];
  return key;
}
function cardsFrom(encoded) {
  const cards = [];
  for (let index = 0; index < encoded.length; index++) {
    cards.push(encoded.charCodeAt(index) - 65);
  }
  return cards;
}
function boardFromKey2(key) {
  const split = key.indexOf("!");
  const tableau = key.slice(0, split).split("|").map((column) => {
    const parts = column.split("/");
    return { down: cardsFrom(parts[0]), up: cardsFrom(parts[1]) };
  });
  const rest = key.slice(split + 1);
  const foundations = new Int8Array(SUIT_COUNT2);
  for (let suit = 0; suit < SUIT_COUNT2; suit++) {
    foundations[suit] = rest.charCodeAt(suit) - 48;
  }
  const piles = rest.slice(SUIT_COUNT2 + 1).split("#");
  return { tableau, foundations, stock: cardsFrom(piles[0]), waste: cardsFrom(piles[1]) };
}
function turnStock(board, drawCount, line) {
  if (board.stock.length === 0) {
    board.stock = board.waste.slice().reverse();
    board.waste = [];
    line?.push({ id: "stock.recycle" });
    return;
  }
  const count = Math.min(drawCount, board.stock.length);
  for (let index = 0; index < count; index++) board.waste.push(board.stock.pop());
  line?.push({ id: "stock.draw" });
}
function applySolverMove2(board, move, drawCount, line) {
  const next = cloneBoard2(board);
  switch (move.kind) {
    case "wasteToFoundation": {
      for (let turn = 0; turn < move.turns; turn++) turnStock(next, drawCount, line);
      const card = next.waste.pop();
      next.foundations[SUIT_OF2[card]]++;
      line?.push({ id: "waste.toFoundation" });
      break;
    }
    case "wasteToTableau": {
      for (let turn = 0; turn < move.turns; turn++) turnStock(next, drawCount, line);
      next.tableau[move.to].up.push(next.waste.pop());
      line?.push({ id: "waste.toTableau", payload: { to: move.to } });
      break;
    }
    case "tableauToFoundation": {
      const column = next.tableau[move.from];
      const card = column.up.pop();
      next.foundations[SUIT_OF2[card]]++;
      flipIfNeeded(column);
      line?.push({ id: "tableau.toFoundation", payload: { from: move.from } });
      break;
    }
    case "tableauMove": {
      const source = next.tableau[move.from];
      const head = source.up[move.at];
      const run = source.up.splice(move.at);
      next.tableau[move.to].up.push(...run);
      flipIfNeeded(source);
      line?.push({
        id: "tableau.move",
        payload: { from: move.from, card: DECK2.cardIds[head], to: move.to }
      });
      break;
    }
    case "foundationToTableau": {
      const rank = next.foundations[move.suit];
      next.foundations[move.suit]--;
      next.tableau[move.to].up.push(move.suit * RANK_COUNT2 + rank - 1);
      line?.push({ id: "foundation.toTableau", payload: { suit: SUITS2[move.suit], to: move.to } });
      break;
    }
  }
  autoplaySafe2(next, line);
  return next;
}
function destinationSlots2(board) {
  const slots = [];
  const kinds = /* @__PURE__ */ new Set();
  let tookEmpty = false;
  for (let to = 0; to < TABLEAU_COLUMNS2; to++) {
    const column = board.tableau[to];
    const top = column.up.at(-1);
    if (top === void 0) {
      if (column.down.length > 0) {
        slots.push(to);
        continue;
      }
      if (tookEmpty) continue;
      tookEmpty = true;
      slots.push(to);
      continue;
    }
    const kind = RANK_OF2[top] * 2 + RED2[top];
    if (kinds.has(kind)) continue;
    kinds.add(kind);
    slots.push(to);
  }
  return slots;
}
function generateMoves2(board, drawCount) {
  const scored = [];
  const push = (move, score) => scored.push({ move, score });
  const slots = destinationSlots2(board);
  for (let from = 0; from < TABLEAU_COLUMNS2; from++) {
    const source = board.tableau[from];
    if (source.up.length === 0) continue;
    const top = source.up.at(-1);
    if (fitsFoundation2(board, top)) push({ kind: "tableauToFoundation", from }, 40);
    let firstAt = source.up.length - 1;
    while (firstAt > 0) {
      const above = source.up[firstAt - 1];
      const below = source.up[firstAt];
      if (RANK_OF2[below] !== RANK_OF2[above] - 1 || RED2[below] === RED2[above]) break;
      firstAt--;
    }
    for (let at = firstAt; at < source.up.length; at++) {
      if (at > firstAt && !fitsFoundation2(board, source.up[at - 1])) continue;
      const head = source.up[at];
      const wholeColumn = at === 0;
      const uncovers = wholeColumn && source.down.length > 0;
      const empties = wholeColumn && source.down.length === 0;
      for (const to of slots) {
        if (to === from) continue;
        const destination = board.tableau[to];
        if (!fitsTableau2(head, destination.up.at(-1))) continue;
        if (empties && destination.up.length === 0 && destination.down.length === 0) continue;
        const score = uncovers ? 90 + source.down.length : empties ? 60 : 20;
        push({ kind: "tableauMove", from, at, to }, score);
      }
    }
  }
  const cycle = { ...board, stock: board.stock.slice(), waste: board.waste.slice() };
  const lap = Math.ceil((board.stock.length + board.waste.length) / drawCount) + 2;
  for (let turns = 0; turns <= lap; turns++) {
    if (turns > 0) {
      if (cycle.stock.length === 0 && cycle.waste.length === 0) break;
      turnStock(cycle, drawCount);
    }
    const wasteCard = cycle.waste.at(-1);
    if (wasteCard === void 0) continue;
    const reach = Math.max(0, 12 - turns);
    if (fitsFoundation2(board, wasteCard)) push({ kind: "wasteToFoundation", turns }, 30 + reach);
    for (const to of slots) {
      if (fitsTableau2(wasteCard, board.tableau[to].up.at(-1))) {
        push({ kind: "wasteToTableau", turns, to }, 45 + reach);
      }
    }
  }
  for (let suit = 0; suit < SUIT_COUNT2; suit++) {
    const rank = board.foundations[suit];
    if (rank === 0) continue;
    const card = suit * RANK_COUNT2 + rank - 1;
    for (const to of slots) {
      const destination = board.tableau[to];
      if (destination.up.length === 0) continue;
      if (fitsTableau2(card, destination.up.at(-1))) {
        push({ kind: "foundationToTableau", suit, to }, 5);
      }
    }
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.map((entry) => entry.move);
}
function evaluate2(board, weights) {
  let hidden = 0;
  let empty = 0;
  for (const column of board.tableau) {
    hidden += column.down.length;
    if (column.down.length === 0 && column.up.length === 0) empty++;
  }
  return foundationTotal2(board) * weights.foundation - hidden * weights.hidden + empty * weights.emptyColumn - (board.stock.length + board.waste.length) * weights.unturned;
}
function better2(left, right) {
  return left.score !== right.score ? left.score > right.score : left.seq < right.seq;
}
var FrontierHeap2 = class {
  items = [];
  get size() {
    return this.items.length;
  }
  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = index - 1 >> 1;
      if (!better2(items[index], items[parent])) break;
      [items[index], items[parent]] = [items[parent], items[index]];
      index = parent;
    }
  }
  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length === 0 || last === void 0) return top;
    items[0] = last;
    let index = 0;
    for (; ; ) {
      const left = index * 2 + 1;
      const right = left + 1;
      let best = index;
      if (left < items.length && better2(items[left], items[best])) best = left;
      if (right < items.length && better2(items[right], items[best])) best = right;
      if (best === index) break;
      [items[index], items[best]] = [items[best], items[index]];
      index = best;
    }
    return top;
  }
};
function solveKlondike(state, options = {}) {
  const drawCount = options.drawCount ?? state.rules.drawCount;
  const nodeBudget = options.nodeBudget ?? DEFAULT_NODE_BUDGET2;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const weights = { ...DEFAULT_WEIGHTS2, ...options.weights };
  const root = boardFrom2(state);
  const opening = [];
  autoplaySafe2(root, opening);
  if (foundationTotal2(root) === CARD_COUNT) {
    return { outcome: "solved", nodes: 0, moves: 0, line: opening };
  }
  const trail = [];
  const rootKey = boardKey2(root);
  const seen = /* @__PURE__ */ new Set([rootKey]);
  const frontier = new FrontierHeap2();
  frontier.push({ key: rootKey, score: evaluate2(root, weights), depth: 0, seq: 0, trail: -1 });
  let nodes = 0;
  let seq = 1;
  const lineFor = (last, from) => {
    const path = [last];
    for (let step = from; step >= 0; step = trail[step].parent) path.push(trail[step].move);
    path.reverse();
    const line = opening.slice();
    let board = boardFrom2(state);
    autoplaySafe2(board);
    for (const move of path) board = applySolverMove2(board, move, drawCount, line);
    return line;
  };
  while (frontier.size > 0) {
    if (nodes >= nodeBudget) return { outcome: "budget", nodes, moves: 0, line: [] };
    const current = frontier.pop();
    if (current.depth >= maxDepth) continue;
    const board = boardFromKey2(current.key);
    const depth = current.depth + 1;
    for (const move of generateMoves2(board, drawCount)) {
      if (nodes >= nodeBudget) break;
      const next = applySolverMove2(board, move, drawCount);
      nodes++;
      if (foundationTotal2(next) === CARD_COUNT) {
        return { outcome: "solved", nodes, moves: depth, line: lineFor(move, current.trail) };
      }
      const key = boardKey2(next);
      if (seen.has(key)) continue;
      seen.add(key);
      trail.push({ move, parent: current.trail });
      frontier.push({
        key,
        score: evaluate2(next, weights) - depth * weights.depth,
        depth,
        seq: seq++,
        trail: trail.length - 1
      });
    }
  }
  return { outcome: nodes >= nodeBudget ? "budget" : "exhausted", nodes, moves: 0, line: [] };
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-klondike/src/winnable.ts
var DEFAULT_MAX_CANDIDATES2 = 12;
function klondikeDealFor(seed, drawCount) {
  return createSession(klondikeGame, {
    seed,
    config: klondikeConfig.resolve({ drawCount }),
    seats: 1
  }).state;
}
function nextCandidate2(seed) {
  let value = seed | 0;
  value = Math.imul(value ^ value >>> 16, 569420461);
  value = Math.imul(value ^ value >>> 15, 1935289751);
  return value ^ value >>> 15 | 0;
}
function findWinnableSeed2(startSeed, drawCount, options = {}) {
  const maxCandidates = options.maxCandidates ?? DEFAULT_MAX_CANDIDATES2;
  let seed = startSeed | 0;
  for (let rejected = 0; rejected < maxCandidates; rejected++) {
    const solved = solveKlondike(klondikeDealFor(seed, drawCount), { ...options, drawCount });
    if (solved.outcome === "solved") {
      return { seed, rejected, winnable: true, line: solved.line };
    }
    seed = nextCandidate2(seed);
  }
  return { seed: startSeed | 0, rejected: maxCandidates, winnable: false, line: [] };
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/cards.ts
var CARD_ID_PATTERN = /^[SHDC]([1-9]|1[0-3])$/;
function parseCard(card) {
  const match = CARD_ID_PATTERN.exec(card);
  if (!match) throw new Error(`not a standard deck card id: ${card}`);
  return { suit: card[0], rank: Number(match[1]) };
}
function rankOf(card) {
  return parseCard(card).rank;
}
function suitOf(card) {
  return parseCard(card).suit;
}
function cardValue(card) {
  return Math.min(parseCard(card).rank, 10);
}
function sumValues(cards) {
  return cards.reduce((total, card) => total + cardValue(card), 0);
}
var CRIBBAGE_SUIT_ORDER = {
  C: 0,
  D: 1,
  H: 2,
  S: 3
};
var orderCribbageHand = (cards) => stableCardOrder(cards, (left, right) => {
  const leftMatch = CARD_ID_PATTERN.test(left);
  const rightMatch = CARD_ID_PATTERN.test(right);
  if (!leftMatch) return rightMatch ? 1 : 0;
  if (!rightMatch) return -1;
  return rankOf(left) - rankOf(right) || CRIBBAGE_SUIT_ORDER[suitOf(left)] - CRIBBAGE_SUIT_ORDER[suitOf(right)] || left.localeCompare(right);
});

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/config.ts
var cribbageConfigSchema = defineConfig(
  [
    {
      key: "skunks",
      kind: "toggle",
      label: "Skunk line at 90",
      default: true
    },
    {
      key: "muggins",
      kind: "toggle",
      label: "Muggins (steal unclaimed points)",
      default: false
    },
    {
      key: "gamesToWin",
      kind: "int",
      label: "Games to win",
      min: 1,
      max: 3,
      default: 1
    }
  ],
  [
    { id: "classic-pub", label: "Classic Pub", values: {} },
    { id: "cutthroat", label: "Cutthroat", values: { muggins: true } },
    { id: "match-play", label: "Match Play", values: { gamesToWin: 2 } },
    { id: "friendly", label: "Friendly", values: { skunks: false, muggins: false } }
  ]
);

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/howto.ts
var cribbageHowToPlay = {
  summary: "The classic pub race \u2014 build scoring combos in your hand, then peg them home to 121.",
  objective: "Be first to peg 121 points on the board. Points come twice: from playing cards to the table (pegging) and from counting your hand and the crib at the show.",
  sections: [
    {
      heading: "The deal",
      body: [
        "You are dealt six cards. Keep four and slide two face-down into the CRIB \u2014 a bonus hand that scores for whoever is dealing this deal.",
        "Throw generously when it is your crib, defensively when it is theirs."
      ]
    },
    {
      heading: "The cut",
      body: [
        "The dealer cuts the deck to reveal the starter card, shared by every hand.",
        "Cutting a jack scores HIS HEELS \u2014 two points to the dealer on the spot."
      ]
    },
    {
      heading: "Pegging",
      body: [
        "Starting left of the dealer, players take turns laying one card, keeping a running count of pip values (faces count 10). You may never push the count past 31.",
        "Score as you play:"
      ],
      bullets: [
        { label: "Fifteen", text: "your card makes the running count exactly 15 \u2014 2 points" },
        { label: "Pair / trip / quad", text: "match the previous rank \u2014 2 / 6 / 12 points" },
        {
          label: "Run",
          text: "three or more cards in sequence regardless of order \u2014 1 point per card"
        },
        { label: "Thirty-one", text: "your card makes the count exactly 31 \u2014 2 points" },
        {
          label: "Go & last card",
          text: "if nobody can play below 31, the last player to lay a card scores 1 and the count resets"
        }
      ]
    },
    {
      heading: "The show",
      body: [
        "After pegging, everyone counts aloud: the non-dealer's hand first, then the dealer's, then the crib. The starter counts as a fifth card."
      ],
      bullets: [
        { label: "Fifteens", text: "every combination of cards summing to 15 \u2014 2 points each" },
        { label: "Pairs", text: "a pair 2, trips 6, quads 12" },
        { label: "Runs", text: "sequences score per card; double runs multiply (7-7-8-9 = 12)" },
        {
          label: "Flush",
          text: "four suited cards in your HAND score 4, five with a matching starter. In the CRIB only an all-five flush counts."
        },
        { label: "His nobs", text: "a jack of the starter's suit \u2014 1 point" }
      ]
    },
    {
      heading: "Winning & skunks",
      body: [
        "First to 121 wins, even mid-count. Dealer alternates each deal.",
        "With the skunk rule on, a loser who finishes below 90 is SKUNKED \u2014 a proper humiliation worth savouring."
      ]
    },
    {
      heading: "House rules",
      body: ["Room settings carry the pub arguments:"],
      bullets: [
        { label: "Skunks", text: "call out losers under 90 (default on)" },
        {
          label: "Muggins",
          text: "if you fail to claim points you earned at the table, your opponent may steal them (default off) \u2014 claim promptly!"
        }
      ]
    }
  ]
};

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/catalog.ts
var cribbageCatalog = defineGameCatalog({
  id: "cribbage",
  gameId: "cribbage",
  name: "Cribbage",
  subtitle: "the pegging race",
  tagline: "Peg home to 121",
  description: "The classic pub race \u2014 build fifteens, runs and pairs in your hand, peg them home on the board, and pray nobody cuts a jack behind you.",
  facts: ["2 players", "classic \xB7 cutthroat", "solo or friends"],
  accent: "#7d5ba6",
  shade: "#463061",
  // Paper cards: no tint, so the shelf draws cribbage's muted standard deck.
  art: [
    { label: "J\u2660" },
    { label: "15" },
    { label: "5\u2666", tint: ["#8a6cc0", "#4c3172"] },
    { label: "121" }
  ],
  href: "/cribbage",
  howToPlay: cribbageHowToPlay,
  seats: [2],
  configSchema: cribbageConfigSchema,
  handOrder: orderCribbageHand,
  modes: [
    {
      id: "classic-pub",
      name: "Classic Pub",
      tagline: "The real thing",
      description: "Six cards, two to the crib, and a long pegging race to 121. Skunks count \u2014 finish under 90 and hear about it forever.",
      facts: ["race to 121", "skunk line at 90", "~10\u201315 min"],
      accent: "#7d5ba6",
      shade: "#463061",
      preset: "classic-pub",
      art: [{ label: "5\u2665" }, { label: "J\u2660" }, { label: "15" }, { label: "31" }]
    },
    {
      id: "cutthroat",
      name: "Cutthroat",
      tagline: "Muggins is watching",
      description: "Same race, sharper claws: fail to claim your points at the table and your opponent takes them for you.",
      facts: ["muggins on", "steal unclaimed points", "no mercy"],
      accent: "#c8566b",
      shade: "#7c2c3e",
      preset: "cutthroat",
      art: [
        { label: "5\u2666", tint: ["#d06a7e", "#7c2c3e"] },
        { label: "MUGGINS", tint: ["#d06a7e", "#7c2c3e"] },
        { label: "+2" }
      ]
    },
    {
      id: "match-play",
      name: "Match Play",
      tagline: "Best of three boards",
      description: "A proper long evening: race to 121, reset the pegs, then do it again. First player to win two complete games takes the match.",
      facts: ["first to 2 games", "dealer alternates", "~25\u201340 min"],
      accent: "#4ba9a6",
      shade: "#245d63",
      preset: "match-play",
      art: [
        { label: "121", tint: ["#68c8bd", "#245d63"] },
        { label: "2\u20130" },
        { label: "PEG", tint: ["#68c8bd", "#245d63"] }
      ]
    }
  ]
});

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/score.ts
function combinations(items, size) {
  const out = [];
  const current = [];
  const walk = (start) => {
    if (current.length === size) {
      out.push(current.slice());
      return;
    }
    for (let index = start; index < items.length; index++) {
      current.push(items[index]);
      walk(index + 1);
      current.pop();
    }
  };
  walk(0);
  return out;
}
function scorePairs(cards) {
  const entries = [];
  for (let a = 0; a < cards.length; a++) {
    for (let b = a + 1; b < cards.length; b++) {
      if (rankOf(cards[a]) === rankOf(cards[b])) {
        entries.push({
          reason: "pair",
          points: 2,
          cards: [cards[a], cards[b]]
        });
      }
    }
  }
  return entries;
}
function scoreFifteens(cards) {
  const entries = [];
  for (let size = 2; size <= cards.length; size++) {
    for (const combo of combinations(cards, size)) {
      if (sumValues(combo) === 15) {
        entries.push({ reason: "fifteen", points: 2, cards: combo });
      }
    }
  }
  return entries;
}
function scoreRuns(cards) {
  const byRank = /* @__PURE__ */ new Map();
  for (const card of cards) {
    const rank = rankOf(card);
    byRank.set(rank, [...byRank.get(rank) ?? [], card]);
  }
  let bestStart = -1;
  let bestLength = 0;
  let run = false;
  let cursor = 0;
  for (let rank = 1; rank <= 13; rank++) {
    if (byRank.has(rank)) {
      if (!run) {
        run = true;
        cursor = rank;
      }
    } else if (run) {
      const length = rank - cursor;
      if (length > bestLength) {
        bestLength = length;
        bestStart = cursor;
      }
      run = false;
    }
  }
  if (run) {
    const length = 14 - cursor;
    if (length > bestLength) {
      bestLength = length;
      bestStart = cursor;
    }
  }
  if (bestLength < 3) return [];
  const multiplierProduct = Array.from({ length: bestLength }, (_, offset) => {
    const group = byRank.get(bestStart + offset);
    return group ?? [];
  });
  const points = bestLength * multiplierProduct.reduce((product, group) => product * group.length, 1);
  const runCards = multiplierProduct.flat();
  return [{ reason: "run", points, cards: runCards }];
}
function isFourCardFlush(hand) {
  if (hand.length !== 4) return false;
  const suit = suitOf(hand[0]);
  return hand.every((card) => suitOf(card) === suit);
}
function scoreFlush(hand, starter, isCrib) {
  if (!isFourCardFlush(hand)) return [];
  const suit = suitOf(starter);
  const fiveFlush = hand.every((card) => suitOf(card) === suit);
  if (isCrib) {
    return fiveFlush ? [{ reason: "flush", points: 5, cards: [...hand, starter] }] : [];
  }
  return [
    {
      reason: "flush",
      points: fiveFlush ? 5 : 4,
      cards: fiveFlush ? [...hand, starter] : [...hand]
    }
  ];
}
function hasNobs(hand, starter) {
  const suit = suitOf(starter);
  return hand.some((card) => rankOf(card) === 11 && suitOf(card) === suit);
}
function scoreShow(hand, starter, options = {}) {
  const all = [...hand, starter];
  const entries = [
    ...scoreFifteens(all),
    ...scorePairs(all),
    ...scoreRuns(all),
    ...scoreFlush(hand, starter, options.isCrib === true)
  ];
  if (hasNobs(hand, starter)) {
    entries.push({
      reason: "nobs",
      points: 1,
      cards: all.filter((card) => rankOf(card) === 11 && suitOf(card) === suitOf(starter))
    });
  }
  return { total: entries.reduce((total, entry) => total + entry.points, 0), entries };
}
var PAIR_SIZE_POINTS = { 2: 2, 3: 6, 4: 12 };
function pegPlayScore(pile, card) {
  const played = [...pile, card];
  const count = sumValues(played);
  const reasons = [];
  let points = 0;
  if (count === 15) {
    points += 2;
    reasons.push("fifteen");
  }
  if (count === 31) {
    points += 2;
    reasons.push("thirtyone");
  }
  const lastRank = rankOf(card);
  let sameRank = 0;
  for (let index = pile.length - 1; index >= 0; index--) {
    if (rankOf(pile[index]) !== lastRank) break;
    sameRank += 1;
  }
  const pairSize = sameRank + 1;
  const pairPoints = PAIR_SIZE_POINTS[pairSize];
  if (pairPoints) {
    points += pairPoints;
    reasons.push(pairSize === 2 ? "pair" : pairSize === 3 ? "trip" : "quad");
  }
  const run = trailingRun(played);
  if (run >= 3) {
    points += run;
    reasons.push("run");
  }
  return { points, reasons };
}
function trailingRun(played) {
  const seen = /* @__PURE__ */ new Set();
  for (let size = Math.min(played.length, 7); size >= 3; size--) {
    seen.clear();
    for (let index = played.length - size; index < played.length; index++) {
      seen.add(rankOf(played[index]));
    }
    if (seen.size !== size) continue;
    const min = Math.min(...seen);
    const max = Math.max(...seen);
    if (max - min === size - 1) return size;
  }
  return 0;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/shared.ts
var ALL_CARDS = stdDeck().cardIds;
function unseenCards(view, seat) {
  const known = /* @__PURE__ */ new Set([
    ...view.hands[seat] ?? [],
    ...view.played,
    ...view.starter ? [view.starter] : [],
    ...view.showDone ? view.crib : []
  ]);
  return ALL_CARDS.filter((card) => !known.has(card));
}
function expectedKeepValue(keep, starters) {
  if (starters.length === 0) return 0;
  let total = 0;
  for (const starter of starters) total += scoreShow(keep, starter).total;
  return total / starters.length;
}
function cribPotential(pair) {
  const [a, b] = pair;
  const va = cardValue(a);
  const vb = cardValue(b);
  let value = 0;
  for (const v of [va, vb]) if (v === 5) value += 2;
  if (a.slice(1) === b.slice(1)) value += va >= 5 ? 3 : 2;
  else if (Math.abs(va - vb) <= 2) value += 1;
  return value;
}
function sampleStarters(pool, rng, count) {
  if (pool.length === 0) return [];
  const sample = [];
  for (let index = 0; index < count; index++) sample.push(rng.pick(pool));
  return sample;
}
function answerRisk(pile, pool) {
  if (pile.length === 0 || pool.length === 0) return 0;
  const lastRank = Number(pile[pile.length - 1].slice(1));
  const prevRank = pile.length >= 2 ? Number(pile[pile.length - 2].slice(1)) : null;
  let risky = 0;
  for (const card of pool) {
    const rank = Number(card.slice(1));
    if (rank === lastRank) risky += 1;
    else if (prevRank !== null && Math.abs(rank - (lastRank + prevRank) / 2) <= 2) risky += 0.25;
  }
  return risky / pool.length;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/play.ts
function findMove(legal, id) {
  return legal.find((move) => move.id === id);
}
function playPayloadCard(move) {
  const card = move.payload?.card;
  return typeof card === "string" ? card : null;
}
function choosePeggingPlay(state, seat, legal, rng, params) {
  const plays = legal.map((move) => ({ move, card: playPayloadCard(move) })).filter((entry) => entry.card !== null);
  if (plays.length === 0) return null;
  const leaderTotal = Math.max(...state.totals);
  const myTotal = state.totals[seat] ?? 0;
  const ahead = myTotal >= leaderTotal;
  const pool = unseenCards(state, seat);
  const samples = params.replySamples > 0 ? sampleStarters(pool, rng, params.replySamples) : [];
  const risk = answerRisk(state.pegging.pile, pool);
  let best = null;
  for (const entry of plays) {
    const peg = pegPlayScore(state.pegging.pile, entry.card);
    const countAfter = state.pegging.count + cardValue(entry.card);
    let value = peg.points * 2;
    if (samples.length > 0) {
      let worstReply = 0;
      let stuckReplies = 0;
      for (const sample of samples) {
        if (countAfter + cardValue(sample) > 31) {
          stuckReplies += 1;
          continue;
        }
        const reply = pegPlayScore([...state.pegging.pile, entry.card], sample);
        if (reply.points > worstReply) worstReply = reply.points;
      }
      value -= worstReply / samples.length * params.trapWeight * (ahead ? 3 : 2);
      value += stuckReplies / samples.length * params.goPressure;
      if (ahead && countAfter > 25) value -= 0.4;
      if (countAfter <= 20 && cardValue(entry.card) >= 10) value += 0.35;
      value += ahead ? -cardValue(entry.card) * 0.02 : 0;
    } else {
      value -= risk * params.caution * (ahead ? 1 : -0.5);
      value += cardValue(entry.card) * (state.pegging.count <= 10 ? 0.12 : -0.08);
    }
    if (31 - countAfter <= 3 && peg.points > 0) value += 1;
    value += rng.float() * 0.15;
    if (!best || value > best.value) best = { move: entry.move, value };
  }
  return best?.move ?? null;
}
function keepBaseValue(keep) {
  let value = 0;
  for (let a = 0; a < keep.length; a++) {
    for (let b = a + 1; b < keep.length; b++) {
      const first = keep[a];
      const second = keep[b];
      if (first.slice(1) === second.slice(1)) value += 2;
      else if (cardValue(first) + cardValue(second) === 15) value += 2;
    }
  }
  return value;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/easy.ts
function makeEasyBot(params, id = "cribbage-easy", label = "Rookie") {
  return {
    id,
    label,
    tier: 1,
    chooseMove(view, seat, legal, rng) {
      const claim2 = legal.find((move) => move.id === "claim");
      if (claim2 && rng.float() < params.claimRate) return claim2;
      const steal2 = legal.find((move) => move.id === "steal");
      if (steal2 && rng.float() < params.stealRate) return steal2;
      if (legal.some((move) => move.id === "crib.discard")) {
        return easyDiscard(view, seat, legal, rng);
      }
      const plays = legal.filter((move) => move.id === "playCard");
      if (plays.length > 0) {
        const scoring = plays.filter((move) => {
          const card = move.payload.card;
          return card ? pegPlayScore(view.pegging.pile, card).points > 0 : false;
        });
        if (scoring.length > 0 && rng.float() < 0.8) {
          return scoring[Math.floor(rng.float() * scoring.length)];
        }
        return plays[Math.floor(rng.float() * plays.length)];
      }
      return legal[0] ?? null;
    }
  };
}
function easyDiscard(view, seat, legal, rng) {
  let best = null;
  for (const move of legal) {
    if (move.id !== "crib.discard") continue;
    const cards = move.payload.cards ?? [];
    const hand = view.hands[seat] ?? [];
    const keep = hand.filter((card) => !cards.includes(card));
    const feed = seat === view.dealer ? 1 : -1;
    const toss = cards.reduce((total, card) => total + cardValue(card), 0);
    const value = keepBaseValue(keep) + feed * toss * 0.2 + rng.float();
    if (!best || value > best.value) best = { move, value };
  }
  return best?.move ?? null;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/params.ts
var EASY_PARAMS = {
  starterSamples: 12,
  cribWeight: 0.5,
  caution: 0.2,
  replySamples: 0,
  trapWeight: 0,
  goPressure: 0,
  claimRate: 0.55,
  stealRate: 0.5
};
var MEDIUM_PARAMS = {
  starterSamples: 16,
  cribWeight: 1,
  caution: 0.9,
  replySamples: 8,
  trapWeight: 1,
  goPressure: 0.7,
  claimRate: 0.97,
  stealRate: 0.9
};
var HARD_PARAMS = {
  starterSamples: 36,
  cribWeight: 1.6,
  caution: 1.4,
  replySamples: 16,
  trapWeight: 2,
  goPressure: 1.1,
  claimRate: 1,
  stealRate: 1
};

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/evalbot.ts
function makeMediumBot(params = MEDIUM_PARAMS, id = "cribbage-medium", label = "Regular") {
  return makeEvalBot(params, 2, id, label);
}
function makeHardBot(params = HARD_PARAMS, id = "cribbage-hard", label = "Sharp") {
  return makeEvalBot(params, 3, id, label);
}
function makeEvalBot(params, tier, id, label) {
  return {
    id,
    label,
    tier,
    chooseMove(view, seat, legal, rng) {
      const claim2 = findMove(legal, "claim");
      if (claim2 && rng.float() < params.claimRate) return claim2;
      const steal2 = findMove(legal, "steal");
      if (steal2 && rng.float() < params.stealRate) return steal2;
      if (findMove(legal, "crib.discard")) return evalDiscard(view, seat, legal, rng, params);
      if (findMove(legal, "playCard")) {
        return choosePeggingPlay(view, seat, legal, rng, params);
      }
      return legal[0] ?? null;
    }
  };
}
function evalDiscard(view, seat, legal, rng, params) {
  const pool = unseenCards(view, seat);
  const starters = sampleStarters(pool, rng, params.starterSamples);
  const ownCrib = seat === view.dealer;
  const needed = Math.max(1, 121 - (view.totals[seat] ?? 0));
  let best = null;
  for (const move of legal) {
    if (move.id !== "crib.discard") continue;
    const cards = move.payload.cards ?? [];
    const hand = view.hands[seat] ?? [];
    const keep = hand.filter((card) => !cards.includes(card));
    const keepEv = expectedKeepValue(keep, starters);
    const pairBonus = cards[0].slice(1) === cards[1].slice(1) ? 2 : 0;
    const cribTerm = (ownCrib ? 1 : -1) * cribPotential(cards) * params.cribWeight + (ownCrib ? 0.6 : -0.4) * pairBonus;
    const urgency = needed <= 12 ? 0.5 : needed >= 60 ? 0 : 0.2;
    const value = keepEv + cribTerm + urgency * keepBaseValue(keep) + rng.float() * 0.3;
    if (!best || value > best.value) best = { move, value };
  }
  return best?.move ?? null;
}

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/bots/personas.ts
var PERSONAS = [
  {
    id: "doc-skunk",
    name: "Doc Skunk",
    avatar: "rust",
    blurb: "Learned cribbage from a matchbook. Still counts on his fingers.",
    emotes: ["is fifteen a lot?", "whose crib is it?", "oops"],
    tier: 1,
    params: EASY_PARAMS
  },
  {
    id: "peggy-sue",
    name: "Peggy Sue",
    avatar: "plum",
    blurb: "Plays fast, laughs loud, forgets the muggins.",
    emotes: ["wheee", "go!"],
    tier: 1,
    params: { ...EASY_PARAMS, caution: 0.4 }
  },
  {
    id: "pubkeeper-otto",
    name: "Pubkeeper Otto",
    avatar: "ember",
    blurb: "Pours the pints and counts the fifteens. Steady as the bar.",
    emotes: ["round on me", "tidy", "again?"],
    tier: 2,
    params: MEDIUM_PARAMS
  },
  {
    id: "marlow",
    name: "Marlow",
    avatar: "cobalt",
    blurb: "Reads the count like a newspaper. Never hurries.",
    emotes: ["hm.", "noted", "as expected"],
    tier: 2,
    params: { ...MEDIUM_PARAMS, caution: 1.1, starterSamples: 24 }
  },
  {
    id: "countess-vera",
    name: "Countess Vera",
    avatar: "juniper",
    blurb: "Ninety years at the board and she has seen your trick before.",
    emotes: ["charming", "checkmate, dear"],
    tier: 3,
    params: HARD_PARAMS
  },
  {
    id: "sharp-eddie",
    name: "Sharp Eddie",
    avatar: "slate",
    blurb: "Will steal your unclaimed two and call it hospitality.",
    emotes: ["muggins!", "thank YOU", "too slow"],
    tier: 3,
    params: { ...HARD_PARAMS, claimRate: 1, stealRate: 1, caution: 1.2 }
  }
];
var TIER_BOTS = [
  makeEasyBot(EASY_PARAMS),
  makeEvalBot(MEDIUM_PARAMS, 2, "cribbage-medium", "Regular"),
  makeEvalBot(HARD_PARAMS, 3, "cribbage-hard", "Sharp")
];

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/state.ts
var TARGET_SCORE = 121;
var SKUNK_LINE = 90;
var HAND_DEAL_SIZE = 6;
var HAND_PEG_SIZE = 4;

// ../../tmp/open-tas-ext-batch37/braedonsaunders__parlour/packages/game-cribbage/src/rules.ts
var DECK3 = stdDeck();
var DEAL_STAGGER_MS3 = 70;
function allSeats(seats) {
  return seatOrder(0, seats);
}
function nextSeat(from, seats) {
  return advanceSeat(from, seats);
}
function seatsWithCards(state) {
  return allSeats(state.seats).filter((seat) => (state.hands[seat] ?? []).length > 0);
}
function playableCards(pegging, hand) {
  return hand.filter((card) => !isVeilHandle(card) && pegging.count + cardValue(card) <= 31);
}
function emptyPegging(turn = null) {
  return { pile: [], owners: [], count: 0, turn, passed: [] };
}
function lastPlayerOf(owners) {
  return owners.length > 0 ? owners[owners.length - 1] : null;
}
function awardPoints(state, seat, points, ctx, reason) {
  if (points <= 0 || state.outcome) return state;
  const from = state.totals[seat] ?? 0;
  const to = from + points;
  const totals = state.totals.map((total, index) => index === seat ? to : total);
  ctx.fx.emit("cribbage.peg", { seat, from, to, reason });
  let next = { ...state, totals };
  if (to >= TARGET_SCORE && !next.outcome) {
    next = withOutcome(next, seat, ctx);
  }
  return next;
}
function withOutcome(state, winner, ctx) {
  const losers = allSeats(state.seats).filter((seat) => seat !== winner);
  const worst = Math.min(...losers.map((seat) => state.totals[seat] ?? 0));
  const skunked = state.rules.skunks && worst < SKUNK_LINE;
  const ordered = allSeats(state.seats).map((seat) => ({ seat, total: state.totals[seat] ?? 0 })).sort((a, b) => b.total - a.total || a.seat - b.seat);
  const rankings = ordered.map(({ seat, total }, index) => ({
    seat,
    rank: index + 1,
    detail: { total }
  }));
  const outcome = {
    winner,
    finalTotals: [...state.totals],
    skunked,
    reason: skunked ? "skunk" : "121",
    rankings
  };
  ctx.fx.emit(Fx.RoundEnd, { reason: outcome.reason });
  if (skunked) {
    const loser = losers.find((seat) => (state.totals[seat] ?? 0) === worst) ?? losers[0];
    if (loser !== void 0) ctx.fx.emit("cribbage.skunk", { winner, loser });
  }
  return { ...state, outcome };
}
function bankOrHold(state, seat, points, ctx, reason) {
  if (!state.rules.muggins) return awardPoints(state, seat, points, ctx, reason);
  let next = state;
  if (next.unclaimed && next.unclaimed.seat !== seat) {
    next = awardPoints(next, next.unclaimed.seat, next.unclaimed.points, ctx, "claim");
  }
  const merged = next.unclaimed && next.unclaimed.seat === seat ? next.unclaimed.points + points : points;
  return { ...next, unclaimed: { seat, points: merged } };
}
function mugginsMovesFor(state, seat) {
  if (!state.rules.muggins || state.pegging.turn === null || !state.unclaimed) return [];
  return [{ id: state.unclaimed.seat === seat ? "claim" : "steal", hint: "muggins!" }];
}
var cribDiscard = {
  validate(state, seat, payload) {
    if (state.starter !== null || state.pegging.turn !== null) {
      return { code: "wrong-phase", message: "the crib is closed" };
    }
    const cards = payload?.cards;
    if (!Array.isArray(cards) || cards.length !== 2 || typeof cards[0] !== "string" || typeof cards[1] !== "string") {
      return { code: "bad-payload", message: "expected {cards: [card, card]}" };
    }
    const [a, b] = cards;
    if (a === b) return { code: "duplicate-cards", message: "two different cards are required" };
    const hand = state.hands[seat] ?? [];
    if (!hand.includes(a) || !hand.includes(b)) {
      return { code: "not-in-hand", message: "both crib cards must come from your hand" };
    }
    return true;
  },
  apply(state, seat, payload, ctx) {
    const [a, b] = payload.cards;
    ctx.fx.emit("cribbage.crib.fly", { seat, cards: [a, b] });
    ctx.fx.emit("cribbage.crib.deal", { seat });
    return {
      ...state,
      hands: state.hands.map(
        (held, index) => index === seat ? held.filter((card) => card !== a && card !== b) : held
      ),
      crib: [...state.crib, a, b]
    };
  }
};
var cut = {
  validate(state, seat) {
    if (state.starter !== null || state.pegging.turn !== null) {
      return { code: "wrong-phase", message: "there is nothing to cut" };
    }
    if (seat !== state.dealer) return { code: "not-dealer", message: "only the dealer cuts" };
    const top = state.stock[0];
    if (!top) return { code: "empty-stock", message: "the stock is exhausted" };
    if (isVeilHandle(top)) {
      return { code: "cut-not-opened", message: "the cut must reveal the starter" };
    }
    return true;
  },
  apply(state, _seat, _payload, ctx) {
    const starter = state.stock[0];
    ctx.fx.emit(Fx.FlipCard, { card: starter, from: "stock" });
    let next = {
      ...state,
      starter,
      stock: state.stock.slice(1),
      played: [],
      pegged: allSeats(state.seats).map(() => []),
      // the pone leads pegging
      pegging: emptyPegging(nextSeat(state.dealer, state.seats))
    };
    if (starter.endsWith("11")) {
      ctx.fx.emit("cribbage.heels", { dealer: state.dealer });
      next = awardPoints(next, state.dealer, 2, ctx, "heels");
    }
    if (!next.outcome) {
      ctx.fx.emit(Fx.TurnRing, { seat: nextSeat(state.dealer, state.seats) }, 140);
    }
    return next;
  }
};
var playCard = {
  validate(state, seat, payload) {
    if (state.pegging.turn === null || state.outcome) {
      return { code: "wrong-phase", message: "pegging is not underway" };
    }
    if (state.pegging.turn !== seat) return { code: "not-your-turn", message: "not your lead" };
    const card = payload?.card;
    if (typeof card !== "string") return { code: "bad-payload", message: "expected {card}" };
    if (!(state.hands[seat] ?? []).includes(card)) {
      return { code: "not-in-hand", message: `${card} is not in your hand` };
    }
    if (isVeilHandle(card)) {
      return { code: "play-not-opened", message: "playing a card reveals it \u2014 attach the opening" };
    }
    if (state.pegging.count + cardValue(card) > 31) {
      return { code: "count-exceeded", message: "that card pushes the count past 31" };
    }
    return true;
  },
  apply(state, seat, payload, ctx) {
    const card = payload.card;
    const peg = pegPlayScore(state.pegging.pile, card);
    let next = {
      ...state,
      hands: state.hands.map((held, index) => index === seat ? removeFrom(held, card) : held),
      played: [...state.played, card],
      pegged: state.pegged.map((cards, index) => index === seat ? [...cards, card] : cards),
      pegging: {
        ...state.pegging,
        pile: [...state.pegging.pile, card],
        owners: [...state.pegging.owners, seat],
        count: state.pegging.count + cardValue(card)
      }
    };
    ctx.fx.emit(Fx.DiscardCard, { card, seat, to: "peg" });
    if (peg.points > 0) {
      ctx.fx.emit("cribbage.score", {
        seat,
        points: peg.points,
        reasons: peg.reasons,
        reason: peg.reasons.find((reason) => reason === "run") ?? peg.reasons.find((reason) => reason === "fifteen") ?? peg.reasons.at(-1)
      });
      if (peg.reasons.includes("thirtyone")) ctx.fx.emit("cribbage.thirtyone", { seat });
      next = bankOrHold(next, seat, peg.points, ctx, peg.reasons.join("+"));
    }
    return settleAfterPlay(next, seat, ctx);
  }
};
function settleAfterPlay(state, seat, ctx) {
  const next = nextActor(state, seat);
  const dealtOut = seatsWithCards(state).length === 0;
  if (next === null || dealtOut || state.pegging.count === 31) {
    return finishSequence({ ...state, pegging: { ...state.pegging, turn: null } }, ctx);
  }
  return withTurnRing({ ...state, pegging: { ...state.pegging, turn: next } }, seat, ctx);
}
function withTurnRing(state, from, ctx) {
  const turn = state.pegging.turn;
  if (turn !== null && turn !== from) ctx.fx.emit(Fx.TurnRing, { seat: turn }, 80);
  return state;
}
function nextActor(state, from) {
  for (let step = 1; step <= state.seats; step++) {
    const seat = (from + step) % state.seats;
    if ((state.hands[seat] ?? []).length === 0) continue;
    if (state.pegging.passed.includes(seat)) continue;
    return seat;
  }
  return null;
}
function finishSequence(state, ctx) {
  const last = lastPlayerOf(state.pegging.owners);
  let next = state;
  if (last !== null && next.pegging.count !== 31 && ctx) {
    next = bankOrHold(next, last, 1, ctx, "go");
  }
  if (next.outcome) return { ...next, pegging: emptyPegging(null) };
  const holders = seatsWithCards(next);
  if (holders.length === 0) return { ...next, pegging: emptyPegging(null) };
  const seed = last !== null ? nextSeat(last, state.seats) : nextSeat(next.dealer, state.seats);
  for (let step = 0; step < state.seats; step++) {
    const candidate = (seed + step) % state.seats;
    if (holders.includes(candidate)) return { ...next, pegging: emptyPegging(candidate) };
  }
  return { ...next, pegging: emptyPegging(null) };
}
var go = {
  validate(state, seat) {
    if (state.pegging.turn !== seat) {
      return { code: "not-your-turn", message: "not your lead" };
    }
    if (hasVeiledCard(state.hands[seat] ?? [])) {
      return {
        code: "go-not-proven",
        message: "open your remaining hand to show you cannot play"
      };
    }
    if (playableCards(state.pegging, state.hands[seat] ?? []).length > 0) {
      return { code: "can-still-play", message: "you still have a legal card" };
    }
    return true;
  },
  apply(state, seat, _payload, ctx) {
    ctx.fx.emit("cribbage.go", { seat });
    const passed = [.../* @__PURE__ */ new Set([...state.pegging.passed, seat])];
    const marked = { ...state, pegging: { ...state.pegging, passed } };
    const stuck = seatsWithCards(marked).every((holder) => passed.includes(holder));
    const next = stuck ? finishSequence(marked, ctx) : { ...marked, pegging: { ...marked.pegging, turn: nextActor(marked, seat) } };
    return withTurnRing(next, seat, ctx);
  }
};
var claim = {
  validate(state, seat) {
    if (!state.rules.muggins) {
      return { code: "muggins-off", message: "muggins is not on at this table" };
    }
    if (state.unclaimed?.seat !== seat) {
      return { code: "nothing-to-claim", message: "you have no unclaimed points" };
    }
    return true;
  },
  apply(state, seat, _payload, ctx) {
    const points = state.unclaimed?.points ?? 0;
    ctx.fx.emit("cribbage.muggins.claim", { seat, points });
    return awardPoints({ ...state, unclaimed: null }, seat, points, ctx, "claim");
  }
};
var steal = {
  validate(state, seat) {
    if (!state.rules.muggins) {
      return { code: "muggins-off", message: "muggins is not on at this table" };
    }
    if (!state.unclaimed) {
      return { code: "nothing-to-steal", message: "no points are sitting unclaimed" };
    }
    if (state.unclaimed.seat === seat) {
      return { code: "own-points", message: "claim your own points instead" };
    }
    return true;
  },
  apply(state, seat, _payload, ctx) {
    const pot = state.unclaimed;
    ctx.fx.emit("cribbage.muggins", { thief: seat, victim: pot.seat, points: pot.points });
    return awardPoints({ ...state, unclaimed: null }, seat, pot.points, ctx, "muggins");
  }
};
var showOpen = {
  validate(state, seat) {
    const hand = state.hands[seat] ?? [];
    return hasVeiledCard(hand) ? { code: "hand-not-opened", message: "the whole hand must be opened" } : true;
  },
  apply(state, seat, _payload, ctx) {
    ctx.fx.emit("veil.open", { seat, cards: (state.hands[seat] ?? []).length });
    return state;
  }
};
var cribOpen = {
  validate(state, seat) {
    if (seat !== state.dealer) {
      return { code: "not-dealer", message: "only the dealer opens the crib" };
    }
    return hasVeiledCard(state.crib) ? { code: "crib-not-opened", message: "the whole crib must be opened" } : true;
  },
  apply(state, seat, _payload, ctx) {
    ctx.fx.emit("veil.open", { seat, cards: state.crib.length, crib: true });
    return state;
  }
};
var showScore = {
  validate: () => true,
  apply(state, _seat, _payload, ctx) {
    let next = { ...state, unclaimed: null };
    const pone = nextSeat(next.dealer, next.seats);
    const segments = [
      { seat: pone, isCrib: false, label: "hand" },
      { seat: next.dealer, isCrib: false, label: "hand" },
      { seat: next.dealer, isCrib: true, label: "crib" }
    ];
    for (const segment of segments) {
      if (next.outcome || next.starter === null) break;
      const hand = segment.isCrib ? next.crib : next.pegged[segment.seat] ?? [];
      const scored = scoreShow(hand, next.starter, { isCrib: segment.isCrib });
      ctx.fx.emit(Fx.ShowdownReveal, {
        seat: segment.seat,
        label: segment.label,
        handValue: scored.total,
        entries: scored.entries.map(serializeEntry)
      });
      next = awardPoints(next, segment.seat, scored.total, ctx, "show");
    }
    if (!next.outcome) {
      const leader = allSeats(next.seats).reduce(
        (best, seat) => (next.totals[seat] ?? 0) > (next.totals[best] ?? 0) ? seat : best,
        0
      );
      if ((next.totals[leader] ?? 0) >= TARGET_SCORE) {
        next = withOutcome(next, leader, ctx);
      }
    }
    return { ...next, showDone: true };
  }
};
function serializeEntry(entry) {
  return { reason: entry.reason, points: entry.points, cards: entry.cards };
}
var dealNext = {
  validate(state, _seat, payload) {
    if (state.veiled && !isVeiledDealPayload(payload)) {
      return { code: VEILED_REDEAL_PENDING, message: "a veiled deal needs its own shuffled deck" };
    }
    return true;
  },
  apply(state, _seat, payload, ctx) {
    const spent = [
      ...state.hands.flat(),
      ...state.crib,
      ...state.played,
      ...state.starter ? [state.starter] : [],
      ...state.stock
    ];
    const shuffled = isVeiledDealPayload(payload) ? payload.deckOrder : ctx.rng.shuffle(spent);
    ctx.fx.emit(Fx.ShuffleStock, { cards: shuffled.length });
    const dealer = nextSeat(state.dealer, state.seats);
    let cursor = 0;
    const hands = allSeats(state.seats).map(() => []);
    let dealIndex = 0;
    for (let round = 0; round < HAND_DEAL_SIZE; round++) {
      for (let seat = 0; seat < state.seats; seat++) {
        const card = shuffled[cursor++];
        if (!card) throw new Error("cribbage deck exhausted during redeal");
        hands[seat]?.push(card);
        ctx.fx.emit(
          Fx.DealCard,
          { card, from: "stock", to: `hand:${seat}`, dur: 220 },
          dealIndex * DEAL_STAGGER_MS3
        );
        dealIndex += 1;
      }
    }
    return {
      ...state,
      dealer,
      dealNo: state.dealNo + 1,
      hands,
      crib: [],
      stock: shuffled.slice(cursor),
      starter: null,
      pegging: emptyPegging(),
      unclaimed: null,
      showDone: false
    };
  }
};
function phaseFor3(state, phase, actor, actors, label) {
  return { phase, actor, actors, round: state.dealNo + 1, label: label ?? phase };
}
function peggingComplete(state) {
  return state.starter !== null && state.pegging.turn === null && seatsWithCards(state).length === 0 && !state.showDone;
}
function hasAnyVeil(state) {
  return state.hands.some((hand) => hasVeiledCard(hand)) || hasVeiledCard(state.crib);
}
function revealPhase(state) {
  const owing = allSeats(state.seats).filter((seat) => hasVeiledCard(state.hands[seat] ?? []));
  const actors = hasVeiledCard(state.crib) && !owing.includes(state.dealer) ? [...owing, state.dealer] : owing;
  return phaseFor3(state, "show.reveal", actors[0] ?? null, actors, "show reveal");
}
var flow3 = {
  start: (state) => phaseFor3(state, "discard", state.dealer, allSeats(state.seats), "crib discards"),
  /**
   * The one system event a cribbage game accepts: the next veiled deal.
   *
   * An open game deals itself, so nothing is injected. A veiled one waits for
   * a deck the room's ceremony produced. The move's own validation still runs,
   * so an injected event cannot deal where the rules would not.
   */
  canInject(state, _phase, moveId, payload) {
    if (moveId !== "deal.next") {
      return { code: "not-injectable", message: `cribbage does not accept injected ${moveId}` };
    }
    return dealNext.validate(state, state.dealer, payload);
  },
  legalMoves(state, phase) {
    if (phase.actor === null || state.outcome) return [];
    return legalForSeat(state, phase.actor);
  },
  legalMovesFor(state, phase, seat) {
    if (state.outcome) return [];
    const acting = phase.actors && phase.actors.length > 0 ? phase.actors.includes(seat) : phase.actor === seat;
    return acting ? legalForSeat(state, seat) : [];
  },
  advance(state, _event, _seats) {
    if (state.outcome) {
      return {
        phase: phaseFor3(state, "over", null),
        ended: {
          winner: state.outcome.winner,
          rankings: [...state.outcome.rankings],
          reason: state.outcome.reason
        }
      };
    }
    if (state.pegging.turn !== null) {
      const actor = state.pegging.turn;
      const hand = state.hands[actor] ?? [];
      if (!hasVeiledCard(hand) && playableCards(state.pegging, hand).length === 0) {
        return {
          phase: phaseFor3(state, "peg", actor, allSeats(state.seats)),
          autoMoves: [{ seat: actor, move: "go", reason: "no legal card below 31" }]
        };
      }
      return { phase: phaseFor3(state, "peg", actor, allSeats(state.seats)) };
    }
    if (state.starter === null) {
      if (state.hands.every((hand) => hand.length === HAND_PEG_SIZE)) {
        return { phase: phaseFor3(state, "cut", state.dealer, void 0, "the cut") };
      }
      const owing = state.hands.findIndex((hand) => hand.length === HAND_DEAL_SIZE);
      return {
        phase: phaseFor3(
          state,
          "discard",
          owing >= 0 ? owing : state.dealer,
          allSeats(state.seats),
          "crib discards"
        )
      };
    }
    if (peggingComplete(state)) {
      if (hasAnyVeil(state)) return { phase: revealPhase(state) };
      return {
        phase: phaseFor3(state, "show", null, void 0, "the show"),
        autoMoves: [{ seat: null, move: "show.score", reason: "hands are counted aloud" }]
      };
    }
    if (state.showDone) {
      if (state.veiled) return { phase: phaseFor3(state, "between-deals", null) };
      return {
        phase: phaseFor3(state, "between-deals", null),
        autoMoves: [{ seat: null, move: "deal.next", reason: "dealer rotates" }]
      };
    }
    return { phase: phaseFor3(state, "idle", null) };
  }
};
function legalForSeat(state, seat) {
  if (state.outcome) return [];
  if (state.starter === null) {
    const hand = state.hands[seat] ?? [];
    const allThrown = state.hands.every((held) => held.length === HAND_PEG_SIZE);
    if (!allThrown) {
      if (hand.length !== HAND_DEAL_SIZE) return [];
      const moves = [];
      for (let a = 0; a < hand.length; a++) {
        for (let b = a + 1; b < hand.length; b++) {
          moves.push({ id: "crib.discard", payload: { cards: [hand[a], hand[b]] } });
        }
      }
      return moves;
    }
    if (seat === state.dealer && state.stock.length > 0) return [{ id: "cut" }];
    return [];
  }
  if (state.pegging.turn !== null) {
    if (state.pegging.turn !== seat) return mugginsMovesFor(state, seat);
    const hand = state.hands[seat] ?? [];
    if (hasVeiledCard(hand))
      return [{ id: "playCard" }, { id: "go" }, ...mugginsMovesFor(state, seat)];
    const playable3 = playableCards(state.pegging, hand);
    const goMove = playable3.length === 0 ? [{ id: "go" }] : [];
    return [
      ...playable3.map((card) => ({ id: "playCard", payload: { card } })),
      ...goMove,
      ...mugginsMovesFor(state, seat)
    ];
  }
  if (peggingComplete(state)) {
    if (hasVeiledCard(state.hands[seat] ?? [])) return [{ id: "show.open" }];
    if (hasVeiledCard(state.crib) && seat === state.dealer) return [{ id: "crib.open" }];
    return [];
  }
  return [];
}
function createCribbageDef(options = {}) {
  const bots = options.bots ?? TIER_BOTS;
  return {
    id: "cribbage",
    howToPlay: cribbageHowToPlay,
    configSchema: cribbageConfigSchema,
    // Veil, inherited: six cards a seat, nothing opened before the deal — the
    // crib stays dark until the show, and the cut opens its own starter.
    veil: veilSupport({
      deck: DECK3,
      handSize: HAND_DEAL_SIZE,
      publicSetup: "none",
      // A cribbage game is many deals in one session. Each veiled one needs
      // its own ceremony, so the room shuffles and hands the deck over.
      redealMove: "deal.next"
    }),
    setup(ctx) {
      const { config, seats, fx } = ctx;
      const order = dealOrder(ctx, DECK3);
      let cursor = 0;
      const hands = allSeats(seats).map(() => []);
      let dealIndex = 0;
      for (let round = 0; round < HAND_DEAL_SIZE; round++) {
        for (let seat = 0; seat < seats; seat++) {
          const card = order[cursor++];
          if (!card) throw new Error("cribbage deck exhausted during deal");
          hands[seat]?.push(card);
          fx.emit(
            Fx.DealCard,
            { card, from: "stock", to: `hand:${seat}`, dur: 220 },
            dealIndex * DEAL_STAGGER_MS3
          );
          dealIndex += 1;
        }
      }
      return {
        rules: config,
        seats,
        veiled: ctx.veiled === true,
        dealer: 0,
        dealNo: 0,
        hands,
        crib: [],
        stock: order.slice(cursor),
        played: [],
        pegged: allSeats(seats).map(() => []),
        starter: null,
        showDone: false,
        pegging: emptyPegging(),
        totals: allSeats(seats).map(() => 0),
        unclaimed: null,
        outcome: null
      };
    },
    moves: {
      "crib.discard": cribDiscard,
      cut,
      playCard,
      go,
      claim,
      steal,
      "show.open": showOpen,
      "crib.open": cribOpen,
      "show.score": showScore,
      "deal.next": dealNext
    },
    flow: flow3,
    playerView(state, seat) {
      return {
        ...state,
        hands: state.hands.map((held, index) => index === seat ? held : held.map(() => "?")),
        crib: state.showDone ? state.crib : state.crib.map(() => "?"),
        stock: state.stock.map(() => "?")
      };
    },
    end(state) {
      if (!state.outcome) return null;
      return {
        winner: state.outcome.winner,
        rankings: [...state.outcome.rankings],
        reason: state.outcome.reason
      };
    },
    bots
  };
}
export {
  EASY_PARAMS as CRIBBAGE_EASY_PARAMS,
  HARD_PARAMS as CRIBBAGE_HARD_PARAMS,
  MEDIUM_PARAMS as CRIBBAGE_MEDIUM_PARAMS,
  TARGET_SCORE as CRIBBAGE_TARGET_SCORE,
  DECK as FREECELL_DECK,
  DECK2 as KLONDIKE_DECK,
  createCribbageDef,
  createSession,
  cardValue as cribbageCardValue,
  makeEasyBot as cribbageMakeEasyBot,
  makeHardBot as cribbageMakeHardBot,
  makeMediumBot as cribbageMakeMediumBot,
  pegPlayScore as cribbagePegPlayScore,
  playableCards as cribbagePlayableCards,
  rankOf as cribbageRankOf,
  scoreShow as cribbageScoreShow,
  suitOf as cribbageSuitOf,
  findWinnableSeed as findWinnableFreecellSeed,
  findWinnableSeed2 as findWinnableKlondikeSeed,
  canAutoFinish as freecellCanAutoFinish,
  freecellGame,
  hintFor as freecellHintFor,
  legalMovesFor as freecellLegalMovesFor,
  freecellPlayerView,
  canAutoFinish2 as klondikeCanAutoFinish,
  klondikeGame,
  hintFor2 as klondikeHintFor,
  legalMovesFor2 as klondikeLegalMovesFor,
  klondikePlayerView,
  makeRng,
  replayMatchesLog,
  replaySession,
  sessionApply,
  solveFreecell,
  solveKlondike,
  stateHash,
  verifyLog
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/ladder/types.ts
var COMPARE_OPS = ["=", "<>", ">", "<", ">=", "<="];
var MATH_OPS = ["add", "sub", "mul", "div"];
var MATH_MNEMONIC = {
  add: "ADD",
  sub: "SUB",
  mul: "MUL",
  div: "DIV"
};
var MATH_SYMBOL = {
  add: "+",
  sub: "\u2212",
  mul: "\xD7",
  div: "\xF7"
};
var CONDUCTING_TYPES = /* @__PURE__ */ new Set([
  "contact-no",
  "contact-nc",
  "contact-rising",
  "contact-falling",
  "compare",
  "hwire"
]);
var OUTPUT_TYPES = /* @__PURE__ */ new Set([
  "coil-out",
  "coil-set",
  "coil-reset",
  "timer",
  "counter",
  "mov",
  "math",
  "pid",
  "sfwr",
  "sfrd",
  "pop"
]);
var WORD_TYPES = /* @__PURE__ */ new Set([
  "compare",
  "mov",
  "math",
  "pid",
  "sfwr",
  "sfrd",
  "pop"
]);
var QUEUE_TYPES = /* @__PURE__ */ new Set(["sfwr", "sfrd", "pop"]);
var QUEUE_MNEMONIC = {
  sfwr: "SFWRP",
  sfrd: "SFRDP",
  pop: "POPP"
};
var QUEUE_MAX_N = 512;
function isQueueInstruction(type) {
  return QUEUE_TYPES.has(type);
}
function isWordInstruction(type) {
  return WORD_TYPES.has(type);
}
function isConducting(type) {
  return CONDUCTING_TYPES.has(type);
}
function isOutput(type) {
  return OUTPUT_TYPES.has(type);
}
function allowedDeviceKinds(type) {
  switch (type) {
    case "coil-out":
    case "coil-set":
      return /* @__PURE__ */ new Set(["Y", "M"]);
    case "coil-reset":
      return /* @__PURE__ */ new Set(["Y", "M", "T", "C", "D", "Z"]);
    case "timer":
      return /* @__PURE__ */ new Set(["T"]);
    case "counter":
      return /* @__PURE__ */ new Set(["C"]);
    case "mov":
    case "math":
      return /* @__PURE__ */ new Set(["D", "Z"]);
    case "pid":
    case "sfwr":
    case "sfrd":
    case "pop":
      return /* @__PURE__ */ new Set(["D"]);
    case "compare":
    case "hwire":
      return /* @__PURE__ */ new Set();
    default:
      return /* @__PURE__ */ new Set(["X", "Y", "M", "T", "C"]);
  }
}
var INT16_MIN = -32768;
var INT16_MAX = 32767;
function saturate16(value) {
  const n = Math.trunc(value);
  if (n < INT16_MIN) return INT16_MIN;
  if (n > INT16_MAX) return INT16_MAX;
  return n;
}
var VAR_KIND_DEVICE = {
  bool: "M",
  int: "D",
  timer: "T",
  counter: "C"
};
var DEFAULT_POU_ID = "main";
var DEFAULT_TASK_ID = "main";
function isProject(doc) {
  return Array.isArray(doc.pous);
}
function toProject(doc) {
  if (isProject(doc)) return doc;
  return {
    pous: [{ id: DEFAULT_POU_ID, name: "MAIN", rungs: doc.rungs }],
    tasks: [{ id: DEFAULT_TASK_ID, name: "MAIN", priority: 0, pous: [DEFAULT_POU_ID] }]
  };
}
function toProgram(project) {
  return { rungs: project.pous[0]?.rungs ?? [] };
}
function tasksInScanOrder(project) {
  return project.tasks.map((task, i) => ({ task, i })).sort((a, b) => a.task.priority - b.task.priority || a.i - b.i).map(({ task }) => task);
}
function makeEmptyRung(id, rows = 3, cols = 8) {
  const cells = Array.from(
    { length: rows },
    () => Array.from({ length: cols }, () => null)
  );
  return { id, rows, cols, cells, vlinks: [] };
}
function emptyProgram() {
  return { rungs: [makeEmptyRung("r1")] };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/ladder/address.ts
var ADDRESS_RE = /^([XYMTCDZ])(\d{1,4})$/;
var VALID_KINDS = /* @__PURE__ */ new Set(["X", "Y", "M", "T", "C", "D", "Z"]);
var INDEX_REGISTER_COUNT = 8;
function parseAddress(address) {
  const m = ADDRESS_RE.exec(address.trim().toUpperCase());
  if (!m) return null;
  const kind = m[1];
  const index = Number.parseInt(m[2], 10);
  if (Number.isNaN(index)) return null;
  if (kind === "Z" && index >= INDEX_REGISTER_COUNT) return null;
  return { kind, index };
}
function formatAddress(ref) {
  return `${ref.kind}${ref.index}`;
}
function isValidAddress(address) {
  return parseAddress(address) !== null;
}
function addressKind(address) {
  const ref = parseAddress(address);
  return ref ? ref.kind : null;
}
function isKind(address, kind) {
  return addressKind(address) === kind;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/ladder/value.ts
var D_MAX = 9999;
var REGISTER_RE = /^D(\d{1,4})$/;
var INDEX_RE = /^Z(\d)$/;
var INDEXED_RE = /^D(\d{1,4})Z(\d)$/;
var CONSTANT_RE = /^K?(-?\d{1,5})$/;
function parseIndex(digit) {
  const n = Number.parseInt(digit, 10);
  return n < INDEX_REGISTER_COUNT ? `Z${n}` : null;
}
var MEMO_LIMIT = 4096;
var TARGETS = /* @__PURE__ */ new Map();
var VALUES = /* @__PURE__ */ new Map();
function memo(cache, operand, parse) {
  const hit = cache.get(operand);
  if (hit !== void 0) return hit;
  if (cache.size >= MEMO_LIMIT) cache.clear();
  const ref = parse(operand);
  const frozen = ref === null ? null : Object.freeze(ref);
  cache.set(operand, frozen);
  return frozen;
}
function parseWordTarget(operand) {
  return memo(TARGETS, operand, parseTarget);
}
function parseTarget(operand) {
  const s = operand.trim().toUpperCase();
  const reg = REGISTER_RE.exec(s);
  if (reg) return { kind: "D", address: `D${Number.parseInt(reg[1], 10)}` };
  const z = INDEX_RE.exec(s);
  if (z) {
    const index = parseIndex(z[1]);
    return index === null ? null : { kind: "Z", address: index };
  }
  const dz = INDEXED_RE.exec(s);
  if (dz) {
    const index = parseIndex(dz[2]);
    return index === null ? null : { kind: "DZ", base: Number.parseInt(dz[1], 10), index };
  }
  return null;
}
function parseValueOperand(operand) {
  return memo(VALUES, operand, parseValue);
}
function parseValue(operand) {
  const s = operand.trim().toUpperCase();
  if (s === "") return null;
  const target = parseWordTarget(s);
  if (target) return target;
  const con = CONSTANT_RE.exec(s);
  if (con) {
    const value = Number.parseInt(con[1], 10);
    if (Number.isNaN(value) || value < INT16_MIN || value > INT16_MAX) return null;
    return { kind: "K", value };
  }
  return null;
}
function isValueOperand(operand) {
  return parseValueOperand(operand) !== null;
}
function usesIndexRegister(ref) {
  return ref.kind === "Z" || ref.kind === "DZ";
}
function formatValueOperand(ref) {
  switch (ref.kind) {
    case "D":
    case "Z":
      return ref.address;
    case "DZ":
      return `D${ref.base}${ref.index}`;
    case "K":
      return `K${ref.value}`;
  }
}
function effectiveAddress(ref, registers2) {
  switch (ref.kind) {
    case "D":
    case "Z":
      return ref.address;
    case "DZ": {
      const n = ref.base + (registers2.get(ref.index) ?? 0);
      return n >= 0 && n <= D_MAX ? `D${n}` : null;
    }
    case "K":
      return null;
  }
}
function staticBase(operand) {
  const ref = parseWordTarget(operand);
  if (!ref) return null;
  return ref.kind === "DZ" ? `D${ref.base}` : ref.address;
}
function readValue(ref, registers2) {
  if (ref.kind === "K") return ref.value;
  const address = effectiveAddress(ref, registers2);
  return address === null ? 0 : registers2.get(address) ?? 0;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/sim/rungSolver.ts
function find(parent, x) {
  let root = x;
  while (parent[root] !== root) root = parent[root];
  while (parent[x] !== root) {
    const next = parent[x];
    parent[x] = root;
    x = next;
  }
  return root;
}
function union(parent, a, b) {
  const ra = find(parent, a);
  const rb = find(parent, b);
  if (ra !== rb) parent[ra] = rb;
}
function evaluateRung(rung6, conducts, detail = true) {
  const { rows, cols } = rung6;
  const nodeCols = cols + 1;
  const source = rows * nodeCols;
  const parent = new Int32Array(source + 1);
  for (let i = 0; i <= source; i++) parent[i] = i;
  const liveCells = /* @__PURE__ */ new Set();
  for (let row = 0; row < rows; row++) union(parent, row * nodeCols, source);
  const outRow = [];
  const outCol = [];
  const outEl = [];
  for (let row = 0; row < rows; row++) {
    const line = rung6.cells[row];
    if (!line) continue;
    for (let col = 0; col < cols; col++) {
      const el = line[col];
      if (!el) continue;
      if (isConducting(el.type) && conducts(el, row, col)) {
        union(parent, row * nodeCols + col, row * nodeCols + col + 1);
        if (detail) liveCells.add(`${row}:${col}`);
      }
      if (isOutput(el.type)) {
        outRow.push(row);
        outCol.push(col);
        outEl.push(el);
      }
    }
  }
  for (const link of rung6.vlinks) {
    if (link.row < 0 || link.row >= rows - 1) continue;
    if (link.col < 0 || link.col > cols) continue;
    union(parent, link.row * nodeCols + link.col, (link.row + 1) * nodeCols + link.col);
  }
  const passed = new Uint8Array(outEl.length);
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < outEl.length; i++) {
      if (passed[i]) continue;
      const left = outRow[i] * nodeCols + outCol[i];
      if (find(parent, left) !== find(parent, source)) continue;
      union(parent, left, left + 1);
      passed[i] = 1;
      changed = true;
    }
  }
  const sourceRoot = find(parent, source);
  const energizedNodes = /* @__PURE__ */ new Set();
  if (detail) {
    for (let id = 0; id < source; id++) {
      if (find(parent, id) === sourceRoot) energizedNodes.add(id);
    }
  }
  const outputs = [];
  for (let i = 0; i < outEl.length; i++) {
    outputs.push({
      row: outRow[i],
      col: outCol[i],
      element: outEl[i],
      energized: find(parent, outRow[i] * nodeCols + outCol[i]) === sourceRoot
    });
  }
  return { outputs, energizedNodes, liveCells };
}
function nodeIdFor(rung6, row, nodeCol) {
  return row * (rung6.cols + 1) + nodeCol;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/sim/scanCycle.ts
var TIMER_BASE_MS = 100;
var SimEngine = class {
  project;
  bits = /* @__PURE__ */ new Map();
  /**
   * Previous-scan input image, one per task.
   *
   * Edge contacts compare against the image captured at the end of the task's
   * own last execution, so a task running every 200 ms sees an edge that lasted
   * one 50 ms scan exactly once, on its next execution — rather than missing it
   * because a faster task already consumed it. For a single-task program (every
   * puzzle before the factory) there is one image snapshotted at the end of
   * every scan, which is precisely the behaviour this replaced.
   */
  prevBits = /* @__PURE__ */ new Map();
  registers = /* @__PURE__ */ new Map();
  timers = /* @__PURE__ */ new Map();
  counters = /* @__PURE__ */ new Map();
  pids = /* @__PURE__ */ new Map();
  /** Simulated time, for deciding which periodic tasks are due. */
  tMs = 0;
  /** Absolute simulated ms each periodic task is next due to run at. */
  taskDue = /* @__PURE__ */ new Map();
  /**
   * Rung evaluation from each POU's most recent execution, keyed by POU id (for
   * UI highlighting). A POU whose task did not run this scan keeps its previous
   * results, so a slow task's windows hold their picture instead of flickering
   * dark between executions.
   */
  lastResults = {};
  /** POU lookup for the task loop; rebuilt only when the program changes. */
  pouById = /* @__PURE__ */ new Map();
  /**
   * Whether each edge-triggered instruction was energized on its last
   * execution, keyed by where it sits. The counter keeps the same memory in its
   * `prevInput`; this is that, for blocks that have no device of their own to
   * hang it on. Starts empty, so a block that is powered on its first execution
   * fires, as an FX pulse instruction does after STOP to RUN.
   */
  pulses = /* @__PURE__ */ new Map();
  diagnostics = { errors: 0, notices: 0 };
  protectedRegisters;
  rungDetail;
  constructor(program, options = {}) {
    this.project = toProject(program);
    this.protectedRegisters = options.protectedRegisters ?? /* @__PURE__ */ new Set();
    this.rungDetail = options.rungDetail ?? true;
    this.indexPous();
  }
  indexPous() {
    this.pouById = new Map(this.project.pous.map((pou) => [pou.id, pou]));
  }
  reset() {
    this.bits.clear();
    this.prevBits.clear();
    this.registers.clear();
    this.timers.clear();
    this.counters.clear();
    this.pids.clear();
    this.tMs = 0;
    this.taskDue.clear();
    this.lastResults = {};
    this.pulses.clear();
    this.diagnostics = { errors: 0, notices: 0 };
  }
  /** Operation errors and full-queue notices since the last reset. */
  get opDiagnostics() {
    return this.diagnostics;
  }
  setProgram(program) {
    this.project = toProject(program);
    this.indexPous();
    this.lastResults = {};
  }
  /** Rung results for one POU; empty before its first execution. */
  resultsFor(pouId) {
    return this.lastResults[pouId] ?? [];
  }
  getBit(address) {
    return this.bits.get(address) === true;
  }
  /** Set an input bit (typically an X device driven by the HMI / process). */
  setInput(address, value) {
    this.bits.set(address, value);
  }
  setInputs(values) {
    for (const [addr, val] of Object.entries(values)) this.bits.set(addr, val);
  }
  /** Read a data register. Never-written registers read as 0, like a real PLC. */
  getRegister(address) {
    return this.registers.get(address) ?? 0;
  }
  /** Write a data register, saturating into 16 bits. */
  setRegister(address, value) {
    this.registers.set(address, saturate16(value));
  }
  /** Set analog inputs (registers the process model drives from the field). */
  setRegisters(values) {
    for (const [addr, val] of Object.entries(values)) this.setRegister(addr, val);
  }
  /** Resolve operand `i` of an element: a register read or a literal. */
  operand(el, i) {
    const raw = el.operands?.[i];
    if (raw === void 0) return 0;
    const ref = parseValueOperand(raw);
    return ref === null ? 0 : readValue(ref, this.registers);
  }
  /**
   * Operand `i`, or `null` when it is indexed and the index points outside the
   * register file. Anything that does not parse still reads as 0, exactly as
   * `operand` always has; only an indexed operand can make this return null.
   */
  checkedOperand(el, i) {
    const raw = el.operands?.[i];
    if (raw === void 0) return 0;
    const ref = parseValueOperand(raw);
    if (ref === null) return 0;
    if (ref.kind === "DZ" && effectiveAddress(ref, this.registers) === null) return null;
    return readValue(ref, this.registers);
  }
  /**
   * The register a word instruction stores into, or `null` (with the error
   * recorded) when it cannot. A plain `D` destination is used exactly as written
   * — the key it has always been stored under — so nothing that predates index
   * registers moves.
   */
  destination(device) {
    const ref = parseWordTarget(device);
    if (ref === null || ref.kind === "D") return device;
    const address = effectiveAddress(ref, this.registers);
    if (address === null) {
      this.opEvent("index-range");
      return null;
    }
    if (ref.kind === "DZ" && this.protectedRegisters.has(address)) {
      this.opEvent("protected");
      return null;
    }
    return address;
  }
  /** Where the instruction being executed sits. */
  site = { pouId: "", rungIndex: 0, row: 0, col: 0 };
  opEvent(code) {
    const event = { code, ...this.site, tMs: this.tMs };
    if (code === "queue-full") {
      this.diagnostics.notices += 1;
      this.diagnostics.firstNotice ??= event;
    } else {
      this.diagnostics.errors += 1;
      this.diagnostics.firstError ??= event;
    }
  }
  compare(op, a, b) {
    switch (op) {
      case "=":
        return a === b;
      case "<>":
        return a !== b;
      case ">":
        return a > b;
      case "<":
        return a < b;
      case ">=":
        return a >= b;
      case "<=":
        return a <= b;
    }
  }
  conducts(el) {
    if (el.type === "compare") {
      const a = this.checkedOperand(el, 0);
      const b = this.checkedOperand(el, 1);
      if (a === null || b === null) {
        this.opEvent("index-range");
        return false;
      }
      return this.compare(el.op ?? "=", a, b);
    }
    const cur = this.bits.get(el.device) === true;
    const prev = this.currentPrev?.get(el.device) === true;
    switch (el.type) {
      case "contact-no":
        return cur;
      case "contact-nc":
        return !cur;
      case "contact-rising":
        return cur && !prev;
      case "contact-falling":
        return !cur && prev;
      case "hwire":
        return true;
      default:
        return false;
    }
  }
  /**
   * Integer arithmetic, evaluated at full JS-number precision and only then
   * saturated on the store. So `MUL D0 K1000` overflows the *destination*
   * (saturating at 32767) rather than silently wrapping mid-expression, and the
   * fix a player reaches for — divide before you multiply — is the same one a
   * real 16-bit PLC forces.
   *
   * Division by zero leaves the destination unchanged rather than writing 0: a
   * control loop dividing by a measured value should freeze on a bad reading,
   * not slam its output to nothing.
   */
  math(op, a, b, dest) {
    switch (op) {
      case "add":
        this.setRegister(dest, a + b);
        return;
      case "sub":
        this.setRegister(dest, a - b);
        return;
      case "mul":
        this.setRegister(dest, a * b);
        return;
      case "div":
        if (b === 0) return;
        this.setRegister(dest, Math.trunc(a / b));
    }
  }
  /**
   * One PID block. Runs on its own `sampleMs` rather than every scan (both
   * authentic and what decouples loop tuning from scan rate), holds its output
   * between samples, and clears its state whenever the rung drops so a
   * de-energized loop cannot wind up while it is effectively in manual.
   */
  runPid(el, energized) {
    const p = el.pid ?? {
      kp: 0,
      ti: 0,
      td: 0,
      sampleMs: 100,
      outMin: 0,
      outMax: 0
    };
    const key2 = el.device;
    const pv = this.operand(el, 1);
    const state = this.pids.get(key2) ?? {
      iAcc: 0,
      prevPv: pv,
      sinceSample: 0,
      out: 0,
      primed: false
    };
    if (!energized) {
      this.pids.set(key2, { iAcc: 0, prevPv: pv, sinceSample: 0, out: state.out, primed: false });
      return;
    }
    const sv = this.operand(el, 0);
    const sampleMs = Math.max(1, p.sampleMs);
    state.sinceSample += this.currentDt;
    if (!state.primed || state.sinceSample >= sampleMs) {
      const err = p.reverse === true ? pv - sv : sv - pv;
      const iAccBefore = state.iAcc;
      if (p.ti > 0) state.iAcc += err * sampleMs;
      else state.iAcc = 0;
      const pTerm = Math.trunc(p.kp * err / 100);
      const iTerm = p.ti > 0 ? Math.trunc(p.kp * state.iAcc / (100 * p.ti)) : 0;
      const dTerm = p.td > 0 && state.primed ? Math.trunc(p.kp * p.td * (state.prevPv - pv) / (100 * sampleMs)) : 0;
      const raw = pTerm + iTerm + dTerm;
      if (raw > p.outMax || raw < p.outMin) state.iAcc = iAccBefore;
      state.out = raw > p.outMax ? p.outMax : raw < p.outMin ? p.outMin : raw;
      state.prevPv = pv;
      state.sinceSample = 0;
      state.primed = true;
    }
    this.pids.set(key2, state);
    this.setRegister(key2, state.out);
  }
  applyOutput(el, energized) {
    switch (el.type) {
      case "coil-out":
        this.bits.set(el.device, energized);
        return;
      case "coil-set":
        if (energized) this.bits.set(el.device, true);
        return;
      case "coil-reset":
        if (energized) {
          this.bits.set(el.device, false);
          const ref = parseAddress(el.device);
          if (ref?.kind === "D") this.registers.set(el.device, 0);
          if (ref?.kind === "Z") this.registers.set(`Z${ref.index}`, 0);
          if (ref?.kind === "T") {
            const t = this.timers.get(el.device);
            this.timers.set(el.device, { elapsed: 0, preset: t?.preset ?? 0 });
          }
          if (ref?.kind === "C") {
            const c = this.counters.get(el.device);
            if (c) c.count = 0;
            else this.counters.set(el.device, { count: 0, prevInput: false, preset: 0 });
          }
        }
        return;
      case "timer": {
        const preset = el.preset ?? 0;
        const t = this.timers.get(el.device) ?? { elapsed: 0, preset };
        if (energized) t.elapsed += this.currentDt;
        else t.elapsed = 0;
        t.preset = preset;
        this.timers.set(el.device, t);
        const done = t.elapsed >= preset * TIMER_BASE_MS;
        this.bits.set(el.device, done);
        return;
      }
      case "counter": {
        const preset = el.preset ?? 0;
        const c = this.counters.get(el.device) ?? { count: 0, prevInput: false, preset };
        if (energized && !c.prevInput) c.count += 1;
        c.prevInput = energized;
        c.preset = preset;
        this.counters.set(el.device, c);
        const done = c.count >= preset;
        this.bits.set(el.device, done);
        return;
      }
      case "mov": {
        if (!energized) return;
        const value = this.checkedOperand(el, 0);
        if (value === null) {
          this.opEvent("index-range");
          return;
        }
        const dest = this.destination(el.device);
        if (dest !== null) this.setRegister(dest, value);
        return;
      }
      case "math": {
        if (!energized) return;
        const a = this.checkedOperand(el, 0);
        const b = this.checkedOperand(el, 1);
        if (a === null || b === null) {
          this.opEvent("index-range");
          return;
        }
        const dest = this.destination(el.device);
        if (dest !== null) this.math(el.op ?? "add", a, b, dest);
        return;
      }
      case "pid":
        this.runPid(el, energized);
        return;
      default:
        if (isQueueInstruction(el.type)) this.runQueue(el.type, el, energized);
    }
  }
  /**
   * One queue instruction, on its rising edge only (see `QUEUE_TYPES`).
   *
   * FX semantics throughout. The head holds the pointer and `n` counts it, so
   * the entries are `head+1..head+n-1`. SFWR appends after the last entry; SFRD
   * takes the first and shifts the rest down one, leaving the last word as it
   * was; POP takes the last. Reading an empty queue does nothing, and writing a
   * full one writes nothing — that one is a notice rather than an error, since
   * the FX only sets its carry flag.
   *
   * Every address the instruction could touch is checked before any is written,
   * so a refused instruction leaves the table exactly as it found it.
   */
  runQueue(type, el, energized) {
    const key2 = `${this.site.pouId}|${this.site.rungIndex}|${this.site.row}|${this.site.col}`;
    const was = this.pulses.get(key2) === true;
    this.pulses.set(key2, energized);
    if (!energized || was) return;
    const headRef = parseWordTarget(el.device);
    if (headRef === null || headRef.kind === "Z") return;
    const head = effectiveAddress(headRef, this.registers);
    if (head === null) {
      this.opEvent("index-range");
      return;
    }
    const h = Number.parseInt(head.slice(1), 10);
    const n = el.preset ?? 0;
    if (n < 2 || h + n - 1 > D_MAX) {
      this.opEvent("queue-range");
      return;
    }
    for (let i = 0; i < n; i++) {
      if (this.protectedRegisters.has(`D${h + i}`)) {
        this.opEvent("protected");
        return;
      }
    }
    const pointer = this.getRegister(head);
    if (pointer < 0 || pointer > n - 1) {
      this.opEvent("queue-pointer");
      return;
    }
    if (type === "sfwr") {
      const value = this.checkedOperand(el, 0);
      if (value === null) {
        this.opEvent("index-range");
        return;
      }
      if (pointer >= n - 1) {
        this.opEvent("queue-full");
        return;
      }
      this.setRegister(head, pointer + 1);
      this.setRegister(`D${h + pointer + 1}`, value);
      return;
    }
    if (pointer === 0) return;
    const dest = this.destination(el.operands?.[0] ?? "");
    if (dest === null) return;
    let taken;
    if (type === "sfrd") {
      taken = this.getRegister(`D${h + 1}`);
      for (let i = 1; i <= n - 2; i++) {
        this.setRegister(`D${h + i}`, this.getRegister(`D${h + i + 1}`));
      }
    } else {
      taken = this.getRegister(`D${h + pointer}`);
    }
    this.setRegister(head, pointer - 1);
    this.setRegister(dest, taken);
  }
  currentDt = 0;
  /** Input image the running task's edge contacts compare against. */
  currentPrev;
  /** Every POU of one task, in call order, at the task's own dt. */
  runTask(task, taskDt) {
    this.currentDt = taskDt;
    this.currentPrev = this.prevBits.get(task.id) ?? /* @__PURE__ */ new Map();
    for (const pouId of task.pous) {
      const pou = this.pouById.get(pouId);
      if (!pou) continue;
      const results = [];
      for (const [rungIndex, rung6] of pou.rungs.entries()) {
        const site = this.site;
        site.pouId = pouId;
        site.rungIndex = rungIndex;
        const result = evaluateRung(
          rung6,
          (el, row, col) => {
            site.row = row;
            site.col = col;
            return this.conducts(el);
          },
          this.rungDetail
        );
        for (const out6 of result.outputs) {
          site.row = out6.row;
          site.col = out6.col;
          this.applyOutput(out6.element, out6.energized);
        }
        results.push(result);
      }
      this.lastResults[pouId] = results;
    }
    this.prevBits.set(task.id, new Map(this.bits));
    this.currentPrev = void 0;
  }
  /**
   * Run one scan, advancing time by dtMs.
   *
   * Tasks run in scan order (priority, then declaration). A task with no
   * interval runs every scan; a periodic one runs when simulated time reaches
   * its next due point, which advances by exact multiples of its interval so it
   * can never drift off the scan grid — the property that lets the client's live
   * run and the server's grade agree on which scan a slow task fired.
   */
  scan(dtMs) {
    for (const task of tasksInScanOrder(this.project)) {
      if (task.intervalMs === void 0) {
        this.runTask(task, dtMs);
        continue;
      }
      const due = this.taskDue.get(task.id) ?? 0;
      if (this.tMs < due) continue;
      this.taskDue.set(task.id, due + task.intervalMs);
      this.runTask(task, task.intervalMs);
    }
    this.tMs += dtMs;
  }
  snapshot() {
    const bits = {};
    for (const [k, v2] of this.bits) bits[k] = v2;
    const registers2 = {};
    for (const [k, v2] of this.registers) registers2[k] = v2;
    const timers = {};
    for (const [k, v2] of this.timers) timers[k] = { elapsed: v2.elapsed, preset: v2.preset, done: this.getBit(k) };
    const counters = {};
    for (const [k, v2] of this.counters) counters[k] = { count: v2.count, preset: v2.preset, done: this.getBit(k) };
    return { bits, registers: registers2, timers, counters };
  }
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/circuit/types.ts
var TERMINALS = {
  supply3ph: [
    { name: "L1", dx: 0, dy: 0, role: "source" },
    { name: "L2", dx: 32, dy: 0, role: "source" },
    { name: "L3", dx: 64, dy: 0, role: "source" },
    { name: "N", dx: 96, dy: 0, role: "neutral" },
    { name: "PE", dx: 128, dy: 0, role: "pe" }
  ],
  contactor: [
    { name: "A1", dx: 0, dy: 0, role: "coil" },
    { name: "A2", dx: 0, dy: 64, role: "coil" },
    { name: "1", dx: 40, dy: 0, role: "contact" },
    { name: "2", dx: 40, dy: 64, role: "contact" },
    { name: "3", dx: 72, dy: 0, role: "contact" },
    { name: "4", dx: 72, dy: 64, role: "contact" },
    { name: "5", dx: 104, dy: 0, role: "contact" },
    { name: "6", dx: 104, dy: 64, role: "contact" },
    { name: "13", dx: 144, dy: 0, role: "contact" },
    { name: "14", dx: 144, dy: 64, role: "contact" },
    { name: "21", dx: 176, dy: 0, role: "contact" },
    { name: "22", dx: 176, dy: 64, role: "contact" }
  ],
  overload: [
    { name: "1", dx: 0, dy: 0, role: "contact" },
    { name: "2", dx: 0, dy: 64, role: "contact" },
    { name: "3", dx: 32, dy: 0, role: "contact" },
    { name: "4", dx: 32, dy: 64, role: "contact" },
    { name: "5", dx: 64, dy: 0, role: "contact" },
    { name: "6", dx: 64, dy: 64, role: "contact" },
    { name: "95", dx: 104, dy: 0, role: "contact" },
    { name: "96", dx: 104, dy: 64, role: "contact" },
    { name: "97", dx: 136, dy: 0, role: "contact" },
    { name: "98", dx: 136, dy: 64, role: "contact" }
  ],
  "button-no": [
    { name: "13", dx: 0, dy: 0, role: "contact" },
    { name: "14", dx: 0, dy: 48, role: "contact" }
  ],
  "button-nc": [
    { name: "21", dx: 0, dy: 0, role: "contact" },
    { name: "22", dx: 0, dy: 48, role: "contact" }
  ],
  lamp: [
    { name: "X1", dx: 0, dy: 0, role: "load" },
    { name: "X2", dx: 0, dy: 48, role: "load" }
  ],
  motor3: [
    { name: "U", dx: 0, dy: 0, role: "load" },
    { name: "V", dx: 32, dy: 0, role: "load" },
    { name: "W", dx: 64, dy: 0, role: "load" },
    { name: "PE", dx: 96, dy: 0, role: "pe" }
  ]
};
function terminalsOf(type) {
  return TERMINALS[type];
}
function terminalId(componentId, terminalName) {
  return `${componentId}.${terminalName}`;
}
function layoutTerminals(layout) {
  const out6 = [];
  for (const c of layout.components) {
    for (const t of terminalsOf(c.type)) out6.push(terminalId(c.id, t.name));
  }
  return out6;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/circuit/schematic.ts
var SCH_SPAN = 48;
var SCH_POLE = 28;
var SCH_RAIL = 22;
var pair = (a, b) => [
  { name: a, dx: 0, dy: 0 },
  { name: b, dx: 0, dy: SCH_SPAN }
];
var poles3 = (names) => names.map((name, i) => ({
  name,
  dx: Math.floor(i / 2) * SCH_POLE,
  dy: i % 2 === 0 ? 0 : SCH_SPAN
}));
var PARTS = {
  // Split so authors can draw phase rails at the top of the sheet and N/PE
  // rails at the bottom, the way control-circuit diagrams are actually read.
  supply3ph: [
    {
      key: "phases",
      symbol: "rails",
      // Taps are staggered horizontally so wires leaving adjacent rails
      // don't overlap when they drop straight down.
      terminals: ["L1", "L2", "L3"].map((name, i) => ({ name, dx: i * 18, dy: i * SCH_RAIL }))
    },
    {
      key: "npe",
      symbol: "rails",
      terminals: ["N", "PE"].map((name, i) => ({ name, dx: i * 18, dy: i * SCH_RAIL }))
    }
  ],
  contactor: [
    { key: "main", symbol: "main3", terminals: poles3(["1", "2", "3", "4", "5", "6"]) },
    { key: "coil", symbol: "coil", terminals: pair("A1", "A2") },
    { key: "aux13", symbol: "contact-no", terminals: pair("13", "14") },
    { key: "aux21", symbol: "contact-nc", terminals: pair("21", "22") }
  ],
  overload: [
    { key: "main", symbol: "thermal3", terminals: poles3(["1", "2", "3", "4", "5", "6"]) },
    { key: "aux95", symbol: "contact-nc", terminals: pair("95", "96") },
    { key: "aux97", symbol: "contact-no", terminals: pair("97", "98") }
  ],
  "button-no": [{ key: "contact", symbol: "contact-no", terminals: pair("13", "14") }],
  "button-nc": [{ key: "contact", symbol: "contact-nc", terminals: pair("21", "22") }],
  lamp: [{ key: "lamp", symbol: "lamp", terminals: pair("X1", "X2") }],
  motor3: [
    {
      key: "motor",
      symbol: "motor3",
      terminals: [
        { name: "U", dx: 0, dy: 0 },
        { name: "V", dx: SCH_POLE, dy: 0 },
        { name: "W", dx: SCH_POLE * 2, dy: 0 },
        { name: "PE", dx: SCH_POLE * 3, dy: 0 }
      ]
    }
  ]
};
function schematicPartsOf(type) {
  return PARTS[type];
}
function requiredPlacements(layout) {
  const out6 = [];
  for (const c of layout.components) {
    for (const p of schematicPartsOf(c.type)) out6.push({ componentId: c.id, part: p.key });
  }
  return out6;
}
function schematicRegistryProblems() {
  const problems = [];
  const types = Object.keys(PARTS);
  for (const type of types) {
    const fromParts = PARTS[type].flatMap((p) => p.terminals.map((t) => t.name));
    const expected = terminalsOf(type).map((t) => t.name);
    const seen = /* @__PURE__ */ new Set();
    for (const name of fromParts) {
      if (seen.has(name)) problems.push(`${type}: terminal ${name} appears in more than one part`);
      seen.add(name);
    }
    for (const name of expected) {
      if (!seen.has(name)) problems.push(`${type}: terminal ${name} missing from schematic parts`);
    }
    for (const name of fromParts) {
      if (!expected.includes(name)) problems.push(`${type}: unknown terminal ${name} in schematic parts`);
    }
  }
  return problems;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/circuit/solver.ts
var MAX_SOLVE_ITERATIONS = 8;
var DSU = class {
  parent;
  constructor(n) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(x) {
    let root = x;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[x] !== root) {
      const next = this.parent[x];
      this.parent[x] = root;
      x = next;
    }
    return root;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[ra] = rb;
  }
};
function conductionPairs(c, state) {
  switch (c.type) {
    case "contactor":
      return state.coilOn ? [
        ["1", "2"],
        ["3", "4"],
        ["5", "6"],
        ["13", "14"]
      ] : [["21", "22"]];
    case "overload":
      return state.tripped ? [["97", "98"]] : [
        ["1", "2"],
        ["3", "4"],
        ["5", "6"],
        ["95", "96"]
      ];
    case "button-no":
      return state.pressed ? [["13", "14"]] : [];
    case "button-nc":
      return state.pressed ? [] : [["21", "22"]];
    default:
      return [];
  }
}
var CabinetSim = class {
  layout;
  wiring;
  terminals;
  tIndex;
  inputs = {};
  /** Sequential state: contactor coil energization carried across steps. */
  coilState = /* @__PURE__ */ new Map();
  lastResult;
  constructor(layout, wiring) {
    this.layout = layout;
    this.wiring = wiring;
    this.terminals = layoutTerminals(layout);
    this.tIndex = new Map(this.terminals.map((t, i) => [t, i]));
    this.lastResult = this.emptyResult();
    this.reset();
  }
  reset() {
    this.inputs = {};
    this.coilState = new Map(
      this.layout.components.filter((c) => c.type === "contactor").map((c) => [c.id, false])
    );
    this.lastResult = this.emptyResult();
  }
  setInputs(partial) {
    Object.assign(this.inputs, partial);
  }
  getBit(address) {
    return this.lastResult.bits[address] === true;
  }
  get result() {
    return this.lastResult;
  }
  /** Flattened machine-state view for scenario expectMachine assertions. */
  get machine() {
    const m = {
      shorted: this.lastResult.shorted,
      unstable: this.lastResult.unstable
    };
    for (const [id, reading] of Object.entries(this.lastResult.motors)) {
      m[`${id}_running`] = reading.running;
      m[`${id}_direction`] = reading.direction;
    }
    for (const c of this.layout.components) {
      if (c.type === "overload") m[`${c.id}_tripped`] = this.isTripped(c);
    }
    return m;
  }
  /**
   * Advance one scan. dt is accepted for engine-shape parity with SimEngine
   * (the cabinet has no time-dependent elements yet).
   */
  step(_dtMs) {
    let coils = new Map(this.coilState);
    let outcome = this.solveOnce(coils);
    let shorted = outcome.shorted;
    const shortFaults = new Set(outcome.shortFaults);
    let converged = mapsEqual(outcome.coilOn, coils);
    for (let i = 0; !converged && i < MAX_SOLVE_ITERATIONS; i++) {
      coils = outcome.coilOn;
      outcome = this.solveOnce(coils);
      shorted = shorted || outcome.shorted;
      for (const f of outcome.shortFaults) shortFaults.add(f);
      converged = mapsEqual(outcome.coilOn, coils);
    }
    const unstable = !converged;
    if (unstable) {
      coils = new Map([...coils.keys()].map((k) => [k, false]));
      outcome = this.solveOnce(coils);
    }
    const finalCoils = unstable ? coils : outcome.coilOn;
    this.coilState = finalCoils;
    this.lastResult = this.buildResult(outcome, finalCoils, shorted, unstable, [...shortFaults]);
    return this.lastResult;
  }
  // ---------------------------------------------------------------- internals
  isTripped(c) {
    return c.hmiAddress != null && this.inputs[c.hmiAddress] === true;
  }
  isPressed(c) {
    return c.hmiAddress != null && this.inputs[c.hmiAddress] === true;
  }
  solveOnce(coils) {
    const dsu = new DSU(this.terminals.length);
    const idx = (t) => this.tIndex.get(t);
    for (const w of this.wiring.wires) {
      const a = idx(w.from);
      const b = idx(w.to);
      if (a != null && b != null) dsu.union(a, b);
    }
    for (const c of this.layout.components) {
      const pairs = conductionPairs(c, {
        coilOn: coils.get(c.id) === true,
        tripped: this.isTripped(c),
        pressed: this.isPressed(c)
      });
      for (const [ta, tb] of pairs) {
        dsu.union(idx(terminalId(c.id, ta)), idx(terminalId(c.id, tb)));
      }
    }
    const potsOfRoot = /* @__PURE__ */ new Map();
    for (const c of this.layout.components) {
      if (c.type !== "supply3ph") continue;
      for (const name of ["L1", "L2", "L3", "N", "PE"]) {
        const root = dsu.find(idx(terminalId(c.id, name)));
        let set5 = potsOfRoot.get(root);
        if (!set5) potsOfRoot.set(root, set5 = /* @__PURE__ */ new Set());
        set5.add(name);
      }
    }
    const shortFaults = [];
    for (const pots of potsOfRoot.values()) {
      if (pots.size > 1) shortFaults.push(`Short circuit: ${[...pots].join(" \u2013 ")} connected together`);
    }
    const shorted = shortFaults.length > 0;
    const potentialOfRoot = /* @__PURE__ */ new Map();
    if (!shorted) {
      for (const [root, pots] of potsOfRoot) potentialOfRoot.set(root, [...pots][0]);
    }
    const rootOf = /* @__PURE__ */ new Map();
    for (const t of this.terminals) rootOf.set(t, dsu.find(this.tIndex.get(t)));
    const potAt = (t) => potentialOfRoot.get(rootOf.get(t)) ?? null;
    const energizes = (a, b) => {
      const pa = potAt(a);
      const pb = potAt(b);
      return pa != null && pb != null && pa !== pb && pa !== "PE" && pb !== "PE";
    };
    const coilOn = /* @__PURE__ */ new Map();
    for (const c of this.layout.components) {
      if (c.type !== "contactor") continue;
      coilOn.set(c.id, energizes(terminalId(c.id, "A1"), terminalId(c.id, "A2")));
    }
    return { rootOf, potentialOfRoot, coilOn, shorted, shortFaults };
  }
  buildResult(outcome, finalCoils, shorted, unstable, shortFaults) {
    const { rootOf, potentialOfRoot } = outcome;
    const potAt = (t) => potentialOfRoot.get(rootOf.get(t)) ?? null;
    const energizes = (a, b) => {
      const pa = potAt(a);
      const pb = potAt(b);
      return pa != null && pb != null && pa !== pb && pa !== "PE" && pb !== "PE";
    };
    const netsByRoot = /* @__PURE__ */ new Map();
    for (const t of this.terminals) {
      const root = rootOf.get(t);
      let list = netsByRoot.get(root);
      if (!list) netsByRoot.set(root, list = []);
      list.push(t);
    }
    const nets = [...netsByRoot.values()];
    const netPotentials = [...netsByRoot.keys()].map((root) => potentialOfRoot.get(root) ?? null);
    const terminalPotentials = {};
    for (const t of this.terminals) terminalPotentials[t] = potAt(t);
    const energized = {};
    const motors = {};
    const bits = {};
    const faults = [...shortFaults];
    if (unstable) faults.push("Unstable circuit: contacts chatter (control fuse blown)");
    for (const c of this.layout.components) {
      const addr = c.hmiAddress ?? c.id;
      switch (c.type) {
        case "contactor": {
          const on = finalCoils.get(c.id) === true;
          energized[c.id] = on;
          bits[addr] = on;
          break;
        }
        case "lamp": {
          const on = energizes(terminalId(c.id, "X1"), terminalId(c.id, "X2"));
          energized[c.id] = on;
          bits[addr] = on;
          break;
        }
        case "motor3": {
          const reading = readMotor(potAt(terminalId(c.id, "U")), potAt(terminalId(c.id, "V")), potAt(terminalId(c.id, "W")));
          motors[c.id] = reading;
          bits[addr] = reading.running;
          if (reading.singlePhased) faults.push(`${c.id} single-phased: fewer than 3 distinct phases`);
          break;
        }
        case "button-no":
        case "button-nc":
          bits[addr] = this.isPressed(c);
          break;
        case "overload":
          bits[addr] = this.isTripped(c);
          break;
        case "supply3ph":
          break;
      }
    }
    return { nets, netPotentials, terminalPotentials, energized, motors, shorted, unstable, faults, bits };
  }
  emptyResult() {
    return {
      nets: [],
      netPotentials: [],
      terminalPotentials: {},
      energized: {},
      motors: {},
      shorted: false,
      unstable: false,
      faults: [],
      bits: {}
    };
  }
};
function mapsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v2] of a) if (b.get(k) !== v2) return false;
  return true;
}
var PHASES = ["L1", "L2", "L3"];
function readMotor(u, v2, w) {
  const seq = [u, v2, w];
  const phaseCount = new Set(seq.filter((p) => p != null && PHASES.includes(p))).size;
  if (phaseCount === 3) {
    const perm = seq.map((p) => PHASES.indexOf(p));
    const inversions = (perm[0] > perm[1] ? 1 : 0) + (perm[0] > perm[2] ? 1 : 0) + (perm[1] > perm[2] ? 1 : 0);
    return { running: true, direction: inversions % 2 === 0 ? "fwd" : "rev", singlePhased: false };
  }
  return { running: false, direction: "none", singlePhased: phaseCount > 0 };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/circuit/validateWiring.ts
function validateWiring(spec, wiring) {
  const errors = [];
  const known = new Set(layoutTerminals(spec.cabinet));
  if (spec.maxWires != null && wiring.wires.length > spec.maxWires) {
    errors.push(`Too many wires: ${wiring.wires.length} used, max ${spec.maxWires}`);
  }
  const seenPairs = /* @__PURE__ */ new Set();
  const seenIds = /* @__PURE__ */ new Set();
  for (const w of wiring.wires) {
    if (seenIds.has(w.id)) errors.push(`Duplicate wire id "${w.id}"`);
    seenIds.add(w.id);
    for (const t of [w.from, w.to]) {
      if (!known.has(t)) errors.push(`Wire ${w.id}: unknown terminal "${t}"`);
    }
    if (w.from === w.to) {
      errors.push(`Wire ${w.id}: connects terminal "${w.from}" to itself`);
      continue;
    }
    const pair2 = [w.from, w.to].sort().join("~");
    if (seenPairs.has(pair2)) errors.push(`Duplicate wire between "${w.from}" and "${w.to}"`);
    seenPairs.add(pair2);
  }
  return { valid: errors.length === 0, errors, warnings: [] };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/types.ts
var CATEGORY_ORDER = [
  "basics",
  "timers-counters",
  "stations",
  "elevator",
  "control-cabinet",
  "packaging",
  "pick-place",
  "drill",
  "process-control",
  "motion",
  "warehouse",
  "factory",
  "distribution"
];
var CATEGORY_TITLES = {
  basics: "Basics",
  "timers-counters": "Timers & Counters",
  stations: "Stations",
  elevator: "Elevator",
  "control-cabinet": "Control Cabinet",
  packaging: "Packaging Machine",
  "pick-place": "Pick & Place",
  drill: "Drill Station",
  "process-control": "Process Control",
  motion: "Motion Control",
  warehouse: "Automated Warehouse",
  factory: "Excavator Plant",
  distribution: "Cold Chain Hub"
};
var CATEGORY_BLURBS = {
  basics: "Contacts, coils and seal-in logic.",
  "timers-counters": "On-delay, off-delay, oscillators and counting.",
  stations: "Sequenced single-station machines.",
  elevator: "Multi-floor dispatch and door interlocks.",
  "control-cabinet": "Wire real 400 V starters terminal to terminal.",
  packaging: "Group boxes 2 \u2192 4 \u2192 16 with pushers, a flipping lift and an out-feed.",
  "pick-place": "Index a robot arm between an infeed and a tray, one part at a time.",
  drill: "Clamp, spin up, drill and sort mixed stock through one automatic station.",
  "process-control": "Analog signals and regulators: scale a transmitter, then hold a level on setpoint.",
  motion: "Speed references, ramp parameters and stopping distance on a drive that carries a load.",
  warehouse: "One stacker crane, eight rack slots and two production lines that both want feeding.",
  factory: "A whole plant in seven programs: weld, store, paint, assembly, test and the conveyor between them.",
  distribution: "A food distribution center run by a fleet of automated forklifts: you own the flows and the queues."
};
var TRACK_ORDER = [
  "fundamentals",
  "panel",
  "machines",
  "process",
  "plants"
];
var TRACK_TITLES = {
  fundamentals: "Fundamentals",
  panel: "Panel Wiring",
  machines: "Machines",
  process: "Process",
  plants: "Plants"
};
var TRACK_BLURBS = {
  fundamentals: "Contacts, coils, timers and counters, on machines small enough to hold in your head.",
  panel: "No ladder at all: wire real 400 V starters terminal to terminal.",
  machines: "Whole automatic machines, sequenced end to end.",
  process: "Analog signals: regulators that hold a value, and drives that ramp to one.",
  plants: "Several machines that only work as one, and the scheduling that makes them."
};
var CATEGORY_TRACK = {
  basics: "fundamentals",
  "timers-counters": "fundamentals",
  stations: "fundamentals",
  "control-cabinet": "panel",
  elevator: "machines",
  packaging: "machines",
  "pick-place": "machines",
  drill: "machines",
  "process-control": "process",
  motion: "process",
  warehouse: "plants",
  factory: "plants",
  distribution: "plants"
};
function categoriesInTrack(track) {
  return CATEGORY_ORDER.filter((cat) => CATEGORY_TRACK[cat] === track);
}
function scaleCounts(counts, range) {
  const span = range.countMax - range.countMin;
  if (span === 0) return range.min;
  const t = (counts - range.countMin) / span;
  return range.min + t * (range.max - range.min);
}
function isAnalog(device) {
  return device.signal === "analog";
}
function defaultInputs(devices) {
  const out6 = {};
  for (const d of devices) {
    if (d.io === "input" && !isAnalog(d)) out6[d.address] = d.normallyClosed === true;
  }
  return out6;
}
function inputDevices(spec) {
  return spec.devices.filter((d) => d.io === "input" && !isAnalog(d));
}
function outputDevices(spec) {
  return spec.devices.filter((d) => d.io === "output" && !isAnalog(d));
}
function analogDevices(spec) {
  return spec.devices.filter(isAnalog);
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/failureText.ts
var onOff = (v2) => v2 ? "ON" : "OFF";
function deviceName(address, devices) {
  const label = devices.find((d) => d.address === address)?.label;
  return label ? `${label} (${address})` : address;
}
function describeBitFailure(address, expected, actual, devices) {
  return `${deviceName(address, devices)} should be ${onOff(expected)} at this point, but it was ${onOff(actual)}.`;
}
function describeBitWait(address, expected, devices) {
  return `${deviceName(address, devices)} to ${expected ? "come ON" : "go OFF"}`;
}
var seconds = (tMs) => `${(tMs / 1e3).toFixed(1)} s`;
function describeJamFailure(onset) {
  const tail = "A jam freezes the machine, so nothing after it ran.";
  if (!onset) return `The machine jammed during this run. ${tail}`;
  const where = onset.sameStep ? `The machine jammed ${seconds(onset.tMs)} into the run` : `The machine jammed ${seconds(onset.tMs)} into the run, back in "${onset.stepLabel}"`;
  return onset.reason ? `${where}: ${onset.reason}. ${tail}` : `${where}. ${tail}`;
}
var OP_ERROR_TEXT = {
  "index-range": "an indexed operand pointed outside D0-D9999",
  "queue-pointer": "a queue's pointer held a count its table cannot",
  "queue-range": "a queue's table ran past D9999",
  protected: "an indexed or queue write would have landed on a register the plant drives"
};
function describeOperationError(diag, multi) {
  const first = diag.firstError;
  if (!first || first.code === "queue-full") return void 0;
  const where = `${multi ? `${first.pouId} ` : ""}rung ${first.rungIndex + 1} @ r${first.row}c${first.col}`;
  const more = diag.errors > 1 ? ` (${diag.errors} refusals in all)` : "";
  return `An instruction at ${where} refused to run ${seconds(first.tMs)} into the run: ${OP_ERROR_TEXT[first.code]}${more}. A refused instruction writes nothing.`;
}
var PRODUCED = {
  good: ["good part", "good parts"],
  bad: ["spoiled part", "spoiled parts"],
  scrap: ["scrapped part", "scrapped parts"],
  placed: ["part in the tray", "parts in the tray"],
  finished: ["finished pack", "finished packs"]
};
var HELD = {
  sec2: "The 4-pack station (section 2)",
  sec3: "The 16-pack station (section 3)",
  sec4: "The out-feed station (section 4)",
  liftLoad: "The lift platform"
};
var SLOT = /^slot([1-9])$/;
var count = (n, [one, many]) => n === 0 ? `no ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`;
var boxes = (n) => n === 0 ? "no boxes" : n === 1 ? "1 box" : `${n} boxes`;
var MOTOR_DIRECTION = {
  fwd: "running forwards",
  rev: "running in reverse",
  off: "stopped",
  stop: "stopped"
};
var direction = (v2) => typeof v2 === "string" ? MOTOR_DIRECTION[v2] ?? `"${v2}"` : "stopped";
function describeMachineFailure(key2, expected, actual, onset) {
  if (key2 === "jam") {
    return expected === true ? "The machine was expected to jam here, but it kept running." : describeJamFailure(onset);
  }
  if (key2 === "shorted") {
    return expected === true ? "This step expects a short circuit, but the circuit stayed healthy." : "The wiring short circuited and blew the fuse.";
  }
  if (key2 === "M1_direction") {
    return `The motor should be ${direction(expected)} at this point, but it was ${direction(actual)}.`;
  }
  const produced = PRODUCED[key2];
  if (produced && typeof expected === "number") {
    const had = typeof actual === "number" ? actual : 0;
    const got = had === 0 ? "none" : String(had);
    return `The machine should have produced ${count(expected, produced)} by now, but it has produced ${got}.`;
  }
  const held = HELD[key2];
  if (held && typeof expected === "number") {
    const had = typeof actual === "number" ? actual : 0;
    return `${held} should be holding ${boxes(expected)} at this point, but it held ${boxes(had)}.`;
  }
  const slot = SLOT.exec(key2);
  if (slot) {
    return expected === true ? `Tray slot ${slot[1]} should be full at this point, but it was empty.` : `Tray slot ${slot[1]} should be empty at this point, but it held a part.`;
  }
  if (typeof expected === "boolean") {
    return `${key2} should be ${expected ? "true" : "false"} at this point, but it was ${actual === true ? "true" : "false"}.`;
  }
  return `${key2} should be ${String(expected)} at this point, but it was ${String(actual)}.`;
}
function describeMachineWait(key2, expected) {
  if (key2 === "jam") return expected === true ? "the machine to jam" : "the machine to run clear";
  const produced = PRODUCED[key2];
  if (produced && typeof expected === "number") {
    return `the machine to produce ${count(expected, produced)}`;
  }
  const held = HELD[key2];
  if (held && typeof expected === "number") {
    return `${held.replace(/^The /, "the ")} to be holding ${boxes(expected)}`;
  }
  const slot = SLOT.exec(key2);
  if (slot) return `tray slot ${slot[1]} to ${expected === true ? "fill" : "empty"}`;
  return `${key2} to be ${String(expected)}`;
}
function joinAnd(parts) {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
function describeTimeout(waits, timeoutMs) {
  return `Waited ${seconds(timeoutMs)} for ${joinAnd(waits)}, but the machine never got there.`;
}
function analogValue(address, counts, devices) {
  const range = devices.find((d) => d.address === address)?.range;
  if (!range) return `${counts}`;
  const decimals = range.decimals ?? 1;
  return `${scaleCounts(counts, range).toFixed(decimals)} ${range.units} (${counts} counts)`;
}
function boundText(address, bound, devices) {
  const lo = bound.min === void 0 ? void 0 : analogValue(address, bound.min, devices);
  const hi = bound.max === void 0 ? void 0 : analogValue(address, bound.max, devices);
  if (lo !== void 0 && hi !== void 0) return `between ${lo} and ${hi}`;
  if (lo !== void 0) return `at least ${lo}`;
  if (hi !== void 0) return `no more than ${hi}`;
  return "any value";
}
function describeAnalogFailure(address, bound, actual, devices) {
  return `${deviceName(address, devices)} should be ${boundText(address, bound, devices)} at this point, but it read ${analogValue(address, actual, devices)}.`;
}
function describeAnalogWait(address, bound, devices) {
  return `${deviceName(address, devices)} to come ${boundText(address, bound, devices)}`;
}
function describeControlFailures(spec, outcome, devices) {
  const name = deviceName(spec.device, devices);
  const value = (counts) => analogValue(spec.device, counts, devices);
  const band = `${value(spec.setpoint)} plus or minus ${spec.band} counts`;
  const failures = [];
  if (outcome.settledMs < spec.settleMs) {
    failures.push(
      outcome.settledMs === 0 ? `${name} never settled inside ${band}. It finished at ${value(outcome.final)}.` : `${name} only held inside ${band} for ${seconds(outcome.settledMs)} at the end of this step, and ${seconds(spec.settleMs)} was asked for.`
    );
  }
  if (spec.maxOvershoot !== void 0 && outcome.overshoot > spec.maxOvershoot) {
    failures.push(
      `${name} overshot the setpoint by ${outcome.overshoot} counts, and the limit is ${spec.maxOvershoot}. Back the gain off, or start slowing down sooner.`
    );
  }
  if (spec.maxSteadyError !== void 0 && outcome.finalError > spec.maxSteadyError) {
    failures.push(
      `${name} came to rest ${outcome.finalError} counts from setpoint, and the limit is ${spec.maxSteadyError}. A proportional term alone always leaves an offset like this.`
    );
  }
  return failures;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/project.ts
function isMultiPou(spec) {
  return Array.isArray(spec.pous) && spec.pous.length > 0;
}
function editableSlots(spec) {
  return (spec.pous ?? []).filter((slot) => slot.editable);
}
function initialProject(spec) {
  const pous = (spec.pous ?? []).map((slot) => ({
    id: slot.id,
    name: slot.name,
    rungs: slot.program ?? [makeEmptyRung(`${slot.id}-r1`)],
    ...slot.vars ? { vars: slot.vars.map((v2) => ({ ...v2 })) } : {}
  }));
  return {
    pous,
    tasks: (spec.tasks ?? []).map((task) => ({ ...task })),
    ...spec.globals ? { globals: spec.globals.map((v2) => ({ ...v2 })) } : {}
  };
}
function assembleProject(spec, submitted) {
  if (!isMultiPou(spec)) return toProject(submitted);
  const sent = isProject(submitted) ? submitted : void 0;
  const sentById = new Map((sent?.pous ?? []).map((pou) => [pou.id, pou]));
  const slots = spec.pous ?? [];
  const pous = slots.map((slot) => {
    const answer = slot.editable ? sentById.get(slot.id) : void 0;
    const vars = answer ? answer.vars : slot.vars;
    return {
      id: slot.id,
      name: slot.name,
      rungs: answer?.rungs ?? slot.program ?? [],
      ...vars ? { vars: vars.map((v2) => ({ ...v2 })) } : {}
    };
  });
  const added = [];
  if (spec.pouAuthoring === "player") {
    const claimed = new Set(slots.map((slot) => slot.id));
    for (const pou of sent?.pous ?? []) {
      if (claimed.has(pou.id)) continue;
      claimed.add(pou.id);
      added.push(pou.id);
      pous.push({
        id: pou.id,
        name: pou.name,
        rungs: pou.rungs,
        ...pou.comment !== void 0 ? { comment: pou.comment } : {},
        ...pou.vars ? { vars: pou.vars.map((v2) => ({ ...v2 })) } : {}
      });
    }
  }
  const playerTasks = spec.taskAssignment === "player" && sent?.tasks?.length ? sent.tasks : null;
  const tasks = (playerTasks ?? spec.tasks ?? []).map((task) => ({ ...task }));
  if (added.length > 0 && !playerTasks && tasks.length > 0) {
    tasks[0] = { ...tasks[0], pous: [...tasks[0].pous, ...added] };
  }
  const shipped = (spec.globals ?? []).map((v2) => ({ ...v2 }));
  const takenName = new Set(shipped.map((v2) => v2.name.trim().toLowerCase()));
  const takenAddress = new Set(shipped.map((v2) => v2.address.toUpperCase()));
  const globals = [...shipped];
  for (const decl2 of sent?.globals ?? []) {
    const name = decl2.name.trim().toLowerCase();
    const address = decl2.address.toUpperCase();
    if (takenName.has(name) || takenAddress.has(address)) continue;
    takenName.add(name);
    takenAddress.add(address);
    globals.push({ ...decl2 });
  }
  return { pous, tasks, ...globals.length > 0 ? { globals } : {} };
}
function playerPouIds(spec, project) {
  const fixture = new Set(
    (spec.pous ?? []).filter((slot) => !slot.editable).map((slot) => slot.id)
  );
  return new Set(project.pous.map((p) => p.id).filter((id) => !fixture.has(id)));
}
var RANGE_RE = /^([XYMTCDZ])(\d{1,4})(?:\s*-\s*(?:[XYMTCDZ])?(\d{1,4}))?$/;
function parseDeviceRange(text) {
  const m = RANGE_RE.exec(text.trim().toUpperCase());
  if (!m) return null;
  const from = Number.parseInt(m[2], 10);
  const to = m[3] === void 0 ? from : Number.parseInt(m[3], 10);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  return { kind: m[1], from, to };
}
function parseDeviceRanges(list) {
  const out6 = [];
  for (const text of list) {
    const range = parseDeviceRange(text);
    if (range) out6.push(range);
  }
  return out6;
}
function inDeviceRanges(address, ranges) {
  const ref = parseAddress(address);
  if (!ref) return false;
  return ranges.some((r) => r.kind === ref.kind && ref.index >= r.from && ref.index <= r.to);
}
function formatDeviceRange(range) {
  return range.from === range.to ? `${range.kind}${range.from}` : `${range.kind}${range.from}-${range.kind}${range.to}`;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/symbols.ts
var key = (name) => name.trim().toLowerCase();
var LOOKS_LIKE_ADDRESS = /^(?:[XYMTCDZ]\d{1,4}|D\d{1,4}Z\d{1,4})$/i;
var NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;
function isValidVarName(name) {
  return NAME_RE.test(name.trim()) && !LOOKS_LIKE_ADDRESS.test(name.trim());
}
function deriveSymbol(label) {
  const parts = label.split(/[^A-Za-z0-9]+/).filter((p) => p !== "");
  const joined = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (joined === "") return "";
  return /^\d/.test(joined) ? `_${joined}` : joined;
}
function deviceSymbol(device) {
  return device.symbol?.trim() || deriveSymbol(device.label);
}
function plantSymbols(spec) {
  const table = /* @__PURE__ */ new Map();
  for (const device of spec.devices) {
    const symbol = deviceSymbol(device);
    if (symbol !== "") table.set(key(symbol), device);
  }
  return table;
}
function buildSymbolTable(spec, project) {
  const globals = /* @__PURE__ */ new Map();
  for (const decl2 of project.globals ?? []) globals.set(key(decl2.name), decl2);
  const locals = /* @__PURE__ */ new Map();
  for (const pou of project.pous) {
    const own = /* @__PURE__ */ new Map();
    for (const decl2 of pou.vars ?? []) own.set(key(decl2.name), decl2);
    locals.set(pou.id, own);
  }
  return { globals, locals, plant: plantSymbols(spec) };
}
function resolveName(name, pouId, table) {
  const k = key(name);
  if (k === "") return null;
  const local = table.locals.get(pouId)?.get(k);
  if (local) return { address: local.address, origin: "local" };
  const global = table.globals.get(k);
  if (global) return { address: global.address, origin: "global" };
  const device = table.plant.get(k);
  if (device) return { address: device.address, origin: "plant" };
  const trimmed = name.trim().toUpperCase();
  if (parseAddress(trimmed) || parseWordTarget(trimmed)) return { address: trimmed, origin: "literal" };
  return null;
}
var CONSTANT_RE2 = /^K?-?\d{1,5}$/i;
var isConstant = (operand) => CONSTANT_RE2.test(operand.trim());
function resolveProject(spec, project, strictPous) {
  const mode = spec.symbols ?? "off";
  if (mode === "off") return { project, issues: [] };
  const table = buildSymbolTable(spec, project);
  const issues = [];
  const pous = project.pous.map((pou) => {
    const strict = mode === "required" && strictPous?.has(pou.id) === true;
    const resolveOne = (raw, rungIndex, row, col) => {
      const hit = resolveName(raw, pou.id, table);
      if (!hit) {
        issues.push({
          pouId: pou.id,
          pouName: pou.name,
          rungIndex,
          row,
          col,
          name: raw,
          reason: "undeclared"
        });
        return raw;
      }
      if (strict && hit.origin === "literal") {
        issues.push({
          pouId: pou.id,
          pouName: pou.name,
          rungIndex,
          row,
          col,
          name: raw,
          reason: "bare-address"
        });
      }
      return hit.address;
    };
    const rungs = pou.rungs.map((rung6, rungIndex) => {
      let touched = false;
      const cells = rung6.cells.map(
        (cellRow, row) => cellRow.map((el, col) => {
          if (!el) return null;
          let next = el;
          if (el.type !== "compare" && el.type !== "hwire" && el.device.trim() !== "") {
            const address = resolveOne(el.device, rungIndex, row, col);
            if (address !== el.device) next = { ...next, device: address };
          }
          if (isWordInstruction(el.type) && el.operands && el.operands.length > 0) {
            let changed = false;
            const operands = el.operands.map((operand) => {
              if (operand.trim() === "" || isConstant(operand)) return operand;
              const address = resolveOne(operand, rungIndex, row, col);
              if (address !== operand) changed = true;
              return address;
            });
            if (changed) next = { ...next, operands };
          }
          if (next !== el) touched = true;
          return next;
        })
      );
      return touched ? { ...rung6, cells } : rung6;
    });
    return rungs.some((r, i) => r !== pou.rungs[i]) ? { ...pou, rungs } : pou;
  });
  return { project: { ...project, pous }, issues };
}
function runnableProject(spec, submitted) {
  const assembled = assembleProject(spec, submitted);
  return resolveProject(spec, assembled, playerPouIds(spec, assembled)).project;
}
function guessKind(el, name) {
  const isDevice = el.device.trim().toLowerCase() === name.trim().toLowerCase();
  if (!isDevice) return "int";
  switch (el.type) {
    case "timer":
      return "timer";
    case "counter":
      return "counter";
    case "mov":
    case "math":
    case "pid":
    case "sfwr":
    case "sfrd":
    case "pop":
      return "int";
    default:
      return "bool";
  }
}
function missingDeclarations(spec, project) {
  if ((spec.symbols ?? "off") === "off") return [];
  const { issues } = resolveProject(spec, project);
  const byId = new Map(project.pous.map((pou) => [pou.id, pou]));
  const out6 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const issue of issues) {
    if (issue.reason !== "undeclared") continue;
    const name = issue.name.trim();
    if (!isValidVarName(name)) continue;
    const dedupe = `${issue.pouId}|${key(name)}`;
    if (seen.has(dedupe)) continue;
    const el = byId.get(issue.pouId)?.rungs[issue.rungIndex]?.cells[issue.row]?.[issue.col];
    if (!el) continue;
    seen.add(dedupe);
    out6.push({ pouId: issue.pouId, name, kind: guessKind(el, name), rung: issue.rungIndex + 1 });
  }
  return out6;
}
var POOL_FIELD = {
  bool: "bool",
  int: "int",
  timer: "timer",
  counter: "counter"
};
function poolFor(spec, kind) {
  const text = spec.memoryPools?.[POOL_FIELD[kind]];
  if (!text) return null;
  const range = parseDeviceRange(text);
  if (!range || range.kind !== VAR_KIND_DEVICE[kind]) return null;
  return range;
}
function takenAddresses(spec, project) {
  const taken = /* @__PURE__ */ new Set();
  for (const decl2 of project.globals ?? []) taken.add(decl2.address.toUpperCase());
  for (const pou of project.pous) {
    for (const decl2 of pou.vars ?? []) taken.add(decl2.address.toUpperCase());
  }
  for (const device of spec.devices) taken.add(device.address.toUpperCase());
  return taken;
}
function allocateAddress(spec, project, kind) {
  const pool = poolFor(spec, kind);
  if (!pool) return null;
  const taken = takenAddresses(spec, project);
  for (let i = pool.from; i <= pool.to; i++) {
    const address = `${pool.kind}${i}`;
    if (!taken.has(address)) return address;
  }
  return null;
}
function validateDeclarations(spec, project, errors) {
  if ((spec.symbols ?? "off") === "off") return;
  const plantAddresses = new Set(spec.devices.map((d) => d.address.toUpperCase()));
  const byAddress = /* @__PURE__ */ new Map();
  const check = (decl2, scope, fixedOk) => {
    const where = `${scope} variable "${decl2.name}"`;
    if (!isValidVarName(decl2.name)) {
      errors.push(
        `${where}: not a usable name. Use a letter or underscore first, then letters, digits or underscores, and never something that reads as an address like M40.`
      );
    }
    const ref = parseAddress(decl2.address);
    if (!ref) {
      errors.push(`${where}: "${decl2.address}" is not a device address`);
      return;
    }
    const address = decl2.address.toUpperCase();
    if (plantAddresses.has(address)) {
      errors.push(
        `${where}: ${address} is a plant device. Sensors and actuators are named by the puzzle \u2014 declare working storage instead, and drive the plant by its own name.`
      );
      return;
    }
    const want = VAR_KIND_DEVICE[decl2.kind];
    if (ref.kind !== want) {
      errors.push(`${where}: a ${decl2.kind} lives in ${want}, not ${ref.kind}`);
      return;
    }
    if (!fixedOk || decl2.fixed !== true) {
      const pool = poolFor(spec, decl2.kind);
      if (pool && (ref.index < pool.from || ref.index > pool.to)) {
        errors.push(
          `${where}: ${address} is outside the ${decl2.kind} pool (${pool.kind}${pool.from}-${pool.kind}${pool.to})`
        );
      }
    }
    const clash = byAddress.get(address);
    if (clash !== void 0) {
      errors.push(
        `${where}: ${address} is already used by ${clash}. Two names on one address are one bit wearing two hats, which is the collision scoping exists to prevent.`
      );
    } else {
      byAddress.set(address, where);
    }
  };
  for (const decl2 of project.globals ?? []) check(decl2, "Global", true);
  for (const pou of project.pous) {
    for (const decl2 of pou.vars ?? []) check(decl2, pou.name, true);
  }
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/engine.ts
function protectedRegisters(spec) {
  return new Set(spec.devices.filter((d) => isAnalog(d) && d.io === "input").map((d) => d.address));
}
function engineFor(spec, program, opts = {}) {
  return new SimEngine(runnableProject(spec, program), {
    protectedRegisters: protectedRegisters(spec),
    rungDetail: opts.rungDetail
  });
}
function plantAtStart(spec, process) {
  return { ...process.init(spec.devices), ...spec.plantConfig };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/tank.ts
var SUB_MS = 10;
var LEVEL_FULL = 4e5;
var COUNTS_FULL = 4e3;
var FILL_DIV = 4;
var DRAIN_DIV = 400;
var PUMP_DRAW = 250;
var FLOW_FULL_PER_SUB = LEVEL_FULL / DRAIN_DIV + PUMP_DRAW;
var LOW_TRIP = 400;
var HIGH_TRIP = 3600;
var OVERFLOW_TRIP = 3960;
var DRY_TRIP = 40;
var has = (devices, address) => devices.some((d) => d.address === address);
var num = (state, key2, fallback) => typeof state[key2] === "number" ? state[key2] : fallback;
var clamp = (v2, lo, hi) => v2 < lo ? lo : v2 > hi ? hi : v2;
var tank = {
  id: "tank",
  init: (devices) => ({
    // Start at a quarter full: high enough that the discharge pump is not
    // instantly dry, low enough that a filling loop has somewhere to go.
    levelMilli: LEVEL_FULL / 4,
    level: COUNTS_FULL / 4,
    valve: 0,
    outflow: 0,
    pumping: false,
    // Feature detect, elevator5-door style: puzzles that never wire the pump do
    // not get a dry-run fault they could not have avoided.
    hasPump: has(devices, "Y0"),
    overflow: false,
    dryRun: false,
    jam: false,
    jamReason: "",
    /** Carry-over sub-step time, so an odd dt never loses or gains flow. */
    subAcc: 0
  }),
  step: ({ outputs, registers: registers2, machine, dtMs }) => {
    const m = { ...machine };
    const jammed = m.jam === true;
    const valve = jammed ? 0 : clamp(Math.trunc(registers2.D20 ?? 0), 0, COUNTS_FULL);
    const pumping = m.hasPump === true && outputs.Y0 === true && !jammed;
    let level = num(m, "levelMilli", 0);
    let outflowMilli = 0;
    let subSteps = 0;
    let budget = num(m, "subAcc", 0) + dtMs;
    while (budget >= SUB_MS) {
      budget -= SUB_MS;
      subSteps++;
      if (jammed) continue;
      const inflow = Math.trunc(valve / FILL_DIV);
      const drain2 = Math.trunc(level / DRAIN_DIV) + (pumping ? PUMP_DRAW : 0);
      const out6 = Math.min(drain2, level);
      outflowMilli += out6;
      level = clamp(level + inflow - out6, 0, LEVEL_FULL);
    }
    m.subAcc = budget;
    m.levelMilli = level;
    const counts = Math.trunc(level / 100);
    m.level = counts;
    m.valve = valve;
    m.pumping = pumping;
    if (subSteps > 0) {
      const perSub = outflowMilli / subSteps;
      m.outflow = jammed ? 0 : clamp(Math.trunc(perSub * COUNTS_FULL / FLOW_FULL_PER_SUB), 0, COUNTS_FULL);
    }
    const flowCounts = num(m, "outflow", 0);
    if (!jammed) {
      if (counts >= OVERFLOW_TRIP) {
        m.jam = true;
        m.overflow = true;
        m.jamReason = "the vessel overflowed";
      } else if (pumping && counts <= DRY_TRIP) {
        m.jam = true;
        m.dryRun = true;
        m.jamReason = "the discharge pump ran dry";
      }
    }
    return {
      machine: m,
      derivedInputs: {
        X1: counts <= LOW_TRIP,
        X2: counts >= HIGH_TRIP
      },
      derivedRegisters: {
        D0: counts,
        D1: flowCounts
      }
    };
  }
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/axis.ts
var SUB_MS2 = 10;
var COUNTS_FULL2 = 4e3;
var POS_FULL = 4e6;
var HOIST_FULL = 4e6;
var TRAVERSE_DIV = 800;
var HOIST_DIV = 4;
var HOME_WINDOW = 200;
var END_WINDOW = 200;
var HOIST_WINDOW = 40;
var PICK_POS = 400;
var DROP_POS = 3400;
var STATION_WINDOW = 60;
var STOPPED_SPEED = 20;
var CRASH_SPEED = 400;
var ACCEL_MAX_EMPTY = 2e3;
var DECEL_MAX_EMPTY = 2500;
var ACCEL_MAX_LOADED = 1e3;
var DECEL_MAX_LOADED = 1200;
var FORK_MS = 300;
var SWAY_SPRING = 987;
var SWAY_DAMP = 993;
var SWAY_PUSH = 2;
var SWAY_OMEGA = 3142;
var SWAY_OK = 60;
var SWAY_LIMIT = 150;
var has2 = (devices, address) => devices.some((d) => d.address === address);
var num2 = (state, key2, fallback = 0) => typeof state[key2] === "number" ? state[key2] : fallback;
var clamp2 = (v2, lo, hi) => v2 < lo ? lo : v2 > hi ? hi : v2;
var axis = {
  id: "axis",
  init: (devices) => {
    const base = {
      // Parked at the pick station, not against the home stop: every cycle in
      // this category starts by picking something up, and a machine that begins
      // outside its own first station just adds a move nobody learns from.
      posMilli: PICK_POS * 1e3,
      velMilli: 0,
      pos: PICK_POS,
      vel: 0,
      accel: 0,
      decel: 0,
      subAcc: 0,
      jam: false,
      jamReason: ""
    };
    if (has2(devices, "Y4")) {
      Object.assign(base, { hasForks: true, forks: 0, loaded: false, placed: 0 });
    }
    if (has2(devices, "Y2")) {
      Object.assign(base, {
        hasHoist: true,
        hoistMilli: 0,
        hoist: 0,
        swayMilli: 0,
        swayVel: 0,
        sway: 0
      });
    }
    return base;
  },
  step: ({ outputs, registers: registers2, machine, dtMs }) => {
    const m = { ...machine };
    const hasForks = m.hasForks === true;
    const hasHoist = m.hasHoist === true;
    let jam = m.jam === true;
    let jamReason = typeof m.jamReason === "string" ? m.jamReason : "";
    const trip = (reason) => {
      if (!jam) jamReason = reason;
      jam = true;
    };
    const accelParam = Math.max(0, Math.trunc(registers2.D40 ?? 0));
    const decelParam = Math.max(0, Math.trunc(registers2.D41 ?? 0));
    const speedRef = clamp2(Math.trunc(registers2.D20 ?? 0), 0, COUNTS_FULL2);
    const hoistRef = hasHoist ? clamp2(Math.trunc(registers2.D21 ?? 0), 0, COUNTS_FULL2) : 0;
    const fwd = outputs.Y0 === true;
    const rev = outputs.Y1 === true;
    const loaded = m.loaded === true;
    const running = fwd !== rev;
    const targetMilli = jam || !running ? 0 : (fwd ? speedRef : -speedRef) * 1e3;
    if (!jam && running && (accelParam <= 0 || decelParam <= 0)) {
      trip("the drive was started before its acceleration and deceleration parameters were loaded");
    }
    const accelMax = loaded ? ACCEL_MAX_LOADED : ACCEL_MAX_EMPTY;
    const decelMax = loaded ? DECEL_MAX_LOADED : DECEL_MAX_EMPTY;
    const accelStep = accelParam * SUB_MS2;
    const decelStep = decelParam * SUB_MS2;
    let posMilli = num2(m, "posMilli");
    let velMilli = num2(m, "velMilli");
    let hoistMilli = num2(m, "hoistMilli");
    let swayMilli = num2(m, "swayMilli");
    let swayVel = num2(m, "swayVel");
    let budget = num2(m, "subAcc") + dtMs;
    while (budget >= SUB_MS2) {
      budget -= SUB_MS2;
      if (jam) continue;
      const before = velMilli;
      if (velMilli !== targetMilli) {
        const braking = Math.sign(targetMilli) === Math.sign(velMilli) ? Math.abs(targetMilli) < Math.abs(velMilli) : velMilli !== 0;
        const rate = braking ? decelStep : accelStep;
        if (!braking) {
          if (accelParam > accelMax) {
            trip(
              loaded ? "the drive tripped on overcurrent accelerating a loaded carriage too hard" : "the drive tripped on overcurrent, accelerating harder than the motor can pull"
            );
          }
        } else if (loaded && decelParam > decelMax) {
          trip("the load slid off the forks, because the carriage braked harder than they can hold");
        } else if (!loaded && decelParam > decelMax) {
          trip("the drive tripped on its braking resistor, decelerating harder than it can dump");
        }
        const gap = targetMilli - velMilli;
        const move = Math.sign(gap) * Math.min(Math.abs(gap), rate);
        let next = velMilli + move;
        if (velMilli > 0 && next < 0) next = 0;
        if (velMilli < 0 && next > 0) next = 0;
        velMilli = next;
      }
      const dVel = velMilli - before;
      posMilli += Math.trunc(velMilli / TRAVERSE_DIV);
      if (posMilli <= 0 && velMilli < 0) {
        if (velMilli < -CRASH_SPEED * 1e3) {
          trip("the carriage was driven into the home end stop at speed");
        }
        posMilli = 0;
        velMilli = 0;
      } else if (posMilli >= POS_FULL && velMilli > 0) {
        if (velMilli > CRASH_SPEED * 1e3) {
          trip("the carriage was driven into the far end stop at speed");
        }
        posMilli = POS_FULL;
        velMilli = 0;
      }
      if (hasHoist) {
        const up = outputs.Y2 === true;
        const down = outputs.Y3 === true;
        if (up !== down) {
          const move = Math.trunc(hoistRef * SUB_MS2 / HOIST_DIV);
          hoistMilli = clamp2(hoistMilli + (down ? move : -move), 0, HOIST_FULL);
        }
        swayVel -= Math.trunc(swayMilli * SWAY_SPRING / 1e4);
        swayVel -= dVel * SWAY_PUSH;
        swayVel = Math.trunc(swayVel * SWAY_DAMP / 1e3);
        swayMilli += Math.trunc(swayVel / 100);
      }
    }
    m.subAcc = budget;
    const pos = Math.trunc(posMilli / 1e3);
    const vel = Math.trunc(velMilli / 1e3);
    const hoist = Math.trunc(hoistMilli / 1e3);
    const sway = Math.trunc(swayMilli / 1e3);
    const swayAmp = Math.trunc(
      Math.sqrt(swayMilli * swayMilli + (swayVel * 1e3 / SWAY_OMEGA) ** 2) / 1e3
    );
    let placed = num2(m, "placed");
    let carrying = loaded;
    let forks = num2(m, "forks");
    if (hasForks) {
      const prevForks = forks;
      const move = jam ? 0 : dtMs;
      forks = outputs.Y4 === true && !jam ? Math.min(1, prevForks + move / FORK_MS) : Math.max(0, prevForks - move / FORK_MS);
      const atPick = Math.abs(pos - PICK_POS) <= STATION_WINDOW;
      const atDrop = Math.abs(pos - DROP_POS) <= STATION_WINDOW;
      const hookDown = !hasHoist || hoist >= COUNTS_FULL2 - HOIST_WINDOW;
      const closing = prevForks < 1 && forks >= 1;
      const opening = prevForks > 0 && forks <= 0;
      if ((closing || opening) && Math.abs(vel) > STOPPED_SPEED) {
        trip("the forks were operated with the carriage still moving");
      } else if (closing && !carrying && atPick && hookDown) {
        carrying = true;
      } else if (opening && carrying) {
        if (!hookDown) {
          trip("the forks let go with the hook still raised, dropping the load");
        } else if (atDrop) {
          carrying = false;
          placed += 1;
        } else if (atPick) {
          carrying = false;
        } else {
          trip("the load was set down between stations, off the end of the forks");
        }
      }
    }
    if (hasForks && !jam && carrying && pos > DROP_POS + STATION_WINDOW) {
      trip("the loaded carriage ran past the drop station into the rack face");
    }
    if (hasHoist && !jam && outputs.Y3 === true && swayAmp > SWAY_LIMIT) {
      trip("the hook came down while the load was still swinging, and it caught the rack");
    }
    m.posMilli = posMilli;
    m.velMilli = velMilli;
    m.pos = pos;
    m.vel = vel;
    m.accel = accelParam;
    m.decel = decelParam;
    m.running = running && !jam;
    m.jam = jam;
    m.jamReason = jamReason;
    const derivedInputs = {
      X10: pos <= HOME_WINDOW,
      X11: pos >= COUNTS_FULL2 - END_WINDOW,
      X12: Math.abs(pos - PICK_POS) <= STATION_WINDOW,
      X13: Math.abs(pos - DROP_POS) <= STATION_WINDOW
    };
    const derivedRegisters = { D0: pos, D1: vel };
    if (hasForks) {
      m.forks = forks;
      m.loaded = carrying;
      m.placed = placed;
      derivedInputs.X14 = carrying;
    }
    if (hasHoist) {
      m.hoistMilli = hoistMilli;
      m.hoist = hoist;
      m.swayMilli = swayMilli;
      m.swayVel = swayVel;
      m.sway = sway;
      m.swayAmp = swayAmp;
      derivedInputs.X15 = hoist <= HOIST_WINDOW;
      derivedInputs.X16 = hoist >= COUNTS_FULL2 - HOIST_WINDOW;
      derivedInputs.X17 = swayAmp <= SWAY_OK;
      derivedRegisters.D2 = hoist;
      derivedRegisters.D3 = swayAmp;
    }
    return { machine: m, derivedInputs, derivedRegisters };
  }
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/warehouse.ts
var TRAVEL_MS = 800;
var LIFT_MS = 600;
var FORK_OUT_MS = 600;
var FORK_IN_MS = 500;
var EPS = 0.02;
var SNAP = 1e-3;
var POS_A = 0;
var POS_B = 5;
var BAY_MIN = 1;
var BAY_MAX = 4;
var LEVEL_MIN = 1;
var LEVEL_MAX = 2;
var BUFFER_MAX = 2;
var GOODS_MAX = 2;
var BUFFER_START = 1;
var CONSUME_MS = 20500;
var GOODS_IN_MS = 10250;
var LINE_A_RECIPE = [2, 1, 3, 1, 2, 4, 1, 3];
var LINE_B_RECIPE = [1, 3, 4, 2, 1, 3, 2, 1];
var GOODS_IN_QUEUE = [1, 3, 2, 1, 4, 3, 1, 2];
var WAREHOUSE_MATERIALS = ["", "Steel", "Brass", "Nylon", "Alloy"];
var RACK_FULL = {
  slot11: 1,
  slot12: 2,
  slot21: 3,
  slot22: 1,
  slot31: 2,
  slot32: 4,
  slot41: 1,
  slot42: 3
};
var RACK_WITH_ROOM = {
  slot11: 1,
  slot12: 2,
  slot21: 3,
  slot22: 0,
  slot31: 2,
  slot32: 4,
  slot41: 0,
  slot42: 3
};
var WAREHOUSE_SLOTS = [
  { bay: 1, level: 1, key: "slot11" },
  { bay: 1, level: 2, key: "slot12" },
  { bay: 2, level: 1, key: "slot21" },
  { bay: 2, level: 2, key: "slot22" },
  { bay: 3, level: 1, key: "slot31" },
  { bay: 3, level: 2, key: "slot32" },
  { bay: 4, level: 1, key: "slot41" },
  { bay: 4, level: 2, key: "slot42" }
];
function slotRegister(bay, level) {
  return `D${level}0${bay}`;
}
var has3 = (devices, address) => devices.some((d) => d.address === address);
var num3 = (state, key2, fallback = 0) => typeof state[key2] === "number" ? state[key2] : fallback;
var clamp3 = (v2, lo, hi) => v2 < lo ? lo : v2 > hi ? hi : v2;
var snap = (v2) => {
  const whole2 = Math.round(v2);
  return Math.abs(v2 - whole2) < SNAP ? whole2 : v2;
};
var linedUp = (pos, level) => Math.abs(pos - Math.round(pos)) <= EPS && Math.abs(level - Math.round(level)) <= EPS;
var warehouse = {
  id: "warehouse",
  init: (devices) => {
    const hasLineA = has3(devices, "X10");
    const hasLineB = has3(devices, "X11");
    const hasGoodsIn = has3(devices, "X12");
    const base = {
      // Parked at the aisle head, level 1, fork home: where a crane waits.
      pos: POS_A,
      level: LEVEL_MIN,
      fork: 0,
      dir: 0,
      liftDir: 0,
      carrying: false,
      loadCode: 0,
      // Retrievals and put-aways completed, for the readout and for par.
      retrieved: 0,
      storedAway: 0,
      jam: false,
      jamReason: ""
    };
    Object.assign(base, hasGoodsIn ? RACK_WITH_ROOM : RACK_FULL);
    if (hasLineA) {
      Object.assign(base, {
        hasLineA: true,
        bufferA: BUFFER_START,
        deliveredA: 0,
        consumedA: 0,
        tickA: 0,
        demandA: LINE_A_RECIPE[0]
      });
    }
    if (hasLineB) {
      Object.assign(base, {
        hasLineB: true,
        bufferB: BUFFER_START,
        deliveredB: 0,
        consumedB: 0,
        tickB: 0,
        demandB: LINE_B_RECIPE[0]
      });
    }
    if (hasLineA || hasLineB) base.starved = false;
    if (hasGoodsIn) {
      Object.assign(base, {
        hasGoodsIn: true,
        // A pallet is already waiting: the first puzzle has exactly this one and
        // no more, and the later ones start with the conveyor primed.
        goodsWaiting: 1,
        goodsTaken: 0,
        goodsT: 0,
        // Only a puzzle that also runs a line gets a *flow* of inbound pallets.
        // The two introductory ones are a single scripted put-away and must
        // stay that way: nothing is waiting on the player while they learn the
        // machine, which is the whole difference between them and the rest.
        hasInflow: hasLineA || hasLineB,
        blocked: false
      });
    }
    return base;
  },
  step: ({ outputs, inputs, machine, dtMs }) => {
    const m = { ...machine };
    const hasLineA = m.hasLineA === true;
    const hasLineB = m.hasLineB === true;
    const hasGoodsIn = m.hasGoodsIn === true;
    const hasInflow = m.hasInflow === true;
    let jam = m.jam === true;
    let jamReason = typeof m.jamReason === "string" ? m.jamReason : "";
    const trip = (reason) => {
      if (!jam) jamReason = reason;
      jam = true;
    };
    const dt = jam ? 0 : dtMs;
    const prevPos = num3(m, "pos");
    const prevLevel = num3(m, "level", LEVEL_MIN);
    const prevFork = num3(m, "fork");
    const fwd = outputs.Y0 === true;
    const rev = outputs.Y1 === true;
    const up = outputs.Y2 === true;
    const down = outputs.Y3 === true;
    const forkCmd = outputs.Y4 === true;
    const anyMove = fwd !== rev || up !== down;
    if (!jam && anyMove && prevFork > EPS) {
      trip("the crane drove off down the aisle with its fork still out in a slot");
    }
    const move = jam ? 0 : dt;
    let pos = prevPos;
    let dir = 0;
    if (fwd !== rev) {
      pos = clamp3(prevPos + (fwd ? 1 : -1) * (move / TRAVEL_MS), POS_A, POS_B);
      dir = fwd ? 1 : -1;
    }
    let level = prevLevel;
    let liftDir = 0;
    if (up !== down) {
      level = clamp3(prevLevel + (up ? 1 : -1) * (move / LIFT_MS), LEVEL_MIN, LEVEL_MAX);
      liftDir = up ? 1 : -1;
    }
    pos = snap(pos);
    level = snap(level);
    const fork = forkCmd ? Math.min(1, prevFork + move / FORK_OUT_MS) : Math.max(0, prevFork - move / FORK_IN_MS);
    if (!jam && prevFork <= EPS && fork > EPS && !linedUp(pos, level)) {
      trip("the fork was run out while the crane was still between slots");
    }
    const bay = Math.round(pos);
    const lvl = Math.round(level);
    const onStation = linedUp(pos, level);
    let lastBay = num3(m, "lastBay", POS_A);
    let lastLevel = num3(m, "lastLevel", LEVEL_MIN);
    if (Math.abs(pos - bay) <= EPS) lastBay = bay;
    if (Math.abs(level - lvl) <= EPS) lastLevel = lvl;
    let carrying = m.carrying === true;
    let loadCode = num3(m, "loadCode");
    let retrieved = num3(m, "retrieved");
    let storedAway = num3(m, "storedAway");
    let deliveredA = num3(m, "deliveredA");
    let deliveredB = num3(m, "deliveredB");
    let bufferA = num3(m, "bufferA");
    let bufferB = num3(m, "bufferB");
    let goodsWaiting = num3(m, "goodsWaiting");
    let goodsTaken = num3(m, "goodsTaken");
    const isRack = bay >= BAY_MIN && bay <= BAY_MAX;
    const isLineA = hasLineA && bay === POS_A && lvl === 1;
    const isLineB = hasLineB && bay === POS_B && lvl === 1;
    const isGoodsIn = hasGoodsIn && bay === POS_A && lvl === 2;
    const key2 = isRack ? `slot${bay}${lvl}` : "";
    const strokeLands = prevFork < 1 && fork >= 1;
    if (strokeLands && !jam) {
      if (carrying) {
        if (isRack) {
          if (num3(m, key2) !== 0) {
            trip(`the pallet was pushed into bay ${bay} level ${lvl}, which already had one in it`);
          } else {
            m[key2] = loadCode;
            carrying = false;
            loadCode = 0;
            storedAway += 1;
          }
        } else if (isLineA || isLineB) {
          const line = isLineA ? "A" : "B";
          const buffer = isLineA ? bufferA : bufferB;
          const demand = num3(m, isLineA ? "demandA" : "demandB");
          if (buffer >= BUFFER_MAX) {
            trip(`the pallet was set down on line ${line}'s infeed conveyor, which was already full`);
          } else if (loadCode !== demand) {
            trip(
              `line ${line} was called for material ${demand} and was handed material ${loadCode}`
            );
          } else {
            if (isLineA) {
              deliveredA += 1;
              bufferA += 1;
            } else {
              deliveredB += 1;
              bufferB += 1;
            }
            carrying = false;
            loadCode = 0;
            retrieved += 1;
          }
        } else if (isGoodsIn) {
          trip("a pallet was pushed back onto the goods-in conveyor, which only runs inwards");
        } else {
          trip("the pallet was pushed off the end of the aisle, where there is no slot at all");
        }
      } else {
        if (isRack && num3(m, key2) !== 0) {
          loadCode = num3(m, key2);
          m[key2] = 0;
          carrying = true;
        } else if (isGoodsIn && goodsWaiting > 0) {
          loadCode = GOODS_IN_QUEUE[goodsTaken % GOODS_IN_QUEUE.length];
          goodsWaiting -= 1;
          goodsTaken += 1;
          carrying = true;
        }
      }
    }
    let starved = m.starved === true;
    let consumedA = num3(m, "consumedA");
    let tickA = num3(m, "tickA");
    if (hasLineA && inputs.X4 === true && !jam) {
      tickA += dt;
      while (tickA >= CONSUME_MS) {
        tickA -= CONSUME_MS;
        if (bufferA <= 0) starved = true;
        else {
          bufferA -= 1;
          consumedA += 1;
        }
      }
    }
    let consumedB = num3(m, "consumedB");
    let tickB = num3(m, "tickB");
    if (hasLineB && inputs.X5 === true && !jam) {
      tickB += dt;
      while (tickB >= CONSUME_MS) {
        tickB -= CONSUME_MS;
        if (bufferB <= 0) starved = true;
        else {
          bufferB -= 1;
          consumedB += 1;
        }
      }
    }
    let blocked = m.blocked === true;
    let goodsT = num3(m, "goodsT");
    if (hasInflow && !jam) {
      goodsT += dt;
      while (goodsT >= GOODS_IN_MS) {
        goodsT -= GOODS_IN_MS;
        if (goodsWaiting >= GOODS_MAX) blocked = true;
        else goodsWaiting += 1;
      }
    }
    m.pos = pos;
    m.level = level;
    m.lastBay = lastBay;
    m.lastLevel = lastLevel;
    m.fork = fork;
    m.dir = dir;
    m.liftDir = liftDir;
    m.carrying = carrying;
    m.loadCode = loadCode;
    m.retrieved = retrieved;
    m.storedAway = storedAway;
    m.jam = jam;
    m.jamReason = jamReason;
    const derivedInputs = {
      // Aisle position sensors, one per station, elevator5's floor sensors.
      X20: Math.abs(pos - 0) <= EPS,
      X21: Math.abs(pos - 1) <= EPS,
      X22: Math.abs(pos - 2) <= EPS,
      X23: Math.abs(pos - 3) <= EPS,
      X24: Math.abs(pos - 4) <= EPS,
      X25: Math.abs(pos - 5) <= EPS,
      X26: Math.abs(level - 1) <= EPS,
      X27: Math.abs(level - 2) <= EPS,
      X28: fork <= EPS,
      X29: fork >= 1 - EPS,
      X3: carrying,
      // The photo-eye on the fork carriage: is there a pallet in front of me
      // right now. A confirmation of the WMS table, never a substitute for it -
      // you only get to read it once you have already driven there.
      X13: !onStation ? false : isRack ? num3(m, key2) !== 0 : isGoodsIn ? goodsWaiting > 0 : false
    };
    const derivedRegisters = {
      D0: lastBay,
      D1: lastLevel,
      D13: loadCode
    };
    for (const slot of WAREHOUSE_SLOTS) {
      derivedRegisters[slotRegister(slot.bay, slot.level)] = num3(m, slot.key);
    }
    if (hasLineA) {
      const demandA = LINE_A_RECIPE[deliveredA % LINE_A_RECIPE.length];
      m.bufferA = bufferA;
      m.deliveredA = deliveredA;
      m.consumedA = consumedA;
      m.tickA = tickA;
      m.demandA = demandA;
      derivedInputs.X10 = inputs.X4 === true && bufferA < BUFFER_MAX;
      derivedRegisters.D10 = demandA;
    }
    if (hasLineB) {
      const demandB = LINE_B_RECIPE[deliveredB % LINE_B_RECIPE.length];
      m.bufferB = bufferB;
      m.deliveredB = deliveredB;
      m.consumedB = consumedB;
      m.tickB = tickB;
      m.demandB = demandB;
      derivedInputs.X11 = inputs.X5 === true && bufferB < BUFFER_MAX;
      derivedRegisters.D11 = demandB;
    }
    if (hasLineA || hasLineB) m.starved = starved;
    if (hasGoodsIn) {
      const goodsCode = goodsWaiting > 0 ? GOODS_IN_QUEUE[goodsTaken % GOODS_IN_QUEUE.length] : 0;
      m.goodsWaiting = goodsWaiting;
      m.goodsTaken = goodsTaken;
      m.goodsT = goodsT;
      m.goodsCode = goodsCode;
      m.blocked = blocked;
      derivedInputs.X12 = goodsWaiting > 0;
      derivedRegisters.D12 = goodsCode;
    }
    return { machine: m, derivedInputs, derivedRegisters };
  }
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/factory.ts
var SUB_MS3 = 10;
var COUNTS_FULL3 = 4e3;
var MILLI = 100;
var WELD_CLAMP_MS = 600;
var WELD_SEAM_MS = { f: 3e3, b: 2e3 };
var WELD_RELEASE_MS = 500;
var PAINT_BLAST_MS = 1200;
var PAINT_SPRAY_MS = 2400;
var PAINT_CURE_MS = 6e3;
var ASSY_ENGINE_MS = 2200;
var ASSY_CAB_MS = 1800;
var ASSY_BOOM_MS = 2400;
var TEST_PUMP_MS = 1200;
var TEST_CYCLE_MS = 2600;
var DISPATCH_MS = 1400;
var WP_CAP = 3;
var PA_CAP = 3;
var AT_CAP = 2;
var YARD_CAP = 6;
var STARVE_MS = 14e3;
var TEMP_LAG = 220;
var FILM_RATE = 1e3;
var CURE_MIN = 1800;
var CURE_MAX = 2600;
var FILM_MIN = 2e3;
var FILM_MAX = 3200;
var num4 = (v2, fallback = 0) => typeof v2 === "number" ? v2 : fallback;
var str = (v2, fallback = "") => typeof v2 === "string" ? v2 : fallback;
var bool = (v2) => v2 === true;
var clamp4 = (v2, lo, hi) => v2 < lo ? lo : v2 > hi ? hi : v2;
var factory = {
  id: "factory",
  init: () => ({
    // Plant
    running: false,
    fault: false,
    jam: false,
    blocked: false,
    starved: false,
    // Weld: what is in the fixture, how far along, and what it is waiting on.
    weldPart: "",
    weldClamp: 0,
    weldSeam: 0,
    weldRelease: 0,
    // Buffers travel as strings so the *order* and the mix are both visible —
    // 'ffb' is three parts waiting, two of them frames, and the 3D view draws
    // exactly that.
    bufWp: "",
    // Paint
    paintPart: "",
    paintStage: "idle",
    paintBlast: 0,
    paintSpray: 0,
    paintCure: 0,
    // Continuous, carried in milli-counts.
    boothTempM: 0,
    filmM: 0,
    paintDefect: false,
    scrapped: 0,
    bufPaFrames: 0,
    bufPaBooms: 0,
    // Assembly
    assyHasFrame: false,
    assyHasBoom: false,
    assyEngine: 0,
    assyCab: 0,
    assyBoom: 0,
    assyStarveMs: 0,
    bufAt: 0,
    // Test and dispatch
    testPart: false,
    testPump: 0,
    testCycle: 0,
    testDispatch: 0,
    shipped: 0,
    yard: 0,
    // Carried sub-step remainder, so integration never depends on dt.
    remainderMs: 0
  }),
  step: (ctx) => {
    const m = { ...ctx.machine };
    const y = (address) => ctx.outputs[address] === true;
    const reg = (address) => clamp4(num4(ctx.registers[address]), 0, COUNTS_FULL3);
    const faulted = bool(m.jam) || bool(m.blocked) || bool(m.starved);
    let steps = 0;
    if (!faulted) {
      const total = num4(m.remainderMs) + ctx.dtMs;
      steps = Math.floor(total / SUB_MS3);
      m.remainderMs = total - steps * SUB_MS3;
    }
    const fault = (key2, reason) => {
      if (bool(m[key2])) return;
      m[key2] = true;
      m.jamReason = reason;
    };
    for (let i = 0; i < steps; i++) {
      if (bool(m.jam) || bool(m.blocked) || bool(m.starved)) break;
      stepWeld(m, y, fault);
      stepPaint(m, y, reg, fault);
      stepAssembly(m, y, fault);
      stepTest(m, y, fault);
    }
    m.running = y("Y0");
    m.fault = y("Y1");
    return {
      machine: m,
      derivedInputs: sensors(m),
      derivedRegisters: {
        D0: Math.round(num4(m.boothTempM) / MILLI),
        D1: Math.round(num4(m.filmM) / MILLI)
      }
    };
  }
};
function stepWeld(m, y, fault) {
  const clamped = num4(m.weldClamp) >= 1;
  const part = str(m.weldPart);
  if (y("Y2")) {
    if (part === "") m.weldPart = y("Y6") ? "b" : "f";
    m.weldClamp = Math.min(1, num4(m.weldClamp) + SUB_MS3 / WELD_CLAMP_MS);
  } else if (num4(m.weldSeam) > 0 && num4(m.weldSeam) < 1) {
    fault("jam", "the fixture was released with a seam half welded");
    return;
  } else {
    m.weldClamp = Math.max(0, num4(m.weldClamp) - SUB_MS3 / WELD_CLAMP_MS);
    if (num4(m.weldClamp) <= 0 && num4(m.weldSeam) <= 0) m.weldPart = "";
  }
  if (y("Y3")) {
    if (!clamped || m.weldPart === "") {
      fault("jam", "the torch struck with nothing clamped in the fixture");
      return;
    }
    const seamMs = WELD_SEAM_MS[m.weldPart];
    m.weldSeam = Math.min(1, num4(m.weldSeam) + SUB_MS3 / seamMs);
  }
  if (y("Y5") && num4(m.weldSeam) >= 1) {
    m.weldRelease = Math.min(1, num4(m.weldRelease) + SUB_MS3 / WELD_RELEASE_MS);
    if (num4(m.weldRelease) >= 1) {
      const queue2 = str(m.bufWp);
      if (queue2.length >= WP_CAP) {
        fault("blocked", "a welded part was released into a full weld buffer");
        return;
      }
      m.bufWp = queue2 + m.weldPart;
      m.weldPart = "";
      m.weldSeam = 0;
      m.weldRelease = 0;
      m.weldClamp = 0;
    }
  } else if (!y("Y5")) {
    m.weldRelease = 0;
  }
}
function stepPaint(m, y, reg, fault) {
  const heater = reg("D2") * MILLI;
  m.boothTempM = num4(m.boothTempM) + Math.trunc((heater - num4(m.boothTempM)) / TEMP_LAG);
  const stage = str(m.paintStage, "idle");
  const tempCounts = Math.round(num4(m.boothTempM) / MILLI);
  if (stage === "idle") {
    if (y("Y7")) {
      const queue2 = str(m.bufWp);
      if (queue2.length > 0) {
        m.paintPart = queue2[0];
        m.bufWp = queue2.slice(1);
        m.paintStage = "blast";
        m.paintBlast = 0;
        m.paintSpray = 0;
        m.filmM = 0;
        m.paintDefect = false;
      }
    }
    return;
  }
  if (stage === "blast") {
    m.paintBlast = Math.min(1, num4(m.paintBlast) + SUB_MS3 / PAINT_BLAST_MS);
    if (num4(m.paintBlast) >= 1) m.paintStage = "spray";
    return;
  }
  if (stage === "spray") {
    if (y("Y8")) {
      const flow = reg("D3");
      const inBand = tempCounts >= CURE_MIN && tempCounts <= CURE_MAX;
      if (inBand) {
        m.filmM = Math.min(
          COUNTS_FULL3 * MILLI,
          num4(m.filmM) + Math.trunc(FILM_RATE * flow / COUNTS_FULL3)
        );
      }
    }
    m.paintSpray = Math.min(1, num4(m.paintSpray) + SUB_MS3 / PAINT_SPRAY_MS);
    if (y("Y9")) {
      m.paintStage = "cure";
      m.paintCure = 0;
    }
    return;
  }
  if (stage === "cure") {
    m.paintCure = Math.min(1, num4(m.paintCure) + SUB_MS3 / PAINT_CURE_MS);
    if (tempCounts < CURE_MIN || tempCounts > CURE_MAX) m.paintDefect = true;
    if (num4(m.paintCure) < 1) return;
    const film = Math.round(num4(m.filmM) / MILLI);
    const bad = bool(m.paintDefect) || film < FILM_MIN || film > FILM_MAX;
    const part = str(m.paintPart);
    if (bad) {
      m.scrapped = num4(m.scrapped) + 1;
    } else {
      const frames = num4(m.bufPaFrames);
      const booms = num4(m.bufPaBooms);
      if ((part === "f" ? frames : booms) >= PA_CAP) {
        fault("blocked", "a cured part left the oven into a full paint buffer");
        return;
      }
      if (part === "f") m.bufPaFrames = frames + 1;
      else m.bufPaBooms = booms + 1;
    }
    m.paintPart = "";
    m.paintStage = "idle";
    m.paintCure = 0;
    m.filmM = 0;
    m.paintDefect = false;
  }
}
function stepAssembly(m, y, fault) {
  const hasFrame = bool(m.assyHasFrame);
  const hasBoom = bool(m.assyHasBoom);
  if (y("Y10") && !hasFrame && num4(m.bufPaFrames) > 0) {
    m.bufPaFrames = num4(m.bufPaFrames) - 1;
    m.assyHasFrame = true;
  }
  if (y("Y11") && !hasBoom && num4(m.bufPaBooms) > 0) {
    m.bufPaBooms = num4(m.bufPaBooms) - 1;
    m.assyHasBoom = true;
  }
  if (y("Y12")) {
    if (!bool(m.assyHasFrame)) {
      fault("jam", "the engine was lowered with no frame in the jig");
      return;
    }
    m.assyEngine = Math.min(1, num4(m.assyEngine) + SUB_MS3 / ASSY_ENGINE_MS);
  }
  if (y("Y13")) {
    if (num4(m.assyEngine) < 1) {
      fault("jam", "the cab was fitted before the engine was in");
      return;
    }
    m.assyCab = Math.min(1, num4(m.assyCab) + SUB_MS3 / ASSY_CAB_MS);
  }
  if (y("Y14")) {
    if (!bool(m.assyHasBoom) || num4(m.assyCab) < 1) {
      fault("jam", "the boom was pinned before the machine was ready for it");
      return;
    }
    m.assyBoom = Math.min(1, num4(m.assyBoom) + SUB_MS3 / ASSY_BOOM_MS);
  }
  const complete = num4(m.assyEngine) >= 1 && num4(m.assyCab) >= 1 && num4(m.assyBoom) >= 1;
  if (y("Y15") && complete) {
    if (num4(m.bufAt) >= AT_CAP) {
      fault("blocked", "a finished machine was released into a full test queue");
      return;
    }
    m.bufAt = num4(m.bufAt) + 1;
    m.assyHasFrame = false;
    m.assyHasBoom = false;
    m.assyEngine = 0;
    m.assyCab = 0;
    m.assyBoom = 0;
  }
  const halfBuilt = bool(m.assyHasFrame) && !bool(m.assyHasBoom) && num4(m.bufPaBooms) === 0 || bool(m.assyHasBoom) && !bool(m.assyHasFrame) && num4(m.bufPaFrames) === 0;
  if (halfBuilt) {
    m.assyStarveMs = num4(m.assyStarveMs) + SUB_MS3;
    if (num4(m.assyStarveMs) >= STARVE_MS) {
      fault(
        "starved",
        "final assembly waited too long for a part it never got \u2014 the line built the wrong mix"
      );
    }
  } else {
    m.assyStarveMs = 0;
  }
}
function stepTest(m, y, fault) {
  if (!bool(m.testPart)) {
    if (num4(m.bufAt) > 0) {
      m.bufAt = num4(m.bufAt) - 1;
      m.testPart = true;
      m.testPump = 0;
      m.testCycle = 0;
      m.testDispatch = 0;
    }
    return;
  }
  if (y("Y16")) m.testPump = Math.min(1, num4(m.testPump) + SUB_MS3 / TEST_PUMP_MS);
  if (y("Y17")) {
    if (num4(m.testPump) < 1) {
      fault("jam", "the function test ran before the hydraulics were up to pressure");
      return;
    }
    m.testCycle = Math.min(1, num4(m.testCycle) + SUB_MS3 / TEST_CYCLE_MS);
  }
  if (y("Y18") && num4(m.testCycle) >= 1) {
    if (num4(m.yard) >= YARD_CAP) {
      fault("blocked", "a machine was dispatched into a full yard");
      return;
    }
    m.testDispatch = Math.min(1, num4(m.testDispatch) + SUB_MS3 / DISPATCH_MS);
    if (num4(m.testDispatch) >= 1) {
      m.yard = num4(m.yard) + 1;
      m.shipped = num4(m.shipped) + 1;
      m.testPart = false;
      m.testPump = 0;
      m.testCycle = 0;
      m.testDispatch = 0;
    }
  }
}
function sensors(m) {
  return {
    // Weld
    X4: true,
    // frame blanks are always available at the shop door
    X5: true,
    // and so are booms
    X6: num4(m.weldClamp) >= 1,
    X7: num4(m.weldRelease) <= 0,
    X8: str(m.bufWp).length >= WP_CAP,
    // Paint
    X9: str(m.paintStage, "idle") !== "idle",
    X10: str(m.paintStage) === "cure",
    X11: num4(m.bufPaFrames) >= PA_CAP || num4(m.bufPaBooms) >= PA_CAP,
    // Assembly
    X12: num4(m.bufPaFrames) > 0,
    X13: num4(m.bufPaBooms) > 0,
    X14: num4(m.assyEngine) >= 1 && num4(m.assyCab) >= 1 && num4(m.assyBoom) >= 1,
    X15: num4(m.bufAt) < AT_CAP,
    // Test
    X16: bool(m.testPart),
    X17: num4(m.yard) < YARD_CAP,
    X18: num4(m.testCycle) >= 1
  };
}
var FACTORY_SECTIONS = {
  supervisor: "SUP",
  weld: "WELD",
  paint: "PAINT",
  assembly: "ASSY",
  test: "TEST"
};
var FACTORY_LIMITS = {
  WP_CAP,
  PA_CAP,
  AT_CAP,
  YARD_CAP,
  CURE_MIN,
  CURE_MAX,
  FILM_MIN,
  FILM_MAX,
  PAINT_CURE_MS
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/factoryLine.ts
var SUB_MS4 = 10;
var COUNTS_FULL4 = 4e3;
var MILLI2 = 100;
var WELD_CLAMP_MS2 = 400;
var WELD_PASS_MS = { f: [1100, 1100], b: [1200] };
var WELD_ROTATE_MS = 450;
var WELD_RELEASE_MS2 = 300;
var TIP_LIFE = 8;
var TIP_CHANGE_MS = 3e3;
var STORE_LANES = 4;
var LANE_DEPTH = 2;
var STORE_LOAD_MS = 700;
var STORE_PICK_MS = 700;
var PORTAL_TRAVEL_MS = 550;
var PORTAL_LIFT_MS = 220;
var PORTAL_GRIP_MS = 150;
var PAINT_BLAST_MS2 = 1200;
var TEMP_LAG2 = 220;
var FILM_RATE2 = 1e3;
var CURE_MIN2 = 1800;
var CURE_MAX2 = 2600;
var FILM_WINDOW = { f: { min: 2e3, max: 3200 }, b: { min: 1400, max: 2600 } };
var PURGE_MS = 1200;
var OVEN_RACKS = 2;
var CURE_BASE_MS = 3e3;
var cureMsFor = (filmCounts) => CURE_BASE_MS + Math.trunc(filmCounts * 5 / 4);
var ORDER_COLORS = [1, 1, 2, 3, 3, 2, 4, 4, 1, 2, 2, 3];
var COLORS = 4;
var ASSY_ENGINE_MS2 = 2200;
var ASSY_CAB_MS2 = 1800;
var ASSY_PREP_MS = 1600;
var ASSY_BOOM_MS2 = 2400;
var TEST_PUMP_MS2 = 1600;
var TEST_CYCLE_MS2 = 3600;
var DISPATCH_MS2 = 1800;
var TRUCK_ARRIVE_MS = 1e4;
var TRUCK_LOAD_MS = 1e3;
var TRUCK_CAP = 6;
var TRUCK_DWELL_MS = 15e3;
var TRUCK_CLEAR_MS = 5e3;
var TRUCK_GAP_MS = 1e4;
var TRUCK_PART_LOAD = 4;
var PA_CAP2 = 3;
var AT_CAP2 = 2;
var YARD_CAP2 = 6;
var STARVE_MS2 = 16e3;
var ZONE_TRANSFER_MS = 500;
var SORT_DIVERT_MS = 400;
var SPINE_ZONES = [
  // Weld outfeed, east to the rack store. Bare steel, no color yet.
  { key: "z1", eye: "X32", drive: "Y28", cap: 1, next: "z2" },
  { key: "z2", eye: "X33", drive: "Y29", cap: 1, next: "storeIn" },
  { key: "storeIn", eye: "X34", drive: "Y30", cap: 1, next: null },
  // Oven discharge, south down the east wall to the sort. Painted.
  { key: "z4", eye: "X35", drive: "Y31", cap: 1, next: "z5" },
  { key: "z5", eye: "X36", drive: "Y32", cap: 1, next: "z6" },
  { key: "z6", eye: "X37", drive: "Y33", cap: 1, next: "z7" },
  { key: "z7", eye: "X38", drive: "Y34", cap: 1, next: null },
  // The two painted lanes, west into the jig.
  { key: "laneF", eye: "X39", drive: "Y35", cap: PA_CAP2, next: null },
  { key: "laneB", eye: "X40", drive: "Y36", cap: PA_CAP2, next: null },
  // Assembly out, through test, on to the dock.
  { key: "z10", eye: "X41", drive: "Y37", cap: 1, next: "z11" },
  { key: "z11", eye: "X42", drive: "Y38", cap: 1, next: null },
  { key: "z12", eye: "X43", drive: "Y39", cap: 1, next: null }
];
var PAINTED_ZONES = /* @__PURE__ */ new Set(["z4", "z5", "z6", "z7"]);
function zoneCount(m, key2) {
  const s = str2(m[key2]);
  return PAINTED_ZONES.has(key2) ? s.length / 2 : s.length;
}
function zoneHasRoom(m, key2, cap) {
  return zoneCount(m, key2) < cap;
}
var num5 = (v2, fallback = 0) => typeof v2 === "number" ? v2 : fallback;
var str2 = (v2, fallback = "") => typeof v2 === "string" ? v2 : fallback;
var bool2 = (v2) => v2 === true;
var clamp5 = (v2, lo, hi) => v2 < lo ? lo : v2 > hi ? hi : v2;
var passesFor = (part) => WELD_PASS_MS[part === "b" ? "b" : "f"];
var factoryLine = {
  id: "factory-line",
  init: () => {
    const m = {
      // Plant
      running: false,
      fault: false,
      jam: false,
      blocked: false,
      starved: false,
      // Weld. `weldPass` is how many passes are finished; `weldSeam` is how far
      // through the current one.
      weldPart: "",
      weldClamp: 0,
      weldPass: 0,
      weldSeam: 0,
      weldRotate: 0,
      weldRelease: 0,
      tipPasses: 0,
      tipChange: 0,
      tipChanges: 0,
      welded: 0,
      // Store. The infeed and outfeed each hold at most one part; the lanes hold
      // their contents as a string of part codes, front of the lane first, so
      // the 3D view can draw the rack and the mix is visible at a glance.
      storeIn: "",
      storeOut: "",
      storeLoad: 0,
      storePick: 0,
      // Portal robot. `portalAt` is 0 at the store, 1 at the booth.
      portalAt: 0,
      portalLift: 0,
      portalGrip: 0,
      portalPart: "",
      // Paint
      boothPart: "",
      boothStage: "idle",
      boothBlast: 0,
      boothTempM: 0,
      filmM: 0,
      gunColor: 1,
      purge: 0,
      purges: 0,
      sprayed: 0,
      painted: 0,
      scrapped: 0,
      // The spine. Each zone holds what stands on it, front of the zone first;
      // `zp_<key>` is how far through the transfer *into* that zone we are.
      // Upstream of paint a token is a bare part code, downstream it is a type
      // and a color ('f3'), and a machine is just 'm'.
      z1: "",
      z2: "",
      z4: "",
      z5: "",
      z6: "",
      z7: "",
      z10: "",
      z11: "",
      z12: "",
      sortDivert: 0,
      // Painted lanes, as strings of color digits ('112' is three parts). Z8 and
      // Z9 of the spine, under the names the stations already knew them by.
      laneF: "",
      laneB: "",
      // Assembly
      assyFrame: 0,
      // color, 0 = no frame in the jig
      assyBoom: 0,
      assyEngine: 0,
      assyCab: 0,
      assyPrep: 0,
      assyPin: 0,
      assyStarveMs: 0,
      bufAt: 0,
      // Test and dispatch
      testPart: false,
      testPump: 0,
      testCycle: 0,
      testDispatch: 0,
      shipped: 0,
      yard: 0,
      truckState: "away",
      // Ready for the first call: the shift has not started, so the haulier has
      // not just left.
      truckT: TRUCK_GAP_MS,
      truckDwell: 0,
      truckLoad: 0,
      trucksSent: 0,
      partLoads: 0,
      remainderMs: 0
    };
    for (const z of SPINE_ZONES) m[`zp_${z.key}`] = 0;
    for (let i = 0; i < STORE_LANES; i++) m[`lane${i}`] = "";
    for (let i = 0; i < OVEN_RACKS; i++) {
      m[`ovenPart${i}`] = "";
      m[`ovenColor${i}`] = 0;
      m[`ovenCure${i}`] = 0;
      m[`ovenMs${i}`] = 0;
      m[`ovenBad${i}`] = false;
    }
    return m;
  },
  step: (ctx) => {
    const m = { ...ctx.machine };
    const y = (address) => ctx.outputs[address] === true;
    const reg = (address) => clamp5(num5(ctx.registers[address]), 0, COUNTS_FULL4);
    const faulted = bool2(m.jam) || bool2(m.blocked) || bool2(m.starved);
    let steps = 0;
    if (!faulted) {
      const total = num5(m.remainderMs) + ctx.dtMs;
      steps = Math.floor(total / SUB_MS4);
      m.remainderMs = total - steps * SUB_MS4;
    }
    const fault = (key2, reason) => {
      if (bool2(m[key2])) return;
      m[key2] = true;
      m.jamReason = reason;
    };
    const c = { m, y, reg, fault };
    for (let i = 0; i < steps; i++) {
      if (bool2(m.jam) || bool2(m.blocked) || bool2(m.starved)) break;
      stepSpine(c);
      stepWeld2(c);
      stepStore(c);
      stepPortal(c);
      stepBooth(c);
      stepOven(c);
      stepAssembly2(c);
      stepTest2(c);
      stepDock(c);
    }
    m.running = y("Y0");
    m.fault = y("Y1");
    m.bufAt = zoneCount(m, "z10") + zoneCount(m, "z11");
    return { machine: m, derivedInputs: sensors2(m), derivedRegisters: registers(m) };
  }
};
function stepWeld2({ m, y, fault }) {
  if (y("Y7")) {
    if (str2(m.weldPart) !== "" || num5(m.weldClamp) > 0) {
      fault("jam", "the contact tip was changed with a part still in the fixture");
      return;
    }
    m.tipChange = Math.min(1, num5(m.tipChange) + SUB_MS4 / TIP_CHANGE_MS);
    if (num5(m.tipChange) >= 1) {
      m.tipPasses = 0;
      m.tipChange = 0;
      m.tipChanges = num5(m.tipChanges) + 1;
    }
    return;
  }
  m.tipChange = 0;
  const clamped = num5(m.weldClamp) >= 1;
  const part = str2(m.weldPart);
  const passes = passesFor(part);
  const done = num5(m.weldPass) >= passes.length;
  if (y("Y2")) {
    if (part === "") m.weldPart = y("Y6") ? "b" : "f";
    m.weldClamp = Math.min(1, num5(m.weldClamp) + SUB_MS4 / WELD_CLAMP_MS2);
  } else if (num5(m.weldPass) > 0 && !done) {
    fault("jam", "the fixture was released with the weldment only part way through its passes");
    return;
  } else if (num5(m.weldSeam) > 0) {
    fault("jam", "the fixture was released with a seam half welded");
    return;
  } else {
    m.weldClamp = Math.max(0, num5(m.weldClamp) - SUB_MS4 / WELD_CLAMP_MS2);
    if (num5(m.weldClamp) <= 0 && num5(m.weldPass) <= 0) m.weldPart = "";
  }
  const rotating = y("Y4");
  const before = num5(m.weldRotate);
  m.weldRotate = rotating ? Math.min(1, before + SUB_MS4 / WELD_ROTATE_MS) : Math.max(0, before - SUB_MS4 / WELD_ROTATE_MS);
  const settled = num5(m.weldRotate) <= 0 || num5(m.weldRotate) >= 1;
  if (y("Y3")) {
    if (!clamped || m.weldPart === "") {
      fault("jam", "the torch struck with nothing clamped in the fixture");
      return;
    }
    if (!settled) {
      fault("jam", "the torch struck while the positioner was still rolling the weldment over");
      return;
    }
    if (num5(m.weldPass) <= 0 && num5(m.weldSeam) <= 0 && num5(m.tipPasses) >= TIP_LIFE) {
      fault("jam", "the torch struck a new pass on a worn contact tip and burned back into the diffuser");
      return;
    }
    const onThisSide = !done && num5(m.weldPass) === 1 === num5(m.weldRotate) >= 1;
    if (onThisSide) {
      m.weldSeam = Math.min(1, num5(m.weldSeam) + SUB_MS4 / passes[num5(m.weldPass)]);
      if (num5(m.weldSeam) >= 1) {
        m.weldPass = num5(m.weldPass) + 1;
        m.weldSeam = 0;
        m.tipPasses = num5(m.tipPasses) + 1;
      }
    }
  }
  if (y("Y5") && done) {
    m.weldRelease = Math.min(1, num5(m.weldRelease) + SUB_MS4 / WELD_RELEASE_MS2);
    if (num5(m.weldRelease) >= 1) {
      if (!zoneAccepting(m, y, "z1")) {
        m.weldRelease = 1;
        return;
      }
      m.z1 = m.weldPart;
      m.welded = num5(m.welded) + 1;
      m.weldPart = "";
      m.weldPass = 0;
      m.weldRelease = 0;
      m.weldClamp = 0;
    }
  } else if (!y("Y5")) {
    m.weldRelease = 0;
  }
}
function stepStore({ m, y, reg, fault }) {
  const loadLane = Math.round(reg("D13"));
  const pickLane = Math.round(reg("D14"));
  if (y("Y8")) {
    if (loadLane < 1 || loadLane > STORE_LANES) {
      fault("jam", `the loader was told to stack into lane ${loadLane}, and the rack has ${STORE_LANES}`);
      return;
    }
    if (str2(m.storeIn) === "" || !zoneReleasing(y, "storeIn")) {
      m.storeLoad = 0;
      return;
    }
    const key2 = `lane${loadLane - 1}`;
    m.storeLoad = Math.min(1, num5(m.storeLoad) + SUB_MS4 / STORE_LOAD_MS);
    if (num5(m.storeLoad) >= 1) {
      if (str2(m[key2]).length >= LANE_DEPTH) {
        fault("blocked", `a part was stacked into lane ${loadLane}, which was already full`);
        return;
      }
      m[key2] = str2(m[key2]) + str2(m.storeIn);
      m.storeIn = "";
      m.storeLoad = 0;
    }
  } else {
    m.storeLoad = 0;
  }
  if (y("Y9")) {
    if (pickLane < 1 || pickLane > STORE_LANES) {
      fault("jam", `the picker was told to draw from lane ${pickLane}, and the rack has ${STORE_LANES}`);
      return;
    }
    if (str2(m.storeOut) !== "") {
      m.storePick = 0;
      return;
    }
    const key2 = `lane${pickLane - 1}`;
    const lane = str2(m[key2]);
    if (lane.length === 0) {
      m.storePick = 0;
      return;
    }
    m.storePick = Math.min(1, num5(m.storePick) + SUB_MS4 / STORE_PICK_MS);
    if (num5(m.storePick) >= 1) {
      m.storeOut = lane[0];
      m[key2] = lane.slice(1);
      m.storePick = 0;
    }
  } else {
    m.storePick = 0;
  }
}
function stepPortal({ m, y, fault }) {
  const lift2 = num5(m.portalLift);
  const at = num5(m.portalAt);
  const fwd = y("Y10");
  const rev = y("Y11");
  if (fwd || rev) {
    if (lift2 > 0) {
      fault("jam", "the portal set off along the rail with its head still down in the aisle");
      return;
    }
    if (fwd && rev) {
      fault("jam", "the portal was commanded both ways along the rail at once");
      return;
    }
    m.portalAt = fwd ? Math.min(1, at + SUB_MS4 / PORTAL_TRAVEL_MS) : Math.max(0, at - SUB_MS4 / PORTAL_TRAVEL_MS);
  }
  const atStation = num5(m.portalAt) <= 0 || num5(m.portalAt) >= 1;
  if (y("Y12")) {
    if (!atStation) {
      fault("jam", "the portal lowered its head half way along the rail");
      return;
    }
    m.portalLift = Math.min(1, lift2 + SUB_MS4 / PORTAL_LIFT_MS);
  } else {
    m.portalLift = Math.max(0, lift2 - SUB_MS4 / PORTAL_LIFT_MS);
  }
  const down = num5(m.portalLift) >= 1;
  const suck = y("Y13");
  m.portalGrip = suck ? Math.min(1, num5(m.portalGrip) + SUB_MS4 / PORTAL_GRIP_MS) : Math.max(0, num5(m.portalGrip) - SUB_MS4 / PORTAL_GRIP_MS);
  const held = str2(m.portalPart) !== "";
  const atStore = num5(m.portalAt) <= 0;
  const atBooth = num5(m.portalAt) >= 1;
  if (!held && down && num5(m.portalGrip) >= 1) {
    if (atStore && str2(m.storeOut) !== "") {
      m.portalPart = m.storeOut;
      m.storeOut = "";
    }
  }
  if (held && !suck && num5(m.portalGrip) <= 0) {
    if (!down) {
      fault("jam", "the portal dropped its part from the top of the stroke");
      return;
    }
    if (atBooth) {
      if (str2(m.boothPart) !== "" || str2(m.boothStage, "idle") !== "idle") {
        fault("jam", "the portal set a part down on a booth skid that was still loaded");
        return;
      }
      m.boothPart = m.portalPart;
      m.boothStage = "blast";
      m.boothBlast = 0;
      m.filmM = 0;
    } else if (atStore) {
      if (str2(m.storeOut) !== "") {
        fault("jam", "the portal set a part back down on an outfeed that was already occupied");
        return;
      }
      m.storeOut = m.portalPart;
    }
    m.portalPart = "";
  }
}
function stepBooth({ m, y, reg, fault }) {
  const heater = reg("D2") * MILLI2;
  m.boothTempM = num5(m.boothTempM) + Math.trunc((heater - num5(m.boothTempM)) / TEMP_LAG2);
  const tempCounts = Math.round(num5(m.boothTempM) / MILLI2);
  const wanted2 = clamp5(Math.round(reg("D15")), 0, COLORS);
  if (y("Y16")) {
    if (y("Y14")) {
      fault("jam", "the gun was purged while it was still spraying, all over the part");
      return;
    }
    if (wanted2 < 1) {
      fault("jam", "the gun was purged with no drum selected to flush through to");
      return;
    }
    m.purge = Math.min(1, num5(m.purge) + SUB_MS4 / PURGE_MS);
    if (num5(m.purge) >= 1) {
      m.gunColor = wanted2;
      m.purge = 0;
      m.purges = num5(m.purges) + 1;
    }
  } else {
    m.purge = 0;
  }
  const stage = str2(m.boothStage, "idle");
  if (stage === "idle") return;
  if (stage === "blast") {
    m.boothBlast = Math.min(1, num5(m.boothBlast) + SUB_MS4 / PAINT_BLAST_MS2);
    if (num5(m.boothBlast) >= 1) m.boothStage = "spray";
    return;
  }
  if (y("Y14")) {
    const flow = reg("D3");
    if (tempCounts >= CURE_MIN2 && tempCounts <= CURE_MAX2) {
      m.filmM = Math.min(
        COUNTS_FULL4 * MILLI2,
        num5(m.filmM) + Math.trunc(FILM_RATE2 * flow / COUNTS_FULL4)
      );
    }
    if (wanted2 !== 0 && wanted2 !== num5(m.gunColor, 1)) m.boothBlend = true;
  }
  if (!y("Y15")) return;
  const rack = freeRack(m);
  if (rack < 0) return;
  const part = str2(m.boothPart);
  const film = Math.round(num5(m.filmM) / MILLI2);
  const want = FILM_WINDOW[part === "b" ? "b" : "f"];
  const due = ORDER_COLORS[Math.floor(num5(m.sprayed) / 2) % ORDER_COLORS.length];
  m.sprayed = num5(m.sprayed) + 1;
  m[`ovenPart${rack}`] = part;
  m[`ovenColor${rack}`] = due;
  m[`ovenCure${rack}`] = 0;
  m[`ovenMs${rack}`] = cureMsFor(film);
  m[`ovenBad${rack}`] = bool2(m.boothBlend) || film < want.min || film > want.max || num5(m.gunColor, 1) !== due;
  m.boothPart = "";
  m.boothStage = "idle";
  m.boothBlast = 0;
  m.filmM = 0;
  m.boothBlend = false;
}
function freeRack(m) {
  for (let i = 0; i < OVEN_RACKS; i++) {
    if (str2(m[`ovenPart${i}`]) === "") return i;
  }
  return -1;
}
function stepOven({ m, y }) {
  const tempCounts = Math.round(num5(m.boothTempM) / MILLI2);
  for (let i = 0; i < OVEN_RACKS; i++) {
    const part = str2(m[`ovenPart${i}`]);
    if (part === "") continue;
    if (num5(m[`ovenCure${i}`]) < 1) {
      const bakeMs = num5(m[`ovenMs${i}`], CURE_BASE_MS);
      m[`ovenCure${i}`] = Math.min(1, num5(m[`ovenCure${i}`]) + SUB_MS4 / bakeMs);
      if (tempCounts < CURE_MIN2 || tempCounts > CURE_MAX2) m[`ovenBad${i}`] = true;
      if (num5(m[`ovenCure${i}`]) < 1) continue;
    }
    if (bool2(m[`ovenBad${i}`])) {
      m.scrapped = num5(m.scrapped) + 1;
      m.painted = num5(m.painted) + 1;
    } else {
      if (!zoneAccepting(m, y, "z4")) continue;
      m.z4 = `${part}${num5(m[`ovenColor${i}`], 1)}`;
      m.painted = num5(m.painted) + 1;
    }
    m[`ovenPart${i}`] = "";
    m[`ovenColor${i}`] = 0;
    m[`ovenCure${i}`] = 0;
    m[`ovenMs${i}`] = 0;
    m[`ovenBad${i}`] = false;
  }
}
function stepSpine(c) {
  const { m, y } = c;
  for (let i = SPINE_ZONES.length - 1; i >= 0; i--) {
    const z = SPINE_ZONES[i];
    const from = SPINE_ZONES.find((u) => u.next === z.key);
    if (!from) continue;
    transferInto(m, y, from, z);
  }
  stepSort(c);
}
function transferInto(m, y, from, to) {
  const progressKey = `zp_${to.key}`;
  const held = str2(m[from.key]);
  const running = y(to.drive);
  if (!running || held === "" || !zoneHasRoom(m, to.key, to.cap)) {
    if (!running) m[progressKey] = 0;
    return;
  }
  m[progressKey] = Math.min(1, num5(m[progressKey]) + SUB_MS4 / ZONE_TRANSFER_MS);
  if (num5(m[progressKey]) < 1) return;
  m[progressKey] = 0;
  const width = PAINTED_ZONES.has(from.key) ? 2 : 1;
  m[from.key] = held.slice(width);
  m[to.key] = str2(m[to.key]) + held.slice(0, width);
}
function zoneAccepting(m, y, key2) {
  const z = SPINE_ZONES.find((d) => d.key === key2);
  if (!z) return false;
  return y(z.drive) && zoneHasRoom(m, z.key, z.cap);
}
function zoneReleasing(y, key2) {
  const z = SPINE_ZONES.find((d) => d.key === key2);
  return z ? !y(z.drive) : false;
}
function stepSort({ m, y, fault }) {
  const held = str2(m.z7);
  const toFrame = y("Y40");
  const toBoom = y("Y41");
  if (held === "" || !toFrame && !toBoom) {
    m.sortDivert = 0;
    return;
  }
  if (toFrame && toBoom) {
    fault("jam", "both diverters were called at the sort, and the part went between the lanes");
    return;
  }
  const isBoom = held[0] === "b";
  const lane = toBoom ? "laneB" : "laneF";
  if (isBoom !== toBoom) {
    fault(
      "jam",
      `a ${isBoom ? "boom" : "frame"} was diverted into the ${toBoom ? "boom" : "frame"} lane at the sort`
    );
    return;
  }
  if (!zoneAccepting(m, y, lane)) {
    m.sortDivert = 0;
    return;
  }
  m.sortDivert = Math.min(1, num5(m.sortDivert) + SUB_MS4 / SORT_DIVERT_MS);
  if (num5(m.sortDivert) >= 1) {
    m[lane] = str2(m[lane]) + held[1];
    m.z7 = held.slice(2);
    m.sortDivert = 0;
  }
}
function stepAssembly2({ m, y, fault }) {
  if (y("Y17") && num5(m.assyFrame) === 0 && str2(m.laneF).length > 0 && zoneReleasing(y, "laneF")) {
    m.assyFrame = Number(str2(m.laneF)[0]);
    m.laneF = str2(m.laneF).slice(1);
  }
  if (y("Y18") && num5(m.assyBoom) === 0 && str2(m.laneB).length > 0 && zoneReleasing(y, "laneB")) {
    m.assyBoom = Number(str2(m.laneB)[0]);
    m.laneB = str2(m.laneB).slice(1);
  }
  const hasFrame = num5(m.assyFrame) > 0;
  const hasBoom = num5(m.assyBoom) > 0;
  if (y("Y19")) {
    if (!hasFrame) {
      fault("jam", "the engine was lowered with no frame in the jig");
      return;
    }
    m.assyEngine = Math.min(1, num5(m.assyEngine) + SUB_MS4 / ASSY_ENGINE_MS2);
  }
  if (y("Y20")) {
    if (num5(m.assyEngine) < 1) {
      fault("jam", "the cab was fitted before the engine was in");
      return;
    }
    m.assyCab = Math.min(1, num5(m.assyCab) + SUB_MS4 / ASSY_CAB_MS2);
  }
  if (y("Y21")) {
    if (!hasBoom) {
      fault("jam", "the make-up bench was run with no boom on it");
      return;
    }
    m.assyPrep = Math.min(1, num5(m.assyPrep) + SUB_MS4 / ASSY_PREP_MS);
  }
  if (y("Y22")) {
    if (!hasBoom || num5(m.assyCab) < 1) {
      fault("jam", "the boom was pinned before the machine was ready for it");
      return;
    }
    if (num5(m.assyPrep) < 1) {
      fault("jam", "a boom with no cylinders or hoses on it was pinned to the machine");
      return;
    }
    if (num5(m.assyFrame) !== num5(m.assyBoom)) {
      fault(
        "jam",
        `a boom in color ${num5(m.assyBoom)} was pinned to a machine in color ${num5(m.assyFrame)} \u2014 the two lanes have drifted a machine apart`
      );
      return;
    }
    m.assyPin = Math.min(1, num5(m.assyPin) + SUB_MS4 / ASSY_BOOM_MS2);
  }
  const complete = num5(m.assyEngine) >= 1 && num5(m.assyCab) >= 1 && num5(m.assyPin) >= 1;
  if (y("Y23") && complete) {
    if (!zoneAccepting(m, y, "z10")) return;
    m.z10 = "m";
    m.assyFrame = 0;
    m.assyBoom = 0;
    m.assyEngine = 0;
    m.assyCab = 0;
    m.assyPrep = 0;
    m.assyPin = 0;
  }
  const halfBuilt = hasFrame && !hasBoom && str2(m.laneB).length === 0 || hasBoom && !hasFrame && str2(m.laneF).length === 0;
  if (halfBuilt) {
    m.assyStarveMs = num5(m.assyStarveMs) + SUB_MS4;
    if (num5(m.assyStarveMs) >= STARVE_MS2) {
      fault(
        "starved",
        "final assembly waited too long for a part it never got \u2014 the line built the wrong mix"
      );
    }
  } else {
    m.assyStarveMs = 0;
  }
}
function stepTest2({ m, y, fault }) {
  if (!bool2(m.testPart)) {
    if (str2(m.z11) !== "" && zoneReleasing(y, "z11")) {
      m.z11 = "";
      m.testPart = true;
      m.testPump = 0;
      m.testCycle = 0;
      m.testDispatch = 0;
    }
    return;
  }
  if (y("Y24")) m.testPump = Math.min(1, num5(m.testPump) + SUB_MS4 / TEST_PUMP_MS2);
  if (y("Y25")) {
    if (num5(m.testPump) < 1) {
      fault("jam", "the function test ran before the hydraulics were up to pressure");
      return;
    }
    m.testCycle = Math.min(1, num5(m.testCycle) + SUB_MS4 / TEST_CYCLE_MS2);
  }
  if (y("Y26") && num5(m.testCycle) >= 1) {
    if (y("Y24")) {
      fault("jam", "the machine was driven off the pad with the test rig still coupled and under pressure");
      return;
    }
    if (!zoneAccepting(m, y, "z12")) return;
    m.testDispatch = Math.min(1, num5(m.testDispatch) + SUB_MS4 / DISPATCH_MS2);
    if (num5(m.testDispatch) >= 1) {
      m.z12 = "m";
      m.shipped = num5(m.shipped) + 1;
      m.testPart = false;
      m.testPump = 0;
      m.testCycle = 0;
      m.testDispatch = 0;
    }
  }
}
function stepDock({ m, y }) {
  if (str2(m.z12) !== "" && num5(m.yard) < YARD_CAP2) {
    m.z12 = "";
    m.yard = num5(m.yard) + 1;
  }
  const state = str2(m.truckState, "away");
  m.truckT = num5(m.truckT) + SUB_MS4;
  if (state === "away") {
    if (y("Y27") && num5(m.truckT) >= TRUCK_GAP_MS) {
      m.truckState = "coming";
      m.truckT = 0;
    }
    return;
  }
  if (state === "coming") {
    if (num5(m.truckT) >= TRUCK_ARRIVE_MS) {
      m.truckState = "docked";
      m.truckT = 0;
      m.truckDwell = 0;
      m.truckLoad = 0;
    }
    return;
  }
  if (state === "docked") {
    m.truckDwell = num5(m.truckDwell) + SUB_MS4;
    if (num5(m.truckLoad) < TRUCK_CAP && num5(m.yard) > 0 && num5(m.truckT) >= TRUCK_LOAD_MS) {
      m.truckT = 0;
      m.yard = num5(m.yard) - 1;
      m.truckLoad = num5(m.truckLoad) + 1;
    }
    const full = num5(m.truckLoad) >= TRUCK_CAP;
    const outOfHours = num5(m.truckDwell) >= TRUCK_DWELL_MS;
    if (full || outOfHours || !y("Y27")) {
      if (num5(m.truckLoad) < TRUCK_PART_LOAD) m.partLoads = num5(m.partLoads) + 1;
      m.truckState = "leaving";
      m.truckT = 0;
    }
    return;
  }
  if (num5(m.truckT) >= TRUCK_CLEAR_MS) {
    m.truckState = "away";
    m.truckT = 0;
    m.truckLoad = 0;
    m.trucksSent = num5(m.trucksSent) + 1;
  }
}
function sensors2(m) {
  const stage = str2(m.boothStage, "idle");
  return {
    // Weld
    X4: true,
    // frame blanks are always available at the shop door
    X5: true,
    // and so are booms
    X6: num5(m.weldClamp) >= 1,
    X7: num5(m.weldRotate) <= 0,
    X8: num5(m.weldRotate) >= 1,
    X9: num5(m.tipPasses) >= TIP_LIFE,
    X10: str2(m.storeIn) !== "",
    // Store
    X11: str2(m.storeIn) !== "",
    X12: str2(m.storeIn) === "b",
    X13: str2(m.storeOut) !== "",
    // Portal
    X14: num5(m.portalAt) <= 0,
    X15: num5(m.portalAt) >= 1,
    X16: num5(m.portalLift) >= 1,
    X17: num5(m.portalLift) <= 0,
    X18: str2(m.portalPart) !== "",
    // Paint
    X19: stage !== "idle",
    X20: stage !== "idle" && str2(m.boothPart) === "b",
    X21: freeRack(m) < 0,
    X22: str2(m.laneF).length >= PA_CAP2 || str2(m.laneB).length >= PA_CAP2,
    // Assembly
    X23: str2(m.laneF).length > 0,
    X24: str2(m.laneB).length > 0,
    X25: num5(m.assyPrep) >= 1,
    X26: num5(m.assyEngine) >= 1 && num5(m.assyCab) >= 1 && num5(m.assyPin) >= 1,
    X27: str2(m.z10) === "",
    // Test
    X28: bool2(m.testPart),
    X29: num5(m.testCycle) >= 1,
    X30: num5(m.yard) < YARD_CAP2,
    X31: str2(m.truckState, "away") === "docked",
    // The spine: one photo-eye per zone, reading exactly what a photo-eye reads
    // — something is standing here, and nothing about what it is.
    ...Object.fromEntries(SPINE_ZONES.map((z) => [z.eye, str2(m[z.key]) !== ""])),
    // The sort reads the *type* of what it is holding, the same read the store's
    // infeed offers on X12, because a diverter that cannot tell a boom from a
    // frame is a diverter that cannot do its job.
    X44: str2(m.z7)[0] === "b",
    X45: str2(m.laneF).length >= PA_CAP2,
    X46: str2(m.laneB).length >= PA_CAP2
  };
}
function registers(m) {
  const image = {
    D0: Math.round(num5(m.boothTempM) / MILLI2),
    D1: Math.round(num5(m.filmM) / MILLI2),
    // The color the next part off the booth is due in. Two parts to a machine,
    // so it holds for a pair and then moves on.
    D8: ORDER_COLORS[Math.floor(num5(m.sprayed) / 2) % ORDER_COLORS.length],
    D9: num5(m.gunColor, 1),
    D10: str2(m.laneF).length > 0 ? Number(str2(m.laneF)[0]) : 0,
    D11: str2(m.laneB).length > 0 ? Number(str2(m.laneB)[0]) : 0,
    D12: num5(m.yard),
    // What is standing in the jig right now, so a program that starts a build on
    // a frame alone can at least refuse the boom that would ruin it.
    D16: num5(m.assyFrame),
    D17: num5(m.assyBoom),
    // How much is standing on the spine, and where the front of the queue is.
    // Both are gauges rather than commands: a supervisor can put the plant on
    // hold when the line is backing up without knowing a thing about zones.
    D18: SPINE_ZONES.reduce((n, z) => n + zoneCount(m, z.key), 0),
    D19: blockedZone(m)
  };
  for (let i = 0; i < STORE_LANES; i++) image[`D${4 + i}`] = str2(m[`lane${i}`]).length;
  return image;
}
function blockedZone(m) {
  for (let i = SPINE_ZONES.length - 1; i >= 0; i--) {
    const z = SPINE_ZONES[i];
    if (zoneCount(m, z.key) === 0) continue;
    const next = z.next ? SPINE_ZONES.find((d) => d.key === z.next) : void 0;
    if (next && !zoneHasRoom(m, next.key, next.cap)) return i + 1;
  }
  return 0;
}
var LINE_SECTIONS = {
  supervisor: "SUP",
  weld: "WELD",
  store: "STORE",
  paint: "PAINT",
  assembly: "ASSY",
  test: "TEST"
};
var LINE_LIMITS = {
  STORE_LANES,
  LANE_DEPTH,
  PA_CAP: PA_CAP2,
  AT_CAP: AT_CAP2,
  YARD_CAP: YARD_CAP2,
  CURE_MIN: CURE_MIN2,
  CURE_MAX: CURE_MAX2,
  FILM_WINDOW,
  CURE_BASE_MS,
  TIP_LIFE,
  TIP_CHANGE_MS,
  PURGE_MS,
  OVEN_RACKS,
  COLORS,
  ORDER_COLORS,
  TRUCK_ARRIVE_MS,
  TRUCK_CLEAR_MS,
  TRUCK_CAP,
  TRUCK_PART_LOAD,
  TRUCK_DWELL_MS,
  WELD_PASS_MS,
  ZONE_TRANSFER_MS,
  SORT_DIVERT_MS
};
var LINE_ZONES = SPINE_ZONES;

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/dcRoads.ts
var LANE_OFFSET_MM = 700;
var AISLE_HALF_MM = 1400;
var STATION_FRONT_MM = 2250;
var BAY_MM = 2200;
var DOCK_OUT_FRONT_MM = 2700;
var DC_JUNCTIONS = [
  { name: "NW", x: 0, y: 0 },
  { name: "CN", x: 16e3, y: 0 },
  { name: "NE", x: 26e3, y: 0 },
  { name: "SW", x: 0, y: 10100 },
  { name: "CS", x: 16e3, y: 10100 },
  { name: "SE", x: 26e3, y: 10100 }
];
var DC_AISLES = [
  { name: "N1", a: 0, b: 1 },
  { name: "N2", a: 1, b: 2 },
  { name: "E", a: 2, b: 5 },
  { name: "S1", a: 3, b: 4 },
  { name: "S2", a: 4, b: 5 },
  { name: "W", a: 0, b: 3 },
  { name: "C", a: 1, b: 4 }
];
var DC_BAYS = [
  // North aisle, west half. Goods in, QA and quarantine on the north side...
  { name: "IN1", aisle: 0, at: 3800, side: -1 },
  { name: "IN2", aisle: 0, at: 6200, side: -1 },
  { name: "QA", aisle: 0, at: 8600, side: -1 },
  { name: "QUARANTINE", aisle: 0, at: 11e3, side: -1 },
  // ...and the flow lanes' load faces on the south side.
  { name: "F1 load", aisle: 0, at: 4400, side: 1 },
  { name: "F2 load", aisle: 0, at: 5900, side: 1 },
  { name: "F3 load", aisle: 0, at: 7400, side: 1 },
  // North aisle, east half: the ripening rooms.
  { name: "R1", aisle: 1, at: 3600, side: -1 },
  { name: "R2", aisle: 1, at: 6200, side: -1 },
  // South aisle, west end, outside: the stretch wrapper, its outfeed 3 m further
  // west, next to the outbound docks it feeds.
  { name: "WRAP IN", aisle: 3, at: 6400, side: 1 },
  { name: "WRAP OUT", aisle: 3, at: 3400, side: 1 },
  // South aisle, north side: the flow lanes' pick faces and the drive-in lanes.
  { name: "F1 pick", aisle: 3, at: 4400, side: -1 },
  { name: "F2 pick", aisle: 3, at: 5900, side: -1 },
  { name: "F3 pick", aisle: 3, at: 7400, side: -1 },
  { name: "L1", aisle: 3, at: 9200, side: -1 },
  { name: "L2", aisle: 3, at: 10700, side: -1 },
  { name: "L3", aisle: 3, at: 12200, side: -1 },
  // The cross aisle, east side: the fleet's corner, the charger and a bay per vehicle.
  { name: "CHARGER", aisle: 6, at: 3e3, side: -1 },
  { name: "P1", aisle: 6, at: 4500, side: -1 },
  { name: "P2", aisle: 6, at: 6e3, side: -1 },
  { name: "P3", aisle: 6, at: 7500, side: -1 },
  // West aisle, outside: the outbound docks, trucks backed onto the wall behind them.
  { name: "OUT2", aisle: 5, at: 3600, side: 1 },
  { name: "OUT1", aisle: 5, at: 6500, side: 1 }
];
var BAY = Object.fromEntries(DC_BAYS.map((b, i) => [b.name, i]));
function aisleDir(aisle) {
  const { a, b } = DC_AISLES[aisle];
  const A = DC_JUNCTIONS[a];
  const B = DC_JUNCTIONS[b];
  return { x: Math.sign(B.x - A.x), y: Math.sign(B.y - A.y) };
}
function aisleLength(aisle) {
  const { a, b } = DC_AISLES[aisle];
  const A = DC_JUNCTIONS[a];
  const B = DC_JUNCTIONS[b];
  return Math.abs(B.x - A.x) + Math.abs(B.y - A.y);
}
var rightOf = (d) => ({ x: 0 - d.y, y: d.x });
function bayFrame(bay) {
  const def = DC_BAYS[bay];
  const A = DC_JUNCTIONS[DC_AISLES[def.aisle].a];
  const d = aisleDir(def.aisle);
  const r = rightOf(d);
  return { x: A.x + d.x * def.at, y: A.y + d.y * def.at, nx: r.x * def.side, ny: r.y * def.side };
}
var VMAX_MM_S = 3e3;
var LATERAL_MM_S2 = 1600;
function edgeSpeed(edge) {
  const e = DC_EDGES[edge];
  return e.kind === "left" || e.kind === "right" ? e.vmax : VMAX_MM_S;
}
function buildEdges() {
  const edges = [];
  const blank = { cx: 0, cy: 0, r: 0, next: [], vmax: VMAX_MM_S };
  DC_AISLES.forEach((aisle, ai) => {
    const A = DC_JUNCTIONS[aisle.a];
    const B = DC_JUNCTIONS[aisle.b];
    const d = aisleDir(ai);
    for (const dir of [1, -1]) {
      const [P, Q] = dir === 1 ? [A, B] : [B, A];
      const h = { x: d.x * dir, y: d.y * dir };
      const o = rightOf(h);
      const x0 = P.x + h.x * AISLE_HALF_MM + o.x * LANE_OFFSET_MM;
      const y0 = P.y + h.y * AISLE_HALF_MM + o.y * LANE_OFFSET_MM;
      const x1 = Q.x - h.x * AISLE_HALF_MM + o.x * LANE_OFFSET_MM;
      const y1 = Q.y - h.y * AISLE_HALF_MM + o.y * LANE_OFFSET_MM;
      edges.push({
        ...blank,
        next: [],
        id: edges.length,
        kind: "lane",
        len: Math.abs(x1 - x0) + Math.abs(y1 - y0),
        x0,
        y0,
        d0: h,
        x1,
        y1,
        d1: h,
        aisle: ai,
        dir,
        junction: dir === 1 ? aisle.b : aisle.a,
        from: dir === 1 ? aisle.a : aisle.b
      });
    }
  });
  const lanes = edges.slice();
  for (const inn of lanes) {
    for (const out6 of lanes) {
      if (out6.from !== inn.junction || out6.aisle === inn.aisle) continue;
      const a = inn.d1;
      const b = out6.d0;
      let kind = "straight";
      let len = Math.abs(out6.x0 - inn.x1) + Math.abs(out6.y0 - inn.y1);
      let cx = 0;
      let cy = 0;
      let r = 0;
      if (a.x !== b.x || a.y !== b.y) {
        const rt = rightOf(a);
        kind = rt.x === b.x && rt.y === b.y ? "right" : "left";
        r = Math.abs(out6.x0 - inn.x1);
        const side = kind === "right" ? rt : { x: 0 - rt.x, y: 0 - rt.y };
        cx = inn.x1 + side.x * r;
        cy = inn.y1 + side.y * r;
        len = Math.round(Math.PI * r / 2);
      }
      const id = edges.length;
      edges.push({
        id,
        kind,
        len,
        x0: inn.x1,
        y0: inn.y1,
        d0: a,
        x1: out6.x0,
        y1: out6.y0,
        d1: b,
        aisle: -1,
        dir: 0,
        junction: inn.junction,
        from: inn.junction,
        next: [out6.id],
        cx,
        cy,
        r,
        vmax: r > 0 ? Math.floor(Math.sqrt(LATERAL_MM_S2 * r)) : VMAX_MM_S
      });
      inn.next.push(id);
    }
  }
  return edges;
}
var DC_EDGES = buildEdges();
function laneOf(aisle, dir) {
  return aisle * 2 + (dir === 1 ? 0 : 1);
}
function nearLane(bay) {
  const def = DC_BAYS[bay];
  return laneOf(def.aisle, def.side === 1 ? 1 : -1);
}
function farLane(bay) {
  const def = DC_BAYS[bay];
  return laneOf(def.aisle, def.side === 1 ? -1 : 1);
}
function bayPos(bay, lane) {
  const def = DC_BAYS[bay];
  const e = DC_EDGES[lane];
  const at = e.dir === 1 ? def.at : aisleLength(def.aisle) - def.at;
  return at - AISLE_HALF_MM;
}
function edgePoint(edge, s) {
  const e = DC_EDGES[edge];
  const t = e.len === 0 ? 0 : Math.max(0, Math.min(1, s / e.len));
  if (e.kind === "lane" || e.kind === "straight") {
    return { x: e.x0 + (e.x1 - e.x0) * t, y: e.y0 + (e.y1 - e.y0) * t, heading: Math.atan2(e.d0.y, e.d0.x) };
  }
  const a0 = Math.atan2(e.y0 - e.cy, e.x0 - e.cx);
  const a1 = Math.atan2(e.y1 - e.cy, e.x1 - e.cx);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const a = a0 + da * t;
  const h0 = Math.atan2(e.d0.y, e.d0.x);
  return { x: e.cx + Math.cos(a) * e.r, y: e.cy + Math.sin(a) * e.r, heading: h0 + da * t };
}
function edgeCost(edge) {
  return Math.floor(DC_EDGES[edge].len * 1e3 / edgeSpeed(edge));
}
var NO_TRAFFIC = [];
var DIST = new Float64Array(DC_EDGES.length);
var PREV = new Int32Array(DC_EDGES.length);
var DONE = new Uint8Array(DC_EDGES.length);
function route(start, pos, target, goal, traffic2 = NO_TRAFFIC) {
  if (start === target && goal >= pos) {
    return { edges: [start], cost: Math.floor((goal - pos) * 1e3 / VMAX_MM_S) };
  }
  const n = DC_EDGES.length;
  const dist = DIST;
  const prev = PREV;
  const done = DONE;
  dist.fill(Infinity);
  prev.fill(-1);
  done.fill(0);
  const rest = Math.floor((DC_EDGES[start].len - pos) * 1e3 / VMAX_MM_S);
  for (const nx of DC_EDGES[start].next) {
    const c = rest + (traffic2[nx] ?? 0);
    if (c < dist[nx]) {
      dist[nx] = c;
      prev[nx] = start;
    }
  }
  for (; ; ) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (done[i] === 0 && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    }
    if (u < 0) break;
    if (u === target) break;
    done[u] = 1;
    const c = dist[u] + edgeCost(u);
    for (const nx of DC_EDGES[u].next) {
      const cn = c + (traffic2[nx] ?? 0);
      if (cn < dist[nx]) {
        dist[nx] = cn;
        prev[nx] = u;
      }
    }
  }
  if (dist[target] === Infinity) return { edges: [], cost: Infinity };
  const edges = [target];
  for (let e = prev[target]; e !== start; e = prev[e]) edges.push(e);
  edges.push(start);
  edges.reverse();
  return { edges, cost: dist[target] + Math.floor(goal * 1e3 / VMAX_MM_S) };
}
var EXIT_NEAR_MS = 1e3;
var EXIT_FAR_MS = 1400;
var ENTER_MS = 1e3;
var ENTER_FAR_MS = 1400;
var PIVOT_MS = 350;
function routeToBay(start, pos, bay, traffic2 = NO_TRAFFIC) {
  let best = { edges: [], cost: Infinity };
  for (const [lane, enter] of [
    [nearLane(bay), ENTER_MS],
    [farLane(bay), ENTER_FAR_MS]
  ]) {
    const r = route(start, pos, lane, bayPos(bay, lane), traffic2);
    if (r.cost + enter < best.cost) best = { edges: r.edges, cost: r.cost + enter };
  }
  return best;
}
function bayToBay(from, to, exit = -1, traffic2 = NO_TRAFFIC) {
  let best = { exit: -1, edges: [], cost: Infinity };
  for (const [lane, extra] of [
    [nearLane(from), EXIT_NEAR_MS],
    [farLane(from), EXIT_FAR_MS]
  ]) {
    if (exit >= 0 && lane !== exit) continue;
    const r = routeToBay(lane, bayPos(from, lane), to, traffic2);
    const cost = r.cost + extra;
    if (cost < best.cost) best = { exit: lane, edges: r.edges, cost };
  }
  return best;
}
var BAY_ROUTES = DC_BAYS.map((_, a) => DC_BAYS.map((__, b) => bayToBay(a, b)));
function bayRoute(from, to) {
  return BAY_ROUTES[from][to];
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/distribution.ts
var SUB_MS5 = 10;
var VMAX_LADEN_MM_S = 2500;
var ACCEL_MM_S_STEP = 25;
var DECEL_MM_S2 = 3e3;
var VCREEP_MM_S = 300;
var VEHICLE_FRONT_MM = 1100;
var VEHICLE_REAR_MM = 1100;
var GAP_MM = 400;
var ZONE_MM = 1100;
var WAIT_BACK_MM = VEHICLE_FRONT_MM + ZONE_MM + GAP_MM;
var LOOKAHEAD_MM = 9e3;
var FORK_MS2 = 1200;
var STALL_MS = 2e4;
var BLOCK_MS = 2e4;
var QA_MS = 4e3;
var ZONE_MS = 1200;
var WRAP_MS = 5e3;
var DOOR_MS = 2e3;
var RIPEN_MS = 2e4;
var TRUCK_MS = 18e4;
var TRUCK_GAP_MS2 = 6e3;
var CALL_GAP_MS = 3e3;
var DOCK_CAP = 3;
var LANE_CAP = 4;
var BATTERY_FULL = 1e3;
var BATTERY_MM_PER_UNIT = 1e3;
var CHARGE_MS_PER_UNIT = 20;
var DC_PRODUCTS = ["", "Bananas", "Avocados", "Tomatoes", "Potatoes"];
var RIPENING_PRODUCTS = /* @__PURE__ */ new Set([1, 2]);
var DC_LOCATIONS = [
  { code: 1, name: "IN1", kind: "dock-in", drop: -1, pick: BAY.IN1 },
  { code: 2, name: "IN2", kind: "dock-in", drop: -1, pick: BAY.IN2 },
  { code: 10, name: "QA", kind: "qa", drop: BAY.QA, pick: BAY.QA },
  { code: 11, name: "QUARANTINE", kind: "quarantine", drop: BAY.QUARANTINE, pick: -1 },
  { code: 31, name: "F1", kind: "flow", drop: BAY["F1 load"], pick: BAY["F1 pick"] },
  { code: 32, name: "F2", kind: "flow", drop: BAY["F2 load"], pick: BAY["F2 pick"] },
  { code: 33, name: "F3", kind: "flow", drop: BAY["F3 load"], pick: BAY["F3 pick"] },
  { code: 21, name: "R1", kind: "room", drop: BAY.R1, pick: BAY.R1 },
  { code: 22, name: "R2", kind: "room", drop: BAY.R2, pick: BAY.R2 },
  { code: 50, name: "WRAP IN", kind: "wrap-in", drop: BAY["WRAP IN"], pick: -1 },
  { code: 51, name: "WRAP OUT", kind: "wrap-out", drop: -1, pick: BAY["WRAP OUT"] },
  { code: 41, name: "L1", kind: "drive-in", drop: BAY.L1, pick: BAY.L1 },
  { code: 42, name: "L2", kind: "drive-in", drop: BAY.L2, pick: BAY.L2 },
  { code: 43, name: "L3", kind: "drive-in", drop: BAY.L3, pick: BAY.L3 },
  { code: 70, name: "CHARGER", kind: "charger", drop: BAY.CHARGER, pick: -1 },
  { code: 61, name: "OUT1", kind: "dock-out", drop: BAY.OUT1, pick: -1 },
  { code: 62, name: "OUT2", kind: "dock-out", drop: BAY.OUT2, pick: -1 }
];
var DC_SECTIONS = {
  RECEIVE: [1, 2, 10, 11],
  RIPEN: [21, 22],
  STORE: [31, 32, 33, 41, 42, 43],
  SHIP: [61, 62],
  FLEET: [70]
};
var DEPOT_BAYS = [BAY.P1, BAY.P2, BAY.P3];
var MAX_FLEET = DEPOT_BAYS.length;
var LOCATION_BY_CODE = new Map(DC_LOCATIONS.map((l) => [l.code, l]));
function locationByCode(code) {
  return LOCATION_BY_CODE.get(code);
}
function parsePallet(token) {
  return {
    product: Number.parseInt(token[0] ?? "0", 10),
    lot: Number.parseInt(token.slice(1, 3), 10),
    qa: token[3] ?? "P",
    ripe: token[4] ?? "n",
    label: Number.parseInt(token[5] ?? "0", 10)
  };
}
function formatPallet(p) {
  return `${p.product}${String(p.lot).padStart(2, "0")}${p.qa}${p.ripe}${p.label}`;
}
function palletCode(p) {
  return p.product * 100 + p.lot;
}
var split = (list) => list === "" ? [] : list.split(",");
var join = (items) => items.join(",");
var Fault = class extends Error {
};
var DC_OUT = {
  request: "Y0",
  print: "Y1",
  door1: "Y2",
  door2: "Y3",
  start1: "Y4",
  start2: "Y5",
  lineAck: "Y6"
};
var DC_CMD = {
  from: "D0",
  to: "D1",
  labelDoor: "D2",
  asnCode: "D3"
};
var DC_IN = {
  ack: "X0",
  nak: "X1",
  vehicleFree: "X2",
  in1: "X3",
  in2: "X4",
  qaBusy: "X5",
  qaDone: "X6",
  qaPass: "X7",
  infeedClear: "X10",
  atLabeler: "X11",
  outfeedReady: "X12",
  truck1: "X13",
  truck2: "X14",
  door1Open: "X15",
  door2Open: "X16",
  ripe1: "X17",
  ripe2: "X20",
  lineReady: "X21",
  door1Shut: "X22",
  door2Shut: "X23",
  /** The light curtain across each room's doorway: no vehicle in it. */
  doorway1Clear: "X24",
  doorway2Clear: "X25",
  /** A vehicle is charging, on its way to the charger, or will go once its job is done. */
  charging: "X26"
};
var DC_REG = {
  qaCode: "D5",
  freeVehicles: "D7",
  lineDock: "D8",
  lineProduct: "D9",
  /** What an outbound dock is calling for, product 1 to 4, or 0 between calls. */
  call1: "D13",
  call2: "D14",
  /** How many lines the order of the truck docked at OUT1 or OUT2 has, or 0 with no truck there. */
  lines1: "D15",
  lines2: "D16",
  quarantine: "D11",
  /** A room, lane or dock's count sits in the register numbered like its code. */
  count: (code) => `D${code}`,
  battery: (vehicle) => `D${80 + vehicle}`,
  route: (product) => `D${100 + product}`
};
var num6 = (m, k, d = 0) => typeof m[k] === "number" ? m[k] : d;
var str3 = (m, k, d = "") => typeof m[k] === "string" ? m[k] : d;
var bool3 = (m, k) => m[k] === true;
var V_KEYS = [];
var C_KEYS = [];
var v = (i, key2) => (V_KEYS[i] ??= {})[key2] ??= `v${i}${key2}`;
var contentsKey = (code) => C_KEYS[code] ??= `c${code}`;
function builtLocations(m) {
  return new Set(
    str3(m, "locs").split(",").map((s) => Number.parseInt(s, 10)).filter((n) => LOCATION_BY_CODE.has(n))
  );
}
var BAY_STATES = /* @__PURE__ */ new Set(["park", "enter", "hold", "work", "exit", "charge"]);
function fleetSize(m) {
  return Math.max(1, Math.min(MAX_FLEET, num6(m, "fleet", 1)));
}
function bayFor(m, i) {
  const leg = str3(m, v(i, "Leg"));
  if (leg === "src") return locationByCode(num6(m, v(i, "From")))?.pick ?? -1;
  if (leg === "dst") return locationByCode(num6(m, v(i, "To")))?.drop ?? -1;
  if (leg === "chg") return locationByCode(70).drop;
  return DEPOT_BAYS[i];
}
function init() {
  const m = {
    locs: "1,10,61",
    fleet: 1,
    rem: 0,
    tMs: 0,
    ack: false,
    nak: false,
    jam: false,
    jamReason: "",
    stalled: false,
    blocked: false,
    late: false,
    flat: false,
    received: 0,
    shipped: 0,
    quarantined: 0,
    // Inbound: what each dock's trucks bring, in order, and when.
    in1: "",
    in2: "",
    inFirst: 2e3,
    inEvery: 12e3,
    a1T: -1,
    a2T: -1,
    a1Wait: 0,
    a2Wait: 0,
    qaT: 0,
    routes: "61,61,61,61",
    asn: false,
    battery: false,
    // The wrapper line: infeed, two accumulation zones, the wrap, the labeler, outfeed.
    w0: "",
    w1: "",
    w2: "",
    w3: "",
    w4: "",
    w5: "",
    wt0: 0,
    wt1: 0,
    wt2: 0,
    wt3: 0,
    wt4: 0,
    wt5: 0,
    prevPrint: false,
    prevLineAck: false,
    feed: ""
  };
  for (const loc of DC_LOCATIONS) m[contentsKey(loc.code)] = "";
  for (const r of [1, 2]) {
    m[`r${r}Door`] = 0;
    m[`r${r}Run`] = false;
    m[`r${r}T`] = 0;
    m[`r${r}Done`] = false;
    m[`r${r}Prev`] = false;
  }
  for (const d of [61, 62]) {
    m[`calls${d}`] = "";
    m[`call${d}`] = 0;
    m[`call${d}T`] = -1;
    m[`trucks${d}`] = "";
    m[`t${d}`] = "none";
    m[`t${d}T`] = 0;
    m[`o${d}`] = "";
    m[`k${d}`] = 0;
  }
  for (let i = 0; i < MAX_FLEET; i++) {
    m[v(i, "S")] = "park";
    m[v(i, "Leg")] = "";
    m[v(i, "Pk")] = DEPOT_BAYS[i];
    m[v(i, "E")] = -1;
    m[v(i, "Pos")] = 0;
    m[v(i, "V")] = 0;
    m[v(i, "Rem")] = 0;
    m[v(i, "Rt")] = "";
    m[v(i, "Ri")] = 0;
    m[v(i, "Box")] = -1;
    m[v(i, "Res")] = -1;
    m[v(i, "Xe")] = -1;
    m[v(i, "Xp")] = -1;
    m[v(i, "Want")] = -1;
    m[v(i, "WantT")] = 0;
    m[v(i, "Xc")] = 0;
    m[v(i, "T")] = 0;
    m[v(i, "From")] = 0;
    m[v(i, "To")] = 0;
    m[v(i, "Load")] = "";
    m[v(i, "Asn")] = -1;
    m[v(i, "Batt")] = BATTERY_FULL;
    m[v(i, "Bmm")] = 0;
    m[v(i, "Wait")] = 0;
    m[v(i, "ChgNext")] = false;
  }
  m.trucksOut = 0;
  return m;
}
function settle(m) {
  const fleet = fleetSize(m);
  for (let i = 0; i < MAX_FLEET; i++) {
    if (i >= fleet) m[v(i, "S")] = "off";
  }
  for (const d of [61, 62]) {
    if (num6(m, `call${d}T`) < 0) {
      m[`callOn${d}`] = str3(m, `calls${d}`) !== "";
      m[`call${d}T`] = 0;
    }
    if (str3(m, `t${d}`) === "none") {
      const trucks = split(str3(m, `trucks${d}`).replaceAll(";", ","));
      m[`t${d}`] = trucks.length > 0 ? "away" : "open";
      m[`t${d}T`] = TRUCK_GAP_MS2;
    }
  }
  if (num6(m, "a1T") < 0) m.a1T = num6(m, "in1First", num6(m, "inFirst"));
  if (num6(m, "a2T") < 0) m.a2T = num6(m, "in2First", num6(m, "inFirst") + Math.trunc(num6(m, "inEvery") / 2));
}
function contents(m, code) {
  return split(str3(m, contentsKey(code)));
}
function setContents(m, code, items) {
  m[contentsKey(code)] = join(items);
}
function stored(m) {
  const out6 = [];
  for (const loc of DC_LOCATIONS) {
    if (loc.kind !== "flow" && loc.kind !== "drive-in") continue;
    for (const t of contents(m, loc.code)) out6.push({ code: loc.code, token: t, pallet: parsePallet(t) });
  }
  return out6;
}
function claimedForShipping(m) {
  const claims = /* @__PURE__ */ new Map();
  for (let j = 0; j < MAX_FLEET; j++) {
    if (str3(m, v(j, "Leg")) !== "src") continue;
    const from = num6(m, v(j, "From"));
    const kind = locationByCode(from)?.kind;
    const dest = locationByCode(num6(m, v(j, "To")))?.kind;
    if ((kind === "flow" || kind === "drive-in") && (dest === "dock-out" || dest === "wrap-in")) {
      claims.set(from, (claims.get(from) ?? 0) + 1);
    }
  }
  const going = /* @__PURE__ */ new Set();
  for (const [code, n] of claims) {
    const items = contents(m, code);
    const outFirst = locationByCode(code).kind === "flow" ? items : [...items].reverse();
    for (const t of outFirst.slice(0, n)) going.add(t);
  }
  return going;
}
var describe = (p) => `${DC_PRODUCTS[p.product] ?? "product " + p.product} lot ${p.lot}`;
function roomIndex(code) {
  return code === 21 ? 1 : 2;
}
function doorOpen(m, code) {
  return num6(m, `r${roomIndex(code)}Door`) >= DOOR_MS;
}
function truckOrder(m, dock) {
  return str3(m, `o${dock}`).split("").map((c) => Number.parseInt(c, 10)).filter((n) => n > 0);
}
function canDrop(m, code, token, asn) {
  const loc = locationByCode(code);
  const p = parsePallet(token);
  const here = loc.name;
  if ((p.qa === "P" || p.qa === "F") && loc.kind !== "qa") {
    throw new Fault(`${describe(p)} went to ${here} without going through QA first`);
  }
  if (p.qa === "f" && loc.kind !== "quarantine") {
    throw new Fault(`${describe(p)} failed QA and went to ${here} instead of quarantine`);
  }
  if (p.qa === "p" && loc.kind === "quarantine") {
    throw new Fault(`${describe(p)} passed QA and was quarantined anyway`);
  }
  if (p.ripe === "g" && loc.kind !== "room" && loc.kind !== "qa" && loc.kind !== "quarantine") {
    throw new Fault(`${describe(p)} is still green and went to ${here}; it ripens first`);
  }
  const items = contents(m, code);
  switch (loc.kind) {
    case "qa":
      return items.length === 0;
    case "quarantine":
    case "flow":
      return items.length < LANE_CAP;
    case "drive-in": {
      if (items.length >= LANE_CAP) return false;
      const top = items.length > 0 ? parsePallet(items[items.length - 1]) : null;
      if (top && (top.product !== p.product || top.lot < p.lot)) {
        throw new Fault(
          `${describe(p)} was set down in front of ${describe(top)} in ${here}, which only opens from the front: the older pallet is buried`
        );
      }
      return true;
    }
    case "room": {
      const r = roomIndex(code);
      if (!doorOpen(m, code) || bool3(m, `r${r}Run`) || items.length >= LANE_CAP) return false;
      if (p.ripe === "n") throw new Fault(`${describe(p)} does not ripen and went into ${here}`);
      const other = items.map(parsePallet).find((q) => q.product !== p.product);
      if (other) {
        throw new Fault(`${describe(p)} went into ${here} with ${describe(other)}: one product per batch`);
      }
      return true;
    }
    case "wrap-in":
      return str3(m, "w0") === "";
    case "dock-out": {
      const truck = str3(m, `t${code}`);
      if (truck !== "open" && truck !== "docked") return false;
      if (builtLocations(m).has(50)) {
        const door = code === 61 ? 1 : 2;
        if (p.label === 0) throw new Fault(`${describe(p)} reached ${here} without a label`);
        if (p.label !== door) {
          throw new Fault(`${describe(p)} is labeled for OUT${p.label} and was loaded at ${here}`);
        }
      }
      if (bool3(m, "asn") && asn !== palletCode(p)) {
        throw new Fault(
          `the shipping notice for ${here} said ${asn}, and the pallet loaded was ${palletCode(p)} (${describe(p)})`
        );
      }
      if (truck === "docked") {
        const order = truckOrder(m, code);
        const loaded = num6(m, `k${code}`);
        if (loaded >= order.length) return false;
        const want = order[order.length - 1 - loaded];
        if (want !== p.product) {
          throw new Fault(
            `${here}'s trailer is loaded last stop first, so it wanted ${DC_PRODUCTS[want]} next and got ${describe(p)}`
          );
        }
      }
      return true;
    }
    default:
      return false;
  }
}
function drop(m, code, token) {
  const loc = locationByCode(code);
  const items = contents(m, code);
  switch (loc.kind) {
    case "qa":
      m.qaT = 0;
      setContents(m, code, [token]);
      return;
    case "quarantine":
      m.quarantined = num6(m, "quarantined") + 1;
      setContents(m, code, [...items, token]);
      return;
    case "wrap-in":
      m.w0 = token;
      m.wt0 = 0;
      return;
    case "dock-out": {
      m.shipped = num6(m, "shipped") + 1;
      if (str3(m, `t${code}`) === "docked") m[`k${code}`] = num6(m, `k${code}`) + 1;
      setContents(m, code, [...items, token].slice(-LANE_CAP));
      return;
    }
    case "room": {
      const r = roomIndex(code);
      m[`r${r}Done`] = false;
      setContents(m, code, [...items, token]);
      return;
    }
    default:
      setContents(m, code, [...items, token]);
  }
}
function canPick(m, code, to) {
  const loc = locationByCode(code);
  const items = contents(m, code);
  const here = loc.name;
  switch (loc.kind) {
    case "dock-in":
      if (items.length === 0) throw new Fault(`a vehicle was sent to pick at ${here}, and nothing was there`);
      return items[0];
    case "qa": {
      if (items.length === 0) throw new Fault("a vehicle was sent to pick at QA, and nothing was there");
      const p = parsePallet(items[0]);
      return p.qa === "P" || p.qa === "F" ? null : items[0];
    }
    case "room": {
      if (items.length === 0) throw new Fault(`a vehicle was sent to pick at ${here}, and it was empty`);
      const r = roomIndex(code);
      if (!doorOpen(m, code) || bool3(m, `r${r}Run`)) return null;
      const top = items[items.length - 1];
      if (parsePallet(top).ripe === "g") {
        throw new Fault(`${describe(parsePallet(top))} came out of ${here} green, before its cycle ran`);
      }
      return top;
    }
    case "flow":
    case "drive-in": {
      if (items.length === 0) throw new Fault(`a vehicle was sent to pick at ${here}, and it was empty`);
      const token = loc.kind === "flow" ? items[0] : items[items.length - 1];
      const destKind = locationByCode(to)?.kind;
      if (destKind === "dock-out" || destKind === "wrap-in") {
        const p = parsePallet(token);
        const going = claimedForShipping(m);
        const older = stored(m).find(
          (s) => s.pallet.product === p.product && s.pallet.lot < p.lot && !going.has(s.token)
        );
        if (older) {
          throw new Fault(
            `${describe(p)} left storage while ${describe(older.pallet)} was still in ${locationByCode(older.code).name}: the oldest lot ships first`
          );
        }
      }
      return token;
    }
    case "wrap-out": {
      const t = str3(m, "w5");
      if (t === "") throw new Fault("a vehicle was sent to the wrapper outfeed, and nothing was there");
      return t;
    }
    default:
      return null;
  }
}
function lift(m, code) {
  const loc = locationByCode(code);
  const items = contents(m, code);
  switch (loc.kind) {
    case "room":
    case "drive-in":
      setContents(m, code, items.slice(0, -1));
      if (loc.kind === "room" && items.length === 1) m[`r${roomIndex(code)}Done`] = false;
      return;
    case "wrap-out":
      m.w5 = "";
      m.wt5 = 0;
      return;
    default:
      setContents(m, code, items.slice(1));
  }
}
var ROUTES = /* @__PURE__ */ new Map();
function routeOf(m, i) {
  const key2 = str3(m, v(i, "Rt"));
  let r = ROUTES.get(key2);
  if (!r) {
    r = key2 === "" ? [] : key2.split(".").map((s) => Number.parseInt(s, 10));
    ROUTES.set(key2, r);
  }
  return r;
}
var stateOf = (m, j) => str3(m, v(j, "S"));
var QUEUED_MS = 4e3;
var FOLLOW_MS = 600;
var PIVOT_BLOCK_MS = 1500;
var PLANNED_MS = 300;
function traffic(m, self) {
  const t = [];
  const add = (e, ms) => {
    t[e] = (t[e] ?? 0) + ms;
  };
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === self) continue;
    const s = stateOf(m, j);
    if (s === "drive") {
      add(num6(m, v(j, "E")), num6(m, v(j, "V")) === 0 ? QUEUED_MS : FOLLOW_MS);
      const rt = routeOf(m, j);
      for (let k = num6(m, v(j, "Ri")) + 1; k < rt.length; k++) add(rt[k], PLANNED_MS);
    } else if (pivoting(m, j)) {
      const pk = num6(m, v(j, "Pk"));
      const on = s === "enter" ? num6(m, v(j, "E")) : num6(m, v(j, "Xe"));
      add(on, PIVOT_BLOCK_MS);
      if (on !== nearLane(pk)) add(nearLane(pk), PIVOT_BLOCK_MS);
    }
  }
  return t;
}
function bayOccupied(m, bay, self) {
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j !== self && BAY_STATES.has(stateOf(m, j)) && num6(m, v(j, "Pk")) === bay) return true;
  }
  return false;
}
function bookedByOther(m, bay, self) {
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j !== self && stateOf(m, j) !== "off" && num6(m, v(j, "Res")) === bay) return j;
  }
  return -1;
}
function mayBook(m, i, bay) {
  if (num6(m, v(i, "Want")) !== bay) {
    m[v(i, "Want")] = bay;
    m[v(i, "WantT")] = num6(m, "tMs");
  }
  if (bookedByOther(m, bay, i) >= 0) return false;
  const mine = num6(m, v(i, "WantT"));
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === i || num6(m, v(j, "Want")) !== bay || bayFor(m, j) !== bay) continue;
    if (stateOf(m, j) !== "exit") continue;
    const theirs = num6(m, v(j, "WantT"));
    if (theirs < mine || theirs === mine && j < i) return false;
  }
  return true;
}
function book(m, i, bay) {
  m[v(i, "Res")] = bay;
  m[v(i, "Want")] = -1;
}
function junctionTaken(m, junction, self) {
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j !== self && stateOf(m, j) !== "off" && num6(m, v(j, "Box")) === junction) return true;
  }
  return false;
}
var brake = (vel, to = 0) => Math.floor((vel * vel - to * to) / (2 * DECEL_MM_S2));
var allowed = (d, to = 0) => d <= 0 ? Math.min(to, 0) : Math.floor(Math.sqrt(2 * DECEL_MM_S2 * d + to * to));
function pivoting(m, j) {
  const s = stateOf(m, j);
  return s === "enter" || s === "exit" && num6(m, v(j, "T")) > 0;
}
function zoneOn(m, j, lane) {
  if (stateOf(m, j) === "drive") {
    if (num6(m, v(j, "Xc")) !== 1) return -1;
    const bay = bayFor(m, j);
    return nearLane(bay) === lane ? bayPos(bay, lane) : -1;
  }
  if (!pivoting(m, j)) return -1;
  const pk = num6(m, v(j, "Pk"));
  const on = stateOf(m, j) === "enter" ? num6(m, v(j, "E")) : num6(m, v(j, "Xe"));
  if (on === lane || on !== nearLane(pk) && nearLane(pk) === lane) return bayPos(pk, lane);
  return -1;
}
function firstObstacle(m, self, edge, from) {
  let best = Infinity;
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === self) continue;
    const s = stateOf(m, j);
    if (s === "drive") {
      if (num6(m, v(j, "E")) === edge) {
        const p = num6(m, v(j, "Pos"));
        if (p > from) best = Math.min(best, p - VEHICLE_REAR_MM);
      }
      const at = zoneOn(m, j, edge);
      if (at >= 0 && at > from) best = Math.min(best, at - ZONE_MM);
    } else if (pivoting(m, j)) {
      const at = zoneOn(m, j, edge);
      if (at >= 0 && at > from) best = Math.min(best, at - ZONE_MM);
    }
  }
  return best;
}
function comingOnto(m, j, lane) {
  const rt = routeOf(m, j);
  const ri = num6(m, v(j, "Ri"));
  const here = DC_EDGES[rt[ri]];
  if (here.kind !== "lane") return here.next[0] === lane;
  return num6(m, v(j, "Box")) >= 0 && rt[ri + 2] === lane;
}
function clearToPullOut(m, self, bay, lane) {
  const near = nearLane(bay);
  if (!stretchClear(m, self, lane, bayPos(bay, lane))) return false;
  return lane === near || stretchClear(m, self, near, bayPos(bay, near));
}
function stretchClear(m, self, lane, at) {
  const lo = at - ZONE_MM - GAP_MM;
  const hi = at + ZONE_MM + GAP_MM;
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === self) continue;
    const s = stateOf(m, j);
    if (s === "drive") {
      if (num6(m, v(j, "E")) === lane) {
        const p = num6(m, v(j, "Pos"));
        if (p - VEHICLE_REAR_MM < hi && p + VEHICLE_FRONT_MM > lo) return false;
        const vel = num6(m, v(j, "V"));
        if (p + VEHICLE_FRONT_MM <= lo && vel > 0 && brake(vel) + GAP_MM > lo - p - VEHICLE_FRONT_MM) return false;
        if (p < at && num6(m, v(j, "Xc")) === 1 && bayPos(bayFor(m, j), lane) > lo) return false;
      } else if (lo < LANDING_MM + 2e3 && comingOnto(m, j, lane)) {
        return false;
      }
      const z = zoneOn(m, j, lane);
      if (z >= 0 && z - ZONE_MM < hi && z + ZONE_MM > lo) return false;
    } else if (pivoting(m, j)) {
      const z = zoneOn(m, j, lane);
      if (z >= 0 && z - ZONE_MM < hi && z + ZONE_MM > lo) return false;
    }
  }
  return true;
}
var DETOUR_MS = 6e3;
var ALT_EXIT_MS = 2e3;
var MAX_PATIENCE_MS = 12e3;
function swapping(m, i, pk, target) {
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === i || stateOf(m, j) !== "exit" || num6(m, v(j, "Pk")) !== target) continue;
    if (bayFor(m, j) === pk) return true;
  }
  return false;
}
var LANDING_MM = VEHICLE_REAR_MM + VEHICLE_FRONT_MM + GAP_MM;
var CLAIM_MM = 800;
function canTakeJunction(m, i, rt, k, ds, limit, bay) {
  const e = DC_EDGES[rt[k]];
  if (junctionTaken(m, e.junction, i)) return false;
  const beyond = rt[k + 1];
  if (firstObstacle(m, i, beyond, -1) < LANDING_MM) return false;
  if (k + 1 === rt.length - 1 && num6(m, v(i, "Res")) !== bay) {
    if (!mayBook(m, i, bay)) return false;
    book(m, i, bay);
  }
  return limit >= ds + e.len + VEHICLE_REAR_MM;
}
function canClaimCrossing(m, i, bay, lane, goal) {
  if (!stretchClear(m, i, nearLane(bay), bayPos(bay, nearLane(bay)))) return false;
  const onLane = num6(m, v(i, "E")) === lane;
  if (firstObstacle(m, i, lane, onLane ? num6(m, v(i, "Pos")) : -1) < goal + VEHICLE_FRONT_MM + GAP_MM) return false;
  const lo = goal - VEHICLE_REAR_MM - GAP_MM;
  const hi = goal + VEHICLE_FRONT_MM + GAP_MM;
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j === i || stateOf(m, j) === "off") continue;
    const z = zoneOn(m, j, lane);
    if (z >= 0 && z - ZONE_MM < hi && z + ZONE_MM > lo) return false;
  }
  return true;
}
function waitFor(m, i, what) {
  const w = num6(m, v(i, "Wait")) + SUB_MS5;
  m[v(i, "Wait")] = w;
  if (w >= STALL_MS) {
    const leg = str3(m, v(i, "Leg"));
    const where = leg === "src" ? locationByCode(num6(m, v(i, "From")))?.name : leg === "dst" ? locationByCode(num6(m, v(i, "To")))?.name : leg === "chg" ? "the charger" : "its parking bay";
    throw new Fault(`vehicle ${i + 1} has been ${what} ${where} for ${STALL_MS / 1e3} s`, {
      cause: "stalled"
    });
  }
}
function stepDrive(m, i) {
  const rt = routeOf(m, i);
  let ri = num6(m, v(i, "Ri"));
  let pos = num6(m, v(i, "Pos"));
  const vel = num6(m, v(i, "V"));
  const bay = bayFor(m, i);
  const last = rt.length - 1;
  const goal = bayPos(bay, rt[last]);
  const here = DC_EDGES[rt[ri]];
  const box = num6(m, v(i, "Box"));
  if (box >= 0 && here.kind === "lane" && here.from === box && pos >= VEHICLE_REAR_MM) m[v(i, "Box")] = -1;
  let toGoal = goal - pos;
  for (let k = ri; k < last; k++) toGoal += DC_EDGES[rt[k]].len;
  const busy = bayOccupied(m, bay, i) || bookedByOther(m, bay, i) >= 0;
  let limit = busy ? Math.max(0, toGoal - (goal - waitPoint(m, i, rt[last], goal))) : toGoal;
  const crossing = rt[last] === farLane(bay);
  if (crossing && num6(m, v(i, "Xc")) !== 1 && !busy && toGoal <= LOOKAHEAD_MM) {
    const mine = num6(m, v(i, "Res")) === bay;
    if (canClaimCrossing(m, i, bay, rt[last], goal) && (mine || mayBook(m, i, bay))) {
      if (!mine) book(m, i, bay);
      m[v(i, "Xc")] = 1;
    }
  }
  const laden = str3(m, v(i, "Load")) !== "";
  let cap = Math.min(
    vel + ACCEL_MM_S_STEP,
    here.kind === "left" || here.kind === "right" ? here.vmax : laden ? VMAX_LADEN_MM_S : VMAX_MM_S
  );
  let ds = -pos;
  for (let k = ri; k <= last && ds < LOOKAHEAD_MM; k++) {
    const e = DC_EDGES[rt[k]];
    if (k > ri && e.kind !== "lane") {
      const stopAt = ds - VEHICLE_FRONT_MM;
      if (num6(m, v(i, "Box")) !== e.junction) {
        if (stopAt > brake(vel) + CLAIM_MM || !canTakeJunction(m, i, rt, k, ds, limit, bay)) {
          limit = Math.min(limit, stopAt);
          break;
        }
        m[v(i, "Box")] = e.junction;
      }
      if (e.kind !== "straight") cap = Math.min(cap, allowed(ds, e.vmax));
    }
    const ob = firstObstacle(m, i, e.id, k === ri ? pos : -1);
    if (ob < Infinity) limit = Math.min(limit, ds + ob - VEHICLE_FRONT_MM - GAP_MM);
    ds += e.len;
  }
  let speed = Math.min(cap, allowed(limit));
  if (speed < VCREEP_MM_S && limit > 0) speed = Math.min(VCREEP_MM_S, Math.max(cap, speed));
  const acc = num6(m, v(i, "Rem")) + (limit > 0 ? speed : 0);
  let stepMm = Math.floor(acc / 100);
  let rem = acc - stepMm * 100;
  if (stepMm >= limit) {
    stepMm = Math.max(0, limit);
    speed = 0;
    rem = 0;
  }
  if (stepMm === 0) {
    m[v(i, "V")] = limit > 0 ? speed : 0;
    m[v(i, "Rem")] = rem;
    if (limit > 0) return;
    if (ri === last && pos === goal && !busy) {
      const near = nearLane(bay);
      if (rt[last] !== near) {
        if (num6(m, v(i, "Xc")) !== 1 && num6(m, v(i, "Res")) === bay && canClaimCrossing(m, i, bay, rt[last], goal)) {
          m[v(i, "Xc")] = 1;
        }
        if (num6(m, v(i, "Xc")) !== 1 || !stretchClear(m, i, near, bayPos(bay, near))) {
          if (num6(m, v(i, "Wait")) >= DETOUR_MS) {
            planTo(m, i, rt[last], pos, near);
            m[v(i, "Wait")] = 0;
            return;
          }
          waitFor(m, i, "waiting to cross into");
          return;
        }
      }
      m[v(i, "Xc")] = 0;
      m[v(i, "Want")] = -1;
      m[v(i, "S")] = "enter";
      m[v(i, "Pk")] = bay;
      m[v(i, "T")] = 0;
      m[v(i, "V")] = 0;
      m[v(i, "Wait")] = 0;
      m[v(i, "Res")] = -1;
      m[v(i, "Box")] = -1;
      return;
    }
    waitFor(m, i, busy ? "queued for a busy bay on its way to" : "held up in traffic on its way to");
    return;
  }
  pos += stepMm;
  while (ri < last && pos >= DC_EDGES[rt[ri]].len) {
    pos -= DC_EDGES[rt[ri]].len;
    ri++;
  }
  m[v(i, "Pos")] = pos;
  m[v(i, "Ri")] = ri;
  m[v(i, "E")] = rt[ri];
  m[v(i, "V")] = speed;
  m[v(i, "Rem")] = rem;
  m[v(i, "Wait")] = 0;
  drain(m, i, stepMm);
}
function planTo(m, i, start, pos, lane = -1) {
  const bay = bayFor(m, i);
  const jam = traffic(m, i);
  let r = lane < 0 ? routeToBay(start, pos, bay, jam) : route(start, pos, lane, bayPos(bay, lane), jam);
  m[v(i, "Res")] = -1;
  if (num6(m, v(i, "Want")) !== bay) m[v(i, "Want")] = -1;
  const immediate = r.edges.length === 1 || r.edges.length === 2 && DC_EDGES[start].kind !== "lane";
  if (immediate) {
    if (mayBook(m, i, bay)) {
      book(m, i, bay);
    } else {
      const lane2 = r.edges[r.edges.length - 1] === nearLane(bay) ? farLane(bay) : nearLane(bay);
      r = route(start, pos, lane2, bayPos(bay, lane2), jam);
    }
  }
  m[v(i, "Rt")] = r.edges.join(".");
  m[v(i, "Ri")] = 0;
  m[v(i, "Xc")] = 0;
}
function replan(m, i) {
  planTo(m, i, routeOf(m, i)[num6(m, v(i, "Ri"))], num6(m, v(i, "Pos")));
}
function waitPoint(m, self, lane, goal) {
  let p = goal - WAIT_BACK_MM;
  for (let pass = 0; pass < MAX_FLEET; pass++) {
    let moved = false;
    for (let j = 0; j < MAX_FLEET; j++) {
      if (j === self || !BAY_STATES.has(stateOf(m, j))) continue;
      const pk = num6(m, v(j, "Pk"));
      if (nearLane(pk) !== lane && farLane(pk) !== lane) continue;
      const q = bayPos(pk, lane);
      if (q >= goal) continue;
      if (p - VEHICLE_REAR_MM - GAP_MM < q + ZONE_MM && p + VEHICLE_FRONT_MM + GAP_MM > q - ZONE_MM) {
        p = q - ZONE_MM - VEHICLE_FRONT_MM - GAP_MM;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return p;
}
function wanted(m, bay, self) {
  for (let j = 0; j < MAX_FLEET; j++) {
    if (j !== self && stateOf(m, j) === "drive" && bayFor(m, j) === bay) return true;
  }
  return false;
}
function idle(m, i) {
  if (bool3(m, v(i, "ChgNext"))) return false;
  const s = str3(m, v(i, "S"));
  const leg = str3(m, v(i, "Leg"));
  return s === "park" || (s === "drive" || s === "exit") && leg === "home";
}
function tripCost(m, i, bay) {
  if (stateOf(m, i) === "drive") return routeToBay(routeOf(m, i)[num6(m, v(i, "Ri"))], num6(m, v(i, "Pos")), bay).cost;
  const pk = num6(m, v(i, "Pk"));
  return pk === bay ? 0 : bayRoute(pk, bay).cost;
}
function freeVehicles(m) {
  let n = 0;
  for (let i = 0; i < fleetSize(m); i++) if (idle(m, i)) n++;
  return n;
}
function isPickable(m, code) {
  return builtLocations(m).has(code) && (locationByCode(code)?.pick ?? -1) >= 0;
}
function isDroppable(m, code) {
  return builtLocations(m).has(code) && (locationByCode(code)?.drop ?? -1) >= 0 && code !== 70;
}
function mailbox(m, outputs, regs) {
  const req = outputs[DC_OUT.request] === true;
  if (!req) {
    m.ack = false;
    m.nak = false;
    return;
  }
  if (bool3(m, "ack") || bool3(m, "nak")) return;
  const from = regs[DC_CMD.from] ?? 0;
  const to = regs[DC_CMD.to] ?? 0;
  const fleet = fleetSize(m);
  if (from === 0 && to === 70 && builtLocations(m).has(70)) {
    let pick2 = -1;
    for (let i = 0; i < fleet; i++) {
      if (charging(m, i)) continue;
      if (pick2 < 0 || num6(m, v(i, "Batt")) < num6(m, v(pick2, "Batt"))) pick2 = i;
    }
    if (pick2 < 0) return;
    if (idle(m, pick2)) assign(m, pick2, "chg", 0, 70, -1);
    else m[v(pick2, "ChgNext")] = true;
    m.ack = true;
    return;
  }
  if (from === to || !isPickable(m, from) || !isDroppable(m, to)) {
    m.nak = true;
    return;
  }
  const src = locationByCode(from).pick;
  let pick = -1;
  let best = Infinity;
  for (let i = 0; i < fleet; i++) {
    if (!idle(m, i)) continue;
    const d = tripCost(m, i, src);
    if (d < best) {
      best = d;
      pick = i;
    }
  }
  if (pick < 0) return;
  const asn = bool3(m, "asn") && locationByCode(to)?.kind === "dock-out" ? regs[DC_CMD.asnCode] ?? 0 : -1;
  if (bool3(m, `callOn${to}`)) {
    const call = num6(m, `call${to}`);
    if (call === 0) return;
    if (Math.trunc(asn / 100) !== call) {
      throw new Fault(
        `${locationByCode(to).name} was calling for ${DC_PRODUCTS[call]} and was promised ${asn} instead`
      );
    }
    m[`call${to}`] = 0;
    m[`call${to}T`] = CALL_GAP_MS;
  }
  assign(m, pick, "src", from, to, asn);
  m.ack = true;
}
function charging(m, i) {
  return bool3(m, v(i, "ChgNext")) || str3(m, v(i, "Leg")) === "chg";
}
function assign(m, i, leg, from, to, asn) {
  m[v(i, "Leg")] = leg;
  m[v(i, "From")] = from;
  m[v(i, "To")] = to;
  m[v(i, "Asn")] = asn;
  const s = str3(m, v(i, "S"));
  if (s === "park") {
    m[v(i, "S")] = "exit";
    m[v(i, "T")] = 0;
  } else if (s === "drive") {
    replan(m, i);
  }
}
function drain(m, i, mm) {
  if (!bool3(m, "battery")) return;
  let acc = num6(m, v(i, "Bmm")) + mm;
  let batt = num6(m, v(i, "Batt"));
  while (acc >= BATTERY_MM_PER_UNIT && batt > 0) {
    acc -= BATTERY_MM_PER_UNIT;
    batt -= 1;
  }
  m[v(i, "Bmm")] = acc;
  m[v(i, "Batt")] = batt;
  if (batt <= 0) throw new Fault(`vehicle ${i + 1} ran its battery flat on the road`, { cause: "flat" });
}
function stepVehicle(m, i) {
  const state = str3(m, v(i, "S"));
  const leg = str3(m, v(i, "Leg"));
  const t = num6(m, v(i, "T")) + SUB_MS5;
  if (bool3(m, v(i, "ChgNext")) && (state === "park" || (state === "drive" || state === "exit") && leg === "home")) {
    m[v(i, "ChgNext")] = false;
    m[v(i, "Leg")] = "chg";
    if (state === "park") {
      m[v(i, "S")] = "exit";
      m[v(i, "T")] = 0;
    } else if (state === "drive") {
      replan(m, i);
    }
    return;
  }
  switch (state) {
    case "off":
      return;
    // Park at last position, the policy real fleet managers default to: an idle
    // vehicle stays in the bay it last worked in until another vehicle heads for
    // that bay, and only then goes home. The difference is a round trip every
    // time a program collects a pallet it has just set down for a check.
    case "park": {
      const pk = num6(m, v(i, "Pk"));
      if (pk === DEPOT_BAYS[i] || !wanted(m, pk, i)) return;
      m[v(i, "Leg")] = "home";
      m[v(i, "S")] = "exit";
      m[v(i, "T")] = 0;
      return;
    }
    case "drive":
      stepDrive(m, i);
      return;
    // Pivot on the lane, then reverse in, fork first.
    case "enter":
      if (t < (num6(m, v(i, "E")) === nearLane(num6(m, v(i, "Pk"))) ? ENTER_MS : ENTER_FAR_MS)) {
        m[v(i, "T")] = t;
        return;
      }
      m[v(i, "T")] = 0;
      m[v(i, "E")] = -1;
      m[v(i, "S")] = leg === "home" ? "park" : leg === "chg" ? "charge" : "hold";
      if (leg === "home") m[v(i, "Leg")] = "";
      return;
    case "hold": {
      const ready = leg === "src" ? canPick(m, num6(m, v(i, "From")), num6(m, v(i, "To"))) !== null : canDrop(m, num6(m, v(i, "To")), str3(m, v(i, "Load")), num6(m, v(i, "Asn")));
      if (!ready) {
        waitFor(m, i, leg === "src" ? "waiting to pick at" : "waiting to set down at");
        return;
      }
      m[v(i, "S")] = "work";
      m[v(i, "T")] = 0;
      m[v(i, "Wait")] = 0;
      return;
    }
    case "work": {
      if (t < FORK_MS2) {
        m[v(i, "T")] = t;
        return;
      }
      if (leg === "src") {
        const from = num6(m, v(i, "From"));
        const token = canPick(m, from, num6(m, v(i, "To")));
        if (token === null) {
          m[v(i, "S")] = "hold";
          m[v(i, "T")] = 0;
          return;
        }
        lift(m, from);
        m[v(i, "Load")] = token;
        m[v(i, "Leg")] = "dst";
      } else {
        const to = num6(m, v(i, "To"));
        const token = str3(m, v(i, "Load"));
        if (!canDrop(m, to, token, num6(m, v(i, "Asn")))) {
          m[v(i, "S")] = "hold";
          m[v(i, "T")] = 0;
          return;
        }
        drop(m, to, token);
        m[v(i, "Load")] = "";
        m[v(i, "Leg")] = "";
        m[v(i, "From")] = 0;
        m[v(i, "To")] = 0;
        m[v(i, "Asn")] = -1;
        if (locationByCode(to)?.kind !== "room") {
          m[v(i, "S")] = "park";
          m[v(i, "T")] = 0;
          return;
        }
        m[v(i, "Leg")] = "home";
      }
      m[v(i, "S")] = "exit";
      m[v(i, "T")] = 0;
      return;
    }
    // Still in the bay until the way out is clear; then forward out, onto the
    // near lane or across it to the far one, and a pivot onto the new heading.
    case "exit": {
      const pk = num6(m, v(i, "Pk"));
      const target = bayFor(m, i);
      if (num6(m, v(i, "T")) === 0) {
        if (target === pk && leg !== "") {
          m[v(i, "S")] = leg === "home" ? "park" : leg === "chg" ? "charge" : "hold";
          if (leg === "home") m[v(i, "Leg")] = "";
          return;
        }
        let prefer = num6(m, v(i, "Xp"));
        if (prefer < 0) {
          const jam = traffic(m, i);
          const best = bayToBay(pk, target, -1, jam);
          const alt = bayToBay(pk, target, best.exit === nearLane(pk) ? farLane(pk) : nearLane(pk), jam);
          prefer = best.exit;
          m[v(i, "Xp")] = prefer;
          m[v(i, "Xd")] = alt.cost - best.cost;
        }
        const other = prefer === nearLane(pk) ? farLane(pk) : nearLane(pk);
        const extra = num6(m, v(i, "Xd"));
        const patience = Math.min(MAX_PATIENCE_MS, Math.max(DETOUR_MS, extra));
        const lanes = extra <= ALT_EXIT_MS || num6(m, v(i, "Wait")) >= patience || swapping(m, i, pk, target) ? [prefer, other] : [prefer];
        let out6 = -1;
        for (const lane2 of lanes) {
          const direct = (lane2 === nearLane(target) || lane2 === farLane(target)) && bayPos(target, lane2) >= bayPos(pk, lane2);
          if (direct && !mayBook(m, i, target)) continue;
          if (direct && bayOccupied(m, target, i) && waitPoint(m, i, lane2, bayPos(target, lane2)) < bayPos(pk, lane2)) continue;
          if (!clearToPullOut(m, i, pk, lane2)) continue;
          if (direct) book(m, i, target);
          out6 = lane2;
          break;
        }
        if (out6 < 0) {
          waitFor(m, i, "waiting to pull out on its way to");
          return;
        }
        m[v(i, "Xe")] = out6;
        m[v(i, "T")] = SUB_MS5;
        m[v(i, "Wait")] = 0;
        return;
      }
      const lane = num6(m, v(i, "Xe"));
      if (t < (lane === nearLane(pk) ? EXIT_NEAR_MS : EXIT_FAR_MS)) {
        m[v(i, "T")] = t;
        return;
      }
      const at = bayPos(pk, lane);
      m[v(i, "S")] = "drive";
      m[v(i, "E")] = lane;
      m[v(i, "Pos")] = at;
      m[v(i, "V")] = 0;
      m[v(i, "Rem")] = 0;
      planTo(m, i, lane, at);
      m[v(i, "Pk")] = -1;
      m[v(i, "Xe")] = -1;
      m[v(i, "Xp")] = -1;
      m[v(i, "T")] = 0;
      return;
    }
    case "charge": {
      let acc = t;
      let batt = num6(m, v(i, "Batt"));
      while (acc >= CHARGE_MS_PER_UNIT && batt < BATTERY_FULL) {
        acc -= CHARGE_MS_PER_UNIT;
        batt += 1;
      }
      m[v(i, "Batt")] = batt;
      m[v(i, "T")] = acc;
      if (batt >= BATTERY_FULL) {
        m[v(i, "Leg")] = "";
        m[v(i, "S")] = "park";
        m[v(i, "T")] = 0;
      }
    }
  }
}
function stepInbound(m) {
  for (const dock of [1, 2]) {
    const schedule = split(str3(m, `in${dock}`));
    if (schedule.length === 0) continue;
    const timer2 = num6(m, `a${dock}T`) - SUB_MS5;
    if (timer2 > 0) {
      m[`a${dock}T`] = timer2;
      continue;
    }
    m[`a${dock}T`] = 0;
    const items = contents(m, dock);
    if (items.length >= DOCK_CAP) {
      const wait = num6(m, `a${dock}Wait`) + SUB_MS5;
      m[`a${dock}Wait`] = wait;
      if (wait >= BLOCK_MS) {
        throw new Fault(`IN${dock} stayed full for ${BLOCK_MS / 1e3} s and the truck could not unload`, {
          cause: "blocked"
        });
      }
      continue;
    }
    const [next, ...rest] = schedule;
    const p = parsePallet(`${next}n0`);
    if (RIPENING_PRODUCTS.has(p.product) && builtLocations(m).has(21)) p.ripe = "g";
    setContents(m, dock, [...items, formatPallet(p)]);
    m[`in${dock}`] = join(rest);
    m[`a${dock}T`] = num6(m, `in${dock}Every`, num6(m, "inEvery"));
    m[`a${dock}Wait`] = 0;
    m.received = num6(m, "received") + 1;
  }
}
function stepQa(m) {
  const items = contents(m, 10);
  if (items.length === 0) return;
  const p = parsePallet(items[0]);
  if (p.qa !== "P" && p.qa !== "F") return;
  const t = num6(m, "qaT") + SUB_MS5;
  m.qaT = t;
  if (t < QA_MS) return;
  p.qa = p.qa === "P" ? "p" : "f";
  setContents(m, 10, [formatPallet(p)]);
}
function routeFor(m, product) {
  const table = str3(m, "routes").split(",").map((s) => Number.parseInt(s, 10));
  return table[product - 1] ?? 0;
}
function stepWrapper(m) {
  for (let k = 0; k <= 5; k++) {
    if (str3(m, `w${k}`) !== "") m[`wt${k}`] = num6(m, `wt${k}`) + SUB_MS5;
  }
  for (let k = 4; k >= 0; k--) {
    const token = str3(m, `w${k}`);
    if (token === "" || str3(m, `w${k + 1}`) !== "") continue;
    const dwell = k === 3 ? WRAP_MS : ZONE_MS;
    if (num6(m, `wt${k}`) < dwell) continue;
    if (k === 4 && parsePallet(token).label === 0) continue;
    m[`w${k + 1}`] = token;
    m[`wt${k + 1}`] = 0;
    m[`w${k}`] = "";
    m[`wt${k}`] = 0;
  }
}
function atLabeler(m) {
  const token = str3(m, "w4");
  return token !== "" && num6(m, "wt4") >= ZONE_MS && parsePallet(token).label === 0;
}
function printLabel(m, door) {
  if (!atLabeler(m)) return;
  const p = parsePallet(str3(m, "w4"));
  const want = routeFor(m, p.product);
  if (door !== 61 && door !== 62) {
    throw new Fault(`the labeler was asked to print for dock ${door}, which does not exist`);
  }
  if (door !== want) {
    throw new Fault(`${describe(p)} was labeled for ${door === 61 ? "OUT1" : "OUT2"}; it ships from ${want === 61 ? "OUT1" : "OUT2"}`);
  }
  p.label = door === 61 ? 1 : 2;
  m.w4 = formatPallet(p);
}
function inDoorway(m, code) {
  const stop = locationByCode(code).drop;
  for (let i = 0; i < MAX_FLEET; i++) {
    const s = str3(m, v(i, "S"));
    if (s !== "park" && s !== "drive" && s !== "off" && num6(m, v(i, "Pk")) === stop) return true;
  }
  return false;
}
function stepRooms(m, outputs) {
  for (const r of [1, 2]) {
    const code = r === 1 ? 21 : 22;
    const cmd = outputs[r === 1 ? DC_OUT.door1 : DC_OUT.door2] === true;
    const door = num6(m, `r${r}Door`);
    const next = cmd ? Math.min(DOOR_MS, door + SUB_MS5) : Math.max(0, door - SUB_MS5);
    if (next < door && inDoorway(m, code)) {
      throw new Fault(`R${r}'s door was closed on a vehicle in its doorway`);
    }
    m[`r${r}Door`] = next;
    if (bool3(m, `r${r}Run`)) {
      if (next > 0) {
        throw new Fault(`R${r}'s door opened in the middle of its ripening cycle and the batch spoiled`, {
          cause: "spoiled"
        });
      }
      const t = num6(m, `r${r}T`) + SUB_MS5;
      m[`r${r}T`] = t;
      if (t >= RIPEN_MS) {
        setContents(
          m,
          code,
          contents(m, code).map((tok) => formatPallet({ ...parsePallet(tok), ripe: "r" }))
        );
        m[`r${r}Run`] = false;
        m[`r${r}Done`] = true;
      }
    }
  }
}
function startRooms(m, outputs) {
  for (const r of [1, 2]) {
    const code = r === 1 ? 21 : 22;
    const on = outputs[r === 1 ? DC_OUT.start1 : DC_OUT.start2] === true;
    const was = bool3(m, `r${r}Prev`);
    m[`r${r}Prev`] = on;
    if (!on || was || bool3(m, `r${r}Run`) || contents(m, code).length === 0) continue;
    if (num6(m, `r${r}Door`) > 0) throw new Fault(`R${r} was started with its door open`);
    m[`r${r}Run`] = true;
    m[`r${r}T`] = 0;
    m[`r${r}Done`] = false;
  }
}
function stepTrucks(m) {
  for (const d of [61, 62]) {
    const state = str3(m, `t${d}`);
    if (state === "open" || state === "none") continue;
    const t = num6(m, `t${d}T`) - SUB_MS5;
    if (state === "away") {
      if (t > 0) {
        m[`t${d}T`] = t;
        continue;
      }
      const queue2 = split(str3(m, `trucks${d}`).replaceAll(";", ","));
      if (queue2.length === 0) {
        m[`t${d}`] = "done";
        continue;
      }
      const [order, ...rest] = queue2;
      m[`trucks${d}`] = rest.join(";");
      m[`o${d}`] = order;
      m[`k${d}`] = 0;
      m[`t${d}`] = "docked";
      m[`t${d}T`] = TRUCK_MS;
      setContents(m, d, []);
      const lines = order.split("").map((c) => `${d}${c}`);
      m.feed = join([...split(str3(m, "feed")), ...lines]);
      continue;
    }
    if (state === "docked") {
      const order = truckOrder(m, d);
      if (num6(m, `k${d}`) >= order.length) {
        m.trucksOut = num6(m, "trucksOut") + 1;
        m[`t${d}`] = "away";
        m[`t${d}T`] = TRUCK_GAP_MS2;
        continue;
      }
      if (t <= 0) {
        throw new Fault(`the truck at ${d === 61 ? "OUT1" : "OUT2"} missed its slot half loaded`, { cause: "late" });
      }
      m[`t${d}T`] = t;
    }
  }
}
function stepCalls(m) {
  for (const d of [61, 62]) {
    if (!bool3(m, `callOn${d}`) || num6(m, `call${d}`) !== 0) continue;
    const queue2 = split(str3(m, `calls${d}`));
    if (queue2.length === 0) continue;
    const t = num6(m, `call${d}T`) - SUB_MS5;
    if (t > 0) {
      m[`call${d}T`] = t;
      continue;
    }
    m[`call${d}`] = Number.parseInt(queue2[0], 10);
    m[`calls${d}`] = join(queue2.slice(1));
    m[`call${d}T`] = 0;
  }
}
function stepLineFeed(m, outputs) {
  const on = outputs[DC_OUT.lineAck] === true;
  const was = bool3(m, "prevLineAck");
  m.prevLineAck = on;
  if (on && !was) m.feed = join(split(str3(m, "feed")).slice(1));
}
function sensors3(m, declared) {
  const bits = {};
  const regs = {};
  const qa = contents(m, 10);
  const qaPallet = qa.length > 0 ? parsePallet(qa[0]) : null;
  const qaDone = qaPallet !== null && (qaPallet.qa === "p" || qaPallet.qa === "f");
  const line = split(str3(m, "feed"))[0] ?? "";
  const allBits = {
    [DC_IN.ack]: bool3(m, "ack"),
    [DC_IN.nak]: bool3(m, "nak"),
    [DC_IN.vehicleFree]: freeVehicles(m) > 0,
    [DC_IN.in1]: contents(m, 1).length > 0,
    [DC_IN.in2]: contents(m, 2).length > 0,
    [DC_IN.qaBusy]: qaPallet !== null,
    [DC_IN.qaDone]: qaDone,
    [DC_IN.qaPass]: qaDone && qaPallet?.qa === "p",
    [DC_IN.infeedClear]: str3(m, "w0") === "",
    [DC_IN.atLabeler]: atLabeler(m),
    [DC_IN.outfeedReady]: str3(m, "w5") !== "",
    [DC_IN.truck1]: str3(m, "t61") === "docked" || str3(m, "t61") === "open",
    [DC_IN.truck2]: str3(m, "t62") === "docked" || str3(m, "t62") === "open",
    [DC_IN.door1Open]: num6(m, "r1Door") >= DOOR_MS,
    [DC_IN.door2Open]: num6(m, "r2Door") >= DOOR_MS,
    [DC_IN.ripe1]: bool3(m, "r1Done") && contents(m, 21).length > 0,
    [DC_IN.ripe2]: bool3(m, "r2Done") && contents(m, 22).length > 0,
    [DC_IN.lineReady]: line !== "",
    [DC_IN.door1Shut]: num6(m, "r1Door") === 0,
    [DC_IN.door2Shut]: num6(m, "r2Door") === 0,
    [DC_IN.doorway1Clear]: !inDoorway(m, 21),
    [DC_IN.doorway2Clear]: !inDoorway(m, 22),
    [DC_IN.charging]: Array.from({ length: fleetSize(m) }, (_, i) => charging(m, i)).some(Boolean)
  };
  const allRegs = {
    [DC_REG.qaCode]: qaDone && qaPallet ? palletCode(qaPallet) : 0,
    [DC_REG.freeVehicles]: freeVehicles(m),
    [DC_REG.lineDock]: line === "" ? 0 : Number.parseInt(line.slice(0, 2), 10),
    [DC_REG.lineProduct]: line === "" ? 0 : Number.parseInt(line.slice(2), 10),
    [DC_REG.quarantine]: contents(m, 11).length,
    [DC_REG.call1]: num6(m, "call61"),
    [DC_REG.call2]: num6(m, "call62"),
    [DC_REG.lines1]: str3(m, "t61") === "docked" ? truckOrder(m, 61).length : 0,
    [DC_REG.lines2]: str3(m, "t62") === "docked" ? truckOrder(m, 62).length : 0
  };
  for (const code of [21, 22, 31, 32, 33, 41, 42, 43]) allRegs[DC_REG.count(code)] = contents(m, code).length;
  for (const code of [61, 62]) allRegs[DC_REG.count(code)] = num6(m, `k${code}`);
  for (let i = 0; i < MAX_FLEET; i++) allRegs[DC_REG.battery(i + 1)] = Math.trunc(num6(m, v(i, "Batt")) / 10);
  for (let p = 1; p <= 4; p++) allRegs[DC_REG.route(p)] = routeFor(m, p);
  for (const [k, val] of Object.entries(allBits)) if (declared.has(k)) bits[k] = val;
  for (const [k, val] of Object.entries(allRegs)) if (declared.has(k)) regs[k] = val;
  return { bits, regs };
}
function stocktake(m) {
  const regs = {};
  for (const entry of split(str3(m, "stocktake"))) {
    const [head, codeText] = entry.split(":");
    const h = Number.parseInt(head.slice(1), 10);
    const code = Number.parseInt(codeText, 10);
    const tokens = code === 50 ? [4, 3, 2, 1, 0].map((k) => str3(m, `w${k}`)).filter((t) => t !== "" && parsePallet(t).label === 0) : contents(m, code);
    const items = tokens.map(parsePallet);
    regs[`D${h}`] = items.length;
    items.forEach((p, k) => {
      regs[`D${h + 1 + k}`] = palletCode(p);
    });
  }
  return regs;
}
var DECLARED = /* @__PURE__ */ new WeakMap();
function declaredOf(devices) {
  let set5 = DECLARED.get(devices);
  if (!set5) {
    set5 = new Set(devices.map((d) => d.address));
    DECLARED.set(devices, set5);
  }
  return set5;
}
function step(ctx) {
  const m = { ...ctx.machine };
  settle(m);
  const declared = declaredOf(ctx.devices);
  if (ctx.dtMs === 0) {
    const { bits: bits2, regs: regs2 } = sensors3(m, declared);
    return { machine: m, derivedInputs: bits2, derivedRegisters: { ...regs2, ...stocktake(m) } };
  }
  if (!bool3(m, "jam")) {
    try {
      startRooms(m, ctx.outputs);
      stepLineFeed(m, ctx.outputs);
      if (ctx.outputs[DC_OUT.print] === true && !bool3(m, "prevPrint")) {
        printLabel(m, ctx.registers[DC_CMD.labelDoor] ?? 0);
      }
      m.prevPrint = ctx.outputs[DC_OUT.print] === true;
      const total = num6(m, "rem") + ctx.dtMs;
      const subs = Math.floor(total / SUB_MS5);
      m.rem = total - subs * SUB_MS5;
      const fleet = fleetSize(m);
      for (let k = 0; k < subs; k++) {
        m.tMs = num6(m, "tMs") + SUB_MS5;
        mailbox(m, ctx.outputs, ctx.registers);
        stepInbound(m);
        stepQa(m);
        stepWrapper(m);
        stepRooms(m, ctx.outputs);
        stepTrucks(m);
        stepCalls(m);
        for (let i = 0; i < fleet; i++) stepVehicle(m, i);
      }
    } catch (err) {
      if (!(err instanceof Fault)) throw err;
      m.jam = true;
      m.jamReason = err.message;
      const cause = err.cause;
      if (cause === "stalled" || cause === "blocked" || cause === "late" || cause === "flat") m[cause] = true;
    }
  }
  const { bits, regs } = sensors3(m, declared);
  return { machine: m, derivedInputs: bits, derivedRegisters: regs };
}
var distribution = {
  id: "distribution",
  init: (_devices) => init(),
  step
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/processes/index.ts
function primeProcess(process, machine, devices, inputs) {
  const res = process.step({ outputs: {}, inputs, registers: {}, machine, devices, dtMs: 0 });
  return { derivedInputs: res.derivedInputs ?? {}, derivedRegisters: res.derivedRegisters ?? {} };
}
var passthrough = {
  id: "passthrough",
  init: () => ({}),
  step: ({ machine }) => ({ machine })
};
var conveyor = {
  id: "conveyor",
  init: () => ({ pos: 0, present: true }),
  step: ({ outputs, machine, devices, dtMs }) => {
    const travelMs = 2e3;
    const detectFrom = 0.45;
    const detectTo = 0.6;
    const belt = devices.find((d) => d.widget === "motor");
    const sensor = devices.find((d) => d.widget === "sensor");
    let pos = typeof machine.pos === "number" ? machine.pos : 0;
    const present = machine.present !== false;
    if (belt && outputs[belt.address] && present) {
      pos = Math.min(1, pos + dtMs / travelMs);
    }
    const derivedInputs = {};
    if (sensor) {
      derivedInputs[sensor.address] = present && pos >= detectFrom && pos <= detectTo;
    }
    return { machine: { pos, present }, derivedInputs };
  }
};
var num7 = (v2, fallback = 0) => typeof v2 === "number" ? v2 : fallback;
var DRILL_CLAMP_MS = 400;
var DRILL_RELEASE_MS = 300;
var DRILL_FEED_MS = 800;
var DRILL_RETRACT_MS = 400;
var DRILL_PUSH_MS = 500;
var DRILL_PUSH_RETRACT_MS = 300;
var DRILL_SPINUP_MS = 600;
var DRILL_COAST_MS = 900;
var DRILL_GATE_MS = 250;
var DRILL_INFEED_MS = 700;
var DRILL_DWELL_MS = 800;
var DRILL_STOCK = ["alu", "steel", "alu", "alu", "steel", "alu", "alu", "steel"];
var drillHas = (devices, address) => devices.some((d) => d.address === address);
var drill = {
  id: "drill",
  init: (devices) => {
    const base = {
      clamp: 0,
      drill: 0,
      push: 0,
      spinning: false,
      warning: false,
      done: false,
      jam: false
    };
    if (drillHas(devices, "Y5")) Object.assign(base, { speed: 0 });
    if (drillHas(devices, "Y6")) Object.assign(base, { gate: 0, gateOpen: false });
    if (drillHas(devices, "X5")) {
      Object.assign(base, {
        part: "none",
        drilled: false,
        dwell: 0,
        feedT: 0,
        fedIndex: 0,
        good: 0,
        scrap: 0,
        bad: 0
      });
    }
    return base;
  },
  step: ({ outputs, machine, devices, dtMs }) => {
    const hasSpindle = drillHas(devices, "Y5");
    const hasHomeSensors = drillHas(devices, "X10");
    const hasFeeder = drillHas(devices, "X5");
    const hasMetal = drillHas(devices, "X6");
    const hasGate = drillHas(devices, "Y6");
    let jam = machine.jam === true;
    let jamReason = typeof machine.jamReason === "string" ? machine.jamReason : "";
    const trip = (reason) => {
      if (!jam) jamReason = reason;
      jam = true;
    };
    const dt = jam ? 0 : dtMs;
    const clampCmd = outputs["Y0"] === true;
    const feedCmd = outputs["Y1"] === true;
    const pushCmd = outputs["Y4"] === true;
    const spinCmd = hasSpindle ? outputs["Y5"] === true : feedCmd;
    const gateCmd = hasGate && outputs["Y6"] === true;
    const prevClamp = num7(machine.clamp);
    const prevFeed = num7(machine.drill);
    const prevPush = num7(machine.push);
    const clamp6 = clampCmd ? Math.min(1, prevClamp + dt / DRILL_CLAMP_MS) : Math.max(0, prevClamp - dt / DRILL_RELEASE_MS);
    const speed = spinCmd ? Math.min(1, num7(machine.speed) + dt / DRILL_SPINUP_MS) : Math.max(0, num7(machine.speed) - dt / DRILL_COAST_MS);
    let part = typeof machine.part === "string" ? machine.part : "none";
    if (!jam) {
      const advancing = feedCmd && prevFeed < 1;
      if (advancing && clamp6 < 1) {
        trip("the feed was driving the bit down into a part the clamp was not holding, so the bit snapped");
      } else if (hasSpindle && advancing && speed < 1) {
        trip("the feed was driving the bit down before the spindle was up to full speed, so the bit snapped");
      } else if (hasSpindle && advancing && hasFeeder && part !== "alu") {
        trip(
          part === "steel" ? "the bit was fed into hardened steel, which this machine cannot drill" : "the bit was fed down onto an empty fixture"
        );
      } else if (hasHomeSensors && pushCmd && prevFeed > 0) {
        trip("the eject pusher ran across the drill head before it was fully back up, shearing the bit off");
      }
    }
    const move = jam ? 0 : dt;
    const feed = feedCmd ? Math.min(1, prevFeed + move / DRILL_FEED_MS) : Math.max(0, prevFeed - move / DRILL_RETRACT_MS);
    const pushBlocked = hasSpindle && clamp6 >= 1;
    let push = prevPush;
    if (pushCmd) {
      if (!pushBlocked) push = Math.min(1, prevPush + move / DRILL_PUSH_MS);
    } else {
      push = Math.max(0, prevPush - move / DRILL_PUSH_RETRACT_MS);
    }
    const gate = gateCmd ? Math.min(1, num7(machine.gate) + move / DRILL_GATE_MS) : Math.max(0, num7(machine.gate) - move / DRILL_GATE_MS);
    let drilled = machine.drilled === true;
    let dwell = num7(machine.dwell);
    let feedT = num7(machine.feedT);
    let fedIndex = num7(machine.fedIndex);
    let good = num7(machine.good);
    let scrap = num7(machine.scrap);
    let bad = num7(machine.bad);
    if (hasFeeder) {
      if (part === "none" && clamp6 <= 0 && push <= 0) {
        feedT += move;
        if (feedT >= DRILL_INFEED_MS) {
          part = hasMetal ? DRILL_STOCK[fedIndex % DRILL_STOCK.length] : "alu";
          fedIndex += 1;
          feedT = 0;
          drilled = false;
          dwell = 0;
        }
      } else if (part !== "none") {
        feedT = 0;
      }
    }
    if (feed >= 1 && speed >= 1 && (!hasFeeder || part === "alu")) {
      dwell += move;
      if (dwell >= DRILL_DWELL_MS) drilled = true;
    }
    if (hasFeeder && prevPush < 1 && push >= 1 && part !== "none") {
      if (gateCmd) {
        if (part === "steel") scrap += 1;
        else bad += 1;
      } else if (part === "alu" && drilled) {
        good += 1;
      } else {
        bad += 1;
      }
      part = "none";
      drilled = false;
      dwell = 0;
      feedT = 0;
    }
    const next = {
      clamp: clamp6,
      drill: feed,
      push,
      jamReason,
      spinning: hasSpindle ? speed > 0 : feedCmd,
      warning: outputs["Y2"] === true,
      // Whichever completion lamp the puzzle wires drives the green stack light.
      done: outputs["Y3"] === true || outputs["Y7"] === true,
      jam
    };
    if (hasSpindle) next.speed = speed;
    if (hasGate) {
      next.gate = gate;
      next.gateOpen = gateCmd;
    }
    if (hasFeeder) {
      Object.assign(next, { part, drilled, dwell, feedT, fedIndex, good, scrap, bad });
    }
    if (hasMetal) next.mixedStock = true;
    const derivedInputs = { X2: clamp6 >= 1, X3: feed >= 1, X4: push >= 1 };
    if (hasHomeSensors) {
      derivedInputs.X10 = feed <= 0;
      derivedInputs.X11 = push <= 0;
    }
    if (hasFeeder) derivedInputs.X5 = part !== "none";
    if (hasMetal) derivedInputs.X6 = part === "steel";
    if (hasSpindle) derivedInputs.X7 = speed >= 1;
    return { machine: next, derivedInputs };
  }
};
var press = {
  id: "press",
  init: () => ({ ram: 0 }),
  step: ({ outputs, machine, dtMs }) => {
    const advanceMs = 600;
    const retractMs = 400;
    const advancing = outputs["Y0"] === true;
    let ram = num7(machine.ram);
    ram = advancing ? Math.min(1, ram + dtMs / advanceMs) : Math.max(0, ram - dtMs / retractMs);
    return { machine: { ram }, derivedInputs: { X3: ram >= 1 } };
  }
};
var elevator = {
  id: "elevator",
  init: () => ({ pos: 1, dir: 0 }),
  step: ({ outputs, machine, dtMs }) => {
    const floorMs = 1e3;
    let pos = num7(machine.pos, 1);
    const up = outputs["Y0"] === true;
    const down = outputs["Y1"] === true;
    let dir = 0;
    if (up && !down) {
      pos = Math.min(3, pos + dtMs / floorMs);
      dir = 1;
    } else if (down && !up) {
      pos = Math.max(1, pos - dtMs / floorMs);
      dir = -1;
    }
    const eps = 0.03;
    return {
      machine: { pos, dir },
      derivedInputs: {
        X3: Math.abs(pos - 1) < eps,
        X4: Math.abs(pos - 2) < eps,
        X5: Math.abs(pos - 3) < eps
      }
    };
  }
};
function elevator5HasDoor(devices) {
  return devices.some((d) => d.address === "Y2");
}
var elevator5 = {
  id: "elevator5",
  init: (devices) => ({ pos: 1, dir: 0, door: elevator5HasDoor(devices) ? 0 : 1 }),
  step: ({ outputs, machine, devices, dtMs }) => {
    const floorMs = 900;
    const doorMs = 500;
    const eps = 0.02;
    const hasDoor = elevator5HasDoor(devices);
    let door = num7(machine.door, hasDoor ? 0 : 1);
    if (hasDoor) {
      const openCmd = outputs["Y2"] === true;
      door = openCmd ? Math.min(1, door + dtMs / doorMs) : Math.max(0, door - dtMs / doorMs);
    } else {
      door = 1;
    }
    const doorClosed = !hasDoor || door <= eps;
    let pos = num7(machine.pos, 1);
    const up = outputs["Y0"] === true && outputs["Y1"] !== true && doorClosed;
    const down = outputs["Y1"] === true && outputs["Y0"] !== true && doorClosed;
    let dir = 0;
    if (up) {
      pos = Math.min(5, pos + dtMs / floorMs);
      dir = 1;
    } else if (down) {
      pos = Math.max(1, pos - dtMs / floorMs);
      dir = -1;
    }
    const derivedInputs = {
      X10: Math.abs(pos - 1) < eps,
      X11: Math.abs(pos - 2) < eps,
      X12: Math.abs(pos - 3) < eps,
      X13: Math.abs(pos - 4) < eps,
      X14: Math.abs(pos - 5) < eps
    };
    if (hasDoor) {
      derivedInputs.X15 = door >= 1 - eps;
      derivedInputs.X16 = door <= eps;
    }
    return { machine: { pos, dir, door }, derivedInputs };
  }
};
var PACK_ACTUATORS = [
  { cmd: "Y0", inS: "X0", outS: "X1", ms: 600, key: "push2" },
  { cmd: "Y1", inS: "X2", outS: "X3", ms: 600, key: "push4" },
  { cmd: "Y2", inS: "X4", outS: "X5", ms: 900, key: "lift" },
  { cmd: "Y3", inS: "X6", outS: "X7", ms: 600, key: "push16a" },
  { cmd: "Y4", inS: "X10", outS: "X11", ms: 600, key: "push16b" },
  { cmd: "Y5", inS: "X12", outS: "X13", ms: 300, key: "backstop" }
];
var PACK_PUSHER_NAMES = {
  push2: "2-pack pusher",
  push4: "4-pack pusher",
  push16a: "16-pack pusher",
  push16b: "out-feed pusher"
};
var PACK_EPS = 0.02;
var LANE_FEED_MS = 1200;
var LANE_QUEUE_POS = 0.5;
var LANE_BLOCKED_CAP = 0.8;
var PACK_LANES = [
  { lead: "laneA1", next: "laneA2", carry: "carryA", atStop: "X14", inQueue: "X16" },
  { lead: "laneB1", next: "laneB2", carry: "carryB", atStop: "X15", inQueue: "X17" }
];
function packHasBracket(devices) {
  return devices.some((d) => d.address === "Y5");
}
function packHasLift(devices) {
  return devices.some((d) => d.address === "Y2");
}
var OUTFEED_MS = 3e3;
var packaging = {
  id: "packaging",
  init: () => ({
    push2: 0,
    push4: 0,
    lift: 0,
    push16a: 0,
    push16b: 0,
    backstop: 0,
    // Lane positions 0..1 (1 = at the stop); negative = not yet on the belt.
    // The machine starts EMPTY, and lane B trails lane A so the very first
    // pair demonstrably does NOT line up at the same instant.
    laneA1: 0,
    laneA2: -0.55,
    laneB1: -0.25,
    laneB2: -0.8,
    // Boxes riding a mid-stroke pusher plate (delivered at end of stroke).
    carryA: false,
    carryB: false,
    carry4: 0,
    carry16a: 0,
    carry16b: 0,
    // Section box counts along the line, and finished 16-packs shipped.
    sec2: 0,
    liftLoad: 0,
    sec3: 0,
    sec4: 0,
    finished: 0,
    ship: 1,
    jam: false
  }),
  step: ({ outputs, inputs, machine, devices, dtMs }) => {
    const m = { ...machine };
    const wasJammed = machine.jam === true;
    let jam = wasJammed;
    let jamReason = typeof machine.jamReason === "string" ? machine.jamReason : "";
    const trip = (reason) => {
      if (!jam) jamReason = reason;
      jam = true;
    };
    const hasBracket = packHasBracket(devices);
    const hasLift = packHasLift(devices);
    const dt = wasJammed ? 0 : dtMs;
    const pos = {};
    for (const a of PACK_ACTUATORS) {
      const prev = num7(machine[a.key]);
      let extend = outputs[a.cmd] === true;
      if (a.key === "lift" && prev <= PACK_EPS && num7(machine.push4) > PACK_EPS) extend = false;
      if (a.key === "backstop" && !hasBracket) extend = true;
      const next = extend ? Math.min(1, prev + dt / a.ms) : Math.max(0, prev - dt / a.ms);
      m[a.key] = next;
      pos[a.key] = { prev, next };
    }
    const strokeStarts = (k) => pos[k].prev <= PACK_EPS && pos[k].next > PACK_EPS;
    const strokeEnds = (k) => pos[k].prev < 1 - PACK_EPS && pos[k].next >= 1 - PACK_EPS;
    const strokeAborts = (k) => pos[k].prev > PACK_EPS && pos[k].next <= PACK_EPS;
    if (strokeStarts("push16b") && num7(m.sec4) > 0) {
      m.carry16b = num7(m.sec4);
      m.sec4 = 0;
    }
    if (strokeEnds("push16b") && num7(m.carry16b) > 0) {
      m.finished = num7(m.finished) + 1;
      m.ship = 0;
      m.carry16b = 0;
    }
    if (strokeStarts("push16a") && num7(m.sec3) > 0) {
      m.carry16a = num7(m.sec3);
      m.sec3 = 0;
    }
    if (strokeEnds("push16a") && num7(m.carry16a) > 0) {
      if (num7(m.backstop) <= PACK_EPS && num7(m.sec4) === 0) m.sec4 = num7(m.carry16a);
      else if (num7(m.backstop) > PACK_EPS) {
        trip("the 16-pack pusher swept the stack straight into the retaining bracket, which was still forward");
      } else {
        trip("the 16-pack pusher drove the stack into the pack still sitting in section 4");
      }
      m.carry16a = 0;
    }
    if (strokeEnds("lift") && num7(m.liftLoad) > 0) {
      if (hasBracket && num7(m.backstop) < 1 - PACK_EPS) {
        trip("the lift flipped its cartons over with nothing behind them, because the retaining bracket was not out");
      }
      m.sec3 = num7(m.sec3) + num7(m.liftLoad);
      m.liftLoad = 0;
      if (num7(m.sec3) > 16) trip("more than 16 boxes were flipped into section 3, overfilling the station");
    }
    if (strokeStarts("push4") && num7(m.sec2) > 0) {
      m.carry4 = num7(m.sec2);
      m.sec2 = 0;
    }
    if (strokeEnds("push4") && num7(m.carry4) > 0) {
      if (pos.lift.next <= PACK_EPS && (num7(m.liftLoad) === 0 || !hasLift)) m.liftLoad = num7(m.carry4);
      else if (pos.lift.next > PACK_EPS) {
        trip("the 4-pack pusher dumped its boxes against a lift that was not down at the bottom");
      } else {
        trip("the 4-pack pusher dumped its boxes onto a lift that was already loaded");
      }
      m.carry4 = 0;
    }
    if (strokeStarts("push2")) {
      for (const { lead, next, carry } of PACK_LANES) {
        if (num7(m[lead]) >= 1 - PACK_EPS) {
          m[carry] = true;
          m[lead] = num7(m[next]);
          m[next] = 0;
        }
      }
    }
    if (strokeEnds("push2") && (m.carryA === true || m.carryB === true)) {
      if (pos.push4.next > PACK_EPS) {
        trip("the 2-pack pusher ran while the 4-pack rod was still extended across its path");
      } else if (m.carryA !== m.carryB) {
        trip("the 2-pack pusher pushed a single box instead of a pair, so it went into section 2 askew");
      } else {
        m.sec2 = num7(m.sec2) + 2;
        if (num7(m.sec2) > 4) {
          trip("a third pair of boxes was pushed into section 2, which only holds four");
        }
      }
      m.carryA = false;
      m.carryB = false;
    }
    for (const k of ["push4", "push16a", "push16b"]) {
      const carryKey = k === "push4" ? "carry4" : k === "push16a" ? "carry16a" : "carry16b";
      if (strokeAborts(k) && num7(m[carryKey]) > 0) {
        trip(`the ${PACK_PUSHER_NAMES[k]} was recalled mid stroke and stranded its load between stations`);
        m[carryKey] = 0;
      }
    }
    if (strokeAborts("push2") && (m.carryA === true || m.carryB === true)) {
      trip("the 2-pack pusher was recalled mid stroke and stranded its boxes between stations");
      m.carryA = false;
      m.carryB = false;
    }
    const beltOn = inputs["X20"] !== false && !wasJammed;
    if (beltOn) {
      for (const { lead, next } of PACK_LANES) {
        const leadCap = pos.push2.next <= PACK_EPS ? 1 : LANE_BLOCKED_CAP;
        const leadPos = num7(m[lead]);
        if (leadPos < leadCap) m[lead] = Math.min(leadCap, leadPos + dtMs / LANE_FEED_MS);
        const nextPos = num7(m[next]);
        if (nextPos < LANE_QUEUE_POS) m[next] = Math.min(LANE_QUEUE_POS, nextPos + dtMs / LANE_FEED_MS);
      }
    }
    if (!wasJammed && num7(m.ship, 1) < 1) m.ship = Math.min(1, num7(m.ship) + dtMs / OUTFEED_MS);
    const derivedInputs = {};
    for (const a of PACK_ACTUATORS) {
      derivedInputs[a.inS] = pos[a.key].next <= PACK_EPS;
      derivedInputs[a.outS] = pos[a.key].next >= 1 - PACK_EPS;
    }
    for (const { lead, next, atStop, inQueue } of PACK_LANES) {
      derivedInputs[atStop] = num7(m[lead]) >= 1 - PACK_EPS;
      derivedInputs[inQueue] = num7(m[next]) >= LANE_QUEUE_POS - PACK_EPS;
    }
    m.jam = jam;
    m.jamReason = jamReason;
    return { machine: m, derivedInputs };
  }
};
function pickPlaceSlotCount(devices) {
  return [1, 2, 3, 4].filter((k) => devices.some((d) => d.address === `X${k}`)).length;
}
function pickPlaceHasInfeedSensor(devices) {
  return devices.some((d) => d.address === "X13");
}
function pickPlaceHasReset(devices) {
  return devices.some((d) => d.address === "Y5");
}
var PP_SWING_MS = 600;
var PP_REACH_DOWN_MS = 400;
var PP_REACH_UP_MS = 300;
var PP_GRIP_CLOSE_MS = 300;
var PP_GRIP_OPEN_MS = 250;
var PP_REFILL_MS = 3e3;
var PP_POS_EPS = 0.02;
function pickPlaceSlotAt(m, idx) {
  if (idx === 1) return m.slot1 === true;
  if (idx === 2) return m.slot2 === true;
  if (idx === 3) return m.slot3 === true;
  if (idx === 4) return m.slot4 === true;
  return false;
}
function pickPlaceSetSlotAt(m, idx, value) {
  if (idx === 1) m.slot1 = value;
  else if (idx === 2) m.slot2 = value;
  else if (idx === 3) m.slot3 = value;
  else if (idx === 4) m.slot4 = value;
}
var pickPlace = {
  id: "pickPlace",
  init: () => ({
    station: 0,
    dir: 0,
    reach: 0,
    grip: 0,
    carrying: false,
    infeedPart: true,
    refillT: 0,
    slot1: false,
    slot2: false,
    slot3: false,
    slot4: false,
    placed: 0,
    jam: false
  }),
  step: ({ outputs, devices, machine, dtMs }) => {
    const m = { ...machine };
    const slotCount = pickPlaceSlotCount(devices);
    const hasInfeedSensor = pickPlaceHasInfeedSensor(devices);
    const hasReset = pickPlaceHasReset(devices);
    let jam = machine.jam === true;
    let jamReason = typeof machine.jamReason === "string" ? machine.jamReason : "";
    const trip = (reason) => {
      if (!jam) jamReason = reason;
      jam = true;
    };
    const dt = jam ? 0 : dtMs;
    const prevReach = num7(machine.reach);
    const canSwing = prevReach <= PP_POS_EPS;
    const swingOut = outputs["Y0"] === true && outputs["Y1"] !== true && canSwing;
    const swingIn = outputs["Y1"] === true && outputs["Y0"] !== true && canSwing;
    let station = num7(machine.station);
    let dir = 0;
    if (swingOut) {
      station = Math.min(slotCount, station + dt / PP_SWING_MS);
      dir = 1;
    } else if (swingIn) {
      station = Math.max(0, station - dt / PP_SWING_MS);
      dir = -1;
    }
    const reachCmd = outputs["Y2"] === true;
    const reach = reachCmd ? Math.min(1, prevReach + dt / PP_REACH_DOWN_MS) : Math.max(0, prevReach - dt / PP_REACH_UP_MS);
    const prevGrip = num7(machine.grip);
    const gripCmd = outputs["Y3"] === true;
    const grip = gripCmd ? Math.min(1, prevGrip + dt / PP_GRIP_CLOSE_MS) : Math.max(0, prevGrip - dt / PP_GRIP_OPEN_MS);
    let infeedPart = machine.infeedPart !== false;
    let refillT = num7(machine.refillT);
    if (!hasInfeedSensor) {
      infeedPart = true;
      refillT = 0;
    } else if (!infeedPart) {
      refillT += dt;
      if (refillT >= PP_REFILL_MS) {
        infeedPart = true;
        refillT = 0;
      }
    }
    let carrying = machine.carrying === true;
    let placed = num7(machine.placed);
    const partPresentAt = (stationVal) => {
      const idx = Math.round(stationVal);
      if (Math.abs(stationVal - idx) > PP_POS_EPS) return false;
      return idx === 0 ? infeedPart : pickPlaceSlotAt(m, idx);
    };
    const justLeftBottom = prevReach >= 1 && reach < 1;
    if (justLeftBottom && prevGrip >= 1 && !carrying) {
      if (partPresentAt(station)) {
        carrying = true;
        const idx = Math.round(station);
        if (idx === 0) {
          infeedPart = false;
          refillT = 0;
        } else {
          pickPlaceSetSlotAt(m, idx, false);
        }
      }
    }
    const gripJustOpened = prevGrip > 0 && grip <= 0;
    if (gripJustOpened && carrying) {
      if (reach < 1) {
        trip("the gripper opened before the arm had reached down, dropping the part in mid air");
      } else {
        const idx = Math.round(station);
        if (idx === 0) {
          trip("the part was let go back at the infeed station instead of over a tray slot");
        } else if (pickPlaceSlotAt(m, idx)) {
          trip(`the part was placed into tray slot ${idx}, which was already full`);
        } else {
          pickPlaceSetSlotAt(m, idx, true);
          placed += 1;
        }
      }
      carrying = false;
    }
    if (hasReset && outputs["Y5"] === true && !carrying) {
      m.slot1 = false;
      m.slot2 = false;
      m.slot3 = false;
      m.slot4 = false;
      placed = 0;
    }
    const derivedInputs = {
      X0: Math.abs(station) <= PP_POS_EPS,
      X1: Math.abs(station - 1) <= PP_POS_EPS,
      X2: Math.abs(station - 2) <= PP_POS_EPS,
      X3: Math.abs(station - 3) <= PP_POS_EPS,
      X4: Math.abs(station - 4) <= PP_POS_EPS,
      X10: reach >= 1,
      X11: reach <= 0,
      X12: reach >= 1 && grip >= 1 && (carrying || partPresentAt(station)),
      X14: m.slot1 === true,
      X15: m.slot2 === true,
      X16: m.slot3 === true,
      X17: m.slot4 === true
    };
    const occupied = [m.slot1, m.slot2, m.slot3, m.slot4].slice(0, slotCount).filter((v2) => v2 === true).length;
    derivedInputs.X18 = slotCount > 0 && occupied >= slotCount;
    if (hasInfeedSensor) derivedInputs.X13 = infeedPart;
    m.station = station;
    m.dir = dir;
    m.reach = reach;
    m.grip = grip;
    m.carrying = carrying;
    m.infeedPart = infeedPart;
    m.refillT = refillT;
    m.placed = placed;
    m.jam = jam;
    m.jamReason = jamReason;
    return { machine: m, derivedInputs };
  }
};
var registry = /* @__PURE__ */ new Map([
  [passthrough.id, passthrough],
  [tank.id, tank],
  [axis.id, axis],
  [warehouse.id, warehouse],
  [factory.id, factory],
  [factoryLine.id, factoryLine],
  [distribution.id, distribution],
  [conveyor.id, conveyor],
  [drill.id, drill],
  [press.id, press],
  [packaging.id, packaging],
  [elevator.id, elevator],
  [elevator5.id, elevator5],
  [pickPlace.id, pickPlace]
]);
function getProcess(id) {
  return registry.get(id) ?? passthrough;
}
function registerProcess(model) {
  registry.set(model.id, model);
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/grade.ts
var CORRECTNESS_WEIGHT = 85;
var PAR_SLACK = 1.5;
function throughputScore(actual, par) {
  if (par <= 0) return 1;
  const worst = par * PAR_SLACK;
  if (actual <= par) return 1;
  if (actual >= worst) return 0;
  return (worst - actual) / (worst - par);
}
var GRADE_DT = 50;
function inBound(value, bound) {
  if (bound.min !== void 0 && value < bound.min) return false;
  if (bound.max !== void 0 && value > bound.max) return false;
  return true;
}
function simulateScenario(spec, program, scenario, dt, samples) {
  const engine = engineFor(spec, program, { rungDetail: samples !== void 0 });
  engine.reset();
  const process = getProcess(spec.processId);
  let machine = { ...plantAtStart(spec, process), ...scenario.initialMachine };
  const outDevs = outputDevices(spec);
  const analogDevs = analogDevices(spec);
  const inputs = {
    ...defaultInputs(spec.devices),
    ...scenario.initialInputs
  };
  const primed = primeProcess(process, machine, spec.devices, inputs);
  let derived = primed.derivedInputs;
  let derivedRegs = primed.derivedRegisters;
  let tMs = 0;
  let iaeCountMs = 0;
  let control;
  const stepResults = [];
  let jamOnset;
  const scanOnce = (stepIndex, stepLabel) => {
    engine.setInputs(inputs);
    engine.setInputs(derived);
    engine.setRegisters(derivedRegs);
    engine.scan(dt);
    tMs += dt;
    const outputs = {};
    for (const d of outDevs) outputs[d.address] = engine.getBit(d.address);
    const registers2 = {};
    for (const d of analogDevs) registers2[d.address] = engine.getRegister(d.address);
    const res = process.step({
      outputs,
      inputs,
      registers: registers2,
      machine,
      devices: spec.devices,
      dtMs: dt
    });
    machine = res.machine;
    derived = res.derivedInputs ?? {};
    derivedRegs = res.derivedRegisters ?? {};
    if (control) {
      const pv = derivedRegs[control.spec.device] ?? engine.getRegister(control.spec.device);
      const err = pv - control.spec.setpoint;
      iaeCountMs += Math.abs(err) * dt;
      const past = control.direction === 0 ? Math.abs(err) : control.direction * err;
      if (past > control.overshoot) control.overshoot = past;
      control.settledMs = Math.abs(err) <= control.spec.band ? control.settledMs + dt : 0;
      control.final = pv;
    }
    if (!jamOnset && machine.jam === true) {
      jamOnset = {
        tMs,
        stepIndex,
        stepLabel,
        reason: typeof machine.jamReason === "string" ? machine.jamReason : void 0
      };
    }
    if (samples) {
      const snap2 = engine.snapshot();
      samples.push({
        tMs,
        stepIndex,
        bits: snap2.bits,
        registers: snap2.registers,
        rungResults: engine.lastResults,
        machine
      });
    }
  };
  const unmet = (cond) => {
    const waits = [];
    for (const [addr, want] of Object.entries(cond.bits ?? {})) {
      if (engine.getBit(addr) !== want) waits.push(describeBitWait(addr, want, spec.devices));
    }
    for (const [key2, want] of Object.entries(cond.machine ?? {})) {
      if (machine[key2] !== want) waits.push(describeMachineWait(key2, want));
    }
    for (const [addr, bound] of Object.entries(cond.analog ?? {})) {
      if (!inBound(engine.getRegister(addr), bound)) {
        waits.push(describeAnalogWait(addr, bound, spec.devices));
      }
    }
    return waits;
  };
  scenario.steps.forEach((step2, stepIndex) => {
    Object.assign(inputs, step2.setInputs ?? {});
    const startSample = samples?.length ?? 0;
    const failures = [];
    if (step2.control) {
      const pv = engine.getRegister(step2.control.device);
      const gap = step2.control.setpoint - pv;
      control = {
        spec: step2.control,
        direction: gap > 0 ? 1 : gap < 0 ? -1 : 0,
        overshoot: 0,
        settledMs: 0,
        final: pv
      };
    } else {
      control = void 0;
    }
    if (step2.until) {
      const deadline = Math.max(1, Math.ceil(step2.holdMs / dt));
      let reached = false;
      for (let i = 0; i < deadline && !reached; i++) {
        scanOnce(stepIndex, step2.label);
        reached = unmet(step2.until).length === 0;
      }
      if (reached) {
        const settle2 = Math.ceil((step2.thenHoldMs ?? 0) / dt);
        for (let i = 0; i < settle2; i++) scanOnce(stepIndex, step2.label);
      } else {
        failures.push(describeTimeout(unmet(step2.until), step2.holdMs));
      }
    } else {
      const iterations = Math.max(1, Math.ceil(step2.holdMs / dt));
      for (let i = 0; i < iterations; i++) scanOnce(stepIndex, step2.label);
    }
    for (const [addr, expected] of Object.entries(step2.expect ?? {})) {
      const actual = engine.getBit(addr);
      if (actual !== expected) {
        failures.push(describeBitFailure(addr, expected, actual, spec.devices));
      }
    }
    for (const [addr, bound] of Object.entries(step2.expectAnalog ?? {})) {
      const actual = engine.getRegister(addr);
      if (!inBound(actual, bound)) {
        failures.push(describeAnalogFailure(addr, bound, actual, spec.devices));
      }
    }
    if (control) {
      const outcome = {
        settledMs: control.settledMs,
        overshoot: Math.max(0, control.overshoot),
        finalError: Math.abs(control.final - control.spec.setpoint),
        final: control.final
      };
      failures.push(...describeControlFailures(control.spec, outcome, spec.devices));
    }
    const onset = jamOnset ? { ...jamOnset, sameStep: jamOnset.stepIndex === stepIndex } : void 0;
    for (const [key2, expected] of Object.entries(step2.expectMachine ?? {})) {
      const actual = machine[key2];
      if (actual !== expected) {
        failures.push(describeMachineFailure(key2, expected, actual, onset));
      }
    }
    if (failures.length > 0 && onset && !("jam" in (step2.expectMachine ?? {}))) {
      failures.push(describeJamFailure(onset));
    }
    if (failures.length > 0) {
      const refused = describeOperationError(engine.opDiagnostics, isMultiPou(spec));
      if (refused) failures.push(refused);
    }
    stepResults.push({
      label: step2.label,
      startSample,
      checkSample: Math.max(startSample, (samples?.length ?? 0) - 1),
      passed: failures.length === 0,
      failures
    });
  });
  return { steps: stepResults, elapsedMs: tMs, iae: iaeCountMs / 1e3 };
}
function runScenario(spec, program, scenario, dt) {
  const { steps, elapsedMs, iae } = simulateScenario(spec, program, scenario, dt, void 0);
  return {
    name: scenario.name,
    passed: steps.every((s) => s.passed),
    steps: steps.map(({ label, passed, failures }) => ({ label, passed, failures })),
    elapsedMs,
    parMs: scenario.parMs,
    iae: scenario.parIae === void 0 ? void 0 : iae,
    parIae: scenario.parIae
  };
}
function gradeProgram(spec, program, opts = {}) {
  const dt = opts.dt ?? GRADE_DT;
  const scenarios = spec.scenarios.map((s) => runScenario(spec, program, s, dt));
  if (scenarios.length === 0) return { solved: false, score: 0, scenarios };
  const passedCount = scenarios.filter((s) => s.passed).length;
  const solved = passedCount === scenarios.length;
  const correctness = passedCount / scenarios.length;
  const timed = scenarios.filter((s) => s.parMs !== void 0 || s.parIae !== void 0);
  const efficiency = timed.length === 0 ? void 0 : timed.reduce(
    (sum, s) => sum + (s.parIae !== void 0 ? throughputScore(s.iae ?? 0, s.parIae) : throughputScore(s.elapsedMs, s.parMs)),
    0
  ) / timed.length;
  const throughput = solved ? efficiency ?? 1 : 0;
  const score = Math.round(
    CORRECTNESS_WEIGHT * correctness + (100 - CORRECTNESS_WEIGHT) * throughput
  );
  return { solved, score, scenarios, efficiency };
}
function traceScenario(spec, program, scenarioName, opts = {}) {
  const scenario = spec.scenarios.find((s) => s.name === scenarioName);
  if (!scenario) return void 0;
  const dt = opts.dt ?? GRADE_DT;
  const samples = [];
  const { steps } = simulateScenario(spec, program, scenario, dt, samples);
  return { scenarioName, dt, samples, steps };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/circuit/gradeWiring.ts
function gradeWiring(spec, wiring, opts = {}) {
  const dt = opts.dt ?? GRADE_DT;
  const scenarios = spec.scenarios.map((s) => runScenario2(spec, wiring, s, dt));
  const passedCount = scenarios.filter((s) => s.passed).length;
  const score = scenarios.length === 0 ? 0 : Math.round(passedCount / scenarios.length * 100);
  return { solved: passedCount === scenarios.length && scenarios.length > 0, score, scenarios };
}
function traceCabinetScenario(spec, wiring, scenarioName, opts = {}) {
  const scenario = spec.scenarios.find((s) => s.name === scenarioName);
  if (!scenario) return void 0;
  const dt = opts.dt ?? GRADE_DT;
  const samples = [];
  const steps = simulateScenario2(spec, wiring, scenario, dt, samples);
  return { scenarioName, dt, samples, steps };
}
function runScenario2(spec, wiring, scenario, dt) {
  const steps = simulateScenario2(spec, wiring, scenario, dt, void 0);
  return {
    name: scenario.name,
    passed: steps.every((s) => s.passed),
    steps: steps.map(({ label, passed, failures }) => ({ label, passed, failures })),
    // Cabinet steps are all fixed-duration, so the run length is known up front.
    // No cabinet puzzle declares a par, so this is reporting only.
    elapsedMs: scenario.steps.reduce((sum, s) => sum + Math.max(1, Math.ceil(s.holdMs / dt)) * dt, 0)
  };
}
function simulateScenario2(spec, wiring, scenario, dt, samples) {
  const sim = new CabinetSim(spec.cabinet, wiring);
  sim.reset();
  const inputs = {
    ...defaultInputs(spec.devices),
    ...scenario.initialInputs
  };
  let tMs = 0;
  return scenario.steps.map((step2, stepIndex) => {
    Object.assign(inputs, step2.setInputs ?? {});
    const iterations = Math.max(1, Math.ceil(step2.holdMs / dt));
    const startSample = samples?.length ?? 0;
    const stepFaults = /* @__PURE__ */ new Set();
    for (let i = 0; i < iterations; i++) {
      sim.setInputs(inputs);
      const result = sim.step(dt);
      tMs += dt;
      for (const f of result.faults) stepFaults.add(f);
      if (samples) samples.push({ tMs, stepIndex, result });
    }
    const failures = [];
    for (const [addr, expected] of Object.entries(step2.expect ?? {})) {
      const actual = sim.getBit(addr);
      if (actual !== expected) {
        failures.push(describeBitFailure(addr, expected, actual, spec.devices));
      }
    }
    const machine = sim.machine;
    for (const [key2, expected] of Object.entries(step2.expectMachine ?? {})) {
      const actual = machine[key2];
      if (actual !== expected) {
        failures.push(describeMachineFailure(key2, expected, actual));
      }
    }
    for (const f of stepFaults) if (!failures.includes(f)) failures.push(f);
    return { label: step2.label, startSample, passed: failures.length === 0, failures };
  });
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/symbolChoices.ts
function symbolChoicesFor(spec, project, pouId) {
  if ((spec.symbols ?? "off") === "off") return [];
  const out6 = [];
  const seen = /* @__PURE__ */ new Set();
  const push = (choice) => {
    const key2 = choice.name.trim().toLowerCase();
    if (key2 === "" || seen.has(key2)) return;
    seen.add(key2);
    out6.push(choice);
  };
  const pou = project.pous.find((p) => p.id === pouId);
  for (const decl2 of pou?.vars ?? []) {
    push({
      name: decl2.name,
      address: decl2.address,
      origin: "local",
      kind: addressKind(decl2.address) ?? "M",
      detail: decl2.comment
    });
  }
  for (const decl2 of project.globals ?? []) {
    push({
      name: decl2.name,
      address: decl2.address,
      origin: "global",
      kind: addressKind(decl2.address) ?? "M",
      detail: decl2.comment
    });
  }
  for (const device of spec.devices) {
    push({
      name: deviceSymbol(device),
      address: device.address,
      origin: "plant",
      kind: addressKind(device.address) ?? "X",
      detail: device.label,
      readOnly: device.io === "input" && !isAnalog(device)
    });
  }
  return out6;
}
function filterChoices(choices, query) {
  const q = query.trim().toLowerCase();
  if (q === "") return choices;
  const prefix = [];
  const contains = [];
  for (const choice of choices) {
    const name = choice.name.toLowerCase();
    if (name.startsWith(q)) prefix.push(choice);
    else if (name.includes(q) || choice.address.toLowerCase().startsWith(q)) contains.push(choice);
  }
  return [...prefix, ...contains];
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/validate.ts
var OPERAND_COUNT = {
  compare: 2,
  mov: 1,
  math: 2,
  pid: 2,
  sfwr: 1,
  sfrd: 1,
  pop: 1
};
var OPERAND_ROLE = {
  compare: ["left", "right"],
  mov: ["source"],
  math: ["first", "second"],
  pid: ["setpoint", "process value"],
  sfwr: ["value to store"],
  sfrd: ["register to read into"],
  pop: ["register to read into"]
};
var WRITES_OPERAND = /* @__PURE__ */ new Set(["sfrd", "pop"]);
var INDEX_GATE = "this puzzle has no index registers, so Z0-Z7 and indexed operands like D100Z0 are not available";
function checkWordOperands(el, where, errors, indexOk) {
  const want = OPERAND_COUNT[el.type] ?? 0;
  const roles = OPERAND_ROLE[el.type] ?? [];
  const got = el.operands ?? [];
  const expected = indexOk ? "D0-D9999, Z0-Z7, D100Z0 or K123" : "D0-D9999 or K123";
  const label = isQueueInstruction(el.type) ? QUEUE_MNEMONIC[el.type] : el.type;
  for (let i = 0; i < want; i++) {
    const raw = got[i];
    if (raw === void 0 || raw.trim() === "") {
      errors.push(`${where}: ${label} needs a ${roles[i] ?? `operand ${i + 1}`}`);
      continue;
    }
    const ref = parseValueOperand(raw);
    if (ref === null) {
      errors.push(`${where}: "${raw}" is not a register or a constant (expected ${expected})`);
    } else if (usesIndexRegister(ref) && !indexOk) {
      errors.push(`${where}: "${raw}": ${INDEX_GATE}`);
    } else if (usesIndexRegister(ref) && el.type === "pid") {
      errors.push(`${where}: a PID block takes plain registers, not "${raw}"`);
    } else if (ref.kind === "K" && WRITES_OPERAND.has(el.type)) {
      errors.push(`${where}: ${label} reads into a register, and "${raw}" is a constant`);
    }
  }
  if (isQueueInstruction(el.type)) {
    const n = el.preset;
    if (n === void 0 || !Number.isInteger(n) || n < 2 || n > QUEUE_MAX_N) {
      errors.push(
        `${where}: ${label} needs a table length between K2 and K${QUEUE_MAX_N} (the pointer plus the entries, so K5 holds four)`
      );
    }
  }
  if (el.type === "compare" && !COMPARE_OPS.includes(el.op)) {
    errors.push(`${where}: compare needs one of ${COMPARE_OPS.join(" ")}`);
  }
  if (el.type === "math" && !MATH_OPS.includes(el.op)) {
    errors.push(`${where}: math needs one of ${MATH_OPS.join(" ")}`);
  }
  if (el.type === "pid") {
    const p = el.pid;
    if (!p) {
      errors.push(`${where}: PID block has no tuning`);
    } else {
      if (p.kp <= 0) errors.push(`${where}: PID needs a gain greater than 0`);
      if (p.sampleMs <= 0) errors.push(`${where}: PID needs a sample time greater than 0`);
      if (p.outMax <= p.outMin) errors.push(`${where}: PID output range is empty`);
      if (p.ti < 0 || p.td < 0) errors.push(`${where}: PID times cannot be negative`);
    }
  }
}
var WORD_DEVICE = /* @__PURE__ */ new Set(["mov", "math", "pid", "sfwr", "sfrd", "pop"]);
function checkElement(el, where, errors, unresolved = false, indexOk = false) {
  if (el.type === "hwire") return;
  if (unresolved) return;
  if (isWordInstruction(el.type)) checkWordOperands(el, where, errors, indexOk);
  if (el.type === "compare") return;
  if (WORD_DEVICE.has(el.type)) {
    const target = parseWordTarget(el.device);
    if (target?.kind === "DZ" || target?.kind === "Z") {
      if (!indexOk) {
        errors.push(`${where}: "${el.device}": ${INDEX_GATE}`);
      } else if (target.kind === "DZ" && el.type === "pid") {
        errors.push(`${where}: a PID block writes a plain register, not "${el.device}"`);
      } else if (target.kind === "Z" && !allowedDeviceKinds(el.type).has("Z")) {
        errors.push(
          isQueueInstruction(el.type) ? `${where}: a queue's head is the data register its table starts at, not ${el.device}` : `${where}: ${el.type} cannot reference Z device (${el.device})`
        );
      }
      return;
    }
  }
  const ref = parseAddress(el.device);
  if (!ref) {
    errors.push(
      el.device.trim() === "" ? `${where}: ${el.type} has no device address yet` : `${where}: invalid device address "${el.device}"`
    );
    return;
  }
  if (ref.kind === "Z" && !indexOk) {
    errors.push(`${where}: "${el.device}": ${INDEX_GATE}`);
    return;
  }
  const kinds = allowedDeviceKinds(el.type);
  if (!kinds.has(ref.kind)) {
    errors.push(`${where}: ${el.type} cannot reference ${ref.kind} device (${el.device})`);
  }
  if ((el.type === "timer" || el.type === "counter") && (!el.preset || el.preset <= 0)) {
    errors.push(`${where}: ${el.type} ${el.device} needs a preset greater than 0`);
  }
}
var LAST_WRITER_WINS = /* @__PURE__ */ new Set(["coil-out", "timer", "counter", "pid"]);
function duplicateOutputWarnings(project, multi) {
  const sitesByDevice = /* @__PURE__ */ new Map();
  for (const pou of project.pous) {
    pou.rungs.forEach((rung6, ri) => {
      const seen = /* @__PURE__ */ new Set();
      for (const row of rung6.cells) {
        for (const el of row) {
          if (!el || !el.device || !LAST_WRITER_WINS.has(el.type) || seen.has(el.device)) continue;
          seen.add(el.device);
          const site = multi ? `${pou.name} rung ${ri + 1}` : `${ri + 1}`;
          const sites = sitesByDevice.get(el.device);
          if (sites) sites.push(site);
          else sitesByDevice.set(el.device, [site]);
        }
      }
    });
  }
  const warnings = [];
  for (const [device, sites] of sitesByDevice) {
    if (sites.length < 2) continue;
    warnings.push(
      `${device} is driven from ${multi ? "" : "rungs "}${sites.join(", ")} \u2014 only the last one takes effect each scan. Merge them into one rung (parallel rows joined by vertical links), or use SET/RST.`
    );
  }
  return warnings;
}
function checkWriteScope(pou, slot, errors) {
  if (!slot.owns || slot.owns.length === 0) return;
  const ranges = parseDeviceRanges(slot.owns);
  if (ranges.length === 0) return;
  const reported = /* @__PURE__ */ new Set();
  pou.rungs.forEach((rung6, ri) => {
    rung6.cells.forEach((row, r) => {
      row.forEach((el, c) => {
        if (!el || !isOutput(el.type) || !el.device) return;
        for (const address of writtenAddresses(el)) {
          if (reported.has(address) || inDeviceRanges(address, ranges)) continue;
          reported.add(address);
          errors.push(
            `${slot.name} rung ${ri + 1} @ r${r}c${c}: ${slot.name} may not write ${address}. It owns ${ranges.map(formatDeviceRange).join(", ")} \u2014 read another section's devices, but let that section drive them.`
          );
        }
      });
    });
  });
}
function writtenAddresses(el) {
  if (isQueueInstruction(el.type)) {
    const out6 = [];
    const head = staticBase(el.device);
    const n = el.preset ?? 0;
    if (head?.startsWith("D") && Number.isInteger(n)) {
      const h = Number.parseInt(head.slice(1), 10);
      for (let i = 0; i < Math.min(n, QUEUE_MAX_N); i++) out6.push(`D${h + i}`);
    }
    if (el.type !== "sfwr") {
      const into = staticBase(el.operands?.[0] ?? "");
      if (into) out6.push(into);
    }
    return out6;
  }
  const target = parseWordTarget(el.device);
  if (target?.kind === "DZ") return [`D${target.base}`];
  return [el.device];
}
function checkQueueTables(spec, project, multi, errors, warnings) {
  const tables = [];
  for (const pou of project.pous) {
    pou.rungs.forEach((rung6, ri) => {
      rung6.cells.forEach((row, r) => {
        row.forEach((el, c) => {
          if (!el || !isQueueInstruction(el.type)) return;
          const head = parseWordTarget(el.device);
          const n = el.preset;
          if (head?.kind !== "D" || n === void 0 || !Number.isInteger(n) || n < 2) return;
          const h = Number.parseInt(head.address.slice(1), 10);
          tables.push({ head: h, n, where: `${multi ? `${pou.name} ` : ""}rung ${ri + 1} @ r${r}c${c}`, el });
        });
      });
    });
  }
  if (tables.length === 0) return;
  const inTable = (address, t) => {
    const ref = parseAddress(address);
    return ref?.kind === "D" && ref.index >= t.head && ref.index <= t.head + t.n - 1;
  };
  const span = (t) => `D${t.head}-D${t.head + t.n - 1}`;
  const declared = [
    ...project.globals ?? [],
    ...project.pous.flatMap((pou) => pou.vars ?? [])
  ];
  const plantRegisters = spec.devices.filter((d) => parseAddress(d.address)?.kind === "D");
  const lengthByHead = /* @__PURE__ */ new Map();
  for (const t of tables) {
    const label = QUEUE_MNEMONIC[t.el.type];
    if (t.head + t.n - 1 > D_MAX) {
      errors.push(`${t.where}: ${label}'s table ${span(t)} runs past D${D_MAX}`);
      continue;
    }
    const operand = t.el.operands?.[0] ?? "";
    if (t.el.type !== "sfwr" && inTable(operand, t)) {
      errors.push(
        `${t.where}: ${label} reads into ${operand.toUpperCase()}, which is inside its own table ${span(t)}. Read into a register outside it.`
      );
    }
    if (t.el.type === "sfwr" && inTable(operand, t)) {
      warnings.push(
        `${t.where}: ${label} stores ${operand.toUpperCase()}, which is inside its own table ${span(t)}, so the value moves as the table does.`
      );
    }
    for (const d of plantRegisters) {
      if (inTable(d.address, t)) {
        errors.push(`${t.where}: ${label}'s table ${span(t)} covers ${d.label} (${d.address}).`);
      }
    }
    for (const v2 of declared) {
      if (inTable(v2.address, t)) {
        warnings.push(
          `${t.where}: ${label}'s table ${span(t)} covers the variable ${v2.name} (${v2.address}), so writing the queue changes it.`
        );
      }
    }
    const first = lengthByHead.get(t.head);
    if (!first) {
      lengthByHead.set(t.head, t);
    } else if (first.n !== t.n) {
      warnings.push(
        `${t.where}: the table at D${t.head} is K${t.n} long here but K${first.n} at ${first.where}. Use one length for one table.`
      );
    }
  }
}
function symbolErrors(issues, multi) {
  const out6 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const i of issues) {
    const dedupe = `${i.pouId}:${i.name}:${i.reason}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const where = `${multi ? `${i.pouName} ` : ""}rung ${i.rungIndex + 1} @ r${i.row}c${i.col}`;
    out6.push(
      i.reason === "undeclared" ? `${where}: "${i.name}" is not declared here. Add it to this program's variables, or to the globals if another program needs to see it too.` : `${where}: this puzzle is written in variables, so refer to ${i.name} by name. Declare one for it rather than addressing the device directly.`
    );
  }
  return out6;
}
function checkWritableOutputs(spec, project, players, errors) {
  const byAddress = new Map(spec.devices.map((d) => [d.address.toUpperCase(), d]));
  const ranges = spec.writableOutputs ? parseDeviceRanges(spec.writableOutputs) : null;
  const reported = /* @__PURE__ */ new Set();
  for (const pou of project.pous) {
    if (!players.has(pou.id)) continue;
    pou.rungs.forEach((rung6, ri) => {
      rung6.cells.forEach((row, r) => {
        row.forEach((el, c) => {
          if (!el || !isOutput(el.type) || !el.device) return;
          for (const address of writtenAddresses(el)) {
            const device = byAddress.get(address.toUpperCase());
            if (!device) continue;
            const site = `${pou.id}:${address}`;
            if (reported.has(site)) continue;
            const where = `${pou.name} rung ${ri + 1} @ r${r}c${c}`;
            if (device.io === "input") {
              reported.add(site);
              errors.push(
                `${where}: ${device.label} (${address}) is a field input. The plant drives it; a program can only read it.`
              );
              continue;
            }
            if (ranges && ranges.length > 0 && !inDeviceRanges(address, ranges)) {
              reported.add(site);
              errors.push(
                `${where}: this puzzle does not hand over ${device.label} (${address}). It may drive ${ranges.map(formatDeviceRange).join(", ")}.`
              );
            }
          }
        });
      });
    });
  }
}
function checkTasks(project, errors, warnings) {
  const known = new Set(project.pous.map((p) => p.id));
  const nameOf = new Map(project.pous.map((p) => [p.id, p.name]));
  const called = /* @__PURE__ */ new Map();
  for (const task of project.tasks) {
    if (task.intervalMs !== void 0) {
      if (!Number.isInteger(task.intervalMs) || task.intervalMs <= 0) {
        errors.push(`Task ${task.name}: interval must be a whole number of milliseconds`);
      } else if (task.intervalMs % GRADE_DT !== 0) {
        errors.push(
          `Task ${task.name}: a ${task.intervalMs} ms interval does not land on the ${GRADE_DT} ms scan. Use a multiple of ${GRADE_DT}.`
        );
      }
    }
    for (const pouId of task.pous) {
      if (!known.has(pouId)) {
        errors.push(`Task ${task.name} calls ${pouId}, which is not a program in this project`);
        continue;
      }
      const tasks = called.get(pouId);
      if (tasks) tasks.push(task.name);
      else called.set(pouId, [task.name]);
    }
  }
  for (const [pouId, tasks] of called) {
    if (tasks.length > 1) {
      errors.push(
        `${nameOf.get(pouId) ?? pouId} is called from ${tasks.join(" and ")} \u2014 a program runs in one task, or its timers advance twice a scan.`
      );
    }
  }
  for (const pou of project.pous) {
    if (!called.has(pou.id)) {
      warnings.push(`${pou.name} is not called from any task, so none of its rungs ever run.`);
    }
  }
}
function checkPou(pou, allowed2, prefix, maxRungs, errors, unresolved, indexOk = false) {
  if (maxRungs != null && pou.rungs.length > maxRungs) {
    errors.push(
      prefix === "" ? `Program uses ${pou.rungs.length} rungs but the limit is ${maxRungs}` : `${pou.name} uses ${pou.rungs.length} rungs but the limit is ${maxRungs}`
    );
  }
  pou.rungs.forEach((rung6, ri) => {
    let hasOutput = false;
    rung6.cells.forEach((row, r) => {
      row.forEach((el, c) => {
        if (!el) return;
        const where = `${prefix}rung ${ri + 1} @ r${r}c${c}`;
        if (!isConducting(el.type) && !isOutput(el.type)) {
          errors.push(`${where}: unknown element type`);
          return;
        }
        if (!allowed2.has(el.type)) {
          errors.push(`${where}: instruction ${el.type} is not allowed in this puzzle`);
        }
        if (isOutput(el.type)) hasOutput = true;
        checkElement(
          el,
          where,
          errors,
          unresolved?.has(`${pou.id}|${ri}|${r}|${c}`) === true,
          indexOk
        );
      });
    });
    if (!hasOutput) errors.push(`${prefix}rung ${ri + 1} has no output/coil`);
  });
}
function validateProgram(spec, doc) {
  const errors = [];
  const warnings = [];
  const allowed2 = new Set(spec.allowedInstructions);
  allowed2.add("hwire");
  const multi = isMultiPou(spec);
  const assembled = assembleProject(spec, doc);
  const slotById = new Map((spec.pous ?? []).map((slot) => [slot.id, slot]));
  validateDeclarations(spec, assembled, errors);
  const players = playerPouIds(spec, assembled);
  const { project, issues } = resolveProject(spec, assembled, players);
  errors.push(...symbolErrors(issues, multi));
  const unresolved = new Set(
    issues.filter((i) => i.reason === "undeclared").map((i) => `${i.pouId}|${i.rungIndex}|${i.row}|${i.col}`)
  );
  for (const pou of project.pous) {
    const slot = slotById.get(pou.id);
    checkPou(
      pou,
      allowed2,
      multi ? `${pou.name} ` : "",
      slot?.maxRungs ?? (multi ? void 0 : spec.maxRungs),
      errors,
      unresolved,
      spec.indexRegisters === true
    );
    if (slot?.editable) checkWriteScope(pou, slot, errors);
  }
  if (multi) {
    checkTasks(project, errors, warnings);
    if (spec.maxPous != null && project.pous.length > spec.maxPous) {
      errors.push(`This project has ${project.pous.length} programs but the limit is ${spec.maxPous}`);
    }
  }
  checkWritableOutputs(spec, project, players, errors);
  checkQueueTables(spec, project, multi, errors, warnings);
  warnings.push(...duplicateOutputWarnings(project, multi));
  return { valid: errors.length === 0, errors, warnings };
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/01-direct-control.ts
var directControl = {
  kind: "ladder",
  slug: "direct-control",
  title: "Direct Control",
  difficulty: "tutorial",
  order: 1,
  category: "basics",
  summary: "Wire a single input contact to a single output coil.",
  briefing: [
    "Welcome, technician. Your first job is the simplest control there is: make the",
    "RUN lamp follow the RUN switch. Both devices are already wired to the PLC, so",
    "the only thing missing is the program between them.",
    "",
    "## Equipment",
    "- X0 RUN SWITCH: a maintained toggle on the operator panel.",
    "- Y0 RUN LAMP: a green indicator beside it.",
    "",
    "## Sequence of operation",
    "1. Turn the switch ON. The lamp lights at once.",
    "2. Turn the switch OFF. The lamp goes dark at once.",
    "",
    "## Field notes",
    "- One rung does it: a normally-open contact addressed X0 in series with an output",
    "  coil addressed Y0.",
    "- The lamp holds no state of its own. It only ever mirrors the switch."
  ].join("\n"),
  hints: [
    "Click a cell, choose the normally-open contact, and address it X0.",
    "Put an output coil in the last column addressed Y0."
  ],
  devices: [
    { address: "X0", label: "Run Switch", io: "input", widget: "toggle" },
    { address: "Y0", label: "Run Lamp", io: "output", widget: "lamp", color: "#22c55e" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out"],
  maxRungs: 1,
  processId: "passthrough",
  scenarios: [
    {
      name: "Lamp follows the switch",
      steps: [
        { label: "Initially off", holdMs: 100, expect: { Y0: false } },
        { label: "Switch ON", setInputs: { X0: true }, holdMs: 100, expect: { Y0: true } },
        { label: "Switch OFF", setInputs: { X0: false }, holdMs: 100, expect: { Y0: false } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/02-seal-in.ts
var sealIn = {
  kind: "ladder",
  slug: "seal-in",
  title: "Start / Stop Seal-In",
  difficulty: "easy",
  order: 2,
  category: "basics",
  summary: "Latch a motor with momentary Start/Stop buttons using a seal-in contact.",
  briefing: [
    "A conveyor motor is started and stopped from two momentary push buttons. A",
    "momentary button only makes contact while it is held, so the program has to",
    "remember that the motor was started. This is the classic seal-in (hold-in)",
    "circuit, and almost every rung you write from here on is built on it.",
    "",
    "## Equipment",
    "- X0 START: momentary push button, normally open.",
    "- X1 STOP: momentary push button.",
    "- Y0 MOTOR: the contactor that runs the drive.",
    "",
    "## Sequence of operation",
    "1. Press START. The motor contactor Y0 pulls in.",
    "2. Release START. The motor keeps running: a normally-open Y0 contact in parallel",
    "   with the button holds the rung in.",
    "3. Press STOP. The rung breaks and the motor drops out.",
    "4. Release STOP. The motor stays off until START is pressed again.",
    "",
    "## Field notes",
    "- With no button touched, the motor must never start on its own.",
    "- STOP belongs in series with the whole start-and-seal group. Put it anywhere else",
    "  and the seal-in contact simply bypasses it."
  ].join("\n"),
  hints: [
    "Put X0 (NO) and Y0 (NO) in parallel using a vertical link.",
    "Place STOP (X1) as a normally-closed contact in series before the coil.",
    "The motor coil is Y0."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "Stop", io: "input", widget: "momentary" },
    { address: "Y0", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out"],
  maxRungs: 1,
  processId: "passthrough",
  scenarios: [
    {
      name: "Start latches and seals in",
      steps: [
        { label: "Idle", holdMs: 100, expect: { Y0: false } },
        { label: "Press Start", setInputs: { X0: true }, holdMs: 150, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 200, expect: { Y0: true } }
      ]
    },
    {
      name: "Stop drops the motor",
      steps: [
        { label: "Press Start", setInputs: { X0: true }, holdMs: 100, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 100, expect: { Y0: true } },
        { label: "Press Stop", setInputs: { X1: true }, holdMs: 100, expect: { Y0: false } },
        { label: "Release Stop", setInputs: { X1: false }, holdMs: 100, expect: { Y0: false } }
      ]
    },
    {
      name: "Motor stays off on its own",
      steps: [{ label: "No buttons", holdMs: 300, expect: { Y0: false } }]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/03-estop.ts
var eStop = {
  kind: "ladder",
  slug: "estop",
  title: "Emergency Stop",
  difficulty: "easy",
  order: 3,
  category: "basics",
  summary: "Add a normally-closed E-Stop to a seal-in motor circuit.",
  briefing: [
    "Safety upgrade on the same starter: an emergency stop is being added to the",
    "seal-in circuit from the previous work order.",
    "",
    "## Equipment",
    "- X0 START and X1 STOP: momentary push buttons, as before.",
    "- X2 E-STOP: maintained mushroom head, wired normally closed.",
    "- Y0 MOTOR: the motor contactor.",
    "",
    "## Sequence of operation",
    "1. With the mushroom released, START and STOP behave exactly as they did before.",
    "2. Hit the E-Stop. The motor drops out immediately, whatever the seal-in is doing.",
    "3. While the mushroom stays pressed, pressing START must do nothing at all.",
    "4. Twist the mushroom free, then press START. The motor runs again.",
    "",
    "## Interlocks and safety",
    "- Releasing the E-Stop must never restart the machine by itself. The operator has",
    "  to press START again.",
    "- The E-Stop is wired normally closed, so X2 reads ON while the circuit is healthy",
    '  and OFF the instant the mushroom is hit. Test for "healthy" with a normally-OPEN',
    "  X2 contact.",
    "- Wiring a safety device normally closed is what makes a cut wire look like a",
    "  pressed E-Stop rather than a healthy one."
  ].join("\n"),
  hints: [
    "Because the E-Stop is wired normally-closed, use a normally-OPEN X2 contact: it conducts while the E-Stop is healthy (X2 = ON).",
    "Keep the START/STOP seal-in from the previous puzzle and add X2 in series."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "Stop", io: "input", widget: "momentary" },
    { address: "X2", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "Y0", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out"],
  maxRungs: 1,
  processId: "passthrough",
  scenarios: [
    {
      name: "Normal run with healthy E-Stop",
      steps: [
        { label: "Press Start", setInputs: { X0: true }, holdMs: 120, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 120, expect: { Y0: true } },
        { label: "Press Stop", setInputs: { X1: true }, holdMs: 120, expect: { Y0: false } }
      ]
    },
    {
      name: "E-Stop drops the motor and blocks restart",
      steps: [
        { label: "Start motor", setInputs: { X0: true }, holdMs: 120, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 100, expect: { Y0: true } },
        { label: "Hit E-Stop", setInputs: { X2: false }, holdMs: 120, expect: { Y0: false } },
        {
          label: "Try to start while pressed",
          setInputs: { X0: true },
          holdMs: 120,
          expect: { Y0: false }
        },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 60 }
      ]
    },
    {
      name: "Runs again after E-Stop reset",
      initialInputs: { X2: false },
      steps: [
        { label: "E-Stop still pressed", holdMs: 100, expect: { Y0: false } },
        { label: "Release E-Stop", setInputs: { X2: true }, holdMs: 100, expect: { Y0: false } },
        { label: "Press Start", setInputs: { X0: true }, holdMs: 120, expect: { Y0: true } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/04-delayed-start.ts
var delayedStart = {
  kind: "ladder",
  slug: "delayed-start",
  title: "Delayed Start",
  difficulty: "medium",
  order: 4,
  category: "timers-counters",
  summary: "Sound a warning beacon, then start the motor after a 2-second timer.",
  briefing: [
    "A conveyor in a busy aisle has to warn anyone standing near it before it moves.",
    "Commission the two-stage start: beacon first, belt two seconds later.",
    "",
    "## Equipment",
    "- X0 START and X1 STOP: momentary push buttons.",
    "- Y1 WARNING BEACON: amber beacon over the drive end.",
    "- Y0 MOTOR: the conveyor drive.",
    "- M0 and T0: run latch and on-delay timer (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Press START. The run command seals in and the beacon Y1 lights at once.",
    "2. The timer T0 starts counting along with the beacon.",
    "3. After 2.0 seconds the motor Y0 starts. The beacon stays lit while it runs.",
    "4. Press STOP at any point in the cycle. Beacon, timer and motor drop together.",
    "",
    "## Field notes",
    "- Timer presets are counted in units of 100 ms, so K=20 = 2.0 s.",
    "- Drive the timer from the sealed-in run command, not from the button. A timer fed",
    "  straight off X0 resets the moment the operator lets go."
  ].join("\n"),
  hints: [
    "Rung 1: seal in a run command (X0 OR the run bit) AND normally-closed X1.",
    "Rung 2: drive the beacon Y1 and the timer T0 (preset K=20) from the run bit.",
    "Rung 3: a normally-open T0 contact drives the motor Y0."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "Stop", io: "input", widget: "momentary" },
    { address: "Y0", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Warning Beacon", io: "output", widget: "lamp", color: "#f59e0b" }
  ],
  registers: [
    { address: "M0", label: "Run latch", note: "seals in the start command" },
    { address: "T0", label: "Start delay", note: "on-delay, preset K=20 = 2.0 s" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "timer"],
  maxRungs: 4,
  processId: "passthrough",
  scenarios: [
    {
      name: "Beacon first, then motor after 2 s",
      steps: [
        {
          label: "Press Start: beacon on, motor still off",
          setInputs: { X0: true },
          holdMs: 800,
          expect: { Y1: true, Y0: false }
        },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 200, expect: { Y1: true } },
        {
          label: "After the delay the motor runs",
          holdMs: 1600,
          expect: { Y0: true, Y1: true }
        }
      ]
    },
    {
      name: "Stop drops everything",
      steps: [
        { label: "Start and wait past delay", setInputs: { X0: true }, holdMs: 2400, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 100 },
        {
          label: "Press Stop",
          setInputs: { X1: true },
          holdMs: 150,
          expect: { Y0: false, Y1: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/05-batch-counter.ts
function pulse(n, expectFull) {
  return [
    { label: `Part ${n} detected`, setInputs: { X0: true }, holdMs: 80 },
    {
      label: `Gap after part ${n}`,
      setInputs: { X0: false },
      holdMs: 80,
      expect: { Y0: expectFull }
    }
  ];
}
var batchCounter = {
  kind: "ladder",
  slug: "batch-counter",
  title: "Batch Counter",
  difficulty: "medium",
  order: 5,
  category: "timers-counters",
  summary: "Count 5 parts, latch a BATCH FULL lamp, and reset on demand.",
  briefing: [
    "A packing line fills trays of five. A photo-eye over the belt pulses once per",
    "part; your program keeps the tally and tells the operator when the tray is full.",
    "",
    "## Equipment",
    "- X0 PART DETECT: photo-eye, one pulse per part passing.",
    "- X1 RESET: momentary push button on the panel.",
    "- Y0 BATCH FULL: green lamp.",
    "- C0: batch counter, preset K=5 (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Each pulse on X0 steps the counter C0 by one.",
    "2. On the fifth part C0 reaches its preset and the BATCH FULL lamp Y0 lights.",
    "3. The lamp stays lit while the operator swaps the tray. It is not a flicker on",
    "   the fifth pulse.",
    "4. Press RESET. The count clears, the lamp goes out, and the next part starts a",
    "   fresh batch from one.",
    "",
    "## Field notes",
    "- A counter steps on the rising edge of its input, so one part is one count no",
    "  matter how long the photo-eye stays blocked.",
    "- Counting has to resume normally after a reset, so drive the lamp from the",
    "  counter itself rather than latching it anywhere else."
  ].join("\n"),
  hints: [
    "Rung 1: a normally-open X0 contact drives counter C0 with preset K=5.",
    "Rung 2: a normally-open C0 contact drives the lamp Y0.",
    "Rung 3: a normally-open X1 contact drives a RESET of C0."
  ],
  devices: [
    { address: "X0", label: "Part Detect", io: "input", widget: "momentary" },
    { address: "X1", label: "Reset", io: "input", widget: "momentary" },
    { address: "Y0", label: "Batch Full", io: "output", widget: "lamp", color: "#22c55e" }
  ],
  registers: [{ address: "C0", label: "Batch count", note: "preset K=5, reset by X1" }],
  allowedInstructions: ["contact-no", "contact-nc", "counter", "coil-out", "coil-reset"],
  maxRungs: 3,
  processId: "passthrough",
  scenarios: [
    {
      name: "Fifth part latches BATCH FULL",
      steps: [
        ...pulse(1, false),
        ...pulse(2, false),
        ...pulse(3, false),
        ...pulse(4, false),
        ...pulse(5, true),
        { label: "Stays latched", holdMs: 200, expect: { Y0: true } }
      ]
    },
    {
      name: "Reset clears the count",
      steps: [
        ...pulse(1, false),
        ...pulse(2, false),
        ...pulse(3, false),
        ...pulse(4, false),
        ...pulse(5, true),
        { label: "Press Reset", setInputs: { X1: true }, holdMs: 100, expect: { Y0: false } },
        { label: "Release Reset", setInputs: { X1: false }, holdMs: 80, expect: { Y0: false } },
        ...pulse(1, false),
        ...pulse(2, false)
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/06-conveyor-stop.ts
var conveyorStop = {
  kind: "ladder",
  slug: "conveyor-stop",
  title: "Index to Sensor",
  difficulty: "easy",
  order: 8,
  category: "stations",
  summary: "Run a conveyor until a part reaches the sensor, then stop automatically.",
  briefing: [
    "A conveyor indexes a part into a work cell and has to park it accurately under",
    "the tooling. Commission the index stroke.",
    "",
    "## Equipment",
    "- X0 START and X1 STOP: momentary push buttons.",
    "- X2 PART SENSOR: a through-beam sensor at the end stop, driven by the machine.",
    "  You cannot press it yourself.",
    "- Y0 BELT: the conveyor drive.",
    "",
    "## Sequence of operation",
    "1. Press START. The belt Y0 runs and seals in, so the operator can let go.",
    "2. The part rides down the belt toward the work cell.",
    "3. The part reaches the sensor X2. The belt stops on its own, leaving the part",
    "   in position under the tooling.",
    "4. The belt stays stopped until the next START.",
    "",
    "## Interlocks and safety",
    "- STOP must halt the belt at any time, before or after the part arrives.",
    "- The sensor has to break the seal-in itself. A rung that only stops on the",
    "  button will run the part straight past the work cell."
  ].join("\n"),
  hints: [
    "Start from the seal-in circuit: (X0 OR Y0) in series with normally-closed X1.",
    "Add a normally-closed X2 contact in series so the belt drops when the part arrives.",
    "The belt is Y0; the sensor is X2."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "Stop", io: "input", widget: "momentary" },
    { address: "X2", label: "Part Sensor", io: "input", widget: "sensor" },
    { address: "Y0", label: "Belt", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out"],
  maxRungs: 1,
  processId: "conveyor",
  scenarios: [
    {
      name: "Belt runs then stops at the sensor",
      steps: [
        { label: "Press Start: belt runs", setInputs: { X0: true }, holdMs: 500, expect: { Y0: true, X2: false } },
        { label: "Release Start: belt seals in", setInputs: { X0: false }, holdMs: 200, expect: { Y0: true } },
        { label: "Part reaches sensor: belt stops", holdMs: 900, expect: { Y0: false, X2: true } },
        { label: "Belt stays stopped", holdMs: 300, expect: { Y0: false } }
      ]
    },
    {
      name: "Stop halts the belt early",
      steps: [
        { label: "Start the belt", setInputs: { X0: true }, holdMs: 200, expect: { Y0: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 100, expect: { Y0: true } },
        { label: "Press Stop before the part arrives", setInputs: { X1: true }, holdMs: 150, expect: { Y0: false } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/07-drill-station.ts
var drillStation = {
  kind: "ladder",
  slug: "drill-station",
  title: "Drill Station: Full Stroke",
  difficulty: "medium",
  order: 30,
  category: "drill",
  summary: "Sequence clamp, feed, beacon and eject into one stroke, with both cylinders sensed at each end of travel.",
  briefing: [
    "The drill station runs one full stroke per part: clamp, drill, retract, eject.",
    "This work order commissions the whole stroke as a single sealed-in cycle.",
    "",
    "Since the last revision both cylinders report BOTH ends of their travel, not",
    'just the working end, so the program can tell "not out yet" from "safely home".',
    "",
    "## Equipment",
    "- X0 START: momentary push button. X1 E-STOP: maintained mushroom, normally closed.",
    "- X2 CLAMPED, X3 DRILL AT BOTTOM, X10 DRILL UP, X4 EJECT EXTENDED, X11 EJECT HOME:",
    "  machine-driven field sensors. You cannot press them yourself.",
    "- X3 and X10 are the two ends of the feed stroke; X4 and X11 are the two ends of",
    "  the eject stroke. Mid-travel both sensors of a pair read OFF.",
    "- Y0 CLAMP, Y1 DRILL FEED, Y2 WARNING BEACON, Y3 CYCLE DONE, Y4 EJECT.",
    "- M0: run latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Press START with the E-Stop healthy and the eject rod home (X11). The CLAMP Y0",
    "   closes and the cycle seals in, so the operator can release the button straight",
    "   away.",
    "2. CLAMPED (X2) confirms the part is really held. Only then does the DRILL FEED",
    "   Y1 run down into it.",
    "3. The WARNING beacon Y2 stays lit the whole time the feed is running.",
    "4. DRILL AT BOTTOM (X3) ends the cycle: drop the feed, release the clamp, and",
    "   latch the CYCLE DONE lamp Y3 until the next START.",
    "5. The head takes about 0.4 s to come back up. Wait for DRILL UP (X10). Only then",
    "   does the EJECT pusher Y4 shove the part onto the roller band.",
    "6. EJECT EXTENDED (X4) stops the pusher, which springs home. EJECT HOME (X11)",
    "   reports the rod clear of the fixture and the station is ready for the next part.",
    "",
    "## Interlocks and safety",
    "- Never feed the drill into an unclamped part: gate Y1 on X2. The bit snaps and",
    "  the machine faults out.",
    "- Never run the eject rod while the head is still down. The pusher sweeps across",
    '  the bore and shears the bit off. X10, not "X3 has gone off again", is what',
    "  proves the head is clear.",
    "- Do not clamp a new part while the eject rod is still out of its bore. Gate the",
    "  run latch on X11.",
    "- The E-Stop is normally closed, so X1 reads ON while healthy. Pressing it must",
    "  drop the clamp and the feed together.",
    "",
    "## Field notes",
    "- A rising-edge contact |P| conducts for exactly one scan, on the OFF to ON",
    "  transition of its device. It is the tool of choice for firing a SET off a",
    "  sensor that then stays on."
  ].join("\n"),
  hints: [
    "Rung 1: seal in a RUN bit M0 from (X0 OR M0), in series with X1 (NO), X11 (NO, the eject rod home) and a normally-closed X3 so reaching the bottom drops the cycle.",
    "Clamp Y0 follows M0 (a NO contact on M0). Drive the drill Y1 from M0 AND X2 (clamped), both NO contacts. Feeding off M0 alone drives the bit into a loose part and faults the machine.",
    "Warning Y2 follows the drill (a NO contact on Y1). SET Y3 on a NO contact on X3 (bottom) and RESET it on a NO contact on X0.",
    "The eject has to wait for the head: SET Y4 from X10 (drill up) in series with Y3 (this cycle really has drilled something). RESET Y4 on a NO contact on X4 (extended) to stop the rod at the end of its stroke.",
    "Use a RISING EDGE contact |P| on X10 for that SET. A plain NO contact fights its own reset: X10 and Y3 both stay on after the rod is recalled, so the SET re-fires the very next scan and the pusher cycles forever. The edge fires once per stroke, the instant the head finishes retracting."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "X2", label: "Clamped", io: "input", widget: "sensor" },
    { address: "X3", label: "Drill At Bottom", io: "input", widget: "sensor" },
    { address: "X4", label: "Eject Extended", io: "input", widget: "sensor" },
    { address: "X10", label: "Drill Up", io: "input", widget: "sensor" },
    { address: "X11", label: "Eject Home", io: "input", widget: "sensor" },
    { address: "Y0", label: "Clamp", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "Y1", label: "Drill Feed", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y2", label: "Warning Beacon", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "Y3", label: "Cycle Done", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "Y4", label: "Eject", io: "output", widget: "motor", color: "#fb7185" }
  ],
  registers: [{ address: "M0", label: "Run latch", note: "seals in the cycle until the drill bottoms out" }],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 10,
  processId: "drill",
  scenarios: [
    {
      name: "Full automatic stroke",
      steps: [
        {
          label: "Press Start: clamp closes, both cylinders still at home",
          setInputs: { X0: true },
          holdMs: 150,
          expect: { Y0: true, Y1: false, X2: false, X10: true, X11: true }
        },
        {
          label: "Release Start: cycle stays sealed in",
          setInputs: { X0: false },
          holdMs: 150,
          expect: { Y0: true, Y1: false }
        },
        {
          label: "Clamped: drill feeds, beacon lights, the head leaves its up sensor",
          holdMs: 400,
          expect: { X2: true, Y1: true, Y2: true, X3: false, X10: false }
        },
        {
          label: "Drill bottoms out: cycle ends, done latches",
          holdMs: 700,
          expect: { Y1: false, Y0: false, Y3: true }
        },
        {
          label: "Head still retracting: the pusher has to hold off",
          holdMs: 200,
          expect: { X10: false, Y4: false }
        },
        {
          label: "Drill fully up: only now does the eject pusher run",
          holdMs: 300,
          expect: { X10: true, Y4: true, X4: false, X11: false }
        },
        {
          label: "Part clears the platform: the rod stops and springs home",
          holdMs: 700,
          expect: { Y4: false, X4: false, X11: true },
          expectMachine: { jam: false }
        }
      ]
    },
    {
      name: "A new part waits for the eject rod to come home",
      steps: [
        {
          label: "Start one stroke",
          setInputs: { X0: true },
          holdMs: 150,
          expect: { Y0: true }
        },
        {
          label: "Release Start: the stroke runs on to the eject by itself",
          setInputs: { X0: false },
          holdMs: 1750,
          expect: { Y4: true, X11: false, Y0: false }
        },
        {
          label: "Press Start again mid-eject: the clamp must stay open",
          setInputs: { X0: true },
          holdMs: 200,
          expect: { Y0: false, X11: false }
        },
        {
          label: "Rod home again: the held Start button finally takes",
          holdMs: 600,
          expect: { X11: true, Y0: true },
          expectMachine: { jam: false }
        }
      ]
    },
    {
      name: "E-Stop aborts the cycle",
      steps: [
        {
          label: "Start and reach the drilling phase",
          setInputs: { X0: true },
          holdMs: 700,
          expect: { Y1: true }
        },
        {
          label: "Hit E-Stop: clamp and drill drop at once",
          setInputs: { X0: false, X1: false },
          holdMs: 150,
          expect: { Y0: false, Y1: false }
        },
        {
          label: "Head retracts on an aborted cycle without launching the pusher",
          setInputs: { X1: true },
          holdMs: 500,
          expect: { X10: true, Y3: false, Y4: false, Y0: false },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/08-elevator.ts
var elevatorAutoReturn = {
  kind: "ladder",
  slug: "elevator-auto-return",
  title: "Elevator: Automatic Descent",
  difficulty: "medium",
  order: 11,
  category: "elevator",
  summary: "Drive a 3-floor elevator up on command and auto-return to the ground after 10 s idle.",
  briefing: [
    "A three-floor goods elevator. The hoist is driven by a hold-to-run UP command,",
    "and the feature being commissioned here is the automatic descent that returns",
    "the empty car to the ground floor.",
    "",
    "## Equipment",
    "- X0 UP COMMAND: maintained switch. Hold it to drive the car up.",
    "- X3, X4, X5 AT FLOOR 1, 2, 3: car-driven position sensors. You cannot press them.",
    "- Y0 MOTOR UP and Y1 MOTOR DOWN.",
    "- T0 and M0: idle timer and descent latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Hold UP. The car climbs while the command is held.",
    "2. AT FLOOR 3 (X5) stops the climb even if the command stays on. The car must not",
    "   drive into the top stop.",
    "3. Whenever the car sits away from floor 1 with no UP command, the idle timer runs.",
    "4. After 10 seconds of that, the car drives DOWN on its own and parks at floor 1.",
    "5. A new UP command cancels the descent, whether it is still counting down or the",
    "   car is already moving.",
    "",
    "## Field notes",
    "- Timer presets are in units of 100 ms, so K=100 = 10.0 s.",
    "- A car already parked at floor 1 must never start a descent."
  ].join("\n"),
  hints: [
    "Drive up: X0 (NO) in series with a normally-closed X5 so the car stops at the top.",
    "Run an on-delay timer T0 (K=100) while the car is away from floor 1 (NC X3) and no up command (NC X0). When T0 finishes, seal in a descent bit M0.",
    "Break the M0 seal-in with NC X3 (reached the bottom) and NC X0 (up cancels it); drive the down output Y1 from M0."
  ],
  devices: [
    { address: "X0", label: "Up Command", io: "input", widget: "toggle" },
    { address: "X3", label: "At Floor 1", io: "input", widget: "sensor" },
    { address: "X4", label: "At Floor 2", io: "input", widget: "sensor" },
    { address: "X5", label: "At Floor 3", io: "input", widget: "sensor" },
    { address: "Y0", label: "Motor Up", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Motor Down", io: "output", widget: "motor", color: "#f59e0b" }
  ],
  registers: [
    { address: "T0", label: "Idle timer", note: "on-delay, preset K=100 = 10 s" },
    { address: "M0", label: "Descent latch", note: "runs the car down until floor 1" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "timer"],
  maxRungs: 6,
  processId: "elevator",
  scenarios: [
    {
      name: "Auto-returns to ground after 10 s",
      steps: [
        {
          label: "Hold Up: car climbs to floor 3",
          setInputs: { X0: true },
          holdMs: 2500,
          expect: { X5: true, Y0: false }
        },
        {
          label: "Release Up: car waits (under 10 s, no descent)",
          setInputs: { X0: false },
          holdMs: 8e3,
          expect: { Y1: false, X5: true }
        },
        {
          label: "After 10 s idle the car descends to floor 1",
          holdMs: 6e3,
          expect: { X3: true, Y1: false }
        }
      ]
    },
    {
      name: "Stays put at the ground floor",
      steps: [
        {
          label: "Car already at floor 1: never auto-descends",
          holdMs: 12e3,
          expect: { Y1: false, X3: true }
        }
      ]
    },
    {
      name: "Up command cancels a descent",
      steps: [
        { label: "Climb to floor 3", setInputs: { X0: true }, holdMs: 2500, expect: { X5: true } },
        {
          label: "Wait out the timer: descent begins",
          setInputs: { X0: false },
          holdMs: 11e3,
          expect: { Y1: true }
        },
        {
          label: "Press Up: descent cancels, car climbs again",
          setInputs: { X0: true },
          holdMs: 500,
          expect: { Y1: false, Y0: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/09-elevator-dispatch.ts
var elevatorDispatch = {
  kind: "ladder",
  slug: "elevator-5-dispatch",
  title: "Elevator: 5-Floor Dispatch",
  difficulty: "hard",
  order: 12,
  category: "elevator",
  summary: "Wire per-floor call buttons so a 5-floor car dispatches toward whichever floors are called.",
  briefing: [
    "A five-floor passenger elevator with one call button per landing. The car has no",
    "doors yet: this work order is the dispatcher, the logic that decides which way",
    "the car goes and where it stops.",
    "",
    "## Equipment",
    "- X0 to X4 CALL FLOOR 1 to 5: momentary call buttons, one per landing.",
    "- X10 to X14 AT FLOOR 1 to 5: car position sensors, driven by the machine.",
    "- M0 to M4 CALL LAMP 1 to 5: the registered call for each floor.",
    "- Y0 MOTOR UP and Y1 MOTOR DOWN.",
    "- M5, M6 and the Above/Below relays: see Working Registers.",
    "",
    "## Sequence of operation",
    "1. Register the call. Pressing a call button lights that floor's lamp and keeps",
    "   it lit until the car serves the floor. The button press is momentary; the",
    "   registration is not.",
    "2. Choose a direction. From standstill, drive UP toward any call above the car,",
    "   or DOWN toward any call below it.",
    "3. Break the tie. If calls are registered on both sides of an idle car, go UP",
    "   first.",
    "4. Stop where you are called. When the car reaches a floor whose own call is",
    "   registered, stop there and clear that floor's lamp.",
    "5. Carry on. If a further call is still registered beyond the floor just served,",
    "   continue in the same direction without a new button press.",
    "",
    "## Field notes",
    '- Only one floor sensor is on at a time, so "at floor N" is a single contact.',
    '- Work out "is anything called above me" and "below me" as their own relays. Each',
    "  one is just the floors beyond it ORed together, which builds as a short cascade.",
    "- Test the stop condition against a floor's own call bit before the rung that",
    "  clears it, otherwise a call further along the sweep masks the stop here."
  ].join("\n"),
  hints: [
    "Latch each call with a SET on its button (X0-X4 -> SET M0-M4) and RESET it once the car reaches that floor.",
    'Build "is a call pending above/below floor N" as a small cascade of OR coils, e.g.',
    "Above(3) = call(4) OR call(5), Above(2) = call(3) OR Above(3), and so on; mirror it downward for Below(N).",
    "SET an Up latch when parked at a floor with a call pending above it; SET a Down latch only when nothing is pending above but something is pending below: that is the up-first tie-break. Drive Y0/Y1 straight from those latches.",
    "Stop by RESETting the latch when the current floor's OWN call bit is still on. Test it before the rung that clears the call, so a further call beyond this floor cannot suppress the stop here."
  ],
  devices: [
    { address: "X0", label: "Call Floor 1", io: "input", widget: "momentary" },
    { address: "X1", label: "Call Floor 2", io: "input", widget: "momentary" },
    { address: "X2", label: "Call Floor 3", io: "input", widget: "momentary" },
    { address: "X3", label: "Call Floor 4", io: "input", widget: "momentary" },
    { address: "X4", label: "Call Floor 5", io: "input", widget: "momentary" },
    { address: "X10", label: "At Floor 1", io: "input", widget: "sensor" },
    { address: "X11", label: "At Floor 2", io: "input", widget: "sensor" },
    { address: "X12", label: "At Floor 3", io: "input", widget: "sensor" },
    { address: "X13", label: "At Floor 4", io: "input", widget: "sensor" },
    { address: "X14", label: "At Floor 5", io: "input", widget: "sensor" },
    { address: "Y0", label: "Motor Up", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Motor Down", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "M0", label: "Call Lamp 1", io: "output", widget: "lamp" },
    { address: "M1", label: "Call Lamp 2", io: "output", widget: "lamp" },
    { address: "M2", label: "Call Lamp 3", io: "output", widget: "lamp" },
    { address: "M3", label: "Call Lamp 4", io: "output", widget: "lamp" },
    { address: "M4", label: "Call Lamp 5", io: "output", widget: "lamp" }
  ],
  registers: [
    { address: "M5", label: "Up latch", note: "drives Y0; set/cleared per floor" },
    { address: "M6", label: "Down latch", note: "drives Y1; set/cleared per floor" },
    { address: "M11", label: "Above(3)", note: "call pending on floor 4 or 5" },
    { address: "M12", label: "Above(2)", note: "call pending on floor 3, 4 or 5" },
    { address: "M13", label: "Above(1)", note: "call pending on floor 2, 3, 4 or 5" },
    { address: "M15", label: "Below(3)", note: "call pending on floor 1 or 2" },
    { address: "M16", label: "Below(4)", note: "call pending on floor 1, 2 or 3" },
    { address: "M17", label: "Below(5)", note: "call pending on floor 1, 2, 3 or 4" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 24,
  processId: "elevator5",
  scenarios: [
    {
      name: "Single call above dispatches up and stops there",
      steps: [
        { label: "Press call for floor 4", setInputs: { X3: true }, holdMs: 150, expect: { M3: true } },
        {
          label: "Release the button: car climbs and stops at floor 4",
          setInputs: { X3: false },
          holdMs: 3200,
          expect: { X13: true, Y0: false, M3: false }
        }
      ]
    },
    {
      name: "Single call below dispatches down and stops there",
      steps: [
        {
          label: "Call floor 5: car climbs from floor 1",
          setInputs: { X4: true },
          holdMs: 4100,
          expect: { X14: true, Y0: false }
        },
        {
          label: "Call floor 2: car descends and stops there",
          setInputs: { X4: false, X1: true },
          holdMs: 3200,
          expect: { X11: true, Y1: false, M1: false }
        }
      ]
    },
    {
      name: "Two calls in the same direction serviced in one sweep",
      steps: [
        {
          label: "Press calls for floor 3 and floor 5",
          setInputs: { X2: true, X4: true },
          holdMs: 150,
          expect: { M2: true, M4: true }
        },
        {
          label: "Release both: car climbs, serving both without a new press",
          setInputs: { X2: false, X4: false },
          holdMs: 4e3,
          expect: { X14: true, Y0: false, M2: false, M4: false }
        }
      ]
    },
    {
      name: "Idle with calls on both sides prefers up",
      steps: [
        {
          label: "Call floor 3: car parks there, idle",
          setInputs: { X2: true },
          holdMs: 100,
          expect: { M2: true }
        },
        {
          label: "Release: car finishes travelling to floor 3",
          setInputs: { X2: false },
          holdMs: 2300,
          expect: { X12: true, Y0: false, M2: false }
        },
        {
          label: "Call floor 1 and floor 5 together: car commits up first",
          setInputs: { X0: true, X4: true },
          holdMs: 200,
          expect: { Y0: true, Y1: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/10-elevator-doors.ts
var elevatorDoors = {
  kind: "ladder",
  slug: "elevator-doors",
  title: "Elevator: Doors",
  difficulty: "hard",
  order: 13,
  category: "elevator",
  summary: "Add a door that opens on arrival, dwells, and auto-closes. The car cannot move until it does.",
  briefing: [
    "The same five-floor car, now fitted with a powered door. The hoist is interlocked",
    "in hardware: the car physically cannot move unless DOOR CLOSED (X16) is made, so",
    "a mistake here parks the car with the door open rather than doing anything unsafe.",
    "",
    "## Equipment",
    "- Everything from the dispatch work order, unchanged.",
    "- X15 DOOR OPEN and X16 DOOR CLOSED: the door end-of-travel sensors.",
    "- Y2 DOOR OPEN COMMAND: hold it on to open, drop it to let the door close.",
    "- M20 and T1: door latch and dwell timer (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Keep the dispatch logic from the previous work order running as it is.",
    "2. When the car actually stops at a floor, command the door open. X15 confirms it",
    "   is fully open.",
    "3. Hold it open for 3.0 seconds so a passenger can step in or out.",
    "4. Drop the command when the dwell is done. The door closes, X16 makes, and the",
    "   car is free to dispatch again.",
    "5. A call registered while the door is open simply waits, and is served as soon",
    "   as the door is confirmed closed.",
    "",
    "## Interlocks and safety",
    "- Do not open the door when the car merely passes a floor on the way to a further",
    "  call. Only a genuine stop opens it.",
    "- Detect that stop on the rising edge of the arrival sensor with both direction",
    "  latches off in the same scan. A level contact would re-open the door every scan",
    "  for as long as the car stands there.",
    "- Timer presets are in units of 100 ms, so K=30 = 3.0 s."
  ].join("\n"),
  hints: [
    "Reuse the dispatch/stop logic from the 5-Floor Dispatch puzzle unchanged: the door interlock is physical, so it does not need to be wired into the Up/Down latches.",
    "Open the door on a RISING EDGE of a floor-arrival sensor, gated by the Up and Down latches both being off that same scan. That tells a genuine stop apart from a pass-through, since a pass-through leaves at least one latch still set. A level contact instead of an edge would reopen the door every scan for as long as the car sits parked, even after it has already closed once.",
    "Run an on-delay timer (K=30 = 3.0 s) while the door is open (X15); when it finishes, clear the door-open latch so the door retracts."
  ],
  devices: [
    { address: "X0", label: "Call Floor 1", io: "input", widget: "momentary" },
    { address: "X1", label: "Call Floor 2", io: "input", widget: "momentary" },
    { address: "X2", label: "Call Floor 3", io: "input", widget: "momentary" },
    { address: "X3", label: "Call Floor 4", io: "input", widget: "momentary" },
    { address: "X4", label: "Call Floor 5", io: "input", widget: "momentary" },
    { address: "X10", label: "At Floor 1", io: "input", widget: "sensor" },
    { address: "X11", label: "At Floor 2", io: "input", widget: "sensor" },
    { address: "X12", label: "At Floor 3", io: "input", widget: "sensor" },
    { address: "X13", label: "At Floor 4", io: "input", widget: "sensor" },
    { address: "X14", label: "At Floor 5", io: "input", widget: "sensor" },
    { address: "X15", label: "Door Open", io: "input", widget: "sensor" },
    { address: "X16", label: "Door Closed", io: "input", widget: "sensor" },
    { address: "Y0", label: "Motor Up", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Motor Down", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y2", label: "Door Open Command", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "M0", label: "Call Lamp 1", io: "output", widget: "lamp" },
    { address: "M1", label: "Call Lamp 2", io: "output", widget: "lamp" },
    { address: "M2", label: "Call Lamp 3", io: "output", widget: "lamp" },
    { address: "M3", label: "Call Lamp 4", io: "output", widget: "lamp" },
    { address: "M4", label: "Call Lamp 5", io: "output", widget: "lamp" }
  ],
  registers: [
    { address: "M5", label: "Up latch", note: "drives Y0; set/cleared per floor" },
    { address: "M6", label: "Down latch", note: "drives Y1; set/cleared per floor" },
    { address: "M11", label: "Above(3)", note: "call pending on floor 4 or 5" },
    { address: "M12", label: "Above(2)", note: "call pending on floor 3, 4 or 5" },
    { address: "M13", label: "Above(1)", note: "call pending on floor 2, 3, 4 or 5" },
    { address: "M15", label: "Below(3)", note: "call pending on floor 1 or 2" },
    { address: "M16", label: "Below(4)", note: "call pending on floor 1, 2 or 3" },
    { address: "M17", label: "Below(5)", note: "call pending on floor 1, 2, 3 or 4" },
    { address: "M20", label: "Door open latch", note: "drives Y2; cleared by the dwell timer" },
    { address: "T1", label: "Dwell timer", note: "on-delay, preset K=30 = 3.0 s" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "contact-rising", "coil-out", "coil-set", "coil-reset", "timer"],
  maxRungs: 28,
  processId: "elevator5",
  scenarios: [
    {
      name: "Door opens on arrival, dwells, then auto-closes",
      steps: [
        { label: "Press call for floor 3", setInputs: { X2: true }, holdMs: 150, expect: { M2: true } },
        {
          label: "Release: car climbs and arrives",
          setInputs: { X2: false },
          holdMs: 2200,
          expect: { X12: true, Y0: false }
        },
        { label: "Door finishes opening", holdMs: 700, expect: { X15: true, X16: false } },
        { label: "Door dwells open (well under 3 s): still open", holdMs: 2e3, expect: { X15: true, X16: false } },
        { label: "After the dwell the door auto-closes", holdMs: 2200, expect: { X16: true, X15: false } }
      ]
    },
    {
      name: "The car cannot move while the door is open",
      steps: [
        { label: "Press call for floor 4", setInputs: { X3: true }, holdMs: 150, expect: { M3: true } },
        {
          label: "Release: car climbs and arrives",
          setInputs: { X3: false },
          holdMs: 3e3,
          expect: { X13: true }
        },
        { label: "Door finishes opening", holdMs: 700, expect: { X15: true } },
        {
          label: "While dwelling, the car has not moved off floor 4",
          holdMs: 1e3,
          expect: { X13: true, X15: true }
        }
      ]
    },
    {
      name: "A call pressed mid-dwell is serviced only once the door is confirmed closed",
      steps: [
        { label: "Press call for floor 3", setInputs: { X2: true }, holdMs: 150, expect: { M2: true } },
        {
          label: "Release: car climbs and arrives",
          setInputs: { X2: false },
          holdMs: 2200,
          expect: { X12: true }
        },
        { label: "Door finishes opening", holdMs: 700, expect: { X15: true } },
        {
          label: "Press call for floor 5 mid-dwell: car still parked at floor 3",
          setInputs: { X4: true },
          holdMs: 1e3,
          expect: { X12: true, X15: true }
        },
        {
          label: "Door closes and the queued call is finally serviced",
          setInputs: { X4: false },
          holdMs: 4200,
          expect: { X14: true, Y0: false, M4: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/11-elevator-full.ts
var elevatorFull = {
  kind: "ladder",
  slug: "elevator-full",
  title: "Elevator: Fully Functional",
  difficulty: "hard",
  order: 14,
  category: "elevator",
  summary: "The complete 5-story elevator: dispatch, doors, and an automatic return to the lobby when idle.",
  briefing: [
    "Final acceptance test for the elevator: dispatch, doors and now an automatic",
    "return to the lobby, all running as one machine.",
    "",
    "## Equipment",
    "- The complete five-floor car from the previous work orders: call buttons, floor",
    "  sensors, door, and both motor outputs.",
    "- M21 ANY CALL PENDING and T2 IDLE-RETURN TIMER are new (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Keep dispatch and the door cycle working exactly as commissioned.",
    "2. Run the idle timer only while the car is genuinely idle: away from floor 1, no",
    "   call registered anywhere, and neither direction latch set.",
    "3. After 10 seconds of that, place a call at floor 1 yourself by setting the same",
    "   call bit the floor-1 button sets.",
    "4. From there the machine you already built takes over: it dispatches down, stops",
    "   at floor 1, clears the call and opens the door.",
    "5. Any fresh call before the timeout holds the timer at zero, so no return fires.",
    "",
    "## Field notes",
    "- Do not build a separate descent path. Feeding the dispatcher a call is the whole",
    "  trick, and it gets you the door cycle at floor 1 for free.",
    "- Timer presets are in units of 100 ms, so K=100 = 10.0 s."
  ].join("\n"),
  hints: [
    "Run an on-delay timer (K=100 = 10.0 s) gated by NOT at floor 1 AND no call pending anywhere (all five call lamps off) AND the Up/Down latches both off (truly idle, not mid-trip).",
    "When it finishes, SET the floor-1 call latch, the same bit the floor-1 call button sets. Everything downstream (dispatch, stopping, the door) already knows what to do with a pending floor-1 call.",
    "A fresh call anywhere, or the car already being at floor 1, should hold the timer at zero so it never fires needlessly."
  ],
  devices: [
    { address: "X0", label: "Call Floor 1", io: "input", widget: "momentary" },
    { address: "X1", label: "Call Floor 2", io: "input", widget: "momentary" },
    { address: "X2", label: "Call Floor 3", io: "input", widget: "momentary" },
    { address: "X3", label: "Call Floor 4", io: "input", widget: "momentary" },
    { address: "X4", label: "Call Floor 5", io: "input", widget: "momentary" },
    { address: "X10", label: "At Floor 1", io: "input", widget: "sensor" },
    { address: "X11", label: "At Floor 2", io: "input", widget: "sensor" },
    { address: "X12", label: "At Floor 3", io: "input", widget: "sensor" },
    { address: "X13", label: "At Floor 4", io: "input", widget: "sensor" },
    { address: "X14", label: "At Floor 5", io: "input", widget: "sensor" },
    { address: "X15", label: "Door Open", io: "input", widget: "sensor" },
    { address: "X16", label: "Door Closed", io: "input", widget: "sensor" },
    { address: "Y0", label: "Motor Up", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Motor Down", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y2", label: "Door Open Command", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "M0", label: "Call Lamp 1", io: "output", widget: "lamp" },
    { address: "M1", label: "Call Lamp 2", io: "output", widget: "lamp" },
    { address: "M2", label: "Call Lamp 3", io: "output", widget: "lamp" },
    { address: "M3", label: "Call Lamp 4", io: "output", widget: "lamp" },
    { address: "M4", label: "Call Lamp 5", io: "output", widget: "lamp" }
  ],
  registers: [
    { address: "M5", label: "Up latch", note: "drives Y0; set/cleared per floor" },
    { address: "M6", label: "Down latch", note: "drives Y1; set/cleared per floor" },
    { address: "M11", label: "Above(3)", note: "call pending on floor 4 or 5" },
    { address: "M12", label: "Above(2)", note: "call pending on floor 3, 4 or 5" },
    { address: "M13", label: "Above(1)", note: "call pending on floor 2, 3, 4 or 5" },
    { address: "M15", label: "Below(3)", note: "call pending on floor 1 or 2" },
    { address: "M16", label: "Below(4)", note: "call pending on floor 1, 2 or 3" },
    { address: "M17", label: "Below(5)", note: "call pending on floor 1, 2, 3 or 4" },
    { address: "M20", label: "Door open latch", note: "drives Y2; cleared by the dwell timer" },
    { address: "T1", label: "Dwell timer", note: "on-delay, preset K=30 = 3.0 s" },
    { address: "M21", label: "Any call pending", note: "OR of the five call lamps" },
    { address: "T2", label: "Idle-return timer", note: "on-delay, preset K=100 = 10.0 s" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "contact-rising", "coil-out", "coil-set", "coil-reset", "timer"],
  maxRungs: 32,
  processId: "elevator5",
  scenarios: [
    {
      name: "Dispatch and doors still work",
      steps: [
        { label: "Press call for floor 3", setInputs: { X2: true }, holdMs: 150, expect: { M2: true } },
        {
          label: "Release: car climbs and arrives",
          setInputs: { X2: false },
          holdMs: 2200,
          expect: { X12: true }
        },
        { label: "Door finishes opening", holdMs: 700, expect: { X15: true } },
        { label: "Door auto-closes", holdMs: 3700, expect: { X16: true, X15: false } }
      ]
    },
    {
      name: "Idle away from floor 1 auto-returns after 10 s",
      steps: [
        // The idle countdown is gated purely on "away from floor 1, nothing
        // pending, latches off" — it starts the moment the car goes idle after
        // arriving (mid door-cycle), not at some later point in this script, so
        // the whole trigger-plus-return round trip finishes inside one generous
        // hold rather than needing to be caught mid-flight.
        { label: "Press call for floor 4", setInputs: { X3: true }, holdMs: 150, expect: { M3: true } },
        {
          label: "Release, and wait out the idle-return-and-arrive round trip",
          setInputs: { X3: false },
          holdMs: 17400,
          expect: { X10: true, X16: false, X15: true }
        }
      ]
    },
    {
      name: "A manual call before the timeout cancels the pending return",
      steps: [
        { label: "Press call for floor 2", setInputs: { X1: true }, holdMs: 150, expect: { M1: true } },
        {
          label: "Release: car climbs and arrives",
          setInputs: { X1: false },
          holdMs: 1300,
          expect: { X11: true }
        },
        {
          label: "Idle for a while: comfortably under the 10 s timeout",
          holdMs: 6e3,
          expect: { M0: false }
        },
        {
          label: "A fresh call resets the idle window: no return fires",
          setInputs: { X4: true },
          holdMs: 800,
          expect: { M0: false, Y0: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/12-cabinet-lamp.ts
var cabinetLamp = {
  kind: "cabinet",
  slug: "cabinet-lamp",
  title: "Panel Lamp Circuit",
  difficulty: "tutorial",
  order: 15,
  category: "control-cabinet",
  summary: "Wire your first control circuit: a pushbutton switching a panel lamp.",
  briefing: [
    "Welcome to the control cabinet. Here you wire real components instead of writing",
    "ladder logic: click one terminal, then another, to run a wire between them. The",
    "job is a panel indicator lamp driven by a test button.",
    "",
    "## Equipment",
    "- S1 LAMP TEST BUTTON: momentary, contact 13-14, closed only while held.",
    "- H1 PANEL LAMP: terminals X1 and X2.",
    "- The supply: phase L1 and neutral N, 230 V control voltage.",
    "",
    "## Control circuit",
    "1. Run a wire from L1 to the button input S1.13.",
    "2. Continue from the button output S1.14 to the lamp terminal H1.X1.",
    "3. Return from H1.X2 to N.",
    "",
    "## Safety rules",
    "- Never join L1 straight to N, or to another phase, without a load in between.",
    "  That is a dead short and the main breaker trips.",
    "- PE (protective earth) is not part of this circuit.",
    "",
    "## Acceptance",
    "- The lamp lights while the button is held and goes dark when it is released,",
    "  with no short at any point."
  ].join("\n"),
  hints: [
    "Three wires: L1 \u2192 S1.13, S1.14 \u2192 H1.X1, H1.X2 \u2192 N.",
    "The button conducts 13\u219214 only while pressed; the lamp lights when its two terminals sit on L1 and N.",
    "PE (protective earth) is not needed for this circuit."
  ],
  devices: [
    { address: "S1", label: "Lamp test button", io: "input", widget: "momentary" },
    { address: "H1", label: "Panel lamp", io: "output", widget: "lamp", color: "#facc15" }
  ],
  cabinet: {
    // Panel: rail-mounted gear on DIN-rail rows inside the enclosure,
    // buttons/lamps on the door strip at the left.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 250, y: 80 },
      { id: "S1", type: "button-no", label: "Test button", hmiAddress: "S1", x: 70, y: 150 },
      { id: "H1", type: "lamp", label: "Panel lamp", hmiAddress: "H1", x: 70, y: 280 }
    ],
    // Diagram sheet: one control rung between the L1 rail (top) and N rail (bottom).
    schematic: [
      { componentId: "PS", part: "phases", x: 200, y: 40 },
      { componentId: "S1", part: "contact", x: 200, y: 150 },
      { componentId: "H1", part: "lamp", x: 200, y: 260 },
      { componentId: "PS", part: "npe", x: 200, y: 370 }
    ]
  },
  maxWires: 6,
  scenarios: [
    {
      name: "Lamp follows the button",
      steps: [
        { label: "At rest", holdMs: 100, expect: { H1: false }, expectMachine: { shorted: false } },
        { label: "Press S1", setInputs: { S1: true }, holdMs: 150, expect: { H1: true } },
        { label: "Release S1", setInputs: { S1: false }, holdMs: 150, expect: { H1: false } }
      ]
    },
    {
      name: "No short circuits",
      steps: [
        { label: "At rest", holdMs: 100, expectMachine: { shorted: false } },
        { label: "Held down", setInputs: { S1: true }, holdMs: 200, expectMachine: { shorted: false } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/13-cabinet-dol.ts
var cabinetDol = {
  kind: "cabinet",
  slug: "cabinet-dol",
  title: "DOL Motor Starter",
  difficulty: "medium",
  order: 16,
  category: "control-cabinet",
  summary: "Wire a direct-on-line 400V starter: contactor, overload, start/stop with seal-in.",
  briefing: [
    "Commission a direct-on-line (DOL) starter for the 400 V motor M1. A DOL starter",
    "switches all three phases with one contactor and protects the motor with a",
    "thermal overload relay.",
    "",
    "## Equipment",
    "- K1 CONTACTOR: mains 1-2, 3-4, 5-6; coil A1-A2; auxiliaries 13-14 (NO) and",
    "  21-22 (NC).",
    "- F1 THERMAL OVERLOAD: mains 1-2, 3-4, 5-6; contact 95-96 opens on a trip.",
    "- S1 START (NO, 13-14) and S2 STOP (NC, 21-22).",
    "- M1 MOTOR: terminals U, V, W.",
    "",
    "## Power circuit",
    "1. Feed each phase into the contactor mains: L1 to K1.1, L2 to K1.3, L3 to K1.5.",
    "2. Carry each phase on through the overload: K1.2 to F1.1, and likewise 4 to 3",
    "   and 6 to 5.",
    "3. Land the overload outputs on the motor in phase order: F1.2 to U, F1.4 to V,",
    "   F1.6 to W. That order is what makes the motor run forward.",
    "",
    "## Control circuit",
    "1. Start at L1 and pass through the STOP contact S2 (21-22), so pressing STOP",
    "   breaks the rung.",
    "2. Continue through the START contact S1 (13-14).",
    "3. Into the contactor coil K1.A1-A2.",
    "4. Out through the overload contact F1 95-96 to N, so a trip drops the coil.",
    "5. Seal in across the START button with the contactor's own auxiliary K1 13-14,",
    "   so the motor keeps running once the operator lets go.",
    "",
    "## Acceptance",
    "- START runs the motor forward and seals in; STOP drops it.",
    "- Tripping the overload with the panel toggle stops the motor and blocks a",
    "  restart until it is reset."
  ].join("\n"),
  hints: [
    "Control path: L1 \u2192 S2.21 \u2026 S2.22 \u2192 S1.13 \u2026 S1.14 \u2192 K1.A1 \u2026 K1.A2 \u2192 F1.95 \u2026 F1.96 \u2192 N.",
    "Seal-in: wire K1.13 to S1.13 and K1.14 to S1.14, so the aux contact bridges the START button once K1 pulls in.",
    "Power path per phase: L1 \u2192 K1.1, K1.2 \u2192 F1.1, F1.2 \u2192 U (and likewise 3/4 \u2192 V, 5/6 \u2192 W).",
    'Use the "Overload trip (test)" toggle on the operator panel to verify the trip behavior.'
  ],
  devices: [
    { address: "S1", label: "Start", io: "input", widget: "momentary" },
    { address: "S2", label: "Stop", io: "input", widget: "momentary" },
    { address: "F1T", label: "Overload trip (test)", io: "input", widget: "toggle" },
    { address: "K1", label: "Contactor", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "M1", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  cabinet: {
    // Panel: two DIN-rail rows (supply + contactor, then the overload),
    // start/stop buttons on the door strip, motor below the enclosure.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 250, y: 80 },
      { id: "K1", type: "contactor", label: "Contactor", hmiAddress: "K1", x: 430, y: 80 },
      { id: "F1", type: "overload", label: "Overload relay", hmiAddress: "F1T", x: 250, y: 220 },
      { id: "S1", type: "button-no", label: "Start", hmiAddress: "S1", x: 70, y: 150 },
      { id: "S2", type: "button-nc", label: "Stop", hmiAddress: "S2", x: 70, y: 250 },
      { id: "M1", type: "motor3", label: "Motor", hmiAddress: "M1", x: 430, y: 380 }
    ],
    // Diagram sheet: power circuit on the left (rails → K1 main → F1 main →
    // motor), control rung on the right, spare contacts parked at the margin.
    schematic: [
      { componentId: "PS", part: "phases", x: 140, y: 40 },
      { componentId: "K1", part: "main", x: 140, y: 140 },
      { componentId: "F1", part: "main", x: 140, y: 240 },
      { componentId: "M1", part: "motor", x: 140, y: 350 },
      { componentId: "S2", part: "contact", x: 420, y: 120 },
      { componentId: "S1", part: "contact", x: 420, y: 210 },
      { componentId: "K1", part: "aux13", x: 500, y: 210 },
      { componentId: "K1", part: "coil", x: 420, y: 310 },
      { componentId: "F1", part: "aux95", x: 420, y: 400 },
      { componentId: "PS", part: "npe", x: 420, y: 490 },
      { componentId: "K1", part: "aux21", x: 590, y: 120 },
      { componentId: "F1", part: "aux97", x: 590, y: 210 }
    ]
  },
  maxWires: 24,
  scenarios: [
    {
      name: "Start and seal in",
      steps: [
        { label: "At rest", holdMs: 100, expect: { K1: false, M1: false } },
        {
          label: "Press Start",
          setInputs: { S1: true },
          holdMs: 150,
          expect: { K1: true, M1: true },
          expectMachine: { M1_direction: "fwd" }
        },
        {
          label: "Release Start",
          setInputs: { S1: false },
          holdMs: 200,
          expect: { K1: true, M1: true }
        }
      ]
    },
    {
      name: "Stop drops the motor",
      steps: [
        { label: "Press Start", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release Start", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        { label: "Press Stop", setInputs: { S2: true }, holdMs: 100, expect: { K1: false, M1: false } },
        { label: "Release Stop", setInputs: { S2: false }, holdMs: 150, expect: { K1: false, M1: false } }
      ]
    },
    {
      name: "Overload trip protects the motor",
      steps: [
        { label: "Start the motor", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release Start", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Overload trips",
          setInputs: { F1T: true },
          holdMs: 150,
          expect: { K1: false, M1: false }
        },
        {
          label: "Overload resets: no self-restart",
          setInputs: { F1T: false },
          holdMs: 200,
          expect: { K1: false, M1: false }
        }
      ]
    },
    {
      name: "Nothing runs on its own",
      steps: [
        {
          label: "No buttons pressed",
          holdMs: 300,
          expect: { K1: false, M1: false },
          expectMachine: { shorted: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/14-cabinet-reversing.ts
var cabinetReversing = {
  kind: "cabinet",
  slug: "cabinet-reversing",
  title: "Reversing Starter",
  difficulty: "hard",
  order: 18,
  category: "control-cabinet",
  summary: "Two interlocked contactors drive the motor forward and reverse, without shorts.",
  briefing: [
    "The 400 V motor M1 has to run in both directions. Two contactors do it: K1 feeds",
    "the phases straight through, K2 feeds them with two phases swapped, which reverses",
    "the rotating field. Wiring both is easy; keeping them from ever closing together",
    "is the work order.",
    "",
    "## Equipment",
    "- K1 FORWARD and K2 REVERSE contactors: mains 1-2, 3-4, 5-6; coil A1-A2;",
    "  auxiliaries 13-14 (NO) and 21-22 (NC).",
    "- S1 FORWARD (NO), S2 REVERSE (NO), S3 STOP (NC).",
    "- M1 MOTOR: terminals U, V, W.",
    "",
    "## Power circuit",
    "1. Forward: L1 to K1.1, L2 to K1.3, L3 to K1.5, then K1.2, K1.4 and K1.6 to U, V",
    "   and W.",
    "2. Reverse: feed K2 with two phases swapped, for example L3 to K2.1, L2 to K2.3,",
    "   L1 to K2.5.",
    "3. Land K2.2, K2.4 and K2.6 on the same U, V and W motor terminals.",
    "",
    "## Control circuit",
    "1. Start both rungs from L1 through the STOP contact S3 (21-22), then split to the",
    "   two direction buttons.",
    "2. Forward rung: S1 (13-14), then the reverse contactor's NC auxiliary K2 21-22,",
    "   then the coil K1.A1-A2 to N.",
    "3. Reverse rung: S2 (13-14), then K1 21-22, then the coil K2.A1-A2 to N.",
    "4. Seal each direction across its own start button with its own auxiliary 13-14.",
    "",
    "## Safety rules",
    "- K1 and K2 closing together shorts phase to phase. The cross interlock through",
    "  each other's NC auxiliary is what prevents it.",
    "- Pressing REVERSE while the motor runs forward must do nothing at all. The",
    "  operator has to press STOP first."
  ].join("\n"),
  hints: [
    "Forward control: L1 \u2192 S3.21 \u2026 S3.22 \u2192 S1.13 \u2026 S1.14 \u2192 K2.21 \u2026 K2.22 \u2192 K1.A1 \u2026 K1.A2 \u2192 N. Mirror it for reverse through K1.21-22.",
    "Seal each direction across its own start button: K1.13\u2192S1.13 / K1.14\u2192S1.14, and K2.13\u2192S2.13 / K2.14\u2192S2.14.",
    "Forward power: L1\u2192K1.1, L2\u2192K1.3, L3\u2192K1.5, then K1.2\u2192U, K1.4\u2192V, K1.6\u2192W.",
    "Reverse power: feed K2 with two phases swapped (e.g. L3\u2192K2.1, L2\u2192K2.3, L1\u2192K2.5) and land K2.2/4/6 on the same U/V/W terminals."
  ],
  devices: [
    { address: "S1", label: "Forward", io: "input", widget: "momentary" },
    { address: "S2", label: "Reverse", io: "input", widget: "momentary" },
    { address: "S3", label: "Stop", io: "input", widget: "momentary" },
    { address: "K1", label: "Contactor FWD", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "K2", label: "Contactor REV", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "M1", label: "Motor", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  cabinet: {
    // Panel: supply + forward contactor on the top rail row, reverse contactor
    // on the second row, three door buttons, motor below the enclosure.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 250, y: 80 },
      { id: "K1", type: "contactor", label: "Forward", hmiAddress: "K1", x: 430, y: 80 },
      { id: "K2", type: "contactor", label: "Reverse", hmiAddress: "K2", x: 430, y: 220 },
      { id: "S1", type: "button-no", label: "Forward", hmiAddress: "S1", x: 70, y: 120 },
      { id: "S2", type: "button-no", label: "Reverse", hmiAddress: "S2", x: 70, y: 220 },
      { id: "S3", type: "button-nc", label: "Stop", hmiAddress: "S3", x: 70, y: 320 },
      { id: "M1", type: "motor3", label: "Motor", hmiAddress: "M1", x: 430, y: 390 }
    ],
    // Diagram sheet: two power branches (K1 straight, K2 phase-swapped) into
    // one motor; two mirrored control rungs with cross interlocks.
    schematic: [
      { componentId: "PS", part: "phases", x: 150, y: 40 },
      { componentId: "K1", part: "main", x: 110, y: 150 },
      { componentId: "K2", part: "main", x: 250, y: 150 },
      { componentId: "M1", part: "motor", x: 150, y: 330 },
      { componentId: "S3", part: "contact", x: 430, y: 110 },
      { componentId: "S1", part: "contact", x: 380, y: 200 },
      { componentId: "K1", part: "aux13", x: 315, y: 200 },
      { componentId: "K2", part: "aux21", x: 380, y: 290 },
      { componentId: "K1", part: "coil", x: 380, y: 380 },
      { componentId: "S2", part: "contact", x: 490, y: 200 },
      { componentId: "K2", part: "aux13", x: 555, y: 200 },
      { componentId: "K1", part: "aux21", x: 490, y: 290 },
      { componentId: "K2", part: "coil", x: 490, y: 380 },
      { componentId: "PS", part: "npe", x: 435, y: 470 }
    ]
  },
  maxWires: 32,
  scenarios: [
    {
      name: "Forward runs and seals in",
      steps: [
        { label: "At rest", holdMs: 100, expect: { K1: false, K2: false, M1: false } },
        {
          label: "Press Forward",
          setInputs: { S1: true },
          holdMs: 150,
          expect: { K1: true, K2: false, M1: true },
          expectMachine: { M1_direction: "fwd" }
        },
        {
          label: "Release Forward",
          setInputs: { S1: false },
          holdMs: 200,
          expect: { K1: true, M1: true }
        }
      ]
    },
    {
      name: "Reverse runs and seals in",
      steps: [
        {
          label: "Press Reverse",
          setInputs: { S2: true },
          holdMs: 150,
          expect: { K2: true, K1: false, M1: true },
          expectMachine: { M1_direction: "rev" }
        },
        {
          label: "Release Reverse",
          setInputs: { S2: false },
          holdMs: 200,
          expect: { K2: true, M1: true },
          expectMachine: { M1_direction: "rev" }
        }
      ]
    },
    {
      name: "Stop works from either direction",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        { label: "Press Stop", setInputs: { S3: true }, holdMs: 100, expect: { K1: false, K2: false, M1: false } },
        { label: "Release Stop", setInputs: { S3: false }, holdMs: 150, expect: { M1: false } }
      ]
    },
    {
      name: "Interlock blocks a live reversal",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { K1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { K1: true } },
        {
          label: "Press Reverse while running forward",
          setInputs: { S2: true },
          holdMs: 200,
          expect: { K1: true, K2: false, M1: true },
          expectMachine: { shorted: false, M1_direction: "fwd" }
        },
        {
          label: "Release Reverse: still forward",
          setInputs: { S2: false },
          holdMs: 150,
          expect: { K1: true, K2: false },
          expectMachine: { M1_direction: "fwd" }
        }
      ]
    },
    {
      name: "Stop, then reverse",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { K1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { K1: true } },
        { label: "Press Stop", setInputs: { S3: true }, holdMs: 100, expect: { K1: false } },
        { label: "Release Stop", setInputs: { S3: false }, holdMs: 100, expect: { K1: false } },
        {
          label: "Press Reverse",
          setInputs: { S2: true },
          holdMs: 150,
          expect: { K2: true, M1: true },
          expectMachine: { M1_direction: "rev" }
        }
      ]
    },
    {
      name: "Nothing runs on its own",
      steps: [
        {
          label: "No buttons pressed",
          holdMs: 300,
          expect: { K1: false, K2: false, M1: false },
          expectMachine: { shorted: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/15-cabinet-indication.ts
var cabinetIndication = {
  kind: "cabinet",
  slug: "cabinet-indication",
  title: "Run & Trip Indication",
  difficulty: "medium",
  order: 19,
  category: "control-cabinet",
  summary: "Add pilot lights to a DOL starter: a run lamp on the coil, a trip lamp on the overload.",
  briefing: [
    "The DOL starter from the earlier work order is back on the bench. This time the",
    "cabinet door gets two pilot lights, so an operator can see at a glance what the",
    "starter is doing.",
    "",
    "## Equipment",
    "- K1 CONTACTOR, F1 THERMAL OVERLOAD, S1 START and S2 STOP: as in the DOL starter.",
    "- F1 97-98: an auxiliary contact that closes when the overload trips.",
    "- H1 RUN LAMP (green) and H2 TRIP LAMP (red): terminals X1 and X2 each.",
    "",
    "## Power circuit",
    "1. All three phases through the contactor mains and the overload mains to the",
    "   motor, exactly as in the DOL work order (L1 to U, L2 to V, L3 to W).",
    "",
    "## Control circuit",
    "1. L1 through STOP (S2 21-22), then START (S1 13-14), sealed across by K1 13-14.",
    "2. Into the coil K1.A1-A2, then out through F1 95-96 to N.",
    "",
    "## Indication",
    "- RUN lamp: wire H1 in parallel with the coil, X1 to K1.A1 and X2 to K1.A2. It",
    "  then sees exactly the voltage the coil sees and lights only when K1 really",
    "  pulls in.",
    "- TRIP lamp: give it its own rung, L1 through F1 97-98 to H2.X1, and H2.X2 to N.",
    "  Feeding it straight from L1 is what makes it work while the control rung is dead.",
    "",
    "## Acceptance",
    "- Starting the motor lights the run lamp; stopping it clears the lamp.",
    "- An overload trip stops the motor, clears the run lamp, lights the trip lamp, and",
    "  blocks a restart until the overload is reset."
  ].join("\n"),
  hints: [
    "Run lamp: H1.X1 to K1.A1 and H1.X2 to K1.A2, so the lamp sees exactly the voltage the coil sees.",
    "Trip lamp: L1 \u2192 F1.97 \u2026 F1.98 \u2192 H2.X1 \u2026 H2.X2 \u2192 N. Feed it straight from L1 so it works even while the control rung is dead.",
    "Control path: L1 \u2192 S2.21 \u2026 S2.22 \u2192 S1.13 \u2026 S1.14 \u2192 K1.A1 \u2026 K1.A2 \u2192 F1.95 \u2026 F1.96 \u2192 N, with K1.13/14 sealing across S1.",
    'Use the "Overload trip (test)" toggle to verify: motor and run lamp drop, trip lamp lights, and nothing restarts on reset.'
  ],
  devices: [
    { address: "S1", label: "Start", io: "input", widget: "momentary" },
    { address: "S2", label: "Stop", io: "input", widget: "momentary" },
    { address: "F1T", label: "Overload trip (test)", io: "input", widget: "toggle" },
    { address: "K1", label: "Contactor", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "H1", label: "Run lamp", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "H2", label: "Trip lamp", io: "output", widget: "lamp", color: "#ef4444" },
    { address: "M1", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  cabinet: {
    // Panel: same two rail rows as the DOL starter; the door strip grows two
    // pilot lights under the buttons.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 250, y: 80 },
      { id: "K1", type: "contactor", label: "Contactor", hmiAddress: "K1", x: 430, y: 80 },
      { id: "F1", type: "overload", label: "Overload relay", hmiAddress: "F1T", x: 250, y: 220 },
      { id: "S1", type: "button-no", label: "Start", hmiAddress: "S1", x: 70, y: 150 },
      { id: "S2", type: "button-nc", label: "Stop", hmiAddress: "S2", x: 70, y: 250 },
      { id: "H1", type: "lamp", label: "Run", hmiAddress: "H1", x: 70, y: 350 },
      { id: "H2", type: "lamp", label: "Trip", hmiAddress: "H2", x: 70, y: 450 },
      { id: "M1", type: "motor3", label: "Motor", hmiAddress: "M1", x: 430, y: 380 }
    ],
    // Diagram sheet: DOL power column on the left; control rung with the run
    // lamp parallel to the coil, and a separate trip-lamp rung on the right.
    schematic: [
      { componentId: "PS", part: "phases", x: 140, y: 40 },
      { componentId: "K1", part: "main", x: 140, y: 140 },
      { componentId: "F1", part: "main", x: 140, y: 240 },
      { componentId: "M1", part: "motor", x: 140, y: 350 },
      { componentId: "S2", part: "contact", x: 420, y: 120 },
      { componentId: "S1", part: "contact", x: 420, y: 210 },
      { componentId: "K1", part: "aux13", x: 500, y: 210 },
      { componentId: "K1", part: "coil", x: 420, y: 310 },
      { componentId: "H1", part: "lamp", x: 500, y: 310 },
      { componentId: "F1", part: "aux95", x: 420, y: 400 },
      { componentId: "PS", part: "npe", x: 420, y: 490 },
      { componentId: "F1", part: "aux97", x: 590, y: 120 },
      { componentId: "H2", part: "lamp", x: 590, y: 300 },
      { componentId: "K1", part: "aux21", x: 660, y: 400 }
    ]
  },
  maxWires: 28,
  scenarios: [
    {
      name: "Start, seal in, run lamp follows",
      steps: [
        { label: "At rest", holdMs: 100, expect: { K1: false, M1: false, H1: false, H2: false } },
        {
          label: "Press Start",
          setInputs: { S1: true },
          holdMs: 150,
          expect: { K1: true, M1: true, H1: true, H2: false },
          expectMachine: { M1_direction: "fwd" }
        },
        {
          label: "Release Start",
          setInputs: { S1: false },
          holdMs: 200,
          expect: { K1: true, M1: true, H1: true }
        }
      ]
    },
    {
      name: "Stop drops motor and run lamp",
      steps: [
        { label: "Press Start", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release Start", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Press Stop",
          setInputs: { S2: true },
          holdMs: 100,
          expect: { K1: false, M1: false, H1: false }
        },
        {
          label: "Release Stop",
          setInputs: { S2: false },
          holdMs: 150,
          expect: { K1: false, M1: false, H1: false }
        }
      ]
    },
    {
      name: "Trip lights the trip lamp",
      steps: [
        { label: "Start the motor", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release Start", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Overload trips",
          setInputs: { F1T: true },
          holdMs: 150,
          expect: { K1: false, M1: false, H1: false, H2: true }
        },
        {
          label: "Overload resets: lamp clears, no self-restart",
          setInputs: { F1T: false },
          holdMs: 200,
          expect: { K1: false, M1: false, H1: false, H2: false }
        }
      ]
    },
    {
      name: "Nothing runs on its own",
      steps: [
        {
          label: "No buttons pressed",
          holdMs: 300,
          expect: { K1: false, M1: false, H1: false, H2: false },
          expectMachine: { shorted: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/16-cabinet-reversing-protected.ts
var cabinetReversingProtected = {
  kind: "cabinet",
  slug: "cabinet-reversing-protected",
  title: "Reversing with Protection",
  difficulty: "hard",
  order: 20,
  category: "control-cabinet",
  summary: "The full machine: reversing starter with overload, emergency stop and three pilot lights.",
  briefing: [
    "Commission the complete reversing starter for motor M1. This cabinet has",
    "everything a real one does: two contactors, a shared overload, an emergency stop",
    "and three pilot lights.",
    "",
    "## Equipment",
    "- K1 FORWARD and K2 REVERSE contactors, and F1 THERMAL OVERLOAD.",
    "- S0 EMERGENCY STOP (NC), S3 STOP (NC), S1 FORWARD (NO), S2 REVERSE (NO).",
    "- H1 FORWARD (green), H2 REVERSE (blue), H3 TRIP (red).",
    "",
    "## Power circuit",
    "1. Forward: L1 to K1.1, L2 to K1.3, L3 to K1.5. Reverse: two phases swapped into",
    "   K2, for example L3 to K2.1, L2 to K2.3, L1 to K2.5.",
    "2. Join both contactor outputs onto the same overload inputs (K1.2 and K2.2 to",
    "   F1.1, and so on), so one overload protects both directions.",
    "3. F1.2 to U, F1.4 to V, F1.6 to W.",
    "",
    "## Control circuit",
    "1. Build the common feed first: L1 through the E-Stop S0 (21-22), the overload",
    "   contact F1 95-96, and the STOP button S3 (21-22).",
    "2. Split that feed to the two start buttons, S1.13 and S2.13.",
    "3. Forward rung: S1.14 to K2 21-22 (the interlock), then K1.A1-A2 to N, sealed by",
    "   K1 13-14 across S1.",
    "4. Reverse rung: mirror it through K1 21-22 into K2.A1-A2, sealed by K2 13-14",
    "   across S2.",
    "",
    "## Indication",
    "- H1 in parallel with the K1 coil and H2 in parallel with the K2 coil (X1 to A1,",
    "  X2 to A2).",
    "- H3 on its own rung: L1 through F1 97-98 to H3.X1, and H3.X2 to N, so the trip",
    "  shows whatever else is going on.",
    "",
    "## Safety rules",
    "- The E-Stop and the overload belong in the common feed, never in one direction's",
    "  rung. Both directions have to drop out.",
    "- The cross interlock between the coils is what stops K1 and K2 closing together",
    "  and shorting phase to phase."
  ].join("\n"),
  hints: [
    "Common feed: L1 \u2192 S0.21 \u2026 S0.22 \u2192 F1.95 \u2026 F1.96 \u2192 S3.21 \u2026 S3.22, then split to S1.13 and S2.13.",
    "Forward rung: S1.14 \u2192 K2.21 \u2026 K2.22 \u2192 K1.A1 \u2026 K1.A2 \u2192 N, sealed by K1.13/14 across S1, with H1 in parallel with the coil (X1\u2192A1, X2\u2192A2). Mirror everything for reverse through K1.21-22.",
    "Forward power: L1\u2192K1.1, L2\u2192K1.3, L3\u2192K1.5. Reverse power: swap two phases into K2 (e.g. L3\u2192K2.1, L2\u2192K2.3, L1\u2192K2.5).",
    "Join both contactor outputs onto the overload inputs (K1.2 and K2.2 \u2192 F1.1, \u2026), then F1.2\u2192U, F1.4\u2192V, F1.6\u2192W.",
    "Trip lamp: L1 \u2192 F1.97 \u2026 F1.98 \u2192 H3.X1 \u2026 H3.X2 \u2192 N."
  ],
  devices: [
    { address: "S1", label: "Forward", io: "input", widget: "momentary" },
    { address: "S2", label: "Reverse", io: "input", widget: "momentary" },
    { address: "S3", label: "Stop", io: "input", widget: "momentary" },
    { address: "S0", label: "Emergency stop", io: "input", widget: "estop" },
    { address: "F1T", label: "Overload trip (test)", io: "input", widget: "toggle" },
    { address: "K1", label: "Contactor FWD", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "K2", label: "Contactor REV", io: "output", widget: "lamp", color: "#a78bfa" },
    { address: "H1", label: "Forward lamp", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "H2", label: "Reverse lamp", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "H3", label: "Trip lamp", io: "output", widget: "lamp", color: "#ef4444" },
    { address: "M1", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  cabinet: {
    // Panel: supply + forward contactor on the top row, overload + reverse
    // contactor on the second row; the door strip is a 3-column grid —
    // buttons across the top, pilot lights below, e-stop centered at the
    // bottom; motor below the enclosure. The rail rows sit further right
    // than in the other cabinet puzzles to make room for the wide strip.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 420, y: 80 },
      { id: "K1", type: "contactor", label: "Forward", hmiAddress: "K1", x: 600, y: 80 },
      { id: "F1", type: "overload", label: "Overload relay", hmiAddress: "F1T", x: 420, y: 220 },
      { id: "K2", type: "contactor", label: "Reverse", hmiAddress: "K2", x: 600, y: 220 },
      { id: "S1", type: "button-no", label: "Forward", hmiAddress: "S1", x: 70, y: 120 },
      { id: "S2", type: "button-no", label: "Reverse", hmiAddress: "S2", x: 154, y: 120 },
      { id: "S3", type: "button-nc", label: "Stop", hmiAddress: "S3", x: 238, y: 120 },
      { id: "H1", type: "lamp", label: "Forward", hmiAddress: "H1", x: 70, y: 210 },
      { id: "H2", type: "lamp", label: "Reverse", hmiAddress: "H2", x: 154, y: 210 },
      { id: "H3", type: "lamp", label: "Trip", hmiAddress: "H3", x: 238, y: 210 },
      { id: "S0", type: "button-nc", label: "E-Stop", hmiAddress: "S0", x: 154, y: 300 },
      { id: "M1", type: "motor3", label: "Motor", hmiAddress: "M1", x: 600, y: 400 }
    ],
    // Diagram sheet: power on the left (both mains into the overload, then the
    // motor); the common e-stop/overload/stop feed at the top right, then the
    // two mirrored sealed direction rungs with coil-parallel lamps, and the
    // trip-lamp rung at the far right.
    schematic: [
      { componentId: "PS", part: "phases", x: 150, y: 40 },
      { componentId: "K1", part: "main", x: 110, y: 150 },
      { componentId: "K2", part: "main", x: 250, y: 150 },
      { componentId: "F1", part: "main", x: 150, y: 260 },
      { componentId: "M1", part: "motor", x: 150, y: 370 },
      { componentId: "S0", part: "contact", x: 430, y: 60 },
      { componentId: "F1", part: "aux95", x: 430, y: 150 },
      { componentId: "S3", part: "contact", x: 430, y: 240 },
      { componentId: "S1", part: "contact", x: 380, y: 330 },
      { componentId: "K1", part: "aux13", x: 315, y: 330 },
      { componentId: "K2", part: "aux21", x: 380, y: 420 },
      { componentId: "K1", part: "coil", x: 380, y: 510 },
      { componentId: "H1", part: "lamp", x: 315, y: 510 },
      { componentId: "S2", part: "contact", x: 490, y: 330 },
      { componentId: "K2", part: "aux13", x: 555, y: 330 },
      { componentId: "K1", part: "aux21", x: 490, y: 420 },
      { componentId: "K2", part: "coil", x: 490, y: 510 },
      { componentId: "H2", part: "lamp", x: 555, y: 510 },
      { componentId: "F1", part: "aux97", x: 630, y: 330 },
      { componentId: "H3", part: "lamp", x: 630, y: 510 },
      { componentId: "PS", part: "npe", x: 435, y: 600 }
    ]
  },
  maxWires: 44,
  scenarios: [
    {
      name: "Forward runs with its lamp",
      steps: [
        {
          label: "At rest",
          holdMs: 100,
          expect: { K1: false, K2: false, M1: false, H1: false, H2: false, H3: false }
        },
        {
          label: "Press Forward",
          setInputs: { S1: true },
          holdMs: 150,
          expect: { K1: true, K2: false, M1: true, H1: true, H2: false },
          expectMachine: { M1_direction: "fwd" }
        },
        {
          label: "Release Forward",
          setInputs: { S1: false },
          holdMs: 200,
          expect: { K1: true, M1: true, H1: true }
        }
      ]
    },
    {
      name: "Reverse runs with its lamp",
      steps: [
        {
          label: "Press Reverse",
          setInputs: { S2: true },
          holdMs: 150,
          expect: { K2: true, K1: false, M1: true, H2: true, H1: false },
          expectMachine: { M1_direction: "rev" }
        },
        {
          label: "Release Reverse",
          setInputs: { S2: false },
          holdMs: 200,
          expect: { K2: true, M1: true, H2: true },
          expectMachine: { M1_direction: "rev" }
        }
      ]
    },
    {
      name: "Stop works from either direction",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Press Stop",
          setInputs: { S3: true },
          holdMs: 100,
          expect: { K1: false, K2: false, M1: false, H1: false, H2: false }
        },
        { label: "Release Stop", setInputs: { S3: false }, holdMs: 150, expect: { M1: false } }
      ]
    },
    {
      name: "Interlock blocks a live reversal",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { K1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { K1: true } },
        {
          label: "Press Reverse while running forward",
          setInputs: { S2: true },
          holdMs: 200,
          expect: { K1: true, K2: false, M1: true, H2: false },
          expectMachine: { shorted: false, M1_direction: "fwd" }
        },
        {
          label: "Release Reverse: still forward",
          setInputs: { S2: false },
          holdMs: 150,
          expect: { K1: true, K2: false },
          expectMachine: { M1_direction: "fwd" }
        }
      ]
    },
    {
      name: "Emergency stop kills everything",
      steps: [
        { label: "Run forward", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Hit the E-Stop",
          setInputs: { S0: true },
          holdMs: 150,
          expect: { K1: false, K2: false, M1: false, H1: false, H2: false }
        },
        {
          label: "Release the E-Stop: no self-restart",
          setInputs: { S0: false },
          holdMs: 200,
          expect: { K1: false, K2: false, M1: false }
        }
      ]
    },
    {
      name: "Overload trip stops the motor and lights the trip lamp",
      steps: [
        { label: "Run reverse", setInputs: { S2: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release", setInputs: { S2: false }, holdMs: 100, expect: { M1: true } },
        {
          label: "Overload trips",
          setInputs: { F1T: true },
          holdMs: 150,
          expect: { K1: false, K2: false, M1: false, H1: false, H2: false, H3: true }
        },
        {
          label: "Overload resets: lamp clears, no self-restart",
          setInputs: { F1T: false },
          holdMs: 200,
          expect: { K1: false, K2: false, M1: false, H3: false }
        }
      ]
    },
    {
      name: "Nothing runs on its own",
      steps: [
        {
          label: "No buttons pressed",
          holdMs: 300,
          expect: { K1: false, K2: false, M1: false, H1: false, H2: false, H3: false },
          expectMachine: { shorted: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/17-run-on-timer.ts
var runOnTimer = {
  kind: "ladder",
  slug: "run-on-timer",
  title: "Extractor Run-On",
  difficulty: "medium",
  order: 6,
  category: "timers-counters",
  summary: "Keep an extractor fan running for 3 seconds after the motor stops (off-delay).",
  briefing: [
    "A grinding motor throws dust, so the extraction fan above it has to keep clearing",
    "the air for a few seconds after the motor stops. The PLC has only on-delay timers,",
    "so this off-delay has to be built from a seal-in and a timer.",
    "",
    "## Equipment",
    "- X0 START and X1 STOP: momentary push buttons.",
    "- Y0 MOTOR: the grinder drive.",
    "- Y1 EXTRACTOR FAN.",
    "- T0: run-on delay, preset K=30 (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Press START. The motor Y0 runs and seals in, and the extractor Y1 runs with it.",
    "2. Press STOP. The motor drops out at once, but the fan holds itself on.",
    "3. 3.0 seconds later the fan switches off on its own.",
    "4. At power-up, before the motor has ever run, the fan stays off. No fan running",
    "   on an untouched machine.",
    "",
    "## Field notes",
    "- Timer presets are in units of 100 ms, so K=30 = 3.0 s.",
    "- Run the timer only while the fan is on and the motor is off. That way it never",
    "  counts during normal running, and it resets itself ready for the next stop."
  ].join("\n"),
  hints: [
    "Rung 1: the usual seal-in motor, (X0 OR Y0) in series with normally-closed X1 \u2192 Y0.",
    "Rung 2: seal the fan Y1 from (Y0 OR (Y1 AND normally-closed T0)). It follows the motor directly, and once the motor drops it holds itself until the timer finishes.",
    "Rung 3: run the timer only while the fan is on but the motor is off, so Y1 AND normally-closed Y0 \u2192 T0 (K=30). That way it never counts (and never trips the fan) until an actual stop, and it resets as soon as the fan drops."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "Stop", io: "input", widget: "momentary" },
    { address: "Y0", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Extractor Fan", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  registers: [{ address: "T0", label: "Run-on delay", note: "on-delay, preset K=30 = 3.0 s" }],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "timer"],
  maxRungs: 4,
  processId: "passthrough",
  scenarios: [
    {
      name: "Fan runs on for 3 s after the motor stops",
      steps: [
        {
          label: "Press Start: motor and fan run",
          setInputs: { X0: true },
          holdMs: 200,
          expect: { Y0: true, Y1: true }
        },
        {
          label: "Release Start: motor seals in",
          setInputs: { X0: false },
          holdMs: 200,
          expect: { Y0: true, Y1: true }
        },
        {
          label: "Press Stop: motor drops, fan keeps running",
          setInputs: { X1: true },
          holdMs: 100,
          expect: { Y0: false, Y1: true }
        },
        {
          label: "Release Stop: fan still clearing (under 3 s)",
          setInputs: { X1: false },
          holdMs: 2400,
          expect: { Y0: false, Y1: true }
        },
        {
          label: "Past 3 s: fan switches off",
          holdMs: 900,
          expect: { Y0: false, Y1: false }
        }
      ]
    },
    {
      name: "No fan before the first start",
      steps: [
        {
          label: "Idle from power-up: nothing runs",
          holdMs: 3500,
          expect: { Y0: false, Y1: false }
        }
      ]
    },
    {
      name: "Restarting cancels the run-on",
      steps: [
        { label: "Start", setInputs: { X0: true }, holdMs: 150, expect: { Y0: true, Y1: true } },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 100, expect: { Y0: true } },
        { label: "Stop", setInputs: { X1: true }, holdMs: 100, expect: { Y0: false, Y1: true } },
        { label: "Release Stop: mid run-on", setInputs: { X1: false }, holdMs: 1500, expect: { Y1: true } },
        {
          label: "Restart before the fan times out",
          setInputs: { X0: true },
          holdMs: 200,
          expect: { Y0: true, Y1: true }
        },
        { label: "Release Start", setInputs: { X0: false }, holdMs: 200, expect: { Y0: true, Y1: true } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/18-flasher.ts
var flasher = {
  kind: "ladder",
  slug: "flasher",
  title: "Hazard Flasher",
  difficulty: "hard",
  order: 7,
  category: "timers-counters",
  summary: "Blink a hazard beacon ~1 s on / 1 s off with a two-timer oscillator.",
  briefing: [
    "A hazard beacon over a shared aisle has to blink while the hazard switch is on.",
    "A single on-delay timer fires only once, so the flash rate comes from two timers",
    "cross-coupled into an oscillator.",
    "",
    "## Equipment",
    "- X0 HAZARD: maintained switch.",
    "- Y0 BEACON: amber lamp.",
    "- T0 and T1: the on phase and the off phase, preset K=10 each (see Working",
    "  Registers).",
    "",
    "## Sequence of operation",
    "1. Turn the hazard switch on. The beacon lights.",
    "2. It goes dark about a second later, lights again a second after that, and keeps",
    "   alternating for as long as the switch is held.",
    "3. Turn the switch off. The flashing stops at once and the beacon stays dark.",
    "",
    "## Field notes",
    "- Timer presets are in units of 100 ms, so K=10 = 1.0 s.",
    "- The oscillator is two rungs: T0 times one phase and is broken by T1, and T1 is",
    "  driven by T0. Each timer resetting the other is what makes the pattern repeat.",
    "- Read the lamp off the oscillator on its own rung, so the switch can black it out",
    "  instantly without waiting for a phase to finish."
  ].join("\n"),
  hints: [
    "Rung 1: run T0 (K=10) from X0 in series with a normally-closed T1 contact.",
    "Rung 2: run T1 (K=10) from a normally-open T0 contact.",
    "When T1 finishes it opens rung 1, which resets T0; that in turn resets T1, and the cycle starts over.",
    "Rung 3: light the beacon while the switch is on but T0 has not finished its phase: X0 in series with a normally-closed T0 contact \u2192 Y0."
  ],
  devices: [
    { address: "X0", label: "Hazard", io: "input", widget: "toggle" },
    { address: "Y0", label: "Beacon", io: "output", widget: "lamp", color: "#f59e0b" }
  ],
  registers: [
    { address: "T0", label: "On phase", note: "on-delay, preset K=10 = 1.0 s" },
    { address: "T1", label: "Off phase", note: "on-delay, preset K=10 = 1.0 s" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "timer"],
  maxRungs: 4,
  processId: "passthrough",
  scenarios: [
    {
      name: "Beacon flashes while enabled",
      steps: [
        { label: "Switch on: first flash is lit", setInputs: { X0: true }, holdMs: 500, expect: { Y0: true } },
        { label: "First gap", holdMs: 1e3, expect: { Y0: false } },
        { label: "Second flash", holdMs: 1e3, expect: { Y0: true } },
        { label: "Second gap", holdMs: 1e3, expect: { Y0: false } }
      ]
    },
    {
      name: "Disabled beacon stays dark",
      steps: [
        { label: "Switch off: dark", holdMs: 1500, expect: { Y0: false } },
        { label: "Switch on: starts flashing", setInputs: { X0: true }, holdMs: 500, expect: { Y0: true } },
        { label: "Switch off: goes dark at once", setInputs: { X0: false }, holdMs: 400, expect: { Y0: false } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/19-two-hand-press.ts
var twoHandPress = {
  kind: "ladder",
  slug: "two-hand-press",
  title: "Two-Hand Press",
  difficulty: "medium",
  order: 10,
  category: "stations",
  summary: "Advance a stamping press only while both palm buttons are held, with anti-repeat.",
  briefing: [
    "A stamping press must be impossible to operate one-handed. The two palm buttons",
    "sit far enough apart that both hands are occupied while the ram is moving, and",
    "the control has to enforce that, including against an operator who tapes one",
    "button down.",
    "",
    "## Equipment",
    "- X0 PALM LEFT and X1 PALM RIGHT: momentary palm buttons.",
    "- X2 E-STOP: maintained mushroom, wired normally closed.",
    "- X3 AT BOTTOM: machine-driven sensor at the end of the stroke.",
    "- Y0 PRESS: the ram advance. Drop the output and the ram retracts.",
    "- Y1 STROKE COMPLETE lamp, and M0 the done latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. The ram advances only while both palms are held and the E-Stop is healthy.",
    "2. Release either palm and the ram retracts at once, part way down or not.",
    "3. AT BOTTOM (X3) finishes the stroke: retract the ram and light STROKE COMPLETE.",
    "4. The press must not advance again until both palms have been released and",
    "   pressed afresh.",
    "",
    "## Interlocks and safety",
    "- The anti-repeat rule is the point of the exercise: holding both palms through",
    "  the bottom of the stroke must not start a second one.",
    "- The E-Stop is normally closed, so X2 reads ON while healthy.",
    "- One mouse cannot hold two buttons. Hold the number keys shown on the operator",
    "  panel to press both palms at once."
  ].join("\n"),
  hints: [
    "Rung 1: advance Y0 from X0 AND X1 AND X2 (all normally-open) in series with a normally-closed done-latch M0. The latch is what blocks a repeat stroke.",
    "Rung 2: SET M0 when the ram bottoms out (normally-open X3).",
    "Rung 3: RESET M0 only when both palms are released, so normally-closed X0 in series with normally-closed X1.",
    "Rung 4: drive the STROKE COMPLETE lamp Y1 from M0."
  ],
  devices: [
    { address: "X0", label: "Palm Left", io: "input", widget: "momentary" },
    { address: "X1", label: "Palm Right", io: "input", widget: "momentary" },
    { address: "X2", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "X3", label: "At Bottom", io: "input", widget: "sensor" },
    { address: "Y0", label: "Press", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Stroke Complete", io: "output", widget: "lamp", color: "#22c55e" }
  ],
  registers: [
    { address: "M0", label: "Done latch", note: "blocks a repeat stroke until both palms release" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 6,
  processId: "press",
  scenarios: [
    {
      name: "Both hands complete one stroke, then it locks out",
      steps: [
        {
          label: "Left palm only: nothing moves",
          setInputs: { X0: true },
          holdMs: 300,
          expect: { Y0: false }
        },
        {
          label: "Add the right palm: press advances",
          setInputs: { X1: true },
          holdMs: 300,
          expect: { Y0: true, X3: false }
        },
        {
          label: "Ram bottoms out: retract and latch complete",
          holdMs: 600,
          expect: { Y0: false, Y1: true }
        },
        {
          label: "Still holding both: no repeat stroke",
          holdMs: 400,
          expect: { Y0: false, Y1: true }
        },
        {
          label: "Release both palms: lockout clears",
          setInputs: { X0: false, X1: false },
          holdMs: 300,
          expect: { Y1: false }
        }
      ]
    },
    {
      name: "Releasing a hand retracts the ram",
      steps: [
        { label: "Both palms: advancing", setInputs: { X0: true, X1: true }, holdMs: 200, expect: { Y0: true } },
        { label: "Let go of the right palm", setInputs: { X1: false }, holdMs: 250, expect: { Y0: false, Y1: false } },
        { label: "Grab it again: advances once more", setInputs: { X1: true }, holdMs: 200, expect: { Y0: true } }
      ]
    },
    {
      name: "E-stop drops the press",
      steps: [
        { label: "Both palms: advancing", setInputs: { X0: true, X1: true }, holdMs: 200, expect: { Y0: true } },
        { label: "Hit the E-Stop", setInputs: { X2: false }, holdMs: 200, expect: { Y0: false } },
        {
          label: "Release palms and reset the E-Stop",
          setInputs: { X0: false, X1: false, X2: true },
          holdMs: 200,
          expect: { Y0: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/20-cabinet-two-station.ts
var cabinetTwoStation = {
  kind: "cabinet",
  slug: "cabinet-two-station",
  title: "Control from Two Stations",
  difficulty: "medium",
  order: 17,
  category: "control-cabinet",
  summary: "Start and stop one DOL motor from two separate push-button stations.",
  briefing: [
    "Motor M1 is started and stopped from two places: a local station on the cabinet",
    "door and a remote station at the far end of the line. Either start button has to",
    "run it, and either stop button has to halt it.",
    "",
    "## Equipment",
    "- S1 START and S2 STOP: the local station.",
    "- S3 START and S4 STOP: the remote station.",
    "- K1 CONTACTOR, F1 THERMAL OVERLOAD, M1 MOTOR.",
    "",
    "## Power circuit",
    "1. The usual DOL path: all three phases through the contactor mains, then the",
    "   overload mains, then the motor (L1 to U, L2 to V, L3 to W).",
    "",
    "## Control circuit",
    "1. Put both STOP buttons in series from L1: S2 (21-22), then S4 (21-22). Either",
    "   one breaks the rung.",
    "2. Put both START buttons in parallel after the stops, so either one makes the",
    "   circuit.",
    "3. Add the seal-in auxiliary K1 13-14 in parallel with the whole start group, not",
    "   with one button.",
    "4. Finish through the coil K1.A1-A2 and the overload contact F1 95-96 to N.",
    "",
    "## Field notes",
    "- Stops in series, starts in parallel. That pairing is the whole pattern for",
    "  multi-station control, and it scales to as many stations as you like.",
    "- Sealing across only one start button leaves the other station able to start the",
    "  motor but not to hold it."
  ].join("\n"),
  hints: [
    "Stops in series: L1 \u2192 S2.21 \u2026 S2.22 \u2192 S4.21 \u2026 S4.22 \u2192 (start group).",
    "Starts in parallel: tie S1.13, S3.13 and the seal K1.13 all to the node after the stops (S4.22); tie S1.14, S3.14 and K1.14 all to the coil K1.A1.",
    "Coil return: K1.A2 \u2192 F1.95 \u2026 F1.96 \u2192 N.",
    "Power path per phase: L1 \u2192 K1.1, K1.2 \u2192 F1.1, F1.2 \u2192 U (and 3/4 \u2192 V, 5/6 \u2192 W)."
  ],
  devices: [
    { address: "S1", label: "Start (local)", io: "input", widget: "momentary" },
    { address: "S2", label: "Stop (local)", io: "input", widget: "momentary" },
    { address: "S3", label: "Start (remote)", io: "input", widget: "momentary" },
    { address: "S4", label: "Stop (remote)", io: "input", widget: "momentary" },
    { address: "F1T", label: "Overload trip (test)", io: "input", widget: "toggle" },
    { address: "K1", label: "Contactor", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "M1", label: "Motor", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  cabinet: {
    // Panel: supply + contactor on the top rail, overload on the second; the two
    // button stations side by side on the door strip (start over stop each),
    // motor below the enclosure.
    components: [
      { id: "PS", type: "supply3ph", label: "400V supply", x: 250, y: 80 },
      { id: "K1", type: "contactor", label: "Contactor", hmiAddress: "K1", x: 430, y: 80 },
      { id: "F1", type: "overload", label: "Overload relay", hmiAddress: "F1T", x: 250, y: 220 },
      { id: "S1", type: "button-no", label: "Start (local)", hmiAddress: "S1", x: 70, y: 120 },
      { id: "S2", type: "button-nc", label: "Stop (local)", hmiAddress: "S2", x: 70, y: 230 },
      { id: "S3", type: "button-no", label: "Start (remote)", hmiAddress: "S3", x: 154, y: 120 },
      { id: "S4", type: "button-nc", label: "Stop (remote)", hmiAddress: "S4", x: 154, y: 230 },
      { id: "M1", type: "motor3", label: "Motor", hmiAddress: "M1", x: 430, y: 380 }
    ],
    // Diagram sheet: power circuit on the left (rails → K1 main → F1 main →
    // motor); control rung on the right — both stops in series at the top, the
    // parallel start/seal group below, then coil and overload NC to N. Spare
    // aux contacts parked at the right margin.
    schematic: [
      { componentId: "PS", part: "phases", x: 140, y: 40 },
      { componentId: "K1", part: "main", x: 140, y: 140 },
      { componentId: "F1", part: "main", x: 140, y: 240 },
      { componentId: "M1", part: "motor", x: 140, y: 350 },
      { componentId: "S2", part: "contact", x: 470, y: 60 },
      { componentId: "S4", part: "contact", x: 470, y: 150 },
      { componentId: "S1", part: "contact", x: 400, y: 250 },
      { componentId: "S3", part: "contact", x: 470, y: 250 },
      { componentId: "K1", part: "aux13", x: 540, y: 250 },
      { componentId: "K1", part: "coil", x: 470, y: 360 },
      { componentId: "F1", part: "aux95", x: 470, y: 450 },
      { componentId: "PS", part: "npe", x: 470, y: 540 },
      { componentId: "K1", part: "aux21", x: 660, y: 60 },
      { componentId: "F1", part: "aux97", x: 660, y: 150 }
    ]
  },
  maxWires: 26,
  scenarios: [
    {
      name: "Local start, local stop",
      steps: [
        { label: "At rest", holdMs: 100, expect: { K1: false, M1: false } },
        {
          label: "Press local Start",
          setInputs: { S1: true },
          holdMs: 150,
          expect: { K1: true, M1: true },
          expectMachine: { M1_direction: "fwd" }
        },
        { label: "Release: sealed in", setInputs: { S1: false }, holdMs: 150, expect: { K1: true, M1: true } },
        { label: "Press local Stop", setInputs: { S2: true }, holdMs: 100, expect: { K1: false, M1: false } },
        { label: "Release Stop", setInputs: { S2: false }, holdMs: 100, expect: { M1: false } }
      ]
    },
    {
      name: "Remote start, remote stop",
      steps: [
        { label: "Press remote Start", setInputs: { S3: true }, holdMs: 150, expect: { K1: true, M1: true } },
        { label: "Release: sealed in", setInputs: { S3: false }, holdMs: 150, expect: { M1: true } },
        { label: "Press remote Stop", setInputs: { S4: true }, holdMs: 100, expect: { K1: false, M1: false } },
        { label: "Release Stop", setInputs: { S4: false }, holdMs: 100, expect: { M1: false } }
      ]
    },
    {
      name: "Either stop halts either start",
      steps: [
        { label: "Start locally", setInputs: { S1: true }, holdMs: 120, expect: { M1: true } },
        { label: "Release", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        { label: "Stop from the remote station", setInputs: { S4: true }, holdMs: 100, expect: { M1: false } },
        { label: "Release remote stop", setInputs: { S4: false }, holdMs: 100, expect: { M1: false } },
        { label: "Start remotely", setInputs: { S3: true }, holdMs: 120, expect: { M1: true } },
        { label: "Release", setInputs: { S3: false }, holdMs: 100, expect: { M1: true } },
        { label: "Stop from the local station", setInputs: { S2: true }, holdMs: 100, expect: { M1: false } }
      ]
    },
    {
      name: "Overload trip protects the motor",
      steps: [
        { label: "Start the motor", setInputs: { S1: true }, holdMs: 100, expect: { M1: true } },
        { label: "Release Start", setInputs: { S1: false }, holdMs: 100, expect: { M1: true } },
        { label: "Overload trips", setInputs: { F1T: true }, holdMs: 150, expect: { K1: false, M1: false } },
        {
          label: "Overload resets: no self-restart",
          setInputs: { F1T: false },
          holdMs: 200,
          expect: { K1: false, M1: false }
        }
      ]
    },
    {
      name: "Nothing runs on its own",
      steps: [
        {
          label: "No buttons pressed",
          holdMs: 300,
          expect: { K1: false, M1: false },
          expectMachine: { shorted: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/21-pack-basics.ts
var packBasics = {
  kind: "ladder",
  slug: "pack-basics",
  title: "Packer: Match & Push Pairs",
  difficulty: "easy",
  order: 21,
  category: "packaging",
  summary: "Boxes arrive on two lanes. When a pair lines up at the stop, push it into section 2.",
  briefing: [
    "Welcome to the box packer. Boxes arrive on two lanes and ride to an end stop, but",
    "the lanes do not stay in step. This work order commissions the 2-pack pusher that",
    "shoves matched pairs off the belt into section 2.",
    "",
    "## Equipment",
    "- X14 BOX AT STOP (near) and X15 BOX AT STOP (far): one per lane, made when that",
    "  lane's box has reached the end stop.",
    "- Y0 2-PACK PUSHER: a pneumatic cylinder. Energize it and it extends; drop it and",
    "  a spring retracts it.",
    "- X0 2-PACK IN and X1 2-PACK OUT: the cylinder's end-of-stroke sensors.",
    "",
    "## Sequence of operation",
    "1. The feed belt runs continuously and the machine starts empty. Boxes travel to",
    "   the stop on their own.",
    "2. Wait until both lanes have a box at the stop.",
    "3. Extend the pusher and hold the stroke all the way out to X1. That single stroke",
    "   delivers the pair into section 2.",
    "4. Drop the output. The spring returns the plate to X0 and the lanes refill for",
    "   the next pair.",
    "",
    "## Interlocks and safety",
    "- Never push with only one box at the stop. A single box goes in askew and jams",
    "  the machine.",
    "- Both boxes leave the sensors the moment the plate starts moving, so seal the",
    '  stroke in and let OUT (X1) break the seal. A bare "both sensors made" rung lets',
    "  go mid-stroke.",
    "- While the plate is away its L-gate blocks the lanes, so arriving boxes hold",
    "  short of the stop until the pusher is home again."
  ].join("\n"),
  hints: [
    "This is the classic seal-in with a twist: start on X14 AND X15, hold via a Y0 branch, and put a normally-closed X1 in series to end the stroke.",
    "One rung is enough: (X14\xB7X15 \u2225 Y0) \xB7 X1(NC) \u2192 Y0.",
    "The machine refeeds itself: after the pusher comes home, the next two boxes advance to the stop and the same rung fires again. Two strokes stage a 4-pack."
  ],
  devices: [
    { address: "X14", label: "Box at Stop (near)", io: "input", widget: "sensor" },
    { address: "X15", label: "Box at Stop (far)", io: "input", widget: "sensor" },
    { address: "X0", label: "2-Pack In", io: "input", widget: "sensor" },
    { address: "X1", label: "2-Pack Out", io: "input", widget: "sensor" },
    { address: "Y0", label: "2-Pack Pusher", io: "output", widget: "motor", color: "#38bdf8" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out"],
  maxRungs: 2,
  processId: "packaging",
  scenarios: [
    {
      name: "Every matched pair gets one full stroke",
      steps: [
        {
          label: "Machine starts empty: boxes still travelling",
          holdMs: 500,
          expect: { Y0: false, X14: false }
        },
        {
          label: "Near box at the stop, far box still coming: no push yet",
          holdMs: 800,
          expect: { X14: true, X15: false, Y0: false }
        },
        { label: "Pair matched: pusher strokes out", holdMs: 500, expect: { Y0: true } },
        {
          label: "Pair delivered to section 2: pusher springs home",
          holdMs: 800,
          expect: { Y0: false },
          expectMachine: { sec2: 2, jam: false }
        },
        { label: "Next pair lines up: second stroke", holdMs: 700, expect: { Y0: true } },
        {
          label: "Four boxes staged in two steps",
          holdMs: 1e3,
          expect: { Y0: false },
          expectMachine: { sec2: 4, jam: false }
        }
      ]
    },
    {
      name: "No premature stroke while the lanes fill",
      steps: [
        { label: "Belt running, nothing at the stop yet: pusher rests", holdMs: 1e3, expect: { Y0: false, X14: false } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/22-pack-group.ts
var packGroup = {
  kind: "ladder",
  slug: "pack-group",
  title: "Packer: Stage the 4-Pack",
  difficulty: "medium",
  order: 22,
  category: "packaging",
  summary: "Count two pair-strokes into section 2, then push the finished 4-pack onto the lift.",
  briefing: [
    "Section 2 holds four boxes in a file. Each pair stroke shoves a fresh pair in and",
    "steps the previous pair deeper, so two strokes stage a 4-pack. This work order",
    "adds the stroke counter and the 4-pack pusher that loads the lift.",
    "",
    "## Equipment",
    "- Everything from the pair-stroke work order, unchanged.",
    "- Y1 4-PACK PUSHER, with sensors X2 4-PACK IN and X3 4-PACK OUT.",
    "- X4 LIFT DOWN: made while the lift platform is parked at the bottom.",
    "- C0: pair-stroke counter, preset K=2 (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Keep the pair pusher running as commissioned, with the two new conditions on",
    "   its start listed below.",
    "2. Count each completed pair stroke on C0. Two counts means section 2 holds a",
    "   full 4-pack.",
    "3. With the count complete and the lift DOWN (X4), drive the 4-pack pusher Y1 out.",
    "   It sweeps the whole file sideways onto the lift platform.",
    "4. When Y1 reaches OUT (X3), reset C0. Dropping the count drops the pusher, which",
    "   springs home, and the tally starts over for the next group.",
    "",
    "## Interlocks and safety",
    "- Do not stroke the pair pusher while the 4-pack cylinder is away from home (X2).",
    "  Its L-gate crosses the section 2 entry and the pair jams against it.",
    "- Do not stage a third pair before the finished 4-pack has cleared out.",
    "- The lift has no controls in this work order. The 4-pack simply waits on the",
    "  platform.",
    "",
    "## Acceptance",
    "- One full group staged and loaded onto the lift without a jam."
  ].join("\n"),
  hints: [
    "Extend the pair rung's start condition: X14 \xB7 X15 \xB7 X2 \xB7 C0(NC), still sealed with Y0 and broken by X1(NC). The C0(NC) contact is what stops a third pair.",
    "Count the strokes off the OUT sensor: X1 \u2192 C0 (K=2). The counter steps on each rising edge, so one stroke = one count.",
    "Load the lift with C0 \xB7 X4 \u2192 Y1. Reset with X3 \u2192 RST C0. Dropping the counter also drops Y1, which is what lets it spring home."
  ],
  devices: [
    { address: "X14", label: "Box at Stop (near)", io: "input", widget: "sensor" },
    { address: "X15", label: "Box at Stop (far)", io: "input", widget: "sensor" },
    { address: "X0", label: "2-Pack In", io: "input", widget: "sensor" },
    { address: "X1", label: "2-Pack Out", io: "input", widget: "sensor" },
    { address: "X2", label: "4-Pack In", io: "input", widget: "sensor" },
    { address: "X3", label: "4-Pack Out", io: "input", widget: "sensor" },
    { address: "X4", label: "Lift Down", io: "input", widget: "sensor" },
    { address: "Y0", label: "2-Pack Pusher", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "4-Pack Pusher", io: "output", widget: "motor", color: "#f59e0b" }
  ],
  registers: [{ address: "C0", label: "Pair-stroke counter", note: "preset K=2: two strokes = one 4-pack" }],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "counter", "coil-reset"],
  maxRungs: 6,
  processId: "packaging",
  scenarios: [
    {
      name: "Two strokes build the 4-pack, then it loads the lift",
      steps: [
        {
          label: "First pair pushed in",
          holdMs: 1800,
          expect: { Y0: true, Y1: false }
        },
        {
          label: "One pair staged: 4-pack pusher stays home",
          holdMs: 800,
          expect: { Y1: false },
          expectMachine: { sec2: 2, jam: false }
        },
        { label: "Second pair in: count complete, 4-pack strokes out", holdMs: 1300, expect: { Y1: true } },
        {
          label: "4-pack delivered to the lift: pusher springs home",
          holdMs: 700,
          expect: { Y1: false },
          expectMachine: { liftLoad: 4, sec2: 0, jam: false }
        },
        {
          label: "Next pair stages, but no second 4-pack push",
          holdMs: 1100,
          expect: { Y1: false },
          expectMachine: { sec2: 2, liftLoad: 4, jam: false }
        }
      ]
    },
    {
      name: "Machine starts empty: everything rests",
      steps: [{ label: "Lanes still filling, no strokes", holdMs: 900, expect: { Y0: false, Y1: false } }]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/23-pack-lift.ts
var packLift = {
  kind: "ladder",
  slug: "pack-lift",
  title: "Packer: Lift & Flip",
  difficulty: "hard",
  order: 23,
  category: "packaging",
  summary: "Flip each loaded 4-pack over into section 3. Four flips build the 16-pack.",
  briefing: [
    "The lift is a flipper. Drive it up with a 4-pack on the tray and it tips the group",
    "over the wall into section 3, where the cartons land standing on end. Each flip",
    "shoves the previous column along, so four flips stack a block of 16.",
    "",
    "## Equipment",
    "- The whole front end from the previous work orders: pair strokes, stroke counter",
    "  and 4-pack load.",
    "- Y2 LIFT / FLIPPER, with sensors X4 LIFT DOWN and X5 LIFT UP.",
    "- M0: flip in progress (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. When the 4-pack pusher reaches OUT (X3), the group is on the tray. Latch a flip",
    "   request and drive Y2 from the latch.",
    "2. Hold the command on. The lift physically refuses to rise while the 4-pack rod",
    "   is still under the tray, and goes as soon as the rod clears X2.",
    "3. At the top (X5) the load tips over the wall into section 3.",
    "4. Release the latch so the lift comes back down, ready for the next group.",
    "",
    "## Field notes",
    "- X3 is true only for a moment while the 4-pack pusher is out, but the flip takes",
    "  much longer. Latching it is what keeps the lift up: an unlatched X3 to Y2 rung",
    "  drops the lift as soon as the pusher springs home.",
    "- The rise needs no interlock of your own. The machine holds the lift at the",
    "  bottom until the rod is home, as long as the command stays on.",
    "- The retaining bracket that backs the tippy on-end stack is parked forward for",
    "  you in this work order.",
    "",
    "## Acceptance",
    "- Let it run: the line should flip group after group without a jam."
  ].join("\n"),
  hints: [
    "Three new rungs on top of the 4-pack solution: X3 \u2192 SET M0, then M0 \u2192 Y2, then X5 \u2192 RST M0.",
    "Latching off X3 matters: it is only true for a moment while the 4-pack pusher is out, but the flip takes much longer: an unlatched X3 \u2192 Y2 drops the lift the moment the pusher springs home.",
    "No extra interlock is needed for the rise itself: the machine holds the lift at the bottom until the 4-pack rod is home, as long as Y2 stays commanded."
  ],
  devices: [
    { address: "X14", label: "Box at Stop (near)", io: "input", widget: "sensor" },
    { address: "X15", label: "Box at Stop (far)", io: "input", widget: "sensor" },
    { address: "X0", label: "2-Pack In", io: "input", widget: "sensor" },
    { address: "X1", label: "2-Pack Out", io: "input", widget: "sensor" },
    { address: "X2", label: "4-Pack In", io: "input", widget: "sensor" },
    { address: "X3", label: "4-Pack Out", io: "input", widget: "sensor" },
    { address: "X4", label: "Lift Down", io: "input", widget: "sensor" },
    { address: "X5", label: "Lift Up", io: "input", widget: "sensor" },
    { address: "Y0", label: "2-Pack Pusher", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "4-Pack Pusher", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y2", label: "Lift / Flipper", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  registers: [
    { address: "C0", label: "Pair-stroke counter", note: "preset K=2: two strokes = one 4-pack" },
    { address: "M0", label: "Flip in progress" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "coil-set", "coil-reset", "counter"],
  maxRungs: 9,
  processId: "packaging",
  scenarios: [
    {
      name: "Loaded 4-packs flip over into section 3",
      steps: [
        {
          label: "First 4-pack loads onto the lift",
          holdMs: 4600,
          expect: { Y2: true },
          expectMachine: { liftLoad: 4, jam: false }
        },
        {
          label: "Flip! Four cartons land on end in section 3",
          holdMs: 1400,
          expect: { Y2: false },
          expectMachine: { sec3: 4, liftLoad: 0, jam: false }
        },
        { label: "Lift back down, ready for the next group", holdMs: 900, expect: { X4: true } },
        {
          label: "Second flip lands: eight cartons staged",
          holdMs: 2400,
          expectMachine: { sec3: 8, jam: false }
        }
      ]
    },
    {
      name: "Machine starts empty: everything rests",
      steps: [
        { label: "Lanes still filling: no strokes, lift stays down", holdMs: 900, expect: { Y0: false, Y1: false, Y2: false, X4: true } }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/24-pack-full.ts
var packFull = {
  kind: "ladder",
  slug: "pack-full",
  title: "Packer: Ship the 16-Pack",
  difficulty: "hard",
  order: 24,
  category: "packaging",
  summary: "The capstone: run the whole line and ship a finished 16-pack to the out-feed.",
  briefing: [
    "The full line, end to end. Everything from the earlier work orders keeps running:",
    "pairs into section 2, 4-packs onto the lift, flips into section 3. Now the",
    "retaining bracket is yours to control, and a finished 16-pack has to be shipped",
    "to the out-feed.",
    "",
    "## Equipment",
    "- Y5 RETAINING BRACKET, with sensors X12 BACK and X13 FORWARD. It is the",
    "  counter-hold that backs the tippy on-end stack in section 3.",
    "- Y3 16-PACK-1 pusher (X6 IN, X7 OUT): slides the finished block into section 4.",
    "- Y4 16-PACK-2 pusher (X10 IN, X11 OUT): rides the pack away on the out-feed belt.",
    "- C1 flip counter (preset K=4) and step relays M1 to M5 (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Drive the bracket forward from the start, and keep it there whenever a flip",
    "   can land.",
    "2. Count the flips on C1. Four flips means 16 cartons are staged in section 3.",
    "3. Wait for the lift to settle back down (X4), then run the shipping sequence one",
    "   step at a time:",
    "   a. Bracket BACK (drop Y5) until X12.",
    "   b. 16-PACK-1 (Y3) full stroke out to X7, then let it spring home to X6.",
    "   c. Bracket FORWARD again: the next pack's flips need it in place.",
    "   d. 16-PACK-2 (Y4) full stroke out to X11, then home to X10.",
    "4. Reset C1 as the sequence starts, so flips for the next 16-pack count from zero,",
    "   then wait for the next group.",
    "",
    "## Interlocks and safety",
    "- A flip landing while the bracket is not FORWARD tips the on-end cartons over.",
    "- The 16-PACK-1 plate sweeps right across the bracket's line, so pushing while",
    "  the bracket is forward is a crash.",
    "- Those two rules pull in opposite directions, which is exactly why the shipping",
    "  steps are ordered as they are. Drive them as one-hot step relays and advance on",
    "  each step's own end sensor.",
    "- The front end keeps feeding while this pack ships, so gate the flip output too.",
    "  The lift simply waits at the bottom until the window closes.",
    "",
    "## Acceptance",
    "- Ship one finished 16-pack to the out-feed without a jam.",
    "- Full marks also want pace: the pack should ship in 19.5 s. That only happens if",
    "  the front end keeps grouping cartons while the lift is away, so the next four",
    "  are already waiting when it comes back down."
  ].join("\n"),
  hints: [
    "Let the bracket rest forward: Y5 = M1(NC) \xB7 M2(NC) \xB7 M3(NC). It pulls back only across the steps that need it and springs forward again by itself.",
    "Start the sequence on the lift settling with the count complete: a RISING X4 contact in series with C1 \u2192 SET M1, and reset C1 on the same condition.",
    'Each hand-off is "step relay AND its end sensor": M1\xB7X12 \u2192 SET M2 / RST M1; M2\xB7X7 \u2192 SET M3 / RST M2; M3\xB7X6 \u2192 SET M4 / RST M3; M4\xB7X11 \u2192 SET M5 / RST M4; M5\xB7X10 \u2192 RST M5. The pushers are momentary: Y3 = M2, Y4 = M4.',
    "The front end keeps flipping while this pack ships, so gate the flip output (Y2 = M0 \xB7 M1(NC) \xB7 M2(NC) \xB7 M3(NC)) so no flip can land while the bracket is away. The lift just waits at the bottom until the window closes."
  ],
  devices: [
    { address: "X14", label: "Box at Stop (near)", io: "input", widget: "sensor" },
    { address: "X15", label: "Box at Stop (far)", io: "input", widget: "sensor" },
    { address: "X16", label: "Box in Queue (near)", io: "input", widget: "sensor" },
    { address: "X17", label: "Box in Queue (far)", io: "input", widget: "sensor" },
    { address: "X0", label: "2-Pack In", io: "input", widget: "sensor" },
    { address: "X1", label: "2-Pack Out", io: "input", widget: "sensor" },
    { address: "X2", label: "4-Pack In", io: "input", widget: "sensor" },
    { address: "X3", label: "4-Pack Out", io: "input", widget: "sensor" },
    { address: "X4", label: "Lift Down", io: "input", widget: "sensor" },
    { address: "X5", label: "Lift Up", io: "input", widget: "sensor" },
    { address: "X6", label: "16-Pack-1 In", io: "input", widget: "sensor" },
    { address: "X7", label: "16-Pack-1 Out", io: "input", widget: "sensor" },
    { address: "X10", label: "16-Pack-2 In", io: "input", widget: "sensor" },
    { address: "X11", label: "16-Pack-2 Out", io: "input", widget: "sensor" },
    { address: "X12", label: "Bracket Back", io: "input", widget: "sensor" },
    { address: "X13", label: "Bracket Forward", io: "input", widget: "sensor" },
    { address: "Y0", label: "2-Pack Pusher", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "4-Pack Pusher", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y2", label: "Lift / Flipper", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y3", label: "16-Pack Pusher 1", io: "output", widget: "motor", color: "#22c55e" },
    { address: "Y4", label: "16-Pack Pusher 2", io: "output", widget: "motor", color: "#f472b6" },
    { address: "Y5", label: "Retaining Bracket", io: "output", widget: "motor", color: "#fb923c" }
  ],
  registers: [
    { address: "C0", label: "Pair-stroke counter", note: "preset K=2: two strokes = one 4-pack" },
    { address: "C1", label: "Flip counter", note: "preset K=4: four flips = one 16-pack" },
    { address: "M0", label: "Flip in progress" },
    { address: "M1", label: "Ship step 1: bracket back" },
    { address: "M2", label: "Ship step 2: 16-pack-1 out" },
    { address: "M3", label: "Ship step 3: 16-pack-1 home" },
    { address: "M4", label: "Ship step 4: 16-pack-2 out" },
    { address: "M5", label: "Ship step 5: 16-pack-2 home" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "coil-out",
    "coil-set",
    "coil-reset",
    "counter"
  ],
  maxRungs: 22,
  processId: "packaging",
  scenarios: [
    {
      name: "Ship a finished 16-pack, end to end",
      // Sixteen cartons through four flips and out. The line is only this quick
      // if the front end keeps grouping while the lift is away: hold the 2-pack
      // pusher until the lift is back down and every flip lands a second late.
      parMs: 19500,
      steps: [
        {
          label: "First 4-pack flips into section 3",
          until: { machine: { sec3: 4 } },
          holdMs: 12e3,
          expectMachine: { jam: false }
        },
        {
          label: "Second flip lands",
          until: { machine: { sec3: 8 } },
          holdMs: 9e3,
          expectMachine: { jam: false }
        },
        {
          label: "Fourth flip: 16 cartons staged in section 3",
          until: { machine: { sec3: 16 } },
          holdMs: 16e3,
          expectMachine: { jam: false }
        },
        {
          label: "The bracket is fully back before the 16-pack pusher moves",
          until: { bits: { Y3: true } },
          holdMs: 6e3,
          expect: { X12: true, Y5: false }
        },
        {
          label: "The block is squared into section 4",
          until: { machine: { sec4: 16 } },
          holdMs: 4e3,
          expectMachine: { sec3: 0, jam: false }
        },
        {
          label: "16-pack-1 springs home and the bracket comes forward again",
          until: { bits: { X6: true, Y5: true } },
          holdMs: 4e3,
          expect: { Y3: false }
        },
        {
          label: "16-pack-2 ships it: one finished 16-pack on the out-feed",
          until: { machine: { finished: 1 } },
          holdMs: 5e3,
          thenHoldMs: 400,
          expect: { Y4: false, Y5: true },
          expectMachine: { sec4: 0, jam: false }
        }
      ]
    },
    {
      name: "Power-up: bracket forward, everything else rests",
      steps: [
        {
          label: "Lanes still filling: only the retaining bracket moves",
          holdMs: 600,
          expect: { Y0: false, Y1: false, Y2: false, Y3: false, Y4: false, Y5: true, X13: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/25-pick-place-cycle.ts
var pickPlaceCycle = {
  kind: "ladder",
  slug: "pick-place-cycle",
  title: "Pick & Place: First Transfer",
  difficulty: "medium",
  order: 25,
  category: "pick-place",
  summary: "Command reach, grip and swing through one clean transfer from infeed to tray.",
  briefing: [
    "Commission the robot cell with its first automatic transfer. The articulated arm",
    "serves one infeed pad, fed by the conveyor, and one tray pad. All position sensors",
    "are prewired; your program commands the four axis outputs.",
    "",
    "## Equipment",
    "- X0 AT INFEED and X1 AT TRAY: swing position sensors.",
    "- X10 REACH DOWN and X11 REACH UP: reach axis end sensors.",
    "- X12 GRIPPED: a part is held. X14 SLOT OCCUPIED: the tray pad holds a part.",
    "- Y0 SWING TO TRAY, Y1 SWING TO INFEED, Y2 REACH DOWN, Y3 GRIPPER CLOSE.",
    "- M0: the carrying latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. The arm powers up parked at the infeed (X0), reach up (X11), gripper open.",
    "2. Command Reach Down (Y2) and wait for the down sensor (X10).",
    "3. Close the gripper (Y3). The part is confirmed held when GRIPPED (X12) comes on.",
    "4. Drop Y2 so the arm lifts the part. Keep Y3 on the whole way.",
    "5. At reach up (X11), command Swing to Tray (Y0). Drop Y0 on arrival at the tray",
    "   (X1).",
    "6. Lower the reach again. At X10, drop Y3 to set the part down. The pad confirms",
    "   with SLOT OCCUPIED (X14).",
    "7. Retract, command Swing to Infeed (Y1), and drop Y1 at X0.",
    "",
    "## Interlocks and safety",
    "- The tray pad holds one part. While X14 is on, do not lower the reach or close",
    "  the gripper again. Park the arm retracted at the infeed.",
    "- Only open the gripper while carrying if the reach is fully down. A part released",
    "  mid-air jams the cell and lights the red beacon on the mast.",
    "- The swing axis is interlocked in hardware: the arm refuses to swing while the",
    "  reach is extended."
  ].join("\n"),
  hints: [
    "Track the part with a Carrying latch M0: SET it on rise(X12), RESET it on rise(X14).",
    "Y2 needs two SET branches ORed together: at the infeed (X0, not carrying, X14 off), or at the tray (X1, carrying). RESET Y2 on rise(X12) or rise(X14): either milestone means retract.",
    "Y3: SET at the infeed once the reach is down (X10), not carrying, with X14 off. RESET at the tray once the reach is down while carrying.",
    "The swing rungs mirror each other: SET Y0 on M0 and X11, RESET it on X1. SET Y1 on nc(M0) and X11, RESET it on X0."
  ],
  devices: [
    { address: "X0", label: "At Infeed", io: "input", widget: "sensor" },
    { address: "X1", label: "At Tray", io: "input", widget: "sensor" },
    { address: "X10", label: "Reach Down", io: "input", widget: "sensor" },
    { address: "X11", label: "Reach Up", io: "input", widget: "sensor" },
    { address: "X12", label: "Gripped", io: "input", widget: "sensor" },
    { address: "X14", label: "Slot Occupied", io: "input", widget: "sensor" },
    { address: "Y0", label: "Swing to Tray", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Swing to Infeed", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y2", label: "Reach Down", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y3", label: "Gripper Close", io: "output", widget: "motor", color: "#f59e0b" }
  ],
  registers: [
    { address: "M0", label: "Carrying", note: "set on rise(X12), reset on rise(X14)" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "contact-rising", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 12,
  processId: "pickPlace",
  scenarios: [
    {
      name: "Full automatic pick-and-place cycle",
      steps: [
        {
          label: "Reach lowers at the infeed before the gripper closes",
          holdMs: 200,
          expect: { Y2: true, Y3: false }
        },
        {
          label: "Gripper closes once reach bottoms out",
          holdMs: 1e3,
          expect: { Y3: true }
        },
        {
          label: "Full stroke: part is picked, swung across, and placed on the tray pad",
          holdMs: 3800,
          expectMachine: { placed: 1, jam: false },
          expect: { X14: true }
        },
        {
          label: "Pad occupied: the arm parks retracted at the infeed instead of double-loading",
          holdMs: 4e3,
          expectMachine: { placed: 1, jam: false },
          expect: { Y2: false, Y3: false, X0: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/26-pick-place-tray.ts
var pickPlaceTray = {
  kind: "ladder",
  slug: "pick-place-tray",
  title: "Pick & Place: Load the Tray",
  difficulty: "hard",
  order: 26,
  category: "pick-place",
  summary: "Serve four tray pads, skip occupied ones, and stop when the tray is full.",
  briefing: [
    "The tray has been extended to four pads fanned out along the swing arc. The pick",
    "at the infeed is unchanged; the delivery now has to find the first free pad.",
    "",
    "## Equipment",
    "- X1 to X4 AT PAD 1 to 4: arrival sensors telling you which pad the arm is over.",
    "- X14 to X17 PAD 1 to 4 OCCUPIED: which pads already hold a part.",
    "- X18 TRAY FULL: comes on once all four pads are occupied.",
    "- Y4 TRAY FULL lamp.",
    "- M0 carrying latch and M1 placed pulse (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Pick at the infeed exactly as in the first work order.",
    "2. Swing outward (Y0) and deliver the part to the first free pad:",
    "   a. Arriving over an occupied pad: keep swinging, do not stop.",
    "   b. Arriving over a free pad: stop, lower, release, retract.",
    "3. Swing home (Y1) and repeat with the next part.",
    "4. When TRAY FULL (X18) comes on, light the lamp Y4, stop picking, and park the",
    "   arm retracted at the infeed.",
    "",
    "## Interlocks and safety",
    "- Releasing a part over an occupied pad jams the cell. The stop-at-first-free rule",
    "  in step 2 is what prevents it.",
    "- The mid-air release rule and the swing interlock from the first work order still",
    "  apply."
  ].join("\n"),
  hints: [
    "Keep the single-slot rungs and generalize them. The infeed pick guard changes from nc(X14) to nc(X18): pick only while the tray is not yet full.",
    "Make one placement pulse M1 that covers every pad: OR the rising edges of X14 to X17 into a single coil with vertical links. RESET the Carrying latch on M1.",
    "Stop the swing at the first FREE pad: RESET Y0 on (X1 and nc X14) or (X2 and nc X15) or (X3 and nc X16) or (X4 and nc X17). An occupied pad never matches its branch, so the arm sails straight past it.",
    "The place rungs OR across pads: reach down at pad N while carrying. Only one arrival sensor is ever on at a time, so the OR needs no extra gating.",
    "Y4 is a plain contact-to-coil rung: no(X18) out(Y4)."
  ],
  devices: [
    { address: "X0", label: "At Infeed", io: "input", widget: "sensor" },
    { address: "X1", label: "At Pad 1", io: "input", widget: "sensor" },
    { address: "X2", label: "At Pad 2", io: "input", widget: "sensor" },
    { address: "X3", label: "At Pad 3", io: "input", widget: "sensor" },
    { address: "X4", label: "At Pad 4", io: "input", widget: "sensor" },
    { address: "X10", label: "Reach Down", io: "input", widget: "sensor" },
    { address: "X11", label: "Reach Up", io: "input", widget: "sensor" },
    { address: "X12", label: "Gripped", io: "input", widget: "sensor" },
    { address: "X14", label: "Pad 1 Occupied", io: "input", widget: "sensor" },
    { address: "X15", label: "Pad 2 Occupied", io: "input", widget: "sensor" },
    { address: "X16", label: "Pad 3 Occupied", io: "input", widget: "sensor" },
    { address: "X17", label: "Pad 4 Occupied", io: "input", widget: "sensor" },
    { address: "X18", label: "Tray Full", io: "input", widget: "sensor" },
    { address: "Y0", label: "Swing to Tray", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Swing to Infeed", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y2", label: "Reach Down", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y3", label: "Gripper Close", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y4", label: "Tray Full Lamp", io: "output", widget: "lamp", color: "#22c55e" }
  ],
  registers: [
    { address: "M0", label: "Carrying", note: "set on rise(X12), reset on M1" },
    { address: "M1", label: "Placed pulse", note: "one scan per placement, any pad" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "contact-rising", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 14,
  processId: "pickPlace",
  scenarios: [
    {
      name: "Four transfers fill the tray, then the arm parks",
      steps: [
        {
          label: "First part placed on pad 1",
          holdMs: 4500,
          expectMachine: { placed: 1, jam: false },
          expect: { X14: true }
        },
        {
          label: "Second part placed on pad 2, sailing past pad 1",
          holdMs: 6e3,
          expectMachine: { placed: 2, jam: false },
          expect: { X15: true }
        },
        {
          label: "Third part placed on pad 3",
          holdMs: 5100,
          expectMachine: { placed: 3, jam: false },
          expect: { X16: true }
        },
        {
          label: "Fourth part placed on pad 4: the tray-full lamp lights",
          holdMs: 9e3,
          expectMachine: { placed: 4, jam: false },
          expect: { X17: true, X18: true, Y4: true }
        },
        {
          label: "Tray stays full: the arm parks instead of attempting a fifth pick",
          holdMs: 5e3,
          expectMachine: { placed: 4, jam: false },
          expect: { Y2: false, Y3: false, X0: true, Y4: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/27-pick-place-supply.ts
var pickPlaceSupply = {
  kind: "ladder",
  slug: "pick-place-supply",
  title: "Pick & Place: Wait for Supply",
  difficulty: "hard",
  order: 27,
  category: "pick-place",
  summary: "The infeed runs dry between parts. Grip only what the conveyor has delivered.",
  briefing: [
    "The infeed is now on live production. The conveyor delivers one part at a time,",
    "and the pad reports PART AT INFEED (X13). Every pick empties the pad, and it stays",
    "empty until the conveyor lands the next part.",
    "",
    "## Equipment",
    "- The four-pad tray cell from the previous work order, unchanged.",
    "- X13 PART AT INFEED: on while a part is waiting on the infeed pad.",
    "- Y6 WAITING FOR SUPPLY lamp.",
    "",
    "## Sequence of operation",
    "1. Run the four-pad tray cycle from the previous work order.",
    "2. Before lowering the reach or closing the gripper at the infeed, confirm X13 is",
    "   on.",
    "3. While the arm sits at the infeed with no part ready, light WAITING FOR SUPPLY",
    "   (Y6).",
    "4. As soon as a part lands, carry on with the normal cycle.",
    "5. Fill all four pads, light TRAY FULL (Y4) from X18, and park the arm retracted",
    "   at the infeed.",
    "",
    "## Interlocks and safety",
    "- Closing the gripper over an empty pad grabs nothing and stalls the cycle with",
    "  the arm stuck at the bottom.",
    "- Every rule from the earlier work orders still applies."
  ].join("\n"),
  hints: [
    "Add a no(X13) contact in series with the infeed branches of the reach-down and gripper-close rungs. Nothing else in the cycle changes.",
    "Y6 is a two-contact rung: no(X0) and nc(X13) out to Y6."
  ],
  devices: [
    { address: "X0", label: "At Infeed", io: "input", widget: "sensor" },
    { address: "X1", label: "At Pad 1", io: "input", widget: "sensor" },
    { address: "X2", label: "At Pad 2", io: "input", widget: "sensor" },
    { address: "X3", label: "At Pad 3", io: "input", widget: "sensor" },
    { address: "X4", label: "At Pad 4", io: "input", widget: "sensor" },
    { address: "X10", label: "Reach Down", io: "input", widget: "sensor" },
    { address: "X11", label: "Reach Up", io: "input", widget: "sensor" },
    { address: "X12", label: "Gripped", io: "input", widget: "sensor" },
    { address: "X13", label: "Part at Infeed", io: "input", widget: "sensor" },
    { address: "X14", label: "Pad 1 Occupied", io: "input", widget: "sensor" },
    { address: "X15", label: "Pad 2 Occupied", io: "input", widget: "sensor" },
    { address: "X16", label: "Pad 3 Occupied", io: "input", widget: "sensor" },
    { address: "X17", label: "Pad 4 Occupied", io: "input", widget: "sensor" },
    { address: "X18", label: "Tray Full", io: "input", widget: "sensor" },
    { address: "Y0", label: "Swing to Tray", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Swing to Infeed", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y2", label: "Reach Down", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y3", label: "Gripper Close", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y4", label: "Tray Full Lamp", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "Y6", label: "Waiting for Supply", io: "output", widget: "lamp", color: "#fb7185" }
  ],
  registers: [
    { address: "M0", label: "Carrying", note: "set on rise(X12), reset on M1" },
    { address: "M1", label: "Placed pulse", note: "one scan per placement, any pad" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "contact-rising", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 15,
  processId: "pickPlace",
  scenarios: [
    {
      name: "Waits for supply, then fills the tray",
      steps: [
        {
          label: "A part is ready at power-up, so the supply lamp stays dark",
          holdMs: 200,
          expect: { X13: true, Y6: false }
        },
        {
          label: "The first part is grabbed and the pad goes dry: the supply lamp lights",
          holdMs: 900,
          expect: { X13: false, Y6: true }
        },
        {
          label: "Back at the infeed with nothing delivered yet: the arm holds off, not gripping air",
          holdMs: 2600,
          expect: { X13: false, Y6: true, Y2: false }
        },
        {
          label: "First pick proceeds and lands on pad 1",
          holdMs: 800,
          expectMachine: { placed: 1, jam: false },
          expect: { X14: true }
        },
        {
          label: "Three more deliveries fill the tray despite the refill gaps",
          holdMs: 20500,
          expectMachine: { placed: 4, jam: false },
          expect: { X17: true, X18: true, Y4: true }
        },
        {
          label: "Parked at a stocked infeed: the supply lamp is off",
          holdMs: 3e3,
          expectMachine: { placed: 4, jam: false },
          expect: { X0: true, X13: true, Y6: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/28-pick-place-full.ts
var pickPlaceFull = {
  kind: "ladder",
  slug: "pick-place-full",
  title: "Pick & Place: Production Run",
  difficulty: "hard",
  order: 28,
  category: "pick-place",
  summary: "Run a two-tray production order with operator unloads, then shut down clean.",
  briefing: [
    "Final acceptance test for the robot cell: complete a production order of two full",
    "trays, with an operator unloading between them, then shut the order down clean.",
    "",
    "## Equipment",
    "- The complete cell from the previous work orders.",
    "- X20 UNLOAD BUTTON on the operator panel, and Y5 UNLOAD TRAY. While Y5 is on,",
    "  the machine clears all four occupancy sensors.",
    "- Y7 ORDER COMPLETE lamp, and C0 tray counter, preset K=2 (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Fill the tray with the complete cycle from the previous work orders: supply",
    "   gating on X13, first-free-pad delivery, and the Y4 lamp from X18.",
    "2. When the tray is full the operator lifts the finished parts off and holds",
    "   UNLOAD (X20). Pass that straight through to Y5.",
    "3. Count completed trays on C0. Each rise of TRAY FULL (X18) is one finished tray.",
    "4. When C0 completes, light ORDER COMPLETE (Y7). The order is now closed: do not",
    "   start another pick even after the second tray is unloaded. Park the arm",
    "   retracted at the infeed and leave Y7 on.",
    "",
    "## Interlocks and safety",
    "- The machine ignores Y5 while a part is being carried, so a direct X20 to Y5 rung",
    "  is safe.",
    "- All earlier rules still apply: no release over an occupied pad, no mid-air",
    "  release, and no pick from an empty infeed."
  ].join("\n"),
  hints: [
    "Three new one-line rungs: no(X20) out(Y5), no(X18) driving counter C0 with preset K=2, and no(C0) out(Y7).",
    "Close the order by adding nc(C0) in series with the infeed branches of the reach-down and gripper-close rungs, next to nc(X18) and no(X13). Once C0 completes, picks stay blocked even after the tray is cleared.",
    "Do not reset C0 anywhere. Holding its done state is exactly what keeps the order closed."
  ],
  devices: [
    { address: "X0", label: "At Infeed", io: "input", widget: "sensor" },
    { address: "X1", label: "At Pad 1", io: "input", widget: "sensor" },
    { address: "X2", label: "At Pad 2", io: "input", widget: "sensor" },
    { address: "X3", label: "At Pad 3", io: "input", widget: "sensor" },
    { address: "X4", label: "At Pad 4", io: "input", widget: "sensor" },
    { address: "X10", label: "Reach Down", io: "input", widget: "sensor" },
    { address: "X11", label: "Reach Up", io: "input", widget: "sensor" },
    { address: "X12", label: "Gripped", io: "input", widget: "sensor" },
    { address: "X13", label: "Part at Infeed", io: "input", widget: "sensor" },
    { address: "X14", label: "Pad 1 Occupied", io: "input", widget: "sensor" },
    { address: "X15", label: "Pad 2 Occupied", io: "input", widget: "sensor" },
    { address: "X16", label: "Pad 3 Occupied", io: "input", widget: "sensor" },
    { address: "X17", label: "Pad 4 Occupied", io: "input", widget: "sensor" },
    { address: "X18", label: "Tray Full", io: "input", widget: "sensor" },
    { address: "X20", label: "Unload Button", io: "input", widget: "momentary" },
    { address: "Y0", label: "Swing to Tray", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y1", label: "Swing to Infeed", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y2", label: "Reach Down", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y3", label: "Gripper Close", io: "output", widget: "motor", color: "#f59e0b" },
    { address: "Y4", label: "Tray Full Lamp", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "Y5", label: "Unload Tray", io: "output", widget: "motor", color: "#fb7185" },
    { address: "Y6", label: "Waiting for Supply", io: "output", widget: "lamp", color: "#fb7185" },
    { address: "Y7", label: "Order Complete", io: "output", widget: "lamp", color: "#facc15" }
  ],
  registers: [
    { address: "M0", label: "Carrying", note: "set on rise(X12), reset on M1" },
    { address: "M1", label: "Placed pulse", note: "one scan per placement, any pad" },
    { address: "C0", label: "Tray counter", note: "preset K=2, counts rises of X18, never reset" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "coil-out",
    "coil-set",
    "coil-reset",
    "counter"
  ],
  maxRungs: 18,
  processId: "pickPlace",
  scenarios: [
    {
      name: "Two trays complete the order",
      steps: [
        {
          label: "First tray fills and the tray-full lamp lights",
          holdMs: 27e3,
          expectMachine: { placed: 4, jam: false },
          expect: { X18: true, Y4: true, Y7: false }
        },
        {
          label: "Operator unloads the first tray",
          setInputs: { X20: true },
          holdMs: 150,
          expectMachine: { slot1: false, slot2: false, slot3: false, slot4: false, placed: 0 },
          expect: { Y4: false, Y7: false }
        },
        {
          label: "Second tray fills and the order completes",
          setInputs: { X20: false },
          holdMs: 27e3,
          expectMachine: { placed: 4, jam: false },
          expect: { X18: true, Y4: true, Y7: true }
        },
        {
          label: "Operator unloads the finished order",
          setInputs: { X20: true },
          holdMs: 150,
          expectMachine: { placed: 0 },
          expect: { Y4: false, Y7: true }
        },
        {
          label: "Order closed: the arm parks instead of starting a third tray",
          setInputs: { X20: false },
          holdMs: 8e3,
          expectMachine: { placed: 0, jam: false },
          expect: { X0: true, Y2: false, Y3: false, Y7: true }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/29-drill-clamp-feed.ts
var drillClampFeed = {
  kind: "ladder",
  slug: "drill-clamp-feed",
  title: "Drill Station: Clamp & Feed",
  difficulty: "easy",
  order: 29,
  category: "drill",
  summary: "Seal in one drilling stroke: clamp the part first, feed only once it is held.",
  briefing: [
    "First commissioning step on the drill station. Only two actuators are wired so",
    "far: the clamp that holds the work piece against the fixture stop, and the drill",
    "feed that plunges the head into it.",
    "",
    "## Equipment",
    "- X0 START: momentary push button. X1 E-STOP: maintained mushroom, normally closed.",
    "- X2 CLAMPED and X3 DRILL AT BOTTOM: machine-driven field sensors. You cannot",
    "  press them yourself.",
    "- Y0 CLAMP and Y1 DRILL FEED.",
    "- M0: run latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Press START with the E-Stop healthy. The clamp Y0 closes and holds. The",
    "   operator lets go of the button immediately, so the cycle has to seal itself in.",
    "2. Wait for CLAMPED (X2) to confirm the part is really held.",
    "3. Feed the drill Y1 down into it.",
    "4. At BOTTOM (X3) the cycle ends: drop the feed and release the clamp, so the head",
    "   retracts and the part can be taken out.",
    "5. The station stays idle until the next START.",
    "",
    "## Interlocks and safety",
    "- Never feed into an unclamped part. Gating Y1 on X2, rather than on the run latch",
    "  alone, is the point of this exercise.",
    "- The E-Stop is normally closed, so X1 reads ON while healthy. Pressing it must",
    "  drop both actuators at once."
  ].join("\n"),
  hints: [
    "One rung builds the cycle: seal in a RUN bit M0 from (X0 OR M0) in series with X1 (NO), the healthy E-Stop, and a normally-closed X3, so reaching the bottom drops the whole cycle.",
    "Clamp Y0 is just a NO contact on M0, so it holds for the whole cycle and releases with it.",
    "Drill feed Y1 needs M0 AND X2 in series, both NO contacts. Gating the feed on the clamped sensor rather than on M0 alone is the whole point of the exercise."
  ],
  devices: [
    { address: "X0", label: "Start", io: "input", widget: "momentary" },
    { address: "X1", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "X2", label: "Clamped", io: "input", widget: "sensor" },
    { address: "X3", label: "Drill At Bottom", io: "input", widget: "sensor" },
    { address: "Y0", label: "Clamp", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "Y1", label: "Drill Feed", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  registers: [
    { address: "M0", label: "Run latch", note: "seals in the cycle until the feed bottoms out" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "coil-out", "coil-set", "coil-reset"],
  maxRungs: 6,
  processId: "drill",
  scenarios: [
    {
      name: "One sealed-in stroke",
      steps: [
        {
          label: "Press Start: the clamp closes, the feed stays up",
          setInputs: { X0: true },
          holdMs: 150,
          expect: { Y0: true, Y1: false, X2: false }
        },
        {
          label: "Release Start: the cycle stays sealed in",
          setInputs: { X0: false },
          holdMs: 150,
          expect: { Y0: true, Y1: false }
        },
        {
          label: "Clamped: only now does the feed go down",
          holdMs: 500,
          expect: { X2: true, Y1: true, X3: false }
        },
        {
          label: "Feed reaches the bottom: the cycle ends and everything releases",
          holdMs: 600,
          expect: { Y1: false, Y0: false }
        },
        {
          label: "Machine stays idle until the next Start",
          holdMs: 800,
          expect: { Y0: false, Y1: false }
        }
      ]
    },
    {
      name: "E-Stop aborts the stroke",
      steps: [
        {
          label: "Press and release Start",
          setInputs: { X0: true },
          holdMs: 150,
          expect: { Y0: true }
        },
        {
          label: "The stroke reaches the drilling phase on its own",
          setInputs: { X0: false },
          holdMs: 550,
          expect: { Y1: true }
        },
        {
          label: "Hit E-Stop: clamp and feed drop at once",
          setInputs: { X1: false },
          holdMs: 150,
          expect: { Y0: false, Y1: false }
        },
        {
          label: "Releasing the E-Stop must not restart the cycle on its own",
          setInputs: { X1: true },
          holdMs: 400,
          expect: { Y0: false, Y1: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/30-drill-spindle.ts
var drillSpindle = {
  kind: "ladder",
  slug: "drill-spindle",
  title: "Drill Station: Spindle & Dwell",
  difficulty: "hard",
  order: 31,
  category: "drill",
  summary: "Start the spindle, wait for full speed, dwell at depth, then stop the rotation again.",
  briefing: [
    "The station has been rebuilt for unattended running. The infeed now drops a fresh",
    "work piece onto the fixture on its own, and the spindle motor is wired separately",
    "from the feed, so your program is responsible for starting and stopping the",
    "rotation around each part.",
    "",
    "## Equipment",
    "- X0 AUTO CYCLE: selector switch. X1 E-STOP: normally closed.",
    "- X5 PART PRESENT, X2 CLAMPED, X7 SPINDLE AT SPEED, X3 DRILL AT BOTTOM and",
    "  X4 EJECTED: all machine-driven field sensors.",
    "- Y0 CLAMP, Y5 SPINDLE MOTOR, Y1 DRILL FEED, Y2 WARNING BEACON, Y3 PART DONE",
    "  (lit only while a finished part is on its way out, not a latched tally),",
    "  Y4 EJECT.",
    "- M0 drilling stage, M1 eject stage and T0 bottom dwell (see Working Registers).",
    "",
    "## Sequence of operation",
    "While AUTO CYCLE is selected and the E-Stop is healthy, repeat for every part",
    "that arrives:",
    "",
    "1. Wait for PART PRESENT (X5). An empty fixture leaves the machine idle: no clamp,",
    "   and above all no spindle turning in thin air.",
    "2. Clamp the part (Y0) and start the spindle (Y5) turning.",
    "3. Feed down (Y1) only once CLAMPED (X2) and SPINDLE AT SPEED (X7) are both on.",
    "4. At BOTTOM (X3), hold the feed down for a full 1.0 s so the hole is finished.",
    "5. Once the dwell is done: retract the feed, stop the spindle, release the clamp,",
    "   light PART DONE (Y3) and run the EJECT pusher (Y4).",
    "6. EJECTED (X4) reports the part clear. Retract the pusher, put PART DONE out",
    "   again and wait for the next part. The spindle stays off the whole time the",
    "   machine is waiting.",
    "",
    "## Interlocks and safety",
    "- The WARNING beacon (Y2) has to be lit whenever the spindle is turning.",
    "- Feeding into an unclamped part, or with the bit not yet up to speed, snaps the",
    "  bit and jams the machine.",
    "- Retracting the moment X3 comes on leaves an unfinished hole and the part is",
    "  scrapped. That is what the dwell is for.",
    "- The pusher is mechanically interlocked against the clamp: while the part is",
    "  fully clamped the rod cannot move, so release the clamp first.",
    "- The E-Stop is normally closed. Pressing it must drop the clamp, the feed and",
    "  the spindle at once.",
    "",
    "## Field notes",
    "- Timer presets are in units of 100 ms, so K=10 = 1.0 s.",
    "",
    "## Acceptance",
    "- Two parts drilled and ejected back to back, with no jam and no scrap.",
    "- Full marks also want pace: the pair should be through in 8.0 s. Bringing the",
    "  spindle up while the clamp is closing, rather than waiting for one step to",
    "  finish before starting the next, is most of the difference."
  ].join("\n"),
  hints: [
    'Two stage relays make the sequence readable: M0 = "drilling this part", M1 = "ejecting it". SET M0 on X0 AND X1 AND X5 AND nc(M1), so a new cycle can only start on a fresh part once the last one has left.',
    "Clamp Y0 and spindle Y5 are plain NO contacts on M0. That alone is what stops the rotation once the part is drilled, since M0 drops at the end of the drilling stage. Beacon Y2 follows Y5.",
    "Drive the dwell timer straight off the bottom sensor: no(X3) \u2192 T0 (K=10). It resets itself when the feed leaves the bottom, so no latch is needed.",
    "Feed Y1 = M0 AND X2 AND X7 AND nc(T0): the nc(T0) is what retracts the feed when the dwell completes. Put the timer rung above the feed rung so the feed drops in the same scan.",
    "Hand over on the dwell: no(T0) SETs M1 and RESETs M0 in one rung (two coils on separate rows joined by a vertical link). Y4 and Y3 follow M1; RESET M1 on X4. A separate rung with nc(X1) resetting M0 and M1 is the E-Stop."
  ],
  devices: [
    { address: "X0", label: "Auto Cycle", io: "input", widget: "selector" },
    { address: "X1", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "X2", label: "Clamped", io: "input", widget: "sensor" },
    { address: "X3", label: "Drill At Bottom", io: "input", widget: "sensor" },
    { address: "X4", label: "Ejected", io: "input", widget: "sensor" },
    { address: "X5", label: "Part Present", io: "input", widget: "sensor" },
    { address: "X7", label: "Spindle At Speed", io: "input", widget: "sensor" },
    { address: "Y0", label: "Clamp", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "Y1", label: "Drill Feed", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y2", label: "Warning Beacon", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "Y3", label: "Part Done", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "Y4", label: "Eject", io: "output", widget: "motor", color: "#fb7185" },
    { address: "Y5", label: "Spindle Motor", io: "output", widget: "motor", color: "#e879f9" }
  ],
  registers: [
    { address: "M0", label: "Drilling stage", note: "clamped + spindle running on this part" },
    { address: "M1", label: "Eject stage", note: "set when the dwell finishes, reset on X4" },
    { address: "T0", label: "Bottom dwell", note: "preset K=10 = 1.0 s at full depth" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "coil-out",
    "coil-set",
    "coil-reset",
    "timer",
    "counter"
  ],
  maxRungs: 14,
  processId: "drill",
  scenarios: [
    {
      name: "Two parts run back to back",
      // Two full cycles with no dead time between them: spindle up while the
      // clamp closes, feed the instant AT SPEED and CLAMPED are both in, eject
      // straight off the retract. A cycle that waits for each step to finish
      // before starting the next lands around a second late.
      parMs: 8e3,
      steps: [
        {
          label: "Auto selected, fixture still empty: nothing may move",
          setInputs: { X0: true },
          holdMs: 500,
          expect: { X5: false, Y0: false, Y5: false, Y1: false }
        },
        {
          label: "A part arrives and the clamp closes on it",
          until: { bits: { X5: true, Y0: true } },
          holdMs: 2500,
          expect: { Y1: false }
        },
        {
          label: "The spindle is turning and the beacon is lit before anything is cut",
          until: { bits: { Y5: true } },
          holdMs: 2500,
          expect: { Y2: true, Y1: false }
        },
        {
          label: "Clamped and up to speed: only now does the feed go down",
          until: { bits: { Y1: true } },
          holdMs: 3e3,
          expect: { X2: true, X7: true, X3: false }
        },
        {
          label: "At full depth the feed holds for the dwell",
          until: { bits: { X3: true } },
          holdMs: 3e3,
          thenHoldMs: 700,
          expect: { Y1: true, Y5: true }
        },
        {
          label: "Dwell done: the feed retracts, the spindle stops, PART DONE lights",
          until: { bits: { Y3: true } },
          holdMs: 3e3,
          thenHoldMs: 150,
          expect: { Y1: false, Y5: false, Y0: false, Y4: true }
        },
        {
          label: "Part clear: one good part shipped, PART DONE out, pusher home",
          until: { machine: { good: 1 } },
          holdMs: 3e3,
          thenHoldMs: 300,
          expect: { Y4: false, Y3: false },
          expectMachine: { bad: 0, jam: false }
        },
        {
          label: "The next part is drilled the same way, hands off",
          until: { machine: { good: 2 } },
          holdMs: 8e3,
          expectMachine: { bad: 0, jam: false }
        }
      ]
    },
    {
      name: "Auto off parks the machine with the spindle stopped",
      steps: [
        {
          label: "One part runs through",
          setInputs: { X0: true },
          until: { machine: { good: 1 } },
          holdMs: 8e3,
          expectMachine: { bad: 0, jam: false }
        },
        {
          label: "Auto off: the next part waits on the fixture, spindle idle",
          setInputs: { X0: false },
          until: { bits: { X5: true } },
          holdMs: 3e3,
          thenHoldMs: 1500,
          expect: { Y0: false, Y5: false, Y1: false, Y4: false },
          expectMachine: { good: 1, bad: 0, jam: false }
        },
        {
          label: "Auto back on: the waiting part is drilled",
          setInputs: { X0: true },
          until: { machine: { good: 2 } },
          holdMs: 8e3,
          expectMachine: { bad: 0, jam: false }
        }
      ]
    },
    {
      name: "E-Stop drops the spindle mid-cycle",
      steps: [
        {
          label: "Run up to the drilling phase",
          setInputs: { X0: true },
          until: { bits: { Y1: true } },
          holdMs: 4e3,
          expect: { Y0: true, Y5: true }
        },
        {
          label: "Hit E-Stop: clamp, feed and spindle all drop",
          setInputs: { X1: false },
          holdMs: 200,
          expect: { Y0: false, Y1: false, Y5: false, Y4: false }
        },
        {
          label: "Released: the part is drilled properly and still counts",
          setInputs: { X1: true },
          until: { machine: { good: 1 } },
          holdMs: 8e3,
          expectMachine: { bad: 0, jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/31-drill-production.ts
var drillProduction = {
  kind: "ladder",
  slug: "drill-production",
  title: "Drill Station: Production Run",
  difficulty: "hard",
  order: 32,
  category: "drill",
  summary: "Sort mixed stock: drill the aluminium, reject the steel, and count a batch of three.",
  briefing: [
    "Final acceptance test. The infeed now delivers mixed stock: aluminium blanks that",
    "get drilled, and hardened steel blanks that cannot be. An inductive sensor reads",
    "the part on the fixture, and a new diverter routes rejects into the scrap bin.",
    "",
    "## Equipment",
    "- X6 METAL PART: on for steel, off for aluminium.",
    "- Y6 REJECT GATE: a diverter. Open it and an ejected part goes to the scrap bin",
    "  instead of the outfeed belt.",
    "- Y7 BATCH DONE lamp, and C0 hole counter, preset K=3 (see Working Registers).",
    "- Everything else is the station from the previous work order.",
    "",
    "## Sequence of operation",
    "While AUTO CYCLE (X0) is selected and the E-Stop (X1) is healthy:",
    "",
    "1. Aluminium (X5 on, X6 off): run the full cycle from the previous work order.",
    "   Clamp, spindle up to speed, feed down, 1.0 s dwell at the bottom, stop the",
    "   spindle, release, then eject with the gate CLOSED so the finished part reaches",
    "   the belt. Light PART DONE (Y3) while it leaves.",
    "2. Steel (X5 on, X6 on): do not clamp it and do not start the spindle. Open the",
    "   REJECT GATE (Y6), eject the blank straight into the scrap bin, then close the",
    "   gate again.",
    "3. Count finished holes on C0, preset K=3: the order is three drilled parts.",
    "   Rejected steel blanks are not production and must not count.",
    "4. When C0 reaches 3, light BATCH DONE (Y7) and close the order down. Park the",
    "   station and start no further cycle, even though the infeed keeps delivering",
    "   stock. Leave Y7 on.",
    "",
    "## Interlocks and safety",
    "- Feeding into hardened stock snaps the bit and jams the machine.",
    "- All earlier rules still apply: the feed needs CLAMPED (X2) and SPINDLE AT SPEED",
    "  (X7), the pusher is interlocked against the clamp, the beacon (Y2) is lit",
    "  whenever the spindle turns, and the E-Stop drops every actuator.",
    "",
    "## Acceptance",
    "- Three drilled parts on the outfeed belt and every steel blank in the scrap bin,",
    "  with no jam.",
    "- Sending an undrilled blank down the belt, or a good aluminium part into the",
    "  scrap bin, is a routing fault. The batch is only accepted with zero of them.",
    "- Full marks also want pace: the batch should be through in 18.0 s. A blank you",
    "  sort out the moment METAL PART reads never ties up the fixture at all."
  ].join("\n"),
  hints: [
    'Keep the previous program intact and add a third stage relay M2 = "rejecting this blank". SET M2 on X0 AND X1 AND X5 AND X6 (steel on the fixture) AND nc(C0); it replaces the drill stage for steel, so add nc(X6) to the SET M0 rung so metal can never start a drilling cycle.',
    "Y6 is a plain NO contact on M2. The eject coil is now driven by two branches (M0-side eject on M1, or reject on M2), and an OUT coil does not OR across independent rows: use one coil with a vertical link merging the two rows.",
    "Reset both M1 and M2 on X4 (two coils in one rung, joined by a vertical link): a completed stroke ends either kind of eject.",
    "Count on the dwell, not on the eject: no(T0) \u2192 C0 (K=3) counts exactly one finished hole per part, so rejects can never sneak into the batch.",
    "Close the order the way the pick & place production run does: nc(C0) in series in *both* the SET M0 and SET M2 rungs, and no(C0) \u2192 out(Y7). Never reset C0: holding its done state is what parks the station."
  ],
  devices: [
    { address: "X0", label: "Auto Cycle", io: "input", widget: "selector" },
    { address: "X1", label: "E-Stop", io: "input", widget: "estop", normallyClosed: true },
    { address: "X2", label: "Clamped", io: "input", widget: "sensor" },
    { address: "X3", label: "Drill At Bottom", io: "input", widget: "sensor" },
    { address: "X4", label: "Ejected", io: "input", widget: "sensor" },
    { address: "X5", label: "Part Present", io: "input", widget: "sensor" },
    { address: "X6", label: "Metal Part", io: "input", widget: "sensor" },
    { address: "X7", label: "Spindle At Speed", io: "input", widget: "sensor" },
    { address: "Y0", label: "Clamp", io: "output", widget: "lamp", color: "#38bdf8" },
    { address: "Y1", label: "Drill Feed", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y2", label: "Warning Beacon", io: "output", widget: "lamp", color: "#f59e0b" },
    { address: "Y3", label: "Part Done", io: "output", widget: "lamp", color: "#22c55e" },
    { address: "Y4", label: "Eject", io: "output", widget: "motor", color: "#fb7185" },
    { address: "Y5", label: "Spindle Motor", io: "output", widget: "motor", color: "#e879f9" },
    { address: "Y6", label: "Reject Gate", io: "output", widget: "motor", color: "#f97316" },
    { address: "Y7", label: "Batch Done", io: "output", widget: "lamp", color: "#facc15" }
  ],
  registers: [
    { address: "M0", label: "Drilling stage", note: "aluminium only: clamped, spindle running" },
    { address: "M1", label: "Eject stage", note: "good part to the belt, gate closed" },
    { address: "M2", label: "Reject stage", note: "steel blank to the scrap bin, gate open" },
    { address: "T0", label: "Bottom dwell", note: "preset K=10 = 1.0 s at full depth" },
    { address: "C0", label: "Batch counter", note: "preset K=3, counts finished holes, never reset" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "coil-out",
    "coil-set",
    "coil-reset",
    "timer",
    "counter"
  ],
  maxRungs: 18,
  processId: "drill",
  scenarios: [
    {
      name: "Mixed stock: three holes, one reject",
      // Three drilled parts and one steel blank sorted out, back to back. The
      // reject is the cheap part of the batch: swing the gate as soon as METAL
      // PART reads and the blank leaves without ever tying up the fixture.
      parMs: 18e3,
      steps: [
        {
          label: "Auto on: the first aluminium blank is drilled and shipped",
          setInputs: { X0: true },
          until: { machine: { good: 1 } },
          holdMs: 8e3,
          expect: { Y7: false },
          expectMachine: { scrap: 0, bad: 0, jam: false }
        },
        {
          label: "A steel blank arrives: no clamp, no spindle, and the gate opens",
          until: { bits: { X5: true, X6: true, Y6: true } },
          holdMs: 4e3,
          expect: { Y0: false, Y5: false, Y1: false }
        },
        {
          label: "The reject pusher runs with the gate still open",
          until: { bits: { Y4: true } },
          holdMs: 2e3,
          expect: { Y6: true, Y0: false, Y1: false }
        },
        {
          label: "Steel goes down the reject chute, not onto the belt",
          until: { machine: { scrap: 1 } },
          holdMs: 3e3,
          thenHoldMs: 400,
          expect: { Y6: false, Y4: false, Y7: false },
          expectMachine: { good: 1, bad: 0, jam: false }
        },
        {
          label: "Two more aluminium parts complete the batch of three",
          until: { machine: { good: 3 } },
          holdMs: 14e3,
          expectMachine: { bad: 0, jam: false }
        },
        {
          label: "BATCH DONE lights and the station parks although more stock arrives",
          until: { bits: { Y7: true } },
          holdMs: 3e3,
          thenHoldMs: 4e3,
          expect: { X5: true, Y7: true, Y0: false, Y1: false, Y4: false, Y5: false, Y6: false },
          expectMachine: { good: 3, scrap: 1, bad: 0, jam: false }
        }
      ]
    },
    {
      name: "E-Stop drops every actuator mid-cycle",
      steps: [
        {
          label: "Run up to the drilling phase",
          setInputs: { X0: true },
          until: { bits: { Y1: true } },
          holdMs: 4e3,
          expect: { Y5: true, Y0: true }
        },
        {
          label: "Hit E-Stop: clamp, feed, spindle and gate all drop",
          setInputs: { X1: false },
          holdMs: 200,
          expect: { Y0: false, Y1: false, Y5: false, Y4: false, Y6: false }
        },
        {
          label: "Released: the blank is drilled properly and counts once",
          setInputs: { X1: true },
          until: { machine: { good: 1 } },
          holdMs: 8e3,
          expect: { Y7: false },
          expectMachine: { scrap: 0, bad: 0, jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/32-tank-level-readout.ts
var LEVEL_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "%",
  decimals: 1
};
var VALVE_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "% open",
  decimals: 1
};
var FLOW_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "% flow",
  decimals: 1
};
var tankLevelReadout = {
  kind: "ladder",
  slug: "tank-level-readout",
  title: "Vessel: Reading the Level",
  difficulty: "tutorial",
  order: 32,
  category: "process-control",
  summary: "First analog signal: scale a raw transmitter into percent and drive the alarms off it.",
  briefing: [
    "A buffer vessel with a level transmitter, a supply valve and two alarm lamps. This",
    "is the first puzzle where a signal is a number rather than a bit, so before any",
    "control loop there is a more basic job: turn what the card gives you into",
    "something you can reason about.",
    "",
    "## Equipment",
    "- D0 LEVEL: the transmitter, as raw counts from the analog input card. 0 counts is",
    "  an empty vessel and 4000 counts is a full one. It is not a percentage, and no",
    "  part of the machine will make it one for you.",
    "- D20 VALVE: the supply valve command, raw counts to the analog output card. 0 is",
    "  shut and 4000 is wide open. Anything in between is a real, partly open valve.",
    "- X0 FILL: maintained selector. The operator holds the valve open with it.",
    "- Y1 HIGH LEVEL and Y2 LOW LEVEL: alarm lamps.",
    "- D10: your scaled level, in tenths of a percent (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Scale the transmitter. Divide D0 by 4 into D10, so a full vessel reads 1000 and",
    "   the number means tenths of a percent.",
    "2. Drive the valve from the selector. With FILL on, move 4000 into D20. With it off,",
    "   move 0 into D20.",
    "3. Light HIGH LEVEL (Y1) whenever the vessel is at or above 80.0 %.",
    "4. Light LOW LEVEL (Y2) whenever it is at or below 20.0 %.",
    "",
    "## Field notes",
    "- A compare contact is a contact like any other. It conducts when the comparison",
    "  holds, and it goes in series and in parallel with the contacts you already know.",
    "- Registers are 16 bit, so they stop at 32767. Multiplying a 4000 count reading by",
    "  1000 does not give you 4000000, it gives you 32767. Divide before you multiply.",
    "- MOV only writes while its rung conducts. That is what lets two rungs move",
    "  different values into the same register without fighting each other.",
    "",
    "## Acceptance",
    "- D10 tracks the vessel: about 250 when it is a quarter full, about 1000 when full.",
    "- Both alarms are correct on the way up and on the way down."
  ].join("\n"),
  hints: [
    "Rung 1 is the scaling: a plain wire into a DIV block, D0 divided by K4, destination D10. It runs every scan, unconditionally.",
    "The valve takes two rungs, or one rung with two rows: X0 (NO) into MOV K4000 D20, and X0 (NC) into MOV K0 D20. Whichever rung conducts is the one that writes.",
    "The alarms are compare contacts straight onto coils: D10 >= K800 into Y1, and D10 <= K200 into Y2. You could compare the raw D0 against K3200 and K800 instead, but the scaled value is the one a person can read off a screen."
  ],
  devices: [
    { address: "X0", label: "Fill", io: "input", widget: "toggle" },
    {
      address: "D0",
      label: "Level",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: LEVEL_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D20",
      label: "Supply Valve",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: VALVE_RANGE,
      color: "#34d399"
    },
    { address: "Y1", label: "High Level", io: "output", widget: "lamp", color: "#f87171" },
    { address: "Y2", label: "Low Level", io: "output", widget: "lamp", color: "#fbbf24" }
  ],
  registers: [{ address: "D10", label: "Scaled level", note: "tenths of a percent, 1000 = full" }],
  allowedInstructions: ["contact-no", "contact-nc", "compare", "mov", "math", "coil-out"],
  maxRungs: 8,
  processId: "tank",
  scenarios: [
    {
      name: "Scaling and the low alarm",
      steps: [
        {
          // Starts a quarter full and already draining, so this is a band round
          // "about 24 %", not a fixed number.
          label: "At rest the vessel sits about a quarter full and the scaled value agrees",
          holdMs: 200,
          expectAnalog: { D10: { min: 225, max: 255 }, D20: { max: 0 } },
          expect: { Y1: false, Y2: false }
        },
        {
          label: "Leave the valve shut: the vessel drains and the low alarm comes in",
          holdMs: 16e3,
          until: { bits: { Y2: true } },
          expectAnalog: { D10: { max: 200 } },
          expect: { Y2: true, Y1: false }
        }
      ]
    },
    {
      name: "Filling and the high alarm",
      steps: [
        {
          label: "Open the valve: the level climbs and the low alarm stays out",
          setInputs: { X0: true },
          holdMs: 2e3,
          expectAnalog: { D20: { min: 4e3 } },
          expect: { Y2: false }
        },
        {
          label: "The vessel passes 80 % and the high alarm comes in",
          holdMs: 2e4,
          until: { bits: { Y1: true } },
          expectAnalog: { D10: { min: 800 } },
          expect: { Y1: true, Y2: false }
        },
        {
          label: "Shut the valve: the alarm clears again on the way down",
          setInputs: { X0: false },
          holdMs: 2e4,
          until: { bits: { Y1: false } },
          expectAnalog: { D20: { max: 0 }, D10: { max: 800 } },
          expect: { Y1: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/33-tank-two-position.ts
var tankTwoPosition = {
  kind: "ladder",
  slug: "tank-two-position",
  title: "Vessel: Two-Position Control",
  difficulty: "easy",
  order: 33,
  category: "process-control",
  summary: "Hold a level automatically with a valve that is only ever shut or wide open.",
  briefing: [
    "The vessel now feeds a discharge pump, and the operator wants the level kept",
    "between marks without anyone standing at the panel. The supply valve can still",
    "only be commanded shut or wide open, so this is control by switching: fill until",
    "the level is high enough, stop until it is low enough, repeat.",
    "",
    "## Equipment",
    "- D0 LEVEL: transmitter, raw counts, 4000 is full.",
    "- D20 VALVE: command, raw counts. This puzzle only ever writes 0 or 4000 to it.",
    "- X0 AUTO: maintained selector. With it off, the valve is shut and the pump is idle.",
    "- Y0 DISCHARGE PUMP: the load. It runs whenever AUTO is on and there is something",
    "  to pump.",
    "- D1 DISCHARGE FLOW: what the pump is actually shifting, for the trend.",
    "- M0: fill latch (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. With AUTO off, hold the valve shut and the pump stopped.",
    "2. With AUTO on, run the discharge pump.",
    "3. Start filling when the level falls to 40 % (1600 counts) or below.",
    "4. Stop filling when it reaches 60 % (2400 counts) or above.",
    "5. Between those two marks, keep doing whatever you were already doing. That gap is",
    "   the whole point: without it the valve would chatter on and off every scan.",
    "",
    "## Interlocks and safety",
    "- Never let the vessel overflow. It is a fault, not a nuisance, and it ends the run.",
    "- Never run the discharge pump dry. Below 1 % it takes damage.",
    "",
    "## Field notes",
    "- A latch built from two compare contacts is the same seal-in circuit you have",
    "  written before. The low mark sets it, the high mark resets it.",
    "- Watch the valve on the trend. It slams fully open and fully shut, over and over.",
    "  A real valve has a limited number of those in it, which is the argument for the",
    "  next puzzle.",
    "",
    "## Acceptance",
    "- The level cycles inside the marks and never leaves the 35 % to 65 % window once",
    "  the loop has settled.",
    "- No overflow and no dry running, in either scenario."
  ].join("\n"),
  hints: [
    "The latch is one rung: (D0 <= K1600) in parallel with M0, in series with a compare that has not yet reached the top mark, driving M0. Simplest form is (D0 <= K1600 OR M0) AND (D0 < K2400) into M0.",
    "The valve is then two rungs off that latch: M0 (NO) into MOV K4000 D20, and M0 (NC) into MOV K0 D20. Gate both on the AUTO selector so a stopped vessel never fills.",
    "The pump is a plain coil on X0. Do not try to be clever and stop it at the low mark: the fill latch is what keeps the vessel off the dry trip."
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    {
      address: "D0",
      label: "Level",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: LEVEL_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Discharge Flow",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: FLOW_RANGE,
      color: "#c084fc"
    },
    {
      address: "D20",
      label: "Supply Valve",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: VALVE_RANGE,
      color: "#34d399"
    },
    { address: "Y0", label: "Discharge Pump", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  registers: [
    { address: "M0", label: "Fill latch", note: "set at the low mark, reset at the high mark" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 8,
  processId: "tank",
  scenarios: [
    {
      name: "Cycling between the marks",
      steps: [
        {
          label: "Switch to Auto: the pump runs and the valve opens to catch the falling level",
          setInputs: { X0: true },
          holdMs: 12e3,
          until: { analog: { D20: { min: 4e3 } } },
          expect: { Y0: true },
          expectMachine: { jam: false }
        },
        {
          label: "The level climbs to the top mark and the valve shuts again",
          holdMs: 2e4,
          until: { analog: { D20: { max: 0 } } },
          expectAnalog: { D0: { min: 2350 } },
          expectMachine: { jam: false }
        },
        {
          label: "Left alone, it keeps cycling inside the marks",
          holdMs: 4e4,
          control: { device: "D0", setpoint: 2e3, band: 600, settleMs: 2e4 },
          expectMachine: { jam: false, dryRun: false, overflow: false }
        }
      ]
      // No par: there is nothing to tune here. Narrowing the gap would lower the
      // error integral while wearing the valve out faster, and rewarding that is
      // the opposite of what this puzzle is for.
    },
    {
      name: "Auto off leaves the vessel alone",
      steps: [
        {
          label: "Run in Auto for a while so the level is up between the marks",
          setInputs: { X0: true },
          holdMs: 3e4,
          until: { analog: { D0: { min: 2350 } } },
          expectMachine: { jam: false }
        },
        {
          label: "Switch out of Auto: valve shut, pump stopped",
          setInputs: { X0: false },
          holdMs: 1e3,
          expect: { Y0: false },
          expectAnalog: { D20: { max: 0 } }
        },
        {
          label: "Nothing refills it while the selector is off",
          holdMs: 8e3,
          expectAnalog: { D20: { max: 0 } },
          expect: { Y0: false },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/34-tank-p-control.ts
var tankPControl = {
  kind: "ladder",
  slug: "tank-p-control",
  title: "Vessel: Proportional Control",
  difficulty: "medium",
  order: 34,
  category: "process-control",
  summary: "Build a P regulator out of registers and arithmetic, and meet the offset it leaves.",
  briefing: [
    "The valve is a modulating one now: it takes any command between shut and wide",
    "open, and it will sit wherever you put it. That means the valve no longer has to",
    "slam, and the level no longer has to saw between two marks. It also means you have",
    "to decide how far open it should be, every scan, from how far off setpoint you",
    "are. That decision is a regulator, and this one you build yourself out of the",
    "blocks you already have.",
    "",
    "## Equipment",
    "- D0 LEVEL: transmitter, raw counts, 4000 is full.",
    "- D20 VALVE: modulating command, 0 to 4000 raw counts.",
    "- D30 SETPOINT: where the level should be. The operator picks it, and the two",
    "  scenarios use 60 % (2400 counts).",
    "- X0 AUTO: maintained selector. Off means shut valve, stopped pump.",
    "- X3 DISCHARGE DEMAND: downstream is calling for product. It comes and goes on its",
    "  own, and it is the disturbance this puzzle is really about.",
    "- Y0 DISCHARGE PUMP, D1 DISCHARGE FLOW: the load, and what it is shifting.",
    "- D31 ERROR and D32 P TERM: your working registers (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. With AUTO off, hold the valve shut and the pump stopped.",
    "2. With AUTO on, run the discharge pump whenever demand asks for it.",
    "3. Each scan, work out the error: setpoint minus measurement, into D31.",
    "4. Multiply that error by a gain, add a bias, and move the result to the valve.",
    "   A gain of 4 and a bias equal to the setpoint is a sound starting point.",
    "5. Hold 60 % whether the pump is running or not.",
    "",
    "## Field notes",
    "- Keep the gain a whole number. Error can reach 4000 counts, and a 16 bit register",
    "  stops at 32767, so a gain above 8 will peg the arithmetic before the valve ever",
    "  sees it. The next puzzle has a block that carries fractional gains properly.",
    "- Proportional action alone cannot sit exactly on setpoint. A valve that is 40 %",
    "  open is only 40 % open because there is still an error telling it to be. Raising",
    "  the gain shrinks the offset without ever closing it.",
    "- The bias is how a technician deals with that by hand: it is the valve position",
    "  the vessel needs at the design load, so the error only has to trim around it.",
    "  Watch what happens to it when the load changes.",
    "",
    "## Acceptance",
    "- The level settles within 3 % of setpoint at the design load.",
    "- It recovers to within 10 % when the discharge pump loads the vessel, and stays",
    "  there. Tighter than that scores better."
  ].join("\n"),
  hints: [
    "Error first, on its own rung: SUB with D30 and D0, destination D31. It runs unconditionally, so a plain wire feeds it.",
    "Then the proportional term: MUL D31 by K4 into D32, then ADD D32 and D30 into D20. Gating both on the AUTO selector keeps a stopped vessel from filling.",
    "With AUTO off you still need the valve shut, so give D20 a second writer: X0 (NC) into MOV K0 D20. MOV only writes when its rung conducts, so the two never fight.",
    "If the loop overshoots badly on the way up, that is the gain and the bias both pushing at once while the level is far away. It is honest behaviour for a P controller, and the scenarios allow for it."
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    { address: "X3", label: "Discharge Demand", io: "input", widget: "toggle" },
    {
      address: "D0",
      label: "Level",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: LEVEL_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Discharge Flow",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: FLOW_RANGE,
      color: "#c084fc"
    },
    {
      address: "D20",
      label: "Supply Valve",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: VALVE_RANGE,
      color: "#34d399"
    },
    { address: "Y0", label: "Discharge Pump", io: "output", widget: "motor", color: "#a78bfa" }
  ],
  registers: [
    { address: "D30", label: "Setpoint", note: "raw counts; the scenarios run at K2400" },
    { address: "D31", label: "Error", note: "setpoint minus measurement" },
    { address: "D32", label: "Proportional term", note: "error x gain, before the bias" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 10,
  processId: "tank",
  scenarios: [
    {
      name: "Holds setpoint with no load",
      steps: [
        {
          label: "Switch to Auto with the setpoint at 60 % and nothing drawing off",
          setInputs: { X0: true, X3: false },
          holdMs: 1e3,
          expect: { Y0: false }
        },
        {
          label: "The loop brings the level up and parks it on setpoint",
          holdMs: 2e4,
          control: {
            device: "D0",
            setpoint: 2400,
            band: 120,
            settleMs: 8e3,
            maxOvershoot: 900
          },
          expectMachine: { jam: false }
        }
      ],
      // Calibrated against the reference gain of 4: a sound loop reaches this,
      // a lazy one tapers off it. Same discipline as the packaging cycle times.
      parIae: 700
    },
    {
      name: "The offset moves when the load does",
      steps: [
        {
          label: "Settle on setpoint with nothing drawing off",
          setInputs: { X0: true, X3: false },
          holdMs: 3e4,
          until: { analog: { D0: { min: 2300, max: 2500 } } },
          thenHoldMs: 4e3,
          expectMachine: { jam: false }
        },
        {
          // A P controller cannot hold this exactly, and it is not asked to: the
          // band is wide enough for the offset a sound gain leaves, and the error
          // integral is what separates a well tuned loop from a lazy one.
          label: "Demand starts and pulls the vessel down; the loop has to pull it back",
          setInputs: { X3: true },
          holdMs: 2e4,
          expect: { Y0: true },
          control: {
            device: "D0",
            setpoint: 2400,
            band: 400,
            settleMs: 1e4
          },
          expectMachine: { jam: false, overflow: false }
        },
        {
          label: "Demand stops again and the level comes back up",
          setInputs: { X3: false },
          holdMs: 2e4,
          expect: { Y0: false },
          control: {
            device: "D0",
            setpoint: 2400,
            band: 200,
            settleMs: 1e4
          },
          expectMachine: { jam: false, overflow: false }
        }
      ],
      // Most of this is the offset a P controller simply has, so raising the
      // gain is the only way to bring it down. That is the intended lesson.
      parIae: 4200
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/35-tank-pid.ts
var tankPid = {
  kind: "ladder",
  slug: "tank-pid",
  title: "Vessel: PID",
  difficulty: "hard",
  order: 35,
  category: "process-control",
  summary: "Swap the hand-built regulator for a PID block and close the offset for good.",
  briefing: [
    "Your proportional regulator works, and it always sits a little away from setpoint,",
    "and how far away depends on the load. Adding a bias by hand fixes that at one load",
    "and one load only. What is actually needed is something that watches the error not",
    "go away and keeps pushing until it does, which is integral action, and the PLC has",
    "a block for it.",
    "",
    "## Equipment",
    "- D0 LEVEL, D20 VALVE, D1 DISCHARGE FLOW: as before.",
    "- D30 SETPOINT: 60 % (2400 counts) in every scenario here.",
    "- X0 AUTO and X3 DISCHARGE DEMAND: as before.",
    "- Y0 DISCHARGE PUMP, Y1 ON SETPOINT: the pump, and a lamp saying the level is",
    "  within 2 % of setpoint.",
    "",
    "## Sequence of operation",
    "1. With AUTO off, hold the valve shut, the pump stopped and the lamp out.",
    "2. With AUTO on, run the pump on demand and hand the valve to a PID block: setpoint",
    "   D30, measurement D0, output D20.",
    "3. Tune it so the level reaches setpoint and stays there through a load change,",
    "   without slamming past it on the way.",
    "4. Light ON SETPOINT (Y1) while the level is within 80 counts of setpoint.",
    "",
    "## Field notes",
    "- The block takes its gain in hundredths, so 250 is a gain of 2.50. It works in a",
    "  wider accumulator than a D register, which is exactly why it can carry a",
    "  fractional gain when your hand-built version could not.",
    "- Integral time is in milliseconds, and smaller means more aggressive. Zero turns",
    "  the term off and leaves you with the P controller you already had.",
    "- Set the output range to the valve: 0 to 4000. The block will not command past it,",
    "  and it stops accumulating while it is against a limit, which is what keeps a long",
    "  fill from arriving with a wound-up integral and sailing straight past setpoint.",
    "- Start around gain 300, integral 4000 ms. Then make it better.",
    "",
    "## Acceptance",
    "- Starting from a quarter full, the level reaches setpoint and holds within 1 %,",
    "  having overshot by no more than 5 %.",
    "- A load change is absorbed and the level comes back to within 1 %, where a",
    "  proportional-only regulator would have left an offset."
  ].join("\n"),
  hints: [
    "One rung holds the loop: X0 (NO) into a PID block. Its destination is D20, its setpoint operand is D30 and its measurement operand is D0.",
    "The valve still needs shutting when the loop is not running, so keep the X0 (NC) into MOV K0 D20 rung. The PID block clears its own internal state while its rung is off, so it will not come back wound up.",
    "Setpoint has to get into D30 before the loop reads it: an unconditional MOV K2400 D30 rung, placed above the loop so the same scan sees it.",
    "The lamp is two compare contacts in series on Y1: D0 >= K2320 and D0 <= K2480. Gate it on X0 so it is dark when the loop is not running.",
    "Too much overshoot on the first fill means the integral is too fast for how long the valve spends wide open. Lengthen the integral time before you reach for the gain."
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    { address: "X3", label: "Discharge Demand", io: "input", widget: "toggle" },
    {
      address: "D0",
      label: "Level",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: LEVEL_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Discharge Flow",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: FLOW_RANGE,
      color: "#c084fc"
    },
    {
      address: "D20",
      label: "Supply Valve",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: VALVE_RANGE,
      color: "#34d399"
    },
    { address: "Y0", label: "Discharge Pump", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y1", label: "On Setpoint", io: "output", widget: "lamp", color: "#4ade80" }
  ],
  registers: [{ address: "D30", label: "Setpoint", note: "raw counts; K2400 is 60 %" }],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "pid",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 10,
  processId: "tank",
  scenarios: [
    {
      name: "Reaches setpoint without sailing past it",
      steps: [
        {
          label: "Switch to Auto from a quarter full",
          setInputs: { X0: true, X3: false },
          holdMs: 500,
          expect: { Y1: false }
        },
        {
          label: "The loop fills to setpoint and settles there",
          holdMs: 4e4,
          control: {
            device: "D0",
            setpoint: 2400,
            band: 40,
            settleMs: 1e4,
            maxOvershoot: 200,
            maxSteadyError: 40
          },
          expect: { Y1: true },
          expectMachine: { jam: false, overflow: false }
        }
      ],
      // Mostly the unavoidable transit from a quarter full up to setpoint.
      parIae: 2900
    },
    {
      name: "Absorbs a load change with no lasting offset",
      steps: [
        {
          label: "Settle on setpoint",
          setInputs: { X0: true, X3: false },
          holdMs: 4e4,
          until: { analog: { D0: { min: 2360, max: 2440 } } },
          thenHoldMs: 8e3,
          expect: { Y1: true }
        },
        {
          label: "Demand starts: the loop takes the hit and comes all the way back",
          setInputs: { X3: true },
          holdMs: 3e4,
          expect: { Y0: true, Y1: true },
          control: {
            device: "D0",
            setpoint: 2400,
            band: 40,
            settleMs: 8e3,
            maxSteadyError: 40
          },
          expectMachine: { jam: false }
        },
        {
          label: "Demand stops: it comes back from the other side too",
          setInputs: { X3: false },
          holdMs: 3e4,
          expect: { Y0: false, Y1: true },
          control: {
            device: "D0",
            setpoint: 2400,
            band: 40,
            settleMs: 8e3,
            maxSteadyError: 40
          },
          expectMachine: { jam: false, overflow: false }
        }
      ],
      parIae: 2900
    },
    {
      name: "Auto off shuts the valve",
      steps: [
        {
          label: "Run up to setpoint",
          setInputs: { X0: true, X3: false },
          holdMs: 4e4,
          until: { analog: { D0: { min: 2360, max: 2440 } } },
          expect: { Y1: true }
        },
        {
          label: "Out of Auto: valve shut, pump stopped, lamp out",
          setInputs: { X0: false },
          holdMs: 1e3,
          expect: { Y0: false, Y1: false },
          expectAnalog: { D20: { max: 0 } }
        },
        {
          label: "Back into Auto: the loop picks up again without a wound-up kick",
          setInputs: { X0: true },
          holdMs: 2e4,
          control: {
            device: "D0",
            setpoint: 2400,
            band: 60,
            settleMs: 6e3,
            maxOvershoot: 200
          },
          expectMachine: { jam: false, overflow: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/36-tank-auto.ts
var tankAuto = {
  kind: "ladder",
  slug: "tank-auto",
  title: "Vessel: Automatic Operation",
  difficulty: "hard",
  order: 36,
  category: "process-control",
  summary: "Capstone: two recipe setpoints, a tracked loop, alarms, and a high-level trip that latches.",
  briefing: [
    "Handing the vessel over to production. Two products run on it at different working",
    "levels, the operator picks between them with a selector, and the loop has to move",
    "the vessel from one to the other without putting it on the floor or over the top.",
    "On top of that it needs the protection any real vessel has: a high-level trip that",
    "shuts the supply and stays shut until somebody acknowledges it.",
    "",
    "## Equipment",
    "- D0 LEVEL, D1 DISCHARGE FLOW, D20 VALVE: as before.",
    "- X0 AUTO, X3 DISCHARGE DEMAND: as before.",
    "- X4 RECIPE B: maintained selector. Off is recipe A at 40 % (1600 counts), on is",
    "  recipe B at 70 % (2800 counts).",
    "- X5 ALARM RESET: momentary push button.",
    "- X6 MANUAL FILL: maintained selector. Hand mode. It takes the valve off the loop",
    "  and holds it wide open, which is exactly how vessels get overfilled in real life.",
    "- X2 HIGH LEVEL: the independent high float, hard wired at 90 %. It is a separate",
    "  device from the transmitter on purpose, because a trip that trusts the same",
    "  instrument it is protecting against is not a trip.",
    "- Y0 DISCHARGE PUMP, Y1 ON SETPOINT, Y2 HIGH LEVEL TRIP.",
    "- D30 SETPOINT, M0 TRIP LATCH (see Working Registers).",
    "",
    "## Sequence of operation",
    "1. Load the setpoint from the recipe selector into D30 every scan: 1600 for A,",
    "   2800 for B.",
    "2. With AUTO on and no trip standing, run the PID loop from D30 onto the valve.",
    "3. With MANUAL FILL on and no trip standing, ignore the loop and hold the valve",
    "   wide open instead.",
    "4. With neither selector on, hold the valve shut.",
    "5. Run the discharge pump whenever AUTO is on and demand asks for it.",
    "6. Light ON SETPOINT (Y1) while the level is within 80 counts of D30.",
    "7. If the high float X2 makes, latch the trip: shut the valve, light Y2, and hold",
    "   it all latched even after the level falls back.",
    "8. ALARM RESET (X5) clears the latch, and only then may the valve be driven again.",
    "",
    "## Interlocks and safety",
    "- The trip wins over everything. A latched trip means a shut valve whatever the PID",
    "  block is asking for and whatever mode the operator has selected.",
    "- Reset must not restart anything on its own beyond releasing the latch.",
    "- The vessel must never overflow and the pump must never run dry, in any scenario.",
    "",
    "## Field notes",
    "- Changing recipe is a step change in setpoint, which is the harshest thing you can",
    "  ask a tuned loop to do. Coming down is slower than going up here, because the only",
    "  way down is the drain.",
    "- The order of your rungs matters more than usual: whatever writes the valve last in",
    "  a scan is what the valve gets.",
    "",
    "## Acceptance",
    "- Both recipes are held within 1 %, and the change between them settles.",
    "- The trip latches on the float, survives the level falling back, and clears only",
    "  on reset."
  ].join("\n"),
  hints: [
    "Setpoint selection is the MOV-selection idiom again: X4 (NO) into MOV K2800 D30, X4 (NC) into MOV K1600 D30. Put it above the loop so the same scan uses the new value.",
    "The trip latch is a seal-in on M0: (X2 OR M0) AND NOT X5, driven into M0. Y2 is then a plain coil on M0.",
    "Give the loop rung an M0 (NC) contact in series with X0 (NO), so a standing trip both stops the block and clears its internal state.",
    "Everything that writes the valve is really one ordered list, top to bottom: the PID block first, then MOV K4000 D20 for hand mode, then MOV K0 D20 last. The last rung that conducts is the one the valve obeys, which is what makes the trip beat both modes.",
    "That shut rung conducts on M0 (NO), or on neither selector being on: two rows joined by a vertical link, the lower one being X0 (NC) in series with X6 (NC).",
    "The on-setpoint band moves with the recipe, so it cannot be two constants. Work out D30 minus K80 and D30 plus K80 into two spare registers, then compare D0 against those."
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    { address: "X2", label: "High Level Float", io: "input", widget: "sensor" },
    { address: "X3", label: "Discharge Demand", io: "input", widget: "toggle" },
    { address: "X4", label: "Recipe B", io: "input", widget: "selector" },
    { address: "X5", label: "Alarm Reset", io: "input", widget: "momentary" },
    { address: "X6", label: "Manual Fill", io: "input", widget: "toggle" },
    {
      address: "D0",
      label: "Level",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: LEVEL_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Discharge Flow",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: FLOW_RANGE,
      color: "#c084fc"
    },
    {
      address: "D20",
      label: "Supply Valve",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: VALVE_RANGE,
      color: "#34d399"
    },
    { address: "Y0", label: "Discharge Pump", io: "output", widget: "motor", color: "#a78bfa" },
    { address: "Y1", label: "On Setpoint", io: "output", widget: "lamp", color: "#4ade80" },
    { address: "Y2", label: "High Level Trip", io: "output", widget: "lamp", color: "#f87171" }
  ],
  registers: [
    { address: "D30", label: "Active setpoint", note: "K1600 for recipe A, K2800 for recipe B" },
    { address: "D33", label: "Band low", note: "setpoint minus 80 counts" },
    { address: "D34", label: "Band high", note: "setpoint plus 80 counts" },
    { address: "M0", label: "Trip latch", note: "set by the high float, cleared by reset only" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "compare",
    "mov",
    "math",
    "pid",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 12,
  processId: "tank",
  scenarios: [
    {
      name: "Recipe A, then a change up to recipe B",
      steps: [
        {
          label: "Auto on, recipe A: settle at 40 %",
          setInputs: { X0: true, X3: false, X4: false },
          holdMs: 4e4,
          control: {
            device: "D0",
            setpoint: 1600,
            band: 40,
            settleMs: 8e3,
            maxOvershoot: 250,
            maxSteadyError: 40
          },
          expect: { Y1: true, Y2: false },
          expectMachine: { jam: false }
        },
        {
          label: "Change to recipe B: the loop steps the vessel up to 70 %",
          setInputs: { X4: true },
          holdMs: 4e4,
          control: {
            device: "D0",
            setpoint: 2800,
            band: 40,
            settleMs: 8e3,
            maxOvershoot: 250,
            maxSteadyError: 40
          },
          expect: { Y1: true, Y2: false },
          expectMachine: { jam: false, overflow: false }
        },
        {
          label: "Back to recipe A with demand running: the vessel comes down and holds",
          setInputs: { X4: false, X3: true },
          holdMs: 5e4,
          expect: { Y0: true, Y1: true },
          control: {
            device: "D0",
            setpoint: 1600,
            band: 60,
            settleMs: 8e3,
            maxSteadyError: 60
          },
          expectMachine: { jam: false, dryRun: false }
        }
      ],
      // Three setpoint moves in one scenario, so most of this is transit the
      // vessel cannot avoid. Tuning buys the rest.
      parIae: 6300
    },
    {
      // The float is a real device on a real vessel, so the only way to make it
      // is to actually overfill: hand mode holds the valve open past 90 % and
      // the trip has to take it away again.
      name: "Hand mode overfills, and the trip takes the valve away",
      steps: [
        {
          label: "Auto on, recipe B: settle at 70 %",
          setInputs: { X0: true, X3: false, X4: true },
          holdMs: 4e4,
          until: { analog: { D0: { min: 2760, max: 2840 } } },
          thenHoldMs: 4e3,
          expect: { Y1: true, Y2: false }
        },
        {
          label: "Hand mode: the valve goes wide open and the vessel climbs past setpoint",
          setInputs: { X6: true },
          holdMs: 2e3,
          expectAnalog: { D20: { min: 4e3 } },
          expect: { Y2: false }
        },
        {
          label: "The float makes at 90 %: the trip latches and the valve shuts",
          holdMs: 12e3,
          until: { bits: { X2: true } },
          thenHoldMs: 300,
          expect: { Y2: true },
          expectAnalog: { D20: { max: 0 } },
          expectMachine: { jam: false, overflow: false }
        },
        {
          label: "The level falls back below the float, and the trip stays latched",
          holdMs: 8e3,
          expect: { Y2: true, X2: false },
          expectAnalog: { D20: { max: 0 } },
          expectMachine: { jam: false }
        },
        {
          label: "Reset while still in hand mode clears the latch and the valve opens again",
          setInputs: { X5: true },
          holdMs: 600,
          expect: { Y2: false },
          expectAnalog: { D20: { min: 4e3 } }
        },
        {
          label: "Back to Auto: the loop pulls the vessel down to setpoint and holds it",
          setInputs: { X5: false, X6: false },
          holdMs: 4e4,
          control: {
            device: "D0",
            setpoint: 2800,
            band: 60,
            settleMs: 8e3
          },
          expect: { Y1: true, Y2: false },
          expectMachine: { jam: false, overflow: false }
        }
      ]
    },
    {
      name: "Both selectors off parks the vessel",
      steps: [
        {
          label: "Run up on recipe A",
          setInputs: { X0: true, X3: false, X4: false },
          holdMs: 4e4,
          until: { analog: { D0: { min: 1560, max: 1640 } } },
          expect: { Y1: true }
        },
        {
          label: "Out of Auto: valve shut, pump stopped, lamps out",
          setInputs: { X0: false, X3: true },
          holdMs: 1e3,
          expect: { Y0: false, Y1: false, Y2: false },
          expectAnalog: { D20: { max: 0 } }
        },
        {
          label: "Nothing moves while both selectors are off",
          holdMs: 1e4,
          expect: { Y0: false },
          expectAnalog: { D20: { max: 0 } },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/37-axis-jog.ts
var POSITION_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 2e3,
  units: "mm",
  decimals: 0
};
var SPEED_RANGE = {
  countMin: -4e3,
  countMax: 4e3,
  min: -100,
  max: 100,
  units: "%",
  decimals: 0
};
var REFERENCE_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "%",
  decimals: 0
};
var RAMP_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 4e3,
  units: "cts/s",
  decimals: 0
};
var axisJog = {
  kind: "ladder",
  slug: "axis-jog",
  title: "Traverse: Jog the Carriage",
  difficulty: "easy",
  order: 37,
  category: "motion",
  summary: "Commission a drive: load its ramp parameters, then jog a carriage without crashing it.",
  briefing: [
    "A transfer carriage runs on a two metre rail between two work stations. It is",
    "driven by an inverter, and an inverter does not take positions. It takes a speed",
    "reference and a direction, and it changes speed at whatever rate its parameters",
    "say. Everything else in this category follows from that one fact.",
    "",
    "This first job is commissioning. Get the parameters in, prove the carriage jogs",
    "both ways, and prove it reaches both end limits without hitting anything.",
    "",
    "## Equipment",
    "- D0 POSITION: transmitter, raw counts. 0 is the home stop, 4000 the far stop.",
    "- D1 SPEED: what the drive is actually doing right now. It is signed, so reverse",
    "  reads as a negative number.",
    "- D20 SPEED REFERENCE: how fast you are asking for, 0 to 4000. Direction is not in",
    "  here, it comes from the two run coils.",
    "- D40 ACCEL and D41 DECEL: the ramp parameters, in counts of speed per second.",
    "  This drive trips above 2000 on accel and above 2500 on decel.",
    "- X0 JOG FORWARD and X1 JOG REVERSE: momentary push buttons.",
    "- X10 AT HOME and X11 AT END: the overtravel limits.",
    "- Y0 RUN FORWARD and Y1 RUN REVERSE.",
    "",
    "## Sequence of operation",
    "1. Load the drive parameters every scan, so they are in before anything starts:",
    "   a. K1200 into D40 and K1500 into D41.",
    "   b. K1200 into D20, which is a steady jog of about 150 counts a second.",
    "2. Run forward while JOG FORWARD is held and the carriage is not at the end limit.",
    "3. Run reverse while JOG REVERSE is held and the carriage is not at home.",
    "",
    "## Interlocks and safety",
    "- The drive refuses to start at all until both ramp parameters are loaded. That is",
    "  not this simulator being fussy: an inverter with no ramp times in it has not been",
    "  commissioned, and real ones fault exactly the same way.",
    "- Never drive both run coils at once. The drive has no direction to turn in and",
    "  simply ramps to a stop.",
    "- The end stops are steel. Arriving at one still moving is a crash, not a stop.",
    "",
    "## Field notes",
    "- Releasing the button does not stop the carriage, it starts the deceleration",
    "  ramp. Watch how far it still travels afterwards. That distance is the whole",
    "  subject of the next work order.",
    "",
    "## Acceptance",
    "- A short jog moves the carriage forward and it stays where it stopped.",
    "- Held down, it reaches each limit in turn and nothing crashes."
  ].join("\n"),
  hints: [
    "The parameters go on plain unconditional rungs: a horizontal wire into MOV K1200 D40, another into MOV K1500 D41, another into MOV K1200 D20. They are just numbers the drive reads, so they want to be there before anything else happens.",
    "The jog rungs are ordinary motor rungs: X0 in series with an NC contact on X11 drives Y0, and X1 in series with an NC contact on X10 drives Y1.",
    "If the drive trips the moment you start, check that both D40 and D41 really got written. A drive with a zero ramp parameter has nothing to ramp along."
  ],
  devices: [
    { address: "X0", label: "Jog Forward", io: "input", widget: "momentary" },
    { address: "X1", label: "Jog Reverse", io: "input", widget: "momentary" },
    { address: "X10", label: "At Home", io: "input", widget: "sensor" },
    { address: "X11", label: "At End", io: "input", widget: "sensor" },
    {
      address: "D0",
      label: "Position",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: POSITION_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Speed",
      io: "input",
      widget: "gauge",
      signal: "analog",
      range: SPEED_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D20",
      label: "Speed Reference",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: REFERENCE_RANGE,
      color: "#34d399"
    },
    {
      address: "D40",
      label: "Accel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    {
      address: "D41",
      label: "Decel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    { address: "Y0", label: "Run Forward", io: "output", widget: "motor", color: "#34d399" },
    { address: "Y1", label: "Run Reverse", io: "output", widget: "motor", color: "#f97316" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "compare", "mov", "hwire", "coil-out"],
  maxRungs: 8,
  processId: "axis",
  scenarios: [
    {
      name: "A short jog moves the carriage and it stays put",
      steps: [
        {
          label: "Hold Jog Forward for four seconds",
          setInputs: { X0: true },
          holdMs: 4e3,
          expect: { Y0: true, Y1: false },
          expectMachine: { jam: false }
        },
        {
          label: "Release it; the carriage ramps down and stops short of the far end",
          setInputs: { X0: false },
          holdMs: 3e3,
          expect: { Y0: false, Y1: false },
          expectAnalog: { D0: { min: 800, max: 1400 }, D1: { min: 0, max: 0 } },
          expectMachine: { jam: false }
        }
      ]
    },
    {
      name: "It reaches both limits without hitting anything",
      steps: [
        {
          label: "Jog forward until the end limit makes",
          setInputs: { X0: true },
          holdMs: 4e4,
          until: { bits: { X11: true } },
          expectMachine: { jam: false }
        },
        {
          label: "Release, and the carriage is parked at the end",
          setInputs: { X0: false },
          holdMs: 2e3,
          expect: { X11: true, Y0: false },
          expectMachine: { jam: false }
        },
        {
          label: "Jog reverse all the way back to the home limit",
          setInputs: { X1: true },
          holdMs: 45e3,
          until: { bits: { X10: true } },
          expectMachine: { jam: false }
        },
        {
          label: "Release, and it is parked at home",
          setInputs: { X1: false },
          holdMs: 2e3,
          expect: { X10: true, Y1: false },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/38-axis-profile.ts
var axisProfile = {
  kind: "ladder",
  slug: "axis-profile",
  title: "Traverse: Rapid and Approach",
  difficulty: "medium",
  order: 38,
  category: "motion",
  summary: "Position a carriage with a speed reference by slowing down before the target, not at it.",
  briefing: [
    "The carriage now has to stop somewhere, not just run. There are two work stations",
    "on the rail: a pick station near the home end and a drop station near the far end.",
    "A selector says which one the carriage should be at, and the carriage is expected",
    "to be sitting inside that station window whenever it is not travelling.",
    "",
    "The drive still only takes a speed. Dropping the run coil on arrival does not",
    "arrive, it starts a ramp that carries you well past the mark. So the program has",
    "to see the target coming and change speed before it gets there.",
    "",
    "## Equipment",
    "- D0 POSITION: the transmitter. The pick station is at 400 counts, the drop station",
    "  at 3400, and a station window is 60 counts either side.",
    "- D20 SPEED REFERENCE, D40 ACCEL, D41 DECEL: as before. The drive still trips above",
    "  2000 on accel and 2500 on decel.",
    "- X0 SEND TO DROP: maintained selector. On means the drop station is the target,",
    "  off means the pick station is.",
    "- X12 AT PICK and X13 AT DROP: station proximity sensors, true inside the window.",
    "- X10 AT HOME and X11 AT END: the overtravel limits. They are not stations.",
    "- D30 TARGET and D31 DISTANCE TO GO: your working registers.",
    "",
    "## Sequence of operation",
    "1. Load K2000 into D40 and K2500 into D41.",
    "2. Put the selected target into D30: K3400 with the selector on, K400 with it off.",
    "3. Work out how far there is to go: target minus position, into D31. It is signed,",
    "   and the sign is the direction to travel in.",
    "4. Run forward while D31 is more than 40, reverse while it is less than minus 40.",
    "5. Use the full speed reference while there is a long way to go, and a slow",
    "   approach reference once the target is close.",
    "",
    "## Field notes",
    "- Stopping distance is the thing to work out, not the thing to guess. At full",
    "  reference this drive runs 500 counts a second, and 2500 counts a second of",
    "  deceleration takes it back to a crawl in well under two seconds. Give it about",
    "  400 counts of warning and the approach does the rest.",
    "- The last stretch wants a reference of about K400. Slow enough that the final",
    "  ramp is only a few counts, fast enough that the approach is not the whole cycle.",
    '- A distance to go is signed, so "close to the target" is two comparisons, not one.',
    "  Compare it against your slow-down distance and against the negative of it.",
    "",
    "## Acceptance",
    "- Selecting each station parks the carriage inside that station window and it",
    "  stays there.",
    "- Neither run coil is left on once the carriage has arrived.",
    "- Getting there promptly scores better than crawling the whole way."
  ].join("\n"),
  hints: [
    "Two MOV rungs give you the target: X0 into MOV K3400 D30, and an NC contact on X0 into MOV K400 D30. Only one of them conducts at a time, so they never fight.",
    "The distance to go is one SUB: D30 minus D0 into D31, on a plain wire so it runs every scan.",
    "Direction is two compare contacts straight onto the run coils: D31 > K40 drives Y0 and D31 < K-40 drives Y1. The 40 is the deadband that stops the carriage hunting once it has arrived.",
    'For the speed reference, put the two "far away" compares (D31 > K400 and D31 < K-400) on parallel rows into MOV K4000 D20, and the two "close" compares (D31 <= K400 and D31 >= K-400) in series into MOV K400 D20.'
  ],
  devices: [
    { address: "X0", label: "Send To Drop", io: "input", widget: "selector" },
    { address: "X10", label: "At Home", io: "input", widget: "sensor" },
    { address: "X11", label: "At End", io: "input", widget: "sensor" },
    { address: "X12", label: "At Pick Station", io: "input", widget: "sensor" },
    { address: "X13", label: "At Drop Station", io: "input", widget: "sensor" },
    {
      address: "D0",
      label: "Position",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: POSITION_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Speed",
      io: "input",
      widget: "gauge",
      signal: "analog",
      range: SPEED_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D20",
      label: "Speed Reference",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: REFERENCE_RANGE,
      color: "#34d399"
    },
    {
      address: "D40",
      label: "Accel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    {
      address: "D41",
      label: "Decel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    { address: "Y0", label: "Run Forward", io: "output", widget: "motor", color: "#34d399" },
    { address: "Y1", label: "Run Reverse", io: "output", widget: "motor", color: "#f97316" }
  ],
  registers: [
    { address: "D30", label: "Target position", note: "raw counts; K400 or K3400" },
    { address: "D31", label: "Distance to go", note: "target minus position, signed" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out"
  ],
  maxRungs: 12,
  processId: "axis",
  scenarios: [
    {
      name: "Out to the drop station and back",
      steps: [
        {
          label: "Select the drop station",
          setInputs: { X0: true },
          holdMs: 3e4,
          until: { bits: { X13: true } },
          expectMachine: { jam: false }
        },
        {
          label: "It settles inside the window and shuts the drive off",
          holdMs: 3e3,
          expect: { X13: true, Y0: false, Y1: false },
          expectAnalog: { D0: { min: 3340, max: 3460 }, D1: { min: 0, max: 0 } },
          expectMachine: { jam: false }
        },
        {
          label: "Select the pick station again",
          setInputs: { X0: false },
          holdMs: 3e4,
          until: { bits: { X12: true } },
          expectMachine: { jam: false }
        },
        {
          label: "It settles inside that window too",
          holdMs: 3e3,
          expect: { X12: true, Y0: false, Y1: false },
          expectAnalog: { D0: { min: 340, max: 460 }, D1: { min: 0, max: 0 } },
          expectMachine: { jam: false }
        }
      ],
      // Measured against the reference profile (400 counts of warning, K400 on
      // approach). Creeping the whole way still arrives, and still scores less.
      parMs: 21500
    },
    {
      name: "It holds the station it is told to hold",
      steps: [
        {
          label: "Sit at the pick station with nothing asked of it",
          holdMs: 6e3,
          expect: { X12: true, Y0: false, Y1: false },
          expectMachine: { jam: false }
        },
        {
          label: "Send it to the drop station",
          setInputs: { X0: true },
          holdMs: 3e4,
          until: { bits: { X13: true } },
          expectMachine: { jam: false }
        },
        {
          label: "And it stays there, without drifting or hunting",
          holdMs: 8e3,
          expect: { X13: true, Y0: false, Y1: false },
          expectAnalog: { D0: { min: 3340, max: 3460 } },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/39-axis-loaded.ts
var axisLoaded = {
  kind: "ladder",
  slug: "axis-loaded",
  title: "Traverse: Loaded and Empty",
  difficulty: "hard",
  order: 39,
  category: "motion",
  summary: "One machine, two ramp tables: swap the drive parameters in flight as the load comes and goes.",
  briefing: [
    "The carriage has forks on it now, and it shuttles pallets from the pick station to",
    "the drop station. That changes the machine twice per cycle, because a loaded",
    "carriage and an empty one are not the same machine at all.",
    "",
    "The motor can only pull so hard, and the forks can only hold so hard. Both limits",
    "fall by half with a pallet on board. So the ramp parameters cannot be set once at",
    "power-up: they are part of the cycle, and they have to change when the load does.",
    "",
    "## Equipment",
    "- D0 POSITION, D20 SPEED REFERENCE, D40 ACCEL, D41 DECEL, Y0 and Y1: as before.",
    "- Y4 FORKS: closes while energised. The forks pick a pallet up when they finish",
    "  closing at the pick station and set it down when they finish opening at the drop",
    "  station. Both only work with the carriage stopped.",
    "- X14 LOAD ON FORKS: true while a pallet is actually on board. This is the signal",
    "  the whole exercise turns on.",
    "- X12 AT PICK, X13 AT DROP, X10 AT HOME, X11 AT END, D1 SPEED: as before.",
    "",
    "## Drive parameter tables",
    "- Empty: accel K2000, decel K2500. About 400 counts of stopping distance.",
    "- Loaded: accel K1000, decel K1200. About 1000 counts of stopping distance.",
    "",
    "## Sequence of operation",
    "1. Select the ramp table from X14, every scan, both parameters and the slow-down",
    "   distance you compare against.",
    "2. With no load, the target is the pick station. With a load, it is the drop",
    "   station. The carriage therefore shuttles on its own once the forks work.",
    "3. At the pick station, stopped and empty, close the forks and pick the pallet up.",
    "4. At the drop station, stopped and loaded, open the forks and set it down.",
    "5. Repeat. The scenarios run two full pallets.",
    "",
    "## Interlocks and safety",
    "- Accelerating a loaded carriage on the empty table trips the drive on overcurrent",
    "  before it has gone anywhere.",
    "- Braking a loaded carriage on the empty table slides the pallet off the forks.",
    "- Operating the forks while the carriage is still moving wrecks them. Wait for the",
    "  speed to actually be zero, not for the run coil to drop.",
    "- Setting a pallet down anywhere except the drop station drops it on the floor.",
    "- Past the drop station is rack structure, not more rail. An empty carriage can run",
    "  the whole length; a loaded one that overshoots hits the rack face.",
    "",
    "## Field notes",
    "- Half the ramp rate is twice the stopping distance, and the distance is what you",
    "  actually compare against. Swapping the two parameters and forgetting the third",
    "  number is the classic version of this mistake: the drive survives, and the pallet",
    "  sails straight through the station window.",
    "- You need a latch to remember that a pallet has been released, or the forks will",
    "  close again on the way home and the cycle will never restart properly.",
    "",
    "## Acceptance",
    "- Two pallets moved, nothing tripped, nothing dropped.",
    "- A tidy cycle scores better than a timid one."
  ].join("\n"),
  hints: [
    "Six MOV rungs make the two tables: X14 into MOV K1000 D40, MOV K1200 D41 and MOV K1000 D32, then an NC contact on X14 into MOV K2000 D40, MOV K2500 D41 and MOV K400 D32. D32 is your slow-down distance.",
    "The target comes from the same bit: X14 into MOV K3400 D30, NC X14 into MOV K400 D30. Distance to go is SUB D30 D0 into D31, exactly as before.",
    "Comparing against a negative distance needs the negative to exist: SUB K0 D32 into D33 gives it to you, and then D31 < D33 is the reverse-side test.",
    "For the forks, latch M0 when you are at the drop station, stopped and still loaded, and reset it when you are back at the pick station, stopped and empty. Drive Y4 from an NC contact on M0 and the fork sequence takes care of itself."
  ],
  devices: [
    { address: "X10", label: "At Home", io: "input", widget: "sensor" },
    { address: "X11", label: "At End", io: "input", widget: "sensor" },
    { address: "X12", label: "At Pick Station", io: "input", widget: "sensor" },
    { address: "X13", label: "At Drop Station", io: "input", widget: "sensor" },
    { address: "X14", label: "Load On Forks", io: "input", widget: "sensor" },
    {
      address: "D0",
      label: "Position",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: POSITION_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Speed",
      io: "input",
      widget: "gauge",
      signal: "analog",
      range: SPEED_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D20",
      label: "Speed Reference",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: REFERENCE_RANGE,
      color: "#34d399"
    },
    {
      address: "D40",
      label: "Accel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    {
      address: "D41",
      label: "Decel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    { address: "Y0", label: "Run Forward", io: "output", widget: "motor", color: "#34d399" },
    { address: "Y1", label: "Run Reverse", io: "output", widget: "motor", color: "#f97316" },
    { address: "Y4", label: "Forks", io: "output", widget: "motor", color: "#e879f9" }
  ],
  registers: [
    { address: "M0", label: "Pallet released", note: "set at the drop, cleared back at the pick" },
    { address: "D30", label: "Target position", note: "raw counts; K400 or K3400" },
    { address: "D31", label: "Distance to go", note: "target minus position, signed" },
    { address: "D32", label: "Slow-down distance", note: "K400 empty, K1000 loaded" },
    { address: "D33", label: "Slow-down distance, negated", note: "for the reverse-side compare" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 20,
  processId: "axis",
  scenarios: [
    {
      name: "One pallet, picked up and put away",
      steps: [
        {
          label: "The forks close on the waiting pallet",
          holdMs: 4e3,
          until: { bits: { X14: true } },
          expectMachine: { jam: false }
        },
        {
          label: "It carries the pallet out to the drop station",
          holdMs: 4e4,
          until: { bits: { X13: true } },
          expectMachine: { jam: false, loaded: true }
        },
        {
          label: "And sets it down there",
          holdMs: 12e3,
          until: { machine: { placed: 1 } },
          expectAnalog: { D0: { min: 3340, max: 3460 } },
          expectMachine: { jam: false, loaded: false }
        }
      ]
    },
    {
      name: "Two pallets back to back",
      steps: [
        {
          label: "Run two full cycles",
          holdMs: 14e4,
          until: { machine: { placed: 2 } },
          expectMachine: { jam: false }
        },
        {
          label: "The carriage goes back for the next one and waits there loaded",
          holdMs: 4e4,
          until: { bits: { X14: true } },
          expectMachine: { jam: false }
        }
      ],
      // Measured against the reference cycle on the published tables. A program
      // that uses the loaded table for everything still works, and still pays.
      parMs: 43e3
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/40-axis-crane.ts
var HOIST_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 3e3,
  units: "mm down",
  decimals: 0
};
var SWAY_RANGE = {
  countMin: 0,
  countMax: 1e3,
  min: 0,
  max: 500,
  units: "mm",
  decimals: 0
};
var axisCrane = {
  kind: "ladder",
  slug: "axis-crane",
  title: "Stacker Crane: Put-Away",
  difficulty: "hard",
  order: 40,
  category: "motion",
  summary: "Two axes, two ramp tables and a load on a rope that keeps swinging after the trolley stops.",
  briefing: [
    "The same carriage, now working as a stacker crane: the forks hang from a hoist",
    "rope instead of sitting on the frame. Everything you already know still applies,",
    "and one new thing does not.",
    "",
    "A load on a rope is a pendulum. When the trolley changes speed the load swings,",
    "and it keeps swinging for several seconds after the trolley has stopped dead. Put",
    "the hook down into a rack while that is happening and the pallet catches the",
    "upright. The drive cannot see this. The sway meter can.",
    "",
    "## Equipment",
    "- D0 POSITION, D1 SPEED, D20 SPEED REFERENCE, D40 ACCEL, D41 DECEL: as before.",
    "- D2 HOOK POSITION: 0 is fully raised, 4000 fully lowered.",
    "- D21 HOIST SPEED REFERENCE: how fast the rope pays out. Load K4000 and leave it.",
    "- D3 SWAY: how far the load is swinging either side of straight down. It is an",
    "  amplitude, not an angle, so it falls steadily instead of passing through zero",
    "  four times a second the way the load itself does.",
    "- X15 HOOK UP, X16 HOOK DOWN: the hoist end limits.",
    "- X17 SWAY OK: true once the swing has died down enough to lower into a rack.",
    "- X12 AT PICK, X13 AT DROP, X14 LOAD ON FORKS, X0 AUTO.",
    "- Y2 HOIST UP, Y3 HOIST DOWN, Y4 FORKS, Y0 and Y1 as before.",
    "",
    "## Sequence of operation",
    "1. At a station, stopped, with the swing settled, lower the hook to X16.",
    "2. At the bottom, close the forks at the pick station or open them at the drop",
    "   station. That is the transfer.",
    "3. Raise the hook back to X15.",
    "4. Traverse to the other station, on the ramp table that matches the load.",
    "5. Wait for the swing to settle, and start again.",
    "",
    "## Interlocks and safety",
    "- Lowering the hook while the load is swinging catches the rack and wrecks the",
    "  pallet. X17 is the permission for that move.",
    "- The forks only transfer with the hook fully down and the trolley stopped.",
    "  Opening them with the hook up drops the pallet from height.",
    "- The loaded and empty ramp tables are the same as the last work order: K1000 and",
    "  K1200 loaded, K2000 and K2500 empty.",
    "- The trolley must not traverse with the hook down.",
    "- Overshooting the drop station with a pallet on board hits the rack face, exactly",
    "  as it did on the traverse.",
    "",
    "## Field notes",
    "- How much swing a move leaves behind depends on how long the ramp took, not just",
    "  how steep it was. A ramp that runs for about as long as the load takes to swing",
    "  once cancels most of its own excitation. The published tables are a ceiling, not",
    "  a recipe, and there is a gentler pair inside them that arrives later and settles",
    "  sooner. The cycle time knows the difference.",
    "",
    "## Acceptance",
    "- One pallet lifted from the pick station and put away at the drop station, with",
    "  the crane back where it started ready for the next one.",
    "- Nothing tripped, nothing dropped, nothing caught."
  ].join("\n"),
  hints: [
    "One latch runs the whole thing. Set M1 when the trolley is at a station, stopped, with X17 made and a transfer due there (empty at the pick, loaded at the drop). Reset it when the transfer has happened (loaded at the pick, empty at the drop).",
    'With M1 as "a transfer is pending", the hoist writes itself: M1 and NC X16 lowers, NC M1 and NC X15 raises. The trolley only moves on X15 with NC M1, which keeps it from traversing with the hook down.',
    "The forks want their own latch: set M2 at the bottom at the pick station, reset it at the bottom at the drop station, and drive Y4 straight from M2.",
    "If the crane jams the first time it reaches the rack, it lowered before the swing had gone. X17 belongs in the rung that starts the transfer, not somewhere after the hook is already moving."
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    { address: "X12", label: "At Pick Station", io: "input", widget: "sensor" },
    { address: "X13", label: "At Drop Station", io: "input", widget: "sensor" },
    { address: "X14", label: "Load On Forks", io: "input", widget: "sensor" },
    { address: "X15", label: "Hook Up", io: "input", widget: "sensor" },
    { address: "X16", label: "Hook Down", io: "input", widget: "sensor" },
    { address: "X17", label: "Sway OK", io: "input", widget: "sensor" },
    {
      address: "D0",
      label: "Position",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: POSITION_RANGE,
      color: "#38bdf8"
    },
    {
      address: "D1",
      label: "Speed",
      io: "input",
      widget: "gauge",
      signal: "analog",
      range: SPEED_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D2",
      label: "Hook Position",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: HOIST_RANGE,
      color: "#94a3b8"
    },
    {
      address: "D3",
      label: "Sway",
      io: "input",
      widget: "trend",
      signal: "analog",
      range: SWAY_RANGE,
      color: "#f472b6"
    },
    {
      address: "D20",
      label: "Speed Reference",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: REFERENCE_RANGE,
      color: "#34d399"
    },
    {
      address: "D21",
      label: "Hoist Reference",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: REFERENCE_RANGE,
      color: "#34d399"
    },
    {
      address: "D40",
      label: "Accel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    {
      address: "D41",
      label: "Decel Rate",
      io: "output",
      widget: "bar",
      signal: "analog",
      range: RAMP_RANGE,
      color: "#a78bfa"
    },
    { address: "Y0", label: "Run Forward", io: "output", widget: "motor", color: "#34d399" },
    { address: "Y1", label: "Run Reverse", io: "output", widget: "motor", color: "#f97316" },
    { address: "Y2", label: "Hoist Up", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y3", label: "Hoist Down", io: "output", widget: "motor", color: "#38bdf8" },
    { address: "Y4", label: "Forks", io: "output", widget: "motor", color: "#e879f9" }
  ],
  registers: [
    { address: "M1", label: "Transfer pending", note: "the hook should be down" },
    { address: "M2", label: "Forks closed", note: "drives Y4 directly" },
    { address: "D30", label: "Target position", note: "raw counts; K400 or K3400" },
    { address: "D31", label: "Distance to go", note: "target minus position, signed" },
    { address: "D32", label: "Slow-down distance", note: "K400 empty, K1000 loaded" },
    { address: "D33", label: "Slow-down distance, negated", note: "for the reverse-side compare" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 26,
  processId: "axis",
  scenarios: [
    {
      name: "One pallet put away",
      steps: [
        {
          label: "Switch to auto; the hook comes down and the forks take the pallet",
          setInputs: { X0: true },
          holdMs: 2e4,
          until: { bits: { X14: true } },
          expectMachine: { jam: false }
        },
        {
          label: "The hook lifts clear before the trolley moves",
          holdMs: 2e4,
          until: { bits: { X15: true } },
          expect: { X14: true },
          expectMachine: { jam: false }
        },
        {
          label: "It traverses to the rack and waits out the swing",
          holdMs: 6e4,
          until: { bits: { X13: true, X17: true } },
          expectAnalog: { D0: { min: 3340, max: 3460 } },
          expectMachine: { jam: false }
        },
        {
          label: "Only then does it lower and set the pallet down",
          holdMs: 3e4,
          until: { machine: { placed: 1 } },
          expectMachine: { jam: false, loaded: false }
        },
        {
          label: "And it returns to the pick station for the next one",
          holdMs: 6e4,
          until: { bits: { X12: true, X15: true } },
          expectMachine: { jam: false }
        }
      ],
      // Measured against the reference cycle on the published tables. The
      // gentler pair the briefing hints at settles sooner and beats this.
      parMs: 41e3
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/41-asrs-drive.ts
var BAY_RANGE = {
  countMin: 0,
  countMax: 5,
  min: 0,
  max: 5,
  units: "bay",
  decimals: 0
};
var LEVEL_RANGE2 = {
  countMin: 0,
  countMax: 2,
  min: 0,
  max: 2,
  units: "level",
  decimals: 0
};
var CODE_RANGE = {
  countMin: 0,
  countMax: 4,
  min: 0,
  max: 4,
  units: "code",
  decimals: 0
};
var AISLE_SENSORS = [
  { address: "X20", label: "At Position 0", io: "input", widget: "sensor" },
  { address: "X21", label: "At Bay 1", io: "input", widget: "sensor" },
  { address: "X22", label: "At Bay 2", io: "input", widget: "sensor" },
  { address: "X23", label: "At Bay 3", io: "input", widget: "sensor" },
  { address: "X24", label: "At Bay 4", io: "input", widget: "sensor" },
  { address: "X25", label: "At Position 5", io: "input", widget: "sensor" },
  { address: "X26", label: "At Level 1", io: "input", widget: "sensor" },
  { address: "X27", label: "At Level 2", io: "input", widget: "sensor" },
  { address: "X28", label: "Fork Home", io: "input", widget: "sensor" },
  { address: "X29", label: "Fork Out", io: "input", widget: "sensor" },
  { address: "X3", label: "Load On Forks", io: "input", widget: "sensor" }
];
var AISLE_READOUTS = [
  {
    address: "D0",
    label: "Position",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: BAY_RANGE,
    color: "#38bdf8"
  },
  {
    address: "D1",
    label: "Level",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: LEVEL_RANGE2,
    color: "#38bdf8"
  }
];
var CRANE_COILS = [
  { address: "Y0", label: "Travel Forward", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y1", label: "Travel Reverse", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y2", label: "Lift Up", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y3", label: "Lift Down", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y4", label: "Fork Out", io: "output", widget: "motor", color: "#e879f9" }
];
var CRANE_AXIS_DEVICES = [
  ...AISLE_SENSORS,
  ...AISLE_READOUTS,
  ...CRANE_COILS
];
var CRANE_DEVICES = [
  ...AISLE_SENSORS,
  { address: "X13", label: "Slot Occupied", io: "input", widget: "sensor" },
  ...AISLE_READOUTS,
  {
    address: "D13",
    label: "Code On Forks",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: CODE_RANGE,
    color: "#e879f9"
  },
  ...CRANE_COILS
];
var WMS_REGISTERS = [
  { address: "D101", label: "Bay 1 level 1", note: "material code stored there, 0 = empty" },
  { address: "D102", label: "Bay 2 level 1", note: "material code stored there, 0 = empty" },
  { address: "D103", label: "Bay 3 level 1", note: "material code stored there, 0 = empty" },
  { address: "D104", label: "Bay 4 level 1", note: "material code stored there, 0 = empty" },
  { address: "D201", label: "Bay 1 level 2", note: "material code stored there, 0 = empty" },
  { address: "D202", label: "Bay 2 level 2", note: "material code stored there, 0 = empty" },
  { address: "D203", label: "Bay 3 level 2", note: "material code stored there, 0 = empty" },
  { address: "D204", label: "Bay 4 level 2", note: "material code stored there, 0 = empty" }
];
var TARGET_REGISTERS = [
  { address: "D52", label: "Target position", note: "where the crane is driving to, 0 to 5" },
  { address: "D53", label: "Target level", note: "K=1 pick face, K=2 reserve" }
];
var no = (device) => ({ type: "contact-no", device });
var nc = (device) => ({ type: "contact-nc", device });
var out = (device) => ({ type: "coil-out", device });
var mov = (source, device) => ({
  type: "mov",
  device,
  operands: [source]
});
var cmp = (op, a, b) => ({
  type: "compare",
  device: "",
  op,
  operands: [a, b]
});
function rung(id, rows) {
  const cols = Math.max(...rows.map((r) => r.length));
  return {
    id,
    rows: rows.length,
    cols,
    cells: rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? null)),
    vlinks: []
  };
}
var ASRS_DRIVE_DEMO = {
  rungs: [
    // Where the crane is going, chosen by the panel selector.
    rung("demo-target", [
      [nc("X0"), mov("K0", "D52"), mov("K2", "D53")],
      [no("X0"), mov("K4", "D52"), mov("K1", "D53")]
    ]),
    // Drive whichever axis disagrees with its target, but only with the fork home.
    rung("demo-move", [
      [cmp("<", "D0", "D52"), no("X28"), out("Y0")],
      [cmp(">", "D0", "D52"), no("X28"), out("Y1")],
      [cmp("<", "D1", "D53"), no("X28"), out("Y2")],
      [cmp(">", "D1", "D53"), no("X28"), out("Y3")]
    ]),
    // Arrived: both axes on their target at the same time.
    rung("demo-at", [[cmp("=", "D0", "D52"), cmp("=", "D1", "D53"), out("M0")]]),
    rung("demo-lamp", [[no("M0"), out("Y6")]]),
    // The fork obeys the button, and only while the crane is standing still at a slot.
    rung("demo-fork", [[no("X1"), no("M0"), out("Y4")]])
  ]
};
var asrsDrive = {
  kind: "ladder",
  slug: "asrs-drive",
  title: "Aisle Crane: Commissioning",
  difficulty: "tutorial",
  order: 41,
  category: "warehouse",
  summary: "Meet the stacker crane: drive it to a station by number, and know when it has arrived.",
  briefing: [
    "Aisle 1 of the automated warehouse. One stacker crane runs the length of it, a rack",
    "of four bays stands alongside, and each bay has two levels. Later in this category",
    "two production lines and a goods-in conveyor will all want that one crane at the",
    "same time, and deciding who gets it is what the whole category is about.",
    "",
    "None of that today. Before a crane is handed to the warehouse management system it",
    "is commissioned from a test panel, and the fitter decides where it goes. What you",
    "build is the piece underneath all of it: the block of rungs that takes a station",
    "written as two numbers, drives both axes to it, and knows when the crane is there.",
    "",
    "## Equipment",
    "- The aisle is six positions long, numbered 0 to 5. Bays 1 to 4 are the rack.",
    "  Position 0 is the aisle head and position 5 is the far end.",
    "- Level 1 is the pick face and level 2 is the reserve above it. At the aisle head,",
    "  level 2 is the GOODS IN conveyor.",
    "- X20 to X25 AT POSITION 0 to 5: one sensor per position along the rail.",
    "- X26 AT LEVEL 1 and X27 AT LEVEL 2: the two mast sensors.",
    "- D0 POSITION and D1 LEVEL: the same sensors written as a number, so you can do",
    "  arithmetic on them. Each holds the last sensor the crane actually passed, so it",
    "  reads where you are, never where you are nearly.",
    "- X28 FORK HOME and X29 FORK OUT: both ends of the fork stroke.",
    "- X3 LOAD ON FORKS: a pallet is on the forks right now.",
    "- X12 GOODS IN READY: a pallet is waiting on the inbound conveyor.",
    "- Y0 TRAVEL FORWARD, Y1 TRAVEL REVERSE, Y2 LIFT UP, Y3 LIFT DOWN, Y4 FORK OUT.",
    "- Y6 AT STATION: the lamp on the test panel.",
    "",
    "## The test panel",
    "- X0 STATION SELECT: off calls up GOODS IN, at position 0 level 2. On calls up the",
    "  one empty slot in the rack, bay 4 level 1.",
    "- X1 FORK OUT: held, the fork runs out. Released, it comes back.",
    "- Both of them are the fitter's, not the program's. Your job is to make the machine",
    "  obey them and to refuse the two things that would wreck it.",
    "",
    "## Sequence of operation",
    "1. Say where the crane should be, in two working registers: D52 for the position and",
    "   D53 for the level.",
    "   a. With STATION SELECT off, K0 into D52 and K2 into D53.",
    "   b. With it on, K4 into D52 and K1 into D53.",
    "2. Drive whichever axis disagrees with its target.",
    "   a. D0 less than D52 drives TRAVEL FORWARD, greater than drives TRAVEL REVERSE.",
    "   b. D1 less than D53 drives LIFT UP, greater than drives LIFT DOWN.",
    "3. Set M0 when the crane has arrived: D0 equal to D52 and D1 equal to D53, both at",
    "   the same time. Light AT STATION from it.",
    "4. Run the fork out while FORK OUT is held and M0 says the crane is standing at its",
    "   station.",
    "",
    "## Interlocks and safety",
    "- Never travel or lift with the fork anywhere but home. The fork is inside a rack",
    "  upright and the mast will fold. An NO contact on X28 in series with all four drive",
    "  coils is the whole interlock.",
    "- Never run the fork out unless the crane is lined up on both axes. Half way between",
    "  two bays there is nothing in front of the fork but steel. That is what M0 is for,",
    "  and it is why the fork button goes through it rather than straight to the coil.",
    "- The end stops are mechanical. Driving into one simply holds the crane.",
    "",
    "## Field notes",
    "- Both axes run at once, the way a real crane's do, so a move to another bay and",
    "  another level costs whichever of the two takes longer rather than both added up.",
    "  Four parallel rows in one rung, not four steps in a sequence.",
    "- D0 and D1 latch on the sensors rather than rounding to the nearest one. That is",
    '  what makes an equal comparison mean "arrived" instead of "more than half way',
    '  there", and it is why two comparisons can address the entire aisle.',
    "- MOV only writes while its rung conducts, so two rungs moving different numbers",
    "  into D52 is how you select a value, not a double-coil mistake.",
    "- A fork stroke moves the pallet when the stroke completes, not when it starts. Out",
    "  and back is one transfer: a pallet comes with you from a slot if the forks were",
    "  empty, and is left behind in it if they were not.",
    "- Reaching into an empty slot is not dangerous. It is a wasted trip, and on this",
    "  machine trips are the only thing you have to spend.",
    "",
    "## Acceptance",
    "- AT STATION lights when the crane is standing on the selected station, and goes out",
    "  as soon as it is sent to the other one.",
    "- Driven from the panel, the crane collects the waiting pallet from goods in and",
    "  leaves it in bay 4 level 1.",
    "- The fork stays home while the crane is moving, and the crane stays put while the",
    "  fork is out."
  ].join("\n"),
  hints: [
    "Rung one is the target, in two rows: an NC contact on X0 into MOV K0 D52 and MOV K2 D53, and an NO contact on X0 into MOV K4 D52 and MOV K1 D53. The rows do not need vertical links - each one carries its own contact, so only the row that matches the selector writes.",
    "Rung two is the move block, four rows deep and the same shape in each: a compare contact, an NO contact on X28, then the coil. D0 < D52 drives Y0, D0 > D52 drives Y1, D1 < D53 drives Y2, D1 > D53 drives Y3. Build this one carefully - every puzzle in this category starts by copying it.",
    "Arrival is a rung of its own: compare D0 equal to D52 in series with D1 equal to D53, into an OUT coil on M0. Then M0 into Y6 for the lamp, and X1 in series with M0 into Y4 for the fork.",
    "If the mast folds, the X28 contact is missing from one of the four drive rows. If the fork trips on a slot the readout says you are at, the fork coil is being driven from the button alone rather than from the button and M0."
  ],
  devices: [
    { address: "X0", label: "Station Select", io: "input", widget: "toggle" },
    { address: "X1", label: "Fork Out", io: "input", widget: "momentary" },
    { address: "X12", label: "Goods In Ready", io: "input", widget: "sensor" },
    ...CRANE_AXIS_DEVICES,
    { address: "Y6", label: "At Station", io: "output", widget: "lamp", color: "#34d399" }
  ],
  registers: [
    ...TARGET_REGISTERS,
    { address: "M0", label: "At station", note: "D0 matches D52 and D1 matches D53" }
  ],
  allowedInstructions: ["contact-no", "contact-nc", "compare", "mov", "hwire", "coil-out"],
  maxRungs: 8,
  processId: "warehouse",
  demo: {
    scenario: "One pallet away",
    caption: "Watch a commissioned crane run the whole job, panel and all.",
    program: ASRS_DRIVE_DEMO
  },
  scenarios: [
    {
      name: "The crane finds its station",
      steps: [
        {
          label: "The selector is on GOODS IN, so the crane lifts to the inbound conveyor",
          holdMs: 8e3,
          until: { bits: { X20: true, X27: true } },
          thenHoldMs: 200,
          expect: { Y6: true, Y2: false, Y3: false },
          expectMachine: { jam: false }
        },
        {
          label: "Select the rack slot: it travels down the aisle and drops to level 1",
          setInputs: { X0: true },
          holdMs: 12e3,
          until: { bits: { X24: true, X26: true } },
          thenHoldMs: 200,
          expect: { Y6: true, Y0: false, Y1: false, Y2: false, Y3: false },
          expectMachine: { jam: false }
        },
        {
          label: "And back again, which is the same two rungs run the other way",
          setInputs: { X0: false },
          holdMs: 12e3,
          until: { bits: { X20: true, X27: true } },
          thenHoldMs: 200,
          expect: { Y6: true },
          expectMachine: { jam: false }
        }
      ]
    },
    {
      name: "One pallet away",
      steps: [
        {
          label: "A pallet is waiting at goods in, so drive up to it",
          holdMs: 8e3,
          until: { bits: { X20: true, X27: true } },
          thenHoldMs: 200,
          expect: { Y6: true, X12: true },
          expectMachine: { jam: false }
        },
        {
          label: "Run the fork out and the pallet comes onto the forks",
          setInputs: { X1: true },
          holdMs: 6e3,
          until: { bits: { X3: true } },
          expect: { X29: true },
          expectMachine: { jam: false, carrying: true }
        },
        {
          label: "Let go and the fork comes home with the pallet on it",
          setInputs: { X1: false },
          holdMs: 6e3,
          until: { bits: { X28: true } },
          expect: { X3: true, Y4: false },
          expectMachine: { jam: false, carrying: true }
        },
        {
          label: "Select the rack slot and carry it down to bay 4",
          setInputs: { X0: true },
          holdMs: 12e3,
          until: { bits: { X24: true, X26: true } },
          thenHoldMs: 200,
          expect: { Y6: true },
          expectMachine: { jam: false, carrying: true }
        },
        {
          label: "Run the fork out again and the pallet is left in the slot",
          setInputs: { X1: true },
          holdMs: 6e3,
          until: { machine: { storedAway: 1 } },
          expectMachine: { jam: false, carrying: false, slot41: 1 }
        },
        {
          label: "Bring the fork home, empty, and the put-away is finished",
          setInputs: { X1: false },
          holdMs: 6e3,
          until: { bits: { X28: true } },
          expect: { X3: false, Y4: false },
          expectMachine: { jam: false, storedAway: 1 }
        }
      ]
    },
    {
      name: "The interlocks hold",
      steps: [
        {
          label: "The fork button is already held as the crane sets off, and the fork stays home",
          setInputs: { X0: true, X1: true },
          holdMs: 1e3,
          expect: { Y4: false, X28: true },
          expectMachine: { jam: false }
        },
        {
          label: "It runs out only once the crane is standing at the slot",
          holdMs: 1e4,
          until: { bits: { X29: true } },
          expect: { X24: true, X26: true },
          expectMachine: { jam: false }
        },
        {
          label: "Select the other station with the fork still out: nothing moves until it is home",
          setInputs: { X0: false },
          holdMs: 6e3,
          until: { bits: { X28: true } },
          expect: { X24: true },
          expectMachine: { jam: false }
        },
        {
          label: "And with the fork home the crane travels back to goods in",
          setInputs: { X1: false },
          holdMs: 12e3,
          until: { bits: { X20: true, X27: true } },
          thenHoldMs: 200,
          expect: { Y6: true },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/42-asrs-put-away.ts
var asrsPutAway = {
  kind: "ladder",
  slug: "asrs-put-away",
  title: "Aisle Crane: First Put-Away",
  difficulty: "easy",
  order: 42,
  category: "warehouse",
  summary: "Take the fitter off the panel: one relay per stop, and the crane puts a pallet away on its own.",
  briefing: [
    "The same crane, and now nobody is stood at the test panel. One pallet is waiting on",
    "the goods-in conveyor and it needs to be in the rack, and the program has to decide",
    "when to go, when to reach and when to move on.",
    "",
    "The machine you commissioned does not change. Keep the move block, keep the arrival",
    "relay, and add the thing that was missing: something that says which station is the",
    "target right now, and knows when that stop is finished.",
    "",
    "## Equipment",
    "- Everything from commissioning: X20 to X25 along the rail, X26 and X27 on the mast,",
    "  X28 and X29 at the ends of the fork stroke, D0 POSITION and D1 LEVEL, and the five",
    "  coils Y0 to Y4.",
    "- X13 SLOT OCCUPIED: the photo-eye on the carriage, looking into whichever slot the",
    "  crane is parked at. New on this job.",
    "- D13 CODE ON FORKS and D12 GOODS IN CODE: what material you are holding, and what",
    "  is waiting on the conveyor. Nothing on this job depends on them yet.",
    "- X12 GOODS IN READY and X3 LOAD ON FORKS.",
    "- D101 to D104 and D201 to D204: the WMS slot table, one register per slot, holding",
    "  the material code stored there or 0 for an empty slot. Nothing on this job has to",
    '  search it. It is simply where "bay 2 level 2 is empty" comes from, and the next',
    "  work order is about reading it properly.",
    "- X0 AUTO: the cycle-start switch, and the only thing an operator touches now.",
    "",
    "## Sequence of operation",
    "1. In auto, drive to the goods-in conveyor at position 0, level 2.",
    "2. Run the fork all the way out and all the way back in again. That is the whole",
    "   transfer: the pallet comes with you when the stroke completes.",
    "3. Drive to bay 2, level 2, which the WMS shows as empty.",
    "4. Run the fork out and back again to leave the pallet there.",
    "5. Return to position 0, level 1, and stop. Do not start again.",
    "",
    "## Interlocks and safety",
    "- The two rules from commissioning still hold and are still yours to enforce:",
    "  nothing travels or lifts unless X28 says the fork is home, and the fork never",
    "  leaves home unless the crane is standing on both of its target sensors.",
    "- The end stops are mechanical. Driving into one simply holds the crane.",
    "",
    "## Field notes",
    "- Three stops means three relays, latched one at a time: M1 go and collect, M2 go",
    "  and store, M3 go home. One rung then loads D52 and D53 from whichever relay is up,",
    "  and the move block you already have does the rest without being told which stop it",
    "  is serving.",
    "- Several rungs writing D52 is still the value-selection idiom rather than a double",
    "  coil, because a MOV only writes while its own row conducts.",
    "- The fork has to run out once per stop and not once per scan, so it needs a memory:",
    '  latch M11 when X29 makes, drive the fork from "at target and M11 not yet set", and',
    "  clear M11 whenever the crane is not at its target. That one relay turns a held",
    "  button into an automatic stroke.",
    "- Advancing the step chain in reverse rung order is worth the thought: a step that",
    "  has just been set must not also be completed further down the same scan, because",
    "  the target registers it depends on have not been reloaded yet.",
    "",
    "## Acceptance",
    "- The pallet from goods-in is in bay 2, level 2.",
    "- The crane is back at position 0, level 1, with its fork home.",
    "- Nothing folded and nothing was dropped."
  ].join("\n"),
  hints: [
    "Start from the commissioning program. The move block and the M0 arrival rung carry over unchanged; what replaces the panel is one rung that loads D52 and D53 from the live step relay, and a chain that moves the step on.",
    "The job is three steps, so latch three relays one at a time - M1 go and collect, M2 go and store, M3 go home - and let one rung load D52 and D53 from whichever step is active. Give the idle case a row of its own so the crane has a target before the cycle starts.",
    'For the fork, latch M11 when X29 makes and drive Y4 from "at target and not M11". The fork then goes out once, comes back on its own, and M11 tells the step chain the transfer is finished. Clear M11 whenever the crane is not at its target.',
    'Advance each step on "this step is live, the transfer is done, and the fork is home again", and write those rungs from the last step upwards. Set M4 at the end and put an NC contact on it in the start rung, or the cycle runs forever.'
  ],
  devices: [
    { address: "X0", label: "Auto", io: "input", widget: "toggle" },
    { address: "X12", label: "Goods In Ready", io: "input", widget: "sensor" },
    ...CRANE_DEVICES,
    {
      address: "D12",
      label: "Goods In Code",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fbbf24"
    }
  ],
  registers: [
    { address: "M1", label: "Step 1: collect", note: "at goods-in, position 0 level 2" },
    { address: "M2", label: "Step 2: store", note: "at bay 2 level 2" },
    { address: "M3", label: "Step 3: go home", note: "position 0 level 1" },
    { address: "M4", label: "Cycle finished", note: "stops the job restarting" },
    { address: "M0", label: "At target", note: "D0 matches D52 and D1 matches D53" },
    { address: "M11", label: "Transfer done", note: "the fork has been all the way out" },
    ...TARGET_REGISTERS,
    ...WMS_REGISTERS
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 20,
  processId: "warehouse",
  scenarios: [
    {
      name: "One pallet into the rack",
      steps: [
        {
          label: "Switch to auto; the crane collects the pallet from goods-in",
          setInputs: { X0: true },
          holdMs: 3e4,
          until: { bits: { X3: true } },
          expectMachine: { jam: false }
        },
        {
          label: "It carries it to bay 2 and leaves it in the reserve level",
          holdMs: 3e4,
          until: { machine: { storedAway: 1 } },
          expectMachine: { jam: false, slot22: 1 }
        },
        {
          label: "And returns to the aisle head with the fork home",
          holdMs: 3e4,
          until: { bits: { X20: true, X26: true, X28: true } },
          expectMachine: { jam: false, storedAway: 1, carrying: false }
        }
      ],
      parMs: 6600
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/43-asrs-retrieval.ts
var asrsRetrieval = {
  kind: "ladder",
  slug: "asrs-retrieval",
  title: "Order Picking",
  difficulty: "hard",
  order: 43,
  category: "warehouse",
  summary: "A line calls for a material. Find which slot holds it, fetch it, and keep the line fed.",
  briefing: [
    "Production line A runs off a conveyor at the aisle head, and that conveyor holds",
    "two pallets. The line eats one every so often, and when there is room for another",
    "it calls for one. What it calls for is a material code, not a slot: where that",
    "material lives is your problem, not the line's.",
    "",
    "The rack does not keep one material per bay. Pallets were put away wherever there",
    "was room, so a material is usually in more than one slot and never in the same one",
    "twice running. The WMS publishes the whole table, one register per slot, and it is",
    'the only honest answer to "where is it".',
    "",
    "## Equipment",
    "- X4 LINE A RUNNING and X10 CALL A. The call is the permission to start a cycle,",
    "  not merely a suggestion: the conveyor holds two pallets and a third will not fit.",
    "- D10 LINE A DEMAND: the material code line A will accept next. It changes as soon",
    "  as a delivery is taken, so read it, do not remember it.",
    "- D101 to D104 hold the material in bays 1 to 4 at level 1, and D201 to D204 the",
    "  same bays at level 2. A zero means the slot is empty.",
    "- Y5 NO STOCK: light it when the line is calling for something the rack has not got.",
    "- The crane, the sensors and the fork are as they were on the last job.",
    "",
    "## Sequence of operation",
    "1. Wait for CALL A.",
    "2. Search the WMS table for a slot holding the material in D10, and take the",
    "   nearest one. Distance from line A is simply the bay number.",
    "3. Drive there, fork out and back to collect the pallet.",
    "4. Drive to position 0, level 1, fork out and back to hand it over.",
    "5. Go again when the line next calls.",
    "",
    "## Interlocks and safety",
    "- The line only accepts the material it is calling for. Hand it anything else and",
    "  the pallet has to be scrapped off the conveyor.",
    "- Two pallets is the whole conveyor. Delivering a third pushes one on the floor.",
    "- Everything the crane could break on the last job it can still break on this one.",
    "",
    "## Field notes",
    "- Reaching into a slot the table says is empty is not dangerous. It is just eight",
    "  seconds you do not get back, and on this machine seconds are what the line eats.",
    "- Working up the bays in order and taking the first match is enough here, because",
    "  bay order and distance order are the same thing when you are stood at position 0.",
    "  Do not get attached to it.",
    "- Once the rack has nothing left of what the line wants, there is no cycle to run.",
    "  Say so on the lamp and stand still.",
    "",
    "## Acceptance",
    "- Four deliveries, each the material that was asked for, none of them late enough",
    "  to stop the line.",
    "- Run long enough and the rack empties. When it does, the lamp comes on and the",
    "  crane stays where it is."
  ].join("\n"),
  hints: [
    'Keep the search out of the cycle. While the crane is idle, clear a "found" relay and let eight rungs in bay order test their slot register against D10 - each one gated on the found relay being clear, so the first match wins and the rest stand down. Each match moves its own bay and level into D50 and D51 and sets the relay.',
    'Do not start on the call alone. Start on the call AND the found relay, so a cycle never begins for a material that is not in the rack. That same "calling but not found" pair is the no-stock lamp.',
    'The crane goes to two places per cycle, so latch a "carrying" relay off X3 and let one rung pick the target: not carrying means the slot in D50 and D51, carrying means position 0, level 1. Latch it rather than using X3 directly, or the moment the pallet is handed over the crane will set off back to the slot with the fork still out.',
    'End the cycle on "was carrying, fork has been out, fork is home again, and X3 has gone". Clear the found relay there too, so the next cycle searches the table as it is then, not as it was.'
  ],
  devices: [
    { address: "X4", label: "Line A Running", io: "input", widget: "toggle" },
    { address: "X10", label: "Call A", io: "input", widget: "sensor" },
    ...CRANE_DEVICES,
    {
      address: "D10",
      label: "Line A Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fbbf24"
    },
    { address: "Y5", label: "No Stock", io: "output", widget: "lamp", color: "#f87171" }
  ],
  registers: [
    { address: "M0", label: "At target", note: "D0 matches D52 and D1 matches D53" },
    { address: "M1", label: "Cycle running", note: "one retrieval, start to finish" },
    { address: "M2", label: "Slot found", note: "the search hit something" },
    { address: "M3", label: "Carrying", note: "latched off X3; picks the target" },
    { address: "M11", label: "Transfer done", note: "the fork has been all the way out" },
    { address: "D50", label: "Chosen bay", note: "what the search picked" },
    { address: "D51", label: "Chosen level", note: "what the search picked" },
    ...TARGET_REGISTERS,
    ...WMS_REGISTERS
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 30,
  processId: "warehouse",
  scenarios: [
    {
      name: "Four orders from line A",
      steps: [
        {
          label: "Start the line; the first pallet it asks for is brass, in bay 1",
          setInputs: { X4: true },
          holdMs: 4e4,
          until: { machine: { deliveredA: 1 } },
          expectMachine: { jam: false, starved: false }
        },
        {
          label: "It keeps up as the nearest slot moves down the aisle",
          holdMs: 12e4,
          until: { machine: { deliveredA: 4 } },
          expectMachine: { jam: false, starved: false }
        }
      ]
    },
    {
      name: "The rack runs dry",
      steps: [
        {
          label: "Let it run until every last pallet has been picked",
          setInputs: { X4: true },
          holdMs: 22e4,
          until: { machine: { deliveredA: 8 } },
          expectMachine: { jam: false, starved: false }
        },
        {
          label: "Now there is nothing left to fetch, so the lamp comes on",
          holdMs: 2e4,
          until: { bits: { Y5: true } },
          expect: { Y5: true },
          expectMachine: { jam: false, carrying: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/44-asrs-two-lines.ts
var asrsTwoLines = {
  kind: "ladder",
  slug: "asrs-two-lines",
  title: "Two Lines, One Crane",
  difficulty: "hard",
  order: 44,
  category: "warehouse",
  summary: "Line B opens at the far end of the aisle. Now the nearest slot depends on who asked.",
  briefing: [
    "Line B has been commissioned at the far end of the aisle, position 5. It calls for",
    "material exactly the way line A does, off its own conveyor, on its own clock, and",
    "it does not care that there is only one crane.",
    "",
    "Two things change, and the second one is the job.",
    "",
    "The first is that a cycle now belongs to a line. Which station the pallet goes to,",
    "and which demand register says what to fetch, are decided the moment you commit",
    "and must not change until the pallet has been handed over. A call can drop while",
    "you are still in the aisle, because the line got what it asked for from the pallet",
    "already on its conveyor.",
    "",
    "The second is that the nearest slot is no longer the lowest bay. Standing at line",
    "A, bay 1 is one move away and bay 4 is four. Standing at line B it is the other way",
    "round. The same material, asked for by the other line, is in a different slot.",
    "",
    "## Equipment",
    "- X5 LINE B RUNNING and X11 CALL B, matching line A's pair.",
    "- D11 LINE B DEMAND: what line B will accept next.",
    "- Line A hands over at position 0 level 1. Line B hands over at position 5 level 1.",
    "- Y5 NO STOCK: a calling line wants something the rack has not got.",
    "- Everything else is as it was.",
    "",
    "## Sequence of operation",
    "1. When a line calls, decide which line this cycle is for, and hold that decision.",
    "2. Work out how far each bay is from that line's station.",
    "3. Search the WMS table for the material that line wants, and take the slot with",
    "   the shortest distance.",
    "4. Fetch it and hand it over at that line's station.",
    "",
    "## Interlocks and safety",
    "- Each line only accepts the material it is calling for. They are not the same.",
    "- Neither conveyor holds more than two pallets.",
    "- A line whose conveyor runs empty stops, and a stopped line is a failed run. It is",
    "  not enough to serve both eventually.",
    "",
    "## Field notes",
    "- Distance from line A is the bay number. Distance from line B is 5 minus the bay",
    "  number. Four registers hold those distances and one rung can load whichever set",
    "  applies, which is cheaper than writing the search out twice.",
    "- With the distances to hand, the search stops depending on the order the rungs are",
    "  in: keep the best distance found so far in a register, start it above anything",
    "  reachable, and let each slot replace it only if it beats it.",
    "- There is enough crane to keep both lines fed, but not much to spare. Time spent",
    "  driving to a slot that was not the closest one is time the other line is waiting.",
    "",
    "## Acceptance",
    "- Four deliveries to each line, each the material that was asked for.",
    "- Neither line ever stops."
  ].join("\n"),
  hints: [
    "Decide the line while the crane is idle and latch it: one relay, reset when line A is calling and set when line B is calling and A is not. Everything downstream - which demand register, which distances, which station - reads that one relay.",
    "Load the distances from it in a single rung of two rows. Serving A moves K=1 to K=4 into D61 to D64; serving B moves K=4 down to K=1 into the same four registers. Copy the demand the same way, from D10 or D11 into one register the search reads.",
    'Clear a "best so far" register to something bigger than the aisle, say K=99, on the same rung that clears the found relay. Then each of the eight slot rungs is: this slot holds what we want, AND its bay distance is less than the best so far - move the bay, the level and that distance in, and set found.',
    "If a line stops, look at what the crane was doing when the other one was served twice in a row. Serving whoever is calling is fine; going somewhere further away than you had to is what costs the run."
  ],
  devices: [
    { address: "X4", label: "Line A Running", io: "input", widget: "toggle" },
    { address: "X5", label: "Line B Running", io: "input", widget: "toggle" },
    { address: "X10", label: "Call A", io: "input", widget: "sensor" },
    { address: "X11", label: "Call B", io: "input", widget: "sensor" },
    ...CRANE_DEVICES,
    {
      address: "D10",
      label: "Line A Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D11",
      label: "Line B Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fb923c"
    },
    { address: "Y5", label: "No Stock", io: "output", widget: "lamp", color: "#f87171" }
  ],
  registers: [
    { address: "M0", label: "At target", note: "D0 matches D52 and D1 matches D53" },
    { address: "M1", label: "Cycle running", note: "one retrieval, start to finish" },
    { address: "M2", label: "Slot found", note: "the search hit something" },
    { address: "M3", label: "Carrying", note: "latched off X3; picks the target" },
    { address: "M5", label: "Serving line B", note: "held for the whole cycle" },
    { address: "M11", label: "Transfer done", note: "the fork has been all the way out" },
    { address: "D50", label: "Chosen bay", note: "what the search picked" },
    { address: "D51", label: "Chosen level", note: "what the search picked" },
    ...TARGET_REGISTERS,
    { address: "D61", label: "Distance to bay 1", note: "from the station being served" },
    { address: "D62", label: "Distance to bay 2", note: "from the station being served" },
    { address: "D63", label: "Distance to bay 3", note: "from the station being served" },
    { address: "D64", label: "Distance to bay 4", note: "from the station being served" },
    { address: "D65", label: "Best distance so far", note: "start it at K=99" },
    { address: "D70", label: "Material wanted", note: "copied from D10 or D11" },
    ...WMS_REGISTERS
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 40,
  processId: "warehouse",
  scenarios: [
    {
      name: "Both lines, four pallets each",
      steps: [
        {
          label: "Both lines start; the crane serves whoever is calling",
          setInputs: { X4: true, X5: true },
          holdMs: 9e4,
          // Line B is the one a lazy arbiter leaves behind, so it is the one
          // the milestone waits on. That neither line ever stopped is the
          // `starved` latch's job, not a counter's.
          until: { machine: { deliveredB: 2 } },
          expectMachine: { jam: false, starved: false }
        },
        {
          label: "And keeps both fed while the stock it wants moves down the rack",
          holdMs: 16e4,
          until: { machine: { deliveredB: 4 } },
          expectMachine: { jam: false, starved: false }
        }
      ]
    },
    {
      // Eight slots against two lines and no goods in: the rack is emptied on
      // purpose here, so a program that starts a cycle on the call alone runs
      // out of table to search and fetches whatever its registers were last
      // left holding. `starved` is not asserted past this point - with nothing
      // left in the rack the lines are going to stop, and that is the warehouse
      // being empty rather than the program being wrong.
      name: "Both lines outrun the rack",
      steps: [
        {
          label: "Keep going until there is nothing left of what a line is asking for",
          setInputs: { X4: true, X5: true },
          holdMs: 3e5,
          until: { bits: { Y5: true } },
          expect: { Y5: true },
          expectMachine: { jam: false }
        },
        {
          label: "And the crane stands still rather than fetching the wrong thing",
          holdMs: 12e3,
          expectMachine: { jam: false, carrying: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/45-asrs-replenish.ts
var asrsReplenish = {
  kind: "ladder",
  slug: "asrs-replenish",
  title: "Goods In",
  difficulty: "hard",
  order: 45,
  category: "warehouse",
  summary: "Stock arrives while orders are going out, and the inbound conveyor will not wait.",
  briefing: [
    "Goods in is running again. Pallets arrive on the conveyor above line A, at position",
    "0 level 2, and they have to go into the rack. Line A is still calling for material",
    "at the same time, off the conveyor directly below.",
    "",
    "So the crane now has two different jobs, and they run in opposite directions. A",
    "retrieval collects from a slot and delivers to a station. A put-away collects from",
    "goods in and delivers to a slot. Same crane, same fork, same move block - the only",
    "thing that changes is where it picks up and where it puts down.",
    "",
    "The inbound conveyor holds two pallets. When a third arrives and there is no room,",
    "goods in stops, and a stopped goods in is a failed run exactly like a stopped line.",
    'Feeding the line is more urgent than putting stock away, but "more urgent" is not',
    '"instead of".',
    "",
    "## Equipment",
    "- X12 GOODS IN READY: a pallet is waiting on the inbound conveyor.",
    "- D12 GOODS IN CODE: what material it is.",
    "- The rack starts with two slots empty. As orders go out, more open up.",
    "- Y5 NO STOCK and Y6 PUT AWAY: light Y6 while the crane is working an inbound",
    "  pallet, so the shift leader can see which job is in hand.",
    "",
    "## Sequence of operation",
    "1. If line A is calling and the rack has what it wants, run a retrieval.",
    "2. Otherwise, if a pallet is waiting at goods in and the rack has a free slot, run",
    "   a put-away: collect from position 0 level 2, and deliver to the nearest empty",
    "   slot.",
    "3. If there is nothing to do, stand still.",
    "",
    "## Interlocks and safety",
    "- A slot holds one pallet. Pushing a second one in wrecks both.",
    "- Nothing goes back out onto the inbound conveyor. It only runs one way.",
    "- The line still only accepts what it asked for, and still only two at a time.",
    "",
    "## Field notes",
    "- An empty slot is a slot whose register reads zero, so the search you already have",
    "  will find one without changing a rung: run the same eight tests a second time",
    "  against K=0, into their own registers, and the nearest free slot falls out.",
    "- Line B is not on this shift, and both jobs start and finish at the aisle head, so",
    "  the nearest slot is simply the lowest bay again. The distance registers the two-line",
    "  job needed are not wanted here: work up the bays and take the first hit.",
    "- Whichever job is in hand, the crane collects somewhere and delivers somewhere. Write",
    "  the rung that sets the target - D52 and D53 - around those two ideas: which job it is",
    "  says which pair of places, and whether the fork is loaded says which of the pair you",
    "  are driving to now.",
    "- Put-aways are not free time. Every pallet you store now is a pallet that is there",
    "  to be picked later, and every one you leave on the conveyor is one closer to",
    "  stopping goods in.",
    "",
    "## Acceptance",
    "- Line A never stops.",
    "- Goods in never backs up.",
    "- Four pallets put away and four delivered, with nothing driven into an occupied",
    "  slot."
  ].join("\n"),
  hints: [
    "Decide the job once, while the crane is still idle, and hold the decision for the whole cycle. M6 is that decision: reset it when line A is calling for something the order search found, and set it when the job in hand is a put-away instead - a pallet at goods in, a free slot found, and either no call at all or a call for something the rack has run out of. Latch it with SET and RST rather than reading X10 and X12 live, because both of those move while the crane is out in the aisle. Y6 is then just M6.",
    'The eight search rungs you already have run twice, unchanged in shape. Once against D10, writing the order slot into D50 and D51 and setting M2 - "the rack has what the line wants". Once against K=0, writing the free slot into D56 and D57 and setting M4 - "there is room for an inbound pallet", because an empty slot is just a slot whose register reads zero. Clear M2 and M4 on the same idle rung, so both searches see the table as it is now rather than as it was before the last transfer.',
    `"The target rung" is the one that writes D52 and D53 - where the crane is driving to. It is not the M0 rung, which only reports that it got there. Every cycle is collect somewhere, then deliver somewhere: M6 picks which pair of places this cycle uses, and M3 (carrying) picks which of the pair you are heading for right now. So the rung is four rows:

M6 off, M3 off - collect the order:   MOV D50 D52, MOV D51 D53
M6 off, M3 on  - deliver to line A:   MOV K0 D52, MOV K1 D53
M6 on, M3 off  - collect at goods in: MOV K0 D52, MOV K2 D53
M6 on, M3 on   - deliver to the slot: MOV D56 D52, MOV D57 D53

Each row starts with M1 in series with its own M6 and M3 contacts, so exactly one row conducts and only that row's MOVs write.`,
    "If the crane sets off and then changes its mind halfway, the target rung is not gated on M1 and the searches are still revising D50 and D56 underneath it. If the fork comes back empty from goods in, the put-away collect row is driving level 1 - that is line A's handover conveyor; the inbound one is level 2. And if goods in backs up, the crane stood still with a pallet waiting upstairs: a line conveyor holds two pallets and can wait a cycle, an idle crane cannot give that time back."
  ],
  devices: [
    { address: "X4", label: "Line A Running", io: "input", widget: "toggle" },
    { address: "X10", label: "Call A", io: "input", widget: "sensor" },
    { address: "X12", label: "Goods In Ready", io: "input", widget: "sensor" },
    ...CRANE_DEVICES,
    {
      address: "D10",
      label: "Line A Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D12",
      label: "Goods In Code",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#4ade80"
    },
    { address: "Y5", label: "No Stock", io: "output", widget: "lamp", color: "#f87171" },
    { address: "Y6", label: "Put Away", io: "output", widget: "lamp", color: "#4ade80" }
  ],
  registers: [
    { address: "M0", label: "At target", note: "D0 matches D52 and D1 matches D53" },
    { address: "M1", label: "Cycle running", note: "one job, start to finish" },
    { address: "M2", label: "Order slot found", note: "the rack has what the line wants" },
    { address: "M3", label: "Carrying", note: "latched off X3; picks the target" },
    { address: "M4", label: "Empty slot found", note: "there is room for an inbound pallet" },
    { address: "M6", label: "Put-away cycle", note: "held for the whole cycle; drives Y6" },
    { address: "M11", label: "Transfer done", note: "the fork has been all the way out" },
    { address: "D50", label: "Order slot bay", note: "where the order is picked from" },
    { address: "D51", label: "Order slot level", note: "where the order is picked from" },
    { address: "D56", label: "Empty slot bay", note: "where the inbound pallet goes" },
    { address: "D57", label: "Empty slot level", note: "where the inbound pallet goes" },
    ...TARGET_REGISTERS,
    ...WMS_REGISTERS
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 45,
  processId: "warehouse",
  scenarios: [
    {
      name: "Orders out and stock in",
      steps: [
        {
          label: "The line calls and a pallet is already waiting upstairs",
          setInputs: { X4: true },
          holdMs: 6e4,
          until: { machine: { storedAway: 1 } },
          expectMachine: { jam: false, starved: false, blocked: false }
        },
        {
          // The two latches are the real assertion here: neglect the line and
          // `starved` catches it, neglect goods in and `blocked` does.
          label: "Both jobs keep running without either backing up",
          holdMs: 22e4,
          until: { machine: { deliveredA: 4 } },
          expectMachine: { jam: false, starved: false, blocked: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/46-asrs-dual-cycle.ts
var asrsDualCycle = {
  kind: "ladder",
  slug: "asrs-dual-cycle",
  title: "Dual Command",
  difficulty: "hard",
  order: 46,
  category: "warehouse",
  summary: "Both lines, goods in and one crane at full rate. Stop running the aisle empty.",
  briefing: [
    "Full production. Line A and line B both calling, goods in arriving, one crane.",
    "",
    "Add the three jobs up against the time a cycle takes and there is very little left",
    "over. Every pallet the lines eat has to be replaced, so the crane now does two",
    "transfers for every one it did on the first job of this category, and it does them",
    "at opposite ends of the aisle.",
    "",
    "Look at what the crane does on a put-away. It carries a pallet from goods in to a",
    "slot, and then it drives back down the aisle with nothing on the fork. A retrieval",
    "does the same thing in reverse. Half of every trip is empty, and the empty half is",
    "free to carry something if you plan it that way: put a pallet away and collect the",
    "next order from a slot before coming back. One trip, two pallets. That is a dual",
    "command cycle, and it is what buys back the margin this shift does not have.",
    "",
    "## Equipment",
    "- Everything from the previous jobs: both lines, both demand registers, goods in,",
    "  the WMS table, the crane.",
    "- X6 STOP: the shift-end switch. Finish what is on the fork, park at position 0",
    "  level 1, and start nothing new.",
    "- Y7 RUNNING: on whenever the crane has a job in hand.",
    "",
    "## Sequence of operation",
    "1. Decide the next job from what is waiting: a line calling, or a pallet at goods",
    "   in, or both.",
    "2. Where both are waiting, do them on one trip. Collect the inbound pallet, store",
    "   it in the nearest empty slot, then collect the order from its slot on the way",
    "   back to the station that asked for it.",
    "3. Where only one is waiting, run it on its own.",
    "4. On STOP, finish the job in hand and park.",
    "",
    "## Interlocks and safety",
    "- One pallet on the fork at a time. A dual cycle is two transfers in one trip, not",
    "  two pallets in one hand.",
    "- Neither line accepts a material it did not ask for, and neither conveyor holds",
    "  more than two.",
    "- A slot holds one pallet, and nothing goes back out to goods in.",
    "- Any line stopping, and goods in backing up, both fail the run.",
    "",
    "## Field notes",
    "- The put-away half and the retrieval half each need their own chosen slot, because",
    "  the crane is holding one while it works out the other. Two pairs of registers,",
    "  and the search run twice - once for an empty slot, once for the material.",
    "- The order of the two halves is not arbitrary. Storing first frees a slot search",
    "  from having to avoid the pallet you are still carrying, and it puts the crane",
    "  further down the aisle before it looks for the order.",
    "- Deciding the whole trip up front, before the crane moves, is much easier to get",
    "  right than deciding it a leg at a time.",
    "- Do not bolt a put-away onto a trip that starts at the far end of the aisle. The",
    "  empty run back to goods in costs more than doing the two jobs separately would.",
    "  But never stand still for want of a job either: with no order to fetch, go and do",
    "  the put-away from wherever you are, or the aisle deadlocks waiting for stock that",
    "  only a put-away could deliver.",
    "",
    "## Acceptance",
    "- Six deliveries to line A and six to line B, all of them the material asked for.",
    "- Six pallets put away.",
    "- Neither line stops, goods in never backs up, nothing crashes.",
    "- On STOP the crane is parked at the aisle head with nothing on the fork."
  ].join("\n"),
  hints: [
    "Start from the working program and change only the decision. Everything that drives the crane - the move block, the fork latch, the target rung - stays as it is.",
    "A trip is a list of stops. Give it two chosen slots (say D50 and D51 for the empty slot, D56 and D57 for the order) and a small step counter, and let the target rung read the counter: step 1 goods in, step 2 the empty slot, step 3 the order slot, step 4 the station. A retrieval-only trip starts at step 3, a put-away-only trip finishes at step 2.",
    "Run the search twice in the same scan and it will give you the same answer twice. Run it once for K=0 into the put-away pair and once for the demand into the order pair, each with its own found relay and its own best-distance register.",
    "If goods in blocks near the end, the crane was doing single trips when it had both jobs waiting. If a line starves early, check that a trip which cannot find an empty slot still does the retrieval instead of standing still."
  ],
  devices: [
    { address: "X4", label: "Line A Running", io: "input", widget: "toggle" },
    { address: "X5", label: "Line B Running", io: "input", widget: "toggle" },
    { address: "X6", label: "Stop", io: "input", widget: "toggle" },
    { address: "X10", label: "Call A", io: "input", widget: "sensor" },
    { address: "X11", label: "Call B", io: "input", widget: "sensor" },
    { address: "X12", label: "Goods In Ready", io: "input", widget: "sensor" },
    ...CRANE_DEVICES,
    {
      address: "D10",
      label: "Line A Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fbbf24"
    },
    {
      address: "D11",
      label: "Line B Demand",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#fb923c"
    },
    {
      address: "D12",
      label: "Goods In Code",
      io: "input",
      widget: "bar",
      signal: "analog",
      range: CODE_RANGE,
      color: "#4ade80"
    },
    { address: "Y5", label: "No Stock", io: "output", widget: "lamp", color: "#f87171" },
    { address: "Y6", label: "Put Away", io: "output", widget: "lamp", color: "#4ade80" },
    { address: "Y7", label: "Running", io: "output", widget: "lamp", color: "#38bdf8" }
  ],
  registers: [
    { address: "M0", label: "At target", note: "D0 matches D52 and D1 matches D53" },
    { address: "M1", label: "Trip running", note: "one trip, however many stops it has" },
    { address: "M2", label: "Empty slot found", note: "somewhere to put an inbound pallet" },
    { address: "M4", label: "Order slot found", note: "somewhere to fetch the order from" },
    { address: "M5", label: "Serving line B", note: "held for the whole trip" },
    { address: "M6", label: "Put away this trip", note: "drives Y6" },
    { address: "M7", label: "Retrieve this trip", note: "the trip has an order leg" },
    { address: "M11", label: "Transfer done", note: "the fork has been all the way out" },
    { address: "D40", label: "Trip step", note: "K=1 goods in, K=2 store, K=3 collect, K=4 deliver" },
    { address: "D50", label: "Empty slot bay", note: "where the inbound pallet goes" },
    { address: "D51", label: "Empty slot level", note: "where the inbound pallet goes" },
    { address: "D56", label: "Order slot bay", note: "where the order is picked from" },
    { address: "D57", label: "Order slot level", note: "where the order is picked from" },
    ...TARGET_REGISTERS,
    { address: "D61", label: "Distance to bay 1", note: "from the station being served" },
    { address: "D62", label: "Distance to bay 2", note: "from the station being served" },
    { address: "D63", label: "Distance to bay 3", note: "from the station being served" },
    { address: "D64", label: "Distance to bay 4", note: "from the station being served" },
    { address: "D65", label: "Best empty distance", note: "start it at K=99" },
    { address: "D66", label: "Best order distance", note: "start it at K=99" },
    { address: "D70", label: "Material wanted", note: "copied from D10 or D11" },
    ...WMS_REGISTERS
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 50,
  processId: "warehouse",
  scenarios: [
    {
      name: "A full shift on one crane",
      steps: [
        {
          label: "Line A opens with goods in already running",
          setInputs: { X4: true },
          holdMs: 4e4,
          until: { machine: { deliveredA: 2 } },
          expectMachine: { jam: false, starved: false, blocked: false }
        },
        {
          // Line B lags whichever way the arbiter leans, so it carries the
          // milestone. Everything else the step is testing is carried by the
          // three latches: a line left waiting sets `starved`, a neglected
          // inbound conveyor sets `blocked`, and a bad move sets `jam`.
          label: "Line B starts up, and now there is not enough crane for single trips",
          setInputs: { X5: true },
          holdMs: 26e4,
          until: { machine: { deliveredB: 6 } },
          expectMachine: { jam: false, starved: false, blocked: false }
        },
        {
          label: "Shift end: finish the trip in hand and park at the aisle head",
          setInputs: { X6: true },
          holdMs: 6e4,
          until: { bits: { X20: true, X26: true, X28: true, X3: false } },
          expectMachine: { jam: false, starved: false, blocked: false, carrying: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/47-factory-supervisor.ts
var TEMP_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 200,
  units: "C",
  decimals: 0
};
var FILM_RANGE = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 400,
  units: "um",
  decimals: 0
};
var FLOW_RANGE2 = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "%",
  decimals: 0
};
var PLANT_DEVICES = [
  // Plant
  { address: "X0", label: "Start", io: "input", widget: "momentary" },
  { address: "X1", label: "Stop", io: "input", widget: "momentary", normallyClosed: true },
  { address: "X2", label: "Emergency Stop", io: "input", widget: "estop", normallyClosed: true },
  { address: "X3", label: "Auto", io: "input", widget: "selector" },
  { address: "Y0", label: "Plant Running", io: "output", widget: "lamp", color: "#34d399" },
  { address: "Y1", label: "Line Held", io: "output", widget: "lamp", color: "#fbbf24" },
  // Weld shop
  { address: "X4", label: "Frame Blank Ready", io: "input", widget: "sensor" },
  { address: "X5", label: "Boom Blank Ready", io: "input", widget: "sensor" },
  { address: "X6", label: "Fixture Clamped", io: "input", widget: "sensor" },
  { address: "X7", label: "Carriage Home", io: "input", widget: "sensor" },
  { address: "X8", label: "Weld Buffer Full", io: "input", widget: "sensor" },
  { address: "Y2", label: "Clamp", io: "output", widget: "motor", color: "#e0a11b" },
  { address: "Y3", label: "Torch", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y4", label: "Carriage", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y5", label: "Release", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y6", label: "Select Boom", io: "output", widget: "lamp", color: "#e879f9" },
  // Paint shop
  { address: "X9", label: "Part At Booth", io: "input", widget: "sensor" },
  { address: "X10", label: "Oven Busy", io: "input", widget: "sensor" },
  { address: "X11", label: "Paint Buffer Full", io: "input", widget: "sensor" },
  {
    address: "D0",
    label: "Booth Temperature",
    io: "input",
    widget: "gauge",
    signal: "analog",
    range: TEMP_RANGE,
    color: "#f97316"
  },
  {
    address: "D1",
    label: "Film Thickness",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: FILM_RANGE,
    color: "#f0b429"
  },
  { address: "Y7", label: "Booth Infeed", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y8", label: "Spray Gun", io: "output", widget: "motor", color: "#f0b429" },
  { address: "Y9", label: "Oven Infeed", io: "output", widget: "motor", color: "#f97316" },
  {
    address: "D2",
    label: "Heater Command",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: TEMP_RANGE,
    color: "#f97316"
  },
  {
    address: "D3",
    label: "Gun Flow Command",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: FLOW_RANGE2,
    color: "#f0b429"
  },
  // Final assembly
  { address: "X12", label: "Frame Ready", io: "input", widget: "sensor" },
  { address: "X13", label: "Boom Ready", io: "input", widget: "sensor" },
  { address: "X14", label: "Machine Complete", io: "input", widget: "sensor" },
  { address: "X15", label: "Test Bay Clear", io: "input", widget: "sensor" },
  { address: "Y10", label: "Call Frame", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y11", label: "Call Boom", io: "output", widget: "motor", color: "#e879f9" },
  { address: "Y12", label: "Lower Engine", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y13", label: "Fit Cab", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y14", label: "Pin Boom", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y15", label: "Release To Test", io: "output", widget: "motor", color: "#f97316" },
  // Test and dispatch
  { address: "X16", label: "Machine At Test", io: "input", widget: "sensor" },
  { address: "X17", label: "Yard Space", io: "input", widget: "sensor" },
  { address: "X18", label: "Test Passed", io: "input", widget: "sensor" },
  { address: "Y16", label: "Hydraulic Pump", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y17", label: "Function Test", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y18", label: "Dispatch", io: "output", widget: "motor", color: "#f97316" }
];
var no2 = (device) => ({ type: "contact-no", device });
var nc2 = (device) => ({ type: "contact-nc", device });
var out2 = (device) => ({ type: "coil-out", device });
var set = (device) => ({ type: "coil-set", device });
var rst = (device) => ({ type: "coil-reset", device });
var tmr = (device, preset) => ({
  type: "timer",
  device,
  preset
});
var mov2 = (source, device) => ({
  type: "mov",
  device,
  operands: [source]
});
var cmp2 = (op, a, b) => ({
  type: "compare",
  device: "",
  op,
  operands: [a, b]
});
function rung2(id, rows, vlinks = []) {
  const cols = Math.max(...rows.map((r) => r.length));
  return {
    id,
    rows: rows.length,
    cols,
    cells: rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? null)),
    vlinks
  };
}
var WELD_PROGRAM = [
  // Which blank the fixture loads. The model latches this at clamp time, so it
  // is safe to leave it following M10 for the whole cycle.
  rung2("w-select", [[no2("M10"), out2("Y6")]]),
  // Start a cycle: the plant is running and the buffer downstream has room.
  rung2("w-start", [[no2("M0"), nc2("X8"), nc2("M11"), set("M11")]]),
  // Clamp for the whole cycle, emergency stop or not, and open as the release
  // begins. Holding the grip through the release stroke looks harmless and is
  // not: the fixture would pick up the next blank on the scan the old part left,
  // before the alternator had flipped, and weld two of the same kind in a row.
  rung2("w-clamp", [[no2("M11"), nc2("M12"), out2("Y2")]]),
  // Seam time. K=35 is 3.5 s, comfortably past the 3.0 s a frame needs, and the
  // seam saturates rather than over-welding, so one preset covers both parts.
  rung2("w-seam-timer", [[no2("M0"), no2("M11"), no2("X6"), tmr("T10", 35)]]),
  // The torch may only strike on a clamped part. X6 in series is that interlock.
  rung2("w-torch", [[no2("M0"), no2("M11"), no2("X6"), nc2("T10"), out2("Y3")]]),
  rung2("w-release-arm", [[no2("T10"), set("M12")]]),
  rung2("w-release", [[no2("M0"), no2("M12"), out2("Y5")]]),
  // The carriage leaving home says the stroke started; it coming back says the
  // part is on the rail. Two rungs rather than one because X7 CARRIAGE HOME is
  // true before the stroke as well as after it, so it only means "finished"
  // once something has recorded that it left.
  rung2("w-stroke", [[no2("M12"), nc2("X7"), set("M13")]]),
  rung2("w-done", [
    [no2("M13"), no2("X7"), out2("M15"), rst("T10"), rst("M11"), rst("M12"), rst("M13")]
  ]),
  // Alternating relay: arm, clear, apply. Three rungs in this order flip M10
  // exactly once per pulse; two rungs cannot, because the second would see the
  // bit the first just wrote.
  rung2("w-alt-arm", [[no2("M15"), nc2("M10"), set("M16")]]),
  rung2("w-alt-clear", [[no2("M15"), rst("M10")]]),
  rung2("w-alt-apply", [[no2("M16"), set("M10"), rst("M16")]])
];
var PAINT_PROGRAM = [
  // Recipe. Always live: the booth holds temperature with the plant stopped.
  rung2("p-recipe", [[mov2("K2200", "D2"), mov2("K4000", "D3")]]),
  // Pull the next welded part in, but never on top of a full painted buffer.
  rung2("p-infeed", [[no2("M0"), nc2("X9"), nc2("X11"), out2("Y7")]]),
  // Spray until the film gauge reaches 240 um, and only in a booth hot enough
  // for the paint to cross-link. Below the band the gun is just making fog.
  rung2("p-spray", [
    [no2("M0"), no2("X9"), nc2("X10"), cmp2("<", "D1", "K2400"), cmp2(">=", "D0", "K1900"), out2("Y8")]
  ]),
  // Into the oven once the film is there, and only with somewhere to put it
  // afterward: the cure cannot be paused and the part has to come out.
  rung2("p-oven", [
    [no2("M0"), no2("X9"), nc2("X10"), cmp2(">=", "D1", "K2400"), nc2("X11"), out2("Y9")]
  ])
];
var ASSEMBLY_PROGRAM = [
  rung2("a-start", [[no2("M0"), no2("X12"), no2("X13"), nc2("M50"), set("M50")]]),
  // Both calls off one rung: an energized output passes power to its right, so
  // the frame and the boom are claimed on the same scan and cannot separate.
  rung2("a-call", [[no2("M50"), nc2("T30"), out2("Y10"), out2("Y11")]]),
  rung2("a-loaded", [[no2("M50"), tmr("T30", 1)]]),
  // Engine, then cab, then boom. Each fitting is timed a little past what it
  // takes, and each waits on the one before it because the jig's interlocks say
  // so: no cab without an engine, no boom without a cab.
  rung2("a-engine", [[no2("M0"), no2("T30"), nc2("T31"), out2("Y12")]]),
  rung2("a-engine-timer", [[no2("M0"), no2("T30"), tmr("T31", 25)]]),
  rung2("a-cab", [[no2("M0"), no2("T31"), nc2("T32"), out2("Y13")]]),
  rung2("a-cab-timer", [[no2("M0"), no2("T31"), tmr("T32", 20)]]),
  // NC on M54 as well as on X14: the scan after the machine is released, X14
  // has gone false again and T32 is still standing done, so without it the jig
  // would pin a boom onto an empty fixture the moment it emptied.
  rung2("a-boom", [[no2("M0"), no2("T32"), nc2("X14"), nc2("M54"), out2("Y14")]]),
  // Release only into a test queue with room in it.
  rung2("a-release", [[no2("M0"), no2("X14"), no2("X15"), out2("Y15"), set("M54")]]),
  // The step timers are reset by hand rather than left to fall out of M50
  // dropping. The very next scan can start another build, and it re-sets M50 in
  // rung 1 before rung 3 ever sees it low: without these the second machine
  // inherits three finished timers and the jig pins a boom onto an empty jig.
  rung2("a-reset", [
    [no2("M54"), nc2("X14"), rst("T30"), rst("T31"), rst("T32"), rst("M50"), rst("M54")]
  ])
];
var TEST_PROGRAM = [
  rung2("t-pump", [[no2("M0"), no2("X16"), out2("Y16")]]),
  // NC on X18 so the timer clears the moment the test passes. The bay can pull
  // the next machine in on the same scan the last one drives off, and a pressure
  // timer still showing done from the previous machine would work the boom on a
  // dead circuit.
  rung2("t-pressure", [[no2("M0"), no2("X16"), nc2("X18"), tmr("T40", 15)]]),
  rung2("t-cycle", [[no2("M0"), no2("T40"), nc2("X18"), out2("Y17")]]),
  // Drive it off into the yard, if the yard has a space for it.
  rung2("t-dispatch", [[no2("M0"), no2("X18"), no2("X17"), out2("Y18")]])
];
var SUPERVISOR_DEMO = {
  pous: [
    {
      id: "SUP",
      name: "SUPERVISOR",
      rungs: [
        // Start, sealed in around M0, broken by stop, e-stop or leaving auto.
        // X1 and X2 are normally closed field devices, so both take NO contacts.
        rung2(
          "demo-sup-run",
          [
            [no2("X0"), no2("X1"), no2("X2"), no2("X3"), out2("M0")],
            [no2("M0")]
          ],
          [{ row: 0, col: 1 }]
        ),
        rung2("demo-sup-lamp", [[no2("M0"), out2("Y0")]]),
        // Three ways the line backs up, ORed into the one amber lamp. X17 is on
        // while there IS yard space, so it is the one that inverts.
        rung2(
          "demo-sup-held",
          [[no2("X8"), out2("Y1")], [no2("X11")], [nc2("X17")]],
          [
            { row: 0, col: 1 },
            { row: 1, col: 1 }
          ]
        )
      ]
    }
  ],
  tasks: []
};
var factorySupervisor = {
  kind: "ladder",
  slug: "factory-supervisor",
  title: "Excavator Plant: Commissioning",
  difficulty: "tutorial",
  order: 47,
  category: "factory",
  summary: "Meet the plant. Four stations already run; write the supervisor that decides whether they may.",
  briefing: [
    "A plant that builds 20 tonne excavators, in four stations: a weld shop, a paint shop,",
    "final assembly, and a test bay that drives every finished machine into the yard under",
    "its own hydraulics. Two part streams run through it. Frames and booms are welded and",
    "painted on the same line, and final assembly needs one of each to build anything at",
    "all, which is the problem this whole category is really about.",
    "",
    "None of that is yours today. The four stations are commissioned, running and open in",
    "their own windows, and you are welcome to read them. What is missing is the program",
    "above them: the one that decides whether the plant is allowed to run, and says so on",
    "one bit that all four stations are already wired to.",
    "",
    "## Sections and tasks",
    "- This puzzle is five programs, not one. Each station is a POU, a program organization",
    "  unit, with its own window. Open one from the tree on the left.",
    "- SUPERVISOR is yours. SEC1 to SEC4 ship written and are read only.",
    "- All five are called from one task, MAIN, every scan, in the order the tree shows:",
    "  supervisor first, then the four stations down the line. That order matters, and a",
    "  later puzzle will make you prove it.",
    "- The device space is flat, so each section is given a block of it to write to and",
    "  everything else is read only. Yours is M0 to M9, T0 to T3, and the two lamps.",
    "",
    "## Equipment",
    "- X0 START and X1 STOP on the plant panel. STOP is wired normally closed, so its bit",
    "  is on at rest and drops when the button is pressed.",
    "- X2 EMERGENCY STOP, also normally closed, and X3 AUTO, a maintained selector.",
    "- Y0 PLANT RUNNING, the green lamp, and Y1 LINE HELD, the amber one.",
    "- X8 WELD BUFFER FULL, X11 PAINT BUFFER FULL and X17 YARD SPACE are the three places",
    "  the line can back up. YARD SPACE reads the other way round from the other two: it is",
    "  on while there is still room.",
    "",
    "## The interface block",
    "- M0 PLANT RUN is the one bit you publish. Every station reads it and none of them",
    "  write it. With M0 off the plant does nothing at all.",
    "- Read the station programs and you will find M0 in series with almost every coil,",
    "  with one exception worth understanding: the weld clamp holds on regardless. A",
    "  fixture that opened on an emergency stop would drop a half welded frame on the",
    "  floor, so the torch stops and the grip does not.",
    "",
    "## Sequence of operation",
    "1. Latch M0 PLANT RUN from the START button and seal it in around itself.",
    "   a. STOP and EMERGENCY STOP both break the latch. Both are normally closed, so both",
    "      take an NO contact in series, not an NC one.",
    "   b. AUTO must be selected. In manual the plant may not start, and turning the",
    "      selector to manual while it is running stops it.",
    "2. Light Y0 PLANT RUNNING from M0.",
    "3. Light Y1 LINE HELD whenever the line is backing up: the weld buffer is full, or the",
    "   paint buffer is full, or the yard has no space left. Any one of the three.",
    "",
    "## Interlocks and safety",
    "- Nothing may restart on its own. Releasing STOP or the emergency stop must leave the",
    "  plant stopped until somebody presses START again. A seal-in gets this right for",
    "  free; a plain contact on START does not.",
    "- The emergency stop is a mushroom head and stays latched until it is twisted out. It",
    "  is drawn as a maintained switch on the panel for that reason.",
    "",
    "## Field notes",
    "- LINE HELD is information, not a fault. A full buffer is a line that is running well",
    "  enough to get ahead of itself, and every one of those bits is a real sensor the",
    "  station programs are already reading and acting on.",
    "- Watch the plant, not the ladder. The section buttons above the floor fly the camera",
    "  into one bay; the two lanes running across the middle of the shop are the painted",
    "  frames and the painted booms waiting for assembly, and a run where one lane fills",
    "  while the other stays empty is the failure this category exists to teach.",
    "- The first machine takes about thirty five seconds to reach the yard. Most of that is",
    "  the cure oven, which runs a fixed six seconds a part and cannot be hurried.",
    "",
    "## Acceptance",
    "- START does nothing in manual, and starts the plant in auto.",
    "- STOP and the emergency stop both drop PLANT RUNNING, and neither restarts the plant",
    "  when released.",
    "- An emergency stop part way through a weld leaves no damage, and the plant picks the",
    "  seam back up when it is started again.",
    "- Left running, the plant welds, paints, assembles and ships a complete excavator with",
    "  nothing jammed, blocked or scrapped."
  ].join("\n"),
  hints: [
    "The run latch is one rung and you have built it before: two parallel rows, an NO contact on X0 in the first and an NO contact on M0 in the second, joined by a vertical link. Then NO contacts on X1, X2 and X3 in series, and an OUT coil on M0. X1 and X2 are normally closed field devices, so their bits are already on and an NO contact is what passes power at rest.",
    "X3 goes in series with the other two rather than in the seal branch, which is what makes turning the selector to manual stop a running plant instead of only preventing a start.",
    "The held lamp is three rows in one rung: NO on X8, NO on X11, and NC on X17, joined by vertical links into a single OUT coil on Y1. X17 is on while there IS space, so it is the one that takes an NC contact.",
    "If the plant runs but nothing moves, check that the coil is M0 and not something else. The four stations are wired to M0 by name, and the tree will tell you nobody is writing it."
  ],
  devices: PLANT_DEVICES,
  registers: [
    { address: "M0", label: "Plant run", note: "yours to write; all four stations read it" }
  ],
  // The union of what all five sections use. A shipped station is held to the
  // same allow-list the player is, so the list is the plant's, not the lesson's.
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "compare",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset",
    "timer",
    "mov"
  ],
  processId: "factory",
  // Looped, and it runs until a machine is standing in the yard: this is a line,
  // not a station, and the thing worth watching is the whole cycle repeating.
  demo: {
    scenario: "One machine off the line",
    caption: "A commissioned plant, running a complete excavator off the line and round again.",
    program: SUPERVISOR_DEMO,
    loop: true
  },
  pous: [
    {
      id: "SUP",
      name: "SUPERVISOR",
      title: "Plant supervisor",
      editable: true,
      maxRungs: 8,
      owns: ["M0-M9", "T0-T3", "Y0", "Y1"],
      brief: [
        "The program above the plant. Three rungs: a run latch, a running lamp and a held",
        "lamp.",
        "",
        "## Sequence of operation",
        "1. M0 PLANT RUN latches from X0 START, sealed in around itself, broken by X1 STOP",
        "   or X2 EMERGENCY STOP, and held only while X3 AUTO is selected.",
        "2. Y0 PLANT RUNNING follows M0.",
        "3. Y1 LINE HELD lights on X8 WELD BUFFER FULL, X11 PAINT BUFFER FULL, or the",
        "   absence of X17 YARD SPACE.",
        "",
        "## Field notes",
        "- X1 and X2 are normally closed, so both take NO contacts.",
        "- You own M0 to M9, T0 to T3, and the two lamps. Writing anything else is a",
        "  validation error, which is the whole discipline of sectioned code."
      ].join("\n")
    },
    {
      id: "WELD",
      name: "SEC1_WELD",
      title: "Weld shop",
      editable: false,
      program: WELD_PROGRAM,
      owns: ["Y2-Y6", "M10-M29", "T10-T19", "D10-D19"],
      brief: [
        "Clamp a blank, run the seam, release it onto the buffer rail. Frames and booms",
        "alternate strictly, because assembly needs one of each.",
        "",
        "## Sequence of operation",
        "1. M10 says which blank is next. Y6 SELECT BOOM follows it, and the fixture latches",
        "   the choice when it clamps.",
        "2. A cycle starts when M0 is on and X8 WELD BUFFER FULL is off.",
        "3. Y2 CLAMP holds for the whole cycle. X6 FIXTURE CLAMPED makes at 0.6 s.",
        "4. Y3 TORCH runs for T10, K=35, and only with X6 made.",
        "5. Y5 RELEASE runs until X6 drops, which is the fixture opening as the part leaves.",
        "6. That pulse flips M10, so the next blank is the other kind.",
        "",
        "## Interlocks and safety",
        "- The torch may not strike on an unclamped fixture. X6 in series with Y3.",
        "- The clamp ignores the plant run bit. Opening it mid seam would drop the part."
      ].join("\n")
    },
    {
      id: "PAINT",
      name: "SEC2_PAINT",
      title: "Paint shop",
      editable: false,
      program: PAINT_PROGRAM,
      owns: ["Y7-Y9", "D2", "D3", "M30-M49", "T20-T29", "D20-D29"],
      brief: [
        "Blast, spray and cure. The only station here with analog work in it, and the one",
        "that paces the whole plant.",
        "",
        "## Sequence of operation",
        "1. D2 HEATER COMMAND holds K=2200, which is 110 C, whether or not the line is",
        "   running. D3 GUN FLOW COMMAND holds K=4000, full flow.",
        "2. Y7 BOOTH INFEED pulls the next welded part in whenever the booth is empty and",
        "   the painted buffer is not full.",
        "3. Y8 SPRAY GUN runs until D1 FILM THICKNESS reaches K=2400, and only above K=1900",
        "   on D0 BOOTH TEMPERATURE.",
        "4. Y9 OVEN INFEED sends it to cure once the film is there.",
        "",
        "## Field notes",
        "- Paint only cross-links between 90 and 130 C. Sprayed cold it never sticks, and a",
        "  part whose booth drifts out of band during the six second bake comes out scrap.",
        "- The cure is a fixed dwell. No program can shorten it, which is why the only way",
        "  to a throughput target on this plant is to keep the other stations working while",
        "  the oven runs."
      ].join("\n")
    },
    {
      id: "ASSY",
      name: "SEC3_ASSEMBLY",
      title: "Final assembly",
      editable: false,
      program: ASSEMBLY_PROGRAM,
      owns: ["Y10-Y15", "M50-M69", "T30-T39", "D30-D39"],
      brief: [
        "Where the two streams meet. A painted frame and a painted boom become a machine.",
        "",
        "## Sequence of operation",
        "1. A build starts only when X12 FRAME READY and X13 BOOM READY are both on, and",
        "   both parts are called in on the same scan.",
        "2. Y12 LOWER ENGINE for T31, K=25. Then Y13 FIT CAB for T32, K=20. Then Y14 PIN",
        "   BOOM until X14 MACHINE COMPLETE.",
        "3. Y15 RELEASE TO TEST, but only with X15 TEST BAY CLEAR.",
        "",
        "## Interlocks and safety",
        "- No engine without a frame in the jig, no cab without the engine, no boom without",
        "  the cab. The jig trips on any of the three.",
        "- Taking a frame with no boom anywhere is not an interlock, it is a trap. The jig",
        "  will sit holding half a machine, and after fourteen seconds the run is a failure.",
        "  This program avoids it by never starting without both."
      ].join("\n")
    },
    {
      id: "TEST",
      name: "SEC4_TEST",
      title: "Test and dispatch",
      editable: false,
      program: TEST_PROGRAM,
      owns: ["Y16-Y18", "M70-M89", "T40-T49", "D40-D49"],
      brief: [
        "Pump it up, work the boom, drive it into the yard.",
        "",
        "## Sequence of operation",
        "1. Y16 HYDRAULIC PUMP runs whenever X16 MACHINE AT TEST is on.",
        "2. T40, K=15, gives the pack time to come up to pressure.",
        "3. Y17 FUNCTION TEST runs until X18 TEST PASSED.",
        "4. Y18 DISPATCH drives it off, if X17 YARD SPACE says there is room.",
        "",
        "## Interlocks and safety",
        "- The function test may not run before the hydraulics are up. Working the boom on",
        "  a dead circuit is how a test bay bends a stick."
      ].join("\n")
    }
  ],
  tasks: [
    {
      id: "MAIN",
      name: "MAIN",
      priority: 0,
      pous: ["SUP", "WELD", "PAINT", "ASSY", "TEST"]
    }
  ],
  taskAssignment: "fixed",
  scenarios: [
    {
      name: "The plant starts and stops",
      steps: [
        {
          label: "In manual the start button does nothing",
          setInputs: { X0: true },
          holdMs: 1e3,
          expect: { Y0: false },
          expectMachine: { jam: false }
        },
        {
          label: "Select auto, with the button released",
          setInputs: { X0: false, X3: true },
          holdMs: 300,
          expect: { Y0: false }
        },
        {
          label: "Press start and the plant runs",
          setInputs: { X0: true },
          holdMs: 300,
          expect: { Y0: true }
        },
        {
          label: "Let go of the button and it stays running",
          setInputs: { X0: false },
          holdMs: 1e3,
          expect: { Y0: true },
          expectMachine: { jam: false, running: true }
        },
        {
          label: "Press stop",
          setInputs: { X1: false },
          holdMs: 300,
          expect: { Y0: false }
        },
        {
          label: "Release it, and nothing restarts on its own",
          setInputs: { X1: true },
          holdMs: 1e3,
          expect: { Y0: false }
        },
        {
          label: "Back to manual with the plant already stopped, then start again in auto",
          setInputs: { X3: false, X0: true },
          holdMs: 500,
          expect: { Y0: false }
        },
        {
          label: "Auto again, and the held button takes effect",
          setInputs: { X3: true },
          holdMs: 300,
          expect: { Y0: true }
        },
        {
          label: "Turning the selector to manual stops a running plant",
          setInputs: { X0: false, X3: false },
          holdMs: 300,
          expect: { Y0: false }
        }
      ]
    },
    {
      name: "The emergency stop drops the line",
      steps: [
        {
          label: "Auto, start, and the weld shop clamps the first frame",
          setInputs: { X3: true, X0: true },
          holdMs: 4e3,
          until: { bits: { X6: true } },
          expect: { Y0: true }
        },
        {
          label: "Let the torch strike",
          setInputs: { X0: false },
          holdMs: 800,
          expect: { Y0: true, Y3: true }
        },
        {
          label: "Hit the emergency stop: the torch goes out and the fixture keeps its grip",
          setInputs: { X2: false },
          holdMs: 500,
          expect: { Y0: false, Y3: false, Y2: true },
          expectMachine: { jam: false }
        },
        {
          label: "Twist it out; the plant stays down until somebody presses start",
          setInputs: { X2: true },
          holdMs: 1e3,
          expect: { Y0: false, Y3: false }
        },
        {
          label: "Start again and the seam picks up where it stopped",
          setInputs: { X0: true },
          holdMs: 400,
          expect: { Y0: true }
        },
        {
          label: "And the part comes off the fixture undamaged, into the paint booth",
          setInputs: { X0: false },
          holdMs: 12e3,
          until: { bits: { X9: true } },
          expectMachine: { jam: false, blocked: false, paintPart: "f" }
        }
      ]
    },
    {
      name: "The line reports when it backs up",
      steps: [
        {
          label: "Auto and start, with nothing yet in any buffer",
          setInputs: { X3: true, X0: true },
          holdMs: 500,
          expect: { Y0: true, Y1: false }
        },
        {
          label: "Run on until the weld shop gets three parts ahead of the paint booth",
          setInputs: { X0: false },
          holdMs: 45e3,
          until: { bits: { X8: true } },
          expect: { Y1: true },
          expectMachine: { jam: false, blocked: false }
        }
      ]
    },
    {
      name: "One machine off the line",
      steps: [
        {
          label: "Auto and start",
          setInputs: { X3: true, X0: true },
          holdMs: 500,
          expect: { Y0: true }
        },
        {
          label: "A frame and a boom are welded, painted, married up, tested and driven off",
          setInputs: { X0: false },
          holdMs: 7e4,
          until: { machine: { shipped: 1 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/factory-line-plant.ts
var TEMP_RANGE2 = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 200,
  units: "C",
  decimals: 0
};
var FILM_RANGE2 = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 400,
  units: "um",
  decimals: 0
};
var FLOW_RANGE3 = {
  countMin: 0,
  countMax: 4e3,
  min: 0,
  max: 100,
  units: "%",
  decimals: 0
};
var countRange = (max, units) => ({
  countMin: 0,
  countMax: max,
  min: 0,
  max,
  units,
  decimals: 0
});
var LANE_RANGE = countRange(2, "parts");
var DRUM_RANGE = countRange(4, "drum");
var YARD_RANGE = countRange(6, "machines");
var LINE_DEVICES = [
  // --- Plant ---
  // No run buttons. A real plant has no one start and stop for the whole floor,
  // and the seal-in they would teach is taught by the puzzles before this one:
  // the line runs while the simulation runs, and stops when it stops.
  { address: "Y1", label: "Line Held", io: "output", widget: "lamp", color: "#fbbf24" },
  // --- Weld shop ---
  { address: "X4", label: "Frame Blank Ready", io: "input", widget: "sensor" },
  { address: "X5", label: "Boom Blank Ready", io: "input", widget: "sensor" },
  { address: "X6", label: "Fixture Clamped", io: "input", widget: "sensor" },
  { address: "X7", label: "Positioner At A", io: "input", widget: "sensor" },
  { address: "X8", label: "Positioner At B", io: "input", widget: "sensor" },
  { address: "X9", label: "Torch Tip Worn", io: "input", widget: "sensor" },
  { address: "X10", label: "Weld Outfeed Occupied", io: "input", widget: "sensor" },
  { address: "Y2", label: "Clamp", io: "output", widget: "motor", color: "#e0a11b" },
  { address: "Y3", label: "Torch", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y4", label: "Rotate Positioner", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y5", label: "Release", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y6", label: "Select Boom", io: "output", widget: "lamp", color: "#e879f9" },
  { address: "Y7", label: "Change Tip", io: "output", widget: "motor", color: "#e879f9" },
  // --- Rack store ---
  { address: "X11", label: "Part At Store Infeed", io: "input", widget: "sensor" },
  { address: "X12", label: "Boom At Store Infeed", io: "input", widget: "sensor" },
  { address: "X13", label: "Part At Store Outfeed", io: "input", widget: "sensor" },
  { address: "Y8", label: "Load Into Lane", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y9", label: "Pick From Lane", io: "output", widget: "motor", color: "#38bdf8" },
  {
    address: "D13",
    label: "Load Lane Select",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: countRange(4, "lane"),
    color: "#38bdf8"
  },
  {
    address: "D14",
    label: "Pick Lane Select",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: countRange(4, "lane"),
    color: "#38bdf8"
  },
  ...[0, 1, 2, 3].map(
    (i) => ({
      address: `D${4 + i}`,
      label: `Lane ${i + 1} Count`,
      io: "input",
      widget: "bar",
      signal: "analog",
      range: LANE_RANGE,
      color: i < 2 ? "#94a3b8" : "#e879f9"
    })
  ),
  // --- Portal robot ---
  { address: "X14", label: "Portal At Store", io: "input", widget: "sensor" },
  { address: "X15", label: "Portal At Booth", io: "input", widget: "sensor" },
  { address: "X16", label: "Portal Down", io: "input", widget: "sensor" },
  { address: "X17", label: "Portal Up", io: "input", widget: "sensor" },
  { address: "X18", label: "Part Held", io: "input", widget: "sensor" },
  { address: "Y10", label: "Travel To Booth", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y11", label: "Travel To Store", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y12", label: "Lower Head", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y13", label: "Vacuum", io: "output", widget: "motor", color: "#ef4444" },
  // --- Paint shop ---
  { address: "X19", label: "Part At Booth", io: "input", widget: "sensor" },
  { address: "X20", label: "Boom In Booth", io: "input", widget: "sensor" },
  { address: "X21", label: "Oven Full", io: "input", widget: "sensor" },
  { address: "X22", label: "Painted Lane Full", io: "input", widget: "sensor" },
  {
    address: "D0",
    label: "Booth Temperature",
    io: "input",
    widget: "gauge",
    signal: "analog",
    range: TEMP_RANGE2,
    color: "#f97316"
  },
  {
    address: "D1",
    label: "Film Thickness",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: FILM_RANGE2,
    color: "#f0b429"
  },
  {
    address: "D8",
    label: "Next Paint Color",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  {
    address: "D9",
    label: "Color In Gun",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  { address: "Y14", label: "Spray Gun", io: "output", widget: "motor", color: "#f0b429" },
  { address: "Y15", label: "Oven Infeed", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y16", label: "Purge Gun", io: "output", widget: "motor", color: "#a78bfa" },
  {
    address: "D2",
    label: "Heater Command",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: TEMP_RANGE2,
    color: "#f97316"
  },
  {
    address: "D3",
    label: "Gun Flow Command",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: FLOW_RANGE3,
    color: "#f0b429"
  },
  {
    address: "D15",
    label: "Drum Select",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  // --- Final assembly ---
  { address: "X23", label: "Frame Ready", io: "input", widget: "sensor" },
  { address: "X24", label: "Boom Ready", io: "input", widget: "sensor" },
  { address: "X25", label: "Boom Made Up", io: "input", widget: "sensor" },
  { address: "X26", label: "Machine Complete", io: "input", widget: "sensor" },
  { address: "X27", label: "Test Bay Clear", io: "input", widget: "sensor" },
  {
    address: "D10",
    label: "Frame Color Ready",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  {
    address: "D11",
    label: "Boom Color Ready",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  // What the jig is actually holding, as against what is standing at the head of
  // a lane. Both sections' programs have read these since the line was built;
  // they are declared here because a value a program refers to by name has to be
  // a device the puzzle names, and D16 and D17 are as much field values as the
  // lane colors above them.
  {
    address: "D16",
    label: "Frame In Jig",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  {
    address: "D17",
    label: "Boom In Jig",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: DRUM_RANGE,
    color: "#a78bfa"
  },
  { address: "Y17", label: "Call Frame", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y18", label: "Call Boom", io: "output", widget: "motor", color: "#e879f9" },
  { address: "Y19", label: "Lower Engine", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y20", label: "Fit Cab", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y21", label: "Make Up Boom", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y22", label: "Pin Boom", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y23", label: "Release To Test", io: "output", widget: "motor", color: "#f97316" },
  // --- Test and dispatch ---
  { address: "X28", label: "Machine At Test", io: "input", widget: "sensor" },
  { address: "X29", label: "Test Passed", io: "input", widget: "sensor" },
  { address: "X30", label: "Yard Space", io: "input", widget: "sensor" },
  { address: "X31", label: "Truck At Dock", io: "input", widget: "sensor" },
  {
    address: "D12",
    label: "Machines In Yard",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: YARD_RANGE,
    color: "#34d399"
  },
  { address: "Y24", label: "Hydraulic Pump", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y25", label: "Function Test", io: "output", widget: "motor", color: "#34d399" },
  { address: "Y26", label: "Dispatch", io: "output", widget: "motor", color: "#f97316" },
  { address: "Y27", label: "Call Truck", io: "output", widget: "motor", color: "#38bdf8" },
  // --- The spine ---
  // Twelve zones, each an eye and a drive, in the order a part travels them. The
  // regularity is the point: once a player has written one zone they have
  // written all twelve, and the puzzle is what the *rule* between them is rather
  // than how any one of them works.
  ...zonePair(1, "X32", "Y28", "Weld Outfeed"),
  ...zonePair(2, "X33", "Y29", "Transfer"),
  ...zonePair(3, "X34", "Y30", "Store Infeed"),
  ...zonePair(4, "X35", "Y31", "Oven Discharge"),
  ...zonePair(5, "X36", "Y32", "East Transfer N"),
  ...zonePair(6, "X37", "Y33", "East Transfer S"),
  ...zonePair(7, "X38", "Y34", "Sort"),
  ...zonePair(8, "X39", "Y35", "Frame Lane"),
  ...zonePair(9, "X40", "Y36", "Boom Lane"),
  ...zonePair(10, "X41", "Y37", "Assembly Outfeed"),
  ...zonePair(11, "X42", "Y38", "Test Infeed"),
  ...zonePair(12, "X43", "Y39", "Dock Apron"),
  { address: "X44", label: "Boom At Sort", io: "input", widget: "lamp", color: "#f472b6" },
  { address: "X45", label: "Frame Lane Full", io: "input", widget: "lamp", color: "#fbbf24" },
  { address: "X46", label: "Boom Lane Full", io: "input", widget: "lamp", color: "#fbbf24" },
  { address: "Y40", label: "Divert To Frame Lane", io: "output", widget: "motor", color: "#38bdf8" },
  { address: "Y41", label: "Divert To Boom Lane", io: "output", widget: "motor", color: "#f472b6" },
  {
    address: "D18",
    label: "Parts On Spine",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: countRange(14, "parts"),
    color: "#a78bfa"
  },
  {
    address: "D19",
    label: "Blocked At Zone",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: countRange(12, "zone"),
    color: "#fb923c"
  }
];
function zonePair(n, eye, drive, name) {
  return [
    {
      address: eye,
      label: `Z${n} ${name}`,
      // The derived symbol would be `Z1WeldOutfeed`, which names the place rather
      // than the signal. An eye reads *occupied*, and a program that says
      // `NOT Z3Occupied` is saying the thing the rung actually means.
      symbol: `Z${n}Occupied`,
      io: "input",
      widget: "lamp",
      color: "#a3e635"
    },
    {
      address: drive,
      label: `Z${n} Drive`,
      symbol: `Z${n}Drive`,
      io: "output",
      widget: "motor",
      color: "#e8621a"
    }
  ];
}
var LINE_INSTRUCTIONS = [
  "contact-no",
  "contact-nc",
  "contact-rising",
  "compare",
  "hwire",
  "coil-out",
  "coil-set",
  "coil-reset",
  "timer",
  "counter",
  "mov"
];
var LINE_OWNS = {
  SUP: ["M0-M9", "T0-T4", "C0-C4", "D70-D79", "Y1"],
  WELD: ["Y2-Y7", "M10-M39", "T10-T19", "C10-C19", "D20-D29"],
  STORE: ["Y8-Y13", "D13", "D14", "M40-M69", "T20-T29", "C20-C29", "D30-D39"],
  PAINT: ["Y14-Y16", "D2", "D3", "D15", "M70-M99", "T30-T39", "C30-C39", "D40-D49"],
  ASSY: ["Y17-Y23", "M100-M129", "T40-T49", "C40-C49", "D50-D59"],
  TEST: ["Y24-Y27", "M130-M159", "T50-T59", "C50-C59", "D60-D69"],
  CONV: ["Y28-Y41", "M160-M199", "T60-T69", "C60-C69", "D80-D99"]
};
var no3 = (device) => ({ type: "contact-no", device });
var nc3 = (device) => ({ type: "contact-nc", device });
var out3 = (device) => ({ type: "coil-out", device });
var set2 = (device) => ({ type: "coil-set", device });
var rst2 = (device) => ({ type: "coil-reset", device });
var tmr2 = (device, preset) => ({ type: "timer", device, preset });
var mov3 = (source, device) => ({
  type: "mov",
  device,
  operands: [source]
});
var re = (device) => ({ type: "contact-rising", device });
var cmp3 = (op, a, b) => ({
  type: "compare",
  device: "",
  op,
  operands: [a, b]
});
function rung3(id, rows, vlinks = []) {
  const cols = Math.max(...rows.map((r) => r.length));
  return {
    id,
    rows: rows.length,
    cols,
    cells: rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? null)),
    vlinks
  };
}
var build = { no: no3, nc: nc3, re, out: out3, set: set2, rst: rst2, tmr: tmr2, mov: mov3, cmp: cmp3, rung: rung3 };
var SUP_PROGRAM = [
  // Three ways the line backs up, ORed into one amber lamp. YardSpace is on
  // while there IS room, so it is the one that inverts.
  rung3(
    "sup-held",
    [[no3("WeldOutfeedOccupied"), out3("LineHeld")], [no3("PaintedLaneFull")], [nc3("YardSpace")]],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 }
    ]
  )
];

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/factory-line-programs.ts
var { no: no4, nc: nc4, re: re2, out: out4, set: set3, rst: rst3, tmr: tmr3, mov: mov4, cmp: cmp4, rung: rung4 } = build;
var decl = (kind) => (name, address, comment) => ({
  name,
  kind,
  address,
  comment,
  fixed: true
});
var bit = decl("bool");
var word = decl("int");
var clock = decl("timer");
var LINE_VARS = {
  // The supervisor's only storage is the run latch, and that is a global.
  SUP: [],
  WELD: [
    bit("BoomNext", "M10", "The next blank off the rack is a boom. Flips once per cycle."),
    bit("InCycle", "M11", "The fixture is loaded and working. Latched at the clamp."),
    bit("PassOneDone", "M13", "The first seam is laid."),
    bit("WeldDone", "M14", "Every seam this part needs is laid. A boom reaches it one pass early."),
    bit("PartGone", "M16", "The weldment is off the fixture and away."),
    bit("CycleDone", "M17", "One scan wide, at the end of a cycle."),
    bit("FlipArm", "M18", "Middle step of the alternating relay that flips BoomNext."),
    bit("ArcAtA", "M20", "Strike the torch for the pass taken at position A."),
    bit("ArcAtB", "M21", "Strike the torch for the pass taken at position B."),
    clock("PassA", "T10", "How long the A-side pass runs."),
    clock("PassB", "T11", "How long the B-side pass runs."),
    clock("BoomPass", "T12", "A boom's single pass, which is longer than a frame's. Tuned only.")
  ],
  STORE: [
    bit("RoomForFrame", "M40", "One of the two frame lanes has space in it."),
    bit("RoomForBoom", "M41", "One of the two boom lanes has space in it."),
    bit("BoomDue", "M46", "The booth is owed a boom next rather than a frame."),
    bit("HaveFrame", "M47", "There is a frame standing in one of the frame lanes."),
    bit("HaveBoom", "M48", "There is a boom standing in one of the boom lanes."),
    bit("TurnArm", "M49", "Middle step of the alternating relay that flips BoomDue."),
    // The portal's step chain. Up at the far end of the block on purpose: a
    // level coil written above these rungs would overwrite whatever the chain
    // latched last scan, and the portal would stop being a sequence.
    bit("StepPick", "M60", "Down on the outfeed, making vacuum."),
    bit("StepCarry", "M61", "Part in hand, travelling to the booth."),
    bit("StepLower", "M62", "Over the booth skid, coming down."),
    bit("StepRelease", "M63", "Down on the skid, breaking vacuum."),
    bit("StepHome", "M64", "Empty, travelling back to the store.")
  ],
  PAINT: [
    word("FilmTarget", "D40", "Microns of paint this part is specified for. Tuned only.")
  ],
  ASSY: [
    bit("Building", "M100", "A machine is being built on the jig."),
    bit("BoomIn", "M101", "The boom this machine is made of is on the jig. Drops the boom call."),
    bit("FrameIn", "M102", "The frame this machine is made of is on the jig. Drops the frame call."),
    bit("Released", "M104", "The finished machine has been rolled off to test."),
    clock("Settle", "T40", "A moment after loading, before the build starts."),
    clock("EngineIn", "T41", "How long the engine takes to come down."),
    clock("CabOn", "T42", "How long the cab takes to go on.")
  ],
  TEST: [
    bit("TruckCalled", "M130", "A lorry has been sent for and has not left yet."),
    clock("PumpUp", "T50", "How long the hydraulic pack takes to come up to pressure.")
  ],
  // The spine holds no state of its own at all. Every zone drive is a function
  // of that zone's eye and nothing else, which is the whole of what zero
  // pressure accumulation means.
  CONV: []
};
var WELD_PLAIN = [
  rung4("w-select", [[no4("BoomNext"), out4("SelectBoom")]]),
  // A cycle starts with the plant running, the outfeed clear, and a tip that can
  // still lay a pass.
  rung4("w-start", [[nc4("WeldOutfeedOccupied"), nc4("TorchTipWorn"), nc4("InCycle"), set3("InCycle")]]),
  // The jaws hold for the whole cycle and open as the release begins. Holding
  // them through the release looks harmless and is not: the fixture would pick
  // up the next blank on the scan the old part left, before the alternating
  // relay had flipped, and weld two of the same kind in a row.
  rung4("w-clamp", [[no4("InCycle"), nc4("WeldDone"), out4("Clamp")]]),
  // The two passes, timed on their own conditions rather than off the arc bits.
  // The order of these rungs is load bearing: the step latches are set *above*
  // the coils that read them, so the scan a pass finishes on is the scan the
  // torch goes out. Drive the timer from the arc bit instead and the arc bit is
  // a scan stale — the positioner starts rolling the weldment over with the arc
  // still lit, which is the one thing this fixture will not have.
  // K=13 covers the longest single pass on the fixture, which is the boom's.
  // A preset that only just covers it is a preset that sometimes cuts the arc a
  // scan early, and a pass left at 99 % is a seam the fixture will not release.
  rung4("w-t1", [[no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtA"), nc4("PassOneDone"), tmr3("PassA", 13)]]),
  rung4("w-p1", [[no4("PassA"), set3("PassOneDone")]]),
  rung4("w-t2", [
    [no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtB"), no4("PassOneDone"), nc4("WeldDone"), tmr3("PassB", 13)]
  ]),
  rung4("w-p2", [[no4("PassB"), set3("WeldDone")]]),
  rung4("w-arc1", [[no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtA"), nc4("PassOneDone"), out4("ArcAtA")]]),
  rung4("w-arc2", [
    [no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtB"), no4("PassOneDone"), nc4("WeldDone"), out4("ArcAtB")]
  ]),
  // One coil for the torch, fed from either pass. Two rungs both driving the
  // torch would be a double coil, and only the second would ever take effect.
  rung4("w-torch", [[no4("ArcAtA"), out4("Torch")], [no4("ArcAtB")]], [{ row: 0, col: 1 }]),
  // Roll it over, and keep the positioner turning through pass two: let it go
  // and it rolls straight back to A with the arc still lit.
  rung4("w-rotate", [[no4("PassOneDone"), nc4("WeldDone"), out4("RotatePositioner")]]),
  rung4("w-release", [[no4("WeldDone"), nc4("PartGone"), out4("Release")]]),
  rung4("w-gone", [[no4("WeldDone"), no4("WeldOutfeedOccupied"), set3("PartGone")]]),
  rung4("w-done", [
    [
      no4("PartGone"),
      out4("CycleDone"),
      rst3("PassA"),
      rst3("PassB"),
      rst3("InCycle"),
      rst3("PassOneDone"),
      rst3("WeldDone"),
      rst3("PartGone")
    ]
  ]),
  // Alternating relay: arm, clear, apply. Three rungs in this order flip
  // BoomNext exactly once per pulse; two cannot, because the second would see
  // the bit the first just wrote.
  rung4("w-alt-arm", [[no4("CycleDone"), nc4("BoomNext"), set3("FlipArm")]]),
  rung4("w-alt-clear", [[no4("CycleDone"), rst3("BoomNext")]]),
  rung4("w-alt-apply", [[no4("FlipArm"), set3("BoomNext"), rst3("FlipArm")]]),
  // The tip, changed when the field says so and the fixture is empty.
  rung4("w-tip", [[no4("TorchTipWorn"), nc4("InCycle"), out4("ChangeTip")]])
];
var WELD_TUNED = [
  rung4("w-select", [[no4("BoomNext"), out4("SelectBoom")]]),
  // No WeldOutfeedOccupied here. The plain program will not clamp a blank until
  // the last part has arrived at the store, three zones away — which is a second
  // and a half of travel plus a loader stroke that the fixture spends standing
  // empty. What the fixture actually needs is its own jaws free, and InCycle
  // already says that.
  rung4("w-start", [[nc4("TorchTipWorn"), nc4("InCycle"), set3("InCycle")]]),
  rung4("w-clamp", [[no4("InCycle"), nc4("WeldDone"), out4("Clamp")]]),
  // One timer per part. BoomNext is the selector, and the fixture latched it
  // when it clamped, so it is stable for the whole cycle.
  rung4("w-t1-f", [
    [no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtA"), nc4("BoomNext"), nc4("PassOneDone"), tmr3("PassA", 12)]
  ]),
  rung4("w-t1-b", [
    [no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtA"), no4("BoomNext"), nc4("PassOneDone"), tmr3("BoomPass", 13)]
  ]),
  rung4("w-p1", [[no4("PassA"), set3("PassOneDone")], [no4("BoomPass")]], [{ row: 0, col: 1 }]),
  // A boom is finished after that one pass, so it skips straight to the release
  // and never rolls the positioner over at all.
  rung4("w-b-done", [[no4("PassOneDone"), no4("BoomNext"), set3("WeldDone")]]),
  rung4("w-t2", [
    [
      no4("InCycle"),
      no4("FixtureClamped"),
      no4("PositionerAtB"),
      no4("PassOneDone"),
      nc4("BoomNext"),
      nc4("WeldDone"),
      tmr3("PassB", 12)
    ]
  ]),
  rung4("w-p2", [[no4("PassB"), set3("WeldDone")]]),
  rung4("w-arc1", [[no4("InCycle"), no4("FixtureClamped"), no4("PositionerAtA"), nc4("PassOneDone"), out4("ArcAtA")]]),
  rung4("w-arc2", [
    [
      no4("InCycle"),
      no4("FixtureClamped"),
      no4("PositionerAtB"),
      no4("PassOneDone"),
      nc4("BoomNext"),
      nc4("WeldDone"),
      out4("ArcAtB")
    ]
  ]),
  rung4("w-torch", [[no4("ArcAtA"), out4("Torch")], [no4("ArcAtB")]], [{ row: 0, col: 1 }]),
  rung4("w-rotate", [[no4("PassOneDone"), nc4("BoomNext"), nc4("WeldDone"), out4("RotatePositioner")]]),
  rung4("w-release", [[no4("WeldDone"), nc4("PartGone"), out4("Release")]]),
  // The cycle is over when the weldment is on the spine, which zone 1's eye says
  // the instant the roll-off lands it there. The plain program waits for the
  // store's own infeed instead — the same part, three zones and a loader stroke
  // later.
  //
  // The *edge*, not the level. Z1 is the one zone the fixture can see, and when
  // the spine is backed up there is already a part standing on it: a level
  // contact would call the cycle finished with the weldment still in the jaws,
  // and the next worn tip would then be changed on a loaded fixture.
  rung4("w-gone", [[no4("WeldDone"), re2("Z1Occupied"), set3("PartGone")]]),
  rung4("w-done", [
    [
      no4("PartGone"),
      out4("CycleDone"),
      rst3("PassA"),
      rst3("PassB"),
      rst3("BoomPass"),
      rst3("InCycle"),
      rst3("PassOneDone"),
      rst3("WeldDone"),
      rst3("PartGone")
    ]
  ]),
  rung4("w-alt-arm", [[no4("CycleDone"), nc4("BoomNext"), set3("FlipArm")]]),
  rung4("w-alt-clear", [[no4("CycleDone"), rst3("BoomNext")]]),
  rung4("w-alt-apply", [[no4("FlipArm"), set3("BoomNext"), rst3("FlipArm")]]),
  rung4("w-tip", [[no4("TorchTipWorn"), nc4("InCycle"), out4("ChangeTip")]])
];
var portalCycle = (lowerEarly) => [
  // Begin a pick: parked over the store, head up, something on the outfeed, and
  // nothing already in hand or in progress.
  rung4("por-pick", [
    [
      no4("PortalAtStore"),
      no4("PortalUp"),
      no4("PartAtStoreOutfeed"),
      nc4("PartHeld"),
      nc4("StepCarry"),
      nc4("StepLower"),
      nc4("StepRelease"),
      nc4("StepHome"),
      set3("StepPick")
    ]
  ]),
  rung4("por-got", [[no4("StepPick"), no4("PartHeld"), set3("StepCarry"), rst3("StepPick")]]),
  // Where the wait for the booth is spent. Held on the traverse step, the head
  // stays two meters up until the skid is clear and only then starts down, so
  // every changeover costs a full lower. Held on the set-down step instead, the
  // head is already on the skid when the booth goes idle and the only thing left
  // to do is break the vacuum — and it is safe, because the part is not placed
  // until the cups let go, which is what the interlock was ever guarding.
  lowerEarly ? rung4("por-there", [
    [no4("StepCarry"), no4("PortalAtBooth"), set3("StepLower"), rst3("StepCarry")]
  ]) : rung4("por-there", [
    [
      no4("StepCarry"),
      no4("PortalAtBooth"),
      nc4("PartAtBooth"),
      set3("StepLower"),
      rst3("StepCarry")
    ]
  ]),
  lowerEarly ? rung4("por-set-down", [
    [
      no4("StepLower"),
      no4("PortalDown"),
      nc4("PartAtBooth"),
      set3("StepRelease"),
      rst3("StepLower")
    ]
  ]) : rung4("por-set-down", [
    [no4("StepLower"), no4("PortalDown"), set3("StepRelease"), rst3("StepLower")]
  ]),
  // Vacuum off, head still down: the part is on the skid before the cups let go.
  rung4("por-let-go", [[no4("StepRelease"), nc4("PartHeld"), set3("StepHome"), rst3("StepRelease")]]),
  rung4("por-parked", [[no4("StepHome"), no4("PortalAtStore"), rst3("StepHome")]]),
  // Every step above, then every coil below. That order is not tidiness: on the
  // scan the head arrives over the booth, the step that starts lowering it and
  // the coil that is still driving the traverse both want to be right, and only
  // one of them can be. Put a coil above the step that clears it and the portal
  // sets off down the rail with its head coming down.
  rung4("por-run", [[no4("StepCarry"), no4("PortalUp"), out4("TravelToBooth")]]),
  rung4("por-home", [[no4("StepHome"), no4("PortalUp"), out4("TravelToStore")]]),
  rung4(
    "por-lower",
    [[no4("StepPick"), out4("LowerHead")], [no4("StepLower")], [no4("StepRelease")]],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 }
    ]
  ),
  rung4(
    "por-vac",
    [[no4("StepPick"), out4("Vacuum")], [no4("StepCarry")], [no4("StepLower")]],
    [
      { row: 0, col: 1 },
      { row: 1, col: 1 }
    ]
  )
];
var STORE_PLAIN = [
  rung4("s-lane", [[mov4("K1", "LoadLaneSelect"), mov4("K1", "PickLaneSelect")]]),
  rung4("s-load", [[no4("PartAtStoreInfeed"), cmp4("<", "Lane1Count", "K2"), out4("LoadIntoLane")]]),
  rung4("s-pick", [[nc4("PartAtStoreOutfeed"), cmp4(">", "Lane1Count", "K0"), out4("PickFromLane")]]),
  ...portalCycle(false)
];
var STORE_TUNED = [
  // Put away: the first lane of the pair that has room in it.
  rung4("s-put-f1", [[nc4("BoomAtStoreInfeed"), cmp4("<", "Lane1Count", "K2"), mov4("K1", "LoadLaneSelect")]]),
  rung4("s-put-f2", [[nc4("BoomAtStoreInfeed"), cmp4(">=", "Lane1Count", "K2"), mov4("K2", "LoadLaneSelect")]]),
  rung4("s-put-b1", [[no4("BoomAtStoreInfeed"), cmp4("<", "Lane3Count", "K2"), mov4("K3", "LoadLaneSelect")]]),
  rung4("s-put-b2", [[no4("BoomAtStoreInfeed"), cmp4(">=", "Lane3Count", "K2"), mov4("K4", "LoadLaneSelect")]]),
  rung4(
    "s-room-f",
    [
      [nc4("BoomAtStoreInfeed"), cmp4("<", "Lane1Count", "K2"), out4("RoomForFrame")],
      [nc4("BoomAtStoreInfeed"), cmp4("<", "Lane2Count", "K2")]
    ],
    [{ row: 0, col: 2 }]
  ),
  rung4(
    "s-room-b",
    [
      [no4("BoomAtStoreInfeed"), cmp4("<", "Lane3Count", "K2"), out4("RoomForBoom")],
      [no4("BoomAtStoreInfeed"), cmp4("<", "Lane4Count", "K2")]
    ],
    [{ row: 0, col: 2 }]
  ),
  // Both rows run from the rail. A branch row that starts half way along with
  // nothing to its left is not a branch, it is a dead row: power reaches a cell
  // through the rail or through a vertical link, and this one had neither.
  rung4(
    "s-load",
    [
      [no4("PartAtStoreInfeed"), no4("RoomForFrame"), out4("LoadIntoLane")],
      [no4("PartAtStoreInfeed"), no4("RoomForBoom")]
    ],
    [{ row: 0, col: 2 }]
  ),
  // Draw out: whichever type is due next, from the fuller lane of its pair.
  rung4("s-take-f1", [
    [nc4("BoomDue"), cmp4(">", "Lane1Count", "K0"), mov4("K1", "PickLaneSelect")]
  ]),
  rung4("s-take-f2", [
    [nc4("BoomDue"), cmp4("<=", "Lane1Count", "K0"), mov4("K2", "PickLaneSelect")]
  ]),
  rung4("s-take-b1", [
    [no4("BoomDue"), cmp4(">", "Lane3Count", "K0"), mov4("K3", "PickLaneSelect")]
  ]),
  rung4("s-take-b2", [
    [no4("BoomDue"), cmp4("<=", "Lane3Count", "K0"), mov4("K4", "PickLaneSelect")]
  ]),
  rung4(
    "s-have-f",
    [
      [nc4("BoomDue"), cmp4(">", "Lane1Count", "K0"), out4("HaveFrame")],
      [nc4("BoomDue"), cmp4(">", "Lane2Count", "K0")]
    ],
    [{ row: 0, col: 2 }]
  ),
  rung4(
    "s-have-b",
    [
      [no4("BoomDue"), cmp4(">", "Lane3Count", "K0"), out4("HaveBoom")],
      [no4("BoomDue"), cmp4(">", "Lane4Count", "K0")]
    ],
    [{ row: 0, col: 2 }]
  ),
  rung4(
    "s-pick",
    [
      [nc4("PartAtStoreOutfeed"), no4("HaveFrame"), out4("PickFromLane")],
      [nc4("PartAtStoreOutfeed"), no4("HaveBoom")]
    ],
    [{ row: 0, col: 2 }]
  ),
  // Turn about on the rising edge of a part landing on the outfeed. A level
  // contact cannot do this: it is true for as long as the part sits there, and
  // the relay would flip on every scan of it.
  rung4("s-alt-arm", [[re2("PartAtStoreOutfeed"), nc4("BoomDue"), set3("TurnArm")]]),
  rung4("s-alt-clear", [[re2("PartAtStoreOutfeed"), rst3("BoomDue")]]),
  rung4("s-alt-apply", [[no4("TurnArm"), set3("BoomDue"), rst3("TurnArm")]]),
  ...portalCycle(true)
];
var PAINT_PLAIN = [
  rung4("p-recipe", [[mov4("K2200", "HeaterCommand"), mov4("K4000", "GunFlowCommand")]]),
  rung4("p-drum", [[mov4("NextPaintColor", "DrumSelect")]]),
  // Spray above purge, so the purge rung below reads this scan's gun rather than
  // last scan's. The two must never be commanded together.
  rung4("p-spray", [
    [
      no4("PartAtBooth"),
      cmp4("=", "ColorInGun", "NextPaintColor"),
      cmp4("<", "FilmThickness", "K2400"),
      cmp4(">=", "BoothTemperature", "K1900"),
      out4("SprayGun")
    ]
  ]),
  rung4("p-purge", [[nc4("SprayGun"), cmp4("<>", "ColorInGun", "NextPaintColor"), out4("PurgeGun")]]),
  rung4("p-oven", [
    [
      no4("PartAtBooth"),
      cmp4("=", "ColorInGun", "NextPaintColor"),
      cmp4(">=", "FilmThickness", "K2400"),
      nc4("OvenFull"),
      nc4("PaintedLaneFull"),
      out4("OvenInfeed")
    ]
  ])
];
var PAINT_TUNED = [
  rung4("p-recipe", [[mov4("K2200", "HeaterCommand"), mov4("K4000", "GunFlowCommand")]]),
  rung4("p-drum", [[mov4("NextPaintColor", "DrumSelect")]]),
  // Two MOVs into one register is the value-selection idiom, not a double write:
  // each fires only on the scan its own rung conducts.
  rung4("p-target-f", [[nc4("BoomInBooth"), mov4("K2100", "FilmTarget")]]),
  rung4("p-target-b", [[no4("BoomInBooth"), mov4("K1500", "FilmTarget")]]),
  // Spray first, so the purge rung below reads this scan's gun rather than last
  // scan's. The two must never be commanded together.
  rung4("p-spray", [
    [
      no4("PartAtBooth"),
      cmp4("=", "ColorInGun", "NextPaintColor"),
      cmp4("<", "FilmThickness", "FilmTarget"),
      cmp4(">=", "BoothTemperature", "K1900"),
      out4("SprayGun")
    ]
  ]),
  rung4("p-purge", [[nc4("SprayGun"), cmp4("<>", "ColorInGun", "NextPaintColor"), out4("PurgeGun")]]),
  rung4("p-oven", [
    [
      no4("PartAtBooth"),
      cmp4("=", "ColorInGun", "NextPaintColor"),
      cmp4(">=", "FilmThickness", "FilmTarget"),
      nc4("OvenFull"),
      nc4("PaintedLaneFull"),
      out4("OvenInfeed")
    ]
  ])
];
var ASSEMBLY_PLAIN = [
  rung4("a-start", [[no4("FrameReady"), no4("BoomReady"), nc4("Building"), set3("Building")]]),
  // Both calls off one rung: an energized output passes power to its right, so
  // the frame and the boom are asked for together and the jig never sets out to
  // build half a machine.
  //
  // The calls stand until both parts are actually in, which FrameInJig and
  // BoomInJig report, rather than for a fixed window. A lane the sort is loading
  // into is a lane that is *moving*, and the jig cannot lift off a moving lane —
  // so a call that lasted one scan would silently miss, and the bench would
  // later be run with nothing on it.
  rung4("a-call", [[no4("Building"), nc4("FrameIn"), out4("CallFrame"), out4("CallBoom")]]),
  // One rung claims both, because this program only ever takes them together.
  // Two names for the two claims all the same: BoomIn is what the release
  // resets, and a bit that is set and never cleared is a bit that lies the
  // second time round.
  rung4("a-both", [
    [
      no4("Building"),
      cmp4(">", "FrameInJig", "K0"),
      cmp4(">", "BoomInJig", "K0"),
      set3("FrameIn"),
      set3("BoomIn")
    ]
  ]),
  rung4("a-loaded", [[no4("FrameIn"), tmr3("Settle", 1)]]),
  rung4("a-engine", [[no4("Settle"), nc4("EngineIn"), out4("LowerEngine")]]),
  rung4("a-engine-t", [[no4("Settle"), tmr3("EngineIn", 25)]]),
  rung4("a-cab", [[no4("EngineIn"), nc4("CabOn"), out4("FitCab")]]),
  rung4("a-cab-t", [[no4("EngineIn"), tmr3("CabOn", 20)]]),
  // NC on Released and MachineComplete for the same reason the pin rung carries
  // them: the scan after a machine is released the step timers are still
  // standing done and the jig is empty, so without them the bench runs with
  // nothing on it.
  rung4("a-prep", [[no4("CabOn"), nc4("BoomMadeUp"), nc4("MachineComplete"), nc4("Released"), out4("MakeUpBoom")]]),
  rung4("a-pin", [[no4("CabOn"), no4("BoomMadeUp"), nc4("MachineComplete"), nc4("Released"), out4("PinBoom")]]),
  rung4("a-release", [[no4("MachineComplete"), no4("TestBayClear"), out4("ReleaseToTest"), set3("Released")]]),
  rung4("a-reset", [
    [
      no4("Released"),
      nc4("MachineComplete"),
      rst3("Settle"),
      rst3("EngineIn"),
      rst3("CabOn"),
      rst3("Building"),
      rst3("FrameIn"),
      rst3("BoomIn"),
      rst3("Released")
    ]
  ])
];
var ASSEMBLY_TUNED = [
  rung4("a-start", [[no4("FrameReady"), nc4("Building"), set3("Building")]]),
  // The call stands until the frame is in the jig, which FrameInJig reports. The
  // lane has to be stopped for the jig to lift off it, and the sort runs that
  // same lane to take a part from the paddle, so a call that lasted one scan
  // would sooner or later be raised against a moving belt and quietly miss.
  rung4("a-call-f", [[no4("Building"), nc4("FrameIn"), out4("CallFrame")]]),
  rung4("a-got-f", [[no4("Building"), cmp4(">", "FrameInJig", "K0"), set3("FrameIn")]]),
  rung4("a-loaded", [[no4("FrameIn"), tmr3("Settle", 1)]]),
  // The call for a boom stands for the whole build, and only for a boom that
  // belongs to the same machine as the frame already in the jig: FrameInJig is
  // what the jig is holding, BoomColorReady what is at the head of the boom lane.
  rung4("a-call-b", [
    [no4("Building"), nc4("BoomIn"), cmp4("=", "BoomColorReady", "FrameInJig"), out4("CallBoom")]
  ]),
  rung4("a-have-b", [[no4("Building"), cmp4(">", "BoomInJig", "K0"), set3("BoomIn")]]),
  rung4("a-engine", [[no4("Settle"), nc4("EngineIn"), out4("LowerEngine")]]),
  rung4("a-engine-t", [[no4("Settle"), tmr3("EngineIn", 23)]]),
  rung4("a-cab", [[no4("EngineIn"), nc4("CabOn"), out4("FitCab")]]),
  rung4("a-cab-t", [[no4("EngineIn"), tmr3("CabOn", 19)]]),
  // The bench, from the moment there is a boom to put on it.
  rung4("a-prep", [[no4("BoomIn"), nc4("BoomMadeUp"), nc4("MachineComplete"), nc4("Released"), out4("MakeUpBoom")]]),
  rung4("a-pin", [[no4("CabOn"), no4("BoomMadeUp"), nc4("MachineComplete"), nc4("Released"), out4("PinBoom")]]),
  rung4("a-release", [[no4("MachineComplete"), no4("TestBayClear"), out4("ReleaseToTest"), set3("Released")]]),
  rung4("a-reset", [
    [
      no4("Released"),
      nc4("MachineComplete"),
      rst3("Settle"),
      rst3("EngineIn"),
      rst3("CabOn"),
      rst3("Building"),
      rst3("BoomIn"),
      rst3("FrameIn"),
      rst3("Released")
    ]
  ])
];
var TEST_PLAIN = [
  rung4("t-pump", [[no4("MachineAtTest"), nc4("TestPassed"), out4("HydraulicPump")]]),
  // NC on TestPassed so the timer clears the moment the test passes: the bay can
  // pull the next machine in on the same scan the last one drives off, and a
  // pressure timer still standing done would work the boom on a dead circuit.
  //
  // K=18 covers the 1.6 s the pack takes to come up with a tenth in hand. A
  // preset sized exactly to the pump is a rung that jams the first time anything
  // about the pack changes, which is a lesson the plant would rather teach in a
  // briefing than in a stack trace.
  rung4("t-pressure", [[no4("MachineAtTest"), nc4("TestPassed"), tmr3("PumpUp", 18)]]),
  rung4("t-cycle", [[no4("PumpUp"), nc4("TestPassed"), out4("FunctionTest")]]),
  rung4("t-dispatch", [[no4("TestPassed"), no4("YardSpace"), out4("Dispatch")]]),
  // Send for a lorry once there is nowhere left to put a machine …
  rung4("t-call", [[nc4("YardSpace"), set3("TruckCalled")]]),
  // … hold it on the dock while it loads …
  rung4("t-hold", [[no4("TruckCalled"), out4("CallTruck")]]),
  // … and let it go once the yard behind it is clear.
  rung4("t-release", [
    [no4("TruckAtDock"), cmp4("<=", "MachinesInYard", "K0"), rst3("TruckCalled")]
  ])
];
var TEST_TUNED = [
  rung4("t-pump", [[no4("MachineAtTest"), nc4("TestPassed"), out4("HydraulicPump")]]),
  rung4("t-pressure", [[no4("MachineAtTest"), nc4("TestPassed"), tmr3("PumpUp", 18)]]),
  rung4("t-cycle", [[no4("PumpUp"), nc4("TestPassed"), out4("FunctionTest")]]),
  rung4("t-dispatch", [[no4("TestPassed"), no4("YardSpace"), out4("Dispatch")]]),
  rung4("t-call", [[cmp4(">=", "MachinesInYard", "K3"), set3("TruckCalled")]]),
  rung4("t-hold", [[no4("TruckCalled"), out4("CallTruck")]]),
  rung4("t-release", [
    [no4("TruckAtDock"), cmp4("<=", "MachinesInYard", "K0"), rst3("TruckCalled")]
  ])
];
var CONV_PLAIN = [
  // Weld outfeed to the store, run as one belt while the infeed is clear.
  rung4("c-a1", [[nc4("Z3Occupied"), out4("Z1Drive")]]),
  rung4("c-a2", [[nc4("Z3Occupied"), out4("Z2Drive")]]),
  rung4("c-a3", [[nc4("Z3Occupied"), out4("Z3Drive")]]),
  // Oven discharge to the sort, likewise.
  rung4("c-b1", [[nc4("Z7Occupied"), out4("Z4Drive")]]),
  rung4("c-b2", [[nc4("Z7Occupied"), out4("Z5Drive")]]),
  rung4("c-b3", [[nc4("Z7Occupied"), out4("Z6Drive")]]),
  rung4("c-b4", [[nc4("Z7Occupied"), out4("Z7Drive")]]),
  // The sort reads the part it is holding and paddles it into its own lane. The
  // lane has to be turning to take it, so the paddle and the lane go together.
  rung4("c-sortf", [[no4("Z7Occupied"), nc4("BoomAtSort"), nc4("FrameLaneFull"), out4("DivertToFrameLane")]]),
  rung4("c-sortb", [[no4("Z7Occupied"), no4("BoomAtSort"), nc4("BoomLaneFull"), out4("DivertToBoomLane")]]),
  rung4("c-lanef", [[no4("DivertToFrameLane"), out4("Z8Drive")]]),
  rung4("c-laneb", [[no4("DivertToBoomLane"), out4("Z9Drive")]]),
  // Assembly out through test, and the dock apron.
  rung4("c-c1", [[nc4("Z11Occupied"), out4("Z10Drive")]]),
  rung4("c-c2", [[nc4("Z11Occupied"), out4("Z11Drive")]]),
  rung4("c-d1", [[nc4("Z12Occupied"), out4("Z12Drive")]])
];
var CONV_TUNED = [
  rung4("c-z1", [[nc4("Z1Occupied"), out4("Z1Drive")]]),
  rung4("c-z2", [[nc4("Z2Occupied"), out4("Z2Drive")]]),
  rung4("c-z3", [[nc4("Z3Occupied"), out4("Z3Drive")]]),
  rung4("c-z4", [[nc4("Z4Occupied"), out4("Z4Drive")]]),
  rung4("c-z5", [[nc4("Z5Occupied"), out4("Z5Drive")]]),
  rung4("c-z6", [[nc4("Z6Occupied"), out4("Z6Drive")]]),
  rung4("c-z7", [[nc4("Z7Occupied"), out4("Z7Drive")]]),
  rung4("c-sortf", [[no4("Z7Occupied"), nc4("BoomAtSort"), nc4("FrameLaneFull"), out4("DivertToFrameLane")]]),
  rung4("c-sortb", [[no4("Z7Occupied"), no4("BoomAtSort"), nc4("BoomLaneFull"), out4("DivertToBoomLane")]]),
  rung4("c-lanef", [[no4("DivertToFrameLane"), out4("Z8Drive")]]),
  rung4("c-laneb", [[no4("DivertToBoomLane"), out4("Z9Drive")]]),
  rung4("c-z10", [[nc4("Z10Occupied"), out4("Z10Drive")]]),
  rung4("c-z11", [[nc4("Z11Occupied"), out4("Z11Drive")]]),
  rung4("c-z12", [[nc4("Z12Occupied"), out4("Z12Drive")]])
];

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/factory-line-sections.ts
var LINE_SECTION_IDS = ["SUP", "WELD", "STORE", "PAINT", "ASSY", "TEST", "CONV"];
var LINE_TASKS = [
  { id: "MAIN", name: "MAIN", priority: 0, pous: [...LINE_SECTION_IDS] }
];
var SECTIONS = {
  SUP: {
    name: "SUPERVISOR",
    title: "Plant supervisor",
    tuned: SUP_PROGRAM,
    plain: SUP_PROGRAM,
    maxRungs: 8,
    brief: [
      "The program above the plant: an amber that says the line is backing up.",
      "",
      "## Sequence of operation",
      "1. Y1 LINE HELD lights on X10 WELD OUTFEED OCCUPIED, X22 PAINTED LANE FULL, or the",
      "   absence of X30 YARD SPACE.",
      "",
      "## Field notes",
      "- There is no plant start. Every station runs while the simulation runs and stops when",
      "  it stops, the way each cell on a real floor has its own controls rather than one",
      "  button for the building."
    ].join("\n")
  },
  WELD: {
    name: "SEC1_WELD",
    title: "Weld bay",
    tuned: WELD_TUNED,
    plain: WELD_PLAIN,
    maxRungs: 24,
    brief: [
      "One fixture, one torch, one positioner and two kinds of blank. Clamp, lay the seams,",
      "roll the weldment off onto Z1.",
      "",
      "## Sequence of operation",
      "1. A selector bit says which blank is next. Y6 SELECT BOOM follows it, and the fixture",
      "   latches the choice when it clamps.",
      "2. Y2 CLAMP holds for the whole cycle. X6 FIXTURE CLAMPED makes at 0.4 s.",
      "3. Y3 TORCH lays the first pass with the positioner at A, X7.",
      "4. A frame is rolled over on Y4 ROTATE POSITIONER and takes a second pass at B, X8. A",
      "   boom is finished after the first.",
      "5. Y5 RELEASE rolls it onto Z1 as soon as that zone is running and clear.",
      "6. The release flips M10, so the next blank is the other kind.",
      "",
      "## Interlocks and safety",
      "- The torch may not strike on an unclamped fixture, and may not strike while the",
      "  positioner is still turning.",
      "- Y7 CHANGE TIP needs an empty fixture. A tip changed on a loaded one is a jam."
    ].join("\n")
  },
  STORE: {
    name: "SEC2_STORE",
    title: "Rack store and portal",
    tuned: STORE_TUNED,
    plain: STORE_PLAIN,
    maxRungs: 34,
    brief: [
      "Four gravity lanes two deep, and the portal robot that feeds the booth off them. The",
      "one place on the line where parts can leave in a different order from the one they",
      "arrived in.",
      "",
      "## Sequence of operation",
      "1. Y8 LOAD INTO LANE takes whatever is standing on Z3 into the lane D13 selects.",
      "   Frames go to lanes 1 and 2, booms to lanes 3 and 4.",
      "2. Y9 PICK FROM LANE draws the front part of the lane D14 selects onto the outfeed.",
      "   The picker takes a frame, then a boom, turn about, so the two painted lanes stay",
      "   level and the two halves of a machine keep the same color.",
      "3. The portal parks over the store. It lowers, makes vacuum, lifts, travels to the",
      "   booth, lowers again and breaks vacuum onto the skid.",
      "",
      "## Interlocks and safety",
      "- The portal may not travel with its head down, and may not let go with it up.",
      "- The loader can only lift off Z3 while Z3 is stopped. A part cannot be picked off a",
      "  moving belt."
    ].join("\n")
  },
  PAINT: {
    name: "SEC3_PAINT",
    title: "Spray booth and cure oven",
    tuned: PAINT_TUNED,
    plain: PAINT_PLAIN,
    maxRungs: 14,
    brief: [
      "Blast, spray to a film spec, bake. The only section with analog work in it, and the",
      "one setting the plant pace.",
      "",
      "## Sequence of operation",
      "1. D2 HEATER COMMAND holds K=2200, which is 110 C, running or not. D3 GUN FLOW",
      "   COMMAND holds K=4000.",
      "2. Y14 SPRAY GUN runs until D1 FILM THICKNESS reaches the target for the part in the",
      "   booth: K=2100 for a frame, K=1500 for a boom, which X20 BOOM IN BOOTH selects.",
      "3. Y16 PURGE GUN flushes to waste whenever D9 COLOR IN GUN is not D8 NEXT PAINT",
      "   COLOR. It runs alongside a blast, so a changeover costs nothing.",
      "4. Y15 OVEN INFEED sends the part to a free rack. The bake is a function of the film",
      "   that went on it.",
      "",
      "## Interlocks and safety",
      "- The gun may never spray and purge at once.",
      "- Paint only cross-links between 90 and 130 C. A booth that drifts out of band during",
      "  the bake has already spoiled the finish."
    ].join("\n")
  },
  ASSY: {
    name: "SEC4_ASSEMBLY",
    title: "Final assembly",
    tuned: ASSEMBLY_TUNED,
    plain: ASSEMBLY_PLAIN,
    maxRungs: 20,
    brief: [
      "Where the two streams meet. A painted frame and a painted boom become a machine, and",
      "they have to be the same color, because they are two halves of one order line.",
      "",
      "## Sequence of operation",
      "1. A build starts on a frame off the frame lane. Y17 CALL FRAME stands until D16 FRAME",
      "   IN JIG says the frame is in the jig.",
      "2. Y18 CALL BOOM claims a boom whose color matches, and the bench runs it up on Y21",
      "   MAKE UP BOOM while the engine goes in.",
      "3. Y19 LOWER ENGINE, then Y20 FIT CAB, then Y22 PIN BOOM.",
      "4. Y23 RELEASE TO TEST rolls it onto Z10 when that zone is running and clear.",
      "",
      "## Interlocks and safety",
      "- No engine without a frame, no cab without the engine, no pin without the cab and a",
      "  boom made up on the bench.",
      "- A boom pinned to a frame in a different color is a jam. So is a jig left holding",
      "  half a machine for sixteen seconds.",
      "- A lane has to be stopped for the jig to lift off it, and running for the sort to",
      "  push into it. That is the same coil asked for two opposite things."
    ].join("\n")
  },
  TEST: {
    name: "SEC5_TEST",
    title: "Test bay and dock",
    tuned: TEST_TUNED,
    plain: TEST_PLAIN,
    maxRungs: 14,
    brief: [
      "Pump it up, work every function, drive it into the yard. Then get a lorry to the dock",
      "before the yard fills, because a full yard stops the line from the far end.",
      "",
      "## Sequence of operation",
      "1. Y24 HYDRAULIC PUMP runs while X28 MACHINE AT TEST is on. A timer at K=18 gives the",
      "   pack time to come up.",
      "2. Y25 FUNCTION TEST runs until X29 TEST PASSED.",
      "3. Y26 DISPATCH drives it onto Z12, with the pump dropped first.",
      "4. Y27 CALL TRUCK sends for a lorry and holds it on the dock while it loads.",
      "",
      "## Interlocks and safety",
      "- The function test may not run before the hydraulics are up.",
      "- The bay couples through a quick release, and a quick release dragged off the pad",
      "  under pressure comes away with the hose in it.",
      "",
      "## Field notes",
      "- A lorry takes ten seconds to arrive and the dock will not take another for a",
      "  rotation after one leaves. Everything about this station is a question of when."
    ].join("\n")
  },
  CONV: {
    name: "SEC6_CONVEYOR",
    title: "Zoned conveyor",
    tuned: CONV_TUNED,
    plain: CONV_PLAIN,
    maxRungs: 20,
    brief: [
      "Twelve zones of zero pressure accumulation, one photo-eye and one drive on each, and",
      "the diverter at the sort that reads a part and sends it down its own lane.",
      "",
      "## Sequence of operation",
      "1. Each zone drive runs its own belt. A part only enters a zone while that zone is",
      "   running and clear, so a program does not push parts along the spine, it decides",
      "   which stretches of belt are turning.",
      "2. At the sort, X44 BOOM AT SORT says what is standing on Z7. Y40 and Y41 paddle it",
      "   into the frame lane or the boom lane.",
      "3. D18 PARTS ON SPINE and D19 BLOCKED AT ZONE are gauges. D19 names the zone at the",
      "   head of the queue, which is the station holding the line up.",
      "",
      "## Interlocks and safety",
      "- Nothing faults. A drive called with a full zone in front simply turns under a part",
      "  that is going nowhere.",
      "- Both paddles at once is a genuine crash: the part goes between the lanes.",
      "- A lane has to be turning to take a part from the paddle, so a divert is two coils."
    ].join("\n")
  }
};
function lineSections(opts) {
  const open = new Set(opts.open);
  return LINE_SECTION_IDS.map((id) => {
    const def = SECTIONS[id];
    const editable = open.has(id);
    const program = editable ? opts.seedPlain ? def.plain : void 0 : def.tuned;
    const vars = program ? LINE_VARS[id] : void 0;
    return {
      id,
      name: def.name,
      title: def.title,
      editable,
      ...program ? { program } : {},
      ...vars && vars.length > 0 ? { vars: vars.map((v2) => ({ ...v2 })) } : {},
      ...editable ? { maxRungs: def.maxRungs } : {},
      owns: [...LINE_OWNS[id]],
      brief: def.brief
    };
  });
}
function lineProject(sections) {
  const pous = LINE_SECTION_IDS.map((id) => {
    const vars = LINE_VARS[id];
    return {
      id,
      name: SECTIONS[id].name,
      rungs: id === "SUP" ? SUP_PROGRAM : sections[id] ?? SECTIONS[id].tuned,
      ...vars && vars.length > 0 ? { vars: vars.map((v2) => ({ ...v2 })) } : {}
    };
  });
  const project = {
    pous,
    tasks: LINE_TASKS.map((task) => ({ ...task }))
  };
  return resolveProject({ symbols: "optional", devices: LINE_DEVICES }, project).project;
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/48-factory-weld.ts
var factoryWeld = {
  kind: "ladder",
  slug: "factory-weld",
  title: "Excavator Line: The Weld Bay",
  difficulty: "hard",
  order: 48,
  category: "factory",
  summary: "A new floor, and one bay of it is yours. Sequence the fixture, alternate the mix, and stop welding every boom twice.",
  briefing: [
    "A bigger plant than the one you commissioned, and a real one. Fifty five metres of shop",
    "with a zoned conveyor running the length of it, a rack store, a portal robot over the",
    "aisle, a spray booth with its own cure oven, and a dock with a haulier who will not wait",
    "for ever. Seven programs run it. Six of them ship working and are open for you to read.",
    "",
    "The seventh is the weld bay, and it is empty. Everything on this line starts here: two",
    "kinds of blank go into one fixture, and what comes out of it decides what every other",
    "section spends its day doing.",
    "",
    "## Sections and tasks",
    "- SEC1_WELD is yours. The other six are read only.",
    "- All seven run from one task, MAIN, every scan, in the order the tree shows. The six",
    "  stations decide what they want and SEC6_CONVEYOR then moves everything, which is why",
    "  the spine is scanned last.",
    "- You own Y2 to Y7, M10 to M39, T10 to T19, C10 to C19 and D20 to D29. Writing anything",
    "  else is a validation error.",
    "",
    "## Equipment",
    "- X4 FRAME BLANK READY and X5 BOOM BLANK READY. Both are always on: the blanks are",
    "  stacked at the shop door and the shop never runs out of either.",
    "- Y6 SELECT BOOM picks which one the fixture loads. Off is a frame, on is a boom. The",
    "  fixture latches the choice at the moment it clamps, so moving it mid cycle is safe",
    "  and pointless.",
    "- Y2 CLAMP and X6 FIXTURE CLAMPED. The jaws take 0.4 s to make.",
    "- Y3 TORCH. Y4 ROTATE POSITIONER, with X7 POSITIONER AT A and X8 POSITIONER AT B. The",
    "  roll over takes 0.45 s each way.",
    "- Y5 RELEASE rolls the finished weldment out onto Z1, the first zone of the spine.",
    "- X9 TORCH TIP WORN and Y7 CHANGE TIP. A change takes 3 s.",
    "- X32 Z1 WELD OUTFEED is the eye on your own outfeed zone. X10 WELD OUTFEED OCCUPIED is",
    "  a different signal: it is the store infeed, three zones further down the line.",
    "",
    "## Sequence of operation",
    "1. Pick the next blank on Y6 and start a cycle. Frames and booms strictly turn about,",
    "   because final assembly needs one of each and a bay that runs whichever part is",
    "   quicker fills the rack with booms and starves the jig.",
    "2. Y2 CLAMP, and hold it for the whole cycle. Wait for X6.",
    "3. Lay the first pass with the positioner at A. A frame takes 1.1 s, a boom 1.2 s.",
    "4. A frame then rolls over on Y4 and takes a second pass at B.",
    "   a. A boom does not. It is finished after the first pass and goes straight out.",
    "5. Y5 RELEASE, until the weldment is on the spine.",
    "6. Flip the selector, so the next blank is the other kind.",
    "7. When X9 says the tip is worn, change it on Y7 with the fixture empty.",
    "",
    "## Interlocks and safety",
    "- The torch may only strike on a clamped fixture, and only with the positioner settled",
    "  at A or at B. An arc lit while the weldment is still turning is a jam.",
    "- The fixture may not be released part way through its passes, and may not be opened",
    "  with a seam half welded.",
    "- Y7 CHANGE TIP needs an empty fixture. A tip changed with a part in the jaws is a jam.",
    "- A worn tip is judged when a new weldment is started, never mid part. The part in the",
    "  jaws is always finished, and the check falls on the next one to go in.",
    "",
    "## Field notes",
    "- A contact tip is good for eight passes. A frame spends two of them and a boom one.",
    "  Nothing in the field says how many are left, only that they have run out, so counting",
    "  your own work is the only way to change a tip before it stops the bay.",
    "- Running a second pass over a boom does not damage it and does not cost a tip pass.",
    "  The seam is already laid, so the arc re-melts a cap that was sound. It costs exactly",
    "  what it looks like it costs, which is 1.75 s of fixture time on every boom the shop",
    "  makes, and the fixture is the first machine on the line.",
    "- Z1 has to be running and clear to take a weldment. If the spine is backed up the",
    "  release simply waits, holding the part in the jaws. Nothing breaks and nothing drops.",
    "- Waiting for X10 before starting the next blank is safe, obvious, and costs the bay a",
    "  second and a half of travel plus a loader stroke on every part. Your own outfeed eye",
    "  says the same thing sooner.",
    "- Watch D19 BLOCKED AT ZONE on the panel. It names the zone at the head of the queue,",
    "  which is the station holding the line up. Early on that will be you.",
    "",
    "## Acceptance",
    "- Frames and booms leave the bay strictly turn about, starting with a frame.",
    "- A frame is welded in two passes with a roll over between them.",
    "- A boom is welded in one. Giving it two is not a fault and the bay will still pass,",
    "  but every scenario here is timed and a bay that welds every boom twice is a bay that",
    "  scores badly on all three.",
    "- The torch never strikes on an open fixture or a moving positioner.",
    "- The tip is changed before it stops the bay, and never with a part in the fixture.",
    "- Left running, the line welds, paints, marries and ships machines with nothing jammed,",
    "  blocked, starved or scrapped."
  ].join("\n"),
  hints: [
    "Build it as a step chain, one latch per step, and put every step rung above every coil rung. The scan a pass finishes on is the scan the torch has to go out, and a coil written above the step that clears it acts on a latch that is a scan stale.",
    'Two timers rather than one is what separates the two parts: a frame timer gated on the selector being off and a boom timer gated on it being on, both feeding the same "first pass done" latch through a vertical link. Then one more rung that says a boom is finished at that point, and the second pass and the rotation never happen for it.',
    "The alternating relay is three rungs and the order matters: arm on the release pulse with the selector clear, clear the selector, then apply the arm. Two rungs cannot do it, because the second would see the bit the first just wrote.",
    "If the bay stalls after a few parts, look at the tip. X9 comes on and stays on, and a start rung that ignores it will try to strike a new weldment on a worn tip. The change rung needs the fixture empty, which is the same latch your start rung uses.",
    "If the fixture jams changing a tip on a loaded part, the cycle-finished rung is reading Z1 as a level. When the spine is backed up there is already a part standing there, so the level is true before yours has left. Use the rising edge of the eye."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "M10", label: "Next blank is a boom", note: "drives Y6; flip it once per release" },
    { address: "M11", label: "Cycle in progress", note: "suggested; you own M10 to M39" },
    { address: "T10", label: "Seam timer", note: "K=12 is 1.2 s; you own T10 to T19" }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  pous: lineSections({ open: ["WELD"] }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  // The six sections you are not writing are written in names, so the symbol
  // picker on any device field offers the plant's own vocabulary. `optional`
  // rather than `required`: an address still resolves to itself, so nothing
  // saved against this puzzle before symbols existed has to be rewritten.
  symbols: "optional",
  scenarios: [
    {
      name: "A frame, then a boom",
      description: "The two parts are not the same job, and the tip is what keeps the score.",
      steps: [
        {
          label: "The fixture clamps the first blank",
          holdMs: 3e3,
          until: { bits: { X6: true } },
          expect: { Y2: true },
          expectMachine: { weldPart: "f", jam: false }
        },
        {
          label: "The frame is rolled over for its second pass",
          holdMs: 6e3,
          until: { bits: { X8: true } },
          expectMachine: { jam: false }
        },
        {
          label: "It comes off the fixture onto the spine, two passes of tip life spent",
          holdMs: 6e3,
          until: { machine: { welded: 1 } },
          expectMachine: { jam: false, tipPasses: 2 }
        },
        {
          label: "The next blank is a boom",
          holdMs: 5e3,
          until: { machine: { weldPart: "b" } },
          expectMachine: { jam: false }
        },
        {
          label: "And a boom costs one pass, not two",
          holdMs: 6e3,
          until: { machine: { welded: 2 } },
          expectMachine: { jam: false, tipPasses: 3 }
        }
      ],
      // 5.55 s for the canonical bay. A boom given the frame treatment takes
      // 9.15 s to reach the same point, which is past the taper entirely.
      parMs: 5800
    },
    {
      name: "The tip is a consumable",
      description: "Eight passes, no gauge, and a bay that stops if you let it run out.",
      steps: [
        {
          label: "Run on until the first tip change, with the fixture empty for it",
          holdMs: 6e4,
          until: { machine: { tipChanges: 1 } },
          expectMachine: { jam: false, weldPart: "" }
        },
        {
          label: "And the bay keeps welding afterwards",
          holdMs: 6e4,
          until: { machine: { welded: 12 } },
          expectMachine: { jam: false, blocked: false }
        }
      ],
      parMs: 41500
    },
    {
      name: "A run off the line",
      description: "The bay feeds a plant. Three complete machines, nothing scrapped.",
      steps: [
        {
          label: "Three excavators are welded, painted, married up, tested and driven off",
          holdMs: 12e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // Calibrated against the canonical bay, which reaches three machines in
      // 47.4 s. A fixture that waits for the store before starting its next
      // blank still finishes, and finishes 11 s late.
      parMs: 49500
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/49-factory-conveyor.ts
var factoryConveyor = {
  kind: "ladder",
  slug: "factory-conveyor",
  title: "Excavator Line: The Conveyor",
  difficulty: "hard",
  order: 49,
  category: "factory",
  summary: "Twelve zones of accumulating conveyor and one diverter. Decide which belts are turning, and which have to stop.",
  briefing: [
    "The line is fifty five metres long and nothing on it moves on its own. Between the weld",
    "bay and the dock there are twelve zones of roller conveyor, each with one photo-eye and",
    "one drive, and a diverter half way along that has to tell a frame from a boom.",
    "",
    "All six stations ship working. The conveyor is empty, so at the moment the weld bay has",
    "nowhere to put a weldment and everything downstream of it is standing idle.",
    "",
    "## Sections and tasks",
    "- SEC6_CONVEYOR is yours. The other six are read only.",
    "- All seven run from one task, MAIN, every scan. The spine is scanned last, after the six",
    "  stations have decided what they want.",
    "- You own Y28 to Y41, M160 to M199, T60 to T69, C60 to C69 and D80 to D99.",
    "",
    "## Equipment",
    "- Twelve zones, in the order a part travels them. Z1 to Z3 carry bare steel from the weld",
    "  bay to the rack store. Z4 to Z7 carry painted parts from the cure oven down to the sort.",
    "  Z8 and Z9 are the two painted lanes into final assembly. Z10 to Z12 take finished",
    "  machines out through the test bay to the dock apron.",
    "- Each zone has an eye and a drive: X32 and Y28 are Z1, X33 and Y29 are Z2, and so on in",
    "  step up to X43 and Y39 for Z12.",
    "- Z8 and Z9 hold three parts each. Every other zone holds one.",
    "- At the sort: X44 BOOM AT SORT reads what is standing on Z7, X45 and X46 say the frame",
    "  lane and the boom lane are full, and Y40 and Y41 are the two paddles.",
    "- D18 PARTS ON SPINE and D19 BLOCKED AT ZONE are gauges, not commands.",
    "",
    "## Sequence of operation",
    "1. Run each zone so that parts move down the line and queue up behind whatever is in",
    "   their way. A zone takes the part behind it only while that zone is running and clear.",
    "2. At the sort, read X44 and paddle the part into its own lane on Y40 or Y41.",
    "3. Stop a zone when the station on the end of it is lifting a part off.",
    "",
    "## Interlocks and safety",
    "- Both paddles at once is a crash. The part goes into the gap between the lanes.",
    "- A frame paddled into the boom lane, or a boom into the frame lane, is a crash too. The",
    "  jig calls for a boom, gets a frame, and the two streams drift a machine apart.",
    "- Nothing else on the spine faults. A drive called into an occupied zone simply turns",
    "  under a part that is going nowhere, which costs seconds and breaks nothing.",
    "",
    "## Field notes",
    "- You cannot pick a part off a moving belt. The store loader lifting off Z3, the jig",
    "  calling a part off a painted lane, and the test bay taking a machine off Z11 all need",
    "  that zone stopped. A spine that runs every belt all the time never delivers anything at",
    "  all, and it will look like it is working.",
    "- The paddle at the sort needs the lane it is pushing into to be turning to take the",
    "  part, while the jig needs that same lane stopped to lift one off it. That is one coil",
    "  asked for two opposite things, and sequencing it is the sort of whole problem.",
    "- A zone advance takes 0.5 s and the paddle 0.4 s.",
    "- D19 names the furthest downstream zone that cannot move on, which is the front of the",
    "  queue and therefore the station holding the line up. Zero means the spine is flowing.",
    "- Interlocking a whole run on the station at the end of it is sound and understandable,",
    "  and it holds up a part three zones back that had a clear road in front of it.",
    "",
    "## Acceptance",
    "- Parts travel the whole line: welded, stored, painted, sorted, married, tested, dispatched.",
    "- Frames go down the frame lane and booms down the boom lane, every time.",
    "- Both paddles are never called together.",
    "- With the yard full and no lorry due, the line backs up onto the spine without jamming,",
    "  and clears itself once the lorry has been and gone."
  ].join("\n"),
  hints: [
    "Start with one rung per zone and the simplest rule that can work: run this belt while this zone is clear. That is an NC contact on the zone eye driving the zone drive, twelve times over. A zone with nothing on it pulls in whatever is behind it and then stops, which is exactly what accumulation is.",
    "That rule is also what stops the belt at the right moment. A zone holding a part has its own eye made, so its drive is already off, and the station on the end of it can lift the part away. You do not need a separate rung to stop a zone for a station.",
    "The two painted lanes are the exception and cannot follow the rule, because they hold three parts and their eye reads occupied rather than full. Run each lane only while you are paddling into it, and it will be stopped every other moment, which is when the jig wants it.",
    "The sort is two coils per direction, not one. Raise the paddle and run the lane it pushes into, together, off the same rung: a paddle raised against a dead lane leaves the part standing on Z7 for ever.",
    "X45 and X46 say a lane is full. Divert into a full lane and the paddle strokes against a lane that cannot take the part, so put them in series with their own paddle."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "D18", label: "Parts on spine", note: "read only, a gauge for the whole line" },
    { address: "D19", label: "Blocked at zone", note: "read only; 0 while the spine is flowing" }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  pous: lineSections({ open: ["CONV"] }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  symbols: "optional",
  // The pools are exactly the block SEC6_CONVEYOR owns. They have to be: `owns`
  // is still in force here, so a variable allocated outside it would be a
  // declaration the player is not allowed to write to, and the error would
  // arrive on a rung rather than on the declaration that caused it.
  memoryPools: { bool: "M160-M199", int: "D80-D99", timer: "T60-T69", counter: "C60-C69" },
  // The spine is the one section big enough to be worth splitting up, so this is
  // where programs of the player's own first make sense. `owns` cannot fence a
  // section the puzzle has never heard of, so the actuators are fenced at the
  // program boundary instead: the whole submission may drive the twelve zone
  // drives and the two paddles, and nothing else on the plant.
  pouAuthoring: "player",
  maxPous: 8,
  writableOutputs: ["Y28-Y41"],
  scenarios: [
    {
      name: "A part reaches the booth",
      description: "Run A end to end: the weld bay can let go, and the store can lift a part off a stopped belt.",
      steps: [
        {
          label: "The weld bay rolls its first weldment onto Z1",
          holdMs: 8e3,
          until: { machine: { welded: 1 } },
          expectMachine: { jam: false }
        },
        {
          label: "It travels the run and the loader stacks it into the rack",
          holdMs: 1e4,
          until: { machine: { lane0: "f" } },
          expectMachine: { jam: false, blocked: false }
        },
        {
          label: "The portal takes it to the booth and the gun starts on it",
          holdMs: 12e3,
          until: { machine: { sprayed: 1 } },
          expectMachine: { jam: false, blocked: false }
        }
      ],
      // 10.85 s for the canonical spine. Calibrated to catch a spine that stalls
      // parts needlessly; `CONV_PLAIN` reaches this milestone on the same scan.
      parMs: 11400
    },
    {
      name: "The sort keeps the two streams apart",
      description: "Painted parts come off the oven mixed and have to leave the sort separated.",
      steps: [
        {
          label: "Three excavators are built, so six parts have been through the sort",
          holdMs: 14e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      parMs: 49800
    },
    {
      name: "The yard fills and the queue grows backwards",
      description: "Six machines in the yard and a haulier who has just left. The line has nowhere to put anything.",
      // Mid shift with the haulier late: the rack is full, both painted lanes are
      // loaded, two finished machines are standing on the outfeed run and the
      // yard has no space. The dock apron cannot discharge, so the test bay
      // cannot dispatch, so the jig cannot release, and the line goes down from
      // the far end.
      //
      // Counters and buffers only, per the `initialMachine` contract: nothing
      // here describes an actuator part way through a move. Starting the run from
      // an *empty* line with a full yard does nothing at all, which is worth
      // knowing before writing another scenario like this one. The first part
      // does not reach the test bay for forty seconds, by which time the lorry
      // has been and gone.
      initialMachine: {
        yard: 6,
        truckState: "away",
        truckT: 0,
        lane0: "ff",
        lane1: "ff",
        lane2: "bb",
        lane3: "bb",
        laneF: "11",
        laneB: "11",
        z10: "m",
        z11: "m"
      },
      steps: [
        {
          label: "With the yard already full and the rack backed up",
          holdMs: 1e3
        },
        {
          label: "The queue grows out onto the spine, seven parts standing on it, and nothing crashes",
          holdMs: 6e4,
          until: { analog: { D18: { min: 7 } } },
          expectMachine: { jam: false, blocked: false, starved: false }
        },
        {
          label: "The lorry comes, the yard empties and the line picks itself back up",
          holdMs: 9e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      parMs: 39200
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/50-factory-handling.ts
var factoryHandling = {
  kind: "ladder",
  slug: "factory-handling",
  title: "Excavator Line: The Rack Store",
  difficulty: "hard",
  order: 50,
  category: "factory",
  summary: "Four gravity lanes and a portal robot over the aisle. The one place on the line where parts can leave in a different order from the one they arrived in.",
  briefing: [
    "Between the weld bay and the spray booth there is a rack, and the rack is the only thing",
    "on this line with a memory. Everything else takes the part in front of it. The store can",
    "put a part away in one of four places and draw from whichever of the four it likes, and",
    "that choice is what decides which part the booth is offered next.",
    "",
    "Over the aisle in front of the rack runs the portal robot: a gantry on a rail with a",
    "vacuum head hanging under it. It is the only way a part gets from the rack to the booth",
    "skid, and every rule on it is a rule a real gantry has.",
    "",
    "## Sections and tasks",
    "- SEC2_STORE is yours. The other six are read only.",
    "- All seven run from one task, MAIN, every scan. The spine is scanned last, after the six",
    "  stations have decided what they want.",
    "- You own Y8 to Y13, D13, D14, M40 to M69, T20 to T29, C20 to C29 and D30 to D39.",
    "",
    "## Equipment",
    "- Four gravity lanes, numbered 1 to 4, each two parts deep. D4 to D7 count what is",
    "  standing in them. A lane is a queue: what goes in first comes out first.",
    "- Y8 LOAD INTO LANE takes whatever is standing on the store infeed into the lane D13",
    "  selects. X11 PART AT STORE INFEED says there is something to take, and X12 BOOM AT",
    "  STORE INFEED says what it is.",
    "- Y9 PICK FROM LANE draws the front part of the lane D14 selects onto the outfeed. X13",
    "  PART AT STORE OUTFEED says the outfeed is occupied. Both strokes take 0.7 s.",
    "- The portal: Y10 TRAVEL TO BOOTH and Y11 TRAVEL TO STORE, with X14 PORTAL AT STORE and",
    "  X15 PORTAL AT BOOTH. Y12 LOWER HEAD, with X16 PORTAL DOWN and X17 PORTAL UP. Y13",
    "  VACUUM, with X18 PART HELD. Travel takes 0.55 s, the head 0.22 s and the cups 0.15 s.",
    "- X19 PART AT BOOTH says the skid under the head at the booth end is loaded.",
    "",
    "## Sequence of operation",
    "1. Put away whatever arrives on the infeed. Write the lane number into D13 first, then",
    "   stroke Y8.",
    "2. Draw the part the booth should have next onto the outfeed. Write the lane number into",
    "   D14, then stroke Y9.",
    "3. The portal parks over the store. Lower the head, make vacuum, lift, travel to the",
    "   booth, lower again, and break vacuum to set the part on the skid.",
    "4. Travel home empty and wait for the next one.",
    "",
    "## Interlocks and safety",
    "- The portal may not travel with its head down. The head hangs below the rail and the",
    "  rail is not the only thing in the aisle.",
    "- The portal may not let go with its head up. The part is then two meters over the floor.",
    "- The head may only be lowered at one end of the rail or the other, never half way.",
    "- Setting a part down on a skid that is still loaded is a crash. X19 says whether it is.",
    "- Stacking into a lane that is already two deep is a crash, and so is naming a lane",
    "  outside 1 to 4.",
    "",
    "## Field notes",
    "- A stroke against nothing is not a crash. The loader pushing an empty infeed and the",
    "  picker drawing from an empty lane both simply come back with nothing.",
    "- The loader lifts a part off Z3, so Z3 has to be stopped for it. The spine handles that",
    "  on its own: a zone holding a part has its drive off already.",
    "- Final assembly needs a frame and a boom of the same color, and a part is colored when",
    "  it is sprayed. So the order you feed the booth is the order the machines are built in.",
    "  Feed two of the same kind in a row and the two painted lanes drift a machine apart. No",
    "  program downstream can put that right, because by then the mistake is an hour old.",
    "- The weld bay hands over frames and booms turn about, so a rack run as a single queue",
    "  is usually right. Usually. A shift does not always start with an empty rack.",
    "- Four lanes two deep is eight parts of buffer instead of two, which is a booth that",
    "  keeps spraying right through a tip change in the weld bay.",
    "- The wait for the booth can be spent with the head already down on the skid, since a",
    "  part is not placed until the cups let go.",
    "",
    "## Acceptance",
    "- Parts reach the booth skid, and the line welds, paints, marries and ships machines.",
    "- The portal never travels with its head down and never lets go with it up.",
    "- Nothing is stacked into a full lane and nothing is set down on a loaded skid.",
    "- A shift that starts with two frames already in the rack still builds machines out of",
    "  one frame and one boom each, with nothing starved and nothing scrapped."
  ].join("\n"),
  hints: [
    'Write the lane number before you stroke. A MOV into D13 and a MOV into D14 on rungs of their own, each gated on the condition that picks that lane, and the strokes below them reading nothing but "is there something to move".',
    "Several MOVs into one register is the value-selection idiom, not a double coil: each one fires only on the scan its own rung conducts. Four rungs choosing a load lane and four choosing a pick lane is a perfectly ordinary way to write this.",
    'Sort on X12. A frame belongs in lane 1 or lane 2 and a boom in lane 3 or lane 4, and the rule for which of the pair is "the first one with room in it", which is a compare against D4 to D7.',
    "Draw out turn about: a frame, then a boom, then a frame. That needs a relay that flips once per part drawn, and the pulse to flip it on is the rising edge of X13, not the level. A level contact is true for as long as the part stands there and would flip the relay every scan.",
    "Build the portal as a step chain, one latch per step, with every step rung above every coil rung. Fence its latches at the far end of your block and let nothing else touch them: a level OUT coil written above the chain overwrites whatever the chain latched on the scan before, and the portal quietly stops being a sequence."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "M46", label: "Next part out is a boom", note: "suggested; flip it once per pick" },
    { address: "M60", label: "Portal step 1", note: "suggested: fence the portal chain in M60 to M64" },
    { address: "D30", label: "Working register", note: "you own D30 to D39" }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  pous: lineSections({ open: ["STORE"] }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  symbols: "optional",
  scenarios: [
    {
      name: "The first part reaches the booth",
      description: "Rack in, rack out, and a gantry that has to obey both of its interlocks.",
      steps: [
        {
          label: "The weld bay rolls its first weldment onto the spine",
          holdMs: 8e3,
          until: { machine: { welded: 1 } },
          expectMachine: { jam: false }
        },
        {
          label: "It travels the run and arrives on the store infeed",
          holdMs: 1e4,
          until: { bits: { X11: true } },
          expectMachine: { jam: false, blocked: false }
        },
        {
          label: "The loader stacks it and the picker draws it back out onto the outfeed",
          holdMs: 1e4,
          until: { bits: { X13: true } },
          expectMachine: { jam: false, blocked: false }
        },
        {
          label: "The portal lifts it, crosses the aisle and sets it on the booth skid",
          holdMs: 1e4,
          until: { bits: { X19: true } },
          expectMachine: { jam: false, blocked: false }
        }
      ],
      // 7.65 s for the canonical store. A portal that waits for the booth with
      // its head still up reaches the same point about a lift later.
      parMs: 8100
    },
    {
      name: "A run off the line",
      description: "The store feeds a plant. Three complete machines, nothing scrapped.",
      steps: [
        {
          label: "Three excavators are welded, stored, painted, married up and driven off",
          holdMs: 14e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 47.4 s for the canonical store, and a one-lane rack reaches it on the
      // same scan. That is the store's measured lever, and it is zero.
      parMs: 49e3
    },
    {
      name: "A rack left out of order",
      description: "The shift before left two frames standing in lane 1. A queue feeds three frames in a row on the back of it.",
      // Counters and buffers only, per the `initialMachine` contract. Two parts
      // in one lane is the plainest disturbance a real rack has, and it is the
      // only thing on this line that can put the mix out: everything else hands
      // over strictly turn about.
      //
      // The damage is not immediate and that is the point. The first two frames
      // are sprayed as one machine's worth, the frame lane runs one part ahead
      // of the boom lane from then on, and the jig is holding a frame it can
      // never marry about forty seconds after the mistake was made.
      initialMachine: { lane0: "ff" },
      steps: [
        {
          label: "With two frames already in the rack",
          holdMs: 1e3
        },
        {
          label: "Both of them go through the booth, and the jig is never handed two frames",
          holdMs: 14e4,
          until: { machine: { shipped: 2 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        },
        {
          label: "And the line keeps its mix afterwards",
          holdMs: 14e4,
          until: { machine: { shipped: 4 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 52.85 s for the canonical store. A rack run as one queue never reaches
      // the first milestone at all: the frame lane fills, the jig holds a frame
      // it can never marry, and the line stands.
      parMs: 55500
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/51-factory-paint.ts
var factoryPaint = {
  kind: "ladder",
  slug: "factory-paint",
  title: "Excavator Line: The Paint Shop",
  difficulty: "hard",
  order: 51,
  category: "factory",
  summary: "Blast, spray to a film spec, bake. Hold the cure band, give each part its own recipe, and change color without stopping.",
  briefing: [
    "Two machines in one cell. The spray booth blasts a part, coats it and hands it to the",
    "cure oven, which has two racks of its own so the next part can be sprayed while the last",
    "one bakes. One heater and one duct feed both chambers.",
    "",
    "This is the only station on the line with analog work in it, and it is the station the",
    "rest of the plant waits for. Everything here is a number: a temperature that has to stay",
    "inside a band, a film thickness that has to land inside a window, and a drum number that",
    "has to match what is actually in the gun.",
    "",
    "## Sections and tasks",
    "- SEC3_PAINT is yours. The other six are read only.",
    "- All seven run from one task, MAIN, every scan. The spine is scanned last, after the six",
    "  stations have decided what they want.",
    "- You own Y14 to Y16, D2, D3, D15, M70 to M99, T30 to T39, C30 to C39 and D40 to D49.",
    "",
    "## Equipment",
    "- D2 HEATER COMMAND, in raw counts. The card is 0 to 4000 counts over 0 to 200 C, so",
    "  110 C is K=2200. D0 BOOTH TEMPERATURE reads back on the same scale and lags the",
    "  command by a couple of seconds.",
    "- D3 GUN FLOW COMMAND, 0 to 4000 counts over 0 to 100 percent of the needle.",
    "- Y14 SPRAY GUN. D1 FILM THICKNESS is the gauge, 0 to 4000 counts over 0 to 400 um, and",
    "  it builds at flow times time while the gun is on and the booth is in band.",
    "- X19 PART AT BOOTH says the skid is loaded. X20 BOOM IN BOOTH says what is on it.",
    "- Y15 OVEN INFEED sends the part through to a rack. X21 OVEN FULL says both are taken.",
    "- D8 NEXT PAINT COLOR is the drum the order book calls for. D9 COLOR IN GUN is what is",
    "  actually loaded. D15 DRUM SELECT is your command, and Y16 PURGE GUN flushes the line",
    "  through to it. A flush takes 1.2 s, exactly one blast cycle.",
    "- X22 PAINTED LANE FULL says the lane on the far end of the spine has no room.",
    "",
    "## Sequence of operation",
    "1. Hold the booth at 110 C, running or not. An oven that goes cold between shifts costs",
    "   an hour to bring back and the first part through it would be scrap anyway.",
    "2. Hold the gun flow open at full.",
    "3. When a part lands on the skid the booth blasts it for 1.2 s on its own. Nothing to do.",
    "4. Spray it until D1 reaches the target for whatever is on the skid.",
    "   a. A frame is specified 200 to 320 um, which is K=2000 to K=3200.",
    "   b. A boom is specified 140 to 260 um, which is K=1400 to K=2600.",
    "5. Send it to the oven on Y15, into a free rack, with room in the painted lane beyond.",
    "6. Whenever D9 is not D8, flush the gun to the drum the book calls for.",
    "",
    "## Interlocks and safety",
    "- The gun may never spray and purge at once. That is paint and thinners together, all",
    "  over the part and the booth.",
    "- A purge needs a drum selected to flush through to. Purging onto nothing is a fault.",
    "- Spraying with the selector on a drum the line is not loaded with pulls the old color",
    "  through behind the new one. The part is scrap and nothing says so until it is baked.",
    "- Paint only cross-links between 90 and 130 C, which is K=1800 to K=2600. Out of band",
    "  the gun lays nothing down, and a bake that drifts out of band has already spoiled the",
    "  finish on the part in the rack.",
    "",
    "## Field notes",
    "- Bake time is 3.0 s plus 1.25 ms per count of film. Paint sprayed on is paint baked off",
    "  the clock later, so a boom given the frame recipe costs the booth twice: once at the",
    "  gun and again in the oven, on half of everything the plant makes.",
    "- The purge flushes to the waste pot, not through the part, so it does not stop the booth",
    "  working. Started when a part lands, it hides inside that part own blast and the",
    "  changeover is free. Waiting for an empty booth instead means waiting for ever: the",
    "  portal is standing over the skid with the next part within half a second.",
    "- The order book runs in pairs. Two machines in a row in the same color is four parts the",
    "  booth can spray without stopping, and D8 is where that shows.",
    "- The oven holds two racks, so a part can be baking while the next one is sprayed. A rack",
    "  whose part is done but whose lane is full simply holds it, which is a door that does",
    "  not open rather than a fault.",
    "",
    "## Acceptance",
    "- Every part comes out of the oven inside its own film window and in the color the order",
    "  book called for. Nothing is scrapped.",
    "- The booth holds the cure band throughout.",
    "- The gun is never sprayed and purged together, and never purged onto no drum.",
    "- A color change happens without the line stopping for it."
  ].join("\n"),
  hints: [
    "Two MOVs on one rung with no contacts in front of them will hold the heater and the flow open for the whole shift. K=2200 into D2 and K=4000 into D3. The booth takes a couple of seconds to come up and everything else waits for it.",
    "The drum command is not a decision. MOV D8 into D15 unconditionally and the selector always points at the drum the book wants; what is left to decide is only whether to flush the line through to it, which is a compare of D9 against D8.",
    "Put the spray rung above the purge rung and interlock the purge on NC of the spray coil. The two are then mutually exclusive within one scan, and the purge reads this scan gun rather than last scan.",
    "One spray rung can serve both parts if the target is a register rather than a constant. Two rungs choosing it, one gated on X20 and one on NC X20, and the spray rung compares D1 against that register. Several MOVs into one register is value selection, not a double write.",
    "The oven infeed rung is the spray rung with the compare turned around, plus NC X21 for a free rack and NC X22 for room in the lane beyond. Leave either of those out and the station tries to push a part into somewhere that cannot take it."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "D40", label: "Film target", note: "suggested; you own D40 to D49" },
    { address: "M70", label: "Working relay", note: "you own M70 to M99" }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  pous: lineSections({ open: ["PAINT"] }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  symbols: "optional",
  scenarios: [
    {
      name: "The booth comes up and coats its first part",
      description: "Nothing is sprayed at all until the band is held, and the band is a rung.",
      steps: [
        {
          label: "The booth is brought up into the cure band",
          holdMs: 2e4,
          until: { analog: { D0: { min: 1800 } } },
          expectMachine: { jam: false }
        },
        {
          label: "The first part is blasted, coated and sent through to a rack",
          holdMs: 3e4,
          until: { machine: { sprayed: 1 } },
          expectAnalog: { D0: { min: 1800, max: 2600 } },
          expectMachine: { jam: false, blocked: false }
        },
        {
          label: "And it comes out of the oven sound",
          holdMs: 3e4,
          until: { machine: { painted: 1 } },
          expectMachine: { jam: false, scrapped: 0 }
        }
      ],
      // 16.5 s for the canonical booth, and almost all of it is the heater lag.
      // One recipe for both parts reaches the same point 0.7 s later, which is
      // the whole of the lever on a single frame.
      parMs: 16900
    },
    {
      name: "A boom is not a frame",
      description: "Twelve parts, six machines. Every one inside its own window, and the booth charges twice for the paint a part did not need.",
      steps: [
        {
          label: "Six machines worth of parts are coated and baked, none of them scrap",
          holdMs: 2e5,
          until: { machine: { painted: 12 } },
          expectMachine: { jam: false, blocked: false, scrapped: 0 }
        }
      ],
      // The scenario the recipe is worth something in. 51.5 s for the canonical
      // booth against 59.6 s for one recipe covering both parts: eight seconds
      // over six machines, spent a third at the gun and two thirds in the oven.
      // Four parts is not enough to see it, which is why this one runs to
      // twelve.
      parMs: 53e3
    },
    {
      name: "The order book turns over",
      description: "The fifth part is a different color from the fourth. Change it without stopping and without scrapping anything.",
      steps: [
        {
          label: "The line runs on to the changeover and the gun is flushed through for it",
          holdMs: 14e4,
          until: { machine: { purges: 1 } },
          expectMachine: { jam: false, scrapped: 0 }
        },
        {
          label: "And three machines are built out of parts that all match their order line",
          holdMs: 14e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 47.4 s for the canonical booth. A purge that waits for the booth to be
      // empty never runs at all and deadlocks here rather than scoring badly.
      parMs: 49e3
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/52-factory-assembly.ts
var factoryAssembly = {
  kind: "ladder",
  slug: "factory-assembly",
  title: "Excavator Line: Assembly and Dispatch",
  difficulty: "hard",
  order: 52,
  category: "factory",
  summary: "Marry a frame to a boom, test the machine and get it on a lorry. Two sections, an interlocked build, and a haulier who takes ten seconds to arrive.",
  briefing: [
    "The far end of the line, and the two sections that turn parts back into machines. The jig",
    "takes a painted frame off one lane and a painted boom off the other and builds an",
    "excavator out of them. The test bay pumps it up, works every function and drives it into",
    "the yard, and the yard is emptied by a haulier who has to be sent for.",
    "",
    "Both sections are yours. They are one puzzle because they are one problem: everything",
    "here is about doing a thing before you are asked for it. The bench can run during the",
    "engine drop. The lorry can be on its way while there is still room in the yard. Neither",
    "is wrong done late, and both are cheaper done early.",
    "",
    "## Sections and tasks",
    "- SEC4_ASSEMBLY and SEC5_TEST are both yours. The other five are read only.",
    "- All seven run from one task, MAIN, every scan. The spine is scanned last, after the six",
    "  stations have decided what they want.",
    "- SEC4_ASSEMBLY owns Y17 to Y23, M100 to M129, T40 to T49, C40 to C49 and D50 to D59.",
    "- SEC5_TEST owns Y24 to Y27, M130 to M159, T50 to T59, C50 to C59 and D60 to D69.",
    "- A section writing outside its own block is a validation error, even though both of them",
    "  are yours today.",
    "",
    "## Equipment",
    "- Y17 CALL FRAME and Y18 CALL BOOM lift a part off its painted lane into the jig. X23",
    "  FRAME READY and X24 BOOM READY say there is one to take. D10 and D11 are the colors at",
    "  the head of each lane, and D16 and D17 are the colors of what is in the jig.",
    "- Y19 LOWER ENGINE takes 2.0 s, Y20 FIT CAB 1.7 s, Y22 PIN BOOM 2.3 s.",
    "- Y21 MAKE UP BOOM runs the bench beside the jig for 1.6 s. X25 BOOM MADE UP says it is",
    "  done.",
    "- X26 MACHINE COMPLETE. Y23 RELEASE TO TEST rolls it onto Z10, and X27 TEST BAY CLEAR is",
    "  that zone.",
    "- Y24 HYDRAULIC PUMP, and the pack takes 1.6 s to come up. Y25 FUNCTION TEST runs 3.6 s",
    "  and X29 TEST PASSED reports it. Y26 DISPATCH takes 1.8 s.",
    "- Y27 CALL TRUCK. D12 MACHINES IN YARD counts the yard, which holds six, and X30 YARD",
    "  SPACE says there is room. X31 TRUCK AT DOCK says the lorry is standing there.",
    "",
    "## Sequence of operation",
    "1. Call a frame in off the frame lane and hold the call up until D16 says it is in the",
    "   jig. A lane the sort is loading into is a lane that is moving, and the jig cannot lift",
    "   a part off a moving lane, so a call that lasts one scan will sooner or later miss.",
    "2. Call a boom whose color matches the frame already in the jig, and hold that call up",
    "   the same way.",
    "3. Lower the engine, then fit the cab, then pin the boom.",
    "4. Run the bench on the boom at any point after there is a boom to run it on.",
    "5. Release to test on Y23 once X26 makes and Z10 is running and clear.",
    "6. Pump up, run the function cycle, drop the pump, dispatch.",
    "7. Raise Y27 to send for a lorry. Hold it up while the lorry loads and drop it to send",
    "   the lorry away.",
    "",
    "## Interlocks and safety",
    "- No engine without a frame in the jig. No cab before the engine is in. No pin before the",
    "  cab, and never onto a boom the bench has not made up.",
    "- A boom in one color pinned to a frame in another is a jam. Nothing at this end of the",
    "  line can put that right: the mistake was made in the store, minutes earlier.",
    "- A jig left holding half a machine it cannot finish latches starved after 16 s.",
    "- The function test may not run before the hydraulics are up.",
    "- The bay couples through a quick release, and a quick release dragged off the pad under",
    "  pressure comes away with the hose in it. Drop the pump before you dispatch.",
    "",
    "## Field notes",
    "- The make-up bench is beside the jig, not in front of it. It needs a boom and nothing",
    "  else, so it can run at the same time as the engine drop, the cab, or nothing at all. A",
    "  program that runs it in its turn is correct and gives away 1.6 s of every machine.",
    "- Starting a build on a frame alone is a gamble against the starve latch, and the line",
    "  hands over turn about, which is what makes the gamble a good one. Hedge it by refusing",
    "  a boom whose color does not match the frame you are already holding.",
    "- A lorry takes ten seconds to arrive, will not sit on the dock past fifteen, and the",
    "  dock will not take another for a rotation after one leaves. Send for it when the yard",
    "  is full and the yard is full for the whole of that ten seconds, which stops the test",
    "  bay, which stops the jig, and the line goes down from the far end.",
    "- Step timers do not reset themselves. Re-latching a cycle in the rung above the timers",
    "  hands the next machine three finished steps, and the jig pins a boom onto an empty",
    "  fixture.",
    "",
    "## Acceptance",
    "- Machines are built engine, cab, boom, in that order, out of a frame and a boom of the",
    "  same color, and driven off the pad with the pump dropped.",
    "- Nothing is jammed, blocked or starved, and nothing is scrapped.",
    "- The yard is emptied by lorries that were sent for in time, so the line never has to",
    "  stand and wait for one."
  ].join("\n"),
  hints: [
    "Write the build as a step chain, one latch per step, with every step rung above every coil rung. The step that says the frame is in the jig is a compare of D16 against K0, not a contact on X23: X23 says there is a frame on the lane, not that you have it.",
    "The call coils have to stand up until the part is actually in. Seal them on the same latch that says you have it, so the call is dropped by the arrival rather than by a timer.",
    'The bench is not a step. Drive Y21 from "there is a boom in the jig and it is not made up yet", with nothing about the engine or the cab in the rung, and it will run itself during the engine drop for free.',
    "Reset every step timer explicitly when the machine is released. Re-setting the cycle latch above the timer rungs is not enough: the timers never see it low, so the next machine inherits three finished steps.",
    "The truck rung is a compare, not a contact. X30 goes off when the yard is already full, which is ten seconds too late. Compare D12 against a smaller number and the lorry is standing on the dock before the yard is."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "M100", label: "Build in progress", note: "suggested; assembly owns M100 to M129" },
    { address: "T40", label: "Step timer", note: "assembly owns T40 to T49; reset them explicitly" },
    { address: "M130", label: "Truck called", note: "suggested; the test bay owns M130 to M159" }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  pous: lineSections({ open: ["ASSY", "TEST"] }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  symbols: "optional",
  scenarios: [
    {
      name: "The first machine is built and driven off",
      description: "Frame, engine, cab, boom, pin, test, dispatch. Every step on the one before it.",
      steps: [
        {
          label: "The first painted frame reaches the jig",
          holdMs: 4e4,
          until: { analog: { D16: { min: 1 } } },
          expectMachine: { jam: false }
        },
        {
          label: "The engine goes in, the cab follows and the boom is pinned",
          holdMs: 3e4,
          until: { bits: { X26: true } },
          expectMachine: { jam: false, starved: false }
        },
        {
          label: "It is released, pumped up, worked through its functions and driven into the yard",
          holdMs: 3e4,
          until: { machine: { shipped: 1 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 32.9 s for the canonical pair. A jig that waits for both parts before it
      // starts, and runs the bench in its turn, takes 37.1 s to the same point.
      parMs: 34400
    },
    {
      name: "The bench beside the jig",
      description: "Six machines. The bench needs a boom and nothing else, and every second it waits for the cab is a second off the line.",
      steps: [
        {
          label: "Six excavators are married up, tested and dispatched",
          holdMs: 2e5,
          until: { machine: { shipped: 6 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 69.2 s for the canonical pair against 81.0 s for a build run strictly
      // in the order it is written down. Nearly two seconds a machine, and all
      // of it is the bench standing idle behind a cab it never needed.
      parMs: 72300
    },
    {
      name: "A yard that is nearly full",
      description: "Four machines already parked and the haulier not sent for. The lorry takes ten seconds however early you ask.",
      // Counters only, per the `initialMachine` contract. The yard is the one
      // buffer on this plant that a program can see filling and can do
      // something about ten seconds ahead of the moment it matters, which is
      // why it is the dock's whole lesson.
      initialMachine: { yard: 4 },
      steps: [
        {
          label: "With four machines already standing in the yard",
          holdMs: 1e3
        },
        {
          label: "Four more are built and dispatched, and the line never stands waiting for a lorry",
          holdMs: 2e5,
          until: { machine: { shipped: 4 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 54.7 s for the canonical pair. Sending for the lorry only once the yard
      // is full costs 5.7 s of that on its own, with the jig and the bench left
      // exactly as they were, which is what makes this scenario the dock's.
      parMs: 57100
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/53-factory-line.ts
var factoryLineCapstone = {
  kind: "ladder",
  slug: "factory-line",
  title: "Excavator Line: The Whole Plant",
  difficulty: "hard",
  order: 53,
  category: "factory",
  summary: "Seven programs, all of them yours, all of them already working. The line runs. Now find out which station is holding it up and make it earn its floor space.",
  briefing: [
    "The excavator line is commissioned and running. Seven programs drive it, every one of",
    "them written, tested and signed off, and not one of them faults. Blanks go into the weld",
    "fixture at one end and lorries leave the dock at the other, and the plant has been doing",
    "that all week.",
    "",
    "It is also doing it about a third slower than the same steel and the same motors are",
    "capable of, and every second of that is inside a program. Nothing here needs commissioning.",
    "Every section needs reading.",
    "",
    "## Sections and tasks",
    "- All seven sections are yours, and all seven ship with the program that is running the",
    "  plant today. Change as much or as little of them as you like.",
    "- All seven run from one task, MAIN, every scan, in the order the tree shows. The six",
    "  stations decide what they want and SEC6_CONVEYOR then moves everything, which is why",
    "  the spine is scanned last.",
    "- Each section still owns only its own block of devices, exactly as it did when they were",
    "  written by six different people. A section reaching into its neighbor is a validation",
    "  error, today as much as any other day.",
    "",
    "## The plant",
    "- SEC1_WELD, the fixture and the positioner. Two kinds of blank, one torch, a consumable",
    "  tip, and everything downstream depends on what comes out of here in what order.",
    "- SEC2_STORE, four gravity lanes and the portal robot over the aisle.",
    "- SEC3_PAINT, the spray booth and the cure oven. The only analog work on the line.",
    "- SEC4_ASSEMBLY, the jig and the make-up bench.",
    "- SEC5_TEST, the test bay, the yard and the haulier.",
    "- SEC6_CONVEYOR, twelve zones of accumulating spine and one diverter.",
    "- SUPERVISOR, the amber that says the line is backing up.",
    "",
    "## Sequence of operation",
    "1. Watch the plant run before you change anything. It works. The panel is live and every",
    "   number on it is real.",
    "2. Find the station that is setting the pace. D19 BLOCKED AT ZONE names the zone at the",
    "   head of the queue on the spine, which is the station holding the line up, and D18",
    "   PARTS ON SPINE says how much is standing about waiting for it.",
    "3. Fix that station. Then look again, because it will be a different one.",
    "4. Keep the line running while you do it. A plant that ships faster and jams on the third",
    "   machine has not been improved.",
    "",
    "## Interlocks and safety",
    "- Every interlock the six station puzzles taught still applies, and the plant still",
    "  enforces all of them. Nothing here is relaxed because the program came pre-written.",
    "- A frame married to a boom of another color is still a jam. A jig holding half a machine",
    "  for sixteen seconds is still a starve. A part sprayed in the wrong color is still scrap.",
    "",
    "## Field notes",
    "- A station standing idle is not the constraint. A station that is never idle is. The",
    "  spray booth is worth watching in particular: it is blocked more often than it is",
    "  starved, and those two want opposite fixes.",
    "- Saved seconds have to have somewhere to go. Speeding up a station that is already",
    "  waiting on the one in front of it changes nothing at all, which is why the order these",
    "  are fixed in matters more than how many of them are fixed.",
    "- Not every section has something to give. Two of them have been measured at exactly",
    "  nothing on a balanced line, and finding out which two is part of the job.",
    "- The weld bay is the first machine on the line and the only one with no buffer in front",
    "  of it. Whatever else is true, nothing downstream can run on parts the fixture has not",
    "  made yet.",
    "",
    "## Acceptance",
    "- The line ships machines, continuously, with nothing jammed, blocked, starved or",
    "  scrapped, from a cold start and from a yard that is already full.",
    "- It ships them faster than the plant you were handed. Every scenario here is timed",
    "  against the same line run properly, and the programs as they stand are a long way",
    "  outside par on all three."
  ].join("\n"),
  hints: [
    "Do not start writing. Run the plant and watch D19 for a minute. It names the zone at the head of the queue, and the station on the end of that zone is the one costing you machines. Every other number on the panel is a symptom of it.",
    "The weld fixture gates its cycle on X10, which is the store infeed three zones and a loader stroke away. What the fixture actually needs before it clamps the next blank is its own jaws free. Its own outfeed eye says the part has gone, and says it a second and a half sooner.",
    "A boom is a stick and takes one arc pass. The fixture gives every part two passes and a roll over between them, which is 1.75 s spent on half of everything the plant makes, at the one machine on the line with nothing buffering it.",
    "The make-up bench needs a boom and nothing else, so it can run during the engine drop. The film target belongs to the part, not to the booth, and paint sprayed on is paint baked off the clock later. The lorry takes ten seconds to arrive whether you send for it at three machines in the yard or at six.",
    "Two of the seven sections cannot be made to pay on this plant, however they are written. The rack is not the buffer the line leans on, the spine is, and a plain spine only blocks stations that had slack anyway. Time spent there is time not spent on the fixture."
  ],
  devices: LINE_DEVICES,
  registers: [
    { address: "D18", label: "Parts on spine", note: "read only, a gauge for the whole line" },
    {
      address: "D19",
      label: "Blocked at zone",
      note: "read only; names the station holding the line up, 0 while the spine is flowing"
    }
  ],
  allowedInstructions: [...LINE_INSTRUCTIONS],
  processId: "factory-line",
  // Every section open, every section seeded with the program that is running
  // the plant today. `PouSlot.program` on an editable slot is what makes that
  // possible: the interesting question is not "can you write a line" but "here
  // is one that works, now make it earn more", and the answer to that begins by
  // reading code somebody else left you.
  pous: lineSections({ open: [...LINE_SECTION_IDS], seedPlain: true }),
  tasks: LINE_TASKS,
  taskAssignment: "fixed",
  // Every section is seeded, so every section arrives with its declarations
  // already made: the whole plant is handed over written in names, which is the
  // form the capstone is meant to be read in before it is improved.
  symbols: "optional",
  scenarios: [
    {
      name: "A cold start",
      description: "An empty plant, and the first machine out of the door.",
      steps: [
        {
          label: "The first excavator is welded, stored, painted, married up, tested and driven off",
          holdMs: 12e4,
          until: { machine: { shipped: 1 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 32.9 s for the plant run properly, 41.2 s as it was handed over. On one
      // machine almost all of that gap is the weld fixture, which is the only
      // station with nothing buffering it.
      parMs: 34400
    },
    {
      name: "A shift",
      description: "Twelve machines, back to back. This is the scenario the plant is actually judged on.",
      steps: [
        {
          label: "Twelve excavators are built and dispatched with nothing standing idle for long",
          holdMs: 3e5,
          until: { machine: { shipped: 12 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 112.7 s for the plant run properly against 170.3 s as handed over, which
      // is past the taper entirely and scores nothing. Fixing the weld bay alone
      // takes it to 135.5 s, which is most of the way to half marks and is where
      // most players will find themselves after the first hour.
      parMs: 117700
    },
    {
      name: "The morning after a full yard",
      description: "Six machines still parked, the rack backed up and two finished machines standing on the outfeed run. The line has to dig itself out.",
      // Counters and buffers only, per the `initialMachine` contract. This is
      // the state the plant is in when the haulier was late the evening before:
      // the dock has to clear the yard, the spine has to drain from the far end,
      // and the weld bay has to be running again the moment there is anywhere to
      // put a weldment.
      //
      // Deliberately *not* a disturbed rack. The seed a capstone hands over has
      // to be a plant that works, not a broken one, and a queue-run store fed
      // two frames in a row marries the wrong pair about a minute later. That is
      // puzzle 50's lesson and it would be a trap here, where the player is
      // being asked to make a working line faster rather than to find a bug in
      // somebody else's code.
      initialMachine: {
        yard: 6,
        truckState: "away",
        truckT: 0,
        laneF: "11",
        laneB: "11",
        z10: "m",
        z11: "m"
      },
      steps: [
        {
          label: "With the yard full and the haulier just gone",
          holdMs: 1e3
        },
        {
          label: "The lorry comes, the yard empties and ten machines go out behind it",
          holdMs: 3e5,
          until: { machine: { shipped: 10 } },
          expectMachine: { jam: false, blocked: false, starved: false, scrapped: 0 }
        }
      ],
      // 88.1 s properly, 100.3 s as handed over. The first twenty seconds of
      // this one belong to the haulier and no program can shorten them, which is
      // why the milestone is ten machines rather than six: at six the yard is
      // still the pacer and every configuration finishes on the same scan.
      parMs: 92100
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/dc-plant.ts
var whole = (max, units) => ({
  countMin: 0,
  countMax: max,
  min: 0,
  max,
  units,
  decimals: 0
});
var LOCATION_RANGE = whole(99, "code");
var PALLET_RANGE = whole(499, "code");
var COUNT_RANGE = whole(4, "pallets");
var DC_MAILBOX = [
  {
    address: "D0",
    label: "Order From",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: LOCATION_RANGE,
    color: "#38bdf8"
  },
  {
    address: "D1",
    label: "Order To",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: LOCATION_RANGE,
    color: "#38bdf8"
  },
  { address: "Y0", label: "Order Request", io: "output", widget: "lamp", color: "#38bdf8" },
  { address: "X0", label: "Order Accepted", io: "input", widget: "sensor" },
  { address: "X1", label: "Order Rejected", io: "input", widget: "sensor" },
  { address: "X2", label: "Vehicle Free", io: "input", widget: "sensor" }
];
var DC_INBOUND_1 = [
  { address: "X3", label: "IN1 Pallet Waiting", io: "input", widget: "sensor" }
];
var DC_INBOUND_2 = [
  { address: "X4", label: "IN2 Pallet Waiting", io: "input", widget: "sensor" }
];
var DC_QA = [
  { address: "X5", label: "QA Occupied", io: "input", widget: "sensor" },
  { address: "X6", label: "QA Done", io: "input", widget: "sensor" },
  { address: "X7", label: "QA Pass", io: "input", widget: "sensor" }
];
var DC_QA_CODE = [
  {
    address: "D5",
    label: "QA Pallet Code",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: PALLET_RANGE,
    color: "#fbbf24"
  }
];
var no5 = (device) => ({ type: "contact-no", device });
var nc5 = (device) => ({ type: "contact-nc", device });
var rise = (device) => ({ type: "contact-rising", device });
var out5 = (device) => ({ type: "coil-out", device });
var set4 = (device) => ({ type: "coil-set", device });
var rst4 = (device) => ({ type: "coil-reset", device });
var mov5 = (source, device) => ({
  type: "mov",
  device,
  operands: [source]
});
function rung5(id, rows, links = []) {
  const cols = Math.max(...rows.map((r) => r.length));
  return {
    id,
    rows: rows.length,
    cols,
    cells: rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? null)),
    vlinks: links
  };
}
var DC_WRAPPER = [
  { address: "X10", label: "Wrapper Infeed Clear", io: "input", widget: "sensor" },
  { address: "X11", label: "Pallet At Labeler", io: "input", widget: "sensor" },
  { address: "X12", label: "Outfeed Pallet Ready", io: "input", widget: "sensor" },
  {
    address: "D2",
    label: "Label Door",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: LOCATION_RANGE,
    color: "#a78bfa"
  },
  { address: "Y1", label: "Print Label", io: "output", widget: "lamp", color: "#a78bfa" }
];
var DC_ROUTES = [1, 2, 3, 4].map((p) => ({
  address: `D${100 + p}`,
  label: `Door For Product ${p}`,
  io: "input",
  widget: "bar",
  signal: "analog",
  range: LOCATION_RANGE,
  color: "#94a3b8"
}));
var math = (op, a, b, device) => ({ type: "math", device, op, operands: [a, b] });
var DC_FLOW_LANES = [31, 32, 33].map((code) => ({
  address: `D${code}`,
  label: `F${code - 30} Pallets`,
  io: "input",
  widget: "bar",
  signal: "analog",
  range: COUNT_RANGE,
  color: "#34d399"
}));
var DC_CALL_OUT1 = [
  {
    address: "D13",
    label: "OUT1 Calling For",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(4, "product"),
    color: "#f472b6"
  }
];
var DC_ASN = [
  {
    address: "D3",
    label: "Shipping Notice Code",
    io: "output",
    widget: "bar",
    signal: "analog",
    range: PALLET_RANGE,
    color: "#f472b6"
  }
];
var DC_ROOMS = [
  { address: "Y2", label: "R1 Door Open", io: "output", widget: "motor", color: "#fbbf24" },
  { address: "Y3", label: "R2 Door Open", io: "output", widget: "motor", color: "#fbbf24" },
  { address: "Y4", label: "R1 Start Cycle", io: "output", widget: "lamp", color: "#34d399" },
  { address: "Y5", label: "R2 Start Cycle", io: "output", widget: "lamp", color: "#34d399" },
  { address: "X15", label: "R1 Door Fully Open", io: "input", widget: "sensor" },
  { address: "X16", label: "R2 Door Fully Open", io: "input", widget: "sensor" },
  { address: "X22", label: "R1 Door Shut", io: "input", widget: "sensor" },
  { address: "X23", label: "R2 Door Shut", io: "input", widget: "sensor" },
  { address: "X24", label: "R1 Doorway Clear", io: "input", widget: "sensor" },
  { address: "X25", label: "R2 Doorway Clear", io: "input", widget: "sensor" },
  { address: "X17", label: "R1 Batch Ripe", io: "input", widget: "sensor" },
  { address: "X20", label: "R2 Batch Ripe", io: "input", widget: "sensor" },
  ...[21, 22].map((code) => ({
    address: `D${code}`,
    label: `R${code - 20} Pallets`,
    io: "input",
    widget: "bar",
    signal: "analog",
    range: COUNT_RANGE,
    color: "#fbbf24"
  }))
];
var DC_DRIVE_IN_LANES = [41, 42, 43].map((code) => ({
  address: `D${code}`,
  label: `L${code - 40} Pallets`,
  io: "input",
  widget: "bar",
  signal: "analog",
  range: COUNT_RANGE,
  color: "#fb923c"
}));
var DC_CALL_OUT2 = [
  {
    address: "D14",
    label: "OUT2 Calling For",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(4, "product"),
    color: "#f472b6"
  }
];
var DC_TRUCKS = [
  { address: "X13", label: "Truck At OUT1", io: "input", widget: "sensor" },
  { address: "X14", label: "Truck At OUT2", io: "input", widget: "sensor" },
  { address: "X21", label: "Order Line Ready", io: "input", widget: "sensor" },
  { address: "Y6", label: "Order Line Taken", io: "output", widget: "lamp", color: "#f472b6" },
  {
    address: "D8",
    label: "Order Line Dock",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: LOCATION_RANGE,
    color: "#f472b6"
  },
  {
    address: "D9",
    label: "Order Line Product",
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(4, "product"),
    color: "#f472b6"
  },
  ...[15, 16].map((a) => ({
    address: `D${a}`,
    label: `OUT${a - 14} Order Lines`,
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(6, "lines"),
    color: "#f472b6"
  })),
  ...[61, 62].map((code) => ({
    address: `D${code}`,
    label: `OUT${code - 60} Loaded`,
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(6, "pallets"),
    color: "#f472b6"
  }))
];
var DC_CHARGER = [
  { address: "X26", label: "Charger In Use", io: "input", widget: "sensor" },
  ...[1, 2, 3].map((i) => ({
    address: `D${80 + i}`,
    label: `Vehicle ${i} Battery`,
    io: "input",
    widget: "bar",
    signal: "analog",
    range: whole(100, "%"),
    color: "#a3e635"
  }))
];

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/54-dc-dispatch.ts
var DC_DISPATCH_DEMO = {
  rungs: [
    // Collect from QA first: it frees the check for the next pallet.
    rung5("dc-pick-qa", [[no5("X6"), nc5("M1"), nc5("M10"), nc5("M11"), set4("M11")]]),
    // Take the next pallet in, but only if QA is not already promised to one.
    rung5("dc-take-in", [[no5("X3"), nc5("M0"), nc5("M10"), nc5("M11"), set4("M10")]]),
    // The order the pending relay stands for.
    rung5("dc-order", [
      [no5("M10"), mov5("K1", "D0"), mov5("K10", "D1")],
      [no5("M11"), no5("X7"), mov5("K10", "D0"), mov5("K61", "D1")],
      [no5("M11"), nc5("X7"), mov5("K10", "D0"), mov5("K11", "D1")]
    ]),
    // Ask until the manager answers.
    rung5("dc-request", [[no5("M10"), nc5("X0"), out5("Y0")], [no5("M11")]], [{ row: 0, col: 1 }]),
    // Answered: book what was promised, and let the next order be chosen.
    rung5("dc-booked", [
      [rise("X0"), no5("M10"), set4("M0"), rst4("M10")],
      [rise("X0"), no5("M11"), set4("M1"), rst4("M0"), rst4("M11")]
    ]),
    // The pickup is done once QA is empty again.
    rung5("dc-cleared", [[nc5("X5"), rst4("M1")]])
  ]
};
var dcDispatch = {
  kind: "ladder",
  slug: "dc-dispatch",
  title: "Cold Chain Hub: Fleet Commissioning",
  difficulty: "tutorial",
  order: 54,
  category: "distribution",
  summary: "Order a forklift you never drive: every pallet from the dock through QA and out.",
  briefing: [
    "The Cold Chain Hub moves pallets with driverless forklifts, and you never drive one.",
    'Your PLC posts transport orders ("collect here, deliver there") to a fleet manager,',
    "and the manager sends a forklift to do the job. Today there is one forklift and one",
    "route: a pallet comes off the truck at IN1, is checked at QA, then goes to the",
    "outbound truck at OUT1 if it passed, or to QUARANTINE if it failed.",
    "",
    "Your program does three things, over and over: choose the next order, post it to the",
    "manager, and remember what it has ordered. Watch the demonstration first, then build",
    "it one step of the sequence below at a time.",
    "",
    "## Equipment",
    "- Every place has a number, and an order names places by number: IN1 is 1, QA is 10,",
    "  QUARANTINE is 11, OUT1 is 61.",
    "- X3 IN1 PALLET WAITING: a pallet is on the inbound dock.",
    "- X5 QA OCCUPIED: a pallet is standing on the QA table.",
    "- X6 QA DONE: the check has finished. It stays on until a forklift lifts the pallet.",
    "- X7 QA PASS: the pallet passed. Read it while X6 is on.",
    "- X1 ORDER REJECTED and X2 VEHICLE FREE are not needed today.",
    "",
    "## Posting an order",
    "1. Move the place to collect from into D0 and the place to deliver to into D1.",
    "2. Turn Y0 ORDER REQUEST on.",
    "3. Wait for X0 ORDER ACCEPTED. If the forklift is busy the answer takes a while, so",
    "   keep Y0 on until it comes.",
    "4. Turn Y0 off. The forklift does the rest on its own, and X0 goes off again.",
    "",
    "## Your relays",
    "- M10 and M11 say which order is being posted right now. Only one may be on at a time.",
    "  M10: bring a pallet from IN1 to QA. M11: take the pallet on QA out.",
    "- M0 and M1 are bookings: they remember what you have already ordered, because the",
    "  sensors only show what is there right now. M0: QA is taken, a pallet is on it or on",
    "  its way. M1: a forklift is already coming to collect from QA.",
    "",
    "## Sequence of operation",
    "1. Choose an order, only while M10 and M11 are both off:",
    "   a. X6 on and M1 off: SET M11 (take the checked pallet out).",
    "   b. X3 on and M0 off: SET M10 (bring the next pallet in).",
    "2. Post it: while M10 is on, D0 = K1 and D1 = K10. While M11 is on, D0 = K10 and",
    "   D1 = K61 if X7 is on or K11 if it is off. Y0 is on while M10 or M11 is on and X0",
    "   is off.",
    "3. On the rising edge of X0, book the order and clear it:",
    "   a. M10 accepted: SET M0, RST M10.",
    "   b. M11 accepted: SET M1, RST M0 (QA is free for the next pallet), RST M11.",
    "4. When X5 goes off, the pallet has been lifted: RST M1.",
    "",
    "## Why the bookings",
    "- Without M0: after the IN1 order is accepted, the pallet spends a while on the",
    "  forklift. X5 is off, QA looks empty, and a second pallet is sent to it.",
    "- Without M1: after the pickup is accepted, X6 stays on until the forklift arrives, so",
    "  the same pickup is ordered again and a forklift finds nothing there.",
    "- Both of these are faults, and so is a pallet going anywhere but QA before its check.",
    "",
    "## Field notes",
    "- MOV only writes while its row conducts, so three rows loading D0 and D1 from M10 and",
    "  M11 is how you choose an order, not a double coil.",
    "- Watch the demonstration with the Working Registers list in view: M10, M11, M0 and",
    "  M1 light up as the forklift works.",
    "",
    "## Acceptance",
    "- Every pallet that passes QA ends up on the truck, and every one that fails ends up",
    "  in quarantine.",
    "- With nothing on the dock, nothing is ordered."
  ].join("\n"),
  hints: [
    "Six rungs, in the order of the Sequence of operation: two that choose an order (SET M11 or M10), one that loads D0 and D1, one that drives Y0, one that books the order when X0 comes on, and one that clears M1. The next hints give each rung exactly.",
    "Rung 1: NO X6, NC M1, NC M10, NC M11, SET M11.",
    "Rung 2: NO X3, NC M0, NC M10, NC M11, SET M10.",
    "Rung 3, three rows. Row 1: NO M10, MOV K1 D0, MOV K10 D1. Row 2: NO M11, NO X7, MOV K10 D0, MOV K61 D1. Row 3: NO M11, NC X7, MOV K10 D0, MOV K11 D1.",
    "Rung 4: NO M10 with NO M11 in parallel below it, then NC X0, OUT Y0. X0 must be normally closed: Y0 asks while there is no answer yet, and drops the moment X0 comes on. With NO X0, Y0 waits for an answer to a question it never asks.",
    "Rung 5, two rows. Row 1: rising X0, NO M10, SET M0, RST M10. Row 2: rising X0, NO M11, then three outputs: SET M1, RST M0, RST M11. Without RST M0, QA stays booked after the first pallet and no second one is ever brought in.",
    "Rung 6: NC X5, RST M1. Normally closed: the pickup is done when QA is empty, so X5 is off."
  ],
  devices: [...DC_MAILBOX, ...DC_INBOUND_1, ...DC_QA],
  registers: [
    { address: "M0", label: "QA booked", note: "a pallet is on QA or on its way there" },
    { address: "M1", label: "Pickup booked", note: "a vehicle is on its way to collect from QA" },
    { address: "M10", label: "Order pending: IN1 to QA" },
    { address: "M11", label: "Order pending: collect from QA" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "mov",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  maxRungs: 12,
  processId: "distribution",
  plantConfig: {
    locs: "1,10,11,61",
    fleet: 1,
    in1: "301P,302P,403F,304P,305P,406P",
    inFirst: 1500,
    inEvery: 2e4
  },
  demo: {
    scenario: "Three good pallets",
    caption: "Watch one forklift take three pallets through QA and onto the truck, with M10, M11, M0 and M1 lighting up in Working Registers.",
    program: DC_DISPATCH_DEMO
  },
  scenarios: [
    {
      name: "Three good pallets",
      initialMachine: { in1: "301P,302P,303P", inEvery: 8e3 },
      steps: [
        {
          label: "The first pallet is checked and loaded on the truck",
          holdMs: 9e4,
          until: { machine: { shipped: 1 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        },
        {
          label: "The other two follow it, one at a time through QA",
          holdMs: 15e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, stalled: false, blocked: false, quarantined: 0 }
        },
        {
          label: "With the dock empty, nothing more is ordered",
          holdMs: 5e3,
          expect: { Y0: false },
          expectMachine: { jam: false, stalled: false }
        }
      ]
    },
    {
      name: "A pallet fails its check",
      initialMachine: { in1: "301P,402F,303P", inEvery: 8e3 },
      steps: [
        {
          label: "The failed pallet goes to quarantine, and the good ones to the truck",
          holdMs: 18e4,
          until: { machine: { shipped: 2, quarantined: 1 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    },
    {
      name: "An empty dock",
      initialMachine: { in1: "" },
      steps: [
        {
          label: "Nothing has arrived, so no vehicle is sent anywhere",
          holdMs: 8e3,
          expect: { Y0: false },
          expectMachine: { jam: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/55-dc-label.ts
var NIGHT_SHIFT = { w3: "305pn0", w2: "102pn0", w1: "404pn0", w0: "" };
var dcLabel = {
  kind: "ladder",
  slug: "dc-label",
  title: "Cold Chain Hub: Label What You Wrap",
  difficulty: "easy",
  order: 55,
  category: "distribution",
  summary: "Nothing scans a pallet after QA: keep a table of what is on the wrapper line, and label each one as it comes out.",
  briefing: [
    "Every pallet that leaves the hub is stretch-wrapped and labeled with the dock it",
    "ships from. The wrapper line takes a pallet in, wraps it, stops it at the labeler, and",
    "lets it out onto the outfeed once it has a label.",
    "",
    "Nothing on the line can read a pallet, and the labeler only prints. The one place a",
    "pallet is identified is QA. So your program writes down each code as the pallet goes",
    "onto the line, in order, and reads the oldest one back when a pallet reaches the",
    "labeler. That list is a table in D registers, and keeping it is the new idea today.",
    "",
    "Everything else builds on commissioning: the same mailbox, the same pending relays",
    "and bookings, with one more order and two more bookings.",
    "",
    "## Equipment",
    "- From commissioning: the mailbox (D0, D1, Y0, X0), IN1 (location 1, X3) and QA",
    "  (location 10, X5, X6). Every pallet passes QA today, so there is no quarantine.",
    "- D5 QA PALLET CODE: what QA read, as product x 100 + lot. 305 is product 3, lot 5.",
    "  Valid while X6 is on.",
    "- The wrapper line: location 50 is its infeed and 51 its outfeed. X10 WRAPPER INFEED",
    "  CLEAR, X11 PALLET AT LABELER, X12 OUTFEED PALLET READY.",
    "- The labeler: put a door number in D2 LABEL DOOR, then pulse Y1 PRINT LABEL. The",
    "  pallet moves on to the outfeed once it is labeled.",
    "- D101 to D104: the door each product ships from, 61 for OUT1 or 62 for OUT2.",
    "  Product 1 is in D101, product 4 in D104.",
    "",
    "## The line table",
    "- D200 is how many pallets are on the line waiting for a label. D201, D202 and on hold",
    "  their codes, the oldest (nearest the labeler) in D201.",
    "- At the start of every run the pallets the night shift left on the line are already",
    "  written in. From then on nothing writes the table but your program.",
    "- Index registers Z0 to Z7 are words like any other. An operand like D201Z0 means",
    '  "register 201 + Z0": with Z0 = 2 it is D203.',
    "",
    "## Your relays",
    "- Pending orders, one at a time: M10 IN1 to QA, M11 QA to the wrapper infeed (50),",
    "  M12 the wrapper outfeed (51) to its door.",
    "- Bookings: M0 QA is taken. M1 a forklift is coming to collect from QA. M2 the",
    "  wrapper infeed is taken. M3 a forklift is coming to collect from the outfeed.",
    "- The labeler: M14 is on for exactly one scan when a label is printed, and M13",
    "  remembers that this pallet has had its label.",
    "- D20 holds the code being labeled and D22 the door just printed, which is where the",
    "  outfeed order delivers to.",
    "",
    "## Sequence of operation",
    "1. Choose an order, only while M10, M11 and M12 are all off. The first that fits wins:",
    "   a. X12 on and M3 off: SET M12 (ship the labeled pallet).",
    "   b. X6 on, M1 off, X10 on and M2 off: SET M11 (QA to the wrapper).",
    "   c. X3 on and M0 off: SET M10 (IN1 to QA).",
    "2. Post it: M10 loads D0 = K1, D1 = K10. M11 loads D0 = K10, D1 = K50. M12 loads",
    "   D0 = K51, D1 = D22. Y0 is on while any of the three is on and X0 is off.",
    "3. On the rising edge of X0, book the order and clear it:",
    "   a. M10 accepted: SET M0, RST M10.",
    "   b. M11 accepted: SET M1, SET M2, RST M0, RST M11, and add D5 to the table.",
    "   c. M12 accepted: SET M3, RST M12.",
    "4. Free the bookings: X5 off resets M1, the falling edge of X10 (the pallet has",
    "   landed on the infeed) resets M2, and X12 off resets M3.",
    "5. Label: when X11 is on, X12 is off, and M3 and M13 are off, turn M14 on and SET",
    "   M13. RST M13 once X11 goes off. On M14, take the oldest code off the table, look",
    "   up its door and print.",
    "",
    "## Adding a code",
    "On the M11 booking row, after the relays, left to right:",
    "",
    "1. MOV D200 Z0: the next free place in the table.",
    "2. MOV D5 D201Z0: write the code there.",
    "3. ADD D200 K1 D200: one more pallet on the line.",
    "",
    "## Taking a code off and printing",
    "On M14, in this order:",
    "",
    "1. MOV D201 D20: keep the oldest code.",
    "2. Move every entry down one: MOV D202 D201, MOV D203 D202, and so on to MOV D206",
    "   D205. Then SUB D200 K1 D200.",
    "3. DIV D20 K100 Z1: the product number. MOV D100Z1 D2: its door. MOV D2 D22: keep",
    "   it for the outfeed order. OUT Y1: print.",
    "",
    "## Interlocks and safety",
    "- A label for the wrong door is a fault, and so is a pallet loaded at a door its label",
    "  does not name. The labeler checks the real pallet, not your table.",
    "- Never send a pallet to a place that is taken or already promised. That is what the",
    "  bookings are for.",
    "",
    "## Field notes",
    "- The table work must run once per pallet, not once per scan. The rising edge of X0",
    "  does that for the add. For the print, a rung with NC M13 into OUT M14 and SET M13",
    "  turns M14 on for one scan only.",
    "- Put the M14 rung above the rungs that use M14, so they all run in the same scan.",
    "- Moves on one row run left to right, so D201 into D20 must come before D202 into",
    "  D201, or the oldest code is lost.",
    "",
    "## Acceptance",
    "- The pallets the night shift left on the line, and every new one after them, are",
    "  labeled for the right door and loaded there.",
    "- Nothing is sent where it cannot go, and the hub never stalls."
  ].join("\n"),
  hints: [
    "Ten rungs, in the order of the Sequence of operation: three that choose an order, one that loads D0 and D1, one that drives Y0, one that books on X0 (and adds to the table), one that frees bookings, then three for the labeler. The next hints give each rung exactly.",
    "Rungs 1 to 3, choosing. Rung 1: NO X12, NC M3, NC M10, NC M11, NC M12, SET M12. Rung 2: NO X6, NC M1, NC M2, NO X10, NC M10, NC M11, NC M12, SET M11. Rung 3: NO X3, NC M0, NC M10, NC M11, NC M12, SET M10.",
    "Rung 4, three rows. Row 1: NO M10, MOV K1 D0, MOV K10 D1. Row 2: NO M11, MOV K10 D0, MOV K50 D1. Row 3: NO M12, MOV K51 D0, MOV D22 D1. Rung 5: NO M10, NO M11 and NO M12 in parallel, then NC X0, OUT Y0.",
    "Rung 6, three rows. Row 1: rising X0, NO M10, SET M0, RST M10. Row 2: rising X0, NO M11, SET M1, SET M2, RST M0, RST M11, MOV D200 Z0, MOV D5 D201Z0, ADD D200 K1 D200. Row 3: rising X0, NO M12, SET M3, RST M12.",
    "Rung 7, four rows. NC X5, RST M1. Falling X10, RST M2. NC X12, RST M3. NC X11, RST M13.",
    "Rung 8: NO X11, NC X12, NC M3, NC M13, OUT M14, SET M13. Rung 9: NO M14, MOV D201 D20, MOV D202 D201, MOV D203 D202, MOV D204 D203, MOV D205 D204, MOV D206 D205, SUB D200 K1 D200. Rung 10: NO M14, DIV D20 K100 Z1, MOV D100Z1 D2, MOV D2 D22, OUT Y1.",
    "If the first label is wrong, check the order in rung 9: MOV D201 D20 must come before MOV D202 D201. If one label is right and the next is wrong, the table was written twice for one pallet: the add must be on the rising edge of X0."
  ],
  devices: [...DC_MAILBOX, ...DC_INBOUND_1, ...DC_QA.slice(0, 2), ...DC_QA_CODE, ...DC_WRAPPER, ...DC_ROUTES],
  registers: [
    { address: "M10", label: "Order pending: IN1 to QA" },
    { address: "M11", label: "Order pending: QA to the wrapper" },
    { address: "M12", label: "Order pending: outfeed to its door" },
    { address: "M0", label: "QA booked", note: "a pallet is on QA or on its way there" },
    { address: "M1", label: "QA pickup booked" },
    { address: "M2", label: "Wrapper infeed booked" },
    { address: "M3", label: "Outfeed pickup booked" },
    { address: "M13", label: "Labeled", note: "this pallet at the labeler has had its label" },
    { address: "M14", label: "Print pulse", note: "on for one scan" },
    { address: "D200", label: "Line table: pallets", note: "written by the WMS at the start, then yours" },
    { address: "D201", label: "Line table: first code", note: "D201 onward, nearest the labeler first" },
    { address: "D20", label: "Code being labeled" },
    { address: "D22", label: "Door on the outfeed pallet" },
    { address: "Z0", label: "Index: where to add" },
    { address: "Z1", label: "Index: the product" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "contact-falling",
    "compare",
    "mov",
    "math",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  indexRegisters: true,
  maxRungs: 24,
  processId: "distribution",
  plantConfig: {
    locs: "1,10,50,51,61,62",
    fleet: 1,
    routes: "61,62,62,61",
    ...NIGHT_SHIFT,
    stocktake: "D200:50",
    in1: "306P,203P,107P",
    inFirst: 3e3,
    inEvery: 25e3
  },
  scenarios: [
    {
      name: "The night shift's pallets",
      steps: [
        {
          label: "The three pallets left on the line are labeled and loaded",
          holdMs: 19e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        },
        {
          label: "The three that come in after them follow through QA and the wrapper",
          holdMs: 25e4,
          until: { machine: { shipped: 6 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    },
    {
      name: "A different line",
      initialMachine: { w3: "401pn0", w2: "", w1: "208pn0", w0: "", in1: "309P,110P" },
      steps: [
        {
          label: "Two pallets on the line, two more to come, four different doors to get right",
          holdMs: 27e4,
          until: { machine: { shipped: 4 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    },
    {
      name: "An empty line",
      initialMachine: { w3: "", w2: "", w1: "", w0: "", in1: "302P,403P" },
      steps: [
        {
          label: "Nothing is on the line, so the table starts empty and fills as pallets arrive",
          holdMs: 21e4,
          until: { machine: { shipped: 2 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/56-dc-flow-lanes.ts
var dcFlowLanes = {
  kind: "ladder",
  slug: "dc-flow-lanes",
  title: "Cold Chain Hub: First In, First Out",
  difficulty: "medium",
  order: 56,
  category: "distribution",
  summary: "Three gravity lanes, one table each, and the oldest lot always ships first. Two vehicles now.",
  briefing: [
    "Pallets that pass QA are stored in the flow rack until OUT1 calls for them. Each of its",
    "three lanes is a gentle slope of rollers four pallets deep: a pallet set down at the",
    "back rolls forward, and the one at the front is the only one a vehicle can reach from",
    "the pick face on the other side. What goes in first comes out first, whatever you",
    "would prefer.",
    "",
    "Food ships first expired, first out. A lower lot number is older, and a lot may not",
    "leave while an older lot of the same product is still in the rack. Nothing in the rack",
    "can be read, so to know what is at the front of each lane the program keeps a table of",
    "every lane, and every pallet it ships goes with a shipping notice naming it.",
    "",
    "## Equipment",
    "- The mailbox, IN1 (1) with X3, and QA (10) with X5, X6 and D5 QA PALLET CODE, all as",
    "  before. Every pallet today passes QA.",
    "- Flow lanes F1, F2 and F3, locations 31, 32 and 33. A vehicle loads a lane at its back",
    "  and collects from its front, and the manager knows which face is which.",
    "- D31, D32 and D33: how many pallets are physically in each lane.",
    "- OUT1 (61), and D13 OUT1 CALLING FOR: the product the truck wants next. A call is taken",
    "  the moment an order to OUT1 is accepted, and D13 reads 0 for a few seconds before the",
    "  next one. Answer exactly what it calls for.",
    "- D3 SHIPPING NOTICE CODE: the code of the pallet you are shipping. The manager reads",
    "  it when it accepts an order to OUT1, and the dock checks the pallet against it.",
    "- Two vehicles.",
    "",
    "## The lane tables",
    "- F1's table is at D300, F2's at D310 and F3's at D320, each in the same layout as",
    "  the wrapper table: the count first, then the codes, front of the lane first.",
    "- The WMS has written in what was already in the rack when the run starts.",
    "- SFWRP adds a code to the back of a table and SFRDP takes the front one off, shifting",
    "  the rest down: exactly the moves you wrote by hand for the wrapper line, in one",
    "  block each. The head is the table's first register and the length K5 counts it, so a",
    "  K5 table holds four codes.",
    "- The head can be indexed. With Z0 at 10, D300Z0 is F2's table.",
    "",
    "## Sequence of operation",
    "1. When OUT1 is calling, find the lane whose front pallet is the called product with",
    "   the lowest code, take that code off its table into D3, and order the lane to OUT1.",
    "2. When QA is done, store the pallet: choose a lane that is empty, or whose last",
    "   pallet is the same product, add its code to that lane's table, and order QA to the",
    "   lane.",
    "3. Otherwise bring the next pallet in from IN1 to QA.",
    "",
    "## Interlocks and safety",
    "- Shipping a lot while an older lot of the same product is anywhere in the rack is a",
    "  fault. So is a shipping notice that does not match the pallet, and a pallet OUT1 did",
    "  not call for.",
    "- A vehicle sent to collect from an empty lane is a fault, and a lane holds four.",
    "",
    "## Field notes",
    "- Your tables run ahead of the rack. The moment you order a pallet into a lane it is",
    "  in the table, but it is on a vehicle for another 15 s. Book the lane for as long as a",
    "  move is in flight, so nothing is taken from a lane on the strength of a pallet that",
    "  has not arrived, and release it when the lane's count changes.",
    "- Search every lane, busy or not. If the lowest code is in a lane with a move already",
    "  on its way, wait for it: shipping the next lowest from another lane is exactly what",
    "  first expired, first out forbids.",
    "- Keep each lane to one product. A lane whose front is potatoes cannot give you",
    "  tomatoes, however many are behind them.",
    "- The front code of F1 is D301. Its product is that divided by 100. The last code in",
    "  F1's table is D300 plus its count, which is an index: move D300 into Z1 and read",
    "  D300Z1.",
    "- Take the code off the table into D3 on the scan you choose the order, before you ask:",
    "  the manager reads D3 when it accepts, not when it delivers.",
    "",
    "## Acceptance",
    "- Every call is filled with the right product, oldest lot first, under a shipping notice",
    "  that names it.",
    "- Everything that arrives is checked and stored, and the hub never stalls."
  ].join("\n"),
  hints: [
    "Keep the shape: pending relays for three orders (IN1 to QA, QA to a lane, a lane to OUT1), MOVs into D0 and D1 from D26 and D27 where the lane is not a constant, one request, and all pending relays cleared on the rising edge of X0.",
    "Finding the lane is a small search. Every scan: MOV K0 into D29 and K9999 into D28. Then one rung per lane: count above 0, front product equal to D13, front code below D28, into MOV of the front code into D28 and the lane number into D29. Then ship only if the lane in D29 is not booked.",
    "Shipping, on the scan you choose it: D29 into D27, D29 minus K31 into Z0, Z0 times K10 into Z0, then SFRDP D300Z0 into D3 with K5. Storing, on the rising edge of its pending relay: the same arithmetic from D26 into another Z, then SFWRP D5 into D300 indexed.",
    "Book a lane by setting a relay and copying its count, D31 for F1, into a register of your own. Release it when the count no longer equals the copy. If a vehicle finds a lane empty, a lane was shipped from while a pallet was still on its way into it."
  ],
  devices: [
    ...DC_MAILBOX,
    ...DC_INBOUND_1,
    ...DC_QA.slice(0, 2),
    ...DC_QA_CODE,
    ...DC_FLOW_LANES,
    ...DC_CALL_OUT1,
    ...DC_ASN
  ],
  registers: [
    { address: "D300", label: "F1 table", note: "count, then D301 to D304 front first" },
    { address: "D310", label: "F2 table", note: "count, then D311 to D314 front first" },
    { address: "D320", label: "F3 table", note: "count, then D321 to D324 front first" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "contact-falling",
    "compare",
    "mov",
    "math",
    "sfwr",
    "sfrd",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  indexRegisters: true,
  maxRungs: 36,
  processId: "distribution",
  plantConfig: {
    locs: "1,10,31,32,33,61",
    fleet: 2,
    asn: true,
    c31: "303pn0,304pn0",
    c32: "401pn0",
    stocktake: "D300:31,D310:32,D320:33",
    in1: "305P,402P,306P,403P",
    inFirst: 2e3,
    inEvery: 12e3,
    calls61: "3,4,3,4,3,4"
  },
  scenarios: [
    {
      name: "A shift of calls",
      steps: [
        {
          label: "OUT1 is filled from stock while the first arrivals are checked and stored",
          holdMs: 9e4,
          until: { machine: { shipped: 3 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        },
        {
          label: "Every call filled, oldest lot first, each with its shipping notice",
          holdMs: 2e5,
          until: { machine: { shipped: 6 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    },
    {
      name: "Tomatoes in two lanes",
      initialMachine: {
        c31: "305pn0",
        c32: "401pn0,402pn0",
        c33: "303pn0,304pn0",
        in1: "306P,403P",
        calls61: "3,3,4,3,4"
      },
      steps: [
        {
          label: "The oldest tomatoes are at the back of the rack, not in the first lane",
          holdMs: 2e5,
          until: { machine: { shipped: 5 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/dc-sections.ts
var HUB_SECTION_IDS = ["RECEIVE", "RIPEN", "STORE", "SHIP", "FLEET"];
var cmp5 = (op, a, b) => ({
  type: "compare",
  device: "",
  op,
  operands: [a, b]
});
var timer = (device, k) => ({ type: "timer", device, preset: k });
var queue = (type, head, operand, n) => ({
  type,
  device: head,
  operands: [operand],
  preset: n
});
var fall = (device) => ({ type: "contact-falling", device });
var wire = { type: "hwire", device: "" };
var HUB_SLOT = {
  RECEIVE: 1,
  RIPEN: 2,
  STORE: 3,
  SHIP: 4
};
function slotDevices(k) {
  return {
    req: `M30${k}`,
    accepted: `M31${k}`,
    from: `D5${k}0`,
    to: `D5${k}1`,
    asn: `D5${k}2`
  };
}
var HUB_GLOBALS = Object.entries(HUB_SLOT).flatMap(
  ([section, k]) => {
    const s = slotDevices(k);
    const name = section[0] + section.slice(1).toLowerCase();
    return [
      { name: `${name}Request`, kind: "bool", address: s.req, fixed: true, comment: "raised by the section" },
      { name: `${name}Accepted`, kind: "bool", address: s.accepted, fixed: true, comment: "one scan, from FLEET" },
      { name: `${name}From`, kind: "int", address: s.from, fixed: true },
      { name: `${name}To`, kind: "int", address: s.to, fixed: true },
      { name: `${name}Notice`, kind: "int", address: s.asn, fixed: true, comment: "shipping notice code" }
    ];
  }
);
var FLEET_PROGRAM = [
  ...[4, 3, 2, 1].map(
    (k) => rung5(`fleet-choose-${k}`, [[cmp5("=", "D590", "K0"), nc5("M399"), no5(`M30${k}`), mov5(`K${k}`, "D590")]])
  ),
  rung5("fleet-post", [
    [
      cmp5(">", "D590", "K0"),
      math("mul", "D590", "K10", "Z7"),
      mov5("D500Z7", "D0"),
      mov5("D501Z7", "D1"),
      mov5("D502Z7", "D3")
    ]
  ]),
  rung5("fleet-ask", [[cmp5(">", "D590", "K0"), nc5("X0"), out5("Y0")]]),
  rung5("fleet-answer", [
    ...[1, 2, 3, 4].map((k) => [rise("X0"), cmp5("=", "D590", `K${k}`), out5(`M31${k}`)]),
    [rise("X0"), mov5("K0", "D590")],
    [no5("X1"), mov5("K0", "D590"), set4("M399")]
  ])
];
function anyBatteryBelow(lead, k, tail) {
  const n = lead.length;
  const pad = Array.from({ length: n }, () => null);
  return [
    [...lead, cmp5("<", "D81", `K${k}`), ...tail],
    [...pad, cmp5("<", "D82", `K${k}`)],
    [...pad, cmp5("<", "D83", `K${k}`)]
  ];
}
function fleetProgram(opts) {
  const [choose, post, ask, answer] = [FLEET_PROGRAM.slice(0, 4), FLEET_PROGRAM[4], FLEET_PROGRAM[5], FLEET_PROGRAM[6]];
  const links = [
    { row: 0, col: 3 },
    { row: 1, col: 3 },
    { row: 0, col: 4 },
    { row: 1, col: 4 }
  ];
  const charge = (below) => rung5("fleet-charge", anyBatteryBelow([cmp5("=", "D590", "K0"), nc5("M399"), nc5("X26")], below, [mov5("K9", "D590")]), links);
  return [
    ...opts.chargeBelow !== void 0 ? [charge(opts.chargeBelow)] : [],
    ...choose,
    rung5("fleet-post", [
      [cmp5(">", "D590", "K0"), cmp5("<", "D590", "K9"), ...post.cells[0].slice(1)],
      [cmp5("=", "D590", "K9"), mov5("K0", "D0"), mov5("K70", "D1")]
    ]),
    ask,
    answer
  ];
}
var HUB_FLEET_PROGRAM = fleetProgram({ chargeBelow: 10 });
var SHIP_PROGRAM = [
  // Every line onto its dock's stack: OUT1's at D760, OUT2's at D770.
  rung5("ship-line", [
    [
      no5("X21"),
      nc5("Y6"),
      math("sub", "D8", "K61", "Z6"),
      math("mul", "Z6", "K10", "Z6"),
      queue("sfwr", "D760Z6", "D9", 7),
      out5("Y6")
    ]
  ]),
  ...[1, 2].map(
    (k) => rung5(`ship-order-in-${k}`, [
      [cmp5("=", `D7${k + 5}0`, `D1${k + 4}`), cmp5(">", `D1${k + 4}`, "K0"), set4(`M56${k}`)],
      [cmp5("=", `D7${k + 5}0`, "K0"), rst4(`M56${k}`)]
    ])
  ),
  // The whole order is in, nothing is on its way, and the last request was taken: the next line, last first.
  ...[1, 2].map(
    (k) => rung5(`ship-want-${k}`, [
      [no5(`M56${k}`), nc5(`M55${k}`), cmp5("=", `D75${k}`, "K0"), queue("pop", `D7${k + 5}0`, `D75${k}`, 7)]
    ])
  ),
  // Claimed: RIPEN ships to OUT1 through slot 2, STORE to either dock through slot 3.
  rung5("ship-claimed", [
    [no5("M312"), cmp5("=", "D521", "K61"), mov5("K0", "D751"), set4("M551"), mov5("D61", "D753")],
    [no5("M313"), cmp5("=", "D531", "K61"), mov5("K0", "D751"), set4("M551"), mov5("D61", "D753")],
    [no5("M313"), cmp5("=", "D531", "K62"), mov5("K0", "D752"), set4("M552"), mov5("D62", "D754")]
  ]),
  rung5("ship-landed", [
    [cmp5("<>", "D61", "D753"), rst4("M551")],
    [cmp5("<>", "D62", "D754"), rst4("M552")]
  ])
];
var RECEIVE_PROGRAM = [
  // A failed pallet leaves QA for quarantine before anything else comes in.
  rung5("recv-quarantine", [
    [nc5("M301"), no5("X6"), nc5("X7"), nc5("M403"), mov5("K10", "D510"), mov5("K11", "D511"), set4("M404"), set4("M301")]
  ]),
  // IN1 unless IN1 went last and IN2 is waiting.
  rung5(
    "recv-in1",
    [[nc5("M301"), nc5("M400"), no5("X3"), nc5("M402"), mov5("K1", "D510"), mov5("K10", "D511"), set4("M401"), set4("M301")], [null, null, null, nc5("X4")]],
    [
      { row: 0, col: 3 },
      { row: 0, col: 4 }
    ]
  ),
  rung5("recv-in2", [
    [nc5("M301"), nc5("M400"), no5("X4"), mov5("K2", "D510"), mov5("K10", "D511"), set4("M401"), set4("M301")]
  ]),
  rung5("recv-accepted", [
    [no5("M311"), no5("M401"), set4("M400"), rst4("M401")],
    [no5("M311"), no5("M404"), set4("M403"), rst4("M404")],
    [no5("M311"), cmp5("=", "D510", "K1"), set4("M402")],
    [no5("M311"), cmp5("=", "D510", "K2"), rst4("M402")],
    [no5("M311"), rst4("M301")]
  ]),
  rung5("recv-qa-cleared", [[fall("X5"), rst4("M400"), rst4("M403")]])
];
function roomRungs(r, call) {
  const head = r === 1 ? "D700" : "D710";
  const first = r === 1 ? "D701" : "D711";
  const product = `D66${r}`;
  const state = `D67${r}`;
  const booked = `M46${r}`;
  const seen = `D68${r}`;
  const count2 = r === 1 ? "D21" : "D22";
  const code = r === 1 ? "K21" : "K22";
  const open = r === 1 ? "X15" : "X16";
  const shut = r === 1 ? "X22" : "X23";
  const clear = r === 1 ? "X24" : "X25";
  const ripe = r === 1 ? "X17" : "X20";
  const door = r === 1 ? "Y2" : "Y3";
  const start = r === 1 ? "Y4" : "Y5";
  const batch = r === 1 ? "T10" : "T11";
  const canTake = `M48${r}`;
  const canShip = `M48${r + 2}`;
  return [
    rung5(`ripen-product-${r}`, [[math("div", first, "K100", product)]]),
    // Can this room take the pallet on QA: filling, door open, room left, same product or empty.
    rung5(
      `ripen-can-take-${r}`,
      [
        [cmp5("=", state, "K0"), no5(open), cmp5("<", head, "K4"), nc5(booked), cmp5("=", head, "K0"), out5(canTake)],
        [null, null, null, null, cmp5("=", product, "D650")]
      ],
      [
        { row: 0, col: 4 },
        { row: 0, col: 5 }
      ]
    ),
    // Can this room ship what OUT1 is calling for: ripe, open, stocked, that product.
    rung5(`ripen-can-ship-${r}`, [
      [cmp5("=", state, "K3"), no5(open), cmp5(">", head, "K0"), nc5(booked), cmp5("=", product, call), out5(canShip)]
    ]),
    rung5(`ripen-ship-${r}`, [
      [
        no5("M485"),
        no5(canShip),
        nc5("M302"),
        set4("M470"),
        set4("M302"),
        set4(booked),
        mov5(count2, seen),
        mov5(code, "D520"),
        mov5("K61", "D521"),
        queue("pop", head, "D522", 5)
      ]
    ]),
    rung5(`ripen-take-${r}`, [
      [
        no5("M480"),
        no5(canTake),
        nc5("M302"),
        set4("M452"),
        set4("M302"),
        set4(booked),
        mov5(count2, seen),
        mov5("K10", "D520"),
        mov5(code, "D521"),
        queue("sfwr", head, "D5", 5)
      ]
    ]),
    // The batch timer runs while a filling room has pallets and nothing on the way.
    rung5(`ripen-batch-${r}`, [[cmp5("=", state, "K0"), cmp5(">", head, "K0"), nc5(booked), timer(batch, 300)]]),
    rung5(`ripen-cycle-${r}`, [
      // Full, or quiet for 30 s: close up.
      [cmp5("=", state, "K0"), cmp5(">", head, "K0"), nc5(booked), cmp5("=", head, "K4"), mov5("K1", state)],
      [null, null, null, no5(batch)],
      // Shut and clear: start the gas.
      [cmp5("=", state, "K1"), no5(shut), no5(clear), mov5("K2", state), out5(start)],
      [cmp5("=", state, "K2"), no5(ripe), mov5("K3", state)],
      [cmp5("=", state, "K3"), cmp5("=", head, "K0"), nc5(booked), mov5("K0", state)]
    ], [
      { row: 0, col: 3 },
      { row: 0, col: 4 }
    ]),
    // Open while filling or emptying, and while closing until the doorway is clear.
    rung5(
      `ripen-door-${r}`,
      [[cmp5("=", state, "K0"), wire, out5(door)], [cmp5("=", state, "K3"), wire], [cmp5("=", state, "K1"), nc5(clear)]],
      [
        { row: 0, col: 2 },
        { row: 1, col: 2 }
      ]
    )
  ];
}
function ripenProgram(call) {
  return [
    rung5("ripen-qa-product", [[math("div", "D5", "K100", "D650")]]),
    // A green pallet on QA that is ours to collect.
    rung5("ripen-qa-ours", [
      [no5("X6"), no5("X7"), cmp5(">=", "D650", "K1"), cmp5("<=", "D650", "K2"), nc5("M452"), out5("M480")]
    ]),
    // OUT1 is calling and no shipment of ours is on its way.
    rung5("ripen-call", [[cmp5(">", call, "K0"), nc5("M470"), out5("M485")]]),
    ...roomRungs(1, call),
    ...roomRungs(2, call),
    rung5("ripen-accepted", [[no5("M312"), rst4("M302")]]),
    rung5("ripen-released", [
      [fall("X5"), rst4("M452")],
      [cmp5("=", call, "K0"), rst4("M470")],
      [cmp5("<>", "D21", "D681"), rst4("M461")],
      [cmp5("<>", "D22", "D682"), rst4("M462")]
    ])
  ];
}
var RIPEN_PROGRAM = ripenProgram("D13");
var ALL_LANES = [31, 32, 33, 41, 42, 43].map((code, j) => ({
  j,
  code,
  head: 300 + 10 * j,
  kind: code < 40 ? "flow" : "drive"
}));
function storeProgram(opts) {
  const lanes = ALL_LANES.filter((l) => opts.lanes.includes(l.code));
  const put = (l) => `M51${l.j}`;
  const canTake = (l) => `M52${l.j}`;
  const canShip = (l) => `M53${l.j}`;
  const pick = (l) => `M54${l.j}`;
  const prev = (l) => `D72${l.j}`;
  const outCode = (l) => `D73${l.j}`;
  const backCode = (l) => `D74${l.j}`;
  const head = (l) => `D${l.head}`;
  const count2 = (l) => `D${l.code}`;
  const dockRegs = (d, k) => ({
    lo: k === 0 ? "D726" : "D736",
    hi: k === 0 ? "D727" : "D737",
    best: k === 0 ? "D728" : "D738",
    lane: k === 0 ? "D729" : "D739",
    booked: k === 0 ? "M502" : "M503",
    pulse: k === 0 ? "M504" : "M505",
    ...d
  });
  const rungs = [
    // What would leave each lane next, and what the next pallet in would stand beside.
    rung5(
      "store-ends",
      lanes.map(
        (l) => l.kind === "flow" ? [mov5(head(l), "Z4"), mov5(`${head(l)}Z4`, backCode(l)), mov5(`D${l.head + 1}`, outCode(l))] : [mov5(head(l), "Z4"), mov5(`${head(l)}Z4`, outCode(l)), mov5(outCode(l), backCode(l))]
      )
    ),
    // Codes as ranges: product P is P x 100 to P x 100 + 99, so no lane needs a division.
    rung5("store-ranges", [
      ...opts.docks.map((d, k) => {
        const r = dockRegs(d, k);
        return [math("mul", r.call, "K100", r.lo), math("add", r.lo, "K99", r.hi)];
      }),
      [math("div", "D5", "K100", "D748"), math("mul", "D748", "K100", "D746"), math("add", "D746", "K99", "D747")]
    ]),
    // Which lanes could send a pallet out right now.
    rung5(
      "store-can-ship",
      lanes.map(
        (l) => l.kind === "flow" ? [cmp5(">", count2(l), "K0"), nc5(pick(l)), out5(canShip(l))] : [cmp5(">", head(l), "K0"), nc5(pick(l)), nc5(put(l)), out5(canShip(l))]
      )
    )
  ];
  opts.docks.forEach((d, k) => {
    const r = dockRegs(d, k);
    rungs.push(rung5(`store-search-${d.code}`, [[mov5("K9999", r.best), mov5("K0", r.lane)]]));
    for (const l of lanes) {
      rungs.push(
        rung5(`store-best-${d.code}-${l.code}`, [
          [
            cmp5(">", head(l), "K0"),
            cmp5(">=", outCode(l), r.lo),
            cmp5("<=", outCode(l), r.hi),
            cmp5("<", outCode(l), r.best),
            mov5(outCode(l), r.best),
            mov5(`K${l.code}`, r.lane)
          ]
        ])
      );
    }
    rungs.push(
      rung5(
        `store-ship-${d.code}`,
        lanes.map(
          (l, i) => i === 0 ? [
            cmp5(">", r.call, "K0"),
            nc5(r.booked),
            nc5("M303"),
            cmp5("=", r.lane, `K${l.code}`),
            no5(canShip(l)),
            out5(r.pulse),
            set4(r.booked),
            set4("M303"),
            mov5(r.lane, "D530"),
            mov5(`K${d.code}`, "D531")
          ] : [null, null, null, cmp5("=", r.lane, `K${l.code}`), no5(canShip(l))]
        ),
        lanes.slice(1).flatMap((_, i) => [
          { row: i, col: 3 },
          { row: i, col: 5 }
        ])
      )
    );
    rungs.push(
      rung5(
        `store-ship-lane-${d.code}`,
        lanes.map((l) => [
          no5(r.pulse),
          cmp5("=", r.lane, `K${l.code}`),
          set4(pick(l)),
          queue(l.kind === "flow" ? "sfrd" : "pop", head(l), "D532", 5)
        ])
      )
    );
  });
  rungs.push(
    // A passed pallet on QA that is not produce for the rooms is ours.
    rung5("store-qa-ours", [[no5("X6"), no5("X7"), cmp5(">=", "D748", "K3"), nc5("M501"), out5("M500")]]),
    ...lanes.map(
      (l) => rung5(
        `store-can-take-${l.code}`,
        [
          l.kind === "flow" ? [cmp5("<", head(l), "K4"), nc5(put(l)), wire, cmp5("=", head(l), "K0"), wire, out5(canTake(l))] : [cmp5("<", head(l), "K4"), nc5(put(l)), nc5(pick(l)), cmp5("=", head(l), "K0"), wire, out5(canTake(l))],
          l.kind === "flow" ? [null, null, null, cmp5(">=", backCode(l), "D746"), cmp5("<=", backCode(l), "D5")] : [null, null, null, cmp5(">=", backCode(l), "D5"), cmp5("<=", backCode(l), "D747")]
        ],
        [
          { row: 0, col: 3 },
          { row: 0, col: 5 }
        ]
      )
    ),
    ...["beside", "empty"].flatMap(
      (pass) => lanes.map(
        (l) => rung5(`store-take-${pass}-${l.code}`, [
          [
            no5("M500"),
            no5(canTake(l)),
            cmp5(pass === "beside" ? ">" : "=", head(l), "K0"),
            nc5("M303"),
            set4("M501"),
            set4("M303"),
            set4(put(l)),
            mov5("K10", "D530"),
            mov5(`K${l.code}`, "D531"),
            queue("sfwr", head(l), "D5", 5)
          ]
        ])
      )
    ),
    rung5("store-accepted", [[no5("M313"), rst4("M303")]]),
    // One rung per lane rather than one rung of every row: the rows are independent resets, and
    // a single rung would outgrow the editor's six branch rows and the server's save schema.
    rung5("store-released", [
      [fall("X5"), rst4("M501")],
      ...opts.docks.map((d, k) => [cmp5("=", d.call, "K0"), rst4(dockRegs(d, k).booked)])
    ]),
    ...lanes.map(
      (l) => rung5(`store-released-${l.code}`, [
        [cmp5(">", count2(l), prev(l)), rst4(put(l))],
        [cmp5("<", count2(l), prev(l)), rst4(pick(l))]
      ])
    ),
    rung5("store-counts", lanes.map((l) => [mov5(count2(l), prev(l))]))
  );
  return rungs;
}
var SECTIONS2 = {
  FLEET: {
    name: "FLEET",
    title: "Fleet dispatcher",
    owns: ["Y0", "D0-D1", "D3", "M311-M314", "M399", "D590-D599", "Z7"],
    program: FLEET_PROGRAM,
    maxRungs: 12,
    brief: [
      "The one section that talks to the fleet manager. Every other section asks it for a",
      "vehicle through a request slot of its own, and it passes one request at a time into",
      "the mailbox.",
      "",
      "## The request slots",
      "- RECEIVE is slot 1, RIPEN 2, STORE 3, SHIP 4.",
      "- Slot k is the relay M30k, raised by its section, and three registers written by it:",
      "  FROM at D5k0, TO at D5k1 and the shipping notice at D5k2. Slot 2 is M302, D520 to",
      "  D522.",
      "- When the manager accepts a slot's order, FLEET turns the relay M31k on for exactly",
      "  one scan. Drop the request on that scan and book whatever you promised.",
      "- Hold the slot's registers steady from raising the request until it is accepted.",
      "",
      "## Sequence of operation",
      "1. With nothing being asked, take the most downstream slot that is requesting: SHIP,",
      "   then STORE, then RIPEN, then RECEIVE. A hub that empties before it fills never",
      "   backs up into its own docks.",
      "2. Copy its three registers into D0, D1 and D3 and ask on Y0.",
      "3. On the answer, pulse the slot's accepted relay and free the mailbox.",
      "",
      "## Field notes",
      "- A rejected order means a section asked for something impossible. FLEET latches M399",
      "  and stops dispatching until the plant is reset.",
      "- FLEET is scanned last, after every section has decided what it wants."
    ].join("\n")
  },
  RECEIVE: {
    name: "RECEIVE",
    title: "Docks and QA",
    owns: ["M301", "D510-D512", "M400-M449", "D600-D649"],
    program: RECEIVE_PROGRAM,
    maxRungs: 16,
    brief: [
      "Goods in: both inbound docks, the QA table and quarantine.",
      "",
      "## Sequence of operation",
      "1. A pallet that failed QA goes to quarantine first.",
      "2. Otherwise, with QA free, bring in the next pallet: IN1 and IN2 take turns.",
      "",
      "## Field notes",
      "- A pallet that passes is not RECEIVE's to move. The section that stores that product",
      "  collects it from QA.",
      "- QA is booked from the moment an order to it is accepted until a pallet is lifted off",
      "  it, by anybody."
    ].join("\n")
  },
  RIPEN: {
    name: "RIPEN",
    title: "Ripening rooms",
    owns: ["M302", "D520-D522", "Y2-Y5", "M450-M499", "D650-D699", "D700-D719", "T10-T19", "Z2-Z3"],
    program: RIPEN_PROGRAM,
    maxRungs: 40,
    brief: [
      "Two ripening rooms, R1 and R2. Bananas and avocados arrive green and leave a room",
      "ripe, a batch at a time.",
      "",
      "## Sequence of operation",
      "1. Collect every passed green pallet (products 1 and 2) from QA into a room that is",
      "   filling, has its door open, has room, and is empty or already holds that product.",
      "2. Close a room up when it is full, or when it has pallets and nothing has gone in for",
      "   30 s. Start its cycle once the door is shut.",
      "3. When it is ripe, open it and ship from it to OUT1 whenever OUT1 asks for its",
      "   product, with a shipping notice for every pallet.",
      "4. Once it is empty it is filling again.",
      "",
      "## Interlocks and safety",
      "- One product to a batch. A room started with its door open, or opened in the middle",
      "  of a cycle, is a fault; so is a door closed on a vehicle in the doorway.",
      "- X24 and X25 are the light curtains across the two doorways.",
      "",
      "## Field notes",
      "- A room has one door, so the last pallet in is the first out. Keep a table per room,",
      "  add with SFWRP and ship with POPP straight into the notice register."
    ].join("\n")
  },
  STORE: {
    name: "STORE",
    title: "Storage lanes",
    owns: ["M303", "D530-D532", "M500-M549", "D300-D369", "D720-D749", "T20-T29", "Z4-Z5"],
    maxRungs: 60,
    brief: [
      "The storage lanes: flow lanes that give back their oldest pallet, and drive-in lanes",
      "that give back their newest. Tomatoes and potatoes, products 3 and 4.",
      "",
      "## Sequence of operation",
      "1. When a dock wants a product, find the lowest code of it at any lane's out end, take",
      "   it off that lane's table into the notice, and order the lane to the dock. If that",
      "   lane is busy, wait for it.",
      "2. Collect every passed pallet of product 3 or 4 from QA into a lane that can take it",
      "   without burying anything: beside its own product first, an empty lane only when",
      "   nothing fits.",
      "",
      "## Field notes",
      "- A flow lane takes a pallet no older than the one at its back, a drive-in lane one no",
      "  newer than the one on top. Kept that way, the oldest lot is always at an out end.",
      "- Tables: F1 at D300, F2 at D310, L1 at D330, L2 at D340, L3 at D350, each K=5."
    ].join("\n")
  },
  SHIP: {
    name: "SHIP",
    title: "Outbound",
    owns: ["M304", "D540-D542", "Y1", "Y6", "D2", "M550-M599", "D750-D899", "T30-T39", "Z6"],
    maxRungs: 40,
    brief: [
      "Outbound, by the truckload. SHIP moves nothing itself: it says what each dock wants",
      "next, and the section that holds that product ships it.",
      "",
      "## Sequence of operation",
      "1. Take every order line as it arrives and push its product onto its dock's stack.",
      "2. Once a dock's whole order is on its stack, pop the next line into what that dock",
      "   wants, while nothing is on its way to that dock.",
      "3. When a section's order to the dock is accepted, set what the dock wants back to 0",
      "   and wait for the pallet to land.",
      "",
      "## Field notes",
      "- A trailer is loaded from the front, so its last stop goes on first. The lines arrive",
      "  in drop order, and a stack gives them back the other way round.",
      "- Two pallets on their way to one dock can arrive in either order. One at a time."
    ].join("\n")
  }
};
var FLEET_OPEN_BRIEF = [
  "The dispatcher, and the charger with it. Every section asks for a vehicle through a",
  "request slot of its own, and FLEET decides who gets the next one.",
  "",
  "## The request slots",
  "- RECEIVE is slot 1, RIPEN 2, STORE 3, SHIP 4. SHIP moves nothing and never asks.",
  "- Slot k is the relay M30k, raised by its section, and FROM at D5k0, TO at D5k1 and the",
  "  shipping notice at D5k2. Slot 2 is M302, D520 to D522.",
  "- When the manager accepts a slot's order, turn the relay M31k on for exactly one scan:",
  "  the section drops its request on that scan.",
  "",
  "## The charger",
  "- A charge order is D0 = 0 and D1 = 70. The manager answers at once, and sends the",
  "  vehicle with the lowest battery as soon as its job is done.",
  "- X26 is on from then until that vehicle is full. One vehicle charges at a time.",
  "- D81 to D83: each vehicle's battery in percent. A full battery lasts about a",
  "  kilometer of driving, and a charge from empty takes 20 s.",
  "",
  "## Sequence of operation",
  "1. With nothing being asked, take the most downstream slot that is requesting: SHIP,",
  "   then STORE, then RIPEN, then RECEIVE. Copy its three registers into D0, D1 and D3",
  "   and ask on Y0.",
  "2. On the answer, pulse the slot's accepted relay and free the mailbox.",
  "3. Send a vehicle to charge before its battery runs out, and not much sooner.",
  "",
  "## Field notes",
  "- FLEET is scanned last, after every section has decided what it wants.",
  "- A rejected order means a section asked for something impossible. Stop dispatching."
].join("\n");
function hubSections(opts) {
  const open = new Set(opts.open);
  const ids = HUB_SECTION_IDS.filter((id) => id === "FLEET" || opts.sections.includes(id));
  return ids.map((id) => {
    const def = SECTIONS2[id];
    const editable = open.has(id);
    const program = editable ? void 0 : opts.programs?.[id] ?? def.program;
    return {
      id,
      name: def.name,
      title: def.title,
      editable,
      ...program ? { program } : {},
      ...editable ? { maxRungs: opts.maxRungs?.[id] ?? def.maxRungs } : {},
      owns: [...def.owns],
      brief: opts.briefs?.[id] ?? def.brief
    };
  });
}
function hubTasks(sections) {
  const order = HUB_SECTION_IDS.filter((id) => id === "FLEET" || sections.includes(id));
  return [{ id: "MAIN", name: "MAIN", priority: 0, pous: [...order] }];
}

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/57-dc-ripening.ts
var SECTIONS3 = ["RECEIVE", "RIPEN"];
var dcRipening = {
  kind: "ladder",
  slug: "dc-ripening",
  title: "Cold Chain Hub: Ripening Rooms",
  difficulty: "hard",
  order: 57,
  category: "distribution",
  summary: "Fill, shut, gas and empty two ripening rooms, one product to a batch, newest pallet out first.",
  briefing: [
    "Bananas and avocados come off the truck green, and nobody buys a green banana. They",
    "go from QA into one of two ripening rooms, a batch at a time: fill the room, shut",
    "the door, run the gas cycle, open it again and ship.",
    "",
    "The hub's program is in sections now. RECEIVE brings pallets in and checks them,",
    "FLEET talks to the vehicles for everybody, and RIPEN, the rooms, is yours.",
    "",
    "## Sections and tasks",
    "- RECEIVE, RIPEN and FLEET, all in one task, every scan, in that order.",
    "- RIPEN owns Y2 to Y5, M302, D520 to D522, M450 to M499, D650 to D719, T10 to T19,",
    "  and Z2 and Z3. Writing outside that block is a validation error.",
    "- RIPEN asks FLEET for a vehicle through slot 2: put FROM in D520 and TO in D521,",
    "  the shipping notice in D522, and raise M302. FLEET turns M312 on for one scan when",
    "  the order is accepted. Drop M302 on that scan.",
    "",
    "## Equipment",
    "- QA (10): X5, X6, X7 and D5 as before. RECEIVE brings every pallet to QA and takes",
    "  the failures away. A pallet that passes, product 1 or 2, is yours to collect.",
    "- R1 and R2, locations 21 and 22, each four pallets deep with one door.",
    "- Y2 and Y3 open the doors while on and close them while off. X15 and X16 say fully",
    "  open, X22 and X23 fully shut. X24 and X25 are light curtains across the doorways.",
    "- Y4 and Y5 start a room's gas cycle on their rising edge. It takes 20 s, and X17 or",
    "  X20 comes on when that room's batch is ripe.",
    "- D21 and D22: how many pallets are in each room.",
    "- OUT1 (61) and D13 OUT1 CALLING FOR, as before. It calls for bananas (1) and",
    "  avocados (2), and every pallet shipped needs a shipping notice.",
    "- Two vehicles.",
    "",
    "## Sequence of operation",
    "1. Collect every passed green pallet from QA into a room that is filling, whose door",
    "   is open, which has room, and which is empty or already holds that product. Add its",
    "   code to that room's table.",
    "2. Shut a room when it is full, or when it has pallets and nothing has gone in for",
    "   30 s. Keep the door open until the doorway is clear, and start the cycle once it",
    "   is shut.",
    "3. When the batch is ripe, open the door, and ship from the room whenever OUT1 calls",
    "   for its product: the notice is the code on top of the room's table.",
    "4. An empty room is filling again.",
    "",
    "## Interlocks and safety",
    "- One product to a batch, and nothing leaves a room green.",
    "- Starting a room with its door open, opening it mid-cycle and closing it on a vehicle",
    "  are all faults.",
    "",
    "## Field notes",
    "- A room has one door. The last pallet in is the first one out, so its table is a",
    "  stack: SFWRP adds a code, and POPP takes the newest one off, straight into D522.",
    "  R1's table at D700, R2's at D710, each K5.",
    "- A state number per room (filling, closing, ripening, ripe) turns the cycle into a",
    "  handful of compares, and the door command into three of them in parallel.",
    "- Book a room while a vehicle is on its way to or from it, and release it when the",
    "  room's count changes, as you did for the lanes. The timer that closes a part-full",
    "  room should only run while nothing is on its way in."
  ].join("\n"),
  hints: [
    'Work out two relays per room every scan: "this room can take the pallet on QA" and "this room can ship what OUT1 is calling for". Then the requests are short: a pending pallet on QA and a room that can take it, and slot 2 is free.',
    "The take: set a QA booking, set the room's booking, copy its count, K10 into D520, the room's code into D521, SFWRP D5 into the room's table, and raise M302. The ship: set a call booking, the room booking and the count copy, the room into D520, K61 into D521, POPP the room's table into D522, and raise M302.",
    "The cycle, as four rows on a state register D671: 0 to 1 when the room is full or its timer has run; 1 to 2 when X22 and X24 are on, driving Y4 on the same row; 2 to 3 on X17; and 3 to 0 when the table is empty and nothing is on its way.",
    "If a room is closed on a vehicle, the door rung is dropping Y2 as soon as the state goes to 1: keep it on through state 1 until the doorway curtain is clear."
  ],
  devices: [
    ...DC_MAILBOX,
    ...DC_INBOUND_1,
    ...DC_INBOUND_2,
    ...DC_QA,
    ...DC_QA_CODE,
    ...DC_ROOMS,
    ...DC_CALL_OUT1,
    ...DC_ASN
  ],
  registers: [
    { address: "D700", label: "R1 table", note: "count, then codes bottom to top: a stack" },
    { address: "D710", label: "R2 table", note: "count, then codes bottom to top: a stack" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "contact-falling",
    "compare",
    "mov",
    "math",
    "timer",
    "sfwr",
    "sfrd",
    "pop",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  indexRegisters: true,
  processId: "distribution",
  pous: hubSections({ sections: SECTIONS3, open: ["RIPEN"] }),
  tasks: hubTasks(SECTIONS3),
  taskAssignment: "fixed",
  symbols: "optional",
  globals: HUB_GLOBALS,
  plantConfig: {
    locs: "1,2,10,11,21,22,61",
    fleet: 2,
    asn: true,
    // A truckload of bananas first, then the avocados: a room fills with one product.
    in1: "101P,102P,104P,105P",
    in2: "201P,202P",
    inFirst: 2e3,
    inEvery: 15e3,
    in2First: 1e5,
    calls61: "1,1,2,1,2,1"
  },
  scenarios: [
    {
      name: "A day's bananas and avocados",
      steps: [
        {
          label: "The first batch is gassed and the first ripe pallet goes out",
          holdMs: 24e4,
          until: { machine: { shipped: 1 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        },
        {
          label: "Every call is filled from the rooms, each pallet under its own notice",
          holdMs: 225e3,
          until: { machine: { shipped: 6 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/58-dc-drive-in.ts
var SECTIONS4 = ["RECEIVE", "STORE"];
var dcDriveIn = {
  kind: "ladder",
  slug: "dc-drive-in",
  title: "Cold Chain Hub: Smart Storage",
  difficulty: "hard",
  order: 58,
  category: "distribution",
  summary: "Flow lanes and drive-in lanes, two suppliers out of step, two docks calling: store so the oldest can always leave first.",
  briefing: [
    "The hub stores tomatoes and potatoes, and ships them to two trucks at once. Storage",
    "is two kinds of rack: two flow lanes that give back their oldest pallet, and three",
    "drive-in lanes, dense blocks of rack a vehicle drives into, which give back their",
    "newest. Both hold four pallets.",
    "",
    "Potatoes come from two farms, and the second one's lots are older than the first",
    "one's even though they arrive later. Put a pallet in the wrong lane and an older lot",
    "ends up behind a newer one, where it cannot leave first. STORE is yours: where every",
    "pallet goes, and which one leaves when a truck calls.",
    "",
    "## Sections and tasks",
    "- RECEIVE, STORE and FLEET, in that order, every scan. RECEIVE and FLEET are written.",
    "- STORE owns M303, D530 to D532, M500 to M549, D300 to D369, D720 to D749, T20 to T29,",
    "  and Z4 and Z5. It asks FLEET through slot 3: FROM in D530, TO in D531, the notice",
    "  in D532, raise M303, and drop it on the scan M313 comes on.",
    "",
    "## Equipment",
    "- QA (10), with X5, X6, X7 and D5. Every pallet that passes QA is yours to collect;",
    "  RECEIVE quarantines the failures.",
    "- F1 and F2 (31, 32): flow lanes, loaded at the back and picked from the front. D31",
    "  and D32 are how many pallets are physically in them.",
    "- L1, L2 and L3 (41, 42, 43): drive-in lanes, one face, the last pallet in is the",
    "  first out. D41 to D43 are their counts.",
    "- OUT1 (61) and OUT2 (62). D13 and D14 are what each is calling for, and every",
    "  pallet shipped needs a shipping notice. Tomatoes are product 3, potatoes 4.",
    "- Two vehicles.",
    "",
    "## Sequence of operation",
    "1. When a dock calls for a product, find the oldest lot of it that can leave, take its",
    "   code off its lane's table into D532, and order the lane to that dock.",
    "2. When a passed pallet is on QA, store it in a lane that can take it without burying",
    "   anything: next to its own product first, and in an empty lane only when nothing fits.",
    "",
    "## Interlocks and safety",
    "- Setting a pallet in front of an older lot, or of another product, in a drive-in lane",
    "  buries it, and that is a fault the moment it happens.",
    "- A lot may not leave while an older lot of the same product is anywhere in storage.",
    "- A wrong shipping notice, or a product the dock did not call for, is a fault.",
    "",
    "## Field notes",
    "- The rule that keeps everything shippable is one line per kind. A flow lane takes a",
    "  pallet if it is empty, or if its last pallet is the same product with a lot no newer",
    "  than this one. A drive-in lane takes it if it is empty, or if its top pallet is the",
    "  same product with a lot no older than this one.",
    "- Kept that way, every lane is in order, so the oldest lot of a product is always at",
    "  the end of some lane where it can leave: the front of a flow lane, the top of a",
    "  drive-in lane. Shipping is then a search for the lowest code among the lane ends.",
    "- If the lowest code is in a lane that is busy, wait for it. Shipping the second",
    "  lowest instead breaks the rule the search was for.",
    '- A code is product x 100 + lot, so "product 4" is every code from 400 to 499. Two',
    "  compares, and no division, test a lane end against a product.",
    "- A flow lane has two faces: a vehicle loading its back does not stop another picking",
    "  its front. A drive-in lane has one. A lane's count going up means a pallet arrived,",
    "  going down means one left: enough to release the booking on the right face.",
    "- Tables: F1 at D300, F2 at D310, L1 at D330, L2 at D340, L3 at D350, each K5."
  ].join("\n"),
  hints: [
    "Start with the ends of every lane, each scan. A flow lane's front is D301 (for F1); its back is the table indexed by its own count: MOV D300 Z4, then D300Z4. A drive-in lane's top is the same index expression on its table, and it is both ends.",
    "Can this lane take the pallet on QA: fewer than four, not being loaded already, and either empty or (for a flow lane) back between the product x 100 and D5, or (for a drive-in lane) top between D5 and product x 100 + 99.",
    "Shipping per dock: MOV K9999 into a best register, then one rung per lane that keeps the lowest lane end in the called product's range, and the lane it came from. Ship only if that lane can send now. Flow lanes are read with SFRDP, drive-in lanes with POPP, both into D532.",
    "If a vehicle finds a drive-in lane holding the wrong pallet for its notice, something was loaded into that lane while a pick from it was on its way: one move at a time in a lane with one face."
  ],
  devices: [
    ...DC_MAILBOX,
    ...DC_INBOUND_1,
    ...DC_INBOUND_2,
    ...DC_QA,
    ...DC_QA_CODE,
    ...DC_FLOW_LANES.slice(0, 2),
    ...DC_DRIVE_IN_LANES,
    ...DC_CALL_OUT1,
    ...DC_CALL_OUT2,
    ...DC_ASN
  ],
  registers: [
    { address: "D300", label: "F1 table", note: "count, then front to back" },
    { address: "D310", label: "F2 table", note: "count, then front to back" },
    { address: "D330", label: "L1 table", note: "count, then bottom to top" },
    { address: "D340", label: "L2 table", note: "count, then bottom to top" },
    { address: "D350", label: "L3 table", note: "count, then bottom to top" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "contact-falling",
    "compare",
    "mov",
    "math",
    "timer",
    "sfwr",
    "sfrd",
    "pop",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  indexRegisters: true,
  processId: "distribution",
  pous: hubSections({ sections: SECTIONS4, open: ["STORE"], maxRungs: { STORE: 72 } }),
  tasks: hubTasks(SECTIONS4),
  taskAssignment: "fixed",
  symbols: "optional",
  globals: HUB_GLOBALS,
  plantConfig: {
    locs: "1,2,10,11,31,32,41,42,43,61,62",
    fleet: 2,
    asn: true,
    in1: "301P,410P,302P,411P,303P,408P",
    in2: "405P,304P,406P",
    inFirst: 2e3,
    inEvery: 28e3,
    calls61: "3,3,3,3",
    calls62: "4,4,4,4,4"
  },
  scenarios: [
    {
      name: "Two farms, two trucks",
      steps: [
        {
          label: "Stock goes into the lanes without burying anything, and the first calls are filled",
          holdMs: 24e4,
          until: { machine: { shipped: 4 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        },
        {
          label: "Every call filled, oldest lot first, from both kinds of lane",
          holdMs: 24e4,
          until: { machine: { shipped: 9 } },
          expectMachine: { jam: false, stalled: false, blocked: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/59-dc-hub.ts
var SECTIONS5 = ["RECEIVE", "RIPEN", "STORE", "SHIP"];
var WANTS = [
  { code: 61, call: "D751" },
  { code: 62, call: "D752" }
];
var STOCK = {
  c31: "301pn0,302pn0",
  c32: "303pn0",
  c41: "406pn0,404pn0",
  c42: "405pn0,403pn0",
  stocktake: "D300:31,D310:32,D330:41,D340:42,D350:43"
};
var dcHub = {
  kind: "ladder",
  slug: "dc-hub",
  title: "Cold Chain Hub: The Whole Hub",
  difficulty: "hard",
  order: 59,
  category: "distribution",
  summary: "Trucks loaded last stop first, three vehicles to keep charged, and every section of the hub at once.",
  briefing: [
    "The whole hub, running a shift. Green bananas come in to be ripened, tomatoes and",
    "potatoes wait in the lanes, and the outbound docks no longer call for one pallet at a",
    "time: a truck backs up with an order for its whole route, and it leaves when it is",
    "loaded or when its slot runs out. Three vehicles, and they run on batteries.",
    "",
    "RECEIVE, RIPEN and STORE are written, and they are what you wrote for the earlier",
    "jobs. You have the two ends: SHIP, which turns each truck's order into what the docks",
    "want next, and FLEET, the dispatcher, which is yours to change for the first time.",
    "",
    "## Sections and tasks",
    "- RECEIVE, RIPEN, STORE, SHIP and FLEET, in that order, every scan.",
    "- SHIP owns Y6, M304, D540 to D542, M550 to M599, D750 to D899, T30 to T39 and Z6.",
    "- FLEET owns Y0, D0, D1, D3, M311 to M314, M399, D590 to D599 and Z7.",
    "- RIPEN ships to OUT1 whenever D751 names a product it has ripe. STORE ships to OUT1",
    "  for D751 and to OUT2 for D752. Each asks FLEET through its own slot.",
    "",
    "## Equipment",
    "- X13 and X14: a truck is at OUT1, at OUT2. D15 and D16: how many lines its order has,",
    "  0 with no truck there. D61 and D62: how many pallets are on it already.",
    "- The order line feed: X21 is on while a line is waiting, D8 is its dock (61 or 62)",
    "  and D9 its product. Turn Y6 on to take it, and the next line appears once Y6 has",
    "  been off again. A truck's lines are fed the moment it docks, in the order it will",
    "  drop them on its route.",
    "- The charger, location 70. X26 CHARGER IN USE, and D81 to D83 each vehicle's battery",
    "  in percent.",
    "- Three vehicles, and every pallet shipped carries its shipping notice as before.",
    "",
    "## Sequence of operation",
    "1. SHIP: push every order line onto its dock's stack, OUT1's at D760 and OUT2's at",
    "   D770, each K=7.",
    "2. SHIP: once a dock's whole order is on its stack, pop the next line into D751 or",
    "   D752, one pallet on its way to each dock at a time.",
    "3. SHIP: when RIPEN or STORE has an order to that dock accepted, set its register back",
    "   to 0, and wait for the dock's count to go up.",
    "4. FLEET: dispatch every section's requests as before, and send vehicles to charge",
    "   before they run flat.",
    "",
    "## Interlocks and safety",
    "- A trailer is loaded from the front, so the last stop's pallet goes on first. A pallet",
    "  out of that sequence is a fault, and so is a truck not loaded 180 s after docking.",
    "- A vehicle that runs its battery flat on the road stops the hub.",
    "",
    "## Field notes",
    "- Two pallets on their way to the same dock can arrive in either order. That is why a",
    "  dock has one on its way at a time, released when its count changes.",
    "- A section's order is accepted on its slot's pulse: RIPEN's M312 with D521 at 61,",
    "  STORE's M313 with D531 at 61 or 62.",
    "- FLEET's choosing rungs are the place for a charge: one more choice, ahead of the",
    "  slots, posted as D0 = 0 and D1 = 70. Only while X26 is off.",
    "- Every charge takes a vehicle off the floor for the drive to the charger and the",
    "  charge itself, and a charge always fills the battery. Topping up early costs more",
    "  than it saves. Leave it too late and the vehicle cannot finish its job and still",
    "  reach the charger. A battery lasts about a kilometer, a trip across the hub is 20 to",
    "  40 m, and a vehicle is usually in the middle of one when you decide.",
    "",
    "## Acceptance",
    "- Every truck leaves loaded, in sequence, in its slot, and no vehicle runs flat.",
    "- Scored on time as well: the hub's best program finishes each shift in about three and",
    "  a half minutes."
  ].join("\n"),
  hints: [
    "SHIP, the lines: one rung on X21 and not Y6, that computes Z6 as (D8 - 61) x 10, pushes D9 with SFWRP into D760Z6 with K=7, and turns Y6 on. Y6 then drops for a scan by itself, which is what lets the next line through.",
    "SHIP, the requests: a relay per dock, set once its stack count equals D15 (or D16) and reset when the stack is empty. While it is set, nothing is on its way and D751 is 0, POPP the stack into D751.",
    'SHIP, the claims: on M312 with D521 = 61, or M313 with D531 = 61, move K0 into D751, set a "on its way" relay and copy D61. Reset the relay once D61 no longer equals the copy. The same for OUT2 with M313, D531 = 62 and D62.',
    "FLEET: start from the dispatcher you were given. A charge is one more choice, first: K9 into D590 when D590 is 0, X26 is off and any of D81 to D83 is low, three compares in parallel. The post rung then needs a second row for K9: K0 into D0 and K70 into D1.",
    "How low is low: every percent is 10 m of driving. A vehicle has to finish the job it is on and drive to the charger, which can be the width of the hub away. Any sooner than that and the hub spends vehicles on charging it did not need yet."
  ],
  devices: [
    ...DC_MAILBOX,
    ...DC_INBOUND_1,
    ...DC_INBOUND_2,
    ...DC_QA,
    ...DC_QA_CODE,
    ...DC_ROOMS,
    ...DC_FLOW_LANES.slice(0, 2),
    ...DC_DRIVE_IN_LANES,
    ...DC_TRUCKS,
    ...DC_CHARGER,
    ...DC_ASN
  ],
  registers: [
    { address: "D751", label: "OUT1 wants", note: "the product SHIP asks for next, 0 once taken" },
    { address: "D752", label: "OUT2 wants", note: "the product SHIP asks for next, 0 once taken" },
    { address: "D760", label: "OUT1 order stack", note: "count, then lines in drop order" },
    { address: "D770", label: "OUT2 order stack", note: "count, then lines in drop order" }
  ],
  allowedInstructions: [
    "contact-no",
    "contact-nc",
    "contact-rising",
    "contact-falling",
    "compare",
    "mov",
    "math",
    "timer",
    "sfwr",
    "sfrd",
    "pop",
    "hwire",
    "coil-out",
    "coil-set",
    "coil-reset"
  ],
  indexRegisters: true,
  processId: "distribution",
  pous: hubSections({
    sections: SECTIONS5,
    open: ["SHIP", "FLEET"],
    programs: {
      RIPEN: ripenProgram("D751"),
      STORE: storeProgram({ lanes: [31, 32, 41, 42, 43], docks: WANTS })
    },
    maxRungs: { FLEET: 16, SHIP: 30 },
    briefs: { FLEET: FLEET_OPEN_BRIEF }
  }),
  tasks: hubTasks(SECTIONS5),
  taskAssignment: "fixed",
  symbols: "optional",
  globals: HUB_GLOBALS,
  plantConfig: {
    locs: "1,2,10,11,21,22,31,32,41,42,43,61,62,70",
    fleet: 3,
    asn: true,
    battery: true,
    v0Batt: 250,
    v1Batt: 180,
    v2Batt: 300,
    ...STOCK,
    in1: "101P,102P,103P,104P",
    inFirst: 2e3,
    inEvery: 5e3,
    in2: "304P,407P,305P",
    in2First: 7e4,
    in2Every: 25e3,
    trucks61: "334;3113",
    trucks62: "4434"
  },
  scenarios: [
    {
      name: "A shift at the hub",
      parMs: 215500,
      steps: [
        {
          label: "The first truck at each dock is loaded last stop first and leaves",
          holdMs: 19e4,
          until: { machine: { trucksOut: 2 } },
          expectMachine: { jam: false, stalled: false, blocked: false, late: false, flat: false }
        },
        {
          label: "The bananas ripen and go out on the second truck at OUT1",
          holdMs: 16e4,
          until: { machine: { trucksOut: 3 } },
          expectMachine: { jam: false, stalled: false, blocked: false, late: false, flat: false }
        }
      ]
    },
    {
      name: "Different orders",
      parMs: 198500,
      initialMachine: {
        c31: "302pn0",
        c32: "301pn0,303pn0",
        c41: "404pn0",
        c42: "406pn0,405pn0",
        c43: "403pn0",
        v0Batt: 200,
        v1Batt: 300,
        v2Batt: 160,
        trucks61: "4343;113",
        trucks62: "344"
      },
      steps: [
        {
          label: "Both docks load their first truck in reverse, from both kinds of lane",
          holdMs: 18e4,
          until: { machine: { trucksOut: 2 } },
          expectMachine: { jam: false, stalled: false, blocked: false, late: false, flat: false }
        },
        {
          label: "Ripe bananas and a tomato fill the last truck",
          holdMs: 185e3,
          until: { machine: { trucksOut: 3 } },
          expectMachine: { jam: false, stalled: false, blocked: false, late: false, flat: false }
        }
      ]
    }
  ]
};

// ../../dev/shm/automation_solver_work/repo/packages/shared/src/puzzle/content/index.ts
var PUZZLES = [
  directControl,
  sealIn,
  eStop,
  delayedStart,
  batchCounter,
  runOnTimer,
  flasher,
  conveyorStop,
  twoHandPress,
  elevatorAutoReturn,
  elevatorDispatch,
  elevatorDoors,
  elevatorFull,
  cabinetLamp,
  cabinetDol,
  cabinetTwoStation,
  cabinetReversing,
  cabinetIndication,
  cabinetReversingProtected,
  packBasics,
  packGroup,
  packLift,
  packFull,
  pickPlaceCycle,
  pickPlaceTray,
  pickPlaceSupply,
  pickPlaceFull,
  drillClampFeed,
  drillStation,
  drillSpindle,
  drillProduction,
  tankLevelReadout,
  tankTwoPosition,
  tankPControl,
  tankPid,
  tankAuto,
  axisJog,
  axisProfile,
  axisLoaded,
  axisCrane,
  asrsDrive,
  asrsPutAway,
  asrsRetrieval,
  asrsTwoLines,
  asrsReplenish,
  asrsDualCycle,
  factorySupervisor,
  factoryWeld,
  factoryConveyor,
  factoryHandling,
  factoryPaint,
  factoryAssembly,
  factoryLineCapstone,
  dcDispatch,
  dcLabel,
  dcFlowLanes,
  dcRipening,
  dcDriveIn,
  dcHub
].sort((a, b) => a.order - b.order);
function getPuzzle(slug) {
  return PUZZLES.find((p) => p.slug === slug);
}
function puzzleSlugs() {
  return PUZZLES.map((p) => p.slug);
}
export {
  AISLE_HALF_MM,
  ASSEMBLY_PLAIN,
  ASSEMBLY_TUNED,
  BAY,
  BAY_MM,
  CATEGORY_BLURBS,
  CATEGORY_ORDER,
  CATEGORY_TITLES,
  CATEGORY_TRACK,
  COMPARE_OPS,
  CONDUCTING_TYPES,
  CONV_PLAIN,
  CONV_TUNED,
  CORRECTNESS_WEIGHT,
  CabinetSim,
  DC_AISLES,
  DC_BAYS,
  DC_CMD,
  DC_EDGES,
  DC_IN,
  DC_JUNCTIONS,
  DC_LOCATIONS,
  DC_OUT,
  DC_PRODUCTS,
  DC_REG,
  DC_SECTIONS,
  DEFAULT_POU_ID,
  DEFAULT_TASK_ID,
  DEPOT_BAYS,
  DOCK_OUT_FRONT_MM,
  DOOR_MS,
  DRILL_STOCK,
  D_MAX,
  ENTER_FAR_MS,
  ENTER_MS,
  EXIT_FAR_MS,
  EXIT_NEAR_MS,
  FACTORY_LIMITS,
  FACTORY_SECTIONS,
  FORK_MS2 as FORK_MS,
  GOODS_IN_QUEUE,
  GRADE_DT,
  INDEX_REGISTER_COUNT,
  INT16_MAX,
  INT16_MIN,
  LANE_OFFSET_MM,
  LINE_DEVICES,
  LINE_INSTRUCTIONS,
  LINE_LIMITS,
  LINE_OWNS,
  LINE_SECTIONS,
  LINE_VARS,
  LINE_ZONES,
  MATH_MNEMONIC,
  MATH_OPS,
  MATH_SYMBOL,
  MAX_FLEET,
  MAX_SOLVE_ITERATIONS,
  OUTPUT_TYPES,
  PAINT_PLAIN,
  PAINT_TUNED,
  PAR_SLACK,
  PIVOT_MS,
  PUZZLES,
  QUEUE_MAX_N,
  QUEUE_MNEMONIC,
  QUEUE_TYPES,
  SCH_POLE,
  SCH_RAIL,
  SCH_SPAN,
  STATION_FRONT_MM,
  STORE_PLAIN,
  STORE_TUNED,
  SUP_PROGRAM,
  SimEngine,
  TEST_PLAIN,
  TEST_TUNED,
  TIMER_BASE_MS,
  TRACK_BLURBS,
  TRACK_ORDER,
  TRACK_TITLES,
  TRUCK_GAP_MS2 as TRUCK_GAP_MS,
  VALID_KINDS,
  VAR_KIND_DEVICE,
  WAREHOUSE_MATERIALS,
  WAREHOUSE_SLOTS,
  WELD_PLAIN,
  WELD_TUNED,
  WORD_TYPES,
  WRAP_MS,
  ZONE_MS,
  addressKind,
  aisleDir,
  aisleLength,
  allocateAddress,
  allowedDeviceKinds,
  analogDevices,
  assembleProject,
  axis,
  bayFrame,
  bayPos,
  buildSymbolTable,
  builtLocations,
  categoriesInTrack,
  defaultInputs,
  deriveSymbol,
  describeOperationError,
  deviceSymbol,
  distribution,
  edgePoint,
  editableSlots,
  effectiveAddress,
  emptyProgram,
  engineFor,
  evaluateRung,
  factory,
  factoryLine,
  farLane,
  filterChoices,
  formatAddress,
  formatDeviceRange,
  formatValueOperand,
  getProcess,
  getPuzzle,
  gradeProgram,
  gradeWiring,
  inDeviceRanges,
  initialProject,
  inputDevices,
  isAnalog,
  isConducting,
  isKind,
  isMultiPou,
  isOutput,
  isProject,
  isQueueInstruction,
  isValidAddress,
  isValidVarName,
  isValueOperand,
  isWordInstruction,
  layoutTerminals,
  lineProject,
  locationByCode,
  makeEmptyRung,
  missingDeclarations,
  nearLane,
  nodeIdFor,
  outputDevices,
  palletCode,
  parseAddress,
  parseDeviceRange,
  parseDeviceRanges,
  parsePallet,
  parseValueOperand,
  parseWordTarget,
  plantAtStart,
  plantSymbols,
  playerPouIds,
  poolFor,
  primeProcess,
  protectedRegisters,
  puzzleSlugs,
  readValue,
  registerProcess,
  requiredPlacements,
  resolveName,
  resolveProject,
  runnableProject,
  saturate16,
  scaleCounts,
  schematicPartsOf,
  schematicRegistryProblems,
  slotRegister,
  staticBase,
  symbolChoicesFor,
  takenAddresses,
  tank,
  tasksInScanOrder,
  terminalId,
  terminalsOf,
  throughputScore,
  toProgram,
  toProject,
  traceCabinetScenario,
  traceScenario,
  usesIndexRegister,
  validateDeclarations,
  validateProgram,
  validateWiring,
  warehouse,
  writtenAddresses
};

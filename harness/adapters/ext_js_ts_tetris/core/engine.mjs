import { clearFullRows, collidesAt, createGrid, mergePiece, stackHeight } from './board.mjs';
import { mulberry32 } from './rng.mjs';
import { cellsForPiece, getKicks, shuffledBag } from './pieces.mjs';
import { isDifficultClear, scoreClear } from './scoring.mjs';
import { classifyTSpin } from './tspin.mjs';
import { MutatorDirector } from './mutators/director.mjs';
import { BOLT_BREAKS, COLS, DRILL_CONE_WIDTH, DRILL_DEPTH, LINES_PER_LEVEL, MAX_LEVEL, SECONDS_PER_LEVEL, SPECIAL_PROBABILITY, TOTAL_ROWS, VISIBLE_ROWS, emptyRunStats } from './types.mjs';
export const SPECIAL_KINDS = [
    'bomb',
    'bolt',
    'drill',
    'chatarra'
];
const LOCK_DELAY = 0.5;
const MAX_LOCK_RESETS = 15;
const LOG_GRAVITY_K = (1 - 0.06415158495985583) / Math.log(20);
export function gravityInterval(level) {
    const l = Math.max(1, level);
    const t = 1 - LOG_GRAVITY_K * Math.log(l);
    return Math.min(1, Math.max(0.03, t));
}
export class TetrisEngine {
    grid = createGrid();
    active = null;
    queue = [];
    holdKind = null;
    holdSpecial = null;
    canHold = true;
    phase = 'ready';
    score = 0;
    lines = 0;
    level = 1;
    combo = -1;
    stats = emptyRunStats();
    lastActionWasRotation = false;
    lastKickIndex = 0;
    b2bChain = 0;
    linesAtLevelStart = 0;
    levelTime = 0;
    softDrop = false;
    mode;
    seed;
    special = null;
    slippery = false;
    mutators;
    pendingSpecial = null;
    drillUsed = false;
    holdDrillUsed = false;
    hailColumns = [];
    drillColumns = [];
    gridVersion = 0;
    pieceVersion = 0;
    _stackHeight = -1;
    get stackHeight() {
        return this._stackHeight;
    }
    refreshStackHeight() {
        this._stackHeight = stackHeight(this.grid);
    }
    fallAcc = 0;
    lockAcc = 0;
    lockResets = 0;
    rng;
    onEvent;
    constructor(opts = {}){
        this.rng = opts.rng ?? Math.random;
        this.onEvent = opts.onEvent;
        this.mode = opts.mode ?? 'classic';
        this.seed = opts.seed;
        this.chaosRng = mulberry32(opts.seed ?? 0);
        this.mutators = new MutatorDirector({
            seed: opts.seed ?? 0,
            enabled: this.mode === 'chaos',
            host: this,
            config: opts.mutatorConfig,
            onEvent: opts.onMutatorEvent
        });
    }
    emit(e) {
        this.onEvent?.(e);
    }
    start(startLevel = 1) {
        const firstLevel = Math.min(MAX_LEVEL, Math.max(1, Math.floor(startLevel)));
        this.grid = createGrid();
        this.queue = [];
        this.holdKind = null;
        this.holdSpecial = null;
        this.holdDrillUsed = false;
        this.canHold = true;
        this.score = 0;
        this.lines = 0;
        this.level = firstLevel;
        this.combo = -1;
        this.stats = emptyRunStats();
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.b2bChain = 0;
        this.linesAtLevelStart = 0;
        this.levelTime = 0;
        this.fallAcc = 0;
        this.lockAcc = 0;
        this.lockResets = 0;
        this.softDrop = false;
        this.slippery = false;
        this.hailColumns = [];
        this.drillColumns = [];
        this.refreshStackHeight();
        this.gridVersion++;
        this.pendingSpecial = this.rollSpecial();
        this.mutators.reset();
        this.refillQueue();
        this.phase = 'playing';
        this.spawn();
    }
    pause() {
        if (this.phase === 'playing') this.phase = 'paused';
    }
    resume() {
        if (this.phase === 'paused') this.phase = 'playing';
    }
    refillQueue() {
        while(this.queue.length < 7)this.queue.push(...shuffledBag(this.rng));
    }
    chaosRng;
    rollSpecial() {
        if (this.mode !== 'chaos') return null;
        if (this.chaosRng() >= SPECIAL_PROBABILITY) return null;
        return SPECIAL_KINDS[Math.floor(this.chaosRng() * SPECIAL_KINDS.length) ?? 0] ?? 'bomb';
    }
    nextSpecial() {
        const got = this.pendingSpecial;
        this.pendingSpecial = this.rollSpecial();
        return got;
    }
    peekSpecial() {
        return this.pendingSpecial;
    }
    spawn() {
        this.refillQueue();
        const kind = this.queue.shift();
        this.refillQueue();
        this.special = this.nextSpecial();
        this.active = {
            kind,
            rotation: 0,
            x: Math.floor(COLS / 2) - 1,
            y: VISIBLE_ROWS - 2
        };
        this.fallAcc = 0;
        this.lockAcc = 0;
        this.lockResets = 0;
        this.drillUsed = false;
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.pieceVersion++;
        if (this.collidesActive()) {
            this.phase = 'gameover';
            this.emit({
                type: 'gameover',
                scoreGained: this.score
            });
        } else {
            this.emit({
                type: 'spawn'
            });
        }
    }
    collidesActive() {
        if (!this.active) return false;
        return collidesAt(this.grid, this.active.kind, this.active.rotation, this.active.x, this.active.y);
    }
    activeCells() {
        if (!this.active) return [];
        return this.cellsAt(this.active.x, this.active.y);
    }
    cellsAt(x, y) {
        if (!this.active) return [];
        return cellsForPiece(this.active.kind, this.active.rotation, x, y);
    }
    ghostY() {
        if (!this.active) return 0;
        const { kind, rotation, x } = this.active;
        let y = this.active.y;
        while(!collidesAt(this.grid, kind, rotation, x, y - 1))y--;
        return y;
    }
    ghostCells() {
        if (!this.active) return [];
        return this.cellsAt(this.active.x, this.ghostY());
    }
    touchingGround() {
        if (!this.active) return false;
        const { kind, rotation, x, y } = this.active;
        return collidesAt(this.grid, kind, rotation, x, y - 1);
    }
    update(dt) {
        if (this.phase !== 'playing' || !this.active) return;
        this.mutators.update(dt);
        if (this.phase !== 'playing' || !this.active) return;
        this.levelTime += dt;
        if (this.level < MAX_LEVEL && this.levelTime >= SECONDS_PER_LEVEL) this.levelUp();
        const interval = this.softDrop ? Math.min(0.05, gravityInterval(this.level) / 20) : gravityInterval(this.level);
        if (this.touchingGround()) {
            if (this.drillSink()) return;
            this.lockAcc += dt;
            if (this.lockAcc >= LOCK_DELAY) this.lockPiece();
            return;
        }
        this.lockAcc = 0;
        this.fallAcc += dt;
        let guard = 0;
        while(this.fallAcc >= interval && guard++ < 40){
            this.fallAcc -= interval;
            if (!this.stepDown(this.softDrop ? 1 : 0)) break;
            if (!this.active || this.phase !== 'playing') break;
            if (this.touchingGround()) break;
        }
    }
    levelUp() {
        if (this.level >= MAX_LEVEL) {
            this.levelTime = SECONDS_PER_LEVEL;
            return;
        }
        this.level += 1;
        this.linesAtLevelStart = this.lines;
        this.levelTime = 0;
        this.emit({
            type: 'levelup',
            level: this.level
        });
    }
    levelProgress() {
        const into = Math.max(0, this.lines - this.linesAtLevelStart);
        const linesIntoLevel = Math.min(LINES_PER_LEVEL, into);
        if (this.level >= MAX_LEVEL) return {
            ratio: 1,
            source: 'lines',
            linesIntoLevel,
            atMax: true
        };
        const lineRatio = linesIntoLevel / LINES_PER_LEVEL;
        const timeRatio = Math.min(1, this.levelTime / SECONDS_PER_LEVEL);
        return lineRatio >= timeRatio ? {
            ratio: lineRatio,
            source: 'lines',
            linesIntoLevel,
            atMax: false
        } : {
            ratio: timeRatio,
            source: 'time',
            linesIntoLevel,
            atMax: false
        };
    }
    stepDown(softPoints) {
        if (!this.active) return false;
        const { kind, rotation, x } = this.active;
        if (collidesAt(this.grid, kind, rotation, x, this.active.y - 1)) return false;
        this.active.y -= 1;
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.pieceVersion++;
        if (softPoints > 0) this.score += softPoints;
        return true;
    }
    move(dx) {
        if (this.phase !== 'playing' || !this.active) return false;
        if (!this.shiftLateral(dx)) return false;
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.pieceVersion++;
        this.emit({
            type: 'move'
        });
        this.resetLockDelay();
        return true;
    }
    shiftLateral(dx) {
        if (!this.active) return false;
        const { kind, rotation, x, y } = this.active;
        if (collidesAt(this.grid, kind, rotation, x + dx, y)) return false;
        this.active.x += dx;
        return true;
    }
    pushWind(dir) {
        if (this.phase !== 'playing' || !this.active) return false;
        if (!this.shiftLateral(dir)) return false;
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.pieceVersion++;
        this.resetLockDelay();
        return true;
    }
    setSlippery(on) {
        this.slippery = on;
    }
    get slipperyRepeatBoost() {
        return this.slippery ? 0.55 : 1;
    }
    moveDown() {
        if (this.phase !== 'playing' || !this.active) return false;
        const ok = this.stepDown(1);
        if (ok) {
            this.resetLockDelay();
            return true;
        }
        if (this.drillSink()) return true;
        return false;
    }
    rotate(dir) {
        if (this.phase !== 'playing' || !this.active) return false;
        const from = this.active.rotation;
        const to = ((from + dir) % 4 + 4) % 4;
        const kicks = getKicks(this.active.kind, from, to);
        for(let i = 0; i < kicks.length; i++){
            const k = kicks[i];
            if (k === undefined) continue;
            const tx = this.active.x + k.x;
            const ty = this.active.y + k.y;
            if (!collidesAt(this.grid, this.active.kind, to, tx, ty)) {
                this.active.rotation = to;
                this.active.x = tx;
                this.active.y = ty;
                this.lastActionWasRotation = true;
                this.lastKickIndex = i;
                this.pieceVersion++;
                this.emit({
                    type: 'rotate'
                });
                this.resetLockDelay();
                return true;
            }
        }
        return false;
    }
    resetLockDelay() {
        if (this.touchingGround() && this.lockResets < MAX_LOCK_RESETS) {
            this.lockAcc = 0;
            this.lockResets++;
        }
    }
    hardDrop() {
        if (this.phase !== 'playing' || !this.active) return;
        const landingY = this.ghostY();
        const distance = this.active.y - landingY;
        this.active.y = landingY;
        this.pieceVersion++;
        this.score += distance * 2;
        this.stats.hardDrops += 1;
        this.emit({
            type: 'harddrop',
            cells: this.activeCells(),
            distance
        });
        this.drillSink();
        this.lockPiece();
    }
    hold() {
        if (this.phase !== 'playing' || !this.active || !this.canHold) return;
        const cur = this.active.kind;
        const curSpecial = this.special;
        const curUsed = this.drillUsed;
        if (this.holdKind === null) {
            this.holdKind = cur;
            this.holdSpecial = curSpecial;
            this.holdDrillUsed = curUsed;
            this.spawn();
        } else {
            const tmp = this.holdKind;
            const tmpSpecial = this.holdSpecial;
            const tmpUsed = this.holdDrillUsed;
            this.holdKind = cur;
            this.holdSpecial = curSpecial;
            this.holdDrillUsed = curUsed;
            this.special = tmpSpecial;
            this.drillUsed = tmpUsed;
            this.active = {
                kind: tmp,
                rotation: 0,
                x: Math.floor(COLS / 2) - 1,
                y: VISIBLE_ROWS - 2
            };
            this.fallAcc = 0;
            this.lockAcc = 0;
            this.lockResets = 0;
            this.lastActionWasRotation = false;
            this.lastKickIndex = 0;
            this.pieceVersion++;
            if (this.collidesActive()) {
                this.phase = 'gameover';
                this.emit({
                    type: 'gameover',
                    scoreGained: this.score
                });
            } else {
                this.emit({
                    type: 'spawn'
                });
            }
        }
        if (this.phase !== 'playing') return;
        this.canHold = false;
        this.stats.holds += 1;
        this.emit({
            type: 'hold'
        });
    }
    peekNext(count = 5) {
        return this.queue.slice(0, count);
    }
    result() {
        return {
            score: this.score,
            level: this.level,
            lines: this.lines,
            mode: this.mode,
            seed: this.seed
        };
    }
    specialPreview() {
        if (this.phase !== 'playing' || !this.active || !this.special) return null;
        if (this.special === 'drill' && this.drillUsed) return null;
        const cells = this.ghostCells();
        if (cells.length === 0) return null;
        if (this.special === 'bomb') {
            const rows = this.bombRowsFor(cells);
            if (rows.length === 0) return null;
            return {
                kind: 'bomb',
                rows,
                cells: this.cellsInRows(rows)
            };
        }
        if (this.special === 'bolt') {
            return {
                kind: 'bolt',
                rows: [],
                cells: this.boltTargets(cells)
            };
        }
        if (this.special === 'chatarra') {
            return {
                kind: 'chatarra',
                rows: [],
                cells
            };
        }
        return {
            kind: 'drill',
            rows: [],
            cells: this.drillTargets(cells)
        };
    }
    bombRowsFor(cells) {
        if (cells.length === 0) return [];
        let minY = Number.POSITIVE_INFINITY;
        for (const c of cells)minY = Math.min(minY, c.y);
        if (!Number.isFinite(minY)) return [];
        const rowA = Math.max(0, Math.min(TOTAL_ROWS - 1, minY));
        const rowB = rowA > 0 ? rowA - 1 : Math.min(TOTAL_ROWS - 1, rowA + 1);
        return rowA === rowB ? [
            rowA
        ] : [
            rowA,
            rowB
        ];
    }
    cellsInRows(rows) {
        const out = [];
        for (const y of rows){
            const row = this.grid[y];
            if (!row) continue;
            for(let x = 0; x < COLS; x++)if (row[x] !== 0 && row[x] !== undefined) out.push({
                x,
                y
            });
        }
        return out;
    }
    boltTargets(cells) {
        if (cells.length === 0) return [];
        const baseY = new Map();
        for (const c of cells){
            const cur = baseY.get(c.x);
            if (cur === undefined || c.y < cur) baseY.set(c.x, c.y);
        }
        const under = [];
        for (const [x, base] of baseY){
            for(let y = base - 1; y >= 0; y--){
                const row = this.grid[y];
                if (row && row[x] !== 0) under.push({
                    x,
                    y
                });
            }
        }
        under.sort((a, b)=>b.y - a.y || a.x - b.x);
        return under.slice(0, BOLT_BREAKS);
    }
    drillTargets(cells) {
        if (cells.length === 0) return [];
        let minY = Number.POSITIVE_INFINITY;
        for (const c of cells)minY = Math.min(minY, c.y);
        if (!Number.isFinite(minY) || minY <= 0) return [];
        const sink = Math.min(DRILL_DEPTH, minY);
        const baseY = new Map();
        for (const c of cells){
            const cur = baseY.get(c.x);
            if (cur === undefined || c.y < cur) baseY.set(c.x, c.y);
        }
        const out = [];
        for (const [x, base] of baseY){
            for(let y = base - 1; y >= base - sink; y--){
                const row = this.grid[y];
                if (row && row[x] !== 0) out.push({
                    x,
                    y
                });
            }
        }
        return out;
    }
    applyJunk(cells) {
        const placed = [];
        for (const c of cells){
            const row = this.grid[c.y];
            if (row && row[c.x] === 0) {
                row[c.x] = 'X';
                placed.push({
                    x: c.x,
                    y: c.y
                });
            }
        }
        if (placed.length === 0) return;
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'junk',
            cells: placed
        });
    }
    applyBomb(cells) {
        const rows = this.bombRowsFor(cells);
        if (rows.length === 0) return;
        const blast = this.cellsInRows(rows);
        if (blast.length === 0) return;
        for (const y of rows){
            const row = this.grid[y];
            if (!row) continue;
            for(let x = 0; x < COLS; x++)row[x] = 0;
        }
        this.settleColumns();
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'bomb',
            rows,
            cells: blast
        });
    }
    applyBolt(cells) {
        const broken = this.boltTargets(cells);
        if (broken.length === 0) return;
        for (const c of broken){
            const row = this.grid[c.y];
            if (row) row[c.x] = 0;
        }
        this.settleColumns();
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'bolt',
            rows: [
                ...new Set(broken.map((c)=>c.y))
            ],
            cells: broken
        });
    }
    drillSink() {
        if (this.phase !== 'playing' || !this.active || this.special !== 'drill' || this.drillUsed) return false;
        const cells = this.activeCells();
        if (cells.length === 0) return false;
        let minY = Number.POSITIVE_INFINITY;
        for (const c of cells)minY = Math.min(minY, c.y);
        if (!Number.isFinite(minY) || minY <= 0) return false;
        const bored = this.drillTargets(cells);
        for (const c of bored){
            const row = this.grid[c.y];
            if (row) row[c.x] = 0;
        }
        let sink = Math.min(DRILL_DEPTH, minY);
        while(sink > 0 && collidesAt(this.grid, this.active.kind, this.active.rotation, this.active.x, this.active.y - sink))sink--;
        if (sink <= 0) return false;
        this.active.y -= sink;
        this.lastActionWasRotation = false;
        this.lastKickIndex = 0;
        this.drillUsed = true;
        this.refreshStackHeight();
        this.gridVersion++;
        this.pieceVersion++;
        this.emit({
            type: 'drill',
            cells: bored
        });
        return true;
    }
    settleColumns() {
        let moved = false;
        for(let x = 0; x < COLS; x++){
            let write = 0;
            for(let y = 0; y < this.grid.length; y++){
                const row = this.grid[y];
                if (!row) continue;
                const v = row[x];
                if (v !== 0 && v !== undefined) {
                    if (y !== write) {
                        const target = this.grid[write];
                        if (target) {
                            target[x] = v;
                            row[x] = 0;
                            moved = true;
                        }
                    }
                    write++;
                }
            }
        }
        if (moved) {
            this.refreshStackHeight();
            this.gridVersion++;
        }
        return moved;
    }
    lockPiece() {
        if (!this.active) return;
        const cells = this.activeCells();
        const special = this.special;
        const pieceKind = this.active.kind;
        const tSpin = special !== null ? 'none' : classifyTSpin({
            kind: pieceKind,
            rotation: this.active.rotation,
            x: this.active.x,
            y: this.active.y,
            grid: this.grid,
            lastActionWasRotation: this.lastActionWasRotation,
            lastKickIndex: this.lastKickIndex
        });
        this.stats.pieces += 1;
        if (special !== null) {
            if (special === 'bomb') this.applyBomb(cells);
            else if (special === 'bolt') this.applyBolt(cells);
            else if (special === 'chatarra') this.applyJunk(cells);
            this.combo = -1;
            this.b2bChain = 0;
        } else {
            mergePiece(this.grid, cells, pieceKind);
            this.refreshStackHeight();
            this.gridVersion++;
            this.emit({
                type: 'lock',
                cells
            });
            const cleared = clearFullRows(this.grid);
            if (cleared.length > 0) {
                const n = Math.min(4, cleared.length);
                const clearType = n === 1 ? 'single' : n === 2 ? 'double' : n === 3 ? 'triple' : 'tetris';
                const perfectClear = stackHeight(this.grid) < 0;
                const difficult = isDifficultClear(clearType, tSpin);
                const b2bActive = difficult && this.b2bChain > 0;
                const combo = this.combo + 1;
                const scored = scoreClear({
                    lines: n,
                    clearType,
                    tSpin,
                    b2bActive,
                    level: this.level,
                    combo,
                    perfectClear
                });
                this.b2bChain = difficult ? this.b2bChain + 1 : 0;
                this.combo = combo;
                this.score += scored.total;
                this.lines += cleared.length;
                this.stats.clears[clearType] += 1;
                if (tSpin === 'mini') this.stats.tspins.mini += 1;
                else if (tSpin === 'full') this.stats.tspins.full += 1;
                this.stats.maxCombo = Math.max(this.stats.maxCombo, combo);
                this.stats.maxB2b = Math.max(this.stats.maxB2b, this.b2bChain);
                if (perfectClear) this.stats.perfectClears += 1;
                const levelsGained = Math.floor((this.lines - this.linesAtLevelStart) / LINES_PER_LEVEL);
                const appliedLevels = Math.max(0, Math.min(levelsGained, MAX_LEVEL - this.level));
                if (appliedLevels > 0) {
                    this.level += appliedLevels;
                    this.linesAtLevelStart += appliedLevels * LINES_PER_LEVEL;
                    this.levelTime = 0;
                }
                this.emit({
                    type: 'clear',
                    lines: cleared.length,
                    clearType,
                    rows: cleared,
                    cells,
                    scoreGained: scored.total,
                    level: this.level,
                    comboCount: combo > 0 ? combo : 0,
                    tSpin,
                    b2b: this.b2bChain,
                    perfectClear
                });
                if (appliedLevels > 0) this.emit({
                    type: 'levelup',
                    level: this.level
                });
                if (combo > 0) this.emit({
                    type: 'combo',
                    comboCount: combo,
                    comboBonus: scored.comboBonus,
                    level: this.level
                });
            } else {
                this.combo = -1;
                this.b2bChain = 0;
                if (tSpin !== 'none') {
                    const scored = scoreClear({
                        lines: 0,
                        clearType: null,
                        tSpin,
                        b2bActive: false,
                        level: this.level,
                        combo: 0,
                        perfectClear: false
                    });
                    this.score += scored.total;
                    if (tSpin === 'mini') this.stats.tspins.mini += 1;
                    else this.stats.tspins.full += 1;
                    this.emit({
                        type: 'tspin',
                        kind: tSpin,
                        scoreGained: scored.total
                    });
                }
            }
        }
        this.special = null;
        this.canHold = true;
        if (this.phase === 'playing') this.spawn();
    }
    lightningStrike(cells) {
        for (const c of cells){
            const row = this.grid[c.y];
            if (row) row[c.x] = 0;
        }
        this.settleColumns();
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'lightning',
            cells
        });
    }
    occupiedColumns() {
        const out = [];
        for(let x = 0; x < COLS; x++){
            let occ = false;
            for(let y = 0; y < TOTAL_ROWS; y++){
                const v = this.grid[y]?.[x];
                if (v !== 0 && v !== undefined) {
                    occ = true;
                    break;
                }
            }
            if (occ) out.push(x);
        }
        return out;
    }
    topCell(col) {
        for(let y = TOTAL_ROWS - 1; y >= 0; y--){
            const v = this.grid[y]?.[col];
            if (v !== 0 && v !== undefined) return y;
        }
        return -1;
    }
    dropHail(columns) {
        for (const x of columns){
            let top = -1;
            for(let y = 0; y < TOTAL_ROWS; y++)if (this.grid[y]?.[x] !== 0 && this.grid[y]?.[x] !== undefined) top = y;
            const land = top + 1;
            if (land >= 0 && land < TOTAL_ROWS) {
                const row = this.grid[land];
                if (row) row[x] = 'G';
            }
            if (!this.hailColumns.includes(x)) this.hailColumns.push(x);
        }
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'hail',
            columns
        });
    }
    meltHail() {
        for(let y = 0; y < TOTAL_ROWS; y++){
            const row = this.grid[y];
            if (!row) continue;
            for(let x = 0; x < COLS; x++)if (row[x] === 'G') row[x] = 0;
        }
        this.hailColumns = [];
        this.refreshStackHeight();
        this.gridVersion++;
    }
    drillStrike(column) {
        let top = -1;
        for(let y = TOTAL_ROWS - 1; y >= 0; y--){
            const v = this.grid[y]?.[column];
            if (v !== 0 && v !== undefined) {
                top = y;
                break;
            }
        }
        if (top < 0) return;
        const cells = [];
        const coneWidth = DRILL_CONE_WIDTH;
        for(let y = top; y >= 0; y--){
            const progress = top === 0 ? 1 : (top - y) / top;
            const w = Math.floor(coneWidth * (1 + progress));
            const row = this.grid[y];
            if (!row) continue;
            const xMin = Math.max(0, column - w);
            const xMax = Math.min(COLS - 1, column + w);
            for(let x = xMin; x <= xMax; x++){
                if (row[x] !== 0 && row[x] !== undefined) {
                    row[x] = 'R';
                    cells.push({
                        x,
                        y
                    });
                }
            }
        }
        if (!this.drillColumns.includes(column)) this.drillColumns.push(column);
        this.refreshStackHeight();
        this.gridVersion++;
        this.emit({
            type: 'drill-strike',
            column,
            cells
        });
    }
}


//# sourceURL=engine.ts
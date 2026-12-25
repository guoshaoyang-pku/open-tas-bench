import { COLS } from '../types.mjs';
import { mulberry32 } from '../rng.mjs';
import { DEFAULT_MUTATOR_CONFIG } from './config.mjs';
const SEED_SALT = 0x5bd1e995;
export class MutatorDirector {
    config;
    seed;
    enabled;
    host;
    onEvent;
    rng;
    phase = 'idle';
    current = null;
    last = null;
    timer = 0;
    windDir = 1;
    gustTimer = 0;
    gustWarned = false;
    strikeTimer = 0;
    fallTimer = 0;
    meltTimer = 0;
    hasHail = false;
    drillTimer = 0;
    drillWarned = false;
    drillColumn = -1;
    constructor(opts){
        this.seed = opts.seed >>> 0;
        this.enabled = opts.enabled;
        this.host = opts.host;
        this.onEvent = opts.onEvent;
        const merged = {
            ...DEFAULT_MUTATOR_CONFIG,
            ...opts.config ?? {}
        };
        this.config = {
            ...merged,
            windWarnSec: Math.max(1, merged.windWarnSec)
        };
        this.rng = this.createRng();
        this.timer = this.config.firstDelaySec;
    }
    reset() {
        if (this.current === 'rain') this.host.setSlippery(false);
        this.rng = this.createRng();
        this.phase = 'idle';
        this.current = null;
        this.last = null;
        this.timer = this.config.firstDelaySec;
        this.gustTimer = 0;
        this.gustWarned = false;
        this.strikeTimer = 0;
        this.fallTimer = 0;
        this.meltTimer = 0;
        this.hasHail = false;
        this.drillTimer = 0;
        this.drillWarned = false;
        this.drillColumn = -1;
    }
    get activeMutator() {
        return this.phase === 'active' ? this.current : null;
    }
    get warningMutator() {
        return this.phase === 'warn' ? this.current : null;
    }
    isActive(id) {
        return this.phase === 'active' && this.current === id;
    }
    update(dt) {
        if (!this.enabled || dt <= 0) return;
        if (this.hasHail) {
            this.meltTimer -= dt;
            if (this.meltTimer <= 0) {
                this.host.meltHail();
                this.hasHail = false;
            }
        }
        if (this.phase === 'idle') {
            this.timer -= dt;
            if (this.timer > 0) return;
            const next = this.pick();
            if (!next) return;
            this.current = next;
            this.phase = 'warn';
            this.timer = this.config.warnSec;
            this.emit({
                kind: 'warn',
                mutator: next,
                seconds: this.config.warnSec
            });
            return;
        }
        if (this.phase === 'warn') {
            this.timer -= dt;
            if (this.timer > 0) return;
            const mutator = this.current;
            if (!mutator) {
                this.phase = 'idle';
                this.timer = this.config.cooldownSec;
                return;
            }
            this.phase = 'active';
            this.timer = this.config.activeSec;
            this.emit({
                kind: 'start',
                mutator,
                seconds: this.config.activeSec
            });
            if (mutator === 'rain') this.host.setSlippery(true);
            else if (mutator === 'wind') this.beginWind();
            else if (mutator === 'lightning') {
                this.strikeTimer = Math.min(this.config.activeSec, Math.max(0.1, this.config.lightningFirstStrikeSec));
            } else if (mutator === 'hail') {
                this.fallTimer = Math.min(this.config.activeSec, Math.max(0.1, this.config.hailFirstFallSec));
            } else if (mutator === 'drill') {
                this.drillTimer = Math.min(this.config.activeSec, Math.max(0.1, this.config.drillFirstStrikeSec));
                this.drillWarned = false;
                this.drillColumn = -1;
            }
            return;
        }
        this.timer -= dt;
        if (this.current === 'wind') this.updateWind(dt);
        else if (this.current === 'lightning') this.updateLightning(dt);
        else if (this.current === 'hail') this.updateHail(dt);
        else if (this.current === 'drill') this.updateDrill(dt);
        if (this.timer <= 0) this.finishActive();
    }
    createRng() {
        return mulberry32((this.seed ^ SEED_SALT) >>> 0);
    }
    emit(e) {
        this.onEvent?.(e);
    }
    pick() {
        const pool = this.config.pool;
        if (pool.length === 0) return null;
        const usable = pool.length > 1 ? pool.filter((m)=>m !== this.last) : pool;
        const idx = Math.min(usable.length - 1, Math.floor(this.rng() * usable.length));
        return usable[Math.max(0, idx)] ?? null;
    }
    pickDir() {
        return this.rng() < 0.5 ? -1 : 1;
    }
    beginWind() {
        this.windDir = this.pickDir();
        this.gustTimer = Math.min(this.config.activeSec, Math.max(this.config.windWarnSec, this.config.windFirstGustSec));
        this.gustWarned = false;
    }
    updateWind(dt) {
        this.gustTimer -= dt;
        if (!this.gustWarned && this.gustTimer <= this.config.windWarnSec) {
            this.gustWarned = true;
            this.emit({
                kind: 'wind-warn',
                dir: this.windDir,
                seconds: this.config.windWarnSec
            });
        }
        if (this.gustTimer > 0) return;
        const dir = this.windDir;
        const moved = this.host.pushWind(dir);
        this.emit({
            kind: 'wind-gust',
            dir,
            moved
        });
        this.windDir = this.pickDir();
        this.gustTimer = this.config.windIntervalSec;
        this.gustWarned = false;
        if (this.gustTimer <= this.config.windWarnSec) {
            this.gustWarned = true;
            this.emit({
                kind: 'wind-warn',
                dir: this.windDir,
                seconds: this.config.windWarnSec
            });
        }
    }
    updateLightning(dt) {
        this.strikeTimer -= dt;
        if (this.strikeTimer > 0) return;
        const cells = this.pickLightningCells();
        if (cells.length > 0) {
            this.host.lightningStrike(cells);
            this.emit({
                kind: 'lightning',
                cells
            });
        }
        this.strikeTimer = this.config.lightningIntervalSec;
    }
    updateHail(dt) {
        this.fallTimer -= dt;
        if (this.fallTimer > 0) return;
        const columns = this.pickHailColumns();
        if (columns.length > 0) {
            this.host.dropHail(columns);
            this.emit({
                kind: 'hail',
                columns
            });
            this.hasHail = true;
            this.meltTimer = this.config.hailMeltSec;
        }
        this.fallTimer = this.config.hailIntervalSec;
    }
    pickLightningCells() {
        const breaks = this.config.lightningBreaks;
        const cols = this.host.occupiedColumns();
        if (cols.length === 0) return [];
        const count = Math.min(breaks, cols.length);
        const pool = [
            ...cols
        ];
        const chosenCols = [];
        for(let i = 0; i < count && pool.length > 0; i++){
            const idx = Math.min(pool.length - 1, Math.floor(this.rng() * pool.length));
            chosenCols.push(pool.splice(idx, 1)[0]);
        }
        const cells = [];
        for (const c of chosenCols){
            const y = this.host.topCell(c);
            if (y >= 0) cells.push({
                x: c,
                y
            });
        }
        return cells;
    }
    pickHailColumns() {
        const count = this.config.hailMaxPerWave;
        const pool = Array.from({
            length: COLS
        }, (_, i)=>i);
        const out = [];
        for(let i = 0; i < count && pool.length > 0; i++){
            const idx = Math.min(pool.length - 1, Math.floor(this.rng() * pool.length));
            out.push(pool.splice(idx, 1)[0]);
        }
        return out;
    }
    updateDrill(dt) {
        this.drillTimer -= dt;
        if (!this.drillWarned && this.drillTimer <= this.config.drillWarnSec) {
            this.drillWarned = true;
            this.drillColumn = this.pickDrillColumn();
            if (this.drillColumn >= 0) {
                this.emit({
                    kind: 'drill-warn',
                    column: this.drillColumn,
                    seconds: this.config.drillWarnSec
                });
            }
        }
        if (this.drillTimer > 0) return;
        if (this.drillColumn < 0) {
            this.drillColumn = this.pickDrillColumn();
        }
        if (this.drillColumn >= 0) {
            this.host.drillStrike(this.drillColumn);
            this.emit({
                kind: 'drill',
                column: this.drillColumn,
                cells: []
            });
            this.drillColumn = -1;
        }
        this.drillTimer = this.config.drillIntervalSec;
    }
    pickDrillColumn() {
        const cols = this.host.occupiedColumns();
        if (cols.length === 0) return -1;
        const idx = Math.min(cols.length - 1, Math.floor(this.rng() * cols.length));
        return cols[idx];
    }
    finishActive() {
        const mutator = this.current;
        if (mutator) {
            if (mutator === 'rain') this.host.setSlippery(false);
            this.emit({
                kind: 'end',
                mutator
            });
            this.last = mutator;
        }
        this.current = null;
        this.phase = 'idle';
        this.timer = this.config.cooldownSec;
        this.gustTimer = 0;
        this.gustWarned = false;
        this.strikeTimer = 0;
        this.fallTimer = 0;
    }
}


//# sourceURL=mutators/director.ts
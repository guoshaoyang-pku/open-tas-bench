"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InputState = void 0;
/**
 * Queue of direction intents. The engine drains the queue each tick; the
 * most recently pressed direction takes priority. Holding a key keeps a
 * single intent alive.
 */
class InputState {
    constructor() {
        this.queue = [];
    }
    /** Enqueue a direction (e.g. on keydown). Duplicates are not queued twice. */
    press(dir) {
        if (this.queue.length > 0 && this.queue[this.queue.length - 1] === dir)
            return;
        this.queue.push(dir);
    }
    /** Remove a direction from the queue (e.g. on keyup). */
    release(dir) {
        const idx = this.queue.indexOf(dir);
        if (idx >= 0)
            this.queue.splice(idx, 1);
    }
    /**
     * Pop the next intent (last-pressed wins). Returns null when the queue
     * is empty or the queue is dominated by releases.
     */
    poll() {
        if (this.queue.length === 0)
            return null;
        return this.queue[this.queue.length - 1];
    }
    clear() {
        this.queue.length = 0;
    }
    get size() {
        return this.queue.length;
    }
}
exports.InputState = InputState;

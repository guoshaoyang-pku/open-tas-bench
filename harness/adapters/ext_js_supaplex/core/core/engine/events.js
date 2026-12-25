"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EventBus = void 0;
/** Minimal typed event bus for engine → app communication. */
class EventBus {
    constructor() {
        this.listeners = new Set();
    }
    on(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    emit(event) {
        for (const listener of this.listeners) {
            listener(event);
        }
    }
    clear() {
        this.listeners.clear();
    }
}
exports.EventBus = EventBus;

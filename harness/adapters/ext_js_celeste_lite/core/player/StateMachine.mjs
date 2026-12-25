import { subFloat, toFloat } from "./math.mjs";
function isCoroutine(value) {
    return !!value && typeof value === "object" && "next" in value;
}
class CoroutineRunner {
    active = false;
    finished = true;
    waitTimer = 0;
    ended = false;
    stack = [];
    cancel() {
        this.active = false;
        this.finished = true;
        this.waitTimer = 0;
        this.stack = [];
        this.ended = true;
    }
    replace(coroutine) {
        this.active = true;
        this.finished = false;
        this.waitTimer = 0;
        this.stack = [
            coroutine
        ];
        this.ended = true;
    }
    update(dt) {
        this.ended = false;
        if (this.waitTimer > 0) {
            this.waitTimer = subFloat(this.waitTimer, dt);
            return;
        }
        if (!this.active || this.stack.length === 0) {
            return;
        }
        const current = this.stack[this.stack.length - 1];
        const next = current.next();
        if (!next.done && !this.ended) {
            if (typeof next.value === "number") {
                this.waitTimer = toFloat(next.value);
            } else if (isCoroutine(next.value)) {
                this.stack.push(next.value);
            }
            return;
        }
        if (!this.ended) {
            this.stack.pop();
            if (this.stack.length === 0) {
                this.active = false;
                this.finished = true;
            }
        }
    }
}
export class StateMachine {
    changedStates = false;
    locked = false;
    previousState;
    callbacks = new Map();
    coroutine = new CoroutineRunner();
    stateValue;
    constructor(initialState){
        this.stateValue = initialState;
        this.previousState = initialState;
    }
    get state() {
        return this.stateValue;
    }
    set state(value) {
        if (this.locked || this.stateValue === value) {
            return;
        }
        this.transition(value);
    }
    forceState(value) {
        if (this.stateValue !== value) {
            this.state = value;
            return;
        }
        this.transition(value);
    }
    setCallbacks(state, onUpdate, coroutine, begin, end) {
        this.callbacks.set(state, {
            begin,
            coroutine,
            end,
            update: onUpdate
        });
    }
    update(dt) {
        this.changedStates = false;
        const callbacks = this.callbacks.get(this.stateValue);
        if (callbacks?.update) {
            this.state = callbacks.update();
        }
        this.coroutine.update(dt);
    }
    transition(nextState) {
        const previousState = this.stateValue;
        this.changedStates = true;
        this.previousState = previousState;
        this.stateValue = nextState;
        this.callbacks.get(previousState)?.end?.();
        this.callbacks.get(nextState)?.begin?.();
        const coroutineFactory = this.callbacks.get(nextState)?.coroutine;
        if (coroutineFactory) {
            this.coroutine.replace(coroutineFactory());
        } else {
            this.coroutine.cancel();
        }
    }
}

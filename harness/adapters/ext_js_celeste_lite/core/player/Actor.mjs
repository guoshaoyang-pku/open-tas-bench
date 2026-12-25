import { Entity } from "../entities/core/Entity.mjs";

import { addFloat, approach, roundToEvenInt, sign, subFloat } from "./math.mjs";
export class Actor extends Entity {
    world;
    remX = 0;
    remY = 0;
    constructor(x, y, world){
        super(x, y);
        this.world = world;
    }
    moveH(amount, handleCollision = true) {
        this.remX = addFloat(this.remX, amount);
        const move = roundToEvenInt(this.remX);
        this.remX = subFloat(this.remX, move);
        return this.moveHExact(move, handleCollision);
    }
    moveV(amount, handleCollision = true) {
        this.remY = addFloat(this.remY, amount);
        const move = roundToEvenInt(this.remY);
        this.remY = subFloat(this.remY, move);
        return this.moveVExact(move, handleCollision);
    }
    moveTowards(target, maxAmount) {
        const x = addFloat(this.x, this.remX);
        const y = addFloat(this.y, this.remY);
        this.moveH(subFloat(approach(x, target.x, maxAmount), x), false);
        this.moveV(subFloat(approach(y, target.y, maxAmount), y), false);
    }
    moveHExact(move, handleCollision = true) {
        while(move !== 0){
            const step = sign(move);
            const nextX = this.x + step;
            const currentBounds = this.getCollisionBoundsAt(this.x, this.y);
            const nextBounds = this.getCollisionBoundsAt(nextX, this.y);
            if (!this.world.collideAt(nextBounds.x, nextBounds.y, nextBounds.w, nextBounds.h, currentBounds.y, false)) {
                this.x = nextX;
                move -= step;
                continue;
            }
            this.remX = 0;
            if (handleCollision) this.onCollideH(step);
            return true;
        }
        return false;
    }
    moveVExact(move, handleCollision = true) {
        while(move !== 0){
            const step = sign(move);
            const nextY = this.y + step;
            const currentBounds = this.getCollisionBoundsAt(this.x, this.y);
            const nextBounds = this.getCollisionBoundsAt(this.x, nextY);
            if (!this.world.collideAt(nextBounds.x, nextBounds.y, nextBounds.w, nextBounds.h, currentBounds.y, step > 0)) {
                this.y = nextY;
                move -= step;
                continue;
            }
            this.remY = 0;
            if (handleCollision) this.onCollideV(step);
            return true;
        }
        return false;
    }
    clearMovementRemainders() {
        this.remX = 0;
        this.remY = 0;
    }
    clearVerticalRemainder() {
        this.remY = 0;
    }
    onCollideH(_step) {}
    onCollideV(_step) {}
    getCollisionBoundsAt(x, y) {
        const collider = this.collider;
        if (collider === null) {
            throw new Error("Actor movement requires an attached collider");
        }
        return {
            x: x + collider.left,
            y: y + collider.top,
            w: collider.width,
            h: collider.height
        };
    }
}

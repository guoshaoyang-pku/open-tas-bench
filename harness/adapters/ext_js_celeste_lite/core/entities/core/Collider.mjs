function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
export class Collider {
    entity = null;
    x;
    y;
    constructor(x = 0, y = 0){
        this.x = x;
        this.y = y;
    }
    attach(entity) {
        this.entity = entity;
    }
    detach() {
        this.entity = null;
    }
    collides(target) {
        if (target.kind === "hitbox") {
            return this.collidesHitbox(target);
        }
        return this.collidesGrid(target);
    }
    overlapsBounds(x, y, w, h) {
        return rectsOverlap(this.absoluteLeft, this.absoluteTop, this.width, this.height, x, y, w, h);
    }
    get absoluteLeft() {
        return (this.entity?.x ?? 0) + this.left;
    }
    get absoluteTop() {
        return (this.entity?.y ?? 0) + this.top;
    }
    get absoluteRight() {
        return (this.entity?.x ?? 0) + this.right;
    }
    get absoluteBottom() {
        return (this.entity?.y ?? 0) + this.bottom;
    }
    get bounds() {
        return {
            x: this.absoluteLeft,
            y: this.absoluteTop,
            w: this.width,
            h: this.height
        };
    }
}

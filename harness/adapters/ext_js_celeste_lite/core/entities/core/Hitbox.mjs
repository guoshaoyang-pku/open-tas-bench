import { Collider } from "./Collider.mjs";
export class Hitbox extends Collider {
    kind = "hitbox";
    widthValue;
    heightValue;
    constructor(width, height, x = 0, y = 0){
        super(x, y);
        this.widthValue = width;
        this.heightValue = height;
    }
    set(x, y, width, height) {
        this.x = x;
        this.y = y;
        this.widthValue = width;
        this.heightValue = height;
    }
    collidesPoint(x, y) {
        return x >= this.absoluteLeft && y >= this.absoluteTop && x < this.absoluteRight && y < this.absoluteBottom;
    }
    collidesRect(rect) {
        return this.collidesRectValues(rect.x, rect.y, rect.w, rect.h);
    }
    collidesRectValues(x, y, w, h) {
        return this.absoluteRight > x && this.absoluteBottom > y && this.absoluteLeft < x + w && this.absoluteTop < y + h;
    }
    collidesHitbox(hitbox) {
        return this.collidesRectValues(hitbox.absoluteLeft, hitbox.absoluteTop, hitbox.width, hitbox.height);
    }
    collidesGrid(grid) {
        return grid.collidesRect(this.bounds);
    }
    get width() {
        return this.widthValue;
    }
    set width(value) {
        this.widthValue = value;
    }
    get height() {
        return this.heightValue;
    }
    set height(value) {
        this.heightValue = value;
    }
    get left() {
        return this.x;
    }
    set left(value) {
        this.x = value;
    }
    get top() {
        return this.y;
    }
    set top(value) {
        this.y = value;
    }
    get right() {
        return this.x + this.widthValue;
    }
    set right(value) {
        this.x = value - this.widthValue;
    }
    get bottom() {
        return this.y + this.heightValue;
    }
    set bottom(value) {
        this.y = value - this.heightValue;
    }
}

import { TILE, toTile } from "../math/fixed.mjs";
import { TileFlags, hasAny } from "../core/flags.mjs";
import { Shape } from "./tileShapes.mjs";
export class Tilemap {
    width;
    height;
    shape;
    flags;
    constructor(width, height){
        this.width = width;
        this.height = height;
        this.shape = new Uint8Array(width * height);
        this.flags = new Uint16Array(width * height);
    }
    index(tx, ty) {
        return ty * this.width + tx;
    }
    inBounds(tx, ty) {
        return tx >= 0 && tx < this.width && ty >= 0 && ty < this.height;
    }
    shapeAt(tx, ty) {
        if (ty >= this.height) return Shape.EMPTY;
        if (tx < 0 || tx >= this.width || ty < 0) return Shape.FULL;
        return this.shape[this.index(tx, ty)];
    }
    flagsAt(tx, ty) {
        if (ty >= this.height) return TileFlags.NONE;
        if (tx < 0 || tx >= this.width || ty < 0) return TileFlags.SOLID;
        return this.flags[this.index(tx, ty)];
    }
    isSolid(tx, ty) {
        return hasAny(this.flagsAt(tx, ty), TileFlags.SOLID);
    }
    isOneWay(tx, ty) {
        return hasAny(this.flagsAt(tx, ty), TileFlags.ONE_WAY);
    }
    set(tx, ty, shape, flags) {
        if (!this.inBounds(tx, ty)) return;
        const i = this.index(tx, ty);
        this.shape[i] = shape;
        this.flags[i] = flags;
    }
    fill(tx0, ty0, tx1, ty1, shape, flags) {
        for(let ty = ty0; ty <= ty1; ty++){
            for(let tx = tx0; tx <= tx1; tx++)this.set(tx, ty, shape, flags);
        }
    }
    clear() {
        this.shape.fill(Shape.EMPTY);
        this.flags.fill(TileFlags.NONE);
    }
    static tileLeft(tx) {
        return tx * TILE;
    }
    static tileTop(ty) {
        return ty * TILE;
    }
    static tileX(x) {
        return toTile(x);
    }
    static tileY(y) {
        return toTile(y);
    }
    static tileXExclusive(x) {
        return toTile(x - 1);
    }
    static tileYExclusive(y) {
        return toTile(y - 1);
    }
}

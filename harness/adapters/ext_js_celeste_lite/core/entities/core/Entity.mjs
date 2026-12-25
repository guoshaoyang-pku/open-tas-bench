export class Entity {
    active = true;
    collidable = true;
    x;
    y;
    colliderValue = null;
    constructor(x = 0, y = 0){
        this.x = x;
        this.y = y;
    }
    get collider() {
        return this.colliderValue;
    }
    set collider(value) {
        if (this.colliderValue === value) {
            return;
        }
        this.colliderValue?.detach();
        this.colliderValue = value;
        this.colliderValue?.attach(this);
    }
    collidePoint(x, y) {
        if (!this.collidable || this.colliderValue === null) {
            return false;
        }
        return this.colliderValue.collidesPoint(x, y);
    }
    collideRect(rect) {
        if (!this.collidable || this.colliderValue === null) {
            return false;
        }
        return this.colliderValue.collidesRect(rect);
    }
}

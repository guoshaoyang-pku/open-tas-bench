"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALL_DIRECTIONS8 = exports.ALL_DIRECTIONS = void 0;
exports.directionDelta = directionDelta;
exports.direction8Delta = direction8Delta;
exports.verticalComponent = verticalComponent;
exports.horizontalComponent = horizontalComponent;
exports.dominantDirection = dominantDirection;
exports.opposite = opposite;
exports.fromDir8 = fromDir8;
/** Delta for a single cell move in an orthogonal direction. */
function directionDelta(dir) {
    switch (dir) {
        case "UP":
            return { x: 0, y: -1 };
        case "DOWN":
            return { x: 0, y: 1 };
        case "LEFT":
            return { x: -1, y: 0 };
        case "RIGHT":
            return { x: 1, y: 0 };
    }
}
/** Delta for an 8-direction move (diagonals included). */
function direction8Delta(dir) {
    switch (dir) {
        case "UP":
            return { x: 0, y: -1 };
        case "DOWN":
            return { x: 0, y: 1 };
        case "LEFT":
            return { x: -1, y: 0 };
        case "RIGHT":
            return { x: 1, y: 0 };
        case "UP_LEFT":
            return { x: -1, y: -1 };
        case "UP_RIGHT":
            return { x: 1, y: -1 };
        case "DOWN_LEFT":
            return { x: -1, y: 1 };
        case "DOWN_RIGHT":
            return { x: 1, y: 1 };
    }
}
/** Direction8 with a zero y component, or null for pure-diagonal inputs. */
function verticalComponent(d8) {
    if (d8 === "UP" || d8 === "UP_LEFT" || d8 === "UP_RIGHT")
        return "UP";
    if (d8 === "DOWN" || d8 === "DOWN_LEFT" || d8 === "DOWN_RIGHT")
        return "DOWN";
    return null;
}
/** Direction8 with a zero x component, or null for pure-vertical inputs. */
function horizontalComponent(d8) {
    if (d8 === "LEFT" || d8 === "UP_LEFT" || d8 === "DOWN_LEFT")
        return "LEFT";
    if (d8 === "RIGHT" || d8 === "UP_RIGHT" || d8 === "DOWN_RIGHT")
        return "RIGHT";
    return null;
}
/** The cardinal direction a vector primarily points along. */
function dominantDirection(vec) {
    const ax = Math.abs(vec.x);
    const ay = Math.abs(vec.y);
    if (ax > ay)
        return vec.x >= 0 ? "RIGHT" : "LEFT";
    return vec.y >= 0 ? "DOWN" : "UP";
}
exports.ALL_DIRECTIONS = ["UP", "DOWN", "LEFT", "RIGHT"];
exports.ALL_DIRECTIONS8 = [
    "UP",
    "DOWN",
    "LEFT",
    "RIGHT",
    "UP_LEFT",
    "UP_RIGHT",
    "DOWN_LEFT",
    "DOWN_RIGHT",
];
/** The opposite cardinal direction. */
function opposite(dir) {
    switch (dir) {
        case "UP":
            return "DOWN";
        case "DOWN":
            return "UP";
        case "LEFT":
            return "RIGHT";
        case "RIGHT":
            return "LEFT";
    }
}
/** The cardinal direction an 8-direction movement is headed in (for one-way checks). */
function fromDir8(d8) {
    switch (d8) {
        case "UP":
        case "UP_LEFT":
        case "UP_RIGHT":
            return "UP";
        case "DOWN":
        case "DOWN_LEFT":
        case "DOWN_RIGHT":
            return "DOWN";
        case "LEFT":
            return "LEFT";
        case "RIGHT":
            return "RIGHT";
    }
}

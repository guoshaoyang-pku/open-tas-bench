export const Button = {
    LEFT: 0,
    RIGHT: 1,
    UP: 2,
    DOWN: 3,
    A: 4,
    B: 5,
    START: 6
};
const EDGE_SHIFT = 16;
export const EMPTY_INPUT = 0;
export function isHeld(input, button) {
    return (input & 1 << button) !== 0;
}
export function isPressed(input, button) {
    return (input & 1 << button + EDGE_SHIFT) !== 0;
}
export function makeInput(held, pressed) {
    let word = 0;
    for (const b of held)word |= 1 << b;
    for (const b of pressed)word |= 1 << b + EDGE_SHIFT;
    return word;
}
export function axisX(input) {
    const left = isHeld(input, Button.LEFT);
    const right = isHeld(input, Button.RIGHT);
    if (left === right) return 0;
    return left ? -1 : 1;
}
export function axisY(input) {
    const up = isHeld(input, Button.UP);
    const down = isHeld(input, Button.DOWN);
    if (up === down) return 0;
    return up ? -1 : 1;
}

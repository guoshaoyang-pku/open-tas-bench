
const down = new Set();
const pressed = new Set();
let prevSpace = false;

export function setInputFromAction(action) {
  down.clear();
  pressed.clear();
  if (action.includes("W")) down.add("KeyW");
  if (action.includes("S")) down.add("KeyS");
  if (action.includes("L")) down.add("KeyA");
  if (action.includes("R")) down.add("KeyD");
  const hasD = action.includes("D");
  if (hasD) {
    down.add("Space");
    if (!prevSpace) pressed.add("Space");
  }
  prevSpace = hasD;
}

export function resetInput() {
  down.clear();
  pressed.clear();
  prevSpace = false;
}

export function getPrevSpace() {
  return prevSpace;
}

export function setPrevSpace(v) {
  prevSpace = !!v;
}

export function held(code) {
  return down.has(code);
}

export function wasPressed(code) {
  return pressed.has(code);
}

export const GridDimensions = {
  Width: 32,
  Height: 20,
};

export const MapObjects = {
  Nothing: 0,
  Ball: 1,
  Exit: 2,
  Wall: 3,
  StoneRegular: 4,
  StoneUp: 5,
  StoneRight: 6,
  StoneDown: 7,
  StoneLeft: 8,
};

export const Directions = {
  Up: "up",
  Right: "right",
  Down: "down",
  Left: "left",
};

export const DIR_ORDER = [
  Directions.Up,
  Directions.Right,
  Directions.Down,
  Directions.Left,
];

export const DIR_DELTA = {
  [Directions.Up]: { dy: -1, dx: 0, arrow: MapObjects.StoneUp },
  [Directions.Right]: { dy: 0, dx: 1, arrow: MapObjects.StoneRight },
  [Directions.Down]: { dy: 1, dx: 0, arrow: MapObjects.StoneDown },
  [Directions.Left]: { dy: 0, dx: -1, arrow: MapObjects.StoneLeft },
};

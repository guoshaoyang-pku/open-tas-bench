// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/models/matrix.model.ts
var initialMatrix = {
  blocks: [],
  sizeX: null,
  sizeY: null
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/models/state.model.ts
var initialState = {
  game: void 0,
  matrix: void 0,
  tetrimino: void 0
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/models/tetrimino.model.ts
var initialTetrimino = {
  autoMoveDownAt: null,
  index: null,
  rotation: null,
  x: null,
  y: null
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/constants.ts
var DEFAULT_CREATE_STORE_TIME = 0;
var DEFAULT_MATRIX_SIZE_X = 10;
var DEFAULT_MATRIX_SIZE_Y = 20;
var TIME_STEP_DURATION = 40;
var KEY_CODE_HARD_DROP = 0;
var KEY_CODE_LEFT = 1;
var KEY_CODE_RIGHT = 2;
var KEY_CODE_ROTATE = 3;
var AUTO_MOVE_DOWN_TIME_STEPS = 20;
var TETRIMINO_ROTATIONS = 4;
var TETRIMINO_SIZE_X = 4;
var TETRIMINO_SIZE_Y = 4;
var _ = false;
var X = true;
var TETRIMINO_LIST = [
  [
    // piece I - index 0
    [
      _,
      _,
      _,
      _,
      // rotation 0
      X,
      X,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      X,
      _,
      // rotation 1
      _,
      _,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      X,
      _
    ],
    [
      _,
      _,
      _,
      _,
      // rotation 2
      _,
      _,
      _,
      _,
      X,
      X,
      X,
      X,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 3
      _,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      X,
      _,
      _
    ]
  ],
  [
    // piece J - index 1
    [
      _,
      _,
      _,
      _,
      // rotation 0
      X,
      X,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 1
      _,
      X,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      X,
      _,
      _,
      _,
      // rotation 2
      X,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      X,
      _,
      // rotation 3
      _,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ]
  ],
  [
    // piece L - index 2
    [
      _,
      _,
      _,
      _,
      // rotation 0
      X,
      X,
      X,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      X,
      X,
      _,
      _,
      // rotation 1
      _,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      X,
      _,
      // rotation 2
      X,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 3
      _,
      X,
      _,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ]
  ],
  [
    // piece O - index 3
    [
      _,
      _,
      _,
      _,
      // rotation 0
      _,
      X,
      X,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      _,
      _,
      // rotation 1
      _,
      X,
      X,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      _,
      _,
      // rotation 2
      _,
      X,
      X,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      _,
      _,
      // rotation 3
      _,
      X,
      X,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ]
  ],
  [
    // piece S - index 4
    [
      _,
      _,
      _,
      _,
      // rotation 0
      _,
      X,
      X,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      X,
      _,
      _,
      _,
      // rotation 1
      X,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      X,
      _,
      // rotation 2
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 3
      _,
      X,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _
    ]
  ],
  [
    // piece T - index 5
    [
      _,
      _,
      _,
      _,
      // rotation 0
      X,
      X,
      X,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 1
      X,
      X,
      _,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 2
      X,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 3
      _,
      X,
      X,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ]
  ],
  [
    // piece Z - index 6
    [
      _,
      _,
      _,
      _,
      // rotation 0
      X,
      X,
      _,
      _,
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      X,
      _,
      _,
      // rotation 1
      X,
      X,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      X,
      X,
      _,
      _,
      // rotation 2
      _,
      X,
      X,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _,
      _
    ],
    [
      _,
      _,
      X,
      _,
      // rotation 3
      _,
      X,
      X,
      _,
      _,
      X,
      _,
      _,
      _,
      _,
      _,
      _
    ]
  ]
];
var DEVELOPMENT_MATRIX_20_10 = [
  // TODO delete at the end
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  X,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  X,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  X,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  _,
  _,
  X,
  X,
  _,
  _,
  _,
  _,
  X,
  X,
  X,
  X,
  X,
  _,
  _,
  _,
  X,
  X,
  X,
  _,
  X,
  _,
  _,
  _,
  _,
  _,
  X,
  _,
  X,
  X,
  X,
  X,
  _,
  _,
  _,
  X,
  X,
  _,
  _,
  X,
  X,
  X
].map((item) => item ? 1 : 0);

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/selectors/game.selectors.ts
var isNotCollidingSelector = (offsetX = 0, offsetY = 0, offsetRotation = 0) => {
  return (state) => {
    const rotation = (state.tetrimino.rotation + TETRIMINO_ROTATIONS + offsetRotation) % TETRIMINO_ROTATIONS;
    const tetrimino = TETRIMINO_LIST[state.tetrimino.index][rotation];
    const { blocks, sizeX, sizeY } = state.matrix;
    for (let y = 0; y < TETRIMINO_SIZE_Y; y++) {
      for (let x = 0; x < TETRIMINO_SIZE_X; x++) {
        const xInMatrix = state.tetrimino.x + offsetX + x;
        const yInMatrix = state.tetrimino.y + offsetY + y;
        if (tetrimino[y * TETRIMINO_SIZE_X + x] && // TODO move to helper function with name that will explain the logic
        (xInMatrix < 0 || sizeX <= xInMatrix || yInMatrix < 0 || sizeY <= yInMatrix || blocks[yInMatrix * sizeX + xInMatrix])) {
          return false;
        }
      }
    }
    return true;
  };
};
var matrixBlocksToRenderSelector = (state) => {
  const tetrimino = TETRIMINO_LIST[state.tetrimino.index][state.tetrimino.rotation];
  const { sizeX, sizeY } = state.matrix;
  const resultingBlocks = [...state.matrix.blocks];
  for (let y = 0; y < TETRIMINO_SIZE_Y; y++) {
    for (let x = 0; x < TETRIMINO_SIZE_X; x++) {
      const xInMatrix = state.tetrimino.x + x;
      const yInMatrix = state.tetrimino.y + y;
      if (0 <= xInMatrix && xInMatrix < sizeX && // TODO move to helper function with name that will explain the logic
      0 <= yInMatrix && yInMatrix < sizeY && tetrimino[y * TETRIMINO_SIZE_X + x]) {
        resultingBlocks[yInMatrix * sizeX + xInMatrix] = 1;
      }
    }
  }
  return resultingBlocks;
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/actions/game.actions.ts
var SET_STARTED_AT_ACTION = "SET_STARTED_AT_ACTION";
var SetStartedAtAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = SET_STARTED_AT_ACTION;
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/models/game.model.ts
var initialGame = {
  startedAt: null
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/reducers/game.reducer.ts
var setStartedAt = (state, action) => {
  return {
    ...state,
    startedAt: action.payload.timeStep
  };
};
var gameReducer = (state = initialGame, action) => {
  const reducerMap = {
    [SET_STARTED_AT_ACTION]: setStartedAt
  };
  const reducer = reducerMap[action.type];
  return reducer ? reducer(state, action) : state;
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/actions/matrix.actions.ts
var INITIALIZE_MATRIX_ACTION = "INITIALIZE_MATRIX_ACTION";
var InitializeMatrixAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = INITIALIZE_MATRIX_ACTION;
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/reducers/matrix.reducer.ts
var initializeMatrix = (state, action) => {
  const { sizeX, sizeY } = action.payload;
  return {
    ...state,
    blocks: sizeX === DEFAULT_MATRIX_SIZE_X && sizeY === DEFAULT_MATRIX_SIZE_Y ? [...DEVELOPMENT_MATRIX_20_10] : generateBlocks(sizeX, sizeY),
    sizeX,
    sizeY
  };
};
var matrixReducer = (state = initialMatrix, action) => {
  const reducerMap = {
    [INITIALIZE_MATRIX_ACTION]: initializeMatrix
  };
  const reducer = reducerMap[action.type];
  return reducer ? reducer(state, action) : state;
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/actions/tetrimino.actions.ts
var AUTO_MOVE_DOWN_ACTION = "AUTO_MOVE_DOWN_ACTION";
var CREATE_NEW_ACTION = "CREATE_NEW_ACTION";
var MOVE_DOWN_ACTION = "MOVE_DOWN_ACTION";
var MOVE_LEFT_ACTION = "MOVE_LEFT_ACTION";
var MOVE_RIGHT_ACTION = "MOVE_RIGHT_ACTION";
var RESET_AUTO_MOVE_DOWN_ACTION = "RESET_AUTO_MOVE_DOWN_ACTION";
var ROTATE_ACTION = "ROTATE_ACTION";
var AutoMoveDownAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = AUTO_MOVE_DOWN_ACTION;
  }
};
var CreateNewAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = CREATE_NEW_ACTION;
  }
};
var MoveDownAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = MOVE_DOWN_ACTION;
  }
};
var MoveLeftAction = class {
  constructor() {
    this.type = MOVE_LEFT_ACTION;
  }
};
var MoveRightAction = class {
  constructor() {
    this.type = MOVE_RIGHT_ACTION;
  }
};
var ResetAutoMoveDownAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = RESET_AUTO_MOVE_DOWN_ACTION;
  }
};
var RotateAction = class {
  constructor() {
    this.type = ROTATE_ACTION;
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/reducers/tetrimino.reducer.ts
var autoMoveDown = (state, action) => {
  return {
    ...state,
    autoMoveDownAt: action.payload.timeStep + AUTO_MOVE_DOWN_TIME_STEPS,
    y: state.y + 1
  };
};
var createNew = (state, action) => {
  const { index, matrixSizeX, timeStep } = action.payload;
  return {
    ...state,
    autoMoveDownAt: timeStep + AUTO_MOVE_DOWN_TIME_STEPS,
    index,
    rotation: 0 /* DEGREE_0 */,
    x: Math.round((matrixSizeX - TETRIMINO_SIZE_X) / 2),
    y: 0
  };
};
var moveLeft = (state, action) => {
  return {
    ...state,
    x: state.x - 1
  };
};
var moveDown = (state, action) => {
  return {
    ...state,
    y: state.y + action.payload.offsetY
  };
};
var moveRight = (state, action) => {
  return {
    ...state,
    x: state.x + 1
  };
};
var resetAutoMoveDown = (state, action) => {
  return {
    ...state,
    autoMoveDownAt: action.payload.timeStep + AUTO_MOVE_DOWN_TIME_STEPS
  };
};
var rotate = (state, action) => {
  return {
    ...state,
    rotation: (state.rotation + 1) % TETRIMINO_ROTATIONS
  };
};
var tetriminoReducer = (state = initialTetrimino, action) => {
  const reducerMap = {
    [AUTO_MOVE_DOWN_ACTION]: autoMoveDown,
    [CREATE_NEW_ACTION]: createNew,
    [MOVE_DOWN_ACTION]: moveDown,
    [MOVE_LEFT_ACTION]: moveLeft,
    [MOVE_RIGHT_ACTION]: moveRight,
    [RESET_AUTO_MOVE_DOWN_ACTION]: resetAutoMoveDown,
    [ROTATE_ACTION]: rotate
  };
  const reducer = reducerMap[action.type];
  return reducer ? reducer(state, action) : state;
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/reducers/state.reducer.ts
var stateReducer = (state = initialState, action) => {
  return {
    game: gameReducer(state.game, action),
    matrix: matrixReducer(state.matrix, action),
    tetrimino: tetriminoReducer(state.tetrimino, action)
  };
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/utilities.ts
var getTimeStep = (time) => {
  return Math.round(time / TIME_STEP_DURATION);
};
var generateBlocks = (sizeX, sizeY, fillWith = 0) => {
  const blocks = [];
  for (let y = 0; y < sizeY; y++) {
    for (let x = 0; x < sizeX; x++) {
      blocks.push(fillWith);
    }
  }
  return blocks;
};
var getRandomInt = (min, max) => {
  return Math.floor(Math.random() * (max - min + 1)) + min;
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/actions/game-loop.actions.ts
var KEY_CODE_HARD_DROP_ACTION = "KEY_CODE_HARD_DROP_ACTION";
var KEY_CODE_LEFT_ACTION = "KEY_CODE_LEFT_ACTION";
var KEY_CODE_RIGHT_ACTION = "KEY_CODE_RIGHT_ACTION";
var KEY_CODE_ROTATE_ACTION = "KEY_CODE_ROTATE_ACTION";
var START_NEW_GAME_ACTION = "START_NEW_GAME_ACTION";
var TIME_TICK_ACTION = "TIME_TICK_ACTION";
var KeyCodeHardDropAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = KEY_CODE_HARD_DROP_ACTION;
  }
  executeThunk(store) {
    const { timeStep } = this.payload;
    let offsetY = 0;
    while (isNotCollidingSelector(0, ++offsetY)(store.getState())) {
    }
    store.dispatch(new MoveDownAction({ offsetY: offsetY - 1 }));
    store.dispatch(new ResetAutoMoveDownAction({ timeStep }));
  }
};
var KeyCodeLeftAction = class {
  constructor() {
    this.type = KEY_CODE_LEFT_ACTION;
  }
  executeThunk(store) {
    if (isNotCollidingSelector(-1)(store.getState())) {
      store.dispatch(new MoveLeftAction());
    }
  }
};
var KeyCodeRightAction = class {
  constructor() {
    this.type = KEY_CODE_RIGHT_ACTION;
  }
  executeThunk(store) {
    if (isNotCollidingSelector(1)(store.getState())) {
      store.dispatch(new MoveRightAction());
    }
  }
};
var KeyCodeRotateAction = class {
  constructor() {
    this.type = KEY_CODE_ROTATE_ACTION;
  }
  executeThunk(store) {
    if (isNotCollidingSelector(0, 0, 1)(store.getState())) {
      store.dispatch(new RotateAction());
    }
  }
};
var StartNewGameAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = START_NEW_GAME_ACTION;
  }
  executeThunk(store) {
    const { timeStep } = this.payload;
    store.dispatch(new SetStartedAtAction({ timeStep }));
    store.dispatch(new CreateNewAction({
      index: getRandomInt(0, TETRIMINO_LIST.length - 1),
      matrixSizeX: store.getState().matrix.sizeX,
      timeStep
    }));
  }
};
var TimeTickAction = class {
  constructor(payload) {
    this.payload = payload;
    this.type = TIME_TICK_ACTION;
  }
  executeThunk(store) {
    const { timeStep } = this.payload;
    if (this.isTimeToAutoMoveDown(store, timeStep)) {
      if (isNotCollidingSelector(0, 1)(store.getState())) {
        store.dispatch(new AutoMoveDownAction({ timeStep }));
      } else {
        store.dispatch(new StartNewGameAction({ timeStep }));
      }
    }
  }
  isTimeToAutoMoveDown(store, timeStep) {
    return timeStep >= store.getState().tetrimino.autoMoveDownAt;
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/game-loop-iteration.ts
var gameLoopIteration = (store, time, keyCode) => {
  const timeStep = getTimeStep(time);
  switch (keyCode) {
    case KEY_CODE_HARD_DROP:
      store.dispatch(new KeyCodeHardDropAction({ timeStep }));
      break;
    case KEY_CODE_LEFT:
      store.dispatch(new KeyCodeLeftAction());
      break;
    case KEY_CODE_RIGHT:
      store.dispatch(new KeyCodeRightAction());
      break;
    case KEY_CODE_ROTATE:
      store.dispatch(new KeyCodeRotateAction());
      break;
    default:
      store.dispatch(new TimeTickAction({ timeStep }));
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/simple-redux.ts
var isThunkAction = (action) => {
  return action.executeThunk !== void 0;
};
var SimpleStore = class {
  constructor(reducer) {
    this.reducer = reducer;
    this.dispatch({ type: void 0 });
  }
  dispatch(action) {
    if (!action) {
      throw new Error("Please provide valid action!");
    }
    this.state = this.reducer(this.state, action);
    if (isThunkAction(action)) {
      action.executeThunk(this);
    }
  }
  getState() {
    return this.state;
  }
};

// ../../dev/shm/simple_tetris_work/upstream/src/lib/game/store.ts
var createStore = (options) => {
  const store = new SimpleStore(stateReducer);
  store.dispatch(new InitializeMatrixAction({
    sizeX: options && options.matrixSizeX || DEFAULT_MATRIX_SIZE_X,
    sizeY: options && options.matrixSizeY || DEFAULT_MATRIX_SIZE_Y
  }));
  store.dispatch(new StartNewGameAction({
    timeStep: getTimeStep(options && options.time || DEFAULT_CREATE_STORE_TIME)
  }));
  return store;
};
export {
  AUTO_MOVE_DOWN_TIME_STEPS,
  DEFAULT_MATRIX_SIZE_X,
  DEFAULT_MATRIX_SIZE_Y,
  DEVELOPMENT_MATRIX_20_10,
  KEY_CODE_HARD_DROP,
  KEY_CODE_LEFT,
  KEY_CODE_RIGHT,
  KEY_CODE_ROTATE,
  TETRIMINO_LIST,
  TETRIMINO_ROTATIONS,
  TETRIMINO_SIZE_X,
  TETRIMINO_SIZE_Y,
  TIME_STEP_DURATION,
  createStore,
  gameLoopIteration,
  isNotCollidingSelector,
  matrixBlocksToRenderSelector
};

export var GameStatus;
(function (GameStatus) {
    GameStatus["Playing"] = "playing";
    GameStatus["Won"] = "won";
    GameStatus["Lost"] = "lost";
})(GameStatus || (GameStatus = {}));
/** Default config */
export const DEFAULT_CONFIG = {
    rows: 16,
    cols: 30,
    minesTotal: 170,
    maxMinesPerCell: 6,
    seed: Date.now(),
    safeFirstClick: true,
    density: 0.6,
    negativeMines: false,
    topology: "plane",
    gridShape: "square",
    includeVertexNeighbors: true,
};

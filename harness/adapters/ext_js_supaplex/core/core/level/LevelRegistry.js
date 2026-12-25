"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadLevel = loadLevel;
const LevelLoader_1 = require("./LevelLoader");
const LevelValidator_1 = require("./LevelValidator");
/** Parse and validate a level in one step. Throws descriptive errors. */
function loadLevel(name, source) {
    const data = (0, LevelLoader_1.parseLevel)(name, source);
    (0, LevelValidator_1.validateLevel)(data, name);
    return data;
}

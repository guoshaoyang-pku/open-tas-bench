import { GRID_SIZE, EMPTY_CELL, CELL_COUNT } from './constants.mjs';
import { createEmptyBoard, flatArrayToBoard } from './board.mjs';
export function boardToString(board) {
    return board.flat().join('');
}
export function parseBoard(raw) {
    const input = raw.trim();
    if (input.length === 0) {
        return {
            success: false,
            error: 'Input is empty.'
        };
    }
    if (isLikelyString81(input)) return parseString81(input);
    if (isLikelyJson(input)) return parseJson(input);
    return {
        success: false,
        error: `Unrecognized format. Expected one of:\n` + `• An 81-character string of digits 0–9 (e.g. "530070000...")\n` + `• A flat JSON array of 81 integers (e.g. [5,3,0,...])\n` + `• A 2D JSON array of 9×9 integers (e.g. [[5,3,...],[...]])\n` + `Got: "${truncate(input, 40)}"`
    };
}
export function stringToBoard(str) {
    const result = parseString81(str);
    return result.success ? result.board : null;
}
function isLikelyString81(input) {
    return /^[0-9]+$/.test(input);
}
function isLikelyJson(input) {
    return input.startsWith('[');
}
function parseString81(input) {
    if (input.length !== CELL_COUNT) {
        return {
            success: false,
            error: `Expected exactly ${CELL_COUNT} characters, got ${input.length}. ` + `Make sure the puzzle string has no spaces, newlines, or extra characters.`
        };
    }
    if (!/^[0-9]{81}$/.test(input)) {
        const badChar = input.split('').find((c)=>!/[0-9]/.test(c));
        return {
            success: false,
            error: `Invalid character '${badChar}' found. Only digits 0–9 are allowed. Use 0 for empty cells.`
        };
    }
    const board = createEmptyBoard();
    for(let i = 0; i < CELL_COUNT; i++){
        board[Math.floor(i / GRID_SIZE)][i % GRID_SIZE] = parseInt(input[i], 10);
    }
    return {
        success: true,
        board,
        format: 'string81'
    };
}
function parseJson(input) {
    let parsed;
    try {
        parsed = JSON.parse(input);
    } catch  {
        return {
            success: false,
            error: `Invalid JSON. ${getSyntaxHint(input)}`
        };
    }
    if (!Array.isArray(parsed)) {
        return {
            success: false,
            error: `Expected a JSON array, got ${typeof parsed}.`
        };
    }
    if (parsed.length > 0 && Array.isArray(parsed[0])) {
        return parse2DArray(parsed);
    }
    return parseFlatArray(parsed);
}
function parseFlatArray(arr) {
    if (arr.length !== CELL_COUNT) {
        return {
            success: false,
            error: `Flat array must have exactly ${CELL_COUNT} elements, got ${arr.length}.`
        };
    }
    const validated = validateIntegerArray(arr);
    if (validated.error !== null) return {
        success: false,
        error: validated.error
    };
    return {
        success: true,
        board: flatArrayToBoard(validated.values),
        format: 'flatArray'
    };
}
function parse2DArray(arr) {
    if (arr.length !== GRID_SIZE) {
        return {
            success: false,
            error: `2D array must have exactly ${GRID_SIZE} rows, got ${arr.length}.`
        };
    }
    const board = createEmptyBoard();
    for(let row = 0; row < GRID_SIZE; row++){
        const rowData = arr[row];
        if (!Array.isArray(rowData)) {
            return {
                success: false,
                error: `Row ${row + 1} is not an array.`
            };
        }
        if (rowData.length !== GRID_SIZE) {
            return {
                success: false,
                error: `Row ${row + 1} must have exactly ${GRID_SIZE} elements, got ${rowData.length}.`
            };
        }
        const validated = validateIntegerArray(rowData);
        if (validated.error !== null) {
            return {
                success: false,
                error: `Row ${row + 1}: ${validated.error}`
            };
        }
        for(let col = 0; col < GRID_SIZE; col++){
            board[row][col] = validated.values[col];
        }
    }
    return {
        success: true,
        board,
        format: 'array2d'
    };
}
function validateIntegerArray(arr) {
    const values = [];
    for(let i = 0; i < arr.length; i++){
        const v = arr[i];
        if (typeof v !== 'number' || !Number.isInteger(v)) {
            return {
                values: [],
                error: `Element at index ${i} is not an integer (got ${typeof v}).`
            };
        }
        if (v < EMPTY_CELL || v > 9) {
            return {
                values: [],
                error: `Element at index ${i} is out of range (got ${v}, expected 0–9).`
            };
        }
        values.push(v);
    }
    return {
        values,
        error: null
    };
}
function truncate(str, maxLen) {
    return str.length > maxLen ? str.slice(0, maxLen) + '...' : str;
}
function getSyntaxHint(input) {
    if (!input.endsWith(']')) return 'The array may be missing a closing bracket `]`.';
    if (input.includes("'")) return "Use double quotes `\"` instead of single quotes `'` in JSON.";
    return 'Check for trailing commas or unquoted keys.';
}
export function detectFormat(raw) {
    const input = raw.trim();
    if (/^[0-9]{81}$/.test(input)) return 'string81';
    if (input.startsWith('[[')) return 'array2d';
    if (input.startsWith('[')) return 'flatArray';
    return null;
}


//# sourceURL=sudoku/serializer.ts
// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/sokoban/levels.ts
const LEVELS = [
    [
        '  ####  ',
        '###  ####',
        '#     $ #',
        '# #  #$ #',
        '# . .#@ #',
        '#########'
    ].join('\n'),
    [
        '######',
        '# .  #',
        '#  $ #',
        '# $  #',
        '#  . #',
        '#  @ #',
        '######'
    ].join('\n'),
    [
        '######',
        '#  . #',
        '# $$ #',
        '#  . #',
        '#  @ #',
        '######'
    ].join('\n')
];
export function parseSokobanLevel(text) {
    const lines = text.split('\n');
    while(lines.length > 0 && lines[lines.length - 1].trim() === '')lines.pop();
    while(lines.length > 0 && lines[0].trim() === '')lines.shift();
    const filtered = lines.filter((l)=>!l.trimStart().startsWith(';'));
    if (filtered.length === 0) throw new Error('Empty level');
    const height = filtered.length;
    const width = Math.max(...filtered.map((l)=>l.length));
    const walls = [];
    const goals = [];
    const boxes = [];
    let player = null;
    for(let r = 0; r < height; r++){
        const row = [];
        const line = filtered[r];
        for(let c = 0; c < width; c++){
            const ch = c < line.length ? line[c] : ' ';
            switch(ch){
                case '#':
                    row.push(true);
                    break;
                case '@':
                    row.push(false);
                    player = {
                        row: r,
                        col: c
                    };
                    break;
                case '+':
                    row.push(false);
                    player = {
                        row: r,
                        col: c
                    };
                    goals.push({
                        row: r,
                        col: c
                    });
                    break;
                case '$':
                    row.push(false);
                    boxes.push({
                        row: r,
                        col: c
                    });
                    break;
                case '*':
                    row.push(false);
                    boxes.push({
                        row: r,
                        col: c
                    });
                    goals.push({
                        row: r,
                        col: c
                    });
                    break;
                case '.':
                    row.push(false);
                    goals.push({
                        row: r,
                        col: c
                    });
                    break;
                default:
                    row.push(false);
                    break;
            }
        }
        walls.push(row);
    }
    if (!player) throw new Error('No player');
    if (goals.length === 0) throw new Error('No goals');
    if (boxes.length === 0) throw new Error('No boxes');
    if (boxes.length !== goals.length) throw new Error(`Box(${boxes.length}) != Goal(${goals.length})`);
    return {
        width,
        height,
        player,
        walls,
        goals,
        boxes
    };
}
export function parseSokobanLevels(text) {
    const lines = text.split('\n');
    const blocks = [];
    let current = [];
    for (const line of lines){
        const trimmed = line.trim();
        if (trimmed.startsWith(';')) continue;
        if (trimmed === '') {
            if (current.length > 0) {
                blocks.push(current);
                current = [];
            }
        } else {
            current.push(line);
        }
    }
    if (current.length > 0) blocks.push(current);
    return blocks.map((b)=>parseSokobanLevel(b.join('\n')));
}
let _cache = null;
function loadLevels() {
    if (!_cache) _cache = LEVELS.map(parseSokobanLevel);
    return _cache;
}
export function getLevelCount() {
    return loadLevels().length;
}
export function getLevel(index) {
    const levels = loadLevels();
    if (index < 0 || index >= levels.length) throw new Error(`Index ${index} out of range`);
    return levels[index];
}
export function getRandomLevel() {
    const levels = loadLevels();
    return levels[Math.floor(Math.random() * levels.length)];
}
export function getAllLevels() {
    return [
        ...loadLevels()
    ];
}


//# sourceURL=sokoban/levels.ts
const BASE_CELLS = {
    I: [
        {
            x: -1,
            y: 0
        },
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 2,
            y: 0
        }
    ],
    O: [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 0,
            y: 1
        },
        {
            x: 1,
            y: 1
        }
    ],
    T: [
        {
            x: -1,
            y: 0
        },
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 0,
            y: 1
        }
    ],
    S: [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -1,
            y: 1
        },
        {
            x: 0,
            y: 1
        }
    ],
    Z: [
        {
            x: -1,
            y: 0
        },
        {
            x: 0,
            y: 0
        },
        {
            x: 0,
            y: 1
        },
        {
            x: 1,
            y: 1
        }
    ],
    J: [
        {
            x: -1,
            y: 0
        },
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -1,
            y: 1
        }
    ],
    L: [
        {
            x: -1,
            y: 0
        },
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 1,
            y: 1
        }
    ]
};
export function rotateCWCell(c) {
    return {
        x: c.y,
        y: -c.x
    };
}
export function rotateCCWCell(c) {
    return {
        x: -c.y,
        y: c.x
    };
}
export function cellsForRotation(kind, rotation) {
    return rotationCells(kind, rotation).map((c)=>({
            x: c.x,
            y: c.y
        }));
}
export function rotationCells(kind, rotation) {
    const states = ROTATIONS[kind];
    const index = (rotation % 4 + 4) % 4;
    return states[index] ?? states[0] ?? EMPTY_CELLS;
}
const EMPTY_CELLS = [];
export function cellsForPiece(kind, rotation, px, py) {
    const cells = rotationCells(kind, rotation);
    const out = new Array(cells.length);
    for(let i = 0; i < cells.length; i++){
        const c = cells[i];
        if (c) out[i] = {
            x: px + c.x,
            y: py + c.y
        };
    }
    return out;
}
const ROTATIONS = (()=>{
    const table = {};
    for (const kind of Object.keys(BASE_CELLS)){
        const base = BASE_CELLS[kind];
        if (kind === 'O') {
            table[kind] = [
                base,
                base,
                base,
                base
            ];
            continue;
        }
        const states = [];
        let current = base.map((c)=>({
                x: c.x,
                y: c.y
            }));
        for(let i = 0; i < 4; i++){
            states.push(current);
            current = current.map(rotateCWCell);
        }
        table[kind] = states;
    }
    return table;
})();
const JLSTZ_KICKS = {
    '0>1': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: -1,
            y: 1
        },
        {
            x: 0,
            y: -2
        },
        {
            x: -1,
            y: -2
        }
    ],
    '1>0': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 1,
            y: -1
        },
        {
            x: 0,
            y: 2
        },
        {
            x: 1,
            y: 2
        }
    ],
    '1>2': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 1,
            y: -1
        },
        {
            x: 0,
            y: 2
        },
        {
            x: 1,
            y: 2
        }
    ],
    '2>1': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: -1,
            y: 1
        },
        {
            x: 0,
            y: -2
        },
        {
            x: -1,
            y: -2
        }
    ],
    '2>3': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 1,
            y: 1
        },
        {
            x: 0,
            y: -2
        },
        {
            x: 1,
            y: -2
        }
    ],
    '3>2': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: -1,
            y: -1
        },
        {
            x: 0,
            y: 2
        },
        {
            x: -1,
            y: 2
        }
    ],
    '3>0': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: -1,
            y: -1
        },
        {
            x: 0,
            y: 2
        },
        {
            x: -1,
            y: 2
        }
    ],
    '0>3': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: 1,
            y: 1
        },
        {
            x: 0,
            y: -2
        },
        {
            x: 1,
            y: -2
        }
    ]
};
const I_KICKS = {
    '0>1': [
        {
            x: 0,
            y: 0
        },
        {
            x: -2,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -2,
            y: -1
        },
        {
            x: 1,
            y: 2
        }
    ],
    '1>0': [
        {
            x: 0,
            y: 0
        },
        {
            x: 2,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: 2,
            y: 1
        },
        {
            x: -1,
            y: -2
        }
    ],
    '1>2': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: 2,
            y: 0
        },
        {
            x: -1,
            y: 2
        },
        {
            x: 2,
            y: -1
        }
    ],
    '2>1': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -2,
            y: 0
        },
        {
            x: 1,
            y: -2
        },
        {
            x: -2,
            y: 1
        }
    ],
    '2>3': [
        {
            x: 0,
            y: 0
        },
        {
            x: 2,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: 2,
            y: 1
        },
        {
            x: -1,
            y: -2
        }
    ],
    '3>2': [
        {
            x: 0,
            y: 0
        },
        {
            x: -2,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -2,
            y: -1
        },
        {
            x: 1,
            y: 2
        }
    ],
    '3>0': [
        {
            x: 0,
            y: 0
        },
        {
            x: 1,
            y: 0
        },
        {
            x: -2,
            y: 0
        },
        {
            x: 1,
            y: -2
        },
        {
            x: -2,
            y: 1
        }
    ],
    '0>3': [
        {
            x: 0,
            y: 0
        },
        {
            x: -1,
            y: 0
        },
        {
            x: 2,
            y: 0
        },
        {
            x: -1,
            y: 2
        },
        {
            x: 2,
            y: -1
        }
    ]
};
export function getKicks(kind, from, to) {
    if (kind === 'O') return [
        {
            x: 0,
            y: 0
        }
    ];
    const key = `${from}>${to}`;
    const table = kind === 'I' ? I_KICKS : JLSTZ_KICKS;
    return table[key] ?? [
        {
            x: 0,
            y: 0
        }
    ];
}
export function shuffledBag(rng = Math.random) {
    const bag = [
        'I',
        'O',
        'T',
        'S',
        'Z',
        'J',
        'L'
    ];
    for(let i = bag.length - 1; i > 0; i--){
        const j = Math.floor(rng() * (i + 1));
        const a = bag[i];
        const b = bag[j];
        if (a === undefined || b === undefined) continue;
        bag[i] = b;
        bag[j] = a;
    }
    return bag;
}


//# sourceURL=pieces.ts
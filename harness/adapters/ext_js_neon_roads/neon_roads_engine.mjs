//#region src/sim/types.ts
let Tile = /* @__PURE__ */ function(Tile) {
	Tile[Tile["Normal"] = 0] = "Normal";
	Tile[Tile["Normal2"] = 1] = "Normal2";
	Tile[Tile["Normal3"] = 2] = "Normal3";
	Tile[Tile["Burning"] = 3] = "Burning";
	Tile[Tile["Supply"] = 4] = "Supply";
	Tile[Tile["Boost"] = 5] = "Boost";
	Tile[Tile["Sticky"] = 6] = "Sticky";
	Tile[Tile["Slippery"] = 7] = "Slippery";
	return Tile;
}({});
let Block = /* @__PURE__ */ function(Block) {
	Block[Block["None"] = 0] = "None";
	Block[Block["Half"] = 1] = "Half";
	Block[Block["Full"] = 2] = "Full";
	return Block;
}({});
function encodeCell(c) {
	return (c.floor ? 1 : 0) | c.floorTile << 1 | c.block << 5 | (c.tunnel ? 128 : 0) | c.blockTile << 8 | (c.altBlock ? 4096 : 0);
}
const cellFloor = (c) => (c & 1) === 1;
const cellFloorTile = (c) => c >> 1 & 15;
const cellBlock = (c) => c >> 5 & 3;
const cellTunnel = (c) => (c & 128) === 128;
const cellBlockTile = (c) => c >> 8 & 15;
const cellEmpty = (c) => c === 0;
var Road = class {
	id;
	name;
	gravity;
	oxygen;
	fuel;
	cells;
	length;
	constructor(meta, cells) {
		this.id = meta.id;
		this.name = meta.name;
		this.gravity = meta.gravity;
		this.oxygen = meta.oxygen;
		this.fuel = meta.fuel;
		this.cells = cells;
		this.length = cells.length / 7;
	}
	cell(col, row) {
		if (col < 0 || col > 6 || row < 0 || row >= this.length) return 0;
		return this.cells[row * 7 + col];
	}
};
const NO_INPUT = {
	steer: 0,
	throttle: 0,
	jump: false
};
//#endregion
//#region src/levels/format.ts
/**
* Road text format. One line per row (first line = start of the road),
* exactly 7 cell characters, optionally followed by `*N` to repeat the row.
*
*   .  gap              =  floor           -  floor (2nd shade)   :  floor (3rd shade)
*   x  burning floor    s  supply floor    b  boost floor
*   k  sticky floor     i  slippery floor
*   h  half block       H  full block      g/G  half/full block, alt colour
*   t  tunnel           T  tunnel through a full block
*   X  half block, burning top   S  half block, supply top   B  half block, boost top
*
* `{` ... `}*N` repeats a group of rows. `#` starts a comment; blank lines are ignored.
*/
const LEGEND = {};
function def(ch, partial) {
	LEGEND[ch] = {
		floor: true,
		floorTile: 0,
		block: 0,
		blockTile: 0,
		tunnel: false,
		altBlock: false,
		...partial
	};
}
def(".", { floor: false });
def("=", {});
def("-", { floorTile: 1 });
def(":", { floorTile: 2 });
def("x", { floorTile: 3 });
def("s", { floorTile: 4 });
def("b", { floorTile: 5 });
def("k", { floorTile: 6 });
def("i", { floorTile: 7 });
def("h", { block: 1 });
def("H", { block: 2 });
def("g", {
	block: 1,
	altBlock: true
});
def("G", {
	block: 2,
	altBlock: true
});
def("t", { tunnel: true });
def("T", {
	tunnel: true,
	block: 2
});
def("X", {
	block: 1,
	blockTile: 3
});
def("S", {
	block: 1,
	blockTile: 4
});
def("B", {
	block: 1,
	blockTile: 5
});
const CODES = {};
for (const [ch, cell] of Object.entries(LEGEND)) CODES[ch] = ch === "." ? 0 : encodeCell(cell);
function parseRows(text) {
	const out = [];
	const stack = [out];
	text.split("\n").forEach((raw, lineNo) => {
		const line = raw.trim();
		if (!line || line.startsWith("#")) return;
		if (line === "{") {
			stack.push([]);
			return;
		}
		const close = /^}\s*(?:\*\s*(\d+))?$/.exec(line);
		if (close) {
			if (stack.length < 2) throw new Error(`Unmatched "}" on line ${lineNo + 1}`);
			const group = stack.pop();
			const rep = close[1] ? parseInt(close[1], 10) : 1;
			const target = stack[stack.length - 1];
			for (let r = 0; r < rep; r++) for (const c of group) target.push(c);
			return;
		}
		const m = /^(\S{7})(?:\s*\*\s*(\d+))?(?:\s+#.*)?$/.exec(line);
		if (!m) throw new Error(`Bad road line ${lineNo + 1}: "${raw}"`);
		const rep = m[2] ? parseInt(m[2], 10) : 1;
		const codes = [];
		for (const ch of m[1]) {
			const c = CODES[ch];
			if (c === void 0) throw new Error(`Unknown cell "${ch}" on line ${lineNo + 1}`);
			codes.push(c);
		}
		const target = stack[stack.length - 1];
		for (let r = 0; r < rep; r++) for (const c of codes) target.push(c);
	});
	if (stack.length !== 1) throw new Error("Unclosed \"{\" group");
	return Uint16Array.from(out);
}
function parseRoad(meta, text) {
	return new Road(meta, parseRows(text));
}
//#endregion
//#region src/levels/worlds.ts
const WORLDS = [
	{
		id: "launch-ring",
		name: "Launch Ring",
		tagline: "Steer, jump, survive",
		palette: {
			floor: [
				"#5b2a86",
				"#4a2170",
				"#6c3399"
			],
			block: "#8e3fc9",
			blockAlt: "#c24fd8",
			tunnel: "#7a37b8",
			edge: "#ff4fd8"
		},
		sky: {
			top: "#07021a",
			horizon: "#2a0b3d",
			nebulaA: "#6a1b9a",
			nebulaB: "#ff2e88",
			nebula: .7,
			stars: 1,
			feature: "sun",
			featureColorA: "#ff6a3d",
			featureColorB: "#ffd23f",
			featureDir: [0, 7],
			featureSize: .33,
			grid: true,
			gridColor: "#ff2fb4"
		},
		props: "pylons",
		music: 0,
		roads: [
			{
				name: "First Light",
				gravity: 500,
				oxygen: 75,
				fuel: 1e3,
				rows: `
-=====-*24
{
=-=-=-=
-=-=-=-
}*6
..===..*30
...===.*16
....===*16
...===.*12
..===..*20
..===..*10
.......*2   # first gap
..===..*24
.......*3
..===..*24
=======*12
==H====*8
=======*10
====H==*8
=======*10
=H===H=*8
=======*16
===t===*20
=======*14
..===..*10
.......*4
..===..*14
{
=======
-------
}*8
===s===*6
=======*20
.......*5
=======*30
`
			},
			{
				name: "Gap Theory",
				gravity: 500,
				oxygen: 70,
				fuel: 1100,
				rows: `
=======*30
.......*2
=======*18
.......*4
=======*18
.......*6
=======*24
==...==*30
=.....=*20
.......*4
=.....=*16
==...==*16
=======*14
.......*4
..===..*12
.......*4
..===..*12
.......*4
=======*20
===....*16
.......*3
..===..*12
.......*3
....===*16
.......*3
..===..*20
.......*7
=======*30
{
=.=.=.=
.=.=.=.
}*8
=======*16
-------*4
.......*8
=======*30
`
			},
			{
				name: "Blockade",
				gravity: 500,
				oxygen: 80,
				fuel: 1200,
				rows: `
=======*30
HHH=HHH*6
=======*16
H=HHHHH*6
=======*16
HHHHH=H*6
=======*20
hhhhhhh*10
=======*14
hhhhhhh*4
.......*4
hhhhhhh*14
GGGGGGG*8
hhhhhhh*10
=======*20
HHHtHHH*1
HHHTHHH*14
=======*24
HTHHHTH*12
=======*20
==H====*5
=======*5
====H==*5
=======*5
H=====H*5
=======*5
==H=H==*5
=======*16
gggGggg*6
=======*14
..HHH..*8
..=H=..*8
..===..*16
.......*6
-=====-*30
`
			}
		]
	},
	{
		id: "solar-forge",
		name: "Solar Forge",
		tagline: "The floor is literally lava",
		palette: {
			floor: [
				"#3a3340",
				"#2e2833",
				"#453c4d"
			],
			block: "#d9772b",
			blockAlt: "#f0a33a",
			tunnel: "#b85c1e",
			edge: "#ffae3c"
		},
		sky: {
			top: "#140404",
			horizon: "#4a1405",
			nebulaA: "#c23a10",
			nebulaB: "#ff9a3f",
			nebula: .55,
			stars: .6,
			feature: "sun",
			featureColorA: "#ff4a12",
			featureColorB: "#ffc46a",
			featureDir: [-38, 20],
			featureSize: .3,
			grid: false,
			gridColor: "#ff7a1f"
		},
		props: "shards",
		music: 1,
		roads: [
			{
				name: "Ember Lanes",
				gravity: 500,
				oxygen: 75,
				fuel: 1100,
				rows: `
=======*30
xx===xx*20
=======*10
x=====x*6
xx===xx*6
xxx=xxx*14
xx===xx*6
=======*14
===x===*12
==x=x==*8
=x===x=*8
x=====x*14
=======*10
xxxx===*16
x======*6
===xxxx*16
=======*10
{
x=x=x=x
=======
}*6
=======*12
.......*4
xx===xx*16
=======*10
xxxxxxx*3   # jump the fire
=======*20
x=====x*10
xx=s=xx*4
xx===xx*20
=======*30
`
			},
			{
				name: "Heat Sink",
				gravity: 500,
				oxygen: 22,
				fuel: 1200,
				rows: `
=======*40
xx===xx*30
xs===xx*6
xx===xx*50
=======*20
x=====x*40
.......*4
===s===*4
=======*50
xxx=xxx*24
xxxsxxx*4
xxx=xxx*30
=======*40
..xxx..*4
..=s=..*4
..===..*60
`
			},
			{
				name: "Crucible",
				gravity: 500,
				oxygen: 60,
				fuel: 800,
				rows: `
=======*24
x=x=x=x*4
=x=x=x=*4
x=x=x=x*4
=======*12
HH=x=HH*10
=======*10
.......*5
==xxx==*8
=======*10
H==x==H*10
=======*6
xxxxxxx*4
=======*12
sxxxxxs*4
=======*16
{
=x===x=
=x===x=
=x===x=
xxx=xxx
}*5
=======*14
hhhhhhh*8
hhxxxhh*10
=======*14
xHxHxHx*6
=======*8
.......*6
x=====x*10
xxx=xxx*20
=======*30
`
			}
		]
	},
	{
		id: "glass-moon",
		name: "Glass Moon",
		tagline: "Low gravity, long falls",
		palette: {
			floor: [
				"#8a6fa8",
				"#76609a",
				"#9d82bb"
			],
			block: "#d8d2f0",
			blockAlt: "#a89ee0",
			tunnel: "#bdb2ea",
			edge: "#c9b8ff"
		},
		sky: {
			top: "#03030c",
			horizon: "#1c1840",
			nebulaA: "#3b2d7a",
			nebulaB: "#8a5cff",
			nebula: .6,
			stars: 1.4,
			feature: "moon",
			featureColorA: "#d6d3e6",
			featureColorB: "#6e6a8a",
			featureDir: [22, 20],
			featureSize: .45,
			grid: false,
			gridColor: "#8a5cff"
		},
		props: "asteroids",
		music: 2,
		roads: [
			{
				name: "Low Tide",
				gravity: 300,
				oxygen: 80,
				fuel: 1300,
				rows: `
=======*30
.......*8
=======*20
.......*11
=======*24
..===..*16
.......*12
..===..*20
HHHHHHH*8
=======*24
.......*13
=======*14
===....*18
.......*9
..===..*16
.......*9
....===*18
.......*10
..===..*24
HHHHHHH*12
.......*8
=======*30
.......*13
=======*40
`
			},
			{
				name: "Moonwalk",
				gravity: 200,
				oxygen: 90,
				fuel: 1400,
				rows: `
=======*36
HHHHHHH*30
.......*16
hhhhhhh*30
.......*14
=======*30
..H.H..*30
.......*14
..=.=..*24
.......*16
===....*30
.......*14
..===..*20
.......*14
....===*30
.......*12
HHH.HHH*24
===.===*24
.......*12
xxxxxxx*8
=======*40
`
			},
			{
				name: "Tunnel Vision",
				gravity: 300,
				oxygen: 90,
				fuel: 1200,
				rows: `
=======*30
===t===*30
=======*14
HHHTHHH*20
=======*16
HTHHHHH*16
=======*20
HHHHHTH*16
=======*16
HHTHTHH*20
=======*10
.......*6
=======*12
===T===*16
..=t=..*20
..===..*10
.......*10
=======*16
TTTTTTT*24
=======*14
HHHTHHH*10
hhhthhh*10
=======*30
`
			}
		]
	},
	{
		id: "ion-drift",
		name: "Ion Drift",
		tagline: "Ice, boost, and no brakes",
		palette: {
			floor: [
				"#34303f",
				"#2a2733",
				"#3d3849"
			],
			block: "#e8d44d",
			blockAlt: "#fff07a",
			tunnel: "#c9b52e",
			edge: "#fff04d"
		},
		sky: {
			top: "#020812",
			horizon: "#0b2a3a",
			nebulaA: "#00b8d9",
			nebulaB: "#6b00ff",
			nebula: .8,
			stars: 1.1,
			feature: "ringed",
			featureColorA: "#9ad8ff",
			featureColorB: "#355a8a",
			featureDir: [30, 18],
			featureSize: .3,
			grid: false,
			gridColor: "#00e0ff"
		},
		props: "rings",
		music: 3,
		roads: [
			{
				name: "Static",
				gravity: 500,
				oxygen: 75,
				fuel: 1200,
				rows: `
=======*30
iiiiiii*30
=======*14
..iii..*24
..===..*10
...===.*6
....===*6
....iii*24
....===*10
...===.*6
..===..*6
iiiiiii*10
iiH.Hii*10
iiiiiii*10
=======*12
i.i.i.i*1
iiiiiii*20
HHiiiHH*20
=======*14
.iiiii.*20
..iii..*20
...i...*16
..===..*30
`
			},
			{
				name: "Slipstream",
				gravity: 500,
				oxygen: 60,
				fuel: 1300,
				rows: `
=======*20
bbbbbbb*10
=======*16
.......*8
==bbb==*14
.......*11
=======*16
kkkkkkk*6
=======*10
..bbb..*12
.......*10
..===..*12
b=====b*6
bb===bb*6
.......*8
=======*14
===b===*20
HHH=HHH*6
=======*10
bbbbbbb*16
.......*12
=======*40
`
			},
			{
				name: "Overdrive",
				gravity: 600,
				oxygen: 55,
				fuel: 1100,
				rows: `
=======*16
bbbbbbb*14
iiiiiii*20
..iii..*20
.......*6
..bbb..*10
..iii..*14
H.iii.H*10
=======*10
===b===*10
x=====x*14
xx=b=xx*10
xxxixxx*20
=======*12
.......*6
iiiiiii*16
iiiHiii*6
iiiiiii*14
bbbbbbb*8
.......*9
iiiiiii*16
=======*6
HHHTHHH*16
bbbbbbb*10
=======*30
`
			}
		]
	},
	{
		id: "tar-nebula",
		name: "Tar Nebula",
		tagline: "Heavy air, heavier tar",
		palette: {
			floor: [
				"#5a3a2e",
				"#4a2f25",
				"#6b4636"
			],
			block: "#b0567a",
			blockAlt: "#d47aa0",
			tunnel: "#8f4466",
			edge: "#ff7ab8"
		},
		sky: {
			top: "#0a0206",
			horizon: "#2a0f1a",
			nebulaA: "#8a1f4a",
			nebulaB: "#5a8a2f",
			nebula: 1.3,
			stars: .5,
			feature: "planet",
			featureColorA: "#a0522d",
			featureColorB: "#ff9966",
			featureDir: [-32, 6],
			featureSize: .5,
			grid: false,
			gridColor: "#ff7ab8"
		},
		props: "asteroids",
		music: 4,
		roads: [
			{
				name: "Molasses",
				gravity: 800,
				oxygen: 80,
				fuel: 1200,
				rows: `
=======*30
kkkkkkk*14
=======*24
kk===kk*20
=======*10
.......*3
=======*12
kkkkkkk*6
=======*8
.......*3
=======*20
k=k=k=k*20
=======*16
kkk=kkk*30
==h=h==*6
=======*14
.......*4
===k===*16
=======*14
kkkkkkk*4
=======*6
.......*4
=======*30
`
			},
			{
				name: "Short Hops",
				gravity: 1300,
				oxygen: 70,
				fuel: 1200,
				rows: `
=======*30
.......*1
=======*14
.......*2
=======*14
.......*2
=======*18
{
===.===
===.===
=======
=======
=======
.......
=======
=======
=======
=======
}*4
..===..*10
..=.=..*14
.==.==.*10
.=...=.*14
.==.==.*8
..=.=..*10
..===..*10
.......*2
===.===*14
=h=h=h=*8
=======*10
.......*2
=======*12
.=.=.=.*8
=======*6
.......*2
=======*30
`
			},
			{
				name: "Deadweight",
				gravity: 1100,
				oxygen: 75,
				fuel: 1e3,
				rows: `
=======*24
kkkkkkk*6
=======*16
.......*2
=======*14
=hhhhh=*10
=======*12
kk===kk*10
kk...kk*8
kk===kk*8
=======*16
.......*2
kkkkkkk*6
=======*20
hhh.hhh*14
=======*12
xxx=xxx*10
kkk=kkk*10
=======*18
.......*2
=======*20
=k=k=k=*16
=======*10
HHH=HHH*10
=======*30
`
			}
		]
	},
	{
		id: "orbital-yard",
		name: "Orbital Yard",
		tagline: "Scaffolds over a blue world",
		palette: {
			floor: [
				"#3d4658",
				"#333b4b",
				"#475166"
			],
			block: "#9aa7bd",
			blockAlt: "#ff8a1f",
			tunnel: "#6f7d95",
			edge: "#7ce0ff"
		},
		sky: {
			top: "#01030a",
			horizon: "#0c1830",
			nebulaA: "#1a3a7a",
			nebulaB: "#3fa0ff",
			nebula: .5,
			stars: 1.2,
			feature: "twin",
			featureColorA: "#2f6fd0",
			featureColorB: "#9fd3ff",
			featureDir: [-18, 8],
			featureSize: .6,
			grid: false,
			gridColor: "#7ce0ff"
		},
		props: "cubes",
		music: 5,
		roads: [
			{
				name: "Scaffold",
				gravity: 500,
				oxygen: 80,
				fuel: 1200,
				rows: `
=======*24
hhhhhhh*10
HHHHHHH*14
.......*6
HHHHHHH*14
hhhhhhh*10
=======*14
..hhh..*10
..HHH..*14
.......*6
..HHH..*10
..hhh..*6
.......*4
..===..*16
HHH=HHH*10
hhh=hhh*10
===h===*14
===H===*14
===.===*6
===H===*14
=======*14
g.g.g.g*10
.G.G.G.*10
=======*30
`
			},
			{
				name: "Pipeline",
				gravity: 400,
				oxygen: 80,
				fuel: 1200,
				rows: `
=======*24
ttttttt*30
=======*14
.t.t.t.*24
=======*12
..ttt..*20
.......*8
..ttt..*20
=======*14
ttt=ttt*24
.......*6
TTTTTTT*14
=======*16
t.t.t.t*30
=======*30
`
			},
			{
				name: "Loading Dock",
				gravity: 600,
				oxygen: 75,
				fuel: 1200,
				rows: `
=======*24
HHH.hhh*16
=======*12
...===.*8
..HHH..*14
..=====*10
tttH===*20
=======*10
.......*5
hhhhhhh*14
hhHHHhh*14
hhhhhhh*6
.......*5
=======*10
=T=T=T=*16
=======*10
gggGGGG*10
GGGGggg*10
=======*10
.......*6
=======*30
`
			}
		]
	},
	{
		id: "shatterfield",
		name: "Shatterfield",
		tagline: "Every breath is borrowed",
		palette: {
			floor: [
				"#2d2a3a",
				"#252230",
				"#36324a"
			],
			block: "#f2a8ff",
			blockAlt: "#c77dff",
			tunnel: "#8d5bd6",
			edge: "#ff9cf2"
		},
		sky: {
			top: "#050008",
			horizon: "#240a2e",
			nebulaA: "#ff3fa4",
			nebulaB: "#3f2bff",
			nebula: 1,
			stars: 1,
			feature: "ringed",
			featureColorA: "#ffb3e6",
			featureColorB: "#6a2a7a",
			featureDir: [-24, 24],
			featureSize: .28,
			grid: false,
			gridColor: "#ff9cf2"
		},
		props: "shards",
		music: 6,
		roads: [
			{
				name: "Countdown",
				gravity: 500,
				oxygen: 29,
				fuel: 1400,
				rows: `
=======*40
==H====*10
=======*20
=====H=*10
=======*20
.......*4
=======*30
=H===H=*10
=======*30
H=====H*20
=======*20
.......*6
=======*30
===H===*10
=======*20
==H=H==*10
=======*40
.......*6
=======*50
`
			},
			{
				name: "Debris Run",
				gravity: 500,
				oxygen: 40,
				fuel: 1400,
				rows: `
=======*30
bbbbbbb*6
=======*10
=H=====*4
=======*8
====H==*4
=======*8
==H====*4
=======*8
=====H=*4
=======*8
H==H==H*4
=======*10
.......*6
=======*10
=h=====*3
=======*8
====h==*3
=======*8
bbbbbbb*6
=======*14
H=H=H=H*4
=======*12
=H=H=H=*4
=======*14
.......*8
=======*10
==HHH==*6
=======*14
HH===HH*6
=======*40
`
			},
			{
				name: "Last Breath",
				gravity: 500,
				oxygen: 14,
				fuel: 1600,
				rows: `
=======*30
=======*60
s......*1
=......*6
=======*80
......s*1
......=*8
=======*80
...s...*1
...=...*4
..===..*80
.......*4
s=====s*3
=======*80
..xxx..*2
xxxsxxx*2
=======*60
`
			}
		]
	},
	{
		id: "aurora-deep",
		name: "Aurora Deep",
		tagline: "Thread the needle",
		palette: {
			floor: [
				"#1e2350",
				"#191d44",
				"#262c60"
			],
			block: "#7a8cff",
			blockAlt: "#b19cff",
			tunnel: "#4a55c8",
			edge: "#78ffe0"
		},
		sky: {
			top: "#010512",
			horizon: "#06203a",
			nebulaA: "#10c890",
			nebulaB: "#6a3dff",
			nebula: 1.1,
			stars: 1.3,
			feature: "moon",
			featureColorA: "#b8c8d8",
			featureColorB: "#304860",
			featureDir: [35, 26],
			featureSize: .22,
			grid: false,
			gridColor: "#78ffe0"
		},
		props: "rings",
		music: 7,
		roads: [
			{
				name: "Chicane",
				gravity: 500,
				oxygen: 80,
				fuel: 1300,
				rows: `
=======*24
...=...*20
...==..*10
....=..*16
....==.*10
.....=.*16
....==.*10
....=..*12
...==..*10
...=...*12
..==...*10
..=....*16
.==....*10
.=.....*16
.==....*10
..=....*10
..==...*10
...=...*16
...==..*10
....=..*16
..===..*12
..=====*28
......=*16
....===*16
....=..*14
=======*30
`
			},
			{
				name: "Needle",
				gravity: 500,
				oxygen: 75,
				fuel: 1200,
				rows: `
=======*24
...=...*30
.......*3
...=...*20
.......*4
..=....*20
.......*4
....=..*20
.......*5
...=...*14
...h...*12
...=...*10
.......*4
.=...=.*20
.......*4
...=...*20
..=.=..*14
.=...=.*14
=.....=*14
.......*4
...=...*24
=======*30
`
			},
			{
				name: "Labyrinth",
				gravity: 600,
				oxygen: 90,
				fuel: 1300,
				rows: `
=======*20
HHH=HHH*4
H=====H*8
H=HHHHH*4
H=====H*8
HHHHH=H*4
H=====H*8
HH=HHHH*4
H=====H*8
HHHH=HH*4
=======*16
H=H=H=H*10
=======*6
=H=H=H=*10
=======*16
HHH.HHH*4
HHH=HHH*16
HH===HH*4
H==H==H*12
HHH=HHH*12
=======*10
HHHHH=H*14
=======*4
H=HHHHH*14
=======*30
`
			}
		]
	},
	{
		id: "event-horizon",
		name: "Event Horizon",
		tagline: "Gravity stops making sense",
		palette: {
			floor: [
				"#2b2730",
				"#221f27",
				"#35303b"
			],
			block: "#d4a24a",
			blockAlt: "#f2c66d",
			tunnel: "#8a6a30",
			edge: "#ffcc66"
		},
		sky: {
			top: "#000000",
			horizon: "#120a04",
			nebulaA: "#5a3010",
			nebulaB: "#ff8a3a",
			nebula: .5,
			stars: 1.2,
			feature: "blackhole",
			featureColorA: "#ffb347",
			featureColorB: "#ff4f1f",
			featureDir: [0, 12],
			featureSize: .22,
			grid: false,
			gridColor: "#ffcc66"
		},
		props: "none",
		music: 8,
		roads: [
			{
				name: "Spaghettify",
				gravity: 1700,
				oxygen: 70,
				fuel: 1200,
				rows: `
=======*30
H==H==H*6
=======*20
bbbbbbb*10
.==H==.*10
..=H=..*20
..===..*10
.=H=H=.*16
.=====.*10
xx===xx*20
kkkkkkk*6
x=====x*14
===H===*10
==H=H==*10
=H===H=*10
=======*10
iiiiiii*20
..iii..*20
..===..*14
bbbbbbb*6
=H=H=H=*6
=======*40
`
			},
			{
				name: "Accretion",
				gravity: 100,
				oxygen: 90,
				fuel: 1500,
				rows: `
=======*40
.......*30
=======*50
xxxxxxx*6
=======*50
..===..*40
.......*26
..===..*50
.......*24
===....*50
.......*24
..===..*50
.......*26
....===*50
HHHHHHH*10
=======*70
.......*20
=======*60
`
			},
			{
				name: "Singularity",
				gravity: 700,
				oxygen: 70,
				fuel: 1100,
				rows: `
=======*20
bbbbbbb*8
.......*7
=======*6
HHH=HHH*8
=======*6
kkkkkkk*5
.......*3
=======*8
xxxtxxx*18
=======*8
.......*6
iiiiiii*16
H=iii=H*10
=======*6
hhhhhhh*10
.......*4
hhhhhhh*10
=======*8
=x=x=x=*10
=======*8
.......*6
===s===*4
=======*8
TTTTTTT*14
=======*8
bbbbbbb*6
.......*9
=======*30
`
			}
		]
	},
	{
		id: "neon-core",
		name: "Neon Core",
		tagline: "Everything, all at once",
		palette: {
			floor: [
				"#2a1140",
				"#200d33",
				"#34164f"
			],
			block: "#ff2fb4",
			blockAlt: "#8a2fff",
			tunnel: "#4a1aa0",
			edge: "#00f0ff"
		},
		sky: {
			top: "#05000c",
			horizon: "#1a0530",
			nebulaA: "#ff2fb4",
			nebulaB: "#00f0ff",
			nebula: .9,
			stars: 1,
			feature: "core",
			featureColorA: "#ff2fb4",
			featureColorB: "#00f0ff",
			featureDir: [0, 10],
			featureSize: .4,
			grid: true,
			gridColor: "#00f0ff"
		},
		props: "pylons",
		music: 9,
		roads: [
			{
				name: "Pressure",
				gravity: 600,
				oxygen: 42,
				fuel: 1e3,
				rows: `
=======*20
..===..*20
.......*5
..bbb..*10
.......*9
=======*14
HHtHtHH*16
=======*10
xx=s=xx*6
xx===xx*16
=======*6
.......*4
kkkkkkk*6
=======*6
.......*3
===i===*20
..=i=..*20
=======*10
H=H=H=H*6
=======*6
.=.=.=.*10
=======*10
HHH=HHH*6
=======*30
`
			},
			{
				name: "Meltdown",
				gravity: 500,
				oxygen: 45,
				fuel: 900,
				rows: `
=======*20
x=x=x=x*6
=======*10
xxxhxxx*16
===h===*6
.......*5
=x=x=x=*10
=======*6
xxx.xxx*6
xx===xx*14
.......*6
xx=s=xx*4
xx===xx*20
bbbbbbb*6
xxxxxxx*6
=======*10
H=x=x=H*14
=======*6
..xxx..*4
..=x=..*10
..===..*10
.......*7
=x===x=*10
xxxtxxx*14
=======*30
`
			},
			{
				name: "Neon Heart",
				gravity: 500,
				oxygen: 60,
				fuel: 1300,
				rows: `
=======*24
..===..*10
.......*4
..HHH..*10
..hhh..*6
.......*5
..=t=..*16
..===..*6
iiiiiii*16
..iii..*10
.......*4
...b...*14
.......*10
...=...*10
..xxx..*4
..=s=..*4
..===..*10
kkkkkkk*6
.......*2
H=H=H=H*6
=======*6
.=.=.=.*10
=======*6
HHTHTHH*16
=======*8
bbbbbbb*8
.......*11
=======*6
x=x=x=x*10
=x=x=x=*10
=======*10
.......*6
HHHTHHH*14
=======*40
`
			}
		]
	}
];
const cache = /* @__PURE__ */ new Map();
function roadId(world, road) {
	return `w${world + 1}r${road + 1}`;
}
function getRoad(world, road) {
	const id = roadId(world, road);
	let r = cache.get(id);
	if (!r) {
		const def = WORLDS[world].roads[road];
		r = parseRoad({
			id,
			name: def.name,
			gravity: def.gravity,
			oxygen: def.oxygen,
			fuel: def.fuel
		}, def.rows);
		cache.set(id, r);
	}
	return r;
}
//#endregion
//#region src/sim/constants.ts
/** Simulation tuning. All distances are in world units (1 lane = 1 unit). */
const SIM_HZ = 120;
const DT = 1 / 120;
const LANES = 7;
const LANE_W = 1;
const ROW_D = 1;
const HALF_H = .5;
/** Tunnel arch radii, centred on the lane at floor level. */
const TUNNEL_RIN = .45;
const TUNNEL_ROUT = .5;
/** Ship bounding box (y is the bottom of the hull). */
const SHIP_HW = .2;
const SHIP_H = .2;
const SHIP_HD = .3;
const V_MAX = 21;
const ACCEL = 9;
const BRAKE = 18;
const STRAFE_V = 4.6;
/** Boost pads push past V_MAX; the overdrive bleeds off once off the pad. */
const V_BOOST = 27;
/** Sticky tar is viscous drag (per second), so a throttling ship still crawls forward. */
const STICKY_DRAG = 2.4;
/** Frontal impacts above this forward speed destroy the ship. */
const CRASH_V = 4.5;
/** Gravity gauge value 500 ("standard") maps to this acceleration. */
const G_STANDARD = 36;
const JUMP_V = 10.4;
const COYOTE_TIME = .07;
const JUMP_BUFFER = .12;
const KILL_Y = -5;
function gravityAccel(gauge) {
	return 36 * gauge / 500;
}
//#endregion
//#region src/sim/collision.ts
const HALF_LANES = 7 / 2;
function laneOf(x) {
	return Math.floor(x / 1 + HALF_LANES);
}
function laneCenter(col) {
	return (col - HALF_LANES + .5) * 1;
}
function rowOf(z) {
	return Math.floor(z / 1);
}
function blockHeight(b) {
	return b === 2 ? 1 : b === 1 ? HALF_H : 0;
}
/**
* Solid vertical spans of a cell at lateral offset dx from the lane centre.
* Writes [lo, hi, tile] triples into `out`, returns the span count (max 2).
*/
function cellSpans(code, dx, out) {
	if (code === 0) return 0;
	const floor = cellFloor(code);
	const block = cellBlock(code);
	const base = floor ? -.25 : 0;
	const floorTile = cellFloorTile(code);
	const topTile = block !== 0 ? cellBlockTile(code) : floorTile;
	const h = blockHeight(block);
	if (!cellTunnel(code)) {
		if (block !== 0) {
			out[0] = base;
			out[1] = h;
			out[2] = topTile;
			return 1;
		}
		if (!floor) return 0;
		out[0] = -.25;
		out[1] = 0;
		out[2] = floorTile;
		return 1;
	}
	const adx = Math.abs(dx);
	const roofTop = block !== 0 ? h : Math.sqrt(Math.max(0, TUNNEL_ROUT * TUNNEL_ROUT - adx * adx));
	if (adx < .45) {
		const inner = Math.sqrt(TUNNEL_RIN * TUNNEL_RIN - adx * adx);
		let n = 0;
		if (floor) {
			out[0] = -.25;
			out[1] = 0;
			out[2] = floorTile;
			n = 1;
		}
		out[n * 3] = inner;
		out[n * 3 + 1] = roofTop;
		out[n * 3 + 2] = topTile;
		return n + 1;
	}
	out[0] = base;
	out[1] = roofTop;
	out[2] = topTile;
	return 1;
}
const spans = /* @__PURE__ */ new Float64Array(6);
const seenKeys = /* @__PURE__ */ new Int32Array(15);
let seenCount = 0;
/** Non-tunnel cells have the same spans at every lateral offset, so each is evaluated once per query. */
function seen(code, key) {
	if (cellTunnel(code)) return false;
	for (let i = 0; i < seenCount; i++) if (seenKeys[i] === key) return true;
	seenKeys[seenCount++] = key;
	return false;
}
const SAMPLE_X = [
	-1,
	-.5,
	0,
	.5,
	1
];
const SAMPLE_Z = [
	-1,
	0,
	1
];
/**
* Tests the ship box (lateral centre x, forward centre z) spanning [yLo, yHi]
* against the road's solids.
*/
function probe(road, x, z, yLo, yHi, out) {
	out.hit = false;
	out.top = -Infinity;
	out.bottom = Infinity;
	seenCount = 0;
	const len = road.length;
	for (let zi = 0; zi < 3; zi++) {
		const row = rowOf(z + SAMPLE_Z[zi] * SHIP_HD);
		if (row < 0 || row >= len) continue;
		for (let xi = 0; xi < 5; xi++) {
			const sx = x + SAMPLE_X[xi] * SHIP_HW;
			const col = laneOf(sx);
			if (col < 0 || col >= 7) continue;
			const code = road.cell(col, row);
			if (code === 0 || seen(code, row * 8 + col)) continue;
			const n = cellSpans(code, sx - laneCenter(col), spans);
			for (let i = 0; i < n; i++) {
				const lo = spans[i * 3];
				const hi = spans[i * 3 + 1];
				if (hi > yLo + 1e-6 && lo < yHi) {
					out.hit = true;
					if (hi > out.top) out.top = hi;
					if (lo < out.bottom) out.bottom = lo;
				}
			}
		}
	}
	return out;
}
/**
* Highest surface at or below `y` under the ship footprint. Centre samples win
* ties so the tile under the middle of the hull decides tile effects.
*/
function supportBelow(road, x, z, y, maxDrop, out) {
	out.found = false;
	out.height = -Infinity;
	out.tile = 0;
	let centreFound = false;
	const len = road.length;
	for (let zi = 0; zi < 3; zi++) {
		const row = rowOf(z + SAMPLE_Z[zi] * SHIP_HD);
		if (row < 0 || row >= len) continue;
		for (let xi = 0; xi < 5; xi++) {
			const sx = x + SAMPLE_X[xi] * SHIP_HW;
			const col = laneOf(sx);
			if (col < 0 || col >= 7) continue;
			const code = road.cell(col, row);
			if (code === 0) continue;
			const n = cellSpans(code, sx - laneCenter(col), spans);
			for (let i = 0; i < n; i++) {
				const hi = spans[i * 3 + 1];
				if (hi > y + 1e-4 || hi < y - maxDrop) continue;
				const isCentre = xi === 2 && zi === 1;
				if (hi > out.height + 1e-6 || isCentre && !centreFound && hi >= out.height - 1e-6) {
					out.found = true;
					out.height = hi;
					out.tile = spans[i * 3 + 2];
					if (isCentre) centreFound = true;
				}
			}
		}
	}
	return out;
}
//#endregion
//#region src/sim/ship.ts
/** Discrete events emitted during a step, for audio/FX. */
let Ev = /* @__PURE__ */ function(Ev) {
	Ev[Ev["Jump"] = 1] = "Jump";
	Ev[Ev["Land"] = 2] = "Land";
	Ev[Ev["Boost"] = 4] = "Boost";
	Ev[Ev["Supply"] = 8] = "Supply";
	Ev[Ev["Bump"] = 16] = "Bump";
	Ev[Ev["Death"] = 32] = "Death";
	Ev[Ev["Finish"] = 64] = "Finish";
	Ev[Ev["Assist"] = 128] = "Assist";
	Ev[Ev["Sticky"] = 256] = "Sticky";
	return Ev;
}({});
var ShipState = class {
	x = 0;
	y = 0;
	z = .5;
	vx = 0;
	vy = 0;
	vz = 0;
	grounded = true;
	groundTile = 0;
	oxygen = 0;
	fuel = 0;
	maxOxygen = 0;
	maxFuel = 0;
	time = 0;
	steps = 0;
	phase = "alive";
	cause = null;
	phaseTime = 0;
	coyote = 0;
	jumpBuffer = 0;
	prevJump = false;
	/** Seconds since the last jump assist fired (for the HUD). */
	assistAge = 99;
	/** Downward speed at the last landing (for camera/FX). */
	lastLandSpeed = 0;
	events = 0;
	gravity = 500;
	reset(road, startLane = 3) {
		this.x = startLane - 3;
		this.y = 0;
		this.z = .5;
		this.vx = this.vy = this.vz = 0;
		this.grounded = true;
		this.groundTile = 0;
		this.oxygen = this.maxOxygen = road.oxygen;
		this.fuel = this.maxFuel = road.fuel;
		this.time = 0;
		this.steps = 0;
		this.phase = "alive";
		this.cause = null;
		this.phaseTime = 0;
		this.coyote = 0;
		this.jumpBuffer = 0;
		this.prevJump = false;
		this.assistAge = 99;
		this.lastLandSpeed = 0;
		this.events = 0;
		this.gravity = road.gravity;
	}
	copyFrom(o) {
		this.x = o.x;
		this.y = o.y;
		this.z = o.z;
		this.vx = o.vx;
		this.vy = o.vy;
		this.vz = o.vz;
		this.grounded = o.grounded;
		this.groundTile = o.groundTile;
		this.oxygen = o.oxygen;
		this.fuel = o.fuel;
		this.maxOxygen = o.maxOxygen;
		this.maxFuel = o.maxFuel;
		this.time = o.time;
		this.steps = o.steps;
		this.phase = o.phase;
		this.cause = o.cause;
		this.phaseTime = o.phaseTime;
		this.coyote = o.coyote;
		this.jumpBuffer = o.jumpBuffer;
		this.prevJump = o.prevJump;
		this.assistAge = o.assistAge;
		this.lastLandSpeed = o.lastLandSpeed;
		this.events = o.events;
		this.gravity = o.gravity;
		return this;
	}
};
const pr = {
	hit: false,
	top: 0,
	bottom: 0
};
const sup = {
	found: false,
	height: 0,
	tile: 0
};
function die(s, cause) {
	s.phase = "dead";
	s.cause = cause;
	s.phaseTime = 0;
	s.events |= 32;
}
/** Tries to move horizontally to (nx, nz); climbs tiny ledges. Returns whether the move was blocked. */
function tryMove(road, s, nx, nz) {
	probe(road, nx, nz, s.y, s.y + SHIP_H, pr);
	if (!pr.hit) {
		s.x = nx;
		s.z = nz;
		return false;
	}
	if (pr.top <= s.y + .07) {
		const ny = pr.top;
		probe(road, nx, nz, ny, ny + SHIP_H, pr);
		if (!pr.hit) {
			s.x = nx;
			s.z = nz;
			s.y = ny;
			return false;
		}
	}
	return true;
}
function stepShip(road, s, input, opts) {
	s.events = 0;
	s.steps++;
	s.phaseTime += DT;
	if (s.phase === "dead") return;
	if (s.phase === "finished") {
		s.vz = Math.min(25.2, s.vz + 9 * DT);
		s.vy = Math.min(4, s.vy + 12 * DT);
		s.x += s.vx * DT;
		s.y += s.vy * DT;
		s.z += s.vz * DT;
		s.vx *= .95;
		return;
	}
	s.time += DT;
	const row = rowOf(s.z);
	s.gravity = road.gravityAt ? road.gravityAt(row) : road.gravity;
	const g = gravityAccel(s.gravity);
	s.oxygen -= DT;
	if (s.oxygen <= 0) {
		s.oxygen = 0;
		die(s, "oxygen");
		return;
	}
	const onTile = s.grounded ? s.groundTile : -1;
	const before = s.vz;
	if (s.fuel > 0) {
		if (input.throttle > 0) s.vz += 9 * input.throttle * DT;
		else if (input.throttle < 0) s.vz += 18 * input.throttle * DT;
	} else s.vz -= 6 * DT;
	let cap = 21;
	if (onTile === 5) {
		s.vz += 40 * DT;
		cap = 27;
	} else {
		if (onTile === 6) s.vz -= s.vz * STICKY_DRAG * DT;
		if (before > 21) cap = Math.max(21, before - 4 * DT);
	}
	s.vz = Math.min(cap, Math.max(0, s.vz));
	if (s.fuel <= 0 && s.vz <= 0 && s.grounded) {
		die(s, "fuel");
		return;
	}
	if (onTile !== 7) {
		const target = input.steer * STRAFE_V;
		const k = Math.min(1, (s.grounded ? 22 : 14) * DT);
		s.vx += (target - s.vx) * k;
	}
	if (input.jump && !s.prevJump) s.jumpBuffer = JUMP_BUFFER;
	s.prevJump = input.jump;
	s.coyote = s.grounded ? COYOTE_TIME : s.coyote - DT;
	if (s.jumpBuffer > 0) s.jumpBuffer -= DT;
	s.assistAge += DT;
	let jumped = false;
	if (s.jumpBuffer > 0 && s.coyote > 0) jumped = true;
	else if (opts.jumpAssist && s.grounded && s.vz > 1) {
		const ahead = s.z + s.vz * DT * 3;
		supportBelow(road, s.x, ahead + SHIP_HD, s.y + .01, .35, sup);
		const front = sup.found;
		supportBelow(road, s.x, ahead, s.y + .01, .35, sup);
		if (!front && !sup.found) {
			jumped = true;
			s.assistAge = 0;
			s.events |= 128;
		}
	}
	if (jumped) {
		s.vy = JUMP_V;
		s.jumpBuffer = 0;
		s.coyote = 0;
		s.grounded = false;
		s.events |= 1;
	}
	s.vy -= g * DT;
	const nz = s.z + s.vz * DT;
	if (tryMove(road, s, s.x, nz)) {
		if (s.vz > 4.5) {
			die(s, "crash");
			return;
		}
		if (s.vz > .5) s.events |= 16;
		s.vz = 0;
	}
	if (s.vx !== 0 && tryMove(road, s, s.x + s.vx * .008333333333333333, s.z)) s.vx = 0;
	const ny = s.y + s.vy * DT;
	const wasGrounded = s.grounded;
	if (s.vy <= 0) {
		probe(road, s.x, s.z, ny, s.y + SHIP_H, pr);
		if (pr.hit) {
			if (!wasGrounded) {
				s.lastLandSpeed = -s.vy;
				if (-s.vy > 2) s.events |= 2;
			}
			s.y = pr.top;
			s.vy = 0;
			s.grounded = true;
		} else {
			s.y = ny;
			s.grounded = false;
		}
	} else {
		probe(road, s.x, s.z, s.y, ny + SHIP_H, pr);
		if (pr.hit && pr.bottom > s.y + .2 - 1e-6) {
			s.y = pr.bottom - SHIP_H;
			s.vy = 0;
		} else s.y = ny;
		s.grounded = false;
	}
	if (s.grounded) {
		supportBelow(road, s.x, s.z, s.y + .001, .01, sup);
		const prev = wasGrounded ? s.groundTile : -1;
		s.groundTile = sup.found ? sup.tile : 0;
		if (s.groundTile === 3) {
			die(s, "burn");
			return;
		}
		if (s.groundTile === 4) {
			if (s.oxygen < s.maxOxygen - .05 || s.fuel < s.maxFuel - .05) s.events |= 8;
			s.oxygen = s.maxOxygen;
			s.fuel = s.maxFuel;
		} else if (s.groundTile === 5 && prev !== 5) s.events |= 4;
		else if (s.groundTile === 6 && prev !== 6) s.events |= 256;
	}
	if (s.fuel > 0) s.fuel = Math.max(0, s.fuel - s.vz * DT * 1);
	if (s.y < -5) {
		die(s, "fall");
		return;
	}
	if (s.z >= road.length * 1) {
		s.phase = "finished";
		s.phaseTime = 0;
		s.events |= 64;
	}
}
//#endregion
//#region src/sim/replay.ts
/** Inputs are quantised before reaching the sim so live play and replays match bit-for-bit. */
const Q = 31;
function quantize(input, out) {
	out.steer = Math.round(Math.max(-1, Math.min(1, input.steer)) * Q) / Q;
	out.throttle = Math.round(Math.max(-1, Math.min(1, input.throttle)) * Q) / Q;
	out.jump = input.jump;
	return out;
}
function packFrame(f) {
	const s = Math.round(f.steer * Q) + Q;
	const t = Math.round(f.throttle * Q) + Q;
	return s << 7 | t << 1 | (f.jump ? 1 : 0);
}
function unpackFrame(v, out) {
	out.steer = ((v >> 7 & 63) - Q) / Q;
	out.throttle = ((v >> 1 & 63) - Q) / Q;
	out.jump = (v & 1) === 1;
	return out;
}
var InputTape = class InputTape {
	frames = [];
	push(f) {
		this.frames.push(packFrame(f));
	}
	get length() {
		return this.frames.length;
	}
	read(i, out) {
		return unpackFrame(i < this.frames.length ? this.frames[i] : packFrame({
			steer: 0,
			throttle: 0,
			jump: false
		}), out);
	}
	/** Run-length encoded varints, base64url. */
	encode() {
		const bytes = [];
		const varint = (n) => {
			while (n >= 128) {
				bytes.push(n & 127 | 128);
				n >>>= 7;
			}
			bytes.push(n);
		};
		const f = this.frames;
		let i = 0;
		while (i < f.length) {
			let j = i + 1;
			while (j < f.length && f[j] === f[i]) j++;
			varint(f[i]);
			varint(j - i);
			i = j;
		}
		let bin = "";
		for (const b of bytes) bin += String.fromCharCode(b);
		return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}
	static decode(str) {
		const tape = new InputTape();
		const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
		let p = 0;
		const varint = () => {
			let n = 0;
			let shift = 0;
			for (;;) {
				const b = bin.charCodeAt(p++);
				n |= (b & 127) << shift;
				if (b < 128) return n;
				shift += 7;
			}
		};
		while (p < bin.length) {
			const v = varint();
			const run = varint();
			for (let k = 0; k < run; k++) tape.frames.push(v);
		}
		return tape;
	}
};
//#endregion
//#region src/sim/solver.ts
function actionSet(rich) {
	const out = [];
	const throttles = rich ? [
		1,
		0,
		-1
	] : [1, -1];
	for (const throttle of throttles) for (const steer of [
		0,
		-1,
		1,
		-.35,
		.35
	]) for (const jump of [false, true]) out.push({
		steer,
		throttle,
		jump
	});
	return out;
}
const BASIC = actionSet(false);
const RICH = actionSet(true);
/** Beam search over coarse inputs; proves a road is completable and estimates a par time. */
function solveRoad(road, o = {}) {
	const beam = o.beam ?? 100;
	const K = o.stepsPerDecision ?? 12;
	const maxSeconds = o.maxSeconds ?? 240;
	const sim = o.sim ?? { jumpAssist: false };
	const causes = {};
	const ACTIONS = o.rich ? RICH : BASIC;
	const start = new ShipState();
	start.reset(road);
	let frontier = [{
		s: start,
		parent: null,
		action: 0
	}];
	let furthest = 0;
	const decisions = Math.ceil(maxSeconds * 120 / K);
	for (let d = 0; d < decisions && frontier.length; d++) {
		const next = /* @__PURE__ */ new Map();
		let best = null;
		for (const node of frontier) for (let a = 0; a < ACTIONS.length; a++) {
			const act = ACTIONS[a];
			const s = new ShipState().copyFrom(node.s);
			for (let k = 0; k < K && s.phase === "alive"; k++) stepShip(road, s, act, sim);
			if (s.phase === "dead") {
				const k = `${s.cause}@${Math.floor(s.z / 10) * 10}`;
				causes[k] = (causes[k] ?? 0) + 1;
				continue;
			}
			const child = {
				s,
				parent: node,
				action: a
			};
			if (s.phase === "finished") {
				if (!best || s.time < best.s.time) best = child;
				continue;
			}
			furthest = Math.max(furthest, s.z);
			const key = ((((Math.round(s.z * 3) * 64 + (Math.round(s.x * 5) + 32)) * 128 + (Math.max(-60, Math.min(60, Math.round(s.y * 5))) + 64)) * 64 + Math.round(s.vz * 1.5)) * 2 + (s.grounded ? 1 : 0)) * 2 + (s.prevJump ? 1 : 0);
			const prev = next.get(key);
			if (!prev || score(s) > score(prev.s)) next.set(key, child);
		}
		if (best) return {
			solved: true,
			time: best.s.time,
			furthest: road.length,
			tape: buildTape(best, K, ACTIONS),
			causes
		};
		frontier = selectBeam([...next.values()], beam);
	}
	return {
		solved: false,
		time: Infinity,
		furthest,
		tape: null,
		causes
	};
}
/**
* Most of the beam goes to the furthest states; a reserved share keeps the best grounded
* ones so long airborne arcs that are already doomed cannot crowd out every survivor.
*/
function selectBeam(nodes, beam) {
	if (nodes.length <= beam) return nodes;
	nodes.sort((a, b) => score(b.s) - score(a.s));
	const main = Math.floor(beam * .7);
	const out = nodes.slice(0, main);
	for (let i = main; i < nodes.length && out.length < beam; i++) if (nodes[i].s.grounded) out.push(nodes[i]);
	return out;
}
function score(s) {
	return s.z + s.oxygen * .1 + s.fuel * .004 + s.vz * .05;
}
function buildTape(end, K, ACTIONS) {
	const actions = [];
	for (let n = end; n && n.parent; n = n.parent) actions.push(n.action);
	actions.reverse();
	const tape = new InputTape();
	for (const a of actions) for (let k = 0; k < K; k++) tape.push(ACTIONS[a]);
	return tape;
}
//#endregion
//#region ../../open-tas-build-neon-roads/entry.ts
const PARS = {
	w1r1: 20.38,
	w1r3: 19.91,
	w2r1: 17.67,
	w2r2: 20.67,
	w2r3: 14.91,
	w3r3: 19.52,
	w4r1: 17.76,
	w5r1: 16.1,
	w6r1: 14.95,
	w6r2: 14.76,
	w6r3: 13.52,
	w7r1: 19.52,
	w7r2: 14.13,
	w8r2: 16.09,
	w8r3: 13.05,
	w9r1: 15.72,
	w9r3: 13.45,
	w10r1: 13.71,
	w10r2: 13.07,
	w1r2: 22.19,
	w3r1: 20.52,
	w3r2: 23.42,
	w4r2: 12.72,
	w4r3: 14.76,
	w5r2: 15,
	w5r3: 15.82,
	w8r1: 19.24,
	w10r3: 16.61,
	w7r3: 25.05,
	w9r2: 33.33
};
//#endregion
export { ACCEL, BRAKE, Block, CRASH_V, DT, Ev, G_STANDARD, InputTape, JUMP_V, KILL_Y, LANES, LANE_W, NO_INPUT, PARS, ROW_D, SIM_HZ, STRAFE_V, ShipState, Tile, V_BOOST, V_MAX, WORLDS, cellBlock, cellBlockTile, cellEmpty, cellFloor, cellFloorTile, cellTunnel, getRoad, gravityAccel, packFrame, probe, quantize, roadId, rowOf, solveRoad, stepShip, supportBelow, unpackFrame };

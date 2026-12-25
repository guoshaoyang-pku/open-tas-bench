// src/game/random.ts
/**
* Seeded generator (mulberry32) with one unsigned 32-bit state.
* When `state` is given, `seed` is ignored.
*/
function createRandom(seed, state) {
	let s = (state ?? seed) >>> 0;
	return {
		next() {
			s = s + 1831565813 >>> 0;
			let t = Math.imul(s ^ s >>> 15, s | 1);
			t ^= t + Math.imul(t ^ t >>> 7, t | 61);
			return ((t ^ t >>> 14) >>> 0) / 4294967296;
		},
		get state() {
			return s;
		}
	};
}
/** Own property `seed` of a plain object when an integer in 0..4294967295, otherwise 0. */
function seedOf(doc) {
	if (typeof doc !== "object" || doc === null) return 0;
	if (!Object.prototype.hasOwnProperty.call(doc, "seed")) return 0;
	const seed = doc.seed;
	return typeof seed === "number" && Number.isInteger(seed) && seed >= 0 && seed <= 4294967295 ? seed : 0;
}
// src/engine/ast.ts
/** True when the AST contains a name node SELF or a call to TOWARD, anywhere (including untaken IF branches). */
function isRuleAst(root) {
	try {
		return containsRuleNode(root);
	} catch {
		return false;
	}
}
function containsRuleNode(root) {
	const stack = [root];
	while (stack.length > 0) {
		const node = stack.pop();
		switch (node.kind) {
			case "name":
				if (node.name === "SELF") return true;
				break;
			case "call":
				if (node.name === "TOWARD") return true;
				stack.push(...node.args);
				break;
			case "negate":
				stack.push(node.operand);
				break;
			case "binary": stack.push(node.left, node.right);
		}
	}
	return false;
}
// src/engine/tokenizer.ts
function makeParseError(column, message) {
	return {
		column,
		message,
		text: `Col ${column}: ${message}.`
	};
}
/** A character or token for use in a message: control and non-printing characters become U+XXXX. */
function describeChar(ch) {
	const cp = ch.codePointAt(0) ?? 0;
	return cp < 32 || cp >= 127 && cp <= 159 || cp >= 55296 && cp <= 57343 || /\s/u.test(ch) ? `U+${cp.toString(16).toUpperCase().padStart(4, "0")}` : ch;
}
const OPERATORS_2 = [
	"<=",
	">=",
	"<>"
];
const OPERATORS_1 = "+-*/&=<>";
function isDigit(ch) {
	return ch !== void 0 && ch >= "0" && ch <= "9";
}
function isWordStart(ch) {
	return ch !== void 0 && (ch >= "A" && ch <= "Z" || ch >= "a" && ch <= "z" || ch === "_");
}
function isWordPart(ch) {
	return isWordStart(ch) || isDigit(ch);
}
/**
* Internal form used by the parser: the tokens before the first lexical error, plus that error.
* When there is no error the token list ends with an `eof` token at column length + 1.
* When there is an error the list has no `eof` token.
*/
function scan(rawText) {
	const tokens = [];
	const n = rawText.length;
	let i = 0;
	const fail = (index, message) => ({
		tokens,
		error: makeParseError(index + 1, message)
	});
	while (i < n) {
		const ch = rawText.charAt(i);
		const column = i + 1;
		if (ch === " ") {
			i++;
			continue;
		}
		if (isDigit(ch)) {
			let j = i;
			while (isDigit(rawText.charAt(j))) j++;
			if (rawText.charAt(j) === ".") {
				if (!isDigit(rawText.charAt(j + 1))) return fail(j, "number needs a digit after '.'");
				j++;
				while (isDigit(rawText.charAt(j))) j++;
				if (rawText.charAt(j) === ".") return fail(j, "number has a second '.'");
			}
			const text = rawText.slice(i, j);
			const value = Number(text);
			if (!Number.isFinite(value)) return fail(i, "number is too large");
			tokens.push({
				kind: "number",
				column,
				text,
				number: value
			});
			i = j;
			continue;
		}
		if (isWordStart(ch)) {
			let j = i + 1;
			while (isWordPart(rawText.charAt(j))) j++;
			const text = rawText.slice(i, j).toUpperCase();
			let kind = "ident";
			if (text === "TRUE" || text === "FALSE") kind = "boolean";
			else if (/^[A-Z][0-9]+$/.test(text)) kind = "address";
			tokens.push({
				kind,
				column,
				text
			});
			i = j;
			continue;
		}
		if (ch === "\"") {
			let j = i + 1;
			let decoded = "";
			let closed = false;
			while (j < n) {
				const c = rawText.charAt(j);
				if (c === "\"") {
					if (rawText.charAt(j + 1) === "\"") {
						decoded += "\"";
						j += 2;
						continue;
					}
					closed = true;
					j++;
					break;
				}
				decoded += c;
				j++;
			}
			if (!closed) return fail(i, "string is missing its closing quote");
			tokens.push({
				kind: "string",
				column,
				text: rawText.slice(i, j),
				string: decoded
			});
			i = j;
			continue;
		}
		if (ch === "$") return fail(i, "absolute references are not supported");
		const two = rawText.slice(i, i + 2);
		if (OPERATORS_2.includes(two)) {
			tokens.push({
				kind: "op",
				column,
				text: two
			});
			i += 2;
			continue;
		}
		if (OPERATORS_1.includes(ch)) {
			tokens.push({
				kind: "op",
				column,
				text: ch
			});
			i++;
			continue;
		}
		if (ch === "(") {
			tokens.push({
				kind: "lparen",
				column,
				text: ch
			});
			i++;
			continue;
		}
		if (ch === ")") {
			tokens.push({
				kind: "rparen",
				column,
				text: ch
			});
			i++;
			continue;
		}
		if (ch === ",") {
			tokens.push({
				kind: "comma",
				column,
				text: ch
			});
			i++;
			continue;
		}
		if (ch === ":") {
			tokens.push({
				kind: "colon",
				column,
				text: ch
			});
			i++;
			continue;
		}
		const point = String.fromCodePoint(rawText.codePointAt(i) ?? 0);
		return fail(i, `unexpected character ${describeChar(point)}`);
	}
	tokens.push({
		kind: "eof",
		column: n + 1,
		text: ""
	});
	return {
		tokens,
		error: null
	};
}
// src/engine/parser.ts
/** Internal control flow only: never escapes `parseFormula`. */
var ParseFailure = class {
	error;
	constructor(error) {
		this.error = error;
	}
};
const COMPARISON_OPS = [
	"=",
	"<>",
	"<",
	">",
	"<=",
	">="
];
const CONCAT_OPS = ["&"];
const ADDITIVE_OPS = ["+", "-"];
const TERM_OPS = ["*", "/"];
const MAX_SHOWN = 20;
const MAX_ROW$1 = 1e6;
/** Token text for a message: at most 20 output characters, unprintable ones written as U+XXXX. */
function shown(text) {
	let out = "";
	for (const ch of text) {
		const piece = describeChar(ch);
		if (out.length + piece.length > MAX_SHOWN) break;
		out += piece;
	}
	return out;
}
function toCellNode(token) {
	return {
		kind: "cell",
		col: token.text.charCodeAt(0) - 64,
		row: Math.min(Number(token.text.slice(1)), MAX_ROW$1)
	};
}
var Parser = class {
	tokens;
	pos = 0;
	depth = 0;
	constructor(tokens) {
		this.tokens = tokens;
	}
	peek(offset = 0) {
		const index = Math.min(this.pos + offset, this.tokens.length - 1);
		return this.tokens[index];
	}
	fail(column, message) {
		throw new ParseFailure(makeParseError(column, message));
	}
	enter(token) {
		this.depth++;
		if (this.depth > 200) this.fail(token.column, "formula is nested too deeply");
	}
	leave() {
		this.depth--;
	}
	checkHeight(h, token) {
		if (h > 200) this.fail(token.column, "formula is nested too deeply");
	}
	unexpected(token) {
		if (token.kind === "eof") this.fail(token.column, "unexpected end of formula");
		this.fail(token.column, `unexpected ${shown(token.text)}`);
	}
	parseTop() {
		const first = this.peek();
		if (first.kind !== "op" || first.text !== "=" || first.column !== 1) this.fail(1, "formula must start with '='");
		this.pos++;
		const result = this.parseComparison();
		const rest = this.peek();
		if (rest.kind !== "eof") this.fail(rest.column, `unexpected ${shown(rest.text)} after the formula`);
		return result.node;
	}
	parseLevel(ops, next) {
		let left = next();
		for (;;) {
			const token = this.peek();
			if (token.kind !== "op" || !ops.includes(token.text)) return left;
			this.pos++;
			const right = next();
			const h = Math.max(left.h, right.h) + 1;
			this.checkHeight(h, token);
			left = {
				node: {
					kind: "binary",
					op: token.text,
					left: left.node,
					right: right.node
				},
				h
			};
		}
	}
	parseComparison() {
		return this.parseLevel(COMPARISON_OPS, () => this.parseConcat());
	}
	parseConcat() {
		return this.parseLevel(CONCAT_OPS, () => this.parseAdditive());
	}
	parseAdditive() {
		return this.parseLevel(ADDITIVE_OPS, () => this.parseTerm());
	}
	parseTerm() {
		return this.parseLevel(TERM_OPS, () => this.parseUnary());
	}
	parseUnary() {
		const token = this.peek();
		if (token.kind !== "op" || token.text !== "-") return this.parsePrimary();
		this.enter(token);
		try {
			this.pos++;
			const operand = this.parseUnary();
			const h = operand.h + 1;
			this.checkHeight(h, token);
			return {
				node: {
					kind: "negate",
					operand: operand.node
				},
				h
			};
		} finally {
			this.leave();
		}
	}
	parsePrimary() {
		const token = this.peek();
		switch (token.kind) {
			case "number":
				this.pos++;
				return {
					node: {
						kind: "number",
						value: token.number ?? 0
					},
					h: 1
				};
			case "string":
				this.pos++;
				return {
					node: {
						kind: "string",
						value: token.string ?? ""
					},
					h: 1
				};
			case "boolean":
				this.pos++;
				return {
					node: {
						kind: "boolean",
						value: token.text === "TRUE"
					},
					h: 1
				};
			case "address":
				if (this.peek(1).kind === "colon") this.fail(token.column, "range is only allowed as a function argument");
				this.pos++;
				return {
					node: toCellNode(token),
					h: 1
				};
			case "ident":
				if (this.peek(1).kind === "lparen") return this.parseCall(token);
				this.pos++;
				return {
					node: {
						kind: "name",
						name: token.text
					},
					h: 1
				};
			case "lparen":
				this.pos++;
				this.enter(token);
				try {
					const inner = this.parseComparison();
					this.expectClose("expected ')'");
					return inner;
				} finally {
					this.leave();
				}
			case "rparen":
			case "comma": return this.fail(token.column, "expected a value here");
			default: return this.unexpected(token);
		}
	}
	expectClose(message) {
		const token = this.peek();
		if (token.kind === "rparen") {
			this.pos++;
			return;
		}
		if (token.kind === "eof") this.fail(token.column, "unexpected end of formula");
		this.fail(token.column, message);
	}
	parseCall(nameToken) {
		this.pos += 2;
		const args = [];
		let maxH = 0;
		if (this.peek().kind === "rparen") this.pos++;
		else {
			this.enter(nameToken);
			try {
				for (;;) {
					const arg = this.parseArgument();
					args.push(arg.node);
					maxH = Math.max(maxH, arg.h);
					if (this.peek().kind === "comma") {
						this.pos++;
						continue;
					}
					this.expectClose("expected ',' or ')'");
					break;
				}
			} finally {
				this.leave();
			}
		}
		const h = maxH + 1;
		this.checkHeight(h, nameToken);
		return {
			node: {
				kind: "call",
				name: nameToken.text,
				args
			},
			h
		};
	}
	parseArgument() {
		const a = this.peek();
		const colon = this.peek(1);
		const b = this.peek(2);
		const after = this.peek(3);
		if (a.kind === "address" && colon.kind === "colon" && b.kind === "address" && (after.kind === "comma" || after.kind === "rparen")) {
			this.pos += 3;
			return {
				node: {
					kind: "range",
					from: toCellNode(a),
					to: toCellNode(b)
				},
				h: 2
			};
		}
		return this.parseComparison();
	}
};
/** Parse a full Raw_Text. Raw_Text that does not start with '=' fails at Col 1. Never throws. */
function parseFormula(rawText) {
	try {
		const scanned = scan(rawText);
		const lexical = scanned.error;
		const tokens = [...scanned.tokens];
		if (lexical !== null) tokens.push({
			kind: "eof",
			column: lexical.column,
			text: ""
		});
		try {
			const ast = new Parser(tokens).parseTop();
			if (lexical !== null) return {
				ok: false,
				error: lexical
			};
			return {
				ok: true,
				ast
			};
		} catch (failure) {
			if (failure instanceof ParseFailure) {
				if (lexical !== null && lexical.column <= failure.error.column) return {
					ok: false,
					error: lexical
				};
				return {
					ok: false,
					error: failure.error
				};
			}
			throw failure;
		}
	} catch {
		return {
			ok: false,
			error: makeParseError(1, "formula could not be read")
		};
	}
}
// src/engine/values.ts
function numberValue(value) {
	return {
		kind: "number",
		value
	};
}
function stringValue(value) {
	return {
		kind: "string",
		value
	};
}
function booleanValue(value) {
	return {
		kind: "boolean",
		value
	};
}
function errorValue(error, cause, origin) {
	return {
		kind: "error",
		error,
		cause,
		origin
	};
}
function ruleValue(text) {
	return {
		kind: "rule",
		text
	};
}
/** Shortest round-trip decimal text, no exponent, "-0" prints as "0". */
function formatNumber(n) {
	if (n === 0) return "0";
	if (!Number.isFinite(n)) return String(n);
	const negative = n < 0;
	const [mantissa = "", exponentText = "0"] = Math.abs(n).toExponential().split("e");
	const digits = mantissa.replace(".", "");
	const pointPos = Number(exponentText) + 1;
	let text;
	if (pointPos <= 0) text = `0.${"0".repeat(-pointPos)}${digits}`;
	else if (pointPos >= digits.length) text = digits + "0".repeat(pointPos - digits.length);
	else text = `${digits.slice(0, pointPos)}.${digits.slice(pointPos)}`;
	return negative ? `-${text}` : text;
}
/** Display text: number via formatNumber, string as-is, TRUE/FALSE, the ErrorKind, or the Rule_Cell's Raw_Text. */
function formatValue(v) {
	switch (v.kind) {
		case "number": return formatNumber(v.value);
		case "string": return v.value;
		case "boolean": return v.value ? "TRUE" : "FALSE";
		case "error": return v.error;
		case "rule": return v.text;
	}
}
// src/engine/printer.ts
const MAX_ROW = 1e6;
/** Binary operator precedence level: a higher number binds tighter. */
const LEVELS$1 = {
	"=": 1,
	"<>": 1,
	"<": 1,
	">": 1,
	"<=": 1,
	">=": 1,
	"&": 2,
	"+": 3,
	"-": 3,
	"*": 4,
	"/": 4
};
/** Level of a unary minus, above every binary operator. Atoms never need parentheses. */
const NEGATE_LEVEL = 5;
const ATOM_LEVEL = 6;
/** Internal control flow only: never escapes `printFormula`. */
var Refusal = class {
	kind;
	detail;
	constructor(kind, detail) {
		this.kind = kind;
		this.detail = detail;
	}
};
function refuse$1(detail, kind = "invalid-node") {
	throw new Refusal(kind, detail);
}
function printCell(node) {
	const { col, row } = node;
	if (!Number.isInteger(col) || col < 1 || col > 26) refuse$1("cell column is out of range");
	if (!Number.isInteger(row) || row < 0 || row > MAX_ROW) refuse$1("cell row is out of range");
	return `${String.fromCharCode(64 + col)}${row}`;
}
function levelOf(node) {
	switch (node.kind) {
		case "binary": return LEVELS$1[node.op] ?? refuse$1("unknown operator");
		case "negate": return NEGATE_LEVEL;
		default: return ATOM_LEVEL;
	}
}
function present(node) {
	if (node === null || typeof node !== "object") refuse$1("missing child node");
	return node;
}
/** Print `node` at `depth` (the root is 1). Wraps in parentheses when its level is below `minLevel`. */
function print(raw, depth, minLevel, inCallArgument) {
	const node = present(raw);
	if (depth > 200) refuse$1("formula is nested too deeply");
	const text = printBare(node, depth, inCallArgument);
	return levelOf(node) < minLevel ? `(${text})` : text;
}
function printBare(node, depth, inCallArgument) {
	switch (node.kind) {
		case "number":
			if (typeof node.value !== "number") refuse$1("number node has no number");
			if (!Number.isFinite(node.value)) refuse$1("number is not finite", "non-finite-number");
			if (node.value < 0 || Object.is(node.value, -0)) refuse$1("number node is negative");
			return formatNumber(node.value);
		case "string":
			if (typeof node.value !== "string") refuse$1("string node has no text");
			return `"${node.value.replace(/"/g, "\"\"")}"`;
		case "boolean":
			if (typeof node.value !== "boolean") refuse$1("boolean node has no value");
			return node.value ? "TRUE" : "FALSE";
		case "cell": return printCell(node);
		case "range": {
			if (!inCallArgument) refuse$1("range is only allowed as a function argument");
			if (depth + 1 > 200) refuse$1("formula is nested too deeply");
			const from = present(node.from);
			const to = present(node.to);
			if (from.kind !== "cell" || to.kind !== "cell") refuse$1("range ends must be cells");
			return `${printCell(from)}:${printCell(to)}`;
		}
		case "name":
			if (typeof node.name !== "string" || node.name === "") refuse$1("name node has no name");
			return node.name.toUpperCase();
		case "negate": return `-${print(node.operand, depth + 1, NEGATE_LEVEL, false)}`;
		case "binary": {
			const level = LEVELS$1[node.op];
			if (level === void 0) refuse$1("unknown operator");
			const left = print(node.left, depth + 1, level, false);
			const right = print(node.right, depth + 1, level + 1, false);
			return `${left} ${node.op} ${right}`;
		}
		case "call": {
			if (typeof node.name !== "string" || node.name === "") refuse$1("call node has no name");
			if (!Array.isArray(node.args)) refuse$1("call node has no arguments");
			const args = node.args.map((arg) => print(arg, depth + 1, 0, true));
			return `${node.name.toUpperCase()}(${args.join(", ")})`;
		}
		default: return refuse$1("unknown node kind");
	}
}
/** Print an AST as canonical formula text. Never throws; refuses without partial text. */
function printFormula(ast) {
	try {
		return {
			ok: true,
			text: `=${print(ast, 1, 0, false)}`
		};
	} catch (failure) {
		if (failure instanceof Refusal) return {
			ok: false,
			error: {
				kind: failure.kind,
				detail: failure.detail
			}
		};
		return {
			ok: false,
			error: {
				kind: "invalid-node",
				detail: "formula could not be printed"
			}
		};
	}
}
const ADDRESS_PATTERN = /^[A-La-l]([1-9]|1[0-9]|20)$/;
function isInSheet(p) {
	return Number.isInteger(p.col) && Number.isInteger(p.row) && p.col >= 1 && p.col <= 12 && p.row >= 1 && p.row <= 20;
}
/** Strict Address parser for API input. Returns the canonical (upper case) form. */
function parseAddress(text) {
	if (typeof text !== "string" || !ADDRESS_PATTERN.test(text)) return { ok: false };
	const letter = text.charAt(0).toUpperCase();
	const col = letter.charCodeAt(0) - 64;
	const row = Number(text.slice(1));
	return {
		ok: true,
		point: {
			col,
			row
		},
		canonical: `${letter}${row}`
	};
}
/** "B9". A column beyond 26 cannot be formatted and yields an empty string. */
function formatAddress(p) {
	try {
		if (typeof p !== "object" || p === null) return "";
		const { col, row } = p;
		if (!Number.isInteger(col) || col < 1 || col > 26 || !Number.isInteger(row)) return "";
		return `${String.fromCharCode(64 + col)}${row}`;
	} catch {
		return "";
	}
}
/** Reading-order index 0..239: (row - 1) * 12 + (col - 1). Only defined for in-sheet points. */
function readingIndex(p) {
	return (p.row - 1) * 12 + (p.col - 1);
}
// src/engine/names.ts
/** Function names of the frozen subset. A Cell_Name may not equal one of these. */
const FUNCTION_NAMES = [
	"SUM",
	"MIN",
	"MAX",
	"ABS",
	"MOD",
	"IF",
	"AND",
	"OR",
	"NOT",
	"ROW",
	"COL",
	"DIST",
	"TOWARD",
	"RAND"
];
/** Names with a fixed meaning in formulas. A Cell_Name may not equal one of these. */
const RESERVED_NAMES = [
	"HERO",
	"SELF",
	"TRUE",
	"FALSE"
];
const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ADDRESS_LIKE = /^[A-Za-z][0-9]+$/;
/**
* Checks, in order: pattern, reserved, function, address-like. All comparisons are
* case-insensitive. The canonical form is upper case.
*/
function validateCellName(name) {
	if (typeof name !== "string" || !NAME_PATTERN.test(name)) return {
		ok: false,
		failed: "pattern"
	};
	const canonical = name.toUpperCase();
	if (RESERVED_NAMES.includes(canonical)) return {
		ok: false,
		failed: "reserved"
	};
	if (FUNCTION_NAMES.includes(canonical)) return {
		ok: false,
		failed: "function"
	};
	if (ADDRESS_LIKE.test(canonical)) return {
		ok: false,
		failed: "address-like"
	};
	return {
		ok: true,
		canonical
	};
}
// src/engine/sheet.ts
const states = /* @__PURE__ */ new WeakMap();
function createSheet() {
	const cells = [];
	for (let index = 0; index < 240; index++) cells.push({
		index,
		raw: "",
		name: null,
		ast: null,
		isRule: false,
		value: stringValue(""),
		onCycle: false
	});
	const sheet = Object.freeze({});
	states.set(sheet, {
		cells,
		names: /* @__PURE__ */ new Map(),
		dirty: false
	});
	return sheet;
}
/** Internal helper for the recalculator and evaluate-cell. Not part of the public API. */
function getSheetState(sheet) {
	return states.get(sheet);
}
/** Internal helper: writes Values, cycle flags and `dirty = false` in one step. */
function commitRecalculation(sheet, values, cycleFlags) {
	const state = getSheetState(sheet);
	if (state === void 0) return;
	if (values.length !== 240 || cycleFlags.length !== 240) return;
	for (let i = 0; i < 240; i++) {
		const cell = state.cells[i];
		const value = values[i];
		if (cell === void 0 || value === void 0) continue;
		cell.value = value;
		cell.onCycle = cycleFlags[i] === true;
	}
	state.dirty = false;
}
function resolveAddress(state, address) {
	const parsed = parseAddress(address);
	if (!parsed.ok) return void 0;
	const cell = state.cells[readingIndex(parsed.point)];
	return cell === void 0 ? void 0 : {
		canonical: parsed.canonical,
		cell
	};
}
function addressOfIndex$2(index) {
	const col = index % 12 + 1;
	const row = Math.floor(index / 12) + 1;
	return `${String.fromCharCode(64 + col)}${row}`;
}
const INTERNAL_ERROR = { kind: "internal-error" };
/** Never throws. An internal fault is reported as a refused `internal-error` result. */
function setRawText(sheet, address, rawText) {
	try {
		return setRawTextUnguarded(sheet, address, rawText);
	} catch {
		return {
			accepted: false,
			error: INTERNAL_ERROR
		};
	}
}
function setRawTextUnguarded(sheet, address, rawText) {
	const state = getSheetState(sheet);
	const target = state === void 0 ? void 0 : resolveAddress(state, address);
	if (state === void 0 || target === void 0 || typeof rawText !== "string") return {
		accepted: false,
		error: { kind: "invalid-address" }
	};
	const { canonical, cell } = target;
	if (!rawText.startsWith("=")) {
		cell.raw = rawText;
		cell.ast = null;
		cell.isRule = false;
		state.dirty = true;
		return {
			accepted: true,
			address: canonical,
			kind: "literal",
			canonicalText: null
		};
	}
	const parsed = parseFormula(rawText);
	if (!parsed.ok) return {
		accepted: false,
		error: {
			kind: "parse-error",
			parseError: parsed.error
		}
	};
	const printed = printFormula(parsed.ast);
	cell.raw = rawText;
	cell.ast = parsed.ast;
	cell.isRule = isRuleAst(parsed.ast);
	state.dirty = true;
	return {
		accepted: true,
		address: canonical,
		kind: "formula",
		canonicalText: printed.ok ? printed.text : null
	};
}
/** Pass null to clear the name. A refused call changes nothing. Never throws. */
function setCellName(sheet, address, name) {
	try {
		return setCellNameUnguarded(sheet, address, name);
	} catch {
		return {
			accepted: false,
			error: INTERNAL_ERROR
		};
	}
}
function setCellNameUnguarded(sheet, address, name) {
	const state = getSheetState(sheet);
	const target = state === void 0 ? void 0 : resolveAddress(state, address);
	if (state === void 0 || target === void 0) return {
		accepted: false,
		error: { kind: "invalid-address" }
	};
	const { canonical, cell } = target;
	if (name === null) {
		if (cell.name !== null) {
			state.names.delete(cell.name);
			cell.name = null;
			state.dirty = true;
		}
		return {
			accepted: true,
			address: canonical,
			name: null
		};
	}
	const checked = validateCellName(name);
	if (!checked.ok) return {
		accepted: false,
		error: {
			kind: "invalid-name",
			failed: checked.failed
		}
	};
	const holder = state.names.get(checked.canonical);
	if (holder !== void 0 && holder !== cell.index) return {
		accepted: false,
		error: {
			kind: "duplicate-name",
			name: checked.canonical,
			heldBy: addressOfIndex$2(holder)
		}
	};
	if (cell.name !== checked.canonical) {
		if (cell.name !== null) state.names.delete(cell.name);
		cell.name = checked.canonical;
		state.names.set(checked.canonical, cell.index);
		state.dirty = true;
	}
	return {
		accepted: true,
		address: canonical,
		name: checked.canonical
	};
}
function readCell(state, cell) {
	return {
		ok: true,
		address: addressOfIndex$2(cell.index),
		name: cell.name,
		value: cell.value,
		stale: state.dirty
	};
}
/** Never throws. An internal fault is reported as `internal-error`, not as a missing Cell. */
function getValueByAddress(sheet, address) {
	try {
		const state = getSheetState(sheet);
		const target = state === void 0 ? void 0 : resolveAddress(state, address);
		if (state === void 0 || target === void 0) return {
			ok: false,
			error: { kind: "cell-not-found" }
		};
		return readCell(state, target.cell);
	} catch {
		return {
			ok: false,
			error: INTERNAL_ERROR
		};
	}
}
/** Never throws. An internal fault is reported as `internal-error`, not as a missing Cell. */
function getValueByName(sheet, name) {
	try {
		const state = getSheetState(sheet);
		if (state === void 0 || typeof name !== "string") return {
			ok: false,
			error: { kind: "cell-not-found" }
		};
		const index = state.names.get(name.toUpperCase());
		const cell = index === void 0 ? void 0 : state.cells[index];
		if (cell === void 0) return {
			ok: false,
			error: { kind: "cell-not-found" }
		};
		return readCell(state, cell);
	} catch {
		return {
			ok: false,
			error: INTERNAL_ERROR
		};
	}
}
// src/engine/context.ts
/** Read `holder[key]`; a throwing getter or Proxy trap yields `undefined` (an invalid field). */
function safeGet(holder, key) {
	try {
		return holder[key];
	} catch {
		return;
	}
}
function readPoint(value) {
	try {
		if (typeof value !== "object" || value === null) return void 0;
		const col = safeGet(value, "col");
		const row = safeGet(value, "row");
		if (!Number.isSafeInteger(col) || !Number.isSafeInteger(row)) return void 0;
		return {
			col,
			row
		};
	} catch {
		return;
	}
}
/**
* Runtime check for plain-JavaScript callers. `heroAddress` needs safe-integer `col` and `row`,
* `random` must be a function. A malformed `selfAddress` counts as absent; an out-of-sheet one is kept.
* Total: every property read is guarded, so a throwing getter or Proxy trap marks that field invalid.
*/
function validateContext(ctx) {
	try {
		if (typeof ctx !== "object" || ctx === null) return {
			ok: false,
			field: "heroAddress"
		};
		const hero = readPoint(safeGet(ctx, "heroAddress"));
		if (hero === void 0) return {
			ok: false,
			field: "heroAddress"
		};
		const random = safeGet(ctx, "random");
		if (typeof random !== "function") return {
			ok: false,
			field: "random"
		};
		return {
			ok: true,
			hero,
			self: readPoint(safeGet(ctx, "selfAddress")),
			random
		};
	} catch {
		return {
			ok: false,
			field: "heroAddress"
		};
	}
}
/** Cut to at most 200 code points, never splitting a surrogate pair. Keeps the start (the origin). */
function truncateCause(text) {
	const points = Array.from(text);
	if (points.length <= 200) return text;
	return points.slice(0, 200).join("");
}
/**
* Build an error Value. The cause is the origin Address, a space, then the text
* (for example origin `B9` and text `refers to M30, which does not exist`), cut to 200 characters.
* When the origin Cell has a name, the cause starts with `B9 (NAME)` instead. The `origin` field of
* the Value stays the bare Address, because `pickError` reads it.
*/
function makeError$1(kind, origin, text, originName = null) {
	const label = originName === null || originName === "" ? origin : `${origin} (${originName})`;
	return errorValue(kind, truncateCause(text === "" ? label : `${label} ${text}`), origin);
}
function originIndex(e) {
	const parsed = parseAddress(e.origin);
	return parsed.ok ? readingIndex(parsed.point) : Number.POSITIVE_INFINITY;
}
/**
* Choose the winning error from errors listed in source order.
* If any is #CYCLE!, the #CYCLE! with the lowest origin reading index wins (first one on a tie).
* Otherwise the first error in the list wins.
*/
function pickError(errors) {
	let best = errors[0];
	let bestIsCycle = best.error === "#CYCLE!";
	let bestIndex = bestIsCycle ? originIndex(best) : 0;
	for (let i = 1; i < errors.length; i++) {
		const e = errors[i];
		if (e === void 0 || e.error !== "#CYCLE!") continue;
		const idx = originIndex(e);
		if (!bestIsCycle || idx < bestIndex) {
			best = e;
			bestIsCycle = true;
			bestIndex = idx;
		}
	}
	return best;
}
/** The function table, keyed by upper-case name. */
const FUNCTION_TABLE = new Map([
	{
		name: "SUM",
		min: 1,
		max: null,
		modes: ["rangeOrValue"]
	},
	{
		name: "MIN",
		min: 1,
		max: null,
		modes: ["rangeOrValue"]
	},
	{
		name: "MAX",
		min: 1,
		max: null,
		modes: ["rangeOrValue"]
	},
	{
		name: "ABS",
		min: 1,
		max: 1,
		modes: ["number"]
	},
	{
		name: "MOD",
		min: 2,
		max: 2,
		modes: ["number", "number"]
	},
	{
		name: "IF",
		min: 3,
		max: 3,
		modes: [
			"lazy",
			"lazy",
			"lazy"
		]
	},
	{
		name: "AND",
		min: 1,
		max: null,
		modes: ["boolean"]
	},
	{
		name: "OR",
		min: 1,
		max: null,
		modes: ["boolean"]
	},
	{
		name: "NOT",
		min: 1,
		max: 1,
		modes: ["boolean"]
	},
	{
		name: "ROW",
		min: 1,
		max: 1,
		modes: ["ref"]
	},
	{
		name: "COL",
		min: 1,
		max: 1,
		modes: ["ref"]
	},
	{
		name: "DIST",
		min: 2,
		max: 2,
		modes: ["ref", "ref"]
	},
	{
		name: "TOWARD",
		min: 1,
		max: 1,
		modes: ["ref"]
	},
	{
		name: "RAND",
		min: 0,
		max: 0,
		modes: []
	}
].map((spec) => [spec.name, spec]));
/** Looks a function up by name, case-insensitively. */
function lookupFunction(name) {
	return FUNCTION_TABLE.get(name.toUpperCase());
}
/** True when `count` arguments are acceptable for `spec`. */
function arityAccepts(spec, count) {
	return count >= spec.min && (spec.max === null || count <= spec.max);
}
/** The argument mode for the argument at `index` (0-based). */
function argModeAt(spec, index) {
	if (spec.modes.length === 0) return void 0;
	return spec.modes[Math.min(index, spec.modes.length - 1)];
}
/** `SUM` of the numeric members. Nothing gives 0. */
function sumOf(numbers) {
	let total = 0;
	for (const n of numbers) total += n;
	return total;
}
/** `MIN` of the numeric members. `undefined` flags #VALUE! (no numeric members). */
function minOf(numbers) {
	if (numbers.length === 0) return void 0;
	let best = numbers[0];
	for (const n of numbers) if (n < best) best = n;
	return best;
}
/** `MAX` of the numeric members. `undefined` flags #VALUE! (no numeric members). */
function maxOf(numbers) {
	if (numbers.length === 0) return void 0;
	let best = numbers[0];
	for (const n of numbers) if (n > best) best = n;
	return best;
}
function absOf(x) {
	return Math.abs(x);
}
/** `MOD(a, b)`: result has the sign of `b`. A zero divisor (including -0) is flagged #DIV/0!. */
function modOf(a, b) {
	if (b === 0) return {
		ok: false,
		error: "#DIV/0!"
	};
	let r = a % b;
	if (r !== 0 && Math.sign(r) !== Math.sign(b)) r += b;
	if (!Number.isFinite(r) || Math.abs(r) >= Math.abs(b)) r = 0;
	return {
		ok: true,
		value: r === 0 ? 0 : r
	};
}
function andOf(values) {
	return values.every((v) => v);
}
function orOf(values) {
	return values.some((v) => v);
}
function notOf(x) {
	return !x;
}
function rowOf(p) {
	return p.row;
}
function colOf(p) {
	return p.col;
}
/** Manhattan distance between two points. */
function distOf(a, b) {
	return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}
/** `TOWARD`: one step from `self` toward `target` along the larger axis; ties go vertical. */
function towardOf(self, target) {
	const dr = target.row - self.row;
	const dc = target.col - self.col;
	if (dr === 0 && dc === 0) return "-";
	if (Math.abs(dr) >= Math.abs(dc)) return dr < 0 ? "N" : "S";
	return dc < 0 ? "W" : "E";
}
// src/engine/evaluator.ts
function numberFinal(n) {
	return numberValue(n);
}
function stringFinal(s) {
	return stringValue(s);
}
function booleanFinal(b) {
	return booleanValue(b);
}
const EMPTY = { kind: "empty" };
function val(v) {
	return {
		t: "val",
		v
	};
}
function isError(s) {
	return s.kind === "error";
}
/** Text of a cell node as written, for causes. */
function cellText(node) {
	return formatAddress({
		col: node.col,
		row: node.row
	}) || `col ${node.col} row ${node.row}`;
}
/** Points of a normalized range in row-major order. */
function rangePoints(from, to) {
	const out = [];
	for (let row = from.row; row <= to.row; row++) for (let col = from.col; col <= to.col; col++) out.push({
		col,
		row
	});
	return out;
}
var Evaluation = class {
	env;
	originText;
	constructor(env) {
		this.env = env;
		this.originText = formatAddress(env.origin) || "cell";
	}
	originName;
	/** Name of the origin Cell, read once; any failure reads as "no name". */
	nameOfOrigin() {
		if (this.originName === void 0) try {
			this.originName = this.env.cellAt(this.env.origin).name;
		} catch {
			this.originName = null;
		}
		return this.originName;
	}
	err(kind, text) {
		return makeError$1(kind, this.originText, text, this.nameOfOrigin());
	}
	evaluate(node) {
		switch (node.kind) {
			case "number": return val(numberFinal(node.value));
			case "string": return val(stringFinal(node.value));
			case "boolean": return val(booleanFinal(node.value));
			case "cell": return this.evalCell(node);
			case "range": return this.evalRange(node.from, node.to);
			case "name": return this.evalName(node.name);
			case "negate": return this.evalNegate(node.operand);
			case "binary": return this.evalBinary(node.op, node.left, node.right);
			case "call": return this.evaluateCall(node.name, node.args);
		}
	}
	/**
	* The call pipeline. Order of checks:
	* 1. `#CYCLE!` in any evaluated argument, 2. unknown function (`#NAME?`),
	* 3. wrong argument count (`#VALUE!`), 4. leftmost argument error, 5. type errors.
	* `IF` is lazy: only the condition and the taken branch are evaluated.
	*/
	evaluateCall(name, args) {
		const spec = lookupFunction(name);
		if (spec !== void 0 && spec.name === "IF" && args.length === 3) return this.evalIf(args);
		const known = spec !== void 0 && arityAccepts(spec, args.length);
		const operands = args.map((a) => this.evaluate(a));
		const errors = operands.map((op, i) => {
			const mode = known && spec !== void 0 ? argModeAt(spec, i) ?? "scan" : "scan";
			return this.argError(op, mode);
		});
		const [firstCycle, ...otherCycles] = errors.filter((e) => e !== void 0 && e.error === "#CYCLE!");
		if (firstCycle !== void 0) return val(pickError([firstCycle, ...otherCycles]));
		if (spec === void 0) return val(this.err("#NAME?", `calls ${name}, which is not a function`));
		if (!arityAccepts(spec, args.length)) return val(this.err("#VALUE!", `calls ${spec.name} with ${args.length} argument(s), which it does not accept`));
		for (const e of errors) if (e !== void 0) return val(e);
		return this.applyFunction(spec.name, operands);
	}
	evalIf(args) {
		const cond = this.deref(this.evaluate(args[0]));
		if (isError(cond)) return val(cond);
		if (cond.kind !== "boolean" && cond.kind !== "empty") return val(this.err("#VALUE!", "uses a condition in IF that is not TRUE or FALSE"));
		return this.evaluate(cond.kind === "boolean" && cond.value ? args[1] : args[2]);
	}
	/** The error an argument carries (before any type check), or undefined. */
	argError(op, mode) {
		if (mode === "ref") {
			if (op.t === "ref") return void 0;
			if (op.t === "val") return op.v.kind === "error" ? op.v : void 0;
			return this.deref(op);
		}
		if (op.t === "range" && (mode === "rangeOrValue" || mode === "scan")) {
			const found = [];
			for (const point of rangePoints(op.from, op.to)) {
				const s = this.deref({
					t: "ref",
					point
				});
				if (isError(s)) found.push(s);
			}
			const [first, ...rest] = found;
			return first === void 0 ? void 0 : pickError([first, ...rest]);
		}
		const s = this.deref(op);
		return isError(s) ? s : void 0;
	}
	applyFunction(fn, operands) {
		const nums = () => {
			const out = [];
			for (const op of operands) if (op.t === "range") for (const point of rangePoints(op.from, op.to)) {
				const s = this.deref({
					t: "ref",
					point
				});
				if (s.kind === "number") out.push(s.value);
			}
			else {
				const s = this.deref(op);
				if (s.kind === "empty") continue;
				const n = this.toNumber(s);
				if (typeof n !== "number") return n;
				out.push(n);
			}
			return out;
		};
		const num = (i) => {
			const s = this.deref(operands[i]);
			return this.toNumber(s);
		};
		const bools = () => {
			const out = [];
			for (const op of operands) {
				const s = this.deref(op);
				if (s.kind === "empty") {
					out.push(false);
					continue;
				}
				if (s.kind !== "boolean") return this.err("#VALUE!", `uses a value that is not TRUE or FALSE in ${fn}`);
				out.push(s.value);
			}
			return out;
		};
		const point = (i) => {
			const op = operands[i];
			if (op.t === "ref") return op.point;
			return this.err("#VALUE!", `uses a value in ${fn} where a cell reference is needed`);
		};
		switch (fn) {
			case "SUM":
			case "MIN":
			case "MAX": {
				const xs = nums();
				if (!Array.isArray(xs)) return val(xs);
				if (fn === "SUM") return this.numberResult(sumOf(xs));
				const r = fn === "MIN" ? minOf(xs) : maxOf(xs);
				if (r === void 0) return val(this.err("#VALUE!", `calls ${fn} with no numbers`));
				return this.numberResult(r);
			}
			case "ABS": {
				const x = num(0);
				return typeof x === "number" ? this.numberResult(absOf(x)) : val(x);
			}
			case "MOD": {
				const a = num(0);
				if (typeof a !== "number") return val(a);
				const b = num(1);
				if (typeof b !== "number") return val(b);
				const r = modOf(a, b);
				if (!r.ok) return val(this.err(r.error, "divides by zero in MOD"));
				return this.numberResult(r.value);
			}
			case "AND":
			case "OR": {
				const bs = bools();
				if (!Array.isArray(bs)) return val(bs);
				return val(booleanFinal(fn === "AND" ? andOf(bs) : orOf(bs)));
			}
			case "NOT": {
				const bs = bools();
				if (!Array.isArray(bs)) return val(bs);
				return val(booleanFinal(notOf(bs[0])));
			}
			case "ROW":
			case "COL": {
				const p = point(0);
				if ("kind" in p) return val(p);
				return val(numberFinal(fn === "ROW" ? rowOf(p) : colOf(p)));
			}
			case "DIST": {
				const a = point(0);
				if ("kind" in a) return val(a);
				const b = point(1);
				if ("kind" in b) return val(b);
				return val(numberFinal(distOf(a, b)));
			}
			case "TOWARD": {
				const t = point(0);
				if ("kind" in t) return val(t);
				const self = this.env.self;
				if (self === void 0 || !isInSheet(self)) return val(this.err("#REF!", "calls TOWARD, but no monster is being evaluated"));
				return val(stringFinal(towardOf(self, t)));
			}
			case "RAND": {
				let r;
				try {
					r = this.env.random();
				} catch {
					r = void 0;
				}
				if (typeof r !== "number" || !Number.isFinite(r) || r < 0 || r >= 1) return val(this.err("#VALUE!", "RAND() got an invalid number from the random source"));
				return this.numberResult(r);
			}
			default: return val(this.err("#NAME?", `calls ${fn}, which is not a function`));
		}
	}
	evalCell(node) {
		const point = {
			col: node.col,
			row: node.row
		};
		if (!isInSheet(point)) return val(this.err("#REF!", `refers to ${cellText(node)}, which does not exist`));
		return {
			t: "ref",
			point
		};
	}
	evalRange(from, to) {
		const a = {
			col: from.col,
			row: from.row
		};
		const b = {
			col: to.col,
			row: to.row
		};
		if (!isInSheet(a)) return val(this.err("#REF!", `refers to ${cellText(from)}, which does not exist`));
		if (!isInSheet(b)) return val(this.err("#REF!", `refers to ${cellText(to)}, which does not exist`));
		return {
			t: "range",
			from: {
				col: Math.min(a.col, b.col),
				row: Math.min(a.row, b.row)
			},
			to: {
				col: Math.max(a.col, b.col),
				row: Math.max(a.row, b.row)
			}
		};
	}
	evalName(name) {
		if (name === "HERO") {
			if (isInSheet(this.env.hero)) return {
				t: "ref",
				point: this.env.hero
			};
			return val(this.err("#REF!", "uses HERO, which is not on the sheet"));
		}
		if (name === "SELF") {
			const self = this.env.self;
			if (self === void 0) return val(this.err("#REF!", "uses SELF, but no monster is being evaluated"));
			if (!isInSheet(self)) return val(this.err("#REF!", "uses SELF, which is not on the sheet"));
			return {
				t: "ref",
				point: self
			};
		}
		const point = this.env.resolveName(name);
		if (point === void 0 || !isInSheet(point)) return val(this.err("#REF!", `refers to ${name}, which is not a cell name`));
		return {
			t: "ref",
			point
		};
	}
	/** Read an operand as a single scalar. */
	deref(op) {
		switch (op.t) {
			case "val": return op.v;
			case "range": return this.err("#REF!", `uses the range ${formatAddress(op.from)}:${formatAddress(op.to)} where a single value is needed`);
			case "ref": {
				const view = this.env.cellAt(op.point);
				const v = view.value;
				if (v.kind === "rule") {
					const label = formatAddress(op.point);
					const named = view.name === null ? label : `${label} (${view.name})`;
					return this.err("#VALUE!", `refers to ${named}, which is a rule, not a value`);
				}
				if (view.empty) return EMPTY;
				return v;
			}
		}
	}
	evalNegate(operandNode) {
		const s = this.deref(this.evaluate(operandNode));
		if (isError(s)) return val(s);
		const n = this.toNumber(s);
		if (typeof n !== "number") return val(n);
		return this.numberResult(-n);
	}
	toNumber(s) {
		if (isError(s)) return s;
		switch (s.kind) {
			case "empty": return 0;
			case "number": return s.value;
			case "string": return this.err("#VALUE!", "used text where a number is needed");
			case "boolean": return this.err("#VALUE!", "used TRUE or FALSE where a number is needed");
		}
	}
	numberResult(n) {
		if (!Number.isFinite(n)) return val(this.err("#VALUE!", "produced a number that is too large"));
		return val(numberFinal(n === 0 ? 0 : n));
	}
	evalBinary(op, leftNode, rightNode) {
		const left = this.deref(this.evaluate(leftNode));
		const right = this.deref(this.evaluate(rightNode));
		const errors = [];
		if (isError(left)) errors.push(left);
		if (isError(right)) errors.push(right);
		const [first, ...rest] = errors;
		if (first !== void 0) return val(pickError([first, ...rest]));
		switch (op) {
			case "+":
			case "-":
			case "*":
			case "/": return this.arithmetic(op, left, right);
			case "&": return val(stringFinal(this.toText(left) + this.toText(right)));
			case "=":
			case "<>":
			case "<":
			case ">":
			case "<=":
			case ">=": return this.compare(op, left, right);
		}
	}
	arithmetic(op, left, right) {
		const a = this.toNumber(left);
		if (typeof a !== "number") return val(a);
		const b = this.toNumber(right);
		if (typeof b !== "number") return val(b);
		switch (op) {
			case "+": return this.numberResult(a + b);
			case "-": return this.numberResult(a - b);
			case "*": return this.numberResult(a * b);
			case "/":
				if (b === 0) return val(this.err("#DIV/0!", "divides by zero"));
				return this.numberResult(a / b);
		}
	}
	toText(s) {
		switch (s.kind) {
			case "empty": return "";
			case "number": return formatNumber(s.value);
			case "string": return s.value;
			case "boolean": return s.value ? "TRUE" : "FALSE";
			case "error": return "";
		}
	}
	compare(op, left, right) {
		const [a, b] = coerceForCompare(left, right);
		if (a.kind !== b.kind) return val(this.err("#VALUE!", "compares values of different types"));
		let order;
		if (a.kind === "number" && b.kind === "number") order = a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
		else if (a.kind === "string" && b.kind === "string") {
			const x = a.value.toUpperCase();
			const y = b.value.toUpperCase();
			order = x < y ? -1 : x > y ? 1 : 0;
		} else if (a.kind === "boolean" && b.kind === "boolean") order = a.value === b.value ? 0 : a.value ? 1 : -1;
		else return val(this.err("#VALUE!", "compares values that cannot be compared"));
		switch (op) {
			case "=": return val(booleanFinal(order === 0));
			case "<>": return val(booleanFinal(order !== 0));
			case "<": return val(booleanFinal(order < 0));
			case ">": return val(booleanFinal(order > 0));
			case "<=": return val(booleanFinal(order <= 0));
			case ">=": return val(booleanFinal(order >= 0));
		}
	}
};
/** Empty-Cell coercion for comparisons: string -> "", boolean -> FALSE, otherwise 0. */
function coerceForCompare(left, right) {
	const l = left;
	const r = right;
	const fill = (s, other) => {
		if (s.kind !== "empty") return s;
		if (other.kind === "string") return stringValue("");
		if (other.kind === "boolean") return booleanValue(false);
		return numberValue(0);
	};
	return [fill(l, r), fill(r, l)];
}
/** Evaluate one Formula AST to a final Value (never 'rule'). Never throws. */
function evaluateAst(ast, env) {
	try {
		const run = new Evaluation(env);
		const s = run.deref(run.evaluate(ast));
		if (s.kind === "empty") return numberValue(0);
		return s;
	} catch (e) {
		let origin = "cell";
		try {
			origin = formatAddress(env.origin) || origin;
		} catch {}
		const detail = e instanceof Error ? e.message : String(e);
		return makeError$1("#VALUE!", origin, `internal error: ${detail}`);
	}
}
// src/engine/graph.ts
/** Functions whose direct HERO argument needs only the position, not the Value. */
const POSITION_ONLY_FUNCTIONS = [
	"ROW",
	"COL",
	"DIST"
];
function inSheetIndex(node) {
	const point = {
		col: node.col,
		row: node.row
	};
	return isInSheet(point) ? readingIndex(point) : void 0;
}
/**
* Indices of the Cells that a Formula depends on, from its text alone (untaken IF branches count).
* Out-of-sheet references, unknown names and Ranges with an out-of-sheet endpoint add no edge.
* Result is sorted ascending and de-duplicated.
*/
function extractDependencies(ast, resolveName, options) {
	const found = /* @__PURE__ */ new Set();
	const stack = [{
		node: ast,
		positionOnly: false
	}];
	while (stack.length > 0) {
		const { node, positionOnly } = stack.pop();
		switch (node.kind) {
			case "cell": {
				const index = inSheetIndex(node);
				if (index !== void 0) found.add(index);
				break;
			}
			case "range": {
				if (inSheetIndex(node.from) === void 0 || inSheetIndex(node.to) === void 0) break;
				const colLow = Math.min(node.from.col, node.to.col);
				const colHigh = Math.max(node.from.col, node.to.col);
				const rowLow = Math.min(node.from.row, node.to.row);
				const rowHigh = Math.max(node.from.row, node.to.row);
				for (let row = rowLow; row <= rowHigh; row += 1) for (let col = colLow; col <= colHigh; col += 1) found.add(readingIndex({
					col,
					row
				}));
				break;
			}
			case "name":
				if (node.name === "HERO") {
					if (!positionOnly && !options.isRule && options.heroIndex !== void 0) found.add(options.heroIndex);
				} else if (node.name !== "SELF") {
					const index = resolveName(node.name);
					if (index !== void 0) found.add(index);
				}
				break;
			case "negate":
				stack.push({
					node: node.operand,
					positionOnly: false
				});
				break;
			case "binary":
				stack.push({
					node: node.left,
					positionOnly: false
				}, {
					node: node.right,
					positionOnly: false
				});
				break;
			case "call": {
				const spec = lookupFunction(node.name);
				const exempt = POSITION_ONLY_FUNCTIONS.includes(node.name) && spec !== void 0 && arityAccepts(spec, node.args.length);
				for (const arg of node.args) stack.push({
					node: arg,
					positionOnly: exempt
				});
				break;
			}
		}
	}
	return [...found].sort((a, b) => a - b);
}
/** Builds the graph from plain per-Cell input. The result does not depend on the order of `cells`. */
function buildGraph(cells, resolveName, heroIndex) {
	const merged = [];
	for (let i = 0; i < 240; i += 1) merged.push(/* @__PURE__ */ new Set());
	for (const cell of cells) {
		if (!Number.isInteger(cell.index) || cell.index < 0 || cell.index >= 240) continue;
		if (cell.ast === null) continue;
		const deps = extractDependencies(cell.ast, resolveName, {
			heroIndex,
			isRule: cell.isRule
		});
		const target = merged[cell.index];
		for (const dep of deps) target.add(dep);
	}
	return { edges: merged.map((set) => [...set].sort((a, b) => a - b)) };
}
/** Iterative Tarjan. Component ids are arbitrary but deterministic. */
function stronglyConnected(graph) {
	const n = graph.edges.length;
	const order = new Array(n).fill(-1);
	const low = new Array(n).fill(0);
	const onStack = new Array(n).fill(false);
	const componentOf = new Array(n).fill(-1);
	const members = [];
	const tarjanStack = [];
	let counter = 0;
	for (let root = 0; root < n; root += 1) {
		if (order[root] !== -1) continue;
		const work = [{
			v: root,
			next: 0
		}];
		order[root] = low[root] = counter;
		counter += 1;
		tarjanStack.push(root);
		onStack[root] = true;
		while (work.length > 0) {
			const frame = work[work.length - 1];
			const v = frame.v;
			const out = graph.edges[v];
			if (frame.next < out.length) {
				const w = out[frame.next];
				frame.next += 1;
				if (w < 0 || w >= n) continue;
				if (order[w] === -1) {
					order[w] = low[w] = counter;
					counter += 1;
					tarjanStack.push(w);
					onStack[w] = true;
					work.push({
						v: w,
						next: 0
					});
				} else if (onStack[w]) low[v] = Math.min(low[v], order[w]);
			} else {
				work.pop();
				if (work.length > 0) {
					const parent = work[work.length - 1].v;
					low[parent] = Math.min(low[parent], low[v]);
				}
				if (low[v] === order[v]) {
					const id = members.length;
					const group = [];
					let w;
					do {
						w = tarjanStack.pop();
						onStack[w] = false;
						componentOf[w] = id;
						group.push(w);
					} while (w !== v);
					group.sort((a, b) => a - b);
					members.push(group);
				}
			}
		}
	}
	return {
		componentOf,
		members
	};
}
function isCircular(graph, group) {
	if (group.length >= 2) return true;
	const only = group[0];
	return graph.edges[only].includes(only);
}
/**
* The circular strongly connected components from the same Tarjan pass: one ascending list of
* Cell indices per component that is a real circular reference (2+ Cells, or a Cell that
* depends on itself). Lists are ordered by their smallest member.
*/
function circularComponents(graph) {
	const { members } = stronglyConnected(graph);
	return members.filter((group) => isCircular(graph, group)).sort((a, b) => a[0] - b[0]);
}
/**
* Kahn's algorithm over the condensation. A Cell comes after every Cell it depends on.
* Among ready components the one with the smallest member index goes first; members of a
* circular component are emitted together, ascending.
*/
function topologicalOrder(graph) {
	const { componentOf, members } = stronglyConnected(graph);
	const count = members.length;
	const remaining = new Array(count).fill(0);
	const dependents = [];
	for (let c = 0; c < count; c += 1) dependents.push(/* @__PURE__ */ new Set());
	const dependencies = [];
	for (let c = 0; c < count; c += 1) dependencies.push(/* @__PURE__ */ new Set());
	graph.edges.forEach((out, from) => {
		const a = componentOf[from];
		for (const to of out) {
			const b = componentOf[to];
			if (b === void 0 || b < 0 || b === a) continue;
			dependencies[a].add(b);
		}
	});
	for (let a = 0; a < count; a += 1) {
		remaining[a] = dependencies[a].size;
		for (const b of dependencies[a]) dependents[b].add(a);
	}
	const key = (c) => members[c][0];
	const ready = [];
	for (let c = 0; c < count; c += 1) if (remaining[c] === 0) ready.push(c);
	const result = [];
	while (ready.length > 0) {
		let best = 0;
		for (let i = 1; i < ready.length; i += 1) if (key(ready[i]) < key(ready[best])) best = i;
		const [component] = ready.splice(best, 1);
		result.push(...members[component]);
		for (const next of dependents[component]) {
			remaining[next] = remaining[next] - 1;
			if (remaining[next] === 0) ready.push(next);
		}
	}
	return result;
}
// src/engine/recalculator.ts
const NUMERIC_LITERAL = /^[+-]?\d+(\.\d+)?$/;
function addressOfIndex$1(index) {
	return formatAddress({
		col: index % 12 + 1,
		row: Math.floor(index / 12) + 1
	});
}
function pointOfIndex$1(index) {
	return {
		col: index % 12 + 1,
		row: Math.floor(index / 12) + 1
	};
}
function classifyLiteral(raw) {
	if (raw === "") return stringValue("");
	if (NUMERIC_LITERAL.test(raw)) {
		const n = Number(raw);
		if (Number.isFinite(n)) return numberValue(n === 0 ? 0 : n);
	}
	return stringValue(raw);
}
/** Cause text from the Cell's own strongly connected component (members ascending). */
function cycleCause(component, index) {
	const others = component.filter((other) => other !== index);
	if (others.length === 0) return "refers to itself";
	return `is on a circular reference with ${others.map(addressOfIndex$1).join(", ")}`;
}
/** Full from-scratch recalculation. Never throws: an internal fault is a refused `internal-error` result. */
function recalculate(sheet, ctx) {
	try {
		return recalculateUnguarded(sheet, ctx);
	} catch {
		return {
			accepted: false,
			error: { kind: "internal-error" }
		};
	}
}
function recalculateUnguarded(sheet, ctx) {
	const checked = validateContext(ctx);
	if (!checked.ok) return {
		accepted: false,
		error: {
			kind: "invalid-context",
			field: checked.field
		}
	};
	const state = getSheetState(sheet);
	if (state === void 0) return {
		accepted: true,
		cycleCells: []
	};
	const { hero, random } = checked;
	const heroIndex = isInSheet(hero) ? readingIndex(hero) : void 0;
	const resolveIndex = (upper) => state.names.get(upper);
	const graph = buildGraph(state.cells.map((c) => ({
		index: c.index,
		ast: c.ast,
		isRule: c.isRule
	})), resolveIndex, heroIndex);
	const components = circularComponents(graph);
	const componentOfCell = /* @__PURE__ */ new Map();
	for (const component of components) for (const member of component) componentOfCell.set(member, component);
	const cycleList = [...componentOfCell.keys()].sort((a, b) => a - b);
	const cycle = new Set(cycleList);
	const order = topologicalOrder(graph);
	const empty = stringValue("");
	const values = new Array(240).fill(empty);
	const cellAt = (p) => {
		const idx = readingIndex(p);
		const cell = state.cells[idx];
		return {
			empty: cell === void 0 || cell.raw === "",
			name: cell?.name ?? null,
			value: values[idx] ?? empty
		};
	};
	const resolveName = (upper) => {
		const idx = resolveIndex(upper);
		return idx === void 0 ? void 0 : pointOfIndex$1(idx);
	};
	for (const index of order) {
		const cell = state.cells[index];
		if (cell === void 0) continue;
		let value;
		if (cell.raw === "") value = empty;
		else if (cycle.has(index)) value = makeError$1("#CYCLE!", addressOfIndex$1(index), cycleCause(componentOfCell.get(index) ?? [], index), cell.name);
		else if (cell.ast === null) value = classifyLiteral(cell.raw);
		else if (cell.isRule) value = ruleValue(cell.raw);
		else try {
			value = evaluateAst(cell.ast, {
				origin: pointOfIndex$1(index),
				cellAt,
				resolveName,
				hero,
				self: void 0,
				random
			});
		} catch {
			value = makeError$1("#VALUE!", addressOfIndex$1(index), "internal error", cell.name);
		}
		values[index] = value;
	}
	commitRecalculation(sheet, values, values.map((_, i) => cycle.has(i)));
	return {
		accepted: true,
		cycleCells: cycleList.map(addressOfIndex$1)
	};
}
// src/engine/evaluate-cell.ts
function pointOfIndex(index) {
	return {
		col: index % 12 + 1,
		row: Math.floor(index / 12) + 1
	};
}
function addressOfIndex(index) {
	return formatAddress(pointOfIndex(index));
}
function findCell(state, target) {
	if (typeof target !== "object" || target === null) return void 0;
	if ("address" in target) {
		if (typeof target.address !== "string") return void 0;
		const parsed = parseAddress(target.address);
		return parsed.ok ? state.cells[readingIndex(parsed.point)] : void 0;
	}
	if ("name" in target && typeof target.name === "string") {
		const index = state.names.get(target.name.toUpperCase());
		return index === void 0 ? void 0 : state.cells[index];
	}
}
const NOT_FOUND = {
	ok: false,
	error: { kind: "cell-not-found" }
};
const INTERNAL = {
	ok: false,
	error: { kind: "internal-error" }
};
/** Per_Monster_Evaluation. Stores nothing. Never throws. */
function evaluateCell(sheet, target, ctx) {
	try {
		const state = getSheetState(sheet);
		const cell = state === void 0 ? void 0 : findCell(state, target);
		if (state === void 0 || cell === void 0) return NOT_FOUND;
		const stale = state.dirty;
		if (cell.ast === null || !cell.isRule || cell.onCycle) return {
			ok: true,
			value: cell.value,
			source: "stored",
			stale
		};
		const checked = validateContext(ctx);
		if (!checked.ok) return {
			ok: false,
			error: {
				kind: "invalid-context",
				field: checked.field
			}
		};
		const cellAt = (p) => {
			const other = state.cells[readingIndex(p)];
			if (other === void 0) {
				const missing = formatAddress(p);
				return {
					empty: false,
					name: null,
					value: makeError$1("#REF!", addressOfIndex(cell.index), `refers to ${missing}, which has no cell record`)
				};
			}
			return {
				empty: other.raw === "",
				name: other.name,
				value: other.value
			};
		};
		const resolveName = (upper) => {
			const index = state.names.get(upper);
			return index === void 0 ? void 0 : pointOfIndex(index);
		};
		let value;
		try {
			value = evaluateAst(cell.ast, {
				origin: pointOfIndex(cell.index),
				cellAt,
				resolveName,
				hero: checked.hero,
				self: checked.self,
				random: checked.random
			});
		} catch {
			value = makeError$1("#VALUE!", addressOfIndex(cell.index), "internal error", cell.name);
		}
		return {
			ok: true,
			value,
			source: "evaluated",
			stale
		};
	} catch {
		return INTERNAL;
	}
}
/** Addresses of Cells on a circular reference, reading order, no duplicates. */
function listCycleCells(sheet) {
	const state = getSheetState(sheet);
	if (state === void 0) return [];
	const result = [];
	for (const cell of state.cells) if (cell.onCycle) result.push(addressOfIndex(cell.index));
	return result;
}
function describeError(sheet, target) {
	try {
		const state = getSheetState(sheet);
		const cell = state === void 0 ? void 0 : findCell(state, target);
		if (cell === void 0) return NOT_FOUND;
		const v = cell.value;
		if (v.kind !== "error") return {
			ok: true,
			description: null
		};
		return {
			ok: true,
			description: {
				kind: v.error,
				cause: v.cause,
				origin: v.origin
			}
		};
	} catch {
		return INTERNAL;
	}
}
// src/model/serializer.ts
const MAP_ROWS$2 = 12;
const MAP_COLS = 12;
const GLYPHS$1 = "#.X^";
/** Split an Address into 1-based row and column without a pattern. Unknown shapes sort last. */
function positionOf(address) {
	const upper = address.toUpperCase();
	const col = upper.charCodeAt(0) - 64;
	const row = Number(upper.slice(1));
	return {
		col: Number.isFinite(col) ? col : Number.MAX_SAFE_INTEGER,
		row: Number.isFinite(row) ? row : Number.MAX_SAFE_INTEGER
	};
}
/** Maps -0 to 0 so a Level never holds negative zero. */
function noNegativeZero(n) {
	return n === 0 ? 0 : n;
}
function isGlyph(text) {
	return text.length === 1 && GLYPHS$1.includes(text);
}
function mapCharAt(map, pos) {
	const line = map[pos.row - 1];
	const ch = line === void 0 ? void 0 : line[pos.col - 1];
	return ch === void 0 ? "." : ch;
}
function inMapArea(pos) {
	return pos.row >= 1 && pos.row <= MAP_ROWS$2 && pos.col >= 1 && pos.col <= MAP_COLS;
}
/**
* Build the Normalized_Document of a level document. Pure and total for any
* loader-produced input; idempotent. Every object is built key by key in the
* fixed key order.
*/
function normalize(doc) {
	const byAddress = /* @__PURE__ */ new Map();
	for (const spec of doc.cells) byAddress.set(spec.address.toUpperCase(), spec);
	const mapRows = [];
	for (let r = 1; r <= MAP_ROWS$2; r += 1) {
		let line = "";
		for (let c = 1; c <= MAP_COLS; c += 1) {
			const address = String.fromCharCode(64 + c) + String(r);
			const spec = byAddress.get(address);
			const effective = spec === void 0 ? mapCharAt(doc.map, {
				row: r,
				col: c
			}) : spec.raw;
			line += isGlyph(effective) ? effective : ".";
		}
		mapRows.push(line);
	}
	const kept = [];
	for (const [address, spec] of byAddress) {
		const pos = positionOf(address);
		const locked = spec.locked === true;
		const named = spec.name !== void 0;
		const baseline = inMapArea(pos) ? mapCharAt(mapRows, pos) : "";
		if (!locked && !named && spec.raw === baseline) continue;
		const out = {
			address,
			raw: spec.raw
		};
		if (locked) out.locked = true;
		if (spec.name !== void 0) out.name = spec.name.toUpperCase();
		kept.push({
			pos,
			spec: out
		});
	}
	kept.sort((a, b) => a.pos.row - b.pos.row || a.pos.col - b.pos.col);
	const monsters = doc.monsters.map((m) => ({
		id: m.id,
		at: m.at.toUpperCase(),
		move: m.move.toUpperCase(),
		atk: m.atk.toUpperCase()
	}));
	return {
		schemaVersion: 1,
		id: doc.id,
		title: doc.title,
		hint: doc.hint,
		startingHp: noNegativeZero(doc.startingHp),
		ink: noNegativeZero(doc.ink),
		seed: noNegativeZero(doc.seed),
		hero: { at: doc.hero.at.toUpperCase() },
		monsters,
		map: mapRows,
		cells: kept.map((k) => k.spec)
	};
}
const MAX_NODES = 1e5;
function isPlainObject(value) {
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}
/**
* Walks a parsed JSON-like value with an explicit stack. No recursion, no writes.
* The root has depth 1. Rejects non-plain objects, depth over 100 and over 100,000 nodes.
*/
function guardValue(root) {
	const tooLarge = {
		ok: false,
		code: "too-large",
		message: `The document has more than ${MAX_NODES} values.`
	};
	if (typeof root !== "object" || root === null) return { ok: true };
	const stack = [{
		value: root,
		depth: 1
	}];
	let nodes = 1;
	while (stack.length > 0) {
		const item = stack.pop();
		if (item === void 0) break;
		const { value, depth } = item;
		if (depth > 100) return {
			ok: false,
			code: "too-deep",
			message: `The document is nested deeper than 100 levels.`
		};
		let children;
		if (Array.isArray(value)) {
			if (nodes + value.length > 1e5) return tooLarge;
			children = Array.from({ length: value.length }, (_, i) => value[i]);
		} else if (isPlainObject(value)) {
			const record = value;
			const keys = Object.keys(record);
			if (nodes + keys.length > 1e5) return tooLarge;
			children = keys.map((key) => record[key]);
		} else return {
			ok: false,
			code: "not-an-object",
			message: "The document holds a value that is not plain JSON."
		};
		nodes += children.length;
		for (const child of children) if (typeof child === "object" && child !== null) stack.push({
			value: child,
			depth: depth + 1
		});
	}
	return { ok: true };
}
/** Clamps a message to 1..300 characters. */
function clampMessage(message) {
	if (message.length === 0) return "(no message)";
	if (message.length <= 300) return message;
	return message.slice(0, 299) + "…";
}
function makeError(path, code, message) {
	return {
		path,
		code,
		message: clampMessage(message)
	};
}
/** Quotes text for a message: at most 40 code points, escaped, ellipsis on truncation. */
function quote(text) {
	const points = Array.from(text);
	const truncated = points.length > 40;
	const shown = truncated ? points.slice(0, 40).join("") : text;
	return `"${JSON.stringify(shown).slice(1, -1)}${truncated ? "…" : ""}"`;
}
/** Collects up to 50 errors; counts the rest exactly and adds a too-many-errors marker. */
function createErrorCollector() {
	const kept = [];
	let dropped = 0;
	return {
		push(path, code, message) {
			if (kept.length < 50) kept.push(makeError(path, code, message));
			else dropped += 1;
		},
		get count() {
			return kept.length + dropped;
		},
		get dropped() {
			return dropped;
		},
		finish() {
			if (dropped === 0) return kept.slice();
			return [...kept, makeError("", "too-many-errors", `${dropped} more error${dropped === 1 ? "" : "s"} not shown.`)];
		}
	};
}
const ROOT_FIELDS = [
	"schemaVersion",
	"id",
	"title",
	"hint",
	"map",
	"cells",
	"hero",
	"monsters",
	"startingHp",
	"ink",
	"seed"
];
const CELL_FIELDS = [
	"address",
	"raw",
	"locked",
	"name"
];
const MONSTER_FIELDS = [
	"id",
	"at",
	"move",
	"atk"
];
const HERO_FIELDS = ["at"];
const MAX_SEED = 4294967295;
const ID_PATTERN = /^[0-9]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_PATTERN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const GLYPHS = "#.X^";
const COLUMN_LETTERS$2 = "ABCDEFGHIJKL";
/** Names the JSON type of a value for messages. */
function typeName(value) {
	if (value === null) return "null";
	if (Array.isArray(value)) return "array";
	if (typeof value === "number") {
		if (Number.isNaN(value)) return "NaN";
		if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
	}
	return typeof value;
}
function isPlainRecord(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return isPlainObject(value);
}
function has$1(obj, key) {
	return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== void 0;
}
function describeReceived(value) {
	if (typeof value === "string") return quote(value);
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	return typeName(value);
}
function wrongType(errors, path, expected, value) {
	errors.push(path, "wrong-type", `${path} must be ${expected}, but it is ${typeName(value)}.`);
}
/** Reads a required field; reports missing-field when absent. Returns undefined when absent. */
function requireField(errors, obj, key, path) {
	if (has$1(obj, key)) return true;
	errors.push(path, "missing-field", `${path} is required.`);
	return false;
}
function checkUnknown(errors, obj, allowed, prefix) {
	for (const key of Object.keys(obj)) {
		if (allowed.includes(key)) continue;
		const path = prefix === "" ? key : `${prefix}.${key}`;
		errors.push(path, "unknown-field", `Unknown field ${quote(key)}. Allowed fields: ${allowed.join(", ")}.`);
	}
}
function isFiniteNumber(value) {
	return typeof value === "number" && Number.isFinite(value);
}
/** Reads a required number field. Returns the number, or undefined after reporting. */
function readNumber(errors, obj, key) {
	if (!requireField(errors, obj, key, key)) return void 0;
	const value = obj[key];
	if (!isFiniteNumber(value)) {
		wrongType(errors, key, "a number", value);
		return;
	}
	return value;
}
/** Reads a required string field. Returns the string, or undefined after reporting. */
function readString(errors, obj, key) {
	if (!requireField(errors, obj, key, key)) return void 0;
	const value = obj[key];
	if (typeof value !== "string") {
		wrongType(errors, key, "a string", value);
		return;
	}
	return value;
}
function checkMetadata(errors, root) {
	const version = readNumber(errors, root, "schemaVersion");
	if (version !== void 0 && version !== 1) errors.push("schemaVersion", "bad-schema-version", `schemaVersion is ${String(version)}, but only version 1 is supported.`);
	const id = readString(errors, root, "id");
	if (id !== void 0 && (Array.from(id).length > 40 || !ID_PATTERN.test(id))) errors.push("id", "bad-id", `id ${quote(id)} must look like 01-the-corridor (two digits, a hyphen, then lower-case words joined by single hyphens) and be at most 40 characters.`);
	const title = readString(errors, root, "title");
	if (title !== void 0) {
		const length = Array.from(title).length;
		if (length < 1 || length > 60 || title !== title.trim() || CONTROL_PATTERN.test(title)) errors.push("title", "bad-title", "title must be 1 to 60 characters with no leading or trailing space and no control characters.");
	}
	const hint = readString(errors, root, "hint");
	if (hint !== void 0) {
		const length = Array.from(hint).length;
		if (length < 1 || length > 160 || CONTROL_PATTERN.test(hint)) errors.push("hint", "bad-hint", "hint must be a single line of 1 to 160 characters with no control characters.");
	}
	const hp = readNumber(errors, root, "startingHp");
	if (hp !== void 0 && (!Number.isSafeInteger(hp) || hp < 1)) errors.push("startingHp", "bad-hp", `startingHp is ${String(hp)}, but HP must be a positive whole number.`);
	const ink = readNumber(errors, root, "ink");
	if (ink !== void 0 && (!Number.isSafeInteger(ink) || ink < 0)) errors.push("ink", "bad-ink", `ink is ${String(ink)}, but ink must be a whole number of 0 or more.`);
	const seed = readNumber(errors, root, "seed");
	if (seed !== void 0 && (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)) errors.push("seed", "bad-seed", `seed is ${String(seed)}, but seed must be a whole number from 0 to ${MAX_SEED}.`);
}
function checkMap(errors, root) {
	if (!requireField(errors, root, "map", "map")) return;
	const map = root["map"];
	if (!Array.isArray(map)) {
		wrongType(errors, "map", "an array", map);
		return;
	}
	const rows = map;
	if (rows.length !== 12) errors.push("map", "bad-map-size", `map must have 12 rows, but it has ${rows.length}.`);
	for (let i = 0; i < rows.length; i += 1) {
		const path = `map[${i}]`;
		const row = rows[i];
		if (typeof row !== "string") {
			wrongType(errors, path, "a string", row);
			continue;
		}
		const chars = Array.from(row);
		if (chars.length !== 12) {
			errors.push(path, "bad-map-row", `${path} must be 12 characters long, but it is ${chars.length}.`);
			continue;
		}
		for (let c = 0; c < chars.length; c += 1) {
			const ch = chars[c] ?? "";
			if (GLYPHS.includes(ch) && ch.length === 1) continue;
			errors.push(path, "bad-map-glyph", `map row ${i + 1}, column ${COLUMN_LETTERS$2.charAt(c)}: ${quote(ch)} is not one of # . X ^`);
		}
	}
}
function checkStringFields(errors, obj, prefix, required) {
	for (const key of required) {
		const path = `${prefix}.${key}`;
		if (!requireField(errors, obj, key, path)) continue;
		const value = obj[key];
		if (typeof value !== "string") wrongType(errors, path, "a string", value);
	}
}
function checkCellShapes(errors, root) {
	if (!requireField(errors, root, "cells", "cells")) return;
	const cells = root["cells"];
	if (!Array.isArray(cells)) {
		wrongType(errors, "cells", "an array", cells);
		return;
	}
	const list = cells;
	if (list.length > 240) {
		errors.push("cells", "too-many-items", `cells holds ${list.length} entries, but the maximum is 240.`);
		return;
	}
	for (let i = 0; i < list.length; i += 1) {
		const path = `cells[${i}]`;
		const entry = list[i];
		if (!isPlainRecord(entry)) {
			wrongType(errors, path, "an object", entry);
			continue;
		}
		checkStringFields(errors, entry, path, ["address", "raw"]);
		if (has$1(entry, "locked") && typeof entry["locked"] !== "boolean") wrongType(errors, `${path}.locked`, "a boolean", entry["locked"]);
		if (has$1(entry, "name") && typeof entry["name"] !== "string") wrongType(errors, `${path}.name`, "a string", entry["name"]);
		checkUnknown(errors, entry, CELL_FIELDS, path);
	}
}
function checkHeroShape(errors, root) {
	if (!requireField(errors, root, "hero", "hero")) return;
	const hero = root["hero"];
	if (!isPlainRecord(hero)) {
		wrongType(errors, "hero", "an object", hero);
		return;
	}
	checkStringFields(errors, hero, "hero", ["at"]);
	checkUnknown(errors, hero, HERO_FIELDS, "hero");
}
function checkMonsterShapes(errors, root) {
	if (!requireField(errors, root, "monsters", "monsters")) return;
	const monsters = root["monsters"];
	if (!Array.isArray(monsters)) {
		wrongType(errors, "monsters", "an array", monsters);
		return;
	}
	const list = monsters;
	if (list.length > 16) {
		errors.push("monsters", "too-many-items", `monsters holds ${list.length} entries, but the maximum is 16.`);
		return;
	}
	for (let i = 0; i < list.length; i += 1) {
		const path = `monsters[${i}]`;
		const entry = list[i];
		if (!isPlainRecord(entry)) {
			wrongType(errors, path, "an object", entry);
			continue;
		}
		checkStringFields(errors, entry, path, MONSTER_FIELDS);
		checkUnknown(errors, entry, MONSTER_FIELDS, path);
	}
}
/**
* Runs the root, metadata and map checks in the stable order of Requirement 8.1:
* scalar fields, map, cells, hero, monsters, then unknown root fields.
* Reads the document only; never writes to it.
*/
function checkDocument(doc, errors) {
	if (!isPlainRecord(doc)) {
		errors.push("", "not-an-object", `A Level_Document must be an object, but the value is ${describeReceived(doc)}.`);
		return;
	}
	checkMetadata(errors, doc);
	checkMap(errors, doc);
	checkCellShapes(errors, doc);
	checkHeroShape(errors, doc);
	checkMonsterShapes(errors, doc);
	checkUnknown(errors, doc, ROOT_FIELDS, "");
}
const NAME_FAILURES = {
	pattern: "it must start with a letter or underscore and use only letters, digits and underscores",
	reserved: "it is a reserved name",
	function: "it is a function name",
	"address-like": "it looks like a cell address"
};
/**
* Checks Cell_Specs against the sheet layout. Reads the document only.
* Entries that failed their shape check are skipped; they already have an error.
*/
function checkCells(doc, errors) {
	const effective = /* @__PURE__ */ new Map();
	const names = /* @__PURE__ */ new Map();
	const indexByAddress = /* @__PURE__ */ new Map();
	const failedRaw = /* @__PURE__ */ new Set();
	const info = {
		effective,
		names,
		indexByAddress,
		failedRaw
	};
	if (!isPlainRecord(doc)) return info;
	const map = doc["map"];
	if (Array.isArray(map)) {
		const rows = map;
		for (let r = 0; r < Math.min(rows.length, 12); r += 1) {
			const row = rows[r];
			if (typeof row !== "string") continue;
			const chars = Array.from(row);
			if (chars.length !== 12) continue;
			for (let c = 0; c < 12; c += 1) effective.set(`${COLUMN_LETTERS$2.charAt(c)}${r + 1}`, chars[c] ?? "");
		}
	}
	const cells = doc["cells"];
	if (!Array.isArray(cells)) return info;
	const list = cells;
	if (list.length > 240) return info;
	const namedIndexes = [];
	for (let i = 0; i < list.length; i += 1) {
		const entry = list[i];
		if (!isPlainRecord(entry)) continue;
		const path = `cells[${i}]`;
		const rawAddress = entry["address"];
		let address;
		let col = 0;
		let row = 0;
		if (typeof rawAddress === "string") {
			const parsed = parseAddress(rawAddress);
			if (!parsed.ok) errors.push(`${path}.address`, "bad-address", `Address ${quote(rawAddress)} is malformed or outside columns A to L and rows 1 to 20.`);
			else if (parsed.point.row === 13) errors.push(`${path}.address`, "reserved-row", `Address ${parsed.canonical} is in row 13, which is reserved between the map and the rules panel.`);
			else {
				const earlier = indexByAddress.get(parsed.canonical);
				if (earlier !== void 0) errors.push(`${path}.address`, "duplicate-address", `Address ${parsed.canonical} is already used by cells[${earlier}].`);
				else {
					address = parsed.canonical;
					col = parsed.point.col;
					row = parsed.point.row;
					indexByAddress.set(address, i);
				}
			}
		}
		const raw = entry["raw"];
		if (typeof raw === "string") {
			if (Array.from(raw).length > 500) errors.push(`${path}.raw`, "bad-raw", `raw has ${Array.from(raw).length} characters, but the maximum is 500.`);
			else if (raw.startsWith("=")) {
				const parsed = parseFormula(raw);
				if (!parsed.ok) {
					const where = address === void 0 ? "" : ` in ${address}`;
					errors.push(`${path}.raw`, "formula-parse", `${parsed.error.text}${where}`);
				}
			}
			if (address !== void 0) effective.set(address, raw);
		} else if (address !== void 0) failedRaw.add(address);
		const name = entry["name"];
		if (typeof name === "string") {
			const check = validateCellName(name);
			if (!check.ok) errors.push(`${path}.name`, "bad-name", `Name ${quote(name)} is not allowed: ${NAME_FAILURES[check.failed]}.`);
			else {
				const earlier = names.get(check.canonical);
				if (earlier !== void 0) errors.push(`${path}.name`, "duplicate-name", `Name ${check.canonical} is already used by ${earlier}.`);
				else if (address !== void 0) {
					names.set(check.canonical, address);
					namedIndexes.push({
						index: i,
						address,
						col,
						row,
						name: check.canonical
					});
				}
			}
		}
	}
	const namedAddresses = new Set(namedIndexes.map((n) => n.address));
	for (const n of namedIndexes) {
		if (n.row < 14) continue;
		const path = `cells[${n.index}].name`;
		if (info.failedRaw.has(n.address)) continue;
		if (n.col === 1) {
			errors.push(path, "missing-label", `Name ${n.name} is in column A, which has no label cell.`);
			continue;
		}
		const labelAddress = `${COLUMN_LETTERS$2.charAt(n.col - 2)}${n.row}`;
		if (info.failedRaw.has(labelAddress)) continue;
		const label = effective.get(labelAddress) ?? "";
		if (label === "" || label.startsWith("=")) errors.push(path, "missing-label", `Name ${n.name} needs a text label in ${labelAddress}, but that cell is ${label === "" ? "empty" : "a formula"}.`);
		else if (namedAddresses.has(labelAddress)) {
			const labelIndex = indexByAddress.get(labelAddress) ?? n.index;
			errors.push(`cells[${labelIndex}].name`, "label-is-named", `${labelAddress} is the label of ${n.name}, so it cannot be a named rule cell.`);
		}
	}
	return info;
}
const MONSTER_ID_PATTERN = /^M[1-9][0-9]*$/;
/** Returns the canonical address when `value` is a valid Address in rows 1 to 12. */
function mapAddress(value) {
	if (typeof value !== "string") return void 0;
	const parsed = parseAddress(value);
	if (!parsed.ok || parsed.point.row > 12) return void 0;
	return parsed.canonical;
}
/** True when a Cell_Spec carries `name` (case-insensitive) but did not register it as a valid name. */
function nameFailedElsewhere(doc, upper, info) {
	const cells = doc["cells"];
	if (!Array.isArray(cells)) return false;
	for (const entry of cells) {
		if (!isPlainRecord(entry)) continue;
		const name = entry["name"];
		if (typeof name === "string" && name.toUpperCase() === upper && !info.names.has(upper)) return true;
	}
	return false;
}
function checkRule(errors, doc, info, entry, index, idLabel, field) {
	const value = entry[field];
	if (typeof value !== "string") return;
	const path = `monsters[${index}].${field}`;
	const upper = value.toUpperCase();
	const address = info.names.get(upper);
	if (address === void 0) {
		if (nameFailedElsewhere(doc, upper, info)) return;
		errors.push(path, "unknown-rule", `monster ${idLabel}: ${field} rule ${quote(value).slice(1, -1)} is not a named cell`);
		return;
	}
	if (info.failedRaw.has(address)) return;
	const parsed = parseAddress(address);
	const row = parsed.ok ? parsed.point.row : 0;
	const raw = info.effective.get(address) ?? "";
	if (row < 14 || row > 20 || raw === "") errors.push(path, "bad-rule-cell", `monster ${idLabel}: ${field} rule ${upper} names ${address}, but rule cells must be non-empty and in rows 14 to 20.`);
}
/**
* Checks the hero and monster specs against the map and the named cells.
* Reads the document only. Entries that failed their shape check are skipped.
*/
function checkEntities(doc, errors, info) {
	if (!isPlainRecord(doc)) return;
	const occupied = /* @__PURE__ */ new Map();
	const hero = doc["hero"];
	if (isPlainRecord(hero) && typeof hero["at"] === "string") {
		const at = mapAddress(hero["at"]);
		if (at === void 0) errors.push("hero.at", "bad-address", "The hero must start in the map area, rows 1 to 12.");
		else occupied.set(at, "the hero");
	}
	const monsters = doc["monsters"];
	if (!Array.isArray(monsters)) return;
	const list = monsters;
	if (list.length > 16) return;
	const seenIds = /* @__PURE__ */ new Set();
	for (let i = 0; i < list.length; i += 1) {
		const entry = list[i];
		if (!isPlainRecord(entry)) continue;
		const path = `monsters[${i}]`;
		const id = entry["id"];
		let idLabel = `monsters[${i}]`;
		if (typeof id === "string") {
			if (!MONSTER_ID_PATTERN.test(id) || id.length > 8) errors.push(`${path}.id`, "bad-monster-id", `Monster id ${quote(id)} must be M followed by digits without a leading zero, at most 8 characters.`);
			else {
				idLabel = id;
				if (seenIds.has(id)) errors.push(`${path}.id`, "duplicate-monster-id", `Monster id ${id} is already used by an earlier monster.`);
				seenIds.add(id);
			}
		}
		if (typeof entry["at"] === "string") {
			const at = mapAddress(entry["at"]);
			if (at === void 0) errors.push(`${path}.at`, "bad-address", `Monster ${idLabel} must start in the map area, rows 1 to 12.`);
			else {
				const holder = occupied.get(at);
				if (holder !== void 0) errors.push(`${path}.at`, "entity-overlap", `Monster ${idLabel} starts on ${at}, where ${holder} already stands.`);
				else occupied.set(at, `monster ${idLabel}`);
			}
		}
		checkRule(errors, doc, info, entry, i, idLabel, "move");
		checkRule(errors, doc, info, entry, i, idLabel, "atk");
	}
}
/** Reads the reason out of an engine refusal, for an `engine-refused` message. */
function describeRefusal(error) {
	if (typeof error !== "object" || error === null) return "unknown reason";
	const e = error;
	const parts = [typeof e.kind === "string" ? e.kind : "unknown reason"];
	if (typeof e.parseError?.text === "string") parts.push(e.parseError.text);
	if (typeof e.field === "string") parts.push(`field ${e.field}`);
	if (typeof e.failed === "string") parts.push(`check ${e.failed}`);
	if (typeof e.name === "string") parts.push(`name ${e.name}`);
	return parts.join(", ");
}
function refuseBuild(errors, path, step, error) {
	errors.push(path, "engine-refused", `The engine refused ${step}: ${describeRefusal(error)}`);
}
/**
* Builds and recalculates the engine Sheet. Call only when the collector is empty.
* Map characters first, then every Cell_Spec, then the names, then one recalculation with the
* hero start as the hero Address. Any engine refusal becomes `engine-refused` and no Sheet.
*/
function buildSheet(doc, info, random, errors) {
	if (!isPlainRecord(doc)) return refuseBuild(errors, "", "the document", { kind: "not-an-object" });
	const sheet = createSheet();
	const map = Array.isArray(doc["map"]) ? doc["map"] : [];
	for (let r = 0; r < 12; r += 1) {
		const row = map[r];
		const chars = typeof row === "string" ? Array.from(row) : [];
		for (let c = 0; c < 12; c += 1) {
			const address = `${COLUMN_LETTERS$2.charAt(c)}${r + 1}`;
			const result = setRawText(sheet, address, chars[c] ?? ".");
			if (!result.accepted) return refuseBuild(errors, `map[${r}]`, `map cell ${address}`, result.error);
		}
	}
	const cells = Array.isArray(doc["cells"]) ? doc["cells"] : [];
	for (let i = 0; i < cells.length; i += 1) {
		const entry = cells[i];
		if (!isPlainRecord(entry) || typeof entry["address"] !== "string" || typeof entry["raw"] !== "string") continue;
		const parsed = parseAddress(entry["address"]);
		if (!parsed.ok) return refuseBuild(errors, `cells[${i}].address`, "a cell address", { kind: "bad-address" });
		const result = setRawText(sheet, parsed.canonical, entry["raw"]);
		if (!result.accepted) return refuseBuild(errors, `cells[${i}].raw`, `cell ${parsed.canonical}`, result.error);
	}
	for (const [name, address] of info.names) {
		const index = info.indexByAddress.get(address) ?? 0;
		const result = setCellName(sheet, address, name);
		if (!result.accepted) return refuseBuild(errors, `cells[${index}].name`, `name ${name}`, result.error);
	}
	const hero = isPlainRecord(doc["hero"]) ? doc["hero"]["at"] : void 0;
	const heroPoint = typeof hero === "string" ? parseAddress(hero) : void 0;
	if (heroPoint === void 0 || !heroPoint.ok) return refuseBuild(errors, "hero.at", "the hero start", { kind: "bad-address" });
	const recalculated = recalculate(sheet, {
		heroAddress: heroPoint.point,
		random
	});
	if (!recalculated.accepted) return refuseBuild(errors, "", "the first recalculation", recalculated.error);
	return sheet;
}
/** Plain-English description of a Value found at a start Address. */
function describeFound(value) {
	if (value.kind === "string") return value.value === "#" ? "a wall (#)" : quote(value.value);
	return formatValue(value);
}
function valueAt(sheet, address) {
	const read = getValueByAddress(sheet, address);
	return read.ok ? read.value : void 0;
}
/**
* Post-recalculation checks, in the order of Requirement 8.1: the hero, the monsters in list
* order, then the label Value of each named Rules_Panel Cell in `cells` order.
* Call only when no earlier error exists.
*/
function checkPlacement(sheet, doc, info, errors) {
	if (!isPlainRecord(doc)) return;
	const hero = isPlainRecord(doc["hero"]) ? mapAddress(doc["hero"]["at"]) : void 0;
	if (hero !== void 0) {
		const value = valueAt(sheet, hero);
		if (!(value?.kind === "string" && (value.value === "." || value.value === "X" || value.value === "^"))) {
			const found = value === void 0 ? "missing" : describeFound(value);
			const tail = value?.kind === "error" || value?.kind === "string" && value.value === "#" ? "" : ", which is not walkable";
			errors.push("hero.at", "hero-blocked", `hero start ${hero} is ${found}${tail}`);
		}
	}
	const monsters = Array.isArray(doc["monsters"]) ? doc["monsters"] : [];
	for (let i = 0; i < monsters.length; i += 1) {
		const entry = monsters[i];
		if (!isPlainRecord(entry)) continue;
		const at = mapAddress(entry["at"]);
		if (at === void 0) continue;
		const value = valueAt(sheet, at);
		if (value?.kind === "string" && value.value === ".") continue;
		const id = typeof entry["id"] === "string" ? entry["id"] : `monsters[${i}]`;
		const found = value === void 0 ? "missing" : describeFound(value);
		errors.push(`monsters[${i}].at`, "monster-not-on-floor", `monster ${id} at ${at} is ${found}, but monsters start on floor (.)`);
	}
	for (const [name, address] of info.names) {
		const parsed = parseAddress(address);
		if (!parsed.ok || parsed.point.row < 14 || parsed.point.col < 2) continue;
		const labelAddress = `${COLUMN_LETTERS$2.charAt(parsed.point.col - 2)}${parsed.point.row}`;
		const value = valueAt(sheet, labelAddress);
		if (value?.kind === "string" && value.value !== "") continue;
		const index = info.indexByAddress.get(address) ?? 0;
		const found = value === void 0 ? "missing" : value.kind === "string" ? "\"\"" : describeFound(value);
		errors.push(`cells[${index}].name`, "bad-label-value", `The label ${labelAddress} of ${name} holds ${found}, but a label must be a non-empty text`);
	}
}
/** Freezes a plain JSON-like value and everything under it. */
function deepFreeze$1(value) {
	if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const child of Object.values(value)) deepFreeze$1(child);
	}
	return value;
}
/**
* Validates a Level_Document and builds its Level and Sheet. Never throws and never mutates the input.
* Stages: guard, shape, cells, entities; then, only if no error exists, the Sheet build and the
* placement checks; then normalize and freeze.
*/
function loadLevel(doc, random) {
	try {
		const guard = guardValue(doc);
		if (!guard.ok) return {
			ok: false,
			errors: [makeError("", guard.code, guard.message)]
		};
		const errors = createErrorCollector();
		checkDocument(doc, errors);
		const info = checkCells(doc, errors);
		checkEntities(doc, errors, info);
		if (errors.count > 0) return {
			ok: false,
			errors: errors.finish()
		};
		const sheet = buildSheet(doc, info, random, errors);
		if (sheet === void 0) return {
			ok: false,
			errors: errors.finish()
		};
		checkPlacement(sheet, doc, info, errors);
		if (errors.count > 0) return {
			ok: false,
			errors: errors.finish()
		};
		return {
			ok: true,
			level: deepFreeze$1(normalize(doc)),
			sheet
		};
	} catch {
		return {
			ok: false,
			errors: [makeError("", "internal-error", INTERNAL_FAULT$1)]
		};
	}
}
const INTERNAL_FAULT$1 = "The level could not be read because of an internal fault.";
// src/game/types.ts
/** Largest amount one damage log entry can carry. */
const MAX_DAMAGE = 1e9;
// src/game/state.ts
const COLUMN_LETTERS$1 = "ABCDEFGHIJKL";
const MAP_ROWS = 12;
const MAP_COLUMNS = 12;
const registry = /* @__PURE__ */ new WeakMap();
/** The Sheet behind a Run_State made by this module, else undefined. */
function sheetOf(state) {
	return registry.get(state);
}
/**
* Builds a fresh Sheet the way the model loader does: map characters, every Cell_Spec,
* the names, then the Edit_Record in order. Returns undefined when the engine refuses a call.
* The Sheet is not recalculated.
*/
function makeSheet(level, edits) {
	const sheet = createSheet();
	for (let r = 0; r < MAP_ROWS; r += 1) {
		const chars = Array.from(level.map[r] ?? "");
		for (let c = 0; c < MAP_COLUMNS; c += 1) if (!setRawText(sheet, `${COLUMN_LETTERS$1.charAt(c)}${r + 1}`, chars[c] ?? ".").accepted) return void 0;
	}
	for (const spec of level.cells) if (!setRawText(sheet, spec.address, spec.raw).accepted) return void 0;
	for (const spec of level.cells) if (spec.name !== void 0 && !setCellName(sheet, spec.address, spec.name).accepted) return void 0;
	for (const edit of edits) if (!setRawText(sheet, edit.address, edit.raw).accepted) return void 0;
	return sheet;
}
/** Full recalculation with the hero at `heroAddress`; draws from `gen`. Returns false when refused. */
function recalc(sheet, heroAddress, gen) {
	const parsed = parseAddress(heroAddress);
	if (!parsed.ok) return false;
	return recalculate(sheet, {
		heroAddress: parsed.point,
		random: () => gen.next()
	}).accepted;
}
function deepFreeze(value) {
	if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const key of Object.keys(value)) deepFreeze(value[key]);
	}
	return value;
}
/**
* Deep-freezes the new Run_State, its arrays and its snapshot, and registers the Sheet.
* The Level is already deep-frozen by the loader, so freezing stops there.
*/
function makeState(fields, sheet) {
	const state = {
		...fields,
		edits: fields.edits.map((e) => ({
			address: e.address,
			raw: e.raw
		})),
		monsters: fields.monsters.map((m) => ({
			id: m.id,
			at: m.at,
			move: m.move,
			atk: m.atk
		})),
		undoSnapshot: fields.undoSnapshot === null ? null : copySnapshot(fields.undoSnapshot)
	};
	deepFreeze(state);
	registry.set(state, sheet);
	return state;
}
function copySnapshot(s) {
	return {
		edits: s.edits.map((e) => ({
			address: e.address,
			raw: e.raw
		})),
		hero: s.hero,
		monsters: s.monsters.map((m) => ({
			id: m.id,
			at: m.at,
			move: m.move,
			atk: m.atk
		})),
		hp: s.hp,
		ink: s.ink,
		turn: s.turn,
		status: s.status,
		rngState: s.rngState,
		valuesHero: s.valuesHero,
		valuesRngState: s.valuesRngState
	};
}
const indexes = /* @__PURE__ */ new WeakMap();
/** Raw text, lock flag and name per canonical Address: map characters, overridden by Cell_Specs. */
function levelIndex(level) {
	const cached = indexes.get(level);
	if (cached !== void 0) return cached;
	const index = /* @__PURE__ */ new Map();
	for (let r = 0; r < MAP_ROWS; r += 1) {
		const chars = Array.from(level.map[r] ?? "");
		for (let c = 0; c < MAP_COLUMNS; c += 1) index.set(`${COLUMN_LETTERS$1.charAt(c)}${r + 1}`, {
			raw: chars[c] ?? ".",
			locked: false,
			name: void 0
		});
	}
	for (const spec of level.cells) {
		const address = parseAddress(spec.address);
		const key = address.ok ? address.canonical : spec.address;
		index.set(key, {
			raw: spec.raw,
			locked: spec.locked === true,
			name: spec.name
		});
	}
	indexes.set(level, index);
	return index;
}
function effectiveRaw(level, address) {
	return levelIndex(level).get(address)?.raw ?? "";
}
/** The latest edit for the canonical address, else the Level's text. */
function currentRaw(state, address) {
	for (let i = state.edits.length - 1; i >= 0; i -= 1) {
		const edit = state.edits[i];
		if (edit !== void 0 && edit.address === address) return edit.raw;
	}
	return effectiveRaw(state.level, address);
}
function isLocked(level, address) {
	return levelIndex(level).get(address)?.locked ?? false;
}
/** Floors a rule number; 0 when it is not damage, else a whole amount in 1..MAX_DAMAGE. */
function wholeDamage(n) {
	const f = Math.floor(n);
	return f >= 1 ? Math.min(f, MAX_DAMAGE) : 0;
}
/** True for columns A to L and rows 1 to 12. */
function inMap(p) {
	return Number.isInteger(p.col) && Number.isInteger(p.row) && p.col >= 1 && p.col <= MAP_COLUMNS && p.row >= 1 && p.row <= MAP_ROWS;
}
/** Canonical address to point; undefined when it does not parse. */
function point(address) {
	const parsed = parseAddress(address);
	return parsed.ok ? parsed.point : void 0;
}
/** The adjacent map Address in `dir`, or undefined when it falls off the map (or `address` is invalid). */
function neighbour(address, dir) {
	const p = point(address);
	if (p === void 0) return void 0;
	const target = {
		col: p.col + (dir === "E" ? 1 : dir === "W" ? -1 : 0),
		row: p.row + (dir === "S" ? 1 : dir === "N" ? -1 : 0)
	};
	return inMap(target) ? formatAddress(target) : void 0;
}
/** Indices of `addresses` sorted by row, then column. */
function readingOrder(addresses) {
	const keyed = addresses.map((a, i) => {
		const p = point(a);
		return {
			i,
			row: p?.row ?? Infinity,
			col: p?.col ?? Infinity
		};
	});
	keyed.sort((x, y) => x.row - y.row || x.col - y.col || x.i - y.i);
	return keyed.map((k) => k.i);
}
// src/game/run.ts
const INTERNAL_FAULT = "The run could not be started because of an internal fault.";
/**
* Loads a Level_Document and builds the first Run_State. Never throws.
* Load_Errors from the model are passed through unchanged.
*/
function startRun(doc) {
	try {
		const seed = seedOf(doc);
		const gen = createRandom(seed);
		const loaded = loadLevel(doc, () => gen.next());
		if (!loaded.ok) return {
			ok: false,
			errors: loaded.errors
		};
		const level = loaded.level;
		const afterLoad = gen.state;
		const sheet = makeSheet(level, []);
		if (sheet === void 0 || !recalc(sheet, level.hero.at, createRandom(0, seed))) throw new Error("sheet");
		return {
			ok: true,
			state: makeState({
				level,
				edits: [],
				hero: level.hero.at,
				monsters: level.monsters,
				hp: level.startingHp,
				ink: level.ink,
				turn: 0,
				status: "playing",
				rngState: afterLoad,
				valuesHero: level.hero.at,
				valuesRngState: seed,
				undoSnapshot: null
			}, sheet)
		};
	} catch {
		return {
			ok: false,
			errors: [{
				path: "",
				code: "internal-error",
				message: INTERNAL_FAULT
			}]
		};
	}
}
function canonical(address) {
	if (typeof address !== "string") return void 0;
	const parsed = parseAddress(address);
	return parsed.ok ? parsed.canonical : void 0;
}
/** The Value of a Cell, or undefined for a bad Address or a state this module did not make. */
function cellValue(state, address) {
	try {
		const sheet = sheetOf(state);
		const key = canonical(address);
		if (sheet === void 0 || key === void 0) return void 0;
		const read = getValueByAddress(sheet, key);
		return read.ok ? read.value : void 0;
	} catch {
		return;
	}
}
/** The raw text a Cell holds now (Level text, then the Edit_Record), or undefined. */
function cellRawText(state, address) {
	try {
		const key = canonical(address);
		return key === void 0 ? void 0 : currentRaw(state, key);
	} catch {
		return;
	}
}
function isCellLocked(state, address) {
	try {
		const key = canonical(address);
		return key === void 0 ? void 0 : isLocked(state.level, key);
	} catch {
		return;
	}
}
/** The Cell_Name of a Cell, or undefined when it has none. */
function cellName(state, address) {
	try {
		const key = canonical(address);
		return key === void 0 ? void 0 : levelIndex(state.level).get(key)?.name;
	} catch {
		return;
	}
}
/** Plain-English cause of an error Cell, or undefined when the Value is not an error. */
function describeCellError(state, address) {
	try {
		const sheet = sheetOf(state);
		const key = canonical(address);
		if (sheet === void 0 || key === void 0) return void 0;
		const result = describeError(sheet, { address: key });
		return result.ok && result.description !== null ? result.description.cause : void 0;
	} catch {
		return;
	}
}
function isPlaying(state) {
	try {
		return sheetOf(state) !== void 0 && state.status === "playing";
	} catch {
		return false;
	}
}
/** True while the run is playing and the last Turn_Action can be undone. */
function canUndo(state) {
	try {
		return isPlaying(state) && state.undoSnapshot !== null;
	} catch {
		return false;
	}
}
// src/game/monsters.ts
const DIRECTIONS$1 = [
	"N",
	"S",
	"E",
	"W"
];
function isDirection(text) {
	return DIRECTIONS$1.includes(text);
}
/** True when the Sheet holds the exact string "." at `address`. */
function isFloor(sheet, address) {
	const read = getValueByAddress(sheet, address);
	return read.ok && read.value.kind === "string" && read.value.value === ".";
}
/**
* Step 4 of the turn: every monster, in Reading_Order fixed up front, evaluates `move`
* then `atk`. Later monsters see the live positions of earlier ones. Never throws.
*/
function stepMonsters(sheet, hero, monsters, hp, log, gen) {
	const heroPoint = point(hero);
	const positions = monsters.map((m) => m.at);
	const entries = [...log];
	let nextHp = hp;
	if (heroPoint === void 0) return {
		monsters,
		hp,
		log: entries
	};
	const random = () => gen.next();
	for (const i of readingOrder(positions)) {
		const monster = monsters[i];
		const here = positions[i];
		const herePoint = here === void 0 ? void 0 : point(here);
		if (monster === void 0 || here === void 0 || herePoint === void 0) continue;
		const mv = evaluateCell(sheet, { name: monster.move }, {
			heroAddress: heroPoint,
			selfAddress: herePoint,
			random
		});
		if (mv.ok && mv.value.kind === "string" && isDirection(mv.value.value)) {
			const target = neighbour(here, mv.value.value);
			if (target !== void 0 && isFloor(sheet, target) && target !== hero && !positions.some((p, j) => j !== i && p === target)) positions[i] = target;
		}
		const nowAt = positions[i];
		const nowPoint = nowAt === void 0 ? void 0 : point(nowAt);
		if (nowPoint === void 0) continue;
		const atk = evaluateCell(sheet, { name: monster.atk }, {
			heroAddress: heroPoint,
			selfAddress: nowPoint,
			random
		});
		const damage = atk.ok && atk.value.kind === "number" ? wholeDamage(atk.value.value) : 0;
		if (damage >= 1) {
			nextHp -= damage;
			entries.push({
				source: {
					kind: "monster",
					id: monster.id
				},
				amount: damage
			});
		}
	}
	return {
		monsters: monsters.map((m, i) => ({
			id: m.id,
			at: positions[i] ?? m.at,
			move: m.move,
			atk: m.atk
		})),
		hp: nextHp,
		log: entries
	};
}
// src/game/turn.ts
const REFUSAL_MESSAGES = {
	"not-playing": "The run is over. Start the level again to keep playing.",
	blocked: "Cannot move: that Cell is not walkable.",
	occupied: "Cannot move: a monster stands there.",
	locked: "That Cell is locked and cannot be edited.",
	"bad-address": "That is not a cell address. Use a column A to L and a row 1 to 20.",
	"reserved-row": "Row 13 is reserved and cannot be edited.",
	unchanged: "That Cell already holds that text.",
	"no-ink": "No ink left. Undo a change or restart the level.",
	"parse-error": "That formula could not be parsed.",
	"nothing-to-undo": "There is nothing to undo.",
	"invalid-action": "That is not a valid action.",
	"internal-error": "The game hit an internal fault. Nothing was changed."
};
function refuse(reason, message = REFUSAL_MESSAGES[reason]) {
	return Object.freeze({
		ok: false,
		reason,
		message
	});
}
const MAX_EDIT_LENGTH = 500;
const DIRECTIONS = [
	"N",
	"S",
	"E",
	"W"
];
function has(o, key) {
	return Object.prototype.hasOwnProperty.call(o, key);
}
/**
* Copies a well-formed Action; undefined for anything else. May throw if a getter throws;
* the caller's try/catch turns that into internal-error.
*/
function parseAction(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	const o = value;
	if (!has(o, "kind")) return void 0;
	const kind = o["kind"];
	if (kind === "wait") return { kind: "wait" };
	if (kind === "undo") return { kind: "undo" };
	if (kind === "move") {
		if (!has(o, "dir")) return void 0;
		const dir = o["dir"];
		if (typeof dir !== "string" || !DIRECTIONS.includes(dir)) return void 0;
		return {
			kind: "move",
			dir
		};
	}
	if (kind === "edit") {
		if (!has(o, "address") || !has(o, "raw")) return void 0;
		const address = o["address"];
		const raw = o["raw"];
		if (typeof address !== "string" || typeof raw !== "string") return void 0;
		return {
			kind: "edit",
			address,
			raw
		};
	}
}
function isWalkable(sheet, address) {
	const read = getValueByAddress(sheet, address);
	return read.ok && read.value.kind === "string" && (read.value.value === "." || read.value.value === "X" || read.value.value === "^");
}
function cellIs(sheet, address, glyph) {
	const read = getValueByAddress(sheet, address);
	return read.ok && read.value.kind === "string" && read.value.value === glyph;
}
/** Applies one Action. Never throws; returns a new frozen Run_State or a Refusal. */
function applyAction(state, action) {
	try {
		const sheet = sheetOf(state);
		if (sheet === void 0) return refuse("internal-error");
		const a = parseAction(action);
		if (a === void 0) return refuse("invalid-action");
		if (state.status !== "playing") return refuse("not-playing");
		switch (a.kind) {
			case "move": {
				const target = neighbour(state.hero, a.dir);
				if (target === void 0 || !isWalkable(sheet, target)) return refuse("blocked");
				if (state.monsters.some((m) => m.at === target)) return refuse("occupied");
				return runTurn(state, {
					hero: target,
					edits: state.edits,
					ink: state.ink
				});
			}
			case "wait": return runTurn(state, {
				hero: state.hero,
				edits: state.edits,
				ink: state.ink
			});
			case "edit": {
				const parsed = parseAddress(a.address);
				if (!parsed.ok) return refuse("bad-address");
				if (parsed.point.row === 13) return refuse("reserved-row");
				const address = parsed.canonical;
				if (isLocked(state.level, address)) return refuse("locked");
				if (a.raw === currentRaw(state, address)) return refuse("unchanged");
				if (state.ink <= 0) return refuse("no-ink");
				if (a.raw.length > MAX_EDIT_LENGTH) return refuse("parse-error", "Text is longer than 500 characters.");
				if (a.raw.startsWith("=")) {
					const result = parseFormula(a.raw);
					if (!result.ok) return refuse("parse-error", result.error.text);
				}
				const entry = {
					address,
					raw: a.raw
				};
				return runTurn(state, {
					hero: state.hero,
					edits: [...state.edits, entry],
					ink: state.ink - 1
				});
			}
			case "undo": return restore(state);
		}
	} catch {
		return refuse("internal-error");
	}
}
function restore(prev) {
	const snap = prev.undoSnapshot;
	if (snap === null) return refuse("nothing-to-undo");
	const sheet = makeSheet(prev.level, snap.edits);
	if (sheet === void 0) return refuse("internal-error");
	if (!recalc(sheet, snap.valuesHero, createRandom(0, snap.valuesRngState))) return refuse("internal-error");
	const state = makeState({
		level: prev.level,
		edits: snap.edits,
		hero: snap.hero,
		monsters: snap.monsters,
		hp: snap.hp,
		ink: snap.ink,
		turn: snap.turn,
		status: snap.status,
		rngState: snap.rngState,
		valuesHero: snap.valuesHero,
		valuesRngState: snap.valuesRngState,
		undoSnapshot: null
	}, sheet);
	return Object.freeze({
		ok: true,
		state,
		damage: Object.freeze([])
	});
}
function snapshotOf(s) {
	return {
		edits: s.edits,
		hero: s.hero,
		monsters: s.monsters,
		hp: s.hp,
		ink: s.ink,
		turn: s.turn,
		status: s.status,
		rngState: s.rngState,
		valuesHero: s.valuesHero,
		valuesRngState: s.valuesRngState
	};
}
function runTurn(prev, next) {
	const gen = createRandom(0, prev.rngState);
	const sheet = makeSheet(prev.level, next.edits);
	if (sheet === void 0) return refuse("internal-error");
	if (!recalc(sheet, next.hero, gen)) return refuse("internal-error");
	const stepped = stepMonsters(sheet, next.hero, prev.monsters, prev.hp, [], gen);
	let hp = stepped.hp;
	const log = [...stepped.log];
	if (cellIs(sheet, next.hero, "^")) {
		const trap = getValueByName(sheet, "TRAP");
		const d = trap.ok && trap.value.kind === "number" ? wholeDamage(trap.value.value) : 0;
		if (d >= 1) {
			hp -= d;
			log.push({
				source: { kind: "trap" },
				amount: d
			});
		}
	}
	if (listCycleCells(sheet).length > 0) {
		hp -= 1;
		log.push({
			source: { kind: "haunt" },
			amount: 1
		});
	}
	const valuesRngState = gen.state;
	if (!recalc(sheet, next.hero, gen)) return refuse("internal-error");
	const status = hp <= 0 ? "lost" : cellIs(sheet, next.hero, "X") ? "won" : "playing";
	const state = makeState({
		level: prev.level,
		edits: next.edits,
		hero: next.hero,
		monsters: stepped.monsters,
		hp,
		ink: next.ink,
		turn: prev.turn + 1,
		status,
		rngState: gen.state,
		valuesHero: next.hero,
		valuesRngState,
		undoSnapshot: snapshotOf(prev)
	}, sheet);
	const damage = Object.freeze(log.map((e) => Object.freeze({
		source: Object.freeze({ ...e.source }),
		amount: e.amount
	})));
	return Object.freeze({
		ok: true,
		state,
		damage
	});
}
// src/levels/index.ts
const LEVELS = [
	{
		schemaVersion: 1,
		id: "01-the-corridor",
		title: "The Corridor",
		hint: "Walk east. The rules panel counts the steps in DIST_TO_EXIT. Someone has to.",
		startingHp: 3,
		ink: 0,
		seed: 1,
		hero: { "at": "B6" },
		monsters: [],
		map: [
			"############",
			"############",
			"############",
			"############",
			"############",
			"#.........X#",
			"############",
			"############",
			"############",
			"############",
			"############",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": "X",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Steps to the exit",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "=DIST(HERO,K6)",
				"locked": true,
				"name": "DIST_TO_EXIT"
			}
		]
	},
	{
		schemaVersion: 1,
		id: "02-the-chaser",
		title: "The Chaser",
		hint: "MOVE_M1 decides who gets chased. It is only text.",
		startingHp: 3,
		ink: 2,
		seed: 2,
		hero: { "at": "B6" },
		monsters: [{
			"id": "M1",
			"at": "H6",
			"move": "MOVE_M1",
			"atk": "ATK_M1"
		}],
		map: [
			"############",
			"############",
			"############",
			"#..........#",
			"#..........#",
			"#.........X#",
			"#..........#",
			"#..........#",
			"############",
			"############",
			"############",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": "X",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Move rule of M1",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "=IF(DIST(HERO,SELF)<4,TOWARD(HERO),\"-\")",
				"name": "MOVE_M1"
			},
			{
				"address": "A15",
				"raw": "Attack rule of M1",
				"locked": true
			},
			{
				"address": "B15",
				"raw": "=IF(DIST(HERO,SELF)<2,2,0)",
				"name": "ATK_M1"
			}
		]
	},
	{
		schemaVersion: 1,
		id: "03-the-locked-crypt",
		title: "The Locked Crypt",
		hint: "The door asks KEY a question. Read what feeds KEY: RUNE_ASH, RUNE_SALT. Not every rune is on the payroll.",
		startingHp: 3,
		ink: 2,
		seed: 3,
		hero: { "at": "B6" },
		monsters: [],
		map: [
			"############",
			"############",
			"############",
			"#.....#....#",
			"#.....#....#",
			"#.........X#",
			"#.....#....#",
			"#.....#....#",
			"############",
			"############",
			"############",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G6",
				"raw": "=IF(KEY=1337,\".\",\"#\")",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": "X",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Rune of ash",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "8",
				"name": "RUNE_ASH"
			},
			{
				"address": "A15",
				"raw": "Rune of salt",
				"locked": true
			},
			{
				"address": "B15",
				"raw": "190",
				"name": "RUNE_SALT"
			},
			{
				"address": "A16",
				"raw": "Rune of dust",
				"locked": true
			},
			{
				"address": "B16",
				"raw": "13",
				"name": "RUNE_DUST"
			},
			{
				"address": "A17",
				"raw": "The key",
				"locked": true
			},
			{
				"address": "B17",
				"raw": "=RUNE_ASH*RUNE_SALT",
				"locked": true,
				"name": "KEY"
			}
		]
	},
	{
		schemaVersion: 1,
		id: "04-the-trap-row",
		title: "The Trap Row",
		hint: "The #DIV/0! cell is a hole. Follow RATIO back to its cause. Traps bite.",
		startingHp: 5,
		ink: 1,
		seed: 4,
		hero: { "at": "B6" },
		monsters: [],
		map: [
			"############",
			"#....^^....#",
			"#....^^....#",
			"#....^^....#",
			"#....^^....#",
			"#.........X#",
			"#....^^....#",
			"#....^^....#",
			"#....^^....#",
			"#....^^....#",
			"#....^^....#",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K2",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K3",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F4",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G4",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F5",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G5",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F6",
				"raw": "=IF(RATIO>=0,\".\",\"#\")",
				"locked": true
			},
			{
				"address": "G6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": "X",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F7",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G7",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F8",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G8",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K9",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K10",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "^",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "^",
				"locked": true
			},
			{
				"address": "H11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K11",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Trap damage",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "3",
				"locked": true,
				"name": "TRAP"
			},
			{
				"address": "A15",
				"raw": "Ratio",
				"locked": true
			},
			{
				"address": "B15",
				"raw": "=LOAD/DIVISOR",
				"locked": true,
				"name": "RATIO"
			},
			{
				"address": "A16",
				"raw": "Load",
				"locked": true
			},
			{
				"address": "B16",
				"raw": "6",
				"name": "LOAD"
			},
			{
				"address": "A17",
				"raw": "Divisor",
				"locked": true
			},
			{
				"address": "B17",
				"raw": "0",
				"name": "DIVISOR"
			}
		]
	},
	{
		schemaVersion: 1,
		id: "05-the-lich",
		title: "The Lich",
		hint: "LICH_HP is just a number. Change it while he is far. HEX_A and HEX_B haunt the sheet.",
		startingHp: 6,
		ink: 2,
		seed: 5,
		hero: { "at": "B6" },
		monsters: [{
			"id": "M1",
			"at": "I6",
			"move": "MOVE_M1",
			"atk": "ATK_M1"
		}],
		map: [
			"############",
			"############",
			"############",
			"#..........#",
			"#..........#",
			"#..........#",
			"#..........#",
			"#..........#",
			"############",
			"############",
			"############",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K4",
				"raw": "=IF(LICH_HP<=0,\"X\",\"#\")",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Lich movement",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "=IF(DIST(HERO,SELF)<4,TOWARD(HERO),\"-\")",
				"locked": true,
				"name": "MOVE_M1"
			},
			{
				"address": "A15",
				"raw": "Lich attack",
				"locked": true
			},
			{
				"address": "B15",
				"raw": "=IF(DIST(HERO,SELF)<=2,LICH_HP,0)",
				"locked": true,
				"name": "ATK_M1"
			},
			{
				"address": "A16",
				"raw": "Lich life",
				"locked": true
			},
			{
				"address": "B16",
				"raw": "=MAX(1,PHYLACTERY)",
				"name": "LICH_HP"
			},
			{
				"address": "A17",
				"raw": "Phylactery",
				"locked": true
			},
			{
				"address": "B17",
				"raw": "4",
				"locked": true,
				"name": "PHYLACTERY"
			},
			{
				"address": "A18",
				"raw": "Hex one",
				"locked": true
			},
			{
				"address": "B18",
				"raw": "=HEX_B+1",
				"name": "HEX_A"
			},
			{
				"address": "A19",
				"raw": "Hex two",
				"locked": true
			},
			{
				"address": "B19",
				"raw": "=HEX_A+1",
				"name": "HEX_B"
			}
		]
	},
	{
		schemaVersion: 1,
		id: "06-the-audit",
		title: "The Audit",
		hint: "ATK_M1 bills every turn. Check the SUM range before changing a charge.",
		startingHp: 6,
		ink: 1,
		seed: 6,
		hero: { "at": "B8" },
		monsters: [{
			"id": "M1",
			"at": "J7",
			"move": "MOVE_M1",
			"atk": "ATK_M1"
		}],
		map: [
			"############",
			"############",
			"############",
			"#........X##",
			"#.........##",
			"#..####...##",
			"#.........##",
			"#.........##",
			"############",
			"############",
			"############",
			"############"
		],
		cells: [
			{
				"address": "A1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L1",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L2",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L3",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I4",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J4",
				"raw": "X",
				"locked": true
			},
			{
				"address": "K4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L4",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J5",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L5",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J6",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L6",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J7",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L7",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "C8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "D8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "E8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "F8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "G8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "H8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "I8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "J8",
				"raw": ".",
				"locked": true
			},
			{
				"address": "K8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L8",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L9",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L10",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L11",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "B12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "C12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "D12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "E12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "F12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "G12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "H12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "I12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "J12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "K12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "L12",
				"raw": "#",
				"locked": true
			},
			{
				"address": "A14",
				"raw": "Audit movement",
				"locked": true
			},
			{
				"address": "B14",
				"raw": "=IF(DIST(HERO,SELF)<4,TOWARD(HERO),\"-\")",
				"locked": true,
				"name": "MOVE_M1"
			},
			{
				"address": "A15",
				"raw": "Audit attack",
				"locked": true
			},
			{
				"address": "B15",
				"raw": "=SUM(B16:B17)",
				"locked": true,
				"name": "ATK_M1"
			},
			{
				"address": "A16",
				"raw": "Base charge",
				"locked": true
			},
			{
				"address": "B16",
				"raw": "1",
				"locked": true,
				"name": "BASE_CHARGE"
			},
			{
				"address": "A17",
				"raw": "Live charge",
				"locked": true
			},
			{
				"address": "B17",
				"raw": "2",
				"name": "LIVE_CHARGE"
			},
			{
				"address": "A18",
				"raw": "Unfiled charge",
				"locked": true
			},
			{
				"address": "B18",
				"raw": "2",
				"name": "UNFILED_CHARGE"
			}
		]
	}
];
// src/play/headless.ts
const COLUMN_LETTERS = "ABCDEFGHIJKL";
/** The 240 addresses in reading order: A1, B1, ... L1, A2, ... L20. */
const ADDRESSES = (() => {
	const out = [];
	for (let row = 1; row <= 20; row += 1) for (const letter of COLUMN_LETTERS) out.push(`${letter}${row}`);
	return out;
})();
/** Thrown for bad input (a missing level, a malformed action list). The script maps it to a non-zero exit. */
var PlayInputError = class extends Error {};
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** The raw Level_Document for an id, or a PlayInputError listing the known ids. */
function levelById(id) {
	const match = LEVELS.find((doc) => isRecord(doc) && doc["id"] === id);
	if (match === void 0) throw new PlayInputError(`Unknown level id "${id}". Known ids: ${LEVELS.map((doc) => isRecord(doc) && typeof doc["id"] === "string" ? doc["id"] : "?").join(", ")}.`);
	return match;
}
/** The level ids in order. */
function levelIds() {
	return LEVELS.map((doc, i) => isRecord(doc) && typeof doc["id"] === "string" ? doc["id"] : `level-${i + 1}`);
}
/** Level data for `--level-info`, without playing. */
function levelInfo(id) {
	const doc = levelById(id);
	return {
		id: doc.id,
		title: doc.title,
		hint: doc.hint,
		startingHp: doc.startingHp,
		ink: doc.ink,
		seed: doc.seed,
		hero: doc.hero,
		monsters: doc.monsters,
		map: doc.map,
		cells: doc.cells
	};
}
function viewOf(state) {
	return {
		hero: state.hero,
		hp: state.hp,
		ink: state.ink,
		turn: state.turn,
		status: state.status,
		monsters: state.monsters.map((m) => ({
			id: m.id,
			at: m.at
		}))
	};
}
/** Every non-empty cell, in reading order. */
function dumpSheet(state) {
	const out = [];
	for (const address of ADDRESSES) {
		const value = cellValue(state, address);
		const raw = cellRawText(state, address) ?? "";
		if (value === void 0) continue;
		const kind = value.kind;
		const text = formatCellValue(value);
		if (raw === "" && kind === "string" && text === "") continue;
		out.push({
			address,
			raw,
			value: text,
			valueKind: kind,
			locked: isCellLocked(state, address) === true,
			name: cellName(state, address) ?? null
		});
	}
	return out;
}
function formatCellValue(value) {
	switch (value.kind) {
		case "number": return String(value["value"]);
		case "string": return String(value["value"]);
		case "boolean": return value["value"] === true ? "TRUE" : "FALSE";
		case "error": return String(value["error"]);
		case "rule": return String(value["text"]);
		default: return "";
	}
}
/**
* Play a level with an action list. Never throws for a refused action: it is reported with its reason.
* Throws PlayInputError only when the level cannot be started (a bad document).
*/
function play(id, actions) {
	const started = startRun(levelById(id));
	if (!started.ok) throw new PlayInputError(`Level "${id}" did not start: ${started.errors.map((e) => `${e.path}: ${e.code}: ${e.message}`).join("; ")}`);
	let state = started.state;
	const start = viewOf(state);
	const steps = [];
	let refusedAt;
	for (const [index, action] of actions.entries()) {
		const result = applyAction(state, action);
		if (result.ok) {
			state = result.state;
			steps.push({
				index,
				action,
				accepted: true,
				damage: result.damage,
				hero: state.hero,
				hp: state.hp,
				ink: state.ink,
				turn: state.turn,
				status: state.status
			});
		} else {
			steps.push({
				index,
				action,
				accepted: false,
				reason: result.reason,
				message: result.message,
				damage: [],
				hero: state.hero,
				hp: state.hp,
				ink: state.ink,
				turn: state.turn,
				status: state.status
			});
			if (refusedAt === void 0) refusedAt = index;
		}
	}
	return {
		levelId: id,
		start,
		steps,
		refusedAt,
		final: viewOf(state),
		sheet: dumpSheet(state)
	};
}
export { LEVELS, applyAction, canUndo, cellName, cellRawText, cellValue, describeCellError, dumpSheet, isCellLocked, isPlaying, levelById, levelIds, levelInfo, play, startRun };

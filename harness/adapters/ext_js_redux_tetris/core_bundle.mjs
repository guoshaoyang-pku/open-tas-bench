//#region src/tetris/types.ts
const ActionType = {
	TICK: "TICK",
	LEFT: "LEFT",
	RIGHT: "RIGHT",
	DOWN: "DOWN",
	ROTATE: "ROTATE",
	PAUSE: "PAUSE",
	RESUME: "RESUME",
	RESTART: "RESTART"
};
//#endregion
//#region src/tetris/constants.ts
const BOARD_WIDTH = 12;
const BOARD_HEIGHT = 20;
const HIGHLIGHT_COLOUR = "white";
//#endregion
//#region node_modules/ramda/es/T.js
/**
* A function that always returns `true`. Any passed in parameters are ignored.
*
* @func
* @memberOf R
* @since v0.9.0
* @category Function
* @sig * -> Boolean
* @param {*}
* @return {Boolean}
* @see R.F
* @example
*
*      R.T(); //=> true
*/
var T = function() {
	return true;
};
//#endregion
//#region node_modules/ramda/es/__.js
/**
* A special placeholder value used to specify "gaps" within curried functions,
* allowing partial application of any combination of arguments, regardless of
* their positions.
*
* If `g` is a curried ternary function and `_` is `R.__`, the following are
* equivalent:
*
*   - `g(1, 2, 3)`
*   - `g(_, 2, 3)(1)`
*   - `g(_, _, 3)(1)(2)`
*   - `g(_, _, 3)(1, 2)`
*   - `g(_, 2, _)(1, 3)`
*   - `g(_, 2)(1)(3)`
*   - `g(_, 2)(1, 3)`
*   - `g(_, 2)(_, 3)(1)`
*
* @name __
* @constant
* @memberOf R
* @since v0.6.0
* @category Function
* @example
*
*      const greet = R.replace('{name}', R.__, 'Hello, {name}!');
*      greet('Alice'); //=> 'Hello, Alice!'
*/
var ___default = { "@@functional/placeholder": true };
//#endregion
//#region node_modules/ramda/es/internal/_isPlaceholder.js
function _isPlaceholder(a) {
	return a != null && typeof a === "object" && a["@@functional/placeholder"] === true;
}
//#endregion
//#region node_modules/ramda/es/internal/_curry1.js
/**
* Optimized internal one-arity curry function.
*
* @private
* @category Function
* @param {Function} fn The function to curry.
* @return {Function} The curried function.
*/
function _curry1(fn) {
	return function f1(a) {
		if (arguments.length === 0 || _isPlaceholder(a)) return f1;
		else return fn.apply(this, arguments);
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_curry2.js
/**
* Optimized internal two-arity curry function.
*
* @private
* @category Function
* @param {Function} fn The function to curry.
* @return {Function} The curried function.
*/
function _curry2(fn) {
	return function f2(a, b) {
		switch (arguments.length) {
			case 0: return f2;
			case 1: return _isPlaceholder(a) ? f2 : _curry1(function(_b) {
				return fn(a, _b);
			});
			default: return _isPlaceholder(a) && _isPlaceholder(b) ? f2 : _isPlaceholder(a) ? _curry1(function(_a) {
				return fn(_a, b);
			}) : _isPlaceholder(b) ? _curry1(function(_b) {
				return fn(a, _b);
			}) : fn(a, b);
		}
	};
}
//#endregion
//#region node_modules/ramda/es/add.js
/**
* Adds two values.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Math
* @sig Number -> Number -> Number
* @param {Number} a
* @param {Number} b
* @return {Number}
* @see R.subtract
* @example
*
*      R.add(2, 3);       //=>  5
*      R.add(7)(10);      //=> 17
*/
var add = /*#__PURE__*/ _curry2(function add(a, b) {
	return Number(a) + Number(b);
});
//#endregion
//#region node_modules/ramda/es/internal/_concat.js
/**
* Private `concat` function to merge two array-like objects.
*
* @private
* @param {Array|Arguments} [set1=[]] An array-like object.
* @param {Array|Arguments} [set2=[]] An array-like object.
* @return {Array} A new, merged array.
* @example
*
*      _concat([4, 5, 6], [1, 2, 3]); //=> [4, 5, 6, 1, 2, 3]
*/
function _concat(set1, set2) {
	set1 = set1 || [];
	set2 = set2 || [];
	var idx;
	var len1 = set1.length;
	var len2 = set2.length;
	var result = [];
	idx = 0;
	while (idx < len1) {
		result[result.length] = set1[idx];
		idx += 1;
	}
	idx = 0;
	while (idx < len2) {
		result[result.length] = set2[idx];
		idx += 1;
	}
	return result;
}
//#endregion
//#region node_modules/ramda/es/internal/_arity.js
function _arity(n, fn) {
	switch (n) {
		case 0: return function() {
			return fn.apply(this, arguments);
		};
		case 1: return function(a0) {
			return fn.apply(this, arguments);
		};
		case 2: return function(a0, a1) {
			return fn.apply(this, arguments);
		};
		case 3: return function(a0, a1, a2) {
			return fn.apply(this, arguments);
		};
		case 4: return function(a0, a1, a2, a3) {
			return fn.apply(this, arguments);
		};
		case 5: return function(a0, a1, a2, a3, a4) {
			return fn.apply(this, arguments);
		};
		case 6: return function(a0, a1, a2, a3, a4, a5) {
			return fn.apply(this, arguments);
		};
		case 7: return function(a0, a1, a2, a3, a4, a5, a6) {
			return fn.apply(this, arguments);
		};
		case 8: return function(a0, a1, a2, a3, a4, a5, a6, a7) {
			return fn.apply(this, arguments);
		};
		case 9: return function(a0, a1, a2, a3, a4, a5, a6, a7, a8) {
			return fn.apply(this, arguments);
		};
		case 10: return function(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9) {
			return fn.apply(this, arguments);
		};
		default: throw new Error("First argument to _arity must be a non-negative integer no greater than ten");
	}
}
//#endregion
//#region node_modules/ramda/es/internal/_curryN.js
/**
* Internal curryN function.
*
* @private
* @category Function
* @param {Number} length The arity of the curried function.
* @param {Array} received An array of arguments received thus far.
* @param {Function} fn The function to curry.
* @return {Function} The curried function.
*/
function _curryN(length, received, fn) {
	return function() {
		var combined = [];
		var argsIdx = 0;
		var left = length;
		var combinedIdx = 0;
		var hasPlaceholder = false;
		while (combinedIdx < received.length || argsIdx < arguments.length) {
			var result;
			if (combinedIdx < received.length && (!_isPlaceholder(received[combinedIdx]) || argsIdx >= arguments.length)) result = received[combinedIdx];
			else {
				result = arguments[argsIdx];
				argsIdx += 1;
			}
			combined[combinedIdx] = result;
			if (!_isPlaceholder(result)) left -= 1;
			else hasPlaceholder = true;
			combinedIdx += 1;
		}
		return !hasPlaceholder && left <= 0 ? fn.apply(this, combined) : _arity(Math.max(0, left), _curryN(length, combined, fn));
	};
}
//#endregion
//#region node_modules/ramda/es/curryN.js
/**
* Returns a curried equivalent of the provided function, with the specified
* arity. The curried function has two unusual capabilities. First, its
* arguments needn't be provided one at a time. If `g` is `R.curryN(3, f)`, the
* following are equivalent:
*
*   - `g(1)(2)(3)`
*   - `g(1)(2, 3)`
*   - `g(1, 2)(3)`
*   - `g(1, 2, 3)`
*
* Secondly, the special placeholder value [`R.__`](#__) may be used to specify
* "gaps", allowing partial application of any combination of arguments,
* regardless of their positions. If `g` is as above and `_` is [`R.__`](#__),
* the following are equivalent:
*
*   - `g(1, 2, 3)`
*   - `g(_, 2, 3)(1)`
*   - `g(_, _, 3)(1)(2)`
*   - `g(_, _, 3)(1, 2)`
*   - `g(_, 2)(1)(3)`
*   - `g(_, 2)(1, 3)`
*   - `g(_, 2)(_, 3)(1)`
*
* @func
* @memberOf R
* @since v0.5.0
* @category Function
* @sig Number -> (* -> a) -> (* -> a)
* @param {Number} length The arity for the returned function.
* @param {Function} fn The function to curry.
* @return {Function} A new, curried function.
* @see R.curry
* @example
*
*      const sumArgs = (...args) => R.sum(args);
*
*      const curriedAddFourNumbers = R.curryN(4, sumArgs);
*      const f = curriedAddFourNumbers(1, 2);
*      const g = f(3);
*      g(4); //=> 10
*/
var curryN = /*#__PURE__*/ _curry2(function curryN(length, fn) {
	if (length === 1) return _curry1(fn);
	return _arity(length, _curryN(length, [], fn));
});
//#endregion
//#region node_modules/ramda/es/internal/_curry3.js
/**
* Optimized internal three-arity curry function.
*
* @private
* @category Function
* @param {Function} fn The function to curry.
* @return {Function} The curried function.
*/
function _curry3(fn) {
	return function f3(a, b, c) {
		switch (arguments.length) {
			case 0: return f3;
			case 1: return _isPlaceholder(a) ? f3 : _curry2(function(_b, _c) {
				return fn(a, _b, _c);
			});
			case 2: return _isPlaceholder(a) && _isPlaceholder(b) ? f3 : _isPlaceholder(a) ? _curry2(function(_a, _c) {
				return fn(_a, b, _c);
			}) : _isPlaceholder(b) ? _curry2(function(_b, _c) {
				return fn(a, _b, _c);
			}) : _curry1(function(_c) {
				return fn(a, b, _c);
			});
			default: return _isPlaceholder(a) && _isPlaceholder(b) && _isPlaceholder(c) ? f3 : _isPlaceholder(a) && _isPlaceholder(b) ? _curry2(function(_a, _b) {
				return fn(_a, _b, c);
			}) : _isPlaceholder(a) && _isPlaceholder(c) ? _curry2(function(_a, _c) {
				return fn(_a, b, _c);
			}) : _isPlaceholder(b) && _isPlaceholder(c) ? _curry2(function(_b, _c) {
				return fn(a, _b, _c);
			}) : _isPlaceholder(a) ? _curry1(function(_a) {
				return fn(_a, b, c);
			}) : _isPlaceholder(b) ? _curry1(function(_b) {
				return fn(a, _b, c);
			}) : _isPlaceholder(c) ? _curry1(function(_c) {
				return fn(a, b, _c);
			}) : fn(a, b, c);
		}
	};
}
//#endregion
//#region node_modules/ramda/es/adjust.js
/**
* Applies a function to the value at the given index of an array, returning a
* new copy of the array with the element at the given index replaced with the
* result of the function application.
*
* When `idx < -list.length || idx >= list.length`, the original list is returned.
*
* @func
* @memberOf R
* @since v0.14.0
* @category List
* @sig Number -> (a -> a) -> [a] -> [a]
* @param {Number} idx The index.
* @param {Function} fn The function to apply.
* @param {Array|Arguments} list An array-like object whose value
*        at the supplied index will be replaced.
* @return {Array} A copy of the supplied array-like object with
*         the element at index `idx` replaced with the value
*         returned by applying `fn` to the existing element.
* @see R.update
* @example
*
*      R.adjust(1, R.toUpper, ['a', 'b', 'c', 'd']);      //=> ['a', 'B', 'c', 'd']
*      R.adjust(-1, R.toUpper, ['a', 'b', 'c', 'd']);     //=> ['a', 'b', 'c', 'D']
*
*      // out-of-range returns original list
*      R.adjust(4, R.toUpper, ['a', 'b', 'c', 'd']);      //=> ['a', 'b', 'c', 'd']
*      R.adjust(-5, R.toUpper, ['a', 'b', 'c', 'd']);     //=> ['a', 'b', 'c', 'd']
* @symb R.adjust(-1, f, [a, b]) = [a, f(b)]
* @symb R.adjust(0, f, [a, b]) = [f(a), b]
*/
var adjust = /*#__PURE__*/ _curry3(function adjust(idx, fn, list) {
	var len = list.length;
	if (idx >= len || idx < -len) return list;
	var _idx = (len + idx) % len;
	var _list = _concat(list);
	_list[_idx] = fn(list[_idx]);
	return _list;
});
//#endregion
//#region node_modules/ramda/es/internal/_isArray.js
/**
* Tests whether or not an object is an array.
*
* @private
* @param {*} val The object to test.
* @return {Boolean} `true` if `val` is an array, `false` otherwise.
* @example
*
*      _isArray([]); //=> true
*      _isArray(null); //=> false
*      _isArray({}); //=> false
*/
var _isArray_default = Array.isArray || function _isArray(val) {
	return val != null && val.length >= 0 && Object.prototype.toString.call(val) === "[object Array]";
};
//#endregion
//#region node_modules/ramda/es/internal/_isTransformer.js
function _isTransformer(obj) {
	return obj != null && typeof obj["@@transducer/step"] === "function";
}
//#endregion
//#region node_modules/ramda/es/internal/_dispatchable.js
/**
* Returns a function that dispatches with different strategies based on the
* object in list position (last argument). If it is an array, executes [fn].
* Otherwise, if it has a function with one of the given method names, it will
* execute that function (functor case). Otherwise, if it is a transformer,
* uses transducer created by [transducerCreator] to return a new transformer
* (transducer case).
* Otherwise, it will default to executing [fn].
*
* @private
* @param {Array} methodNames properties to check for a custom implementation
* @param {Function} transducerCreator transducer factory if object is transformer
* @param {Function} fn default ramda implementation
* @return {Function} A function that dispatches on object in list position
*/
function _dispatchable(methodNames, transducerCreator, fn) {
	return function() {
		if (arguments.length === 0) return fn();
		var obj = arguments[arguments.length - 1];
		if (!_isArray_default(obj)) {
			var idx = 0;
			while (idx < methodNames.length) {
				if (typeof obj[methodNames[idx]] === "function") return obj[methodNames[idx]].apply(obj, Array.prototype.slice.call(arguments, 0, -1));
				idx += 1;
			}
			if (_isTransformer(obj)) return transducerCreator.apply(null, Array.prototype.slice.call(arguments, 0, -1))(obj);
		}
		return fn.apply(this, arguments);
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_xfBase.js
var _xfBase_default = {
	init: function() {
		return this.xf["@@transducer/init"]();
	},
	result: function(result) {
		return this.xf["@@transducer/result"](result);
	}
};
//#endregion
//#region node_modules/ramda/es/internal/_arrayFromIterator.js
function _arrayFromIterator(iter) {
	var list = [];
	var next;
	while (!(next = iter.next()).done) list.push(next.value);
	return list;
}
//#endregion
//#region node_modules/ramda/es/internal/_includesWith.js
function _includesWith(pred, x, list) {
	var idx = 0;
	var len = list.length;
	while (idx < len) {
		if (pred(x, list[idx])) return true;
		idx += 1;
	}
	return false;
}
//#endregion
//#region node_modules/ramda/es/internal/_functionName.js
function _functionName(f) {
	var match = String(f).match(/^function (\w*)/);
	return match == null ? "" : match[1];
}
//#endregion
//#region node_modules/ramda/es/internal/_has.js
function _has(prop, obj) {
	return Object.prototype.hasOwnProperty.call(obj, prop);
}
//#endregion
//#region node_modules/ramda/es/internal/_objectIs.js
function _objectIs(a, b) {
	if (a === b) return a !== 0 || 1 / a === 1 / b;
	else return a !== a && b !== b;
}
var _objectIs_default = typeof Object.is === "function" ? Object.is : _objectIs;
//#endregion
//#region node_modules/ramda/es/internal/_isArguments.js
var toString$1 = Object.prototype.toString;
var _isArguments = /*#__PURE__*/ function() {
	return toString$1.call(arguments) === "[object Arguments]" ? function _isArguments(x) {
		return toString$1.call(x) === "[object Arguments]";
	} : function _isArguments(x) {
		return _has("callee", x);
	};
}();
//#endregion
//#region node_modules/ramda/es/keys.js
var hasEnumBug = !/*#__PURE__*/ { toString: null }.propertyIsEnumerable("toString");
var nonEnumerableProps = [
	"constructor",
	"valueOf",
	"isPrototypeOf",
	"toString",
	"propertyIsEnumerable",
	"hasOwnProperty",
	"toLocaleString"
];
var hasArgsEnumBug = /*#__PURE__*/ function() {
	"use strict";
	return arguments.propertyIsEnumerable("length");
}();
var contains = function contains(list, item) {
	var idx = 0;
	while (idx < list.length) {
		if (list[idx] === item) return true;
		idx += 1;
	}
	return false;
};
/**
* Returns a list containing the names of all the enumerable own properties of
* the supplied object.
* Note that the order of the output array is not guaranteed to be consistent
* across different JS platforms.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Object
* @sig {k: v} -> [k]
* @param {Object} obj The object to extract properties from
* @return {Array} An array of the object's own properties.
* @see R.keysIn, R.values, R.toPairs
* @example
*
*      R.keys({a: 1, b: 2, c: 3}); //=> ['a', 'b', 'c']
*/
var keys = typeof Object.keys === "function" && !hasArgsEnumBug ? /*#__PURE__*/ _curry1(function keys(obj) {
	return Object(obj) !== obj ? [] : Object.keys(obj);
}) : /*#__PURE__*/ _curry1(function keys(obj) {
	if (Object(obj) !== obj) return [];
	var prop, nIdx;
	var ks = [];
	var checkArgsLength = hasArgsEnumBug && _isArguments(obj);
	for (prop in obj) if (_has(prop, obj) && (!checkArgsLength || prop !== "length")) ks[ks.length] = prop;
	if (hasEnumBug) {
		nIdx = nonEnumerableProps.length - 1;
		while (nIdx >= 0) {
			prop = nonEnumerableProps[nIdx];
			if (_has(prop, obj) && !contains(ks, prop)) ks[ks.length] = prop;
			nIdx -= 1;
		}
	}
	return ks;
});
//#endregion
//#region node_modules/ramda/es/type.js
/**
* Gives a single-word string description of the (native) type of a value,
* returning such answers as 'Object', 'Number', 'Array', or 'Null'. Does not
* attempt to distinguish user Object types any further, reporting them all as
* 'Object'.
*
* @func
* @memberOf R
* @since v0.8.0
* @category Type
* @sig * -> String
* @param {*} val The value to test
* @return {String}
* @example
*
*      R.type({}); //=> "Object"
*      R.type(new Map); //=> "Map"
*      R.type(new Set); //=> "Set"
*      R.type(1); //=> "Number"
*      R.type(false); //=> "Boolean"
*      R.type('s'); //=> "String"
*      R.type(null); //=> "Null"
*      R.type([]); //=> "Array"
*      R.type(/[A-z]/); //=> "RegExp"
*      R.type(() => {}); //=> "Function"
*      R.type(async () => {}); //=> "AsyncFunction"
*      R.type(undefined); //=> "Undefined"
*      R.type(BigInt(123)); //=> "BigInt"
*/
var type = /*#__PURE__*/ _curry1(function type(val) {
	return val === null ? "Null" : val === void 0 ? "Undefined" : Object.prototype.toString.call(val).slice(8, -1);
});
//#endregion
//#region node_modules/ramda/es/internal/_equals.js
/**
* private _uniqContentEquals function.
* That function is checking equality of 2 iterator contents with 2 assumptions
* - iterators lengths are the same
* - iterators values are unique
*
* false-positive result will be returned for comparison of, e.g.
* - [1,2,3] and [1,2,3,4]
* - [1,1,1] and [1,2,3]
* */
function _uniqContentEquals(aIterator, bIterator, stackA, stackB) {
	var a = _arrayFromIterator(aIterator);
	var b = _arrayFromIterator(bIterator);
	function eq(_a, _b) {
		return _equals(_a, _b, stackA.slice(), stackB.slice());
	}
	return !_includesWith(function(b, aItem) {
		return !_includesWith(eq, aItem, b);
	}, b, a);
}
function _equals(a, b, stackA, stackB) {
	if (_objectIs_default(a, b)) return true;
	var typeA = type(a);
	if (typeA !== type(b)) return false;
	if (typeof a["fantasy-land/equals"] === "function" || typeof b["fantasy-land/equals"] === "function") return typeof a["fantasy-land/equals"] === "function" && a["fantasy-land/equals"](b) && typeof b["fantasy-land/equals"] === "function" && b["fantasy-land/equals"](a);
	if (typeof a.equals === "function" || typeof b.equals === "function") return typeof a.equals === "function" && a.equals(b) && typeof b.equals === "function" && b.equals(a);
	switch (typeA) {
		case "Arguments":
		case "Array":
		case "Object":
			if (typeof a.constructor === "function" && _functionName(a.constructor) === "Promise") return a === b;
			break;
		case "Boolean":
		case "Number":
		case "String":
			if (!(typeof a === typeof b && _objectIs_default(a.valueOf(), b.valueOf()))) return false;
			break;
		case "Date":
			if (!_objectIs_default(a.valueOf(), b.valueOf())) return false;
			break;
		case "Error": return a.name === b.name && a.message === b.message;
		case "RegExp":
			if (!(a.source === b.source && a.global === b.global && a.ignoreCase === b.ignoreCase && a.multiline === b.multiline && a.sticky === b.sticky && a.unicode === b.unicode)) return false;
			break;
	}
	var idx = stackA.length - 1;
	while (idx >= 0) {
		if (stackA[idx] === a) return stackB[idx] === b;
		idx -= 1;
	}
	switch (typeA) {
		case "Map":
			if (a.size !== b.size) return false;
			return _uniqContentEquals(a.entries(), b.entries(), stackA.concat([a]), stackB.concat([b]));
		case "Set":
			if (a.size !== b.size) return false;
			return _uniqContentEquals(a.values(), b.values(), stackA.concat([a]), stackB.concat([b]));
		case "Arguments":
		case "Array":
		case "Object":
		case "Boolean":
		case "Number":
		case "String":
		case "Date":
		case "Error":
		case "RegExp":
		case "Int8Array":
		case "Uint8Array":
		case "Uint8ClampedArray":
		case "Int16Array":
		case "Uint16Array":
		case "Int32Array":
		case "Uint32Array":
		case "Float32Array":
		case "Float64Array":
		case "ArrayBuffer": break;
		default: return false;
	}
	var keysA = keys(a);
	if (keysA.length !== keys(b).length) return false;
	var extendedStackA = stackA.concat([a]);
	var extendedStackB = stackB.concat([b]);
	idx = keysA.length - 1;
	while (idx >= 0) {
		var key = keysA[idx];
		if (!(_has(key, b) && _equals(b[key], a[key], extendedStackA, extendedStackB))) return false;
		idx -= 1;
	}
	return true;
}
//#endregion
//#region node_modules/ramda/es/equals.js
/**
* Returns `true` if its arguments are equivalent, `false` otherwise. Handles
* cyclical data structures.
*
* Dispatches symmetrically to the `equals` methods of both arguments, if
* present.
*
* @func
* @memberOf R
* @since v0.15.0
* @category Relation
* @sig a -> b -> Boolean
* @param {*} a
* @param {*} b
* @return {Boolean}
* @example
*
*      R.equals(1, 1); //=> true
*      R.equals(1, '1'); //=> false
*      R.equals([1, 2, 3], [1, 2, 3]); //=> true
*
*      const a = {}; a.v = a;
*      const b = {}; b.v = b;
*      R.equals(a, b); //=> true
*/
var equals = /*#__PURE__*/ _curry2(function equals(a, b) {
	return _equals(a, b, [], []);
});
//#endregion
//#region node_modules/ramda/es/internal/_indexOf.js
function _indexOf(list, a, idx) {
	var inf, item;
	if (typeof list.indexOf === "function") switch (typeof a) {
		case "number":
			if (a === 0) {
				inf = 1 / a;
				while (idx < list.length) {
					item = list[idx];
					if (item === 0 && 1 / item === inf) return idx;
					idx += 1;
				}
				return -1;
			} else if (a !== a) {
				while (idx < list.length) {
					item = list[idx];
					if (typeof item === "number" && item !== item) return idx;
					idx += 1;
				}
				return -1;
			}
			return list.indexOf(a, idx);
		case "string":
		case "boolean":
		case "function":
		case "undefined": return list.indexOf(a, idx);
		case "object": if (a === null) return list.indexOf(a, idx);
	}
	while (idx < list.length) {
		if (equals(list[idx], a)) return idx;
		idx += 1;
	}
	return -1;
}
//#endregion
//#region node_modules/ramda/es/internal/_includes.js
function _includes(a, list) {
	return _indexOf(list, a, 0) >= 0;
}
//#endregion
//#region node_modules/ramda/es/internal/_map.js
function _map(fn, functor) {
	var idx = 0;
	var len = functor.length;
	var result = Array(len);
	while (idx < len) {
		result[idx] = fn(functor[idx]);
		idx += 1;
	}
	return result;
}
//#endregion
//#region node_modules/ramda/es/internal/_quote.js
function _quote(s) {
	return "\"" + s.replace(/\\/g, "\\\\").replace(/[\b]/g, "\\b").replace(/\f/g, "\\f").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/\v/g, "\\v").replace(/\0/g, "\\0").replace(/"/g, "\\\"") + "\"";
}
//#endregion
//#region node_modules/ramda/es/internal/_toISOString.js
/**
* Polyfill from <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toISOString>.
*/
var pad = function pad(n) {
	return (n < 10 ? "0" : "") + n;
};
var _toISOString = typeof Date.prototype.toISOString === "function" ? function _toISOString(d) {
	return d.toISOString();
} : function _toISOString(d) {
	return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()) + "." + (d.getUTCMilliseconds() / 1e3).toFixed(3).slice(2, 5) + "Z";
};
//#endregion
//#region node_modules/ramda/es/internal/_complement.js
function _complement(f) {
	return function() {
		return !f.apply(this, arguments);
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_arrayReduce.js
function _arrayReduce(reducer, acc, list) {
	var index = 0;
	var length = list.length;
	while (index < length) {
		acc = reducer(acc, list[index]);
		index += 1;
	}
	return acc;
}
//#endregion
//#region node_modules/ramda/es/internal/_filter.js
function _filter(fn, list) {
	var idx = 0;
	var len = list.length;
	var result = [];
	while (idx < len) {
		if (fn(list[idx])) result[result.length] = list[idx];
		idx += 1;
	}
	return result;
}
//#endregion
//#region node_modules/ramda/es/internal/_filterMap.js
function _filterMap(fn, map) {
	var result = /* @__PURE__ */ new Map();
	var iterator = map.entries();
	var current = iterator.next();
	while (!current.done) {
		if (fn(current.value[1])) result.set(current.value[0], current.value[1]);
		current = iterator.next();
	}
	return result;
}
//#endregion
//#region node_modules/ramda/es/internal/_isMap.js
function _isMap(x) {
	return Object.prototype.toString.call(x) === "[object Map]";
}
//#endregion
//#region node_modules/ramda/es/internal/_isObject.js
function _isObject(x) {
	return Object.prototype.toString.call(x) === "[object Object]";
}
//#endregion
//#region node_modules/ramda/es/internal/_xfilter.js
var XFilter = /*#__PURE__*/ function() {
	function XFilter(f, xf) {
		this.xf = xf;
		this.f = f;
	}
	XFilter.prototype["@@transducer/init"] = _xfBase_default.init;
	XFilter.prototype["@@transducer/result"] = _xfBase_default.result;
	XFilter.prototype["@@transducer/step"] = function(result, input) {
		return this.f(input) ? this.xf["@@transducer/step"](result, input) : result;
	};
	return XFilter;
}();
function _xfilter(f) {
	return function(xf) {
		return new XFilter(f, xf);
	};
}
//#endregion
//#region node_modules/ramda/es/filter.js
/**
* Takes a predicate and a `Filterable`, and returns a new filterable of the
* same type containing the members of the given filterable which satisfy the
* given predicate. Filterable objects include plain objects, Maps, or any object
* that has a filter method such as `Array`.
*
* Dispatches to the `filter` method of the second argument, if present.
*
* Acts as a transducer if a transformer is given in list position.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @category Object
* @sig Filterable f => (a -> Boolean) -> f a -> f a
* @param {Function} pred
* @param {Array} filterable
* @return {Array} Filterable
* @see R.reject, R.transduce, R.addIndex
* @example
*
*      const isEven = n => n % 2 === 0;
*
*      R.filter(isEven, [1, 2, 3, 4]); //=> [2, 4]
*
*      R.filter(isEven, {a: 1, b: 2, c: 3, d: 4}); //=> {b: 2, d: 4}
*/
var filter = /*#__PURE__*/ _curry2(/*#__PURE__*/ _dispatchable(["fantasy-land/filter", "filter"], _xfilter, function(pred, filterable) {
	return _isObject(filterable) ? _arrayReduce(function(acc, key) {
		if (pred(filterable[key])) acc[key] = filterable[key];
		return acc;
	}, {}, keys(filterable)) : _isMap(filterable) ? _filterMap(pred, filterable) : _filter(pred, filterable);
}));
//#endregion
//#region node_modules/ramda/es/reject.js
/**
* The complement of [`filter`](#filter).
*
* Acts as a transducer if a transformer is given in list position. Filterable
* objects include plain objects or any object that has a filter method such
* as `Array`.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig Filterable f => (a -> Boolean) -> f a -> f a
* @param {Function} pred
* @param {Array} filterable
* @return {Array}
* @see R.filter, R.transduce, R.addIndex
* @example
*
*      const isOdd = (n) => n % 2 !== 0;
*
*      R.reject(isOdd, [1, 2, 3, 4]); //=> [2, 4]
*
*      R.reject(isOdd, {a: 1, b: 2, c: 3, d: 4}); //=> {b: 2, d: 4}
*/
var reject = /*#__PURE__*/ _curry2(function reject(pred, filterable) {
	return filter(_complement(pred), filterable);
});
//#endregion
//#region node_modules/ramda/es/internal/_toString.js
function _toString(x, seen) {
	var recur = function recur(y) {
		var xs = seen.concat([x]);
		return _includes(y, xs) ? "<Circular>" : _toString(y, xs);
	};
	var mapPairs = function(obj, keys) {
		return _map(function(k) {
			return _quote(k) + ": " + recur(obj[k]);
		}, keys.slice().sort());
	};
	switch (Object.prototype.toString.call(x)) {
		case "[object Arguments]": return "(function() { return arguments; }(" + _map(recur, x).join(", ") + "))";
		case "[object Array]": return "[" + _map(recur, x).concat(mapPairs(x, reject(function(k) {
			return /^\d+$/.test(k);
		}, keys(x)))).join(", ") + "]";
		case "[object Boolean]": return typeof x === "object" ? "new Boolean(" + recur(x.valueOf()) + ")" : x.toString();
		case "[object Date]": return "new Date(" + (isNaN(x.valueOf()) ? recur(NaN) : _quote(_toISOString(x))) + ")";
		case "[object Map]": return "new Map(" + recur(Array.from(x)) + ")";
		case "[object Null]": return "null";
		case "[object Number]": return typeof x === "object" ? "new Number(" + recur(x.valueOf()) + ")" : 1 / x === -Infinity ? "-0" : x.toString(10);
		case "[object Set]": return "new Set(" + recur(Array.from(x).sort()) + ")";
		case "[object String]": return typeof x === "object" ? "new String(" + recur(x.valueOf()) + ")" : _quote(x);
		case "[object Undefined]": return "undefined";
		default:
			if (typeof x.toString === "function") {
				var repr = x.toString();
				if (repr !== "[object Object]") return repr;
			}
			return "{" + mapPairs(x, keys(x)).join(", ") + "}";
	}
}
//#endregion
//#region node_modules/ramda/es/toString.js
/**
* Returns the string representation of the given value. `eval`'ing the output
* should result in a value equivalent to the input value. Many of the built-in
* `toString` methods do not satisfy this requirement.
*
* If the given value is an `[object Object]` with a `toString` method other
* than `Object.prototype.toString`, this method is invoked with no arguments
* to produce the return value. This means user-defined constructor functions
* can provide a suitable `toString` method. For example:
*
*     function Point(x, y) {
*       this.x = x;
*       this.y = y;
*     }
*
*     Point.prototype.toString = function() {
*       return 'new Point(' + this.x + ', ' + this.y + ')';
*     };
*
*     R.toString(new Point(1, 2)); //=> 'new Point(1, 2)'
*
* @func
* @memberOf R
* @since v0.14.0
* @category String
* @sig * -> String
* @param {*} val
* @return {String}
* @example
*
*      R.toString(42); //=> '42'
*      R.toString('abc'); //=> '"abc"'
*      R.toString([1, 2, 3]); //=> '[1, 2, 3]'
*      R.toString({foo: 1, bar: 2, baz: 3}); //=> '{"bar": 2, "baz": 3, "foo": 1}'
*      R.toString(new Date('2001-02-03T04:05:06Z')); //=> 'new Date("2001-02-03T04:05:06.000Z")'
*/
var toString = /*#__PURE__*/ _curry1(function toString(val) {
	return _toString(val, []);
});
//#endregion
//#region node_modules/ramda/es/max.js
/**
* Returns the larger of its two arguments.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Relation
* @sig Ord a => a -> a -> a
* @param {*} a
* @param {*} b
* @return {*}
* @see R.maxBy, R.min
* @example
*
*      R.max(789, 123); //=> 789
*      R.max('a', 'b'); //=> 'b'
*/
var max = /*#__PURE__*/ _curry2(function max(a, b) {
	if (a === b) return b;
	function safeMax(x, y) {
		if (x > y !== y > x) return y > x ? y : x;
	}
	var maxByValue = safeMax(a, b);
	if (maxByValue !== void 0) return maxByValue;
	var maxByType = safeMax(typeof a, typeof b);
	if (maxByType !== void 0) return maxByType === typeof a ? a : b;
	var stringA = toString(a);
	var maxByStringValue = safeMax(stringA, toString(b));
	if (maxByStringValue !== void 0) return maxByStringValue === stringA ? a : b;
	return b;
});
//#endregion
//#region node_modules/ramda/es/internal/_xmap.js
var XMap = /*#__PURE__*/ function() {
	function XMap(f, xf) {
		this.xf = xf;
		this.f = f;
	}
	XMap.prototype["@@transducer/init"] = _xfBase_default.init;
	XMap.prototype["@@transducer/result"] = _xfBase_default.result;
	XMap.prototype["@@transducer/step"] = function(result, input) {
		return this.xf["@@transducer/step"](result, this.f(input));
	};
	return XMap;
}();
//#endregion
//#region node_modules/ramda/es/map.js
/**
* Takes a function and
* a [functor](https://github.com/fantasyland/fantasy-land#functor),
* applies the function to each of the functor's values, and returns
* a functor of the same shape.
*
* Ramda provides suitable `map` implementations for `Array` and `Object`,
* so this function may be applied to `[1, 2, 3]` or `{x: 1, y: 2, z: 3}`.
*
* Dispatches to the `map` method of the second argument, if present.
*
* Acts as a transducer if a transformer is given in list position.
*
* Also treats functions as functors and will compose them together.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig Functor f => (a -> b) -> f a -> f b
* @param {Function} fn The function to be called on every element of the input `list`.
* @param {Array} list The list to be iterated over.
* @return {Array} The new list.
* @see R.transduce, R.addIndex, R.pluck, R.project
* @example
*
*      const double = x => x * 2;
*
*      R.map(double, [1, 2, 3]); //=> [2, 4, 6]
*
*      R.map(double, {x: 1, y: 2, z: 3}); //=> {x: 2, y: 4, z: 6}
* @symb R.map(f, [a, b]) = [f(a), f(b)]
* @symb R.map(f, { x: a, y: b }) = { x: f(a), y: f(b) }
* @symb R.map(f, functor_o) = functor_o.map(f)
*/
var map = /*#__PURE__*/ _curry2(/*#__PURE__*/ _dispatchable(["fantasy-land/map", "map"], function _xmap(f) {
	return function(xf) {
		return new XMap(f, xf);
	};
}, function map(fn, functor) {
	switch (Object.prototype.toString.call(functor)) {
		case "[object Function]": return curryN(functor.length, function() {
			return fn.call(this, functor.apply(this, arguments));
		});
		case "[object Object]": return _arrayReduce(function(acc, key) {
			acc[key] = fn(functor[key]);
			return acc;
		}, {}, keys(functor));
		default: return _map(fn, functor);
	}
}));
//#endregion
//#region node_modules/ramda/es/internal/_isInteger.js
/**
* Determine if the passed argument is an integer.
*
* @private
* @param {*} n
* @category Type
* @return {Boolean}
*/
var _isInteger_default = Number.isInteger || function _isInteger(n) {
	return n << 0 === n;
};
//#endregion
//#region node_modules/ramda/es/internal/_nth.js
function _nth(offset, list) {
	return list[offset < 0 ? list.length + offset : offset];
}
//#endregion
//#region node_modules/ramda/es/internal/_prop.js
function _prop(p, obj) {
	if (obj == null) return;
	return _isInteger_default(p) ? _nth(p, obj) : obj[p];
}
//#endregion
//#region node_modules/ramda/es/prop.js
/**
* Returns a function that when supplied an object returns the indicated
* property of that object, if it exists.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Object
* @typedefn Idx = String | Int | Symbol
* @sig Idx -> {s: a} -> a | Undefined
* @param {String|Number} p The property name or array index
* @param {Object} obj The object to query
* @return {*} The value at `obj.p`.
* @see R.path, R.props, R.pluck, R.project, R.nth
* @example
*
*      R.prop('x', {x: 100}); //=> 100
*      R.prop('x', {}); //=> undefined
*      R.prop(0, [100]); //=> 100
*      R.compose(R.inc, R.prop('x'))({ x: 3 }) //=> 4
*/
var prop = /*#__PURE__*/ _curry2(_prop);
//#endregion
//#region node_modules/ramda/es/pluck.js
/**
* Returns a new list by plucking the same named property off all objects in
* the list supplied.
*
* `pluck` will work on
* any [functor](https://github.com/fantasyland/fantasy-land#functor) in
* addition to arrays, as it is equivalent to `R.map(R.prop(k), f)`.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig Functor f => k -> f {k: v} -> f v
* @param {Number|String} key The key name to pluck off of each object.
* @param {Array} f The array or functor to consider.
* @return {Array} The list of values for the given key.
* @see R.project, R.prop, R.props
* @example
*
*      var getAges = R.pluck('age');
*      getAges([{name: 'fred', age: 29}, {name: 'wilma', age: 27}]); //=> [29, 27]
*
*      R.pluck(0, [[1, 2], [3, 4]]);               //=> [1, 3]
*      R.pluck('val', {a: {val: 3}, b: {val: 5}}); //=> {a: 3, b: 5}
* @symb R.pluck('x', [{x: 1, y: 2}, {x: 3, y: 4}, {x: 5, y: 6}]) = [1, 3, 5]
* @symb R.pluck(0, [[1, 2], [3, 4], [5, 6]]) = [1, 3, 5]
*/
var pluck = /*#__PURE__*/ _curry2(function pluck(p, list) {
	return map(prop(p), list);
});
//#endregion
//#region node_modules/ramda/es/internal/_isString.js
function _isString(x) {
	return Object.prototype.toString.call(x) === "[object String]";
}
//#endregion
//#region node_modules/ramda/es/internal/_isArrayLike.js
/**
* Tests whether or not an object is similar to an array.
*
* @private
* @category Type
* @category List
* @sig * -> Boolean
* @param {*} x The object to test.
* @return {Boolean} `true` if `x` has a numeric length property and extreme indices defined; `false` otherwise.
* @example
*
*      _isArrayLike([]); //=> true
*      _isArrayLike(true); //=> false
*      _isArrayLike({}); //=> false
*      _isArrayLike({length: 10}); //=> false
*      _isArrayLike({0: 'zero', 9: 'nine', length: 10}); //=> true
*      _isArrayLike({nodeType: 1, length: 1}) // => false
*/
var _isArrayLike = /*#__PURE__*/ _curry1(function isArrayLike(x) {
	if (_isArray_default(x)) return true;
	if (!x) return false;
	if (typeof x !== "object") return false;
	if (_isString(x)) return false;
	if (x.length === 0) return true;
	if (x.length > 0) return x.hasOwnProperty(0) && x.hasOwnProperty(x.length - 1);
	return false;
});
//#endregion
//#region node_modules/ramda/es/internal/_createReduce.js
var symIterator = typeof Symbol !== "undefined" ? Symbol.iterator : "@@iterator";
function _createReduce(arrayReduce, methodReduce, iterableReduce) {
	return function _reduce(xf, acc, list) {
		if (_isArrayLike(list)) return arrayReduce(xf, acc, list);
		if (list == null) return acc;
		if (typeof list["fantasy-land/reduce"] === "function") return methodReduce(xf, acc, list, "fantasy-land/reduce");
		if (list[symIterator] != null) return iterableReduce(xf, acc, list[symIterator]());
		if (typeof list.next === "function") return iterableReduce(xf, acc, list);
		if (typeof list.reduce === "function") return methodReduce(xf, acc, list, "reduce");
		throw new TypeError("reduce: list must be array or iterable");
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_xArrayReduce.js
function _xArrayReduce(xf, acc, list) {
	var idx = 0;
	var len = list.length;
	while (idx < len) {
		acc = xf["@@transducer/step"](acc, list[idx]);
		if (acc && acc["@@transducer/reduced"]) {
			acc = acc["@@transducer/value"];
			break;
		}
		idx += 1;
	}
	return xf["@@transducer/result"](acc);
}
//#endregion
//#region node_modules/ramda/es/bind.js
/**
* Creates a function that is bound to a context.
* Note: `R.bind` does not provide the additional argument-binding capabilities of
* [Function.prototype.bind](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/bind).
*
* @func
* @memberOf R
* @since v0.6.0
* @category Function
* @category Object
* @sig (* -> *) -> {*} -> (* -> *)
* @param {Function} fn The function to bind to context
* @param {Object} thisObj The context to bind `fn` to
* @return {Function} A function that will execute in the context of `thisObj`.
* @see R.partial
* @example
*
*      const log = R.bind(console.log, console);
*      R.pipe(R.assoc('a', 2), R.tap(log), R.assoc('a', 3))({a: 1}); //=> {a: 3}
*      // logs {a: 2}
* @symb R.bind(f, o)(a, b) = f.call(o, a, b)
*/
var bind = /*#__PURE__*/ _curry2(function bind(fn, thisObj) {
	return _arity(fn.length, function() {
		return fn.apply(thisObj, arguments);
	});
});
//#endregion
//#region node_modules/ramda/es/internal/_xReduce.js
function _xIterableReduce(xf, acc, iter) {
	var step = iter.next();
	while (!step.done) {
		acc = xf["@@transducer/step"](acc, step.value);
		if (acc && acc["@@transducer/reduced"]) {
			acc = acc["@@transducer/value"];
			break;
		}
		step = iter.next();
	}
	return xf["@@transducer/result"](acc);
}
function _xMethodReduce(xf, acc, obj, methodName) {
	return xf["@@transducer/result"](obj[methodName](bind(xf["@@transducer/step"], xf), acc));
}
var _xReduce = /*#__PURE__*/ _createReduce(_xArrayReduce, _xMethodReduce, _xIterableReduce);
//#endregion
//#region node_modules/ramda/es/internal/_xwrap.js
var XWrap = /*#__PURE__*/ function() {
	function XWrap(fn) {
		this.f = fn;
	}
	XWrap.prototype["@@transducer/init"] = function() {
		throw new Error("init not implemented on XWrap");
	};
	XWrap.prototype["@@transducer/result"] = function(acc) {
		return acc;
	};
	XWrap.prototype["@@transducer/step"] = function(acc, x) {
		return this.f(acc, x);
	};
	return XWrap;
}();
function _xwrap(fn) {
	return new XWrap(fn);
}
//#endregion
//#region node_modules/ramda/es/reduce.js
/**
* Returns a single item by iterating through the list, successively calling
* the iterator function and passing it an accumulator value and the current
* value from the array, and then passing the result to the next call.
*
* The iterator function receives two values: *(acc, value)*. It may use
* [`R.reduced`](#reduced) to shortcut the iteration.
*
* The arguments' order of [`reduceRight`](#reduceRight)'s iterator function
* is *(value, acc)*.
*
* Note: `R.reduce` does not skip deleted or unassigned indices (sparse
* arrays), unlike the native `Array.prototype.reduce` method. For more details
* on this behavior, see:
* https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/reduce#Description
*
* Be cautious of mutating and returning the accumulator. If you reuse it across
* invocations, it will continue to accumulate onto the same value. The general
* recommendation is to always return a new value. If you can't do so for
* performance reasons, then be sure to reinitialize the accumulator on each
* invocation.
*
* Dispatches to the `reduce` method of the third argument, if present. When
* doing so, it is up to the user to handle the [`R.reduced`](#reduced)
* shortcuting, as this is not implemented by `reduce`.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig ((a, b) -> a) -> a -> [b] -> a
* @param {Function} fn The iterator function. Receives two values, the accumulator and the
*        current element from the array.
* @param {*} acc The accumulator value.
* @param {Array} list The list to iterate over.
* @return {*} The final, accumulated value.
* @see R.reduced, R.addIndex, R.reduceRight
* @example
*
*      R.reduce(R.subtract, 0, [1, 2, 3, 4]) // => ((((0 - 1) - 2) - 3) - 4) = -10
*      //          -               -10
*      //         / \              / \
*      //        -   4           -6   4
*      //       / \              / \
*      //      -   3   ==>     -3   3
*      //     / \              / \
*      //    -   2           -1   2
*      //   / \              / \
*      //  0   1            0   1
*
* @symb R.reduce(f, a, [b, c, d]) = f(f(f(a, b), c), d)
*/
var reduce = /*#__PURE__*/ _curry3(function(xf, acc, list) {
	return _xReduce(typeof xf === "function" ? _xwrap(xf) : xf, acc, list);
});
//#endregion
//#region node_modules/ramda/es/always.js
/**
* Returns a function that always returns the given value. Note that for
* non-primitives the value returned is a reference to the original value.
*
* This function is known as `const`, `constant`, or `K` (for K combinator) in
* other languages and libraries.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Function
* @sig a -> (* -> a)
* @param {*} val The value to wrap in a function
* @return {Function} A Function :: * -> val.
* @example
*
*      const t = R.always('Tee');
*      t(); //=> 'Tee'
*/
var always = /*#__PURE__*/ _curry1(function always(val) {
	return function() {
		return val;
	};
});
//#endregion
//#region node_modules/ramda/es/values.js
/**
* Returns a list of all the enumerable own properties of the supplied object.
* Note that the order of the output array is not guaranteed across different
* JS platforms.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Object
* @sig {k: v} -> [v]
* @param {Object} obj The object to extract values from
* @return {Array} An array of the values of the object's own properties.
* @see R.valuesIn, R.keys, R.toPairs
* @example
*
*      R.values({a: 1, b: 2, c: 3}); //=> [1, 2, 3]
*/
var values = /*#__PURE__*/ _curry1(function values(obj) {
	var props = keys(obj);
	var len = props.length;
	var vals = [];
	var idx = 0;
	while (idx < len) {
		vals[idx] = obj[props[idx]];
		idx += 1;
	}
	return vals;
});
//#endregion
//#region node_modules/ramda/es/curry.js
/**
* Returns a curried equivalent of the provided function. The curried function
* has two unusual capabilities. First, its arguments needn't be provided one
* at a time. If `f` is a ternary function and `g` is `R.curry(f)`, the
* following are equivalent:
*
*   - `g(1)(2)(3)`
*   - `g(1)(2, 3)`
*   - `g(1, 2)(3)`
*   - `g(1, 2, 3)`
*
* Secondly, the special placeholder value [`R.__`](#__) may be used to specify
* "gaps", allowing partial application of any combination of arguments,
* regardless of their positions. If `g` is as above and `_` is [`R.__`](#__),
* the following are equivalent:
*
*   - `g(1, 2, 3)`
*   - `g(_, 2, 3)(1)`
*   - `g(_, _, 3)(1)(2)`
*   - `g(_, _, 3)(1, 2)`
*   - `g(_, 2)(1)(3)`
*   - `g(_, 2)(1, 3)`
*   - `g(_, 2)(_, 3)(1)`
*
* Please note that default parameters don't count towards a [function arity](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/length)
* and therefore `curry` won't work well with those.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Function
* @sig (* -> a) -> (* -> a)
* @param {Function} fn The function to curry.
* @return {Function} A new, curried function.
* @see R.curryN, R.partial
* @example
*
*      const addFourNumbers = (a, b, c, d) => a + b + c + d;
*      const curriedAddFourNumbers = R.curry(addFourNumbers);
*      const f = curriedAddFourNumbers(1, 2);
*      const g = f(3);
*      g(4); //=> 10
*
*      // R.curry not working well with default parameters
*      const h = R.curry((a, b, c = 2) => a + b + c);
*      h(1)(2)(7); //=> Error! (`3` is not a function!)
*/
var curry = /*#__PURE__*/ _curry1(function curry(fn) {
	return curryN(fn.length, fn);
});
//#endregion
//#region node_modules/ramda/es/internal/_assoc.js
/**
* Makes a shallow clone of an object, setting or overriding the specified
* property with the given value. Note that this copies and flattens prototype
* properties onto the new object as well. All non-primitive properties are
* copied by reference.
*
* @private
* @param {String|Number} prop The property name to set
* @param {*} val The new value
* @param {Object|Array} obj The object to clone
* @return {Object|Array} A new object equivalent to the original except for the changed property.
*/
function _assoc(prop, val, obj) {
	if (_isInteger_default(prop) && _isArray_default(obj)) {
		var _idx = prop < 0 ? obj.length + prop : prop;
		var arr = [].concat(obj);
		arr[_idx] = val;
		return arr;
	}
	var result = {};
	for (var p in obj) result[p] = obj[p];
	result[prop] = val;
	return result;
}
//#endregion
//#region node_modules/ramda/es/isNil.js
/**
* Checks if the input value is `null` or `undefined`.
*
* @func
* @memberOf R
* @since v0.9.0
* @category Type
* @sig * -> Boolean
* @param {*} x The value to test.
* @return {Boolean} `true` if `x` is `undefined` or `null`, otherwise `false`.
* @example
*
*      R.isNil(null); //=> true
*      R.isNil(undefined); //=> true
*      R.isNil(0); //=> false
*      R.isNil([]); //=> false
*/
var isNil = /*#__PURE__*/ _curry1(function isNil(x) {
	return x == null;
});
//#endregion
//#region node_modules/ramda/es/assocPath.js
/**
* Makes a shallow clone of an object, setting or overriding the nodes required
* to create the given path, and placing the specific value at the tail end of
* that path. Note that this copies and flattens prototype properties onto the
* new object as well. All non-primitive properties are copied by reference.
*
* @func
* @memberOf R
* @since v0.8.0
* @category Object
* @typedefn Idx = String | Int | Symbol
* @sig [Idx] -> a -> {a} -> {a}
* @param {Array} path the path to set
* @param {*} val The new value
* @param {Object} obj The object to clone
* @return {Object} A new object equivalent to the original except along the specified path.
* @see R.dissocPath
* @example
*
*      R.assocPath(['a', 'b', 'c'], 42, {a: {b: {c: 0}}}); //=> {a: {b: {c: 42}}}
*
*      // Any missing or non-object keys in path will be overridden
*      R.assocPath(['a', 'b', 'c'], 42, {a: 5}); //=> {a: {b: {c: 42}}}
*      R.assocPath(['a', 1, 'c'], 42, {a: []}); // => {a: [undefined, {c: 42}]}
*      R.assocPath(['a', -1], 42, {a: [1, 2]}); // => {a: [1, 42]}
*/
var assocPath = /*#__PURE__*/ _curry3(function assocPath(path, val, obj) {
	if (path.length === 0) return val;
	var idx = path[0];
	if (path.length > 1) {
		var nextObj = _prop(idx, obj);
		if (isNil(nextObj) || typeof nextObj !== "object") nextObj = _isInteger_default(path[1]) ? [] : {};
		val = assocPath(Array.prototype.slice.call(path, 1), val, nextObj);
	}
	return _assoc(idx, val, obj);
});
//#endregion
//#region node_modules/ramda/es/assoc.js
/**
* Makes a shallow clone of an object, setting or overriding the specified
* property with the given value. Note that this copies and flattens prototype
* properties onto the new object as well. All non-primitive properties are
* copied by reference.
*
* @func
* @memberOf R
* @since v0.8.0
* @category Object
* @typedefn Idx = String | Int
* @sig Idx -> a -> {k: v} -> {k: v}
* @param {String|Number} prop The property name to set
* @param {*} val The new value
* @param {Object} obj The object to clone
* @return {Object} A new object equivalent to the original except for the changed property.
* @see R.dissoc, R.pick
* @example
*
*      R.assoc('c', 3, {a: 1, b: 2}); //=> {a: 1, b: 2, c: 3}
*
*      R.assoc(4, 3, [1, 2]); //=> [1, 2, undefined, undefined, 3]
*      R.assoc(-1, 3, [1, 2]); //=> [1, 3]
*/
var assoc = /*#__PURE__*/ _curry3(function assoc(prop, val, obj) {
	return assocPath([prop], val, obj);
});
//#endregion
//#region node_modules/ramda/es/internal/_isFunction.js
function _isFunction(x) {
	var type = Object.prototype.toString.call(x);
	return type === "[object Function]" || type === "[object AsyncFunction]" || type === "[object GeneratorFunction]" || type === "[object AsyncGeneratorFunction]";
}
//#endregion
//#region node_modules/ramda/es/internal/_makeFlat.js
/**
* `_makeFlat` is a helper function that returns a one-level or fully recursive
* function based on the flag passed in.
*
* @private
*/
function _makeFlat(recursive) {
	return function flatt(list) {
		var value, jlen, j;
		var result = [];
		var idx = 0;
		var ilen = list.length;
		while (idx < ilen) {
			if (_isArrayLike(list[idx])) {
				value = recursive ? flatt(list[idx]) : list[idx];
				j = 0;
				jlen = value.length;
				while (j < jlen) {
					result[result.length] = value[j];
					j += 1;
				}
			} else result[result.length] = list[idx];
			idx += 1;
		}
		return result;
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_cloneRegExp.js
function _cloneRegExp(pattern) {
	return new RegExp(pattern.source, pattern.flags ? pattern.flags : (pattern.global ? "g" : "") + (pattern.ignoreCase ? "i" : "") + (pattern.multiline ? "m" : "") + (pattern.sticky ? "y" : "") + (pattern.unicode ? "u" : "") + (pattern.dotAll ? "s" : ""));
}
//#endregion
//#region node_modules/ramda/es/internal/_clone.js
/**
* Copies an object.
*
* @private
* @param {*} value The value to be copied
* @param {Boolean} deep Whether or not to perform deep cloning.
* @return {*} The copied value.
*/
function _clone(value, deep, map) {
	map || (map = new _ObjectMap());
	if (_isPrimitive(value)) return value;
	var copy = function copy(copiedValue) {
		var cachedCopy = map.get(value);
		if (cachedCopy) return cachedCopy;
		map.set(value, copiedValue);
		for (var key in value) if (Object.prototype.hasOwnProperty.call(value, key)) copiedValue[key] = deep ? _clone(value[key], true, map) : value[key];
		return copiedValue;
	};
	switch (type(value)) {
		case "Object": return copy(Object.create(Object.getPrototypeOf(value)));
		case "Array": return copy(Array(value.length));
		case "Date": return new Date(value.valueOf());
		case "RegExp": return _cloneRegExp(value);
		case "Int8Array":
		case "Uint8Array":
		case "Uint8ClampedArray":
		case "Int16Array":
		case "Uint16Array":
		case "Int32Array":
		case "Uint32Array":
		case "Float32Array":
		case "Float64Array":
		case "BigInt64Array":
		case "BigUint64Array": return value.slice();
		default: return value;
	}
}
function _isPrimitive(param) {
	var type = typeof param;
	return param == null || type != "object" && type != "function";
}
var _ObjectMap = /*#__PURE__*/ function() {
	function _ObjectMap() {
		this.map = {};
		this.length = 0;
	}
	_ObjectMap.prototype.set = function(key, value) {
		var hashedKey = this.hash(key);
		var bucket = this.map[hashedKey];
		if (!bucket) this.map[hashedKey] = bucket = [];
		bucket.push([key, value]);
		this.length += 1;
	};
	_ObjectMap.prototype.hash = function(key) {
		var hashedKey = [];
		for (var value in key) hashedKey.push(Object.prototype.toString.call(key[value]));
		return hashedKey.join();
	};
	_ObjectMap.prototype.get = function(key) {
		/**
		* depending on the number of objects to be cloned is faster to just iterate over the items in the map just because the hash function is so costly,
		* on my tests this number is 180, anything above that using the hash function is faster.
		*/
		if (this.length <= 180) {
			for (var p in this.map) {
				var bucket = this.map[p];
				for (var i = 0; i < bucket.length; i += 1) {
					var element = bucket[i];
					if (element[0] === key) return element[1];
				}
			}
			return;
		}
		var hashedKey = this.hash(key);
		var bucket = this.map[hashedKey];
		if (!bucket) return;
		for (var i = 0; i < bucket.length; i += 1) {
			var element = bucket[i];
			if (element[0] === key) return element[1];
		}
	};
	return _ObjectMap;
}();
//#endregion
//#region node_modules/ramda/es/clone.js
/**
* Creates a deep copy of the source that can be used in place of the source
* object without retaining any references to it.
* The source object may contain (nested) `Array`s and `Object`s,
* `Number`s, `String`s, `Boolean`s and `Date`s.
* `Function`s are assigned by reference rather than copied.
*
* Dispatches to a `clone` method if present.
*
* Note that if the source object has multiple nodes that share a reference,
* the returned object will have the same structure, but the references will
* be pointed to the location within the cloned value.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Object
* @sig {*} -> {*}
* @param {*} value The object or array to clone
* @return {*} A deeply cloned copy of `val`
* @example
*
*      const objects = [{}, {}, {}];
*      const objectsClone = R.clone(objects);
*      objects === objectsClone; //=> false
*      objects[0] === objectsClone[0]; //=> false
*/
var clone = /*#__PURE__*/ _curry1(function clone(value) {
	return value != null && typeof value.clone === "function" ? value.clone() : _clone(value, true);
});
//#endregion
//#region node_modules/ramda/es/internal/_pipe.js
function _pipe(f, g) {
	return function() {
		return g.call(this, f.apply(this, arguments));
	};
}
//#endregion
//#region node_modules/ramda/es/internal/_checkForMethod.js
/**
* This checks whether a function has a [methodname] function. If it isn't an
* array it will execute that function otherwise it will default to the ramda
* implementation.
*
* @private
* @param {Function} fn ramda implementation
* @param {String} methodname property to check for a custom implementation
* @return {Object} Whatever the return value of the method is.
*/
function _checkForMethod(methodname, fn) {
	return function() {
		var length = arguments.length;
		if (length === 0) return fn();
		var obj = arguments[length - 1];
		return _isArray_default(obj) || typeof obj[methodname] !== "function" ? fn.apply(this, arguments) : obj[methodname].apply(obj, Array.prototype.slice.call(arguments, 0, length - 1));
	};
}
//#endregion
//#region node_modules/ramda/es/slice.js
/**
* Returns the elements of the given list or string (or object with a `slice`
* method) from `fromIndex` (inclusive) to `toIndex` (exclusive).
*
* Dispatches to the `slice` method of the third argument, if present.
*
* @func
* @memberOf R
* @since v0.1.4
* @category List
* @sig Number -> Number -> [a] -> [a]
* @sig Number -> Number -> String -> String
* @param {Number} fromIndex The start index (inclusive).
* @param {Number} toIndex The end index (exclusive).
* @param {*} list
* @return {*}
* @example
*
*      R.slice(1, 3, ['a', 'b', 'c', 'd']);        //=> ['b', 'c']
*      R.slice(1, Infinity, ['a', 'b', 'c', 'd']); //=> ['b', 'c', 'd']
*      R.slice(0, -1, ['a', 'b', 'c', 'd']);       //=> ['a', 'b', 'c']
*      R.slice(-3, -1, ['a', 'b', 'c', 'd']);      //=> ['b', 'c']
*      R.slice(0, 3, 'ramda');                     //=> 'ram'
*/
var slice = /*#__PURE__*/ _curry3(/*#__PURE__*/ _checkForMethod("slice", function slice(fromIndex, toIndex, list) {
	return Array.prototype.slice.call(list, fromIndex, toIndex);
}));
//#endregion
//#region node_modules/ramda/es/tail.js
/**
* Returns all but the first element of the given list or string (or object
* with a `tail` method).
*
* Dispatches to the `slice` method of the first argument, if present.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig [a] -> [a]
* @sig String -> String
* @param {*} list
* @return {*}
* @see R.head, R.init, R.last
* @example
*
*      R.tail([1, 2, 3]);  //=> [2, 3]
*      R.tail([1, 2]);     //=> [2]
*      R.tail([1]);        //=> []
*      R.tail([]);         //=> []
*
*      R.tail('abc');  //=> 'bc'
*      R.tail('ab');   //=> 'b'
*      R.tail('a');    //=> ''
*      R.tail('');     //=> ''
*/
var tail = /*#__PURE__*/ _curry1(/*#__PURE__*/ _checkForMethod("tail", /*#__PURE__*/ slice(1, Infinity)));
//#endregion
//#region node_modules/ramda/es/pipe.js
/**
* Performs left-to-right function composition. The first argument may have
* any arity; the remaining arguments must be unary.
*
* In some libraries this function is named `sequence`.
*
* **Note:** The result of pipe is not automatically curried.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Function
* @sig (((a, b, ..., n) -> o), (o -> p), ..., (x -> y), (y -> z)) -> ((a, b, ..., n) -> z)
* @param {...Function} functions
* @return {Function}
* @see R.compose
* @example
*
*      const f = R.pipe(Math.pow, R.negate, R.inc);
*
*      f(3, 4); // -(3^4) + 1
* @symb R.pipe(f, g, h)(a, b) = h(g(f(a, b)))
* @symb R.pipe(f, g, h)(a)(b) = h(g(f(a)))(b)
*/
function pipe() {
	if (arguments.length === 0) throw new Error("pipe requires at least one argument");
	return _arity(arguments[0].length, reduce(_pipe, arguments[0], tail(arguments)));
}
//#endregion
//#region node_modules/ramda/es/reverse.js
/**
* Returns a new list or string with the elements or characters in reverse
* order.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig [a] -> [a]
* @sig String -> String
* @param {Array|String} list
* @return {Array|String}
* @example
*
*      R.reverse([1, 2, 3]);  //=> [3, 2, 1]
*      R.reverse([1, 2]);     //=> [2, 1]
*      R.reverse([1]);        //=> [1]
*      R.reverse([]);         //=> []
*
*      R.reverse('abc');      //=> 'cba'
*      R.reverse('ab');       //=> 'ba'
*      R.reverse('a');        //=> 'a'
*      R.reverse('');         //=> ''
*/
var reverse = /*#__PURE__*/ _curry1(function reverse(list) {
	return _isString(list) ? list.split("").reverse().join("") : Array.prototype.slice.call(list, 0).reverse();
});
//#endregion
//#region node_modules/ramda/es/compose.js
/**
* Performs right-to-left function composition. The last argument may have
* any arity; the remaining arguments must be unary.
*
* **Note:** The result of compose is not automatically curried.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Function
* @sig ((y -> z), (x -> y), ..., (o -> p), ((a, b, ..., n) -> o)) -> ((a, b, ..., n) -> z)
* @param {...Function} ...functions The functions to compose
* @return {Function}
* @see R.pipe
* @example
*
*      const classyGreeting = (firstName, lastName) => "The name's " + lastName + ", " + firstName + " " + lastName
*      const yellGreeting = R.compose(R.toUpper, classyGreeting);
*      yellGreeting('James', 'Bond'); //=> "THE NAME'S BOND, JAMES BOND"
*
*      R.compose(Math.abs, R.add(1), R.multiply(2))(-4) //=> 7
*
* @symb R.compose(f, g, h)(a, b) = f(g(h(a, b)))
* @symb R.compose(f, g, h)(a)(b) = f(g(h(a)))(b)
*/
function compose() {
	if (arguments.length === 0) throw new Error("compose requires at least one argument");
	return pipe.apply(this, reverse(arguments));
}
//#endregion
//#region node_modules/ramda/es/internal/_identity.js
function _identity(x) {
	return x;
}
//#endregion
//#region node_modules/ramda/es/identity.js
/**
* A function that does nothing but return the parameter supplied to it. Good
* as a default or placeholder function.
*
* @func
* @memberOf R
* @since v0.1.0
* @category Function
* @sig a -> a
* @param {*} x The value to return.
* @return {*} The input value, `x`.
* @example
*
*      R.identity(1); //=> 1
*
*      const obj = {};
*      R.identity(obj) === obj; //=> true
* @symb R.identity(a) = a
*/
var identity = /*#__PURE__*/ _curry1(_identity);
//#endregion
//#region node_modules/ramda/es/concat.js
/**
* Returns the result of concatenating the given lists or strings.
*
* Note: `R.concat` expects both arguments to be of the same type,
* unlike the native `Array.prototype.concat` method. It will throw
* an error if you `concat` an Array with a non-Array value.
*
* Dispatches to the `concat` method of the first argument, if present.
* Can also concatenate two members of a [fantasy-land
* compatible semigroup](https://github.com/fantasyland/fantasy-land#semigroup).
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig [a] -> [a] -> [a]
* @sig String -> String -> String
* @param {Array|String} firstList The first list
* @param {Array|String} secondList The second list
* @return {Array|String} A list consisting of the elements of `firstList` followed by the elements of
* `secondList`.
*
* @example
*
*      R.concat('ABC', 'DEF'); // 'ABCDEF'
*      R.concat([4, 5, 6], [1, 2, 3]); //=> [4, 5, 6, 1, 2, 3]
*      R.concat([], []); //=> []
*/
var concat = /*#__PURE__*/ _curry2(function concat(a, b) {
	if (_isArray_default(a)) {
		if (_isArray_default(b)) return a.concat(b);
		throw new TypeError(toString(b) + " is not an array");
	}
	if (_isString(a)) {
		if (_isString(b)) return a + b;
		throw new TypeError(toString(b) + " is not a string");
	}
	if (a != null && _isFunction(a["fantasy-land/concat"])) return a["fantasy-land/concat"](b);
	if (a != null && _isFunction(a.concat)) return a.concat(b);
	throw new TypeError(toString(a) + " does not have a method named \"concat\" or \"fantasy-land/concat\"");
});
//#endregion
//#region node_modules/ramda/es/cond.js
/**
* Returns a function, `fn`, which encapsulates `if/else, if/else, ...` logic.
* `R.cond` takes a list of [predicate, transformer] pairs. All of the arguments
* to `fn` are applied to each of the predicates in turn until one returns a
* "truthy" value, at which point `fn` returns the result of applying its
* arguments to the corresponding transformer. If none of the predicates
* matches, `fn` returns undefined.
*
* **Please note**: This is not a direct substitute for a `switch` statement.
* Remember that both elements of every pair passed to `cond` are *functions*,
* and `cond` returns a function.
*
* @func
* @memberOf R
* @since v0.6.0
* @category Logic
* @sig [[(*... -> Boolean),(*... -> *)]] -> (*... -> *)
* @param {Array} pairs A list of [predicate, transformer]
* @return {Function}
* @see R.ifElse, R.unless, R.when
* @example
*
*      const fn = R.cond([
*        [R.equals(0),   R.always('water freezes at 0°C')],
*        [R.equals(100), R.always('water boils at 100°C')],
*        [R.T,           temp => 'nothing special happens at ' + temp + '°C']
*      ]);
*      fn(0); //=> 'water freezes at 0°C'
*      fn(50); //=> 'nothing special happens at 50°C'
*      fn(100); //=> 'water boils at 100°C'
*/
var cond = /*#__PURE__*/ _curry1(function cond(pairs) {
	return _arity(reduce(max, 0, map(function(pair) {
		return pair[0].length;
	}, pairs)), function() {
		var idx = 0;
		while (idx < pairs.length) {
			if (pairs[idx][0].apply(this, arguments)) return pairs[idx][1].apply(this, arguments);
			idx += 1;
		}
	});
});
//#endregion
//#region node_modules/ramda/es/flatten.js
/**
* Returns a new list by pulling every item out of it (and all its sub-arrays)
* and putting them in a new array, depth-first.
*
* @func
* @memberOf R
* @since v0.1.0
* @category List
* @sig [a] -> [b]
* @param {Array} list The array to consider.
* @return {Array} The flattened list.
* @see R.unnest
* @example
*
*      R.flatten([1, 2, [3, 4], 5, [6, [7, 8, [9, [10, 11], 12]]]]);
*      //=> [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
*/
var flatten = /*#__PURE__*/ _curry1(/*#__PURE__*/ _makeFlat(true));
//#endregion
//#region node_modules/ramda/es/ifElse.js
/**
* Creates a function that will process either the `onTrue` or the `onFalse`
* function depending upon the result of the `condition` predicate.
*
* Note that `ifElse` takes its arity from the longest of the three functions passed to it.
*
* @func
* @memberOf R
* @since v0.8.0
* @category Logic
* @sig (*... -> Boolean) -> (*... -> *) -> (*... -> *) -> (*... -> *)
* @param {Function} condition A predicate function
* @param {Function} onTrue A function to invoke when the `condition` evaluates to a truthy value.
* @param {Function} onFalse A function to invoke when the `condition` evaluates to a falsy value.
* @return {Function} A new function that will process either the `onTrue` or the `onFalse`
*                    function depending upon the result of the `condition` predicate.
* @see R.unless, R.when, R.cond
* @example
*
*      const incCount = R.ifElse(
*        R.has('count'),
*        R.over(R.lensProp('count'), R.inc),
*        R.assoc('count', 1)
*      );
*      incCount({ count: 1 }); //=> { count: 2 }
*      incCount({});           //=> { count: 1 }
*/
var ifElse = /*#__PURE__*/ _curry3(function ifElse(condition, onTrue, onFalse) {
	return curryN(Math.max(condition.length, onTrue.length, onFalse.length), function _ifElse() {
		return condition.apply(this, arguments) ? onTrue.apply(this, arguments) : onFalse.apply(this, arguments);
	});
});
//#endregion
//#region node_modules/ramda/es/includes.js
/**
* Returns `true` if the specified value is equal, in [`R.equals`](#equals)
* terms, to at least one element of the given list; `false` otherwise.
* Also works with strings.
*
* @func
* @memberOf R
* @since v0.26.0
* @category List
* @sig a -> [a] -> Boolean
* @param {Object} a The item to compare against.
* @param {Array} list The array to consider.
* @return {Boolean} `true` if an equivalent item is in the list, `false` otherwise.
* @see R.any
* @example
*
*      R.includes(3, [1, 2, 3]); //=> true
*      R.includes(4, [1, 2, 3]); //=> false
*      R.includes({ name: 'Fred' }, [{ name: 'Fred' }]); //=> true
*      R.includes([42], [[42]]); //=> true
*      R.includes('ba', 'banana'); //=>true
*/
var includes = /*#__PURE__*/ _curry2(_includes);
//#endregion
//#region node_modules/ramda/es/internal/_objectAssign.js
function _objectAssign(target) {
	if (target == null) throw new TypeError("Cannot convert undefined or null to object");
	var output = Object(target);
	var idx = 1;
	var length = arguments.length;
	while (idx < length) {
		var source = arguments[idx];
		if (source != null) {
			for (var nextKey in source) if (_has(nextKey, source)) output[nextKey] = source[nextKey];
		}
		idx += 1;
	}
	return output;
}
var _objectAssign_default = typeof Object.assign === "function" ? Object.assign : _objectAssign;
//#endregion
//#region node_modules/ramda/es/is.js
/**
* See if an object (i.e. `val`) is an instance of the supplied constructor. This
* function will check up the inheritance chain, if any.
* If `val` was created using `Object.create`, `R.is(Object, val) === true`.
*
* @func
* @memberOf R
* @since v0.3.0
* @category Type
* @sig (* -> {*}) -> a -> Boolean
* @param {Object} ctor A constructor
* @param {*} val The value to test
* @return {Boolean}
* @example
*
*      R.is(Object, {}); //=> true
*      R.is(Number, 1); //=> true
*      R.is(Object, 1); //=> false
*      R.is(String, 's'); //=> true
*      R.is(String, new String('')); //=> true
*      R.is(Object, new String('')); //=> true
*      R.is(Object, 's'); //=> false
*      R.is(Number, {}); //=> false
*/
var is = /*#__PURE__*/ _curry2(function is(Ctor, val) {
	return val instanceof Ctor || val != null && (val.constructor === Ctor || Ctor.name === "Object" && typeof val === "object");
});
//#endregion
//#region node_modules/ramda/es/lens.js
/**
* Returns a lens for the given getter and setter functions. The getter "gets"
* the value of the focus; the setter "sets" the value of the focus. The setter
* should not mutate the data structure.
*
* @func
* @memberOf R
* @since v0.8.0
* @category Object
* @typedefn Lens s a = Functor f => (a -> f a) -> s -> f s
* @sig (s -> a) -> ((a, s) -> s) -> Lens s a
* @param {Function} getter
* @param {Function} setter
* @return {Lens}
* @see R.view, R.set, R.over, R.lensIndex, R.lensProp
* @example
*
*      const xLens = R.lens(R.prop('x'), R.assoc('x'));
*
*      R.view(xLens, {x: 1, y: 2});            //=> 1
*      R.set(xLens, 4, {x: 1, y: 2});          //=> {x: 4, y: 2}
*      R.over(xLens, R.negate, {x: 1, y: 2});  //=> {x: -1, y: 2}
*/
var lens = /*#__PURE__*/ _curry2(function lens(getter, setter) {
	return function(toFunctorFn) {
		return function(target) {
			return map(function(focus) {
				return setter(focus, target);
			}, toFunctorFn(getter(target)));
		};
	};
});
//#endregion
//#region node_modules/ramda/es/update.js
/**
* Returns a new copy of the array with the element at the provided index
* replaced with the given value.
*
* When `idx < -list.length || idx >= list.length`, the original list is returned.
*
* @func
* @memberOf R
* @since v0.14.0
* @category List
* @sig Number -> a -> [a] -> [a]
* @param {Number} idx The index to update.
* @param {*} x The value to exist at the given index of the returned array.
* @param {Array|Arguments} list The source array-like object to be updated.
* @return {Array} A copy of `list` with the value at index `idx` replaced with `x`.
* @see R.adjust
* @example
*
*      R.update(1, '_', ['a', 'b', 'c']);      //=> ['a', '_', 'c']
*      R.update(-1, '_', ['a', 'b', 'c']);     //=> ['a', 'b', '_']
*
*      // out-of-range returns original list
*      R.update(3, '_', ['a', 'b', 'c']);      //=> ['a', 'b', 'c']
*      R.update(-4, '_', ['a', 'b', 'c']);     //=> ['a', 'b', 'c']
* @symb R.update(-1, a, [b, c]) = [b, a]
* @symb R.update(0, a, [b, c]) = [a, c]
* @symb R.update(1, a, [b, c]) = [b, a]
*/
var update = /*#__PURE__*/ _curry3(function update(idx, x, list) {
	return adjust(idx, always(x), list);
});
//#endregion
//#region node_modules/ramda/es/internal/_path.js
function _path(pathAr, obj) {
	var val = obj;
	for (var i = 0; i < pathAr.length; i += 1) {
		if (val == null) return;
		var p = pathAr[i];
		if (_isInteger_default(p)) val = _nth(p, val);
		else val = val[p];
	}
	return val;
}
//#endregion
//#region node_modules/ramda/es/lensPath.js
/**
* Returns a lens whose focus is the specified path.
*
* @func
* @memberOf R
* @since v0.19.0
* @category Object
* @typedefn Idx = String | Int | Symbol
* @typedefn Lens s a = Functor f => (a -> f a) -> s -> f s
* @sig [Idx] -> Lens s a
* @param {Array} path The path to use.
* @return {Lens}
* @see R.view, R.set, R.over
* @example
*
*      const xHeadYLens = R.lensPath(['x', 0, 'y']);
*
*      R.view(xHeadYLens, {x: [{y: 2, z: 3}, {y: 4, z: 5}]});
*      //=> 2
*      R.set(xHeadYLens, 1, {x: [{y: 2, z: 3}, {y: 4, z: 5}]});
*      //=> {x: [{y: 1, z: 3}, {y: 4, z: 5}]}
*      R.over(xHeadYLens, R.negate, {x: [{y: 2, z: 3}, {y: 4, z: 5}]});
*      //=> {x: [{y: -2, z: 3}, {y: 4, z: 5}]}
*/
var lensPath = /*#__PURE__*/ _curry1(function lensPath(p) {
	return lens(function(val) {
		return _path(p, val);
	}, assocPath(p));
});
//#endregion
//#region node_modules/ramda/es/lensProp.js
/**
* Returns a lens whose focus is the specified property.
*
* @func
* @memberOf R
* @since v0.14.0
* @category Object
* @typedefn Lens s a = Functor f => (a -> f a) -> s -> f s
* @sig String -> Lens s a
* @param {String} k
* @return {Lens}
* @see R.view, R.set, R.over
* @example
*
*      const xLens = R.lensProp('x');
*
*      R.view(xLens, {x: 1, y: 2});            //=> 1
*      R.set(xLens, 4, {x: 1, y: 2});          //=> {x: 4, y: 2}
*      R.over(xLens, R.negate, {x: 1, y: 2});  //=> {x: -1, y: 2}
*/
var lensProp = /*#__PURE__*/ _curry1(function lensProp(k) {
	return lens(prop(k), assoc(k));
});
//#endregion
//#region node_modules/ramda/es/mergeRight.js
/**
* Create a new object with the own properties of the first object merged with
* the own properties of the second object. If a key exists in both objects,
* the value from the second object will be used.
*
* @func
* @memberOf R
* @since v0.26.0
* @category Object
* @sig {k: v} -> {k: v} -> {k: v}
* @param {Object} l
* @param {Object} r
* @return {Object}
* @see R.mergeLeft, R.mergeDeepRight, R.mergeWith, R.mergeWithKey
* @example
*
*      R.mergeRight({ 'name': 'fred', 'age': 10 }, { 'age': 40 });
*      //=> { 'name': 'fred', 'age': 40 }
*
*      const withDefaults = R.mergeRight({x: 0, y: 0});
*      withDefaults({y: 2}); //=> {x: 0, y: 2}
* @symb R.mergeRight(a, b) = {...a, ...b}
*/
var mergeRight = /*#__PURE__*/ _curry2(function mergeRight(l, r) {
	return _objectAssign_default({}, l, r);
});
//#endregion
//#region node_modules/ramda/es/over.js
var Identity = function(x) {
	return {
		value: x,
		map: function(f) {
			return Identity(f(x));
		}
	};
};
/**
* Returns the result of "setting" the portion of the given data structure
* focused by the given lens to the result of applying the given function to
* the focused value.
*
* @func
* @memberOf R
* @since v0.16.0
* @category Object
* @typedefn Lens s a = Functor f => (a -> f a) -> s -> f s
* @sig Lens s a -> (a -> a) -> s -> s
* @param {Lens} lens
* @param {*} v
* @param {*} x
* @return {*}
* @see R.view, R.set, R.lens, R.lensIndex, R.lensProp, R.lensPath
* @example
*
*      const headLens = R.lensIndex(0);
*
*      R.over(headLens, R.toUpper, ['foo', 'bar', 'baz']); //=> ['FOO', 'bar', 'baz']
*/
var over = /*#__PURE__*/ _curry3(function over(lens, f, x) {
	return lens(function(y) {
		return Identity(f(y));
	})(x).value;
});
//#endregion
//#region node_modules/ramda/es/propEq.js
/**
* Returns `true` if the specified object property is equal, in
* [`R.equals`](#equals) terms, to the given value; `false` otherwise.
* You can test multiple properties with [`R.whereEq`](#whereEq),
* and test nested path property with [`R.pathEq`](#pathEq).
*
* @func
* @memberOf R
* @since v0.1.0
* @category Relation
* @sig a -> String -> Object -> Boolean
* @param {*} val The value to compare the property with
* @param {String} name the specified object property's key
* @param {*} obj The object to check the property in
* @return {Boolean} `true` if the value equals the specified object property,
*         `false` otherwise.
* @see R.whereEq, R.pathEq, R.propSatisfies, R.equals
* @example
*
*      const abby = {name: 'Abby', age: 7, hair: 'blond'};
*      const fred = {name: 'Fred', age: 12, hair: 'brown'};
*      const rusty = {name: 'Rusty', age: 10, hair: 'brown'};
*      const alois = {name: 'Alois', age: 15, disposition: 'surly'};
*      const kids = [abby, fred, rusty, alois];
*      const hasBrownHair = R.propEq('brown', 'hair');
*      R.filter(hasBrownHair, kids); //=> [fred, rusty]
*/
var propEq = /*#__PURE__*/ _curry3(function propEq(val, name, obj) {
	return equals(val, prop(name, obj));
});
//#endregion
//#region node_modules/ramda/es/times.js
/**
* Calls an input function `n` times, returning an array containing the results
* of those function calls.
*
* `fn` is passed one argument: The current value of `n`, which begins at `0`
* and is gradually incremented to `n - 1`.
*
* @func
* @memberOf R
* @since v0.2.3
* @category List
* @sig (Number -> a) -> Number -> [a]
* @param {Function} fn The function to invoke. Passed one argument, the current value of `n`.
* @param {Number} n A value between `0` and `n - 1`. Increments after each function call.
* @return {Array} An array containing the return values of all calls to `fn`.
* @see R.repeat
* @example
*
*      R.times(R.identity, 5); //=> [0, 1, 2, 3, 4]
* @symb R.times(f, 0) = []
* @symb R.times(f, 1) = [f(0)]
* @symb R.times(f, 2) = [f(0), f(1)]
*/
var times = /*#__PURE__*/ _curry2(function times(fn, n) {
	var len = Number(n);
	if (len < 0 || isNaN(len)) throw new RangeError("n must be a non-negative number");
	var idx = 0;
	var list = Array(len);
	while (idx < len) {
		list[idx] = fn(idx);
		idx += 1;
	}
	return list;
});
//#endregion
//#region node_modules/ramda/es/repeat.js
/**
* Returns a fixed list of size `n` containing a specified identical value.
*
* @func
* @memberOf R
* @since v0.1.1
* @category List
* @sig a -> n -> [a]
* @param {*} value The value to repeat.
* @param {Number} n The desired size of the output list.
* @return {Array} A new array containing `n` `value`s.
* @see R.times
* @example
*
*      R.repeat('hi', 5); //=> ['hi', 'hi', 'hi', 'hi', 'hi']
*
*      const obj = {};
*      const repeatedObjs = R.repeat(obj, 5); //=> [{}, {}, {}, {}, {}]
*      repeatedObjs[0] === repeatedObjs[1]; //=> true
* @symb R.repeat(a, 0) = []
* @symb R.repeat(a, 1) = [a]
* @symb R.repeat(a, 2) = [a, a]
*/
var repeat = /*#__PURE__*/ _curry2(function repeat(value, n) {
	return times(always(value), n);
});
//#endregion
//#region node_modules/ramda/es/splitEvery.js
/**
* Splits a collection into slices of the specified length.
*
* @func
* @memberOf R
* @since v0.16.0
* @category List
* @sig Number -> [a] -> [[a]]
* @sig Number -> String -> [String]
* @param {Number} n
* @param {Array} list
* @return {Array}
* @example
*
*      R.splitEvery(3, [1, 2, 3, 4, 5, 6, 7]); //=> [[1, 2, 3], [4, 5, 6], [7]]
*      R.splitEvery(3, 'foobarbaz'); //=> ['foo', 'bar', 'baz']
*/
var splitEvery = /*#__PURE__*/ _curry2(function splitEvery(n, list) {
	if (n <= 0) throw new Error("First argument to splitEvery must be a positive integer");
	var result = [];
	var idx = 0;
	while (idx < list.length) result.push(slice(idx, idx += n, list));
	return result;
});
//#endregion
//#region node_modules/ramda/es/unless.js
/**
* Tests the final argument by passing it to the given predicate function. If
* the predicate is not satisfied, the function will return the result of
* calling the `whenFalseFn` function with the same argument. If the predicate
* is satisfied, the argument is returned as is.
*
* @func
* @memberOf R
* @since v0.18.0
* @category Logic
* @sig (a -> Boolean) -> (a -> b) -> a -> a | b
* @param {Function} pred        A predicate function
* @param {Function} whenFalseFn A function to invoke when the `pred` evaluates
*                               to a falsy value.
* @param {*}        x           An object to test with the `pred` function and
*                               pass to `whenFalseFn` if necessary.
* @return {*} Either `x` or the result of applying `x` to `whenFalseFn`.
* @see R.ifElse, R.when, R.cond
* @example
*
*      let safeInc = R.unless(R.isNil, R.inc);
*      safeInc(null); //=> null
*      safeInc(1); //=> 2
*/
var unless = /*#__PURE__*/ _curry3(function unless(pred, whenFalseFn, x) {
	return pred(x) ? x : whenFalseFn(x);
});
//#endregion
//#region src/tetris/rotate.ts
const rotateCell = (size, { val, idx }) => {
	const row = Math.floor(idx / size);
	const col = idx - row * size;
	return {
		val,
		idx: size - 1 - row + col * size
	};
};
const rotate$1 = (cells) => {
	const size = Math.sqrt(cells.length);
	return cells.map((cell) => rotateCell(size, cell));
};
//#endregion
//#region src/tetris/shapes.ts
const toCells = (matrix) => matrix.map((val, idx) => ({
	val,
	idx
}));
const withCells = (def) => ({
	color: def.color,
	shape: toCells(def.shape)
});
var shapes_default = map(withCells, {
	I: {
		color: "cyan",
		shape: [
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0
		]
	},
	J: {
		color: "blue",
		shape: [
			0,
			0,
			0,
			1,
			1,
			1,
			0,
			0,
			1
		]
	},
	L: {
		color: "orange",
		shape: [
			0,
			0,
			0,
			1,
			1,
			1,
			1,
			0,
			0
		]
	},
	O: {
		color: "yellow",
		shape: [
			1,
			1,
			1,
			1
		]
	},
	S: {
		color: "green",
		shape: [
			0,
			0,
			0,
			0,
			1,
			1,
			1,
			1,
			0
		]
	},
	T: {
		color: "purple",
		shape: [
			0,
			0,
			0,
			1,
			1,
			1,
			0,
			1,
			0
		]
	},
	Z: {
		color: "red",
		shape: [
			0,
			0,
			0,
			1,
			1,
			0,
			0,
			1,
			1
		]
	}
});
//#endregion
//#region src/tetris/tetris.ts
const shapesArray = values(shapes_default);
const createBlock = (shapeName, x, y = 0) => {
	const template = shapes_default[shapeName];
	const block = clone(template);
	const size = Math.sqrt(block.shape.length);
	block.x = x ?? Math.round((12 - size) / 2);
	block.y = y;
	return block;
};
const randomShape = () => {
	const shapeName = [
		"I",
		"J",
		"L",
		"O",
		"S",
		"T",
		"Z"
	][Math.floor(Math.random() * shapesArray.length)];
	return createBlock(shapeName);
};
const withBlock = (state, shapeName, x, y = 0) => mergeRight(state, { block: createBlock(shapeName, x, y) });
const createAction = (type) => () => ({
	type,
	payload: {}
});
const emptyBlock = {
	shape: [],
	color: "",
	x: 0,
	y: 0
};
const initialState = {
	board: repeat(0, 240),
	counter: 0,
	gamespeed: 12,
	score: 0,
	block: emptyBlock,
	paused: false,
	gameover: false
};
const tick = createAction(ActionType.TICK);
const moveLeft = createAction(ActionType.LEFT);
const moveRight = createAction(ActionType.RIGHT);
const rotate = createAction(ActionType.ROTATE);
const moveDown = createAction(ActionType.DOWN);
const pause = createAction(ActionType.PAUSE);
const resume = createAction(ActionType.RESUME);
const restart = createAction(ActionType.RESTART);
const getPosition = curry((size, x, y, idx) => {
	const _row = Math.floor(idx / size);
	const row = y + _row;
	const col = x + idx - _row * size;
	return {
		row,
		col,
		newIdx: row * 12 + col
	};
});
const validityReducer = curry((size, board, block, memo, { val, idx }) => {
	if (!memo || !val) return memo;
	const { col, newIdx } = getPosition(size, block.x, block.y, idx);
	if (col < 0) return false;
	if (col >= 12) return false;
	return board[newIdx] === 0;
});
const isValid = (board, block) => {
	return reduce(validityReducer(Math.sqrt(block.shape.length), board, block), true, block.shape);
};
const markRow = unless(includes(0), always(repeat(HIGHLIGHT_COLOUR, 12)));
const counterLens = lensProp("counter");
const scoreLens = lensProp("score");
const blockXLens = lensPath(["block", "x"]);
const blockYLens = lensPath(["block", "y"]);
const blockShapeLens = lensPath(["block", "shape"]);
const boardLens = lensProp("board");
const blockLens = lensProp("block");
const incrementGameCounter = over(counterLens, add(1));
const handleMoveLeft = over(blockXLens, add(-1));
const handleMoveRight = over(blockXLens, add(1));
const handleMoveDown = over(blockYLens, add(1));
const handleRotate = over(blockShapeLens, rotate$1);
const handlePause = assoc("paused", true);
const handleResume = assoc("paused", false);
const handleRestart = always(initialState);
const incrementScore = over(scoreLens, add(1));
const addBlock = over(blockLens, randomShape);
const markRows = over(boardLens, compose(flatten, map(markRow), splitEvery(12)));
const reversedUpdate = curry((color, board, idx) => update(idx, color, board));
const mergeBoardAndBlock = ({ board, block }) => {
	const size = Math.sqrt(block.shape.length);
	return compose(reduce(reversedUpdate(block.color), board), pluck("newIdx"), map(getPosition(size, block.x, block.y)), pluck("idx"), reject(propEq(0, "val")))(block.shape);
};
const guardState = (fn) => (state) => {
	const newState = fn(state);
	if (isValid(newState.board, newState.block)) return newState;
	return state;
};
const moveBlocks = (state) => {
	const newState = handleMoveDown(state);
	if (isValid(newState.board, newState.block)) return newState;
	if (state.block.y === 0) return mergeRight(state, {
		paused: true,
		gameover: true
	});
	return mergeRight(state, {
		board: mergeBoardAndBlock(state),
		block: emptyBlock
	});
};
const clearRows = (state) => {
	const rows = splitEvery(12, state.board);
	const updatedRows = reject(includes(HIGHLIGHT_COLOUR), rows);
	const newRowsRequired = rows.length - updatedRows.length;
	if (!newRowsRequired) return state;
	return mergeRight(state, {
		board: compose(concat(repeat(0, newRowsRequired * 12)), flatten)(updatedRows),
		score: state.score + 25 ** newRowsRequired
	});
};
const skipIfEmptyBlock = ifElse(propEq(emptyBlock, "block"), identity);
const runIfEmptyBlock = ifElse(propEq(emptyBlock, "block"), ___default, identity);
const skipOnPaused = (handler) => (state, action) => state.paused ? state : handler(state, action);
const slow = (handler) => (state) => cond([
	[propEq(true, "paused"), identity],
	[(s) => s.counter % s.gamespeed === 0, handler],
	[T, identity]
])(state);
const createReducer = (start, spec) => {
	return (state = start, action) => cond([
		[is(Array), (handlers) => reduce((current, handler) => handler(current, action), state, handlers)],
		[is(Function), (handler) => handler(state, action)],
		[T, always(state)]
	])(spec[action.type]);
};
const reducer = createReducer(initialState, {
	[ActionType.LEFT]: guardState(handleMoveLeft),
	[ActionType.RIGHT]: guardState(handleMoveRight),
	[ActionType.DOWN]: guardState(handleMoveDown),
	[ActionType.ROTATE]: guardState(handleRotate),
	[ActionType.PAUSE]: handlePause,
	[ActionType.RESUME]: handleResume,
	[ActionType.RESTART]: handleRestart,
	[ActionType.TICK]: [
		skipOnPaused(incrementGameCounter),
		slow(skipIfEmptyBlock(moveBlocks)),
		slow(clearRows),
		slow(markRows),
		slow(runIfEmptyBlock(addBlock)),
		slow(incrementScore)
	]
});
//#endregion
export { ActionType, BOARD_HEIGHT, BOARD_WIDTH, HIGHLIGHT_COLOUR, addBlock, createBlock, emptyBlock, initialState, mergeBoardAndBlock, moveDown, moveLeft, moveRight, pause, reducer, restart, resume, rotate, tick, withBlock };

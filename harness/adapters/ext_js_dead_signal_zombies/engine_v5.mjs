/**
* @license
* Copyright 2010-2026 Three.js Authors
* SPDX-License-Identifier: MIT
*/
/**
* The skinned mesh shares the same world space as the skeleton.
*
* @type {string}
* @constant
*/
const AttachedBindMode = "attached";
/**
* The texture will simply repeat to infinity.
*
* @type {number}
* @constant
*/
const RepeatWrapping = 1e3;
/**
* The last pixel of the texture stretches to the edge of the mesh.
*
* @type {number}
* @constant
*/
const ClampToEdgeWrapping = 1001;
/**
* The texture will repeats to infinity, mirroring on each repeat.
*
* @type {number}
* @constant
*/
const MirroredRepeatWrapping = 1002;
/**
* Returns the value of the texture element that is nearest (in Manhattan distance)
* to the specified texture coordinates.
*
* @type {number}
* @constant
*/
const NearestFilter = 1003;
/**
* Returns the weighted average of the four texture elements that are closest to the specified
* texture coordinates, and can include items wrapped or repeated from other parts of a texture,
* depending on the values of `wrapS` and `wrapT`, and on the exact mapping.
*
* @type {number}
* @constant
*/
const LinearFilter = 1006;
/**
* Chooses the two mipmaps that most closely match the size of the pixel being textured and uses
* the `LinearFilter` criterion to produce a texture value from each mipmap. The final texture value
* is a weighted average of those two values.
*
* @type {number}
* @constant
*/
const LinearMipmapLinearFilter = 1008;
/**
* An unsigned byte data type for textures.
*
* @type {number}
* @constant
*/
const UnsignedByteType = 1009;
/**
* A float data type for textures.
*
* @type {number}
* @constant
*/
const FloatType = 1015;
/**
* Reads the red, green, blue and alpha components.
*
* @type {number}
* @constant
*/
const RGBAFormat = 1023;
/**
* Discards the green, blue and alpha components and reads just the red component.
*
* @type {number}
* @constant
*/
const RedFormat = 1028;
/**
* Discrete interpolation mode for keyframe tracks.
*
* @type {number}
* @constant
*/
const InterpolateDiscrete = 2300;
/**
* Linear interpolation mode for keyframe tracks.
*
* @type {number}
* @constant
*/
const InterpolateLinear = 2301;
/**
* Smooth interpolation mode for keyframe tracks.
*
* @type {number}
* @constant
*/
const InterpolateSmooth = 2302;
/**
* Bezier interpolation mode for keyframe tracks.
*
* Uses cubic Bezier curves with explicit 2D control points.
* Requires tangent data to be set on the track.
*
* @type {number}
* @constant
*/
const InterpolateBezier = 2303;
/**
* Zero curvature ending for animations.
*
* @type {number}
* @constant
*/
const ZeroCurvatureEnding = 2400;
/**
* Zero slope ending for animations.
*
* @type {number}
* @constant
*/
const ZeroSlopeEnding = 2401;
/**
* Wrap around ending for animations.
*
* @type {number}
* @constant
*/
const WrapAroundEnding = 2402;
/**
* sRGB color space.
*
* @type {string}
* @constant
*/
const SRGBColorSpace = "srgb";
/**
* sRGB-linear color space.
*
* @type {string}
* @constant
*/
const LinearSRGBColorSpace = "srgb-linear";
/**
* Linear transfer function.
*
* @type {string}
* @constant
*/
const LinearTransfer = "linear";
/**
* sRGB transfer function.
*
* @type {string}
* @constant
*/
const SRGBTransfer = "srgb";
/**
* Keeps the current value.
*
* @type {number}
* @constant
*/
const KeepStencilOp = 7680;
/**
* The contents are intended to be specified once by the application, and used many
* times as the source for drawing and image specification commands.
*
* @type {number}
* @constant
*/
const StaticDrawUsage = 35044;
/**
* WebGL coordinate system.
*
* @type {number}
* @constant
*/
const WebGLCoordinateSystem = 2e3;
/**
* This type represents mouse buttons and interaction types in context of controls.
*
* @typedef {Object} ConstantsMouse
* @property {number} MIDDLE - The left mouse button.
* @property {number} LEFT - The middle mouse button.
* @property {number} RIGHT - The right mouse button.
* @property {number} ROTATE - A rotate interaction.
* @property {number} DOLLY - A dolly interaction.
* @property {number} PAN - A pan interaction.
**/
/**
* This type represents touch interaction types in context of controls.
*
* @typedef {Object} ConstantsTouch
* @property {number} ROTATE - A rotate interaction.
* @property {number} PAN - A pan interaction.
* @property {number} DOLLY_PAN - The dolly-pan interaction.
* @property {number} DOLLY_ROTATE - A dolly-rotate interaction.
**/
/**
* This type represents the different timestamp query types.
*
* @typedef {Object} ConstantsTimestampQuery
* @property {string} COMPUTE - A `compute` timestamp query.
* @property {string} RENDER - A `render` timestamp query.
**/
/**
* Represents the different interpolation sampling types.
*
* @typedef {Object} ConstantsInterpolationSamplingType
* @property {string} PERSPECTIVE - Perspective-correct interpolation.
* @property {string} LINEAR - Linear interpolation.
* @property {string} FLAT - Flat interpolation.
*/
/**
* Represents the different interpolation sampling modes.
*
* @typedef {Object} ConstantsInterpolationSamplingMode
* @property {string} NORMAL - Normal sampling mode.
* @property {string} CENTROID - Centroid sampling mode.
* @property {string} SAMPLE - Sample-specific sampling mode.
* @property {string} FIRST - Flat interpolation using the first vertex.
* @property {string} EITHER - Flat interpolation using either vertex.
*/
/**
* Represents the refresh types of render objects.
*
* @typedef {Object} ConstantsRenderObjectRefreshType
* @property {number} NONE - No refresh required.
* @property {number} SHARED - Only shared uniform buffers require an update.
* @property {number} FULL - The render object requires a full refresh.
*/
/**
* Checks if an array contains values that require Uint32 representation.
*
* This function determines whether the array contains any values >= 65535,
* which would require a Uint32Array rather than a Uint16Array for proper storage.
* The function iterates from the end of the array, assuming larger values are
* typically located at the end.
*
* @private
* @param {Array<number>} array - The array to check.
* @return {boolean} True if the array contains values >= 65535, false otherwise.
*/
function arrayNeedsUint32(array) {
	for (let i = array.length - 1; i >= 0; --i) if (array[i] >= 65535) return true;
	return false;
}
/**
* Returns `true` if the given object is a typed array.
*
* @param {any} array - The object to check.
* @return {boolean} Whether the given object is a typed array.
*/
function isTypedArray(array) {
	return ArrayBuffer.isView(array) && !(array instanceof DataView);
}
/**
* Creates an XHTML element with the specified tag name.
*
* This function uses the XHTML namespace to create DOM elements,
* ensuring proper element creation in XML-based contexts.
*
* @private
* @param {string} name - The tag name of the element to create (e.g., 'canvas', 'div').
* @return {HTMLElement} The created XHTML element.
*/
function createElementNS(name) {
	return document.createElementNS("http://www.w3.org/1999/xhtml", name);
}
/**
* Internal cache for tracking warning messages to prevent duplicate warnings.
*
* @private
* @type {Object<string, boolean>}
*/
const _cache = {};
/**
* Logs an informational message with the 'THREE.' prefix.
*
* If a custom console function is set via setConsoleFunction(), it will be used
* instead of the native console.log. The first parameter is treated as the
* method name and is automatically prefixed with 'THREE.'.
*
* @param {...any} params - The message components. The first param is used as
*                          the method name and prefixed with 'THREE.'.
*/
function log(...params) {
	const message = "THREE." + params.shift();
	console.log(message, ...params);
}
/**
* Enhances log/warn/error messages related to TSL.
*
* @param {Array<any>} params - The original message parameters.
* @returns {Array<any>} The filtered and enhanced message parameters.
*/
function enhanceLogMessage(params) {
	const message = params[0];
	if (typeof message === "string" && message.startsWith("TSL:")) {
		const stackTrace = params[1];
		if (stackTrace && stackTrace.isStackTrace) params[0] += " " + stackTrace.getLocation();
		else params[1] = "Stack trace not available. Enable \"THREE.Node.captureStackTrace\" to capture stack traces.";
	}
	return params;
}
/**
* Logs a warning message with the 'THREE.' prefix.
*
* If a custom console function is set via setConsoleFunction(), it will be used
* instead of the native console.warn. The first parameter is treated as the
* method name and is automatically prefixed with 'THREE.'.
*
* @param {...any} params - The message components. The first param is used as
*                          the method name and prefixed with 'THREE.'.
*/
function warn(...params) {
	params = enhanceLogMessage(params);
	const message = "THREE." + params.shift();
	{
		const stackTrace = params[0];
		if (stackTrace && stackTrace.isStackTrace) console.warn(stackTrace.getError(message));
		else console.warn(message, ...params);
	}
}
/**
* Logs an error message with the 'THREE.' prefix.
*
* If a custom console function is set via setConsoleFunction(), it will be used
* instead of the native console.error. The first parameter is treated as the
* method name and is automatically prefixed with 'THREE.'.
*
* @param {...any} params - The message components. The first param is used as
*                          the method name and prefixed with 'THREE.'.
*/
function error(...params) {
	params = enhanceLogMessage(params);
	const message = "THREE." + params.shift();
	{
		const stackTrace = params[0];
		if (stackTrace && stackTrace.isStackTrace) console.error(stackTrace.getError(message));
		else console.error(message, ...params);
	}
}
/**
* Logs a warning message only once, preventing duplicate warnings.
*
* This function maintains an internal cache of warning messages and will only
* output each unique warning message once. Useful for warnings that may be
* triggered repeatedly but should only be shown to the user once.
*
* @param {...any} params - The warning message components.
*/
function warnOnce(...params) {
	const message = params.join(" ");
	if (message in _cache) return;
	_cache[message] = true;
	warn(...params);
}
/**
* This modules allows to dispatch event objects on custom JavaScript objects.
*
* Main repository: [eventdispatcher.js](https://github.com/mrdoob/eventdispatcher.js/)
*
* Code Example:
* ```js
* class Car extends EventDispatcher {
* 	start() {
*		this.dispatchEvent( { type: 'start', message: 'vroom vroom!' } );
*	}
*};
*
* // Using events with the custom object
* const car = new Car();
* car.addEventListener( 'start', function ( event ) {
* 	alert( event.message );
* } );
*
* car.start();
* ```
*/
var EventDispatcher = class {
	/**
	* Adds the given event listener to the given event type.
	*
	* @param {string} type - The type of event to listen to.
	* @param {Function} listener - The function that gets called when the event is fired.
	*/
	addEventListener(type, listener) {
		if (this._listeners === void 0) this._listeners = {};
		const listeners = this._listeners;
		if (listeners[type] === void 0) listeners[type] = [];
		if (listeners[type].indexOf(listener) === -1) listeners[type].push(listener);
	}
	/**
	* Returns `true` if the given event listener has been added to the given event type.
	*
	* @param {string} type - The type of event.
	* @param {Function} listener - The listener to check.
	* @return {boolean} Whether the given event listener has been added to the given event type.
	*/
	hasEventListener(type, listener) {
		const listeners = this._listeners;
		if (listeners === void 0) return false;
		return listeners[type] !== void 0 && listeners[type].indexOf(listener) !== -1;
	}
	/**
	* Removes the given event listener from the given event type.
	*
	* @param {string} type - The type of event.
	* @param {Function} listener - The listener to remove.
	*/
	removeEventListener(type, listener) {
		const listeners = this._listeners;
		if (listeners === void 0) return;
		const listenerArray = listeners[type];
		if (listenerArray !== void 0) {
			const index = listenerArray.indexOf(listener);
			if (index !== -1) listenerArray.splice(index, 1);
		}
	}
	/**
	* Dispatches an event object.
	*
	* @param {Object} event - The event that gets fired.
	*/
	dispatchEvent(event) {
		const listeners = this._listeners;
		if (listeners === void 0) return;
		const listenerArray = listeners[event.type];
		if (listenerArray !== void 0) {
			event.target = this;
			const array = listenerArray.slice(0);
			for (let i = 0, l = array.length; i < l; i++) array[i].call(this, event);
			event.target = null;
		}
	}
};
const _lut = [
	"00",
	"01",
	"02",
	"03",
	"04",
	"05",
	"06",
	"07",
	"08",
	"09",
	"0a",
	"0b",
	"0c",
	"0d",
	"0e",
	"0f",
	"10",
	"11",
	"12",
	"13",
	"14",
	"15",
	"16",
	"17",
	"18",
	"19",
	"1a",
	"1b",
	"1c",
	"1d",
	"1e",
	"1f",
	"20",
	"21",
	"22",
	"23",
	"24",
	"25",
	"26",
	"27",
	"28",
	"29",
	"2a",
	"2b",
	"2c",
	"2d",
	"2e",
	"2f",
	"30",
	"31",
	"32",
	"33",
	"34",
	"35",
	"36",
	"37",
	"38",
	"39",
	"3a",
	"3b",
	"3c",
	"3d",
	"3e",
	"3f",
	"40",
	"41",
	"42",
	"43",
	"44",
	"45",
	"46",
	"47",
	"48",
	"49",
	"4a",
	"4b",
	"4c",
	"4d",
	"4e",
	"4f",
	"50",
	"51",
	"52",
	"53",
	"54",
	"55",
	"56",
	"57",
	"58",
	"59",
	"5a",
	"5b",
	"5c",
	"5d",
	"5e",
	"5f",
	"60",
	"61",
	"62",
	"63",
	"64",
	"65",
	"66",
	"67",
	"68",
	"69",
	"6a",
	"6b",
	"6c",
	"6d",
	"6e",
	"6f",
	"70",
	"71",
	"72",
	"73",
	"74",
	"75",
	"76",
	"77",
	"78",
	"79",
	"7a",
	"7b",
	"7c",
	"7d",
	"7e",
	"7f",
	"80",
	"81",
	"82",
	"83",
	"84",
	"85",
	"86",
	"87",
	"88",
	"89",
	"8a",
	"8b",
	"8c",
	"8d",
	"8e",
	"8f",
	"90",
	"91",
	"92",
	"93",
	"94",
	"95",
	"96",
	"97",
	"98",
	"99",
	"9a",
	"9b",
	"9c",
	"9d",
	"9e",
	"9f",
	"a0",
	"a1",
	"a2",
	"a3",
	"a4",
	"a5",
	"a6",
	"a7",
	"a8",
	"a9",
	"aa",
	"ab",
	"ac",
	"ad",
	"ae",
	"af",
	"b0",
	"b1",
	"b2",
	"b3",
	"b4",
	"b5",
	"b6",
	"b7",
	"b8",
	"b9",
	"ba",
	"bb",
	"bc",
	"bd",
	"be",
	"bf",
	"c0",
	"c1",
	"c2",
	"c3",
	"c4",
	"c5",
	"c6",
	"c7",
	"c8",
	"c9",
	"ca",
	"cb",
	"cc",
	"cd",
	"ce",
	"cf",
	"d0",
	"d1",
	"d2",
	"d3",
	"d4",
	"d5",
	"d6",
	"d7",
	"d8",
	"d9",
	"da",
	"db",
	"dc",
	"dd",
	"de",
	"df",
	"e0",
	"e1",
	"e2",
	"e3",
	"e4",
	"e5",
	"e6",
	"e7",
	"e8",
	"e9",
	"ea",
	"eb",
	"ec",
	"ed",
	"ee",
	"ef",
	"f0",
	"f1",
	"f2",
	"f3",
	"f4",
	"f5",
	"f6",
	"f7",
	"f8",
	"f9",
	"fa",
	"fb",
	"fc",
	"fd",
	"fe",
	"ff"
];
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
/**
* Generate a [UUID](https://en.wikipedia.org/wiki/Universally_unique_identifier)
* (universally unique identifier).
*
* @return {string} The UUID.
*/
function generateUUID() {
	const d0 = Math.random() * 0xffffffff | 0;
	const d1 = Math.random() * 0xffffffff | 0;
	const d2 = Math.random() * 0xffffffff | 0;
	const d3 = Math.random() * 0xffffffff | 0;
	return (_lut[d0 & 255] + _lut[d0 >> 8 & 255] + _lut[d0 >> 16 & 255] + _lut[d0 >> 24 & 255] + "-" + _lut[d1 & 255] + _lut[d1 >> 8 & 255] + "-" + _lut[d1 >> 16 & 15 | 64] + _lut[d1 >> 24 & 255] + "-" + _lut[d2 & 63 | 128] + _lut[d2 >> 8 & 255] + "-" + _lut[d2 >> 16 & 255] + _lut[d2 >> 24 & 255] + _lut[d3 & 255] + _lut[d3 >> 8 & 255] + _lut[d3 >> 16 & 255] + _lut[d3 >> 24 & 255]).toLowerCase();
}
/**
* Clamps the given value between min and max.
*
* @param {number} value - The value to clamp.
* @param {number} min - The min value.
* @param {number} max - The max value.
* @return {number} The clamped value.
*/
function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
}
/**
* Computes the Euclidean modulo of the given parameters that
* is `( ( n % m ) + m ) % m`.
*
* @param {number} n - The first parameter.
* @param {number} m - The second parameter.
* @return {number} The Euclidean modulo.
*/
function euclideanModulo(n, m) {
	return (n % m + m) % m;
}
/**
* Returns a value linearly interpolated from two known points based on the given interval -
* `t = 0` will return `x` and `t = 1` will return `y`.
*
* @param {number} x - The start point
* @param {number} y - The end point.
* @param {number} t - The interpolation factor in the closed interval `[0, 1]`.
* @return {number} The interpolated value.
*/
function lerp(x, y, t) {
	return (1 - t) * x + t * y;
}
/**
* Denormalizes the given value according to the given typed array.
*
* @param {number} value - The value to denormalize.
* @param {TypedArray} array - The typed array that defines the data type of the value.
* @return {number} The denormalize (float) value in the range `[0,1]`.
*/
function denormalize(value, array) {
	switch (array.constructor) {
		case Float32Array: return value;
		case Uint32Array: return value / 0xffffffff;
		case Uint16Array: return value / 65535;
		case Uint8Array:
		case Uint8ClampedArray: return value / 255;
		case Int32Array: return Math.max(value / 0x7fffffff, -1);
		case Int16Array: return Math.max(value / 32767, -1);
		case Int8Array: return Math.max(value / 127, -1);
		default: throw new Error("THREE.MathUtils: Invalid component type.");
	}
}
/**
* Normalizes the given value according to the given typed array.
*
* @param {number} value - The float value in the range `[0,1]` to normalize.
* @param {TypedArray} array - The typed array that defines the data type of the value.
* @return {number} The normalize value.
*/
function normalize(value, array) {
	switch (array.constructor) {
		case Float32Array: return value;
		case Uint32Array: return Math.round(value * 0xffffffff);
		case Uint16Array: return Math.round(value * 65535);
		case Uint8Array:
		case Uint8ClampedArray: return Math.round(value * 255);
		case Int32Array: return Math.round(value * 0x7fffffff);
		case Int16Array: return Math.round(value * 32767);
		case Int8Array: return Math.round(value * 127);
		default: throw new Error("THREE.MathUtils: Invalid component type.");
	}
}
/**
* Class representing a 2D vector. A 2D vector is an ordered pair of numbers
* (labeled x and y), which can be used to represent a number of things, such as:
*
* - A point in 2D space (i.e. a position on a plane).
* - A direction and length across a plane. In three.js the length will
* always be the Euclidean distance(straight-line distance) from `(0, 0)` to `(x, y)`
* and the direction is also measured from `(0, 0)` towards `(x, y)`.
* - Any arbitrary ordered pair of numbers.
*
* There are other things a 2D vector can be used to represent, such as
* momentum vectors, complex numbers and so on, however these are the most
* common uses in three.js.
*
* Iterating through a vector instance will yield its components `(x, y)` in
* the corresponding order.
* ```js
* const a = new THREE.Vector2( 0, 1 );
*
* //no arguments; will be initialised to (0, 0)
* const b = new THREE.Vector2( );
*
* const d = a.distanceTo( b );
* ```
*/
var Vector2 = class Vector2 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Vector2.prototype.isVector2 = true;
	}
	/**
	* Constructs a new 2D vector.
	*
	* @param {number} [x=0] - The x value of this vector.
	* @param {number} [y=0] - The y value of this vector.
	*/
	constructor(x = 0, y = 0) {
		/**
		* The x value of this vector.
		*
		* @type {number}
		*/
		this.x = x;
		/**
		* The y value of this vector.
		*
		* @type {number}
		*/
		this.y = y;
	}
	/**
	* Alias for {@link Vector2#x}.
	*
	* @type {number}
	*/
	get width() {
		return this.x;
	}
	set width(value) {
		this.x = value;
	}
	/**
	* Alias for {@link Vector2#y}.
	*
	* @type {number}
	*/
	get height() {
		return this.y;
	}
	set height(value) {
		this.y = value;
	}
	/**
	* Sets the vector components.
	*
	* @param {number} x - The value of the x component.
	* @param {number} y - The value of the y component.
	* @return {Vector2} A reference to this vector.
	*/
	set(x, y) {
		this.x = x;
		this.y = y;
		return this;
	}
	/**
	* Sets the vector components to the same value.
	*
	* @param {number} scalar - The value to set for all vector components.
	* @return {Vector2} A reference to this vector.
	*/
	setScalar(scalar) {
		this.x = scalar;
		this.y = scalar;
		return this;
	}
	/**
	* Sets the vector's x component to the given value
	*
	* @param {number} x - The value to set.
	* @return {Vector2} A reference to this vector.
	*/
	setX(x) {
		this.x = x;
		return this;
	}
	/**
	* Sets the vector's y component to the given value
	*
	* @param {number} y - The value to set.
	* @return {Vector2} A reference to this vector.
	*/
	setY(y) {
		this.y = y;
		return this;
	}
	/**
	* Allows to set a vector component with an index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y.
	* @param {number} value - The value to set.
	* @return {Vector2} A reference to this vector.
	*/
	setComponent(index, value) {
		switch (index) {
			case 0:
				this.x = value;
				break;
			case 1:
				this.y = value;
				break;
			default: throw new Error("THREE.Vector2: index is out of range: " + index);
		}
		return this;
	}
	/**
	* Returns the value of the vector component which matches the given index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y.
	* @return {number} A vector component value.
	*/
	getComponent(index) {
		switch (index) {
			case 0: return this.x;
			case 1: return this.y;
			default: throw new Error("THREE.Vector2: index is out of range: " + index);
		}
	}
	/**
	* Returns a new vector with copied values from this instance.
	*
	* @return {Vector2} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this.x, this.y);
	}
	/**
	* Copies the values of the given vector to this instance.
	*
	* @param {Vector2} v - The vector to copy.
	* @return {Vector2} A reference to this vector.
	*/
	copy(v) {
		this.x = v.x;
		this.y = v.y;
		return this;
	}
	/**
	* Adds the given vector to this instance.
	*
	* @param {Vector2} v - The vector to add.
	* @return {Vector2} A reference to this vector.
	*/
	add(v) {
		this.x += v.x;
		this.y += v.y;
		return this;
	}
	/**
	* Adds the given scalar value to all components of this instance.
	*
	* @param {number} s - The scalar to add.
	* @return {Vector2} A reference to this vector.
	*/
	addScalar(s) {
		this.x += s;
		this.y += s;
		return this;
	}
	/**
	* Adds the given vectors and stores the result in this instance.
	*
	* @param {Vector2} a - The first vector.
	* @param {Vector2} b - The second vector.
	* @return {Vector2} A reference to this vector.
	*/
	addVectors(a, b) {
		this.x = a.x + b.x;
		this.y = a.y + b.y;
		return this;
	}
	/**
	* Adds the given vector scaled by the given factor to this instance.
	*
	* @param {Vector2} v - The vector.
	* @param {number} s - The factor that scales `v`.
	* @return {Vector2} A reference to this vector.
	*/
	addScaledVector(v, s) {
		this.x += v.x * s;
		this.y += v.y * s;
		return this;
	}
	/**
	* Subtracts the given vector from this instance.
	*
	* @param {Vector2} v - The vector to subtract.
	* @return {Vector2} A reference to this vector.
	*/
	sub(v) {
		this.x -= v.x;
		this.y -= v.y;
		return this;
	}
	/**
	* Subtracts the given scalar value from all components of this instance.
	*
	* @param {number} s - The scalar to subtract.
	* @return {Vector2} A reference to this vector.
	*/
	subScalar(s) {
		this.x -= s;
		this.y -= s;
		return this;
	}
	/**
	* Subtracts the given vectors and stores the result in this instance.
	*
	* @param {Vector2} a - The first vector.
	* @param {Vector2} b - The second vector.
	* @return {Vector2} A reference to this vector.
	*/
	subVectors(a, b) {
		this.x = a.x - b.x;
		this.y = a.y - b.y;
		return this;
	}
	/**
	* Multiplies the given vector with this instance.
	*
	* @param {Vector2} v - The vector to multiply.
	* @return {Vector2} A reference to this vector.
	*/
	multiply(v) {
		this.x *= v.x;
		this.y *= v.y;
		return this;
	}
	/**
	* Multiplies the given scalar value with all components of this instance.
	*
	* @param {number} scalar - The scalar to multiply.
	* @return {Vector2} A reference to this vector.
	*/
	multiplyScalar(scalar) {
		this.x *= scalar;
		this.y *= scalar;
		return this;
	}
	/**
	* Divides this instance by the given vector.
	*
	* @param {Vector2} v - The vector to divide.
	* @return {Vector2} A reference to this vector.
	*/
	divide(v) {
		this.x /= v.x;
		this.y /= v.y;
		return this;
	}
	/**
	* Divides this vector by the given scalar.
	*
	* @param {number} scalar - The scalar to divide.
	* @return {Vector2} A reference to this vector.
	*/
	divideScalar(scalar) {
		return this.multiplyScalar(1 / scalar);
	}
	/**
	* Multiplies this vector (with an implicit 1 as the 3rd component) by
	* the given 3x3 matrix.
	*
	* @param {Matrix3} m - The matrix to apply.
	* @return {Vector2} A reference to this vector.
	*/
	applyMatrix3(m) {
		const x = this.x, y = this.y;
		const e = m.elements;
		this.x = e[0] * x + e[3] * y + e[6];
		this.y = e[1] * x + e[4] * y + e[7];
		return this;
	}
	/**
	* If this vector's x or y value is greater than the given vector's x or y
	* value, replace that value with the corresponding min value.
	*
	* @param {Vector2} v - The vector.
	* @return {Vector2} A reference to this vector.
	*/
	min(v) {
		this.x = Math.min(this.x, v.x);
		this.y = Math.min(this.y, v.y);
		return this;
	}
	/**
	* If this vector's x or y value is less than the given vector's x or y
	* value, replace that value with the corresponding max value.
	*
	* @param {Vector2} v - The vector.
	* @return {Vector2} A reference to this vector.
	*/
	max(v) {
		this.x = Math.max(this.x, v.x);
		this.y = Math.max(this.y, v.y);
		return this;
	}
	/**
	* If this vector's x or y value is greater than the max vector's x or y
	* value, it is replaced by the corresponding value.
	* If this vector's x or y value is less than the min vector's x or y value,
	* it is replaced by the corresponding value.
	*
	* @param {Vector2} min - The minimum x and y values.
	* @param {Vector2} max - The maximum x and y values in the desired range.
	* @return {Vector2} A reference to this vector.
	*/
	clamp(min, max) {
		this.x = clamp(this.x, min.x, max.x);
		this.y = clamp(this.y, min.y, max.y);
		return this;
	}
	/**
	* If this vector's x or y values are greater than the max value, they are
	* replaced by the max value.
	* If this vector's x or y values are less than the min value, they are
	* replaced by the min value.
	*
	* @param {number} minVal - The minimum value the components will be clamped to.
	* @param {number} maxVal - The maximum value the components will be clamped to.
	* @return {Vector2} A reference to this vector.
	*/
	clampScalar(minVal, maxVal) {
		this.x = clamp(this.x, minVal, maxVal);
		this.y = clamp(this.y, minVal, maxVal);
		return this;
	}
	/**
	* If this vector's length is greater than the max value, it is replaced by
	* the max value.
	* If this vector's length is less than the min value, it is replaced by the
	* min value.
	*
	* @param {number} min - The minimum value the vector length will be clamped to.
	* @param {number} max - The maximum value the vector length will be clamped to.
	* @return {Vector2} A reference to this vector.
	*/
	clampLength(min, max) {
		const length = this.length();
		return this.divideScalar(length || 1).multiplyScalar(clamp(length, min, max));
	}
	/**
	* The components of this vector are rounded down to the nearest integer value.
	*
	* @return {Vector2} A reference to this vector.
	*/
	floor() {
		this.x = Math.floor(this.x);
		this.y = Math.floor(this.y);
		return this;
	}
	/**
	* The components of this vector are rounded up to the nearest integer value.
	*
	* @return {Vector2} A reference to this vector.
	*/
	ceil() {
		this.x = Math.ceil(this.x);
		this.y = Math.ceil(this.y);
		return this;
	}
	/**
	* The components of this vector are rounded to the nearest integer value
	*
	* @return {Vector2} A reference to this vector.
	*/
	round() {
		this.x = Math.round(this.x);
		this.y = Math.round(this.y);
		return this;
	}
	/**
	* The components of this vector are rounded towards zero (up if negative,
	* down if positive) to an integer value.
	*
	* @return {Vector2} A reference to this vector.
	*/
	roundToZero() {
		this.x = Math.trunc(this.x);
		this.y = Math.trunc(this.y);
		return this;
	}
	/**
	* Inverts this vector - i.e. sets x = -x and y = -y.
	*
	* @return {Vector2} A reference to this vector.
	*/
	negate() {
		this.x = -this.x;
		this.y = -this.y;
		return this;
	}
	/**
	* Calculates the dot product of the given vector with this instance.
	*
	* @param {Vector2} v - The vector to compute the dot product with.
	* @return {number} The result of the dot product.
	*/
	dot(v) {
		return this.x * v.x + this.y * v.y;
	}
	/**
	* Calculates the cross product of the given vector with this instance.
	*
	* @param {Vector2} v - The vector to compute the cross product with.
	* @return {number} The result of the cross product.
	*/
	cross(v) {
		return this.x * v.y - this.y * v.x;
	}
	/**
	* Computes the square of the Euclidean length (straight-line length) from
	* (0, 0) to (x, y). If you are comparing the lengths of vectors, you should
	* compare the length squared instead as it is slightly more efficient to calculate.
	*
	* @return {number} The square length of this vector.
	*/
	lengthSq() {
		return this.x * this.x + this.y * this.y;
	}
	/**
	* Computes the  Euclidean length (straight-line length) from (0, 0) to (x, y).
	*
	* @return {number} The length of this vector.
	*/
	length() {
		return Math.sqrt(this.x * this.x + this.y * this.y);
	}
	/**
	* Computes the Manhattan length of this vector.
	*
	* @return {number} The length of this vector.
	*/
	manhattanLength() {
		return Math.abs(this.x) + Math.abs(this.y);
	}
	/**
	* Converts this vector to a unit vector - that is, sets it equal to a vector
	* with the same direction as this one, but with a vector length of `1`.
	*
	* @return {Vector2} A reference to this vector.
	*/
	normalize() {
		return this.divideScalar(this.length() || 1);
	}
	/**
	* Computes the angle in radians of this vector with respect to the positive x-axis.
	*
	* @return {number} The angle in radians.
	*/
	angle() {
		return Math.atan2(-this.y, -this.x) + Math.PI;
	}
	/**
	* Returns the angle between the given vector and this instance in radians.
	*
	* @param {Vector2} v - The vector to compute the angle with.
	* @return {number} The angle in radians.
	*/
	angleTo(v) {
		const denominator = Math.sqrt(this.lengthSq() * v.lengthSq());
		if (denominator === 0) return Math.PI / 2;
		const theta = this.dot(v) / denominator;
		return Math.acos(clamp(theta, -1, 1));
	}
	/**
	* Computes the distance from the given vector to this instance.
	*
	* @param {Vector2} v - The vector to compute the distance to.
	* @return {number} The distance.
	*/
	distanceTo(v) {
		return Math.sqrt(this.distanceToSquared(v));
	}
	/**
	* Computes the squared distance from the given vector to this instance.
	* If you are just comparing the distance with another distance, you should compare
	* the distance squared instead as it is slightly more efficient to calculate.
	*
	* @param {Vector2} v - The vector to compute the squared distance to.
	* @return {number} The squared distance.
	*/
	distanceToSquared(v) {
		const dx = this.x - v.x, dy = this.y - v.y;
		return dx * dx + dy * dy;
	}
	/**
	* Computes the Manhattan distance from the given vector to this instance.
	*
	* @param {Vector2} v - The vector to compute the Manhattan distance to.
	* @return {number} The Manhattan distance.
	*/
	manhattanDistanceTo(v) {
		return Math.abs(this.x - v.x) + Math.abs(this.y - v.y);
	}
	/**
	* Sets this vector to a vector with the same direction as this one, but
	* with the specified length.
	*
	* @param {number} length - The new length of this vector.
	* @return {Vector2} A reference to this vector.
	*/
	setLength(length) {
		return this.normalize().multiplyScalar(length);
	}
	/**
	* Linearly interpolates between the given vector and this instance, where
	* alpha is the percent distance along the line - alpha = 0 will be this
	* vector, and alpha = 1 will be the given one.
	*
	* @param {Vector2} v - The vector to interpolate towards.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector2} A reference to this vector.
	*/
	lerp(v, alpha) {
		this.x += (v.x - this.x) * alpha;
		this.y += (v.y - this.y) * alpha;
		return this;
	}
	/**
	* Linearly interpolates between the given vectors, where alpha is the percent
	* distance along the line - alpha = 0 will be first vector, and alpha = 1 will
	* be the second one. The result is stored in this instance.
	*
	* @param {Vector2} v1 - The first vector.
	* @param {Vector2} v2 - The second vector.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector2} A reference to this vector.
	*/
	lerpVectors(v1, v2, alpha) {
		this.x = v1.x + (v2.x - v1.x) * alpha;
		this.y = v1.y + (v2.y - v1.y) * alpha;
		return this;
	}
	/**
	* Returns `true` if this vector is equal with the given one.
	*
	* @param {Vector2} v - The vector to test for equality.
	* @return {boolean} Whether this vector is equal with the given one.
	*/
	equals(v) {
		return v.x === this.x && v.y === this.y;
	}
	/**
	* Sets this vector's x value to be `array[ offset ]` and y
	* value to be `array[ offset + 1 ]`.
	*
	* @param {Array<number>} array - An array holding the vector component values.
	* @param {number} [offset=0] - The offset into the array.
	* @return {Vector2} A reference to this vector.
	*/
	fromArray(array, offset = 0) {
		this.x = array[offset];
		this.y = array[offset + 1];
		return this;
	}
	/**
	* Writes the components of this vector to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the vector components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The vector components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this.x;
		array[offset + 1] = this.y;
		return array;
	}
	/**
	* Sets the components of this vector from the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - The buffer attribute holding vector data.
	* @param {number} index - The index into the attribute.
	* @return {Vector2} A reference to this vector.
	*/
	fromBufferAttribute(attribute, index) {
		this.x = attribute.getX(index);
		this.y = attribute.getY(index);
		return this;
	}
	/**
	* Rotates this vector around the given center by the given angle.
	*
	* @param {Vector2} center - The point around which to rotate.
	* @param {number} angle - The angle to rotate, in radians.
	* @return {Vector2} A reference to this vector.
	*/
	rotateAround(center, angle) {
		const c = Math.cos(angle), s = Math.sin(angle);
		const x = this.x - center.x;
		const y = this.y - center.y;
		this.x = x * c - y * s + center.x;
		this.y = x * s + y * c + center.y;
		return this;
	}
	/**
	* Sets each component of this vector to a pseudo-random value between `0` and
	* `1`, excluding `1`.
	*
	* @return {Vector2} A reference to this vector.
	*/
	random() {
		this.x = Math.random();
		this.y = Math.random();
		return this;
	}
	*[Symbol.iterator]() {
		yield this.x;
		yield this.y;
	}
};
/**
* Class for representing a Quaternion. Quaternions are used in three.js to represent rotations.
*
* Iterating through a vector instance will yield its components `(x, y, z, w)` in
* the corresponding order.
*
* Note that three.js expects Quaternions to be normalized.
* ```js
* const quaternion = new THREE.Quaternion();
* quaternion.setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), Math.PI / 2 );
*
* const vector = new THREE.Vector3( 1, 0, 0 );
* vector.applyQuaternion( quaternion );
* ```
*/
var Quaternion = class {
	/**
	* Constructs a new quaternion.
	*
	* @param {number} [x=0] - The x value of this quaternion.
	* @param {number} [y=0] - The y value of this quaternion.
	* @param {number} [z=0] - The z value of this quaternion.
	* @param {number} [w=1] - The w value of this quaternion.
	*/
	constructor(x = 0, y = 0, z = 0, w = 1) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isQuaternion = true;
		this._x = x;
		this._y = y;
		this._z = z;
		this._w = w;
	}
	/**
	* Interpolates between two quaternions via SLERP. This implementation assumes the
	* quaternion data are managed in flat arrays.
	*
	* @param {Array<number>} dst - The destination array.
	* @param {number} dstOffset - An offset into the destination array.
	* @param {Array<number>} src0 - The source array of the first quaternion.
	* @param {number} srcOffset0 - An offset into the first source array.
	* @param {Array<number>} src1 -  The source array of the second quaternion.
	* @param {number} srcOffset1 - An offset into the second source array.
	* @param {number} t - The interpolation factor. A value in the range `[0,1]` will interpolate. A value outside the range `[0,1]` will extrapolate.
	* @see {@link Quaternion#slerp}
	*/
	static slerpFlat(dst, dstOffset, src0, srcOffset0, src1, srcOffset1, t) {
		let x0 = src0[srcOffset0 + 0], y0 = src0[srcOffset0 + 1], z0 = src0[srcOffset0 + 2], w0 = src0[srcOffset0 + 3];
		let x1 = src1[srcOffset1 + 0], y1 = src1[srcOffset1 + 1], z1 = src1[srcOffset1 + 2], w1 = src1[srcOffset1 + 3];
		if (w0 !== w1 || x0 !== x1 || y0 !== y1 || z0 !== z1) {
			let dot = x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1;
			if (dot < 0) {
				x1 = -x1;
				y1 = -y1;
				z1 = -z1;
				w1 = -w1;
				dot = -dot;
			}
			let s = 1 - t;
			if (dot < .9995) {
				const theta = Math.acos(dot);
				const sin = Math.sin(theta);
				s = Math.sin(s * theta) / sin;
				t = Math.sin(t * theta) / sin;
				x0 = x0 * s + x1 * t;
				y0 = y0 * s + y1 * t;
				z0 = z0 * s + z1 * t;
				w0 = w0 * s + w1 * t;
			} else {
				x0 = x0 * s + x1 * t;
				y0 = y0 * s + y1 * t;
				z0 = z0 * s + z1 * t;
				w0 = w0 * s + w1 * t;
				const f = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0 + w0 * w0);
				x0 *= f;
				y0 *= f;
				z0 *= f;
				w0 *= f;
			}
		}
		dst[dstOffset] = x0;
		dst[dstOffset + 1] = y0;
		dst[dstOffset + 2] = z0;
		dst[dstOffset + 3] = w0;
	}
	/**
	* Multiplies two quaternions. This implementation assumes the quaternion data are managed
	* in flat arrays.
	*
	* @param {Array<number>} dst - The destination array.
	* @param {number} dstOffset - An offset into the destination array.
	* @param {Array<number>} src0 - The source array of the first quaternion.
	* @param {number} srcOffset0 - An offset into the first source array.
	* @param {Array<number>} src1 -  The source array of the second quaternion.
	* @param {number} srcOffset1 - An offset into the second source array.
	* @return {Array<number>} The destination array.
	* @see {@link Quaternion#multiplyQuaternions}.
	*/
	static multiplyQuaternionsFlat(dst, dstOffset, src0, srcOffset0, src1, srcOffset1) {
		const x0 = src0[srcOffset0];
		const y0 = src0[srcOffset0 + 1];
		const z0 = src0[srcOffset0 + 2];
		const w0 = src0[srcOffset0 + 3];
		const x1 = src1[srcOffset1];
		const y1 = src1[srcOffset1 + 1];
		const z1 = src1[srcOffset1 + 2];
		const w1 = src1[srcOffset1 + 3];
		dst[dstOffset] = x0 * w1 + w0 * x1 + y0 * z1 - z0 * y1;
		dst[dstOffset + 1] = y0 * w1 + w0 * y1 + z0 * x1 - x0 * z1;
		dst[dstOffset + 2] = z0 * w1 + w0 * z1 + x0 * y1 - y0 * x1;
		dst[dstOffset + 3] = w0 * w1 - x0 * x1 - y0 * y1 - z0 * z1;
		return dst;
	}
	/**
	* The x value of this quaternion.
	*
	* @type {number}
	* @default 0
	*/
	get x() {
		return this._x;
	}
	set x(value) {
		this._x = value;
		this._onChangeCallback();
	}
	/**
	* The y value of this quaternion.
	*
	* @type {number}
	* @default 0
	*/
	get y() {
		return this._y;
	}
	set y(value) {
		this._y = value;
		this._onChangeCallback();
	}
	/**
	* The z value of this quaternion.
	*
	* @type {number}
	* @default 0
	*/
	get z() {
		return this._z;
	}
	set z(value) {
		this._z = value;
		this._onChangeCallback();
	}
	/**
	* The w value of this quaternion.
	*
	* @type {number}
	* @default 1
	*/
	get w() {
		return this._w;
	}
	set w(value) {
		this._w = value;
		this._onChangeCallback();
	}
	/**
	* Sets the quaternion components.
	*
	* @param {number} x - The x value of this quaternion.
	* @param {number} y - The y value of this quaternion.
	* @param {number} z - The z value of this quaternion.
	* @param {number} w - The w value of this quaternion.
	* @return {Quaternion} A reference to this quaternion.
	*/
	set(x, y, z, w) {
		this._x = x;
		this._y = y;
		this._z = z;
		this._w = w;
		this._onChangeCallback();
		return this;
	}
	/**
	* Returns a new quaternion with copied values from this instance.
	*
	* @return {Quaternion} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this._x, this._y, this._z, this._w);
	}
	/**
	* Copies the values of the given quaternion to this instance.
	*
	* @param {Quaternion} quaternion - The quaternion to copy.
	* @return {Quaternion} A reference to this quaternion.
	*/
	copy(quaternion) {
		this._x = quaternion.x;
		this._y = quaternion.y;
		this._z = quaternion.z;
		this._w = quaternion.w;
		this._onChangeCallback();
		return this;
	}
	/**
	* Sets this quaternion from the rotation specified by the given
	* Euler angles.
	*
	* @param {Euler} euler - The Euler angles.
	* @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
	* @return {Quaternion} A reference to this quaternion.
	*/
	setFromEuler(euler, update = true) {
		const x = euler._x, y = euler._y, z = euler._z, order = euler._order;
		const cos = Math.cos;
		const sin = Math.sin;
		const c1 = cos(x / 2);
		const c2 = cos(y / 2);
		const c3 = cos(z / 2);
		const s1 = sin(x / 2);
		const s2 = sin(y / 2);
		const s3 = sin(z / 2);
		switch (order) {
			case "XYZ":
				this._x = s1 * c2 * c3 + c1 * s2 * s3;
				this._y = c1 * s2 * c3 - s1 * c2 * s3;
				this._z = c1 * c2 * s3 + s1 * s2 * c3;
				this._w = c1 * c2 * c3 - s1 * s2 * s3;
				break;
			case "YXZ":
				this._x = s1 * c2 * c3 + c1 * s2 * s3;
				this._y = c1 * s2 * c3 - s1 * c2 * s3;
				this._z = c1 * c2 * s3 - s1 * s2 * c3;
				this._w = c1 * c2 * c3 + s1 * s2 * s3;
				break;
			case "ZXY":
				this._x = s1 * c2 * c3 - c1 * s2 * s3;
				this._y = c1 * s2 * c3 + s1 * c2 * s3;
				this._z = c1 * c2 * s3 + s1 * s2 * c3;
				this._w = c1 * c2 * c3 - s1 * s2 * s3;
				break;
			case "ZYX":
				this._x = s1 * c2 * c3 - c1 * s2 * s3;
				this._y = c1 * s2 * c3 + s1 * c2 * s3;
				this._z = c1 * c2 * s3 - s1 * s2 * c3;
				this._w = c1 * c2 * c3 + s1 * s2 * s3;
				break;
			case "YZX":
				this._x = s1 * c2 * c3 + c1 * s2 * s3;
				this._y = c1 * s2 * c3 + s1 * c2 * s3;
				this._z = c1 * c2 * s3 - s1 * s2 * c3;
				this._w = c1 * c2 * c3 - s1 * s2 * s3;
				break;
			case "XZY":
				this._x = s1 * c2 * c3 - c1 * s2 * s3;
				this._y = c1 * s2 * c3 - s1 * c2 * s3;
				this._z = c1 * c2 * s3 + s1 * s2 * c3;
				this._w = c1 * c2 * c3 + s1 * s2 * s3;
				break;
			default: warn("Quaternion: .setFromEuler() encountered an unknown order: " + order);
		}
		if (update === true) this._onChangeCallback();
		return this;
	}
	/**
	* Sets this quaternion from the given axis and angle.
	*
	* @param {Vector3} axis - The normalized axis.
	* @param {number} angle - The angle in radians.
	* @return {Quaternion} A reference to this quaternion.
	*/
	setFromAxisAngle(axis, angle) {
		const halfAngle = angle / 2, s = Math.sin(halfAngle);
		this._x = axis.x * s;
		this._y = axis.y * s;
		this._z = axis.z * s;
		this._w = Math.cos(halfAngle);
		this._onChangeCallback();
		return this;
	}
	/**
	* Sets this quaternion from the given rotation matrix.
	*
	* @param {Matrix4} m - A 4x4 matrix of which the upper 3x3 of matrix is a pure rotation matrix (i.e. unscaled).
	* @return {Quaternion} A reference to this quaternion.
	*/
	setFromRotationMatrix(m) {
		const te = m.elements, m11 = te[0], m12 = te[4], m13 = te[8], m21 = te[1], m22 = te[5], m23 = te[9], m31 = te[2], m32 = te[6], m33 = te[10], trace = m11 + m22 + m33;
		if (trace > 0) {
			const s = .5 / Math.sqrt(trace + 1);
			this._w = .25 / s;
			this._x = (m32 - m23) * s;
			this._y = (m13 - m31) * s;
			this._z = (m21 - m12) * s;
		} else if (m11 > m22 && m11 > m33) {
			const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
			this._w = (m32 - m23) / s;
			this._x = .25 * s;
			this._y = (m12 + m21) / s;
			this._z = (m13 + m31) / s;
		} else if (m22 > m33) {
			const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
			this._w = (m13 - m31) / s;
			this._x = (m12 + m21) / s;
			this._y = .25 * s;
			this._z = (m23 + m32) / s;
		} else {
			const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
			this._w = (m21 - m12) / s;
			this._x = (m13 + m31) / s;
			this._y = (m23 + m32) / s;
			this._z = .25 * s;
		}
		this._onChangeCallback();
		return this;
	}
	/**
	* Sets this quaternion to the rotation required to rotate the direction vector
	* `vFrom` to the direction vector `vTo`.
	*
	* @param {Vector3} vFrom - The first (normalized) direction vector.
	* @param {Vector3} vTo - The second (normalized) direction vector.
	* @return {Quaternion} A reference to this quaternion.
	*/
	setFromUnitVectors(vFrom, vTo) {
		let r = vFrom.dot(vTo) + 1;
		if (r < 1e-8) {
			r = 0;
			if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
				this._x = -vFrom.y;
				this._y = vFrom.x;
				this._z = 0;
				this._w = r;
			} else {
				this._x = 0;
				this._y = -vFrom.z;
				this._z = vFrom.y;
				this._w = r;
			}
		} else {
			this._x = vFrom.y * vTo.z - vFrom.z * vTo.y;
			this._y = vFrom.z * vTo.x - vFrom.x * vTo.z;
			this._z = vFrom.x * vTo.y - vFrom.y * vTo.x;
			this._w = r;
		}
		return this.normalize();
	}
	/**
	* Returns the angle between this quaternion and the given one in radians.
	*
	* @param {Quaternion} q - The quaternion to compute the angle with.
	* @return {number} The angle in radians.
	*/
	angleTo(q) {
		return 2 * Math.acos(Math.abs(clamp(this.dot(q), -1, 1)));
	}
	/**
	* Rotates this quaternion by a given angular step to the given quaternion.
	* The method ensures that the final quaternion will not overshoot `q`.
	*
	* @param {Quaternion} q - The target quaternion.
	* @param {number} step - The angular step in radians.
	* @return {Quaternion} A reference to this quaternion.
	*/
	rotateTowards(q, step) {
		const angle = this.angleTo(q);
		if (angle === 0) return this;
		const t = Math.min(1, step / angle);
		this.slerp(q, t);
		return this;
	}
	/**
	* Sets this quaternion to the identity quaternion; that is, to the
	* quaternion that represents "no rotation".
	*
	* @return {Quaternion} A reference to this quaternion.
	*/
	identity() {
		return this.set(0, 0, 0, 1);
	}
	/**
	* Inverts this quaternion via {@link Quaternion#conjugate}. The
	* quaternion is assumed to have unit length.
	*
	* @return {Quaternion} A reference to this quaternion.
	*/
	invert() {
		return this.conjugate();
	}
	/**
	* Returns the rotational conjugate of this quaternion. The conjugate of a
	* quaternion represents the same rotation in the opposite direction about
	* the rotational axis.
	*
	* @return {Quaternion} A reference to this quaternion.
	*/
	conjugate() {
		this._x *= -1;
		this._y *= -1;
		this._z *= -1;
		this._onChangeCallback();
		return this;
	}
	/**
	* Calculates the dot product of this quaternion and the given one.
	*
	* @param {Quaternion} v - The quaternion to compute the dot product with.
	* @return {number} The result of the dot product.
	*/
	dot(v) {
		return this._x * v._x + this._y * v._y + this._z * v._z + this._w * v._w;
	}
	/**
	* Computes the squared Euclidean length (straight-line length) of this quaternion,
	* considered as a 4 dimensional vector. This can be useful if you are comparing the
	* lengths of two quaternions, as this is a slightly more efficient calculation than
	* {@link Quaternion#length}.
	*
	* @return {number} The squared Euclidean length.
	*/
	lengthSq() {
		return this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w;
	}
	/**
	* Computes the Euclidean length (straight-line length) of this quaternion,
	* considered as a 4 dimensional vector.
	*
	* @return {number} The Euclidean length.
	*/
	length() {
		return Math.sqrt(this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w);
	}
	/**
	* Normalizes this quaternion - that is, calculated the quaternion that performs
	* the same rotation as this one, but has a length equal to `1`.
	*
	* @return {Quaternion} A reference to this quaternion.
	*/
	normalize() {
		let l = this.length();
		if (l === 0) {
			this._x = 0;
			this._y = 0;
			this._z = 0;
			this._w = 1;
		} else {
			l = 1 / l;
			this._x = this._x * l;
			this._y = this._y * l;
			this._z = this._z * l;
			this._w = this._w * l;
		}
		this._onChangeCallback();
		return this;
	}
	/**
	* Multiplies this quaternion by the given one.
	*
	* @param {Quaternion} q - The quaternion.
	* @return {Quaternion} A reference to this quaternion.
	*/
	multiply(q) {
		return this.multiplyQuaternions(this, q);
	}
	/**
	* Pre-multiplies this quaternion by the given one.
	*
	* @param {Quaternion} q - The quaternion.
	* @return {Quaternion} A reference to this quaternion.
	*/
	premultiply(q) {
		return this.multiplyQuaternions(q, this);
	}
	/**
	* Multiplies the given quaternions and stores the result in this instance.
	*
	* @param {Quaternion} a - The first quaternion.
	* @param {Quaternion} b - The second quaternion.
	* @return {Quaternion} A reference to this quaternion.
	*/
	multiplyQuaternions(a, b) {
		const qax = a._x, qay = a._y, qaz = a._z, qaw = a._w;
		const qbx = b._x, qby = b._y, qbz = b._z, qbw = b._w;
		this._x = qax * qbw + qaw * qbx + qay * qbz - qaz * qby;
		this._y = qay * qbw + qaw * qby + qaz * qbx - qax * qbz;
		this._z = qaz * qbw + qaw * qbz + qax * qby - qay * qbx;
		this._w = qaw * qbw - qax * qbx - qay * qby - qaz * qbz;
		this._onChangeCallback();
		return this;
	}
	/**
	* Performs a spherical linear interpolation between this quaternion and the target quaternion.
	*
	* @param {Quaternion} qb - The target quaternion.
	* @param {number} t - The interpolation factor. A value in the range `[0,1]` will interpolate. A value outside the range `[0,1]` will extrapolate.
	* @return {Quaternion} A reference to this quaternion.
	*/
	slerp(qb, t) {
		let x = qb._x, y = qb._y, z = qb._z, w = qb._w;
		let dot = this.dot(qb);
		if (dot < 0) {
			x = -x;
			y = -y;
			z = -z;
			w = -w;
			dot = -dot;
		}
		let s = 1 - t;
		if (dot < .9995) {
			const theta = Math.acos(dot);
			const sin = Math.sin(theta);
			s = Math.sin(s * theta) / sin;
			t = Math.sin(t * theta) / sin;
			this._x = this._x * s + x * t;
			this._y = this._y * s + y * t;
			this._z = this._z * s + z * t;
			this._w = this._w * s + w * t;
			this._onChangeCallback();
		} else {
			this._x = this._x * s + x * t;
			this._y = this._y * s + y * t;
			this._z = this._z * s + z * t;
			this._w = this._w * s + w * t;
			this.normalize();
		}
		return this;
	}
	/**
	* Performs a spherical linear interpolation between the given quaternions
	* and stores the result in this quaternion.
	*
	* @param {Quaternion} qa - The source quaternion.
	* @param {Quaternion} qb - The target quaternion.
	* @param {number} t - The interpolation factor in the closed interval `[0, 1]`.
	* @return {Quaternion} A reference to this quaternion.
	*/
	slerpQuaternions(qa, qb, t) {
		return this.copy(qa).slerp(qb, t);
	}
	/**
	* Sets this quaternion to a uniformly random, normalized quaternion.
	*
	* @return {Quaternion} A reference to this quaternion.
	*/
	random() {
		const theta1 = 2 * Math.PI * Math.random();
		const theta2 = 2 * Math.PI * Math.random();
		const x0 = Math.random();
		const r1 = Math.sqrt(1 - x0);
		const r2 = Math.sqrt(x0);
		return this.set(r1 * Math.sin(theta1), r1 * Math.cos(theta1), r2 * Math.sin(theta2), r2 * Math.cos(theta2));
	}
	/**
	* Returns `true` if this quaternion is equal with the given one.
	*
	* @param {Quaternion} quaternion - The quaternion to test for equality.
	* @return {boolean} Whether this quaternion is equal with the given one.
	*/
	equals(quaternion) {
		return quaternion._x === this._x && quaternion._y === this._y && quaternion._z === this._z && quaternion._w === this._w;
	}
	/**
	* Sets this quaternion's components from the given array.
	*
	* @param {Array<number>} array - An array holding the quaternion component values.
	* @param {number} [offset=0] - The offset into the array.
	* @return {Quaternion} A reference to this quaternion.
	*/
	fromArray(array, offset = 0) {
		this._x = array[offset];
		this._y = array[offset + 1];
		this._z = array[offset + 2];
		this._w = array[offset + 3];
		this._onChangeCallback();
		return this;
	}
	/**
	* Writes the components of this quaternion to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the quaternion components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The quaternion components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this._x;
		array[offset + 1] = this._y;
		array[offset + 2] = this._z;
		array[offset + 3] = this._w;
		return array;
	}
	/**
	* Sets the components of this quaternion from the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - The buffer attribute holding quaternion data.
	* @param {number} index - The index into the attribute.
	* @return {Quaternion} A reference to this quaternion.
	*/
	fromBufferAttribute(attribute, index) {
		this._x = attribute.getX(index);
		this._y = attribute.getY(index);
		this._z = attribute.getZ(index);
		this._w = attribute.getW(index);
		this._onChangeCallback();
		return this;
	}
	/**
	* This methods defines the serialization result of this class. Returns the
	* numerical elements of this quaternion in an array of format `[x, y, z, w]`.
	*
	* @return {Array<number>} The serialized quaternion.
	*/
	toJSON() {
		return this.toArray();
	}
	_onChange(callback) {
		this._onChangeCallback = callback;
		return this;
	}
	_onChangeCallback() {}
	*[Symbol.iterator]() {
		yield this._x;
		yield this._y;
		yield this._z;
		yield this._w;
	}
};
/**
* Class representing a 3D vector. A 3D vector is an ordered triplet of numbers
* (labeled x, y and z), which can be used to represent a number of things, such as:
*
* - A point in 3D space.
* - A direction and length in 3D space. In three.js the length will
* always be the Euclidean distance(straight-line distance) from `(0, 0, 0)` to `(x, y, z)`
* and the direction is also measured from `(0, 0, 0)` towards `(x, y, z)`.
* - Any arbitrary ordered triplet of numbers.
*
* There are other things a 3D vector can be used to represent, such as
* momentum vectors and so on, however these are the most
* common uses in three.js.
*
* Iterating through a vector instance will yield its components `(x, y, z)` in
* the corresponding order.
* ```js
* const a = new THREE.Vector3( 0, 1, 0 );
*
* //no arguments; will be initialised to (0, 0, 0)
* const b = new THREE.Vector3( );
*
* const d = a.distanceTo( b );
* ```
*/
var Vector3 = class Vector3 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Vector3.prototype.isVector3 = true;
	}
	/**
	* Constructs a new 3D vector.
	*
	* @param {number} [x=0] - The x value of this vector.
	* @param {number} [y=0] - The y value of this vector.
	* @param {number} [z=0] - The z value of this vector.
	*/
	constructor(x = 0, y = 0, z = 0) {
		/**
		* The x value of this vector.
		*
		* @type {number}
		*/
		this.x = x;
		/**
		* The y value of this vector.
		*
		* @type {number}
		*/
		this.y = y;
		/**
		* The z value of this vector.
		*
		* @type {number}
		*/
		this.z = z;
	}
	/**
	* Sets the vector components.
	*
	* @param {number} x - The value of the x component.
	* @param {number} y - The value of the y component.
	* @param {number} z - The value of the z component.
	* @return {Vector3} A reference to this vector.
	*/
	set(x, y, z) {
		if (z === void 0) z = this.z;
		this.x = x;
		this.y = y;
		this.z = z;
		return this;
	}
	/**
	* Sets the vector components to the same value.
	*
	* @param {number} scalar - The value to set for all vector components.
	* @return {Vector3} A reference to this vector.
	*/
	setScalar(scalar) {
		this.x = scalar;
		this.y = scalar;
		this.z = scalar;
		return this;
	}
	/**
	* Sets the vector's x component to the given value.
	*
	* @param {number} x - The value to set.
	* @return {Vector3} A reference to this vector.
	*/
	setX(x) {
		this.x = x;
		return this;
	}
	/**
	* Sets the vector's y component to the given value.
	*
	* @param {number} y - The value to set.
	* @return {Vector3} A reference to this vector.
	*/
	setY(y) {
		this.y = y;
		return this;
	}
	/**
	* Sets the vector's z component to the given value.
	*
	* @param {number} z - The value to set.
	* @return {Vector3} A reference to this vector.
	*/
	setZ(z) {
		this.z = z;
		return this;
	}
	/**
	* Allows to set a vector component with an index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y, `2` equals to z.
	* @param {number} value - The value to set.
	* @return {Vector3} A reference to this vector.
	*/
	setComponent(index, value) {
		switch (index) {
			case 0:
				this.x = value;
				break;
			case 1:
				this.y = value;
				break;
			case 2:
				this.z = value;
				break;
			default: throw new Error("THREE.Vector3: index is out of range: " + index);
		}
		return this;
	}
	/**
	* Returns the value of the vector component which matches the given index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y, `2` equals to z.
	* @return {number} A vector component value.
	*/
	getComponent(index) {
		switch (index) {
			case 0: return this.x;
			case 1: return this.y;
			case 2: return this.z;
			default: throw new Error("THREE.Vector3: index is out of range: " + index);
		}
	}
	/**
	* Returns a new vector with copied values from this instance.
	*
	* @return {Vector3} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this.x, this.y, this.z);
	}
	/**
	* Copies the values of the given vector to this instance.
	*
	* @param {Vector3} v - The vector to copy.
	* @return {Vector3} A reference to this vector.
	*/
	copy(v) {
		this.x = v.x;
		this.y = v.y;
		this.z = v.z;
		return this;
	}
	/**
	* Adds the given vector to this instance.
	*
	* @param {Vector3} v - The vector to add.
	* @return {Vector3} A reference to this vector.
	*/
	add(v) {
		this.x += v.x;
		this.y += v.y;
		this.z += v.z;
		return this;
	}
	/**
	* Adds the given scalar value to all components of this instance.
	*
	* @param {number} s - The scalar to add.
	* @return {Vector3} A reference to this vector.
	*/
	addScalar(s) {
		this.x += s;
		this.y += s;
		this.z += s;
		return this;
	}
	/**
	* Adds the given vectors and stores the result in this instance.
	*
	* @param {Vector3} a - The first vector.
	* @param {Vector3} b - The second vector.
	* @return {Vector3} A reference to this vector.
	*/
	addVectors(a, b) {
		this.x = a.x + b.x;
		this.y = a.y + b.y;
		this.z = a.z + b.z;
		return this;
	}
	/**
	* Adds the given vector scaled by the given factor to this instance.
	*
	* @param {Vector3|Vector4} v - The vector.
	* @param {number} s - The factor that scales `v`.
	* @return {Vector3} A reference to this vector.
	*/
	addScaledVector(v, s) {
		this.x += v.x * s;
		this.y += v.y * s;
		this.z += v.z * s;
		return this;
	}
	/**
	* Subtracts the given vector from this instance.
	*
	* @param {Vector3} v - The vector to subtract.
	* @return {Vector3} A reference to this vector.
	*/
	sub(v) {
		this.x -= v.x;
		this.y -= v.y;
		this.z -= v.z;
		return this;
	}
	/**
	* Subtracts the given scalar value from all components of this instance.
	*
	* @param {number} s - The scalar to subtract.
	* @return {Vector3} A reference to this vector.
	*/
	subScalar(s) {
		this.x -= s;
		this.y -= s;
		this.z -= s;
		return this;
	}
	/**
	* Subtracts the given vectors and stores the result in this instance.
	*
	* @param {Vector3} a - The first vector.
	* @param {Vector3} b - The second vector.
	* @return {Vector3} A reference to this vector.
	*/
	subVectors(a, b) {
		this.x = a.x - b.x;
		this.y = a.y - b.y;
		this.z = a.z - b.z;
		return this;
	}
	/**
	* Multiplies the given vector with this instance.
	*
	* @param {Vector3} v - The vector to multiply.
	* @return {Vector3} A reference to this vector.
	*/
	multiply(v) {
		this.x *= v.x;
		this.y *= v.y;
		this.z *= v.z;
		return this;
	}
	/**
	* Multiplies the given scalar value with all components of this instance.
	*
	* @param {number} scalar - The scalar to multiply.
	* @return {Vector3} A reference to this vector.
	*/
	multiplyScalar(scalar) {
		this.x *= scalar;
		this.y *= scalar;
		this.z *= scalar;
		return this;
	}
	/**
	* Multiplies the given vectors and stores the result in this instance.
	*
	* @param {Vector3} a - The first vector.
	* @param {Vector3} b - The second vector.
	* @return {Vector3} A reference to this vector.
	*/
	multiplyVectors(a, b) {
		this.x = a.x * b.x;
		this.y = a.y * b.y;
		this.z = a.z * b.z;
		return this;
	}
	/**
	* Applies the given Euler rotation to this vector.
	*
	* @param {Euler} euler - The Euler angles.
	* @return {Vector3} A reference to this vector.
	*/
	applyEuler(euler) {
		return this.applyQuaternion(_quaternion$5.setFromEuler(euler));
	}
	/**
	* Applies a rotation specified by an axis and an angle to this vector.
	*
	* @param {Vector3} axis - A normalized vector representing the rotation axis.
	* @param {number} angle - The angle in radians.
	* @return {Vector3} A reference to this vector.
	*/
	applyAxisAngle(axis, angle) {
		return this.applyQuaternion(_quaternion$5.setFromAxisAngle(axis, angle));
	}
	/**
	* Multiplies this vector with the given 3x3 matrix.
	*
	* @param {Matrix3} m - The 3x3 matrix.
	* @return {Vector3} A reference to this vector.
	*/
	applyMatrix3(m) {
		const x = this.x, y = this.y, z = this.z;
		const e = m.elements;
		this.x = e[0] * x + e[3] * y + e[6] * z;
		this.y = e[1] * x + e[4] * y + e[7] * z;
		this.z = e[2] * x + e[5] * y + e[8] * z;
		return this;
	}
	/**
	* Multiplies this vector by the given normal matrix and normalizes
	* the result.
	*
	* @param {Matrix3} m - The normal matrix.
	* @return {Vector3} A reference to this vector.
	*/
	applyNormalMatrix(m) {
		return this.applyMatrix3(m).normalize();
	}
	/**
	* Multiplies this vector (with an implicit 1 in the 4th dimension) by m, and
	* divides by perspective.
	*
	* @param {Matrix4} m - The matrix to apply.
	* @return {Vector3} A reference to this vector.
	*/
	applyMatrix4(m) {
		const x = this.x, y = this.y, z = this.z;
		const e = m.elements;
		const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
		this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
		this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
		this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
		return this;
	}
	/**
	* Applies the given Quaternion to this vector.
	*
	* @param {Quaternion} q - The Quaternion.
	* @return {Vector3} A reference to this vector.
	*/
	applyQuaternion(q) {
		const vx = this.x, vy = this.y, vz = this.z;
		const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
		const tx = 2 * (qy * vz - qz * vy);
		const ty = 2 * (qz * vx - qx * vz);
		const tz = 2 * (qx * vy - qy * vx);
		this.x = vx + qw * tx + qy * tz - qz * ty;
		this.y = vy + qw * ty + qz * tx - qx * tz;
		this.z = vz + qw * tz + qx * ty - qy * tx;
		return this;
	}
	/**
	* Projects this vector from world space into the camera's normalized
	* device coordinate (NDC) space.
	*
	* @param {Camera} camera - The camera.
	* @return {Vector3} A reference to this vector.
	*/
	project(camera) {
		return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
	}
	/**
	* Unprojects this vector from the camera's normalized device coordinate (NDC)
	* space into world space.
	*
	* @param {Camera} camera - The camera.
	* @return {Vector3} A reference to this vector.
	*/
	unproject(camera) {
		return this.applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld);
	}
	/**
	* Transforms this vector by the upper left 3x3 sub-matrix of the given 4x4 matrix,
	* and normalizes the result.
	*
	* @param {Matrix4} m - The matrix.
	* @return {Vector3} A reference to this vector.
	*/
	transformDirection(m) {
		const x = this.x, y = this.y, z = this.z;
		const e = m.elements;
		this.x = e[0] * x + e[4] * y + e[8] * z;
		this.y = e[1] * x + e[5] * y + e[9] * z;
		this.z = e[2] * x + e[6] * y + e[10] * z;
		return this.normalize();
	}
	/**
	* Divides this instance by the given vector.
	*
	* @param {Vector3} v - The vector to divide.
	* @return {Vector3} A reference to this vector.
	*/
	divide(v) {
		this.x /= v.x;
		this.y /= v.y;
		this.z /= v.z;
		return this;
	}
	/**
	* Divides this vector by the given scalar.
	*
	* @param {number} scalar - The scalar to divide.
	* @return {Vector3} A reference to this vector.
	*/
	divideScalar(scalar) {
		return this.multiplyScalar(1 / scalar);
	}
	/**
	* If this vector's x, y or z value is greater than the given vector's x, y or z
	* value, replace that value with the corresponding min value.
	*
	* @param {Vector3} v - The vector.
	* @return {Vector3} A reference to this vector.
	*/
	min(v) {
		this.x = Math.min(this.x, v.x);
		this.y = Math.min(this.y, v.y);
		this.z = Math.min(this.z, v.z);
		return this;
	}
	/**
	* If this vector's x, y or z value is less than the given vector's x, y or z
	* value, replace that value with the corresponding max value.
	*
	* @param {Vector3} v - The vector.
	* @return {Vector3} A reference to this vector.
	*/
	max(v) {
		this.x = Math.max(this.x, v.x);
		this.y = Math.max(this.y, v.y);
		this.z = Math.max(this.z, v.z);
		return this;
	}
	/**
	* If this vector's x, y or z value is greater than the max vector's x, y or z
	* value, it is replaced by the corresponding value.
	* If this vector's x, y or z value is less than the min vector's x, y or z value,
	* it is replaced by the corresponding value.
	*
	* @param {Vector3} min - The minimum x, y and z values.
	* @param {Vector3} max - The maximum x, y and z values in the desired range.
	* @return {Vector3} A reference to this vector.
	*/
	clamp(min, max) {
		this.x = clamp(this.x, min.x, max.x);
		this.y = clamp(this.y, min.y, max.y);
		this.z = clamp(this.z, min.z, max.z);
		return this;
	}
	/**
	* If this vector's x, y or z values are greater than the max value, they are
	* replaced by the max value.
	* If this vector's x, y or z values are less than the min value, they are
	* replaced by the min value.
	*
	* @param {number} minVal - The minimum value the components will be clamped to.
	* @param {number} maxVal - The maximum value the components will be clamped to.
	* @return {Vector3} A reference to this vector.
	*/
	clampScalar(minVal, maxVal) {
		this.x = clamp(this.x, minVal, maxVal);
		this.y = clamp(this.y, minVal, maxVal);
		this.z = clamp(this.z, minVal, maxVal);
		return this;
	}
	/**
	* If this vector's length is greater than the max value, it is replaced by
	* the max value.
	* If this vector's length is less than the min value, it is replaced by the
	* min value.
	*
	* @param {number} min - The minimum value the vector length will be clamped to.
	* @param {number} max - The maximum value the vector length will be clamped to.
	* @return {Vector3} A reference to this vector.
	*/
	clampLength(min, max) {
		const length = this.length();
		return this.divideScalar(length || 1).multiplyScalar(clamp(length, min, max));
	}
	/**
	* The components of this vector are rounded down to the nearest integer value.
	*
	* @return {Vector3} A reference to this vector.
	*/
	floor() {
		this.x = Math.floor(this.x);
		this.y = Math.floor(this.y);
		this.z = Math.floor(this.z);
		return this;
	}
	/**
	* The components of this vector are rounded up to the nearest integer value.
	*
	* @return {Vector3} A reference to this vector.
	*/
	ceil() {
		this.x = Math.ceil(this.x);
		this.y = Math.ceil(this.y);
		this.z = Math.ceil(this.z);
		return this;
	}
	/**
	* The components of this vector are rounded to the nearest integer value
	*
	* @return {Vector3} A reference to this vector.
	*/
	round() {
		this.x = Math.round(this.x);
		this.y = Math.round(this.y);
		this.z = Math.round(this.z);
		return this;
	}
	/**
	* The components of this vector are rounded towards zero (up if negative,
	* down if positive) to an integer value.
	*
	* @return {Vector3} A reference to this vector.
	*/
	roundToZero() {
		this.x = Math.trunc(this.x);
		this.y = Math.trunc(this.y);
		this.z = Math.trunc(this.z);
		return this;
	}
	/**
	* Inverts this vector - i.e. sets x = -x, y = -y and z = -z.
	*
	* @return {Vector3} A reference to this vector.
	*/
	negate() {
		this.x = -this.x;
		this.y = -this.y;
		this.z = -this.z;
		return this;
	}
	/**
	* Calculates the dot product of the given vector with this instance.
	*
	* @param {Vector3} v - The vector to compute the dot product with.
	* @return {number} The result of the dot product.
	*/
	dot(v) {
		return this.x * v.x + this.y * v.y + this.z * v.z;
	}
	/**
	* Computes the square of the Euclidean length (straight-line length) from
	* (0, 0, 0) to (x, y, z). If you are comparing the lengths of vectors, you should
	* compare the length squared instead as it is slightly more efficient to calculate.
	*
	* @return {number} The square length of this vector.
	*/
	lengthSq() {
		return this.x * this.x + this.y * this.y + this.z * this.z;
	}
	/**
	* Computes the  Euclidean length (straight-line length) from (0, 0, 0) to (x, y, z).
	*
	* @return {number} The length of this vector.
	*/
	length() {
		return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
	}
	/**
	* Computes the Manhattan length of this vector.
	*
	* @return {number} The length of this vector.
	*/
	manhattanLength() {
		return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z);
	}
	/**
	* Converts this vector to a unit vector - that is, sets it equal to a vector
	* with the same direction as this one, but with a vector length of `1`.
	*
	* @return {Vector3} A reference to this vector.
	*/
	normalize() {
		return this.divideScalar(this.length() || 1);
	}
	/**
	* Sets this vector to a vector with the same direction as this one, but
	* with the specified length.
	*
	* @param {number} length - The new length of this vector.
	* @return {Vector3} A reference to this vector.
	*/
	setLength(length) {
		return this.normalize().multiplyScalar(length);
	}
	/**
	* Linearly interpolates between the given vector and this instance, where
	* alpha is the percent distance along the line - alpha = 0 will be this
	* vector, and alpha = 1 will be the given one.
	*
	* @param {Vector3} v - The vector to interpolate towards.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector3} A reference to this vector.
	*/
	lerp(v, alpha) {
		this.x += (v.x - this.x) * alpha;
		this.y += (v.y - this.y) * alpha;
		this.z += (v.z - this.z) * alpha;
		return this;
	}
	/**
	* Linearly interpolates between the given vectors, where alpha is the percent
	* distance along the line - alpha = 0 will be first vector, and alpha = 1 will
	* be the second one. The result is stored in this instance.
	*
	* @param {Vector3} v1 - The first vector.
	* @param {Vector3} v2 - The second vector.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector3} A reference to this vector.
	*/
	lerpVectors(v1, v2, alpha) {
		this.x = v1.x + (v2.x - v1.x) * alpha;
		this.y = v1.y + (v2.y - v1.y) * alpha;
		this.z = v1.z + (v2.z - v1.z) * alpha;
		return this;
	}
	/**
	* Calculates the cross product of the given vector with this instance.
	*
	* @param {Vector3} v - The vector to compute the cross product with.
	* @return {Vector3} The result of the cross product.
	*/
	cross(v) {
		return this.crossVectors(this, v);
	}
	/**
	* Calculates the cross product of the given vectors and stores the result
	* in this instance.
	*
	* @param {Vector3} a - The first vector.
	* @param {Vector3} b - The second vector.
	* @return {Vector3} A reference to this vector.
	*/
	crossVectors(a, b) {
		const ax = a.x, ay = a.y, az = a.z;
		const bx = b.x, by = b.y, bz = b.z;
		this.x = ay * bz - az * by;
		this.y = az * bx - ax * bz;
		this.z = ax * by - ay * bx;
		return this;
	}
	/**
	* Projects this vector onto the given one.
	*
	* @param {Vector3} v - The vector to project to.
	* @return {Vector3} A reference to this vector.
	*/
	projectOnVector(v) {
		const denominator = v.lengthSq();
		if (denominator === 0) return this.set(0, 0, 0);
		const scalar = v.dot(this) / denominator;
		return this.copy(v).multiplyScalar(scalar);
	}
	/**
	* Projects this vector onto a plane by subtracting this
	* vector projected onto the plane's normal from this vector.
	*
	* @param {Vector3} planeNormal - The plane normal.
	* @return {Vector3} A reference to this vector.
	*/
	projectOnPlane(planeNormal) {
		_vector$c.copy(this).projectOnVector(planeNormal);
		return this.sub(_vector$c);
	}
	/**
	* Reflects this vector off a plane orthogonal to the given normal vector.
	*
	* @param {Vector3} normal - The (normalized) normal vector.
	* @return {Vector3} A reference to this vector.
	*/
	reflect(normal) {
		return this.sub(_vector$c.copy(normal).multiplyScalar(2 * this.dot(normal)));
	}
	/**
	* Returns the angle between the given vector and this instance in radians.
	*
	* @param {Vector3} v - The vector to compute the angle with.
	* @return {number} The angle in radians.
	*/
	angleTo(v) {
		const denominator = Math.sqrt(this.lengthSq() * v.lengthSq());
		if (denominator === 0) return Math.PI / 2;
		const theta = this.dot(v) / denominator;
		return Math.acos(clamp(theta, -1, 1));
	}
	/**
	* Computes the distance from the given vector to this instance.
	*
	* @param {Vector3} v - The vector to compute the distance to.
	* @return {number} The distance.
	*/
	distanceTo(v) {
		return Math.sqrt(this.distanceToSquared(v));
	}
	/**
	* Computes the squared distance from the given vector to this instance.
	* If you are just comparing the distance with another distance, you should compare
	* the distance squared instead as it is slightly more efficient to calculate.
	*
	* @param {Vector3} v - The vector to compute the squared distance to.
	* @return {number} The squared distance.
	*/
	distanceToSquared(v) {
		const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
		return dx * dx + dy * dy + dz * dz;
	}
	/**
	* Computes the Manhattan distance from the given vector to this instance.
	*
	* @param {Vector3} v - The vector to compute the Manhattan distance to.
	* @return {number} The Manhattan distance.
	*/
	manhattanDistanceTo(v) {
		return Math.abs(this.x - v.x) + Math.abs(this.y - v.y) + Math.abs(this.z - v.z);
	}
	/**
	* Sets the vector components from the given spherical coordinates.
	*
	* @param {Spherical} s - The spherical coordinates.
	* @return {Vector3} A reference to this vector.
	*/
	setFromSpherical(s) {
		return this.setFromSphericalCoords(s.radius, s.phi, s.theta);
	}
	/**
	* Sets the vector components from the given spherical coordinates.
	*
	* @param {number} radius - The radius.
	* @param {number} phi - The phi angle in radians.
	* @param {number} theta - The theta angle in radians.
	* @return {Vector3} A reference to this vector.
	*/
	setFromSphericalCoords(radius, phi, theta) {
		const sinPhiRadius = Math.sin(phi) * radius;
		this.x = sinPhiRadius * Math.sin(theta);
		this.y = Math.cos(phi) * radius;
		this.z = sinPhiRadius * Math.cos(theta);
		return this;
	}
	/**
	* Sets the vector components from the given cylindrical coordinates.
	*
	* @param {Cylindrical} c - The cylindrical coordinates.
	* @return {Vector3} A reference to this vector.
	*/
	setFromCylindrical(c) {
		return this.setFromCylindricalCoords(c.radius, c.theta, c.y);
	}
	/**
	* Sets the vector components from the given cylindrical coordinates.
	*
	* @param {number} radius - The radius.
	* @param {number} theta - The theta angle in radians.
	* @param {number} y - The y value.
	* @return {Vector3} A reference to this vector.
	*/
	setFromCylindricalCoords(radius, theta, y) {
		this.x = radius * Math.sin(theta);
		this.y = y;
		this.z = radius * Math.cos(theta);
		return this;
	}
	/**
	* Sets the vector components to the position elements of the
	* given transformation matrix.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @return {Vector3} A reference to this vector.
	*/
	setFromMatrixPosition(m) {
		const e = m.elements;
		this.x = e[12];
		this.y = e[13];
		this.z = e[14];
		return this;
	}
	/**
	* Sets the vector components to the scale elements of the
	* given transformation matrix.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @return {Vector3} A reference to this vector.
	*/
	setFromMatrixScale(m) {
		const sx = this.setFromMatrixColumn(m, 0).length();
		const sy = this.setFromMatrixColumn(m, 1).length();
		const sz = this.setFromMatrixColumn(m, 2).length();
		this.x = sx;
		this.y = sy;
		this.z = sz;
		return this;
	}
	/**
	* Sets the vector components from the specified matrix column.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @param {number} index - The column index.
	* @return {Vector3} A reference to this vector.
	*/
	setFromMatrixColumn(m, index) {
		return this.fromArray(m.elements, index * 4);
	}
	/**
	* Sets the vector components from the specified matrix column.
	*
	* @param {Matrix3} m - The 3x3 matrix.
	* @param {number} index - The column index.
	* @return {Vector3} A reference to this vector.
	*/
	setFromMatrix3Column(m, index) {
		return this.fromArray(m.elements, index * 3);
	}
	/**
	* Sets the vector components from the given Euler angles.
	*
	* @param {Euler} e - The Euler angles to set.
	* @return {Vector3} A reference to this vector.
	*/
	setFromEuler(e) {
		this.x = e._x;
		this.y = e._y;
		this.z = e._z;
		return this;
	}
	/**
	* Sets the vector components from the RGB components of the
	* given color.
	*
	* @param {Color} c - The color to set.
	* @return {Vector3} A reference to this vector.
	*/
	setFromColor(c) {
		this.x = c.r;
		this.y = c.g;
		this.z = c.b;
		return this;
	}
	/**
	* Returns `true` if this vector is equal with the given one.
	*
	* @param {Vector3} v - The vector to test for equality.
	* @return {boolean} Whether this vector is equal with the given one.
	*/
	equals(v) {
		return v.x === this.x && v.y === this.y && v.z === this.z;
	}
	/**
	* Sets this vector's x value to be `array[ offset ]`, y value to be `array[ offset + 1 ]`
	* and z value to be `array[ offset + 2 ]`.
	*
	* @param {Array<number>} array - An array holding the vector component values.
	* @param {number} [offset=0] - The offset into the array.
	* @return {Vector3} A reference to this vector.
	*/
	fromArray(array, offset = 0) {
		this.x = array[offset];
		this.y = array[offset + 1];
		this.z = array[offset + 2];
		return this;
	}
	/**
	* Writes the components of this vector to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the vector components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The vector components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this.x;
		array[offset + 1] = this.y;
		array[offset + 2] = this.z;
		return array;
	}
	/**
	* Sets the components of this vector from the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - The buffer attribute holding vector data.
	* @param {number} index - The index into the attribute.
	* @return {Vector3} A reference to this vector.
	*/
	fromBufferAttribute(attribute, index) {
		this.x = attribute.getX(index);
		this.y = attribute.getY(index);
		this.z = attribute.getZ(index);
		return this;
	}
	/**
	* Sets each component of this vector to a pseudo-random value between `0` and
	* `1`, excluding `1`.
	*
	* @return {Vector3} A reference to this vector.
	*/
	random() {
		this.x = Math.random();
		this.y = Math.random();
		this.z = Math.random();
		return this;
	}
	/**
	* Sets this vector to a uniformly random point on a unit sphere.
	*
	* @return {Vector3} A reference to this vector.
	*/
	randomDirection() {
		const theta = Math.random() * Math.PI * 2;
		const u = Math.random() * 2 - 1;
		const c = Math.sqrt(1 - u * u);
		this.x = c * Math.cos(theta);
		this.y = u;
		this.z = c * Math.sin(theta);
		return this;
	}
	*[Symbol.iterator]() {
		yield this.x;
		yield this.y;
		yield this.z;
	}
};
const _vector$c = /*@__PURE__*/ new Vector3();
const _quaternion$5 = /*@__PURE__*/ new Quaternion();
/**
* Represents a 3x3 matrix.
*
* A Note on Row-Major and Column-Major Ordering:
*
* The constructor and {@link Matrix3#set} method take arguments in
* [row-major](https://en.wikipedia.org/wiki/Row-_and_column-major_order#Column-major_order)
* order, while internally they are stored in the {@link Matrix3#elements} array in column-major order.
* This means that calling:
* ```js
* const m = new THREE.Matrix();
* m.set( 11, 12, 13,
*        21, 22, 23,
*        31, 32, 33 );
* ```
* will result in the elements array containing:
* ```js
* m.elements = [ 11, 21, 31,
*                12, 22, 32,
*                13, 23, 33 ];
* ```
* and internally all calculations are performed using column-major ordering.
* However, as the actual ordering makes no difference mathematically and
* most people are used to thinking about matrices in row-major order, the
* three.js documentation shows matrices in row-major order. Just bear in
* mind that if you are reading the source code, you'll have to take the
* transpose of any matrices outlined here to make sense of the calculations.
*/
var Matrix3 = class Matrix3 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Matrix3.prototype.isMatrix3 = true;
	}
	/**
	* Constructs a new 3x3 matrix. The arguments are supposed to be
	* in row-major order. If no arguments are provided, the constructor
	* initializes the matrix as an identity matrix.
	*
	* @param {number} [n11] - 1-1 matrix element.
	* @param {number} [n12] - 1-2 matrix element.
	* @param {number} [n13] - 1-3 matrix element.
	* @param {number} [n21] - 2-1 matrix element.
	* @param {number} [n22] - 2-2 matrix element.
	* @param {number} [n23] - 2-3 matrix element.
	* @param {number} [n31] - 3-1 matrix element.
	* @param {number} [n32] - 3-2 matrix element.
	* @param {number} [n33] - 3-3 matrix element.
	*/
	constructor(n11, n12, n13, n21, n22, n23, n31, n32, n33) {
		/**
		* A column-major list of matrix values.
		*
		* @type {Array<number>}
		*/
		this.elements = [
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			1
		];
		if (n11 !== void 0) this.set(n11, n12, n13, n21, n22, n23, n31, n32, n33);
	}
	/**
	* Sets the elements of the matrix.The arguments are supposed to be
	* in row-major order.
	*
	* @param {number} [n11] - 1-1 matrix element.
	* @param {number} [n12] - 1-2 matrix element.
	* @param {number} [n13] - 1-3 matrix element.
	* @param {number} [n21] - 2-1 matrix element.
	* @param {number} [n22] - 2-2 matrix element.
	* @param {number} [n23] - 2-3 matrix element.
	* @param {number} [n31] - 3-1 matrix element.
	* @param {number} [n32] - 3-2 matrix element.
	* @param {number} [n33] - 3-3 matrix element.
	* @return {Matrix3} A reference to this matrix.
	*/
	set(n11, n12, n13, n21, n22, n23, n31, n32, n33) {
		const te = this.elements;
		te[0] = n11;
		te[1] = n21;
		te[2] = n31;
		te[3] = n12;
		te[4] = n22;
		te[5] = n32;
		te[6] = n13;
		te[7] = n23;
		te[8] = n33;
		return this;
	}
	/**
	* Sets this matrix to the 3x3 identity matrix.
	*
	* @return {Matrix3} A reference to this matrix.
	*/
	identity() {
		this.set(1, 0, 0, 0, 1, 0, 0, 0, 1);
		return this;
	}
	/**
	* Copies the values of the given matrix to this instance.
	*
	* @param {Matrix3} m - The matrix to copy.
	* @return {Matrix3} A reference to this matrix.
	*/
	copy(m) {
		const te = this.elements;
		const me = m.elements;
		te[0] = me[0];
		te[1] = me[1];
		te[2] = me[2];
		te[3] = me[3];
		te[4] = me[4];
		te[5] = me[5];
		te[6] = me[6];
		te[7] = me[7];
		te[8] = me[8];
		return this;
	}
	/**
	* Extracts the basis of this matrix into the three axis vectors provided.
	*
	* @param {Vector3} xAxis - The basis's x axis.
	* @param {Vector3} yAxis - The basis's y axis.
	* @param {Vector3} zAxis - The basis's z axis.
	* @return {Matrix3} A reference to this matrix.
	*/
	extractBasis(xAxis, yAxis, zAxis) {
		xAxis.setFromMatrix3Column(this, 0);
		yAxis.setFromMatrix3Column(this, 1);
		zAxis.setFromMatrix3Column(this, 2);
		return this;
	}
	/**
	* Set this matrix to the upper 3x3 matrix of the given 4x4 matrix.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @return {Matrix3} A reference to this matrix.
	*/
	setFromMatrix4(m) {
		const me = m.elements;
		this.set(me[0], me[4], me[8], me[1], me[5], me[9], me[2], me[6], me[10]);
		return this;
	}
	/**
	* Post-multiplies this matrix by the given 3x3 matrix.
	*
	* @param {Matrix3} m - The matrix to multiply with.
	* @return {Matrix3} A reference to this matrix.
	*/
	multiply(m) {
		return this.multiplyMatrices(this, m);
	}
	/**
	* Pre-multiplies this matrix by the given 3x3 matrix.
	*
	* @param {Matrix3} m - The matrix to multiply with.
	* @return {Matrix3} A reference to this matrix.
	*/
	premultiply(m) {
		return this.multiplyMatrices(m, this);
	}
	/**
	* Multiples the given 3x3 matrices and stores the result
	* in this matrix.
	*
	* @param {Matrix3} a - The first matrix.
	* @param {Matrix3} b - The second matrix.
	* @return {Matrix3} A reference to this matrix.
	*/
	multiplyMatrices(a, b) {
		const ae = a.elements;
		const be = b.elements;
		const te = this.elements;
		const a11 = ae[0], a12 = ae[3], a13 = ae[6];
		const a21 = ae[1], a22 = ae[4], a23 = ae[7];
		const a31 = ae[2], a32 = ae[5], a33 = ae[8];
		const b11 = be[0], b12 = be[3], b13 = be[6];
		const b21 = be[1], b22 = be[4], b23 = be[7];
		const b31 = be[2], b32 = be[5], b33 = be[8];
		te[0] = a11 * b11 + a12 * b21 + a13 * b31;
		te[3] = a11 * b12 + a12 * b22 + a13 * b32;
		te[6] = a11 * b13 + a12 * b23 + a13 * b33;
		te[1] = a21 * b11 + a22 * b21 + a23 * b31;
		te[4] = a21 * b12 + a22 * b22 + a23 * b32;
		te[7] = a21 * b13 + a22 * b23 + a23 * b33;
		te[2] = a31 * b11 + a32 * b21 + a33 * b31;
		te[5] = a31 * b12 + a32 * b22 + a33 * b32;
		te[8] = a31 * b13 + a32 * b23 + a33 * b33;
		return this;
	}
	/**
	* Multiplies every component of the matrix by the given scalar.
	*
	* @param {number} s - The scalar.
	* @return {Matrix3} A reference to this matrix.
	*/
	multiplyScalar(s) {
		const te = this.elements;
		te[0] *= s;
		te[3] *= s;
		te[6] *= s;
		te[1] *= s;
		te[4] *= s;
		te[7] *= s;
		te[2] *= s;
		te[5] *= s;
		te[8] *= s;
		return this;
	}
	/**
	* Computes and returns the determinant of this matrix.
	*
	* @return {number} The determinant.
	*/
	determinant() {
		const te = this.elements;
		const a = te[0], b = te[1], c = te[2], d = te[3], e = te[4], f = te[5], g = te[6], h = te[7], i = te[8];
		return a * e * i - a * f * h - b * d * i + b * f * g + c * d * h - c * e * g;
	}
	/**
	* Inverts this matrix, using the [analytic method](https://en.wikipedia.org/wiki/Invertible_matrix#Analytic_solution).
	* You can not invert with a determinant of zero. If you attempt this, the method produces
	* a zero matrix instead.
	*
	* @return {Matrix3} A reference to this matrix.
	*/
	invert() {
		const te = this.elements, n11 = te[0], n21 = te[1], n31 = te[2], n12 = te[3], n22 = te[4], n32 = te[5], n13 = te[6], n23 = te[7], n33 = te[8], t11 = n33 * n22 - n32 * n23, t12 = n32 * n13 - n33 * n12, t13 = n23 * n12 - n22 * n13, det = n11 * t11 + n21 * t12 + n31 * t13;
		if (det === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
		const detInv = 1 / det;
		te[0] = t11 * detInv;
		te[1] = (n31 * n23 - n33 * n21) * detInv;
		te[2] = (n32 * n21 - n31 * n22) * detInv;
		te[3] = t12 * detInv;
		te[4] = (n33 * n11 - n31 * n13) * detInv;
		te[5] = (n31 * n12 - n32 * n11) * detInv;
		te[6] = t13 * detInv;
		te[7] = (n21 * n13 - n23 * n11) * detInv;
		te[8] = (n22 * n11 - n21 * n12) * detInv;
		return this;
	}
	/**
	* Transposes this matrix in place.
	*
	* @return {Matrix3} A reference to this matrix.
	*/
	transpose() {
		let tmp;
		const m = this.elements;
		tmp = m[1];
		m[1] = m[3];
		m[3] = tmp;
		tmp = m[2];
		m[2] = m[6];
		m[6] = tmp;
		tmp = m[5];
		m[5] = m[7];
		m[7] = tmp;
		return this;
	}
	/**
	* Computes the normal matrix which is the inverse transpose of the upper
	* left 3x3 portion of the given 4x4 matrix.
	*
	* @param {Matrix4} matrix4 - The 4x4 matrix.
	* @return {Matrix3} A reference to this matrix.
	*/
	getNormalMatrix(matrix4) {
		return this.setFromMatrix4(matrix4).invert().transpose();
	}
	/**
	* Transposes this matrix into the supplied array, and returns itself unchanged.
	*
	* @param {Array<number>} r - An array to store the transposed matrix elements.
	* @return {Matrix3} A reference to this matrix.
	*/
	transposeIntoArray(r) {
		const m = this.elements;
		r[0] = m[0];
		r[1] = m[3];
		r[2] = m[6];
		r[3] = m[1];
		r[4] = m[4];
		r[5] = m[7];
		r[6] = m[2];
		r[7] = m[5];
		r[8] = m[8];
		return this;
	}
	/**
	* Sets the UV transform matrix from offset, repeat, rotation, and center.
	*
	* @param {number} tx - Offset x.
	* @param {number} ty - Offset y.
	* @param {number} sx - Repeat x.
	* @param {number} sy - Repeat y.
	* @param {number} rotation - Rotation, in radians. Positive values rotate counterclockwise.
	* @param {number} cx - Center x of rotation.
	* @param {number} cy - Center y of rotation
	* @return {Matrix3} A reference to this matrix.
	*/
	setUvTransform(tx, ty, sx, sy, rotation, cx, cy) {
		const c = Math.cos(rotation);
		const s = Math.sin(rotation);
		this.set(sx * c, sx * s, -sx * (c * cx + s * cy) + cx + tx, -sy * s, sy * c, -sy * (-s * cx + c * cy) + cy + ty, 0, 0, 1);
		return this;
	}
	/**
	* Scales this matrix with the given scalar values.
	*
	* @deprecated
	* @param {number} sx - The amount to scale in the X axis.
	* @param {number} sy - The amount to scale in the Y axis.
	* @return {Matrix3} A reference to this matrix.
	*/
	scale(sx, sy) {
		warnOnce("Matrix3: .scale() is deprecated. Use .makeScale() instead.");
		this.premultiply(_m3.makeScale(sx, sy));
		return this;
	}
	/**
	* Rotates this matrix by the given angle.
	*
	* @deprecated
	* @param {number} theta - The rotation in radians.
	* @return {Matrix3} A reference to this matrix.
	*/
	rotate(theta) {
		warnOnce("Matrix3: .rotate() is deprecated. Use .makeRotation() instead.");
		this.premultiply(_m3.makeRotation(-theta));
		return this;
	}
	/**
	* Translates this matrix by the given scalar values.
	*
	* @deprecated
	* @param {number} tx - The amount to translate in the X axis.
	* @param {number} ty - The amount to translate in the Y axis.
	* @return {Matrix3} A reference to this matrix.
	*/
	translate(tx, ty) {
		warnOnce("Matrix3: .translate() is deprecated. Use .makeTranslation() instead.");
		this.premultiply(_m3.makeTranslation(tx, ty));
		return this;
	}
	/**
	* Sets this matrix as a 2D translation transform.
	*
	* @param {number|Vector2} x - The amount to translate in the X axis or alternatively a translation vector.
	* @param {number} y - The amount to translate in the Y axis.
	* @return {Matrix3} A reference to this matrix.
	*/
	makeTranslation(x, y) {
		if (x.isVector2) this.set(1, 0, x.x, 0, 1, x.y, 0, 0, 1);
		else this.set(1, 0, x, 0, 1, y, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a 2D rotational transformation.
	*
	* @param {number} theta - The rotation in radians.
	* @return {Matrix3} A reference to this matrix.
	*/
	makeRotation(theta) {
		const c = Math.cos(theta);
		const s = Math.sin(theta);
		this.set(c, -s, 0, s, c, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a 2D scale transform.
	*
	* @param {number} x - The amount to scale in the X axis.
	* @param {number} y - The amount to scale in the Y axis.
	* @return {Matrix3} A reference to this matrix.
	*/
	makeScale(x, y) {
		this.set(x, 0, 0, 0, y, 0, 0, 0, 1);
		return this;
	}
	/**
	* Returns `true` if this matrix is equal with the given one.
	*
	* @param {Matrix3} matrix - The matrix to test for equality.
	* @return {boolean} Whether this matrix is equal with the given one.
	*/
	equals(matrix) {
		const te = this.elements;
		const me = matrix.elements;
		for (let i = 0; i < 9; i++) if (te[i] !== me[i]) return false;
		return true;
	}
	/**
	* Sets the elements of the matrix from the given array.
	*
	* @param {Array<number>} array - The matrix elements in column-major order.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Matrix3} A reference to this matrix.
	*/
	fromArray(array, offset = 0) {
		for (let i = 0; i < 9; i++) this.elements[i] = array[i + offset];
		return this;
	}
	/**
	* Writes the elements of this matrix to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the matrix elements in column-major order.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The matrix elements in column-major order.
	*/
	toArray(array = [], offset = 0) {
		const te = this.elements;
		array[offset] = te[0];
		array[offset + 1] = te[1];
		array[offset + 2] = te[2];
		array[offset + 3] = te[3];
		array[offset + 4] = te[4];
		array[offset + 5] = te[5];
		array[offset + 6] = te[6];
		array[offset + 7] = te[7];
		array[offset + 8] = te[8];
		return array;
	}
	/**
	* Returns a matrix with copied values from this instance.
	*
	* @return {Matrix3} A clone of this instance.
	*/
	clone() {
		return new this.constructor().fromArray(this.elements);
	}
};
const _m3 = /*@__PURE__*/ new Matrix3();
const LINEAR_REC709_TO_XYZ = /*@__PURE__*/ new Matrix3().set(.4123908, .3575843, .1804808, .212639, .7151687, .0721923, .0193308, .1191948, .9505322);
const XYZ_TO_LINEAR_REC709 = /*@__PURE__*/ new Matrix3().set(3.2409699, -1.5373832, -.4986108, -.9692436, 1.8759675, .0415551, .0556301, -.203977, 1.0569715);
function createColorManagement() {
	const ColorManagement = {
		enabled: true,
		workingColorSpace: LinearSRGBColorSpace,
		/**
		* Implementations of supported color spaces.
		*
		* Required:
		*	- primaries: chromaticity coordinates [ rx ry gx gy bx by ]
		*	- whitePoint: reference white [ x y ]
		*	- transfer: transfer function (pre-defined)
		*	- toXYZ: Matrix3 RGB to XYZ transform
		*	- fromXYZ: Matrix3 XYZ to RGB transform
		*	- luminanceCoefficients: RGB luminance coefficients
		*
		* Optional:
		*  - outputColorSpaceConfig: { drawingBufferColorSpace: ColorSpace, toneMappingMode: 'extended' | 'standard' }
		*  - workingColorSpaceConfig: { unpackColorSpace: ColorSpace }
		*
		* Reference:
		* - https://www.russellcottrell.com/photo/matrixCalculator.htm
		*/
		spaces: {},
		convert: function(color, sourceColorSpace, targetColorSpace) {
			if (this.enabled === false || sourceColorSpace === targetColorSpace || !sourceColorSpace || !targetColorSpace) return color;
			if (this.spaces[sourceColorSpace].transfer === "srgb") {
				color.r = SRGBToLinear(color.r);
				color.g = SRGBToLinear(color.g);
				color.b = SRGBToLinear(color.b);
			}
			if (this.spaces[sourceColorSpace].primaries !== this.spaces[targetColorSpace].primaries) {
				color.applyMatrix3(this.spaces[sourceColorSpace].toXYZ);
				color.applyMatrix3(this.spaces[targetColorSpace].fromXYZ);
			}
			if (this.spaces[targetColorSpace].transfer === "srgb") {
				color.r = LinearToSRGB(color.r);
				color.g = LinearToSRGB(color.g);
				color.b = LinearToSRGB(color.b);
			}
			return color;
		},
		workingToColorSpace: function(color, targetColorSpace) {
			return this.convert(color, this.workingColorSpace, targetColorSpace);
		},
		colorSpaceToWorking: function(color, sourceColorSpace) {
			return this.convert(color, sourceColorSpace, this.workingColorSpace);
		},
		getPrimaries: function(colorSpace) {
			return this.spaces[colorSpace].primaries;
		},
		getTransfer: function(colorSpace) {
			if (colorSpace === "") return LinearTransfer;
			return this.spaces[colorSpace].transfer;
		},
		getToneMappingMode: function(colorSpace) {
			return this.spaces[colorSpace].outputColorSpaceConfig.toneMappingMode || "standard";
		},
		getLuminanceCoefficients: function(target, colorSpace = this.workingColorSpace) {
			return target.fromArray(this.spaces[colorSpace].luminanceCoefficients);
		},
		define: function(colorSpaces) {
			Object.assign(this.spaces, colorSpaces);
		},
		_getMatrix: function(targetMatrix, sourceColorSpace, targetColorSpace) {
			return targetMatrix.copy(this.spaces[sourceColorSpace].toXYZ).multiply(this.spaces[targetColorSpace].fromXYZ);
		},
		_getDrawingBufferColorSpace: function(colorSpace) {
			return this.spaces[colorSpace].outputColorSpaceConfig.drawingBufferColorSpace;
		},
		_getUnpackColorSpace: function(colorSpace = this.workingColorSpace) {
			return this.spaces[colorSpace].workingColorSpaceConfig.unpackColorSpace;
		},
		fromWorkingColorSpace: function(color, targetColorSpace) {
			warnOnce("ColorManagement: .fromWorkingColorSpace() has been renamed to .workingToColorSpace().");
			return ColorManagement.workingToColorSpace(color, targetColorSpace);
		},
		toWorkingColorSpace: function(color, sourceColorSpace) {
			warnOnce("ColorManagement: .toWorkingColorSpace() has been renamed to .colorSpaceToWorking().");
			return ColorManagement.colorSpaceToWorking(color, sourceColorSpace);
		}
	};
	/******************************************************************************
	* sRGB definitions
	*/
	const REC709_PRIMARIES = [
		.64,
		.33,
		.3,
		.6,
		.15,
		.06
	];
	const REC709_LUMINANCE_COEFFICIENTS = [
		.2126,
		.7152,
		.0722
	];
	const D65 = [.3127, .329];
	ColorManagement.define({
		[LinearSRGBColorSpace]: {
			primaries: REC709_PRIMARIES,
			whitePoint: D65,
			transfer: LinearTransfer,
			toXYZ: LINEAR_REC709_TO_XYZ,
			fromXYZ: XYZ_TO_LINEAR_REC709,
			luminanceCoefficients: REC709_LUMINANCE_COEFFICIENTS,
			workingColorSpaceConfig: { unpackColorSpace: SRGBColorSpace },
			outputColorSpaceConfig: { drawingBufferColorSpace: SRGBColorSpace }
		},
		[SRGBColorSpace]: {
			primaries: REC709_PRIMARIES,
			whitePoint: D65,
			transfer: SRGBTransfer,
			toXYZ: LINEAR_REC709_TO_XYZ,
			fromXYZ: XYZ_TO_LINEAR_REC709,
			luminanceCoefficients: REC709_LUMINANCE_COEFFICIENTS,
			outputColorSpaceConfig: { drawingBufferColorSpace: SRGBColorSpace }
		}
	});
	return ColorManagement;
}
const ColorManagement = /*@__PURE__*/ createColorManagement();
function SRGBToLinear(c) {
	return c < .04045 ? c * .0773993808 : Math.pow(c * .9478672986 + .0521327014, 2.4);
}
function LinearToSRGB(c) {
	return c < .0031308 ? c * 12.92 : 1.055 * Math.pow(c, .41666) - .055;
}
let _canvas;
/**
* A class containing utility functions for images.
*
* @hideconstructor
*/
var ImageUtils = class {
	/**
	* Returns a data URI containing a representation of the given image.
	*
	* @param {(HTMLImageElement|HTMLCanvasElement)} image - The image object.
	* @param {string} [type='image/png'] - Indicates the image format.
	* @return {string} The data URI.
	*/
	static getDataURL(image, type = "image/png") {
		if (/^data:/i.test(image.src)) return image.src;
		if (typeof HTMLCanvasElement === "undefined") return image.src;
		let canvas;
		if (image instanceof HTMLCanvasElement) canvas = image;
		else {
			if (_canvas === void 0) _canvas = createElementNS("canvas");
			_canvas.width = image.width;
			_canvas.height = image.height;
			const context = _canvas.getContext("2d");
			if (image instanceof ImageData) context.putImageData(image, 0, 0);
			else context.drawImage(image, 0, 0, image.width, image.height);
			canvas = _canvas;
		}
		return canvas.toDataURL(type);
	}
	/**
	* Converts the given sRGB image data to linear color space.
	*
	* @param {(HTMLImageElement|HTMLCanvasElement|ImageBitmap|Object)} image - The image object.
	* @return {HTMLCanvasElement|Object} The converted image.
	*/
	static sRGBToLinear(image) {
		if (typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement || typeof HTMLCanvasElement !== "undefined" && image instanceof HTMLCanvasElement || typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) {
			const canvas = createElementNS("canvas");
			canvas.width = image.width;
			canvas.height = image.height;
			const context = canvas.getContext("2d");
			context.drawImage(image, 0, 0, image.width, image.height);
			const imageData = context.getImageData(0, 0, image.width, image.height);
			const data = imageData.data;
			for (let i = 0; i < data.length; i++) data[i] = SRGBToLinear(data[i] / 255) * 255;
			context.putImageData(imageData, 0, 0);
			return canvas;
		} else if (image.data) {
			const data = image.data.slice(0);
			for (let i = 0; i < data.length; i++) if (data instanceof Uint8Array || data instanceof Uint8ClampedArray) data[i] = Math.floor(SRGBToLinear(data[i] / 255) * 255);
			else data[i] = SRGBToLinear(data[i]);
			return {
				data,
				width: image.width,
				height: image.height
			};
		} else {
			warn("ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied.");
			return image;
		}
	}
};
let _sourceId = 0;
/**
* Represents the data source of a texture.
*
* The main purpose of this class is to decouple the data definition from the texture
* definition so the same data can be used with multiple texture instances.
*/
var TextureSource = class {
	/**
	* Constructs a new texture source.
	*
	* @param {any} [data=null] - The data definition of a texture.
	*/
	constructor(data = null) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isTextureSource = true;
		/**
		* The ID of the source.
		*
		* @name TextureSource#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _sourceId++ });
		/**
		* The UUID of the source.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
		/**
		* The data definition of a texture.
		*
		* @type {any}
		*/
		this.data = data;
		/**
		* This property is only relevant when {@link TextureSource#needsUpdate} is set to `true` and
		* provides more control on how texture data should be processed. When `dataReady` is set
		* to `false`, the engine performs the memory allocation (if necessary) but does not transfer
		* the data into the GPU memory.
		*
		* @type {boolean}
		* @default true
		*/
		this.dataReady = true;
		/**
		* This starts at `0` and counts how many times {@link TextureSource#needsUpdate} is set to `true`.
		*
		* @type {number}
		* @readonly
		* @default 0
		*/
		this.version = 0;
	}
	/**
	* Returns the dimensions of the source into the given target vector.
	*
	* @param {(Vector2|Vector3)} target - The target object the result is written into.
	* @return {(Vector2|Vector3)} The dimensions of the source.
	*/
	getSize(target) {
		const data = this.data;
		if (typeof HTMLVideoElement !== "undefined" && data instanceof HTMLVideoElement) target.set(data.videoWidth, data.videoHeight, 0);
		else if (typeof VideoFrame !== "undefined" && data instanceof VideoFrame) target.set(data.displayWidth, data.displayHeight, 0);
		else if (data !== null) target.set(data.width, data.height, data.depth || 0);
		else target.set(0, 0, 0);
		return target;
	}
	/**
	* When the property is set to `true`, the engine allocates the memory
	* for the texture (if necessary) and triggers the actual texture upload
	* to the GPU next time the source is used.
	*
	* @type {boolean}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		if (value === true) this.version++;
	}
	/**
	* Serializes the source into JSON.
	*
	* @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized source.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON(meta) {
		const isRootObject = meta === void 0 || typeof meta === "string";
		if (!isRootObject && meta.images[this.uuid] !== void 0) return meta.images[this.uuid];
		const output = {
			uuid: this.uuid,
			url: ""
		};
		const data = this.data;
		if (data !== null) {
			let url;
			if (Array.isArray(data)) {
				url = [];
				for (let i = 0, l = data.length; i < l; i++) if (data[i].isDataTexture) url.push(serializeImage(data[i].image));
				else url.push(serializeImage(data[i]));
			} else url = serializeImage(data);
			output.url = url;
		}
		if (!isRootObject) meta.images[this.uuid] = output;
		return output;
	}
};
function serializeImage(image) {
	if (typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement || typeof HTMLCanvasElement !== "undefined" && image instanceof HTMLCanvasElement || typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) return ImageUtils.getDataURL(image);
	else if (image.data) return {
		data: Array.from(image.data),
		width: image.width,
		height: image.height,
		type: image.data.constructor.name
	};
	else {
		warn("Texture: Unable to serialize Texture.");
		return {};
	}
}
let _textureId = 0;
const _tempVec3 = /*@__PURE__*/ new Vector3();
/**
* Base class for all textures.
*
* Note: After the initial use of a texture, its dimensions, format, and type
* cannot be changed. Instead, call {@link Texture#dispose} on the texture and instantiate a new one.
*
* @augments EventDispatcher
*/
var Texture = class Texture extends EventDispatcher {
	/**
	* Constructs a new texture.
	*
	* @param {?Object} [image=Texture.DEFAULT_IMAGE] - The image holding the texture data.
	* @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
	* @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
	* @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
	* @param {number} [magFilter=LinearFilter] - The mag filter value.
	* @param {number} [minFilter=LinearMipmapLinearFilter] - The min filter value.
	* @param {number} [format=RGBAFormat] - The texture format.
	* @param {number} [type=UnsignedByteType] - The texture type.
	* @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
	* @param {string} [colorSpace=NoColorSpace] - The color space.
	*/
	constructor(image = Texture.DEFAULT_IMAGE, mapping = Texture.DEFAULT_MAPPING, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping, magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType, anisotropy = Texture.DEFAULT_ANISOTROPY, colorSpace = "") {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isTexture = true;
		/**
		* The ID of the texture.
		*
		* @name Texture#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _textureId++ });
		/**
		* The UUID of the texture.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
		/**
		* The name of the texture.
		*
		* @type {string}
		*/
		this.name = "";
		/**
		* The data definition of a texture. A reference to the data source can be
		* shared across textures. This is often useful in context of spritesheets
		* where multiple textures render the same data but with different texture
		* transformations.
		*
		* @type {TextureSource}
		*/
		this.source = new TextureSource(image);
		/**
		* An array holding user-defined mipmaps.
		*
		* @type {Array<Object>}
		*/
		this.mipmaps = [];
		/**
		* How the texture is applied to the object. The value `UVMapping`
		* is the default, where texture or uv coordinates are used to apply the map.
		*
		* @type {(UVMapping|CubeReflectionMapping|CubeRefractionMapping|EquirectangularReflectionMapping|EquirectangularRefractionMapping|CubeUVReflectionMapping)}
		* @default UVMapping
		*/
		this.mapping = mapping;
		/**
		* Lets you select the uv attribute to map the texture to. `0` for `uv`,
		* `1` for `uv1`, `2` for `uv2` and `3` for `uv3`.
		*
		* @type {number}
		* @default 0
		*/
		this.channel = 0;
		/**
		* This defines how the texture is wrapped horizontally and corresponds to
		* *U* in UV mapping.
		*
		* @type {(RepeatWrapping|ClampToEdgeWrapping|MirroredRepeatWrapping)}
		* @default ClampToEdgeWrapping
		*/
		this.wrapS = wrapS;
		/**
		* This defines how the texture is wrapped horizontally and corresponds to
		* *V* in UV mapping.
		*
		* @type {(RepeatWrapping|ClampToEdgeWrapping|MirroredRepeatWrapping)}
		* @default ClampToEdgeWrapping
		*/
		this.wrapT = wrapT;
		/**
		* How the texture is sampled when a texel covers more than one pixel.
		*
		* @type {(NearestFilter|NearestMipmapNearestFilter|NearestMipmapLinearFilter|LinearFilter|LinearMipmapNearestFilter|LinearMipmapLinearFilter)}
		* @default LinearFilter
		*/
		this.magFilter = magFilter;
		/**
		* How the texture is sampled when a texel covers less than one pixel.
		*
		* @type {(NearestFilter|NearestMipmapNearestFilter|NearestMipmapLinearFilter|LinearFilter|LinearMipmapNearestFilter|LinearMipmapLinearFilter)}
		* @default LinearMipmapLinearFilter
		*/
		this.minFilter = minFilter;
		/**
		* The number of samples taken along the axis through the pixel that has the
		* highest density of texels. By default, this value is `1`. A higher value
		* gives a less blurry result than a basic mipmap, at the cost of more
		* texture samples being used.
		*
		* @type {number}
		* @default Texture.DEFAULT_ANISOTROPY
		*/
		this.anisotropy = anisotropy;
		/**
		* The format of the texture.
		*
		* @type {number}
		* @default RGBAFormat
		*/
		this.format = format;
		/**
		* The default internal format is derived from {@link Texture#format} and {@link Texture#type} and
		* defines how the texture data is going to be stored on the GPU.
		*
		* This property allows to overwrite the default format.
		*
		* @type {?string}
		* @default null
		*/
		this.internalFormat = null;
		/**
		* The data type of the texture.
		*
		* @type {number}
		* @default UnsignedByteType
		*/
		this.type = type;
		/**
		* How much a single repetition of the texture is offset from the beginning,
		* in each direction U and V. Typical range is `0.0` to `1.0`.
		*
		* @type {Vector2}
		* @default (0,0)
		*/
		this.offset = new Vector2(0, 0);
		/**
		* How many times the texture is repeated across the surface, in each
		* direction U and V. If repeat is set greater than `1` in either direction,
		* the corresponding wrap parameter should also be set to `RepeatWrapping`
		* or `MirroredRepeatWrapping` to achieve the desired tiling effect.
		*
		* @type {Vector2}
		* @default (1,1)
		*/
		this.repeat = new Vector2(1, 1);
		/**
		* The point around which rotation occurs. A value of `(0.5, 0.5)` corresponds
		* to the center of the texture. Default is `(0, 0)`, the lower left.
		*
		* @type {Vector2}
		* @default (0,0)
		*/
		this.center = new Vector2(0, 0);
		/**
		* How much the texture is rotated around the center point, in radians.
		* Positive values are counter-clockwise.
		*
		* @type {number}
		* @default 0
		*/
		this.rotation = 0;
		/**
		* Whether to update the texture's uv-transformation {@link Texture#matrix}
		* from the properties {@link Texture#offset}, {@link Texture#repeat},
		* {@link Texture#rotation}, and {@link Texture#center}.
		*
		* Set this to `false` if you are specifying the uv-transform matrix directly.
		*
		* @type {boolean}
		* @default true
		*/
		this.matrixAutoUpdate = true;
		/**
		* The uv-transformation matrix of the texture.
		*
		* @type {Matrix3}
		*/
		this.matrix = new Matrix3();
		/**
		* Whether to generate mipmaps (if possible) for a texture.
		*
		* Set this to `false` if you are creating mipmaps manually.
		*
		* @type {boolean}
		* @default true
		*/
		this.generateMipmaps = true;
		/**
		* If set to `true`, the alpha channel, if present, is multiplied into the
		* color channels when the texture is uploaded to the GPU.
		*
		* Note that this property has no effect when using `ImageBitmap`. You need to
		* configure premultiply alpha on bitmap creation instead.
		*
		* @type {boolean}
		* @default false
		*/
		this.premultiplyAlpha = false;
		/**
		* If set to `true`, the texture is flipped along the vertical axis when
		* uploaded to the GPU.
		*
		* Note that this property has no effect when using `ImageBitmap`. You need to
		* configure the flip on bitmap creation instead.
		*
		* @type {boolean}
		* @default true
		*/
		this.flipY = true;
		/**
		* Specifies the alignment requirements for the start of each pixel row in memory.
		* The allowable values are `1` (byte-alignment), `2` (rows aligned to even-numbered bytes),
		* `4` (word-alignment), and `8` (rows start on double-word boundaries).
		*
		* @type {number}
		* @default 4
		*/
		this.unpackAlignment = 4;
		/**
		* Textures containing color data should be annotated with `SRGBColorSpace` or `LinearSRGBColorSpace`.
		*
		* @type {string}
		* @default NoColorSpace
		*/
		this.colorSpace = colorSpace;
		/**
		* An object that can be used to store custom data about the texture. It
		* should not hold references to functions as these will not be cloned.
		*
		* @type {Object}
		*/
		this.userData = {};
		/**
		* This can be used to only update a subregion or specific rows of the texture (for example, just the
		* first 3 rows). Use the `addUpdateRange()` function to add ranges to this array.
		*
		* @type {Array<Object>}
		*/
		this.updateRanges = [];
		/**
		* This starts at `0` and counts how many times {@link Texture#needsUpdate} is set to `true`.
		*
		* @type {number}
		* @readonly
		* @default 0
		*/
		this.version = 0;
		/**
		* A callback function, called when the texture is updated (e.g., when
		* {@link Texture#needsUpdate} has been set to true and then the texture is used).
		*
		* @type {?Function}
		* @default null
		*/
		this.onUpdate = null;
		/**
		* An optional back reference to the textures render target.
		*
		* @type {?(RenderTarget|WebGLRenderTarget)}
		* @default null
		*/
		this.renderTarget = null;
		/**
		* Indicates whether a texture belongs to a render target or not.
		*
		* @type {boolean}
		* @readonly
		* @default false
		*/
		this.isRenderTargetTexture = false;
		/**
		* Indicates if a texture should be handled like a texture array.
		*
		* @type {boolean}
		* @readonly
		* @default false
		*/
		this.isArrayTexture = image && image.depth && image.depth > 1 ? true : false;
		/**
		* Indicates whether this texture should be processed by `PMREMGenerator` or not
		* (only relevant for render target textures).
		*
		* @type {number}
		* @readonly
		* @default 0
		*/
		this.pmremVersion = 0;
		/**
		* Whether the texture should use one of the 16 bit integer formats which are normalized
		* to [0, 1] or [-1, 1] (depending on signed/unsigned) when sampled.
		*
		* @type {boolean}
		* @default false
		*/
		this.normalized = false;
	}
	/**
	* The width of the texture in pixels.
	*/
	get width() {
		return this.source.getSize(_tempVec3).x;
	}
	/**
	* The height of the texture in pixels.
	*/
	get height() {
		return this.source.getSize(_tempVec3).y;
	}
	/**
	* The depth of the texture in pixels.
	*/
	get depth() {
		return this.source.getSize(_tempVec3).z;
	}
	/**
	* The image object holding the texture data.
	*
	* @type {?Object}
	*/
	get image() {
		return this.source.data;
	}
	set image(value) {
		this.source.data = value;
	}
	/**
	* Updates the texture transformation matrix from the properties {@link Texture#offset},
	* {@link Texture#repeat}, {@link Texture#rotation}, and {@link Texture#center}.
	*/
	updateMatrix() {
		this.matrix.setUvTransform(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y);
	}
	/**
	* Adds a range of data in the data texture to be updated on the GPU.
	*
	* @param {number} start - Position at which to start update.
	* @param {number} count - The number of components to update.
	*/
	addUpdateRange(start, count) {
		this.updateRanges.push({
			start,
			count
		});
	}
	/**
	* Clears the update ranges.
	*/
	clearUpdateRanges() {
		this.updateRanges.length = 0;
	}
	/**
	* Returns a new texture with copied values from this instance.
	*
	* @return {Texture} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Copies the values of the given texture to this instance.
	*
	* @param {Texture} source - The texture to copy.
	* @return {Texture} A reference to this instance.
	*/
	copy(source) {
		this.name = source.name;
		this.source = source.source;
		this.mipmaps = source.mipmaps.slice(0);
		this.mapping = source.mapping;
		this.channel = source.channel;
		this.wrapS = source.wrapS;
		this.wrapT = source.wrapT;
		this.magFilter = source.magFilter;
		this.minFilter = source.minFilter;
		this.anisotropy = source.anisotropy;
		this.format = source.format;
		this.internalFormat = source.internalFormat;
		this.type = source.type;
		this.normalized = source.normalized;
		this.offset.copy(source.offset);
		this.repeat.copy(source.repeat);
		this.center.copy(source.center);
		this.rotation = source.rotation;
		this.matrixAutoUpdate = source.matrixAutoUpdate;
		this.matrix.copy(source.matrix);
		this.generateMipmaps = source.generateMipmaps;
		this.premultiplyAlpha = source.premultiplyAlpha;
		this.flipY = source.flipY;
		this.unpackAlignment = source.unpackAlignment;
		this.colorSpace = source.colorSpace;
		this.renderTarget = source.renderTarget;
		this.isRenderTargetTexture = source.isRenderTargetTexture;
		this.isArrayTexture = source.isArrayTexture;
		this.userData = JSON.parse(JSON.stringify(source.userData));
		this.needsUpdate = true;
		return this;
	}
	/**
	* Sets this texture's properties based on `values`.
	* @param {Object} values - A container with texture parameters.
	*/
	setValues(values) {
		for (const key in values) {
			const newValue = values[key];
			if (newValue === void 0) {
				warn(`Texture.setValues(): parameter '${key}' has value of undefined.`);
				continue;
			}
			const currentValue = this[key];
			if (currentValue === void 0) {
				warn(`Texture.setValues(): property '${key}' does not exist.`);
				continue;
			}
			if (currentValue && newValue && currentValue.isVector2 && newValue.isVector2) currentValue.copy(newValue);
			else if (currentValue && newValue && currentValue.isVector3 && newValue.isVector3) currentValue.copy(newValue);
			else if (currentValue && newValue && currentValue.isMatrix3 && newValue.isMatrix3) currentValue.copy(newValue);
			else this[key] = newValue;
		}
	}
	/**
	* Serializes the texture into JSON.
	*
	* @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized texture.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON(meta) {
		const isRootObject = meta === void 0 || typeof meta === "string";
		if (!isRootObject && meta.textures[this.uuid] !== void 0) return meta.textures[this.uuid];
		const output = {
			metadata: {
				version: 4.7,
				type: "Texture",
				generator: "Texture.toJSON"
			},
			uuid: this.uuid,
			name: this.name,
			image: this.source.toJSON(meta).uuid,
			mapping: this.mapping,
			channel: this.channel,
			repeat: [this.repeat.x, this.repeat.y],
			offset: [this.offset.x, this.offset.y],
			center: [this.center.x, this.center.y],
			rotation: this.rotation,
			wrap: [this.wrapS, this.wrapT],
			format: this.format,
			internalFormat: this.internalFormat,
			type: this.type,
			normalized: this.normalized,
			colorSpace: this.colorSpace,
			minFilter: this.minFilter,
			magFilter: this.magFilter,
			anisotropy: this.anisotropy,
			flipY: this.flipY,
			generateMipmaps: this.generateMipmaps,
			premultiplyAlpha: this.premultiplyAlpha,
			unpackAlignment: this.unpackAlignment
		};
		if (Object.keys(this.userData).length > 0) output.userData = this.userData;
		if (!isRootObject) meta.textures[this.uuid] = output;
		return output;
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*
	* @fires Texture#dispose
	*/
	dispose() {
		/**
		* Fires when the texture has been disposed of.
		*
		* @event Texture#dispose
		* @type {Object}
		*/
		this.dispatchEvent({ type: "dispose" });
	}
	/**
	* Transforms the given uv vector with the textures uv transformation matrix.
	*
	* @param {Vector2} uv - The uv vector.
	* @return {Vector2} The transformed uv vector.
	*/
	transformUv(uv) {
		if (this.mapping !== 300) return uv;
		uv.applyMatrix3(this.matrix);
		if (uv.x < 0 || uv.x > 1) switch (this.wrapS) {
			case RepeatWrapping:
				uv.x = uv.x - Math.floor(uv.x);
				break;
			case ClampToEdgeWrapping:
				uv.x = uv.x < 0 ? 0 : 1;
				break;
			case MirroredRepeatWrapping: if (Math.abs(Math.floor(uv.x) % 2) === 1) uv.x = Math.ceil(uv.x) - uv.x;
			else uv.x = uv.x - Math.floor(uv.x);
		}
		if (uv.y < 0 || uv.y > 1) switch (this.wrapT) {
			case RepeatWrapping:
				uv.y = uv.y - Math.floor(uv.y);
				break;
			case ClampToEdgeWrapping:
				uv.y = uv.y < 0 ? 0 : 1;
				break;
			case MirroredRepeatWrapping: if (Math.abs(Math.floor(uv.y) % 2) === 1) uv.y = Math.ceil(uv.y) - uv.y;
			else uv.y = uv.y - Math.floor(uv.y);
		}
		if (this.flipY) uv.y = 1 - uv.y;
		return uv;
	}
	/**
	* Setting this property to `true` indicates the engine the texture
	* must be updated in the next render. This triggers a texture upload
	* to the GPU and ensures correct texture parameter configuration.
	*
	* @type {boolean}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		if (value === true) {
			this.version++;
			this.source.needsUpdate = true;
		}
	}
	/**
	* Setting this property to `true` indicates the engine the PMREM
	* must be regenerated.
	*
	* @type {boolean}
	* @default false
	* @param {boolean} value
	*/
	set needsPMREMUpdate(value) {
		if (value === true) this.pmremVersion++;
	}
};
/**
* The default image for all textures.
*
* @static
* @type {?Image}
* @default null
*/
Texture.DEFAULT_IMAGE = null;
/**
* The default mapping for all textures.
*
* @static
* @type {number}
* @default UVMapping
*/
Texture.DEFAULT_MAPPING = 300;
/**
* The default anisotropy value for all textures.
*
* @static
* @type {number}
* @default 1
*/
Texture.DEFAULT_ANISOTROPY = 1;
/**
* Class representing a 4D vector. A 4D vector is an ordered quadruplet of numbers
* (labeled x, y, z and w), which can be used to represent a number of things, such as:
*
* - A point in 4D space.
* - A direction and length in 4D space. In three.js the length will
* always be the Euclidean distance(straight-line distance) from `(0, 0, 0, 0)` to `(x, y, z, w)`
* and the direction is also measured from `(0, 0, 0, 0)` towards `(x, y, z, w)`.
* - Any arbitrary ordered quadruplet of numbers.
*
* There are other things a 4D vector can be used to represent, however these
* are the most common uses in *three.js*.
*
* Iterating through a vector instance will yield its components `(x, y, z, w)` in
* the corresponding order.
* ```js
* const a = new THREE.Vector4( 0, 1, 0, 0 );
*
* //no arguments; will be initialised to (0, 0, 0, 1)
* const b = new THREE.Vector4( );
*
* const d = a.dot( b );
* ```
*/
var Vector4 = class Vector4 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Vector4.prototype.isVector4 = true;
	}
	/**
	* Constructs a new 4D vector.
	*
	* @param {number} [x=0] - The x value of this vector.
	* @param {number} [y=0] - The y value of this vector.
	* @param {number} [z=0] - The z value of this vector.
	* @param {number} [w=1] - The w value of this vector.
	*/
	constructor(x = 0, y = 0, z = 0, w = 1) {
		/**
		* The x value of this vector.
		*
		* @type {number}
		*/
		this.x = x;
		/**
		* The y value of this vector.
		*
		* @type {number}
		*/
		this.y = y;
		/**
		* The z value of this vector.
		*
		* @type {number}
		*/
		this.z = z;
		/**
		* The w value of this vector.
		*
		* @type {number}
		*/
		this.w = w;
	}
	/**
	* Alias for {@link Vector4#z}.
	*
	* @type {number}
	*/
	get width() {
		return this.z;
	}
	set width(value) {
		this.z = value;
	}
	/**
	* Alias for {@link Vector4#w}.
	*
	* @type {number}
	*/
	get height() {
		return this.w;
	}
	set height(value) {
		this.w = value;
	}
	/**
	* Sets the vector components.
	*
	* @param {number} x - The value of the x component.
	* @param {number} y - The value of the y component.
	* @param {number} z - The value of the z component.
	* @param {number} w - The value of the w component.
	* @return {Vector4} A reference to this vector.
	*/
	set(x, y, z, w) {
		this.x = x;
		this.y = y;
		this.z = z;
		this.w = w;
		return this;
	}
	/**
	* Sets the vector components to the same value.
	*
	* @param {number} scalar - The value to set for all vector components.
	* @return {Vector4} A reference to this vector.
	*/
	setScalar(scalar) {
		this.x = scalar;
		this.y = scalar;
		this.z = scalar;
		this.w = scalar;
		return this;
	}
	/**
	* Sets the vector's x component to the given value
	*
	* @param {number} x - The value to set.
	* @return {Vector4} A reference to this vector.
	*/
	setX(x) {
		this.x = x;
		return this;
	}
	/**
	* Sets the vector's y component to the given value
	*
	* @param {number} y - The value to set.
	* @return {Vector4} A reference to this vector.
	*/
	setY(y) {
		this.y = y;
		return this;
	}
	/**
	* Sets the vector's z component to the given value
	*
	* @param {number} z - The value to set.
	* @return {Vector4} A reference to this vector.
	*/
	setZ(z) {
		this.z = z;
		return this;
	}
	/**
	* Sets the vector's w component to the given value
	*
	* @param {number} w - The value to set.
	* @return {Vector4} A reference to this vector.
	*/
	setW(w) {
		this.w = w;
		return this;
	}
	/**
	* Allows to set a vector component with an index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y,
	* `2` equals to z, `3` equals to w.
	* @param {number} value - The value to set.
	* @return {Vector4} A reference to this vector.
	*/
	setComponent(index, value) {
		switch (index) {
			case 0:
				this.x = value;
				break;
			case 1:
				this.y = value;
				break;
			case 2:
				this.z = value;
				break;
			case 3:
				this.w = value;
				break;
			default: throw new Error("THREE.Vector4: index is out of range: " + index);
		}
		return this;
	}
	/**
	* Returns the value of the vector component which matches the given index.
	*
	* @param {number} index - The component index. `0` equals to x, `1` equals to y,
	* `2` equals to z, `3` equals to w.
	* @return {number} A vector component value.
	*/
	getComponent(index) {
		switch (index) {
			case 0: return this.x;
			case 1: return this.y;
			case 2: return this.z;
			case 3: return this.w;
			default: throw new Error("THREE.Vector4: index is out of range: " + index);
		}
	}
	/**
	* Returns a new vector with copied values from this instance.
	*
	* @return {Vector4} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this.x, this.y, this.z, this.w);
	}
	/**
	* Copies the values of the given vector to this instance.
	*
	* @param {Vector3|Vector4} v - The vector to copy.
	* @return {Vector4} A reference to this vector.
	*/
	copy(v) {
		this.x = v.x;
		this.y = v.y;
		this.z = v.z;
		this.w = v.w !== void 0 ? v.w : 1;
		return this;
	}
	/**
	* Adds the given vector to this instance.
	*
	* @param {Vector4} v - The vector to add.
	* @return {Vector4} A reference to this vector.
	*/
	add(v) {
		this.x += v.x;
		this.y += v.y;
		this.z += v.z;
		this.w += v.w;
		return this;
	}
	/**
	* Adds the given scalar value to all components of this instance.
	*
	* @param {number} s - The scalar to add.
	* @return {Vector4} A reference to this vector.
	*/
	addScalar(s) {
		this.x += s;
		this.y += s;
		this.z += s;
		this.w += s;
		return this;
	}
	/**
	* Adds the given vectors and stores the result in this instance.
	*
	* @param {Vector4} a - The first vector.
	* @param {Vector4} b - The second vector.
	* @return {Vector4} A reference to this vector.
	*/
	addVectors(a, b) {
		this.x = a.x + b.x;
		this.y = a.y + b.y;
		this.z = a.z + b.z;
		this.w = a.w + b.w;
		return this;
	}
	/**
	* Adds the given vector scaled by the given factor to this instance.
	*
	* @param {Vector4} v - The vector.
	* @param {number} s - The factor that scales `v`.
	* @return {Vector4} A reference to this vector.
	*/
	addScaledVector(v, s) {
		this.x += v.x * s;
		this.y += v.y * s;
		this.z += v.z * s;
		this.w += v.w * s;
		return this;
	}
	/**
	* Subtracts the given vector from this instance.
	*
	* @param {Vector4} v - The vector to subtract.
	* @return {Vector4} A reference to this vector.
	*/
	sub(v) {
		this.x -= v.x;
		this.y -= v.y;
		this.z -= v.z;
		this.w -= v.w;
		return this;
	}
	/**
	* Subtracts the given scalar value from all components of this instance.
	*
	* @param {number} s - The scalar to subtract.
	* @return {Vector4} A reference to this vector.
	*/
	subScalar(s) {
		this.x -= s;
		this.y -= s;
		this.z -= s;
		this.w -= s;
		return this;
	}
	/**
	* Subtracts the given vectors and stores the result in this instance.
	*
	* @param {Vector4} a - The first vector.
	* @param {Vector4} b - The second vector.
	* @return {Vector4} A reference to this vector.
	*/
	subVectors(a, b) {
		this.x = a.x - b.x;
		this.y = a.y - b.y;
		this.z = a.z - b.z;
		this.w = a.w - b.w;
		return this;
	}
	/**
	* Multiplies the given vector with this instance.
	*
	* @param {Vector4} v - The vector to multiply.
	* @return {Vector4} A reference to this vector.
	*/
	multiply(v) {
		this.x *= v.x;
		this.y *= v.y;
		this.z *= v.z;
		this.w *= v.w;
		return this;
	}
	/**
	* Multiplies the given scalar value with all components of this instance.
	*
	* @param {number} scalar - The scalar to multiply.
	* @return {Vector4} A reference to this vector.
	*/
	multiplyScalar(scalar) {
		this.x *= scalar;
		this.y *= scalar;
		this.z *= scalar;
		this.w *= scalar;
		return this;
	}
	/**
	* Multiplies this vector with the given 4x4 matrix.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @return {Vector4} A reference to this vector.
	*/
	applyMatrix4(m) {
		const x = this.x, y = this.y, z = this.z, w = this.w;
		const e = m.elements;
		this.x = e[0] * x + e[4] * y + e[8] * z + e[12] * w;
		this.y = e[1] * x + e[5] * y + e[9] * z + e[13] * w;
		this.z = e[2] * x + e[6] * y + e[10] * z + e[14] * w;
		this.w = e[3] * x + e[7] * y + e[11] * z + e[15] * w;
		return this;
	}
	/**
	* Divides this instance by the given vector.
	*
	* @param {Vector4} v - The vector to divide.
	* @return {Vector4} A reference to this vector.
	*/
	divide(v) {
		this.x /= v.x;
		this.y /= v.y;
		this.z /= v.z;
		this.w /= v.w;
		return this;
	}
	/**
	* Divides this vector by the given scalar.
	*
	* @param {number} scalar - The scalar to divide.
	* @return {Vector4} A reference to this vector.
	*/
	divideScalar(scalar) {
		return this.multiplyScalar(1 / scalar);
	}
	/**
	* Sets the x, y and z components of this
	* vector to the quaternion's axis and w to the angle.
	*
	* @param {Quaternion} q - The Quaternion to set.
	* @return {Vector4} A reference to this vector.
	*/
	setAxisAngleFromQuaternion(q) {
		this.w = 2 * Math.acos(q.w);
		const s = Math.sqrt(1 - q.w * q.w);
		if (s < 1e-4) {
			this.x = 1;
			this.y = 0;
			this.z = 0;
		} else {
			this.x = q.x / s;
			this.y = q.y / s;
			this.z = q.z / s;
		}
		return this;
	}
	/**
	* Sets the x, y and z components of this
	* vector to the axis of rotation and w to the angle.
	*
	* @param {Matrix4} m - A 4x4 matrix of which the upper left 3x3 matrix is a pure rotation matrix.
	* @return {Vector4} A reference to this vector.
	*/
	setAxisAngleFromRotationMatrix(m) {
		let angle, x, y, z;
		const epsilon = .01, epsilon2 = .1, te = m.elements, m11 = te[0], m12 = te[4], m13 = te[8], m21 = te[1], m22 = te[5], m23 = te[9], m31 = te[2], m32 = te[6], m33 = te[10];
		if (Math.abs(m12 - m21) < epsilon && Math.abs(m13 - m31) < epsilon && Math.abs(m23 - m32) < epsilon) {
			if (Math.abs(m12 + m21) < epsilon2 && Math.abs(m13 + m31) < epsilon2 && Math.abs(m23 + m32) < epsilon2 && Math.abs(m11 + m22 + m33 - 3) < epsilon2) {
				this.set(1, 0, 0, 0);
				return this;
			}
			angle = Math.PI;
			const xx = (m11 + 1) / 2;
			const yy = (m22 + 1) / 2;
			const zz = (m33 + 1) / 2;
			const xy = (m12 + m21) / 4;
			const xz = (m13 + m31) / 4;
			const yz = (m23 + m32) / 4;
			if (xx > yy && xx > zz) {
				if (xx < epsilon) {
					x = 0;
					y = .707106781;
					z = .707106781;
				} else {
					x = Math.sqrt(xx);
					y = xy / x;
					z = xz / x;
				}
			} else if (yy > zz) {
				if (yy < epsilon) {
					x = .707106781;
					y = 0;
					z = .707106781;
				} else {
					y = Math.sqrt(yy);
					x = xy / y;
					z = yz / y;
				}
			} else if (zz < epsilon) {
				x = .707106781;
				y = .707106781;
				z = 0;
			} else {
				z = Math.sqrt(zz);
				x = xz / z;
				y = yz / z;
			}
			this.set(x, y, z, angle);
			return this;
		}
		let s = Math.sqrt((m32 - m23) * (m32 - m23) + (m13 - m31) * (m13 - m31) + (m21 - m12) * (m21 - m12));
		if (Math.abs(s) < .001) s = 1;
		this.x = (m32 - m23) / s;
		this.y = (m13 - m31) / s;
		this.z = (m21 - m12) / s;
		this.w = Math.acos((m11 + m22 + m33 - 1) / 2);
		return this;
	}
	/**
	* Sets the vector components to the position elements of the
	* given transformation matrix.
	*
	* @param {Matrix4} m - The 4x4 matrix.
	* @return {Vector4} A reference to this vector.
	*/
	setFromMatrixPosition(m) {
		const e = m.elements;
		this.x = e[12];
		this.y = e[13];
		this.z = e[14];
		this.w = e[15];
		return this;
	}
	/**
	* If this vector's x, y, z or w value is greater than the given vector's x, y, z or w
	* value, replace that value with the corresponding min value.
	*
	* @param {Vector4} v - The vector.
	* @return {Vector4} A reference to this vector.
	*/
	min(v) {
		this.x = Math.min(this.x, v.x);
		this.y = Math.min(this.y, v.y);
		this.z = Math.min(this.z, v.z);
		this.w = Math.min(this.w, v.w);
		return this;
	}
	/**
	* If this vector's x, y, z or w value is less than the given vector's x, y, z or w
	* value, replace that value with the corresponding max value.
	*
	* @param {Vector4} v - The vector.
	* @return {Vector4} A reference to this vector.
	*/
	max(v) {
		this.x = Math.max(this.x, v.x);
		this.y = Math.max(this.y, v.y);
		this.z = Math.max(this.z, v.z);
		this.w = Math.max(this.w, v.w);
		return this;
	}
	/**
	* If this vector's x, y, z or w value is greater than the max vector's x, y, z or w
	* value, it is replaced by the corresponding value.
	* If this vector's x, y, z or w value is less than the min vector's x, y, z or w value,
	* it is replaced by the corresponding value.
	*
	* @param {Vector4} min - The minimum x, y and z values.
	* @param {Vector4} max - The maximum x, y and z values in the desired range.
	* @return {Vector4} A reference to this vector.
	*/
	clamp(min, max) {
		this.x = clamp(this.x, min.x, max.x);
		this.y = clamp(this.y, min.y, max.y);
		this.z = clamp(this.z, min.z, max.z);
		this.w = clamp(this.w, min.w, max.w);
		return this;
	}
	/**
	* If this vector's x, y, z or w values are greater than the max value, they are
	* replaced by the max value.
	* If this vector's x, y, z or w values are less than the min value, they are
	* replaced by the min value.
	*
	* @param {number} minVal - The minimum value the components will be clamped to.
	* @param {number} maxVal - The maximum value the components will be clamped to.
	* @return {Vector4} A reference to this vector.
	*/
	clampScalar(minVal, maxVal) {
		this.x = clamp(this.x, minVal, maxVal);
		this.y = clamp(this.y, minVal, maxVal);
		this.z = clamp(this.z, minVal, maxVal);
		this.w = clamp(this.w, minVal, maxVal);
		return this;
	}
	/**
	* If this vector's length is greater than the max value, it is replaced by
	* the max value.
	* If this vector's length is less than the min value, it is replaced by the
	* min value.
	*
	* @param {number} min - The minimum value the vector length will be clamped to.
	* @param {number} max - The maximum value the vector length will be clamped to.
	* @return {Vector4} A reference to this vector.
	*/
	clampLength(min, max) {
		const length = this.length();
		return this.divideScalar(length || 1).multiplyScalar(clamp(length, min, max));
	}
	/**
	* The components of this vector are rounded down to the nearest integer value.
	*
	* @return {Vector4} A reference to this vector.
	*/
	floor() {
		this.x = Math.floor(this.x);
		this.y = Math.floor(this.y);
		this.z = Math.floor(this.z);
		this.w = Math.floor(this.w);
		return this;
	}
	/**
	* The components of this vector are rounded up to the nearest integer value.
	*
	* @return {Vector4} A reference to this vector.
	*/
	ceil() {
		this.x = Math.ceil(this.x);
		this.y = Math.ceil(this.y);
		this.z = Math.ceil(this.z);
		this.w = Math.ceil(this.w);
		return this;
	}
	/**
	* The components of this vector are rounded to the nearest integer value
	*
	* @return {Vector4} A reference to this vector.
	*/
	round() {
		this.x = Math.round(this.x);
		this.y = Math.round(this.y);
		this.z = Math.round(this.z);
		this.w = Math.round(this.w);
		return this;
	}
	/**
	* The components of this vector are rounded towards zero (up if negative,
	* down if positive) to an integer value.
	*
	* @return {Vector4} A reference to this vector.
	*/
	roundToZero() {
		this.x = Math.trunc(this.x);
		this.y = Math.trunc(this.y);
		this.z = Math.trunc(this.z);
		this.w = Math.trunc(this.w);
		return this;
	}
	/**
	* Inverts this vector - i.e. sets x = -x, y = -y, z = -z, w = -w.
	*
	* @return {Vector4} A reference to this vector.
	*/
	negate() {
		this.x = -this.x;
		this.y = -this.y;
		this.z = -this.z;
		this.w = -this.w;
		return this;
	}
	/**
	* Calculates the dot product of the given vector with this instance.
	*
	* @param {Vector4} v - The vector to compute the dot product with.
	* @return {number} The result of the dot product.
	*/
	dot(v) {
		return this.x * v.x + this.y * v.y + this.z * v.z + this.w * v.w;
	}
	/**
	* Computes the square of the Euclidean length (straight-line length) from
	* (0, 0, 0, 0) to (x, y, z, w). If you are comparing the lengths of vectors, you should
	* compare the length squared instead as it is slightly more efficient to calculate.
	*
	* @return {number} The square length of this vector.
	*/
	lengthSq() {
		return this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w;
	}
	/**
	* Computes the  Euclidean length (straight-line length) from (0, 0, 0, 0) to (x, y, z, w).
	*
	* @return {number} The length of this vector.
	*/
	length() {
		return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
	}
	/**
	* Computes the Manhattan length of this vector.
	*
	* @return {number} The length of this vector.
	*/
	manhattanLength() {
		return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) + Math.abs(this.w);
	}
	/**
	* Converts this vector to a unit vector - that is, sets it equal to a vector
	* with the same direction as this one, but with a vector length of `1`.
	*
	* @return {Vector4} A reference to this vector.
	*/
	normalize() {
		return this.divideScalar(this.length() || 1);
	}
	/**
	* Sets this vector to a vector with the same direction as this one, but
	* with the specified length.
	*
	* @param {number} length - The new length of this vector.
	* @return {Vector4} A reference to this vector.
	*/
	setLength(length) {
		return this.normalize().multiplyScalar(length);
	}
	/**
	* Linearly interpolates between the given vector and this instance, where
	* alpha is the percent distance along the line - alpha = 0 will be this
	* vector, and alpha = 1 will be the given one.
	*
	* @param {Vector4} v - The vector to interpolate towards.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector4} A reference to this vector.
	*/
	lerp(v, alpha) {
		this.x += (v.x - this.x) * alpha;
		this.y += (v.y - this.y) * alpha;
		this.z += (v.z - this.z) * alpha;
		this.w += (v.w - this.w) * alpha;
		return this;
	}
	/**
	* Linearly interpolates between the given vectors, where alpha is the percent
	* distance along the line - alpha = 0 will be first vector, and alpha = 1 will
	* be the second one. The result is stored in this instance.
	*
	* @param {Vector4} v1 - The first vector.
	* @param {Vector4} v2 - The second vector.
	* @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
	* @return {Vector4} A reference to this vector.
	*/
	lerpVectors(v1, v2, alpha) {
		this.x = v1.x + (v2.x - v1.x) * alpha;
		this.y = v1.y + (v2.y - v1.y) * alpha;
		this.z = v1.z + (v2.z - v1.z) * alpha;
		this.w = v1.w + (v2.w - v1.w) * alpha;
		return this;
	}
	/**
	* Returns `true` if this vector is equal with the given one.
	*
	* @param {Vector4} v - The vector to test for equality.
	* @return {boolean} Whether this vector is equal with the given one.
	*/
	equals(v) {
		return v.x === this.x && v.y === this.y && v.z === this.z && v.w === this.w;
	}
	/**
	* Sets this vector's x value to be `array[ offset ]`, y value to be `array[ offset + 1 ]`,
	* z value to be `array[ offset + 2 ]`, w value to be `array[ offset + 3 ]`.
	*
	* @param {Array<number>} array - An array holding the vector component values.
	* @param {number} [offset=0] - The offset into the array.
	* @return {Vector4} A reference to this vector.
	*/
	fromArray(array, offset = 0) {
		this.x = array[offset];
		this.y = array[offset + 1];
		this.z = array[offset + 2];
		this.w = array[offset + 3];
		return this;
	}
	/**
	* Writes the components of this vector to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the vector components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The vector components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this.x;
		array[offset + 1] = this.y;
		array[offset + 2] = this.z;
		array[offset + 3] = this.w;
		return array;
	}
	/**
	* Sets the components of this vector from the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - The buffer attribute holding vector data.
	* @param {number} index - The index into the attribute.
	* @return {Vector4} A reference to this vector.
	*/
	fromBufferAttribute(attribute, index) {
		this.x = attribute.getX(index);
		this.y = attribute.getY(index);
		this.z = attribute.getZ(index);
		this.w = attribute.getW(index);
		return this;
	}
	/**
	* Sets each component of this vector to a pseudo-random value between `0` and
	* `1`, excluding `1`.
	*
	* @return {Vector4} A reference to this vector.
	*/
	random() {
		this.x = Math.random();
		this.y = Math.random();
		this.z = Math.random();
		this.w = Math.random();
		return this;
	}
	*[Symbol.iterator]() {
		yield this.x;
		yield this.y;
		yield this.z;
		yield this.w;
	}
};
/**
* Represents a 4x4 matrix.
*
* The most common use of a 4x4 matrix in 3D computer graphics is as a transformation matrix.
* For an introduction to transformation matrices as used in WebGL, check out [this tutorial](https://www.opengl-tutorial.org/beginners-tutorials/tutorial-3-matrices)
*
* This allows a 3D vector representing a point in 3D space to undergo
* transformations such as translation, rotation, shear, scale, reflection,
* orthogonal or perspective projection and so on, by being multiplied by the
* matrix. This is known as `applying` the matrix to the vector.
*
* A Note on Row-Major and Column-Major Ordering:
*
* The constructor and {@link Matrix3#set} method take arguments in
* [row-major](https://en.wikipedia.org/wiki/Row-_and_column-major_order#Column-major_order)
* order, while internally they are stored in the {@link Matrix3#elements} array in column-major order.
* This means that calling:
* ```js
* const m = new THREE.Matrix4();
* m.set( 11, 12, 13, 14,
*        21, 22, 23, 24,
*        31, 32, 33, 34,
*        41, 42, 43, 44 );
* ```
* will result in the elements array containing:
* ```js
* m.elements = [ 11, 21, 31, 41,
*                12, 22, 32, 42,
*                13, 23, 33, 43,
*                14, 24, 34, 44 ];
* ```
* and internally all calculations are performed using column-major ordering.
* However, as the actual ordering makes no difference mathematically and
* most people are used to thinking about matrices in row-major order, the
* three.js documentation shows matrices in row-major order. Just bear in
* mind that if you are reading the source code, you'll have to take the
* transpose of any matrices outlined here to make sense of the calculations.
*/
var Matrix4 = class Matrix4 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Matrix4.prototype.isMatrix4 = true;
	}
	/**
	* Constructs a new 4x4 matrix. The arguments are supposed to be
	* in row-major order. If no arguments are provided, the constructor
	* initializes the matrix as an identity matrix.
	*
	* @param {number} [n11] - 1-1 matrix element.
	* @param {number} [n12] - 1-2 matrix element.
	* @param {number} [n13] - 1-3 matrix element.
	* @param {number} [n14] - 1-4 matrix element.
	* @param {number} [n21] - 2-1 matrix element.
	* @param {number} [n22] - 2-2 matrix element.
	* @param {number} [n23] - 2-3 matrix element.
	* @param {number} [n24] - 2-4 matrix element.
	* @param {number} [n31] - 3-1 matrix element.
	* @param {number} [n32] - 3-2 matrix element.
	* @param {number} [n33] - 3-3 matrix element.
	* @param {number} [n34] - 3-4 matrix element.
	* @param {number} [n41] - 4-1 matrix element.
	* @param {number} [n42] - 4-2 matrix element.
	* @param {number} [n43] - 4-3 matrix element.
	* @param {number} [n44] - 4-4 matrix element.
	*/
	constructor(n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44) {
		/**
		* A column-major list of matrix values.
		*
		* @type {Array<number>}
		*/
		this.elements = [
			1,
			0,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			0,
			1
		];
		if (n11 !== void 0) this.set(n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44);
	}
	/**
	* Sets the elements of the matrix.The arguments are supposed to be
	* in row-major order.
	*
	* @param {number} [n11] - 1-1 matrix element.
	* @param {number} [n12] - 1-2 matrix element.
	* @param {number} [n13] - 1-3 matrix element.
	* @param {number} [n14] - 1-4 matrix element.
	* @param {number} [n21] - 2-1 matrix element.
	* @param {number} [n22] - 2-2 matrix element.
	* @param {number} [n23] - 2-3 matrix element.
	* @param {number} [n24] - 2-4 matrix element.
	* @param {number} [n31] - 3-1 matrix element.
	* @param {number} [n32] - 3-2 matrix element.
	* @param {number} [n33] - 3-3 matrix element.
	* @param {number} [n34] - 3-4 matrix element.
	* @param {number} [n41] - 4-1 matrix element.
	* @param {number} [n42] - 4-2 matrix element.
	* @param {number} [n43] - 4-3 matrix element.
	* @param {number} [n44] - 4-4 matrix element.
	* @return {Matrix4} A reference to this matrix.
	*/
	set(n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44) {
		const te = this.elements;
		te[0] = n11;
		te[4] = n12;
		te[8] = n13;
		te[12] = n14;
		te[1] = n21;
		te[5] = n22;
		te[9] = n23;
		te[13] = n24;
		te[2] = n31;
		te[6] = n32;
		te[10] = n33;
		te[14] = n34;
		te[3] = n41;
		te[7] = n42;
		te[11] = n43;
		te[15] = n44;
		return this;
	}
	/**
	* Sets this matrix to the 4x4 identity matrix.
	*
	* @return {Matrix4} A reference to this matrix.
	*/
	identity() {
		this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Returns a matrix with copied values from this instance.
	*
	* @return {Matrix4} A clone of this instance.
	*/
	clone() {
		return new Matrix4().fromArray(this.elements);
	}
	/**
	* Copies the values of the given matrix to this instance.
	*
	* @param {Matrix4} m - The matrix to copy.
	* @return {Matrix4} A reference to this matrix.
	*/
	copy(m) {
		const te = this.elements;
		const me = m.elements;
		te[0] = me[0];
		te[1] = me[1];
		te[2] = me[2];
		te[3] = me[3];
		te[4] = me[4];
		te[5] = me[5];
		te[6] = me[6];
		te[7] = me[7];
		te[8] = me[8];
		te[9] = me[9];
		te[10] = me[10];
		te[11] = me[11];
		te[12] = me[12];
		te[13] = me[13];
		te[14] = me[14];
		te[15] = me[15];
		return this;
	}
	/**
	* Copies the translation component of the given matrix
	* into this matrix's translation component.
	*
	* @param {Matrix4} m - The matrix to copy the translation component.
	* @return {Matrix4} A reference to this matrix.
	*/
	copyPosition(m) {
		const te = this.elements, me = m.elements;
		te[12] = me[12];
		te[13] = me[13];
		te[14] = me[14];
		return this;
	}
	/**
	* Set the upper 3x3 elements of this matrix to the values of given 3x3 matrix.
	*
	* @param {Matrix3} m - The 3x3 matrix.
	* @return {Matrix4} A reference to this matrix.
	*/
	setFromMatrix3(m) {
		const me = m.elements;
		this.set(me[0], me[3], me[6], 0, me[1], me[4], me[7], 0, me[2], me[5], me[8], 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Extracts the basis vectors of this matrix into the three vectors provided.
	*
	* @param {Vector3} xAxis - The basis's x axis.
	* @param {Vector3} yAxis - The basis's y axis.
	* @param {Vector3} zAxis - The basis's z axis.
	* @return {Matrix4} A reference to this matrix.
	*/
	extractBasis(xAxis, yAxis, zAxis) {
		if (this.determinantAffine() === 0) {
			xAxis.set(1, 0, 0);
			yAxis.set(0, 1, 0);
			zAxis.set(0, 0, 1);
			return this;
		}
		xAxis.setFromMatrixColumn(this, 0);
		yAxis.setFromMatrixColumn(this, 1);
		zAxis.setFromMatrixColumn(this, 2);
		return this;
	}
	/**
	* Sets the given basis vectors to this matrix.
	*
	* @param {Vector3} xAxis - The basis's x axis.
	* @param {Vector3} yAxis - The basis's y axis.
	* @param {Vector3} zAxis - The basis's z axis.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeBasis(xAxis, yAxis, zAxis) {
		this.set(xAxis.x, yAxis.x, zAxis.x, 0, xAxis.y, yAxis.y, zAxis.y, 0, xAxis.z, yAxis.z, zAxis.z, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Extracts the rotation component of the given matrix
	* into this matrix's rotation component.
	*
	* Note: This method does not support reflection matrices.
	*
	* @param {Matrix4} m - The matrix.
	* @return {Matrix4} A reference to this matrix.
	*/
	extractRotation(m) {
		if (m.determinantAffine() === 0) return this.identity();
		const te = this.elements;
		const me = m.elements;
		const scaleX = 1 / _v1$7.setFromMatrixColumn(m, 0).length();
		const scaleY = 1 / _v1$7.setFromMatrixColumn(m, 1).length();
		const scaleZ = 1 / _v1$7.setFromMatrixColumn(m, 2).length();
		te[0] = me[0] * scaleX;
		te[1] = me[1] * scaleX;
		te[2] = me[2] * scaleX;
		te[3] = 0;
		te[4] = me[4] * scaleY;
		te[5] = me[5] * scaleY;
		te[6] = me[6] * scaleY;
		te[7] = 0;
		te[8] = me[8] * scaleZ;
		te[9] = me[9] * scaleZ;
		te[10] = me[10] * scaleZ;
		te[11] = 0;
		te[12] = 0;
		te[13] = 0;
		te[14] = 0;
		te[15] = 1;
		return this;
	}
	/**
	* Sets the rotation component (the upper left 3x3 matrix) of this matrix to
	* the rotation specified by the given Euler angles. The rest of
	* the matrix is set to the identity. Depending on the {@link Euler#order},
	* there are six possible outcomes. See [this page](https://en.wikipedia.org/wiki/Euler_angles#Rotation_matrix)
	* for a complete list.
	*
	* @param {Euler} euler - The Euler angles.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationFromEuler(euler) {
		const te = this.elements;
		const x = euler.x, y = euler.y, z = euler.z;
		const a = Math.cos(x), b = Math.sin(x);
		const c = Math.cos(y), d = Math.sin(y);
		const e = Math.cos(z), f = Math.sin(z);
		if (euler.order === "XYZ") {
			const ae = a * e, af = a * f, be = b * e, bf = b * f;
			te[0] = c * e;
			te[4] = -c * f;
			te[8] = d;
			te[1] = af + be * d;
			te[5] = ae - bf * d;
			te[9] = -b * c;
			te[2] = bf - ae * d;
			te[6] = be + af * d;
			te[10] = a * c;
		} else if (euler.order === "YXZ") {
			const ce = c * e, cf = c * f, de = d * e, df = d * f;
			te[0] = ce + df * b;
			te[4] = de * b - cf;
			te[8] = a * d;
			te[1] = a * f;
			te[5] = a * e;
			te[9] = -b;
			te[2] = cf * b - de;
			te[6] = df + ce * b;
			te[10] = a * c;
		} else if (euler.order === "ZXY") {
			const ce = c * e, cf = c * f, de = d * e, df = d * f;
			te[0] = ce - df * b;
			te[4] = -a * f;
			te[8] = de + cf * b;
			te[1] = cf + de * b;
			te[5] = a * e;
			te[9] = df - ce * b;
			te[2] = -a * d;
			te[6] = b;
			te[10] = a * c;
		} else if (euler.order === "ZYX") {
			const ae = a * e, af = a * f, be = b * e, bf = b * f;
			te[0] = c * e;
			te[4] = be * d - af;
			te[8] = ae * d + bf;
			te[1] = c * f;
			te[5] = bf * d + ae;
			te[9] = af * d - be;
			te[2] = -d;
			te[6] = b * c;
			te[10] = a * c;
		} else if (euler.order === "YZX") {
			const ac = a * c, ad = a * d, bc = b * c, bd = b * d;
			te[0] = c * e;
			te[4] = bd - ac * f;
			te[8] = bc * f + ad;
			te[1] = f;
			te[5] = a * e;
			te[9] = -b * e;
			te[2] = -d * e;
			te[6] = ad * f + bc;
			te[10] = ac - bd * f;
		} else if (euler.order === "XZY") {
			const ac = a * c, ad = a * d, bc = b * c, bd = b * d;
			te[0] = c * e;
			te[4] = -f;
			te[8] = d * e;
			te[1] = ac * f + bd;
			te[5] = a * e;
			te[9] = ad * f - bc;
			te[2] = bc * f - ad;
			te[6] = b * e;
			te[10] = bd * f + ac;
		}
		te[3] = 0;
		te[7] = 0;
		te[11] = 0;
		te[12] = 0;
		te[13] = 0;
		te[14] = 0;
		te[15] = 1;
		return this;
	}
	/**
	* Sets the rotation component of this matrix to the rotation specified by
	* the given Quaternion as outlined [here](https://en.wikipedia.org/wiki/Rotation_matrix#Quaternion)
	* The rest of the matrix is set to the identity.
	*
	* @param {Quaternion} q - The Quaternion.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationFromQuaternion(q) {
		return this.compose(_zero, q, _one);
	}
	/**
	* Sets the rotation component of the transformation matrix, looking from `eye` towards
	* `target`, and oriented by the up-direction.
	*
	* @param {Vector3} eye - The eye vector.
	* @param {Vector3} target - The target vector.
	* @param {Vector3} up - The up vector.
	* @return {Matrix4} A reference to this matrix.
	*/
	lookAt(eye, target, up) {
		const te = this.elements;
		_z.subVectors(eye, target);
		if (_z.lengthSq() === 0) _z.z = 1;
		_z.normalize();
		_x.crossVectors(up, _z);
		if (_x.lengthSq() === 0) {
			if (Math.abs(up.z) === 1) _z.x += 1e-4;
			else _z.z += 1e-4;
			_z.normalize();
			_x.crossVectors(up, _z);
		}
		_x.normalize();
		_y.crossVectors(_z, _x);
		te[0] = _x.x;
		te[4] = _y.x;
		te[8] = _z.x;
		te[1] = _x.y;
		te[5] = _y.y;
		te[9] = _z.y;
		te[2] = _x.z;
		te[6] = _y.z;
		te[10] = _z.z;
		return this;
	}
	/**
	* Post-multiplies this matrix by the given 4x4 matrix.
	*
	* @param {Matrix4} m - The matrix to multiply with.
	* @return {Matrix4} A reference to this matrix.
	*/
	multiply(m) {
		return this.multiplyMatrices(this, m);
	}
	/**
	* Pre-multiplies this matrix by the given 4x4 matrix.
	*
	* @param {Matrix4} m - The matrix to multiply with.
	* @return {Matrix4} A reference to this matrix.
	*/
	premultiply(m) {
		return this.multiplyMatrices(m, this);
	}
	/**
	* Multiples the given 4x4 matrices and stores the result
	* in this matrix.
	*
	* @param {Matrix4} a - The first matrix.
	* @param {Matrix4} b - The second matrix.
	* @return {Matrix4} A reference to this matrix.
	*/
	multiplyMatrices(a, b) {
		const ae = a.elements;
		const be = b.elements;
		const te = this.elements;
		const a11 = ae[0], a12 = ae[4], a13 = ae[8], a14 = ae[12];
		const a21 = ae[1], a22 = ae[5], a23 = ae[9], a24 = ae[13];
		const a31 = ae[2], a32 = ae[6], a33 = ae[10], a34 = ae[14];
		const a41 = ae[3], a42 = ae[7], a43 = ae[11], a44 = ae[15];
		const b11 = be[0], b12 = be[4], b13 = be[8], b14 = be[12];
		const b21 = be[1], b22 = be[5], b23 = be[9], b24 = be[13];
		const b31 = be[2], b32 = be[6], b33 = be[10], b34 = be[14];
		const b41 = be[3], b42 = be[7], b43 = be[11], b44 = be[15];
		te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
		te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
		te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
		te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
		te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
		te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
		te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
		te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
		te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
		te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
		te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
		te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
		te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
		te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
		te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
		te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
		return this;
	}
	/**
	* Multiplies every component of the matrix by the given scalar.
	*
	* @param {number} s - The scalar.
	* @return {Matrix4} A reference to this matrix.
	*/
	multiplyScalar(s) {
		const te = this.elements;
		te[0] *= s;
		te[4] *= s;
		te[8] *= s;
		te[12] *= s;
		te[1] *= s;
		te[5] *= s;
		te[9] *= s;
		te[13] *= s;
		te[2] *= s;
		te[6] *= s;
		te[10] *= s;
		te[14] *= s;
		te[3] *= s;
		te[7] *= s;
		te[11] *= s;
		te[15] *= s;
		return this;
	}
	/**
	* Computes and returns the determinant of this matrix.
	*
	* @return {number} The determinant.
	*/
	determinant() {
		const te = this.elements;
		const n11 = te[0], n12 = te[4], n13 = te[8], n14 = te[12];
		const n21 = te[1], n22 = te[5], n23 = te[9], n24 = te[13];
		const n31 = te[2], n32 = te[6], n33 = te[10], n34 = te[14];
		const n41 = te[3], n42 = te[7], n43 = te[11], n44 = te[15];
		const t11 = n23 * n34 - n24 * n33;
		const t12 = n22 * n34 - n24 * n32;
		const t13 = n22 * n33 - n23 * n32;
		const t21 = n21 * n34 - n24 * n31;
		const t22 = n21 * n33 - n23 * n31;
		const t23 = n21 * n32 - n22 * n31;
		return n11 * (n42 * t11 - n43 * t12 + n44 * t13) - n12 * (n41 * t11 - n43 * t21 + n44 * t22) + n13 * (n41 * t12 - n42 * t21 + n44 * t23) - n14 * (n41 * t13 - n42 * t22 + n43 * t23);
	}
	/**
	* Computes and returns the determinant of the 4x4 matrix, but assumes the
	* matrix is affine, saving some computations.
	*
	* For affine matrices (like an object's world matrix), this value equals the
	* full 4x4 {@link Matrix4#determinant} but is cheaper to compute.
	*
	* Assumes the bottom row is [0, 0, 0, 1].
	*
	* @return {number} The determinant of the matrix.
	*/
	determinantAffine() {
		const te = this.elements;
		const n11 = te[0], n12 = te[4], n13 = te[8];
		const n21 = te[1], n22 = te[5], n23 = te[9];
		const n31 = te[2], n32 = te[6], n33 = te[10];
		return n11 * (n22 * n33 - n23 * n32) - n12 * (n21 * n33 - n23 * n31) + n13 * (n21 * n32 - n22 * n31);
	}
	/**
	* Transposes this matrix in place.
	*
	* @return {Matrix4} A reference to this matrix.
	*/
	transpose() {
		const te = this.elements;
		let tmp;
		tmp = te[1];
		te[1] = te[4];
		te[4] = tmp;
		tmp = te[2];
		te[2] = te[8];
		te[8] = tmp;
		tmp = te[6];
		te[6] = te[9];
		te[9] = tmp;
		tmp = te[3];
		te[3] = te[12];
		te[12] = tmp;
		tmp = te[7];
		te[7] = te[13];
		te[13] = tmp;
		tmp = te[11];
		te[11] = te[14];
		te[14] = tmp;
		return this;
	}
	/**
	* Sets the position component for this matrix from the given vector,
	* without affecting the rest of the matrix.
	*
	* @param {number|Vector3} x - The x component of the vector or alternatively the vector object.
	* @param {number} y - The y component of the vector.
	* @param {number} z - The z component of the vector.
	* @return {Matrix4} A reference to this matrix.
	*/
	setPosition(x, y, z) {
		const te = this.elements;
		if (x.isVector3) {
			te[12] = x.x;
			te[13] = x.y;
			te[14] = x.z;
		} else {
			te[12] = x;
			te[13] = y;
			te[14] = z;
		}
		return this;
	}
	/**
	* Inverts this matrix, using the [analytic method](https://en.wikipedia.org/wiki/Invertible_matrix#Analytic_solution).
	* You can not invert with a determinant of zero. If you attempt this, the method produces
	* a zero matrix instead.
	*
	* @return {Matrix4} A reference to this matrix.
	*/
	invert() {
		const te = this.elements, n11 = te[0], n21 = te[1], n31 = te[2], n41 = te[3], n12 = te[4], n22 = te[5], n32 = te[6], n42 = te[7], n13 = te[8], n23 = te[9], n33 = te[10], n43 = te[11], n14 = te[12], n24 = te[13], n34 = te[14], n44 = te[15], t1 = n11 * n22 - n21 * n12, t2 = n11 * n32 - n31 * n12, t3 = n11 * n42 - n41 * n12, t4 = n21 * n32 - n31 * n22, t5 = n21 * n42 - n41 * n22, t6 = n31 * n42 - n41 * n32, t7 = n13 * n24 - n23 * n14, t8 = n13 * n34 - n33 * n14, t9 = n13 * n44 - n43 * n14, t10 = n23 * n34 - n33 * n24, t11 = n23 * n44 - n43 * n24, t12 = n33 * n44 - n43 * n34;
		const det = t1 * t12 - t2 * t11 + t3 * t10 + t4 * t9 - t5 * t8 + t6 * t7;
		if (det === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
		const detInv = 1 / det;
		te[0] = (n22 * t12 - n32 * t11 + n42 * t10) * detInv;
		te[1] = (n31 * t11 - n21 * t12 - n41 * t10) * detInv;
		te[2] = (n24 * t6 - n34 * t5 + n44 * t4) * detInv;
		te[3] = (n33 * t5 - n23 * t6 - n43 * t4) * detInv;
		te[4] = (n32 * t9 - n12 * t12 - n42 * t8) * detInv;
		te[5] = (n11 * t12 - n31 * t9 + n41 * t8) * detInv;
		te[6] = (n34 * t3 - n14 * t6 - n44 * t2) * detInv;
		te[7] = (n13 * t6 - n33 * t3 + n43 * t2) * detInv;
		te[8] = (n12 * t11 - n22 * t9 + n42 * t7) * detInv;
		te[9] = (n21 * t9 - n11 * t11 - n41 * t7) * detInv;
		te[10] = (n14 * t5 - n24 * t3 + n44 * t1) * detInv;
		te[11] = (n23 * t3 - n13 * t5 - n43 * t1) * detInv;
		te[12] = (n22 * t8 - n12 * t10 - n32 * t7) * detInv;
		te[13] = (n11 * t10 - n21 * t8 + n31 * t7) * detInv;
		te[14] = (n24 * t2 - n14 * t4 - n34 * t1) * detInv;
		te[15] = (n13 * t4 - n23 * t2 + n33 * t1) * detInv;
		return this;
	}
	/**
	* Scales each of the first three columns of this matrix by the corresponding component of the given vector.
	*
	* @param {Vector3} v - The scale vector.
	* @return {Matrix4} A reference to this matrix.
	*/
	scale(v) {
		const te = this.elements;
		const x = v.x, y = v.y, z = v.z;
		te[0] *= x;
		te[4] *= y;
		te[8] *= z;
		te[1] *= x;
		te[5] *= y;
		te[9] *= z;
		te[2] *= x;
		te[6] *= y;
		te[10] *= z;
		te[3] *= x;
		te[7] *= y;
		te[11] *= z;
		return this;
	}
	/**
	* Gets the maximum scale value of the three axes.
	*
	* @return {number} The maximum scale.
	*/
	getMaxScaleOnAxis() {
		const te = this.elements;
		const scaleXSq = te[0] * te[0] + te[1] * te[1] + te[2] * te[2];
		const scaleYSq = te[4] * te[4] + te[5] * te[5] + te[6] * te[6];
		const scaleZSq = te[8] * te[8] + te[9] * te[9] + te[10] * te[10];
		return Math.sqrt(Math.max(scaleXSq, scaleYSq, scaleZSq));
	}
	/**
	* Sets this matrix as a translation transform from the given vector.
	*
	* @param {number|Vector3} x - The amount to translate in the X axis or alternatively a translation vector.
	* @param {number} y - The amount to translate in the Y axis.
	* @param {number} z - The amount to translate in the z axis.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeTranslation(x, y, z) {
		if (x.isVector3) this.set(1, 0, 0, x.x, 0, 1, 0, x.y, 0, 0, 1, x.z, 0, 0, 0, 1);
		else this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a rotational transformation around the X axis by
	* the given angle.
	*
	* @param {number} theta - The rotation in radians.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationX(theta) {
		const c = Math.cos(theta), s = Math.sin(theta);
		this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a rotational transformation around the Y axis by
	* the given angle.
	*
	* @param {number} theta - The rotation in radians.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationY(theta) {
		const c = Math.cos(theta), s = Math.sin(theta);
		this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a rotational transformation around the Z axis by
	* the given angle.
	*
	* @param {number} theta - The rotation in radians.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationZ(theta) {
		const c = Math.cos(theta), s = Math.sin(theta);
		this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a rotational transformation around the given axis by
	* the given angle.
	*
	* @param {Vector3} axis - The normalized rotation axis.
	* @param {number} angle - The rotation in radians.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeRotationAxis(axis, angle) {
		const c = Math.cos(angle);
		const s = Math.sin(angle);
		const t = 1 - c;
		const x = axis.x, y = axis.y, z = axis.z;
		const tx = t * x, ty = t * y;
		this.set(tx * x + c, tx * y - s * z, tx * z + s * y, 0, tx * y + s * z, ty * y + c, ty * z - s * x, 0, tx * z - s * y, ty * z + s * x, t * z * z + c, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a scale transformation.
	*
	* @param {number} x - The amount to scale in the X axis.
	* @param {number} y - The amount to scale in the Y axis.
	* @param {number} z - The amount to scale in the Z axis.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeScale(x, y, z) {
		this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix as a shear transformation.
	*
	* @param {number} xy - The amount to shear X by Y.
	* @param {number} xz - The amount to shear X by Z.
	* @param {number} yx - The amount to shear Y by X.
	* @param {number} yz - The amount to shear Y by Z.
	* @param {number} zx - The amount to shear Z by X.
	* @param {number} zy - The amount to shear Z by Y.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeShear(xy, xz, yx, yz, zx, zy) {
		this.set(1, yx, zx, 0, xy, 1, zy, 0, xz, yz, 1, 0, 0, 0, 0, 1);
		return this;
	}
	/**
	* Sets this matrix to the transformation composed of the given position,
	* rotation (Quaternion) and scale.
	*
	* @param {Vector3} position - The position vector.
	* @param {Quaternion} quaternion - The rotation as a Quaternion.
	* @param {Vector3} scale - The scale vector.
	* @return {Matrix4} A reference to this matrix.
	*/
	compose(position, quaternion, scale) {
		const te = this.elements;
		const x = quaternion._x, y = quaternion._y, z = quaternion._z, w = quaternion._w;
		const x2 = x + x, y2 = y + y, z2 = z + z;
		const xx = x * x2, xy = x * y2, xz = x * z2;
		const yy = y * y2, yz = y * z2, zz = z * z2;
		const wx = w * x2, wy = w * y2, wz = w * z2;
		const sx = scale.x, sy = scale.y, sz = scale.z;
		te[0] = (1 - (yy + zz)) * sx;
		te[1] = (xy + wz) * sx;
		te[2] = (xz - wy) * sx;
		te[3] = 0;
		te[4] = (xy - wz) * sy;
		te[5] = (1 - (xx + zz)) * sy;
		te[6] = (yz + wx) * sy;
		te[7] = 0;
		te[8] = (xz + wy) * sz;
		te[9] = (yz - wx) * sz;
		te[10] = (1 - (xx + yy)) * sz;
		te[11] = 0;
		te[12] = position.x;
		te[13] = position.y;
		te[14] = position.z;
		te[15] = 1;
		return this;
	}
	/**
	* Decomposes this matrix into its position, rotation and scale components
	* and provides the result in the given objects.
	*
	* Note: Not all matrices are decomposable in this way. For example, if an
	* object has a non-uniformly scaled parent, then the object's world matrix
	* may not be decomposable, and this method may not be appropriate.
	*
	* @param {Vector3} position - The position vector.
	* @param {Quaternion} quaternion - The rotation as a Quaternion.
	* @param {Vector3} scale - The scale vector.
	* @return {Matrix4} A reference to this matrix.
	*/
	decompose(position, quaternion, scale) {
		const te = this.elements;
		position.x = te[12];
		position.y = te[13];
		position.z = te[14];
		const det = this.determinantAffine();
		if (det === 0) {
			scale.set(1, 1, 1);
			quaternion.identity();
			return this;
		}
		let sx = _v1$7.set(te[0], te[1], te[2]).length();
		const sy = _v1$7.set(te[4], te[5], te[6]).length();
		const sz = _v1$7.set(te[8], te[9], te[10]).length();
		if (det < 0) sx = -sx;
		_m1$2.copy(this);
		const invSX = 1 / sx;
		const invSY = 1 / sy;
		const invSZ = 1 / sz;
		_m1$2.elements[0] *= invSX;
		_m1$2.elements[1] *= invSX;
		_m1$2.elements[2] *= invSX;
		_m1$2.elements[4] *= invSY;
		_m1$2.elements[5] *= invSY;
		_m1$2.elements[6] *= invSY;
		_m1$2.elements[8] *= invSZ;
		_m1$2.elements[9] *= invSZ;
		_m1$2.elements[10] *= invSZ;
		quaternion.setFromRotationMatrix(_m1$2);
		scale.x = sx;
		scale.y = sy;
		scale.z = sz;
		return this;
	}
	/**
	* Creates a perspective projection matrix. This is used internally by
	* {@link PerspectiveCamera#updateProjectionMatrix}.
	
	* @param {number} left - Left boundary of the viewing frustum at the near plane.
	* @param {number} right - Right boundary of the viewing frustum at the near plane.
	* @param {number} top - Top boundary of the viewing frustum at the near plane.
	* @param {number} bottom - Bottom boundary of the viewing frustum at the near plane.
	* @param {number} near - The distance from the camera to the near plane.
	* @param {number} far - The distance from the camera to the far plane.
	* @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} [coordinateSystem=WebGLCoordinateSystem] - The coordinate system.
	* @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
	* @return {Matrix4} A reference to this matrix.
	*/
	makePerspective(left, right, top, bottom, near, far, coordinateSystem = WebGLCoordinateSystem, reversedDepth = false) {
		const te = this.elements;
		const x = 2 * near / (right - left);
		const y = 2 * near / (top - bottom);
		const a = (right + left) / (right - left);
		const b = (top + bottom) / (top - bottom);
		let c, d;
		if (reversedDepth) {
			c = near / (far - near);
			d = far * near / (far - near);
		} else if (coordinateSystem === 2e3) {
			c = -(far + near) / (far - near);
			d = -2 * far * near / (far - near);
		} else if (coordinateSystem === 2001) {
			c = -far / (far - near);
			d = -far * near / (far - near);
		} else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: " + coordinateSystem);
		te[0] = x;
		te[4] = 0;
		te[8] = a;
		te[12] = 0;
		te[1] = 0;
		te[5] = y;
		te[9] = b;
		te[13] = 0;
		te[2] = 0;
		te[6] = 0;
		te[10] = c;
		te[14] = d;
		te[3] = 0;
		te[7] = 0;
		te[11] = -1;
		te[15] = 0;
		return this;
	}
	/**
	* Creates a orthographic projection matrix. This is used internally by
	* {@link OrthographicCamera#updateProjectionMatrix}.
	
	* @param {number} left - Left boundary of the viewing frustum at the near plane.
	* @param {number} right - Right boundary of the viewing frustum at the near plane.
	* @param {number} top - Top boundary of the viewing frustum at the near plane.
	* @param {number} bottom - Bottom boundary of the viewing frustum at the near plane.
	* @param {number} near - The distance from the camera to the near plane.
	* @param {number} far - The distance from the camera to the far plane.
	* @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} [coordinateSystem=WebGLCoordinateSystem] - The coordinate system.
	* @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
	* @return {Matrix4} A reference to this matrix.
	*/
	makeOrthographic(left, right, top, bottom, near, far, coordinateSystem = WebGLCoordinateSystem, reversedDepth = false) {
		const te = this.elements;
		const x = 2 / (right - left);
		const y = 2 / (top - bottom);
		const a = -(right + left) / (right - left);
		const b = -(top + bottom) / (top - bottom);
		let c, d;
		if (reversedDepth) {
			c = 1 / (far - near);
			d = far / (far - near);
		} else if (coordinateSystem === 2e3) {
			c = -2 / (far - near);
			d = -(far + near) / (far - near);
		} else if (coordinateSystem === 2001) {
			c = -1 / (far - near);
			d = -near / (far - near);
		} else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: " + coordinateSystem);
		te[0] = x;
		te[4] = 0;
		te[8] = 0;
		te[12] = a;
		te[1] = 0;
		te[5] = y;
		te[9] = 0;
		te[13] = b;
		te[2] = 0;
		te[6] = 0;
		te[10] = c;
		te[14] = d;
		te[3] = 0;
		te[7] = 0;
		te[11] = 0;
		te[15] = 1;
		return this;
	}
	/**
	* Returns `true` if this matrix is equal with the given one.
	*
	* @param {Matrix4} matrix - The matrix to test for equality.
	* @return {boolean} Whether this matrix is equal with the given one.
	*/
	equals(matrix) {
		const te = this.elements;
		const me = matrix.elements;
		for (let i = 0; i < 16; i++) if (te[i] !== me[i]) return false;
		return true;
	}
	/**
	* Sets the elements of the matrix from the given array.
	*
	* @param {Array<number>} array - The matrix elements in column-major order.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Matrix4} A reference to this matrix.
	*/
	fromArray(array, offset = 0) {
		for (let i = 0; i < 16; i++) this.elements[i] = array[i + offset];
		return this;
	}
	/**
	* Writes the elements of this matrix to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the matrix elements in column-major order.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The matrix elements in column-major order.
	*/
	toArray(array = [], offset = 0) {
		const te = this.elements;
		array[offset] = te[0];
		array[offset + 1] = te[1];
		array[offset + 2] = te[2];
		array[offset + 3] = te[3];
		array[offset + 4] = te[4];
		array[offset + 5] = te[5];
		array[offset + 6] = te[6];
		array[offset + 7] = te[7];
		array[offset + 8] = te[8];
		array[offset + 9] = te[9];
		array[offset + 10] = te[10];
		array[offset + 11] = te[11];
		array[offset + 12] = te[12];
		array[offset + 13] = te[13];
		array[offset + 14] = te[14];
		array[offset + 15] = te[15];
		return array;
	}
};
const _v1$7 = /*@__PURE__*/ new Vector3();
const _m1$2 = /*@__PURE__*/ new Matrix4();
const _zero = /*@__PURE__*/ new Vector3(0, 0, 0);
const _one = /*@__PURE__*/ new Vector3(1, 1, 1);
const _x = /*@__PURE__*/ new Vector3();
const _y = /*@__PURE__*/ new Vector3();
const _z = /*@__PURE__*/ new Vector3();
const _matrix$2 = /*@__PURE__*/ new Matrix4();
const _quaternion$4 = /*@__PURE__*/ new Quaternion();
/**
* A class representing Euler angles.
*
* Euler angles describe a rotational transformation by rotating an object on
* its various axes in specified amounts per axis, and a specified axis
* order.
*
* Iterating through an instance will yield its components (x, y, z,
* order) in the corresponding order.
*
* ```js
* const a = new THREE.Euler( 0, 1, 1.57, 'XYZ' );
* const b = new THREE.Vector3( 1, 0, 1 );
* b.applyEuler(a);
* ```
*/
var Euler = class Euler {
	/**
	* Constructs a new euler instance.
	*
	* @param {number} [x=0] - The angle of the x axis in radians.
	* @param {number} [y=0] - The angle of the y axis in radians.
	* @param {number} [z=0] - The angle of the z axis in radians.
	* @param {string} [order=Euler.DEFAULT_ORDER] - A string representing the order that the rotations are applied.
	*/
	constructor(x = 0, y = 0, z = 0, order = Euler.DEFAULT_ORDER) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isEuler = true;
		this._x = x;
		this._y = y;
		this._z = z;
		this._order = order;
	}
	/**
	* The angle of the x axis in radians.
	*
	* @type {number}
	* @default 0
	*/
	get x() {
		return this._x;
	}
	set x(value) {
		this._x = value;
		this._onChangeCallback();
	}
	/**
	* The angle of the y axis in radians.
	*
	* @type {number}
	* @default 0
	*/
	get y() {
		return this._y;
	}
	set y(value) {
		this._y = value;
		this._onChangeCallback();
	}
	/**
	* The angle of the z axis in radians.
	*
	* @type {number}
	* @default 0
	*/
	get z() {
		return this._z;
	}
	set z(value) {
		this._z = value;
		this._onChangeCallback();
	}
	/**
	* A string representing the order that the rotations are applied.
	*
	* @type {string}
	* @default 'XYZ'
	*/
	get order() {
		return this._order;
	}
	set order(value) {
		this._order = value;
		this._onChangeCallback();
	}
	/**
	* Sets the Euler components.
	*
	* @param {number} x - The angle of the x axis in radians.
	* @param {number} y - The angle of the y axis in radians.
	* @param {number} z - The angle of the z axis in radians.
	* @param {string} [order] - A string representing the order that the rotations are applied.
	* @return {Euler} A reference to this Euler instance.
	*/
	set(x, y, z, order = this._order) {
		this._x = x;
		this._y = y;
		this._z = z;
		this._order = order;
		this._onChangeCallback();
		return this;
	}
	/**
	* Returns a new Euler instance with copied values from this instance.
	*
	* @return {Euler} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this._x, this._y, this._z, this._order);
	}
	/**
	* Copies the values of the given Euler instance to this instance.
	*
	* @param {Euler} euler - The Euler instance to copy.
	* @return {Euler} A reference to this Euler instance.
	*/
	copy(euler) {
		this._x = euler._x;
		this._y = euler._y;
		this._z = euler._z;
		this._order = euler._order;
		this._onChangeCallback();
		return this;
	}
	/**
	* Sets the angles of this Euler instance from a pure rotation matrix.
	*
	* @param {Matrix4} m - A 4x4 matrix of which the upper 3x3 of matrix is a pure rotation matrix (i.e. unscaled).
	* @param {string} [order] - A string representing the order that the rotations are applied.
	* @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
	* @return {Euler} A reference to this Euler instance.
	*/
	setFromRotationMatrix(m, order = this._order, update = true) {
		const te = m.elements;
		const m11 = te[0], m12 = te[4], m13 = te[8];
		const m21 = te[1], m22 = te[5], m23 = te[9];
		const m31 = te[2], m32 = te[6], m33 = te[10];
		switch (order) {
			case "XYZ":
				this._y = Math.asin(clamp(m13, -1, 1));
				if (Math.abs(m13) < .9999999) {
					this._x = Math.atan2(-m23, m33);
					this._z = Math.atan2(-m12, m11);
				} else {
					this._x = Math.atan2(m32, m22);
					this._z = 0;
				}
				break;
			case "YXZ":
				this._x = Math.asin(-clamp(m23, -1, 1));
				if (Math.abs(m23) < .9999999) {
					this._y = Math.atan2(m13, m33);
					this._z = Math.atan2(m21, m22);
				} else {
					this._y = Math.atan2(-m31, m11);
					this._z = 0;
				}
				break;
			case "ZXY":
				this._x = Math.asin(clamp(m32, -1, 1));
				if (Math.abs(m32) < .9999999) {
					this._y = Math.atan2(-m31, m33);
					this._z = Math.atan2(-m12, m22);
				} else {
					this._y = 0;
					this._z = Math.atan2(m21, m11);
				}
				break;
			case "ZYX":
				this._y = Math.asin(-clamp(m31, -1, 1));
				if (Math.abs(m31) < .9999999) {
					this._x = Math.atan2(m32, m33);
					this._z = Math.atan2(m21, m11);
				} else {
					this._x = 0;
					this._z = Math.atan2(-m12, m22);
				}
				break;
			case "YZX":
				this._z = Math.asin(clamp(m21, -1, 1));
				if (Math.abs(m21) < .9999999) {
					this._x = Math.atan2(-m23, m22);
					this._y = Math.atan2(-m31, m11);
				} else {
					this._x = 0;
					this._y = Math.atan2(m13, m33);
				}
				break;
			case "XZY":
				this._z = Math.asin(-clamp(m12, -1, 1));
				if (Math.abs(m12) < .9999999) {
					this._x = Math.atan2(m32, m22);
					this._y = Math.atan2(m13, m11);
				} else {
					this._x = Math.atan2(-m23, m33);
					this._y = 0;
				}
				break;
			default: warn("Euler: .setFromRotationMatrix() encountered an unknown order: " + order);
		}
		this._order = order;
		if (update === true) this._onChangeCallback();
		return this;
	}
	/**
	* Sets the angles of this Euler instance from a normalized quaternion.
	*
	* @param {Quaternion} q - A normalized Quaternion.
	* @param {string} [order] - A string representing the order that the rotations are applied.
	* @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
	* @return {Euler} A reference to this Euler instance.
	*/
	setFromQuaternion(q, order, update) {
		_matrix$2.makeRotationFromQuaternion(q);
		return this.setFromRotationMatrix(_matrix$2, order, update);
	}
	/**
	* Sets the angles of this Euler instance from the given vector.
	*
	* @param {Vector3} v - The vector.
	* @param {string} [order] - A string representing the order that the rotations are applied.
	* @return {Euler} A reference to this Euler instance.
	*/
	setFromVector3(v, order = this._order) {
		return this.set(v.x, v.y, v.z, order);
	}
	/**
	* Resets the euler angle with a new order by creating a quaternion from this
	* euler angle and then setting this euler angle with the quaternion and the
	* new order.
	*
	* Warning: This discards revolution information.
	*
	* @param {string} [newOrder] - A string representing the new order that the rotations are applied.
	* @return {Euler} A reference to this Euler instance.
	*/
	reorder(newOrder) {
		_quaternion$4.setFromEuler(this);
		return this.setFromQuaternion(_quaternion$4, newOrder);
	}
	/**
	* Returns `true` if this Euler instance is equal with the given one.
	*
	* @param {Euler} euler - The Euler instance to test for equality.
	* @return {boolean} Whether this Euler instance is equal with the given one.
	*/
	equals(euler) {
		return euler._x === this._x && euler._y === this._y && euler._z === this._z && euler._order === this._order;
	}
	/**
	* Sets this Euler instance's components to values from the given array. The first three
	* entries of the array are assign to the x,y and z components. An optional fourth entry
	* defines the Euler order.
	*
	* @param {Array<number,number,number,?string>} array - An array holding the Euler component values.
	* @return {Euler} A reference to this Euler instance.
	*/
	fromArray(array) {
		this._x = array[0];
		this._y = array[1];
		this._z = array[2];
		if (array[3] !== void 0) this._order = array[3];
		this._onChangeCallback();
		return this;
	}
	/**
	* Writes the components of this Euler instance to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number,number,number,string>} [array=[]] - The target array holding the Euler components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number,number,number,string>} The Euler components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this._x;
		array[offset + 1] = this._y;
		array[offset + 2] = this._z;
		array[offset + 3] = this._order;
		return array;
	}
	_onChange(callback) {
		this._onChangeCallback = callback;
		return this;
	}
	_onChangeCallback() {}
	*[Symbol.iterator]() {
		yield this._x;
		yield this._y;
		yield this._z;
		yield this._order;
	}
};
/**
* The default Euler angle order.
*
* @static
* @type {string}
* @default 'XYZ'
*/
Euler.DEFAULT_ORDER = "XYZ";
/**
* A layers object assigns an 3D object to 1 or more of 32
* layers numbered `0` to `31` - internally the layers are stored as a
* bit mask], and by default all 3D objects are a member of layer `0`.
*
* This can be used to control visibility - an object must share a layer with
* a camera to be visible when that camera's view is
* rendered.
*
* All classes that inherit from {@link Object3D} have an `layers` property which
* is an instance of this class.
*/
var Layers = class {
	/**
	* Constructs a new layers instance, with membership
	* initially set to layer `0`.
	*/
	constructor() {
		/**
		* A bit mask storing which of the 32 layers this layers object is currently
		* a member of.
		*
		* @type {number}
		*/
		this.mask = 1;
	}
	/**
	* Sets membership to the given layer, and remove membership all other layers.
	*
	* @param {number} layer - The layer to set.
	*/
	set(layer) {
		this.mask = (1 << layer | 0) >>> 0;
	}
	/**
	* Adds membership of the given layer.
	*
	* @param {number} layer - The layer to enable.
	*/
	enable(layer) {
		this.mask |= 1 << layer | 0;
	}
	/**
	* Adds membership to all layers.
	*/
	enableAll() {
		this.mask = -1;
	}
	/**
	* Toggles the membership of the given layer.
	*
	* @param {number} layer - The layer to toggle.
	*/
	toggle(layer) {
		this.mask ^= 1 << layer | 0;
	}
	/**
	* Removes membership of the given layer.
	*
	* @param {number} layer - The layer to enable.
	*/
	disable(layer) {
		this.mask &= ~(1 << layer | 0);
	}
	/**
	* Removes the membership from all layers.
	*/
	disableAll() {
		this.mask = 0;
	}
	/**
	* Returns `true` if this and the given layers object have at least one
	* layer in common.
	*
	* @param {Layers} layers - The layers to test.
	* @return {boolean } Whether this and the given layers object have at least one layer in common or not.
	*/
	test(layers) {
		return (this.mask & layers.mask) !== 0;
	}
	/**
	* Returns `true` if the given layer is enabled.
	*
	* @param {number} layer - The layer to test.
	* @return {boolean } Whether the given layer is enabled or not.
	*/
	isEnabled(layer) {
		return (this.mask & (1 << layer | 0)) !== 0;
	}
};
let _object3DId = 0;
const _v1$6 = /*@__PURE__*/ new Vector3();
const _q1 = /*@__PURE__*/ new Quaternion();
const _m1$1 = /*@__PURE__*/ new Matrix4();
const _target = /*@__PURE__*/ new Vector3();
const _position$4 = /*@__PURE__*/ new Vector3();
const _scale$3 = /*@__PURE__*/ new Vector3();
const _quaternion$3 = /*@__PURE__*/ new Quaternion();
const _xAxis = /*@__PURE__*/ new Vector3(1, 0, 0);
const _yAxis = /*@__PURE__*/ new Vector3(0, 1, 0);
const _zAxis = /*@__PURE__*/ new Vector3(0, 0, 1);
/**
* Fires when the object has been added to its parent object.
*
* @event Object3D#added
* @type {Object}
*/
const _addedEvent = { type: "added" };
/**
* Fires when the object has been removed from its parent object.
*
* @event Object3D#removed
* @type {Object}
*/
const _removedEvent = { type: "removed" };
/**
* Fires when a new child object has been added.
*
* @event Object3D#childadded
* @type {Object}
*/
const _childaddedEvent = {
	type: "childadded",
	child: null
};
/**
* Fires when a child object has been removed.
*
* @event Object3D#childremoved
* @type {Object}
*/
const _childremovedEvent = {
	type: "childremoved",
	child: null
};
/**
* This is the base class for most objects in three.js and provides a set of
* properties and methods for manipulating objects in 3D space.
*
* @augments EventDispatcher
*/
var Object3D = class Object3D extends EventDispatcher {
	/**
	* Constructs a new 3D object.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isObject3D = true;
		/**
		* The ID of the 3D object.
		*
		* @name Object3D#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _object3DId++ });
		/**
		* The UUID of the 3D object.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
		/**
		* The name of the 3D object.
		*
		* @type {string}
		*/
		this.name = "";
		/**
		* The type property is used for detecting the object type
		* in context of serialization/deserialization.
		*
		* @type {string}
		* @readonly
		*/
		this.type = "Object3D";
		/**
		* A reference to the parent object.
		*
		* @type {?Object3D}
		* @default null
		*/
		this.parent = null;
		/**
		* An array holding the child 3D objects of this instance.
		*
		* @type {Array<Object3D>}
		*/
		this.children = [];
		/**
		* Defines the `up` direction of the 3D object which influences
		* the orientation via methods like {@link Object3D#lookAt}.
		*
		* The default values for all 3D objects is defined by `Object3D.DEFAULT_UP`.
		*
		* @type {Vector3}
		*/
		this.up = Object3D.DEFAULT_UP.clone();
		const position = new Vector3();
		const rotation = new Euler();
		const quaternion = new Quaternion();
		const scale = new Vector3(1, 1, 1);
		function onRotationChange() {
			quaternion.setFromEuler(rotation, false);
		}
		function onQuaternionChange() {
			rotation.setFromQuaternion(quaternion, void 0, false);
		}
		rotation._onChange(onRotationChange);
		quaternion._onChange(onQuaternionChange);
		Object.defineProperties(this, {
			/**
			* Represents the object's local position.
			*
			* @name Object3D#position
			* @type {Vector3}
			* @default (0,0,0)
			*/
			position: {
				configurable: true,
				enumerable: true,
				value: position
			},
			/**
			* Represents the object's local rotation as Euler angles, in radians.
			*
			* @name Object3D#rotation
			* @type {Euler}
			* @default (0,0,0)
			*/
			rotation: {
				configurable: true,
				enumerable: true,
				value: rotation
			},
			/**
			* Represents the object's local rotation as Quaternions.
			*
			* @name Object3D#quaternion
			* @type {Quaternion}
			*/
			quaternion: {
				configurable: true,
				enumerable: true,
				value: quaternion
			},
			/**
			* Represents the object's local scale.
			*
			* @name Object3D#scale
			* @type {Vector3}
			* @default (1,1,1)
			*/
			scale: {
				configurable: true,
				enumerable: true,
				value: scale
			},
			/**
			* Represents the object's model-view matrix.
			*
			* @name Object3D#modelViewMatrix
			* @type {Matrix4}
			*/
			modelViewMatrix: { value: new Matrix4() },
			/**
			* Represents the object's normal matrix.
			*
			* @name Object3D#normalMatrix
			* @type {Matrix3}
			*/
			normalMatrix: { value: new Matrix3() }
		});
		/**
		* Represents the object's transformation matrix in local space.
		*
		* @type {Matrix4}
		*/
		this.matrix = new Matrix4();
		/**
		* Represents the object's transformation matrix in world space.
		* If the 3D object has no parent, then it's identical to the local transformation matrix
		*
		* @type {Matrix4}
		*/
		this.matrixWorld = new Matrix4();
		/**
		* When set to `true`, the engine automatically computes the local matrix from position,
		* rotation and scale every frame. If set to `false`, the app is responsible for recomputing
		* the local matrix by calling `updateMatrix()`.
		*
		* The default values for all 3D objects is defined by `Object3D.DEFAULT_MATRIX_AUTO_UPDATE`.
		*
		* @type {boolean}
		* @default true
		*/
		this.matrixAutoUpdate = Object3D.DEFAULT_MATRIX_AUTO_UPDATE;
		/**
		* When set to `true`, the engine automatically computes the world matrix from the current local
		* matrix and the object's transformation hierarchy. If set to `false`, the app is responsible for
		* recomputing the world matrix by directly updating the `matrixWorld` property.
		*
		* The default values for all 3D objects is defined by `Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE`.
		*
		* @type {boolean}
		* @default true
		*/
		this.matrixWorldAutoUpdate = Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE;
		/**
		* When set to `true`, it calculates the world matrix in that frame and resets this property
		* to `false`.
		*
		* @type {boolean}
		* @default false
		*/
		this.matrixWorldNeedsUpdate = false;
		/**
		* The layer membership of the 3D object. The 3D object is only visible if it has
		* at least one layer in common with the camera in use. This property can also be
		* used to filter out unwanted objects in ray-intersection tests when using {@link Raycaster}.
		*
		* @type {Layers}
		*/
		this.layers = new Layers();
		/**
		* When set to `true`, the 3D object gets rendered.
		*
		* @type {boolean}
		* @default true
		*/
		this.visible = true;
		/**
		* When set to `true`, the 3D object gets rendered into shadow maps.
		*
		* @type {boolean}
		* @default false
		*/
		this.castShadow = false;
		/**
		* When set to `true`, the 3D object is affected by shadows in the scene.
		*
		* @type {boolean}
		* @default false
		*/
		this.receiveShadow = false;
		/**
		* When set to `true`, the 3D object is honored by view frustum culling.
		*
		* @type {boolean}
		* @default true
		*/
		this.frustumCulled = true;
		/**
		* This value allows the default rendering order of scene graph objects to be
		* overridden although opaque and transparent objects remain sorted independently.
		* When this property is set for an instance of {@link Group},all descendants
		* objects will be sorted and rendered together. Sorting is from lowest to highest
		* render order.
		*
		* @type {number}
		* @default 0
		*/
		this.renderOrder = 0;
		/**
		* An array holding the animation clips of the 3D object.
		*
		* @type {Array<AnimationClip>}
		*/
		this.animations = [];
		/**
		* Custom depth material to be used when rendering to the depth map. Can only be used
		* in context of meshes. When shadow-casting with a {@link DirectionalLight} or {@link SpotLight},
		* if you are modifying vertex positions in the vertex shader you must specify a custom depth
		* material for proper shadows.
		*
		* Only relevant in context of {@link WebGLRenderer}.
		*
		* @type {(Material|undefined)}
		* @default undefined
		*/
		this.customDepthMaterial = void 0;
		/**
		* Same as {@link Object3D#customDepthMaterial}, but used with {@link PointLight}.
		*
		* Only relevant in context of {@link WebGLRenderer}.
		*
		* @type {(Material|undefined)}
		* @default undefined
		*/
		this.customDistanceMaterial = void 0;
		/**
		* Whether the 3D object is supposed to be static or not. If set to `true`, it means
		* the 3D object is not going to be changed after the initial renderer. This includes
		* geometry and material settings. A static 3D object can be processed by the renderer
		* slightly faster since certain state checks can be bypassed.
		*
		* Only relevant in context of {@link WebGPURenderer}.
		*
		* @type {boolean}
		* @default false
		*/
		this.static = false;
		/**
		* An object that can be used to store custom data about the 3D object. It
		* should not hold references to functions as these will not be cloned.
		*
		* @type {Object}
		*/
		this.userData = {};
		/**
		* The pivot point for rotation and scale transformations.
		* When set, rotation and scale are applied around this point
		* instead of the object's origin.
		*
		* @type {?Vector3}
		* @default null
		*/
		this.pivot = null;
	}
	/**
	* A callback that is executed immediately before a 3D object is rendered to a shadow map.
	*
	* @param {Renderer|WebGLRenderer} renderer - The renderer.
	* @param {Object3D} object - The 3D object.
	* @param {Camera} camera - The camera that is used to render the scene.
	* @param {Camera} shadowCamera - The shadow camera.
	* @param {BufferGeometry} geometry - The 3D object's geometry.
	* @param {Material} depthMaterial - The depth material.
	* @param {Object} group - The geometry group data.
	*/
	onBeforeShadow() {}
	/**
	* A callback that is executed immediately after a 3D object is rendered to a shadow map.
	*
	* @param {Renderer|WebGLRenderer} renderer - The renderer.
	* @param {Object3D} object - The 3D object.
	* @param {Camera} camera - The camera that is used to render the scene.
	* @param {Camera} shadowCamera - The shadow camera.
	* @param {BufferGeometry} geometry - The 3D object's geometry.
	* @param {Material} depthMaterial - The depth material.
	* @param {Object} group - The geometry group data.
	*/
	onAfterShadow() {}
	/**
	* A callback that is executed immediately before a 3D object is rendered.
	*
	* @param {Renderer|WebGLRenderer} renderer - The renderer.
	* @param {Object3D} object - The 3D object.
	* @param {Camera} camera - The camera that is used to render the scene.
	* @param {BufferGeometry} geometry - The 3D object's geometry.
	* @param {Material} material - The 3D object's material.
	* @param {Object} group - The geometry group data.
	*/
	onBeforeRender() {}
	/**
	* A callback that is executed immediately after a 3D object is rendered.
	*
	* @param {Renderer|WebGLRenderer} renderer - The renderer.
	* @param {Object3D} object - The 3D object.
	* @param {Camera} camera - The camera that is used to render the scene.
	* @param {BufferGeometry} geometry - The 3D object's geometry.
	* @param {Material} material - The 3D object's material.
	* @param {Object} group - The geometry group data.
	*/
	onAfterRender() {}
	/**
	* Applies the given transformation matrix to the object and updates the object's position,
	* rotation and scale.
	*
	* @param {Matrix4} matrix - The transformation matrix.
	*/
	applyMatrix4(matrix) {
		if (this.matrixAutoUpdate) this.updateMatrix();
		this.matrix.premultiply(matrix);
		this.matrix.decompose(this.position, this.quaternion, this.scale);
	}
	/**
	* Applies a rotation represented by given the quaternion to the 3D object.
	*
	* @param {Quaternion} q - The quaternion.
	* @return {Object3D} A reference to this instance.
	*/
	applyQuaternion(q) {
		this.quaternion.premultiply(q);
		return this;
	}
	/**
	* Sets the given rotation represented as an axis/angle couple to the 3D object.
	*
	* @param {Vector3} axis - The (normalized) axis vector.
	* @param {number} angle - The angle in radians.
	*/
	setRotationFromAxisAngle(axis, angle) {
		this.quaternion.setFromAxisAngle(axis, angle);
	}
	/**
	* Sets the given rotation represented as Euler angles to the 3D object.
	*
	* @param {Euler} euler - The Euler angles.
	*/
	setRotationFromEuler(euler) {
		this.quaternion.setFromEuler(euler, true);
	}
	/**
	* Sets the given rotation represented as rotation matrix to the 3D object.
	*
	* @param {Matrix4} m - Although a 4x4 matrix is expected, the upper 3x3 portion must be
	* a pure rotation matrix (i.e, unscaled).
	*/
	setRotationFromMatrix(m) {
		this.quaternion.setFromRotationMatrix(m);
	}
	/**
	* Sets the given rotation represented as a Quaternion to the 3D object.
	*
	* @param {Quaternion} q - The Quaternion
	*/
	setRotationFromQuaternion(q) {
		this.quaternion.copy(q);
	}
	/**
	* Rotates the 3D object along an axis in local space.
	*
	* @param {Vector3} axis - The (normalized) axis vector.
	* @param {number} angle - The angle in radians.
	* @return {Object3D} A reference to this instance.
	*/
	rotateOnAxis(axis, angle) {
		_q1.setFromAxisAngle(axis, angle);
		this.quaternion.multiply(_q1);
		return this;
	}
	/**
	* Rotates the 3D object along an axis in world space.
	*
	* @param {Vector3} axis - The (normalized) axis vector.
	* @param {number} angle - The angle in radians.
	* @return {Object3D} A reference to this instance.
	*/
	rotateOnWorldAxis(axis, angle) {
		_q1.setFromAxisAngle(axis, angle);
		this.quaternion.premultiply(_q1);
		return this;
	}
	/**
	* Rotates the 3D object around its X axis in local space.
	*
	* @param {number} angle - The angle in radians.
	* @return {Object3D} A reference to this instance.
	*/
	rotateX(angle) {
		return this.rotateOnAxis(_xAxis, angle);
	}
	/**
	* Rotates the 3D object around its Y axis in local space.
	*
	* @param {number} angle - The angle in radians.
	* @return {Object3D} A reference to this instance.
	*/
	rotateY(angle) {
		return this.rotateOnAxis(_yAxis, angle);
	}
	/**
	* Rotates the 3D object around its Z axis in local space.
	*
	* @param {number} angle - The angle in radians.
	* @return {Object3D} A reference to this instance.
	*/
	rotateZ(angle) {
		return this.rotateOnAxis(_zAxis, angle);
	}
	/**
	* Translate the 3D object by a distance along the given axis in local space.
	*
	* @param {Vector3} axis - The (normalized) axis vector.
	* @param {number} distance - The distance in world units.
	* @return {Object3D} A reference to this instance.
	*/
	translateOnAxis(axis, distance) {
		_v1$6.copy(axis).applyQuaternion(this.quaternion);
		this.position.add(_v1$6.multiplyScalar(distance));
		return this;
	}
	/**
	* Translate the 3D object by a distance along its X-axis in local space.
	*
	* @param {number} distance - The distance in world units.
	* @return {Object3D} A reference to this instance.
	*/
	translateX(distance) {
		return this.translateOnAxis(_xAxis, distance);
	}
	/**
	* Translate the 3D object by a distance along its Y-axis in local space.
	*
	* @param {number} distance - The distance in world units.
	* @return {Object3D} A reference to this instance.
	*/
	translateY(distance) {
		return this.translateOnAxis(_yAxis, distance);
	}
	/**
	* Translate the 3D object by a distance along its Z-axis in local space.
	*
	* @param {number} distance - The distance in world units.
	* @return {Object3D} A reference to this instance.
	*/
	translateZ(distance) {
		return this.translateOnAxis(_zAxis, distance);
	}
	/**
	* Converts the given vector from this 3D object's local space to world space.
	*
	* @param {Vector3} vector - The vector to convert.
	* @return {Vector3} The converted vector.
	*/
	localToWorld(vector) {
		this.updateWorldMatrix(true, false);
		return vector.applyMatrix4(this.matrixWorld);
	}
	/**
	* Converts the given vector from this 3D object's world space to local space.
	*
	* @param {Vector3} vector - The vector to convert.
	* @return {Vector3} The converted vector.
	*/
	worldToLocal(vector) {
		this.updateWorldMatrix(true, false);
		return vector.applyMatrix4(_m1$1.copy(this.matrixWorld).invert());
	}
	/**
	* Rotates the object to face a point in world space.
	*
	* This method does not support objects having non-uniformly-scaled parent(s).
	*
	* @param {number|Vector3} x - The x coordinate in world space. Alternatively, a vector representing a position in world space
	* @param {number} [y] - The y coordinate in world space.
	* @param {number} [z] - The z coordinate in world space.
	*/
	lookAt(x, y, z) {
		if (x.isVector3) _target.copy(x);
		else _target.set(x, y, z);
		const parent = this.parent;
		this.updateWorldMatrix(true, false);
		_position$4.setFromMatrixPosition(this.matrixWorld);
		if (this.isCamera || this.isLight) _m1$1.lookAt(_position$4, _target, this.up);
		else _m1$1.lookAt(_target, _position$4, this.up);
		this.quaternion.setFromRotationMatrix(_m1$1);
		if (parent) {
			_m1$1.extractRotation(parent.matrixWorld);
			_q1.setFromRotationMatrix(_m1$1);
			this.quaternion.premultiply(_q1.invert());
		}
	}
	/**
	* Adds the given 3D object as a child to this 3D object. An arbitrary number of
	* objects may be added. Any current parent on an object passed in here will be
	* removed, since an object can have at most one parent.
	*
	* @fires Object3D#added
	* @fires Object3D#childadded
	* @param {Object3D} object - The 3D object to add.
	* @return {Object3D} A reference to this instance.
	*/
	add(object) {
		if (arguments.length > 1) {
			for (let i = 0; i < arguments.length; i++) this.add(arguments[i]);
			return this;
		}
		if (object === this) {
			error("Object3D.add: object can't be added as a child of itself.", object);
			return this;
		}
		if (object && object.isObject3D) {
			object.removeFromParent();
			object.parent = this;
			this.children.push(object);
			object.dispatchEvent(_addedEvent);
			_childaddedEvent.child = object;
			this.dispatchEvent(_childaddedEvent);
			_childaddedEvent.child = null;
		} else error("Object3D.add: object not an instance of THREE.Object3D.", object);
		return this;
	}
	/**
	* Removes the given 3D object as child from this 3D object.
	* An arbitrary number of objects may be removed.
	*
	* @fires Object3D#removed
	* @fires Object3D#childremoved
	* @param {Object3D} object - The 3D object to remove.
	* @return {Object3D} A reference to this instance.
	*/
	remove(object) {
		if (arguments.length > 1) {
			for (let i = 0; i < arguments.length; i++) this.remove(arguments[i]);
			return this;
		}
		const index = this.children.indexOf(object);
		if (index !== -1) {
			object.parent = null;
			this.children.splice(index, 1);
			object.dispatchEvent(_removedEvent);
			_childremovedEvent.child = object;
			this.dispatchEvent(_childremovedEvent);
			_childremovedEvent.child = null;
		}
		return this;
	}
	/**
	* Removes this 3D object from its current parent.
	*
	* @fires Object3D#removed
	* @fires Object3D#childremoved
	* @return {Object3D} A reference to this instance.
	*/
	removeFromParent() {
		const parent = this.parent;
		if (parent !== null) parent.remove(this);
		return this;
	}
	/**
	* Removes all child objects.
	*
	* @fires Object3D#removed
	* @fires Object3D#childremoved
	* @return {Object3D} A reference to this instance.
	*/
	clear() {
		return this.remove(...this.children);
	}
	/**
	* Adds the given 3D object as a child of this 3D object, while maintaining the object's world
	* transform. This method does not support scene graphs having non-uniformly-scaled nodes(s).
	*
	* @fires Object3D#added
	* @fires Object3D#childadded
	* @param {Object3D} object - The 3D object to attach.
	* @return {Object3D} A reference to this instance.
	*/
	attach(object) {
		this.updateWorldMatrix(true, false);
		_m1$1.copy(this.matrixWorld).invert();
		if (object.parent !== null) {
			object.parent.updateWorldMatrix(true, false);
			_m1$1.multiply(object.parent.matrixWorld);
		}
		object.applyMatrix4(_m1$1);
		object.removeFromParent();
		object.parent = this;
		this.children.push(object);
		object.updateWorldMatrix(false, true);
		object.dispatchEvent(_addedEvent);
		_childaddedEvent.child = object;
		this.dispatchEvent(_childaddedEvent);
		_childaddedEvent.child = null;
		return this;
	}
	/**
	* Searches through the 3D object and its children, starting with the 3D object
	* itself, and returns the first with a matching ID.
	*
	* @param {number} id - The id.
	* @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
	*/
	getObjectById(id) {
		return this.getObjectByProperty("id", id);
	}
	/**
	* Searches through the 3D object and its children, starting with the 3D object
	* itself, and returns the first with a matching name.
	*
	* @param {string} name - The name.
	* @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
	*/
	getObjectByName(name) {
		return this.getObjectByProperty("name", name);
	}
	/**
	* Searches through the 3D object and its children, starting with the 3D object
	* itself, and returns the first with a matching property value.
	*
	* @param {string} name - The name of the property.
	* @param {any} value - The value.
	* @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
	*/
	getObjectByProperty(name, value) {
		if (this[name] === value) return this;
		for (let i = 0, l = this.children.length; i < l; i++) {
			const object = this.children[i].getObjectByProperty(name, value);
			if (object !== void 0) return object;
		}
	}
	/**
	* Searches through the 3D object and its children, starting with the 3D object
	* itself, and returns all 3D objects with a matching property value.
	*
	* @param {string} name - The name of the property.
	* @param {any} value - The value.
	* @param {Array<Object3D>} result - The method stores the result in this array.
	* @return {Array<Object3D>} The found 3D objects.
	*/
	getObjectsByProperty(name, value, result = []) {
		if (this[name] === value) result.push(this);
		const children = this.children;
		for (let i = 0, l = children.length; i < l; i++) children[i].getObjectsByProperty(name, value, result);
		return result;
	}
	/**
	* Returns a vector representing the position of the 3D object in world space.
	*
	* @param {Vector3} target - The target vector the result is stored to.
	* @return {Vector3} The 3D object's position in world space.
	*/
	getWorldPosition(target) {
		this.updateWorldMatrix(true, false);
		return target.setFromMatrixPosition(this.matrixWorld);
	}
	/**
	* Returns a Quaternion representing the position of the 3D object in world space.
	*
	* @param {Quaternion} target - The target Quaternion the result is stored to.
	* @return {Quaternion} The 3D object's rotation in world space.
	*/
	getWorldQuaternion(target) {
		this.updateWorldMatrix(true, false);
		this.matrixWorld.decompose(_position$4, target, _scale$3);
		return target;
	}
	/**
	* Returns a vector representing the scale of the 3D object in world space.
	*
	* @param {Vector3} target - The target vector the result is stored to.
	* @return {Vector3} The 3D object's scale in world space.
	*/
	getWorldScale(target) {
		this.updateWorldMatrix(true, false);
		this.matrixWorld.decompose(_position$4, _quaternion$3, target);
		return target;
	}
	/**
	* Returns a vector representing the ("look") direction of the 3D object in world space.
	*
	* @param {Vector3} target - The target vector the result is stored to.
	* @return {Vector3} The 3D object's direction in world space.
	*/
	getWorldDirection(target) {
		this.updateWorldMatrix(true, false);
		const e = this.matrixWorld.elements;
		return target.set(e[8], e[9], e[10]).normalize();
	}
	/**
	* Abstract method to get intersections between a casted ray and this
	* 3D object. Renderable 3D objects such as {@link Mesh}, {@link Line} or {@link Points}
	* implement this method in order to use raycasting.
	*
	* @abstract
	* @param {Raycaster} raycaster - The raycaster.
	* @param {Array<Object>} intersects - An array holding the result of the method.
	*/
	raycast() {}
	/**
	* Abstract method to test whether this 3D object intersects the given frustum.
	* Renderable 3D objects such as {@link Mesh}, {@link Line} or {@link Points}
	* implement this method in order to use frustum culling.
	*
	* @abstract
	* @param {Frustum|FrustumArray} frustum - The frustum to test.
	* @return {boolean|undefined} Whether this 3D object intersects the given frustum or not.
	*/
	intersectsFrustum() {}
	/**
	* Executes the callback on this 3D object and all descendants.
	*
	* Note: Modifying the scene graph inside the callback is discouraged.
	*
	* @param {Function} callback - A callback function that allows to process the current 3D object.
	*/
	traverse(callback) {
		callback(this);
		const children = this.children;
		for (let i = 0, l = children.length; i < l; i++) children[i].traverse(callback);
	}
	/**
	* Like {@link Object3D#traverse}, but the callback will only be executed for visible 3D objects.
	* Descendants of invisible 3D objects are not traversed.
	*
	* Note: Modifying the scene graph inside the callback is discouraged.
	*
	* @param {Function} callback - A callback function that allows to process the current 3D object.
	*/
	traverseVisible(callback) {
		if (this.visible === false) return;
		callback(this);
		const children = this.children;
		for (let i = 0, l = children.length; i < l; i++) children[i].traverseVisible(callback);
	}
	/**
	* Like {@link Object3D#traverse}, but the callback will only be executed for all ancestors.
	*
	* Note: Modifying the scene graph inside the callback is discouraged.
	*
	* @param {Function} callback - A callback function that allows to process the current 3D object.
	*/
	traverseAncestors(callback) {
		const parent = this.parent;
		if (parent !== null) {
			callback(parent);
			parent.traverseAncestors(callback);
		}
	}
	/**
	* Updates the transformation matrix in local space by computing it from the current
	* position, rotation and scale values.
	*/
	updateMatrix() {
		this.matrix.compose(this.position, this.quaternion, this.scale);
		const pivot = this.pivot;
		if (pivot !== null) {
			const px = pivot.x, py = pivot.y, pz = pivot.z;
			const te = this.matrix.elements;
			te[12] += px - te[0] * px - te[4] * py - te[8] * pz;
			te[13] += py - te[1] * px - te[5] * py - te[9] * pz;
			te[14] += pz - te[2] * px - te[6] * py - te[10] * pz;
		}
		this.matrixWorldNeedsUpdate = true;
	}
	/**
	* Updates the transformation matrix in world space of this 3D objects and its descendants.
	*
	* To ensure correct results, this method also recomputes the 3D object's transformation matrix in
	* local space. The computation of the local and world matrix can be controlled with the
	* {@link Object3D#matrixAutoUpdate} and {@link Object3D#matrixWorldAutoUpdate} flags which are both
	* `true` by default.  Set these flags to `false` if you need more control over the update matrix process.
	*
	* @param {boolean} [force=false] - When set to `true`, a recomputation of world matrices is forced even
	* when {@link Object3D#matrixWorldNeedsUpdate} is `false`.
	*/
	updateMatrixWorld(force) {
		if (this.matrixAutoUpdate) this.updateMatrix();
		if (this.matrixWorldNeedsUpdate || force) {
			if (this.matrixWorldAutoUpdate === true) {
				if (this.parent === null) this.matrixWorld.copy(this.matrix);
				else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
			}
			this.matrixWorldNeedsUpdate = false;
			force = true;
		}
		const children = this.children;
		for (let i = 0, l = children.length; i < l; i++) children[i].updateMatrixWorld(force);
	}
	/**
	* An alternative version of {@link Object3D#updateMatrixWorld} with more control over the
	* update of ancestor and descendant nodes.
	*
	* @param {boolean} [updateParents=false] Whether ancestor nodes should be updated or not.
	* @param {boolean} [updateChildren=false] Whether descendant nodes should be updated or not.
	* @param {boolean} [force=false] - When set to `true`, a recomputation of world matrices is forced even
	* when {@link Object3D#matrixWorldNeedsUpdate} is `false`.
	*/
	updateWorldMatrix(updateParents, updateChildren, force = false) {
		const parent = this.parent;
		if (updateParents === true && parent !== null) parent.updateWorldMatrix(true, false);
		if (this.matrixAutoUpdate) this.updateMatrix();
		if (this.matrixWorldNeedsUpdate || force) {
			if (this.matrixWorldAutoUpdate === true) {
				if (this.parent === null) this.matrixWorld.copy(this.matrix);
				else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
			}
			this.matrixWorldNeedsUpdate = false;
			force = true;
		}
		if (updateChildren === true) {
			const children = this.children;
			for (let i = 0, l = children.length; i < l; i++) children[i].updateWorldMatrix(false, true, force);
		}
	}
	/**
	* Serializes the 3D object into JSON.
	*
	* @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized 3D object.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON(meta) {
		const isRootObject = meta === void 0 || typeof meta === "string";
		const output = {};
		if (isRootObject) {
			meta = {
				geometries: {},
				materials: {},
				textures: {},
				images: {},
				shapes: {},
				skeletons: {},
				animations: {},
				nodes: {}
			};
			output.metadata = {
				version: 4.7,
				type: "Object",
				generator: "Object3D.toJSON"
			};
		}
		const object = {};
		object.uuid = this.uuid;
		object.type = this.type;
		object.name = this.name;
		object.castShadow = this.castShadow;
		object.receiveShadow = this.receiveShadow;
		object.visible = this.visible;
		object.frustumCulled = this.frustumCulled;
		object.renderOrder = this.renderOrder;
		object.static = this.static;
		object.matrixAutoUpdate = this.matrixAutoUpdate;
		if (Object.keys(this.userData).length > 0) object.userData = this.userData;
		object.layers = this.layers.mask;
		object.matrix = this.matrix.toArray();
		object.up = this.up.toArray();
		if (this.pivot !== null) object.pivot = this.pivot.toArray();
		if (this.morphTargetDictionary !== void 0) object.morphTargetDictionary = Object.assign({}, this.morphTargetDictionary);
		if (this.morphTargetInfluences !== void 0) object.morphTargetInfluences = this.morphTargetInfluences.slice();
		if (this.isInstancedMesh) {
			object.type = "InstancedMesh";
			object.count = this.count;
			object.instanceMatrix = this.instanceMatrix.toJSON();
			if (this.instanceColor !== null) object.instanceColor = this.instanceColor.toJSON();
		}
		if (this.isBatchedMesh) {
			object.type = "BatchedMesh";
			object.perObjectFrustumCulled = this.perObjectFrustumCulled;
			object.sortObjects = this.sortObjects;
			object.drawRanges = this._drawRanges;
			object.reservedRanges = this._reservedRanges;
			object.geometryInfo = this._geometryInfo.map((info) => ({
				...info,
				boundingBox: info.boundingBox ? info.boundingBox.toJSON() : void 0,
				boundingSphere: info.boundingSphere ? info.boundingSphere.toJSON() : void 0
			}));
			object.instanceInfo = this._instanceInfo.map((info) => ({ ...info }));
			object.availableInstanceIds = this._availableInstanceIds.slice();
			object.availableGeometryIds = this._availableGeometryIds.slice();
			object.nextIndexStart = this._nextIndexStart;
			object.nextVertexStart = this._nextVertexStart;
			object.geometryCount = this._geometryCount;
			object.maxInstanceCount = this._maxInstanceCount;
			object.maxVertexCount = this._maxVertexCount;
			object.maxIndexCount = this._maxIndexCount;
			object.geometryInitialized = this._geometryInitialized;
			object.matricesTexture = this._matricesTexture.toJSON(meta);
			object.indirectTexture = this._indirectTexture.toJSON(meta);
			if (this._colorsTexture !== null) object.colorsTexture = this._colorsTexture.toJSON(meta);
			if (this.boundingSphere !== null) object.boundingSphere = this.boundingSphere.toJSON();
			if (this.boundingBox !== null) object.boundingBox = this.boundingBox.toJSON();
		}
		function serialize(library, element) {
			if (library[element.uuid] === void 0) library[element.uuid] = element.toJSON(meta);
			return element.uuid;
		}
		if (this.isScene) {
			if (this.background) {
				if (this.background.isColor) object.background = this.background.toJSON();
				else if (this.background.isTexture) object.background = this.background.toJSON(meta).uuid;
			}
			if (this.environment && this.environment.isTexture && this.environment.isRenderTargetTexture !== true) object.environment = this.environment.toJSON(meta).uuid;
		} else if (this.isMesh || this.isLine || this.isPoints) {
			object.geometry = serialize(meta.geometries, this.geometry);
			const parameters = this.geometry.parameters;
			if (parameters !== void 0 && parameters.shapes !== void 0) {
				const shapes = parameters.shapes;
				if (Array.isArray(shapes)) for (let i = 0, l = shapes.length; i < l; i++) {
					const shape = shapes[i];
					serialize(meta.shapes, shape);
				}
				else serialize(meta.shapes, shapes);
			}
		}
		if (this.isSkinnedMesh) {
			object.bindMode = this.bindMode;
			object.bindMatrix = this.bindMatrix.toArray();
			if (this.skeleton !== void 0) {
				serialize(meta.skeletons, this.skeleton);
				object.skeleton = this.skeleton.uuid;
			}
		}
		if (this.material !== void 0) {
			if (Array.isArray(this.material)) {
				const uuids = [];
				for (let i = 0, l = this.material.length; i < l; i++) uuids.push(serialize(meta.materials, this.material[i]));
				object.material = uuids;
			} else object.material = serialize(meta.materials, this.material);
		}
		if (this.children.length > 0) {
			object.children = [];
			for (let i = 0; i < this.children.length; i++) object.children.push(this.children[i].toJSON(meta).object);
		}
		if (this.animations.length > 0) {
			object.animations = [];
			for (let i = 0; i < this.animations.length; i++) {
				const animation = this.animations[i];
				object.animations.push(serialize(meta.animations, animation));
			}
		}
		if (isRootObject) {
			const geometries = extractFromCache(meta.geometries);
			const materials = extractFromCache(meta.materials);
			const textures = extractFromCache(meta.textures);
			const images = extractFromCache(meta.images);
			const shapes = extractFromCache(meta.shapes);
			const skeletons = extractFromCache(meta.skeletons);
			const animations = extractFromCache(meta.animations);
			const nodes = extractFromCache(meta.nodes);
			if (geometries.length > 0) output.geometries = geometries;
			if (materials.length > 0) output.materials = materials;
			if (textures.length > 0) output.textures = textures;
			if (images.length > 0) output.images = images;
			if (shapes.length > 0) output.shapes = shapes;
			if (skeletons.length > 0) output.skeletons = skeletons;
			if (animations.length > 0) output.animations = animations;
			if (nodes.length > 0) output.nodes = nodes;
		}
		output.object = object;
		return output;
		function extractFromCache(cache) {
			const values = [];
			for (const key in cache) {
				const data = cache[key];
				delete data.metadata;
				values.push(data);
			}
			return values;
		}
	}
	/**
	* Returns a new 3D object with copied values from this instance.
	*
	* @param {boolean} [recursive=true] - When set to `true`, descendants of the 3D object are also cloned.
	* @return {Object3D} A clone of this instance.
	*/
	clone(recursive) {
		return new this.constructor().copy(this, recursive);
	}
	/**
	* Copies the values of the given 3D object to this instance.
	*
	* @param {Object3D} source - The 3D object to copy.
	* @param {boolean} [recursive=true] - When set to `true`, descendants of the 3D object are cloned.
	* @return {Object3D} A reference to this instance.
	*/
	copy(source, recursive = true) {
		this.name = source.name;
		this.up.copy(source.up);
		this.position.copy(source.position);
		this.rotation.order = source.rotation.order;
		this.quaternion.copy(source.quaternion);
		this.scale.copy(source.scale);
		this.pivot = source.pivot !== null ? source.pivot.clone() : null;
		this.matrix.copy(source.matrix);
		this.matrixWorld.copy(source.matrixWorld);
		this.matrixAutoUpdate = source.matrixAutoUpdate;
		this.matrixWorldAutoUpdate = source.matrixWorldAutoUpdate;
		this.matrixWorldNeedsUpdate = source.matrixWorldNeedsUpdate;
		this.layers.mask = source.layers.mask;
		this.visible = source.visible;
		this.castShadow = source.castShadow;
		this.receiveShadow = source.receiveShadow;
		this.frustumCulled = source.frustumCulled;
		this.renderOrder = source.renderOrder;
		this.static = source.static;
		this.animations = source.animations.slice();
		this.userData = JSON.parse(JSON.stringify(source.userData));
		if (recursive === true) for (let i = 0; i < source.children.length; i++) {
			const child = source.children[i];
			this.add(child.clone());
		}
		return this;
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*
	* Geometries, materials and textures are potentially shared with other
	* 3D objects and must be disposed of separately.
	*
	* @fires Object3D#dispose
	*/
	dispose() {
		/**
		* Fires when the 3D object has been disposed of.
		*
		* @event Object3D#dispose
		* @type {Object}
		*/
		this.dispatchEvent({ type: "dispose" });
	}
};
/**
* The default up direction for objects, also used as the default
* position for {@link DirectionalLight} and {@link HemisphereLight}.
*
* @static
* @type {Vector3}
* @default (0,1,0)
*/
Object3D.DEFAULT_UP = /*@__PURE__*/ new Vector3(0, 1, 0);
/**
* The default setting for {@link Object3D#matrixAutoUpdate} for
* newly created 3D objects.
*
* @static
* @type {boolean}
* @default true
*/
Object3D.DEFAULT_MATRIX_AUTO_UPDATE = true;
/**
* The default setting for {@link Object3D#matrixWorldAutoUpdate} for
* newly created 3D objects.
*
* @static
* @type {boolean}
* @default true
*/
Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = true;
/**
* This is almost identical to an {@link Object3D}. Its purpose is to
* make working with groups of objects syntactically clearer.
*
* ```js
* // Create a group and add the two cubes.
* // These cubes can now be rotated / scaled etc as a group.
* const group = new THREE.Group();
*
* group.add( meshA );
* group.add( meshB );
*
* scene.add( group );
* ```
*
* @augments Object3D
*/
var Group = class extends Object3D {
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isGroup = true;
		this.type = "Group";
	}
};
const _colorKeywords = {
	"aliceblue": 0xf0f8ff,
	"antiquewhite": 0xfaebd7,
	"aqua": 65535,
	"aquamarine": 8388564,
	"azure": 0xf0ffff,
	"beige": 0xf5f5dc,
	"bisque": 0xffe4c4,
	"black": 0,
	"blanchedalmond": 0xffebcd,
	"blue": 255,
	"blueviolet": 9055202,
	"brown": 0xa52a2a,
	"burlywood": 0xdeb887,
	"cadetblue": 6266528,
	"chartreuse": 8388352,
	"chocolate": 0xd2691e,
	"coral": 0xff7f50,
	"cornflowerblue": 6591981,
	"cornsilk": 0xfff8dc,
	"crimson": 0xdc143c,
	"cyan": 65535,
	"darkblue": 139,
	"darkcyan": 35723,
	"darkgoldenrod": 0xb8860b,
	"darkgray": 0xa9a9a9,
	"darkgreen": 25600,
	"darkgrey": 0xa9a9a9,
	"darkkhaki": 0xbdb76b,
	"darkmagenta": 9109643,
	"darkolivegreen": 5597999,
	"darkorange": 0xff8c00,
	"darkorchid": 0x9932cc,
	"darkred": 9109504,
	"darksalmon": 0xe9967a,
	"darkseagreen": 9419919,
	"darkslateblue": 4734347,
	"darkslategray": 3100495,
	"darkslategrey": 3100495,
	"darkturquoise": 52945,
	"darkviolet": 9699539,
	"deeppink": 0xff1493,
	"deepskyblue": 49151,
	"dimgray": 6908265,
	"dimgrey": 6908265,
	"dodgerblue": 2003199,
	"firebrick": 0xb22222,
	"floralwhite": 0xfffaf0,
	"forestgreen": 2263842,
	"fuchsia": 0xff00ff,
	"gainsboro": 0xdcdcdc,
	"ghostwhite": 0xf8f8ff,
	"gold": 0xffd700,
	"goldenrod": 0xdaa520,
	"gray": 8421504,
	"green": 32768,
	"greenyellow": 0xadff2f,
	"grey": 8421504,
	"honeydew": 0xf0fff0,
	"hotpink": 0xff69b4,
	"indianred": 0xcd5c5c,
	"indigo": 4915330,
	"ivory": 0xfffff0,
	"khaki": 0xf0e68c,
	"lavender": 0xe6e6fa,
	"lavenderblush": 0xfff0f5,
	"lawngreen": 8190976,
	"lemonchiffon": 0xfffacd,
	"lightblue": 0xadd8e6,
	"lightcoral": 0xf08080,
	"lightcyan": 0xe0ffff,
	"lightgoldenrodyellow": 0xfafad2,
	"lightgray": 0xd3d3d3,
	"lightgreen": 9498256,
	"lightgrey": 0xd3d3d3,
	"lightpink": 0xffb6c1,
	"lightsalmon": 0xffa07a,
	"lightseagreen": 2142890,
	"lightskyblue": 8900346,
	"lightslategray": 7833753,
	"lightslategrey": 7833753,
	"lightsteelblue": 0xb0c4de,
	"lightyellow": 0xffffe0,
	"lime": 65280,
	"limegreen": 3329330,
	"linen": 0xfaf0e6,
	"magenta": 0xff00ff,
	"maroon": 8388608,
	"mediumaquamarine": 6737322,
	"mediumblue": 205,
	"mediumorchid": 0xba55d3,
	"mediumpurple": 9662683,
	"mediumseagreen": 3978097,
	"mediumslateblue": 8087790,
	"mediumspringgreen": 64154,
	"mediumturquoise": 4772300,
	"mediumvioletred": 0xc71585,
	"midnightblue": 1644912,
	"mintcream": 0xf5fffa,
	"mistyrose": 0xffe4e1,
	"moccasin": 0xffe4b5,
	"navajowhite": 0xffdead,
	"navy": 128,
	"oldlace": 0xfdf5e6,
	"olive": 8421376,
	"olivedrab": 7048739,
	"orange": 0xffa500,
	"orangered": 0xff4500,
	"orchid": 0xda70d6,
	"palegoldenrod": 0xeee8aa,
	"palegreen": 0x98fb98,
	"paleturquoise": 0xafeeee,
	"palevioletred": 0xdb7093,
	"papayawhip": 0xffefd5,
	"peachpuff": 0xffdab9,
	"peru": 0xcd853f,
	"pink": 0xffc0cb,
	"plum": 0xdda0dd,
	"powderblue": 0xb0e0e6,
	"purple": 8388736,
	"rebeccapurple": 6697881,
	"red": 0xff0000,
	"rosybrown": 0xbc8f8f,
	"royalblue": 4286945,
	"saddlebrown": 9127187,
	"salmon": 0xfa8072,
	"sandybrown": 0xf4a460,
	"seagreen": 3050327,
	"seashell": 0xfff5ee,
	"sienna": 0xa0522d,
	"silver": 0xc0c0c0,
	"skyblue": 8900331,
	"slateblue": 6970061,
	"slategray": 7372944,
	"slategrey": 7372944,
	"snow": 0xfffafa,
	"springgreen": 65407,
	"steelblue": 4620980,
	"tan": 0xd2b48c,
	"teal": 32896,
	"thistle": 0xd8bfd8,
	"tomato": 0xff6347,
	"turquoise": 4251856,
	"violet": 0xee82ee,
	"wheat": 0xf5deb3,
	"white": 0xffffff,
	"whitesmoke": 0xf5f5f5,
	"yellow": 0xffff00,
	"yellowgreen": 0x9acd32
};
const _hslA = {
	h: 0,
	s: 0,
	l: 0
};
const _hslB = {
	h: 0,
	s: 0,
	l: 0
};
function hue2rgb(p, q, t) {
	if (t < 0) t += 1;
	if (t > 1) t -= 1;
	if (t < 1 / 6) return p + (q - p) * 6 * t;
	if (t < .5) return q;
	if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t);
	return p;
}
/**
* A Color instance is represented by RGB components in the linear <i>working
* color space</i>, which defaults to `LinearSRGBColorSpace`. Inputs
* conventionally using `SRGBColorSpace` (such as hexadecimals and CSS
* strings) are converted to the working color space automatically.
*
* ```js
* // converted automatically from SRGBColorSpace to LinearSRGBColorSpace
* const color = new THREE.Color().setHex( 0x112233 );
* ```
* Source color spaces may be specified explicitly, to ensure correct conversions.
* ```js
* // assumed already LinearSRGBColorSpace; no conversion
* const color = new THREE.Color().setRGB( 0.5, 0.5, 0.5 );
*
* // converted explicitly from SRGBColorSpace to LinearSRGBColorSpace
* const color = new THREE.Color().setRGB( 0.5, 0.5, 0.5, SRGBColorSpace );
* ```
* If THREE.ColorManagement is disabled, no conversions occur. For details,
* see <i>Color management</i>. Iterating through a Color instance will yield
* its components (r, g, b) in the corresponding order. A Color can be initialised
* in any of the following ways:
* ```js
* //empty constructor - will default white
* const color1 = new THREE.Color();
*
* //Hexadecimal color (recommended)
* const color2 = new THREE.Color( 0xff0000 );
*
* //RGB string
* const color3 = new THREE.Color("rgb(255, 0, 0)");
* const color4 = new THREE.Color("rgb(100%, 0%, 0%)");
*
* //X11 color name - all 140 color names are supported.
* //Note the lack of CamelCase in the name
* const color5 = new THREE.Color( 'skyblue' );
* //HSL string
* const color6 = new THREE.Color("hsl(0, 100%, 50%)");
*
* //Separate RGB values between 0 and 1
* const color7 = new THREE.Color( 1, 0, 0 );
* ```
*/
var Color = class {
	/**
	* Constructs a new color.
	*
	* Note that standard method of specifying color in three.js is with a hexadecimal triplet,
	* and that method is used throughout the rest of the documentation.
	*
	* @param {(number|string|Color)} [r] - The red component of the color. If `g` and `b` are
	* not provided, it can be hexadecimal triplet, a CSS-style string or another `Color` instance.
	* @param {number} [g] - The green component.
	* @param {number} [b] - The blue component.
	*/
	constructor(r, g, b) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isColor = true;
		/**
		* The red component.
		*
		* @type {number}
		* @default 1
		*/
		this.r = 1;
		/**
		* The green component.
		*
		* @type {number}
		* @default 1
		*/
		this.g = 1;
		/**
		* The blue component.
		*
		* @type {number}
		* @default 1
		*/
		this.b = 1;
		return this.set(r, g, b);
	}
	/**
	* Sets the colors's components from the given values.
	*
	* @param {(number|string|Color)} [r] - The red component of the color. If `g` and `b` are
	* not provided, it can be hexadecimal triplet, a CSS-style string or another `Color` instance.
	* @param {number} [g] - The green component.
	* @param {number} [b] - The blue component.
	* @return {Color} A reference to this color.
	*/
	set(r, g, b) {
		if (g === void 0 && b === void 0) {
			const value = r;
			if (value && value.isColor) this.copy(value);
			else if (typeof value === "number") this.setHex(value);
			else if (typeof value === "string") this.setStyle(value);
		} else this.setRGB(r, g, b);
		return this;
	}
	/**
	* Sets the colors's components to the given scalar value.
	*
	* @param {number} scalar - The scalar value.
	* @return {Color} A reference to this color.
	*/
	setScalar(scalar) {
		this.r = scalar;
		this.g = scalar;
		this.b = scalar;
		return this;
	}
	/**
	* Sets this color from a hexadecimal value.
	*
	* @param {number} hex - The hexadecimal value.
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {Color} A reference to this color.
	*/
	setHex(hex, colorSpace = SRGBColorSpace) {
		hex = Math.floor(hex);
		this.r = (hex >> 16 & 255) / 255;
		this.g = (hex >> 8 & 255) / 255;
		this.b = (hex & 255) / 255;
		ColorManagement.colorSpaceToWorking(this, colorSpace);
		return this;
	}
	/**
	* Sets this color from RGB values.
	*
	* @param {number} r - Red channel value between `0.0` and `1.0`.
	* @param {number} g - Green channel value between `0.0` and `1.0`.
	* @param {number} b - Blue channel value between `0.0` and `1.0`.
	* @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
	* @return {Color} A reference to this color.
	*/
	setRGB(r, g, b, colorSpace = ColorManagement.workingColorSpace) {
		this.r = r;
		this.g = g;
		this.b = b;
		ColorManagement.colorSpaceToWorking(this, colorSpace);
		return this;
	}
	/**
	* Sets this color from RGB values.
	*
	* @param {number} h - Hue value between `0.0` and `1.0`.
	* @param {number} s - Saturation value between `0.0` and `1.0`.
	* @param {number} l - Lightness value between `0.0` and `1.0`.
	* @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
	* @return {Color} A reference to this color.
	*/
	setHSL(h, s, l, colorSpace = ColorManagement.workingColorSpace) {
		h = euclideanModulo(h, 1);
		s = clamp(s, 0, 1);
		l = clamp(l, 0, 1);
		if (s === 0) this.r = this.g = this.b = l;
		else {
			const p = l <= .5 ? l * (1 + s) : l + s - l * s;
			const q = 2 * l - p;
			this.r = hue2rgb(q, p, h + 1 / 3);
			this.g = hue2rgb(q, p, h);
			this.b = hue2rgb(q, p, h - 1 / 3);
		}
		ColorManagement.colorSpaceToWorking(this, colorSpace);
		return this;
	}
	/**
	* Sets this color from a CSS-style string. For example, `rgb(250, 0,0)`,
	* `rgb(100%, 0%, 0%)`, `hsl(0, 100%, 50%)`, `#ff0000`, `#f00`, or `red` ( or
	* any [X11 color name](https://en.wikipedia.org/wiki/X11_color_names#Color_name_chart) -
	* all 140 color names are supported).
	*
	* @param {string} style - Color as a CSS-style string.
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {Color} A reference to this color.
	*/
	setStyle(style, colorSpace = SRGBColorSpace) {
		function handleAlpha(string) {
			if (string === void 0) return;
			if (parseFloat(string) < 1) warn("Color: Alpha component of " + style + " will be ignored.");
		}
		let m;
		if (m = /^(\w+)\(([^\)]*)\)/.exec(style)) {
			let color;
			const name = m[1];
			const components = m[2];
			switch (name) {
				case "rgb":
				case "rgba":
					if (color = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components)) {
						handleAlpha(color[4]);
						return this.setRGB(Math.min(255, parseInt(color[1], 10)) / 255, Math.min(255, parseInt(color[2], 10)) / 255, Math.min(255, parseInt(color[3], 10)) / 255, colorSpace);
					}
					if (color = /^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components)) {
						handleAlpha(color[4]);
						return this.setRGB(Math.min(100, parseInt(color[1], 10)) / 100, Math.min(100, parseInt(color[2], 10)) / 100, Math.min(100, parseInt(color[3], 10)) / 100, colorSpace);
					}
					break;
				case "hsl":
				case "hsla":
					if (color = /^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components)) {
						handleAlpha(color[4]);
						return this.setHSL(parseFloat(color[1]) / 360, parseFloat(color[2]) / 100, parseFloat(color[3]) / 100, colorSpace);
					}
					break;
				default: warn("Color: Unknown color model " + style);
			}
		} else if (m = /^\#([A-Fa-f\d]+)$/.exec(style)) {
			const hex = m[1];
			const size = hex.length;
			if (size === 3) return this.setRGB(parseInt(hex.charAt(0), 16) / 15, parseInt(hex.charAt(1), 16) / 15, parseInt(hex.charAt(2), 16) / 15, colorSpace);
			else if (size === 6) return this.setHex(parseInt(hex, 16), colorSpace);
			else warn("Color: Invalid hex color " + style);
		} else if (style && style.length > 0) return this.setColorName(style, colorSpace);
		return this;
	}
	/**
	* Sets this color from a color name. Faster than {@link Color#setStyle} if
	* you don't need the other CSS-style formats.
	*
	* For convenience, the list of names is exposed in `Color.NAMES` as a hash.
	* ```js
	* Color.NAMES.aliceblue // returns 0xF0F8FF
	* ```
	*
	* @param {string} style - The color name.
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {Color} A reference to this color.
	*/
	setColorName(style, colorSpace = SRGBColorSpace) {
		const hex = _colorKeywords[style.toLowerCase()];
		if (hex !== void 0) this.setHex(hex, colorSpace);
		else warn("Color: Unknown color " + style);
		return this;
	}
	/**
	* Returns a new color with copied values from this instance.
	*
	* @return {Color} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this.r, this.g, this.b);
	}
	/**
	* Copies the values of the given color to this instance.
	*
	* @param {Color} color - The color to copy.
	* @return {Color} A reference to this color.
	*/
	copy(color) {
		this.r = color.r;
		this.g = color.g;
		this.b = color.b;
		return this;
	}
	/**
	* Copies the given color into this color, and then converts this color from
	* `SRGBColorSpace` to `LinearSRGBColorSpace`.
	*
	* @param {Color} color - The color to copy/convert.
	* @return {Color} A reference to this color.
	*/
	copySRGBToLinear(color) {
		this.r = SRGBToLinear(color.r);
		this.g = SRGBToLinear(color.g);
		this.b = SRGBToLinear(color.b);
		return this;
	}
	/**
	* Copies the given color into this color, and then converts this color from
	* `LinearSRGBColorSpace` to `SRGBColorSpace`.
	*
	* @param {Color} color - The color to copy/convert.
	* @return {Color} A reference to this color.
	*/
	copyLinearToSRGB(color) {
		this.r = LinearToSRGB(color.r);
		this.g = LinearToSRGB(color.g);
		this.b = LinearToSRGB(color.b);
		return this;
	}
	/**
	* Converts this color from `SRGBColorSpace` to `LinearSRGBColorSpace`.
	*
	* @return {Color} A reference to this color.
	*/
	convertSRGBToLinear() {
		this.copySRGBToLinear(this);
		return this;
	}
	/**
	* Converts this color from `LinearSRGBColorSpace` to `SRGBColorSpace`.
	*
	* @return {Color} A reference to this color.
	*/
	convertLinearToSRGB() {
		this.copyLinearToSRGB(this);
		return this;
	}
	/**
	* Returns the hexadecimal value of this color.
	*
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {number} The hexadecimal value.
	*/
	getHex(colorSpace = SRGBColorSpace) {
		ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
		return Math.round(clamp(_color.r * 255, 0, 255)) * 65536 + Math.round(clamp(_color.g * 255, 0, 255)) * 256 + Math.round(clamp(_color.b * 255, 0, 255));
	}
	/**
	* Returns the hexadecimal value of this color as a string (for example, 'FFFFFF').
	*
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {string} The hexadecimal value as a string.
	*/
	getHexString(colorSpace = SRGBColorSpace) {
		return ("000000" + this.getHex(colorSpace).toString(16)).slice(-6);
	}
	/**
	* Converts the colors RGB values into the HSL format and stores them into the
	* given target object.
	*
	* @param {{h:number,s:number,l:number}} target - The target object that is used to store the method's result.
	* @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
	* @return {{h:number,s:number,l:number}} The HSL representation of this color.
	*/
	getHSL(target, colorSpace = ColorManagement.workingColorSpace) {
		ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
		const r = _color.r, g = _color.g, b = _color.b;
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		let hue, saturation;
		const lightness = (min + max) / 2;
		if (min === max) {
			hue = 0;
			saturation = 0;
		} else {
			const delta = max - min;
			saturation = lightness <= .5 ? delta / (max + min) : delta / (2 - max - min);
			switch (max) {
				case r:
					hue = (g - b) / delta + (g < b ? 6 : 0);
					break;
				case g:
					hue = (b - r) / delta + 2;
					break;
				case b: hue = (r - g) / delta + 4;
			}
			hue /= 6;
		}
		target.h = hue;
		target.s = saturation;
		target.l = lightness;
		return target;
	}
	/**
	* Returns the RGB values of this color and stores them into the given target object.
	*
	* @param {Color} target - The target color that is used to store the method's result.
	* @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
	* @return {Color} The RGB representation of this color.
	*/
	getRGB(target, colorSpace = ColorManagement.workingColorSpace) {
		ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
		target.r = _color.r;
		target.g = _color.g;
		target.b = _color.b;
		return target;
	}
	/**
	* Returns the value of this color as a CSS style string. Example: `rgb(255,0,0)`.
	*
	* @param {string} [colorSpace=SRGBColorSpace] - The color space.
	* @return {string} The CSS representation of this color.
	*/
	getStyle(colorSpace = SRGBColorSpace) {
		ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
		const r = _color.r, g = _color.g, b = _color.b;
		if (colorSpace !== "srgb") return `color(${colorSpace} ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)})`;
		return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
	}
	/**
	* Adds the given HSL values to this color's values.
	* Internally, this converts the color's RGB values to HSL, adds HSL
	* and then converts the color back to RGB.
	*
	* @param {number} h - Hue value between `0.0` and `1.0`.
	* @param {number} s - Saturation value between `0.0` and `1.0`.
	* @param {number} l - Lightness value between `0.0` and `1.0`.
	* @return {Color} A reference to this color.
	*/
	offsetHSL(h, s, l) {
		this.getHSL(_hslA);
		return this.setHSL(_hslA.h + h, _hslA.s + s, _hslA.l + l);
	}
	/**
	* Adds the RGB values of the given color to the RGB values of this color.
	*
	* @param {Color} color - The color to add.
	* @return {Color} A reference to this color.
	*/
	add(color) {
		this.r += color.r;
		this.g += color.g;
		this.b += color.b;
		return this;
	}
	/**
	* Adds the RGB values of the given colors and stores the result in this instance.
	*
	* @param {Color} color1 - The first color.
	* @param {Color} color2 - The second color.
	* @return {Color} A reference to this color.
	*/
	addColors(color1, color2) {
		this.r = color1.r + color2.r;
		this.g = color1.g + color2.g;
		this.b = color1.b + color2.b;
		return this;
	}
	/**
	* Adds the given scalar value to the RGB values of this color.
	*
	* @param {number} s - The scalar to add.
	* @return {Color} A reference to this color.
	*/
	addScalar(s) {
		this.r += s;
		this.g += s;
		this.b += s;
		return this;
	}
	/**
	* Subtracts the RGB values of the given color from the RGB values of this color.
	*
	* @param {Color} color - The color to subtract.
	* @return {Color} A reference to this color.
	*/
	sub(color) {
		this.r = Math.max(0, this.r - color.r);
		this.g = Math.max(0, this.g - color.g);
		this.b = Math.max(0, this.b - color.b);
		return this;
	}
	/**
	* Multiplies the RGB values of the given color with the RGB values of this color.
	*
	* @param {Color} color - The color to multiply.
	* @return {Color} A reference to this color.
	*/
	multiply(color) {
		this.r *= color.r;
		this.g *= color.g;
		this.b *= color.b;
		return this;
	}
	/**
	* Multiplies the given scalar value with the RGB values of this color.
	*
	* @param {number} s - The scalar to multiply.
	* @return {Color} A reference to this color.
	*/
	multiplyScalar(s) {
		this.r *= s;
		this.g *= s;
		this.b *= s;
		return this;
	}
	/**
	* Linearly interpolates this color's RGB values toward the RGB values of the
	* given color. The alpha argument can be thought of as the ratio between
	* the two colors, where `0.0` is this color and `1.0` is the first argument.
	*
	* @param {Color} color - The color to converge on.
	* @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
	* @return {Color} A reference to this color.
	*/
	lerp(color, alpha) {
		this.r += (color.r - this.r) * alpha;
		this.g += (color.g - this.g) * alpha;
		this.b += (color.b - this.b) * alpha;
		return this;
	}
	/**
	* Linearly interpolates between the given colors and stores the result in this instance.
	* The alpha argument can be thought of as the ratio between the two colors, where `0.0`
	* is the first and `1.0` is the second color.
	*
	* @param {Color} color1 - The first color.
	* @param {Color} color2 - The second color.
	* @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
	* @return {Color} A reference to this color.
	*/
	lerpColors(color1, color2, alpha) {
		this.r = color1.r + (color2.r - color1.r) * alpha;
		this.g = color1.g + (color2.g - color1.g) * alpha;
		this.b = color1.b + (color2.b - color1.b) * alpha;
		return this;
	}
	/**
	* Linearly interpolates this color's HSL values toward the HSL values of the
	* given color. It differs from {@link Color#lerp} by not interpolating straight
	* from one color to the other, but instead going through all the hues in between
	* those two colors. The alpha argument can be thought of as the ratio between
	* the two colors, where 0.0 is this color and 1.0 is the first argument.
	*
	* @param {Color} color - The color to converge on.
	* @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
	* @return {Color} A reference to this color.
	*/
	lerpHSL(color, alpha) {
		this.getHSL(_hslA);
		color.getHSL(_hslB);
		const h = lerp(_hslA.h, _hslB.h, alpha);
		const s = lerp(_hslA.s, _hslB.s, alpha);
		const l = lerp(_hslA.l, _hslB.l, alpha);
		this.setHSL(h, s, l);
		return this;
	}
	/**
	* Sets the color's RGB components from the given 3D vector.
	*
	* @param {Vector3} v - The vector to set.
	* @return {Color} A reference to this color.
	*/
	setFromVector3(v) {
		this.r = v.x;
		this.g = v.y;
		this.b = v.z;
		return this;
	}
	/**
	* Transforms this color with the given 3x3 matrix.
	*
	* @param {Matrix3} m - The matrix.
	* @return {Color} A reference to this color.
	*/
	applyMatrix3(m) {
		const r = this.r, g = this.g, b = this.b;
		const e = m.elements;
		this.r = e[0] * r + e[3] * g + e[6] * b;
		this.g = e[1] * r + e[4] * g + e[7] * b;
		this.b = e[2] * r + e[5] * g + e[8] * b;
		return this;
	}
	/**
	* Returns `true` if this color is equal with the given one.
	*
	* @param {Color} c - The color to test for equality.
	* @return {boolean} Whether this bounding color is equal with the given one.
	*/
	equals(c) {
		return c.r === this.r && c.g === this.g && c.b === this.b;
	}
	/**
	* Sets this color's RGB components from the given array.
	*
	* @param {Array<number>} array - An array holding the RGB values.
	* @param {number} [offset=0] - The offset into the array.
	* @return {Color} A reference to this color.
	*/
	fromArray(array, offset = 0) {
		this.r = array[offset];
		this.g = array[offset + 1];
		this.b = array[offset + 2];
		return this;
	}
	/**
	* Writes the RGB components of this color to the given array. If no array is provided,
	* the method returns a new instance.
	*
	* @param {Array<number>} [array=[]] - The target array holding the color components.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Array<number>} The color components.
	*/
	toArray(array = [], offset = 0) {
		array[offset] = this.r;
		array[offset + 1] = this.g;
		array[offset + 2] = this.b;
		return array;
	}
	/**
	* Sets the components of this color from the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - The buffer attribute holding color data.
	* @param {number} index - The index into the attribute.
	* @return {Color} A reference to this color.
	*/
	fromBufferAttribute(attribute, index) {
		this.r = attribute.getX(index);
		this.g = attribute.getY(index);
		this.b = attribute.getZ(index);
		return this;
	}
	/**
	* This methods defines the serialization result of this class. Returns the color
	* as a hexadecimal value.
	*
	* @return {number} The hexadecimal value.
	*/
	toJSON() {
		return this.getHex();
	}
	*[Symbol.iterator]() {
		yield this.r;
		yield this.g;
		yield this.b;
	}
};
const _color = /*@__PURE__*/ new Color();
/**
* A dictionary with X11 color names.
*
* Note that multiple words such as Dark Orange become the string 'darkorange'.
*
* @static
* @type {Object}
*/
Color.NAMES = _colorKeywords;
/**
* Scenes allow you to set up what is to be rendered and where by three.js.
* This is where you place 3D objects like meshes, lines or lights.
*
* @augments Object3D
*/
var Scene = class extends Object3D {
	/**
	* Constructs a new scene.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isScene = true;
		this.type = "Scene";
		/**
		* Defines the background of the scene. Valid inputs are:
		*
		* - A color for defining a uniform colored background.
		* - A texture for defining a (flat) textured background.
		* - Cube textures or equirectangular textures for defining a skybox.
		*
		* @type {?(Color|Texture)}
		* @default null
		*/
		this.background = null;
		/**
		* Sets the environment map for all physical materials in the scene. However,
		* it's not possible to overwrite an existing texture assigned to the `envMap`
		* material property.
		*
		* @type {?Texture}
		* @default null
		*/
		this.environment = null;
		/**
		* A fog instance defining the type of fog that affects everything
		* rendered in the scene.
		*
		* @type {?(Fog|FogExp2)}
		* @default null
		*/
		this.fog = null;
		/**
		* Sets the blurriness of the background. Only influences environment maps
		* assigned to {@link Scene#background}. Valid input is a float between `0`
		* and `1`.
		*
		* @type {number}
		* @default 0
		*/
		this.backgroundBlurriness = 0;
		/**
		* Attenuates the color of the background. Only applies to background textures.
		*
		* @type {number}
		* @default 1
		*/
		this.backgroundIntensity = 1;
		/**
		* The rotation of the background in radians. Only influences environment maps
		* assigned to {@link Scene#background}.
		*
		* @type {Euler}
		* @default (0,0,0)
		*/
		this.backgroundRotation = new Euler();
		/**
		* Attenuates the color of the environment. Only influences environment maps
		* assigned to {@link Scene#environment}.
		*
		* @type {number}
		* @default 1
		*/
		this.environmentIntensity = 1;
		/**
		* The rotation of the environment map in radians. Only influences physical materials
		* in the scene when {@link Scene#environment} is used.
		*
		* @type {Euler}
		* @default (0,0,0)
		*/
		this.environmentRotation = new Euler();
		/**
		* Forces everything in the scene to be rendered with the defined material. It is possible
		* to exclude materials from override by setting {@link Material#allowOverride} to `false`.
		*
		* @type {?Material}
		* @default null
		*/
		this.overrideMaterial = null;
		if (typeof __THREE_DEVTOOLS__ !== "undefined") __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		if (source.background !== null) this.background = source.background.clone();
		if (source.environment !== null) this.environment = source.environment.clone();
		if (source.fog !== null) this.fog = source.fog.clone();
		this.backgroundBlurriness = source.backgroundBlurriness;
		this.backgroundIntensity = source.backgroundIntensity;
		this.backgroundRotation.copy(source.backgroundRotation);
		this.environmentIntensity = source.environmentIntensity;
		this.environmentRotation.copy(source.environmentRotation);
		if (source.overrideMaterial !== null) this.overrideMaterial = source.overrideMaterial.clone();
		this.matrixAutoUpdate = source.matrixAutoUpdate;
		return this;
	}
	toJSON(meta) {
		const data = super.toJSON(meta);
		if (this.fog !== null) data.object.fog = this.fog.toJSON();
		data.object.backgroundBlurriness = this.backgroundBlurriness;
		data.object.backgroundIntensity = this.backgroundIntensity;
		data.object.backgroundRotation = this.backgroundRotation.toArray();
		data.object.environmentIntensity = this.environmentIntensity;
		data.object.environmentRotation = this.environmentRotation.toArray();
		return data;
	}
};
const _v0$2 = /*@__PURE__*/ new Vector3();
const _v1$5 = /*@__PURE__*/ new Vector3();
const _v2$4 = /*@__PURE__*/ new Vector3();
const _v3$2 = /*@__PURE__*/ new Vector3();
const _vab = /*@__PURE__*/ new Vector3();
const _vac = /*@__PURE__*/ new Vector3();
const _vbc = /*@__PURE__*/ new Vector3();
const _vap = /*@__PURE__*/ new Vector3();
const _vbp = /*@__PURE__*/ new Vector3();
const _vcp = /*@__PURE__*/ new Vector3();
const _v40 = /*@__PURE__*/ new Vector4();
const _v41 = /*@__PURE__*/ new Vector4();
const _v42 = /*@__PURE__*/ new Vector4();
/**
* A geometric triangle as defined by three vectors representing its three corners.
*/
var Triangle = class Triangle {
	/**
	* Constructs a new triangle.
	*
	* @param {Vector3} [a=(0,0,0)] - The first corner of the triangle.
	* @param {Vector3} [b=(0,0,0)] - The second corner of the triangle.
	* @param {Vector3} [c=(0,0,0)] - The third corner of the triangle.
	*/
	constructor(a = new Vector3(), b = new Vector3(), c = new Vector3()) {
		/**
		* The first corner of the triangle.
		*
		* @type {Vector3}
		*/
		this.a = a;
		/**
		* The second corner of the triangle.
		*
		* @type {Vector3}
		*/
		this.b = b;
		/**
		* The third corner of the triangle.
		*
		* @type {Vector3}
		*/
		this.c = c;
	}
	/**
	* Computes the normal vector of a triangle.
	*
	* @param {Vector3} a - The first corner of the triangle.
	* @param {Vector3} b - The second corner of the triangle.
	* @param {Vector3} c - The third corner of the triangle.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The triangle's normal.
	*/
	static getNormal(a, b, c, target) {
		target.subVectors(c, b);
		_v0$2.subVectors(a, b);
		target.cross(_v0$2);
		const targetLengthSq = target.lengthSq();
		if (targetLengthSq > 0) return target.multiplyScalar(1 / Math.sqrt(targetLengthSq));
		return target.set(0, 0, 0);
	}
	/**
	* Computes a barycentric coordinates from the given vector.
	* Returns `null` if the triangle is degenerate.
	*
	* @param {Vector3} point - A point in 3D space.
	* @param {Vector3} a - The first corner of the triangle.
	* @param {Vector3} b - The second corner of the triangle.
	* @param {Vector3} c - The third corner of the triangle.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The barycentric coordinates for the given point
	*/
	static getBarycoord(point, a, b, c, target) {
		_v0$2.subVectors(c, a);
		_v1$5.subVectors(b, a);
		_v2$4.subVectors(point, a);
		const dot00 = _v0$2.dot(_v0$2);
		const dot01 = _v0$2.dot(_v1$5);
		const dot02 = _v0$2.dot(_v2$4);
		const dot11 = _v1$5.dot(_v1$5);
		const dot12 = _v1$5.dot(_v2$4);
		const denom = dot00 * dot11 - dot01 * dot01;
		if (denom === 0) {
			target.set(0, 0, 0);
			return null;
		}
		const invDenom = 1 / denom;
		const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
		const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
		return target.set(1 - u - v, v, u);
	}
	/**
	* Returns `true` if the given point, when projected onto the plane of the
	* triangle, lies within the triangle.
	*
	* @param {Vector3} point - The point in 3D space to test.
	* @param {Vector3} a - The first corner of the triangle.
	* @param {Vector3} b - The second corner of the triangle.
	* @param {Vector3} c - The third corner of the triangle.
	* @return {boolean} Whether the given point, when projected onto the plane of the
	* triangle, lies within the triangle or not.
	*/
	static containsPoint(point, a, b, c) {
		if (this.getBarycoord(point, a, b, c, _v3$2) === null) return false;
		return _v3$2.x >= 0 && _v3$2.y >= 0 && _v3$2.x + _v3$2.y <= 1;
	}
	/**
	* Computes the value barycentrically interpolated for the given point on the
	* triangle. Returns `null` if the triangle is degenerate.
	*
	* @param {Vector3} point - Position of interpolated point.
	* @param {Vector3} p1 - The first corner of the triangle.
	* @param {Vector3} p2 - The second corner of the triangle.
	* @param {Vector3} p3 - The third corner of the triangle.
	* @param {Vector3} v1 - Value to interpolate of first vertex.
	* @param {Vector3} v2 - Value to interpolate of second vertex.
	* @param {Vector3} v3 - Value to interpolate of third vertex.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The interpolated value.
	*/
	static getInterpolation(point, p1, p2, p3, v1, v2, v3, target) {
		if (this.getBarycoord(point, p1, p2, p3, _v3$2) === null) {
			target.x = 0;
			target.y = 0;
			if ("z" in target) target.z = 0;
			if ("w" in target) target.w = 0;
			return null;
		}
		target.setScalar(0);
		target.addScaledVector(v1, _v3$2.x);
		target.addScaledVector(v2, _v3$2.y);
		target.addScaledVector(v3, _v3$2.z);
		return target;
	}
	/**
	* Computes the value barycentrically interpolated for the given attribute and indices.
	*
	* @param {BufferAttribute} attr - The attribute to interpolate.
	* @param {number} i1 - Index of first vertex.
	* @param {number} i2 - Index of second vertex.
	* @param {number} i3 - Index of third vertex.
	* @param {Vector3} barycoord - The barycoordinate value to use to interpolate.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The interpolated attribute value.
	*/
	static getInterpolatedAttribute(attr, i1, i2, i3, barycoord, target) {
		_v40.setScalar(0);
		_v41.setScalar(0);
		_v42.setScalar(0);
		_v40.fromBufferAttribute(attr, i1);
		_v41.fromBufferAttribute(attr, i2);
		_v42.fromBufferAttribute(attr, i3);
		target.setScalar(0);
		target.addScaledVector(_v40, barycoord.x);
		target.addScaledVector(_v41, barycoord.y);
		target.addScaledVector(_v42, barycoord.z);
		return target;
	}
	/**
	* Returns `true` if the triangle is oriented towards the given direction.
	*
	* @param {Vector3} a - The first corner of the triangle.
	* @param {Vector3} b - The second corner of the triangle.
	* @param {Vector3} c - The third corner of the triangle.
	* @param {Vector3} direction - The (normalized) direction vector.
	* @return {boolean} Whether the triangle is oriented towards the given direction or not.
	*/
	static isFrontFacing(a, b, c, direction) {
		_v0$2.subVectors(c, b);
		_v1$5.subVectors(a, b);
		return _v0$2.cross(_v1$5).dot(direction) < 0;
	}
	/**
	* Sets the triangle's vertices by copying the given values.
	*
	* @param {Vector3} a - The first corner of the triangle.
	* @param {Vector3} b - The second corner of the triangle.
	* @param {Vector3} c - The third corner of the triangle.
	* @return {Triangle} A reference to this triangle.
	*/
	set(a, b, c) {
		this.a.copy(a);
		this.b.copy(b);
		this.c.copy(c);
		return this;
	}
	/**
	* Sets the triangle's vertices by copying the given array values.
	*
	* @param {Array<Vector3>} points - An array with 3D points.
	* @param {number} i0 - The array index representing the first corner of the triangle.
	* @param {number} i1 - The array index representing the second corner of the triangle.
	* @param {number} i2 - The array index representing the third corner of the triangle.
	* @return {Triangle} A reference to this triangle.
	*/
	setFromPointsAndIndices(points, i0, i1, i2) {
		this.a.copy(points[i0]);
		this.b.copy(points[i1]);
		this.c.copy(points[i2]);
		return this;
	}
	/**
	* Sets the triangle's vertices by copying the given attribute values.
	*
	* @param {BufferAttribute} attribute - A buffer attribute with 3D points data.
	* @param {number} i0 - The attribute index representing the first corner of the triangle.
	* @param {number} i1 - The attribute index representing the second corner of the triangle.
	* @param {number} i2 - The attribute index representing the third corner of the triangle.
	* @return {Triangle} A reference to this triangle.
	*/
	setFromAttributeAndIndices(attribute, i0, i1, i2) {
		this.a.fromBufferAttribute(attribute, i0);
		this.b.fromBufferAttribute(attribute, i1);
		this.c.fromBufferAttribute(attribute, i2);
		return this;
	}
	/**
	* Returns a new triangle with copied values from this instance.
	*
	* @return {Triangle} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Copies the values of the given triangle to this instance.
	*
	* @param {Triangle} triangle - The triangle to copy.
	* @return {Triangle} A reference to this triangle.
	*/
	copy(triangle) {
		this.a.copy(triangle.a);
		this.b.copy(triangle.b);
		this.c.copy(triangle.c);
		return this;
	}
	/**
	* Computes the area of the triangle.
	*
	* @return {number} The triangle's area.
	*/
	getArea() {
		_v0$2.subVectors(this.c, this.b);
		_v1$5.subVectors(this.a, this.b);
		return _v0$2.cross(_v1$5).length() * .5;
	}
	/**
	* Computes the midpoint of the triangle.
	*
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The triangle's midpoint.
	*/
	getMidpoint(target) {
		return target.addVectors(this.a, this.b).add(this.c).multiplyScalar(1 / 3);
	}
	/**
	* Computes the normal of the triangle.
	*
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The triangle's normal.
	*/
	getNormal(target) {
		return Triangle.getNormal(this.a, this.b, this.c, target);
	}
	/**
	* Computes a plane the triangle lies within.
	*
	* @param {Plane} target - The target vector that is used to store the method's result.
	* @return {Plane} The plane the triangle lies within.
	*/
	getPlane(target) {
		return target.setFromCoplanarPoints(this.a, this.b, this.c);
	}
	/**
	* Computes a barycentric coordinates from the given vector.
	* Returns `null` if the triangle is degenerate.
	*
	* @param {Vector3} point - A point in 3D space.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The barycentric coordinates for the given point
	*/
	getBarycoord(point, target) {
		return Triangle.getBarycoord(point, this.a, this.b, this.c, target);
	}
	/**
	* Computes the value barycentrically interpolated for the given point on the
	* triangle. Returns `null` if the triangle is degenerate.
	*
	* @param {Vector3} point - Position of interpolated point.
	* @param {Vector3} v1 - Value to interpolate of first vertex.
	* @param {Vector3} v2 - Value to interpolate of second vertex.
	* @param {Vector3} v3 - Value to interpolate of third vertex.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The interpolated value.
	*/
	getInterpolation(point, v1, v2, v3, target) {
		return Triangle.getInterpolation(point, this.a, this.b, this.c, v1, v2, v3, target);
	}
	/**
	* Returns `true` if the given point, when projected onto the plane of the
	* triangle, lies within the triangle.
	*
	* @param {Vector3} point - The point in 3D space to test.
	* @return {boolean} Whether the given point, when projected onto the plane of the
	* triangle, lies within the triangle or not.
	*/
	containsPoint(point) {
		return Triangle.containsPoint(point, this.a, this.b, this.c);
	}
	/**
	* Returns `true` if the triangle is oriented towards the given direction.
	*
	* @param {Vector3} direction - The (normalized) direction vector.
	* @return {boolean} Whether the triangle is oriented towards the given direction or not.
	*/
	isFrontFacing(direction) {
		return Triangle.isFrontFacing(this.a, this.b, this.c, direction);
	}
	/**
	* Returns `true` if this triangle intersects with the given box.
	*
	* @param {Box3} box - The box to intersect.
	* @return {boolean} Whether this triangle intersects with the given box or not.
	*/
	intersectsBox(box) {
		return box.intersectsTriangle(this);
	}
	/**
	* Returns the closest point on the triangle to the given point.
	*
	* @param {Vector3} p - The point to compute the closest point for.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The closest point on the triangle.
	*/
	closestPointToPoint(p, target) {
		const a = this.a, b = this.b, c = this.c;
		let v, w;
		_vab.subVectors(b, a);
		_vac.subVectors(c, a);
		_vap.subVectors(p, a);
		const d1 = _vab.dot(_vap);
		const d2 = _vac.dot(_vap);
		if (d1 <= 0 && d2 <= 0) return target.copy(a);
		_vbp.subVectors(p, b);
		const d3 = _vab.dot(_vbp);
		const d4 = _vac.dot(_vbp);
		if (d3 >= 0 && d4 <= d3) return target.copy(b);
		const vc = d1 * d4 - d3 * d2;
		if (vc <= 0 && d1 >= 0 && d3 <= 0) {
			v = d1 / (d1 - d3);
			return target.copy(a).addScaledVector(_vab, v);
		}
		_vcp.subVectors(p, c);
		const d5 = _vab.dot(_vcp);
		const d6 = _vac.dot(_vcp);
		if (d6 >= 0 && d5 <= d6) return target.copy(c);
		const vb = d5 * d2 - d1 * d6;
		if (vb <= 0 && d2 >= 0 && d6 <= 0) {
			w = d2 / (d2 - d6);
			return target.copy(a).addScaledVector(_vac, w);
		}
		const va = d3 * d6 - d5 * d4;
		if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
			_vbc.subVectors(c, b);
			w = (d4 - d3) / (d4 - d3 + (d5 - d6));
			return target.copy(b).addScaledVector(_vbc, w);
		}
		const denom = 1 / (va + vb + vc);
		v = vb * denom;
		w = vc * denom;
		return target.copy(a).addScaledVector(_vab, v).addScaledVector(_vac, w);
	}
	/**
	* Returns `true` if this triangle is equal with the given one.
	*
	* @param {Triangle} triangle - The triangle to test for equality.
	* @return {boolean} Whether this triangle is equal with the given one.
	*/
	equals(triangle) {
		return triangle.a.equals(this.a) && triangle.b.equals(this.b) && triangle.c.equals(this.c);
	}
};
/**
* Represents an axis-aligned bounding box (AABB) in 3D space.
*/
var Box3 = class {
	/**
	* Constructs a new bounding box.
	*
	* @param {Vector3} [min=(Infinity,Infinity,Infinity)] - A vector representing the lower boundary of the box.
	* @param {Vector3} [max=(-Infinity,-Infinity,-Infinity)] - A vector representing the upper boundary of the box.
	*/
	constructor(min = new Vector3(1e400, 1e400, 1e400), max = new Vector3(-1e400, -1e400, -1e400)) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isBox3 = true;
		/**
		* The lower boundary of the box.
		*
		* @type {Vector3}
		*/
		this.min = min;
		/**
		* The upper boundary of the box.
		*
		* @type {Vector3}
		*/
		this.max = max;
	}
	/**
	* Sets the lower and upper boundaries of this box.
	* Please note that this method only copies the values from the given objects.
	*
	* @param {Vector3} min - The lower boundary of the box.
	* @param {Vector3} max - The upper boundary of the box.
	* @return {Box3} A reference to this bounding box.
	*/
	set(min, max) {
		this.min.copy(min);
		this.max.copy(max);
		return this;
	}
	/**
	* Sets the upper and lower bounds of this box so it encloses the position data
	* in the given array.
	*
	* @param {Array<number>} array - An array holding 3D position data.
	* @return {Box3} A reference to this bounding box.
	*/
	setFromArray(array) {
		this.makeEmpty();
		for (let i = 0, il = array.length; i < il; i += 3) this.expandByPoint(_vector$b.fromArray(array, i));
		return this;
	}
	/**
	* Sets the upper and lower bounds of this box so it encloses the position data
	* in the given buffer attribute.
	*
	* @param {BufferAttribute} attribute - A buffer attribute holding 3D position data.
	* @return {Box3} A reference to this bounding box.
	*/
	setFromBufferAttribute(attribute) {
		this.makeEmpty();
		for (let i = 0, il = attribute.count; i < il; i++) this.expandByPoint(_vector$b.fromBufferAttribute(attribute, i));
		return this;
	}
	/**
	* Sets the upper and lower bounds of this box so it encloses the position data
	* in the given array.
	*
	* @param {Array<Vector3>} points - An array holding 3D position data as instances of {@link Vector3}.
	* @return {Box3} A reference to this bounding box.
	*/
	setFromPoints(points) {
		this.makeEmpty();
		for (let i = 0, il = points.length; i < il; i++) this.expandByPoint(points[i]);
		return this;
	}
	/**
	* Centers this box on the given center vector and sets this box's width, height and
	* depth to the given size values.
	*
	* @param {Vector3} center - The center of the box.
	* @param {Vector3} size - The x, y and z dimensions of the box.
	* @return {Box3} A reference to this bounding box.
	*/
	setFromCenterAndSize(center, size) {
		const halfSize = _vector$b.copy(size).multiplyScalar(.5);
		this.min.copy(center).sub(halfSize);
		this.max.copy(center).add(halfSize);
		return this;
	}
	/**
	* Computes the world-axis-aligned bounding box for the given 3D object
	* (including its children), accounting for the object's, and children's,
	* world transforms. The function may result in a larger box than strictly necessary.
	*
	* Note: To compute the correct bounding box, make sure the given 3D object
	* has an up-to-date world matrix that reflects the current transformation of its
	* ancestor nodes. Call `object.updateWorldMatrix( true, false )` beforehand if
	* you're unsure.
	*
	* @param {Object3D} object - The 3D object to compute the bounding box for.
	* @param {boolean} [precise=false] - If set to `true`, the method computes the smallest
	* world-axis-aligned bounding box at the expense of more computation.
	* @return {Box3} A reference to this bounding box.
	*/
	setFromObject(object, precise = false) {
		this.makeEmpty();
		return this.expandByObject(object, precise);
	}
	/**
	* Returns a new box with copied values from this instance.
	*
	* @return {Box3} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Copies the values of the given box to this instance.
	*
	* @param {Box3} box - The box to copy.
	* @return {Box3} A reference to this bounding box.
	*/
	copy(box) {
		this.min.copy(box.min);
		this.max.copy(box.max);
		return this;
	}
	/**
	* Makes this box empty which means in encloses a zero space in 3D.
	*
	* @return {Box3} A reference to this bounding box.
	*/
	makeEmpty() {
		this.min.x = this.min.y = this.min.z = 1e400;
		this.max.x = this.max.y = this.max.z = -1e400;
		return this;
	}
	/**
	* Returns true if this box includes zero points within its bounds.
	* Note that a box with equal lower and upper bounds still includes one
	* point, the one both bounds share.
	*
	* @return {boolean} Whether this box is empty or not.
	*/
	isEmpty() {
		return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
	}
	/**
	* Returns the center point of this box.
	*
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The center point.
	*/
	getCenter(target) {
		return this.isEmpty() ? target.set(0, 0, 0) : target.addVectors(this.min, this.max).multiplyScalar(.5);
	}
	/**
	* Returns the dimensions of this box.
	*
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The size.
	*/
	getSize(target) {
		return this.isEmpty() ? target.set(0, 0, 0) : target.subVectors(this.max, this.min);
	}
	/**
	* Expands the boundaries of this box to include the given point.
	*
	* @param {Vector3} point - The point that should be included by the bounding box.
	* @return {Box3} A reference to this bounding box.
	*/
	expandByPoint(point) {
		this.min.min(point);
		this.max.max(point);
		return this;
	}
	/**
	* Expands this box equilaterally by the given vector. The width of this
	* box will be expanded by the x component of the vector in both
	* directions. The height of this box will be expanded by the y component of
	* the vector in both directions. The depth of this box will be
	* expanded by the z component of the vector in both directions.
	*
	* @param {Vector3} vector - The vector that should expand the bounding box.
	* @return {Box3} A reference to this bounding box.
	*/
	expandByVector(vector) {
		this.min.sub(vector);
		this.max.add(vector);
		return this;
	}
	/**
	* Expands each dimension of the box by the given scalar. If negative, the
	* dimensions of the box will be contracted.
	*
	* @param {number} scalar - The scalar value that should expand the bounding box.
	* @return {Box3} A reference to this bounding box.
	*/
	expandByScalar(scalar) {
		this.min.addScalar(-scalar);
		this.max.addScalar(scalar);
		return this;
	}
	/**
	* Expands the boundaries of this box to include the given 3D object and
	* its children, accounting for the object's, and children's, world
	* transforms. The function may result in a larger box than strictly
	* necessary (unless the precise parameter is set to true).
	*
	* @param {Object3D} object - The 3D object that should expand the bounding box.
	* @param {boolean} precise - If set to `true`, the method expands the bounding box
	* as little as necessary at the expense of more computation.
	* @return {Box3} A reference to this bounding box.
	*/
	expandByObject(object, precise = false) {
		object.updateWorldMatrix(false, false);
		const geometry = object.geometry;
		if (geometry !== void 0) {
			const positionAttribute = geometry.getAttribute("position");
			if (precise === true && positionAttribute !== void 0 && object.isInstancedMesh !== true) for (let i = 0, l = positionAttribute.count; i < l; i++) {
				if (object.isMesh === true) object.getVertexPosition(i, _vector$b);
				else _vector$b.fromBufferAttribute(positionAttribute, i);
				_vector$b.applyMatrix4(object.matrixWorld);
				this.expandByPoint(_vector$b);
			}
			else {
				if (object.boundingBox !== void 0) {
					if (object.boundingBox === null) object.computeBoundingBox();
					_box$4.copy(object.boundingBox);
				} else {
					if (geometry.boundingBox === null) geometry.computeBoundingBox();
					_box$4.copy(geometry.boundingBox);
				}
				_box$4.applyMatrix4(object.matrixWorld);
				this.union(_box$4);
			}
		}
		const children = object.children;
		for (let i = 0, l = children.length; i < l; i++) this.expandByObject(children[i], precise);
		return this;
	}
	/**
	* Returns `true` if the given point lies within or on the boundaries of this box.
	*
	* @param {Vector3} point - The point to test.
	* @return {boolean} Whether the bounding box contains the given point or not.
	*/
	containsPoint(point) {
		return point.x >= this.min.x && point.x <= this.max.x && point.y >= this.min.y && point.y <= this.max.y && point.z >= this.min.z && point.z <= this.max.z;
	}
	/**
	* Returns `true` if this bounding box includes the entirety of the given bounding box.
	* If this box and the given one are identical, this function also returns `true`.
	*
	* @param {Box3} box - The bounding box to test.
	* @return {boolean} Whether the bounding box contains the given bounding box or not.
	*/
	containsBox(box) {
		return this.min.x <= box.min.x && box.max.x <= this.max.x && this.min.y <= box.min.y && box.max.y <= this.max.y && this.min.z <= box.min.z && box.max.z <= this.max.z;
	}
	/**
	* Returns a point as a proportion of this box's width, height and depth.
	*
	* @param {Vector3} point - A point in 3D space.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} A point as a proportion of this box's width, height and depth.
	*/
	getParameter(point, target) {
		return target.set((point.x - this.min.x) / (this.max.x - this.min.x), (point.y - this.min.y) / (this.max.y - this.min.y), (point.z - this.min.z) / (this.max.z - this.min.z));
	}
	/**
	* Returns `true` if the given bounding box intersects with this bounding box.
	*
	* @param {Box3} box - The bounding box to test.
	* @return {boolean} Whether the given bounding box intersects with this bounding box.
	*/
	intersectsBox(box) {
		return box.max.x >= this.min.x && box.min.x <= this.max.x && box.max.y >= this.min.y && box.min.y <= this.max.y && box.max.z >= this.min.z && box.min.z <= this.max.z;
	}
	/**
	* Returns `true` if the given bounding sphere intersects with this bounding box.
	*
	* @param {Sphere} sphere - The bounding sphere to test.
	* @return {boolean} Whether the given bounding sphere intersects with this bounding box.
	*/
	intersectsSphere(sphere) {
		this.clampPoint(sphere.center, _vector$b);
		return _vector$b.distanceToSquared(sphere.center) <= sphere.radius * sphere.radius;
	}
	/**
	* Returns `true` if the given plane intersects with this bounding box.
	*
	* @param {Plane} plane - The plane to test.
	* @return {boolean} Whether the given plane intersects with this bounding box.
	*/
	intersectsPlane(plane) {
		let min, max;
		if (plane.normal.x > 0) {
			min = plane.normal.x * this.min.x;
			max = plane.normal.x * this.max.x;
		} else {
			min = plane.normal.x * this.max.x;
			max = plane.normal.x * this.min.x;
		}
		if (plane.normal.y > 0) {
			min += plane.normal.y * this.min.y;
			max += plane.normal.y * this.max.y;
		} else {
			min += plane.normal.y * this.max.y;
			max += plane.normal.y * this.min.y;
		}
		if (plane.normal.z > 0) {
			min += plane.normal.z * this.min.z;
			max += plane.normal.z * this.max.z;
		} else {
			min += plane.normal.z * this.max.z;
			max += plane.normal.z * this.min.z;
		}
		return min <= -plane.constant && max >= -plane.constant;
	}
	/**
	* Returns `true` if the given triangle intersects with this bounding box.
	*
	* @param {Triangle} triangle - The triangle to test.
	* @return {boolean} Whether the given triangle intersects with this bounding box.
	*/
	intersectsTriangle(triangle) {
		if (this.isEmpty()) return false;
		this.getCenter(_center);
		_extents.subVectors(this.max, _center);
		_v0$1.subVectors(triangle.a, _center);
		_v1$4.subVectors(triangle.b, _center);
		_v2$3.subVectors(triangle.c, _center);
		_f0.subVectors(_v1$4, _v0$1);
		_f1.subVectors(_v2$3, _v1$4);
		_f2.subVectors(_v0$1, _v2$3);
		let axes = [
			0,
			-_f0.z,
			_f0.y,
			0,
			-_f1.z,
			_f1.y,
			0,
			-_f2.z,
			_f2.y,
			_f0.z,
			0,
			-_f0.x,
			_f1.z,
			0,
			-_f1.x,
			_f2.z,
			0,
			-_f2.x,
			-_f0.y,
			_f0.x,
			0,
			-_f1.y,
			_f1.x,
			0,
			-_f2.y,
			_f2.x,
			0
		];
		if (!satForAxes(axes, _v0$1, _v1$4, _v2$3, _extents)) return false;
		axes = [
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			1
		];
		if (!satForAxes(axes, _v0$1, _v1$4, _v2$3, _extents)) return false;
		_triangleNormal.crossVectors(_f0, _f1);
		axes = [
			_triangleNormal.x,
			_triangleNormal.y,
			_triangleNormal.z
		];
		return satForAxes(axes, _v0$1, _v1$4, _v2$3, _extents);
	}
	/**
	* Clamps the given point within the bounds of this box.
	*
	* @param {Vector3} point - The point to clamp.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The clamped point.
	*/
	clampPoint(point, target) {
		return target.copy(point).clamp(this.min, this.max);
	}
	/**
	* Returns the euclidean distance from any edge of this box to the specified point. If
	* the given point lies inside of this box, the distance will be `0`.
	*
	* @param {Vector3} point - The point to compute the distance to.
	* @return {number} The euclidean distance.
	*/
	distanceToPoint(point) {
		return this.clampPoint(point, _vector$b).distanceTo(point);
	}
	/**
	* Returns a bounding sphere that encloses this bounding box.
	*
	* @param {Sphere} target - The target sphere that is used to store the method's result.
	* @return {Sphere} The bounding sphere that encloses this bounding box.
	*/
	getBoundingSphere(target) {
		if (this.isEmpty()) target.makeEmpty();
		else {
			this.getCenter(target.center);
			target.radius = this.getSize(_vector$b).length() * .5;
		}
		return target;
	}
	/**
	* Computes the intersection of this bounding box and the given one, setting the upper
	* bound of this box to the lesser of the two boxes' upper bounds and the
	* lower bound of this box to the greater of the two boxes' lower bounds. If
	* there's no overlap, makes this box empty.
	*
	* @param {Box3} box - The bounding box to intersect with.
	* @return {Box3} A reference to this bounding box.
	*/
	intersect(box) {
		this.min.max(box.min);
		this.max.min(box.max);
		if (this.isEmpty()) this.makeEmpty();
		return this;
	}
	/**
	* Computes the union of this box and another and the given one, setting the upper
	* bound of this box to the greater of the two boxes' upper bounds and the
	* lower bound of this box to the lesser of the two boxes' lower bounds.
	*
	* @param {Box3} box - The bounding box that will be unioned with this instance.
	* @return {Box3} A reference to this bounding box.
	*/
	union(box) {
		this.min.min(box.min);
		this.max.max(box.max);
		return this;
	}
	/**
	* Transforms this bounding box by the given 4x4 transformation matrix.
	*
	* @param {Matrix4} matrix - The transformation matrix.
	* @return {Box3} A reference to this bounding box.
	*/
	applyMatrix4(matrix) {
		if (this.isEmpty()) return this;
		_points[0].set(this.min.x, this.min.y, this.min.z).applyMatrix4(matrix);
		_points[1].set(this.min.x, this.min.y, this.max.z).applyMatrix4(matrix);
		_points[2].set(this.min.x, this.max.y, this.min.z).applyMatrix4(matrix);
		_points[3].set(this.min.x, this.max.y, this.max.z).applyMatrix4(matrix);
		_points[4].set(this.max.x, this.min.y, this.min.z).applyMatrix4(matrix);
		_points[5].set(this.max.x, this.min.y, this.max.z).applyMatrix4(matrix);
		_points[6].set(this.max.x, this.max.y, this.min.z).applyMatrix4(matrix);
		_points[7].set(this.max.x, this.max.y, this.max.z).applyMatrix4(matrix);
		this.setFromPoints(_points);
		return this;
	}
	/**
	* Adds the given offset to both the upper and lower bounds of this bounding box,
	* effectively moving it in 3D space.
	*
	* @param {Vector3} offset - The offset that should be used to translate the bounding box.
	* @return {Box3} A reference to this bounding box.
	*/
	translate(offset) {
		this.min.add(offset);
		this.max.add(offset);
		return this;
	}
	/**
	* Returns `true` if this bounding box is equal with the given one.
	*
	* @param {Box3} box - The box to test for equality.
	* @return {boolean} Whether this bounding box is equal with the given one.
	*/
	equals(box) {
		return box.min.equals(this.min) && box.max.equals(this.max);
	}
	/**
	* Returns a serialized structure of the bounding box.
	*
	* @return {Object} Serialized structure with fields representing the object state.
	*/
	toJSON() {
		return {
			min: this.min.toArray(),
			max: this.max.toArray()
		};
	}
	/**
	* Returns a serialized structure of the bounding box.
	*
	* @param {Object} json - The serialized json to set the box from.
	* @return {Box3} A reference to this bounding box.
	*/
	fromJSON(json) {
		this.min.fromArray(json.min);
		this.max.fromArray(json.max);
		return this;
	}
};
const _points = [
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3(),
	/*@__PURE__*/ new Vector3()
];
const _vector$b = /*@__PURE__*/ new Vector3();
const _box$4 = /*@__PURE__*/ new Box3();
const _v0$1 = /*@__PURE__*/ new Vector3();
const _v1$4 = /*@__PURE__*/ new Vector3();
const _v2$3 = /*@__PURE__*/ new Vector3();
const _f0 = /*@__PURE__*/ new Vector3();
const _f1 = /*@__PURE__*/ new Vector3();
const _f2 = /*@__PURE__*/ new Vector3();
const _center = /*@__PURE__*/ new Vector3();
const _extents = /*@__PURE__*/ new Vector3();
const _triangleNormal = /*@__PURE__*/ new Vector3();
const _testAxis = /*@__PURE__*/ new Vector3();
function satForAxes(axes, v0, v1, v2, extents) {
	for (let i = 0, j = axes.length - 3; i <= j; i += 3) {
		_testAxis.fromArray(axes, i);
		const r = extents.x * Math.abs(_testAxis.x) + extents.y * Math.abs(_testAxis.y) + extents.z * Math.abs(_testAxis.z);
		const p0 = v0.dot(_testAxis);
		const p1 = v1.dot(_testAxis);
		const p2 = v2.dot(_testAxis);
		if (Math.max(-Math.max(p0, p1, p2), Math.min(p0, p1, p2)) > r) return false;
	}
	return true;
}
const _vector$a = /*@__PURE__*/ new Vector3();
const _vector2$1 = /*@__PURE__*/ new Vector2();
let _id$2 = 0;
/**
* This class stores data for an attribute (such as vertex positions, face
* indices, normals, colors, UVs, and any custom attributes ) associated with
* a geometry, which allows for more efficient passing of data to the GPU.
*
* When working with vector-like data, the `fromBufferAttribute( attribute, index )`
* helper methods on vector and color class might be helpful. E.g. {@link Vector3#fromBufferAttribute}.
*/
var BufferAttribute = class extends EventDispatcher {
	/**
	* Constructs a new buffer attribute.
	*
	* @param {TypedArray} array - The array holding the attribute data.
	* @param {number} itemSize - The item size.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	*/
	constructor(array, itemSize, normalized = false) {
		super();
		if (Array.isArray(array)) throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isBufferAttribute = true;
		/**
		* The ID of the buffer attribute.
		*
		* @name BufferAttribute#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _id$2++ });
		/**
		* The name of the buffer attribute.
		*
		* @type {string}
		*/
		this.name = "";
		/**
		* The array holding the attribute data. It should have `itemSize * numVertices`
		* elements, where `numVertices` is the number of vertices in the associated geometry.
		*
		* @type {TypedArray}
		*/
		this.array = array;
		/**
		* The number of values of the array that should be associated with a particular vertex.
		* For instance, if this attribute is storing a 3-component vector (such as a position,
		* normal, or color), then the value should be `3`.
		*
		* @type {number}
		*/
		this.itemSize = itemSize;
		/**
		* Represents the number of items this buffer attribute stores. It is internally computed
		* by dividing the `array` length by the `itemSize`.
		*
		* @type {number}
		* @readonly
		*/
		this.count = array !== void 0 ? array.length / itemSize : 0;
		/**
		* Applies to integer data only. Indicates how the underlying data in the buffer maps to
		* the values in the GLSL code. For instance, if `array` is an instance of `UInt16Array`,
		* and `normalized` is `true`, the values `0 - +65535` in the array data will be mapped to
		* `0.0f - +1.0f` in the GLSL attribute. If `normalized` is `false`, the values will be converted
		* to floats unmodified, i.e. `65535` becomes `65535.0f`.
		*
		* @type {boolean}
		*/
		this.normalized = normalized;
		/**
		* Defines the intended usage pattern of the data store for optimization purposes.
		*
		* Note: After the initial use of a buffer, its usage cannot be changed. Instead,
		* instantiate a new one and set the desired usage before the next render.
		*
		* @type {(StaticDrawUsage|DynamicDrawUsage|StreamDrawUsage|StaticReadUsage|DynamicReadUsage|StreamReadUsage|StaticCopyUsage|DynamicCopyUsage|StreamCopyUsage)}
		* @default StaticDrawUsage
		*/
		this.usage = StaticDrawUsage;
		/**
		* This can be used to only update some components of stored vectors (for example, just the
		* component related to color). Use the `addUpdateRange()` function to add ranges to this array.
		*
		* @type {Array<Object>}
		*/
		this.updateRanges = [];
		/**
		* Configures the bound GPU type for use in shaders.
		*
		* Note: this only has an effect for integer arrays and is not configurable for float arrays.
		* For lower precision float types, use `Float16BufferAttribute`.
		*
		* @type {(FloatType|IntType)}
		* @default FloatType
		*/
		this.gpuType = FloatType;
		/**
		* A version number, incremented every time the `needsUpdate` is set to `true`.
		*
		* @type {number}
		*/
		this.version = 0;
	}
	/**
	* A callback function that is executed after the renderer has transferred the attribute
	* array data to the GPU.
	*/
	onUploadCallback() {}
	/**
	* Flag to indicate that this attribute has changed and should be re-sent to
	* the GPU. Set this to `true` when you modify the value of the array.
	*
	* @type {number}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		if (value === true) this.version++;
	}
	/**
	* Sets the usage of this buffer attribute.
	*
	* @param {(StaticDrawUsage|DynamicDrawUsage|StreamDrawUsage|StaticReadUsage|DynamicReadUsage|StreamReadUsage|StaticCopyUsage|DynamicCopyUsage|StreamCopyUsage)} value - The usage to set.
	* @return {BufferAttribute} A reference to this buffer attribute.
	*/
	setUsage(value) {
		this.usage = value;
		return this;
	}
	/**
	* Adds a range of data in the data array to be updated on the GPU.
	*
	* @param {number} start - Position at which to start update.
	* @param {number} count - The number of components to update.
	*/
	addUpdateRange(start, count) {
		this.updateRanges.push({
			start,
			count
		});
	}
	/**
	* Clears the update ranges.
	*/
	clearUpdateRanges() {
		this.updateRanges.length = 0;
	}
	/**
	* Copies the values of the given buffer attribute to this instance.
	*
	* @param {BufferAttribute} source - The buffer attribute to copy.
	* @return {BufferAttribute} A reference to this instance.
	*/
	copy(source) {
		this.name = source.name;
		this.array = new source.array.constructor(source.array);
		this.itemSize = source.itemSize;
		this.count = source.count;
		this.normalized = source.normalized;
		this.usage = source.usage;
		this.gpuType = source.gpuType;
		return this;
	}
	/**
	* Copies a vector from the given buffer attribute to this one. The start
	* and destination position in the attribute buffers are represented by the
	* given indices.
	*
	* @param {number} index1 - The destination index into this buffer attribute.
	* @param {BufferAttribute} attribute - The buffer attribute to copy from.
	* @param {number} index2 - The source index into the given buffer attribute.
	* @return {BufferAttribute} A reference to this instance.
	*/
	copyAt(index1, attribute, index2) {
		index1 *= this.itemSize;
		index2 *= attribute.itemSize;
		for (let i = 0, l = this.itemSize; i < l; i++) this.array[index1 + i] = attribute.array[index2 + i];
		return this;
	}
	/**
	* Copies the given array data into this buffer attribute.
	*
	* @param {(TypedArray|Array)} array - The array to copy.
	* @return {BufferAttribute} A reference to this instance.
	*/
	copyArray(array) {
		this.array.set(array);
		return this;
	}
	/**
	* Applies the given 3x3 matrix to the given attribute. Works with
	* item size `2` and `3`.
	*
	* @param {Matrix3} m - The matrix to apply.
	* @return {BufferAttribute} A reference to this instance.
	*/
	applyMatrix3(m) {
		if (this.itemSize === 2) for (let i = 0, l = this.count; i < l; i++) {
			_vector2$1.fromBufferAttribute(this, i);
			_vector2$1.applyMatrix3(m);
			this.setXY(i, _vector2$1.x, _vector2$1.y);
		}
		else if (this.itemSize === 3) for (let i = 0, l = this.count; i < l; i++) {
			_vector$a.fromBufferAttribute(this, i);
			_vector$a.applyMatrix3(m);
			this.setXYZ(i, _vector$a.x, _vector$a.y, _vector$a.z);
		}
		return this;
	}
	/**
	* Applies the given 4x4 matrix to the given attribute. Only works with
	* item size `3`.
	*
	* @param {Matrix4} m - The matrix to apply.
	* @return {BufferAttribute} A reference to this instance.
	*/
	applyMatrix4(m) {
		for (let i = 0, l = this.count; i < l; i++) {
			_vector$a.fromBufferAttribute(this, i);
			_vector$a.applyMatrix4(m);
			this.setXYZ(i, _vector$a.x, _vector$a.y, _vector$a.z);
		}
		return this;
	}
	/**
	* Applies the given 3x3 normal matrix to the given attribute. Only works with
	* item size `3`.
	*
	* @param {Matrix3} m - The normal matrix to apply.
	* @return {BufferAttribute} A reference to this instance.
	*/
	applyNormalMatrix(m) {
		for (let i = 0, l = this.count; i < l; i++) {
			_vector$a.fromBufferAttribute(this, i);
			_vector$a.applyNormalMatrix(m);
			this.setXYZ(i, _vector$a.x, _vector$a.y, _vector$a.z);
		}
		return this;
	}
	/**
	* Applies the given 4x4 matrix to the given attribute. Only works with
	* item size `3` and with direction vectors.
	*
	* @param {Matrix4} m - The matrix to apply.
	* @return {BufferAttribute} A reference to this instance.
	*/
	transformDirection(m) {
		for (let i = 0, l = this.count; i < l; i++) {
			_vector$a.fromBufferAttribute(this, i);
			_vector$a.transformDirection(m);
			this.setXYZ(i, _vector$a.x, _vector$a.y, _vector$a.z);
		}
		return this;
	}
	/**
	* Sets the given array data in the buffer attribute.
	*
	* @param {(TypedArray|Array)} value - The array data to set.
	* @param {number} [offset=0] - The offset in this buffer attribute's array.
	* @return {BufferAttribute} A reference to this instance.
	*/
	set(value, offset = 0) {
		this.array.set(value, offset);
		return this;
	}
	/**
	* Returns the given component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} component - The component index.
	* @return {number} The returned value.
	*/
	getComponent(index, component) {
		let value = this.array[index * this.itemSize + component];
		if (this.normalized) value = denormalize(value, this.array);
		return value;
	}
	/**
	* Sets the given value to the given component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} component - The component index.
	* @param {number} value - The value to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setComponent(index, component, value) {
		if (this.normalized) value = normalize(value, this.array);
		this.array[index * this.itemSize + component] = value;
		return this;
	}
	/**
	* Returns the x component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The x component.
	*/
	getX(index) {
		let x = this.array[index * this.itemSize];
		if (this.normalized) x = denormalize(x, this.array);
		return x;
	}
	/**
	* Sets the x component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setX(index, x) {
		if (this.normalized) x = normalize(x, this.array);
		this.array[index * this.itemSize] = x;
		return this;
	}
	/**
	* Returns the y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The y component.
	*/
	getY(index) {
		let y = this.array[index * this.itemSize + 1];
		if (this.normalized) y = denormalize(y, this.array);
		return y;
	}
	/**
	* Sets the y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} y - The value to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setY(index, y) {
		if (this.normalized) y = normalize(y, this.array);
		this.array[index * this.itemSize + 1] = y;
		return this;
	}
	/**
	* Returns the z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The z component.
	*/
	getZ(index) {
		let z = this.array[index * this.itemSize + 2];
		if (this.normalized) z = denormalize(z, this.array);
		return z;
	}
	/**
	* Sets the z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} z - The value to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setZ(index, z) {
		if (this.normalized) z = normalize(z, this.array);
		this.array[index * this.itemSize + 2] = z;
		return this;
	}
	/**
	* Returns the w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The w component.
	*/
	getW(index) {
		let w = this.array[index * this.itemSize + 3];
		if (this.normalized) w = denormalize(w, this.array);
		return w;
	}
	/**
	* Sets the w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} w - The value to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setW(index, w) {
		if (this.normalized) w = normalize(w, this.array);
		this.array[index * this.itemSize + 3] = w;
		return this;
	}
	/**
	* Sets the x and y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setXY(index, x, y) {
		index *= this.itemSize;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
		}
		this.array[index + 0] = x;
		this.array[index + 1] = y;
		return this;
	}
	/**
	* Sets the x, y and z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @param {number} z - The value for the z component to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setXYZ(index, x, y, z) {
		index *= this.itemSize;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
			z = normalize(z, this.array);
		}
		this.array[index + 0] = x;
		this.array[index + 1] = y;
		this.array[index + 2] = z;
		return this;
	}
	/**
	* Sets the x, y, z and w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @param {number} z - The value for the z component to set.
	* @param {number} w - The value for the w component to set.
	* @return {BufferAttribute} A reference to this instance.
	*/
	setXYZW(index, x, y, z, w) {
		index *= this.itemSize;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
			z = normalize(z, this.array);
			w = normalize(w, this.array);
		}
		this.array[index + 0] = x;
		this.array[index + 1] = y;
		this.array[index + 2] = z;
		this.array[index + 3] = w;
		return this;
	}
	/**
	* Sets the given callback function that is executed after the Renderer has transferred
	* the attribute array data to the GPU. Can be used to perform clean-up operations after
	* the upload when attribute data are not needed anymore on the CPU side.
	*
	* @param {Function} callback - The `onUpload()` callback.
	* @return {BufferAttribute} A reference to this instance.
	*/
	onUpload(callback) {
		this.onUploadCallback = callback;
		return this;
	}
	/**
	* Returns a new buffer attribute with copied values from this instance.
	*
	* @return {BufferAttribute} A clone of this instance.
	*/
	clone() {
		return new this.constructor(this.array, this.itemSize).copy(this);
	}
	/**
	* Serializes the buffer attribute into JSON.
	*
	* @return {Object} A JSON object representing the serialized buffer attribute.
	*/
	toJSON() {
		const data = {
			itemSize: this.itemSize,
			type: this.array.constructor.name,
			array: Array.from(this.array),
			normalized: this.normalized
		};
		data.name = this.name;
		data.usage = this.usage;
		data.gpuType = this.gpuType;
		return data;
	}
	/**
	* Disposes of the buffer attribute. Available only in {@link WebGPURenderer}.
	*/
	dispose() {
		this.dispatchEvent({ type: "dispose" });
	}
};
/**
* Convenient class that can be used when creating a `UInt16` buffer attribute with
* a plain `Array` instance.
*
* @augments BufferAttribute
*/
var Uint16BufferAttribute = class extends BufferAttribute {
	/**
	* Constructs a new buffer attribute.
	*
	* @param {(Array<number>|Uint16Array)} array - The array holding the attribute data.
	* @param {number} itemSize - The item size.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	*/
	constructor(array, itemSize, normalized) {
		super(new Uint16Array(array), itemSize, normalized);
	}
};
/**
* Convenient class that can be used when creating a `UInt32` buffer attribute with
* a plain `Array` instance.
*
* @augments BufferAttribute
*/
var Uint32BufferAttribute = class extends BufferAttribute {
	/**
	* Constructs a new buffer attribute.
	*
	* @param {(Array<number>|Uint32Array)} array - The array holding the attribute data.
	* @param {number} itemSize - The item size.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	*/
	constructor(array, itemSize, normalized) {
		super(new Uint32Array(array), itemSize, normalized);
	}
};
/**
* Convenient class that can be used when creating a `Float32` buffer attribute with
* a plain `Array` instance.
*
* @augments BufferAttribute
*/
var Float32BufferAttribute = class extends BufferAttribute {
	/**
	* Constructs a new buffer attribute.
	*
	* @param {(Array<number>|Float32Array)} array - The array holding the attribute data.
	* @param {number} itemSize - The item size.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	*/
	constructor(array, itemSize, normalized) {
		super(new Float32Array(array), itemSize, normalized);
	}
};
const _box$3 = /*@__PURE__*/ new Box3();
const _v1$3 = /*@__PURE__*/ new Vector3();
const _v2$2 = /*@__PURE__*/ new Vector3();
/**
* An analytical 3D sphere defined by a center and radius. This class is mainly
* used as a Bounding Sphere for 3D objects.
*/
var Sphere = class {
	/**
	* Constructs a new sphere.
	*
	* @param {Vector3} [center=(0,0,0)] - The center of the sphere
	* @param {number} [radius=-1] - The radius of the sphere.
	*/
	constructor(center = new Vector3(), radius = -1) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isSphere = true;
		/**
		* The center of the sphere
		*
		* @type {Vector3}
		*/
		this.center = center;
		/**
		* The radius of the sphere.
		*
		* @type {number}
		*/
		this.radius = radius;
	}
	/**
	* Sets the sphere's components by copying the given values.
	*
	* @param {Vector3} center - The center.
	* @param {number} radius - The radius.
	* @return {Sphere} A reference to this sphere.
	*/
	set(center, radius) {
		this.center.copy(center);
		this.radius = radius;
		return this;
	}
	/**
	* Computes the minimum bounding sphere for list of points.
	* If the optional center point is given, it is used as the sphere's
	* center. Otherwise, the center of the axis-aligned bounding box
	* encompassing the points is calculated.
	*
	* @param {Array<Vector3>} points - A list of points in 3D space.
	* @param {Vector3} [optionalCenter] - The center of the sphere.
	* @return {Sphere} A reference to this sphere.
	*/
	setFromPoints(points, optionalCenter) {
		const center = this.center;
		if (optionalCenter !== void 0) center.copy(optionalCenter);
		else _box$3.setFromPoints(points).getCenter(center);
		let maxRadiusSq = 0;
		for (let i = 0, il = points.length; i < il; i++) maxRadiusSq = Math.max(maxRadiusSq, center.distanceToSquared(points[i]));
		this.radius = Math.sqrt(maxRadiusSq);
		return this;
	}
	/**
	* Copies the values of the given sphere to this instance.
	*
	* @param {Sphere} sphere - The sphere to copy.
	* @return {Sphere} A reference to this sphere.
	*/
	copy(sphere) {
		this.center.copy(sphere.center);
		this.radius = sphere.radius;
		return this;
	}
	/**
	* Returns `true` if the sphere is empty (the radius set to a negative number).
	*
	* Spheres with a radius of `0` contain only their center point and are not
	* considered to be empty.
	*
	* @return {boolean} Whether this sphere is empty or not.
	*/
	isEmpty() {
		return this.radius < 0;
	}
	/**
	* Makes this sphere empty which means in encloses a zero space in 3D.
	*
	* @return {Sphere} A reference to this sphere.
	*/
	makeEmpty() {
		this.center.set(0, 0, 0);
		this.radius = -1;
		return this;
	}
	/**
	* Returns `true` if this sphere contains the given point inclusive of
	* the surface of the sphere.
	*
	* @param {Vector3} point - The point to check.
	* @return {boolean} Whether this sphere contains the given point or not.
	*/
	containsPoint(point) {
		return point.distanceToSquared(this.center) <= this.radius * this.radius;
	}
	/**
	* Returns the closest distance from the boundary of the sphere to the
	* given point. If the sphere contains the point, the distance will
	* be negative.
	*
	* @param {Vector3} point - The point to compute the distance to.
	* @return {number} The distance to the point.
	*/
	distanceToPoint(point) {
		return point.distanceTo(this.center) - this.radius;
	}
	/**
	* Returns `true` if this sphere intersects with the given one.
	*
	* @param {Sphere} sphere - The sphere to test.
	* @return {boolean} Whether this sphere intersects with the given one or not.
	*/
	intersectsSphere(sphere) {
		const radiusSum = this.radius + sphere.radius;
		return sphere.center.distanceToSquared(this.center) <= radiusSum * radiusSum;
	}
	/**
	* Returns `true` if this sphere intersects with the given box.
	*
	* @param {Box3} box - The box to test.
	* @return {boolean} Whether this sphere intersects with the given box or not.
	*/
	intersectsBox(box) {
		return box.intersectsSphere(this);
	}
	/**
	* Returns `true` if this sphere intersects with the given plane.
	*
	* @param {Plane} plane - The plane to test.
	* @return {boolean} Whether this sphere intersects with the given plane or not.
	*/
	intersectsPlane(plane) {
		return Math.abs(plane.distanceToPoint(this.center)) <= this.radius;
	}
	/**
	* Clamps a point within the sphere. If the point is outside the sphere, it
	* will clamp it to the closest point on the edge of the sphere. Points
	* already inside the sphere will not be affected.
	*
	* @param {Vector3} point - The plane to clamp.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The clamped point.
	*/
	clampPoint(point, target) {
		const deltaLengthSq = this.center.distanceToSquared(point);
		target.copy(point);
		if (deltaLengthSq > this.radius * this.radius) {
			target.sub(this.center).normalize();
			target.multiplyScalar(this.radius).add(this.center);
		}
		return target;
	}
	/**
	* Returns a bounding box that encloses this sphere.
	*
	* @param {Box3} target - The target box that is used to store the method's result.
	* @return {Box3} The bounding box that encloses this sphere.
	*/
	getBoundingBox(target) {
		if (this.isEmpty()) {
			target.makeEmpty();
			return target;
		}
		target.set(this.center, this.center);
		target.expandByScalar(this.radius);
		return target;
	}
	/**
	* Transforms this sphere with the given 4x4 transformation matrix.
	*
	* @param {Matrix4} matrix - The transformation matrix.
	* @return {Sphere} A reference to this sphere.
	*/
	applyMatrix4(matrix) {
		this.center.applyMatrix4(matrix);
		this.radius = this.radius * matrix.getMaxScaleOnAxis();
		return this;
	}
	/**
	* Translates the sphere's center by the given offset.
	*
	* @param {Vector3} offset - The offset.
	* @return {Sphere} A reference to this sphere.
	*/
	translate(offset) {
		this.center.add(offset);
		return this;
	}
	/**
	* Expands the boundaries of this sphere to include the given point.
	*
	* @param {Vector3} point - The point to include.
	* @return {Sphere} A reference to this sphere.
	*/
	expandByPoint(point) {
		if (this.isEmpty()) {
			this.center.copy(point);
			this.radius = 0;
			return this;
		}
		_v1$3.subVectors(point, this.center);
		const lengthSq = _v1$3.lengthSq();
		if (lengthSq > this.radius * this.radius) {
			const length = Math.sqrt(lengthSq);
			const delta = (length - this.radius) * .5;
			this.center.addScaledVector(_v1$3, delta / length);
			this.radius += delta;
		}
		return this;
	}
	/**
	* Expands this sphere to enclose both the original sphere and the given sphere.
	*
	* @param {Sphere} sphere - The sphere to include.
	* @return {Sphere} A reference to this sphere.
	*/
	union(sphere) {
		if (sphere.isEmpty()) return this;
		if (this.isEmpty()) {
			this.copy(sphere);
			return this;
		}
		if (this.center.equals(sphere.center) === true) this.radius = Math.max(this.radius, sphere.radius);
		else {
			_v2$2.subVectors(sphere.center, this.center).setLength(sphere.radius);
			this.expandByPoint(_v1$3.copy(sphere.center).add(_v2$2));
			this.expandByPoint(_v1$3.copy(sphere.center).sub(_v2$2));
		}
		return this;
	}
	/**
	* Returns `true` if this sphere is equal with the given one.
	*
	* @param {Sphere} sphere - The sphere to test for equality.
	* @return {boolean} Whether this bounding sphere is equal with the given one.
	*/
	equals(sphere) {
		return sphere.center.equals(this.center) && sphere.radius === this.radius;
	}
	/**
	* Returns a new sphere with copied values from this instance.
	*
	* @return {Sphere} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Returns a serialized structure of the bounding sphere.
	*
	* @return {Object} Serialized structure with fields representing the object state.
	*/
	toJSON() {
		return {
			radius: this.radius,
			center: this.center.toArray()
		};
	}
	/**
	* Returns a serialized structure of the bounding sphere.
	*
	* @param {Object} json - The serialized json to set the sphere from.
	* @return {Sphere} A reference to this bounding sphere.
	*/
	fromJSON(json) {
		this.radius = json.radius;
		this.center.fromArray(json.center);
		return this;
	}
};
let _id$1 = 0;
const _m1 = /*@__PURE__*/ new Matrix4();
const _obj = /*@__PURE__*/ new Object3D();
const _offset = /*@__PURE__*/ new Vector3();
const _box$2 = /*@__PURE__*/ new Box3();
const _boxMorphTargets = /*@__PURE__*/ new Box3();
const _vector$9 = /*@__PURE__*/ new Vector3();
/**
* A representation of mesh, line, or point geometry. Includes vertex
* positions, face indices, normals, colors, UVs, and custom attributes
* within buffers, reducing the cost of passing all this data to the GPU.
*
* ```js
* const geometry = new THREE.BufferGeometry();
* // create a simple square shape. We duplicate the top left and bottom right
* // vertices because each vertex needs to appear once per triangle.
* const vertices = new Float32Array( [
* 	-1.0, -1.0,  1.0, // v0
* 	 1.0, -1.0,  1.0, // v1
* 	 1.0,  1.0,  1.0, // v2
*
* 	 1.0,  1.0,  1.0, // v3
* 	-1.0,  1.0,  1.0, // v4
* 	-1.0, -1.0,  1.0  // v5
* ] );
* // itemSize = 3 because there are 3 values (components) per vertex
* geometry.setAttribute( 'position', new THREE.BufferAttribute( vertices, 3 ) );
* const material = new THREE.MeshBasicMaterial( { color: 0xff0000 } );
* const mesh = new THREE.Mesh( geometry, material );
* ```
*
* @augments EventDispatcher
*/
var BufferGeometry = class BufferGeometry extends EventDispatcher {
	/**
	* Constructs a new geometry.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isBufferGeometry = true;
		/**
		* The ID of the geometry.
		*
		* @name BufferGeometry#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _id$1++ });
		/**
		* The UUID of the geometry.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
		/**
		* The name of the geometry.
		*
		* @type {string}
		*/
		this.name = "";
		this.type = "BufferGeometry";
		/**
		* Allows for vertices to be re-used across multiple triangles; this is
		* called using "indexed triangles". Each triangle is associated with the
		* indices of three vertices. This attribute therefore stores the index of
		* each vertex for each triangular face. If this attribute is not set, the
		* renderer assumes that each three contiguous positions represent a single triangle.
		*
		* @type {?BufferAttribute}
		* @default null
		*/
		this.index = null;
		/**
		* A (storage) buffer attribute which was generated with a compute shader and
		* now defines indirect draw calls.
		*
		* Can only be used with {@link WebGPURenderer} and a WebGPU backend.
		*
		* @type {?BufferAttribute}
		* @default null
		*/
		this.indirect = null;
		/**
		* The offset, in bytes, into the indirect drawing buffer where the value data begins. If an array is provided, multiple indirect draw calls will be made for each offset.
		*
		* Can only be used with {@link WebGPURenderer} and a WebGPU backend.
		*
		* @type {number|Array<number>}
		* @default 0
		*/
		this.indirectOffset = 0;
		/**
		* This dictionary has as id the name of the attribute to be set and as value
		* the buffer attribute to set it to. Rather than accessing this property directly,
		* use `setAttribute()` and `getAttribute()` to access attributes of this geometry.
		*
		* @type {Object<string,(BufferAttribute|InterleavedBufferAttribute)>}
		*/
		this.attributes = {};
		/**
		* This dictionary holds the morph targets of the geometry.
		*
		* Note: Once the geometry has been rendered, the morph attribute data cannot
		* be changed. You will have to call `dispose()`, and create a new geometry instance.
		*
		* @type {Object}
		*/
		this.morphAttributes = {};
		/**
		* Used to control the morph target behavior; when set to `true`, the morph
		* target data is treated as relative offsets, rather than as absolute
		* positions/normals.
		*
		* @type {boolean}
		* @default false
		*/
		this.morphTargetsRelative = false;
		/**
		* Split the geometry into groups, each of which will be rendered in a
		* separate draw call. This allows an array of materials to be used with the geometry.
		*
		* Use `addGroup()` and `clearGroups()` to edit groups, rather than modifying this array directly.
		*
		* Every vertex and index must belong to exactly one group — groups must not share vertices or
		* indices, and must not leave vertices or indices unused.
		*
		* @type {Array<Object>}
		*/
		this.groups = [];
		/**
		* Bounding box for the geometry which can be calculated with `computeBoundingBox()`.
		*
		* @type {?Box3}
		* @default null
		*/
		this.boundingBox = null;
		/**
		* Bounding sphere for the geometry which can be calculated with `computeBoundingSphere()`.
		*
		* @type {?Sphere}
		* @default null
		*/
		this.boundingSphere = null;
		/**
		* Determines the part of the geometry to render. This should not be set directly,
		* instead use `setDrawRange()`.
		*
		* @type {{start:number,count:number}}
		*/
		this.drawRange = {
			start: 0,
			count: 1e400
		};
		/**
		* An object that can be used to store custom data about the geometry.
		* It should not hold references to functions as these will not be cloned.
		*
		* @type {Object}
		*/
		this.userData = {};
		/**
		* `true` when the geometry has been transformed since construction
		* (e.g. via {@link BufferGeometry#applyMatrix4}). Only relevant for
		* geometry generators (subclasses that populate `parameters`): when set,
		* {@link BufferGeometry#toJSON} omits `parameters` since they no longer
		* describe the geometry.
		*
		* @private
		* @type {boolean}
		* @default false
		*/
		this._transformed = false;
	}
	/**
	* Returns the index of this geometry.
	*
	* @return {?BufferAttribute} The index. Returns `null` if no index is defined.
	*/
	getIndex() {
		return this.index;
	}
	/**
	* Sets the given index to this geometry.
	*
	* @param {Array<number>|BufferAttribute} index - The index to set.
	* @return {BufferGeometry} A reference to this instance.
	*/
	setIndex(index) {
		if (Array.isArray(index)) this.index = new (arrayNeedsUint32(index) ? Uint32BufferAttribute : Uint16BufferAttribute)(index, 1);
		else this.index = index;
		return this;
	}
	/**
	* Sets the given indirect attribute to this geometry.
	*
	* @param {BufferAttribute} indirect - The attribute holding indirect draw calls.
	* @param {number|Array<number>} [indirectOffset=0] - The offset, in bytes, into the indirect drawing buffer where the value data begins. If an array is provided, multiple indirect draw calls will be made for each offset.
	* @return {BufferGeometry} A reference to this instance.
	*/
	setIndirect(indirect, indirectOffset = 0) {
		this.indirect = indirect;
		this.indirectOffset = indirectOffset;
		return this;
	}
	/**
	* Returns the indirect attribute of this geometry.
	*
	* @return {?BufferAttribute} The indirect attribute. Returns `null` if no indirect attribute is defined.
	*/
	getIndirect() {
		return this.indirect;
	}
	/**
	* Returns the buffer attribute for the given name.
	*
	* @param {string} name - The attribute name.
	* @return {BufferAttribute|InterleavedBufferAttribute|undefined} The buffer attribute.
	* Returns `undefined` if not attribute has been found.
	*/
	getAttribute(name) {
		return this.attributes[name];
	}
	/**
	* Sets the given attribute for the given name.
	*
	* @param {string} name - The attribute name.
	* @param {BufferAttribute|InterleavedBufferAttribute} attribute - The attribute to set.
	* @return {BufferGeometry} A reference to this instance.
	*/
	setAttribute(name, attribute) {
		this.attributes[name] = attribute;
		return this;
	}
	/**
	* Deletes the attribute for the given name.
	*
	* @param {string} name - The attribute name to delete.
	* @return {BufferGeometry} A reference to this instance.
	*/
	deleteAttribute(name) {
		delete this.attributes[name];
		return this;
	}
	/**
	* Returns `true` if this geometry has an attribute for the given name.
	*
	* @param {string} name - The attribute name.
	* @return {boolean} Whether this geometry has an attribute for the given name or not.
	*/
	hasAttribute(name) {
		return this.attributes[name] !== void 0;
	}
	/**
	* Adds a group to this geometry.
	*
	* @param {number} start - The first element in this draw call. That is the first
	* vertex for non-indexed geometry, otherwise the first triangle index.
	* @param {number} count - Specifies how many vertices (or indices) are part of this group.
	* @param {number} [materialIndex=0] - The material array index to use.
	*/
	addGroup(start, count, materialIndex = 0) {
		this.groups.push({
			start,
			count,
			materialIndex
		});
	}
	/**
	* Clears all groups.
	*/
	clearGroups() {
		this.groups = [];
	}
	/**
	* Sets the draw range for this geometry.
	*
	* @param {number} start - The first vertex for non-indexed geometry, otherwise the first triangle index.
	* @param {number} count - For non-indexed BufferGeometry, `count` is the number of vertices to render.
	* For indexed BufferGeometry, `count` is the number of indices to render.
	*/
	setDrawRange(start, count) {
		this.drawRange.start = start;
		this.drawRange.count = count;
	}
	/**
	* Applies the given 4x4 transformation matrix to the geometry.
	*
	* @param {Matrix4} matrix - The matrix to apply.
	* @return {BufferGeometry} A reference to this instance.
	*/
	applyMatrix4(matrix) {
		const position = this.attributes.position;
		if (position !== void 0) {
			position.applyMatrix4(matrix);
			position.needsUpdate = true;
		}
		const normal = this.attributes.normal;
		if (normal !== void 0) {
			const normalMatrix = new Matrix3().getNormalMatrix(matrix);
			normal.applyNormalMatrix(normalMatrix);
			normal.needsUpdate = true;
		}
		const tangent = this.attributes.tangent;
		if (tangent !== void 0) {
			tangent.transformDirection(matrix);
			tangent.needsUpdate = true;
		}
		if (this.boundingBox !== null) this.computeBoundingBox();
		if (this.boundingSphere !== null) this.computeBoundingSphere();
		this._transformed = true;
		return this;
	}
	/**
	* Applies the rotation represented by the Quaternion to the geometry.
	*
	* @param {Quaternion} q - The Quaternion to apply.
	* @return {BufferGeometry} A reference to this instance.
	*/
	applyQuaternion(q) {
		_m1.makeRotationFromQuaternion(q);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Rotates the geometry about the X axis. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#rotation} for typical
	* real-time mesh rotation.
	*
	* @param {number} angle - The angle in radians.
	* @return {BufferGeometry} A reference to this instance.
	*/
	rotateX(angle) {
		_m1.makeRotationX(angle);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Rotates the geometry about the Y axis. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#rotation} for typical
	* real-time mesh rotation.
	*
	* @param {number} angle - The angle in radians.
	* @return {BufferGeometry} A reference to this instance.
	*/
	rotateY(angle) {
		_m1.makeRotationY(angle);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Rotates the geometry about the Z axis. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#rotation} for typical
	* real-time mesh rotation.
	*
	* @param {number} angle - The angle in radians.
	* @return {BufferGeometry} A reference to this instance.
	*/
	rotateZ(angle) {
		_m1.makeRotationZ(angle);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Translates the geometry. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#position} for typical
	* real-time mesh rotation.
	*
	* @param {number} x - The x offset.
	* @param {number} y - The y offset.
	* @param {number} z - The z offset.
	* @return {BufferGeometry} A reference to this instance.
	*/
	translate(x, y, z) {
		_m1.makeTranslation(x, y, z);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Scales the geometry. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#scale} for typical
	* real-time mesh rotation.
	*
	* @param {number} x - The x scale.
	* @param {number} y - The y scale.
	* @param {number} z - The z scale.
	* @return {BufferGeometry} A reference to this instance.
	*/
	scale(x, y, z) {
		_m1.makeScale(x, y, z);
		this.applyMatrix4(_m1);
		return this;
	}
	/**
	* Rotates the geometry to face a point in 3D space. This is typically done as a one time
	* operation, and not during a loop. Use {@link Object3D#lookAt} for typical
	* real-time mesh rotation.
	*
	* @param {Vector3} vector - The target point.
	* @return {BufferGeometry} A reference to this instance.
	*/
	lookAt(vector) {
		_obj.lookAt(vector);
		_obj.updateMatrix();
		this.applyMatrix4(_obj.matrix);
		return this;
	}
	/**
	* Center the geometry based on its bounding box.
	*
	* @return {BufferGeometry} A reference to this instance.
	*/
	center() {
		this.computeBoundingBox();
		this.boundingBox.getCenter(_offset).negate();
		this.translate(_offset.x, _offset.y, _offset.z);
		return this;
	}
	/**
	* Defines a geometry by creating a `position` attribute based on the given array of points. The array
	* can hold 2D or 3D vectors. When using two-dimensional data, the `z` coordinate for all vertices is
	* set to `0`.
	*
	* If the method is used with an existing `position` attribute, the vertex data are overwritten with the
	* data from the array. The length of the array must match the vertex count.
	*
	* @param {Array<Vector2>|Array<Vector3>} points - The points.
	* @return {BufferGeometry} A reference to this instance.
	*/
	setFromPoints(points) {
		const positionAttribute = this.getAttribute("position");
		if (positionAttribute === void 0) {
			const position = [];
			for (let i = 0, l = points.length; i < l; i++) {
				const point = points[i];
				position.push(point.x, point.y, point.z || 0);
			}
			this.setAttribute("position", new Float32BufferAttribute(position, 3));
		} else {
			const l = Math.min(points.length, positionAttribute.count);
			for (let i = 0; i < l; i++) {
				const point = points[i];
				positionAttribute.setXYZ(i, point.x, point.y, point.z || 0);
			}
			if (points.length > positionAttribute.count) warn("BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry.");
			positionAttribute.needsUpdate = true;
		}
		return this;
	}
	/**
	* Computes the bounding box of the geometry, and updates the `boundingBox` member.
	* The bounding box is not computed by the engine; it must be computed by your app.
	* You may need to recompute the bounding box if the geometry vertices are modified.
	*/
	computeBoundingBox() {
		if (this.boundingBox === null) this.boundingBox = new Box3();
		const position = this.attributes.position;
		const morphAttributesPosition = this.morphAttributes.position;
		if (position && position.isGLBufferAttribute) {
			error("BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.", this);
			this.boundingBox.set(new Vector3(-1e400, -1e400, -1e400), new Vector3(1e400, 1e400, 1e400));
			return;
		}
		if (position !== void 0) {
			this.boundingBox.setFromBufferAttribute(position);
			if (morphAttributesPosition) for (let i = 0, il = morphAttributesPosition.length; i < il; i++) {
				const morphAttribute = morphAttributesPosition[i];
				_box$2.setFromBufferAttribute(morphAttribute);
				if (this.morphTargetsRelative) {
					_vector$9.addVectors(this.boundingBox.min, _box$2.min);
					this.boundingBox.expandByPoint(_vector$9);
					_vector$9.addVectors(this.boundingBox.max, _box$2.max);
					this.boundingBox.expandByPoint(_vector$9);
				} else {
					this.boundingBox.expandByPoint(_box$2.min);
					this.boundingBox.expandByPoint(_box$2.max);
				}
			}
		} else this.boundingBox.makeEmpty();
		if (isNaN(this.boundingBox.min.x) || isNaN(this.boundingBox.min.y) || isNaN(this.boundingBox.min.z)) error("BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The \"position\" attribute is likely to have NaN values.", this);
	}
	/**
	* Computes the bounding sphere of the geometry, and updates the `boundingSphere` member.
	* The engine automatically computes the bounding sphere when it is needed, e.g., for ray casting or view frustum culling.
	* You may need to recompute the bounding sphere if the geometry vertices are modified.
	*/
	computeBoundingSphere() {
		if (this.boundingSphere === null) this.boundingSphere = new Sphere();
		const position = this.attributes.position;
		const morphAttributesPosition = this.morphAttributes.position;
		if (position && position.isGLBufferAttribute) {
			error("BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.", this);
			this.boundingSphere.set(new Vector3(), 1e400);
			return;
		}
		if (position) {
			const center = this.boundingSphere.center;
			_box$2.setFromBufferAttribute(position);
			if (morphAttributesPosition) for (let i = 0, il = morphAttributesPosition.length; i < il; i++) {
				const morphAttribute = morphAttributesPosition[i];
				_boxMorphTargets.setFromBufferAttribute(morphAttribute);
				if (this.morphTargetsRelative) {
					_vector$9.addVectors(_box$2.min, _boxMorphTargets.min);
					_box$2.expandByPoint(_vector$9);
					_vector$9.addVectors(_box$2.max, _boxMorphTargets.max);
					_box$2.expandByPoint(_vector$9);
				} else {
					_box$2.expandByPoint(_boxMorphTargets.min);
					_box$2.expandByPoint(_boxMorphTargets.max);
				}
			}
			_box$2.getCenter(center);
			let maxRadiusSq = 0;
			for (let i = 0, il = position.count; i < il; i++) {
				_vector$9.fromBufferAttribute(position, i);
				maxRadiusSq = Math.max(maxRadiusSq, center.distanceToSquared(_vector$9));
			}
			if (morphAttributesPosition) for (let i = 0, il = morphAttributesPosition.length; i < il; i++) {
				const morphAttribute = morphAttributesPosition[i];
				const morphTargetsRelative = this.morphTargetsRelative;
				for (let j = 0, jl = morphAttribute.count; j < jl; j++) {
					_vector$9.fromBufferAttribute(morphAttribute, j);
					if (morphTargetsRelative) {
						_offset.fromBufferAttribute(position, j);
						_vector$9.add(_offset);
					}
					maxRadiusSq = Math.max(maxRadiusSq, center.distanceToSquared(_vector$9));
				}
			}
			this.boundingSphere.radius = Math.sqrt(maxRadiusSq);
			if (isNaN(this.boundingSphere.radius)) error("BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The \"position\" attribute is likely to have NaN values.", this);
		}
	}
	/**
	* Calculates and adds a tangent attribute to this geometry.
	*
	* The computation is only supported for indexed geometries and if position, normal, and uv attributes
	* are defined. When using a tangent space normal map, prefer the MikkTSpace algorithm provided by
	* {@link BufferGeometryUtils#computeMikkTSpaceTangents} instead.
	*/
	computeTangents() {
		const index = this.index;
		const attributes = this.attributes;
		if (index === null || attributes.position === void 0 || attributes.normal === void 0 || attributes.uv === void 0) {
			error("BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");
			return;
		}
		const positionAttribute = attributes.position;
		const normalAttribute = attributes.normal;
		const uvAttribute = attributes.uv;
		let tangentAttribute = this.getAttribute("tangent");
		if (tangentAttribute === void 0 || tangentAttribute.count !== positionAttribute.count) {
			tangentAttribute = new BufferAttribute(new Float32Array(4 * positionAttribute.count), 4);
			this.setAttribute("tangent", tangentAttribute);
		}
		const tan1 = [], tan2 = [];
		for (let i = 0; i < positionAttribute.count; i++) {
			tan1[i] = new Vector3();
			tan2[i] = new Vector3();
		}
		const vA = new Vector3(), vB = new Vector3(), vC = new Vector3(), uvA = new Vector2(), uvB = new Vector2(), uvC = new Vector2(), sdir = new Vector3(), tdir = new Vector3();
		function handleTriangle(a, b, c) {
			vA.fromBufferAttribute(positionAttribute, a);
			vB.fromBufferAttribute(positionAttribute, b);
			vC.fromBufferAttribute(positionAttribute, c);
			uvA.fromBufferAttribute(uvAttribute, a);
			uvB.fromBufferAttribute(uvAttribute, b);
			uvC.fromBufferAttribute(uvAttribute, c);
			vB.sub(vA);
			vC.sub(vA);
			uvB.sub(uvA);
			uvC.sub(uvA);
			const r = 1 / (uvB.x * uvC.y - uvC.x * uvB.y);
			if (!isFinite(r)) return;
			sdir.copy(vB).multiplyScalar(uvC.y).addScaledVector(vC, -uvB.y).multiplyScalar(r);
			tdir.copy(vC).multiplyScalar(uvB.x).addScaledVector(vB, -uvC.x).multiplyScalar(r);
			tan1[a].add(sdir);
			tan1[b].add(sdir);
			tan1[c].add(sdir);
			tan2[a].add(tdir);
			tan2[b].add(tdir);
			tan2[c].add(tdir);
		}
		let groups = this.groups;
		if (groups.length === 0) groups = [{
			start: 0,
			count: index.count
		}];
		for (let i = 0, il = groups.length; i < il; ++i) {
			const group = groups[i];
			const start = group.start;
			const count = group.count;
			for (let j = start, jl = start + count; j < jl; j += 3) handleTriangle(index.getX(j + 0), index.getX(j + 1), index.getX(j + 2));
		}
		const tmp = new Vector3(), tmp2 = new Vector3();
		const n = new Vector3(), n2 = new Vector3();
		function handleVertex(v) {
			n.fromBufferAttribute(normalAttribute, v);
			n2.copy(n);
			const t = tan1[v];
			tmp.copy(t);
			tmp.sub(n.multiplyScalar(n.dot(t))).normalize();
			tmp2.crossVectors(n2, t);
			const w = tmp2.dot(tan2[v]) < 0 ? -1 : 1;
			tangentAttribute.setXYZW(v, tmp.x, tmp.y, tmp.z, w);
		}
		for (let i = 0, il = groups.length; i < il; ++i) {
			const group = groups[i];
			const start = group.start;
			const count = group.count;
			for (let j = start, jl = start + count; j < jl; j += 3) {
				handleVertex(index.getX(j + 0));
				handleVertex(index.getX(j + 1));
				handleVertex(index.getX(j + 2));
			}
		}
		this._transformed = true;
	}
	/**
	* Computes vertex normals for the given vertex data. For indexed geometries, the method sets
	* each vertex normal to be the average of the face normals of the faces that share that vertex.
	* For non-indexed geometries, vertices are not shared, and the method sets each vertex normal
	* to be the same as the face normal.
	*/
	computeVertexNormals() {
		const index = this.index;
		const positionAttribute = this.getAttribute("position");
		if (positionAttribute !== void 0) {
			let normalAttribute = this.getAttribute("normal");
			if (normalAttribute === void 0 || normalAttribute.count !== positionAttribute.count) {
				normalAttribute = new BufferAttribute(new Float32Array(positionAttribute.count * 3), 3);
				this.setAttribute("normal", normalAttribute);
			} else for (let i = 0, il = normalAttribute.count; i < il; i++) normalAttribute.setXYZ(i, 0, 0, 0);
			const pA = new Vector3(), pB = new Vector3(), pC = new Vector3();
			const nA = new Vector3(), nB = new Vector3(), nC = new Vector3();
			const cb = new Vector3(), ab = new Vector3();
			if (index) for (let i = 0, il = index.count; i < il; i += 3) {
				const vA = index.getX(i + 0);
				const vB = index.getX(i + 1);
				const vC = index.getX(i + 2);
				pA.fromBufferAttribute(positionAttribute, vA);
				pB.fromBufferAttribute(positionAttribute, vB);
				pC.fromBufferAttribute(positionAttribute, vC);
				cb.subVectors(pC, pB);
				ab.subVectors(pA, pB);
				cb.cross(ab);
				nA.fromBufferAttribute(normalAttribute, vA);
				nB.fromBufferAttribute(normalAttribute, vB);
				nC.fromBufferAttribute(normalAttribute, vC);
				nA.add(cb);
				nB.add(cb);
				nC.add(cb);
				normalAttribute.setXYZ(vA, nA.x, nA.y, nA.z);
				normalAttribute.setXYZ(vB, nB.x, nB.y, nB.z);
				normalAttribute.setXYZ(vC, nC.x, nC.y, nC.z);
			}
			else for (let i = 0, il = positionAttribute.count; i < il; i += 3) {
				pA.fromBufferAttribute(positionAttribute, i + 0);
				pB.fromBufferAttribute(positionAttribute, i + 1);
				pC.fromBufferAttribute(positionAttribute, i + 2);
				cb.subVectors(pC, pB);
				ab.subVectors(pA, pB);
				cb.cross(ab);
				normalAttribute.setXYZ(i + 0, cb.x, cb.y, cb.z);
				normalAttribute.setXYZ(i + 1, cb.x, cb.y, cb.z);
				normalAttribute.setXYZ(i + 2, cb.x, cb.y, cb.z);
			}
			this.normalizeNormals();
			normalAttribute.needsUpdate = true;
		}
	}
	/**
	* Ensures every normal vector in a geometry will have a magnitude of `1`. This will
	* correct lighting on the geometry surfaces.
	*/
	normalizeNormals() {
		const normals = this.attributes.normal;
		for (let i = 0, il = normals.count; i < il; i++) {
			_vector$9.fromBufferAttribute(normals, i);
			_vector$9.normalize();
			normals.setXYZ(i, _vector$9.x, _vector$9.y, _vector$9.z);
		}
	}
	/**
	* Return a new non-index version of this indexed geometry. If the geometry
	* is already non-indexed, the method is a NOOP.
	*
	* @return {BufferGeometry} The non-indexed version of this indexed geometry.
	*/
	toNonIndexed() {
		function convertBufferAttribute(attribute, indices) {
			const array = attribute.array;
			const itemSize = attribute.itemSize;
			const normalized = attribute.normalized;
			const array2 = new array.constructor(indices.length * itemSize);
			let index = 0, index2 = 0;
			for (let i = 0, l = indices.length; i < l; i++) {
				if (attribute.isInterleavedBufferAttribute) index = indices[i] * attribute.data.stride + attribute.offset;
				else index = indices[i] * itemSize;
				for (let j = 0; j < itemSize; j++) array2[index2++] = array[index++];
			}
			return new BufferAttribute(array2, itemSize, normalized);
		}
		if (this.index === null) {
			warn("BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed.");
			return this;
		}
		const geometry2 = new BufferGeometry();
		const indices = this.index.array;
		const attributes = this.attributes;
		for (const name in attributes) {
			const newAttribute = convertBufferAttribute(attributes[name], indices);
			geometry2.setAttribute(name, newAttribute);
		}
		const morphAttributes = this.morphAttributes;
		for (const name in morphAttributes) {
			const morphArray = [];
			const morphAttribute = morphAttributes[name];
			for (let i = 0, il = morphAttribute.length; i < il; i++) {
				const newAttribute = convertBufferAttribute(morphAttribute[i], indices);
				morphArray.push(newAttribute);
			}
			geometry2.morphAttributes[name] = morphArray;
		}
		geometry2.morphTargetsRelative = this.morphTargetsRelative;
		const groups = this.groups;
		for (let i = 0, l = groups.length; i < l; i++) {
			const group = groups[i];
			geometry2.addGroup(group.start, group.count, group.materialIndex);
		}
		return geometry2;
	}
	/**
	* Serializes the geometry into JSON.
	*
	* @return {Object} A JSON object representing the serialized geometry.
	*/
	toJSON() {
		const data = { metadata: {
			version: 4.7,
			type: "BufferGeometry",
			generator: "BufferGeometry.toJSON"
		} };
		data.uuid = this.uuid;
		data.type = this.parameters !== void 0 && this._transformed === true ? "BufferGeometry" : this.type;
		data.name = this.name;
		if (Object.keys(this.userData).length > 0) data.userData = this.userData;
		if (this.parameters !== void 0 && this._transformed !== true) {
			const parameters = this.parameters;
			for (const key in parameters) if (parameters[key] !== void 0) data[key] = parameters[key];
			return data;
		}
		data.data = { attributes: {} };
		const index = this.index;
		if (index !== null) data.data.index = {
			type: index.array.constructor.name,
			array: Array.prototype.slice.call(index.array)
		};
		const attributes = this.attributes;
		for (const key in attributes) {
			const attribute = attributes[key];
			data.data.attributes[key] = attribute.toJSON(data.data);
		}
		const morphAttributes = {};
		let hasMorphAttributes = false;
		for (const key in this.morphAttributes) {
			const attributeArray = this.morphAttributes[key];
			const array = [];
			for (let i = 0, il = attributeArray.length; i < il; i++) {
				const attribute = attributeArray[i];
				array.push(attribute.toJSON(data.data));
			}
			if (array.length > 0) {
				morphAttributes[key] = array;
				hasMorphAttributes = true;
			}
		}
		if (hasMorphAttributes) {
			data.data.morphAttributes = morphAttributes;
			data.data.morphTargetsRelative = this.morphTargetsRelative;
		}
		const groups = this.groups;
		if (groups.length > 0) data.data.groups = JSON.parse(JSON.stringify(groups));
		const boundingSphere = this.boundingSphere;
		if (boundingSphere !== null) data.data.boundingSphere = boundingSphere.toJSON();
		return data;
	}
	/**
	* Returns a new geometry with copied values from this instance.
	*
	* @return {BufferGeometry} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Copies the values of the given geometry to this instance.
	*
	* @param {BufferGeometry} source - The geometry to copy.
	* @return {BufferGeometry} A reference to this instance.
	*/
	copy(source) {
		this.index = null;
		this.attributes = {};
		this.morphAttributes = {};
		this.groups = [];
		this.boundingBox = null;
		this.boundingSphere = null;
		const data = {};
		this.name = source.name;
		const index = source.index;
		if (index !== null) this.setIndex(index.clone());
		const attributes = source.attributes;
		for (const name in attributes) {
			const attribute = attributes[name];
			this.setAttribute(name, attribute.clone(data));
		}
		const morphAttributes = source.morphAttributes;
		for (const name in morphAttributes) {
			const array = [];
			const morphAttribute = morphAttributes[name];
			for (let i = 0, l = morphAttribute.length; i < l; i++) array.push(morphAttribute[i].clone(data));
			this.morphAttributes[name] = array;
		}
		this.morphTargetsRelative = source.morphTargetsRelative;
		const groups = source.groups;
		for (let i = 0, l = groups.length; i < l; i++) {
			const group = groups[i];
			this.addGroup(group.start, group.count, group.materialIndex);
		}
		const boundingBox = source.boundingBox;
		if (boundingBox !== null) this.boundingBox = boundingBox.clone();
		const boundingSphere = source.boundingSphere;
		if (boundingSphere !== null) this.boundingSphere = boundingSphere.clone();
		this.drawRange.start = source.drawRange.start;
		this.drawRange.count = source.drawRange.count;
		this.userData = source.userData;
		this._transformed = source._transformed;
		return this;
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*
	* @fires BufferGeometry#dispose
	*/
	dispose() {
		this.dispatchEvent({ type: "dispose" });
	}
};
/**
* "Interleaved" means that multiple attributes, possibly of different types,
* (e.g., position, normal, uv, color) are packed into a single array buffer.
*
* An introduction into interleaved arrays can be found here: [Interleaved array basics](https://blog.tojicode.com/2011/05/interleaved-array-basics.html)
*/
var InterleavedBuffer = class {
	/**
	* Constructs a new interleaved buffer.
	*
	* @param {TypedArray} array - A typed array with a shared buffer storing attribute data.
	* @param {number} stride - The number of typed-array elements per vertex.
	*/
	constructor(array, stride) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isInterleavedBuffer = true;
		/**
		* A typed array with a shared buffer storing attribute data.
		*
		* @type {TypedArray}
		*/
		this.array = array;
		/**
		* The number of typed-array elements per vertex.
		*
		* @type {number}
		*/
		this.stride = stride;
		/**
		* The total number of elements in the array
		*
		* @type {number}
		* @readonly
		*/
		this.count = array !== void 0 ? array.length / stride : 0;
		/**
		* Defines the intended usage pattern of the data store for optimization purposes.
		*
		* Note: After the initial use of a buffer, its usage cannot be changed. Instead,
		* instantiate a new one and set the desired usage before the next render.
		*
		* @type {(StaticDrawUsage|DynamicDrawUsage|StreamDrawUsage|StaticReadUsage|DynamicReadUsage|StreamReadUsage|StaticCopyUsage|DynamicCopyUsage|StreamCopyUsage)}
		* @default StaticDrawUsage
		*/
		this.usage = StaticDrawUsage;
		/**
		* This can be used to only update some components of stored vectors (for example, just the
		* component related to color). Use the `addUpdateRange()` function to add ranges to this array.
		*
		* @type {Array<Object>}
		*/
		this.updateRanges = [];
		/**
		* A version number, incremented every time the `needsUpdate` is set to `true`.
		*
		* @type {number}
		*/
		this.version = 0;
		/**
		* The UUID of the interleaved buffer.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
	}
	/**
	* A callback function that is executed after the renderer has transferred the attribute array
	* data to the GPU.
	*/
	onUploadCallback() {}
	/**
	* Flag to indicate that this attribute has changed and should be re-sent to
	* the GPU. Set this to `true` when you modify the value of the array.
	*
	* @type {number}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		if (value === true) this.version++;
	}
	/**
	* Sets the usage of this interleaved buffer.
	*
	* @param {(StaticDrawUsage|DynamicDrawUsage|StreamDrawUsage|StaticReadUsage|DynamicReadUsage|StreamReadUsage|StaticCopyUsage|DynamicCopyUsage|StreamCopyUsage)} value - The usage to set.
	* @return {InterleavedBuffer} A reference to this interleaved buffer.
	*/
	setUsage(value) {
		this.usage = value;
		return this;
	}
	/**
	* Adds a range of data in the data array to be updated on the GPU.
	*
	* @param {number} start - Position at which to start update.
	* @param {number} count - The number of components to update.
	*/
	addUpdateRange(start, count) {
		this.updateRanges.push({
			start,
			count
		});
	}
	/**
	* Clears the update ranges.
	*/
	clearUpdateRanges() {
		this.updateRanges.length = 0;
	}
	/**
	* Copies the values of the given interleaved buffer to this instance.
	*
	* @param {InterleavedBuffer} source - The interleaved buffer to copy.
	* @return {InterleavedBuffer} A reference to this instance.
	*/
	copy(source) {
		this.array = new source.array.constructor(source.array);
		this.count = source.count;
		this.stride = source.stride;
		this.usage = source.usage;
		return this;
	}
	/**
	* Copies a vector from the given interleaved buffer to this one. The start
	* and destination position in the attribute buffers are represented by the
	* given indices.
	*
	* @param {number} index1 - The destination index into this interleaved buffer.
	* @param {InterleavedBuffer} interleavedBuffer - The interleaved buffer to copy from.
	* @param {number} index2 - The source index into the given interleaved buffer.
	* @return {InterleavedBuffer} A reference to this instance.
	*/
	copyAt(index1, interleavedBuffer, index2) {
		index1 *= this.stride;
		index2 *= interleavedBuffer.stride;
		for (let i = 0, l = this.stride; i < l; i++) this.array[index1 + i] = interleavedBuffer.array[index2 + i];
		return this;
	}
	/**
	* Sets the given array data in the interleaved buffer.
	*
	* @param {(TypedArray|Array)} value - The array data to set.
	* @param {number} [offset=0] - The offset in this interleaved buffer's array.
	* @return {InterleavedBuffer} A reference to this instance.
	*/
	set(value, offset = 0) {
		this.array.set(value, offset);
		return this;
	}
	/**
	* Returns a new interleaved buffer with copied values from this instance.
	*
	* @param {Object} [data] - An object with shared array buffers that allows to retain shared structures.
	* @return {InterleavedBuffer} A clone of this instance.
	*/
	clone(data) {
		if (data.arrayBuffers === void 0) data.arrayBuffers = {};
		if (this.array.buffer._uuid === void 0) this.array.buffer._uuid = generateUUID();
		if (data.arrayBuffers[this.array.buffer._uuid] === void 0) data.arrayBuffers[this.array.buffer._uuid] = this.array.slice(0).buffer;
		const array = new this.array.constructor(data.arrayBuffers[this.array.buffer._uuid]);
		const ib = new this.constructor(array, this.stride);
		ib.setUsage(this.usage);
		return ib;
	}
	/**
	* Sets the given callback function that is executed after the Renderer has transferred
	* the array data to the GPU. Can be used to perform clean-up operations after
	* the upload when data are not needed anymore on the CPU side.
	*
	* @param {Function} callback - The `onUpload()` callback.
	* @return {InterleavedBuffer} A reference to this instance.
	*/
	onUpload(callback) {
		this.onUploadCallback = callback;
		return this;
	}
	/**
	* Serializes the interleaved buffer into JSON.
	*
	* @param {Object} [data] - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized interleaved buffer.
	*/
	toJSON(data) {
		if (data.arrayBuffers === void 0) data.arrayBuffers = {};
		if (this.array.buffer._uuid === void 0) this.array.buffer._uuid = generateUUID();
		if (data.arrayBuffers[this.array.buffer._uuid] === void 0) data.arrayBuffers[this.array.buffer._uuid] = Array.from(new Uint32Array(this.array.buffer));
		const json = {
			uuid: this.uuid,
			buffer: this.array.buffer._uuid,
			type: this.array.constructor.name,
			stride: this.stride
		};
		json.usage = this.usage;
		return json;
	}
};
const _vector$8 = /*@__PURE__*/ new Vector3();
/**
* An alternative version of a buffer attribute with interleaved data. Interleaved
* attributes share a common interleaved data storage ({@link InterleavedBuffer}) and refer with
* different offsets into the buffer.
*/
var InterleavedBufferAttribute = class InterleavedBufferAttribute {
	/**
	* Constructs a new interleaved buffer attribute.
	*
	* @param {InterleavedBuffer} interleavedBuffer - The buffer holding the interleaved data.
	* @param {number} itemSize - The item size.
	* @param {number} offset - The attribute offset into the buffer.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	*/
	constructor(interleavedBuffer, itemSize, offset, normalized = false) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isInterleavedBufferAttribute = true;
		/**
		* The name of the buffer attribute.
		*
		* @type {string}
		*/
		this.name = "";
		/**
		* The buffer holding the interleaved data.
		*
		* @type {InterleavedBuffer}
		*/
		this.data = interleavedBuffer;
		/**
		* The item size, see {@link BufferAttribute#itemSize}.
		*
		* @type {number}
		*/
		this.itemSize = itemSize;
		/**
		* The attribute offset into the buffer.
		*
		* @type {number}
		*/
		this.offset = offset;
		/**
		* Whether the data are normalized or not, see {@link BufferAttribute#normalized}
		*
		* @type {InterleavedBuffer}
		*/
		this.normalized = normalized;
	}
	/**
	* The item count of this buffer attribute.
	*
	* @type {number}
	* @readonly
	*/
	get count() {
		return this.data.count;
	}
	/**
	* The array holding the interleaved buffer attribute data.
	*
	* @type {TypedArray}
	*/
	get array() {
		return this.data.array;
	}
	/**
	* Flag to indicate that this attribute has changed and should be re-sent to
	* the GPU. Set this to `true` when you modify the value of the array.
	*
	* @type {number}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		this.data.needsUpdate = value;
	}
	/**
	* Applies the given 4x4 matrix to the given attribute. Only works with
	* item size `3`.
	*
	* @param {Matrix4} m - The matrix to apply.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	applyMatrix4(m) {
		for (let i = 0, l = this.data.count; i < l; i++) {
			_vector$8.fromBufferAttribute(this, i);
			_vector$8.applyMatrix4(m);
			this.setXYZ(i, _vector$8.x, _vector$8.y, _vector$8.z);
		}
		return this;
	}
	/**
	* Applies the given 3x3 normal matrix to the given attribute. Only works with
	* item size `3`.
	*
	* @param {Matrix3} m - The normal matrix to apply.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	applyNormalMatrix(m) {
		for (let i = 0, l = this.count; i < l; i++) {
			_vector$8.fromBufferAttribute(this, i);
			_vector$8.applyNormalMatrix(m);
			this.setXYZ(i, _vector$8.x, _vector$8.y, _vector$8.z);
		}
		return this;
	}
	/**
	* Applies the given 4x4 matrix to the given attribute. Only works with
	* item size `3` and with direction vectors.
	*
	* @param {Matrix4} m - The matrix to apply.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	transformDirection(m) {
		for (let i = 0, l = this.count; i < l; i++) {
			_vector$8.fromBufferAttribute(this, i);
			_vector$8.transformDirection(m);
			this.setXYZ(i, _vector$8.x, _vector$8.y, _vector$8.z);
		}
		return this;
	}
	/**
	* Returns the given component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} component - The component index.
	* @return {number} The returned value.
	*/
	getComponent(index, component) {
		let value = this.array[index * this.data.stride + this.offset + component];
		if (this.normalized) value = denormalize(value, this.array);
		return value;
	}
	/**
	* Sets the given value to the given component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} component - The component index.
	* @param {number} value - The value to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setComponent(index, component, value) {
		if (this.normalized) value = normalize(value, this.array);
		this.data.array[index * this.data.stride + this.offset + component] = value;
		return this;
	}
	/**
	* Sets the x component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setX(index, x) {
		if (this.normalized) x = normalize(x, this.array);
		this.data.array[index * this.data.stride + this.offset] = x;
		return this;
	}
	/**
	* Sets the y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} y - The value to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setY(index, y) {
		if (this.normalized) y = normalize(y, this.array);
		this.data.array[index * this.data.stride + this.offset + 1] = y;
		return this;
	}
	/**
	* Sets the z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} z - The value to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setZ(index, z) {
		if (this.normalized) z = normalize(z, this.array);
		this.data.array[index * this.data.stride + this.offset + 2] = z;
		return this;
	}
	/**
	* Sets the w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} w - The value to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setW(index, w) {
		if (this.normalized) w = normalize(w, this.array);
		this.data.array[index * this.data.stride + this.offset + 3] = w;
		return this;
	}
	/**
	* Returns the x component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The x component.
	*/
	getX(index) {
		let x = this.data.array[index * this.data.stride + this.offset];
		if (this.normalized) x = denormalize(x, this.array);
		return x;
	}
	/**
	* Returns the y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The y component.
	*/
	getY(index) {
		let y = this.data.array[index * this.data.stride + this.offset + 1];
		if (this.normalized) y = denormalize(y, this.array);
		return y;
	}
	/**
	* Returns the z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The z component.
	*/
	getZ(index) {
		let z = this.data.array[index * this.data.stride + this.offset + 2];
		if (this.normalized) z = denormalize(z, this.array);
		return z;
	}
	/**
	* Returns the w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @return {number} The w component.
	*/
	getW(index) {
		let w = this.data.array[index * this.data.stride + this.offset + 3];
		if (this.normalized) w = denormalize(w, this.array);
		return w;
	}
	/**
	* Sets the x and y component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setXY(index, x, y) {
		index = index * this.data.stride + this.offset;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
		}
		this.data.array[index + 0] = x;
		this.data.array[index + 1] = y;
		return this;
	}
	/**
	* Sets the x, y and z component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @param {number} z - The value for the z component to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setXYZ(index, x, y, z) {
		index = index * this.data.stride + this.offset;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
			z = normalize(z, this.array);
		}
		this.data.array[index + 0] = x;
		this.data.array[index + 1] = y;
		this.data.array[index + 2] = z;
		return this;
	}
	/**
	* Sets the x, y, z and w component of the vector at the given index.
	*
	* @param {number} index - The index into the buffer attribute.
	* @param {number} x - The value for the x component to set.
	* @param {number} y - The value for the y component to set.
	* @param {number} z - The value for the z component to set.
	* @param {number} w - The value for the w component to set.
	* @return {InterleavedBufferAttribute} A reference to this instance.
	*/
	setXYZW(index, x, y, z, w) {
		index = index * this.data.stride + this.offset;
		if (this.normalized) {
			x = normalize(x, this.array);
			y = normalize(y, this.array);
			z = normalize(z, this.array);
			w = normalize(w, this.array);
		}
		this.data.array[index + 0] = x;
		this.data.array[index + 1] = y;
		this.data.array[index + 2] = z;
		this.data.array[index + 3] = w;
		return this;
	}
	/**
	* Returns a new buffer attribute with copied values from this instance.
	*
	* If no parameter is provided, cloning an interleaved buffer attribute will de-interleave buffer data.
	*
	* @param {Object} [data] - An object with interleaved buffers that allows to retain the interleaved property.
	* @return {BufferAttribute|InterleavedBufferAttribute} A clone of this instance.
	*/
	clone(data) {
		if (data === void 0) {
			log("InterleavedBufferAttribute.clone(): Cloning an interleaved buffer attribute will de-interleave buffer data.");
			const array = [];
			for (let i = 0; i < this.count; i++) {
				const index = i * this.data.stride + this.offset;
				for (let j = 0; j < this.itemSize; j++) array.push(this.data.array[index + j]);
			}
			return new BufferAttribute(new this.array.constructor(array), this.itemSize, this.normalized);
		} else {
			if (data.interleavedBuffers === void 0) data.interleavedBuffers = {};
			if (data.interleavedBuffers[this.data.uuid] === void 0) data.interleavedBuffers[this.data.uuid] = this.data.clone(data);
			return new InterleavedBufferAttribute(data.interleavedBuffers[this.data.uuid], this.itemSize, this.offset, this.normalized);
		}
	}
	/**
	* Serializes the buffer attribute into JSON.
	*
	* If no parameter is provided, cloning an interleaved buffer attribute will de-interleave buffer data.
	*
	* @param {Object} [data] - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized buffer attribute.
	*/
	toJSON(data) {
		if (data === void 0) {
			log("InterleavedBufferAttribute.toJSON(): Serializing an interleaved buffer attribute will de-interleave buffer data.");
			const array = [];
			for (let i = 0; i < this.count; i++) {
				const index = i * this.data.stride + this.offset;
				for (let j = 0; j < this.itemSize; j++) array.push(this.data.array[index + j]);
			}
			return {
				itemSize: this.itemSize,
				type: this.array.constructor.name,
				array,
				normalized: this.normalized
			};
		} else {
			if (data.interleavedBuffers === void 0) data.interleavedBuffers = {};
			if (data.interleavedBuffers[this.data.uuid] === void 0) data.interleavedBuffers[this.data.uuid] = this.data.toJSON(data);
			return {
				isInterleavedBufferAttribute: true,
				itemSize: this.itemSize,
				data: this.data.uuid,
				offset: this.offset,
				normalized: this.normalized
			};
		}
	}
};
const _vector1 = /*@__PURE__*/ new Vector3();
const _vector2 = /*@__PURE__*/ new Vector3();
const _normalMatrix = /*@__PURE__*/ new Matrix3();
/**
* A two dimensional surface that extends infinitely in 3D space, represented
* in [Hessian normal form](https://mathworld.wolfram.com/HessianNormalForm.html)
* by a unit length normal vector and a constant.
*/
var Plane = class {
	/**
	* Constructs a new plane.
	*
	* @param {Vector3} [normal=(1,0,0)] - A unit length vector defining the normal of the plane.
	* @param {number} [constant=0] - The signed distance from the origin to the plane.
	*/
	constructor(normal = new Vector3(1, 0, 0), constant = 0) {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPlane = true;
		/**
		* A unit length vector defining the normal of the plane.
		*
		* @type {Vector3}
		*/
		this.normal = normal;
		/**
		* The signed distance from the origin to the plane.
		*
		* @type {number}
		* @default 0
		*/
		this.constant = constant;
	}
	/**
	* Sets the plane components by copying the given values.
	*
	* @param {Vector3} normal - The normal.
	* @param {number} constant - The constant.
	* @return {Plane} A reference to this plane.
	*/
	set(normal, constant) {
		this.normal.copy(normal);
		this.constant = constant;
		return this;
	}
	/**
	* Sets the plane components by defining `x`, `y`, `z` as the
	* plane normal and `w` as the constant.
	*
	* @param {number} x - The value for the normal's x component.
	* @param {number} y - The value for the normal's y component.
	* @param {number} z - The value for the normal's z component.
	* @param {number} w - The constant value.
	* @return {Plane} A reference to this plane.
	*/
	setComponents(x, y, z, w) {
		this.normal.set(x, y, z);
		this.constant = w;
		return this;
	}
	/**
	* Sets the plane from the given normal and coplanar point (that is a point
	* that lies onto the plane).
	*
	* @param {Vector3} normal - The normal.
	* @param {Vector3} point - A coplanar point.
	* @return {Plane} A reference to this plane.
	*/
	setFromNormalAndCoplanarPoint(normal, point) {
		this.normal.copy(normal);
		this.constant = -point.dot(this.normal);
		return this;
	}
	/**
	* Sets the plane from three coplanar points. The winding order is
	* assumed to be counter-clockwise, and determines the direction of
	* the plane normal.
	*
	* @param {Vector3} a - The first coplanar point.
	* @param {Vector3} b - The second coplanar point.
	* @param {Vector3} c - The third coplanar point.
	* @return {Plane} A reference to this plane.
	*/
	setFromCoplanarPoints(a, b, c) {
		const normal = _vector1.subVectors(c, b).cross(_vector2.subVectors(a, b)).normalize();
		this.setFromNormalAndCoplanarPoint(normal, a);
		return this;
	}
	/**
	* Copies the values of the given plane to this instance.
	*
	* @param {Plane} plane - The plane to copy.
	* @return {Plane} A reference to this plane.
	*/
	copy(plane) {
		this.normal.copy(plane.normal);
		this.constant = plane.constant;
		return this;
	}
	/**
	* Normalizes the plane normal and adjusts the constant accordingly.
	*
	* @return {Plane} A reference to this plane.
	*/
	normalize() {
		const inverseNormalLength = 1 / this.normal.length();
		this.normal.multiplyScalar(inverseNormalLength);
		this.constant *= inverseNormalLength;
		return this;
	}
	/**
	* Negates both the plane normal and the constant.
	*
	* @return {Plane} A reference to this plane.
	*/
	negate() {
		this.constant *= -1;
		this.normal.negate();
		return this;
	}
	/**
	* Returns the signed distance from the given point to this plane.
	*
	* @param {Vector3} point - The point to compute the distance for.
	* @return {number} The signed distance.
	*/
	distanceToPoint(point) {
		return this.normal.dot(point) + this.constant;
	}
	/**
	* Returns the signed distance from the given sphere to this plane.
	*
	* @param {Sphere} sphere - The sphere to compute the distance for.
	* @return {number} The signed distance.
	*/
	distanceToSphere(sphere) {
		return this.distanceToPoint(sphere.center) - sphere.radius;
	}
	/**
	* Projects a the given point onto the plane.
	*
	* @param {Vector3} point - The point to project.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The projected point on the plane.
	*/
	projectPoint(point, target) {
		return target.copy(point).addScaledVector(this.normal, -this.distanceToPoint(point));
	}
	/**
	* Returns the intersection point of the passed line and the plane. Returns
	* `null` if the line does not intersect. Returns the line's starting point if
	* the line is coplanar with the plane.
	*
	* @param {Line3} line - The line to compute the intersection for.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @param {boolean} [clampToLine=true] - Whether to clamp the intersection to the line segment.
	* @return {?Vector3} The intersection point. Returns `null` if no intersection is detected.
	*/
	intersectLine(line, target, clampToLine = true) {
		const direction = line.delta(_vector1);
		const denominator = this.normal.dot(direction);
		if (denominator === 0) {
			if (this.distanceToPoint(line.start) === 0) return target.copy(line.start);
			return null;
		}
		const t = -(line.start.dot(this.normal) + this.constant) / denominator;
		if (clampToLine === true && (t < 0 || t > 1)) return null;
		return target.copy(line.start).addScaledVector(direction, t);
	}
	/**
	* Returns `true` if the given line segment intersects with (passes through) the plane.
	*
	* @param {Line3} line - The line to test.
	* @return {boolean} Whether the given line segment intersects with the plane or not.
	*/
	intersectsLine(line) {
		const startSign = this.distanceToPoint(line.start);
		const endSign = this.distanceToPoint(line.end);
		return startSign < 0 && endSign > 0 || endSign < 0 && startSign > 0;
	}
	/**
	* Returns `true` if the given bounding box intersects with the plane.
	*
	* @param {Box3} box - The bounding box to test.
	* @return {boolean} Whether the given bounding box intersects with the plane or not.
	*/
	intersectsBox(box) {
		return box.intersectsPlane(this);
	}
	/**
	* Returns `true` if the given bounding sphere intersects with the plane.
	*
	* @param {Sphere} sphere - The bounding sphere to test.
	* @return {boolean} Whether the given bounding sphere intersects with the plane or not.
	*/
	intersectsSphere(sphere) {
		return sphere.intersectsPlane(this);
	}
	/**
	* Returns a coplanar vector to the plane, by calculating the
	* projection of the normal at the origin onto the plane.
	*
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The coplanar point.
	*/
	coplanarPoint(target) {
		return target.copy(this.normal).multiplyScalar(-this.constant);
	}
	/**
	* Apply a 4x4 matrix to the plane. The matrix must be an affine, homogeneous transform.
	*
	* The optional normal matrix can be pre-computed like so:
	* ```js
	* const optionalNormalMatrix = new THREE.Matrix3().getNormalMatrix( matrix );
	* ```
	*
	* @param {Matrix4} matrix - The transformation matrix.
	* @param {Matrix4} [optionalNormalMatrix] - A pre-computed normal matrix.
	* @return {Plane} A reference to this plane.
	*/
	applyMatrix4(matrix, optionalNormalMatrix) {
		const normalMatrix = optionalNormalMatrix || _normalMatrix.getNormalMatrix(matrix);
		const referencePoint = this.coplanarPoint(_vector1).applyMatrix4(matrix);
		const normal = this.normal.applyMatrix3(normalMatrix).normalize();
		this.constant = -referencePoint.dot(normal);
		return this;
	}
	/**
	* Translates the plane by the distance defined by the given offset vector.
	* Note that this only affects the plane constant and will not affect the normal vector.
	*
	* @param {Vector3} offset - The offset vector.
	* @return {Plane} A reference to this plane.
	*/
	translate(offset) {
		this.constant -= offset.dot(this.normal);
		return this;
	}
	/**
	* Returns `true` if this plane is equal with the given one.
	*
	* @param {Plane} plane - The plane to test for equality.
	* @return {boolean} Whether this plane is equal with the given one.
	*/
	equals(plane) {
		return plane.normal.equals(this.normal) && plane.constant === this.constant;
	}
	/**
	* Returns a new plane with copied values from this instance.
	*
	* @return {Plane} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Returns a serialized structure of the plane.
	*
	* @return {Object} Serialized structure with fields representing the object state.
	*/
	toJSON() {
		return {
			normal: this.normal.toArray(),
			constant: this.constant
		};
	}
	/**
	* Sets the plane properties from the given JSON.
	*
	* @param {Object} json - The serialized json to set the plane from.
	* @return {Plane} A reference to this plane.
	*/
	fromJSON(json) {
		this.normal.fromArray(json.normal);
		this.constant = json.constant;
		return this;
	}
};
let _materialId = 0;
/**
* Abstract base class for materials.
*
* Materials define the appearance of renderable 3D objects.
*
* @abstract
* @augments EventDispatcher
*/
var Material = class extends EventDispatcher {
	/**
	* Constructs a new material.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isMaterial = true;
		/**
		* The ID of the material.
		*
		* @name Material#id
		* @type {number}
		* @readonly
		*/
		Object.defineProperty(this, "id", { value: _materialId++ });
		/**
		* The UUID of the material.
		*
		* @type {string}
		* @readonly
		*/
		this.uuid = generateUUID();
		/**
		* The name of the material.
		*
		* @type {string}
		*/
		this.name = "";
		/**
		* The type property is used for detecting the object type
		* in context of serialization/deserialization.
		*
		* @type {string}
		* @readonly
		*/
		this.type = "Material";
		/**
		* Defines the blending type of the material.
		*
		* It must be set to `CustomBlending` if custom blending properties like
		* {@link Material#blendSrc}, {@link Material#blendDst} or {@link Material#blendEquation}
		* should have any effect.
		*
		* @type {(NoBlending|NormalBlending|AdditiveBlending|SubtractiveBlending|MultiplyBlending|CustomBlending)}
		* @default NormalBlending
		*/
		this.blending = 1;
		/**
		* Defines which side of faces will be rendered - front, back or both.
		*
		* @type {(FrontSide|BackSide|DoubleSide)}
		* @default FrontSide
		*/
		this.side = 0;
		/**
		* If set to `true`, vertex colors should be used.
		*
		* The engine supports RGB and RGBA vertex colors depending on whether a three (RGB) or
		* four (RGBA) component color buffer attribute is used.
		*
		* @type {boolean}
		* @default false
		*/
		this.vertexColors = false;
		/**
		* Defines how transparent the material is.
		* A value of `0.0` indicates fully transparent, `1.0` is fully opaque.
		*
		* If the {@link Material#transparent} is not set to `true`,
		* the material will remain fully opaque and this value will only affect its color.
		*
		* @type {number}
		* @default 1
		*/
		this.opacity = 1;
		/**
		* Defines whether this material is transparent. This has an effect on
		* rendering as transparent objects need special treatment and are rendered
		* after non-transparent objects.
		*
		* When set to true, the extent to which the material is transparent is
		* controlled by {@link Material#opacity}.
		*
		* @type {boolean}
		* @default false
		*/
		this.transparent = false;
		/**
		* Enables alpha hashed transparency, an alternative to {@link Material#transparent} or
		* {@link Material#alphaTest}. The material will not be rendered if opacity is lower than
		* a random threshold. Randomization introduces some grain or noise, but approximates alpha
		* blending without the associated problems of sorting. Using TAA can reduce the resulting noise.
		*
		* @type {boolean}
		* @default false
		*/
		this.alphaHash = false;
		/**
		* Defines the blending source factor.
		*
		* @type {(ZeroFactor|OneFactor|SrcColorFactor|OneMinusSrcColorFactor|SrcAlphaFactor|OneMinusSrcAlphaFactor|DstAlphaFactor|OneMinusDstAlphaFactor|DstColorFactor|OneMinusDstColorFactor|SrcAlphaSaturateFactor|ConstantColorFactor|OneMinusConstantColorFactor|ConstantAlphaFactor|OneMinusConstantAlphaFactor)}
		* @default SrcAlphaFactor
		*/
		this.blendSrc = 204;
		/**
		* Defines the blending destination factor.
		*
		* @type {(ZeroFactor|OneFactor|SrcColorFactor|OneMinusSrcColorFactor|SrcAlphaFactor|OneMinusSrcAlphaFactor|DstAlphaFactor|OneMinusDstAlphaFactor|DstColorFactor|OneMinusDstColorFactor|SrcAlphaSaturateFactor|ConstantColorFactor|OneMinusConstantColorFactor|ConstantAlphaFactor|OneMinusConstantAlphaFactor)}
		* @default OneMinusSrcAlphaFactor
		*/
		this.blendDst = 205;
		/**
		* Defines the blending equation.
		*
		* @type {(AddEquation|SubtractEquation|ReverseSubtractEquation|MinEquation|MaxEquation)}
		* @default AddEquation
		*/
		this.blendEquation = 100;
		/**
		* Defines the blending source alpha factor.
		*
		* @type {?(ZeroFactor|OneFactor|SrcColorFactor|OneMinusSrcColorFactor|SrcAlphaFactor|OneMinusSrcAlphaFactor|DstAlphaFactor|OneMinusDstAlphaFactor|DstColorFactor|OneMinusDstColorFactor|SrcAlphaSaturateFactor|ConstantColorFactor|OneMinusConstantColorFactor|ConstantAlphaFactor|OneMinusConstantAlphaFactor)}
		* @default null
		*/
		this.blendSrcAlpha = null;
		/**
		* Defines the blending destination alpha factor.
		*
		* @type {?(ZeroFactor|OneFactor|SrcColorFactor|OneMinusSrcColorFactor|SrcAlphaFactor|OneMinusSrcAlphaFactor|DstAlphaFactor|OneMinusDstAlphaFactor|DstColorFactor|OneMinusDstColorFactor|SrcAlphaSaturateFactor|ConstantColorFactor|OneMinusConstantColorFactor|ConstantAlphaFactor|OneMinusConstantAlphaFactor)}
		* @default null
		*/
		this.blendDstAlpha = null;
		/**
		* Defines the blending equation of the alpha channel.
		*
		* @type {?(AddEquation|SubtractEquation|ReverseSubtractEquation|MinEquation|MaxEquation)}
		* @default null
		*/
		this.blendEquationAlpha = null;
		/**
		* Represents the RGB values of the constant blend color.
		*
		* This property has only an effect when using custom blending with `ConstantColor` or `OneMinusConstantColor`.
		*
		* @type {Color}
		* @default (0,0,0)
		*/
		this.blendColor = new Color(0, 0, 0);
		/**
		* Represents the alpha value of the constant blend color.
		*
		* This property has only an effect when using custom blending with `ConstantAlpha` or `OneMinusConstantAlpha`.
		*
		* @type {number}
		* @default 0
		*/
		this.blendAlpha = 0;
		/**
		* Defines the depth function.
		*
		* @type {(NeverDepth|AlwaysDepth|LessDepth|LessEqualDepth|EqualDepth|GreaterEqualDepth|GreaterDepth|NotEqualDepth)}
		* @default LessEqualDepth
		*/
		this.depthFunc = 3;
		/**
		* Whether to have depth test enabled when rendering this material.
		* When the depth test is disabled, the depth write will also be implicitly disabled.
		*
		* @type {boolean}
		* @default true
		*/
		this.depthTest = true;
		/**
		* Whether rendering this material has any effect on the depth buffer.
		*
		* When drawing 2D overlays it can be useful to disable the depth writing in
		* order to layer several things together without creating z-index artifacts.
		*
		* @type {boolean}
		* @default true
		*/
		this.depthWrite = true;
		/**
		* The bit mask to use when writing to the stencil buffer.
		*
		* @type {number}
		* @default 0xff
		*/
		this.stencilWriteMask = 255;
		/**
		* The stencil comparison function to use.
		*
		* @type {NeverStencilFunc|LessStencilFunc|EqualStencilFunc|LessEqualStencilFunc|GreaterStencilFunc|NotEqualStencilFunc|GreaterEqualStencilFunc|AlwaysStencilFunc}
		* @default AlwaysStencilFunc
		*/
		this.stencilFunc = 519;
		/**
		* The value to use when performing stencil comparisons or stencil operations.
		*
		* @type {number}
		* @default 0
		*/
		this.stencilRef = 0;
		/**
		* The bit mask to use when comparing against the stencil buffer.
		*
		* @type {number}
		* @default 0xff
		*/
		this.stencilFuncMask = 255;
		/**
		* Which stencil operation to perform when the comparison function returns `false`.
		*
		* @type {ZeroStencilOp|KeepStencilOp|ReplaceStencilOp|IncrementStencilOp|DecrementStencilOp|IncrementWrapStencilOp|DecrementWrapStencilOp|InvertStencilOp}
		* @default KeepStencilOp
		*/
		this.stencilFail = KeepStencilOp;
		/**
		* Which stencil operation to perform when the comparison function returns
		* `true` but the depth test fails.
		*
		* @type {ZeroStencilOp|KeepStencilOp|ReplaceStencilOp|IncrementStencilOp|DecrementStencilOp|IncrementWrapStencilOp|DecrementWrapStencilOp|InvertStencilOp}
		* @default KeepStencilOp
		*/
		this.stencilZFail = KeepStencilOp;
		/**
		* Which stencil operation to perform when the comparison function returns
		* `true` and the depth test passes.
		*
		* @type {ZeroStencilOp|KeepStencilOp|ReplaceStencilOp|IncrementStencilOp|DecrementStencilOp|IncrementWrapStencilOp|DecrementWrapStencilOp|InvertStencilOp}
		* @default KeepStencilOp
		*/
		this.stencilZPass = KeepStencilOp;
		/**
		* Whether stencil operations are performed against the stencil buffer. In
		* order to perform writes or comparisons against the stencil buffer this
		* value must be `true`.
		*
		* @type {boolean}
		* @default false
		*/
		this.stencilWrite = false;
		/**
		* User-defined clipping planes specified as THREE.Plane objects in world
		* space. These planes apply to the objects this material is attached to.
		* Points in space whose signed distance to the plane is negative are clipped
		* (not rendered). This requires {@link WebGLRenderer#localClippingEnabled} to
		* be `true`.
		*
		* @type {?Array<Plane>}
		* @default null
		*/
		this.clippingPlanes = null;
		/**
		* Changes the behavior of clipping planes so that only their intersection is
		* clipped, rather than their union.
		*
		* @type {boolean}
		* @default false
		*/
		this.clipIntersection = false;
		/**
		* Defines whether to clip shadows according to the clipping planes specified
		* on this material.
		*
		* @type {boolean}
		* @default false
		*/
		this.clipShadows = false;
		/**
		* Defines which side of faces cast shadows. If `null`, the side casting shadows
		* is determined as follows:
		*
		* - When {@link Material#side} is set to `FrontSide`, the back side cast shadows.
		* - When {@link Material#side} is set to `BackSide`, the front side cast shadows.
		* - When {@link Material#side} is set to `DoubleSide`, both sides cast shadows.
		*
		* @type {?(FrontSide|BackSide|DoubleSide)}
		* @default null
		*/
		this.shadowSide = null;
		/**
		* Whether to render the material's color.
		*
		* This can be used in conjunction with {@link Object3D#renderOder} to create invisible
		* objects that occlude other objects.
		*
		* @type {boolean}
		* @default true
		*/
		this.colorWrite = true;
		/**
		* Override the renderer's default precision for this material.
		*
		* @type {?('highp'|'mediump'|'lowp')}
		* @default null
		*/
		this.precision = null;
		/**
		* Whether to use polygon offset or not. When enabled, each fragment's depth value will
		* be offset after it is interpolated from the depth values of the appropriate vertices.
		* The offset is added before the depth test is performed and before the value is written
		* into the depth buffer.
		*
		* Can be useful for rendering hidden-line images, for applying decals to surfaces, and for
		* rendering solids with highlighted edges.
		*
		* @type {boolean}
		* @default false
		*/
		this.polygonOffset = false;
		/**
		* Specifies a scale factor that is used to create a variable depth offset for each polygon.
		*
		* @type {number}
		* @default 0
		*/
		this.polygonOffsetFactor = 0;
		/**
		* Is multiplied by an implementation-specific value to create a constant depth offset.
		*
		* @type {number}
		* @default 0
		*/
		this.polygonOffsetUnits = 0;
		/**
		* Whether to apply dithering to the color to remove the appearance of banding.
		*
		* @type {boolean}
		* @default false
		*/
		this.dithering = false;
		/**
		* Whether alpha to coverage should be enabled or not. Can only be used with MSAA-enabled contexts
		* (meaning when the renderer was created with *antialias* parameter set to `true`). Enabling this
		* will smooth aliasing on clip plane edges and alphaTest-clipped edges.
		*
		* @type {boolean}
		* @default false
		*/
		this.alphaToCoverage = false;
		/**
		* Whether to premultiply the alpha (transparency) value.
		*
		* @type {boolean}
		* @default false
		*/
		this.premultipliedAlpha = false;
		/**
		* Whether double-sided, transparent objects should be rendered with a single pass or not.
		*
		* The engine renders double-sided, transparent objects with two draw calls (back faces first,
		* then front faces) to mitigate transparency artifacts. There are scenarios however where this
		* approach produces no quality gains but still doubles draw calls e.g. when rendering flat
		* vegetation like grass sprites. In these cases, set the `forceSinglePass` flag to `true` to
		* disable the two pass rendering to avoid performance issues.
		*
		* @type {boolean}
		* @default false
		*/
		this.forceSinglePass = false;
		/**
		* Whether it's possible to override the material with {@link Scene#overrideMaterial} or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.allowOverride = true;
		/**
		* Defines whether 3D objects using this material are visible.
		*
		* @type {boolean}
		* @default true
		*/
		this.visible = true;
		/**
		* Defines whether this material is tone mapped according to the renderer's tone mapping setting.
		*
		* It is ignored when rendering to a render target or using post processing or when using
		* `WebGPURenderer`. In all these cases, all materials are honored by tone mapping.
		*
		* @type {boolean}
		* @default true
		*/
		this.toneMapped = true;
		/**
		* An object that can be used to store custom data about the Material. It
		* should not hold references to functions as these will not be cloned.
		*
		* @type {Object}
		*/
		this.userData = {};
		/**
		* This starts at `0` and counts how many times {@link Material#needsUpdate} is set to `true`.
		*
		* @type {number}
		* @readonly
		* @default 0
		*/
		this.version = 0;
		this._alphaTest = 0;
	}
	/**
	* Sets the alpha value to be used when running an alpha test. The material
	* will not be rendered if the opacity is lower than this value.
	*
	* @type {number}
	* @readonly
	* @default 0
	*/
	get alphaTest() {
		return this._alphaTest;
	}
	set alphaTest(value) {
		if (this._alphaTest > 0 !== value > 0) this.version++;
		this._alphaTest = value;
	}
	/**
	* An optional callback that is executed immediately before the material is used to render a 3D object.
	*
	* This method can only be used when rendering with {@link WebGLRenderer}.
	*
	* @param {WebGLRenderer} renderer - The renderer.
	* @param {Scene} scene - The scene.
	* @param {Camera} camera - The camera that is used to render the scene.
	* @param {BufferGeometry} geometry - The 3D object's geometry.
	* @param {Object3D} object - The 3D object.
	* @param {Object} group - The geometry group data.
	*/
	onBeforeRender() {}
	/**
	* An optional callback that is executed immediately before the shader
	* program is compiled. This function is called with the shader source code
	* as a parameter. Useful for the modification of built-in materials.
	*
	* This method can only be used when rendering with {@link WebGLRenderer}. The
	* recommended approach when customizing materials is to use `WebGPURenderer` with the new
	* Node Material system and [TSL](https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language).
	*
	* @param {{vertexShader:string,fragmentShader:string,uniforms:Object}} shaderobject - The object holds the uniforms and the vertex and fragment shader source.
	* @param {WebGLRenderer} renderer - A reference to the renderer.
	*/
	onBeforeCompile() {}
	/**
	* In case {@link Material#onBeforeCompile} is used, this callback can be used to identify
	* values of settings used in `onBeforeCompile()`, so three.js can reuse a cached
	* shader or recompile the shader for this material as needed.
	*
	* This method can only be used when rendering with {@link WebGLRenderer}.
	*
	* @return {string} The custom program cache key.
	*/
	customProgramCacheKey() {
		return this.onBeforeCompile.toString();
	}
	/**
	* This method can be used to set default values from parameter objects.
	* It is a generic implementation so it can be used with different types
	* of materials.
	*
	* @param {Object} [values] - The material values to set.
	*/
	setValues(values) {
		if (values === void 0) return;
		for (const key in values) {
			const newValue = values[key];
			if (newValue === void 0) {
				warn(`Material: parameter '${key}' has value of undefined.`);
				continue;
			}
			const currentValue = this[key];
			if (currentValue === void 0) {
				warn(`Material: '${key}' is not a property of THREE.${this.type}.`);
				continue;
			}
			if (currentValue && currentValue.isColor) currentValue.set(newValue);
			else if (currentValue && currentValue.isVector2 && newValue && newValue.isVector2 || currentValue && currentValue.isEuler && newValue && newValue.isEuler || currentValue && currentValue.isVector3 && newValue && newValue.isVector3) currentValue.copy(newValue);
			else this[key] = newValue;
		}
	}
	/**
	* Serializes the material into JSON.
	*
	* @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
	* @return {Object} A JSON object representing the serialized material.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON(meta) {
		const isRootObject = meta === void 0 || typeof meta === "string";
		if (isRootObject) meta = {
			textures: {},
			images: {}
		};
		const data = { metadata: {
			version: 4.7,
			type: "Material",
			generator: "Material.toJSON"
		} };
		data.uuid = this.uuid;
		data.type = this.type;
		data.blending = this.blending;
		data.side = this.side;
		data.shadowSide = this.shadowSide;
		data.vertexColors = this.vertexColors;
		data.opacity = this.opacity;
		data.transparent = this.transparent;
		data.blendSrc = this.blendSrc;
		data.blendDst = this.blendDst;
		data.blendEquation = this.blendEquation;
		data.blendSrcAlpha = this.blendSrcAlpha;
		data.blendDstAlpha = this.blendDstAlpha;
		data.blendEquationAlpha = this.blendEquationAlpha;
		data.blendColor = this.blendColor.getHex();
		data.blendAlpha = this.blendAlpha;
		data.depthFunc = this.depthFunc;
		data.depthTest = this.depthTest;
		data.depthWrite = this.depthWrite;
		data.colorWrite = this.colorWrite;
		data.clipIntersection = this.clipIntersection;
		data.clipShadows = this.clipShadows;
		data.stencilWriteMask = this.stencilWriteMask;
		data.stencilFunc = this.stencilFunc;
		data.stencilRef = this.stencilRef;
		data.stencilFuncMask = this.stencilFuncMask;
		data.stencilFail = this.stencilFail;
		data.stencilZFail = this.stencilZFail;
		data.stencilZPass = this.stencilZPass;
		data.stencilWrite = this.stencilWrite;
		data.polygonOffset = this.polygonOffset;
		data.polygonOffsetFactor = this.polygonOffsetFactor;
		data.polygonOffsetUnits = this.polygonOffsetUnits;
		data.dithering = this.dithering;
		data.alphaTest = this.alphaTest;
		data.alphaHash = this.alphaHash;
		data.alphaToCoverage = this.alphaToCoverage;
		data.premultipliedAlpha = this.premultipliedAlpha;
		data.forceSinglePass = this.forceSinglePass;
		data.allowOverride = this.allowOverride;
		data.visible = this.visible;
		data.toneMapped = this.toneMapped;
		data.name = this.name;
		if (this.color && this.color.isColor) data.color = this.color.getHex();
		if (this.roughness !== void 0) data.roughness = this.roughness;
		if (this.metalness !== void 0) data.metalness = this.metalness;
		if (this.sheen !== void 0) data.sheen = this.sheen;
		if (this.sheenColor && this.sheenColor.isColor) data.sheenColor = this.sheenColor.getHex();
		if (this.sheenRoughness !== void 0) data.sheenRoughness = this.sheenRoughness;
		if (this.emissive && this.emissive.isColor) data.emissive = this.emissive.getHex();
		if (this.emissiveIntensity !== void 0) data.emissiveIntensity = this.emissiveIntensity;
		if (this.specular && this.specular.isColor) data.specular = this.specular.getHex();
		if (this.specularIntensity !== void 0) data.specularIntensity = this.specularIntensity;
		if (this.specularColor && this.specularColor.isColor) data.specularColor = this.specularColor.getHex();
		if (this.shininess !== void 0) data.shininess = this.shininess;
		if (this.clearcoat !== void 0) data.clearcoat = this.clearcoat;
		if (this.clearcoatRoughness !== void 0) data.clearcoatRoughness = this.clearcoatRoughness;
		if (this.clearcoatMap && this.clearcoatMap.isTexture) data.clearcoatMap = this.clearcoatMap.toJSON(meta).uuid;
		if (this.clearcoatRoughnessMap && this.clearcoatRoughnessMap.isTexture) data.clearcoatRoughnessMap = this.clearcoatRoughnessMap.toJSON(meta).uuid;
		if (this.clearcoatNormalMap && this.clearcoatNormalMap.isTexture) {
			data.clearcoatNormalMap = this.clearcoatNormalMap.toJSON(meta).uuid;
			data.clearcoatNormalScale = this.clearcoatNormalScale.toArray();
		}
		if (this.sheenColorMap && this.sheenColorMap.isTexture) data.sheenColorMap = this.sheenColorMap.toJSON(meta).uuid;
		if (this.sheenRoughnessMap && this.sheenRoughnessMap.isTexture) data.sheenRoughnessMap = this.sheenRoughnessMap.toJSON(meta).uuid;
		if (this.dispersion !== void 0) data.dispersion = this.dispersion;
		if (this.retroreflectivity !== void 0) data.retroreflectivity = this.retroreflectivity;
		if (this.iridescence !== void 0) data.iridescence = this.iridescence;
		if (this.iridescenceIOR !== void 0) data.iridescenceIOR = this.iridescenceIOR;
		if (this.iridescenceThicknessRange !== void 0) data.iridescenceThicknessRange = this.iridescenceThicknessRange;
		if (this.iridescenceMap && this.iridescenceMap.isTexture) data.iridescenceMap = this.iridescenceMap.toJSON(meta).uuid;
		if (this.iridescenceThicknessMap && this.iridescenceThicknessMap.isTexture) data.iridescenceThicknessMap = this.iridescenceThicknessMap.toJSON(meta).uuid;
		if (this.anisotropy !== void 0) data.anisotropy = this.anisotropy;
		if (this.anisotropyRotation !== void 0) data.anisotropyRotation = this.anisotropyRotation;
		if (this.anisotropyMap && this.anisotropyMap.isTexture) data.anisotropyMap = this.anisotropyMap.toJSON(meta).uuid;
		if (this.map && this.map.isTexture) data.map = this.map.toJSON(meta).uuid;
		if (this.matcap && this.matcap.isTexture) data.matcap = this.matcap.toJSON(meta).uuid;
		if (this.alphaMap && this.alphaMap.isTexture) data.alphaMap = this.alphaMap.toJSON(meta).uuid;
		if (this.lightMap && this.lightMap.isTexture) {
			data.lightMap = this.lightMap.toJSON(meta).uuid;
			data.lightMapIntensity = this.lightMapIntensity;
		}
		if (this.aoMap && this.aoMap.isTexture) {
			data.aoMap = this.aoMap.toJSON(meta).uuid;
			data.aoMapIntensity = this.aoMapIntensity;
		}
		if (this.bumpMap && this.bumpMap.isTexture) {
			data.bumpMap = this.bumpMap.toJSON(meta).uuid;
			data.bumpScale = this.bumpScale;
		}
		if (this.normalMap && this.normalMap.isTexture) {
			data.normalMap = this.normalMap.toJSON(meta).uuid;
			data.normalMapType = this.normalMapType;
			data.normalScale = this.normalScale.toArray();
		}
		if (this.displacementMap && this.displacementMap.isTexture) {
			data.displacementMap = this.displacementMap.toJSON(meta).uuid;
			data.displacementScale = this.displacementScale;
			data.displacementBias = this.displacementBias;
		}
		if (this.roughnessMap && this.roughnessMap.isTexture) data.roughnessMap = this.roughnessMap.toJSON(meta).uuid;
		if (this.metalnessMap && this.metalnessMap.isTexture) data.metalnessMap = this.metalnessMap.toJSON(meta).uuid;
		if (this.emissiveMap && this.emissiveMap.isTexture) data.emissiveMap = this.emissiveMap.toJSON(meta).uuid;
		if (this.specularMap && this.specularMap.isTexture) data.specularMap = this.specularMap.toJSON(meta).uuid;
		if (this.specularIntensityMap && this.specularIntensityMap.isTexture) data.specularIntensityMap = this.specularIntensityMap.toJSON(meta).uuid;
		if (this.specularColorMap && this.specularColorMap.isTexture) data.specularColorMap = this.specularColorMap.toJSON(meta).uuid;
		if (this.envMap && this.envMap.isTexture) {
			data.envMap = this.envMap.toJSON(meta).uuid;
			if (this.combine !== void 0) data.combine = this.combine;
		}
		if (this.envMapRotation !== void 0) data.envMapRotation = this.envMapRotation.toArray();
		if (this.envMapIntensity !== void 0) data.envMapIntensity = this.envMapIntensity;
		if (this.reflectivity !== void 0) data.reflectivity = this.reflectivity;
		if (this.refractionRatio !== void 0) data.refractionRatio = this.refractionRatio;
		if (this.gradientMap && this.gradientMap.isTexture) data.gradientMap = this.gradientMap.toJSON(meta).uuid;
		if (this.transmission !== void 0) data.transmission = this.transmission;
		if (this.transmissionMap && this.transmissionMap.isTexture) data.transmissionMap = this.transmissionMap.toJSON(meta).uuid;
		if (this.thickness !== void 0) data.thickness = this.thickness;
		if (this.thicknessMap && this.thicknessMap.isTexture) data.thicknessMap = this.thicknessMap.toJSON(meta).uuid;
		if (this.attenuationDistance !== void 0) data.attenuationDistance = this.attenuationDistance;
		if (this.attenuationColor !== void 0) data.attenuationColor = this.attenuationColor.getHex();
		if (this.size !== void 0) data.size = this.size;
		if (this.sizeAttenuation !== void 0) data.sizeAttenuation = this.sizeAttenuation;
		if (Array.isArray(this.clippingPlanes) && this.clippingPlanes.length > 0) data.clippingPlanes = this.clippingPlanes.map((plane) => plane.toJSON());
		if (this.rotation !== void 0) data.rotation = this.rotation;
		if (this.depthPacking !== void 0) data.depthPacking = this.depthPacking;
		if (this.linewidth !== void 0) data.linewidth = this.linewidth;
		if (this.linecap !== void 0) data.linecap = this.linecap;
		if (this.linejoin !== void 0) data.linejoin = this.linejoin;
		if (this.dashSize !== void 0) data.dashSize = this.dashSize;
		if (this.gapSize !== void 0) data.gapSize = this.gapSize;
		if (this.scale !== void 0) data.scale = this.scale;
		if (this.wireframe !== void 0) data.wireframe = this.wireframe;
		if (this.wireframeLinewidth !== void 0) data.wireframeLinewidth = this.wireframeLinewidth;
		if (this.wireframeLinecap !== void 0) data.wireframeLinecap = this.wireframeLinecap;
		if (this.wireframeLinejoin !== void 0) data.wireframeLinejoin = this.wireframeLinejoin;
		if (this.flatShading !== void 0) data.flatShading = this.flatShading;
		if (this.fog !== void 0) data.fog = this.fog;
		if (Object.keys(this.userData).length > 0) data.userData = this.userData;
		function extractFromCache(cache) {
			const values = [];
			for (const key in cache) {
				const data = cache[key];
				delete data.metadata;
				values.push(data);
			}
			return values;
		}
		if (isRootObject) {
			const textures = extractFromCache(meta.textures);
			const images = extractFromCache(meta.images);
			if (textures.length > 0) data.textures = textures;
			if (images.length > 0) data.images = images;
		}
		return data;
	}
	/**
	* Deserializes the material from the given JSON.
	*
	* @param {Object} json - The JSON holding the serialized material.
	* @param {Object<string,Texture>} textures - A dictionary holding textures referenced by the material.
	* @return {Material} A reference to this material.
	*/
	fromJSON(json, textures) {
		if (json.uuid !== void 0) this.uuid = json.uuid;
		if (json.name !== void 0) this.name = json.name;
		if (json.color !== void 0 && this.color !== void 0) this.color.setHex(json.color);
		if (json.roughness !== void 0) this.roughness = json.roughness;
		if (json.metalness !== void 0) this.metalness = json.metalness;
		if (json.sheen !== void 0) this.sheen = json.sheen;
		if (json.sheenColor !== void 0) this.sheenColor = new Color().setHex(json.sheenColor);
		if (json.sheenRoughness !== void 0) this.sheenRoughness = json.sheenRoughness;
		if (json.emissive !== void 0 && this.emissive !== void 0) this.emissive.setHex(json.emissive);
		if (json.specular !== void 0 && this.specular !== void 0) this.specular.setHex(json.specular);
		if (json.specularIntensity !== void 0) this.specularIntensity = json.specularIntensity;
		if (json.specularColor !== void 0 && this.specularColor !== void 0) this.specularColor.setHex(json.specularColor);
		if (json.shininess !== void 0) this.shininess = json.shininess;
		if (json.clearcoat !== void 0) this.clearcoat = json.clearcoat;
		if (json.clearcoatRoughness !== void 0) this.clearcoatRoughness = json.clearcoatRoughness;
		if (json.dispersion !== void 0) this.dispersion = json.dispersion;
		if (json.retroreflectivity !== void 0) this.retroreflectivity = json.retroreflectivity;
		if (json.iridescence !== void 0) this.iridescence = json.iridescence;
		if (json.iridescenceIOR !== void 0) this.iridescenceIOR = json.iridescenceIOR;
		if (json.iridescenceThicknessRange !== void 0) this.iridescenceThicknessRange = json.iridescenceThicknessRange;
		if (json.transmission !== void 0) this.transmission = json.transmission;
		if (json.thickness !== void 0) this.thickness = json.thickness;
		if (json.attenuationDistance !== void 0) this.attenuationDistance = json.attenuationDistance;
		if (json.attenuationColor !== void 0 && this.attenuationColor !== void 0) this.attenuationColor.setHex(json.attenuationColor);
		if (json.anisotropy !== void 0) this.anisotropy = json.anisotropy;
		if (json.anisotropyRotation !== void 0) this.anisotropyRotation = json.anisotropyRotation;
		if (json.fog !== void 0) this.fog = json.fog;
		if (json.flatShading !== void 0) this.flatShading = json.flatShading;
		if (json.blending !== void 0) this.blending = json.blending;
		if (json.combine !== void 0) this.combine = json.combine;
		if (json.side !== void 0) this.side = json.side;
		if (json.shadowSide !== void 0) this.shadowSide = json.shadowSide;
		if (json.opacity !== void 0) this.opacity = json.opacity;
		if (json.transparent !== void 0) this.transparent = json.transparent;
		if (json.alphaTest !== void 0) this.alphaTest = json.alphaTest;
		if (json.alphaHash !== void 0) this.alphaHash = json.alphaHash;
		if (json.depthFunc !== void 0) this.depthFunc = json.depthFunc;
		if (json.depthTest !== void 0) this.depthTest = json.depthTest;
		if (json.depthWrite !== void 0) this.depthWrite = json.depthWrite;
		if (json.colorWrite !== void 0) this.colorWrite = json.colorWrite;
		if (json.clippingPlanes !== void 0) this.clippingPlanes = json.clippingPlanes.map((plane) => new Plane().fromJSON(plane));
		if (json.clipIntersection !== void 0) this.clipIntersection = json.clipIntersection;
		if (json.clipShadows !== void 0) this.clipShadows = json.clipShadows;
		if (json.depthPacking !== void 0) this.depthPacking = json.depthPacking;
		if (json.blendSrc !== void 0) this.blendSrc = json.blendSrc;
		if (json.blendDst !== void 0) this.blendDst = json.blendDst;
		if (json.blendEquation !== void 0) this.blendEquation = json.blendEquation;
		if (json.blendSrcAlpha !== void 0) this.blendSrcAlpha = json.blendSrcAlpha;
		if (json.blendDstAlpha !== void 0) this.blendDstAlpha = json.blendDstAlpha;
		if (json.blendEquationAlpha !== void 0) this.blendEquationAlpha = json.blendEquationAlpha;
		if (json.blendColor !== void 0 && this.blendColor !== void 0) this.blendColor.setHex(json.blendColor);
		if (json.blendAlpha !== void 0) this.blendAlpha = json.blendAlpha;
		if (json.stencilWriteMask !== void 0) this.stencilWriteMask = json.stencilWriteMask;
		if (json.stencilFunc !== void 0) this.stencilFunc = json.stencilFunc;
		if (json.stencilRef !== void 0) this.stencilRef = json.stencilRef;
		if (json.stencilFuncMask !== void 0) this.stencilFuncMask = json.stencilFuncMask;
		if (json.stencilFail !== void 0) this.stencilFail = json.stencilFail;
		if (json.stencilZFail !== void 0) this.stencilZFail = json.stencilZFail;
		if (json.stencilZPass !== void 0) this.stencilZPass = json.stencilZPass;
		if (json.stencilWrite !== void 0) this.stencilWrite = json.stencilWrite;
		if (json.wireframe !== void 0) this.wireframe = json.wireframe;
		if (json.wireframeLinewidth !== void 0) this.wireframeLinewidth = json.wireframeLinewidth;
		if (json.wireframeLinecap !== void 0) this.wireframeLinecap = json.wireframeLinecap;
		if (json.wireframeLinejoin !== void 0) this.wireframeLinejoin = json.wireframeLinejoin;
		if (json.rotation !== void 0) this.rotation = json.rotation;
		if (json.linewidth !== void 0) this.linewidth = json.linewidth;
		if (json.linecap !== void 0) this.linecap = json.linecap;
		if (json.linejoin !== void 0) this.linejoin = json.linejoin;
		if (json.dashSize !== void 0) this.dashSize = json.dashSize;
		if (json.gapSize !== void 0) this.gapSize = json.gapSize;
		if (json.scale !== void 0) this.scale = json.scale;
		if (json.polygonOffset !== void 0) this.polygonOffset = json.polygonOffset;
		if (json.polygonOffsetFactor !== void 0) this.polygonOffsetFactor = json.polygonOffsetFactor;
		if (json.polygonOffsetUnits !== void 0) this.polygonOffsetUnits = json.polygonOffsetUnits;
		if (json.dithering !== void 0) this.dithering = json.dithering;
		if (json.alphaToCoverage !== void 0) this.alphaToCoverage = json.alphaToCoverage;
		if (json.premultipliedAlpha !== void 0) this.premultipliedAlpha = json.premultipliedAlpha;
		if (json.forceSinglePass !== void 0) this.forceSinglePass = json.forceSinglePass;
		if (json.allowOverride !== void 0) this.allowOverride = json.allowOverride;
		if (json.visible !== void 0) this.visible = json.visible;
		if (json.toneMapped !== void 0) this.toneMapped = json.toneMapped;
		if (json.userData !== void 0) this.userData = json.userData;
		if (json.vertexColors !== void 0) {
			if (typeof json.vertexColors === "number") this.vertexColors = json.vertexColors > 0;
			else this.vertexColors = json.vertexColors;
		}
		if (json.size !== void 0) this.size = json.size;
		if (json.sizeAttenuation !== void 0) this.sizeAttenuation = json.sizeAttenuation;
		if (json.map !== void 0) this.map = textures[json.map] || null;
		if (json.matcap !== void 0) this.matcap = textures[json.matcap] || null;
		if (json.alphaMap !== void 0) this.alphaMap = textures[json.alphaMap] || null;
		if (json.bumpMap !== void 0) this.bumpMap = textures[json.bumpMap] || null;
		if (json.bumpScale !== void 0) this.bumpScale = json.bumpScale;
		if (json.normalMap !== void 0) this.normalMap = textures[json.normalMap] || null;
		if (json.normalMapType !== void 0) this.normalMapType = json.normalMapType;
		if (json.normalScale !== void 0) {
			let normalScale = json.normalScale;
			if (Array.isArray(normalScale) === false) normalScale = [normalScale, normalScale];
			this.normalScale = new Vector2().fromArray(normalScale);
		}
		if (json.displacementMap !== void 0) this.displacementMap = textures[json.displacementMap] || null;
		if (json.displacementScale !== void 0) this.displacementScale = json.displacementScale;
		if (json.displacementBias !== void 0) this.displacementBias = json.displacementBias;
		if (json.roughnessMap !== void 0) this.roughnessMap = textures[json.roughnessMap] || null;
		if (json.metalnessMap !== void 0) this.metalnessMap = textures[json.metalnessMap] || null;
		if (json.emissiveMap !== void 0) this.emissiveMap = textures[json.emissiveMap] || null;
		if (json.emissiveIntensity !== void 0) this.emissiveIntensity = json.emissiveIntensity;
		if (json.specularMap !== void 0) this.specularMap = textures[json.specularMap] || null;
		if (json.specularIntensityMap !== void 0) this.specularIntensityMap = textures[json.specularIntensityMap] || null;
		if (json.specularColorMap !== void 0) this.specularColorMap = textures[json.specularColorMap] || null;
		if (json.envMap !== void 0) this.envMap = textures[json.envMap] || null;
		if (json.envMapRotation !== void 0) this.envMapRotation.fromArray(json.envMapRotation);
		if (json.envMapIntensity !== void 0) this.envMapIntensity = json.envMapIntensity;
		if (json.reflectivity !== void 0) this.reflectivity = json.reflectivity;
		if (json.refractionRatio !== void 0) this.refractionRatio = json.refractionRatio;
		if (json.lightMap !== void 0) this.lightMap = textures[json.lightMap] || null;
		if (json.lightMapIntensity !== void 0) this.lightMapIntensity = json.lightMapIntensity;
		if (json.aoMap !== void 0) this.aoMap = textures[json.aoMap] || null;
		if (json.aoMapIntensity !== void 0) this.aoMapIntensity = json.aoMapIntensity;
		if (json.gradientMap !== void 0) this.gradientMap = textures[json.gradientMap] || null;
		if (json.clearcoatMap !== void 0) this.clearcoatMap = textures[json.clearcoatMap] || null;
		if (json.clearcoatRoughnessMap !== void 0) this.clearcoatRoughnessMap = textures[json.clearcoatRoughnessMap] || null;
		if (json.clearcoatNormalMap !== void 0) this.clearcoatNormalMap = textures[json.clearcoatNormalMap] || null;
		if (json.clearcoatNormalScale !== void 0) this.clearcoatNormalScale = new Vector2().fromArray(json.clearcoatNormalScale);
		if (json.iridescenceMap !== void 0) this.iridescenceMap = textures[json.iridescenceMap] || null;
		if (json.iridescenceThicknessMap !== void 0) this.iridescenceThicknessMap = textures[json.iridescenceThicknessMap] || null;
		if (json.transmissionMap !== void 0) this.transmissionMap = textures[json.transmissionMap] || null;
		if (json.thicknessMap !== void 0) this.thicknessMap = textures[json.thicknessMap] || null;
		if (json.anisotropyMap !== void 0) this.anisotropyMap = textures[json.anisotropyMap] || null;
		if (json.sheenColorMap !== void 0) this.sheenColorMap = textures[json.sheenColorMap] || null;
		if (json.sheenRoughnessMap !== void 0) this.sheenRoughnessMap = textures[json.sheenRoughnessMap] || null;
		return this;
	}
	/**
	* Returns a new material with copied values from this instance.
	*
	* @return {Material} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Copies the values of the given material to this instance.
	*
	* @param {Material} source - The material to copy.
	* @return {Material} A reference to this instance.
	*/
	copy(source) {
		this.name = source.name;
		this.blending = source.blending;
		this.side = source.side;
		this.vertexColors = source.vertexColors;
		this.opacity = source.opacity;
		this.transparent = source.transparent;
		this.blendSrc = source.blendSrc;
		this.blendDst = source.blendDst;
		this.blendEquation = source.blendEquation;
		this.blendSrcAlpha = source.blendSrcAlpha;
		this.blendDstAlpha = source.blendDstAlpha;
		this.blendEquationAlpha = source.blendEquationAlpha;
		this.blendColor.copy(source.blendColor);
		this.blendAlpha = source.blendAlpha;
		this.depthFunc = source.depthFunc;
		this.depthTest = source.depthTest;
		this.depthWrite = source.depthWrite;
		this.stencilWriteMask = source.stencilWriteMask;
		this.stencilFunc = source.stencilFunc;
		this.stencilRef = source.stencilRef;
		this.stencilFuncMask = source.stencilFuncMask;
		this.stencilFail = source.stencilFail;
		this.stencilZFail = source.stencilZFail;
		this.stencilZPass = source.stencilZPass;
		this.stencilWrite = source.stencilWrite;
		const srcPlanes = source.clippingPlanes;
		let dstPlanes = null;
		if (srcPlanes !== null) {
			const n = srcPlanes.length;
			dstPlanes = new Array(n);
			for (let i = 0; i !== n; ++i) dstPlanes[i] = srcPlanes[i].clone();
		}
		this.clippingPlanes = dstPlanes;
		this.clipIntersection = source.clipIntersection;
		this.clipShadows = source.clipShadows;
		this.shadowSide = source.shadowSide;
		this.colorWrite = source.colorWrite;
		this.precision = source.precision;
		this.polygonOffset = source.polygonOffset;
		this.polygonOffsetFactor = source.polygonOffsetFactor;
		this.polygonOffsetUnits = source.polygonOffsetUnits;
		this.dithering = source.dithering;
		this.alphaTest = source.alphaTest;
		this.alphaHash = source.alphaHash;
		this.alphaToCoverage = source.alphaToCoverage;
		this.premultipliedAlpha = source.premultipliedAlpha;
		this.forceSinglePass = source.forceSinglePass;
		this.allowOverride = source.allowOverride;
		this.visible = source.visible;
		this.toneMapped = source.toneMapped;
		this.userData = JSON.parse(JSON.stringify(source.userData));
		return this;
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*
	* @fires Material#dispose
	*/
	dispose() {
		/**
		* Fires when the material has been disposed of.
		*
		* @event Material#dispose
		* @type {Object}
		*/
		this.dispatchEvent({ type: "dispose" });
	}
	/**
	* Setting this property to `true` indicates the engine the material
	* needs to be recompiled.
	*
	* @type {boolean}
	* @default false
	* @param {boolean} value
	*/
	set needsUpdate(value) {
		if (value === true) this.version++;
	}
};
/**
* A material for rendering instances of {@link Sprite}.
*
* ```js
* const map = new THREE.TextureLoader().load( 'textures/sprite.png' );
* const material = new THREE.SpriteMaterial( { map: map, color: 0xffffff } );
*
* const sprite = new THREE.Sprite( material );
* sprite.scale.set(200, 200, 1)
* scene.add( sprite );
* ```
*
* @augments Material
*/
var SpriteMaterial = class extends Material {
	/**
	* Constructs a new sprite material.
	*
	* @param {Object} [parameters] - An object with one or more properties
	* defining the material's appearance. Any property of the material
	* (including any property from inherited materials) can be passed
	* in here. Color values can be passed any type of value accepted
	* by {@link Color#set}.
	*/
	constructor(parameters) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isSpriteMaterial = true;
		this.type = "SpriteMaterial";
		/**
		* Color of the material.
		*
		* @type {Color}
		* @default (1,1,1)
		*/
		this.color = new Color(0xffffff);
		/**
		* The color map. May optionally include an alpha channel, typically combined
		* with {@link Material#transparent} or {@link Material#alphaTest}. The texture map
		* color is modulated by the diffuse `color`.
		*
		* `map` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `map` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.map = null;
		/**
		* The alpha map is a grayscale texture that controls the opacity across the
		* surface (black: fully transparent; white: fully opaque).
		*
		* Only the color of the texture is used, ignoring the alpha channel if one
		* exists. For RGB and RGBA textures, the renderer will use the green channel
		* when sampling this texture due to the extra bit of precision provided for
		* green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and
		* luminance/alpha textures will also still work as expected.
		*
		* `alphaMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.alphaMap = null;
		/**
		* The rotation of the sprite in radians.
		*
		* @type {number}
		* @default 0
		*/
		this.rotation = 0;
		/**
		* Specifies whether size of the sprite is attenuated by the camera depth (perspective camera only).
		*
		* @type {boolean}
		* @default true
		*/
		this.sizeAttenuation = true;
		/**
		* Overwritten since sprite materials are transparent
		* by default.
		*
		* @type {boolean}
		* @default true
		*/
		this.transparent = true;
		/**
		* Whether the material is affected by fog or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.fog = true;
		this.setValues(parameters);
	}
	copy(source) {
		super.copy(source);
		this.color.copy(source.color);
		this.map = source.map;
		this.alphaMap = source.alphaMap;
		this.rotation = source.rotation;
		this.sizeAttenuation = source.sizeAttenuation;
		this.fog = source.fog;
		return this;
	}
};
let _geometry;
const _intersectPoint = /*@__PURE__*/ new Vector3();
const _worldScale = /*@__PURE__*/ new Vector3();
const _mvPosition = /*@__PURE__*/ new Vector3();
const _alignedPosition = /*@__PURE__*/ new Vector2();
const _rotatedPosition = /*@__PURE__*/ new Vector2();
const _viewWorldMatrix = /*@__PURE__*/ new Matrix4();
const _vA$1 = /*@__PURE__*/ new Vector3();
const _vB$1 = /*@__PURE__*/ new Vector3();
const _vC$1 = /*@__PURE__*/ new Vector3();
const _uvA = /*@__PURE__*/ new Vector2();
const _uvB = /*@__PURE__*/ new Vector2();
const _uvC = /*@__PURE__*/ new Vector2();
/**
* A sprite is a plane that always faces towards the camera, generally with a
* partially transparent texture applied.
*
* Sprites do not cast shadows, setting {@link Object3D#castShadow} to `true` will
* have no effect.
*
* ```js
* const map = new THREE.TextureLoader().load( 'sprite.png' );
* const material = new THREE.SpriteMaterial( { map: map } );
*
* const sprite = new THREE.Sprite( material );
* scene.add( sprite );
* ```
*
* @augments Object3D
*/
var Sprite = class extends Object3D {
	/**
	* Constructs a new sprite.
	*
	* @param {(SpriteMaterial|SpriteNodeMaterial)} [material] - The sprite material.
	*/
	constructor(material = new SpriteMaterial()) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isSprite = true;
		this.type = "Sprite";
		if (_geometry === void 0) {
			_geometry = new BufferGeometry();
			const interleavedBuffer = new InterleavedBuffer(new Float32Array([
				-.5,
				-.5,
				0,
				0,
				0,
				.5,
				-.5,
				0,
				1,
				0,
				.5,
				.5,
				0,
				1,
				1,
				-.5,
				.5,
				0,
				0,
				1
			]), 5);
			_geometry.setIndex([
				0,
				1,
				2,
				0,
				2,
				3
			]);
			_geometry.setAttribute("position", new InterleavedBufferAttribute(interleavedBuffer, 3, 0, false));
			_geometry.setAttribute("uv", new InterleavedBufferAttribute(interleavedBuffer, 2, 3, false));
		}
		/**
		* The sprite geometry.
		*
		* @type {BufferGeometry}
		*/
		this.geometry = _geometry;
		/**
		* The sprite material.
		*
		* @type {(SpriteMaterial|SpriteNodeMaterial)}
		*/
		this.material = material;
		/**
		* The sprite's anchor point, and the point around which the sprite rotates.
		* A value of `(0.5, 0.5)` corresponds to the midpoint of the sprite. A value
		* of `(0, 0)` corresponds to the lower left corner of the sprite.
		*
		* @type {Vector2}
		* @default (0.5,0.5)
		*/
		this.center = new Vector2(.5, .5);
		/**
		* The number of instances of this sprite.
		* Can only be used with {@link WebGPURenderer}.
		*
		* @type {number}
		* @default 1
		*/
		this.count = 1;
	}
	/**
	* Returns `true` if this sprite intersects the given frustum.
	*
	* @param {Frustum|FrustumArray} frustum - The frustum to test.
	* @return {boolean} Whether this sprite intersects the given frustum or not.
	*/
	intersectsFrustum(frustum) {
		return frustum.intersectsSprite(this);
	}
	/**
	* Computes intersection points between a casted ray and this sprite.
	*
	* @param {Raycaster} raycaster - The raycaster.
	* @param {Array<Object>} intersects - The target array that holds the intersection points.
	*/
	raycast(raycaster, intersects) {
		if (raycaster.camera === null) error("Sprite: \"Raycaster.camera\" needs to be set in order to raycast against sprites.");
		_worldScale.setFromMatrixScale(this.matrixWorld);
		_viewWorldMatrix.copy(raycaster.camera.matrixWorld);
		this.modelViewMatrix.multiplyMatrices(raycaster.camera.matrixWorldInverse, this.matrixWorld);
		_mvPosition.setFromMatrixPosition(this.modelViewMatrix);
		if (raycaster.camera.isPerspectiveCamera && this.material.sizeAttenuation === false) _worldScale.multiplyScalar(-_mvPosition.z);
		const rotation = this.material.rotation;
		let sin, cos;
		if (rotation !== 0) {
			cos = Math.cos(rotation);
			sin = Math.sin(rotation);
		}
		const center = this.center;
		transformVertex(_vA$1.set(-.5, -.5, 0), _mvPosition, center, _worldScale, sin, cos);
		transformVertex(_vB$1.set(.5, -.5, 0), _mvPosition, center, _worldScale, sin, cos);
		transformVertex(_vC$1.set(.5, .5, 0), _mvPosition, center, _worldScale, sin, cos);
		_uvA.set(0, 0);
		_uvB.set(1, 0);
		_uvC.set(1, 1);
		let intersect = raycaster.ray.intersectTriangle(_vA$1, _vB$1, _vC$1, false, _intersectPoint);
		if (intersect === null) {
			transformVertex(_vB$1.set(-.5, .5, 0), _mvPosition, center, _worldScale, sin, cos);
			_uvB.set(0, 1);
			intersect = raycaster.ray.intersectTriangle(_vA$1, _vC$1, _vB$1, false, _intersectPoint);
			if (intersect === null) return;
		}
		const distance = raycaster.ray.origin.distanceTo(_intersectPoint);
		if (distance < raycaster.near || distance > raycaster.far) return;
		intersects.push({
			distance,
			point: _intersectPoint.clone(),
			uv: Triangle.getInterpolation(_intersectPoint, _vA$1, _vB$1, _vC$1, _uvA, _uvB, _uvC, new Vector2()),
			face: null,
			object: this
		});
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		if (source.center !== void 0) this.center.copy(source.center);
		this.material = source.material;
		return this;
	}
};
function transformVertex(vertexPosition, mvPosition, center, scale, sin, cos) {
	_alignedPosition.subVectors(vertexPosition, center).addScalar(.5).multiply(scale);
	if (sin !== void 0) {
		_rotatedPosition.x = cos * _alignedPosition.x - sin * _alignedPosition.y;
		_rotatedPosition.y = sin * _alignedPosition.x + cos * _alignedPosition.y;
	} else _rotatedPosition.copy(_alignedPosition);
	vertexPosition.copy(mvPosition);
	vertexPosition.x += _rotatedPosition.x;
	vertexPosition.y += _rotatedPosition.y;
	vertexPosition.applyMatrix4(_viewWorldMatrix);
}
const _vector$7 = /*@__PURE__*/ new Vector3();
const _segCenter = /*@__PURE__*/ new Vector3();
const _segDir = /*@__PURE__*/ new Vector3();
const _diff = /*@__PURE__*/ new Vector3();
/**
* A ray that emits from an origin in a certain direction. The class is used by
* {@link Raycaster} to assist with raycasting. Raycasting is used for
* mouse picking (working out what objects in the 3D space the mouse is over)
* amongst other things.
*/
var Ray = class {
	/**
	* Constructs a new ray.
	*
	* @param {Vector3} [origin=(0,0,0)] - The origin of the ray.
	* @param {Vector3} [direction=(0,0,-1)] - The (normalized) direction of the ray.
	*/
	constructor(origin = new Vector3(), direction = new Vector3(0, 0, -1)) {
		/**
		* The origin of the ray.
		*
		* @type {Vector3}
		*/
		this.origin = origin;
		/**
		* The (normalized) direction of the ray.
		*
		* @type {Vector3}
		*/
		this.direction = direction;
	}
	/**
	* Sets the ray's components by copying the given values.
	*
	* @param {Vector3} origin - The origin.
	* @param {Vector3} direction - The direction.
	* @return {Ray} A reference to this ray.
	*/
	set(origin, direction) {
		this.origin.copy(origin);
		this.direction.copy(direction);
		return this;
	}
	/**
	* Copies the values of the given ray to this instance.
	*
	* @param {Ray} ray - The ray to copy.
	* @return {Ray} A reference to this ray.
	*/
	copy(ray) {
		this.origin.copy(ray.origin);
		this.direction.copy(ray.direction);
		return this;
	}
	/**
	* Returns a vector that is located at a given distance along this ray.
	*
	* @param {number} t - The distance along the ray to retrieve a position for.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} A position on the ray.
	*/
	at(t, target) {
		return target.copy(this.origin).addScaledVector(this.direction, t);
	}
	/**
	* Adjusts the direction of the ray to point at the given vector in world space.
	*
	* @param {Vector3} v - The target position.
	* @return {Ray} A reference to this ray.
	*/
	lookAt(v) {
		this.direction.copy(v).sub(this.origin).normalize();
		return this;
	}
	/**
	* Shift the origin of this ray along its direction by the given distance.
	*
	* @param {number} t - The distance along the ray to interpolate.
	* @return {Ray} A reference to this ray.
	*/
	recast(t) {
		this.origin.copy(this.at(t, _vector$7));
		return this;
	}
	/**
	* Returns the point along this ray that is closest to the given point.
	*
	* @param {Vector3} point - A point in 3D space to get the closet location on the ray for.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {Vector3} The closest point on this ray.
	*/
	closestPointToPoint(point, target) {
		target.subVectors(point, this.origin);
		const directionDistance = target.dot(this.direction);
		if (directionDistance < 0) return target.copy(this.origin);
		return target.copy(this.origin).addScaledVector(this.direction, directionDistance);
	}
	/**
	* Returns the distance of the closest approach between this ray and the given point.
	*
	* @param {Vector3} point - A point in 3D space to compute the distance to.
	* @return {number} The distance.
	*/
	distanceToPoint(point) {
		return Math.sqrt(this.distanceSqToPoint(point));
	}
	/**
	* Returns the squared distance of the closest approach between this ray and the given point.
	*
	* @param {Vector3} point - A point in 3D space to compute the distance to.
	* @return {number} The squared distance.
	*/
	distanceSqToPoint(point) {
		const directionDistance = _vector$7.subVectors(point, this.origin).dot(this.direction);
		if (directionDistance < 0) return this.origin.distanceToSquared(point);
		_vector$7.copy(this.origin).addScaledVector(this.direction, directionDistance);
		return _vector$7.distanceToSquared(point);
	}
	/**
	* Returns the squared distance between this ray and the given line segment.
	*
	* @param {Vector3} v0 - The start point of the line segment.
	* @param {Vector3} v1 - The end point of the line segment.
	* @param {Vector3} [optionalPointOnRay] - When provided, it receives the point on this ray that is closest to the segment.
	* @param {Vector3} [optionalPointOnSegment] - When provided, it receives the point on the line segment that is closest to this ray.
	* @return {number} The squared distance.
	*/
	distanceSqToSegment(v0, v1, optionalPointOnRay, optionalPointOnSegment) {
		_segCenter.copy(v0).add(v1).multiplyScalar(.5);
		_segDir.copy(v1).sub(v0).normalize();
		_diff.copy(this.origin).sub(_segCenter);
		const segExtent = v0.distanceTo(v1) * .5;
		const a01 = -this.direction.dot(_segDir);
		const b0 = _diff.dot(this.direction);
		const b1 = -_diff.dot(_segDir);
		const c = _diff.lengthSq();
		const det = Math.abs(1 - a01 * a01);
		let s0, s1, sqrDist, extDet;
		if (det > 0) {
			s0 = a01 * b1 - b0;
			s1 = a01 * b0 - b1;
			extDet = segExtent * det;
			if (s0 >= 0) {
				if (s1 >= -extDet) {
					if (s1 <= extDet) {
						const invDet = 1 / det;
						s0 *= invDet;
						s1 *= invDet;
						sqrDist = s0 * (s0 + a01 * s1 + 2 * b0) + s1 * (a01 * s0 + s1 + 2 * b1) + c;
					} else {
						s1 = segExtent;
						s0 = Math.max(0, -(a01 * s1 + b0));
						sqrDist = -s0 * s0 + s1 * (s1 + 2 * b1) + c;
					}
				} else {
					s1 = -segExtent;
					s0 = Math.max(0, -(a01 * s1 + b0));
					sqrDist = -s0 * s0 + s1 * (s1 + 2 * b1) + c;
				}
			} else if (s1 <= -extDet) {
				s0 = Math.max(0, -(-a01 * segExtent + b0));
				s1 = s0 > 0 ? -segExtent : Math.min(Math.max(-segExtent, -b1), segExtent);
				sqrDist = -s0 * s0 + s1 * (s1 + 2 * b1) + c;
			} else if (s1 <= extDet) {
				s0 = 0;
				s1 = Math.min(Math.max(-segExtent, -b1), segExtent);
				sqrDist = s1 * (s1 + 2 * b1) + c;
			} else {
				s0 = Math.max(0, -(a01 * segExtent + b0));
				s1 = s0 > 0 ? segExtent : Math.min(Math.max(-segExtent, -b1), segExtent);
				sqrDist = -s0 * s0 + s1 * (s1 + 2 * b1) + c;
			}
		} else {
			s1 = a01 > 0 ? -segExtent : segExtent;
			s0 = Math.max(0, -(a01 * s1 + b0));
			sqrDist = -s0 * s0 + s1 * (s1 + 2 * b1) + c;
		}
		if (optionalPointOnRay) optionalPointOnRay.copy(this.origin).addScaledVector(this.direction, s0);
		if (optionalPointOnSegment) optionalPointOnSegment.copy(_segCenter).addScaledVector(_segDir, s1);
		return sqrDist;
	}
	/**
	* Intersects this ray with the given sphere, returning the intersection
	* point or `null` if there is no intersection.
	*
	* @param {Sphere} sphere - The sphere to intersect.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The intersection point.
	*/
	intersectSphere(sphere, target) {
		if (sphere.radius < 0) return null;
		_vector$7.subVectors(sphere.center, this.origin);
		const tca = _vector$7.dot(this.direction);
		const d2 = _vector$7.dot(_vector$7) - tca * tca;
		const radius2 = sphere.radius * sphere.radius;
		if (d2 > radius2) return null;
		const thc = Math.sqrt(radius2 - d2);
		const t0 = tca - thc;
		const t1 = tca + thc;
		if (t1 < 0) return null;
		if (t0 < 0) return this.at(t1, target);
		return this.at(t0, target);
	}
	/**
	* Returns `true` if this ray intersects with the given sphere.
	*
	* @param {Sphere} sphere - The sphere to intersect.
	* @return {boolean} Whether this ray intersects with the given sphere or not.
	*/
	intersectsSphere(sphere) {
		if (sphere.radius < 0) return false;
		return this.distanceSqToPoint(sphere.center) <= sphere.radius * sphere.radius;
	}
	/**
	* Computes the distance from the ray's origin to the given plane. Returns `null` if the ray
	* does not intersect with the plane.
	*
	* @param {Plane} plane - The plane to compute the distance to.
	* @return {?number} Whether this ray intersects with the given sphere or not.
	*/
	distanceToPlane(plane) {
		const denominator = plane.normal.dot(this.direction);
		if (denominator === 0) {
			if (plane.distanceToPoint(this.origin) === 0) return 0;
			return null;
		}
		const t = -(this.origin.dot(plane.normal) + plane.constant) / denominator;
		return t >= 0 ? t : null;
	}
	/**
	* Intersects this ray with the given plane, returning the intersection
	* point or `null` if there is no intersection.
	*
	* @param {Plane} plane - The plane to intersect.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The intersection point.
	*/
	intersectPlane(plane, target) {
		const t = this.distanceToPlane(plane);
		if (t === null) return null;
		return this.at(t, target);
	}
	/**
	* Returns `true` if this ray intersects with the given plane.
	*
	* @param {Plane} plane - The plane to intersect.
	* @return {boolean} Whether this ray intersects with the given plane or not.
	*/
	intersectsPlane(plane) {
		const distToPoint = plane.distanceToPoint(this.origin);
		if (distToPoint === 0) return true;
		if (plane.normal.dot(this.direction) * distToPoint < 0) return true;
		return false;
	}
	/**
	* Intersects this ray with the given bounding box, returning the intersection
	* point or `null` if there is no intersection.
	*
	* @param {Box3} box - The box to intersect.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The intersection point.
	*/
	intersectBox(box, target) {
		let tmin, tmax, tymin, tymax, tzmin, tzmax;
		const invdirx = 1 / this.direction.x, invdiry = 1 / this.direction.y, invdirz = 1 / this.direction.z;
		const origin = this.origin;
		if (invdirx >= 0) {
			tmin = (box.min.x - origin.x) * invdirx;
			tmax = (box.max.x - origin.x) * invdirx;
		} else {
			tmin = (box.max.x - origin.x) * invdirx;
			tmax = (box.min.x - origin.x) * invdirx;
		}
		if (invdiry >= 0) {
			tymin = (box.min.y - origin.y) * invdiry;
			tymax = (box.max.y - origin.y) * invdiry;
		} else {
			tymin = (box.max.y - origin.y) * invdiry;
			tymax = (box.min.y - origin.y) * invdiry;
		}
		if (tmin > tymax || tymin > tmax) return null;
		if (tymin > tmin || isNaN(tmin)) tmin = tymin;
		if (tymax < tmax || isNaN(tmax)) tmax = tymax;
		if (invdirz >= 0) {
			tzmin = (box.min.z - origin.z) * invdirz;
			tzmax = (box.max.z - origin.z) * invdirz;
		} else {
			tzmin = (box.max.z - origin.z) * invdirz;
			tzmax = (box.min.z - origin.z) * invdirz;
		}
		if (tmin > tzmax || tzmin > tmax) return null;
		if (tzmin > tmin || tmin !== tmin) tmin = tzmin;
		if (tzmax < tmax || tmax !== tmax) tmax = tzmax;
		if (tmax < 0) return null;
		return this.at(tmin >= 0 ? tmin : tmax, target);
	}
	/**
	* Returns `true` if this ray intersects with the given box.
	*
	* @param {Box3} box - The box to intersect.
	* @return {boolean} Whether this ray intersects with the given box or not.
	*/
	intersectsBox(box) {
		return this.intersectBox(box, _vector$7) !== null;
	}
	/**
	* Intersects this ray with the given triangle, returning the intersection
	* point or `null` if there is no intersection.
	*
	* @param {Vector3} a - The first vertex of the triangle.
	* @param {Vector3} b - The second vertex of the triangle.
	* @param {Vector3} c - The third vertex of the triangle.
	* @param {boolean} backfaceCulling - Whether to use backface culling or not.
	* @param {Vector3} target - The target vector that is used to store the method's result.
	* @return {?Vector3} The intersection point.
	*/
	intersectTriangle(a, b, c, backfaceCulling, target) {
		const origin = this.origin;
		const direction = this.direction;
		const dx = direction.x;
		const dy = direction.y;
		const dz = direction.z;
		const aox = a.x - origin.x, aoy = a.y - origin.y, aoz = a.z - origin.z;
		const box = b.x - origin.x, boy = b.y - origin.y, boz = b.z - origin.z;
		const cox = c.x - origin.x, coy = c.y - origin.y, coz = c.z - origin.z;
		const adx = Math.abs(dx), ady = Math.abs(dy), adz = Math.abs(dz);
		let dkx, dky, dkz;
		let akx, aky, akz, bkx, bky, bkz, ckx, cky, ckz;
		if (adx >= ady && adx >= adz) {
			dkz = dx;
			akz = aox;
			bkz = box;
			ckz = cox;
			if (dx >= 0) {
				dkx = dy;
				dky = dz;
				akx = aoy;
				aky = aoz;
				bkx = boy;
				bky = boz;
				ckx = coy;
				cky = coz;
			} else {
				dkx = dz;
				dky = dy;
				akx = aoz;
				aky = aoy;
				bkx = boz;
				bky = boy;
				ckx = coz;
				cky = coy;
			}
		} else if (ady >= adz) {
			dkz = dy;
			akz = aoy;
			bkz = boy;
			ckz = coy;
			if (dy >= 0) {
				dkx = dz;
				dky = dx;
				akx = aoz;
				aky = aox;
				bkx = boz;
				bky = box;
				ckx = coz;
				cky = cox;
			} else {
				dkx = dx;
				dky = dz;
				akx = aox;
				aky = aoz;
				bkx = box;
				bky = boz;
				ckx = cox;
				cky = coz;
			}
		} else {
			dkz = dz;
			akz = aoz;
			bkz = boz;
			ckz = coz;
			if (dz >= 0) {
				dkx = dx;
				dky = dy;
				akx = aox;
				aky = aoy;
				bkx = box;
				bky = boy;
				ckx = cox;
				cky = coy;
			} else {
				dkx = dy;
				dky = dx;
				akx = aoy;
				aky = aox;
				bkx = boy;
				bky = box;
				ckx = coy;
				cky = cox;
			}
		}
		if (dkz === 0) return null;
		const sx = dkx / dkz, sy = dky / dkz, sz = 1 / dkz;
		const ax = akx - sx * akz, ay = aky - sy * akz;
		const bx = bkx - sx * bkz, by = bky - sy * bkz;
		const cx = ckx - sx * ckz, cy = cky - sy * ckz;
		const u = cx * by - cy * bx;
		const v = ax * cy - ay * cx;
		const w = bx * ay - by * ax;
		if (backfaceCulling) {
			if (u < 0 || v < 0 || w < 0) return null;
		} else if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) return null;
		const det = u + v + w;
		if (det === 0) return null;
		const tScaled = sz * (u * akz + v * bkz + w * ckz);
		if (det > 0 ? tScaled < 0 : tScaled > 0) return null;
		return this.at(tScaled / det, target);
	}
	/**
	* Transforms this ray with the given 4x4 transformation matrix.
	*
	* @param {Matrix4} matrix4 - The transformation matrix.
	* @return {Ray} A reference to this ray.
	*/
	applyMatrix4(matrix4) {
		this.origin.applyMatrix4(matrix4);
		this.direction.transformDirection(matrix4);
		return this;
	}
	/**
	* Returns `true` if this ray is equal with the given one.
	*
	* @param {Ray} ray - The ray to test for equality.
	* @return {boolean} Whether this ray is equal with the given one.
	*/
	equals(ray) {
		return ray.origin.equals(this.origin) && ray.direction.equals(this.direction);
	}
	/**
	* Returns a new ray with copied values from this instance.
	*
	* @return {Ray} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
};
/**
* A material for drawing geometries in a simple shaded (flat or wireframe) way.
*
* This material is not affected by lights.
*
* @augments Material
* @demo scenes/material-browser.html#MeshBasicMaterial
*/
var MeshBasicMaterial = class extends Material {
	/**
	* Constructs a new mesh basic material.
	*
	* @param {Object} [parameters] - An object with one or more properties
	* defining the material's appearance. Any property of the material
	* (including any property from inherited materials) can be passed
	* in here. Color values can be passed any type of value accepted
	* by {@link Color#set}.
	*/
	constructor(parameters) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isMeshBasicMaterial = true;
		this.type = "MeshBasicMaterial";
		/**
		* Color of the material.
		*
		* @type {Color}
		* @default (1,1,1)
		*/
		this.color = new Color(0xffffff);
		/**
		* The color map. May optionally include an alpha channel, typically combined
		* with {@link Material#transparent} or {@link Material#alphaTest}. The texture map
		* color is modulated by the diffuse `color`.
		*
		* `map` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `map` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.map = null;
		/**
		* The light map. Requires a second set of UVs.
		*
		* `lightMap` represents pre-baked illuminance data, and the texture must be assigned
		* a {@link Texture#colorSpace}. Most `lightMap` textures set
		* `texture.colorSpace = LinearSRGBColorSpace` and use float-type formats
		* such as `.exr` or `.hdr`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.lightMap = null;
		/**
		* Intensity of the baked light.
		*
		* @type {number}
		* @default 1
		*/
		this.lightMapIntensity = 1;
		/**
		* The red channel of this texture is used as the ambient occlusion map.
		* Requires a second set of UVs.
		*
		* `aoMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.aoMap = null;
		/**
		* Intensity of the ambient occlusion effect. Range is `[0,1]`, where `0`
		* disables ambient occlusion. Where intensity is `1` and the AO map's
		* red channel is also `1`, ambient light is fully occluded on a surface.
		*
		* @type {number}
		* @default 1
		*/
		this.aoMapIntensity = 1;
		/**
		* Specular map used by the material.
		*
		* `specularMap` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `specularMap` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.specularMap = null;
		/**
		* The alpha map is a grayscale texture that controls the opacity across the
		* surface (black: fully transparent; white: fully opaque).
		*
		* Only the color of the texture is used, ignoring the alpha channel if one
		* exists. For RGB and RGBA textures, the renderer will use the green channel
		* when sampling this texture due to the extra bit of precision provided for
		* green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and
		* luminance/alpha textures will also still work as expected.
		*
		* `alphaMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.alphaMap = null;
		/**
		* The environment map.
		*
		* `envMap` represents luminance data, and the texture must be assigned
		* a {@link Texture#colorSpace}. Most `envMap` textures set
		* `texture.colorSpace = LinearSRGBColorSpace` and use float-type formats
		* such as `.exr` or `.hdr`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.envMap = null;
		/**
		* The rotation of the environment map in radians.
		*
		* @type {Euler}
		* @default (0,0,0)
		*/
		this.envMapRotation = new Euler();
		/**
		* How to combine the result of the surface's color with the environment map, if any.
		*
		* When set to `MixOperation`, the {@link MeshBasicMaterial#reflectivity} is used to
		* blend between the two colors.
		*
		* @type {(MultiplyOperation|MixOperation|AddOperation)}
		* @default MultiplyOperation
		*/
		this.combine = 0;
		/**
		* How much the environment map affects the surface.
		* The valid range is between `0` (no reflections) and `1` (full reflections).
		*
		* @type {number}
		* @default 1
		*/
		this.reflectivity = 1;
		/**
		* The index of refraction (IOR) of air (approximately 1) divided by the
		* index of refraction of the material. It is used with environment mapping
		* modes {@link CubeRefractionMapping} and {@link EquirectangularRefractionMapping}.
		* The refraction ratio should not exceed `1`.
		*
		* @type {number}
		* @default 0.98
		*/
		this.refractionRatio = .98;
		/**
		* Renders the geometry as a wireframe.
		*
		* @type {boolean}
		* @default false
		*/
		this.wireframe = false;
		/**
		* Controls the thickness of the wireframe.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {number}
		* @default 1
		*/
		this.wireframeLinewidth = 1;
		/**
		* Defines appearance of wireframe ends.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('round'|'bevel'|'miter')}
		* @default 'round'
		*/
		this.wireframeLinecap = "round";
		/**
		* Defines appearance of wireframe joints.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('round'|'bevel'|'miter')}
		* @default 'round'
		*/
		this.wireframeLinejoin = "round";
		/**
		* Whether the material is affected by fog or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.fog = true;
		this.setValues(parameters);
	}
	copy(source) {
		super.copy(source);
		this.color.copy(source.color);
		this.map = source.map;
		this.lightMap = source.lightMap;
		this.lightMapIntensity = source.lightMapIntensity;
		this.aoMap = source.aoMap;
		this.aoMapIntensity = source.aoMapIntensity;
		this.specularMap = source.specularMap;
		this.alphaMap = source.alphaMap;
		this.envMap = source.envMap;
		this.envMapRotation.copy(source.envMapRotation);
		this.combine = source.combine;
		this.reflectivity = source.reflectivity;
		this.refractionRatio = source.refractionRatio;
		this.wireframe = source.wireframe;
		this.wireframeLinewidth = source.wireframeLinewidth;
		this.wireframeLinecap = source.wireframeLinecap;
		this.wireframeLinejoin = source.wireframeLinejoin;
		this.fog = source.fog;
		return this;
	}
};
const _inverseMatrix$3 = /*@__PURE__*/ new Matrix4();
const _ray$3 = /*@__PURE__*/ new Ray();
const _sphere$6 = /*@__PURE__*/ new Sphere();
const _sphereHitAt = /*@__PURE__*/ new Vector3();
const _vA = /*@__PURE__*/ new Vector3();
const _vB = /*@__PURE__*/ new Vector3();
const _vC = /*@__PURE__*/ new Vector3();
const _tempA = /*@__PURE__*/ new Vector3();
const _morphA = /*@__PURE__*/ new Vector3();
const _intersectionPoint = /*@__PURE__*/ new Vector3();
const _intersectionPointWorld = /*@__PURE__*/ new Vector3();
/**
* Class representing triangular polygon mesh based objects.
*
* ```js
* const geometry = new THREE.BoxGeometry( 1, 1, 1 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const mesh = new THREE.Mesh( geometry, material );
* scene.add( mesh );
* ```
*
* @augments Object3D
*/
var Mesh = class extends Object3D {
	/**
	* Constructs a new mesh.
	*
	* @param {BufferGeometry} [geometry] - The mesh geometry.
	* @param {Material|Array<Material>} [material] - The mesh material.
	*/
	constructor(geometry = new BufferGeometry(), material = new MeshBasicMaterial()) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isMesh = true;
		this.type = "Mesh";
		/**
		* The mesh geometry.
		*
		* @type {BufferGeometry}
		*/
		this.geometry = geometry;
		/**
		* The mesh material.
		*
		* @type {Material|Array<Material>}
		* @default MeshBasicMaterial
		*/
		this.material = material;
		/**
		* A dictionary representing the morph targets in the geometry. The key is the
		* morph targets name, the value its attribute index. This member is `undefined`
		* by default and only set when morph targets are detected in the geometry.
		*
		* @type {Object<string,number>|undefined}
		* @default undefined
		*/
		this.morphTargetDictionary = void 0;
		/**
		* An array of weights typically in the range `[0,1]` that specify how much of the morph
		* is applied. This member is `undefined` by default and only set when morph targets are
		* detected in the geometry.
		*
		* @type {Array<number>|undefined}
		* @default undefined
		*/
		this.morphTargetInfluences = void 0;
		/**
		* The number of instances of this mesh.
		* Can only be used with {@link WebGPURenderer}.
		*
		* @type {number}
		* @default 1
		*/
		this.count = 1;
		this.updateMorphTargets();
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		if (source.morphTargetInfluences !== void 0) this.morphTargetInfluences = source.morphTargetInfluences.slice();
		if (source.morphTargetDictionary !== void 0) this.morphTargetDictionary = Object.assign({}, source.morphTargetDictionary);
		this.material = Array.isArray(source.material) ? source.material.slice() : source.material;
		this.geometry = source.geometry;
		return this;
	}
	/**
	* Sets the values of {@link Mesh#morphTargetDictionary} and {@link Mesh#morphTargetInfluences}
	* to make sure existing morph targets can influence this 3D object.
	*/
	updateMorphTargets() {
		const morphAttributes = this.geometry.morphAttributes;
		const keys = Object.keys(morphAttributes);
		if (keys.length > 0) {
			const morphAttribute = morphAttributes[keys[0]];
			if (morphAttribute !== void 0) {
				this.morphTargetInfluences = [];
				this.morphTargetDictionary = {};
				for (let m = 0, ml = morphAttribute.length; m < ml; m++) {
					const name = morphAttribute[m].name || String(m);
					this.morphTargetInfluences.push(0);
					this.morphTargetDictionary[name] = m;
				}
			}
		}
	}
	/**
	* Returns the local-space position of the vertex at the given index, taking into
	* account the current animation state of both morph targets and skinning.
	*
	* @param {number} index - The vertex index.
	* @param {Vector3} target - The target object that is used to store the method's result.
	* @return {Vector3} The vertex position in local space.
	*/
	getVertexPosition(index, target) {
		const geometry = this.geometry;
		const position = geometry.attributes.position;
		const morphPosition = geometry.morphAttributes.position;
		const morphTargetsRelative = geometry.morphTargetsRelative;
		target.fromBufferAttribute(position, index);
		const morphInfluences = this.morphTargetInfluences;
		if (morphPosition && morphInfluences) {
			_morphA.set(0, 0, 0);
			for (let i = 0, il = morphPosition.length; i < il; i++) {
				const influence = morphInfluences[i];
				const morphAttribute = morphPosition[i];
				if (influence === 0) continue;
				_tempA.fromBufferAttribute(morphAttribute, index);
				if (morphTargetsRelative) _morphA.addScaledVector(_tempA, influence);
				else _morphA.addScaledVector(_tempA.sub(target), influence);
			}
			target.add(_morphA);
		}
		return target;
	}
	/**
	* Returns `true` if this mesh intersects the given frustum.
	*
	* @param {Frustum|FrustumArray} frustum - The frustum to test.
	* @return {boolean} Whether this mesh intersects the given frustum or not.
	*/
	intersectsFrustum(frustum) {
		return frustum.intersectsObject(this);
	}
	/**
	* Computes intersection points between a casted ray and this line.
	*
	* @param {Raycaster} raycaster - The raycaster.
	* @param {Array<Object>} intersects - The target array that holds the intersection points.
	*/
	raycast(raycaster, intersects) {
		const geometry = this.geometry;
		const material = this.material;
		const matrixWorld = this.matrixWorld;
		if (material === void 0) return;
		if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
		_sphere$6.copy(geometry.boundingSphere);
		_sphere$6.applyMatrix4(matrixWorld);
		_ray$3.copy(raycaster.ray).recast(raycaster.near);
		if (_sphere$6.containsPoint(_ray$3.origin) === false) {
			if (_ray$3.intersectSphere(_sphere$6, _sphereHitAt) === null) return;
			if (_ray$3.origin.distanceToSquared(_sphereHitAt) > (raycaster.far - raycaster.near) ** 2) return;
		}
		_inverseMatrix$3.copy(matrixWorld).invert();
		_ray$3.copy(raycaster.ray).applyMatrix4(_inverseMatrix$3);
		if (geometry.boundingBox !== null) {
			if (_ray$3.intersectsBox(geometry.boundingBox) === false) return;
		}
		this._computeIntersections(raycaster, intersects, _ray$3);
	}
	_computeIntersections(raycaster, intersects, rayLocalSpace) {
		let intersection;
		const geometry = this.geometry;
		const material = this.material;
		const index = geometry.index;
		const position = geometry.attributes.position;
		const uv = geometry.attributes.uv;
		const uv1 = geometry.attributes.uv1;
		const normal = geometry.attributes.normal;
		const groups = geometry.groups;
		const drawRange = geometry.drawRange;
		if (index !== null) {
			if (Array.isArray(material)) for (let i = 0, il = groups.length; i < il; i++) {
				const group = groups[i];
				const groupMaterial = material[group.materialIndex];
				const start = Math.max(group.start, drawRange.start);
				const end = Math.min(index.count, Math.min(group.start + group.count, drawRange.start + drawRange.count));
				for (let j = start, jl = end; j < jl; j += 3) {
					const a = index.getX(j);
					const b = index.getX(j + 1);
					const c = index.getX(j + 2);
					intersection = checkGeometryIntersection(this, groupMaterial, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c);
					if (intersection) {
						intersection.faceIndex = Math.floor(j / 3);
						intersection.face.materialIndex = group.materialIndex;
						intersects.push(intersection);
					}
				}
			}
			else {
				const start = Math.max(0, drawRange.start);
				const end = Math.min(index.count, drawRange.start + drawRange.count);
				for (let i = start, il = end; i < il; i += 3) {
					const a = index.getX(i);
					const b = index.getX(i + 1);
					const c = index.getX(i + 2);
					intersection = checkGeometryIntersection(this, material, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c);
					if (intersection) {
						intersection.faceIndex = Math.floor(i / 3);
						intersects.push(intersection);
					}
				}
			}
		} else if (position !== void 0) {
			if (Array.isArray(material)) for (let i = 0, il = groups.length; i < il; i++) {
				const group = groups[i];
				const groupMaterial = material[group.materialIndex];
				const start = Math.max(group.start, drawRange.start);
				const end = Math.min(position.count, Math.min(group.start + group.count, drawRange.start + drawRange.count));
				for (let j = start, jl = end; j < jl; j += 3) {
					const a = j;
					const b = j + 1;
					const c = j + 2;
					intersection = checkGeometryIntersection(this, groupMaterial, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c);
					if (intersection) {
						intersection.faceIndex = Math.floor(j / 3);
						intersection.face.materialIndex = group.materialIndex;
						intersects.push(intersection);
					}
				}
			}
			else {
				const start = Math.max(0, drawRange.start);
				const end = Math.min(position.count, drawRange.start + drawRange.count);
				for (let i = start, il = end; i < il; i += 3) {
					const a = i;
					const b = i + 1;
					const c = i + 2;
					intersection = checkGeometryIntersection(this, material, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c);
					if (intersection) {
						intersection.faceIndex = Math.floor(i / 3);
						intersects.push(intersection);
					}
				}
			}
		}
	}
};
function checkIntersection$1(object, material, raycaster, ray, pA, pB, pC, point) {
	let intersect;
	if (material.side === 1) intersect = ray.intersectTriangle(pC, pB, pA, true, point);
	else intersect = ray.intersectTriangle(pA, pB, pC, material.side === 0, point);
	if (intersect === null) return null;
	_intersectionPointWorld.copy(point);
	_intersectionPointWorld.applyMatrix4(object.matrixWorld);
	const distance = raycaster.ray.origin.distanceTo(_intersectionPointWorld);
	if (distance < raycaster.near || distance > raycaster.far) return null;
	return {
		distance,
		point: _intersectionPointWorld.clone(),
		object
	};
}
function checkGeometryIntersection(object, material, raycaster, ray, uv, uv1, normal, a, b, c) {
	object.getVertexPosition(a, _vA);
	object.getVertexPosition(b, _vB);
	object.getVertexPosition(c, _vC);
	const intersection = checkIntersection$1(object, material, raycaster, ray, _vA, _vB, _vC, _intersectionPoint);
	if (intersection) {
		const barycoord = new Vector3();
		Triangle.getBarycoord(_intersectionPoint, _vA, _vB, _vC, barycoord);
		if (uv) intersection.uv = Triangle.getInterpolatedAttribute(uv, a, b, c, barycoord, new Vector2());
		if (uv1) intersection.uv1 = Triangle.getInterpolatedAttribute(uv1, a, b, c, barycoord, new Vector2());
		if (normal) {
			intersection.normal = Triangle.getInterpolatedAttribute(normal, a, b, c, barycoord, new Vector3());
			if (intersection.normal.dot(ray.direction) > 0) intersection.normal.multiplyScalar(-1);
		}
		const face = {
			a,
			b,
			c,
			normal: new Vector3(),
			materialIndex: 0
		};
		Triangle.getNormal(_vA, _vB, _vC, face.normal);
		intersection.face = face;
		intersection.barycoord = barycoord;
	}
	return intersection;
}
const _baseVector = /*@__PURE__*/ new Vector4();
const _skinIndex = /*@__PURE__*/ new Vector4();
const _skinWeight = /*@__PURE__*/ new Vector4();
const _vector4 = /*@__PURE__*/ new Vector4();
const _matrix4 = /*@__PURE__*/ new Matrix4();
const _vertex = /*@__PURE__*/ new Vector3();
const _sphere$5 = /*@__PURE__*/ new Sphere();
const _inverseMatrix$2 = /*@__PURE__*/ new Matrix4();
const _ray$2 = /*@__PURE__*/ new Ray();
/**
* A mesh that has a {@link Skeleton} that can then be used to animate the
* vertices of the geometry with skinning/skeleton animation.
*
* Next to a valid skeleton, the skinned mesh requires skin indices and weights
* as buffer attributes in its geometry. These attribute define which bones affect a single
* vertex to a certain extend.
*
* Typically skinned meshes are not created manually but loaders like {@link GLTFLoader}
* or {@link FBXLoader } import respective models.
*
* @augments Mesh
* @demo scenes/bones-browser.html
*/
var SkinnedMesh = class extends Mesh {
	/**
	* Constructs a new skinned mesh.
	*
	* @param {BufferGeometry} [geometry] - The mesh geometry.
	* @param {Material|Array<Material>} [material] - The mesh material.
	*/
	constructor(geometry, material) {
		super(geometry, material);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isSkinnedMesh = true;
		this.type = "SkinnedMesh";
		/**
		* `AttachedBindMode` means the skinned mesh shares the same world space as the skeleton.
		* This is not true when using `DetachedBindMode` which is useful when sharing a skeleton
		* across multiple skinned meshes.
		*
		* @type {(AttachedBindMode|DetachedBindMode)}
		* @default AttachedBindMode
		*/
		this.bindMode = AttachedBindMode;
		/**
		* The base matrix that is used for the bound bone transforms.
		*
		* @type {Matrix4}
		*/
		this.bindMatrix = new Matrix4();
		/**
		* The base matrix that is used for resetting the bound bone transforms.
		*
		* @type {Matrix4}
		*/
		this.bindMatrixInverse = new Matrix4();
		/**
		* The bounding box of the skinned mesh. Can be computed via {@link SkinnedMesh#computeBoundingBox}.
		*
		* @type {?Box3}
		* @default null
		*/
		this.boundingBox = null;
		/**
		* The bounding sphere of the skinned mesh. Can be computed via {@link SkinnedMesh#computeBoundingSphere}.
		*
		* @type {?Sphere}
		* @default null
		*/
		this.boundingSphere = null;
	}
	/**
	* Computes the bounding box of the skinned mesh, and updates {@link SkinnedMesh#boundingBox}.
	* The bounding box is not automatically computed by the engine; this method must be called by your app.
	* If the skinned mesh is animated, the bounding box should be recomputed per frame in order to reflect
	* the current animation state.
	*/
	computeBoundingBox() {
		const geometry = this.geometry;
		if (this.boundingBox === null) this.boundingBox = new Box3();
		this.boundingBox.makeEmpty();
		const positionAttribute = geometry.getAttribute("position");
		for (let i = 0; i < positionAttribute.count; i++) {
			this.getVertexPosition(i, _vertex);
			this.boundingBox.expandByPoint(_vertex);
		}
	}
	/**
	* Computes the bounding sphere of the skinned mesh, and updates {@link SkinnedMesh#boundingSphere}.
	* The bounding sphere is automatically computed by the engine once when it is needed, e.g., for ray casting
	* and view frustum culling. If the skinned mesh is animated, the bounding sphere should be recomputed
	* per frame in order to reflect the current animation state.
	*/
	computeBoundingSphere() {
		const geometry = this.geometry;
		if (this.boundingSphere === null) this.boundingSphere = new Sphere();
		this.boundingSphere.makeEmpty();
		const positionAttribute = geometry.getAttribute("position");
		for (let i = 0; i < positionAttribute.count; i++) {
			this.getVertexPosition(i, _vertex);
			this.boundingSphere.expandByPoint(_vertex);
		}
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.bindMode = source.bindMode;
		this.bindMatrix.copy(source.bindMatrix);
		this.bindMatrixInverse.copy(source.bindMatrixInverse);
		this.skeleton = source.skeleton;
		if (source.boundingBox !== null) this.boundingBox = source.boundingBox.clone();
		if (source.boundingSphere !== null) this.boundingSphere = source.boundingSphere.clone();
		return this;
	}
	raycast(raycaster, intersects) {
		const material = this.material;
		const matrixWorld = this.matrixWorld;
		if (material === void 0) return;
		if (this.boundingSphere === null) this.computeBoundingSphere();
		_sphere$5.copy(this.boundingSphere);
		_sphere$5.applyMatrix4(matrixWorld);
		if (raycaster.ray.intersectsSphere(_sphere$5) === false) return;
		_inverseMatrix$2.copy(matrixWorld).invert();
		_ray$2.copy(raycaster.ray).applyMatrix4(_inverseMatrix$2);
		if (this.boundingBox !== null) {
			if (_ray$2.intersectsBox(this.boundingBox) === false) return;
		}
		this._computeIntersections(raycaster, intersects, _ray$2);
	}
	getVertexPosition(index, target) {
		super.getVertexPosition(index, target);
		this.applyBoneTransform(index, target);
		return target;
	}
	/**
	* Binds the given skeleton to the skinned mesh.
	*
	* @param {Skeleton} skeleton - The skeleton to bind.
	* @param {Matrix4} [bindMatrix] - The bind matrix. If no bind matrix is provided,
	* the skinned mesh's world matrix will be used instead.
	*/
	bind(skeleton, bindMatrix) {
		this.skeleton = skeleton;
		if (bindMatrix === void 0) {
			this.updateMatrixWorld(true);
			this.skeleton.calculateInverses();
			bindMatrix = this.matrixWorld;
		}
		this.bindMatrix.copy(bindMatrix);
		this.bindMatrixInverse.copy(bindMatrix).invert();
	}
	/**
	* This method sets the skinned mesh in the rest pose).
	*/
	pose() {
		this.skeleton.pose();
	}
	/**
	* Normalizes the skin weights which are defined as a buffer attribute
	* in the skinned mesh's geometry.
	*/
	normalizeSkinWeights() {
		const vector = new Vector4();
		const skinWeight = this.geometry.attributes.skinWeight;
		for (let i = 0, l = skinWeight.count; i < l; i++) {
			vector.fromBufferAttribute(skinWeight, i);
			const scale = 1 / vector.manhattanLength();
			if (scale !== 1e400) vector.multiplyScalar(scale);
			else vector.set(1, 0, 0, 0);
			skinWeight.setXYZW(i, vector.x, vector.y, vector.z, vector.w);
		}
	}
	updateMatrixWorld(force) {
		super.updateMatrixWorld(force);
		if (this.bindMode === "attached") this.bindMatrixInverse.copy(this.matrixWorld).invert();
		else if (this.bindMode === "detached") this.bindMatrixInverse.copy(this.bindMatrix).invert();
		else warn("SkinnedMesh: Unrecognized bindMode: " + this.bindMode);
	}
	/**
	* Applies the bone transform associated with the given index to the given
	* vector. Can be used to transform positions or direction vectors by providing
	* a Vector4 with 1 or 0 in the w component respectively. Returns the updated vector.
	*
	* @param {number} index - The vertex index.
	* @param {Vector3|Vector4} target - The target object that is used to store the method's result.
	* @return {Vector3|Vector4} The updated vertex attribute data.
	*/
	applyBoneTransform(index, target) {
		const skeleton = this.skeleton;
		const geometry = this.geometry;
		_skinIndex.fromBufferAttribute(geometry.attributes.skinIndex, index);
		_skinWeight.fromBufferAttribute(geometry.attributes.skinWeight, index);
		if (target.isVector4) {
			_baseVector.copy(target);
			target.set(0, 0, 0, 0);
		} else {
			_baseVector.set(...target, 1);
			target.set(0, 0, 0);
		}
		_baseVector.applyMatrix4(this.bindMatrix);
		for (let i = 0; i < 4; i++) {
			const weight = _skinWeight.getComponent(i);
			if (weight !== 0) {
				const boneIndex = _skinIndex.getComponent(i);
				_matrix4.multiplyMatrices(skeleton.bones[boneIndex].matrixWorld, skeleton.boneInverses[boneIndex]);
				target.addScaledVector(_vector4.copy(_baseVector).applyMatrix4(_matrix4), weight);
			}
		}
		if (target.isVector4) target.w = _baseVector.w;
		return target.applyMatrix4(this.bindMatrixInverse);
	}
};
/**
* A bone which is part of a {@link Skeleton}. The skeleton in turn is used by
* the {@link SkinnedMesh}.
*
* ```js
* const root = new THREE.Bone();
* const child = new THREE.Bone();
*
* root.add( child );
* child.position.y = 5;
* ```
*
* @augments Object3D
*/
var Bone = class extends Object3D {
	/**
	* Constructs a new bone.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isBone = true;
		this.type = "Bone";
	}
};
/**
* Creates a texture directly from raw buffer data.
*
* The interpretation of the data depends on type and format: If the type is
* `UnsignedByteType`, a `Uint8Array` will be useful for addressing the
* texel data. If the format is `RGBAFormat`, data needs four values for
* one texel; Red, Green, Blue and Alpha (typically the opacity).
*
* @augments Texture
*/
var DataTexture = class extends Texture {
	/**
	* Constructs a new data texture.
	*
	* @param {?TypedArray} [data=null] - The buffer data.
	* @param {number} [width=1] - The width of the texture.
	* @param {number} [height=1] - The height of the texture.
	* @param {number} [format=RGBAFormat] - The texture format.
	* @param {number} [type=UnsignedByteType] - The texture type.
	* @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
	* @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
	* @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
	* @param {number} [magFilter=NearestFilter] - The mag filter value.
	* @param {number} [minFilter=NearestFilter] - The min filter value.
	* @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
	* @param {string} [colorSpace=NoColorSpace] - The color space.
	*/
	constructor(data = null, width = 1, height = 1, format, type, mapping, wrapS, wrapT, magFilter = NearestFilter, minFilter = NearestFilter, anisotropy, colorSpace) {
		super(null, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isDataTexture = true;
		/**
		* The image definition of a data texture.
		*
		* @type {{data:TypedArray,width:number,height:number}}
		*/
		this.image = {
			data,
			width,
			height
		};
		/**
		* Whether to generate mipmaps (if possible) for a texture.
		*
		* Overwritten and set to `false` by default.
		*
		* @type {boolean}
		* @default false
		*/
		this.generateMipmaps = false;
		/**
		* If set to `true`, the texture is flipped along the vertical axis when
		* uploaded to the GPU.
		*
		* Overwritten and set to `false` by default.
		*
		* @type {boolean}
		* @default false
		*/
		this.flipY = false;
		/**
		* Specifies the alignment requirements for the start of each pixel row in memory.
		*
		* Overwritten and set to `1` by default.
		*
		* @type {boolean}
		* @default 1
		*/
		this.unpackAlignment = 1;
	}
};
const _offsetMatrix = /*@__PURE__*/ new Matrix4();
const _identityMatrix = /*@__PURE__*/ new Matrix4();
/**
* Class for representing the armatures in `three.js`. The skeleton
* is defined by a hierarchy of bones.
*
* ```js
* const bones = [];
*
* const shoulder = new THREE.Bone();
* const elbow = new THREE.Bone();
* const hand = new THREE.Bone();
*
* shoulder.add( elbow );
* elbow.add( hand );
*
* bones.push( shoulder , elbow, hand);
*
* shoulder.position.y = -5;
* elbow.position.y = 0;
* hand.position.y = 5;
*
* const armSkeleton = new THREE.Skeleton( bones );
* ```
*/
var Skeleton = class Skeleton {
	/**
	* Constructs a new skeleton.
	*
	* @param {Array<Bone>} [bones] - An array of bones.
	* @param {Array<Matrix4>} [boneInverses] - An array of bone inverse matrices.
	* If not provided, these matrices will be computed automatically via {@link Skeleton#calculateInverses}.
	*/
	constructor(bones = [], boneInverses = []) {
		this.uuid = generateUUID();
		/**
		* An array of bones defining the skeleton.
		*
		* @type {Array<Bone>}
		*/
		this.bones = bones.slice(0);
		/**
		* An array of bone inverse matrices.
		*
		* @type {Array<Matrix4>}
		*/
		this.boneInverses = boneInverses;
		/**
		* An array buffer holding the bone data.
		* Input data for {@link Skeleton#boneTexture}.
		*
		* @type {?Float32Array}
		* @default null
		*/
		this.boneMatrices = null;
		/**
		* A texture holding the bone data for use
		* in the vertex shader.
		*
		* @type {?DataTexture}
		* @default null
		*/
		this.boneTexture = null;
		this.init();
	}
	/**
	* Initializes the skeleton. This method gets automatically called by the constructor
	* but depending on how the skeleton is created it might be necessary to call this method
	* manually.
	*/
	init() {
		const bones = this.bones;
		const boneInverses = this.boneInverses;
		this.boneMatrices = new Float32Array(bones.length * 16);
		if (boneInverses.length === 0) this.calculateInverses();
		else if (bones.length !== boneInverses.length) {
			warn("Skeleton: Number of inverse bone matrices does not match amount of bones.");
			this.boneInverses = [];
			for (let i = 0, il = this.bones.length; i < il; i++) this.boneInverses.push(new Matrix4());
		}
	}
	/**
	* Computes the bone inverse matrices. This method resets {@link Skeleton#boneInverses}
	* and fills it with new matrices.
	*/
	calculateInverses() {
		this.boneInverses.length = 0;
		for (let i = 0, il = this.bones.length; i < il; i++) {
			const inverse = new Matrix4();
			if (this.bones[i]) inverse.copy(this.bones[i].matrixWorld).invert();
			this.boneInverses.push(inverse);
		}
	}
	/**
	* Resets the skeleton to the base pose.
	*/
	pose() {
		for (let i = 0, il = this.bones.length; i < il; i++) {
			const bone = this.bones[i];
			if (bone) bone.matrixWorld.copy(this.boneInverses[i]).invert();
		}
		for (let i = 0, il = this.bones.length; i < il; i++) {
			const bone = this.bones[i];
			if (bone) {
				if (bone.parent && bone.parent.isBone) {
					bone.matrix.copy(bone.parent.matrixWorld).invert();
					bone.matrix.multiply(bone.matrixWorld);
				} else bone.matrix.copy(bone.matrixWorld);
				bone.matrix.decompose(bone.position, bone.quaternion, bone.scale);
			}
		}
	}
	/**
	* Resets the skeleton to the base pose.
	*/
	update() {
		const bones = this.bones;
		const boneInverses = this.boneInverses;
		const boneMatrices = this.boneMatrices;
		const boneTexture = this.boneTexture;
		for (let i = 0, il = bones.length; i < il; i++) {
			const matrix = bones[i] ? bones[i].matrixWorld : _identityMatrix;
			_offsetMatrix.multiplyMatrices(matrix, boneInverses[i]);
			_offsetMatrix.toArray(boneMatrices, i * 16);
		}
		if (boneTexture !== null) boneTexture.needsUpdate = true;
	}
	/**
	* Returns a new skeleton with copied values from this instance.
	*
	* @return {Skeleton} A clone of this instance.
	*/
	clone() {
		return new Skeleton(this.bones, this.boneInverses);
	}
	/**
	* Computes a data texture for passing bone data to the vertex shader.
	*
	* @return {Skeleton} A reference of this instance.
	*/
	computeBoneTexture() {
		let size = Math.sqrt(this.bones.length * 4);
		size = Math.ceil(size / 4) * 4;
		size = Math.max(size, 4);
		const boneMatrices = new Float32Array(size * size * 4);
		boneMatrices.set(this.boneMatrices);
		const boneTexture = new DataTexture(boneMatrices, size, size, RGBAFormat, FloatType);
		boneTexture.needsUpdate = true;
		this.boneMatrices = boneMatrices;
		this.boneTexture = boneTexture;
		return this;
	}
	/**
	* Searches through the skeleton's bone array and returns the first with a
	* matching name.
	*
	* @param {string} name - The name of the bone.
	* @return {Bone|undefined} The found bone. `undefined` if no bone has been found.
	*/
	getBoneByName(name) {
		for (let i = 0, il = this.bones.length; i < il; i++) {
			const bone = this.bones[i];
			if (bone.name === name) return bone;
		}
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*/
	dispose() {
		if (this.boneTexture !== null) {
			this.boneTexture.dispose();
			this.boneTexture = null;
		}
	}
	/**
	* Setups the skeleton by the given JSON and bones.
	*
	* @param {Object} json - The skeleton as serialized JSON.
	* @param {Object<string, Bone>} bones - An array of bones.
	* @return {Skeleton} A reference of this instance.
	*/
	fromJSON(json, bones) {
		this.uuid = json.uuid;
		for (let i = 0, l = json.bones.length; i < l; i++) {
			const uuid = json.bones[i];
			let bone = bones[uuid];
			if (bone === void 0) {
				warn("Skeleton: No bone found with UUID:", uuid);
				bone = new Bone();
			}
			this.bones.push(bone);
			this.boneInverses.push(new Matrix4().fromArray(json.boneInverses[i]));
		}
		this.init();
		return this;
	}
	/**
	* Serializes the skeleton into JSON.
	*
	* @return {Object} A JSON object representing the serialized skeleton.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON() {
		const data = {
			metadata: {
				version: 4.7,
				type: "Skeleton",
				generator: "Skeleton.toJSON"
			},
			bones: [],
			boneInverses: []
		};
		data.uuid = this.uuid;
		const bones = this.bones;
		const boneInverses = this.boneInverses;
		for (let i = 0, l = bones.length; i < l; i++) {
			const bone = bones[i];
			data.bones.push(bone.uuid);
			const boneInverse = boneInverses[i];
			data.boneInverses.push(boneInverse.toArray());
		}
		return data;
	}
};
/**
* An instanced version of a buffer attribute.
*
* @augments BufferAttribute
*/
var InstancedBufferAttribute = class extends BufferAttribute {
	/**
	* Constructs a new instanced buffer attribute.
	*
	* @param {TypedArray} array - The array holding the attribute data.
	* @param {number} itemSize - The item size.
	* @param {boolean} [normalized=false] - Whether the data are normalized or not.
	* @param {number} [meshPerAttribute=1] - How often a value of this buffer attribute should be repeated.
	*/
	constructor(array, itemSize, normalized, meshPerAttribute = 1) {
		super(array, itemSize, normalized);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isInstancedBufferAttribute = true;
		/**
		* Defines how often a value of this buffer attribute should be repeated. A
		* value of one means that each value of the instanced attribute is used for
		* a single instance. A value of two means that each value is used for two
		* consecutive instances (and so on).
		*
		* @type {number}
		* @default 1
		*/
		this.meshPerAttribute = meshPerAttribute;
	}
	copy(source) {
		super.copy(source);
		this.meshPerAttribute = source.meshPerAttribute;
		return this;
	}
	toJSON() {
		const data = super.toJSON();
		data.meshPerAttribute = this.meshPerAttribute;
		data.isInstancedBufferAttribute = true;
		return data;
	}
};
const _instanceLocalMatrix = /*@__PURE__*/ new Matrix4();
const _instanceWorldMatrix = /*@__PURE__*/ new Matrix4();
const _instanceIntersects = [];
const _box3 = /*@__PURE__*/ new Box3();
const _identity = /*@__PURE__*/ new Matrix4();
const _mesh$1 = /*@__PURE__*/ new Mesh();
const _sphere$4 = /*@__PURE__*/ new Sphere();
/**
* A special version of a mesh with instanced rendering support. Use
* this class if you have to render a large number of objects with the same
* geometry and material(s) but with different world transformations. The usage
* of 'InstancedMesh' will help you to reduce the number of draw calls and thus
* improve the overall rendering performance in your application.
*
* @augments Mesh
*/
var InstancedMesh = class extends Mesh {
	/**
	* Constructs a new instanced mesh.
	*
	* @param {BufferGeometry} [geometry] - The mesh geometry.
	* @param {Material|Array<Material>} [material] - The mesh material.
	* @param {number} count - The number of instances.
	*/
	constructor(geometry, material, count) {
		super(geometry, material);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isInstancedMesh = true;
		/**
		* Represents the local transformation of all instances. You have to set its
		* {@link BufferAttribute#needsUpdate} flag to true if you modify instanced data
		* via {@link InstancedMesh#setMatrixAt}.
		*
		* @type {InstancedBufferAttribute}
		*/
		this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
		/**
		* Represents the color of all instances. You have to set its
		* {@link BufferAttribute#needsUpdate} flag to true if you modify instanced data
		* via {@link InstancedMesh#setColorAt}.
		*
		* @type {?InstancedBufferAttribute}
		* @default null
		*/
		this.instanceColor = null;
		/**
		* Represents the morph target weights of all instances. You have to set its
		* {@link Texture#needsUpdate} flag to true if you modify instanced data
		* via {@link InstancedMesh#setMorphAt}.
		*
		* @type {?DataTexture}
		* @default null
		*/
		this.morphTexture = null;
		/**
		* The number of instances.
		*
		* @type {number}
		*/
		this.count = count;
		/**
		* The bounding box of the instanced mesh. Can be computed via {@link InstancedMesh#computeBoundingBox}.
		*
		* @type {?Box3}
		* @default null
		*/
		this.boundingBox = null;
		/**
		* The bounding sphere of the instanced mesh. Can be computed via {@link InstancedMesh#computeBoundingSphere}.
		*
		* @type {?Sphere}
		* @default null
		*/
		this.boundingSphere = null;
		for (let i = 0; i < count; i++) this.setMatrixAt(i, _identity);
	}
	/**
	* Computes the bounding box of the instanced mesh, and updates {@link InstancedMesh#boundingBox}.
	* The bounding box is not automatically computed by the engine; this method must be called by your app.
	* You may need to recompute the bounding box if an instance is transformed via {@link InstancedMesh#setMatrixAt}.
	*/
	computeBoundingBox() {
		const geometry = this.geometry;
		const count = this.count;
		if (this.boundingBox === null) this.boundingBox = new Box3();
		if (geometry.boundingBox === null) geometry.computeBoundingBox();
		this.boundingBox.makeEmpty();
		for (let i = 0; i < count; i++) {
			this.getMatrixAt(i, _instanceLocalMatrix);
			_box3.copy(geometry.boundingBox).applyMatrix4(_instanceLocalMatrix);
			this.boundingBox.union(_box3);
		}
	}
	/**
	* Computes the bounding sphere of the instanced mesh, and updates {@link InstancedMesh#boundingSphere}
	* The engine automatically computes the bounding sphere when it is needed, e.g., for ray casting or view frustum culling.
	* You may need to recompute the bounding sphere if an instance is transformed via {@link InstancedMesh#setMatrixAt}.
	*/
	computeBoundingSphere() {
		const geometry = this.geometry;
		const count = this.count;
		if (this.boundingSphere === null) this.boundingSphere = new Sphere();
		if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
		this.boundingSphere.makeEmpty();
		for (let i = 0; i < count; i++) {
			this.getMatrixAt(i, _instanceLocalMatrix);
			_sphere$4.copy(geometry.boundingSphere).applyMatrix4(_instanceLocalMatrix);
			this.boundingSphere.union(_sphere$4);
		}
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.instanceMatrix.copy(source.instanceMatrix);
		if (source.morphTexture !== null) this.morphTexture = source.morphTexture.clone();
		if (source.instanceColor !== null) this.instanceColor = source.instanceColor.clone();
		this.count = source.count;
		if (source.boundingBox !== null) this.boundingBox = source.boundingBox.clone();
		if (source.boundingSphere !== null) this.boundingSphere = source.boundingSphere.clone();
		return this;
	}
	/**
	* Gets the color of the defined instance.
	*
	* @param {number} index - The instance index.
	* @param {Color} color - The target object that is used to store the method's result.
	* @return {Color} A reference to the target color.
	*/
	getColorAt(index, color) {
		if (this.instanceColor === null) return color.setRGB(1, 1, 1);
		else return color.fromArray(this.instanceColor.array, index * 3);
	}
	/**
	* Gets the local transformation matrix of the defined instance.
	*
	* @param {number} index - The instance index.
	* @param {Matrix4} matrix - The target object that is used to store the method's result.
	* @return {Matrix4} A reference to the target matrix.
	*/
	getMatrixAt(index, matrix) {
		return matrix.fromArray(this.instanceMatrix.array, index * 16);
	}
	/**
	* Gets the morph target weights of the defined instance.
	*
	* @param {number} index - The instance index.
	* @param {Mesh} object - The target object that is used to store the method's result.
	*/
	getMorphAt(index, object) {
		const objectInfluences = object.morphTargetInfluences;
		const array = this.morphTexture.source.data.data;
		const dataIndex = index * (objectInfluences.length + 1) + 1;
		for (let i = 0; i < objectInfluences.length; i++) objectInfluences[i] = array[dataIndex + i];
	}
	raycast(raycaster, intersects) {
		const matrixWorld = this.matrixWorld;
		const raycastTimes = this.count;
		_mesh$1.geometry = this.geometry;
		_mesh$1.material = this.material;
		if (_mesh$1.material === void 0) return;
		if (this.boundingSphere === null) this.computeBoundingSphere();
		_sphere$4.copy(this.boundingSphere);
		_sphere$4.applyMatrix4(matrixWorld);
		if (raycaster.ray.intersectsSphere(_sphere$4) === false) return;
		for (let instanceId = 0; instanceId < raycastTimes; instanceId++) {
			this.getMatrixAt(instanceId, _instanceLocalMatrix);
			_instanceWorldMatrix.multiplyMatrices(matrixWorld, _instanceLocalMatrix);
			_mesh$1.matrixWorld = _instanceWorldMatrix;
			_mesh$1.raycast(raycaster, _instanceIntersects);
			for (let i = 0, l = _instanceIntersects.length; i < l; i++) {
				const intersect = _instanceIntersects[i];
				intersect.instanceId = instanceId;
				intersect.object = this;
				intersects.push(intersect);
			}
			_instanceIntersects.length = 0;
		}
	}
	/**
	* Sets the given color to the defined instance. Make sure you set the `needsUpdate` flag of
	* {@link InstancedMesh#instanceColor} to `true` after updating all the colors.
	*
	* @param {number} index - The instance index.
	* @param {Color} color - The instance color.
	* @return {InstancedMesh} A reference to this instanced mesh.
	*/
	setColorAt(index, color) {
		if (this.instanceColor === null) this.instanceColor = new InstancedBufferAttribute(new Float32Array(this.instanceMatrix.count * 3).fill(1), 3);
		color.toArray(this.instanceColor.array, index * 3);
		return this;
	}
	/**
	* Sets the given local transformation matrix to the defined instance. Make sure you set the `needsUpdate` flag of
	* {@link InstancedMesh#instanceMatrix} to `true` after updating all the matrices.
	*
	* @param {number} index - The instance index.
	* @param {Matrix4} matrix - The local transformation.
	* @return {InstancedMesh} A reference to this instanced mesh.
	*/
	setMatrixAt(index, matrix) {
		matrix.toArray(this.instanceMatrix.array, index * 16);
		return this;
	}
	/**
	* Sets the morph target weights to the defined instance. Make sure you set the `needsUpdate` flag of
	* {@link InstancedMesh#morphTexture} to `true` after updating all the influences.
	*
	* @param {number} index - The instance index.
	* @param {Mesh} object -  A mesh which `morphTargetInfluences` property containing the morph target weights
	* of a single instance.
	* @return {InstancedMesh} A reference to this instanced mesh.
	*/
	setMorphAt(index, object) {
		const objectInfluences = object.morphTargetInfluences;
		const len = objectInfluences.length + 1;
		if (this.morphTexture === null) this.morphTexture = new DataTexture(new Float32Array(len * this.count), len, this.count, RedFormat, FloatType);
		const array = this.morphTexture.source.data.data;
		let morphInfluencesSum = 0;
		for (let i = 0; i < objectInfluences.length; i++) morphInfluencesSum += objectInfluences[i];
		const morphBaseInfluence = this.geometry.morphTargetsRelative ? 1 : 1 - morphInfluencesSum;
		const dataIndex = len * index;
		array[dataIndex] = morphBaseInfluence;
		array.set(objectInfluences, dataIndex + 1);
		return this;
	}
	updateMorphTargets() {}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*/
	dispose() {
		super.dispose();
		if (this.morphTexture !== null) {
			this.morphTexture.dispose();
			this.morphTexture = null;
		}
	}
};
const _sphere$3 = /*@__PURE__*/ new Sphere();
const _defaultSpriteCenter = /*@__PURE__*/ new Vector2(.5, .5);
const _vector$6 = /*@__PURE__*/ new Vector3();
/**
* Frustums are used to determine what is inside the camera's field of view.
* They help speed up the rendering process - objects which lie outside a camera's
* frustum can safely be excluded from rendering.
*
* This class is mainly intended for use internally by a renderer.
*/
var Frustum = class {
	/**
	* Constructs a new frustum.
	*
	* @param {Plane} [p0] - The first plane that encloses the frustum.
	* @param {Plane} [p1] - The second plane that encloses the frustum.
	* @param {Plane} [p2] - The third plane that encloses the frustum.
	* @param {Plane} [p3] - The fourth plane that encloses the frustum.
	* @param {Plane} [p4] - The fifth plane that encloses the frustum.
	* @param {Plane} [p5] - The sixth plane that encloses the frustum.
	*/
	constructor(p0 = new Plane(), p1 = new Plane(), p2 = new Plane(), p3 = new Plane(), p4 = new Plane(), p5 = new Plane()) {
		/**
		* This array holds the planes that enclose the frustum.
		*
		* @type {Array<Plane>}
		*/
		this.planes = [
			p0,
			p1,
			p2,
			p3,
			p4,
			p5
		];
	}
	/**
	* Sets the frustum planes by copying the given planes.
	*
	* @param {Plane} [p0] - The first plane that encloses the frustum.
	* @param {Plane} [p1] - The second plane that encloses the frustum.
	* @param {Plane} [p2] - The third plane that encloses the frustum.
	* @param {Plane} [p3] - The fourth plane that encloses the frustum.
	* @param {Plane} [p4] - The fifth plane that encloses the frustum.
	* @param {Plane} [p5] - The sixth plane that encloses the frustum.
	* @return {Frustum} A reference to this frustum.
	*/
	set(p0, p1, p2, p3, p4, p5) {
		const planes = this.planes;
		planes[0].copy(p0);
		planes[1].copy(p1);
		planes[2].copy(p2);
		planes[3].copy(p3);
		planes[4].copy(p4);
		planes[5].copy(p5);
		return this;
	}
	/**
	* Copies the values of the given frustum to this instance.
	*
	* @param {Frustum} frustum - The frustum to copy.
	* @return {Frustum} A reference to this frustum.
	*/
	copy(frustum) {
		const planes = this.planes;
		for (let i = 0; i < 6; i++) planes[i].copy(frustum.planes[i]);
		return this;
	}
	/**
	* Sets the frustum planes from the given projection matrix.
	*
	* @param {Matrix4} m - The projection matrix.
	* @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} coordinateSystem - The coordinate system.
	* @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
	* @return {Frustum} A reference to this frustum.
	*/
	setFromProjectionMatrix(m, coordinateSystem = WebGLCoordinateSystem, reversedDepth = false) {
		const planes = this.planes;
		const me = m.elements;
		const me0 = me[0], me1 = me[1], me2 = me[2], me3 = me[3];
		const me4 = me[4], me5 = me[5], me6 = me[6], me7 = me[7];
		const me8 = me[8], me9 = me[9], me10 = me[10], me11 = me[11];
		const me12 = me[12], me13 = me[13], me14 = me[14], me15 = me[15];
		planes[0].setComponents(me3 - me0, me7 - me4, me11 - me8, me15 - me12).normalize();
		planes[1].setComponents(me3 + me0, me7 + me4, me11 + me8, me15 + me12).normalize();
		planes[2].setComponents(me3 + me1, me7 + me5, me11 + me9, me15 + me13).normalize();
		planes[3].setComponents(me3 - me1, me7 - me5, me11 - me9, me15 - me13).normalize();
		if (reversedDepth) {
			planes[4].setComponents(me2, me6, me10, me14).normalize();
			planes[5].setComponents(me3 - me2, me7 - me6, me11 - me10, me15 - me14).normalize();
		} else {
			planes[4].setComponents(me3 - me2, me7 - me6, me11 - me10, me15 - me14).normalize();
			if (coordinateSystem === 2e3) planes[5].setComponents(me3 + me2, me7 + me6, me11 + me10, me15 + me14).normalize();
			else if (coordinateSystem === 2001) planes[5].setComponents(me2, me6, me10, me14).normalize();
			else throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: " + coordinateSystem);
		}
		return this;
	}
	/**
	* Returns `true` if the 3D object's bounding sphere is intersecting this frustum.
	*
	* Note that the 3D object must have a geometry so that the bounding sphere can be calculated.
	*
	* @param {Object3D} object - The 3D object to test.
	* @return {boolean} Whether the 3D object's bounding sphere is intersecting this frustum or not.
	*/
	intersectsObject(object) {
		if (object.boundingSphere !== void 0) {
			if (object.boundingSphere === null) object.computeBoundingSphere();
			_sphere$3.copy(object.boundingSphere).applyMatrix4(object.matrixWorld);
		} else {
			const geometry = object.geometry;
			if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
			_sphere$3.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld);
		}
		return this.intersectsSphere(_sphere$3);
	}
	/**
	* Returns `true` if the given sprite is intersecting this frustum.
	*
	* @param {Sprite} sprite - The sprite to test.
	* @return {boolean} Whether the sprite is intersecting this frustum or not.
	*/
	intersectsSprite(sprite) {
		_sphere$3.center.set(0, 0, 0);
		const offset = _defaultSpriteCenter.distanceTo(sprite.center);
		_sphere$3.radius = .7071067811865476 + offset;
		_sphere$3.applyMatrix4(sprite.matrixWorld);
		return this.intersectsSphere(_sphere$3);
	}
	/**
	* Returns `true` if the given bounding sphere is intersecting this frustum.
	*
	* This is a fast, conservative test that favors performance over precision. It can
	* report false positives for spheres that lie outside the frustum but are not separated
	* by a single frustum plane. It never reports false negatives, so it is safe for culling.
	*
	* @param {Sphere} sphere - The bounding sphere to test.
	* @return {boolean} Whether the bounding sphere is intersecting this frustum or not.
	*/
	intersectsSphere(sphere) {
		const planes = this.planes;
		const center = sphere.center;
		const negRadius = -sphere.radius;
		for (let i = 0; i < 6; i++) if (planes[i].distanceToPoint(center) < negRadius) return false;
		return true;
	}
	/**
	* Returns `true` if the given bounding box is intersecting this frustum.
	*
	* This is a fast, conservative test that favors performance over precision. It can
	* report false positives for large boxes that lie outside the frustum but are not
	* separated by a single frustum plane. It never reports false negatives, so it is
	* safe for culling.
	*
	* @param {Box3} box - The bounding box to test.
	* @return {boolean} Whether the bounding box is intersecting this frustum or not.
	*/
	intersectsBox(box) {
		const planes = this.planes;
		for (let i = 0; i < 6; i++) {
			const plane = planes[i];
			_vector$6.x = plane.normal.x > 0 ? box.max.x : box.min.x;
			_vector$6.y = plane.normal.y > 0 ? box.max.y : box.min.y;
			_vector$6.z = plane.normal.z > 0 ? box.max.z : box.min.z;
			if (plane.distanceToPoint(_vector$6) < 0) return false;
		}
		return true;
	}
	/**
	* Returns `true` if the given point lies within the frustum.
	*
	* @param {Vector3} point - The point to test.
	* @return {boolean} Whether the point lies within this frustum or not.
	*/
	containsPoint(point) {
		const planes = this.planes;
		for (let i = 0; i < 6; i++) if (planes[i].distanceToPoint(point) < 0) return false;
		return true;
	}
	/**
	* Returns a new frustum with copied values from this instance.
	*
	* @return {Frustum} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
};
/**
* A material for rendering line primitives.
*
* Materials define the appearance of renderable 3D objects.
*
* ```js
* const material = new THREE.LineBasicMaterial( { color: 0xffffff } );
* ```
*
* @augments Material
*/
var LineBasicMaterial = class extends Material {
	/**
	* Constructs a new line basic material.
	*
	* @param {Object} [parameters] - An object with one or more properties
	* defining the material's appearance. Any property of the material
	* (including any property from inherited materials) can be passed
	* in here. Color values can be passed any type of value accepted
	* by {@link Color#set}.
	*/
	constructor(parameters) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isLineBasicMaterial = true;
		this.type = "LineBasicMaterial";
		/**
		* Color of the material.
		*
		* @type {Color}
		* @default (1,1,1)
		*/
		this.color = new Color(0xffffff);
		/**
		* Sets the color of the lines using data from a texture. The texture map
		* color is modulated by the diffuse `color`.
		*
		* `map` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `map` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.map = null;
		/**
		* Controls line thickness or lines.
		*
		* Can only be used with {@link SVGRenderer}. WebGL and WebGPU
		* ignore this setting and always render line primitives with a
		* width of one pixel.
		*
		* @type {number}
		* @default 1
		*/
		this.linewidth = 1;
		/**
		* Defines appearance of line ends.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('butt'|'round'|'square')}
		* @default 'round'
		*/
		this.linecap = "round";
		/**
		* Defines appearance of line joints.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('round'|'bevel'|'miter')}
		* @default 'round'
		*/
		this.linejoin = "round";
		/**
		* Whether the material is affected by fog or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.fog = true;
		this.setValues(parameters);
	}
	copy(source) {
		super.copy(source);
		this.color.copy(source.color);
		this.map = source.map;
		this.linewidth = source.linewidth;
		this.linecap = source.linecap;
		this.linejoin = source.linejoin;
		this.fog = source.fog;
		return this;
	}
};
const _vStart = /*@__PURE__*/ new Vector3();
const _vEnd = /*@__PURE__*/ new Vector3();
const _inverseMatrix$1 = /*@__PURE__*/ new Matrix4();
const _ray$1 = /*@__PURE__*/ new Ray();
const _sphere$1 = /*@__PURE__*/ new Sphere();
const _intersectPointOnRay = /*@__PURE__*/ new Vector3();
const _intersectPointOnSegment = /*@__PURE__*/ new Vector3();
/**
* A continuous line. The line are rendered by connecting consecutive
* vertices with straight lines.
*
* ```js
* const material = new THREE.LineBasicMaterial( { color: 0x0000ff } );
*
* const points = [];
* points.push( new THREE.Vector3( - 10, 0, 0 ) );
* points.push( new THREE.Vector3( 0, 10, 0 ) );
* points.push( new THREE.Vector3( 10, 0, 0 ) );
*
* const geometry = new THREE.BufferGeometry().setFromPoints( points );
*
* const line = new THREE.Line( geometry, material );
* scene.add( line );
* ```
*
* @augments Object3D
*/
var Line = class extends Object3D {
	/**
	* Constructs a new line.
	*
	* @param {BufferGeometry} [geometry] - The line geometry.
	* @param {Material|Array<Material>} [material] - The line material.
	*/
	constructor(geometry = new BufferGeometry(), material = new LineBasicMaterial()) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isLine = true;
		this.type = "Line";
		/**
		* The line geometry.
		*
		* @type {BufferGeometry}
		*/
		this.geometry = geometry;
		/**
		* The line material.
		*
		* @type {Material|Array<Material>}
		* @default LineBasicMaterial
		*/
		this.material = material;
		/**
		* A dictionary representing the morph targets in the geometry. The key is the
		* morph targets name, the value its attribute index. This member is `undefined`
		* by default and only set when morph targets are detected in the geometry.
		*
		* @type {Object<string,number>|undefined}
		* @default undefined
		*/
		this.morphTargetDictionary = void 0;
		/**
		* An array of weights typically in the range `[0,1]` that specify how much of the morph
		* is applied. This member is `undefined` by default and only set when morph targets are
		* detected in the geometry.
		*
		* @type {Array<number>|undefined}
		* @default undefined
		*/
		this.morphTargetInfluences = void 0;
		this.updateMorphTargets();
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.material = Array.isArray(source.material) ? source.material.slice() : source.material;
		this.geometry = source.geometry;
		return this;
	}
	/**
	* Computes an array of distance values which are necessary for rendering dashed lines.
	* For each vertex in the geometry, the method calculates the cumulative length from the
	* current point to the very beginning of the line.
	*
	* @return {Line} A reference to this line.
	*/
	computeLineDistances() {
		const geometry = this.geometry;
		if (geometry.index === null) {
			const positionAttribute = geometry.attributes.position;
			const lineDistances = [0];
			for (let i = 1, l = positionAttribute.count; i < l; i++) {
				_vStart.fromBufferAttribute(positionAttribute, i - 1);
				_vEnd.fromBufferAttribute(positionAttribute, i);
				lineDistances[i] = lineDistances[i - 1];
				lineDistances[i] += _vStart.distanceTo(_vEnd);
			}
			geometry.setAttribute("lineDistance", new Float32BufferAttribute(lineDistances, 1));
		} else warn("Line.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");
		return this;
	}
	/**
	* Returns `true` if this line intersects the given frustum.
	*
	* @param {Frustum|FrustumArray} frustum - The frustum to test.
	* @return {boolean} Whether this line intersects the given frustum or not.
	*/
	intersectsFrustum(frustum) {
		return frustum.intersectsObject(this);
	}
	/**
	* Computes intersection points between a casted ray and this line.
	*
	* @param {Raycaster} raycaster - The raycaster.
	* @param {Array<Object>} intersects - The target array that holds the intersection points.
	*/
	raycast(raycaster, intersects) {
		const geometry = this.geometry;
		const matrixWorld = this.matrixWorld;
		const threshold = raycaster.params.Line.threshold;
		const drawRange = geometry.drawRange;
		if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
		_sphere$1.copy(geometry.boundingSphere);
		_sphere$1.applyMatrix4(matrixWorld);
		_sphere$1.radius += threshold;
		if (raycaster.ray.intersectsSphere(_sphere$1) === false) return;
		_inverseMatrix$1.copy(matrixWorld).invert();
		_ray$1.copy(raycaster.ray).applyMatrix4(_inverseMatrix$1);
		const localThreshold = threshold / ((this.scale.x + this.scale.y + this.scale.z) / 3);
		const localThresholdSq = localThreshold * localThreshold;
		const step = this.isLineSegments ? 2 : 1;
		const index = geometry.index;
		const positionAttribute = geometry.attributes.position;
		if (index !== null) {
			const start = Math.max(0, drawRange.start);
			const end = Math.min(index.count, drawRange.start + drawRange.count);
			for (let i = start, l = end - 1; i < l; i += step) {
				const a = index.getX(i);
				const b = index.getX(i + 1);
				const intersect = checkIntersection(this, raycaster, _ray$1, localThresholdSq, a, b, i);
				if (intersect) intersects.push(intersect);
			}
			if (this.isLineLoop) {
				const a = index.getX(end - 1);
				const b = index.getX(start);
				const intersect = checkIntersection(this, raycaster, _ray$1, localThresholdSq, a, b, end - 1);
				if (intersect) intersects.push(intersect);
			}
		} else {
			const start = Math.max(0, drawRange.start);
			const end = Math.min(positionAttribute.count, drawRange.start + drawRange.count);
			for (let i = start, l = end - 1; i < l; i += step) {
				const intersect = checkIntersection(this, raycaster, _ray$1, localThresholdSq, i, i + 1, i);
				if (intersect) intersects.push(intersect);
			}
			if (this.isLineLoop) {
				const intersect = checkIntersection(this, raycaster, _ray$1, localThresholdSq, end - 1, start, end - 1);
				if (intersect) intersects.push(intersect);
			}
		}
	}
	/**
	* Sets the values of {@link Line#morphTargetDictionary} and {@link Line#morphTargetInfluences}
	* to make sure existing morph targets can influence this 3D object.
	*/
	updateMorphTargets() {
		const morphAttributes = this.geometry.morphAttributes;
		const keys = Object.keys(morphAttributes);
		if (keys.length > 0) {
			const morphAttribute = morphAttributes[keys[0]];
			if (morphAttribute !== void 0) {
				this.morphTargetInfluences = [];
				this.morphTargetDictionary = {};
				for (let m = 0, ml = morphAttribute.length; m < ml; m++) {
					const name = morphAttribute[m].name || String(m);
					this.morphTargetInfluences.push(0);
					this.morphTargetDictionary[name] = m;
				}
			}
		}
	}
};
function checkIntersection(object, raycaster, ray, thresholdSq, a, b, i) {
	const positionAttribute = object.geometry.attributes.position;
	_vStart.fromBufferAttribute(positionAttribute, a);
	_vEnd.fromBufferAttribute(positionAttribute, b);
	if (ray.distanceSqToSegment(_vStart, _vEnd, _intersectPointOnRay, _intersectPointOnSegment) > thresholdSq) return;
	_intersectPointOnRay.applyMatrix4(object.matrixWorld);
	const distance = raycaster.ray.origin.distanceTo(_intersectPointOnRay);
	if (distance < raycaster.near || distance > raycaster.far) return;
	return {
		distance,
		point: _intersectPointOnSegment.clone().applyMatrix4(object.matrixWorld),
		index: i,
		face: null,
		faceIndex: null,
		barycoord: null,
		object
	};
}
const _start = /*@__PURE__*/ new Vector3();
const _end = /*@__PURE__*/ new Vector3();
/**
* A series of lines drawn between pairs of vertices.
*
* @augments Line
*/
var LineSegments = class extends Line {
	/**
	* Constructs a new line segments.
	*
	* @param {BufferGeometry} [geometry] - The line geometry.
	* @param {Material|Array<Material>} [material] - The line material.
	*/
	constructor(geometry, material) {
		super(geometry, material);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isLineSegments = true;
		this.type = "LineSegments";
	}
	computeLineDistances() {
		const geometry = this.geometry;
		if (geometry.index === null) {
			const positionAttribute = geometry.attributes.position;
			const lineDistances = [];
			for (let i = 0, l = positionAttribute.count; i < l; i += 2) {
				_start.fromBufferAttribute(positionAttribute, i);
				_end.fromBufferAttribute(positionAttribute, i + 1);
				lineDistances[i] = i === 0 ? 0 : lineDistances[i - 1];
				lineDistances[i + 1] = lineDistances[i] + _start.distanceTo(_end);
			}
			geometry.setAttribute("lineDistance", new Float32BufferAttribute(lineDistances, 1));
		} else warn("LineSegments.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");
		return this;
	}
};
/**
* A material for rendering point primitives.
*
* Materials define the appearance of renderable 3D objects.
*
* ```js
* const vertices = [];
*
* for ( let i = 0; i < 10000; i ++ ) {
* 	const x = THREE.MathUtils.randFloatSpread( 2000 );
* 	const y = THREE.MathUtils.randFloatSpread( 2000 );
* 	const z = THREE.MathUtils.randFloatSpread( 2000 );
*
* 	vertices.push( x, y, z );
* }
*
* const geometry = new THREE.BufferGeometry();
* geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( vertices, 3 ) );
* const material = new THREE.PointsMaterial( { color: 0x888888 } );
* const points = new THREE.Points( geometry, material );
* scene.add( points );
* ```
*
* @augments Material
*/
var PointsMaterial = class extends Material {
	/**
	* Constructs a new points material.
	*
	* @param {Object} [parameters] - An object with one or more properties
	* defining the material's appearance. Any property of the material
	* (including any property from inherited materials) can be passed
	* in here. Color values can be passed any type of value accepted
	* by {@link Color#set}.
	*/
	constructor(parameters) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPointsMaterial = true;
		this.type = "PointsMaterial";
		/**
		* Color of the material.
		*
		* @type {Color}
		* @default (1,1,1)
		*/
		this.color = new Color(0xffffff);
		/**
		* The color map. May optionally include an alpha channel, typically combined
		* with {@link Material#transparent} or {@link Material#alphaTest}. The texture map
		* color is modulated by the diffuse `color`.
		*
		* `map` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `map` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.map = null;
		/**
		* The alpha map is a grayscale texture that controls the opacity across the
		* surface (black: fully transparent; white: fully opaque).
		*
		* Only the color of the texture is used, ignoring the alpha channel if one
		* exists. For RGB and RGBA textures, the renderer will use the green channel
		* when sampling this texture due to the extra bit of precision provided for
		* green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and
		* luminance/alpha textures will also still work as expected.
		*
		* `alphaMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.alphaMap = null;
		/**
		* Defines the size of the points in pixels.
		*
		* Might be capped if the value exceeds hardware dependent parameters like [gl.ALIASED_POINT_SIZE_RANGE](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getParamete).
		*
		* @type {number}
		* @default 1
		*/
		this.size = 1;
		/**
		* Specifies whether size of individual points is attenuated by the camera depth (perspective camera only).
		*
		* @type {boolean}
		* @default true
		*/
		this.sizeAttenuation = true;
		/**
		* Whether the material is affected by fog or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.fog = true;
		this.setValues(parameters);
	}
	copy(source) {
		super.copy(source);
		this.color.copy(source.color);
		this.map = source.map;
		this.alphaMap = source.alphaMap;
		this.size = source.size;
		this.sizeAttenuation = source.sizeAttenuation;
		this.fog = source.fog;
		return this;
	}
};
const _inverseMatrix = /*@__PURE__*/ new Matrix4();
const _ray = /*@__PURE__*/ new Ray();
const _sphere = /*@__PURE__*/ new Sphere();
const _position$3 = /*@__PURE__*/ new Vector3();
/**
* A class for displaying points or point clouds.
*
* @augments Object3D
*/
var Points = class extends Object3D {
	/**
	* Constructs a new point cloud.
	*
	* @param {BufferGeometry} [geometry] - The points geometry.
	* @param {Material|Array<Material>} [material] - The points material.
	*/
	constructor(geometry = new BufferGeometry(), material = new PointsMaterial()) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPoints = true;
		this.type = "Points";
		/**
		* The points geometry.
		*
		* @type {BufferGeometry}
		*/
		this.geometry = geometry;
		/**
		* The line material.
		*
		* @type {Material|Array<Material>}
		* @default PointsMaterial
		*/
		this.material = material;
		/**
		* A dictionary representing the morph targets in the geometry. The key is the
		* morph targets name, the value its attribute index. This member is `undefined`
		* by default and only set when morph targets are detected in the geometry.
		*
		* @type {Object<string,number>|undefined}
		* @default undefined
		*/
		this.morphTargetDictionary = void 0;
		/**
		* An array of weights typically in the range `[0,1]` that specify how much of the morph
		* is applied. This member is `undefined` by default and only set when morph targets are
		* detected in the geometry.
		*
		* @type {Array<number>|undefined}
		* @default undefined
		*/
		this.morphTargetInfluences = void 0;
		this.updateMorphTargets();
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.material = Array.isArray(source.material) ? source.material.slice() : source.material;
		this.geometry = source.geometry;
		return this;
	}
	/**
	* Returns `true` if this point cloud intersects the given frustum.
	*
	* @param {Frustum|FrustumArray} frustum - The frustum to test.
	* @return {boolean} Whether this point cloud intersects the given frustum or not.
	*/
	intersectsFrustum(frustum) {
		return frustum.intersectsObject(this);
	}
	/**
	* Computes intersection points between a casted ray and this point cloud.
	*
	* @param {Raycaster} raycaster - The raycaster.
	* @param {Array<Object>} intersects - The target array that holds the intersection points.
	*/
	raycast(raycaster, intersects) {
		const geometry = this.geometry;
		const matrixWorld = this.matrixWorld;
		const threshold = raycaster.params.Points.threshold;
		const drawRange = geometry.drawRange;
		if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
		_sphere.copy(geometry.boundingSphere);
		_sphere.applyMatrix4(matrixWorld);
		_sphere.radius += threshold;
		if (raycaster.ray.intersectsSphere(_sphere) === false) return;
		_inverseMatrix.copy(matrixWorld).invert();
		_ray.copy(raycaster.ray).applyMatrix4(_inverseMatrix);
		const localThreshold = threshold / ((this.scale.x + this.scale.y + this.scale.z) / 3);
		const localThresholdSq = localThreshold * localThreshold;
		const index = geometry.index;
		const positionAttribute = geometry.attributes.position;
		if (index !== null) {
			const start = Math.max(0, drawRange.start);
			const end = Math.min(index.count, drawRange.start + drawRange.count);
			for (let i = start, il = end; i < il; i++) {
				const a = index.getX(i);
				_position$3.fromBufferAttribute(positionAttribute, a);
				testPoint(_position$3, a, localThresholdSq, matrixWorld, raycaster, intersects, this);
			}
		} else {
			const start = Math.max(0, drawRange.start);
			const end = Math.min(positionAttribute.count, drawRange.start + drawRange.count);
			for (let i = start, l = end; i < l; i++) {
				_position$3.fromBufferAttribute(positionAttribute, i);
				testPoint(_position$3, i, localThresholdSq, matrixWorld, raycaster, intersects, this);
			}
		}
	}
	/**
	* Sets the values of {@link Points#morphTargetDictionary} and {@link Points#morphTargetInfluences}
	* to make sure existing morph targets can influence this 3D object.
	*/
	updateMorphTargets() {
		const morphAttributes = this.geometry.morphAttributes;
		const keys = Object.keys(morphAttributes);
		if (keys.length > 0) {
			const morphAttribute = morphAttributes[keys[0]];
			if (morphAttribute !== void 0) {
				this.morphTargetInfluences = [];
				this.morphTargetDictionary = {};
				for (let m = 0, ml = morphAttribute.length; m < ml; m++) {
					const name = morphAttribute[m].name || String(m);
					this.morphTargetInfluences.push(0);
					this.morphTargetDictionary[name] = m;
				}
			}
		}
	}
};
function testPoint(point, index, localThresholdSq, matrixWorld, raycaster, intersects, object) {
	const rayPointDistanceSq = _ray.distanceSqToPoint(point);
	if (rayPointDistanceSq < localThresholdSq) {
		const intersectPoint = new Vector3();
		_ray.closestPointToPoint(point, intersectPoint);
		intersectPoint.applyMatrix4(matrixWorld);
		const distance = raycaster.ray.origin.distanceTo(intersectPoint);
		if (distance < raycaster.near || distance > raycaster.far) return;
		intersects.push({
			distance,
			distanceToRay: Math.sqrt(rayPointDistanceSq),
			point: intersectPoint,
			index,
			face: null,
			faceIndex: null,
			barycoord: null,
			object
		});
	}
}
/**
* Creates a texture from a canvas element.
*
* This is almost the same as the base texture class, except that it sets {@link Texture#needsUpdate}
* to `true` immediately since a canvas can directly be used for rendering.
*
* @augments Texture
*/
var CanvasTexture = class extends Texture {
	/**
	* Constructs a new texture.
	*
	* @param {HTMLCanvasElement} [canvas] - The HTML canvas element.
	* @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
	* @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
	* @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
	* @param {number} [magFilter=LinearFilter] - The mag filter value.
	* @param {number} [minFilter=LinearMipmapLinearFilter] - The min filter value.
	* @param {number} [format=RGBAFormat] - The texture format.
	* @param {number} [type=UnsignedByteType] - The texture type.
	* @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
	*/
	constructor(canvas, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy) {
		super(canvas, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isCanvasTexture = true;
		this.needsUpdate = true;
	}
};
/**
* A geometry class for a rectangular cuboid with a given width, height, and depth.
* On creation, the cuboid is centred on the origin, with each edge parallel to one
* of the axes.
*
* ```js
* const geometry = new THREE.BoxGeometry( 1, 1, 1 );
* const material = new THREE.MeshBasicMaterial( { color: 0x00ff00 } );
* const cube = new THREE.Mesh( geometry, material );
* scene.add( cube );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#BoxGeometry
*/
var BoxGeometry = class BoxGeometry extends BufferGeometry {
	/**
	* Constructs a new box geometry.
	*
	* @param {number} [width=1] - The width. That is, the length of the edges parallel to the X axis.
	* @param {number} [height=1] - The height. That is, the length of the edges parallel to the Y axis.
	* @param {number} [depth=1] - The depth. That is, the length of the edges parallel to the Z axis.
	* @param {number} [widthSegments=1] - Number of segmented rectangular faces along the width of the sides.
	* @param {number} [heightSegments=1] - Number of segmented rectangular faces along the height of the sides.
	* @param {number} [depthSegments=1] - Number of segmented rectangular faces along the depth of the sides.
	*/
	constructor(width = 1, height = 1, depth = 1, widthSegments = 1, heightSegments = 1, depthSegments = 1) {
		super();
		this.type = "BoxGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			width,
			height,
			depth,
			widthSegments,
			heightSegments,
			depthSegments
		};
		const scope = this;
		widthSegments = Math.floor(widthSegments);
		heightSegments = Math.floor(heightSegments);
		depthSegments = Math.floor(depthSegments);
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		let numberOfVertices = 0;
		let groupStart = 0;
		buildPlane("z", "y", "x", -1, -1, depth, height, width, depthSegments, heightSegments, 0);
		buildPlane("z", "y", "x", 1, -1, depth, height, -width, depthSegments, heightSegments, 1);
		buildPlane("x", "z", "y", 1, 1, width, depth, height, widthSegments, depthSegments, 2);
		buildPlane("x", "z", "y", 1, -1, width, depth, -height, widthSegments, depthSegments, 3);
		buildPlane("x", "y", "z", 1, -1, width, height, depth, widthSegments, heightSegments, 4);
		buildPlane("x", "y", "z", -1, -1, width, height, -depth, widthSegments, heightSegments, 5);
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
		function buildPlane(u, v, w, udir, vdir, width, height, depth, gridX, gridY, materialIndex) {
			const segmentWidth = width / gridX;
			const segmentHeight = height / gridY;
			const widthHalf = width / 2;
			const heightHalf = height / 2;
			const depthHalf = depth / 2;
			const gridX1 = gridX + 1;
			const gridY1 = gridY + 1;
			let vertexCounter = 0;
			let groupCount = 0;
			const vector = new Vector3();
			for (let iy = 0; iy < gridY1; iy++) {
				const y = iy * segmentHeight - heightHalf;
				for (let ix = 0; ix < gridX1; ix++) {
					vector[u] = (ix * segmentWidth - widthHalf) * udir;
					vector[v] = y * vdir;
					vector[w] = depthHalf;
					vertices.push(vector.x, vector.y, vector.z);
					vector[u] = 0;
					vector[v] = 0;
					vector[w] = depth > 0 ? 1 : -1;
					normals.push(vector.x, vector.y, vector.z);
					uvs.push(ix / gridX);
					uvs.push(1 - iy / gridY);
					vertexCounter += 1;
				}
			}
			for (let iy = 0; iy < gridY; iy++) for (let ix = 0; ix < gridX; ix++) {
				const a = numberOfVertices + ix + gridX1 * iy;
				const b = numberOfVertices + ix + gridX1 * (iy + 1);
				const c = numberOfVertices + (ix + 1) + gridX1 * (iy + 1);
				const d = numberOfVertices + (ix + 1) + gridX1 * iy;
				indices.push(a, b, d);
				indices.push(b, c, d);
				groupCount += 6;
			}
			scope.addGroup(groupStart, groupCount, materialIndex);
			groupStart += groupCount;
			numberOfVertices += vertexCounter;
		}
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {BoxGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new BoxGeometry(data.width, data.height, data.depth, data.widthSegments, data.heightSegments, data.depthSegments);
	}
};
/**
* A geometry class for representing a capsule.
*
* ```js
* const geometry = new THREE.CapsuleGeometry( 1, 1, 4, 8, 1 );
* const material = new THREE.MeshBasicMaterial( { color: 0x00ff00 } );
* const capsule = new THREE.Mesh( geometry, material );
* scene.add( capsule );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#CapsuleGeometry
*/
var CapsuleGeometry = class CapsuleGeometry extends BufferGeometry {
	/**
	* Constructs a new capsule geometry.
	*
	* @param {number} [radius=1] - Radius of the capsule.
	* @param {number} [height=1] - Height of the middle section.
	* @param {number} [capSegments=4] - Number of curve segments used to build each cap.
	* @param {number} [radialSegments=8] - Number of segmented faces around the circumference of the capsule. Must be an integer >= 3.
	* @param {number} [heightSegments=1] - Number of rows of faces along the height of the middle section. Must be an integer >= 1.
	*/
	constructor(radius = 1, height = 1, capSegments = 4, radialSegments = 8, heightSegments = 1) {
		super();
		this.type = "CapsuleGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			height,
			capSegments,
			radialSegments,
			heightSegments
		};
		height = Math.max(0, height);
		capSegments = Math.max(1, Math.floor(capSegments));
		radialSegments = Math.max(3, Math.floor(radialSegments));
		heightSegments = Math.max(1, Math.floor(heightSegments));
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		const halfHeight = height / 2;
		const capArcLength = Math.PI / 2 * radius;
		const cylinderPartLength = height;
		const totalArcLength = 2 * capArcLength + cylinderPartLength;
		const numVerticalSegments = capSegments * 2 + heightSegments;
		const verticesPerRow = radialSegments + 1;
		const normal = new Vector3();
		const vertex = new Vector3();
		for (let iy = 0; iy <= numVerticalSegments; iy++) {
			let currentArcLength = 0;
			let profileY = 0;
			let profileRadius = 0;
			let normalYComponent = 0;
			if (iy <= capSegments) {
				const segmentProgress = iy / capSegments;
				const angle = segmentProgress * Math.PI / 2;
				profileY = -halfHeight - radius * Math.cos(angle);
				profileRadius = radius * Math.sin(angle);
				normalYComponent = -radius * Math.cos(angle);
				currentArcLength = segmentProgress * capArcLength;
			} else if (iy <= capSegments + heightSegments) {
				const segmentProgress = (iy - capSegments) / heightSegments;
				profileY = -halfHeight + segmentProgress * height;
				profileRadius = radius;
				normalYComponent = 0;
				currentArcLength = capArcLength + segmentProgress * cylinderPartLength;
			} else {
				const segmentProgress = (iy - capSegments - heightSegments) / capSegments;
				const angle = segmentProgress * Math.PI / 2;
				profileY = halfHeight + radius * Math.sin(angle);
				profileRadius = radius * Math.cos(angle);
				normalYComponent = radius * Math.sin(angle);
				currentArcLength = capArcLength + cylinderPartLength + segmentProgress * capArcLength;
			}
			const v = Math.max(0, Math.min(1, currentArcLength / totalArcLength));
			let uOffset = 0;
			if (iy === 0) uOffset = .5 / radialSegments;
			else if (iy === numVerticalSegments) uOffset = -.5 / radialSegments;
			for (let ix = 0; ix <= radialSegments; ix++) {
				const u = ix / radialSegments;
				const theta = u * Math.PI * 2;
				const sinTheta = Math.sin(theta);
				const cosTheta = Math.cos(theta);
				vertex.x = -profileRadius * cosTheta;
				vertex.y = profileY;
				vertex.z = profileRadius * sinTheta;
				vertices.push(vertex.x, vertex.y, vertex.z);
				normal.set(-profileRadius * cosTheta, normalYComponent, profileRadius * sinTheta);
				normal.normalize();
				normals.push(normal.x, normal.y, normal.z);
				uvs.push(u + uOffset, v);
			}
			if (iy > 0) {
				const prevIndexRow = (iy - 1) * verticesPerRow;
				for (let ix = 0; ix < radialSegments; ix++) {
					const i1 = prevIndexRow + ix;
					const i2 = prevIndexRow + ix + 1;
					const i3 = iy * verticesPerRow + ix;
					const i4 = iy * verticesPerRow + ix + 1;
					indices.push(i1, i2, i3);
					indices.push(i2, i4, i3);
				}
			}
		}
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {CapsuleGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new CapsuleGeometry(data.radius, data.height, data.capSegments, data.radialSegments, data.heightSegments);
	}
};
/**
* A simple shape of Euclidean geometry. It is constructed from a
* number of triangular segments that are oriented around a central point and
* extend as far out as a given radius. It is built counter-clockwise from a
* start angle and a given central angle. It can also be used to create
* regular polygons, where the number of segments determines the number of
* sides.
*
* ```js
* const geometry = new THREE.CircleGeometry( 5, 32 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const circle = new THREE.Mesh( geometry, material );
* scene.add( circle )
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#CircleGeometry
*/
var CircleGeometry = class CircleGeometry extends BufferGeometry {
	/**
	* Constructs a new circle geometry.
	*
	* @param {number} [radius=1] - Radius of the circle.
	* @param {number} [segments=32] - Number of segments (triangles), minimum = `3`.
	* @param {number} [thetaStart=0] - Start angle for first segment in radians.
	* @param {number} [thetaLength=Math.PI*2] - The central angle, often called theta,
	* of the circular sector in radians. The default value results in a complete circle.
	*/
	constructor(radius = 1, segments = 32, thetaStart = 0, thetaLength = Math.PI * 2) {
		super();
		this.type = "CircleGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			segments,
			thetaStart,
			thetaLength
		};
		segments = Math.max(3, segments);
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		const vertex = new Vector3();
		const uv = new Vector2();
		vertices.push(0, 0, 0);
		normals.push(0, 0, 1);
		uvs.push(.5, .5);
		for (let s = 0, i = 3; s <= segments; s++, i += 3) {
			const segment = thetaStart + s / segments * thetaLength;
			vertex.x = radius * Math.cos(segment);
			vertex.y = radius * Math.sin(segment);
			vertices.push(vertex.x, vertex.y, vertex.z);
			normals.push(0, 0, 1);
			uv.x = (vertices[i] / radius + 1) / 2;
			uv.y = (vertices[i + 1] / radius + 1) / 2;
			uvs.push(uv.x, uv.y);
		}
		for (let i = 1; i <= segments; i++) indices.push(i, i + 1, 0);
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {CircleGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new CircleGeometry(data.radius, data.segments, data.thetaStart, data.thetaLength);
	}
};
/**
* A geometry class for representing a cylinder.
*
* ```js
* const geometry = new THREE.CylinderGeometry( 5, 5, 20, 32 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const cylinder = new THREE.Mesh( geometry, material );
* scene.add( cylinder );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#CylinderGeometry
*/
var CylinderGeometry = class CylinderGeometry extends BufferGeometry {
	/**
	* Constructs a new cylinder geometry.
	*
	* @param {number} [radiusTop=1] - Radius of the cylinder at the top.
	* @param {number} [radiusBottom=1] - Radius of the cylinder at the bottom.
	* @param {number} [height=1] - Height of the cylinder.
	* @param {number} [radialSegments=32] - Number of segmented faces around the circumference of the cylinder.
	* @param {number} [heightSegments=1] - Number of rows of faces along the height of the cylinder.
	* @param {boolean} [openEnded=false] - Whether the base of the cylinder is open or capped.
	* @param {number} [thetaStart=0] - Start angle for first segment, in radians.
	* @param {number} [thetaLength=Math.PI*2] - The central angle, often called theta, of the circular sector, in radians.
	* The default value results in a complete cylinder.
	*/
	constructor(radiusTop = 1, radiusBottom = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
		super();
		this.type = "CylinderGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radiusTop,
			radiusBottom,
			height,
			radialSegments,
			heightSegments,
			openEnded,
			thetaStart,
			thetaLength
		};
		const scope = this;
		radialSegments = Math.floor(radialSegments);
		heightSegments = Math.floor(heightSegments);
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		let index = 0;
		const indexArray = [];
		const halfHeight = height / 2;
		let groupStart = 0;
		generateTorso();
		if (openEnded === false) {
			if (radiusTop > 0) generateCap(true);
			if (radiusBottom > 0) generateCap(false);
		}
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
		function generateTorso() {
			const normal = new Vector3();
			const vertex = new Vector3();
			let groupCount = 0;
			const slope = (radiusBottom - radiusTop) / height;
			for (let y = 0; y <= heightSegments; y++) {
				const indexRow = [];
				const v = y / heightSegments;
				const radius = v * (radiusBottom - radiusTop) + radiusTop;
				for (let x = 0; x <= radialSegments; x++) {
					const u = x / radialSegments;
					const theta = u * thetaLength + thetaStart;
					const sinTheta = Math.sin(theta);
					const cosTheta = Math.cos(theta);
					vertex.x = radius * sinTheta;
					vertex.y = -v * height + halfHeight;
					vertex.z = radius * cosTheta;
					vertices.push(vertex.x, vertex.y, vertex.z);
					normal.set(sinTheta, slope, cosTheta).normalize();
					normals.push(normal.x, normal.y, normal.z);
					uvs.push(u, 1 - v);
					indexRow.push(index++);
				}
				indexArray.push(indexRow);
			}
			for (let x = 0; x < radialSegments; x++) for (let y = 0; y < heightSegments; y++) {
				const a = indexArray[y][x];
				const b = indexArray[y + 1][x];
				const c = indexArray[y + 1][x + 1];
				const d = indexArray[y][x + 1];
				if (radiusTop > 0 || y !== 0) {
					indices.push(a, b, d);
					groupCount += 3;
				}
				if (radiusBottom > 0 || y !== heightSegments - 1) {
					indices.push(b, c, d);
					groupCount += 3;
				}
			}
			scope.addGroup(groupStart, groupCount, 0);
			groupStart += groupCount;
		}
		function generateCap(top) {
			const centerIndexStart = index;
			const uv = new Vector2();
			const vertex = new Vector3();
			let groupCount = 0;
			const radius = top === true ? radiusTop : radiusBottom;
			const sign = top === true ? 1 : -1;
			for (let x = 1; x <= radialSegments; x++) {
				vertices.push(0, halfHeight * sign, 0);
				normals.push(0, sign, 0);
				uvs.push(.5, .5);
				index++;
			}
			const centerIndexEnd = index;
			for (let x = 0; x <= radialSegments; x++) {
				const theta = x / radialSegments * thetaLength + thetaStart;
				const cosTheta = Math.cos(theta);
				const sinTheta = Math.sin(theta);
				vertex.x = radius * sinTheta;
				vertex.y = halfHeight * sign;
				vertex.z = radius * cosTheta;
				vertices.push(vertex.x, vertex.y, vertex.z);
				normals.push(0, sign, 0);
				uv.x = cosTheta * .5 + .5;
				uv.y = sinTheta * .5 * sign + .5;
				uvs.push(uv.x, uv.y);
				index++;
			}
			for (let x = 0; x < radialSegments; x++) {
				const c = centerIndexStart + x;
				const i = centerIndexEnd + x;
				if (top === true) indices.push(i, i + 1, c);
				else indices.push(i + 1, i, c);
				groupCount += 3;
			}
			scope.addGroup(groupStart, groupCount, top === true ? 1 : 2);
			groupStart += groupCount;
		}
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {CylinderGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new CylinderGeometry(data.radiusTop, data.radiusBottom, data.height, data.radialSegments, data.heightSegments, data.openEnded, data.thetaStart, data.thetaLength);
	}
};
/**
* A geometry class for representing a cone.
*
* ```js
* const geometry = new THREE.ConeGeometry( 5, 20, 32 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const cone = new THREE.Mesh(geometry, material );
* scene.add( cone );
* ```
*
* @augments CylinderGeometry
* @demo scenes/geometry-browser.html#ConeGeometry
*/
var ConeGeometry = class ConeGeometry extends CylinderGeometry {
	/**
	* Constructs a new cone geometry.
	*
	* @param {number} [radius=1] - Radius of the cone base.
	* @param {number} [height=1] - Height of the cone.
	* @param {number} [radialSegments=32] - Number of segmented faces around the circumference of the cone.
	* @param {number} [heightSegments=1] - Number of rows of faces along the height of the cone.
	* @param {boolean} [openEnded=false] - Whether the base of the cone is open or capped.
	* @param {number} [thetaStart=0] - Start angle for first segment, in radians.
	* @param {number} [thetaLength=Math.PI*2] - The central angle, often called theta, of the circular sector, in radians.
	* The default value results in a complete cone.
	*/
	constructor(radius = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
		super(0, radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength);
		this.type = "ConeGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			height,
			radialSegments,
			heightSegments,
			openEnded,
			thetaStart,
			thetaLength
		};
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {ConeGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new ConeGeometry(data.radius, data.height, data.radialSegments, data.heightSegments, data.openEnded, data.thetaStart, data.thetaLength);
	}
};
/**
* A polyhedron is a solid in three dimensions with flat faces. This class
* will take an array of vertices, project them onto a sphere, and then
* divide them up to the desired level of detail.
*
* @augments BufferGeometry
*/
var PolyhedronGeometry = class PolyhedronGeometry extends BufferGeometry {
	/**
	* Constructs a new polyhedron geometry.
	*
	* @param {Array<number>} [vertices] - A flat array of vertices describing the base shape.
	* @param {Array<number>} [indices] - A flat array of indices describing the base shape.
	* @param {number} [radius=1] - The radius of the shape.
	* @param {number} [detail=0] - How many levels to subdivide the geometry. The more detail, the smoother the shape.
	*/
	constructor(vertices = [], indices = [], radius = 1, detail = 0) {
		super();
		this.type = "PolyhedronGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			vertices,
			indices,
			radius,
			detail
		};
		const vertexBuffer = [];
		const uvBuffer = [];
		subdivide(detail);
		applyRadius(radius);
		generateUVs();
		this.setAttribute("position", new Float32BufferAttribute(vertexBuffer, 3));
		this.setAttribute("normal", new Float32BufferAttribute(vertexBuffer.slice(), 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvBuffer, 2));
		if (detail === 0) this.computeVertexNormals();
		else this.normalizeNormals();
		function subdivide(detail) {
			const a = new Vector3();
			const b = new Vector3();
			const c = new Vector3();
			for (let i = 0; i < indices.length; i += 3) {
				getVertexByIndex(indices[i + 0], a);
				getVertexByIndex(indices[i + 1], b);
				getVertexByIndex(indices[i + 2], c);
				subdivideFace(a, b, c, detail);
			}
		}
		function subdivideFace(a, b, c, detail) {
			const cols = detail + 1;
			const v = [];
			for (let i = 0; i <= cols; i++) {
				v[i] = [];
				const aj = a.clone().lerp(c, i / cols);
				const bj = b.clone().lerp(c, i / cols);
				const rows = cols - i;
				for (let j = 0; j <= rows; j++) if (j === 0 && i === cols) v[i][j] = aj;
				else v[i][j] = aj.clone().lerp(bj, j / rows);
			}
			for (let i = 0; i < cols; i++) for (let j = 0; j < 2 * (cols - i) - 1; j++) {
				const k = Math.floor(j / 2);
				if (j % 2 === 0) {
					pushVertex(v[i][k + 1]);
					pushVertex(v[i + 1][k]);
					pushVertex(v[i][k]);
				} else {
					pushVertex(v[i][k + 1]);
					pushVertex(v[i + 1][k + 1]);
					pushVertex(v[i + 1][k]);
				}
			}
		}
		function applyRadius(radius) {
			const vertex = new Vector3();
			for (let i = 0; i < vertexBuffer.length; i += 3) {
				vertex.x = vertexBuffer[i + 0];
				vertex.y = vertexBuffer[i + 1];
				vertex.z = vertexBuffer[i + 2];
				vertex.normalize().multiplyScalar(radius);
				vertexBuffer[i + 0] = vertex.x;
				vertexBuffer[i + 1] = vertex.y;
				vertexBuffer[i + 2] = vertex.z;
			}
		}
		function generateUVs() {
			const vertex = new Vector3();
			for (let i = 0; i < vertexBuffer.length; i += 3) {
				vertex.x = vertexBuffer[i + 0];
				vertex.y = vertexBuffer[i + 1];
				vertex.z = vertexBuffer[i + 2];
				const u = azimuth(vertex) / 2 / Math.PI + .5;
				const v = inclination(vertex) / Math.PI + .5;
				uvBuffer.push(u, 1 - v);
			}
			correctUVs();
			correctSeam();
		}
		function correctSeam() {
			for (let i = 0; i < uvBuffer.length; i += 6) {
				const x0 = uvBuffer[i + 0];
				const x1 = uvBuffer[i + 2];
				const x2 = uvBuffer[i + 4];
				if (Math.max(x0, x1, x2) > .9 && Math.min(x0, x1, x2) < .1) {
					if (x0 < .2) uvBuffer[i + 0] += 1;
					if (x1 < .2) uvBuffer[i + 2] += 1;
					if (x2 < .2) uvBuffer[i + 4] += 1;
				}
			}
		}
		function pushVertex(vertex) {
			vertexBuffer.push(vertex.x, vertex.y, vertex.z);
		}
		function getVertexByIndex(index, vertex) {
			const stride = index * 3;
			vertex.x = vertices[stride + 0];
			vertex.y = vertices[stride + 1];
			vertex.z = vertices[stride + 2];
		}
		function correctUVs() {
			const a = new Vector3();
			const b = new Vector3();
			const c = new Vector3();
			const centroid = new Vector3();
			const uvA = new Vector2();
			const uvB = new Vector2();
			const uvC = new Vector2();
			for (let i = 0, j = 0; i < vertexBuffer.length; i += 9, j += 6) {
				a.set(vertexBuffer[i + 0], vertexBuffer[i + 1], vertexBuffer[i + 2]);
				b.set(vertexBuffer[i + 3], vertexBuffer[i + 4], vertexBuffer[i + 5]);
				c.set(vertexBuffer[i + 6], vertexBuffer[i + 7], vertexBuffer[i + 8]);
				uvA.set(uvBuffer[j + 0], uvBuffer[j + 1]);
				uvB.set(uvBuffer[j + 2], uvBuffer[j + 3]);
				uvC.set(uvBuffer[j + 4], uvBuffer[j + 5]);
				centroid.copy(a).add(b).add(c).divideScalar(3);
				const azi = azimuth(centroid);
				correctUV(uvA, j + 0, a, azi);
				correctUV(uvB, j + 2, b, azi);
				correctUV(uvC, j + 4, c, azi);
			}
		}
		function correctUV(uv, stride, vector, azimuth) {
			if (azimuth < 0 && uv.x === 1) uvBuffer[stride] = uv.x - 1;
			if (vector.x === 0 && vector.z === 0) uvBuffer[stride] = azimuth / 2 / Math.PI + .5;
		}
		function azimuth(vector) {
			return Math.atan2(vector.z, -vector.x);
		}
		function inclination(vector) {
			return Math.atan2(-vector.y, Math.sqrt(vector.x * vector.x + vector.z * vector.z));
		}
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {PolyhedronGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new PolyhedronGeometry(data.vertices, data.indices, data.radius, data.detail);
	}
};
/**
* A geometry class for representing a dodecahedron.
*
* ```js
* const geometry = new THREE.DodecahedronGeometry();
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const dodecahedron = new THREE.Mesh( geometry, material );
* scene.add( dodecahedron );
* ```
*
* @augments PolyhedronGeometry
* @demo scenes/geometry-browser.html#DodecahedronGeometry
*/
var DodecahedronGeometry = class DodecahedronGeometry extends PolyhedronGeometry {
	/**
	* Constructs a new dodecahedron geometry.
	*
	* @param {number} [radius=1] - Radius of the dodecahedron.
	* @param {number} [detail=0] - Setting this to a value greater than `0` adds vertices making it no longer a dodecahedron.
	*/
	constructor(radius = 1, detail = 0) {
		const t = (1 + Math.sqrt(5)) / 2;
		const r = 1 / t;
		const vertices = [
			-1,
			-1,
			-1,
			-1,
			-1,
			1,
			-1,
			1,
			-1,
			-1,
			1,
			1,
			1,
			-1,
			-1,
			1,
			-1,
			1,
			1,
			1,
			-1,
			1,
			1,
			1,
			0,
			-r,
			-t,
			0,
			-r,
			t,
			0,
			r,
			-t,
			0,
			r,
			t,
			-r,
			-t,
			0,
			-r,
			t,
			0,
			r,
			-t,
			0,
			r,
			t,
			0,
			-t,
			0,
			-r,
			t,
			0,
			-r,
			-t,
			0,
			r,
			t,
			0,
			r
		];
		super(vertices, [
			3,
			11,
			7,
			3,
			7,
			15,
			3,
			15,
			13,
			7,
			19,
			17,
			7,
			17,
			6,
			7,
			6,
			15,
			17,
			4,
			8,
			17,
			8,
			10,
			17,
			10,
			6,
			8,
			0,
			16,
			8,
			16,
			2,
			8,
			2,
			10,
			0,
			12,
			1,
			0,
			1,
			18,
			0,
			18,
			16,
			6,
			10,
			2,
			6,
			2,
			13,
			6,
			13,
			15,
			2,
			16,
			18,
			2,
			18,
			3,
			2,
			3,
			13,
			18,
			1,
			9,
			18,
			9,
			11,
			18,
			11,
			3,
			4,
			14,
			12,
			4,
			12,
			0,
			4,
			0,
			8,
			11,
			9,
			5,
			11,
			5,
			19,
			11,
			19,
			7,
			19,
			5,
			14,
			19,
			14,
			4,
			19,
			4,
			17,
			1,
			12,
			14,
			1,
			14,
			5,
			1,
			5,
			9
		], radius, detail);
		this.type = "DodecahedronGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			detail
		};
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {DodecahedronGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new DodecahedronGeometry(data.radius, data.detail);
	}
};
/**
* A geometry class for representing an icosahedron.
*
* ```js
* const geometry = new THREE.IcosahedronGeometry();
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const icosahedron = new THREE.Mesh( geometry, material );
* scene.add( icosahedron );
* ```
*
* @augments PolyhedronGeometry
* @demo scenes/geometry-browser.html#IcosahedronGeometry
*/
var IcosahedronGeometry = class IcosahedronGeometry extends PolyhedronGeometry {
	/**
	* Constructs a new icosahedron geometry.
	*
	* @param {number} [radius=1] - Radius of the icosahedron.
	* @param {number} [detail=0] - Setting this to a value greater than `0` adds vertices making it no longer a icosahedron.
	*/
	constructor(radius = 1, detail = 0) {
		const t = (1 + Math.sqrt(5)) / 2;
		const vertices = [
			-1,
			t,
			0,
			1,
			t,
			0,
			-1,
			-t,
			0,
			1,
			-t,
			0,
			0,
			-1,
			t,
			0,
			1,
			t,
			0,
			-1,
			-t,
			0,
			1,
			-t,
			t,
			0,
			-1,
			t,
			0,
			1,
			-t,
			0,
			-1,
			-t,
			0,
			1
		];
		super(vertices, [
			0,
			11,
			5,
			0,
			5,
			1,
			0,
			1,
			7,
			0,
			7,
			10,
			0,
			10,
			11,
			1,
			5,
			9,
			5,
			11,
			4,
			11,
			10,
			2,
			10,
			7,
			6,
			7,
			1,
			8,
			3,
			9,
			4,
			3,
			4,
			2,
			3,
			2,
			6,
			3,
			6,
			8,
			3,
			8,
			9,
			4,
			9,
			5,
			2,
			4,
			11,
			6,
			2,
			10,
			8,
			6,
			7,
			9,
			8,
			1
		], radius, detail);
		this.type = "IcosahedronGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			detail
		};
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {IcosahedronGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new IcosahedronGeometry(data.radius, data.detail);
	}
};
/**
* A geometry class for representing a plane.
*
* ```js
* const geometry = new THREE.PlaneGeometry( 1, 1 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00, side: THREE.DoubleSide } );
* const plane = new THREE.Mesh( geometry, material );
* scene.add( plane );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#PlaneGeometry
*/
var PlaneGeometry = class PlaneGeometry extends BufferGeometry {
	/**
	* Constructs a new plane geometry.
	*
	* @param {number} [width=1] - The width along the X axis.
	* @param {number} [height=1] - The height along the Y axis
	* @param {number} [widthSegments=1] - The number of segments along the X axis.
	* @param {number} [heightSegments=1] - The number of segments along the Y axis.
	*/
	constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
		super();
		this.type = "PlaneGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			width,
			height,
			widthSegments,
			heightSegments
		};
		const width_half = width / 2;
		const height_half = height / 2;
		const gridX = Math.floor(widthSegments);
		const gridY = Math.floor(heightSegments);
		const gridX1 = gridX + 1;
		const gridY1 = gridY + 1;
		const segment_width = width / gridX;
		const segment_height = height / gridY;
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		for (let iy = 0; iy < gridY1; iy++) {
			const y = iy * segment_height - height_half;
			for (let ix = 0; ix < gridX1; ix++) {
				const x = ix * segment_width - width_half;
				vertices.push(x, -y, 0);
				normals.push(0, 0, 1);
				uvs.push(ix / gridX);
				uvs.push(1 - iy / gridY);
			}
		}
		for (let iy = 0; iy < gridY; iy++) for (let ix = 0; ix < gridX; ix++) {
			const a = ix + gridX1 * iy;
			const b = ix + gridX1 * (iy + 1);
			const c = ix + 1 + gridX1 * (iy + 1);
			const d = ix + 1 + gridX1 * iy;
			indices.push(a, b, d);
			indices.push(b, c, d);
		}
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {PlaneGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new PlaneGeometry(data.width, data.height, data.widthSegments, data.heightSegments);
	}
};
/**
* A class for generating a sphere geometry.
*
* ```js
* const geometry = new THREE.SphereGeometry( 15, 32, 16 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const sphere = new THREE.Mesh( geometry, material );
* scene.add( sphere );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#SphereGeometry
*/
var SphereGeometry = class SphereGeometry extends BufferGeometry {
	/**
	* Constructs a new sphere geometry.
	*
	* @param {number} [radius=1] - The sphere radius.
	* @param {number} [widthSegments=32] - The number of horizontal segments. Minimum value is `3`.
	* @param {number} [heightSegments=16] - The number of vertical segments. Minimum value is `2`.
	* @param {number} [phiStart=0] - The horizontal starting angle in radians.
	* @param {number} [phiLength=Math.PI*2] - The horizontal sweep angle size.
	* @param {number} [thetaStart=0] - The vertical starting angle in radians.
	* @param {number} [thetaLength=Math.PI] - The vertical sweep angle size.
	*/
	constructor(radius = 1, widthSegments = 32, heightSegments = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
		super();
		this.type = "SphereGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			widthSegments,
			heightSegments,
			phiStart,
			phiLength,
			thetaStart,
			thetaLength
		};
		widthSegments = Math.max(3, Math.floor(widthSegments));
		heightSegments = Math.max(2, Math.floor(heightSegments));
		const thetaEnd = Math.min(thetaStart + thetaLength, Math.PI);
		let index = 0;
		const grid = [];
		const vertex = new Vector3();
		const normal = new Vector3();
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		for (let iy = 0; iy <= heightSegments; iy++) {
			const verticesRow = [];
			const v = iy / heightSegments;
			const theta = thetaStart + v * thetaLength;
			const y = radius * Math.cos(theta);
			const ringRadius = Math.sqrt(radius * radius - y * y);
			let uOffset = 0;
			if (iy === 0 && thetaStart === 0) uOffset = .5 / widthSegments;
			else if (iy === heightSegments && thetaEnd === Math.PI) uOffset = -.5 / widthSegments;
			for (let ix = 0; ix <= widthSegments; ix++) {
				const u = ix / widthSegments;
				const phi = phiStart + u * phiLength;
				vertex.x = -ringRadius * Math.cos(phi);
				vertex.y = y;
				vertex.z = ringRadius * Math.sin(phi);
				vertices.push(vertex.x, vertex.y, vertex.z);
				normal.copy(vertex).normalize();
				normals.push(normal.x, normal.y, normal.z);
				uvs.push(u + uOffset, 1 - v);
				verticesRow.push(index++);
			}
			grid.push(verticesRow);
		}
		for (let iy = 0; iy < heightSegments; iy++) for (let ix = 0; ix < widthSegments; ix++) {
			const a = grid[iy][ix + 1];
			const b = grid[iy][ix];
			const c = grid[iy + 1][ix];
			const d = grid[iy + 1][ix + 1];
			if (iy !== 0 || thetaStart > 0) indices.push(a, b, d);
			if (iy !== heightSegments - 1 || thetaEnd < Math.PI) indices.push(b, c, d);
		}
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {SphereGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new SphereGeometry(data.radius, data.widthSegments, data.heightSegments, data.phiStart, data.phiLength, data.thetaStart, data.thetaLength);
	}
};
/**
* A geometry class for representing an torus.
*
* ```js
* const geometry = new THREE.TorusGeometry( 10, 3, 16, 100 );
* const material = new THREE.MeshBasicMaterial( { color: 0xffff00 } );
* const torus = new THREE.Mesh( geometry, material );
* scene.add( torus );
* ```
*
* @augments BufferGeometry
* @demo scenes/geometry-browser.html#TorusGeometry
*/
var TorusGeometry = class TorusGeometry extends BufferGeometry {
	/**
	* Constructs a new torus geometry.
	*
	* @param {number} [radius=1] - Radius of the torus, from the center of the torus to the center of the tube.
	* @param {number} [tube=0.4] - Radius of the tube. Must be smaller than `radius`.
	* @param {number} [radialSegments=12] - The number of radial segments.
	* @param {number} [tubularSegments=48] - The number of tubular segments.
	* @param {number} [arc=Math.PI*2] - Central angle in radians.
	* @param {number} [thetaStart=0] - Start of the tubular sweep in radians.
	* @param {number} [thetaLength=Math.PI*2] - Length of the tubular sweep in radians.
	*/
	constructor(radius = 1, tube = .4, radialSegments = 12, tubularSegments = 48, arc = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI * 2) {
		super();
		this.type = "TorusGeometry";
		/**
		* Holds the constructor parameters that have been
		* used to generate the geometry. Any modification
		* after instantiation does not change the geometry.
		*
		* @type {Object}
		*/
		this.parameters = {
			radius,
			tube,
			radialSegments,
			tubularSegments,
			arc,
			thetaStart,
			thetaLength
		};
		radialSegments = Math.floor(radialSegments);
		tubularSegments = Math.floor(tubularSegments);
		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];
		const center = new Vector3();
		const vertex = new Vector3();
		const normal = new Vector3();
		for (let j = 0; j <= radialSegments; j++) {
			const v = thetaStart + j / radialSegments * thetaLength;
			for (let i = 0; i <= tubularSegments; i++) {
				const u = i / tubularSegments * arc;
				vertex.x = (radius + tube * Math.cos(v)) * Math.cos(u);
				vertex.y = (radius + tube * Math.cos(v)) * Math.sin(u);
				vertex.z = tube * Math.sin(v);
				vertices.push(vertex.x, vertex.y, vertex.z);
				center.x = radius * Math.cos(u);
				center.y = radius * Math.sin(u);
				normal.subVectors(vertex, center).normalize();
				normals.push(normal.x, normal.y, normal.z);
				uvs.push(i / tubularSegments);
				uvs.push(j / radialSegments);
			}
		}
		for (let j = 1; j <= radialSegments; j++) for (let i = 1; i <= tubularSegments; i++) {
			const a = (tubularSegments + 1) * j + i - 1;
			const b = (tubularSegments + 1) * (j - 1) + i - 1;
			const c = (tubularSegments + 1) * (j - 1) + i;
			const d = (tubularSegments + 1) * j + i;
			indices.push(a, b, d);
			indices.push(b, c, d);
		}
		this.setIndex(indices);
		this.setAttribute("position", new Float32BufferAttribute(vertices, 3));
		this.setAttribute("normal", new Float32BufferAttribute(normals, 3));
		this.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	}
	copy(source) {
		super.copy(source);
		this.parameters = Object.assign({}, source.parameters);
		return this;
	}
	/**
	* Factory method for creating an instance of this class from the given
	* JSON object.
	*
	* @param {Object} data - A JSON object representing the serialized geometry.
	* @return {TorusGeometry} A new instance.
	*/
	static fromJSON(data) {
		return new TorusGeometry(data.radius, data.tube, data.radialSegments, data.tubularSegments, data.arc, data.thetaStart, data.thetaLength);
	}
};
/**
* A standard physically based material, using Metallic-Roughness workflow.
*
* Physically based rendering (PBR) has recently become the standard in many
* 3D applications, such as [Unity](https://blogs.unity3d.com/2014/10/29/physically-based-shading-in-unity-5-a-primer/),
* [Unreal](https://docs.unrealengine.com/latest/INT/Engine/Rendering/Materials/PhysicallyBased/) and
* [3D Studio Max](http://area.autodesk.com/blogs/the-3ds-max-blog/what039s-new-for-rendering-in-3ds-max-2017).
*
* This approach differs from older approaches in that instead of using
* approximations for the way in which light interacts with a surface, a
* physically correct model is used. The idea is that, instead of tweaking
* materials to look good under specific lighting, a material can be created
* that will react 'correctly' under all lighting scenarios.
*
* In practice this gives a more accurate and realistic looking result than
* the {@link MeshLambertMaterial} or {@link MeshPhongMaterial}, at the cost of
* being somewhat more computationally expensive. `MeshStandardMaterial` uses per-fragment
* shading.
*
* Note that for best results you should always specify an environment map when using this material.
*
* For a non-technical introduction to the concept of PBR and how to set up a
* PBR material, check out these articles by the people at [marmoset](https://www.marmoset.co):
*
* - [Basic Theory of Physically Based Rendering](https://www.marmoset.co/posts/basic-theory-of-physically-based-rendering/)
* - [Physically Based Rendering and You Can Too](https://www.marmoset.co/posts/physically-based-rendering-and-you-can-too/)
*
* Technical details of the approach used in three.js (and most other PBR systems) can be found is this
* [paper from Disney](https://media.disneyanimation.com/uploads/production/publication_asset/48/asset/s2012_pbs_disney_brdf_notes_v3.pdf)
* (pdf), by Brent Burley.
*
* @augments Material
* @demo scenes/material-browser.html#MeshStandardMaterial
*/
var MeshStandardMaterial = class extends Material {
	/**
	* Constructs a new mesh standard material.
	*
	* @param {Object} [parameters] - An object with one or more properties
	* defining the material's appearance. Any property of the material
	* (including any property from inherited materials) can be passed
	* in here. Color values can be passed any type of value accepted
	* by {@link Color#set}.
	*/
	constructor(parameters) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isMeshStandardMaterial = true;
		this.type = "MeshStandardMaterial";
		this.defines = { "STANDARD": "" };
		/**
		* Color of the material.
		*
		* @type {Color}
		* @default (1,1,1)
		*/
		this.color = new Color(0xffffff);
		/**
		* How rough the material appears. `0.0` means a smooth mirror reflection, `1.0`
		* means fully diffuse. If `roughnessMap` is also provided,
		* both values are multiplied.
		*
		* @type {number}
		* @default 1
		*/
		this.roughness = 1;
		/**
		* How much the material is like a metal. Non-metallic materials such as wood
		* or stone use `0.0`, metallic use `1.0`, with nothing (usually) in between.
		* A value between `0.0` and `1.0` could be used for a rusty metal look.
		* If `metalnessMap` is also provided, both values are multiplied.
		*
		* @type {number}
		* @default 0
		*/
		this.metalness = 0;
		/**
		* The color map. May optionally include an alpha channel, typically combined
		* with {@link Material#transparent} or {@link Material#alphaTest}. The texture map
		* color is modulated by the diffuse `color`.
		*
		* `map` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `map` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.map = null;
		/**
		* The light map. Requires a second set of UVs.
		*
		* `lightMap` represents pre-baked illuminance data, and the texture must be assigned
		* a {@link Texture#colorSpace}. Most `lightMap` textures set
		* `texture.colorSpace = LinearSRGBColorSpace` and use float-type formats
		* such as `.exr` or `.hdr`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.lightMap = null;
		/**
		* Intensity of the baked light.
		*
		* @type {number}
		* @default 1
		*/
		this.lightMapIntensity = 1;
		/**
		* The red channel of this texture is used as the ambient occlusion map.
		* Requires a second set of UVs.
		*
		* `aoMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.aoMap = null;
		/**
		* Intensity of the ambient occlusion effect. Range is `[0,1]`, where `0`
		* disables ambient occlusion. Where intensity is `1` and the AO map's
		* red channel is also `1`, ambient light is fully occluded on a surface.
		*
		* @type {number}
		* @default 1
		*/
		this.aoMapIntensity = 1;
		/**
		* Emissive (light) color of the material, essentially a solid color
		* unaffected by other lighting.
		*
		* @type {Color}
		* @default (0,0,0)
		*/
		this.emissive = new Color(0);
		/**
		* Intensity of the emissive light. Modulates the emissive color.
		*
		* @type {number}
		* @default 1
		*/
		this.emissiveIntensity = 1;
		/**
		* Set emissive (glow) map. The emissive map color is modulated by the
		* emissive color and the emissive intensity. If you have an emissive map,
		* be sure to set the emissive color to something other than black.
		*
		* `emissiveMap` represents color data, and the texture must be assigned a
		* {@link Texture#colorSpace}. Most `emissiveMap` textures set
		* `texture.colorSpace = SRGBColorSpace`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.emissiveMap = null;
		/**
		* The texture to create a bump map. The black and white values map to the
		* perceived depth in relation to the lights. Bump doesn't actually affect
		* the geometry of the object, only the lighting. If a normal map is defined
		* this will be ignored.
		*
		* `bumpMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.bumpMap = null;
		/**
		* How much the bump map affects the material. Typical range is `[0,1]`.
		*
		* @type {number}
		* @default 1
		*/
		this.bumpScale = 1;
		/**
		* The texture to create a normal map. The RGB values affect the surface
		* normal for each pixel fragment and change the way the color is lit. Normal
		* maps do not change the actual shape of the surface, only the lighting. In
		* case the material has a normal map authored using the left handed
		* convention, the `y` component of `normalScale` should be negated to compensate
		* for the different handedness.
		*
		* `normalMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.normalMap = null;
		/**
		* The type of normal map.
		*
		* @type {(TangentSpaceNormalMap|ObjectSpaceNormalMap)}
		* @default TangentSpaceNormalMap
		*/
		this.normalMapType = 0;
		/**
		* How much the normal map affects the material. Typical value range is `[0,1]`.
		*
		* @type {Vector2}
		* @default (1,1)
		*/
		this.normalScale = new Vector2(1, 1);
		/**
		* The displacement map affects the position of the mesh's vertices. Unlike
		* other maps which only affect the light and shade of the material the
		* displaced vertices can cast shadows, block other objects, and otherwise
		* act as real geometry. The displacement texture is an image where the value
		* of each pixel (white being the highest) is mapped against, and
		* repositions, the vertices of the mesh. For best results, pair a
		* displacement map with a matching normal map, since the renderer can
		* not recompute surface normals from the displaced vertices.
		*
		* `displacementMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.displacementMap = null;
		/**
		* How much the displacement map affects the mesh (where black is no
		* displacement, and white is maximum displacement). Without a displacement
		* map set, this value is not applied.
		*
		* @type {number}
		* @default 0
		*/
		this.displacementScale = 1;
		/**
		* The offset of the displacement map's values on the mesh's vertices.
		* The bias is added to the scaled sample of the displacement map.
		* Without a displacement map set, this value is not applied.
		*
		* @type {number}
		* @default 0
		*/
		this.displacementBias = 0;
		/**
		* The green channel of this texture is used to alter the roughness of the
		* material.
		*
		* `roughnessMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.roughnessMap = null;
		/**
		* The blue channel of this texture is used to alter the metalness of the
		* material.
		*
		* `metalnessMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.metalnessMap = null;
		/**
		* The alpha map is a grayscale texture that controls the opacity across the
		* surface (black: fully transparent; white: fully opaque).
		*
		* Only the color of the texture is used, ignoring the alpha channel if one
		* exists. For RGB and RGBA textures, the renderer will use the green channel
		* when sampling this texture due to the extra bit of precision provided for
		* green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and
		* luminance/alpha textures will also still work as expected.
		*
		* `alphaMap` represents non-color data. Any texture assigned must have
		* `texture.colorSpace = NoColorSpace` (default).
		*
		* @type {?Texture}
		* @default null
		*/
		this.alphaMap = null;
		/**
		* The environment map. To ensure a physically correct rendering, environment maps
		* are internally pre-processed with {@link PMREMGenerator}.
		*
		* `envMap` represents luminance data, and the texture must be assigned
		* a {@link Texture#colorSpace}. Most `envMap` textures set
		* `texture.colorSpace = LinearSRGBColorSpace` and use float-type formats
		* such as `.exr` or `.hdr`.
		*
		* @type {?Texture}
		* @default null
		*/
		this.envMap = null;
		/**
		* The rotation of the environment map in radians.
		*
		* @type {Euler}
		* @default (0,0,0)
		*/
		this.envMapRotation = new Euler();
		/**
		* Scales the effect of the environment map by multiplying its color.
		*
		* @type {number}
		* @default 1
		*/
		this.envMapIntensity = 1;
		/**
		* Renders the geometry as a wireframe.
		*
		* @type {boolean}
		* @default false
		*/
		this.wireframe = false;
		/**
		* Controls the thickness of the wireframe.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {number}
		* @default 1
		*/
		this.wireframeLinewidth = 1;
		/**
		* Defines appearance of wireframe ends.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('round'|'bevel'|'miter')}
		* @default 'round'
		*/
		this.wireframeLinecap = "round";
		/**
		* Defines appearance of wireframe joints.
		*
		* Can only be used with {@link SVGRenderer}.
		*
		* @type {('round'|'bevel'|'miter')}
		* @default 'round'
		*/
		this.wireframeLinejoin = "round";
		/**
		* Whether the material is rendered with flat shading or not.
		*
		* @type {boolean}
		* @default false
		*/
		this.flatShading = false;
		/**
		* Whether the material is affected by fog or not.
		*
		* @type {boolean}
		* @default true
		*/
		this.fog = true;
		this.setValues(parameters);
	}
	copy(source) {
		super.copy(source);
		this.defines = { "STANDARD": "" };
		this.color.copy(source.color);
		this.roughness = source.roughness;
		this.metalness = source.metalness;
		this.map = source.map;
		this.lightMap = source.lightMap;
		this.lightMapIntensity = source.lightMapIntensity;
		this.aoMap = source.aoMap;
		this.aoMapIntensity = source.aoMapIntensity;
		this.emissive.copy(source.emissive);
		this.emissiveMap = source.emissiveMap;
		this.emissiveIntensity = source.emissiveIntensity;
		this.bumpMap = source.bumpMap;
		this.bumpScale = source.bumpScale;
		this.normalMap = source.normalMap;
		this.normalMapType = source.normalMapType;
		this.normalScale.copy(source.normalScale);
		this.displacementMap = source.displacementMap;
		this.displacementScale = source.displacementScale;
		this.displacementBias = source.displacementBias;
		this.roughnessMap = source.roughnessMap;
		this.metalnessMap = source.metalnessMap;
		this.alphaMap = source.alphaMap;
		this.envMap = source.envMap;
		this.envMapRotation.copy(source.envMapRotation);
		this.envMapIntensity = source.envMapIntensity;
		this.wireframe = source.wireframe;
		this.wireframeLinewidth = source.wireframeLinewidth;
		this.wireframeLinecap = source.wireframeLinecap;
		this.wireframeLinejoin = source.wireframeLinejoin;
		this.flatShading = source.flatShading;
		this.fog = source.fog;
		return this;
	}
};
/**
* Converts an array to a specific type.
*
* @param {TypedArray|Array} array - The array to convert.
* @param {TypedArray.constructor} type - The constructor of a typed array that defines the new type.
* @return {TypedArray} The converted array.
*/
function convertArray(array, type) {
	if (!array || array.constructor === type) return array;
	if (typeof type.BYTES_PER_ELEMENT === "number") return new type(array);
	return Array.prototype.slice.call(array);
}
/**
* Returns `true` if the given keyframe track settings hold Bezier tangent data.
*
* @param {?Object} settings - The settings of a keyframe track.
* @return {boolean} Whether both tangent arrays are defined or not.
*/
function hasTangents(settings) {
	return settings !== void 0 && settings.inTangents !== void 0 && settings.outTangents !== void 0;
}
/**
* Abstract base class of interpolants over parametric samples.
*
* The parameter domain is one dimensional, typically the time or a path
* along a curve defined by the data.
*
* The sample values can have any dimensionality and derived classes may
* apply special interpretations to the data.
*
* This class provides the interval seek in a Template Method, deferring
* the actual interpolation to derived classes.
*
* Time complexity is O(1) for linear access crossing at most two points
* and O(log N) for random access, where N is the number of positions.
*
* References: {@link http://www.oodesign.com/template-method-pattern.html}
*
* @abstract
*/
var Interpolant = class {
	/**
	* Constructs a new interpolant.
	*
	* @param {TypedArray} parameterPositions - The parameter positions hold the interpolation factors.
	* @param {TypedArray} sampleValues - The sample values.
	* @param {number} sampleSize - The sample size
	* @param {TypedArray} [resultBuffer] - The result buffer.
	*/
	constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
		/**
		* The parameter positions.
		*
		* @type {TypedArray}
		*/
		this.parameterPositions = parameterPositions;
		/**
		* A cache index.
		*
		* @private
		* @type {number}
		* @default 0
		*/
		this._cachedIndex = 0;
		/**
		* The result buffer.
		*
		* @type {TypedArray}
		*/
		this.resultBuffer = resultBuffer !== void 0 ? resultBuffer : new sampleValues.constructor(sampleSize);
		/**
		* The sample values.
		*
		* @type {TypedArray}
		*/
		this.sampleValues = sampleValues;
		/**
		* The value size.
		*
		* @type {TypedArray}
		*/
		this.valueSize = sampleSize;
		/**
		* The interpolation settings.
		*
		* @type {?Object}
		* @default null
		*/
		this.settings = null;
		/**
		* The default settings object.
		*
		* @type {Object}
		*/
		this.DefaultSettings_ = {};
	}
	/**
	* Evaluate the interpolant at position `t`.
	*
	* @param {number} t - The interpolation factor.
	* @return {TypedArray} The result buffer.
	*/
	evaluate(t) {
		const pp = this.parameterPositions;
		let i1 = this._cachedIndex, t1 = pp[i1], t0 = pp[i1 - 1];
		validate_interval: {
			seek: {
				let right;
				linear_scan: {
					forward_scan: if (!(t < t1)) {
						for (let giveUpAt = i1 + 2;;) {
							if (t1 === void 0) {
								if (t < t0) break forward_scan;
								i1 = pp.length;
								this._cachedIndex = i1;
								return this.copySampleValue_(i1 - 1);
							}
							if (i1 === giveUpAt) break;
							t0 = t1;
							t1 = pp[++i1];
							if (t < t1) break seek;
						}
						right = pp.length;
						break linear_scan;
					}
					if (!(t >= t0)) {
						const t1global = pp[1];
						if (t < t1global) {
							i1 = 2;
							t0 = t1global;
						}
						for (let giveUpAt = i1 - 2;;) {
							if (t0 === void 0) {
								this._cachedIndex = 0;
								return this.copySampleValue_(0);
							}
							if (i1 === giveUpAt) break;
							t1 = t0;
							t0 = pp[--i1 - 1];
							if (t >= t0) break seek;
						}
						right = i1;
						i1 = 0;
						break linear_scan;
					}
					break validate_interval;
				}
				while (i1 < right) {
					const mid = i1 + right >>> 1;
					if (t < pp[mid]) right = mid;
					else i1 = mid + 1;
				}
				t1 = pp[i1];
				t0 = pp[i1 - 1];
				if (t0 === void 0) {
					this._cachedIndex = 0;
					return this.copySampleValue_(0);
				}
				if (t1 === void 0) {
					i1 = pp.length;
					this._cachedIndex = i1;
					return this.copySampleValue_(i1 - 1);
				}
			}
			this._cachedIndex = i1;
			this.intervalChanged_(i1, t0, t1);
		}
		return this.interpolate_(i1, t0, t, t1);
	}
	/**
	* Returns the interpolation settings.
	*
	* @return {Object} The interpolation settings.
	*/
	getSettings_() {
		return this.settings || this.DefaultSettings_;
	}
	/**
	* Copies a sample value to the result buffer.
	*
	* @param {number} index - An index into the sample value buffer.
	* @return {TypedArray} The result buffer.
	*/
	copySampleValue_(index) {
		const result = this.resultBuffer, values = this.sampleValues, stride = this.valueSize, offset = index * stride;
		for (let i = 0; i !== stride; ++i) result[i] = values[offset + i];
		return result;
	}
	/**
	* Copies a sample value to the result buffer.
	*
	* @abstract
	* @param {number} i1 - An index into the sample value buffer.
	* @param {number} t0 - The previous interpolation factor.
	* @param {number} t - The current interpolation factor.
	* @param {number} t1 - The next interpolation factor.
	* @return {TypedArray} The result buffer.
	*/
	interpolate_() {
		throw new Error("THREE.Interpolant: Call to abstract method.");
	}
	/**
	* Optional method that is executed when the interval has changed.
	*
	* @param {number} i1 - An index into the sample value buffer.
	* @param {number} t0 - The previous interpolation factor.
	* @param {number} t - The current interpolation factor.
	*/
	intervalChanged_() {}
};
/**
* Fast and simple cubic spline interpolant.
*
* It was derived from a Hermitian construction setting the first derivative
* at each sample position to the linear slope between neighboring positions
* over their parameter interval.
*
* @augments Interpolant
*/
var CubicInterpolant = class extends Interpolant {
	/**
	* Constructs a new cubic interpolant.
	*
	* @param {TypedArray} parameterPositions - The parameter positions hold the interpolation factors.
	* @param {TypedArray} sampleValues - The sample values.
	* @param {number} sampleSize - The sample size
	* @param {TypedArray} [resultBuffer] - The result buffer.
	*/
	constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
		super(parameterPositions, sampleValues, sampleSize, resultBuffer);
		this._weightPrev = -0;
		this._offsetPrev = -0;
		this._weightNext = -0;
		this._offsetNext = -0;
		this.DefaultSettings_ = {
			endingStart: ZeroCurvatureEnding,
			endingEnd: ZeroCurvatureEnding
		};
	}
	intervalChanged_(i1, t0, t1) {
		const pp = this.parameterPositions;
		let iPrev = i1 - 2, iNext = i1 + 1, tPrev = pp[iPrev], tNext = pp[iNext];
		if (tPrev === void 0) switch (this.getSettings_().endingStart) {
			case ZeroSlopeEnding:
				iPrev = i1;
				tPrev = 2 * t0 - t1;
				break;
			case WrapAroundEnding:
				iPrev = pp.length - 2;
				tPrev = t0 + pp[iPrev] - pp[iPrev + 1];
				break;
			default:
				iPrev = i1;
				tPrev = t1;
		}
		if (tNext === void 0) switch (this.getSettings_().endingEnd) {
			case ZeroSlopeEnding:
				iNext = i1;
				tNext = 2 * t1 - t0;
				break;
			case WrapAroundEnding:
				iNext = 1;
				tNext = t1 + pp[1] - pp[0];
				break;
			default:
				iNext = i1 - 1;
				tNext = t0;
		}
		const halfDt = (t1 - t0) * .5, stride = this.valueSize;
		this._weightPrev = halfDt / (t0 - tPrev);
		this._weightNext = halfDt / (tNext - t1);
		this._offsetPrev = iPrev * stride;
		this._offsetNext = iNext * stride;
	}
	interpolate_(i1, t0, t, t1) {
		const result = this.resultBuffer, values = this.sampleValues, stride = this.valueSize, o1 = i1 * stride, o0 = o1 - stride, oP = this._offsetPrev, oN = this._offsetNext, wP = this._weightPrev, wN = this._weightNext, p = (t - t0) / (t1 - t0), pp = p * p, ppp = pp * p;
		const sP = -wP * ppp + 2 * wP * pp - wP * p;
		const s0 = (1 + wP) * ppp + (-1.5 - 2 * wP) * pp + (-.5 + wP) * p + 1;
		const s1 = (-1 - wN) * ppp + (1.5 + wN) * pp + .5 * p;
		const sN = wN * ppp - wN * pp;
		for (let i = 0; i !== stride; ++i) result[i] = sP * values[oP + i] + s0 * values[o0 + i] + s1 * values[o1 + i] + sN * values[oN + i];
		return result;
	}
};
/**
* A basic linear interpolant.
*
* @augments Interpolant
*/
var LinearInterpolant = class extends Interpolant {
	/**
	* Constructs a new linear interpolant.
	*
	* @param {TypedArray} parameterPositions - The parameter positions hold the interpolation factors.
	* @param {TypedArray} sampleValues - The sample values.
	* @param {number} sampleSize - The sample size
	* @param {TypedArray} [resultBuffer] - The result buffer.
	*/
	constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
		super(parameterPositions, sampleValues, sampleSize, resultBuffer);
	}
	interpolate_(i1, t0, t, t1) {
		const result = this.resultBuffer, values = this.sampleValues, stride = this.valueSize, offset1 = i1 * stride, offset0 = offset1 - stride, weight1 = (t - t0) / (t1 - t0), weight0 = 1 - weight1;
		for (let i = 0; i !== stride; ++i) result[i] = values[offset0 + i] * weight0 + values[offset1 + i] * weight1;
		return result;
	}
};
/**
* Interpolant that evaluates to the sample value at the position preceding
* the parameter.
*
* @augments Interpolant
*/
var DiscreteInterpolant = class extends Interpolant {
	/**
	* Constructs a new discrete interpolant.
	*
	* @param {TypedArray} parameterPositions - The parameter positions hold the interpolation factors.
	* @param {TypedArray} sampleValues - The sample values.
	* @param {number} sampleSize - The sample size
	* @param {TypedArray} [resultBuffer] - The result buffer.
	*/
	constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
		super(parameterPositions, sampleValues, sampleSize, resultBuffer);
	}
	interpolate_(i1) {
		return this.copySampleValue_(i1 - 1);
	}
};
/**
* A Bezier interpolant using cubic Bezier curves with 2D control points.
*
* This interpolant supports the COLLADA/Maya style of Bezier animation where
* each keyframe has explicit in/out tangent control points specified as
* 2D coordinates (time, value).
*
* Tangent data is read from `inTangents` and `outTangents` on the interpolant
* (populated by `KeyframeTrack.InterpolantFactoryMethodBezier`).
*
* For a track with N keyframes and stride S:
* - Each tangent array has N * S * 2 values
* - Layout: [k0_c0_time, k0_c0_value, k0_c1_time, k0_c1_value, ..., k0_cS_time, k0_cS_value,
*            k1_c0_time, k1_c0_value, ...]
*
* @augments Interpolant
*/
var BezierInterpolant = class extends Interpolant {
	interpolate_(i1, t0, t, t1) {
		const result = this.resultBuffer;
		const values = this.sampleValues;
		const stride = this.valueSize;
		const offset1 = i1 * stride;
		const offset0 = offset1 - stride;
		const inTangents = this.inTangents;
		const outTangents = this.outTangents;
		if (!inTangents || !outTangents) {
			const weight1 = (t - t0) / (t1 - t0);
			const weight0 = 1 - weight1;
			for (let i = 0; i !== stride; ++i) result[i] = values[offset0 + i] * weight0 + values[offset1 + i] * weight1;
			return result;
		}
		const tangentStride = stride * 2;
		const i0 = i1 - 1;
		for (let i = 0; i !== stride; ++i) {
			const v0 = values[offset0 + i];
			const v1 = values[offset1 + i];
			const outTangentOffset = i0 * tangentStride + i * 2;
			const c0x = outTangents[outTangentOffset];
			const c0y = outTangents[outTangentOffset + 1];
			const inTangentOffset = i1 * tangentStride + i * 2;
			const c1x = inTangents[inTangentOffset];
			const c1y = inTangents[inTangentOffset + 1];
			const s = solveBezierParameter(t, t0, c0x, c1x, t1);
			result[i] = cubicBezier(s, v0, c0y, c1y, v1);
		}
		return result;
	}
};
function cubicBezier(s, p0, p1, p2, p3) {
	const k = 1 - s;
	return k * k * k * p0 + 3 * k * k * s * p1 + 3 * k * s * s * p2 + s * s * s * p3;
}
function cubicBezierSlope(s, p0, p1, p2, p3) {
	const k = 1 - s;
	return 3 * k * k * (p1 - p0) + 6 * k * s * (p2 - p1) + 3 * s * s * (p3 - p2);
}
function solveBezierParameter(x, x0, x1, x2, x3) {
	let s = (x - x0) / (x3 - x0);
	for (let i = 0; i < 8; i++) {
		const error = cubicBezier(s, x0, x1, x2, x3) - x;
		if (Math.abs(error) < 1e-10) break;
		const slope = cubicBezierSlope(s, x0, x1, x2, x3);
		if (Math.abs(slope) < 1e-10) break;
		s = Math.max(0, Math.min(1, s - error / slope));
	}
	return s;
}
/**
* Represents a timed sequence of keyframes, which are composed of lists of
* times and related values, and which are used to animate a specific property
* of an object.
*/
var KeyframeTrack = class {
	/**
	* Constructs a new keyframe track.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<number|string|boolean>} values - A list of keyframe values.
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth|InterpolateBezier)} [interpolation] - The interpolation type.
	*/
	constructor(name, times, values, interpolation) {
		if (name === void 0) throw new Error("THREE.KeyframeTrack: track name is undefined");
		if (times === void 0 || times.length === 0) throw new Error("THREE.KeyframeTrack: no keyframes in track named " + name);
		/**
		* The track's name can refer to morph targets or bones or
		* possibly other values within an animated object. See {@link PropertyBinding#parseTrackName}
		* for the forms of strings that can be parsed for property binding.
		*
		* @type {string}
		*/
		this.name = name;
		/**
		* The keyframe times.
		*
		* @type {Float32Array}
		*/
		this.times = convertArray(times, this.TimeBufferType);
		/**
		* The keyframe values.
		*
		* @type {Float32Array}
		*/
		this.values = convertArray(values, this.ValueBufferType);
		this.setInterpolation(interpolation || this.DefaultInterpolation);
	}
	/**
	* Converts the keyframe track to JSON.
	*
	* @static
	* @param {KeyframeTrack} track - The keyframe track to serialize.
	* @return {Object} The serialized keyframe track as JSON.
	*/
	static toJSON(track) {
		const trackType = track.constructor;
		let json;
		if (trackType.toJSON !== this.toJSON) json = trackType.toJSON(track);
		else {
			json = {
				"name": track.name,
				"times": convertArray(track.times, Array),
				"values": convertArray(track.values, Array)
			};
			const interpolation = track.getInterpolation();
			if (interpolation !== track.DefaultInterpolation) json.interpolation = interpolation;
			if (hasTangents(track.settings)) json.settings = {
				inTangents: convertArray(track.settings.inTangents, Array),
				outTangents: convertArray(track.settings.outTangents, Array)
			};
		}
		json.type = track.ValueTypeName;
		return json;
	}
	/**
	* Factory method for creating a new discrete interpolant.
	*
	* @static
	* @param {TypedArray} [result] - The result buffer.
	* @return {DiscreteInterpolant} The new interpolant.
	*/
	InterpolantFactoryMethodDiscrete(result) {
		return new DiscreteInterpolant(this.times, this.values, this.getValueSize(), result);
	}
	/**
	* Factory method for creating a new linear interpolant.
	*
	* @static
	* @param {TypedArray} [result] - The result buffer.
	* @return {LinearInterpolant} The new interpolant.
	*/
	InterpolantFactoryMethodLinear(result) {
		return new LinearInterpolant(this.times, this.values, this.getValueSize(), result);
	}
	/**
	* Factory method for creating a new smooth interpolant.
	*
	* @static
	* @param {TypedArray} [result] - The result buffer.
	* @return {CubicInterpolant} The new interpolant.
	*/
	InterpolantFactoryMethodSmooth(result) {
		return new CubicInterpolant(this.times, this.values, this.getValueSize(), result);
	}
	/**
	* Factory method for creating a new Bezier interpolant.
	*
	* The Bezier interpolant requires tangent data to be set via the `settings` property
	* on the track before creating the interpolant. The settings should contain:
	* - `inTangents`: Float32Array with [time, value] pairs per keyframe per component
	* - `outTangents`: Float32Array with [time, value] pairs per keyframe per component
	*
	* @static
	* @param {TypedArray} [result] - The result buffer.
	* @return {BezierInterpolant} The new interpolant.
	*/
	InterpolantFactoryMethodBezier(result) {
		const interpolant = new BezierInterpolant(this.times, this.values, this.getValueSize(), result);
		if (this.settings) {
			interpolant.inTangents = this.settings.inTangents;
			interpolant.outTangents = this.settings.outTangents;
		}
		return interpolant;
	}
	/**
	* Defines the interpolation factor method for this keyframe track.
	*
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth|InterpolateBezier)} interpolation - The interpolation type.
	* @return {KeyframeTrack} A reference to this keyframe track.
	*/
	setInterpolation(interpolation) {
		let factoryMethod;
		switch (interpolation) {
			case InterpolateDiscrete:
				factoryMethod = this.InterpolantFactoryMethodDiscrete;
				break;
			case InterpolateLinear:
				factoryMethod = this.InterpolantFactoryMethodLinear;
				break;
			case InterpolateSmooth:
				factoryMethod = this.InterpolantFactoryMethodSmooth;
				break;
			case InterpolateBezier: factoryMethod = this.InterpolantFactoryMethodBezier;
		}
		if (factoryMethod === void 0) {
			const message = "unsupported interpolation for " + this.ValueTypeName + " keyframe track named " + this.name;
			if (this.createInterpolant === void 0) {
				if (interpolation !== this.DefaultInterpolation) this.setInterpolation(this.DefaultInterpolation);
				else throw new Error(message);
			}
			warn("KeyframeTrack:", message);
			return this;
		}
		this.createInterpolant = factoryMethod;
		return this;
	}
	/**
	* Returns the current interpolation type.
	*
	* @return {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth|InterpolateBezier)} The interpolation type.
	*/
	getInterpolation() {
		switch (this.createInterpolant) {
			case this.InterpolantFactoryMethodDiscrete: return InterpolateDiscrete;
			case this.InterpolantFactoryMethodLinear: return InterpolateLinear;
			case this.InterpolantFactoryMethodSmooth: return InterpolateSmooth;
			case this.InterpolantFactoryMethodBezier: return InterpolateBezier;
		}
	}
	/**
	* Returns the value size.
	*
	* @return {number} The value size.
	*/
	getValueSize() {
		return this.values.length / this.times.length;
	}
	/**
	* Moves all keyframes either forward or backward in time.
	*
	* @param {number} timeOffset - The offset to move the time values.
	* @return {KeyframeTrack} A reference to this keyframe track.
	*/
	shift(timeOffset) {
		if (timeOffset !== 0) {
			const times = this.times;
			for (let i = 0, n = times.length; i !== n; ++i) times[i] += timeOffset;
		}
		return this;
	}
	/**
	* Scale all keyframe times by a factor (useful for frame - seconds conversions).
	*
	* @param {number} timeScale - The time scale.
	* @return {KeyframeTrack} A reference to this keyframe track.
	*/
	scale(timeScale) {
		if (timeScale !== 1) {
			const times = this.times;
			for (let i = 0, n = times.length; i !== n; ++i) times[i] *= timeScale;
			if (hasTangents(this.settings)) {
				scaleTangentTimes(this.settings.inTangents, timeScale);
				scaleTangentTimes(this.settings.outTangents, timeScale);
			}
		}
		return this;
	}
	/**
	* Removes keyframes before and after animation without changing any values within the defined time range.
	*
	* Note: The method does not shift around keys to the start of the track time, because for interpolated
	* keys this will change their values
	*
	* @param {number} startTime - The start time.
	* @param {number} endTime - The end time.
	* @return {KeyframeTrack} A reference to this keyframe track.
	*/
	trim(startTime, endTime) {
		const times = this.times, nKeys = times.length;
		let from = 0, to = nKeys - 1;
		while (from !== nKeys && times[from] < startTime) ++from;
		while (to !== -1 && times[to] > endTime) --to;
		++to;
		if (from !== 0 || to !== nKeys) {
			if (from >= to) {
				to = Math.max(to, 1);
				from = to - 1;
			}
			const stride = this.getValueSize();
			this.times = times.slice(from, to);
			this.values = this.values.slice(from * stride, to * stride);
		}
		return this;
	}
	/**
	* Performs minimal validation on the keyframe track. Returns `true` if the values
	* are valid.
	*
	* @return {boolean} Whether the keyframes are valid or not.
	*/
	validate() {
		let valid = true;
		const valueSize = this.getValueSize();
		if (valueSize - Math.floor(valueSize) !== 0) {
			error("KeyframeTrack: Invalid value size in track.", this);
			valid = false;
		}
		const times = this.times, values = this.values, nKeys = times.length;
		if (nKeys === 0) {
			error("KeyframeTrack: Track is empty.", this);
			valid = false;
		}
		let prevTime = null;
		for (let i = 0; i !== nKeys; i++) {
			const currTime = times[i];
			if (typeof currTime === "number" && isNaN(currTime)) {
				error("KeyframeTrack: Time is not a valid number.", this, i, currTime);
				valid = false;
				break;
			}
			if (prevTime !== null && prevTime > currTime) {
				error("KeyframeTrack: Out of order keys.", this, i, currTime, prevTime);
				valid = false;
				break;
			}
			prevTime = currTime;
		}
		if (values !== void 0) {
			if (isTypedArray(values)) for (let i = 0, n = values.length; i !== n; ++i) {
				const value = values[i];
				if (isNaN(value)) {
					error("KeyframeTrack: Value is not a valid number.", this, i, value);
					valid = false;
					break;
				}
			}
		}
		return valid;
	}
	/**
	* Optimizes this keyframe track by removing equivalent sequential keys (which are
	* common in morph target sequences).
	*
	* @return {KeyframeTrack} A reference to this keyframe track.
	*/
	optimize() {
		const times = this.times.slice(), values = this.values.slice(), stride = this.getValueSize(), smoothInterpolation = this.getInterpolation() === InterpolateSmooth, lastIndex = times.length - 1;
		let writeIndex = 1;
		for (let i = 1; i < lastIndex; ++i) {
			let keep = false;
			const time = times[i];
			if (time !== times[i + 1] && (i !== 1 || time !== times[0])) {
				if (!smoothInterpolation) {
					const offset = i * stride, offsetP = offset - stride, offsetN = offset + stride;
					for (let j = 0; j !== stride; ++j) {
						const value = values[offset + j];
						if (value !== values[offsetP + j] || value !== values[offsetN + j]) {
							keep = true;
							break;
						}
					}
				} else keep = true;
			}
			if (keep) {
				if (i !== writeIndex) {
					times[writeIndex] = times[i];
					const readOffset = i * stride, writeOffset = writeIndex * stride;
					for (let j = 0; j !== stride; ++j) values[writeOffset + j] = values[readOffset + j];
				}
				++writeIndex;
			}
		}
		if (lastIndex > 0) {
			times[writeIndex] = times[lastIndex];
			for (let readOffset = lastIndex * stride, writeOffset = writeIndex * stride, j = 0; j !== stride; ++j) values[writeOffset + j] = values[readOffset + j];
			++writeIndex;
		}
		if (writeIndex !== times.length) {
			this.times = times.slice(0, writeIndex);
			this.values = values.slice(0, writeIndex * stride);
		} else {
			this.times = times;
			this.values = values;
		}
		return this;
	}
	/**
	* Returns a new keyframe track with copied values from this instance.
	*
	* @return {KeyframeTrack} A clone of this instance.
	*/
	clone() {
		const times = this.times.slice();
		const values = this.values.slice();
		const track = new this.constructor(this.name, times, values);
		track.createInterpolant = this.createInterpolant;
		if (hasTangents(this.settings)) track.settings = {
			inTangents: this.settings.inTangents.slice(),
			outTangents: this.settings.outTangents.slice()
		};
		return track;
	}
};
function scaleTangentTimes(tangents, timeScale) {
	for (let i = 0, n = tangents.length; i !== n; i += 2) tangents[i] *= timeScale;
}
/**
* The value type name.
*
* @type {string}
* @default ''
*/
KeyframeTrack.prototype.ValueTypeName = "";
/**
* The time buffer type of this keyframe track.
*
* @type {TypedArray|Array}
* @default Float32Array.constructor
*/
KeyframeTrack.prototype.TimeBufferType = Float32Array;
/**
* The value buffer type of this keyframe track.
*
* @type {TypedArray|Array}
* @default Float32Array.constructor
*/
KeyframeTrack.prototype.ValueBufferType = Float32Array;
/**
* The default interpolation type of this keyframe track.
*
* @type {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth|InterpolateBezier)}
* @default InterpolateLinear
*/
KeyframeTrack.prototype.DefaultInterpolation = InterpolateLinear;
/**
* A track for boolean keyframe values.
*
* @augments KeyframeTrack
*/
var BooleanKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new boolean keyframe track.
	*
	* This keyframe track type has no `interpolation` parameter because the
	* interpolation is always discrete.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<boolean>} values - A list of keyframe values.
	*/
	constructor(name, times, values) {
		super(name, times, values);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'bool'
*/
BooleanKeyframeTrack.prototype.ValueTypeName = "bool";
/**
* The value buffer type of this keyframe track.
*
* @type {TypedArray|Array}
* @default Array.constructor
*/
BooleanKeyframeTrack.prototype.ValueBufferType = Array;
/**
* The default interpolation type of this keyframe track.
*
* @type {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)}
* @default InterpolateDiscrete
*/
BooleanKeyframeTrack.prototype.DefaultInterpolation = InterpolateDiscrete;
BooleanKeyframeTrack.prototype.InterpolantFactoryMethodLinear = void 0;
BooleanKeyframeTrack.prototype.InterpolantFactoryMethodSmooth = void 0;
/**
* A track for color keyframe values.
*
* @augments KeyframeTrack
*/
var ColorKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new color keyframe track.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<number>} values - A list of keyframe values.
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)} [interpolation] - The interpolation type.
	*/
	constructor(name, times, values, interpolation) {
		super(name, times, values, interpolation);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'color'
*/
ColorKeyframeTrack.prototype.ValueTypeName = "color";
/**
* A track for numeric keyframe values.
*
* @augments KeyframeTrack
*/
var NumberKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new number keyframe track.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<number>} values - A list of keyframe values.
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)} [interpolation] - The interpolation type.
	*/
	constructor(name, times, values, interpolation) {
		super(name, times, values, interpolation);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'number'
*/
NumberKeyframeTrack.prototype.ValueTypeName = "number";
/**
* Spherical linear unit quaternion interpolant.
*
* @augments Interpolant
*/
var QuaternionLinearInterpolant = class extends Interpolant {
	/**
	* Constructs a new SLERP interpolant.
	*
	* @param {TypedArray} parameterPositions - The parameter positions hold the interpolation factors.
	* @param {TypedArray} sampleValues - The sample values.
	* @param {number} sampleSize - The sample size
	* @param {TypedArray} [resultBuffer] - The result buffer.
	*/
	constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
		super(parameterPositions, sampleValues, sampleSize, resultBuffer);
	}
	interpolate_(i1, t0, t, t1) {
		const result = this.resultBuffer, values = this.sampleValues, stride = this.valueSize, alpha = (t - t0) / (t1 - t0);
		let offset = i1 * stride;
		for (let end = offset + stride; offset !== end; offset += 4) Quaternion.slerpFlat(result, 0, values, offset - stride, values, offset, alpha);
		return result;
	}
};
/**
* A track for Quaternion keyframe values.
*
* @augments KeyframeTrack
*/
var QuaternionKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new Quaternion keyframe track.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<number>} values - A list of keyframe values.
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)} [interpolation] - The interpolation type.
	*/
	constructor(name, times, values, interpolation) {
		super(name, times, values, interpolation);
	}
	/**
	* Overwritten so the method returns Quaternion based interpolant.
	*
	* @static
	* @param {TypedArray} [result] - The result buffer.
	* @return {QuaternionLinearInterpolant} The new interpolant.
	*/
	InterpolantFactoryMethodLinear(result) {
		return new QuaternionLinearInterpolant(this.times, this.values, this.getValueSize(), result);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'quaternion'
*/
QuaternionKeyframeTrack.prototype.ValueTypeName = "quaternion";
QuaternionKeyframeTrack.prototype.InterpolantFactoryMethodSmooth = void 0;
/**
* A track for string keyframe values.
*
* @augments KeyframeTrack
*/
var StringKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new string keyframe track.
	*
	* This keyframe track type has no `interpolation` parameter because the
	* interpolation is always discrete.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<string>} values - A list of keyframe values.
	*/
	constructor(name, times, values) {
		super(name, times, values);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'string'
*/
StringKeyframeTrack.prototype.ValueTypeName = "string";
/**
* The value buffer type of this keyframe track.
*
* @type {TypedArray|Array}
* @default Array.constructor
*/
StringKeyframeTrack.prototype.ValueBufferType = Array;
/**
* The default interpolation type of this keyframe track.
*
* @type {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)}
* @default InterpolateDiscrete
*/
StringKeyframeTrack.prototype.DefaultInterpolation = InterpolateDiscrete;
StringKeyframeTrack.prototype.InterpolantFactoryMethodLinear = void 0;
StringKeyframeTrack.prototype.InterpolantFactoryMethodSmooth = void 0;
/**
* A track for vector keyframe values.
*
* @augments KeyframeTrack
*/
var VectorKeyframeTrack = class extends KeyframeTrack {
	/**
	* Constructs a new vector keyframe track.
	*
	* @param {string} name - The keyframe track's name.
	* @param {Array<number>} times - A list of keyframe times.
	* @param {Array<number>} values - A list of keyframe values.
	* @param {(InterpolateLinear|InterpolateDiscrete|InterpolateSmooth)} [interpolation] - The interpolation type.
	*/
	constructor(name, times, values, interpolation) {
		super(name, times, values, interpolation);
	}
};
/**
* The value type name.
*
* @type {string}
* @default 'vector'
*/
VectorKeyframeTrack.prototype.ValueTypeName = "vector";
/**
* Handles and keeps track of loaded and pending data. A default global
* instance of this class is created and used by loaders if not supplied
* manually.
*
* In general that should be sufficient, however there are times when it can
* be useful to have separate loaders - for example if you want to show
* separate loading bars for objects and textures.
*
* ```js
* const manager = new THREE.LoadingManager();
* manager.onLoad = () => console.log( 'Loading complete!' );
*
* const loader1 = new OBJLoader( manager );
* const loader2 = new ColladaLoader( manager );
* ```
*/
var LoadingManager = class {
	/**
	* Constructs a new loading manager.
	*
	* @param {Function} [onLoad] - Executes when all items have been loaded.
	* @param {Function} [onProgress] - Executes when single items have been loaded.
	* @param {Function} [onError] - Executes when an error occurs.
	*/
	constructor(onLoad, onProgress, onError) {
		const scope = this;
		let isLoading = false;
		let itemsLoaded = 0;
		let itemsTotal = 0;
		let urlModifier = void 0;
		const handlers = [];
		/**
		* Executes when an item starts loading.
		*
		* @type {Function|undefined}
		* @default undefined
		*/
		this.onStart = void 0;
		/**
		* Executes when all items have been loaded.
		*
		* @type {Function|undefined}
		* @default undefined
		*/
		this.onLoad = onLoad;
		/**
		* Executes when single items have been loaded.
		*
		* @type {Function|undefined}
		* @default undefined
		*/
		this.onProgress = onProgress;
		/**
		* Executes when an error occurs.
		*
		* @type {Function|undefined}
		* @default undefined
		*/
		this.onError = onError;
		/**
		* Used for aborting ongoing requests in loaders using this manager.
		*
		* @private
		* @type {AbortController | null}
		*/
		this._abortController = null;
		/**
		* This should be called by any loader using the manager when the loader
		* starts loading an item.
		*
		* @param {string} url - The URL to load.
		*/
		this.itemStart = function(url) {
			itemsTotal++;
			if (isLoading === false) {
				if (scope.onStart !== void 0) scope.onStart(url, itemsLoaded, itemsTotal);
			}
			isLoading = true;
		};
		/**
		* This should be called by any loader using the manager when the loader
		* ended loading an item.
		*
		* @param {string} url - The URL of the loaded item.
		*/
		this.itemEnd = function(url) {
			itemsLoaded++;
			if (scope.onProgress !== void 0) scope.onProgress(url, itemsLoaded, itemsTotal);
			if (itemsLoaded === itemsTotal) {
				isLoading = false;
				if (scope.onLoad !== void 0) scope.onLoad();
			}
		};
		/**
		* This should be called by any loader using the manager when the loader
		* encounters an error when loading an item.
		*
		* @param {string} url - The URL of the item that produces an error.
		*/
		this.itemError = function(url) {
			if (scope.onError !== void 0) scope.onError(url);
		};
		/**
		* Given a URL, uses the URL modifier callback (if any) and returns a
		* resolved URL. If no URL modifier is set, returns the original URL.
		*
		* @param {string} url - The URL to load.
		* @return {string} The resolved URL.
		*/
		this.resolveURL = function(url) {
			url = url.normalize("NFC");
			if (urlModifier) return urlModifier(url);
			return url;
		};
		/**
		* If provided, the callback will be passed each resource URL before a
		* request is sent. The callback may return the original URL, or a new URL to
		* override loading behavior. This behavior can be used to load assets from
		* .ZIP files, drag-and-drop APIs, and Data URIs.
		*
		* ```js
		* const blobs = {'fish.gltf': blob1, 'diffuse.png': blob2, 'normal.png': blob3};
		*
		* const manager = new THREE.LoadingManager();
		*
		* // Initialize loading manager with URL callback.
		* const objectURLs = [];
		* manager.setURLModifier( ( url ) => {
		*
		* 	url = URL.createObjectURL( blobs[ url ] );
		* 	objectURLs.push( url );
		* 	return url;
		*
		* } );
		*
		* // Load as usual, then revoke the blob URLs.
		* const loader = new GLTFLoader( manager );
		* loader.load( 'fish.gltf', (gltf) => {
		*
		* 	scene.add( gltf.scene );
		* 	objectURLs.forEach( ( url ) => URL.revokeObjectURL( url ) );
		*
		* } );
		* ```
		*
		* @param {function(string):string} transform - URL modifier callback. Called with an URL and must return a resolved URL.
		* @return {LoadingManager} A reference to this loading manager.
		*/
		this.setURLModifier = function(transform) {
			urlModifier = transform;
			return this;
		};
		/**
		* Registers a loader with the given regular expression. Can be used to
		* define what loader should be used in order to load specific files. A
		* typical use case is to overwrite the default loader for textures.
		*
		* ```js
		* // add handler for TGA textures
		* manager.addHandler( /\.tga$/i, new TGALoader() );
		* ```
		*
		* @param {string} regex - A regular expression.
		* @param {Loader} loader - A loader that should handle matched cases.
		* @return {LoadingManager} A reference to this loading manager.
		*/
		this.addHandler = function(regex, loader) {
			handlers.push(regex, loader);
			return this;
		};
		/**
		* Removes the loader for the given regular expression.
		*
		* @param {string} regex - A regular expression.
		* @return {LoadingManager} A reference to this loading manager.
		*/
		this.removeHandler = function(regex) {
			const index = handlers.indexOf(regex);
			if (index !== -1) handlers.splice(index, 2);
			return this;
		};
		/**
		* Can be used to retrieve the registered loader for the given file path.
		*
		* @param {string} file - The file path.
		* @return {?Loader} The registered loader. Returns `null` if no loader was found.
		*/
		this.getHandler = function(file) {
			for (let i = 0, l = handlers.length; i < l; i += 2) {
				const regex = handlers[i];
				const loader = handlers[i + 1];
				if (regex.global) regex.lastIndex = 0;
				if (regex.test(file)) return loader;
			}
			return null;
		};
		/**
		* Can be used to abort ongoing loading requests in loaders using this manager.
		* The abort only works if the loaders implement {@link Loader#abort} and `AbortSignal.any()`
		* is supported in the browser.
		*
		* @return {LoadingManager} A reference to this loading manager.
		*/
		this.abort = function() {
			this.abortController.abort();
			this._abortController = null;
			return this;
		};
	}
	/**
	* Used for aborting ongoing requests in loaders using this manager.
	*
	* @type {AbortController}
	*/
	get abortController() {
		if (!this._abortController) this._abortController = new AbortController();
		return this._abortController;
	}
};
/**
* The global default loading manager.
*
* @constant
* @type {LoadingManager}
*/
const DefaultLoadingManager = /*@__PURE__*/ new LoadingManager();
/**
* Abstract base class for loaders.
*
* @abstract
*/
var Loader = class {
	/**
	* Constructs a new loader.
	*
	* @param {LoadingManager} [manager] - The loading manager.
	*/
	constructor(manager) {
		/**
		* The loading manager.
		*
		* @type {LoadingManager}
		* @default DefaultLoadingManager
		*/
		this.manager = manager !== void 0 ? manager : DefaultLoadingManager;
		/**
		* The crossOrigin string to implement CORS for loading the url from a
		* different domain that allows CORS.
		*
		* @type {string}
		* @default 'anonymous'
		*/
		this.crossOrigin = "anonymous";
		/**
		* Whether the XMLHttpRequest uses credentials.
		*
		* @type {boolean}
		* @default false
		*/
		this.withCredentials = false;
		/**
		* The base path from which the asset will be loaded.
		*
		* @type {string}
		*/
		this.path = "";
		/**
		* The base path from which additional resources like textures will be loaded.
		*
		* @type {string}
		*/
		this.resourcePath = "";
		/**
		* The [request header](https://developer.mozilla.org/en-US/docs/Glossary/Request_header)
		* used in HTTP request.
		*
		* @type {Object<string, any>}
		*/
		this.requestHeader = {};
		if (typeof __THREE_DEVTOOLS__ !== "undefined") __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
	}
	/**
	* This method needs to be implemented by all concrete loaders. It holds the
	* logic for loading assets from the backend.
	*
	* @abstract
	* @param {string} url - The path/URL of the file to be loaded.
	* @param {Function} onLoad - Executed when the loading process has been finished.
	* @param {onProgressCallback} [onProgress] - Executed while the loading is in progress.
	* @param {onErrorCallback} [onError] - Executed when errors occur.
	*/
	load() {}
	/**
	* A async version of {@link Loader#load}.
	*
	* @param {string} url - The path/URL of the file to be loaded.
	* @param {onProgressCallback} [onProgress] - Executed while the loading is in progress.
	* @return {Promise} A Promise that resolves when the asset has been loaded.
	*/
	loadAsync(url, onProgress) {
		const scope = this;
		return new Promise(function(resolve, reject) {
			scope.load(url, resolve, onProgress, reject);
		});
	}
	/**
	* This method needs to be implemented by all concrete loaders. It holds the
	* logic for parsing the asset into three.js entities.
	*
	* @abstract
	* @param {any} data - The data to parse.
	*/
	parse() {}
	/**
	* Sets the `crossOrigin` String to implement CORS for loading the URL
	* from a different domain that allows CORS.
	*
	* @param {string} crossOrigin - The `crossOrigin` value.
	* @return {Loader} A reference to this instance.
	*/
	setCrossOrigin(crossOrigin) {
		this.crossOrigin = crossOrigin;
		return this;
	}
	/**
	* Whether the XMLHttpRequest uses credentials such as cookies, authorization
	* headers or TLS client certificates, see [XMLHttpRequest.withCredentials](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/withCredentials).
	*
	* Note: This setting has no effect if you are loading files locally or from the same domain.
	*
	* @param {boolean} value - The `withCredentials` value.
	* @return {Loader} A reference to this instance.
	*/
	setWithCredentials(value) {
		this.withCredentials = value;
		return this;
	}
	/**
	* Sets the base path for the asset.
	*
	* @param {string} path - The base path.
	* @return {Loader} A reference to this instance.
	*/
	setPath(path) {
		this.path = path;
		return this;
	}
	/**
	* Sets the base path for dependent resources like textures.
	*
	* @param {string} resourcePath - The resource path.
	* @return {Loader} A reference to this instance.
	*/
	setResourcePath(resourcePath) {
		this.resourcePath = resourcePath;
		return this;
	}
	/**
	* Sets the given request header.
	*
	* @param {Object} requestHeader - A [request header](https://developer.mozilla.org/en-US/docs/Glossary/Request_header)
	* for configuring the HTTP request.
	* @return {Loader} A reference to this instance.
	*/
	setRequestHeader(requestHeader) {
		this.requestHeader = requestHeader;
		return this;
	}
	/**
	* This method can be implemented in loaders for aborting ongoing requests.
	*
	* @abstract
	* @return {Loader} A reference to this instance.
	*/
	abort() {
		return this;
	}
};
/**
* Callback for onProgress in loaders.
*
* @callback onProgressCallback
* @param {ProgressEvent} event - An instance of `ProgressEvent` that represents the current loading status.
*/
/**
* Callback for onError in loaders.
*
* @callback onErrorCallback
* @param {Error} error - The error which occurred during the loading process.
*/
/**
* The default material name that is used by loaders
* when creating materials for loaded 3D objects.
*
* Note: Not all loaders might honor this setting.
*
* @static
* @type {string}
* @default '__DEFAULT'
*/
Loader.DEFAULT_MATERIAL_NAME = "__DEFAULT";
/**
* Abstract base class for lights - all other light types inherit the
* properties and methods described here.
*
* @abstract
* @augments Object3D
*/
var Light = class extends Object3D {
	/**
	* Constructs a new light.
	*
	* @param {(number|Color|string)} [color=0xffffff] - The light's color.
	* @param {number} [intensity=1] - The light's strength/intensity.
	*/
	constructor(color, intensity = 1) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isLight = true;
		this.type = "Light";
		/**
		* The light's color.
		*
		* @type {Color}
		*/
		this.color = new Color(color);
		/**
		* The light's intensity.
		*
		* @type {number}
		* @default 1
		*/
		this.intensity = intensity;
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.color.copy(source.color);
		this.intensity = source.intensity;
		return this;
	}
	toJSON(meta) {
		const data = super.toJSON(meta);
		data.object.color = this.color.getHex();
		data.object.intensity = this.intensity;
		return data;
	}
};
const _projScreenMatrix = /*@__PURE__*/ new Matrix4();
const _lightPositionWorld = /*@__PURE__*/ new Vector3();
const _lookTarget = /*@__PURE__*/ new Vector3();
/**
* Abstract base class for light shadow classes. These classes
* represent the shadow configuration for different light types.
*
* @abstract
*/
var LightShadow = class {
	/**
	* Constructs a new light shadow.
	*
	* @param {Camera} camera - The light's view of the world.
	*/
	constructor(camera) {
		/**
		* The light's view of the world.
		*
		* @type {Camera}
		*/
		this.camera = camera;
		/**
		* The intensity of the shadow. The default is `1`.
		* Valid values are in the range `[0, 1]`.
		*
		* @type {number}
		* @default 1
		*/
		this.intensity = 1;
		/**
		* Shadow map bias, how much to add or subtract from the normalized depth
		* when deciding whether a surface is in shadow.
		*
		* The default is `0`. Very tiny adjustments here (in the order of `0.0001`)
		* may help reduce artifacts in shadows.
		*
		* @type {number}
		* @default 0
		*/
		this.bias = 0;
		/**
		* A node version of `bias`. Only supported with `WebGPURenderer`.
		*
		* If a bias node is defined, `bias` has no effect.
		*
		* @type {?Node<float>}
		* @default null
		*/
		this.biasNode = null;
		/**
		* Defines how much the position used to query the shadow map is offset along
		* the object normal. The default is `0`. Increasing this value can be used to
		* reduce shadow acne especially in large scenes where light shines onto
		* geometry at a shallow angle. The cost is that shadows may appear distorted.
		*
		* @type {number}
		* @default 0
		*/
		this.normalBias = 0;
		/**
		* Setting this to values greater than 1 will blur the edges of the shadow.
		* High values will cause unwanted banding effects in the shadows - a greater
		* map size will allow for a higher value to be used here before these effects
		* become visible.
		*
		* The property has no effect when the shadow map type is `BasicShadowMap`.
		*
		* @type {number}
		* @default 1
		*/
		this.radius = 1;
		/**
		* The amount of samples to use when blurring a VSM shadow map.
		*
		* @type {number}
		* @default 8
		*/
		this.blurSamples = 8;
		/**
		* Defines the width and height of the shadow map. Higher values give better quality
		* shadows at the cost of computation time. Values must be powers of two.
		*
		* @type {Vector2}
		* @default (512,512)
		*/
		this.mapSize = new Vector2(512, 512);
		/**
		* The type of shadow texture. The default is `UnsignedByteType`.
		*
		* @type {number}
		* @default UnsignedByteType
		*/
		this.mapType = UnsignedByteType;
		/**
		* The depth map generated using the internal camera; a location beyond a
		* pixel's depth is in shadow. Computed internally during rendering.
		*
		* @type {?RenderTarget}
		* @default null
		*/
		this.map = null;
		/**
		* The distribution map generated using the internal camera; an occlusion is
		* calculated based on the distribution of depths. Computed internally during
		* rendering.
		*
		* @type {?RenderTarget}
		* @default null
		*/
		this.mapPass = null;
		/**
		* Model to shadow camera space, to compute location and depth in shadow map.
		* This is computed internally during rendering.
		*
		* @type {Matrix4}
		*/
		this.matrix = new Matrix4();
		/**
		* Enables automatic updates of the light's shadow. If you do not require dynamic
		* lighting / shadows, you may set this to `false`.
		*
		* @type {boolean}
		* @default true
		*/
		this.autoUpdate = true;
		/**
		* When set to `true`, shadow maps will be updated in the next `render` call.
		* If you have set {@link LightShadow#autoUpdate} to `false`, you will need to
		* set this property to `true` and then make a render call to update the light's shadow.
		*
		* @type {boolean}
		* @default false
		*/
		this.needsUpdate = false;
		this._frustum = new Frustum();
		this._frameExtents = new Vector2(1, 1);
		this._viewportCount = 1;
		this._viewports = [new Vector4(0, 0, 1, 1)];
	}
	/**
	* Used internally by the renderer to get the number of viewports that need
	* to be rendered for this shadow.
	*
	* @return {number} The viewport count.
	*/
	getViewportCount() {
		return this._viewportCount;
	}
	/**
	* Used internally by the renderer to get the camera that renders the given viewport.
	*
	* @param {number} [viewportIndex=0] - The viewport index.
	* @return {Camera} The shadow camera.
	*/
	getCamera() {
		return this.camera;
	}
	/**
	* Gets the shadow cameras frustum. Used internally by the renderer to cull objects.
	*
	* @return {Frustum} The shadow camera frustum.
	*/
	getFrustum() {
		return this._frustum;
	}
	/**
	* Update the matrices for the camera and shadow, used internally by the renderer.
	*
	* @param {Light} light - The light for which the shadow is being rendered.
	*/
	updateMatrices(light) {
		const shadowCamera = this.camera;
		_lightPositionWorld.setFromMatrixPosition(light.matrixWorld);
		shadowCamera.position.copy(_lightPositionWorld);
		_lookTarget.setFromMatrixPosition(light.target.matrixWorld);
		shadowCamera.lookAt(_lookTarget);
		shadowCamera.updateMatrixWorld();
		this._updateMatrix(shadowCamera, this.matrix, this._frustum);
	}
	/**
	* Updates a shadow projection matrix and its corresponding frustum.
	*
	* @private
	* @param {Camera} shadowCamera - The shadow camera.
	* @param {Matrix4} shadowMatrix - The target shadow matrix.
	* @param {Frustum} frustum - The target frustum.
	* @param {Vector4} [viewport] - The viewport within the shadow atlas.
	*/
	_updateMatrix(shadowCamera, shadowMatrix, frustum, viewport) {
		_projScreenMatrix.multiplyMatrices(shadowCamera.projectionMatrix, shadowCamera.matrixWorldInverse);
		frustum.setFromProjectionMatrix(_projScreenMatrix, shadowCamera.coordinateSystem, shadowCamera.reversedDepth);
		const frameExtents = this._frameExtents;
		const scaleX = viewport ? viewport.z / frameExtents.x : 1;
		const scaleY = viewport ? viewport.w / frameExtents.y : 1;
		const offsetX = viewport ? viewport.x / frameExtents.x : 0;
		const offsetY = viewport ? viewport.y / frameExtents.y : 0;
		if (shadowCamera.coordinateSystem === 2001 || shadowCamera.reversedDepth) shadowMatrix.set(.5 * scaleX, 0, 0, .5 * scaleX + offsetX, 0, .5 * scaleY, 0, .5 * scaleY + offsetY, 0, 0, 1, 0, 0, 0, 0, 1);
		else shadowMatrix.set(.5 * scaleX, 0, 0, .5 * scaleX + offsetX, 0, .5 * scaleY, 0, .5 * scaleY + offsetY, 0, 0, .5, .5, 0, 0, 0, 1);
		shadowMatrix.multiply(_projScreenMatrix);
	}
	/**
	* Returns a viewport definition for the given viewport index.
	*
	* @param {number} viewportIndex - The viewport index.
	* @return {Vector4} The viewport.
	*/
	getViewport(viewportIndex) {
		return this._viewports[viewportIndex];
	}
	/**
	* Returns the frame extends.
	*
	* @return {Vector2} The frame extends.
	*/
	getFrameExtents() {
		return this._frameExtents;
	}
	/**
	* Frees the GPU-related resources allocated by this instance. Call this
	* method whenever this instance is no longer used in your app.
	*/
	dispose() {
		if (this.map) this.map.dispose();
		if (this.mapPass) this.mapPass.dispose();
	}
	/**
	* Copies the values of the given light shadow instance to this instance.
	*
	* @param {LightShadow} source - The light shadow to copy.
	* @return {LightShadow} A reference to this light shadow instance.
	*/
	copy(source) {
		this.camera = source.camera.clone();
		this.intensity = source.intensity;
		this.bias = source.bias;
		this.radius = source.radius;
		this.autoUpdate = source.autoUpdate;
		this.needsUpdate = source.needsUpdate;
		this.normalBias = source.normalBias;
		this.blurSamples = source.blurSamples;
		this.mapSize.copy(source.mapSize);
		this.biasNode = source.biasNode;
		return this;
	}
	/**
	* Returns a new light shadow instance with copied values from this instance.
	*
	* @return {LightShadow} A clone of this instance.
	*/
	clone() {
		return new this.constructor().copy(this);
	}
	/**
	* Serializes the light shadow into JSON.
	*
	* @return {Object} A JSON object representing the serialized light shadow.
	* @see {@link ObjectLoader#parse}
	*/
	toJSON() {
		const object = {};
		object.intensity = this.intensity;
		object.bias = this.bias;
		object.normalBias = this.normalBias;
		object.radius = this.radius;
		object.blurSamples = this.blurSamples;
		object.mapSize = this.mapSize.toArray();
		object.camera = this.camera.toJSON(false).object;
		delete object.camera.matrix;
		return object;
	}
};
const _position$2 = /*@__PURE__*/ new Vector3();
const _quaternion$2 = /*@__PURE__*/ new Quaternion();
const _scale$2 = /*@__PURE__*/ new Vector3();
/**
* Abstract base class for cameras. This class should always be inherited
* when you build a new camera.
*
* @abstract
* @augments Object3D
*/
var Camera = class extends Object3D {
	/**
	* Constructs a new camera.
	*/
	constructor() {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isCamera = true;
		this.type = "Camera";
		/**
		* The inverse of the camera's world matrix.
		*
		* @type {Matrix4}
		*/
		this.matrixWorldInverse = new Matrix4();
		/**
		* The camera's projection matrix.
		*
		* @type {Matrix4}
		*/
		this.projectionMatrix = new Matrix4();
		/**
		* The inverse of the camera's projection matrix.
		*
		* @type {Matrix4}
		*/
		this.projectionMatrixInverse = new Matrix4();
		/**
		* The coordinate system in which the camera is used.
		*
		* @type {(WebGLCoordinateSystem|WebGPUCoordinateSystem)}
		*/
		this.coordinateSystem = WebGLCoordinateSystem;
		this._reversedDepth = false;
	}
	/**
	* The flag that indicates whether the camera uses a reversed depth buffer.
	*
	* @type {boolean}
	* @default false
	*/
	get reversedDepth() {
		return this._reversedDepth;
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.matrixWorldInverse.copy(source.matrixWorldInverse);
		this.projectionMatrix.copy(source.projectionMatrix);
		this.projectionMatrixInverse.copy(source.projectionMatrixInverse);
		this.coordinateSystem = source.coordinateSystem;
		return this;
	}
	/**
	* Returns a vector representing the ("look") direction of the 3D object in world space.
	*
	* This method is overwritten since cameras have a different forward vector compared to other
	* 3D objects. A camera looks down its local, negative z-axis by default.
	*
	* @param {Vector3} target - The target vector the result is stored to.
	* @return {Vector3} The 3D object's direction in world space.
	*/
	getWorldDirection(target) {
		return super.getWorldDirection(target).negate();
	}
	updateMatrixWorld(force) {
		super.updateMatrixWorld(force);
		this.matrixWorld.decompose(_position$2, _quaternion$2, _scale$2);
		if (_scale$2.x === 1 && _scale$2.y === 1 && _scale$2.z === 1) this.matrixWorldInverse.copy(this.matrixWorld).invert();
		else this.matrixWorldInverse.compose(_position$2, _quaternion$2, _scale$2.set(1, 1, 1)).invert();
	}
	updateWorldMatrix(updateParents, updateChildren, force = false) {
		super.updateWorldMatrix(updateParents, updateChildren, force);
		this.matrixWorld.decompose(_position$2, _quaternion$2, _scale$2);
		if (_scale$2.x === 1 && _scale$2.y === 1 && _scale$2.z === 1) this.matrixWorldInverse.copy(this.matrixWorld).invert();
		else this.matrixWorldInverse.compose(_position$2, _quaternion$2, _scale$2.set(1, 1, 1)).invert();
	}
	clone() {
		return new this.constructor().copy(this);
	}
};
const _v3$1 = /*@__PURE__*/ new Vector3();
const _minTarget = /*@__PURE__*/ new Vector2();
const _maxTarget = /*@__PURE__*/ new Vector2();
/**
* Camera that uses [perspective projection](https://en.wikipedia.org/wiki/Perspective_(graphical)).
*
* This projection mode is designed to mimic the way the human eye sees. It
* is the most common projection mode used for rendering a 3D scene.
*
* ```js
* const camera = new THREE.PerspectiveCamera( 45, width / height, 1, 1000 );
* scene.add( camera );
* ```
*
* @augments Camera
*/
var PerspectiveCamera = class extends Camera {
	/**
	* Constructs a new perspective camera.
	*
	* @param {number} [fov=50] - The vertical field of view.
	* @param {number} [aspect=1] - The aspect ratio.
	* @param {number} [near=0.1] - The camera's near plane.
	* @param {number} [far=2000] - The camera's far plane.
	*/
	constructor(fov = 50, aspect = 1, near = .1, far = 2e3) {
		super();
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPerspectiveCamera = true;
		this.type = "PerspectiveCamera";
		/**
		* The vertical field of view, from bottom to top of view,
		* in degrees.
		*
		* @type {number}
		* @default 50
		*/
		this.fov = fov;
		/**
		* The zoom factor of the camera.
		*
		* @type {number}
		* @default 1
		*/
		this.zoom = 1;
		/**
		* The camera's near plane. The valid range is greater than `0`
		* and less than the current value of {@link PerspectiveCamera#far}.
		*
		* Note that, unlike for the {@link OrthographicCamera}, `0` is <em>not</em> a
		* valid value for a perspective camera's near plane.
		*
		* @type {number}
		* @default 0.1
		*/
		this.near = near;
		/**
		* The camera's far plane. Must be greater than the
		* current value of {@link PerspectiveCamera#near}.
		*
		* @type {number}
		* @default 2000
		*/
		this.far = far;
		/**
		* Object distance used for stereoscopy and depth-of-field effects. This
		* parameter does not influence the projection matrix unless a
		* {@link StereoCamera} is being used.
		*
		* @type {number}
		* @default 10
		*/
		this.focus = 10;
		/**
		* The aspect ratio, usually the canvas width / canvas height.
		*
		* @type {number}
		* @default 1
		*/
		this.aspect = aspect;
		/**
		* Represents the frustum window specification. This property should not be edited
		* directly but via {@link PerspectiveCamera#setViewOffset} and {@link PerspectiveCamera#clearViewOffset}.
		*
		* @type {?Object}
		* @default null
		*/
		this.view = null;
		/**
		* Film size used for the larger axis. Default is `35` (millimeters). This
		* parameter does not influence the projection matrix unless {@link PerspectiveCamera#filmOffset}
		* is set to a nonzero value.
		*
		* @type {number}
		* @default 35
		*/
		this.filmGauge = 35;
		/**
		* Horizontal off-center offset in the same unit as {@link PerspectiveCamera#filmGauge}.
		*
		* @type {number}
		* @default 0
		*/
		this.filmOffset = 0;
		this.updateProjectionMatrix();
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.fov = source.fov;
		this.zoom = source.zoom;
		this.near = source.near;
		this.far = source.far;
		this.focus = source.focus;
		this.aspect = source.aspect;
		this.view = source.view === null ? null : Object.assign({}, source.view);
		this.filmGauge = source.filmGauge;
		this.filmOffset = source.filmOffset;
		return this;
	}
	/**
	* Sets the FOV by focal length in respect to the current {@link PerspectiveCamera#filmGauge}.
	*
	* The default film gauge is 35, so that the focal length can be specified for
	* a 35mm (full frame) camera.
	*
	* @param {number} focalLength - Values for focal length and film gauge must have the same unit.
	*/
	setFocalLength(focalLength) {
		/** see {@link http://www.bobatkins.com/photography/technical/field_of_view.html} */
		const vExtentSlope = .5 * this.getFilmHeight() / focalLength;
		this.fov = RAD2DEG * 2 * Math.atan(vExtentSlope);
		this.updateProjectionMatrix();
	}
	/**
	* Returns the focal length from the current {@link PerspectiveCamera#fov} and
	* {@link PerspectiveCamera#filmGauge}.
	*
	* @return {number} The computed focal length.
	*/
	getFocalLength() {
		const vExtentSlope = Math.tan(DEG2RAD * .5 * this.fov);
		return .5 * this.getFilmHeight() / vExtentSlope;
	}
	/**
	* Returns the current vertical field of view angle in degrees considering {@link PerspectiveCamera#zoom}.
	*
	* @return {number} The effective FOV.
	*/
	getEffectiveFOV() {
		return RAD2DEG * 2 * Math.atan(Math.tan(DEG2RAD * .5 * this.fov) / this.zoom);
	}
	/**
	* Returns the width of the image on the film. If {@link PerspectiveCamera#aspect} is greater than or
	* equal to one (landscape format), the result equals {@link PerspectiveCamera#filmGauge}.
	*
	* @return {number} The film width.
	*/
	getFilmWidth() {
		return this.filmGauge * Math.min(this.aspect, 1);
	}
	/**
	* Returns the height of the image on the film. If {@link PerspectiveCamera#aspect} is greater than or
	* equal to one (landscape format), the result equals {@link PerspectiveCamera#filmGauge}.
	*
	* @return {number} The film width.
	*/
	getFilmHeight() {
		return this.filmGauge / Math.max(this.aspect, 1);
	}
	/**
	* Computes the 2D bounds of the camera's viewable rectangle at a given distance along the viewing direction.
	* Sets `minTarget` and `maxTarget` to the coordinates of the lower-left and upper-right corners of the view rectangle.
	*
	* @param {number} distance - The viewing distance.
	* @param {Vector2} minTarget - The lower-left corner of the view rectangle is written into this vector.
	* @param {Vector2} maxTarget - The upper-right corner of the view rectangle is written into this vector.
	*/
	getViewBounds(distance, minTarget, maxTarget) {
		_v3$1.set(-1, -1, .5).applyMatrix4(this.projectionMatrixInverse);
		minTarget.set(_v3$1.x, _v3$1.y).multiplyScalar(-distance / _v3$1.z);
		_v3$1.set(1, 1, .5).applyMatrix4(this.projectionMatrixInverse);
		maxTarget.set(_v3$1.x, _v3$1.y).multiplyScalar(-distance / _v3$1.z);
	}
	/**
	* Computes the width and height of the camera's viewable rectangle at a given distance along the viewing direction.
	*
	* @param {number} distance - The viewing distance.
	* @param {Vector2} target - The target vector that is used to store result where x is width and y is height.
	* @returns {Vector2} The view size.
	*/
	getViewSize(distance, target) {
		this.getViewBounds(distance, _minTarget, _maxTarget);
		return target.subVectors(_maxTarget, _minTarget);
	}
	/**
	* Sets an offset in a larger frustum. This is useful for multi-window or
	* multi-monitor/multi-machine setups.
	*
	* For example, if you have 3x2 monitors and each monitor is 1920x1080 and
	* the monitors are in grid like this
	*```
	*   +---+---+---+
	*   | A | B | C |
	*   +---+---+---+
	*   | D | E | F |
	*   +---+---+---+
	*```
	* then for each monitor you would call it like this:
	*```js
	* const w = 1920;
	* const h = 1080;
	* const fullWidth = w * 3;
	* const fullHeight = h * 2;
	*
	* // --A--
	* camera.setViewOffset( fullWidth, fullHeight, w * 0, h * 0, w, h );
	* // --B--
	* camera.setViewOffset( fullWidth, fullHeight, w * 1, h * 0, w, h );
	* // --C--
	* camera.setViewOffset( fullWidth, fullHeight, w * 2, h * 0, w, h );
	* // --D--
	* camera.setViewOffset( fullWidth, fullHeight, w * 0, h * 1, w, h );
	* // --E--
	* camera.setViewOffset( fullWidth, fullHeight, w * 1, h * 1, w, h );
	* // --F--
	* camera.setViewOffset( fullWidth, fullHeight, w * 2, h * 1, w, h );
	* ```
	*
	* Note there is no reason monitors have to be the same size or in a grid.
	*
	* @param {number} fullWidth - The full width of multiview setup.
	* @param {number} fullHeight - The full height of multiview setup.
	* @param {number} x - The horizontal offset of the subcamera.
	* @param {number} y - The vertical offset of the subcamera.
	* @param {number} width - The width of subcamera.
	* @param {number} height - The height of subcamera.
	*/
	setViewOffset(fullWidth, fullHeight, x, y, width, height) {
		this.aspect = fullWidth / fullHeight;
		if (this.view === null) this.view = {
			enabled: true,
			fullWidth: 1,
			fullHeight: 1,
			offsetX: 0,
			offsetY: 0,
			width: 1,
			height: 1
		};
		this.view.enabled = true;
		this.view.fullWidth = fullWidth;
		this.view.fullHeight = fullHeight;
		this.view.offsetX = x;
		this.view.offsetY = y;
		this.view.width = width;
		this.view.height = height;
		this.updateProjectionMatrix();
	}
	/**
	* Removes the view offset from the projection matrix.
	*/
	clearViewOffset() {
		if (this.view !== null) this.view.enabled = false;
		this.updateProjectionMatrix();
	}
	/**
	* Updates the camera's projection matrix. Must be called after any change of
	* camera properties.
	*/
	updateProjectionMatrix() {
		const near = this.near;
		let top = near * Math.tan(DEG2RAD * .5 * this.fov) / this.zoom;
		let height = 2 * top;
		let width = this.aspect * height;
		let left = -.5 * width;
		const view = this.view;
		if (this.view !== null && this.view.enabled) {
			const fullWidth = view.fullWidth, fullHeight = view.fullHeight;
			left += view.offsetX * width / fullWidth;
			top -= view.offsetY * height / fullHeight;
			width *= view.width / fullWidth;
			height *= view.height / fullHeight;
		}
		const skew = this.filmOffset;
		if (skew !== 0) left += near * skew / this.getFilmWidth();
		this.projectionMatrix.makePerspective(left, left + width, top, top - height, near, this.far, this.coordinateSystem, this.reversedDepth);
		this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
	}
	toJSON(meta) {
		const data = super.toJSON(meta);
		data.object.fov = this.fov;
		data.object.zoom = this.zoom;
		data.object.near = this.near;
		data.object.far = this.far;
		data.object.focus = this.focus;
		data.object.aspect = this.aspect;
		if (this.view !== null) data.object.view = Object.assign({}, this.view);
		data.object.filmGauge = this.filmGauge;
		data.object.filmOffset = this.filmOffset;
		return data;
	}
};
/**
* Represents the shadow configuration of point lights.
*
* @augments LightShadow
*/
var PointLightShadow = class extends LightShadow {
	/**
	* Constructs a new point light shadow.
	*/
	constructor() {
		super(new PerspectiveCamera(90, 1, .5, 500));
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPointLightShadow = true;
	}
};
/**
* A light that gets emitted from a single point in all directions. A common
* use case for this is to replicate the light emitted from a bare
* lightbulb.
*
* This light can cast shadows - see the {@link PointLightShadow} for details.
*
* ```js
* const light = new THREE.PointLight( 0xff0000, 1, 100 );
* light.position.set( 50, 50, 50 );
* scene.add( light );
* ```
*
* @augments Light
*/
var PointLight = class extends Light {
	/**
	* Constructs a new point light.
	*
	* @param {(number|Color|string)} [color=0xffffff] - The light's color.
	* @param {number} [intensity=1] - The light's strength/intensity measured in candela (cd).
	* @param {number} [distance=0] - Maximum range of the light. `0` means no limit.
	* @param {number} [decay=2] - The amount the light dims along the distance of the light.
	*/
	constructor(color, intensity, distance = 0, decay = 2) {
		super(color, intensity);
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		this.isPointLight = true;
		this.type = "PointLight";
		/**
		* When distance is zero, light will attenuate according to inverse-square
		* law to infinite distance. When distance is non-zero, light will attenuate
		* according to inverse-square law until near the distance cutoff, where it
		* will then attenuate quickly and smoothly to 0. Inherently, cutoffs are not
		* physically correct.
		*
		* @type {number}
		* @default 0
		*/
		this.distance = distance;
		/**
		* The amount the light dims along the distance of the light. In context of
		* physically-correct rendering the default value should not be changed.
		*
		* @type {number}
		* @default 2
		*/
		this.decay = decay;
		/**
		* This property holds the light's shadow configuration.
		*
		* @type {PointLightShadow}
		*/
		this.shadow = new PointLightShadow();
	}
	/**
	* The light's power. Power is the luminous power of the light measured in lumens (lm).
	* Changing the power will also change the light's intensity.
	*
	* @type {number}
	*/
	get power() {
		return this.intensity * 4 * Math.PI;
	}
	set power(power) {
		this.intensity = power / (4 * Math.PI);
	}
	dispose() {
		super.dispose();
		this.shadow.dispose();
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.distance = source.distance;
		this.decay = source.decay;
		this.shadow = source.shadow.clone();
		return this;
	}
	toJSON(meta) {
		const data = super.toJSON(meta);
		data.object.distance = this.distance;
		data.object.decay = this.decay;
		data.object.shadow = this.shadow.toJSON();
		return data;
	}
};
const _RESERVED_CHARS_RE = "\\[\\]\\.:\\/";
const _reservedRe = /* @__PURE__ */ new RegExp("[\\[\\]\\.:\\/]", "g");
const _wordChar = "[^\\[\\]\\.:\\/]";
const _wordCharOrDot = "[^" + _RESERVED_CHARS_RE.replace("\\.", "") + "]";
const _directoryRe = /*@__PURE__*/ /((?:WC+[\/:])*)/.source.replace("WC", _wordChar);
const _nodeRe = /*@__PURE__*/ /(WCOD+)?/.source.replace("WCOD", _wordCharOrDot);
const _objectRe = /*@__PURE__*/ /(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC", _wordChar);
const _propertyRe = /*@__PURE__*/ /\.(WC+)(?:\[(.+)\])?/.source.replace("WC", _wordChar);
const _trackRe = new RegExp("^" + _directoryRe + _nodeRe + _objectRe + _propertyRe + "$");
const _supportedObjectNames = [
	"material",
	"materials",
	"bones",
	"map"
];
var Composite = class {
	constructor(targetGroup, path, optionalParsedPath) {
		const parsedPath = optionalParsedPath || PropertyBinding.parseTrackName(path);
		this._targetGroup = targetGroup;
		this._bindings = targetGroup.subscribe_(path, parsedPath);
	}
	getValue(array, offset) {
		this.bind();
		const firstValidIndex = this._targetGroup.nCachedObjects_, binding = this._bindings[firstValidIndex];
		if (binding !== void 0) binding.getValue(array, offset);
	}
	setValue(array, offset) {
		const bindings = this._bindings;
		for (let i = this._targetGroup.nCachedObjects_, n = bindings.length; i !== n; ++i) bindings[i].setValue(array, offset);
	}
	bind() {
		const bindings = this._bindings;
		for (let i = this._targetGroup.nCachedObjects_, n = bindings.length; i !== n; ++i) bindings[i].bind();
	}
	unbind() {
		const bindings = this._bindings;
		for (let i = this._targetGroup.nCachedObjects_, n = bindings.length; i !== n; ++i) bindings[i].unbind();
	}
};
/**
* This holds a reference to a real property in the scene graph; used internally.
*/
var PropertyBinding = class PropertyBinding {
	/**
	* Constructs a new property binding.
	*
	* @param {Object} rootNode - The root node.
	* @param {string} path - The path.
	* @param {?Object} [parsedPath] - The parsed path.
	*/
	constructor(rootNode, path, parsedPath) {
		/**
		* The object path to the animated property.
		*
		* @type {string}
		*/
		this.path = path;
		/**
		* An object holding information about the path.
		*
		* @type {Object}
		*/
		this.parsedPath = parsedPath || PropertyBinding.parseTrackName(path);
		/**
		* The object owns the animated property.
		*
		* @type {?Object}
		*/
		this.node = PropertyBinding.findNode(rootNode, this.parsedPath.nodeName);
		/**
		* The root node.
		*
		* @type {Object3D|Skeleton}
		*/
		this.rootNode = rootNode;
		this.getValue = this._getValue_unbound;
		this.setValue = this._setValue_unbound;
	}
	/**
	* Factory method for creating a property binding from the given parameters.
	*
	* @static
	* @param {Object} root - The root node.
	* @param {string} path - The path.
	* @param {?Object} [parsedPath] - The parsed path.
	* @return {PropertyBinding|Composite} The created property binding or composite.
	*/
	static create(root, path, parsedPath) {
		if (!(root && root.isAnimationObjectGroup)) return new PropertyBinding(root, path, parsedPath);
		else return new PropertyBinding.Composite(root, path, parsedPath);
	}
	/**
	* Replaces spaces with underscores and removes unsupported characters from
	* node names, to ensure compatibility with parseTrackName().
	*
	* @param {string} name - Node name to be sanitized.
	* @return {string} The sanitized node name.
	*/
	static sanitizeNodeName(name) {
		return name.replace(/\s/g, "_").replace(_reservedRe, "");
	}
	/**
	* Parses the given track name (an object path to an animated property) and
	* returns an object with information about the path. Matches strings in the following forms:
	*
	* - nodeName.property
	* - nodeName.property[accessor]
	* - nodeName.material.property[accessor]
	* - uuid.property[accessor]
	* - uuid.objectName[objectIndex].propertyName[propertyIndex]
	* - parentName/nodeName.property
	* - parentName/parentName/nodeName.property[index]
	* - .bone[Armature.DEF_cog].position
	* - scene:helium_balloon_model:helium_balloon_model.position
	*
	* @static
	* @param {string} trackName - The track name to parse.
	* @return {Object} The parsed track name as an object.
	*/
	static parseTrackName(trackName) {
		const matches = _trackRe.exec(trackName);
		if (matches === null) throw new Error("THREE.PropertyBinding: Cannot parse trackName: " + trackName);
		const results = {
			nodeName: matches[2],
			objectName: matches[3],
			objectIndex: matches[4],
			propertyName: matches[5],
			propertyIndex: matches[6]
		};
		const lastDot = results.nodeName && results.nodeName.lastIndexOf(".");
		if (lastDot !== void 0 && lastDot !== -1) {
			const objectName = results.nodeName.substring(lastDot + 1);
			if (_supportedObjectNames.indexOf(objectName) !== -1) {
				results.nodeName = results.nodeName.substring(0, lastDot);
				results.objectName = objectName;
			}
		}
		if (results.propertyName === null || results.propertyName.length === 0) throw new Error("THREE.PropertyBinding: can not parse propertyName from trackName: " + trackName);
		return results;
	}
	/**
	* Searches for a node in the hierarchy of the given root object by the given
	* node name.
	*
	* @static
	* @param {Object} root - The root object.
	* @param {string|number} nodeName - The name of the node.
	* @return {?Object} The found node. Returns `null` if no object was found.
	*/
	static findNode(root, nodeName) {
		if (nodeName === void 0 || nodeName === "" || nodeName === "." || nodeName === -1 || nodeName === root.name || nodeName === root.uuid) return root;
		if (root.skeleton) {
			const bone = root.skeleton.getBoneByName(nodeName);
			if (bone !== void 0) return bone;
		}
		if (root.children) {
			const searchNodeSubtree = function(children) {
				for (let i = 0; i < children.length; i++) {
					const childNode = children[i];
					if (childNode.name === nodeName || childNode.uuid === nodeName) return childNode;
					const result = searchNodeSubtree(childNode.children);
					if (result) return result;
				}
				return null;
			};
			const subTreeNode = searchNodeSubtree(root.children);
			if (subTreeNode) return subTreeNode;
		}
		return null;
	}
	_getValue_unavailable() {}
	_setValue_unavailable() {}
	_getValue_direct(buffer, offset) {
		buffer[offset] = this.targetObject[this.propertyName];
	}
	_getValue_array(buffer, offset) {
		const source = this.resolvedProperty;
		for (let i = 0, n = source.length; i !== n; ++i) buffer[offset++] = source[i];
	}
	_getValue_arrayElement(buffer, offset) {
		buffer[offset] = this.resolvedProperty[this.propertyIndex];
	}
	_getValue_toArray(buffer, offset) {
		this.resolvedProperty.toArray(buffer, offset);
	}
	_setValue_direct(buffer, offset) {
		this.targetObject[this.propertyName] = buffer[offset];
	}
	_setValue_direct_setNeedsUpdate(buffer, offset) {
		this.targetObject[this.propertyName] = buffer[offset];
		this.targetObject.needsUpdate = true;
	}
	_setValue_direct_setMatrixWorldNeedsUpdate(buffer, offset) {
		this.targetObject[this.propertyName] = buffer[offset];
		this.targetObject.matrixWorldNeedsUpdate = true;
	}
	_setValue_array(buffer, offset) {
		const dest = this.resolvedProperty;
		for (let i = 0, n = dest.length; i !== n; ++i) dest[i] = buffer[offset++];
	}
	_setValue_array_setNeedsUpdate(buffer, offset) {
		const dest = this.resolvedProperty;
		for (let i = 0, n = dest.length; i !== n; ++i) dest[i] = buffer[offset++];
		this.targetObject.needsUpdate = true;
	}
	_setValue_array_setMatrixWorldNeedsUpdate(buffer, offset) {
		const dest = this.resolvedProperty;
		for (let i = 0, n = dest.length; i !== n; ++i) dest[i] = buffer[offset++];
		this.targetObject.matrixWorldNeedsUpdate = true;
	}
	_setValue_arrayElement(buffer, offset) {
		this.resolvedProperty[this.propertyIndex] = buffer[offset];
	}
	_setValue_arrayElement_setNeedsUpdate(buffer, offset) {
		this.resolvedProperty[this.propertyIndex] = buffer[offset];
		this.targetObject.needsUpdate = true;
	}
	_setValue_arrayElement_setMatrixWorldNeedsUpdate(buffer, offset) {
		this.resolvedProperty[this.propertyIndex] = buffer[offset];
		this.targetObject.matrixWorldNeedsUpdate = true;
	}
	_setValue_fromArray(buffer, offset) {
		this.resolvedProperty.fromArray(buffer, offset);
	}
	_setValue_fromArray_setNeedsUpdate(buffer, offset) {
		this.resolvedProperty.fromArray(buffer, offset);
		this.targetObject.needsUpdate = true;
	}
	_setValue_fromArray_setMatrixWorldNeedsUpdate(buffer, offset) {
		this.resolvedProperty.fromArray(buffer, offset);
		this.targetObject.matrixWorldNeedsUpdate = true;
	}
	_getValue_unbound(targetArray, offset) {
		this.bind();
		this.getValue(targetArray, offset);
	}
	_setValue_unbound(sourceArray, offset) {
		this.bind();
		this.setValue(sourceArray, offset);
	}
	/**
	* Creates a getter / setter pair for the property tracked by this binding.
	*/
	bind() {
		let targetObject = this.node;
		const parsedPath = this.parsedPath;
		const objectName = parsedPath.objectName;
		const propertyName = parsedPath.propertyName;
		let propertyIndex = parsedPath.propertyIndex;
		if (!targetObject) {
			targetObject = PropertyBinding.findNode(this.rootNode, parsedPath.nodeName);
			this.node = targetObject;
		}
		this.getValue = this._getValue_unavailable;
		this.setValue = this._setValue_unavailable;
		if (!targetObject) {
			warn("PropertyBinding: No target node found for track: " + this.path + ".");
			return;
		}
		if (objectName) {
			let objectIndex = parsedPath.objectIndex;
			switch (objectName) {
				case "materials":
					if (!targetObject.material) {
						error("PropertyBinding: Can not bind to material as node does not have a material.", this);
						return;
					}
					if (!targetObject.material.materials) {
						error("PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.", this);
						return;
					}
					targetObject = targetObject.material.materials;
					break;
				case "bones":
					if (!targetObject.skeleton) {
						error("PropertyBinding: Can not bind to bones as node does not have a skeleton.", this);
						return;
					}
					targetObject = targetObject.skeleton.bones;
					for (let i = 0; i < targetObject.length; i++) if (targetObject[i].name === objectIndex) {
						objectIndex = i;
						break;
					}
					break;
				case "map":
					if ("map" in targetObject) {
						targetObject = targetObject.map;
						break;
					}
					if (!targetObject.material) {
						error("PropertyBinding: Can not bind to material as node does not have a material.", this);
						return;
					}
					if (!targetObject.material.map) {
						error("PropertyBinding: Can not bind to material.map as node.material does not have a map.", this);
						return;
					}
					targetObject = targetObject.material.map;
					break;
				default:
					if (targetObject[objectName] === void 0) {
						error("PropertyBinding: Can not bind to objectName of node undefined.", this);
						return;
					}
					targetObject = targetObject[objectName];
			}
			if (objectIndex !== void 0) {
				if (targetObject[objectIndex] === void 0) {
					error("PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.", this, targetObject);
					return;
				}
				targetObject = targetObject[objectIndex];
			}
		}
		const nodeProperty = targetObject[propertyName];
		if (nodeProperty === void 0) {
			error("PropertyBinding: Trying to update property for track: " + parsedPath.nodeName + "." + propertyName + " but it wasn't found.", targetObject);
			return;
		}
		let versioning = this.Versioning.None;
		this.targetObject = targetObject;
		if (targetObject.isMaterial === true) versioning = this.Versioning.NeedsUpdate;
		else if (targetObject.isObject3D === true) versioning = this.Versioning.MatrixWorldNeedsUpdate;
		let bindingType = this.BindingType.Direct;
		if (propertyIndex !== void 0) {
			if (propertyName === "morphTargetInfluences") {
				if (!targetObject.geometry) {
					error("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.", this);
					return;
				}
				if (!targetObject.geometry.morphAttributes) {
					error("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.", this);
					return;
				}
				if (targetObject.morphTargetDictionary[propertyIndex] !== void 0) propertyIndex = targetObject.morphTargetDictionary[propertyIndex];
			}
			bindingType = this.BindingType.ArrayElement;
			this.resolvedProperty = nodeProperty;
			this.propertyIndex = propertyIndex;
		} else if (nodeProperty.fromArray !== void 0 && nodeProperty.toArray !== void 0) {
			bindingType = this.BindingType.HasFromToArray;
			this.resolvedProperty = nodeProperty;
		} else if (Array.isArray(nodeProperty)) {
			bindingType = this.BindingType.EntireArray;
			this.resolvedProperty = nodeProperty;
		} else this.propertyName = propertyName;
		this.getValue = this.GetterByBindingType[bindingType];
		this.setValue = this.SetterByBindingTypeAndVersioning[bindingType][versioning];
	}
	/**
	* Unbinds the property.
	*/
	unbind() {
		this.node = null;
		this.getValue = this._getValue_unbound;
		this.setValue = this._setValue_unbound;
	}
};
PropertyBinding.Composite = Composite;
PropertyBinding.prototype.BindingType = {
	Direct: 0,
	EntireArray: 1,
	ArrayElement: 2,
	HasFromToArray: 3
};
PropertyBinding.prototype.Versioning = {
	None: 0,
	NeedsUpdate: 1,
	MatrixWorldNeedsUpdate: 2
};
PropertyBinding.prototype.GetterByBindingType = [
	PropertyBinding.prototype._getValue_direct,
	PropertyBinding.prototype._getValue_array,
	PropertyBinding.prototype._getValue_arrayElement,
	PropertyBinding.prototype._getValue_toArray
];
PropertyBinding.prototype.SetterByBindingTypeAndVersioning = [
	[
		PropertyBinding.prototype._setValue_direct,
		PropertyBinding.prototype._setValue_direct_setNeedsUpdate,
		PropertyBinding.prototype._setValue_direct_setMatrixWorldNeedsUpdate
	],
	[
		PropertyBinding.prototype._setValue_array,
		PropertyBinding.prototype._setValue_array_setNeedsUpdate,
		PropertyBinding.prototype._setValue_array_setMatrixWorldNeedsUpdate
	],
	[
		PropertyBinding.prototype._setValue_arrayElement,
		PropertyBinding.prototype._setValue_arrayElement_setNeedsUpdate,
		PropertyBinding.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate
	],
	[
		PropertyBinding.prototype._setValue_fromArray,
		PropertyBinding.prototype._setValue_fromArray_setNeedsUpdate,
		PropertyBinding.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate
	]
];
(class Matrix2 {
	static {
		/**
		* This flag can be used for type testing.
		*
		* @type {boolean}
		* @readonly
		* @default true
		*/
		Matrix2.prototype.isMatrix2 = true;
	}
	/**
	* Constructs a new 2x2 matrix. The arguments are supposed to be
	* in row-major order. If no arguments are provided, the constructor
	* initializes the matrix as an identity matrix.
	*
	* @param {number} [n11] - 1-1 matrix element.
	* @param {number} [n12] - 1-2 matrix element.
	* @param {number} [n21] - 2-1 matrix element.
	* @param {number} [n22] - 2-2 matrix element.
	*/
	constructor(n11, n12, n21, n22) {
		/**
		* A column-major list of matrix values.
		*
		* @type {Array<number>}
		*/
		this.elements = [
			1,
			0,
			0,
			1
		];
		if (n11 !== void 0) this.set(n11, n12, n21, n22);
	}
	/**
	* Sets this matrix to the 2x2 identity matrix.
	*
	* @return {Matrix2} A reference to this matrix.
	*/
	identity() {
		this.set(1, 0, 0, 1);
		return this;
	}
	/**
	* Sets the elements of the matrix from the given array.
	*
	* @param {Array<number>} array - The matrix elements in column-major order.
	* @param {number} [offset=0] - Index of the first element in the array.
	* @return {Matrix2} A reference to this matrix.
	*/
	fromArray(array, offset = 0) {
		for (let i = 0; i < 4; i++) this.elements[i] = array[i + offset];
		return this;
	}
	/**
	* Sets the elements of the matrix.The arguments are supposed to be
	* in row-major order.
	*
	* @param {number} n11 - 1-1 matrix element.
	* @param {number} n12 - 1-2 matrix element.
	* @param {number} n21 - 2-1 matrix element.
	* @param {number} n22 - 2-2 matrix element.
	* @return {Matrix2} A reference to this matrix.
	*/
	set(n11, n12, n21, n22) {
		const te = this.elements;
		te[0] = n11;
		te[2] = n12;
		te[1] = n21;
		te[3] = n22;
		return this;
	}
});
if (typeof __THREE_DEVTOOLS__ !== "undefined") __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register", { detail: { revision: "186" } }));
if (typeof window !== "undefined") {
	if (window.__THREE__) warn("WARNING: Multiple instances of Three.js being imported.");
	else window.__THREE__ = "186";
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/config.ts
const SIM_DT = 1 / 60;
const WORLD = {
	minX: -70,
	maxX: 70,
	minZ: -110,
	maxZ: 100,
	gravity: 17
};
const PLAYER = {
	radius: .3,
	standHeight: 1.75,
	crouchHeight: 1.1,
	eyeOffset: .12,
	walkSpeed: 4.6,
	sprintSpeed: 7.1,
	crouchSpeed: 2.3,
	adsSpeed: 2.9,
	groundAccel: 55,
	airAccel: 9,
	friction: 10,
	jumpVelocity: 5.4,
	stepHeight: .45,
	maxHealth: 100,
	healthRegenDelay: 4.5,
	healthRegenRate: 22,
	maxStamina: 100,
	staminaDrain: 17,
	staminaRegen: 26,
	staminaRegenDelay: 1,
	staminaMinToSprint: 22,
	plateArmor: 50,
	maxArmorPlates: 3,
	maxPlateInventory: 5,
	plateApplyTime: 1.25,
	maxGrenades: 4,
	startPlatesInVest: 2,
	startPlateInventory: 2,
	startGrenades: 2,
	startCash: 500
};
const WEAPONS = {
	rifle: {
		id: "rifle",
		name: "KR-7 KESTREL",
		shortName: "KESTREL",
		auto: true,
		damage: 32,
		headMult: 2.2,
		pellets: 1,
		rpm: 720,
		magSize: 30,
		reserveMax: 210,
		startReserve: 150,
		reloadTime: 2.1,
		hipSpread: 2.4,
		adsSpread: .35,
		moveSpread: 1.8,
		rangeNear: 30,
		rangeFar: 75,
		minDamageMult: .65,
		recoilPitch: .55,
		recoilYaw: .28,
		recoilRecover: 9,
		adsTime: .22,
		adsZoom: .72,
		switchTime: .45,
		cost: 0
	},
	pistol: {
		id: "pistol",
		name: "P-19 WARDEN",
		shortName: "WARDEN",
		auto: false,
		damage: 44,
		headMult: 2.4,
		pellets: 1,
		rpm: 420,
		magSize: 12,
		reserveMax: 96,
		startReserve: 60,
		reloadTime: 1.35,
		hipSpread: 1.5,
		adsSpread: .4,
		moveSpread: 1,
		rangeNear: 18,
		rangeFar: 45,
		minDamageMult: .6,
		recoilPitch: 1.3,
		recoilYaw: .35,
		recoilRecover: 12,
		adsTime: .15,
		adsZoom: .82,
		switchTime: .3,
		cost: 0
	},
	shotgun: {
		id: "shotgun",
		name: "HB-12 HULLBREAKER",
		shortName: "HULLBREAKER",
		auto: false,
		damage: 21,
		headMult: 1.6,
		pellets: 9,
		rpm: 72,
		magSize: 6,
		reserveMax: 42,
		startReserve: 30,
		reloadTime: 0,
		shellReload: {
			start: .35,
			perShell: .48,
			end: .4
		},
		hipSpread: 5.2,
		adsSpread: 3.6,
		moveSpread: .8,
		rangeNear: 7,
		rangeFar: 22,
		minDamageMult: .3,
		recoilPitch: 4.2,
		recoilYaw: .8,
		recoilRecover: 14,
		adsTime: .26,
		adsZoom: .85,
		switchTime: .5,
		cost: 1500
	}
};
/** Upgrade tiers: index 0 = base. */
const UPGRADE_TIERS = [
	{
		name: "STOCK",
		damageMult: 1,
		magMult: 1,
		reloadMult: 1,
		rpmMult: 1,
		spreadMult: 1,
		cost: 0
	},
	{
		name: "TIER I",
		damageMult: 1.65,
		magMult: 1.25,
		reloadMult: .85,
		rpmMult: 1.08,
		spreadMult: .85,
		cost: 2500
	},
	{
		name: "TIER II",
		damageMult: 2.5,
		magMult: 1.5,
		reloadMult: .7,
		rpmMult: 1.15,
		spreadMult: .7,
		cost: 5e3
	}
];
const ZOMBIES = {
	shambler: {
		hp: 110,
		speed: [1.35, 2],
		damage: 20,
		attackRange: 1.45,
		windup: .5,
		attackCooldown: 1.2,
		reward: 40,
		scale: 1,
		helmetHp: 0,
		bodyArmorMult: 1,
		staggerThreshold: 60
	},
	runner: {
		hp: 85,
		speed: [4.3, 5.1],
		damage: 14,
		attackRange: 1.4,
		windup: .34,
		attackCooldown: .95,
		reward: 55,
		scale: .97,
		helmetHp: 0,
		bodyArmorMult: 1,
		staggerThreshold: 50
	},
	armored: {
		hp: 300,
		speed: [1.8, 2.2],
		damage: 30,
		attackRange: 1.55,
		windup: .6,
		attackCooldown: 1.4,
		reward: 130,
		scale: 1.08,
		helmetHp: 140,
		bodyArmorMult: .55,
		staggerThreshold: 140
	},
	elite: {
		hp: 3400,
		speed: [2.7, 2.9],
		damage: 42,
		attackRange: 2.3,
		windup: .8,
		attackCooldown: 1.7,
		reward: 0,
		scale: 1.4,
		helmetHp: 400,
		bodyArmorMult: .7,
		staggerThreshold: 99999
	}
};
const REGIONS = {
	low: {
		id: "low",
		label: "CHECKPOINT DISTRICT",
		threat: "LOW THREAT",
		hpMult: 1,
		damageMult: 1,
		rewardMult: 1,
		maxAlive: 10,
		spawnInterval: 3.2,
		weights: {
			shambler: .82,
			runner: .18,
			armored: 0
		},
		initialPopulation: 7,
		color: "#8fb573"
	},
	medium: {
		id: "medium",
		label: "KESSLER FREIGHT DEPOT",
		threat: "MEDIUM THREAT",
		hpMult: 1.35,
		damageMult: 1.25,
		rewardMult: 1.6,
		maxAlive: 18,
		spawnInterval: 1.9,
		weights: {
			shambler: .52,
			runner: .36,
			armored: .12
		},
		initialPopulation: 11,
		color: "#d8a64a"
	},
	high: {
		id: "high",
		label: "HALCYON RESEARCH COMPOUND",
		threat: "HIGH THREAT",
		hpMult: 1.8,
		damageMult: 1.5,
		rewardMult: 2.4,
		maxAlive: 26,
		spawnInterval: 1.15,
		weights: {
			shambler: .3,
			runner: .42,
			armored: .28
		},
		initialPopulation: 13,
		color: "#d0473c"
	}
};
/** z boundaries between threat regions (north is -Z). */
const REGION_BOUNDS = {
	lowMinZ: 50,
	mediumMinZ: -26
};
function regionAt(z) {
	if (z > REGION_BOUNDS.lowMinZ) return "low";
	if (z > REGION_BOUNDS.mediumMinZ) return "medium";
	return "high";
}
const ENEMIES = {
	globalCap: 38,
	hordeCap: 28,
	spawnMinDist: 22,
	spawnMaxDist: 58,
	corpseLifetime: 7,
	maxCorpses: 14,
	separationRadius: .75,
	sightRange: 26,
	hearingRange: 48,
	flowFieldInterval: .2,
	losCheckInterval: .3,
	ammoDropChance: .07,
	headshotBonus: 20
};
const ECONOMY = {
	ammoCost: 400,
	plateCost: 250,
	grenadeCost: 250,
	shotgunCost: WEAPONS.shotgun.cost,
	plateOverflowCash: 100
};
const MISSION = {
	deadline: 900,
	finalPhaseWindow: 330,
	forcedFinalPhaseAt: 600,
	defenseHoldTime: 60,
	defenseRadius: 9,
	defenseDecay: .004,
	defenseReward: 1500,
	huntReward: 2e3,
	extractionCountdown: 75,
	heliVisibleAt: 28,
	boardRadius: 3.2,
	radioRadius: 2.6,
	contaminationDps: 9,
	contaminationStartRadius: 22
};
const GRENADE = {
	fuse: 2.4,
	throwSpeed: 14,
	radius: 7.5,
	maxDamage: 380,
	playerDamageMult: .35,
	bounce: .38
};
// node_modules/three/examples/jsm/utils/BufferGeometryUtils.js
/**
* Merges a set of geometries into a single instance. All geometries must have compatible attributes.
*
* @param {Array<BufferGeometry>} geometries - The geometries to merge.
* @param {boolean} [useGroups=false] - Whether to use groups or not.
* @return {?BufferGeometry} The merged geometry. Returns `null` if the merge does not succeed.
*/
function mergeGeometries(geometries, useGroups = false) {
	const isIndexed = geometries[0].index !== null;
	const attributesUsed = new Set(Object.keys(geometries[0].attributes));
	const morphAttributesUsed = new Set(Object.keys(geometries[0].morphAttributes));
	const attributes = {};
	const morphAttributes = {};
	const morphTargetsRelative = geometries[0].morphTargetsRelative;
	const mergedGeometry = new BufferGeometry();
	let offset = 0;
	for (let i = 0; i < geometries.length; ++i) {
		const geometry = geometries[i];
		let attributesCount = 0;
		if (isIndexed !== (geometry.index !== null)) {
			console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.");
			return null;
		}
		for (const name in geometry.attributes) {
			if (!attributesUsed.has(name)) {
				console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ". All geometries must have compatible attributes; make sure \"" + name + "\" attribute exists among all geometries, or in none of them.");
				return null;
			}
			if (attributes[name] === void 0) attributes[name] = [];
			attributes[name].push(geometry.attributes[name]);
			attributesCount++;
		}
		if (attributesCount !== attributesUsed.size) {
			console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ". Make sure all geometries have the same number of attributes.");
			return null;
		}
		if (morphTargetsRelative !== geometry.morphTargetsRelative) {
			console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ". .morphTargetsRelative must be consistent throughout all geometries.");
			return null;
		}
		for (const name in geometry.morphAttributes) {
			if (!morphAttributesUsed.has(name)) {
				console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ".  .morphAttributes must be consistent throughout all geometries.");
				return null;
			}
			if (morphAttributes[name] === void 0) morphAttributes[name] = [];
			morphAttributes[name].push(geometry.morphAttributes[name]);
		}
		if (useGroups) {
			let count;
			if (isIndexed) count = geometry.index.count;
			else if (geometry.attributes.position !== void 0) count = geometry.attributes.position.count;
			else {
				console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + i + ". The geometry must have either an index or a position attribute");
				return null;
			}
			mergedGeometry.addGroup(offset, count, i);
			offset += count;
		}
	}
	if (isIndexed) {
		let indexOffset = 0;
		const mergedIndex = [];
		for (let i = 0; i < geometries.length; ++i) {
			const index = geometries[i].index;
			for (let j = 0; j < index.count; ++j) mergedIndex.push(index.getX(j) + indexOffset);
			indexOffset += geometries[i].attributes.position.count;
		}
		mergedGeometry.setIndex(mergedIndex);
	}
	for (const name in attributes) {
		const mergedAttribute = mergeAttributes(attributes[name]);
		if (!mergedAttribute) {
			console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + name + " attribute.");
			return null;
		}
		mergedGeometry.setAttribute(name, mergedAttribute);
	}
	for (const name in morphAttributes) {
		const numMorphTargets = morphAttributes[name][0].length;
		if (numMorphTargets === 0) continue;
		mergedGeometry.morphAttributes = mergedGeometry.morphAttributes || {};
		mergedGeometry.morphAttributes[name] = [];
		for (let i = 0; i < numMorphTargets; ++i) {
			const morphAttributesToMerge = [];
			for (let j = 0; j < morphAttributes[name].length; ++j) morphAttributesToMerge.push(morphAttributes[name][j][i]);
			const mergedMorphAttribute = mergeAttributes(morphAttributesToMerge);
			if (!mergedMorphAttribute) {
				console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + name + " morphAttribute.");
				return null;
			}
			mergedGeometry.morphAttributes[name].push(mergedMorphAttribute);
		}
	}
	return mergedGeometry;
}
/**
* Merges a set of attributes into a single instance. All attributes must have compatible properties and types.
* Instances of {@link InterleavedBufferAttribute} are not supported.
*
* @param {Array<BufferAttribute>} attributes - The attributes to merge.
* @return {?BufferAttribute} The merged attribute. Returns `null` if the merge does not succeed.
*/
function mergeAttributes(attributes) {
	let TypedArray;
	let itemSize;
	let normalized;
	let gpuType = -1;
	let arrayLength = 0;
	for (let i = 0; i < attributes.length; ++i) {
		const attribute = attributes[i];
		if (TypedArray === void 0) TypedArray = attribute.array.constructor;
		if (TypedArray !== attribute.array.constructor) {
			console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.");
			return null;
		}
		if (itemSize === void 0) itemSize = attribute.itemSize;
		if (itemSize !== attribute.itemSize) {
			console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.");
			return null;
		}
		if (normalized === void 0) normalized = attribute.normalized;
		if (normalized !== attribute.normalized) {
			console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.");
			return null;
		}
		if (gpuType === -1) gpuType = attribute.gpuType;
		if (gpuType !== attribute.gpuType) {
			console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.");
			return null;
		}
		arrayLength += attribute.count * itemSize;
	}
	const array = new TypedArray(arrayLength);
	const result = new BufferAttribute(array, itemSize, normalized);
	let offset = 0;
	for (let i = 0; i < attributes.length; ++i) {
		const attribute = attributes[i];
		if (attribute.isInterleavedBufferAttribute) {
			const tupleOffset = offset / itemSize;
			for (let j = 0, l = attribute.count; j < l; j++) for (let c = 0; c < itemSize; c++) {
				const value = attribute.getComponent(j, c);
				result.setComponent(j + tupleOffset, c, value);
			}
		} else array.set(attribute.array, offset);
		offset += attribute.count * itemSize;
	}
	if (gpuType !== void 0) result.gpuType = gpuType;
	return result;
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/core/rng.ts
var Rng = class {
	s;
	constructor(seed) {
		this.s = seed >>> 0;
	}
	next() {
		let t = this.s += 0x6d2b79f5;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	}
	range(a, b) {
		return a + (b - a) * this.next();
	}
	int(a, b) {
		return Math.floor(this.range(a, b + 1));
	}
	pick(arr) {
		return arr[Math.floor(this.next() * arr.length)];
	}
	chance(p) {
		return this.next() < p;
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/ZombieModel.ts
const BONE = {
	hips: 0,
	spine: 1,
	chest: 2,
	neck: 3,
	head: 4,
	armL: 5,
	foreL: 6,
	armR: 7,
	foreR: 8,
	thighL: 9,
	shinL: 10,
	thighR: 11,
	shinR: 12,
	jaw: 13
};
const BONE_DEF = [
	[
		BONE.hips,
		-1,
		[
			0,
			.95,
			0
		]
	],
	[
		BONE.spine,
		BONE.hips,
		[
			0,
			.13,
			0
		]
	],
	[
		BONE.chest,
		BONE.spine,
		[
			0,
			.2,
			0
		]
	],
	[
		BONE.neck,
		BONE.chest,
		[
			0,
			.22,
			0
		]
	],
	[
		BONE.head,
		BONE.neck,
		[
			0,
			.08,
			0
		]
	],
	[
		BONE.armL,
		BONE.chest,
		[
			.21,
			.16,
			0
		]
	],
	[
		BONE.foreL,
		BONE.armL,
		[
			0,
			-.28,
			0
		]
	],
	[
		BONE.armR,
		BONE.chest,
		[
			-.21,
			.16,
			0
		]
	],
	[
		BONE.foreR,
		BONE.armR,
		[
			0,
			-.28,
			0
		]
	],
	[
		BONE.thighL,
		BONE.hips,
		[
			.1,
			-.06,
			0
		]
	],
	[
		BONE.shinL,
		BONE.thighL,
		[
			0,
			-.43,
			0
		]
	],
	[
		BONE.thighR,
		BONE.hips,
		[
			-.1,
			-.06,
			0
		]
	],
	[
		BONE.shinR,
		BONE.thighR,
		[
			0,
			-.43,
			0
		]
	],
	[
		BONE.jaw,
		BONE.head,
		[
			0,
			-.02,
			.03
		]
	]
];
function bonePositions() {
	const abs = [];
	for (const [i, p, off] of BONE_DEF) abs[i] = new Vector3(...off).add(p >= 0 ? abs[p] : new Vector3());
	return abs;
}
var ZombieModels = class {
	bodyMat;
	eyeMat;
	eliteEyeMat;
	helmetMat;
	eliteHelmetMat;
	variants;
	rng = new Rng(4242);
	constructor(tex) {
		this.bodyMat = new MeshStandardMaterial({
			vertexColors: true,
			roughness: .88,
			metalness: .02,
			map: tex.grime
		});
		this.eyeMat = new MeshBasicMaterial({ color: new Color(0xffc24a).multiplyScalar(2.5) });
		this.eliteEyeMat = new MeshBasicMaterial({ color: new Color(0xff2a1a).multiplyScalar(4) });
		this.helmetMat = new MeshStandardMaterial({
			color: 3883060,
			roughness: .55,
			metalness: .5,
			map: tex.grime
		});
		this.eliteHelmetMat = new MeshStandardMaterial({
			color: 2763308,
			roughness: .4,
			metalness: .75,
			map: tex.grime,
			emissive: 3147776,
			emissiveIntensity: .6
		});
		this.variants = {
			shambler: [],
			runner: [],
			armored: [],
			elite: []
		};
		for (let i = 0; i < 6; i++) this.variants.shambler.push(this.build("shambler", i));
		for (let i = 0; i < 4; i++) this.variants.runner.push(this.build("runner", i));
		for (let i = 0; i < 3; i++) this.variants.armored.push(this.build("armored", i));
		this.variants.elite.push(this.build("elite", 0));
	}
	palette(type) {
		const r = this.rng;
		const shirts = [
			5922662,
			7031354,
			4016732,
			8025190,
			4872762,
			9079428,
			6041130,
			3028024
		];
		const pants = [
			2895928,
			3814440,
			4868676,
			2303272,
			3951194
		];
		const skins = [
			9083526,
			0x9aa090,
			8029300,
			0xa0a494,
			8816762
		];
		if (type === "armored") return {
			shirt: new Color(4870712),
			pants: new Color(3817520),
			skin: new Color(r.pick(skins)),
			shoes: new Color(1710616)
		};
		if (type === "elite") return {
			shirt: new Color(2763818),
			pants: new Color(2237472),
			skin: new Color(6978146),
			shoes: new Color(1184274)
		};
		if (type === "shambler" && r.chance(.2)) return {
			shirt: new Color(0xb89a2a),
			pants: new Color(0xa88a24),
			skin: new Color(r.pick(skins)),
			shoes: new Color(1710616)
		};
		return {
			shirt: new Color(r.pick(shirts)),
			pants: new Color(r.pick(pants)),
			skin: new Color(r.pick(skins)),
			shoes: new Color(1841688)
		};
	}
	build(type, idx) {
		const P = bonePositions();
		const pal = this.palette(type);
		const r = this.rng;
		const body = [];
		const eyes = [];
		const blood = new Color(4853258);
		const bulky = type === "armored" || type === "elite";
		const thin = type === "runner";
		const shoulderW = bulky ? 1.18 : thin ? .92 : 1 + r.range(-.05, .08);
		const bellyW = type === "shambler" && r.chance(.3) ? 1.18 : 1;
		const sleeveless = thin || r.chance(.25);
		const part = (g, bone, color, x, y, z, opts = {}) => {
			const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0)), new Vector3(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1));
			let geo = g.index ? g.toNonIndexed() : g;
			geo.applyMatrix4(m);
			for (const k of Object.keys(geo.attributes)) if (![
				"position",
				"normal",
				"uv"
			].includes(k)) geo.deleteAttribute(k);
			const n = geo.attributes.position.count;
			const cols = new Float32Array(n * 3);
			const si = new Uint16Array(n * 4);
			const sw = new Float32Array(n * 4);
			const tmp = new Color();
			const pos = geo.attributes.position;
			for (let i = 0; i < n; i++) {
				tmp.copy(color);
				const shade = 1 - r.range(0, opts.grime ?? .25);
				tmp.multiplyScalar(shade);
				if (opts.bloodChance && pos.getZ(i) > z && r.chance(opts.bloodChance)) tmp.lerp(blood, r.range(.5, .9));
				cols[i * 3] = tmp.r;
				cols[i * 3 + 1] = tmp.g;
				cols[i * 3 + 2] = tmp.b;
				si[i * 4] = bone;
				sw[i * 4] = 1;
			}
			geo.setAttribute("color", new BufferAttribute(cols, 3));
			geo.setAttribute("skinIndex", new Uint16BufferAttribute(si, 4));
			geo.setAttribute("skinWeight", new BufferAttribute(sw, 4));
			geo = geo.index ? geo.toNonIndexed() : geo;
			return geo;
		};
		body.push(part(new BoxGeometry(.34 * bellyW, .2, .21), BONE.hips, pal.pants, 0, .94, 0));
		body.push(part(new BoxGeometry(.31 * bellyW, .22, .2 * bellyW), BONE.spine, pal.shirt, 0, 1.1, .005, { bloodChance: .15 }));
		body.push(part(new BoxGeometry(.4 * shoulderW, .27, .23), BONE.chest, pal.shirt, 0, 1.32, 0, { bloodChance: .2 }));
		body.push(part(new BoxGeometry(.46 * shoulderW, .09, .19), BONE.chest, pal.shirt, 0, 1.465, -.005));
		if (thin) body.push(part(new BoxGeometry(.2, .14, .02), BONE.chest, pal.skin, .04, 1.28, .118, { bloodChance: .5 }));
		body.push(part(new CylinderGeometry(.052, .06, .12, 8), BONE.neck, pal.skin, 0, 1.53, 0));
		const headG = new SphereGeometry(.11, 12, 10);
		body.push(part(headG, BONE.head, pal.skin, 0, 1.665, .01, {
			sx: .95,
			sy: 1.12,
			sz: 1.05,
			grime: .35
		}));
		body.push(part(new BoxGeometry(.15, .035, .05), BONE.head, pal.skin.clone().multiplyScalar(.8), 0, 1.71, .09));
		body.push(part(new BoxGeometry(.03, .05, .04), BONE.head, pal.skin, 0, 1.665, .115));
		body.push(part(new BoxGeometry(.1, .02, .02), BONE.head, new Color(1706504), 0, 1.69, .1));
		body.push(part(new BoxGeometry(.12, .05, .1), BONE.jaw, pal.skin, 0, 1.575, .04, { bloodChance: .6 }));
		body.push(part(new BoxGeometry(.09, .012, .02), BONE.jaw, new Color(0xc8c0a0), 0, 1.6, .09));
		if (!bulky && r.chance(.5)) body.push(part(new SphereGeometry(.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.2), BONE.head, new Color(r.pick([
			1709072,
			3811866,
			5918792,
			2236962
		])), 0, 1.68, -.005, { sy: 1.05 }));
		for (const s of [-1, 1]) eyes.push(part(new SphereGeometry(.016, 6, 4), BONE.head, new Color(1, 1, 1), s * .038, 1.69, .1, { grime: 0 }));
		for (const s of [1, -1]) {
			const arm = s > 0 ? BONE.armL : BONE.armR, fore = s > 0 ? BONE.foreL : BONE.foreR;
			const x = s * .22 * shoulderW;
			const upperCol = sleeveless ? pal.skin : pal.shirt;
			body.push(part(new CapsuleGeometry(bulky ? .06 : .048, .19, 3, 8), arm, upperCol, x, P[arm].y - .14, 0));
			body.push(part(new CapsuleGeometry(bulky ? .05 : .04, .2, 3, 8), fore, pal.skin, x, P[fore].y - .12, 0, { bloodChance: .15 }));
			body.push(part(new BoxGeometry(.06, .1, .035), fore, pal.skin.clone().multiplyScalar(.85), x, P[fore].y - .3, .01));
			body.push(part(new BoxGeometry(.05, .06, .03), fore, pal.skin.clone().multiplyScalar(.8), x, P[fore].y - .37, .03, { rx: .4 }));
		}
		for (const s of [1, -1]) {
			const th = s > 0 ? BONE.thighL : BONE.thighR, sh = s > 0 ? BONE.shinL : BONE.shinR;
			const x = s * .1;
			body.push(part(new CapsuleGeometry(bulky ? .08 : .068, .3, 3, 8), th, pal.pants, x, P[th].y - .21, 0));
			body.push(part(new CapsuleGeometry(bulky ? .065 : .055, .32, 3, 8), sh, pal.pants, x, P[sh].y - .2, 0));
			body.push(part(new BoxGeometry(.1, .07, .25), sh, pal.shoes, x, .04, .045));
		}
		if (bulky) {
			const plate = type === "elite" ? new Color(2763822) : new Color(5067840);
			body.push(part(new BoxGeometry(.46 * shoulderW, .32, .29), BONE.chest, plate, 0, 1.3, .005, { grime: .35 }));
			body.push(part(new BoxGeometry(.36, .14, .26), BONE.spine, plate.clone().multiplyScalar(.85), 0, 1.1, 0));
			for (const s of [1, -1]) {
				const arm = s > 0 ? BONE.armL : BONE.armR, th = s > 0 ? BONE.thighL : BONE.thighR, sh = s > 0 ? BONE.shinL : BONE.shinR;
				body.push(part(new SphereGeometry(.1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), arm, plate, s * .25 * shoulderW, P[arm].y - .02, 0, { sy: .8 }));
				body.push(part(new BoxGeometry(.15, .2, .08), th, plate, s * .1, P[th].y - .2, .07));
				body.push(part(new BoxGeometry(.12, .2, .06), sh, plate, s * .1, P[sh].y - .16, .065));
			}
			body.push(part(new BoxGeometry(.1, .08, .06), BONE.spine, new Color(3815978), .12, 1.06, .14));
			body.push(part(new BoxGeometry(.1, .08, .06), BONE.spine, new Color(3815978), -.12, 1.06, .14));
			if (type === "elite") {
				body.push(part(new CylinderGeometry(.2, .26, .12, 10), BONE.chest, plate, 0, 1.5, -.01));
				body.push(part(new CylinderGeometry(.09, .09, .4, 10), BONE.chest, new Color(3815994), 0, 1.3, -.2));
				eyes.push(part(new CylinderGeometry(.05, .05, .3, 8), BONE.chest, new Color(1, 1, 1), 0, 1.3, -.26, { grime: 0 }));
				for (let i = 0; i < 4; i++) body.push(part(new ConeGeometry(.03, .14, 5), BONE.chest, new Color(5921370), -.18 + i * .12, 1.5, -.1, { rx: -.6 }));
			}
		}
		const geo = mergeGeometries([mergeGeometries(body, false), mergeGeometries(eyes, false)], true);
		geo.computeBoundingSphere();
		let helmet = null;
		if (bulky) helmet = mergeGeometries([
			new SphereGeometry(.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 1.85),
			new CylinderGeometry(.145, .15, .03, 14).translate(0, 0, 0),
			new BoxGeometry(.2, .06, .04).translate(0, -.02, .12)
		].map((g) => {
			const n = g.toNonIndexed();
			for (const k of Object.keys(n.attributes)) if (![
				"position",
				"normal",
				"uv"
			].includes(k)) n.deleteAttribute(k);
			return n;
		}), false);
		return {
			key: `${type}${idx}`,
			type,
			geo,
			helmet
		};
	}
	/** Creates a skinned mesh instance for a variant with a fresh skeleton. */
	instantiate(v) {
		const bones = [];
		for (const [i, p, off] of BONE_DEF) {
			const b = new Bone();
			b.position.set(...off);
			bones[i] = b;
			if (p >= 0) bones[p].add(b);
		}
		const eye = v.type === "elite" ? this.eliteEyeMat : this.eyeMat;
		const mesh = new SkinnedMesh(v.geo, [this.bodyMat, eye]);
		mesh.add(bones[BONE.hips]);
		mesh.updateMatrixWorld(true);
		mesh.bind(new Skeleton(bones));
		mesh.castShadow = true;
		mesh.receiveShadow = false;
		mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2.2);
		let helmet = null;
		if (v.helmet) {
			helmet = new Mesh(v.helmet, v.type === "elite" ? this.eliteHelmetMat : this.helmetMat);
			helmet.position.set(0, .095, .005);
			helmet.castShadow = true;
			bones[BONE.head].add(helmet);
			if (v.type === "elite") {
				const visor = new Mesh(new BoxGeometry(.17, .025, .02), this.eliteEyeMat);
				visor.position.set(0, -.02, .14);
				helmet.add(visor);
			}
		}
		return {
			mesh,
			bones,
			helmet
		};
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/Zombie.ts
var Zombie = class {
	type = "shambler";
	def = ZOMBIES.shambler;
	region = "low";
	variant;
	mesh;
	bones;
	helmet = null;
	pos = {
		x: 0,
		y: 0,
		z: 0
	};
	vel = {
		x: 0,
		z: 0
	};
	vy = 0;
	yaw = 0;
	hp = 100;
	maxHp = 100;
	helmetHp = 0;
	state = "idle";
	stateT = 0;
	speed = 1.5;
	scale = 1;
	attackCD = 0;
	attackResolved = false;
	losT = 0;
	hasLOS = false;
	navT = 0;
	dirX = 0;
	dirZ = 0;
	wanderX = 0;
	wanderZ = 0;
	wanderT = 0;
	phase = 0;
	seed = 0;
	gait = 0;
	staggerDir = 0;
	flinch = 0;
	flinchV = 0;
	deathT = 0;
	fallDir = 1;
	voiceT = 0;
	stuckT = 0;
	lastX = 0;
	lastZ = 0;
	sideStepT = 0;
	sideSign = 1;
	alive = false;
	active = false;
	elite = false;
	headPos = new Vector3();
	damageMult = 1;
	reward = 0;
	grounded = true;
	lastDamageFromPlayer = false;
	spawn(type, region, x, z, y, rngSeed) {
		this.type = type;
		this.def = ZOMBIES[type];
		this.region = region;
		const reg = REGIONS[region];
		this.elite = type === "elite";
		this.maxHp = this.def.hp * (this.elite ? 1 : reg.hpMult);
		this.hp = this.maxHp;
		this.helmetHp = this.def.helmetHp * (this.elite ? 1 : reg.hpMult);
		this.damageMult = this.elite ? 1 : reg.damageMult;
		this.reward = this.def.reward * reg.rewardMult;
		this.pos = {
			x,
			y,
			z
		};
		this.vel = {
			x: 0,
			z: 0
		};
		this.vy = 0;
		this.seed = rngSeed;
		const r = frac(rngSeed * 12.9898);
		this.speed = this.def.speed[0] + (this.def.speed[1] - this.def.speed[0]) * r;
		this.scale = this.def.scale * (.95 + frac(rngSeed * 7.13) * .1);
		this.gait = type === "shambler" ? Math.floor(frac(rngSeed * 3.7) * 3) : 0;
		this.phase = frac(rngSeed * 5.1) * Math.PI * 2;
		this.state = "idle";
		this.stateT = 0;
		this.attackCD = 0;
		this.losT = frac(rngSeed * 2.3) * .3;
		this.navT = 0;
		this.hasLOS = false;
		this.deathT = 0;
		this.flinch = this.flinchV = 0;
		this.voiceT = 2 + frac(rngSeed * 9.1) * 6;
		this.stuckT = 0;
		this.sideStepT = 0;
		this.wanderT = 0;
		this.yaw = frac(rngSeed * 1.7) * Math.PI * 2;
		this.alive = true;
		this.active = true;
		this.lastX = x;
		this.lastZ = z;
		if (this.helmet) this.helmet.visible = true;
		this.mesh.visible = true;
		this.mesh.rotation.set(0, this.yaw, 0);
		this.mesh.scale.setScalar(this.scale);
		this.mesh.position.set(x, y, z);
	}
	setState(s) {
		if (this.state === "dead") return;
		this.state = s;
		this.stateT = 0;
		if (s === "attack") this.attackResolved = false;
	}
	get height() {
		return 1.75 * this.scale;
	}
	get radius() {
		return (this.elite ? .45 : .28) * Math.min(1.2, this.scale);
	}
	/** Procedural animation. Runs at render rate with the frame delta. */
	animate(dt, time) {
		const b = this.bones;
		const s = this.seed;
		const moveSpeed = Math.hypot(this.vel.x, this.vel.z);
		const runner = this.type === "runner";
		const heavy = this.type === "armored" || this.elite;
		const stride = runner ? 2 : heavy ? 1.35 : 1.1;
		this.phase += moveSpeed / stride * Math.PI * dt + dt * .3;
		const ph = this.phase;
		const amp = Math.min(1, moveSpeed / (runner ? 4 : 1.6));
		this.flinchV += (-120 * this.flinch - 14 * this.flinchV) * dt;
		this.flinch += this.flinchV * dt;
		for (const bone of b) bone.rotation.set(0, 0, 0);
		b[BONE.hips].position.y = .95;
		if (this.state === "dead") {
			this.animateDeath(dt);
			return;
		}
		const limp = this.gait === 1 ? .45 : 1;
		const legA = (runner ? .85 : heavy ? .5 : .42) * amp;
		b[BONE.thighL].rotation.x = -Math.sin(ph) * legA * limp;
		b[BONE.thighR].rotation.x = Math.sin(ph) * legA;
		b[BONE.shinL].rotation.x = Math.max(0, Math.sin(ph + 1.3)) * legA * 1.5 * limp + .05;
		b[BONE.shinR].rotation.x = Math.max(0, Math.sin(ph + 1.3 + Math.PI)) * legA * 1.5 + .05;
		b[BONE.hips].position.y = .95 - Math.abs(Math.sin(ph)) * .035 * amp - (runner ? .04 * amp : 0);
		b[BONE.hips].rotation.y = Math.sin(ph) * .12 * amp;
		b[BONE.hips].rotation.z = this.gait === 1 ? Math.sin(ph) * .12 * amp + .05 : Math.sin(ph) * .04 * amp;
		const lean = runner ? .42 : heavy ? .12 : .22 + frac(s * 3.3) * .12;
		b[BONE.spine].rotation.x = lean * (.5 + amp * .5) + this.flinch * -.6;
		b[BONE.spine].rotation.y = this.flinch * .4 * this.staggerDir;
		b[BONE.chest].rotation.y = -Math.sin(ph) * (runner ? .2 : .1) * amp;
		b[BONE.chest].rotation.z = Math.sin(time * .7 + s) * .04;
		b[BONE.head].rotation.x = -lean * .6 + Math.sin(time * 1.3 + s * 4) * .08 + frac(s * 7.7) * .2 - .1;
		b[BONE.head].rotation.z = (frac(s * 5.5) - .5) * .5 + Math.sin(time * .9 + s) * .06;
		b[BONE.jaw].rotation.x = .1 + Math.max(0, Math.sin(time * 2.1 + s * 3)) * .15;
		if (runner) {
			b[BONE.armL].rotation.x = Math.sin(ph) * 1 * amp - .4;
			b[BONE.armR].rotation.x = -Math.sin(ph) * 1 * amp - .4;
			b[BONE.foreL].rotation.x = -1.3;
			b[BONE.foreR].rotation.x = -1.3;
			b[BONE.armL].rotation.z = .25;
			b[BONE.armR].rotation.z = -.25;
		} else if (heavy) {
			b[BONE.armL].rotation.x = -.35 + Math.sin(ph) * .35 * amp;
			b[BONE.armR].rotation.x = -.35 - Math.sin(ph) * .35 * amp;
			b[BONE.foreL].rotation.x = -.6;
			b[BONE.foreR].rotation.x = -.6;
			b[BONE.armL].rotation.z = .3;
			b[BONE.armR].rotation.z = -.3;
		} else {
			const reach = -1.25 - frac(s * 2.1) * .25;
			const wob = Math.sin(time * 1.7 + s) * .1;
			b[BONE.armL].rotation.x = reach + wob + Math.sin(ph) * .1;
			b[BONE.armR].rotation.x = this.gait === 2 ? .1 + Math.sin(ph) * .15 : reach - wob - Math.sin(ph) * .1;
			b[BONE.foreL].rotation.x = -.25;
			b[BONE.foreR].rotation.x = this.gait === 2 ? 0 : -.3;
			b[BONE.armL].rotation.z = .12;
			b[BONE.armR].rotation.z = -.12;
		}
		if (this.state === "idle") {
			const sway = Math.sin(time * .8 + s * 2);
			b[BONE.spine].rotation.x = .3;
			b[BONE.spine].rotation.z = sway * .08;
			b[BONE.head].rotation.x = .35;
			if (!runner && !heavy && amp < .3) {
				b[BONE.armL].rotation.x = -.3 + sway * .1;
				b[BONE.armR].rotation.x = -.2 - sway * .1;
			}
		} else if (this.state === "alert") {
			const w = Math.min(1, this.stateT / .25);
			b[BONE.spine].rotation.x = -.2 * w;
			b[BONE.head].rotation.x = -.4 * w;
			b[BONE.jaw].rotation.x = .55 * w;
			b[BONE.armL].rotation.x = -.6;
			b[BONE.armL].rotation.z = .8 * w;
			b[BONE.armR].rotation.x = -.6;
			b[BONE.armR].rotation.z = -.8 * w;
		} else if (this.state === "attack") {
			const wind = this.def.windup;
			const t = this.stateT;
			const up = Math.min(1, t / wind);
			const strike = t > wind ? Math.min(1, (t - wind) / .14) : 0;
			const armUp = -2.7 * easeOut(up) + 2.2 * easeOut(strike);
			b[BONE.armL].rotation.x = armUp;
			b[BONE.armR].rotation.x = this.gait === 2 && !this.elite ? 0 : armUp + (this.elite ? 0 : .25);
			b[BONE.foreL].rotation.x = -.4 * (1 - strike);
			b[BONE.foreR].rotation.x = -.4 * (1 - strike);
			b[BONE.armL].rotation.z = .25;
			b[BONE.armR].rotation.z = -.25;
			b[BONE.spine].rotation.x = -.25 * up + .75 * strike;
			b[BONE.head].rotation.x = -.3 * up + .2 * strike;
			b[BONE.jaw].rotation.x = .6;
		} else if (this.state === "stagger") {
			b[BONE.spine].rotation.x = -.5 * Math.max(0, 1 - this.stateT / .45);
			b[BONE.armL].rotation.x = -.4;
			b[BONE.armR].rotation.x = .1;
		}
		this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
		this.mesh.rotation.set(0, this.yaw, 0);
	}
	animateDeath(dt) {
		this.deathT += dt;
		const b = this.bones;
		const t = Math.min(1, this.deathT / .75);
		const e = t * t;
		b[BONE.shinL].rotation.x = .8 * (1 - e) + .1;
		b[BONE.shinR].rotation.x = .4 * (1 - e) + .15;
		b[BONE.thighL].rotation.x = -.4 * Math.sin(t * Math.PI);
		b[BONE.armL].rotation.x = -1.2 * (1 - t) - 2.6 * e * (this.fallDir < 0 ? 1 : .3);
		b[BONE.armR].rotation.x = -.6 * (1 - t) - 2.4 * e * (this.fallDir < 0 ? .6 : .2);
		b[BONE.armL].rotation.z = .8 * e;
		b[BONE.armR].rotation.z = -.9 * e;
		b[BONE.head].rotation.x = .5 * this.fallDir * e;
		b[BONE.head].rotation.z = .6 * e * (frac(this.seed) > .5 ? 1 : -1);
		b[BONE.jaw].rotation.x = .5;
		b[BONE.spine].rotation.x = .3 * this.fallDir * e;
		const ang = Math.PI / 2 * this.fallDir * e;
		const sink = this.deathT > 7 ? (this.deathT - 7) * .35 : 0;
		this.mesh.position.set(this.pos.x, this.pos.y + Math.abs(Math.sin(ang)) * .14 * this.scale - sink, this.pos.z);
		this.mesh.rotation.set(0, this.yaw, 0);
		this.mesh.rotateX(ang);
	}
	updateHeadPos() {
		this.bones[BONE.head].getWorldPosition(this.headPos);
		this.headPos.y += .07 * this.scale;
	}
};
function frac(x) {
	return x - Math.floor(x) ? Math.abs(Math.sin(x * 43758.5453)) % 1 : .5;
}
function easeOut(t) {
	return 1 - (1 - t) * (1 - t);
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/EnemyManager.ts
var EnemyManager = class {
	level;
	fx;
	audio;
	events;
	group = new Group();
	models;
	zombies = [];
	pool = /* @__PURE__ */ new Map();
	flowT = 0;
	lastFlowCell = -1;
	hash = /* @__PURE__ */ new Map();
	seedCounter = 1;
	time = 0;
	dir = {
		x: 0,
		z: 0
	};
	elite = null;
	eliteAggro = false;
	alertLevel = 0;
	constructor(tex, level, fx, audio, events) {
		this.level = level;
		this.fx = fx;
		this.audio = audio;
		this.events = events;
		this.models = new ZombieModels(tex);
	}
	get aliveCount() {
		let n = 0;
		for (const z of this.zombies) if (z.alive && !z.elite) n++;
		return n;
	}
	countInRegion(r) {
		let n = 0;
		for (const z of this.zombies) if (z.alive && !z.elite && z.region === r) n++;
		return n;
	}
	reset() {
		for (const z of this.zombies) this.release(z);
		this.zombies.length = 0;
		this.elite = null;
		this.eliteAggro = false;
		this.lastFlowCell = -1;
		this.flowT = 0;
	}
	acquire(type) {
		const variants = this.models.variants[type];
		const v = variants[Math.floor(Math.random() * variants.length)];
		let z = this.pool.get(v.key)?.pop();
		if (!z) {
			z = new Zombie();
			const inst = this.models.instantiate(v);
			z.variant = v;
			z.mesh = inst.mesh;
			z.bones = inst.bones;
			z.helmet = inst.helmet;
		}
		this.group.add(z.mesh);
		return z;
	}
	release(z) {
		z.active = false;
		z.alive = false;
		z.mesh.visible = false;
		this.group.remove(z.mesh);
		let list = this.pool.get(z.variant.key);
		if (!list) this.pool.set(z.variant.key, list = []);
		list.push(z);
	}
	spawn(type, region, x, z, state = "chase") {
		const zb = this.acquire(type);
		const y = this.level.world.groundHeight(x, z, .3, 3);
		zb.spawn(type, region, x, z, y, this.seedCounter++ * .6180339 + Math.random());
		if (state === "chase") zb.setState("chase");
		this.zombies.push(zb);
		if (type === "elite") this.elite = zb;
		return zb;
	}
	/** Alerts zombies within `radius` of a noise (gunfire, explosions). */
	noise(x, z, radius) {
		const r2 = radius * radius;
		for (const zb of this.zombies) {
			if (!zb.alive || zb.state !== "idle") continue;
			const dx = zb.pos.x - x, dz = zb.pos.z - z;
			if (dx * dx + dz * dz < r2) zb.setState(zb.type === "runner" || zb.elite ? "alert" : "chase");
		}
	}
	update(dt, p) {
		this.time += dt;
		const nav = this.level.nav;
		const world = this.level.world;
		this.flowT -= dt;
		const cell = nav.cellOf(p.x, p.z);
		if (this.flowT <= 0 || cell !== this.lastFlowCell && this.flowT < ENEMIES.flowFieldInterval * .5) {
			nav.computeFlow(p.x, p.z);
			this.lastFlowCell = cell;
			this.flowT = ENEMIES.flowFieldInterval;
		}
		this.hash.clear();
		for (const z of this.zombies) {
			if (!z.alive) continue;
			const k = hashKey(z.pos.x, z.pos.z);
			let arr = this.hash.get(k);
			if (!arr) this.hash.set(k, arr = []);
			arr.push(z);
		}
		let alertCount = 0;
		let corpses = 0;
		for (let i = this.zombies.length - 1; i >= 0; i--) {
			const z = this.zombies[i];
			if (!z.alive) {
				corpses++;
				if (z.deathT > ENEMIES.corpseLifetime + 1.8 || corpses > ENEMIES.maxCorpses && z.deathT > 1) {
					this.release(z);
					this.zombies.splice(i, 1);
				}
				continue;
			}
			this.think(z, dt, p);
			if (z.state === "chase" || z.state === "attack") alertCount++;
			this.moveZombie(z, dt, world);
		}
		this.alertLevel = alertCount;
	}
	think(z, dt, p) {
		z.stateT += dt;
		z.attackCD = Math.max(0, z.attackCD - dt);
		const dx = p.x - z.pos.x, dz = p.z - z.pos.z;
		const dist = Math.hypot(dx, dz);
		const world = this.level.world;
		const nav = this.level.nav;
		let desiredSpeed = 0;
		let dirX = 0, dirZ = 0;
		z.losT -= dt;
		if (z.losT <= 0) {
			z.losT = ENEMIES.losCheckInterval + Math.random() * .1;
			const eyeY = z.pos.y + 1.55 * z.scale;
			z.hasLOS = dist < 60 && !world.segmentBlocked(z.pos.x, eyeY, z.pos.z, p.x, p.eyeY, p.z);
		}
		z.voiceT -= dt;
		if (z.voiceT <= 0) {
			z.voiceT = 3 + Math.random() * 6;
			if (dist < 35) this.audio.zombieVoice(z.pos, z.elite ? "elite" : "groan", z.type === "runner" ? 1.3 : z.type === "armored" ? .8 : 1);
		}
		switch (z.state) {
			case "idle": {
				z.wanderT -= dt;
				if (z.wanderT <= 0) {
					z.wanderT = 3 + Math.random() * 5;
					const a = Math.random() * Math.PI * 2;
					z.wanderX = z.pos.x + Math.cos(a) * 4;
					z.wanderZ = z.pos.z + Math.sin(a) * 4;
					if (!nav.isWalkable(z.wanderX, z.wanderZ) || Math.random() < .4) {
						z.wanderX = z.pos.x;
						z.wanderZ = z.pos.z;
					}
				}
				const wx = z.wanderX - z.pos.x, wz = z.wanderZ - z.pos.z;
				const wl = Math.hypot(wx, wz);
				if (wl > .5) {
					dirX = wx / wl;
					dirZ = wz / wl;
					desiredSpeed = .5;
				}
				const sight = z.elite ? 30 : ENEMIES.sightRange;
				if (p.alive && (dist < 6 || dist < sight && z.hasLOS)) {
					z.setState(z.type === "runner" || z.elite ? "alert" : "chase");
					if (z.elite) {
						this.eliteAggro = true;
						this.audio.zombieVoice(z.pos, "elite");
					}
				}
				break;
			}
			case "alert":
				dirX = dx / (dist || 1);
				dirZ = dz / (dist || 1);
				if (z.stateT === dt || z.stateT < dt * 1.5) this.audio.zombieVoice(z.pos, z.elite ? "elite" : "scream", z.type === "runner" ? 1.2 : 1);
				if (z.stateT > (z.elite ? 1.1 : .55)) z.setState("chase");
				break;
			case "chase": {
				if (!p.alive) {
					z.setState("idle");
					break;
				}
				const range = z.def.attackRange;
				const dy = Math.abs(p.y - z.pos.y);
				if (dist < range && dy < 1.9 && z.attackCD <= 0 && z.hasLOS) {
					z.setState("attack");
					this.audio.zombieVoice(z.pos, z.elite ? "elite" : "attack", z.type === "runner" ? 1.2 : 1);
					break;
				}
				if (dist < 28 && z.hasLOS && (dist < 3 || nav.walkLine(z.pos.x, z.pos.z, p.x, p.z))) {
					dirX = dx / (dist || 1);
					dirZ = dz / (dist || 1);
				} else if (nav.flowDir(z.pos.x, z.pos.z, this.dir)) {
					dirX = this.dir.x;
					dirZ = this.dir.z;
				} else {
					dirX = dx / (dist || 1);
					dirZ = dz / (dist || 1);
				}
				z.stuckT += dt;
				if (z.stuckT > 1.2) {
					if (Math.hypot(z.pos.x - z.lastX, z.pos.z - z.lastZ) < .35 && dist > range + .5) {
						z.sideStepT = .6;
						z.sideSign = Math.random() < .5 ? -1 : 1;
					}
					z.lastX = z.pos.x;
					z.lastZ = z.pos.z;
					z.stuckT = 0;
				}
				if (z.sideStepT > 0) {
					z.sideStepT -= dt;
					const sx = -dirZ * z.sideSign, sz = dirX * z.sideSign;
					dirX = dirX * .3 + sx;
					dirZ = dirZ * .3 + sz;
					const l = Math.hypot(dirX, dirZ) || 1;
					dirX /= l;
					dirZ /= l;
				}
				desiredSpeed = z.speed * (dist < range + .3 ? .2 : 1);
				if (z.elite && z.hasLOS && dist > 6 && dist < 16) desiredSpeed = 5.2;
				break;
			}
			case "attack": {
				const wind = z.def.windup;
				if (z.stateT < wind) {
					dirX = dx / (dist || 1);
					dirZ = dz / (dist || 1);
					desiredSpeed = z.type === "runner" ? 1.5 : .4;
				}
				if (!z.attackResolved && z.stateT >= wind) {
					z.attackResolved = true;
					this.resolveAttack(z, p);
				}
				if (z.stateT >= wind + .4) {
					z.attackCD = z.def.attackCooldown * (.85 + Math.random() * .3);
					z.setState("chase");
				}
				break;
			}
			case "stagger":
				desiredSpeed = 0;
				if (z.stateT > .45) z.setState("chase");
		}
		if (dirX !== 0 || dirZ !== 0) {
			let d = Math.atan2(dirX, dirZ) - z.yaw;
			d = Math.atan2(Math.sin(d), Math.cos(d));
			z.yaw += d * Math.min(1, dt * (z.state === "attack" ? 5 : 8));
		}
		const tvx = dirX * desiredSpeed, tvz = dirZ * desiredSpeed;
		const acc = Math.min(1, dt * (z.type === "runner" ? 8 : 5));
		z.vel.x += (tvx - z.vel.x) * acc;
		z.vel.z += (tvz - z.vel.z) * acc;
	}
	resolveAttack(z, p) {
		if (!p.alive) return;
		const world = this.level.world;
		const dx = p.x - z.pos.x, dz = p.z - z.pos.z;
		const dist = Math.hypot(dx, dz);
		const reach = z.def.attackRange + (z.elite ? 1 : .45);
		const dy = Math.abs(p.y - z.pos.y);
		this.audio.zombieSwipe(z.pos);
		if (z.elite) {
			this.audio.eliteSlam(z.pos);
			this.fx.explosion(z.pos.x + Math.sin(z.yaw) * 1.2, 0, z.pos.z + Math.cos(z.yaw) * 1.2, true);
		}
		if (dist > reach || dy > 1.9) return;
		if (!z.elite) {
			const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
			if ((dx * fx + dz * fz) / (dist || 1) < .35) return;
		}
		const zy = z.pos.y + 1.2 * z.scale;
		if (world.segmentBlocked(z.pos.x, zy, z.pos.z, p.x, p.y + 1.2, p.z)) return;
		this.events.onPlayerHit(z.def.damage * z.damageMult, z.pos.x, z.pos.z, z.elite || z.type === "armored");
	}
	moveZombie(z, dt, world) {
		let sx = 0, sz = 0;
		const cx = Math.floor(z.pos.x / 2), cz = Math.floor(z.pos.z / 2);
		for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
			const arr = this.hash.get(cx + ox & 65535 | (cz + oz & 65535) << 16);
			if (!arr) continue;
			for (const o of arr) {
				if (o === z) continue;
				const dx = z.pos.x - o.pos.x, dz = z.pos.z - o.pos.z;
				const min = z.radius + o.radius + .15;
				const d2 = dx * dx + dz * dz;
				if (d2 < min * min && d2 > 1e-6) {
					const d = Math.sqrt(d2);
					const push = (min - d) / min;
					sx += dx / d * push;
					sz += dz / d * push;
				}
			}
		}
		const sep = 3.2;
		const vx = z.vel.x + sx * sep, vz = z.vel.z + sz * sep;
		z.vy -= 20 * dt;
		const res = world.move(z.pos, z.radius, z.height * .95, vx * dt, z.vy * dt, vz * dt, .5, z.grounded);
		if (res.grounded) z.vy = 0;
		z.grounded = res.grounded;
		if (res.blockedX) z.vel.x *= .5;
		if (res.blockedZ) z.vel.z *= .5;
	}
	/** Render-rate animation for all visible zombies (skinning happens on the GPU). */
	animate(dt, camX, camZ) {
		for (const z of this.zombies) {
			if (Math.hypot(z.pos.x - camX, z.pos.z - camZ) > 70 && z.alive) {
				z.mesh.position.set(z.pos.x, z.pos.y, z.pos.z);
				z.mesh.rotation.set(0, z.yaw, 0);
				continue;
			}
			z.animate(dt, this.time);
		}
		this.group.updateMatrixWorld(true);
		for (const z of this.zombies) if (z.alive) z.updateHeadPos();
	}
	/** Nearest zombie hit along a ray, up to maxDist. Head sphere is tested before the body box. */
	raycast(ox, oy, oz, dx, dy, dz, maxDist) {
		let best = null;
		let bestD = maxDist;
		for (const z of this.zombies) {
			if (!z.alive) continue;
			const cx = z.pos.x - ox, cz = z.pos.z - oz;
			const along = cx * dx + cz * dz;
			if (along < -1 || along > bestD + 1.5) continue;
			const hr = .14 * z.scale;
			const hp = z.headPos;
			const t = raySphere(ox, oy, oz, dx, dy, dz, hp.x, hp.y, hp.z, hr);
			if (t !== null && t < bestD) {
				bestD = t;
				best = {
					z,
					dist: t,
					head: true,
					x: ox + dx * t,
					y: oy + dy * t,
					z_: oz + dz * t
				};
			}
			const r = z.elite ? .42 : .27 * z.scale;
			const top = z.pos.y + (hp.y - z.pos.y) - hr * .9;
			const tb = rayAABB(ox, oy, oz, dx, dy, dz, z.pos.x - r, z.pos.y, z.pos.z - r, z.pos.x + r, top, z.pos.z + r);
			if (tb !== null && tb < bestD - 1e-4) {
				bestD = tb;
				best = {
					z,
					dist: tb,
					head: false,
					x: ox + dx * tb,
					y: oy + dy * tb,
					z_: oz + dz * tb
				};
			}
		}
		return best;
	}
	/** Applies damage. Returns what happened (for hitmarkers / stats). */
	damage(z, amount, head, hx, hy, hz, dirX, dirZ) {
		const out = {
			killed: false,
			head,
			armor: false,
			dealt: 0
		};
		if (!z.alive) return out;
		let dmg = amount;
		if (head) {
			if (z.helmetHp > 0) {
				z.helmetHp -= amount;
				dmg = amount * .3;
				out.armor = true;
				if (z.helmetHp <= 0 && z.helmet) {
					z.helmet.visible = false;
					this.fx.sparkBurst(hx, hy, hz, 16, [
						1,
						.8,
						.4
					]);
					this.audio.impact("metal", {
						x: hx,
						z: hz
					});
				} else this.fx.sparkBurst(hx, hy, hz, 5, [
					1,
					.85,
					.5
				]);
			} else dmg = amount * this.headMultFor();
		} else {
			dmg = amount * z.def.bodyArmorMult;
			if (z.def.bodyArmorMult < 1 && Math.random() < .4) this.fx.sparkBurst(hx, hy, hz, 3, [
				1,
				.8,
				.5
			]);
		}
		z.hp -= dmg;
		out.dealt = dmg;
		this.fx.bloodHit(hx, hy, hz, dirX, dirZ, head && !out.armor);
		if (z.state === "idle") {
			z.setState(z.type === "runner" || z.elite ? "alert" : "chase");
			if (z.elite) this.eliteAggro = true;
		}
		z.flinchV += Math.min(6, dmg / 25) * (z.elite ? .3 : 1);
		z.staggerDir = Math.random() < .5 ? -1 : 1;
		if (z.hp <= 0) {
			this.kill(z, dirX, dirZ, head && !out.armor);
			out.killed = true;
		} else if (dmg >= z.def.staggerThreshold && z.state !== "attack") z.setState("stagger");
		else if (dmg >= z.def.staggerThreshold && z.state === "attack" && z.type !== "armored" && !z.elite) z.setState("stagger");
		return out;
	}
	/** Headshot multiplier is weapon-specific; the weapon system scales damage before calling. */
	headMultFor() {
		return 1;
	}
	kill(z, dirX, dirZ, head) {
		z.alive = false;
		z.state = "dead";
		z.deathT = 0;
		const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
		z.fallDir = dirX * fx + dirZ * fz > 0 ? 1 : -1;
		z.vel.x = z.vel.z = 0;
		this.audio.zombieVoice(z.pos, "death", z.elite ? .5 : 1);
		this.fx.deathPuff(z.pos.x, z.pos.y + .8, z.pos.z);
		this.fx.bloodPool(z.pos.x + dirX * .8, z.pos.z + dirZ * .8, z.elite ? 2 : 1);
		this.events.onKill(z, head);
	}
	/** Explosion damage with falloff; solid geometry between blast and target blocks it. */
	radiusDamage(x, y, zc, radius, maxDmg) {
		const world = this.level.world;
		let kills = 0, hits = 0;
		for (const z of this.zombies) {
			if (!z.alive) continue;
			const dx = z.pos.x - x, dz = z.pos.z - zc;
			const d = Math.hypot(dx, dz, z.pos.y + .9 - y);
			if (d > radius) continue;
			const blockedChest = world.segmentBlocked(x, y + .3, zc, z.pos.x, z.pos.y + 1, z.pos.z);
			const blockedHead = world.segmentBlocked(x, y + .3, zc, z.headPos.x, z.headPos.y, z.headPos.z);
			if (blockedChest && blockedHead) continue;
			const dmg = maxDmg * (1 - Math.pow(d / radius, 1.4)) * (z.elite ? .6 : 1);
			const len = Math.hypot(dx, dz) || 1;
			const r = this.damage(z, dmg, false, z.pos.x, z.pos.y + 1, z.pos.z, dx / len, dz / len);
			hits++;
			if (r.killed) kills++;
			else if (!z.elite && dmg > 40) z.setState("stagger");
		}
		return {
			kills,
			hits
		};
	}
	nearestAlive(x, z) {
		let best = 1e400;
		for (const zb of this.zombies) if (zb.alive) best = Math.min(best, Math.hypot(zb.pos.x - x, zb.pos.z - z));
		return best;
	}
};
function hashKey(x, z) {
	return Math.floor(x / 2) & 65535 | (Math.floor(z / 2) & 65535) << 16;
}
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
	const lx = cx - ox, ly = cy - oy, lz = cz - oz;
	const tca = lx * dx + ly * dy + lz * dz;
	if (tca < 0) return null;
	const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
	if (d2 > r * r) return null;
	return tca - Math.sqrt(r * r - d2);
}
function rayAABB(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
	let tmin = 0, tmax = 1e400;
	const ax = [
		[
			ox,
			dx,
			x0,
			x1
		],
		[
			oy,
			dy,
			y0,
			y1
		],
		[
			oz,
			dz,
			z0,
			z1
		]
	];
	for (const [o, d, a, b] of ax) {
		if (Math.abs(d) < 1e-9) {
			if (o < a || o > b) return null;
			continue;
		}
		let t1 = (a - o) / d, t2 = (b - o) / d;
		if (t1 > t2) {
			const t = t1;
			t1 = t2;
			t2 = t;
		}
		tmin = Math.max(tmin, t1);
		tmax = Math.min(tmax, t2);
		if (tmin > tmax) return null;
	}
	return tmin;
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/enemies/Spawner.ts
var Spawner = class {
	level;
	enemies;
	timer = 3;
	defenseTimer = 0;
	hordeTimer = 0;
	constructor(level, enemies) {
		this.level = level;
		this.enemies = enemies;
	}
	reset() {
		this.timer = 4;
		this.defenseTimer = 0;
		this.hordeTimer = 0;
	}
	/** Initial idle population scattered through each region, away from the insertion point. */
	populate() {
		const nav = this.level.nav;
		const spawn = this.level.poi.playerSpawn;
		const c = {
			x: 0,
			z: 0
		};
		for (const r of Object.keys(REGIONS)) {
			const def = REGIONS[r];
			let placed = 0, tries = 0;
			while (placed < def.initialPopulation && tries++ < 800) {
				const i = Math.floor(Math.random() * nav.walk.length);
				if (!nav.walk[i]) continue;
				nav.cellCenter(i, c);
				if (regionAt(c.z) !== r) continue;
				if (Math.hypot(c.x - spawn.x, c.z - spawn.z) < 38) continue;
				if (nav.height[i] > .2) continue;
				this.enemies.spawn(pickType(def.weights), r, c.x, c.z, "idle");
				placed++;
			}
		}
		const e = this.level.poi.eliteSpawn;
		this.enemies.spawn("elite", "high", e.x, e.z, "idle");
		for (let k = 0; k < 3; k++) this.enemies.spawn(k === 0 ? "armored" : "runner", "high", e.x + (k - 1) * 2.5, e.z + 3, "idle");
	}
	update(dt, ctx) {
		const region = regionAt(ctx.pz);
		const def = REGIONS[region];
		const alive = this.enemies.aliveCount;
		const cap = Math.min(ENEMIES.globalCap, Math.round(def.maxAlive * ctx.pressure) + (ctx.defenseActive ? 8 : 0));
		this.timer -= dt;
		if (this.timer <= 0) {
			this.timer = def.spawnInterval / ctx.pressure * (.7 + Math.random() * .6);
			if (alive < cap) {
				const group = region === "low" ? 1 : Math.random() < .35 ? 2 : 1;
				for (let g = 0; g < group && this.enemies.aliveCount < cap; g++) this.spawnNear(ctx, region, pickType(def.weights));
			}
		}
		if (ctx.defenseActive) {
			this.defenseTimer -= dt;
			if (this.defenseTimer <= 0) {
				this.defenseTimer = 2.4 / ctx.pressure;
				if (this.enemies.aliveCount < ENEMIES.globalCap) this.spawnNear(ctx, "medium", pickType(REGIONS.medium.weights), 18, 42);
			}
		}
		if (ctx.finalHorde) {
			this.hordeTimer -= dt;
			if (this.hordeTimer <= 0) {
				this.hordeTimer = 1.25;
				if (this.enemies.aliveCount < ENEMIES.hordeCap) this.spawnNear(ctx, "medium", pickType(REGIONS.medium.weights), 20, 45, true);
			}
		}
	}
	spawnNear(ctx, region, type, minD = ENEMIES.spawnMinDist, maxD = ENEMIES.spawnMaxDist, anyRegion = false) {
		const nav = this.level.nav;
		const world = this.level.world;
		const cands = [];
		const regions = anyRegion ? [
			"low",
			"medium",
			"high"
		] : neighbours(region);
		for (const r of regions) cands.push(...this.level.poi.spawns[r]);
		const good = [];
		const ok = [];
		for (const p of cands) {
			const straight = Math.hypot(p.x - ctx.px, p.z - ctx.pz);
			if (straight < minD) continue;
			const path = nav.pathDist(p.x, p.z);
			if (!isFinite(path) || path > maxD * 1.6) continue;
			if (straight > maxD) continue;
			const dx = (p.x - ctx.px) / straight, dz = (p.z - ctx.pz) / straight;
			const facing = dx * ctx.fx + dz * ctx.fz;
			if (world.segmentBlocked(ctx.px, ctx.eyeY, ctx.pz, p.x, 1.4, p.z) || facing < -.2) good.push(p);
			else if (straight > 38) ok.push(p);
		}
		const list = good.length ? good : ok;
		if (!list.length) return false;
		const p = list[Math.floor(Math.random() * list.length)];
		for (let k = 0; k < 6; k++) {
			const x = p.x + (Math.random() - .5) * 3, z = p.z + (Math.random() - .5) * 3;
			if (nav.isWalkable(x, z) && isFinite(nav.pathDist(x, z))) {
				this.enemies.spawn(type, region, x, z, "chase");
				return true;
			}
		}
		this.enemies.spawn(type, region, p.x, p.z, "chase");
		return true;
	}
};
function neighbours(r) {
	return r === "low" ? ["low"] : r === "medium" ? ["medium", "low"] : ["high", "medium"];
}
function pickType(w) {
	const t = w.shambler + w.runner + w.armored;
	let r = Math.random() * t;
	if ((r -= w.shambler) < 0) return "shambler";
	if ((r -= w.runner) < 0) return "runner";
	return "armored";
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/WeaponState.ts
function effectiveStats(id, tier) {
	const d = WEAPONS[id];
	const t = UPGRADE_TIERS[Math.max(0, Math.min(UPGRADE_TIERS.length - 1, tier))];
	return {
		damage: d.damage * t.damageMult,
		magSize: Math.round(d.magSize * t.magMult),
		reserveMax: Math.round(d.reserveMax * t.magMult),
		reloadTime: d.reloadTime * t.reloadMult,
		fireInterval: 60 / (d.rpm * t.rpmMult),
		spreadMult: t.spreadMult,
		shell: d.shellReload ? {
			start: d.shellReload.start * t.reloadMult,
			perShell: d.shellReload.perShell * t.reloadMult,
			end: d.shellReload.end * t.reloadMult
		} : void 0
	};
}
function createWeapon(id, tier = 0) {
	const s = effectiveStats(id, tier);
	return {
		id,
		tier,
		mag: s.magSize,
		reserve: Math.min(WEAPONS[id].startReserve, s.reserveMax),
		cooldown: 0,
		reloadPhase: "none",
		reloadT: 0,
		shellsInserted: 0
	};
}
function isReloading(w) {
	return w.reloadPhase !== "none";
}
/** Whether the trigger can fire a round right now (ignores switching / other player-level blocks). */
function canFire(w) {
	if (w.cooldown > 0 || w.mag <= 0) return false;
	if (w.reloadPhase === "mag") return false;
	return true;
}
/** Consumes one round. Returns false if the shot is not allowed. Interrupts shell reloads. */
function fire(w) {
	if (!canFire(w)) return false;
	if (w.reloadPhase !== "none") {
		w.reloadPhase = "none";
		w.reloadT = 0;
	}
	w.mag -= 1;
	w.cooldown = effectiveStats(w.id, w.tier).fireInterval;
	return true;
}
function needsReload(w) {
	return w.mag < effectiveStats(w.id, w.tier).magSize && w.reserve > 0;
}
function startReload(w) {
	if (w.reloadPhase !== "none" || !needsReload(w)) return false;
	const s = effectiveStats(w.id, w.tier);
	w.reloadT = 0;
	w.shellsInserted = 0;
	w.reloadPhase = s.shell ? "shellStart" : "mag";
	return true;
}
/** Cancels a reload. A magazine reload that has not completed transfers nothing; inserted shells are kept. */
function cancelReload(w) {
	w.reloadPhase = "none";
	w.reloadT = 0;
}
/** Advances timers. Returns the most significant reload event that happened this step. */
function updateWeapon(w, dt) {
	if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
	if (w.reloadPhase === "none") return "none";
	const s = effectiveStats(w.id, w.tier);
	w.reloadT += dt;
	let ev = "none";
	if (w.reloadPhase === "mag") {
		if (w.reloadT >= s.reloadTime) {
			const need = s.magSize - w.mag;
			const take = Math.min(need, w.reserve);
			w.mag += take;
			w.reserve -= take;
			w.reloadPhase = "none";
			w.reloadT = 0;
			ev = "magComplete";
		}
		return ev;
	}
	const sh = s.shell;
	for (let guard = 0; guard < 32; guard++) if (w.reloadPhase === "shellStart") {
		if (w.reloadT < sh.start) break;
		w.reloadT -= sh.start;
		w.reloadPhase = "shellLoop";
	} else if (w.reloadPhase === "shellLoop") {
		if (w.mag >= s.magSize || w.reserve <= 0) {
			w.reloadPhase = "shellEnd";
			continue;
		}
		if (w.reloadT < sh.perShell) break;
		w.reloadT -= sh.perShell;
		w.mag += 1;
		w.reserve -= 1;
		w.shellsInserted += 1;
		ev = "shellInserted";
	} else if (w.reloadPhase === "shellEnd") {
		if (w.reloadT < sh.end) break;
		w.reloadPhase = "none";
		w.reloadT = 0;
		ev = "shellDone";
		break;
	} else break;
	return ev;
}
/** Normalised progress 0..1 of the current magazine reload (for animation). */
function reloadProgress(w) {
	if (w.reloadPhase !== "mag") return 0;
	return Math.min(1, w.reloadT / effectiveStats(w.id, w.tier).reloadTime);
}
/** Adds reserve ammo up to the cap. Returns the amount actually added. */
function addReserve(w, amount) {
	const cap = effectiveStats(w.id, w.tier).reserveMax;
	const add = Math.max(0, Math.min(amount, cap - w.reserve));
	w.reserve += add;
	return add;
}
function applyUpgrade(w) {
	if (w.tier >= UPGRADE_TIERS.length - 1) return false;
	cancelReload(w);
	w.tier += 1;
	const s = effectiveStats(w.id, w.tier);
	w.mag = s.magSize;
	w.reserve = s.reserveMax;
	return true;
}
/** Linear damage falloff between near and far range. */
function damageAtRange(id, base, dist) {
	const d = WEAPONS[id];
	if (dist <= d.rangeNear) return base;
	if (dist >= d.rangeFar) return base * d.minDamageMult;
	return base * (1 - (dist - d.rangeNear) / (d.rangeFar - d.rangeNear) * (1 - d.minDamageMult));
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Economy.ts
function upgradeCost(w) {
	if (!w || w.tier >= UPGRADE_TIERS.length - 1) return null;
	return UPGRADE_TIERS[w.tier + 1].cost;
}
function hasWeapon(l, id) {
	return l.slots.some((s) => s?.id === id);
}
function purchaseCost(l, id) {
	switch (id) {
		case "ammo": return ECONOMY.ammoCost;
		case "plate": return ECONOMY.plateCost;
		case "grenade": return ECONOMY.grenadeCost;
		case "shotgun": return ECONOMY.shotgunCost;
		case "upgrade0": return upgradeCost(l.slots[0]);
		case "upgrade1": return upgradeCost(l.slots[1]);
	}
}
/** Checks whether a purchase is currently valid without applying it. */
function validatePurchase(l, v, id) {
	const cost = purchaseCost(l, id);
	if (cost === null) return {
		ok: false,
		reason: "MAX TIER",
		cost: 0
	};
	if (!v.alive) return {
		ok: false,
		reason: "UNAVAILABLE",
		cost
	};
	switch (id) {
		case "ammo":
			if (l.slots.every((s) => !s || s.reserve >= effectiveStats(s.id, s.tier).reserveMax)) return {
				ok: false,
				reason: "AMMO FULL",
				cost
			};
			break;
		case "plate":
			if (v.plates >= PLAYER.maxPlateInventory) return {
				ok: false,
				reason: "PLATES FULL",
				cost
			};
			break;
		case "grenade":
			if (l.grenades >= PLAYER.maxGrenades) return {
				ok: false,
				reason: "GRENADES FULL",
				cost
			};
			break;
		case "shotgun": if (hasWeapon(l, "shotgun")) return {
			ok: false,
			reason: "OWNED",
			cost
		};
	}
	if (l.cash < cost) return {
		ok: false,
		reason: "INSUFFICIENT SALVAGE",
		cost
	};
	return {
		ok: true,
		cost
	};
}
/** Applies a purchase atomically. Returns the validation result. */
function applyPurchase(l, v, id) {
	const r = validatePurchase(l, v, id);
	if (!r.ok) return r;
	l.cash -= r.cost;
	switch (id) {
		case "ammo":
			for (const s of l.slots) if (s) addReserve(s, 1e400);
			break;
		case "plate":
			v.plates += 1;
			break;
		case "grenade":
			l.grenades += 1;
			break;
		case "shotgun": {
			const gun = createWeapon("shotgun");
			if (!l.slots[1]) {
				l.slots[1] = gun;
				l.active = 1;
			} else l.slots[l.active] = gun;
			break;
		}
		case "upgrade0":
			applyUpgrade(l.slots[0]);
			break;
		case "upgrade1": applyUpgrade(l.slots[1]);
	}
	return r;
}
function addCash(l, amount) {
	l.cash = Math.max(0, l.cash + Math.round(amount));
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/render/textures.ts
function canvas(w, h = w) {
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	return [c, c.getContext("2d")];
}
/** Tileable value noise, octave-summed. */
var Noise = class {
	n;
	p;
	constructor(n, rng) {
		this.n = n;
		this.p = new Float32Array(n * n);
		for (let i = 0; i < this.p.length; i++) this.p[i] = rng.next();
	}
	v(x, y, per) {
		const n = this.n;
		x = (x % per + per) % per % n;
		y = (y % per + per) % per % n;
		return this.p[y * n + x];
	}
	sample(x, y, per = 4096) {
		const xi = Math.floor(x), yi = Math.floor(y);
		const xf = x - xi, yf = y - yi;
		const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
		const a = this.v(xi, yi, per), b = this.v(xi + 1, yi, per), c = this.v(xi, yi + 1, per), d = this.v(xi + 1, yi + 1, per);
		return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
	}
	/** fbm over a texture of `size` pixels, tileable at base frequency `freq`. */
	fbm(px, py, size, freq, oct = 4) {
		let amp = .5, sum = 0, norm = 0, f = freq;
		for (let o = 0; o < oct; o++) {
			sum += amp * this.sample(px / size * f, py / size * f, Math.max(1, Math.round(f)));
			norm += amp;
			amp *= .5;
			f *= 2;
		}
		return sum / norm;
	}
};
function heightToNormal(height, size, strength) {
	const [c, ctx] = canvas(size);
	const img = ctx.createImageData(size, size);
	const d = img.data;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const l = height[y * size + (x - 1 + size) % size];
		const r = height[y * size + (x + 1) % size];
		const u = height[(y - 1 + size) % size * size + x];
		const dn = height[(y + 1) % size * size + x];
		let nx = (l - r) * strength, ny = (u - dn) * strength;
		const nz = 1;
		const len = Math.hypot(nx, ny, nz);
		nx /= len;
		ny /= len;
		const i = (y * size + x) * 4;
		d[i] = (nx * .5 + .5) * 255;
		d[i + 1] = (ny * .5 + .5) * 255;
		d[i + 2] = (nz / len * .5 + .5) * 255;
		d[i + 3] = 255;
	}
	ctx.putImageData(img, 0, 0);
	return c;
}
function toTex(c, color = true) {
	const t = new CanvasTexture(c);
	t.wrapS = t.wrapT = RepeatWrapping;
	t.anisotropy = 8;
	if (color) t.colorSpace = SRGBColorSpace;
	t.needsUpdate = true;
	return t;
}
/** Generic surface from a per-pixel function returning [r,g,b,height]. */
function surface(size, fn, normalStrength, roughFn) {
	const [c, ctx] = canvas(size);
	const img = ctx.createImageData(size, size);
	const height = new Float32Array(size * size);
	const rough = roughFn ? new Uint8ClampedArray(size * size * 4) : null;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const [r, g, b, h] = fn(x, y);
		const i = (y * size + x) * 4;
		img.data[i] = r;
		img.data[i + 1] = g;
		img.data[i + 2] = b;
		img.data[i + 3] = 255;
		height[y * size + x] = h;
		if (rough) {
			const v = roughFn(x, y, h) * 255;
			rough[i] = v;
			rough[i + 1] = v;
			rough[i + 2] = v;
			rough[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	const set = { map: toTex(c) };
	if (normalStrength > 0) set.normal = toTex(heightToNormal(height, size, normalStrength), false);
	if (rough) {
		const [rc, rctx] = canvas(size);
		rctx.putImageData(new ImageData(rough, size, size), 0, 0);
		set.rough = toTex(rc, false);
	}
	return set;
}
var TextureLib = class {
	asphalt;
	concrete;
	sidewalk;
	brick;
	corrugated;
	metalPanel;
	dirt;
	wood;
	plaster;
	grime;
	fence;
	lightPool;
	glow;
	flash;
	smoke;
	spark;
	decal;
	blood;
	ring;
	window;
	build() {
		const rng = new Rng(1337);
		const N = new Noise(64, rng);
		const N2 = new Noise(64, new Rng(99));
		const S = 512;
		this.asphalt = surface(S, (x, y) => {
			const n = N.fbm(x, y, S, 8, 5);
			const fine = N2.fbm(x, y, S, 64, 2);
			const speck = rng.next() < .04 ? 18 : 0;
			const crack = Math.abs(N.fbm(x + 300, y, S, 4, 3) - .5) < .006 ? -30 : 0;
			const v = 38 + n * 26 + fine * 16 + speck + crack;
			return [
				v * .95,
				v * .97,
				v * 1.02,
				n * .6 + fine * .4 + (crack ? -.4 : 0)
			];
		}, 3.5, (x, y) => {
			const w = N2.fbm(x, y, S, 4, 3);
			return w > .55 ? .22 : .78 - w * .4;
		});
		this.concrete = surface(S, (x, y) => {
			const n = N.fbm(x, y, S, 6, 5);
			const stain = Math.max(0, N2.fbm(x, y + 100, S, 3, 4) - .55) * 160;
			const seam = x % 256 < 2 || y % 256 < 2 ? -25 : 0;
			const v = 104 + n * 40 - stain + seam;
			return [
				v,
				v * .99,
				v * .96,
				n + (seam ? -.3 : 0)
			];
		}, 2.2);
		this.sidewalk = surface(S, (x, y) => {
			const n = N.fbm(x, y, S, 10, 4);
			const seam = x % 128 < 2 || y % 128 < 2 ? -30 : 0;
			const v = 96 + n * 34 + seam;
			return [
				v,
				v * .98,
				v * .95,
				n * .5 + (seam ? -.5 : 0)
			];
		}, 3, (x, y) => N2.fbm(x, y, S, 5, 2) > .6 ? .35 : .85);
		this.brick = surface(S, (x, y) => {
			const bh = 32, bw = 64;
			const row = Math.floor(y / bh);
			const off = row % 2 ? bw / 2 : 0;
			const bx = (x + off) % bw, by = y % bh;
			const mortar = bx < 4 || by < 4;
			const tone = ((Math.floor((x + off) / bw) * 7 + row * 13) * 9301 + 49297) % 233280 / 233280;
			const n = N.fbm(x, y, S, 16, 3);
			const soot = Math.max(0, N2.fbm(x, y, S, 2, 4) - .5) * 120;
			if (mortar) {
				const v = 92 + n * 20 - soot * .5;
				return [
					v,
					v * .97,
					v * .92,
					0
				];
			}
			return [
				110 + tone * 40 + n * 25 - soot,
				64 + tone * 18 + n * 14 - soot * .8,
				52 + n * 12 - soot * .7,
				.6 + n * .4
			];
		}, 4);
		this.corrugated = surface(S, (x, y) => {
			const wave = Math.sin(x / S * Math.PI * 2 * 24) * .5 + .5;
			const n = N.fbm(x, y, S, 8, 4);
			const rust = Math.max(0, N2.fbm(x, y * .3, S, 6, 4) - .5) * 2.2;
			const streak = Math.max(0, N.fbm(x, 0, S, 32, 2) - .55) * (y / S) * 2;
			const v = 120 + wave * 50 + n * 30;
			const rr = rust + streak;
			return [
				v * (1 - rr * .2) + rr * 60,
				v * (1 - rr * .45) + rr * 20,
				v * (1 - rr * .65),
				wave
			];
		}, 2.5, (x) => .45 + (Math.sin(x / S * Math.PI * 48) * .5 + .5) * .25);
		this.metalPanel = surface(S, (x, y) => {
			const px = x % 256, py = y % 256;
			const edge = px < 3 || py < 3;
			const rivet = (px - 14) ** 2 + (py - 14) ** 2 < 18 || (px - 242) ** 2 + (py - 14) ** 2 < 18 || (px - 14) ** 2 + (py - 242) ** 2 < 18 || (px - 242) ** 2 + (py - 242) ** 2 < 18;
			const n = N.fbm(x, y, S, 12, 4);
			const scratch = N2.sample(x * .5, y * .02) > .8 ? 25 : 0;
			const v = 88 + n * 30 + scratch + (edge ? -30 : 0) + (rivet ? 30 : 0);
			return [
				v,
				v * 1.01,
				v * 1.04,
				(edge ? -.5 : 0) + (rivet ? 1 : 0) + n * .3
			];
		}, 3, (x, y) => .4 + N.fbm(x, y, S, 8, 2) * .4);
		this.dirt = surface(S, (x, y) => {
			const n = N.fbm(x, y, S, 6, 5);
			const pebble = N2.fbm(x, y, S, 48, 2);
			const v = 58 + n * 40 + (pebble > .62 ? 30 : 0);
			return [
				v * 1.02,
				v * .95,
				v * .82,
				n * .6 + (pebble > .62 ? .5 : 0)
			];
		}, 3, (x, y) => N.fbm(x, y, S, 3, 3) > .58 ? .3 : .92);
		this.wood = surface(S, (x, y) => {
			const plank = Math.floor(y / 64);
			const grain = Math.sin(x / S * 40 + N.fbm(x, y, S, 8, 3) * 12 + plank * 3) * .5 + .5;
			const gap = y % 64 < 3;
			const v = gap ? 30 : 88 + grain * 30 + plank * 37 % 20;
			return [
				v * 1.05,
				v * .82,
				v * .6,
				gap ? 0 : .5 + grain * .3
			];
		}, 3);
		this.plaster = surface(S, (x, y) => {
			const n = N.fbm(x, y, S, 8, 5);
			const drip = Math.max(0, N2.fbm(x, y * .15, S, 10, 3) - .52) * 150 * (y / S);
			const v = 128 + n * 30 - drip;
			return [
				v * .98,
				v,
				v * .97,
				n
			];
		}, 1.5);
		this.window = surface(256, (x, y) => {
			const fx = x % 128, fy = y % 128;
			if (fx < 10 || fx > 118 || fy < 10 || fy > 118 || fx > 60 && fx < 68) {
				const v = 70 + N.sample(x * .1, y * .1) * 20;
				return [
					v,
					v,
					v * 1.05,
					1
				];
			}
			const v = 18 + (fx + fy) / 256 * 30;
			return [
				v * .9,
				v,
				v * 1.2,
				0
			];
		}, 2);
		{
			const [c, ctx] = canvas(256);
			const img = ctx.createImageData(256, 256);
			for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
				const n = N.fbm(x, y, 256, 8, 4);
				const blot = N2.fbm(x, y, 256, 4, 3) > .6 ? .55 : 1;
				const v = (.62 + n * .45) * blot * 255;
				const i = (y * 256 + x) * 4;
				img.data[i] = v;
				img.data[i + 1] = v * .97;
				img.data[i + 2] = v * .94;
				img.data[i + 3] = 255;
			}
			ctx.putImageData(img, 0, 0);
			this.grime = toTex(c);
		}
		{
			const [c, ctx] = canvas(128);
			ctx.clearRect(0, 0, 128, 128);
			ctx.strokeStyle = "rgba(170,175,180,1)";
			ctx.lineWidth = 3;
			for (let i = -128; i < 256; i += 32) {
				ctx.beginPath();
				ctx.moveTo(i, 0);
				ctx.lineTo(i + 128, 128);
				ctx.stroke();
				ctx.beginPath();
				ctx.moveTo(i + 128, 0);
				ctx.lineTo(i, 128);
				ctx.stroke();
			}
			this.fence = toTex(c);
		}
		this.lightPool = radial(256, [
			[0, "rgba(255,255,255,1)"],
			[.35, "rgba(255,255,255,0.45)"],
			[1, "rgba(255,255,255,0)"]
		]);
		this.glow = radial(128, [
			[0, "rgba(255,255,255,1)"],
			[.2, "rgba(255,255,255,0.6)"],
			[.5, "rgba(255,255,255,0.12)"],
			[1, "rgba(255,255,255,0)"]
		]);
		this.smoke = (() => {
			const [c, ctx] = canvas(128);
			const img = ctx.createImageData(128, 128);
			for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
				const d = Math.hypot(x - 64, y - 64) / 64;
				const n = N.fbm(x, y, 128, 4, 4);
				const a = Math.max(0, 1 - d) ** 1.5 * (.4 + n * .8);
				const i = (y * 128 + x) * 4;
				img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
				img.data[i + 3] = Math.min(255, a * 255);
			}
			ctx.putImageData(img, 0, 0);
			return toTex(c);
		})();
		this.flash = (() => {
			const [c, ctx] = canvas(128);
			const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
			g.addColorStop(0, "rgba(255,250,230,1)");
			g.addColorStop(.25, "rgba(255,200,110,0.9)");
			g.addColorStop(1, "rgba(255,120,30,0)");
			ctx.fillStyle = g;
			ctx.translate(64, 64);
			for (let i = 0; i < 7; i++) {
				ctx.rotate(Math.PI * 2 / 7 + rng.range(-.2, .2));
				ctx.beginPath();
				ctx.moveTo(0, -6);
				ctx.lineTo(64 * rng.range(.6, 1), 0);
				ctx.lineTo(0, 6);
				ctx.fill();
			}
			ctx.beginPath();
			ctx.arc(0, 0, 26, 0, Math.PI * 2);
			ctx.fill();
			return toTex(c);
		})();
		this.spark = radial(32, [
			[0, "rgba(255,255,255,1)"],
			[.4, "rgba(255,220,150,0.8)"],
			[1, "rgba(255,150,50,0)"]
		]);
		this.decal = (() => {
			const [c, ctx] = canvas(64);
			const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
			g.addColorStop(0, "rgba(0,0,0,1)");
			g.addColorStop(.18, "rgba(10,10,10,0.95)");
			g.addColorStop(.3, "rgba(40,38,35,0.6)");
			g.addColorStop(1, "rgba(40,38,35,0)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, 64, 64);
			return toTex(c);
		})();
		this.blood = (() => {
			const [c, ctx] = canvas(128);
			for (let i = 0; i < 26; i++) {
				const r = rng.range(3, 18) * (i === 0 ? 2.5 : 1);
				const a = rng.range(0, Math.PI * 2), d = i === 0 ? 0 : rng.range(10, 50);
				ctx.fillStyle = `rgba(${70 + rng.int(0, 30)},${6 + rng.int(0, 8)},6,${rng.range(.6, .95)})`;
				ctx.beginPath();
				ctx.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, Math.PI * 2);
				ctx.fill();
			}
			return toTex(c);
		})();
		this.ring = (() => {
			const [c, ctx] = canvas(256);
			ctx.strokeStyle = "rgba(255,255,255,1)";
			ctx.lineWidth = 6;
			ctx.beginPath();
			ctx.arc(128, 128, 120, 0, Math.PI * 2);
			ctx.stroke();
			ctx.lineWidth = 2;
			ctx.setLineDash([10, 12]);
			ctx.beginPath();
			ctx.arc(128, 128, 108, 0, Math.PI * 2);
			ctx.stroke();
			return toTex(c);
		})();
	}
};
function radial(size, stops) {
	const [c, ctx] = canvas(size);
	const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
	for (const [o, col] of stops) g.addColorStop(o, col);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, size, size);
	return toTex(c);
}
/** Text / symbol sign textures. */
function signTexture(lines, opts) {
	const w = opts.w ?? 512, h = opts.h ?? 256;
	const [c, ctx] = canvas(w, h);
	ctx.fillStyle = opts.bg;
	ctx.fillRect(0, 0, w, h);
	if (opts.hazard) {
		ctx.save();
		ctx.fillStyle = "#111";
		for (let i = -h; i < w + h; i += 40) {
			ctx.beginPath();
			ctx.moveTo(i, 0);
			ctx.lineTo(i + 20, 0);
			ctx.lineTo(i + 20 - h * .1, h * .1);
			ctx.lineTo(i - h * .1, h * .1);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(i, h);
			ctx.lineTo(i + 20, h);
			ctx.lineTo(i + 20 + h * .1, h * .9);
			ctx.lineTo(i + h * .1, h * .9);
			ctx.fill();
		}
		ctx.restore();
	}
	if (opts.border) {
		ctx.strokeStyle = opts.border;
		ctx.lineWidth = 10;
		ctx.strokeRect(12, 12, w - 24, h - 24);
	}
	let textX = w / 2;
	if (opts.symbol === "bio") {
		drawBiohazard(ctx, h * .5, h / 2, h * .3, opts.fg);
		textX = w / 2 + h * .3;
	}
	ctx.fillStyle = opts.fg;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	const lh = h * .62 / lines.length;
	lines.forEach((l, i) => {
		const size = i === 0 ? lh * .8 : lh * .55;
		ctx.font = `bold ${size}px ${opts.font ?? "\"DIN Alternate\",\"Arial Narrow\",Arial,sans-serif"}`;
		const y = h / 2 + (i - (lines.length - 1) / 2) * lh;
		ctx.fillText(l, textX, y, w * .8 - (textX - w / 2));
	});
	const rng = new Rng(lines.join("").length * 31);
	for (let i = 0; i < 90; i++) {
		ctx.fillStyle = `rgba(30,25,20,${rng.range(.05, .25)})`;
		ctx.fillRect(rng.range(0, w), rng.range(0, h), rng.range(2, 30), rng.range(1, 6));
	}
	return toTex(c);
}
function drawBiohazard(ctx, x, y, r, col) {
	ctx.save();
	ctx.translate(x, y);
	ctx.fillStyle = col;
	for (let i = 0; i < 3; i++) {
		ctx.rotate(Math.PI * 2 / 3);
		ctx.beginPath();
		ctx.arc(0, -r * .5, r * .5, 0, Math.PI * 2);
		ctx.arc(0, -r * .62, r * .36, 0, Math.PI * 2, true);
		ctx.fill();
	}
	ctx.beginPath();
	ctx.arc(0, 0, r * .18, 0, Math.PI * 2);
	ctx.fill();
	ctx.lineWidth = r * .08;
	ctx.strokeStyle = col;
	ctx.beginPath();
	ctx.arc(0, 0, r * .62, 0, Math.PI * 2);
	ctx.stroke();
	ctx.restore();
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Interactables.ts
function rollLoot(region, rnd = Math.random) {
	if (region === "low") return {
		cash: 150 + Math.round(rnd() * 150),
		plates: rnd() < .45 ? 1 : 0,
		grenades: rnd() < .25 ? 1 : 0,
		ammoMags: 2
	};
	if (region === "medium") return {
		cash: 320 + Math.round(rnd() * 230),
		plates: rnd() < .7 ? 1 : 0,
		grenades: rnd() < .4 ? 1 : 0,
		ammoMags: 3
	};
	return {
		cash: 650 + Math.round(rnd() * 300),
		plates: 2,
		grenades: rnd() < .6 ? 1 : 0,
		ammoMags: 4
	};
}
var Interactables = class {
	M;
	group = new Group();
	crates = [];
	drops = [];
	dropTpl;
	stripOn;
	stripOff;
	constructor(M, spots, stations) {
		this.M = M;
		this.stripOn = new MeshBasicMaterial({ color: new Color(0xffc040).multiplyScalar(2.2) });
		this.stripOff = new MeshBasicMaterial({ color: 2236962 });
		for (const s of spots) this.crates.push(this.buildCrate(s));
		for (const st of stations) this.group.add(st.kind === "buy" ? this.buildBuyStation(st) : this.buildUpgradeBench(st));
		this.dropTpl = new Group();
		const box = new Mesh(new BoxGeometry(.4, .22, .26), M.olive);
		box.castShadow = true;
		this.dropTpl.add(box);
		const band = new Mesh(new BoxGeometry(.41, .05, .27), new MeshBasicMaterial({ color: new Color(6340863).multiplyScalar(2) }));
		this.dropTpl.add(band);
	}
	reset() {
		for (const c of this.crates) {
			c.opened = false;
			c.openT = 0;
			c.lid.rotation.x = 0;
			c.strip.material = this.stripOn;
			c.glow.visible = true;
		}
		for (const d of this.drops) this.group.remove(d.mesh);
		this.drops.length = 0;
	}
	buildCrate(s) {
		const M = this.M;
		const g = new Group();
		g.position.set(s.x, s.y, s.z);
		const tier = s.region === "high" ? M.hazardYellow : s.region === "medium" ? M.olive : M.oliveDark;
		const base = new Mesh(new BoxGeometry(1.1, .45, .7), tier);
		base.position.y = .225;
		base.castShadow = base.receiveShadow = true;
		g.add(base);
		for (const x of [-.45, .45]) {
			const h = new Mesh(new BoxGeometry(.06, .08, .72), M.metalDark);
			h.position.set(x, .3, 0);
			g.add(h);
		}
		const lid = new Group();
		lid.position.set(0, .45, -.35);
		const lidMesh = new Mesh(new BoxGeometry(1.12, .14, .72), tier);
		lidMesh.position.set(0, .07, .35);
		lidMesh.castShadow = true;
		lid.add(lidMesh);
		g.add(lid);
		const strip = new Mesh(new BoxGeometry(.9, .035, .02), this.stripOn);
		strip.position.set(0, .36, .355);
		g.add(strip);
		const strip2 = strip.clone();
		strip2.position.z = -.355;
		g.add(strip2);
		const glow = new Sprite(M.glowWarm);
		glow.scale.set(1.6, 1, 1);
		glow.position.set(0, .6, 0);
		g.add(glow);
		this.group.add(g);
		return {
			spot: s,
			group: g,
			lid,
			strip,
			glow,
			opened: false,
			openT: 0
		};
	}
	buildBuyStation(s) {
		const M = this.M;
		const g = new Group();
		g.position.set(s.x, 0, s.z);
		g.rotation.y = s.yaw;
		const body = new Mesh(new BoxGeometry(1.3, 1.55, .7), M.olive);
		body.position.y = .775;
		body.castShadow = body.receiveShadow = true;
		g.add(body);
		const hood = new Mesh(new BoxGeometry(1.4, .12, .85), M.oliveDark);
		hood.position.set(0, 1.6, .06);
		g.add(hood);
		const tex = signTexture(["QUARTERMASTER", "AMMO · ARMOR · ARMS"], {
			bg: "#06140c",
			fg: "#58ffa0",
			w: 512,
			h: 320
		});
		const screen = new Mesh(new PlaneGeometry(.9, .56), new MeshBasicMaterial({
			map: tex,
			color: new Color(1.6, 1.6, 1.6)
		}));
		screen.position.set(0, 1.12, .356);
		g.add(screen);
		const keypad = new Mesh(new BoxGeometry(.6, .12, .2), M.metalDark);
		keypad.position.set(0, .72, .42);
		keypad.rotation.x = .4;
		g.add(keypad);
		const lamp = new Sprite(this.M.glowCold);
		lamp.position.set(0, 1.12, .6);
		lamp.scale.set(1.8, 1.2, 1);
		g.add(lamp);
		const beacon = new Mesh(new CylinderGeometry(.08, .08, .14, 10), M.screenGreen);
		beacon.position.set(.5, 1.75, 0);
		g.add(beacon);
		for (let i = 0; i < 3; i++) {
			const can = new Mesh(new BoxGeometry(.3, .2, .18), M.oliveDark);
			can.position.set(.82, .1 + i * .2, .1);
			can.castShadow = true;
			g.add(can);
		}
		return g;
	}
	buildUpgradeBench(s) {
		const M = this.M;
		const g = new Group();
		g.position.set(s.x, 0, s.z);
		g.rotation.y = s.yaw;
		const top = new Mesh(new BoxGeometry(2.2, .1, 1), M.metal);
		top.position.y = .95;
		top.castShadow = top.receiveShadow = true;
		g.add(top);
		const base = new Mesh(new BoxGeometry(2, .9, .9), M.metalDark);
		base.position.y = .45;
		g.add(base);
		const board = new Mesh(new BoxGeometry(2.2, 1.2, .06), M.metalDark);
		board.position.set(0, 1.7, -.47);
		g.add(board);
		const tex = signTexture(["ARMORY UPGRADE", "CALIBRATION BENCH"], {
			bg: "#061220",
			fg: "#6ac8ff",
			w: 512,
			h: 256
		});
		const screen = new Mesh(new PlaneGeometry(1.2, .6), new MeshBasicMaterial({
			map: tex,
			color: new Color(1.5, 1.5, 1.5)
		}));
		screen.position.set(0, 1.75, -.43);
		g.add(screen);
		const vice = new Mesh(new BoxGeometry(.25, .2, .2), M.steel);
		vice.position.set(-.7, 1.1, 0);
		g.add(vice);
		const part = new Mesh(new BoxGeometry(.6, .08, .1), M.metalDark);
		part.position.set(.1, 1.04, .1);
		g.add(part);
		const glow = new Mesh(new BoxGeometry(2.1, .03, .03), new MeshBasicMaterial({ color: new Color(4237567).multiplyScalar(2.5) }));
		glow.position.set(0, 1.01, .5);
		g.add(glow);
		const lamp = new Sprite(M.glowCold);
		lamp.position.set(0, 1.4, .3);
		lamp.scale.set(2.6, 1.4, 1);
		g.add(lamp);
		return g;
	}
	spawnDrop(x, z) {
		const m = this.dropTpl.clone();
		m.position.set(x, .12, z);
		this.group.add(m);
		this.drops.push({
			mesh: m,
			x,
			z,
			life: 30
		});
	}
	update(dt, time) {
		for (const c of this.crates) if (c.opened && c.openT < 1) {
			c.openT = Math.min(1, c.openT + dt * 3);
			c.lid.rotation.x = -1.9 * (1 - Math.pow(1 - c.openT, 3));
		}
		for (let i = this.drops.length - 1; i >= 0; i--) {
			const d = this.drops[i];
			d.life -= dt;
			d.mesh.rotation.y += dt * 2;
			d.mesh.position.y = .2 + Math.sin(time * 3 + i) * .05;
			if (d.life <= 0) {
				this.group.remove(d.mesh);
				this.drops.splice(i, 1);
			}
		}
	}
	open(c) {
		if (c.opened) return false;
		c.opened = true;
		c.strip.material = this.stripOff;
		for (const o of c.group.children) if (o.material === this.stripOn) o.material = this.stripOff;
		c.glow.visible = false;
		return true;
	}
	/** Removes and returns ammo drops within pickup range. */
	collectDrops(x, z) {
		let n = 0;
		for (let i = this.drops.length - 1; i >= 0; i--) {
			const d = this.drops[i];
			if (Math.hypot(d.x - x, d.z - z) < 1.4) {
				this.group.remove(d.mesh);
				this.drops.splice(i, 1);
				n++;
			}
		}
		return n;
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Contracts.ts
var DefenseContract = class {
	status = "inactive";
	progress = 0;
	inZone = false;
	rewarded = false;
	activate() {
		if (this.status !== "inactive") return false;
		this.status = "active";
		return true;
	}
	/** Returns true exactly once, on the step the hold completes. */
	update(dt, playerInZone) {
		this.inZone = playerInZone;
		if (this.status !== "active") return false;
		if (playerInZone) this.progress += dt / MISSION.defenseHoldTime;
		else this.progress = Math.max(0, this.progress - MISSION.defenseDecay * dt);
		if (this.progress >= 1) {
			this.progress = 1;
			this.status = "complete";
			if (!this.rewarded) {
				this.rewarded = true;
				return true;
			}
		}
		return false;
	}
};
var HuntContract = class {
	status = "tracking";
	rewarded = false;
	/** Returns true only for the first kill notification. */
	onTargetKilled() {
		if (this.rewarded) return false;
		this.rewarded = true;
		this.status = "complete";
		return true;
	}
};
function contractsComplete(d, h) {
	return d.status === "complete" && h.status === "complete";
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Extraction.ts
var ExtractionFSM = class {
	radioPos;
	boardPos;
	state = "locked";
	countdown = 0;
	constructor(radioPos, boardPos) {
		this.radioPos = radioPos;
		this.boardPos = boardPos;
	}
	unlock() {
		if (this.state === "locked") this.state = "available";
	}
	canCall(p) {
		return this.state === "available" && dist(p, this.radioPos) <= MISSION.radioRadius;
	}
	call(p) {
		if (!this.canCall(p)) return false;
		this.state = "called";
		this.countdown = MISSION.extractionCountdown;
		return true;
	}
	/** Seconds since the helicopter became visible, normalised 0..1 (1 = touching down). */
	approach() {
		if (this.state === "landed" || this.state === "boarded") return 1;
		if (this.state !== "called") return 0;
		return Math.max(0, Math.min(1, 1 - this.countdown / MISSION.heliVisibleAt));
	}
	heliVisible() {
		return this.state === "called" && this.countdown <= MISSION.heliVisibleAt || this.state === "landed" || this.state === "boarded";
	}
	canBoard(p, alive) {
		return this.state === "landed" && alive && dist(p, this.boardPos) <= MISSION.boardRadius;
	}
	board(p, alive) {
		if (!this.canBoard(p, alive)) return false;
		this.state = "boarded";
		return true;
	}
	/** Returns 'landed' on the step the helicopter touches down. */
	update(dt) {
		if (this.state !== "called") return "none";
		this.countdown = Math.max(0, this.countdown - dt);
		if (this.countdown <= 0) {
			this.state = "landed";
			return "landed";
		}
		return "none";
	}
	fail() {
		if (this.state !== "boarded") this.state = "failed";
	}
	get finished() {
		return this.state === "boarded" || this.state === "failed";
	}
};
function dist(a, b) {
	return Math.hypot(a.x - b.x, a.z - b.z);
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/mission/Mission.ts
var Mission = class {
	center;
	lz;
	time = 0;
	deadline = MISSION.deadline;
	finalPhase = false;
	finalStart = 0;
	defense = new DefenseContract();
	hunt = new HuntContract();
	extraction;
	contaminationRadius = 0;
	contamStartR = MISSION.contaminationStartRadius;
	contamEndR = 0;
	stats = {
		kills: 0,
		headshots: 0,
		salvageEarned: 0,
		cratesLooted: 0,
		platesUsed: 0,
		shots: 0,
		hits: 0
	};
	outcome = "active";
	unlockedAnnounced = false;
	constructor(center, lz, radio, board) {
		this.center = center;
		this.lz = lz;
		this.extraction = new ExtractionFSM(radio, board);
		this.contamEndR = Math.hypot(lz.x - center.x, lz.z - center.z) + 8;
	}
	get remaining() {
		return Math.max(0, this.deadline - this.time);
	}
	/** 1.0 at start, rising with time, completed contracts and the final phase. */
	get pressure() {
		let p = 1 + Math.min(1, this.time / 600) * .45;
		if (this.defense.status === "complete") p += .12;
		if (this.hunt.status === "complete") p += .12;
		if (this.finalPhase) p += .25;
		return p;
	}
	inContamination(x, z) {
		return this.finalPhase && Math.hypot(x - this.center.x, z - this.center.z) < this.contaminationRadius;
	}
	startFinal(forced, out) {
		if (this.finalPhase) return;
		this.finalPhase = true;
		this.finalStart = this.time;
		this.deadline = Math.min(this.deadline, this.time + MISSION.finalPhaseWindow);
		out.push({
			type: "finalPhase",
			forced
		});
	}
	update(dt, playerPos, alive) {
		const out = [];
		if (this.outcome !== "active") return out;
		this.time += dt;
		const inZone = alive && Math.hypot(playerPos.x - this.defenseCenter.x, playerPos.z - this.defenseCenter.z) <= MISSION.defenseRadius;
		if (this.defense.update(dt, inZone)) out.push({ type: "defenseComplete" });
		if (contractsComplete(this.defense, this.hunt) && !this.unlockedAnnounced) {
			this.unlockedAnnounced = true;
			this.extraction.unlock();
			out.push({ type: "extractionUnlocked" });
			this.startFinal(false, out);
		}
		if (!this.finalPhase && this.time >= MISSION.forcedFinalPhaseAt) this.startFinal(true, out);
		if (this.finalPhase) {
			const span = Math.max(1, this.deadline - this.finalStart);
			const t = Math.min(1, (this.time - this.finalStart) / span);
			this.contaminationRadius = this.contamStartR + (this.contamEndR - this.contamStartR) * Math.pow(t, 1.15);
		}
		if (this.extraction.update(dt) === "landed") out.push({ type: "heliLanded" });
		if (this.time >= this.deadline && !this.extraction.finished) {
			this.extraction.fail();
			this.outcome = "timeout";
			out.push({ type: "deadline" });
		}
		return out;
	}
	defenseCenter = {
		x: 0,
		z: 0
	};
	onEliteKilled() {
		return this.hunt.onTargetKilled();
	}
	get contractsDone() {
		return (this.defense.status === "complete" ? 1 : 0) + (this.hunt.status === "complete" ? 1 : 0);
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/player/Vitals.ts
function createVitals() {
	return {
		health: PLAYER.maxHealth,
		armor: PLAYER.startPlatesInVest * PLAYER.plateArmor,
		plates: PLAYER.startPlateInventory,
		stamina: PLAYER.maxStamina,
		exhausted: false,
		sinceDamage: 99,
		sinceSprint: 99,
		plateT: 0,
		alive: true
	};
}
const maxArmor = () => PLAYER.maxArmorPlates * PLAYER.plateArmor;
/** Armor absorbs damage before health. `bypassArmor` is used by the contamination hazard. */
function applyDamage(v, amount, bypassArmor = false) {
	const res = {
		armorDamage: 0,
		healthDamage: 0,
		armorBroke: false,
		killed: false
	};
	if (!v.alive || amount <= 0) return res;
	let remaining = amount;
	if (!bypassArmor && v.armor > 0) {
		const before = v.armor;
		const absorbed = Math.min(v.armor, remaining);
		v.armor -= absorbed;
		remaining -= absorbed;
		res.armorDamage = absorbed;
		res.armorBroke = Math.ceil(v.armor / PLAYER.plateArmor) < Math.ceil(before / PLAYER.plateArmor);
	}
	if (remaining > 0) {
		const h = Math.min(v.health, remaining);
		v.health -= h;
		res.healthDamage = h;
	}
	v.sinceDamage = 0;
	if (v.health <= 0) {
		v.health = 0;
		v.alive = false;
		res.killed = true;
	}
	return res;
}
function canApplyPlate(v) {
	return v.alive && v.plateT <= 0 && v.plates > 0 && v.armor < maxArmor();
}
function beginPlate(v) {
	if (!canApplyPlate(v)) return false;
	v.plateT = PLAYER.plateApplyTime;
	return true;
}
/** Advances regen, stamina and plate application. Returns true when a plate finished applying. */
function updateVitals(v, dt, sprinting) {
	if (!v.alive) return false;
	v.sinceDamage += dt;
	if (v.sinceDamage >= PLAYER.healthRegenDelay && v.health < PLAYER.maxHealth) v.health = Math.min(PLAYER.maxHealth, v.health + PLAYER.healthRegenRate * dt);
	if (sprinting) {
		v.stamina = Math.max(0, v.stamina - PLAYER.staminaDrain * dt);
		v.sinceSprint = 0;
		if (v.stamina <= 0) v.exhausted = true;
	} else {
		v.sinceSprint += dt;
		if (v.sinceSprint >= PLAYER.staminaRegenDelay) v.stamina = Math.min(PLAYER.maxStamina, v.stamina + PLAYER.staminaRegen * dt);
		if (v.exhausted && v.stamina >= PLAYER.staminaMinToSprint) v.exhausted = false;
	}
	if (v.plateT > 0) {
		v.plateT -= dt;
		if (v.plateT <= 0) {
			v.plateT = 0;
			if (v.plates > 0 && v.armor < maxArmor()) {
				v.plates -= 1;
				const slots = Math.floor(v.armor / PLAYER.plateArmor);
				v.armor = Math.min(maxArmor(), (slots + 1) * PLAYER.plateArmor);
				return true;
			}
		}
	}
	return false;
}
function canSprint(v) {
	return v.alive && !v.exhausted && v.stamina > 0;
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/player/Player.ts
var Player = class {
	pos = {
		x: 0,
		y: 0,
		z: 0
	};
	vel = {
		x: 0,
		y: 0,
		z: 0
	};
	yaw = 0;
	pitch = 0;
	height = PLAYER.standHeight;
	crouched = false;
	grounded = true;
	sprinting = false;
	moving = false;
	speed2d = 0;
	vitals = createVitals();
	stepPhase = 0;
	/** Accumulated view recoil in radians (applied to pitch/yaw, recovers over time). */
	recoilPitch = 0;
	recoilYaw = 0;
	aiming = false;
	/** 0..1 aim transition, driven by weapon system. */
	adsT = 0;
	stepDist = 0;
	airTime = 0;
	reset(x, z, yaw) {
		this.pos = {
			x,
			y: 0,
			z
		};
		this.vel = {
			x: 0,
			y: 0,
			z: 0
		};
		this.yaw = yaw;
		this.pitch = 0;
		this.height = PLAYER.standHeight;
		this.crouched = false;
		this.grounded = true;
		this.sprinting = false;
		this.vitals = createVitals();
		this.recoilPitch = this.recoilYaw = 0;
		this.stepDist = 0;
		this.adsT = 0;
	}
	get eyeY() {
		return this.pos.y + this.height - PLAYER.eyeOffset;
	}
	look(dx, dy, sensitivity) {
		const k = .0022 * sensitivity * (1 - this.adsT * .35);
		this.yaw -= dx * k;
		this.pitch -= dy * k;
		const lim = Math.PI / 2 - .02;
		this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
	}
	update(dt, input, world, opts) {
		const ev = {
			footstep: false,
			landed: 0,
			jumped: false
		};
		const v = this.vitals;
		if (input.consume("crouch")) {
			if (this.crouched) {
				if (!world.overlaps(this.pos.x, this.pos.y + .02, this.pos.z, PLAYER.radius, PLAYER.standHeight - .02)) this.crouched = false;
			} else this.crouched = true;
		}
		let fwd = 0, strafe = 0;
		if (input.isHeld("forward")) fwd += 1;
		if (input.isHeld("back")) fwd -= 1;
		if (input.isHeld("right")) strafe += 1;
		if (input.isHeld("left")) strafe -= 1;
		const wantSprint = input.isHeld("sprint") && fwd > 0 && opts.canSprintExtra;
		if (wantSprint && this.crouched && !world.overlaps(this.pos.x, this.pos.y + .02, this.pos.z, PLAYER.radius, PLAYER.standHeight - .02)) this.crouched = false;
		this.sprinting = wantSprint && !this.crouched && this.grounded && canSprint(v) && !this.aiming;
		if (this.sprinting && !canSprint(v)) this.sprinting = false;
		const targetH = this.crouched ? PLAYER.crouchHeight : PLAYER.standHeight;
		if (targetH > this.height) {
			const nh = Math.min(targetH, this.height + dt * 6);
			if (!world.overlaps(this.pos.x, this.pos.y + .02, this.pos.z, PLAYER.radius, nh - .02)) this.height = nh;
			else this.crouched = true;
		} else this.height = Math.max(targetH, this.height - dt * 7);
		let maxSpeed = PLAYER.walkSpeed;
		if (this.crouched) maxSpeed = PLAYER.crouchSpeed;
		else if (this.sprinting) maxSpeed = PLAYER.sprintSpeed;
		if (this.aiming) maxSpeed = Math.min(maxSpeed, PLAYER.adsSpeed);
		if (fwd < 0) maxSpeed *= .85;
		maxSpeed *= opts.speedMult;
		const len = Math.hypot(fwd, strafe);
		let wx = 0, wz = 0;
		if (len > 0) {
			const f = fwd / len, s = strafe / len;
			const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
			wx = -sin * f + cos * s;
			wz = -cos * f - sin * s;
		}
		const accel = this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
		const tx = wx * maxSpeed, tz = wz * maxSpeed;
		if (this.grounded && len === 0) {
			const drop = Math.max(0, 1 - PLAYER.friction * dt);
			this.vel.x *= drop;
			this.vel.z *= drop;
		}
		const dvx = tx - this.vel.x, dvz = tz - this.vel.z;
		const dl = Math.hypot(dvx, dvz);
		if (dl > 0 && (len > 0 || this.grounded)) {
			const step = Math.min(dl, accel * dt);
			this.vel.x += dvx / dl * step;
			this.vel.z += dvz / dl * step;
		}
		if (input.consume("jump") && this.grounded && !this.crouched) {
			this.vel.y = PLAYER.jumpVelocity;
			this.grounded = false;
			ev.jumped = true;
		}
		this.vel.y -= WORLD.gravity * dt;
		if (this.vel.y < -30) this.vel.y = -30;
		const prevVy = this.vel.y;
		const px = this.pos.x, pz = this.pos.z;
		const res = world.move(this.pos, PLAYER.radius, this.height, this.vel.x * dt, this.vel.y * dt, this.vel.z * dt, this.grounded ? PLAYER.stepHeight : .05, this.grounded);
		if (res.blockedX) this.vel.x = 0;
		if (res.blockedZ) this.vel.z = 0;
		if (res.hitCeiling && this.vel.y > 0) this.vel.y = 0;
		if (res.grounded) {
			if (!this.grounded && this.airTime > .15) ev.landed = -prevVy;
			this.vel.y = 0;
			this.airTime = 0;
		} else this.airTime += dt;
		this.grounded = res.grounded;
		this.pos.x = Math.max(WORLD.minX + 1, Math.min(WORLD.maxX - 1, this.pos.x));
		this.pos.z = Math.max(WORLD.minZ + 1, Math.min(WORLD.maxZ - 1, this.pos.z));
		const moved = Math.hypot(this.pos.x - px, this.pos.z - pz);
		this.speed2d = moved / dt;
		this.moving = this.speed2d > .5 && this.grounded;
		if (this.moving) {
			this.stepDist += moved;
			this.stepPhase += moved * (this.sprinting ? 1.25 : 1.6);
			const stride = this.sprinting ? 2.3 : this.crouched ? 1.3 : 1.85;
			if (this.stepDist >= stride) {
				this.stepDist -= stride;
				ev.footstep = !this.crouched || this.stepDist > 0;
			}
		}
		return ev;
	}
	/** Pushes the player out of zombie bodies horizontally (zombies body-block). */
	pushOut(x, z, r, world) {
		const dx = this.pos.x - x, dz = this.pos.z - z;
		const d = Math.hypot(dx, dz);
		const min = r + PLAYER.radius;
		if (d >= min || d < 1e-4) return;
		const push = (min - d) * .5;
		world.move(this.pos, PLAYER.radius, this.height, dx / d * push, 0, dz / d * push, 0, false);
	}
	applyRecoil(pitchDeg, yawDeg) {
		this.recoilPitch += pitchDeg * Math.PI / 180;
		this.recoilYaw += yawDeg * Math.PI / 180;
	}
	recoverRecoil(dt, rateDeg) {
		const r = rateDeg * Math.PI / 180 * dt;
		const rp = Math.min(this.recoilPitch, r);
		this.recoilPitch -= rp;
		this.pitch -= rp * .6;
		const ry = Math.sign(this.recoilYaw) * Math.min(Math.abs(this.recoilYaw), r * .5);
		this.recoilYaw -= ry;
	}
	kickView(pitchRad, yawRad) {
		this.pitch = Math.min(Math.PI / 2 - .02, this.pitch + pitchRad);
		this.yaw += yawRad;
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/render/materials.ts
function std(set, color, rough = .85, metal = 0, extra = {}) {
	const m = new MeshStandardMaterial({
		color,
		roughness: rough,
		metalness: metal,
		...extra
	});
	if (set) {
		m.map = set.map;
		if (set.normal) {
			m.normalMap = set.normal;
			m.normalScale.set(.9, .9);
		}
		if (set.rough) m.roughnessMap = set.rough;
	}
	return m;
}
var Materials = class {
	tex;
	asphalt;
	concrete;
	concreteDark;
	sidewalk;
	brick;
	brickDark;
	plaster;
	plasterBlue;
	corrugated;
	corrugatedGreen;
	metal;
	metalDark;
	steel;
	rust;
	dirt;
	wood;
	olive;
	oliveDark;
	tarp;
	sandbag;
	rubber;
	glass;
	windowFacade;
	windowLit;
	hazardYellow;
	hazardStripe;
	white;
	red;
	fence;
	containers;
	carPaints;
	burnt;
	lampWarm;
	lampCold;
	beaconRed;
	toxicGlow;
	screenGreen;
	screenAmber;
	laneLine;
	laneYellow;
	puddle;
	grimeDecal;
	lightPoolWarm;
	lightPoolRed;
	lightPoolToxic;
	lightPoolCold;
	glowWarm;
	glowRed;
	glowToxic;
	glowCold;
	cable;
	constructor(tex) {
		this.tex = tex;
		const t = tex;
		this.asphalt = std(t.asphalt, 0xffffff, 1, 0, { envMapIntensity: 1.3 });
		this.concrete = std(t.concrete, 0xd8d6d0, .92);
		this.concreteDark = std(t.concrete, 9079432, .95);
		this.sidewalk = std(t.sidewalk, 0xdad8d2, 1, 0, { envMapIntensity: 1.1 });
		this.brick = std(t.brick, 0xffffff, .9);
		this.brickDark = std(t.brick, 0x9a9090, .92);
		this.plaster = std(t.plaster, 0xb9b4a8, .95);
		this.plasterBlue = std(t.plaster, 8623264, .95);
		this.corrugated = std(t.corrugated, 0xb8bcc0, 1, .35);
		this.corrugatedGreen = std(t.corrugated, 7307376, 1, .3);
		this.metal = std(t.metalPanel, 0xa4a8ac, 1, .5);
		this.metalDark = std(t.metalPanel, 5593438, 1, .55);
		this.steel = std(null, 7830658, .45, .8);
		this.rust = std(t.corrugated, 9067068, .95, .3);
		this.dirt = std(t.dirt, 0xffffff, 1);
		this.wood = std(t.wood, 0xc8b8a0, .9);
		this.olive = std(t.metalPanel, 9081952, .8, .15);
		this.oliveDark = std(t.metalPanel, 6054984, .85, .15);
		this.tarp = std(t.plaster, 8422495, .95);
		this.sandbag = std(t.dirt, 0xb09d78, 1);
		this.rubber = std(null, 1776412, .9);
		this.glass = new MeshStandardMaterial({
			color: 1844524,
			roughness: .08,
			metalness: .4,
			envMapIntensity: 1.6
		});
		this.windowFacade = std(t.window, 0xffffff, .3, .3, { envMapIntensity: 1.4 });
		this.windowLit = new MeshStandardMaterial({
			color: 3154968,
			emissive: 0xffa94d,
			emissiveIntensity: .9,
			map: t.window.map,
			emissiveMap: t.window.map
		});
		this.hazardYellow = std(t.metalPanel, 0xc9a227, .7, .3);
		this.hazardStripe = std(null, 1579034, .8);
		this.white = std(t.plaster, 0xd8dcdc, .8);
		this.red = std(t.metalPanel, 9052960, .7, .3);
		this.fence = new MeshStandardMaterial({
			map: t.fence,
			alphaTest: .5,
			side: 2,
			color: 0xb0b4b8,
			metalness: .6,
			roughness: .5
		});
		this.containers = [
			8007460,
			3100011,
			5003831,
			9071146,
			6053731,
			2973018
		].map((c) => std(t.corrugated, c, .9, .35));
		this.carPaints = [
			5970972,
			2767692,
			9211014,
			2303530,
			4016698,
			6969920
		].map((c) => new MeshStandardMaterial({
			color: c,
			roughness: .42,
			metalness: .35,
			map: t.grime,
			envMapIntensity: 1.6
		}));
		this.burnt = std(t.corrugated, 2761760, 1, .4);
		this.lampWarm = new MeshBasicMaterial({ color: new Color(0xffc27a).multiplyScalar(3) });
		this.lampCold = new MeshBasicMaterial({ color: new Color(0xcfe3ff).multiplyScalar(3) });
		this.beaconRed = new MeshBasicMaterial({ color: new Color(0xff2a1a).multiplyScalar(4) });
		this.toxicGlow = new MeshBasicMaterial({ color: new Color(8257370).multiplyScalar(2.2) });
		this.screenGreen = new MeshBasicMaterial({ color: new Color(5111706).multiplyScalar(1.6) });
		this.screenAmber = new MeshBasicMaterial({ color: new Color(0xffb34d).multiplyScalar(1.6) });
		this.laneLine = new MeshStandardMaterial({
			color: 0xc8c8c0,
			roughness: .7,
			map: t.grime,
			polygonOffset: true,
			polygonOffsetFactor: -2
		});
		this.laneYellow = new MeshStandardMaterial({
			color: 0xb8952a,
			roughness: .7,
			map: t.grime,
			polygonOffset: true,
			polygonOffsetFactor: -2
		});
		this.puddle = new MeshStandardMaterial({
			color: 790291,
			roughness: .04,
			metalness: .2,
			envMapIntensity: 2.2,
			transparent: true,
			opacity: .85,
			polygonOffset: true,
			polygonOffsetFactor: -3
		});
		this.grimeDecal = new MeshBasicMaterial({
			map: t.smoke,
			color: 0,
			transparent: true,
			opacity: .55,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -2
		});
		const pool = (c, o) => new MeshBasicMaterial({
			map: t.lightPool,
			color: c,
			transparent: true,
			opacity: o,
			blending: 2,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -4
		});
		this.lightPoolWarm = pool(0xffa050, .42);
		this.lightPoolRed = pool(0xff2010, .45);
		this.lightPoolToxic = pool(6356800, .35);
		this.lightPoolCold = pool(0x9fc4ff, .3);
		const glow = (c, o = 1) => new SpriteMaterial({
			map: t.glow,
			color: c,
			transparent: true,
			opacity: o,
			blending: 2,
			depthWrite: false
		});
		this.glowWarm = glow(0xffb060, .9);
		this.glowRed = glow(0xff2a1a);
		this.glowToxic = glow(8453968, .8);
		this.glowCold = glow(0xbfd8ff, .8);
		this.cable = new LineBasicMaterial({ color: 789516 });
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/Grenades.ts
var Grenades = class {
	group = new Group();
	list = [];
	geo;
	mat;
	blink;
	constructor() {
		const body = new SphereGeometry(.06, 10, 8);
		body.scale(1, 1.25, 1);
		this.geo = body;
		this.mat = new MeshStandardMaterial({
			color: 4146738,
			roughness: .6,
			metalness: .3
		});
		this.blink = new MeshBasicMaterial({ color: new Color(16724e3).multiplyScalar(3) });
	}
	reset() {
		for (const g of this.list) this.group.remove(g.mesh);
		this.list.length = 0;
	}
	throw(ox, oy, oz, dx, dy, dz, inheritVX, inheritVZ) {
		const mesh = new Mesh(this.geo, this.mat);
		const light = new Mesh(new SphereGeometry(.015, 6, 4), this.blink);
		light.position.y = .08;
		mesh.add(light);
		mesh.castShadow = true;
		const v = new Vector3(dx, dy + .28, dz).normalize().multiplyScalar(GRENADE.throwSpeed);
		v.x += inheritVX * .6;
		v.z += inheritVZ * .6;
		const g = {
			mesh,
			pos: new Vector3(ox, oy, oz),
			vel: v,
			fuse: GRENADE.fuse,
			spin: new Vector3(Math.random() * 10, Math.random() * 10, 0),
			lastBounce: 0
		};
		mesh.position.copy(g.pos);
		this.group.add(mesh);
		this.list.push(g);
	}
	/** Steps grenades. Returns blasts that detonated this step and bounce positions for audio. */
	update(dt, world, onBounce) {
		const blasts = [];
		for (let i = this.list.length - 1; i >= 0; i--) {
			const g = this.list[i];
			g.fuse -= dt;
			g.lastBounce += dt;
			g.vel.y -= 18 * dt;
			let remaining = g.vel.length() * dt;
			let iter = 0;
			while (remaining > 1e-4 && iter++ < 3) {
				const len = g.vel.length();
				if (len < 1e-4) break;
				const dx = g.vel.x / len, dy = g.vel.y / len, dz = g.vel.z / len;
				const hit = world.raycast(g.pos.x, g.pos.y, g.pos.z, dx, dy, dz, remaining + .06, false);
				if (hit && hit.dist <= remaining + .06) {
					const travel = Math.max(0, hit.dist - .06);
					g.pos.x += dx * travel;
					g.pos.y += dy * travel;
					g.pos.z += dz * travel;
					remaining -= travel;
					const vn = g.vel.x * hit.nx + g.vel.y * hit.ny + g.vel.z * hit.nz;
					g.vel.x -= 2 * vn * hit.nx;
					g.vel.y -= 2 * vn * hit.ny;
					g.vel.z -= 2 * vn * hit.nz;
					g.vel.multiplyScalar(GRENADE.bounce);
					if (hit.ny > .7) {
						g.vel.x *= .7;
						g.vel.z *= .7;
					}
					if (Math.abs(vn) > 2 && g.lastBounce > .08) {
						onBounce(g.pos.x, g.pos.z);
						g.lastBounce = 0;
					}
					g.spin.multiplyScalar(.6);
					if (g.vel.length() < .5) {
						g.vel.set(0, 0, 0);
						remaining = 0;
					}
				} else {
					g.pos.x += dx * remaining;
					g.pos.y += dy * remaining;
					g.pos.z += dz * remaining;
					remaining = 0;
				}
			}
			if (g.pos.y < .06) {
				g.pos.y = .06;
				if (g.vel.y < 0) g.vel.y = 0;
				g.vel.x *= .9;
				g.vel.z *= .9;
			}
			g.mesh.position.copy(g.pos);
			g.mesh.rotation.x += g.spin.x * dt;
			g.mesh.rotation.z += g.spin.y * dt;
			g.mesh.children[0].visible = Math.sin(g.fuse * (g.fuse < 1 ? 40 : 18)) > 0;
			if (g.fuse <= 0) {
				blasts.push({
					x: g.pos.x,
					y: g.pos.y,
					z: g.pos.z
				});
				this.group.remove(g.mesh);
				this.list.splice(i, 1);
			}
		}
		return blasts;
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/weapons/WeaponSystem.ts
const TRACER_COLORS = [
	new Color(1, .75, .4),
	new Color(.4, .8, 1.6),
	new Color(1.6, .5, .2)
];
var WeaponSystem = class {
	vm;
	audio;
	fx;
	cb;
	loadout;
	adsT = 0;
	switchT = 0;
	switchDir = 0;
	switchTarget = 0;
	sinceShot = 10;
	semiBuffer = 0;
	bloom = 0;
	lastReloadP = 0;
	emptyClicked = false;
	throwT = 0;
	stats = {
		shots: 0,
		hits: 0,
		headshots: 0
	};
	tmp = new Vector3();
	camQ = new Quaternion();
	constructor(loadout, vm, audio, fx, cb) {
		this.vm = vm;
		this.audio = audio;
		this.fx = fx;
		this.cb = cb;
		this.loadout = loadout;
	}
	get active() {
		return this.loadout.slots[this.loadout.active];
	}
	get switching() {
		return this.switchDir !== 0;
	}
	reset(loadout) {
		this.loadout = loadout;
		this.adsT = 0;
		this.switchT = 0;
		this.switchDir = 0;
		this.sinceShot = 10;
		this.semiBuffer = 0;
		this.bloom = 0;
		this.throwT = 0;
		this.emptyClicked = false;
		this.stats = {
			shots: 0,
			hits: 0,
			headshots: 0
		};
		this.syncModel();
	}
	syncModel() {
		const w = this.active;
		this.vm.setWeapon(w ? w.id : null);
		for (const s of this.loadout.slots) if (s) this.vm.setTier(s.id, s.tier);
	}
	/** Begin switching to a slot (lower current, then raise the other). */
	requestSwitch(slot) {
		if (slot === this.loadout.active && this.switchDir === 0) return;
		if (!this.loadout.slots[slot]) return;
		const cur = this.active;
		if (cur) cancelReload(cur);
		this.switchTarget = slot;
		this.switchDir = 1;
		this.audio.weaponSwitch();
	}
	update(dt, input, player, blocked, world, enemies, camPos, camQuat) {
		const w = this.active;
		this.sinceShot += dt;
		this.semiBuffer = Math.max(0, this.semiBuffer - dt);
		this.bloom = Math.max(0, this.bloom - dt * 6);
		if (this.throwT > 0) this.throwT = Math.max(0, this.throwT - dt);
		for (const s of this.loadout.slots) {
			if (!s) continue;
			const ev = updateWeapon(s, dt);
			if (s === w) {
				if (ev === "shellInserted") this.audio.reloadPart("shell");
				if (ev === "shellDone") this.audio.reloadPart("pump");
			}
		}
		if (w && w.reloadPhase === "mag") {
			const p = reloadProgress(w);
			const cross = (t) => this.lastReloadP < t && p >= t;
			if (cross(.18)) this.audio.reloadPart("magOut");
			if (cross(.64)) this.audio.reloadPart("magIn");
			if (cross(.76)) this.audio.reloadPart(w.id === "pistol" ? "slide" : "bolt");
			this.lastReloadP = p;
		} else this.lastReloadP = 0;
		if (this.switchDir !== 0) {
			const rate = 1 / ((w ? WEAPONS[w.id] : WEAPONS.pistol).switchTime * .5);
			this.switchT += this.switchDir * rate * dt;
			if (this.switchDir === 1 && this.switchT >= 1) {
				this.switchT = 1;
				this.loadout.active = this.switchTarget;
				this.syncModel();
				this.switchDir = -1;
			} else if (this.switchDir === -1 && this.switchT <= 0) {
				this.switchT = 0;
				this.switchDir = 0;
			}
		}
		if (!blocked.plating && !blocked.menu) {
			if (input.consume("weapon1")) this.requestSwitch(0);
			if (input.consume("weapon2")) this.requestSwitch(1);
			if (input.wheel !== 0) this.requestSwitch(this.loadout.active === 0 ? 1 : 0);
		} else {
			input.consume("weapon1");
			input.consume("weapon2");
		}
		if (!w) return;
		const def = WEAPONS[w.id];
		const stats = effectiveStats(w.id, w.tier);
		const target = input.aimHeld && !player.sprinting && !blocked.plating && this.switchDir === 0 && this.throwT <= 0 && w.reloadPhase !== "mag" ? 1 : 0;
		const rate = dt / def.adsTime;
		this.adsT = target > this.adsT ? Math.min(1, this.adsT + rate) : Math.max(0, this.adsT - rate * 1.3);
		player.aiming = this.adsT > .5;
		player.adsT = this.adsT;
		if (input.consume("reload") && !blocked.plating && this.switchDir === 0) {
			if (startReload(w)) this.onReloadStart(w);
		}
		const busy = blocked.plating || blocked.menu || this.switchDir !== 0 || this.throwT > 0;
		let wantFire = false;
		if (def.auto) wantFire = input.canFire;
		else {
			if (input.consumeFire()) this.semiBuffer = .15;
			wantFire = this.semiBuffer > 0;
		}
		if (!input.fireHeld) this.emptyClicked = false;
		if (wantFire && !busy) {
			if (w.mag <= 0) {
				if (!this.emptyClicked) {
					this.audio.empty();
					this.emptyClicked = true;
				}
				if (!isReloading(w) && startReload(w)) this.onReloadStart(w);
				this.semiBuffer = 0;
			} else if (canFire(w) && !player.sprinting) {
				fire(w);
				this.semiBuffer = 0;
				this.shoot(w, player, world, enemies, camPos, camQuat, stats.damage, stats.spreadMult);
			}
		}
		if (input.fireHeld && player.sprinting) player.sprinting = false;
		player.recoverRecoil(dt, def.recoilRecover);
	}
	onReloadStart(w) {
		this.lastReloadP = 0;
		if (w.id === "shotgun") this.audio.reloadPart("shell");
	}
	shoot(w, player, world, enemies, camPos, camQuat, baseDamage, spreadMult) {
		const def = WEAPONS[w.id];
		this.sinceShot = 0;
		this.stats.shots++;
		const ads = this.adsT;
		const moveFrac = Math.min(1, player.speed2d / PLAYER.walkSpeed);
		let spreadDeg = (def.hipSpread + (def.adsSpread - def.hipSpread) * ads) * spreadMult;
		spreadDeg += def.moveSpread * moveFrac * (1 - ads * .7);
		if (!player.grounded) spreadDeg += 2.5;
		if (player.crouched) spreadDeg *= .8;
		spreadDeg += this.bloom * (1 - ads * .6);
		if (def.auto) this.bloom = Math.min(2.2, this.bloom + .35);
		const spread = spreadDeg * Math.PI / 180;
		this.camQ.copy(camQuat);
		const fwd = new Vector3(0, 0, -1).applyQuaternion(this.camQ);
		const right = new Vector3(1, 0, 0).applyQuaternion(this.camQ);
		const up = new Vector3(0, 1, 0).applyQuaternion(this.camQ);
		const mc = this.vm.muzzleCameraSpace(this.tmp);
		const muzzle = new Vector3(mc.x, mc.y, mc.z).applyQuaternion(this.camQ).add(camPos);
		this.fx.muzzle(muzzle.x, muzzle.y, muzzle.z, w.id === "shotgun" ? 1.5 : 1);
		const tracerCol = TRACER_COLORS[Math.min(2, w.tier)];
		const acc = /* @__PURE__ */ new Map();
		for (let i = 0; i < def.pellets; i++) {
			const r = spread * Math.sqrt(Math.random());
			const a = Math.random() * Math.PI * 2;
			const dir = fwd.clone().addScaledVector(right, Math.tan(r) * Math.cos(a)).addScaledVector(up, Math.tan(r) * Math.sin(a)).normalize();
			const maxRange = 220;
			const wh = world.raycast(camPos.x, camPos.y, camPos.z, dir.x, dir.y, dir.z, maxRange);
			const worldDist = wh ? wh.dist : maxRange;
			const zh = enemies.raycast(camPos.x, camPos.y, camPos.z, dir.x, dir.y, dir.z, worldDist);
			let endDist = worldDist;
			if (zh) {
				endDist = zh.dist;
				let dmg = damageAtRange(w.id, baseDamage, zh.dist);
				if (zh.head) dmg *= def.headMult;
				const e = acc.get(zh.z);
				if (e) {
					e.dmg += dmg;
					e.head = e.head || zh.head;
				} else acc.set(zh.z, {
					dmg,
					head: zh.head,
					x: zh.x,
					y: zh.y,
					z: zh.z_,
					dx: dir.x,
					dz: dir.z
				});
				this.audio.impact("flesh", {
					x: zh.x,
					z: zh.z_
				});
			} else if (wh) {
				const hx = camPos.x + dir.x * wh.dist, hy = camPos.y + dir.y * wh.dist, hz = camPos.z + dir.z * wh.dist;
				this.fx.impact(hx, hy, hz, wh.nx, wh.ny, wh.nz, wh.box ? wh.box.surface : "concrete");
				if (i % 3 === 0) this.audio.impact(wh.box ? wh.box.surface : "concrete", {
					x: hx,
					z: hz
				});
			}
			if (w.id !== "shotgun" || i % 3 === 0) {
				const ex = camPos.x + dir.x * endDist, ey = camPos.y + dir.y * endDist, ez = camPos.z + dir.z * endDist;
				const sx = muzzle.x + (ex - muzzle.x) * .05, sy = muzzle.y + (ey - muzzle.y) * .05, sz = muzzle.z + (ez - muzzle.z) * .05;
				this.fx.tracer(sx, sy, sz, ex, ey, ez, tracerCol);
			}
		}
		let best = null;
		const rank = {
			body: 0,
			armor: 1,
			head: 2,
			kill: 3
		};
		for (const [z, e] of acc) {
			const out = enemies.damage(z, e.dmg, e.head, e.x, e.y, e.z, e.dx, e.dz);
			this.stats.hits++;
			if (e.head && !out.armor) this.stats.headshots++;
			const kind = out.killed ? "kill" : out.armor ? "armor" : e.head ? "head" : "body";
			if (best === null || rank[kind] > rank[best]) best = kind;
		}
		if (best) this.cb.onHit({ kind: best });
		const adsK = 1 - ads * .45;
		const crouchK = player.crouched ? .8 : 1;
		const pitch = def.recoilPitch * adsK * crouchK;
		const yaw = (Math.random() - .5) * 2 * def.recoilYaw * adsK;
		player.kickView(pitch * Math.PI / 180, yaw * Math.PI / 180);
		player.applyRecoil(pitch, yaw);
		this.vm.fire(w.id === "shotgun" ? 1.6 : w.id === "pistol" ? .9 : .7);
		this.audio.shot(w.id, w.tier);
		enemies.noise(camPos.x, camPos.z, 45);
		this.cb.onShot();
	}
	/** Crosshair spread in degrees for the HUD. */
	currentSpread(player) {
		const w = this.active;
		if (!w) return 0;
		const def = WEAPONS[w.id];
		const s = effectiveStats(w.id, w.tier);
		const moveFrac = Math.min(1, player.speed2d / PLAYER.walkSpeed);
		let d = (def.hipSpread + (def.adsSpread - def.hipSpread) * this.adsT) * s.spreadMult + def.moveSpread * moveFrac * (1 - this.adsT);
		if (!player.grounded) d += 2.5;
		return d + this.bloom;
	}
	weaponName(id) {
		return WEAPONS[id].name;
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/render/geom.ts
/**
* Axis-aligned box whose UVs are in world units divided by `tile`, so textures keep a consistent
* texel density regardless of box size.
*/
function worldBox(x0, y0, z0, x1, y1, z1, tile = 2, skip = {}) {
	const pos = [], nor = [], uv = [], idx = [];
	const face = (p, n, uvs) => {
		const b = pos.length / 3;
		for (let i = 0; i < 4; i++) {
			pos.push(...p[i]);
			nor.push(...n);
			uv.push(uvs[i][0] / tile, uvs[i][1] / tile);
		}
		idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
	};
	face([
		[
			x1,
			y0,
			z1
		],
		[
			x1,
			y0,
			z0
		],
		[
			x1,
			y1,
			z0
		],
		[
			x1,
			y1,
			z1
		]
	], [
		1,
		0,
		0
	], [
		[-z1, y0],
		[-z0, y0],
		[-z0, y1],
		[-z1, y1]
	]);
	face([
		[
			x0,
			y0,
			z0
		],
		[
			x0,
			y0,
			z1
		],
		[
			x0,
			y1,
			z1
		],
		[
			x0,
			y1,
			z0
		]
	], [
		-1,
		0,
		0
	], [
		[z0, y0],
		[z1, y0],
		[z1, y1],
		[z0, y1]
	]);
	face([
		[
			x0,
			y0,
			z1
		],
		[
			x1,
			y0,
			z1
		],
		[
			x1,
			y1,
			z1
		],
		[
			x0,
			y1,
			z1
		]
	], [
		0,
		0,
		1
	], [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1]
	]);
	face([
		[
			x1,
			y0,
			z0
		],
		[
			x0,
			y0,
			z0
		],
		[
			x0,
			y1,
			z0
		],
		[
			x1,
			y1,
			z0
		]
	], [
		0,
		0,
		-1
	], [
		[-x1, y0],
		[-x0, y0],
		[-x0, y1],
		[-x1, y1]
	]);
	if (!skip.top) face([
		[
			x0,
			y1,
			z1
		],
		[
			x1,
			y1,
			z1
		],
		[
			x1,
			y1,
			z0
		],
		[
			x0,
			y1,
			z0
		]
	], [
		0,
		1,
		0
	], [
		[x0, -z1],
		[x1, -z1],
		[x1, -z0],
		[x0, -z0]
	]);
	if (!skip.bottom) face([
		[
			x0,
			y0,
			z0
		],
		[
			x1,
			y0,
			z0
		],
		[
			x1,
			y0,
			z1
		],
		[
			x0,
			y0,
			z1
		]
	], [
		0,
		-1,
		0
	], [
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1]
	]);
	const g = new BufferGeometry();
	g.setAttribute("position", new Float32BufferAttribute(pos, 3));
	g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
	g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
	g.setIndex(idx);
	return g;
}
/** Horizontal quad (floor / decal) at height y with world UVs. */
function worldQuad(x0, z0, x1, z1, y, tile = 2) {
	const g = new BufferGeometry();
	g.setAttribute("position", new Float32BufferAttribute([
		x0,
		y,
		z1,
		x1,
		y,
		z1,
		x1,
		y,
		z0,
		x0,
		y,
		z0
	], 3));
	g.setAttribute("normal", new Float32BufferAttribute([
		0,
		1,
		0,
		0,
		1,
		0,
		0,
		1,
		0,
		0,
		1,
		0
	], 3));
	g.setAttribute("uv", new Float32BufferAttribute([
		x0 / tile,
		-z1 / tile,
		x1 / tile,
		-z1 / tile,
		x1 / tile,
		-z0 / tile,
		x0 / tile,
		-z0 / tile
	], 2));
	g.setIndex([
		0,
		1,
		2,
		0,
		2,
		3
	]);
	return g;
}
/** Normalises attributes so arbitrary three.js primitives can be merged together. */
function prep(g) {
	let out = g.index ? g : g;
	if (!out.index) {
		const n = out.attributes.position.count;
		const idx = [];
		for (let i = 0; i < n; i++) idx.push(i);
		out.setIndex(idx);
	}
	for (const k of Object.keys(out.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") out.deleteAttribute(k);
	if (!out.attributes.uv) {
		const n = out.attributes.position.count;
		out.setAttribute("uv", new Float32BufferAttribute(new Float32Array(n * 2), 2));
	}
	if (!out.attributes.normal) out.computeVertexNormals();
	out = out.toNonIndexed();
	return out;
}
/** Accumulates geometry per material and merges it into a few large static meshes. */
var StaticBatch = class {
	groups = /* @__PURE__ */ new Map();
	add(mat, g, m) {
		const geo = prep(g);
		if (m) geo.applyMatrix4(m);
		let arr = this.groups.get(mat);
		if (!arr) this.groups.set(mat, arr = []);
		arr.push(geo);
	}
	build(parent, opts = {}) {
		const meshes = [];
		for (const [mat, list] of this.groups) {
			for (let i = 0; i < list.length; i += 400) {
				const merged = mergeGeometries(list.slice(i, i + 400), false);
				if (!merged) continue;
				merged.computeBoundingSphere();
				const mesh = new Mesh(merged, mat);
				mesh.castShadow = opts.castShadow ?? true;
				mesh.receiveShadow = opts.receiveShadow ?? true;
				mesh.matrixAutoUpdate = false;
				parent.add(mesh);
				meshes.push(mesh);
			}
			for (const g of list) g.dispose();
		}
		this.groups.clear();
		return meshes;
	}
};
var PropTemplate = class {
	parts = [];
	pending = /* @__PURE__ */ new Map();
	bounds = new Box3();
	castShadow = true;
	add(mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
		const geo = prep(g);
		const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz));
		geo.applyMatrix4(m);
		let arr = this.pending.get(mat);
		if (!arr) this.pending.set(mat, arr = []);
		arr.push(geo);
		return this;
	}
	box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
		return this.add(mat, new BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
	}
	cyl(mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
		return this.add(mat, new CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz);
	}
	finish() {
		for (const [mat, list] of this.pending) {
			const merged = mergeGeometries(list, false);
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			this.bounds.union(merged.boundingBox);
			this.parts.push({
				mat,
				geo: merged
			});
		}
		this.pending.clear();
		return this;
	}
};
/** Collects placements of templates and emits one InstancedMesh per template part. */
var InstanceSet = class {
	placements = /* @__PURE__ */ new Map();
	place(t, x, y, z, ry = 0, s = 1) {
		const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ry), new Vector3(s, s, s));
		let arr = this.placements.get(t);
		if (!arr) this.placements.set(t, arr = []);
		arr.push(m);
		return m;
	}
	build(parent) {
		for (const [t, mats] of this.placements) for (const p of t.parts) {
			const im = new InstancedMesh(p.geo, p.mat, mats.length);
			mats.forEach((m, i) => im.setMatrixAt(i, m));
			im.instanceMatrix.needsUpdate = true;
			im.castShadow = t.castShadow;
			im.receiveShadow = true;
			im.computeBoundingSphere();
			parent.add(im);
		}
		this.placements.clear();
	}
};
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/Collision.ts
const EPS = 1e-4;
var CollisionWorld = class {
	minX;
	minZ;
	maxX;
	maxZ;
	boxes = [];
	cell = 4;
	cols = 0;
	rows = 0;
	ox = 0;
	oz = 0;
	grid = [];
	stampCounter = 1;
	scratch = [];
	constructor(minX, minZ, maxX, maxZ) {
		this.minX = minX;
		this.minZ = minZ;
		this.maxX = maxX;
		this.maxZ = maxZ;
		this.ox = minX - 8;
		this.oz = minZ - 8;
		this.cols = Math.ceil((maxX - minX + 16) / this.cell);
		this.rows = Math.ceil((maxZ - minZ + 16) / this.cell);
		for (let i = 0; i < this.cols * this.rows; i++) this.grid.push([]);
	}
	add(minX, minY, minZ, maxX, maxY, maxZ, opts = {}) {
		const b = {
			minX: Math.min(minX, maxX),
			minY: Math.min(minY, maxY),
			minZ: Math.min(minZ, maxZ),
			maxX: Math.max(minX, maxX),
			maxY: Math.max(minY, maxY),
			maxZ: Math.max(minZ, maxZ),
			surface: opts.surface ?? "concrete",
			floor: opts.floor ?? false,
			solid: opts.solid ?? true,
			stamp: 0
		};
		const idx = this.boxes.length;
		this.boxes.push(b);
		const c0 = this.cx(b.minX), c1 = this.cx(b.maxX), r0 = this.cz(b.minZ), r1 = this.cz(b.maxZ);
		for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.grid[r * this.cols + c].push(idx);
		return b;
	}
	cx(x) {
		return Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.ox) / this.cell)));
	}
	cz(z) {
		return Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.oz) / this.cell)));
	}
	/** Collects boxes whose XZ footprint may overlap the given rectangle. Result array is reused. */
	query(minX, minZ, maxX, maxZ) {
		const out = this.scratch;
		out.length = 0;
		const stamp = ++this.stampCounter;
		const c0 = this.cx(minX), c1 = this.cx(maxX), r0 = this.cz(minZ), r1 = this.cz(maxZ);
		for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
			const list = this.grid[r * this.cols + c];
			for (let i = 0; i < list.length; i++) {
				const b = this.boxes[list[i]];
				if (b.stamp === stamp) continue;
				b.stamp = stamp;
				if (b.maxX > minX && b.minX < maxX && b.maxZ > minZ && b.minZ < maxZ) out.push(b);
			}
		}
		return out;
	}
	/** True if a vertical box (feet position, half-width, height) overlaps any collider. */
	overlaps(x, y, z, r, h) {
		const list = this.query(x - r, z - r, x + r, z + r);
		for (const b of list) if (y + h > b.minY + EPS && y < b.maxY - EPS && x + r > b.minX + EPS && x - r < b.maxX - EPS && z + r > b.minZ + EPS && z - r < b.maxZ - EPS) return true;
		return false;
	}
	/**
	* Moves a vertical box by (dx, dy, dz) resolving one axis at a time, which slides along walls.
	* Supports stepping up small ledges (curbs, stairs) while grounded.
	*/
	move(pos, r, h, dx, dy, dz, stepHeight, wasGrounded) {
		const res = {
			grounded: false,
			hitCeiling: false,
			blockedX: false,
			blockedZ: false
		};
		const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (r * .9)));
		for (let s = 0; s < steps; s++) {
			if (this.moveHoriz(pos, r, h, dx / steps, 0, stepHeight, wasGrounded)) res.blockedX = true;
			if (this.moveHoriz(pos, r, h, 0, dz / steps, stepHeight, wasGrounded)) res.blockedZ = true;
		}
		pos.y += dy;
		const list = this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r);
		for (const b of list) {
			if (!(pos.x + r > b.minX + EPS && pos.x - r < b.maxX - EPS && pos.z + r > b.minZ + EPS && pos.z - r < b.maxZ - EPS)) continue;
			if (pos.y + h > b.minY + EPS && pos.y < b.maxY - EPS) {
				if (dy <= 0) {
					pos.y = b.maxY;
					res.grounded = true;
				} else {
					pos.y = b.minY - h;
					res.hitCeiling = true;
				}
			}
		}
		if (pos.y <= 0) {
			pos.y = 0;
			res.grounded = true;
		}
		if (!res.grounded && wasGrounded && dy <= 0) {
			const g = this.groundHeight(pos.x, pos.z, r, pos.y + EPS);
			if (pos.y - g <= stepHeight + .05) {
				pos.y = g;
				res.grounded = true;
			}
		}
		return res;
	}
	moveHoriz(pos, r, h, dx, dz, stepHeight, grounded) {
		if (dx === 0 && dz === 0) return false;
		pos.x += dx;
		pos.z += dz;
		const list = this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r);
		let blocked = false;
		let stepTo = -1e400;
		for (const b of list) {
			if (!(pos.y + h > b.minY + EPS && pos.y < b.maxY - EPS)) continue;
			if (!(pos.x + r > b.minX + EPS && pos.x - r < b.maxX - EPS && pos.z + r > b.minZ + EPS && pos.z - r < b.maxZ - EPS)) continue;
			if (grounded && b.maxY - pos.y <= stepHeight) {
				stepTo = Math.max(stepTo, b.maxY);
				continue;
			}
			blocked = true;
			if (dx > 0) pos.x = Math.min(pos.x, b.minX - r - EPS);
			else if (dx < 0) pos.x = Math.max(pos.x, b.maxX + r + EPS);
			if (dz > 0) pos.z = Math.min(pos.z, b.minZ - r - EPS);
			else if (dz < 0) pos.z = Math.max(pos.z, b.maxZ + r + EPS);
		}
		if (stepTo > -1e400) {
			if (!this.overlaps(pos.x, stepTo + EPS, pos.z, r, h)) pos.y = stepTo;
			else {
				pos.x -= dx;
				pos.z -= dz;
				blocked = true;
			}
		}
		return blocked;
	}
	/** Highest floor top at or below `maxY` under the footprint. Ground plane is y = 0. */
	groundHeight(x, z, r, maxY) {
		let g = 0;
		const list = this.query(x - r, z - r, x + r, z + r);
		for (const b of list) if (b.maxY <= maxY + EPS && b.maxY > g && x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) g = b.maxY;
		return g;
	}
	/**
	* Casts a ray against solid boxes and the ground plane. Direction must be normalised.
	* Uses a 2D DDA over the broadphase grid so long rays stay cheap.
	*/
	raycast(ox, oy, oz, dx, dy, dz, maxDist, solidOnly = true) {
		let best = maxDist;
		let hit = null;
		if (dy < -1e-6) {
			const t = -oy / dy;
			if (t >= 0 && t < best) {
				best = t;
				hit = {
					dist: t,
					nx: 0,
					ny: 1,
					nz: 0,
					box: null
				};
			}
		}
		const stamp = ++this.stampCounter;
		const cs = this.cell;
		let c = Math.floor((ox - this.ox) / cs);
		let r = Math.floor((oz - this.oz) / cs);
		const stepC = dx > 0 ? 1 : -1;
		const stepR = dz > 0 ? 1 : -1;
		const tDeltaC = Math.abs(dx) > 1e-9 ? cs / Math.abs(dx) : 1e400;
		const tDeltaR = Math.abs(dz) > 1e-9 ? cs / Math.abs(dz) : 1e400;
		const nextCx = this.ox + (c + (dx > 0 ? 1 : 0)) * cs;
		const nextRz = this.oz + (r + (dz > 0 ? 1 : 0)) * cs;
		let tMaxC = Math.abs(dx) > 1e-9 ? (nextCx - ox) / dx : 1e400;
		let tMaxR = Math.abs(dz) > 1e-9 ? (nextRz - oz) / dz : 1e400;
		let tCell = 0;
		for (let iter = 0; iter < 256; iter++) {
			if (c >= 0 && c < this.cols && r >= 0 && r < this.rows) {
				const list = this.grid[r * this.cols + c];
				for (let i = 0; i < list.length; i++) {
					const b = this.boxes[list[i]];
					if (b.stamp === stamp) continue;
					b.stamp = stamp;
					if (solidOnly && !b.solid) continue;
					const h = rayBox(ox, oy, oz, dx, dy, dz, b, best);
					if (h) {
						best = h.dist;
						hit = h;
						hit.box = b;
					}
				}
			}
			if (tCell > best) break;
			if (tMaxC < tMaxR) {
				tCell = tMaxC;
				tMaxC += tDeltaC;
				c += stepC;
			} else {
				tCell = tMaxR;
				tMaxR += tDeltaR;
				r += stepR;
			}
			if (tCell > best || tCell > maxDist) break;
		}
		return hit;
	}
	/** True if the straight segment between two points is blocked by solid geometry. */
	segmentBlocked(ax, ay, az, bx, by, bz) {
		const dx = bx - ax, dy = by - ay, dz = bz - az;
		const len = Math.hypot(dx, dy, dz);
		if (len < 1e-4) return false;
		const h = this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len);
		return !!h && h.dist < len - .05;
	}
};
function rayBox(ox, oy, oz, dx, dy, dz, b, maxT) {
	let tmin = 0, tmax = maxT;
	let nAxis = -1, nSign = 0;
	if (Math.abs(dx) < 1e-9) {
		if (ox < b.minX || ox > b.maxX) return null;
	} else {
		const inv = 1 / dx;
		let t1 = (b.minX - ox) * inv, t2 = (b.maxX - ox) * inv;
		let s = -1;
		if (t1 > t2) {
			const tmp = t1;
			t1 = t2;
			t2 = tmp;
			s = 1;
		}
		if (t1 > tmin) {
			tmin = t1;
			nAxis = 0;
			nSign = s;
		}
		if (t2 < tmax) tmax = t2;
		if (tmin > tmax) return null;
	}
	if (Math.abs(dy) < 1e-9) {
		if (oy < b.minY || oy > b.maxY) return null;
	} else {
		const inv = 1 / dy;
		let t1 = (b.minY - oy) * inv, t2 = (b.maxY - oy) * inv;
		let s = -1;
		if (t1 > t2) {
			const tmp = t1;
			t1 = t2;
			t2 = tmp;
			s = 1;
		}
		if (t1 > tmin) {
			tmin = t1;
			nAxis = 1;
			nSign = s;
		}
		if (t2 < tmax) tmax = t2;
		if (tmin > tmax) return null;
	}
	if (Math.abs(dz) < 1e-9) {
		if (oz < b.minZ || oz > b.maxZ) return null;
	} else {
		const inv = 1 / dz;
		let t1 = (b.minZ - oz) * inv, t2 = (b.maxZ - oz) * inv;
		let s = -1;
		if (t1 > t2) {
			const tmp = t1;
			t1 = t2;
			t2 = tmp;
			s = 1;
		}
		if (t1 > tmin) {
			tmin = t1;
			nAxis = 2;
			nSign = s;
		}
		if (t2 < tmax) tmax = t2;
		if (tmin > tmax) return null;
	}
	if (nAxis < 0) return null;
	return {
		dist: tmin,
		nx: nAxis === 0 ? nSign : 0,
		ny: nAxis === 1 ? nSign : 0,
		nz: nAxis === 2 ? nSign : 0,
		box: b
	};
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/NavGrid.ts
const CLIMB = .5;
const AGENT_R = .32;
var NavGrid = class {
	ox;
	oz;
	w;
	h;
	size = 1;
	height;
	walk;
	dist;
	heap;
	heapKey;
	heapLen = 0;
	targetCell = -1;
	constructor(ox, oz, maxX, maxZ) {
		this.ox = ox;
		this.oz = oz;
		this.w = Math.ceil(maxX - ox);
		this.h = Math.ceil(maxZ - oz);
		const n = this.w * this.h;
		this.height = new Float32Array(n);
		this.walk = new Uint8Array(n);
		this.dist = new Float32Array(n).fill(1e400);
		this.heap = new Int32Array(n * 8);
		this.heapKey = new Float32Array(n * 8);
	}
	build(world) {
		for (let r = 0; r < this.h; r++) for (let c = 0; c < this.w; c++) {
			const i = r * this.w + c;
			const cx = this.ox + c + .5, cz = this.oz + r + .5;
			let floor = 0;
			const list = world.query(cx - AGENT_R, cz - AGENT_R, cx + AGENT_R, cz + AGENT_R);
			for (const b of list) if (b.floor && b.maxY <= 3 && cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ) floor = Math.max(floor, b.maxY);
			let blocked = false;
			for (const b of list) {
				if (b.floor && b.maxY <= floor + .01) continue;
				if (b.maxY > floor + .46 && b.minY < floor + 1.7) {
					blocked = true;
					break;
				}
			}
			this.height[i] = floor;
			this.walk[i] = blocked ? 0 : 1;
		}
		for (let c = 0; c < this.w; c++) {
			this.walk[c] = 0;
			this.walk[(this.h - 1) * this.w + c] = 0;
		}
		for (let r = 0; r < this.h; r++) {
			this.walk[r * this.w] = 0;
			this.walk[r * this.w + this.w - 1] = 0;
		}
	}
	cellOf(x, z) {
		const c = Math.floor(x - this.ox), r = Math.floor(z - this.oz);
		if (c < 0 || r < 0 || c >= this.w || r >= this.h) return -1;
		return r * this.w + c;
	}
	cellCenter(i, out) {
		out.x = this.ox + i % this.w + .5;
		out.z = this.oz + Math.floor(i / this.w) + .5;
	}
	isWalkable(x, z) {
		const i = this.cellOf(x, z);
		return i >= 0 && this.walk[i] === 1;
	}
	/** Finds the closest walkable cell to a position (e.g. player standing on a crate). */
	nearestWalkable(x, z, maxR = 6) {
		const c0 = Math.floor(x - this.ox), r0 = Math.floor(z - this.oz);
		for (let rad = 0; rad <= maxR; rad++) {
			let best = -1, bestD = 1e400;
			for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
				if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
				const c = c0 + dc, r = r0 + dr;
				if (c < 0 || r < 0 || c >= this.w || r >= this.h) continue;
				const i = r * this.w + c;
				if (!this.walk[i]) continue;
				const d = dc * dc + dr * dr;
				if (d < bestD) {
					bestD = d;
					best = i;
				}
			}
			if (best >= 0) return best;
		}
		return -1;
	}
	/** Dijkstra from the target outward over walkable cells (8-connected, no corner cutting). */
	computeFlow(tx, tz) {
		let target = this.cellOf(tx, tz);
		if (target < 0 || !this.walk[target]) target = this.nearestWalkable(tx, tz);
		this.targetCell = target;
		this.dist.fill(1e400);
		if (target < 0) return;
		this.heapLen = 0;
		this.dist[target] = 0;
		this.push(target, 0);
		const w = this.w;
		while (this.heapLen > 0) {
			const key = this.heapKey[0];
			const i = this.pop();
			if (key > this.dist[i]) continue;
			const c = i % w, r = (i - c) / w;
			const hi = this.height[i];
			for (let k = 0; k < 8; k++) {
				const dc = DC[k], dr = DR[k];
				const nc = c + dc, nr = r + dr;
				if (nc < 0 || nr < 0 || nc >= w || nr >= this.h) continue;
				const j = nr * w + nc;
				if (!this.walk[j] || Math.abs(this.height[j] - hi) > CLIMB) continue;
				if (dc !== 0 && dr !== 0) {
					if (!this.walk[r * w + nc] || !this.walk[nr * w + c]) continue;
				}
				const nd = key + COST[k];
				if (nd < this.dist[j]) {
					this.dist[j] = nd;
					this.push(j, nd);
				}
			}
		}
	}
	/** Direction (unit XZ) along the flow field from a world position. Returns false if unreachable. */
	flowDir(x, z, out) {
		let i = this.cellOf(x, z);
		if (i < 0) return false;
		if (!isFinite(this.dist[i])) {
			const n = this.nearestWalkable(x, z, 2);
			if (n < 0 || !isFinite(this.dist[n])) return false;
			i = n;
			const cc = {
				x: 0,
				z: 0
			};
			this.cellCenter(i, cc);
			const dx = cc.x - x, dz = cc.z - z;
			const l = Math.hypot(dx, dz) || 1;
			out.x = dx / l;
			out.z = dz / l;
			return true;
		}
		const w = this.w;
		const c = i % w, r = (i - c) / w;
		let best = this.dist[i], bi = -1;
		for (let k = 0; k < 8; k++) {
			const nc = c + DC[k], nr = r + DR[k];
			if (nc < 0 || nr < 0 || nc >= w || nr >= this.h) continue;
			const j = nr * w + nc;
			if (DC[k] !== 0 && DR[k] !== 0 && (!this.walk[r * w + nc] || !this.walk[nr * w + c])) continue;
			if (this.dist[j] < best) {
				best = this.dist[j];
				bi = j;
			}
		}
		if (bi < 0) return false;
		const tx = this.ox + bi % w + .5, tz = this.oz + Math.floor(bi / w) + .5;
		const dx = tx - x, dz = tz - z;
		const l = Math.hypot(dx, dz) || 1;
		out.x = dx / l;
		out.z = dz / l;
		return true;
	}
	pathDist(x, z) {
		const i = this.cellOf(x, z);
		return i < 0 ? 1e400 : this.dist[i];
	}
	/** Grid line-of-walk: can an agent walk straight between two points? */
	walkLine(ax, az, bx, bz) {
		const dx = bx - ax, dz = bz - az;
		const n = Math.ceil(Math.hypot(dx, dz) / .5);
		let prevH = -1;
		for (let s = 0; s <= n; s++) {
			const t = n === 0 ? 0 : s / n;
			const i = this.cellOf(ax + dx * t, az + dz * t);
			if (i < 0 || !this.walk[i]) return false;
			const h = this.height[i];
			if (prevH >= 0 && Math.abs(h - prevH) > CLIMB) return false;
			prevH = h;
		}
		return true;
	}
	push(i, key) {
		let n = this.heapLen++;
		const heap = this.heap, keys = this.heapKey;
		while (n > 0) {
			const p = n - 1 >> 1;
			if (keys[p] <= key) break;
			heap[n] = heap[p];
			keys[n] = keys[p];
			n = p;
		}
		heap[n] = i;
		keys[n] = key;
	}
	pop() {
		const heap = this.heap, keys = this.heapKey;
		const top = heap[0];
		const last = --this.heapLen;
		if (last > 0) {
			const li = heap[last], lk = keys[last];
			let n = 0;
			for (;;) {
				let ch = n * 2 + 1;
				if (ch >= last) break;
				if (ch + 1 < last && keys[ch + 1] < keys[ch]) ch++;
				if (keys[ch] >= lk) break;
				heap[n] = heap[ch];
				keys[n] = keys[ch];
				n = ch;
			}
			heap[n] = li;
			keys[n] = lk;
		}
		return top;
	}
};
const DC = [
	1,
	-1,
	0,
	0,
	1,
	1,
	-1,
	-1
];
const DR = [
	0,
	0,
	1,
	-1,
	1,
	-1,
	1,
	-1
];
const COST = [
	1,
	1,
	1,
	1,
	Math.SQRT2,
	Math.SQRT2,
	Math.SQRT2,
	Math.SQRT2
];
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/props.ts
function buildProps(M) {
	const P = {};
	const def = (name, tpl, colliders, surface, extra = {}) => {
		P[name] = {
			tpl: tpl.finish(),
			colliders,
			surface,
			...extra
		};
	};
	const sedan = (paint, burnt = false) => {
		const t = new PropTemplate();
		const body = burnt ? M.burnt : paint;
		t.box(body, 1.82, .62, 4.5, 0, .62, 0);
		t.box(body, 1.7, .1, 1.2, 0, .98, 1.5);
		t.box(body, 1.72, .12, .9, 0, .96, -1.75);
		t.add(body, new BoxGeometry(1.62, .55, 2.2), 0, 1.2, -.25);
		if (!burnt) {
			t.box(M.glass, 1.64, .42, .06, 0, 1.2, .87, -.5);
			t.box(M.glass, 1.64, .4, .06, 0, 1.2, -1.37, .5);
			t.box(M.glass, 1.64, .36, 1.9, 0, 1.22, -.25);
			t.box(M.lampWarm, .3, .1, .04, .62, .78, 2.25);
			t.box(M.lampWarm, .3, .1, .04, -.62, .78, 2.25);
			t.box(M.red, .34, .1, .04, .62, .8, -2.25);
			t.box(M.red, .34, .1, .04, -.62, .8, -2.25);
		} else t.box(M.rust, 1.5, .05, 1.8, 0, .9, -.25);
		t.box(M.rubber, 1.86, .16, .18, 0, .42, 2.28);
		t.box(M.rubber, 1.86, .16, .18, 0, .42, -2.28);
		for (const [x, z] of [
			[.82, 1.4],
			[-.82, 1.4],
			[.82, -1.45],
			[-.82, -1.45]
		]) {
			t.cyl(M.rubber, .34, .34, .24, 14, x, .34, z, 0, 0, Math.PI / 2);
			t.cyl(burnt ? M.rust : M.steel, .2, .2, .26, 10, x, .34, z, 0, 0, Math.PI / 2);
		}
		return t;
	};
	const sedanCol = [[
		-.92,
		0,
		-2.3,
		.92,
		.95,
		2.3
	], [
		-.82,
		.95,
		-1.4,
		.82,
		1.48,
		.9
	]];
	M.carPaints.slice(0, 4).forEach((p, i) => def(`sedan${i}`, sedan(p), sedanCol, "metal"));
	def("sedanBurnt", sedan(M.burnt, true), sedanCol, "metal");
	{
		const t = new PropTemplate();
		t.box(M.white, 2, 1.9, 5, 0, 1.35, -.2);
		t.box(M.white, 1.95, 1, 1, 0, .9, 2.55);
		t.box(M.glass, 1.8, .7, .06, 0, 1.75, 2.26, -.35);
		t.box(M.red, 2.02, .25, 3.6, 0, 1.6, -.6);
		t.box(M.rubber, 2.04, .2, .2, 0, .45, 3.05);
		for (const [x, z] of [
			[.9, 1.9],
			[-.9, 1.9],
			[.9, -1.8],
			[-.9, -1.8]
		]) t.cyl(M.rubber, .38, .38, .26, 14, x, .38, z, 0, 0, Math.PI / 2);
		def("van", t, [[
			-1.02,
			0,
			-2.75,
			1.02,
			2.3,
			3.1
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.oliveDark, 2.3, .35, 7.2, 0, .95, 0);
		t.box(M.olive, 2.35, 1.5, 1.9, 0, 1.85, 2.55);
		t.box(M.olive, 2.2, .8, 1.2, 0, 1.4, 3.9);
		t.box(M.glass, 2, .6, .06, 0, 2.25, 3.52);
		t.box(M.olive, 2.4, .6, 4.7, 0, 1.45, -1.2);
		t.box(M.tarp, 2.45, 1.6, 4.6, 0, 2.55, -1.2);
		for (let i = 0; i < 4; i++) t.box(M.oliveDark, 2.5, .08, .1, 0, 3.36, -3.3 + i * 1.4);
		t.box(M.metalDark, 2.4, .3, .2, 0, 1, 4.52);
		t.box(M.lampCold, .25, .2, .05, .85, 1.55, 4.52);
		t.box(M.lampCold, .25, .2, .05, -.85, 1.55, 4.52);
		for (const z of [
			3.1,
			-1,
			-2.5
		]) for (const x of [1.05, -1.05]) {
			t.cyl(M.rubber, .55, .55, .42, 16, x, .55, z, 0, 0, Math.PI / 2);
			t.cyl(M.oliveDark, .28, .28, .44, 10, x, .55, z, 0, 0, Math.PI / 2);
		}
		def("truck", t, [[
			-1.25,
			0,
			-3.6,
			1.25,
			3.4,
			3.5
		], [
			-1.15,
			0,
			3.5,
			1.15,
			1.9,
			4.6
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.olive, 2.2, .9, 4.7, 0, .95, 0);
		t.box(M.olive, 2, .75, 2.3, 0, 1.75, -.4);
		t.box(M.glass, 1.8, .5, .06, 0, 1.8, .76, -.2);
		t.box(M.oliveDark, 2.1, .12, 1.6, 0, 1.44, 1.5);
		t.cyl(M.oliveDark, .35, .45, .4, 10, 0, 2.3, -.6);
		t.box(M.metalDark, .12, .12, 1.1, 0, 2.55, -.1);
		t.box(M.metalDark, 1, .5, .08, 0, 2.6, -.5);
		for (const [x, z] of [
			[1, 1.5],
			[-1, 1.5],
			[1, -1.5],
			[-1, -1.5]
		]) t.cyl(M.rubber, .46, .46, .38, 14, x, .46, z, 0, 0, Math.PI / 2);
		def("humvee", t, [[
			-1.18,
			0,
			-2.4,
			1.18,
			2.15,
			2.4
		]], "metal");
	}
	M.containers.forEach((mat, i) => {
		const t = new PropTemplate();
		t.add(mat, new BoxGeometry(2.44, 2.59, 6.06), 0, 1.295, 0);
		for (const x of [-1.2, 1.2]) for (const z of [-3, 3]) t.box(M.metalDark, .14, 2.6, .14, x, 1.3, z);
		for (const y of [.05, 2.55]) for (const x of [-1.2, 1.2]) t.box(M.metalDark, .12, .12, 6.1, x, y, 0);
		t.box(M.metalDark, .05, 2.3, .05, .4, 1.3, 3.05);
		t.box(M.metalDark, .05, 2.3, .05, -.4, 1.3, 3.05);
		t.box(M.steel, .9, .06, .06, 0, 1.3, 3.06);
		def(`container${i}`, t, [[
			-1.22,
			0,
			-3.05,
			1.22,
			2.6,
			3.05
		]], "metal");
	});
	{
		const t = new PropTemplate();
		t.box(M.concrete, 3, .3, .62, 0, .15, 0);
		t.box(M.concrete, 3, .45, .42, 0, .52, 0);
		t.box(M.concrete, 3, .3, .24, 0, .9, 0);
		t.box(M.hazardYellow, 3.02, .08, .26, 0, .98, 0);
		def("jersey", t, [[
			-1.5,
			0,
			-.31,
			1.5,
			1.05,
			.31
		]], "concrete");
	}
	{
		const t = new PropTemplate();
		t.box(M.concreteDark, 2, 1.2, 1, 0, .6, 0);
		t.box(M.hazardStripe, 2.02, .2, 1.02, 0, .9, 0);
		def("barrier", t, "bounds", "concrete");
	}
	{
		const t = new PropTemplate();
		for (let row = 0; row < 4; row++) {
			const off = row % 2 ? .25 : 0;
			for (let i = 0; i < 4; i++) {
				const x = -.75 + i * .5 + off;
				if (x > .9) continue;
				t.add(M.sandbag, new CapsuleGeometry(.13, .26, 3, 8), x, .14 + row * .24, 0, 0, 0, Math.PI / 2, 1, 1, 1.9);
			}
		}
		def("sandbags", t, [[
			-1,
			0,
			-.3,
			1,
			1,
			.3
		]], "dirt");
	}
	{
		const t = new PropTemplate();
		t.cyl(M.rust, .3, .3, .9, 14, 0, .45, 0);
		t.cyl(M.metalDark, .31, .31, .04, 14, 0, .3, 0);
		t.cyl(M.metalDark, .31, .31, .04, 14, 0, .62, 0);
		def("barrel", t, [[
			-.3,
			0,
			-.3,
			.3,
			.9,
			.3
		]], "metal");
		const h = new PropTemplate();
		h.cyl(M.hazardYellow, .3, .3, .9, 14, 0, .45, 0);
		h.cyl(M.hazardStripe, .305, .305, .12, 14, 0, .55, 0);
		h.cyl(M.toxicGlow, .22, .22, .02, 10, 0, .91, 0);
		def("hazBarrel", h, [[
			-.3,
			0,
			-.3,
			.3,
			.92,
			.3
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.wood, 1.2, 1, 1.2, 0, .5, 0);
		for (const s of [-1, 1]) {
			t.box(M.oliveDark, 1.22, .1, .1, 0, .5, s * .6);
			t.box(M.oliveDark, .1, .1, 1.22, s * .6, .5, 0);
		}
		def("crate", t, "bounds", "wood");
		const s2 = new PropTemplate();
		s2.box(M.olive, .9, .5, .6, 0, .25, 0);
		s2.box(M.oliveDark, .92, .06, .62, 0, .45, 0);
		def("crateSmall", s2, "bounds", "metal");
		const p = new PropTemplate();
		p.box(M.wood, 1.2, .14, 1, 0, .07, 0);
		p.box(M.tarp, 1.1, .9, .9, 0, .6, 0);
		p.box(M.wood, 1.2, .14, 1, 0, 1.12, 0);
		p.box(M.plaster, 1, .6, .8, 0, 1.5, 0);
		def("pallets", p, "bounds", "wood");
	}
	{
		const t = new PropTemplate();
		t.cyl(M.metalDark, .09, .13, 7.2, 8, 0, 3.6, 0);
		t.cyl(M.metalDark, .2, .25, .5, 8, 0, .25, 0);
		t.box(M.metalDark, .1, .1, 1.8, 0, 7.1, .85);
		t.box(M.metalDark, .35, .16, .7, 0, 7.05, 1.75);
		t.box(M.lampWarm, .28, .04, .6, 0, 6.96, 1.75);
		def("streetlight", t, [[
			-.18,
			0,
			-.18,
			.18,
			7.2,
			.18
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.cyl(M.wood, .14, .18, 9.5, 8, 0, 4.75, 0);
		t.box(M.wood, 2.2, .14, .14, 0, 8.8, 0);
		t.cyl(M.metalDark, .25, .25, .7, 8, .4, 7.8, .2);
		def("pole", t, [[
			-.2,
			0,
			-.2,
			.2,
			9.5,
			.2
		]], "wood");
	}
	{
		const t = new PropTemplate();
		const bag = new IcosahedronGeometry(.35, 1);
		t.add(M.rubber, bag, 0, .3, 0, 0, 0, 0, 1, .8, 1);
		t.add(M.rubber, bag, .5, .25, .2, 0, 1, 0, .9, .7, 1);
		t.add(M.rubber, bag, .15, .25, -.45, 0, 2, 0, .8, .7, .9);
		t.castShadow = true;
		def("trash", t, "none", "dirt");
		const d = new PropTemplate();
		d.box(M.corrugatedGreen, 1.9, 1.3, 1.2, 0, .75, 0);
		d.box(M.metalDark, 2, .1, 1.3, 0, 1.45, .05, .12);
		for (const x of [-.8, .8]) for (const z of [-.45, .45]) d.cyl(M.rubber, .08, .08, .12, 8, x, .08, z, 0, 0, Math.PI / 2);
		def("dumpster", d, [[
			-.95,
			0,
			-.6,
			.95,
			1.5,
			.6
		]], "metal");
	}
	{
		const t = new PropTemplate();
		const prism = new CylinderGeometry(2.6, 2.6, 6, 3, 1);
		t.add(M.tarp, prism, 0, 1.3, 0, Math.PI / 2, 0, 0, 1, 1, 1);
		t.box(M.oliveDark, .08, 2.5, .08, 0, 1.25, 3);
		def("tent", t, [[
			-2.2,
			0,
			-3,
			2.2,
			2.4,
			3
		]], "dirt");
		const d = new PropTemplate();
		d.add(M.white, new CylinderGeometry(2.3, 2.3, 5, 3, 1), 0, 1.15, 0, Math.PI / 2, 0, 0);
		d.box(M.hazardYellow, .1, .4, 5.02, 0, 2.1, 0);
		def("deconTent", d, [[
			-2,
			0,
			-2.5,
			2,
			2.3,
			2.5
		]], "dirt");
	}
	{
		const t = new PropTemplate();
		const rg = new DodecahedronGeometry(1, 0);
		t.add(M.concreteDark, rg, 0, .35, 0, .3, .5, .1, 1.4, .55, 1.1);
		t.add(M.concrete, rg, .9, .25, .5, .8, 1, .3, .8, .45, .7);
		t.add(M.brickDark, rg, -.8, .2, -.4, .1, 2, .6, .7, .35, .8);
		t.box(M.steel, .05, .05, 2.2, .3, .6, .2, .3, .6, .2);
		def("rubble", t, [[
			-1.4,
			0,
			-1.1,
			1.5,
			.75,
			1.1
		]], "concrete");
		const b = new PropTemplate();
		b.add(M.concreteDark, rg, 0, 1.2, 0, .3, .2, .1, 3.6, 1.6, 2.6);
		b.add(M.concrete, rg, 2.4, .8, 1, .8, 1, .3, 2, 1.2, 1.8);
		b.add(M.brickDark, rg, -2.2, .9, -.8, .1, 2, .6, 2.2, 1.3, 1.6);
		b.add(M.concrete, new BoxGeometry(4, .4, 2.4), .5, 2.2, .3, .2, .4, .35);
		b.box(M.steel, .06, .06, 4.2, 1, 2, .3, .3, .6, .2);
		b.box(M.steel, .06, .06, 3.6, -.6, 2.3, -.2, .5, -.4, .1);
		def("rubbleBig", b, [[
			-3.8,
			0,
			-2.4,
			4.2,
			2.6,
			2.6
		]], "concrete");
	}
	{
		const t = new PropTemplate();
		t.box(M.hazardYellow, 1.4, .9, 2.2, 0, .65, 0);
		for (const x of [-.6, .6]) t.cyl(M.rubber, .3, .3, .2, 10, x, .3, .6, 0, 0, Math.PI / 2);
		t.cyl(M.metalDark, .07, .09, 6.2, 8, 0, 4.1, -.6);
		t.box(M.metalDark, 1.8, .1, .1, 0, 7.1, -.6);
		for (const x of [
			-.65,
			0,
			.65
		]) {
			t.box(M.metalDark, .5, .45, .25, x, 7.35, -.5, -.4);
			t.box(M.lampCold, .42, .36, .02, x, 7.3, -.36, -.4);
		}
		def("floodlight", t, [[
			-.7,
			0,
			-1.1,
			.7,
			1.1,
			1.1
		], [
			-.12,
			0,
			-.72,
			.12,
			7.2,
			-.48
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.olive, 1.8, 1.2, 1.1, 0, .7, 0);
		t.box(M.metalDark, 1.84, .12, 1.14, 0, 1.32, 0);
		t.box(M.metalDark, .5, .5, .02, .4, .8, .56);
		t.cyl(M.metalDark, .05, .05, .5, 6, -.6, 1.6, .2);
		t.box(M.screenAmber, .2, .1, .02, -.3, .95, .56);
		def("generator", t, "bounds", "metal");
	}
	{
		const t = new PropTemplate();
		t.cyl(M.wood, .7, .7, .1, 16, 0, .7, .45, Math.PI / 2);
		t.cyl(M.wood, .7, .7, .1, 16, 0, .7, -.45, Math.PI / 2);
		t.cyl(M.rubber, .45, .45, .8, 16, 0, .7, 0, Math.PI / 2);
		def("spool", t, [[
			-.7,
			0,
			-.5,
			.7,
			1.4,
			.5
		]], "wood");
	}
	{
		const t = new PropTemplate();
		t.cyl(new MeshStandardMaterial({
			color: 0xd2561c,
			roughness: .7
		}), .03, .17, .7, 10, 0, .35, 0);
		t.box(M.rubber, .4, .04, .4, 0, .02, 0);
		t.castShadow = false;
		def("cone", t, "none", "dirt");
	}
	{
		const t = new PropTemplate();
		t.box(M.metal, 1.1, .8, .7, 0, .4, 0);
		t.cyl(M.metalDark, .3, .3, .05, 14, 0, .4, .36, Math.PI / 2);
		def("acUnit", t, "bounds", "metal");
	}
	{
		const t = new PropTemplate();
		const L = 8;
		for (let i = 0; i <= 4; i++) for (const z of [-.55, .55]) t.box(M.hazardYellow, .1, 4.6, .1, -4 + i * 2, 2.3, z);
		for (const y of [
			.15,
			1.6,
			3.1,
			4.5
		]) for (const z of [-.55, .55]) t.box(M.red, L, .12, .08, 0, y, z);
		for (const y of [
			.25,
			1.7,
			3.2
		]) for (let i = 0; i < 4; i++) {
			const x = -3 + i * 2;
			t.box(M.wood, 1.6, .12, 1, x, y, 0);
			if ((i + y * 3) % 3 < 2) t.box(i % 2 ? M.plaster : M.tarp, 1.4, 1, .9, x, y + .56, 0);
		}
		def("rack", t, [[
			-4.05,
			0,
			-.6,
			4.05,
			4.6,
			.6
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.hazardYellow, 1.2, 1.1, 2.2, 0, .75, 0);
		t.box(M.metalDark, 1.1, .1, 1.1, 0, 2.3, -.2);
		for (const x of [-.5, .5]) t.box(M.metalDark, .08, 1.9, .08, x, 1.3, .4);
		for (const x of [-.3, .3]) t.box(M.metalDark, .12, 2.6, .12, x, 1.3, 1.15);
		for (const x of [-.3, .3]) t.box(M.steel, .12, .05, 1.1, x, .1, 1.8);
		for (const [x, z] of [
			[.55, .6],
			[-.55, .6],
			[.55, -.7],
			[-.55, -.7]
		]) t.cyl(M.rubber, .28, .28, .2, 10, x, .28, z, 0, 0, Math.PI / 2);
		def("forklift", t, [[
			-.62,
			0,
			-1.1,
			.62,
			2.35,
			1.25
		]], "metal");
	}
	{
		const t = new PropTemplate();
		t.box(M.metalDark, 1.8, .08, .9, 0, .9, 0);
		for (const x of [-.8, .8]) for (const z of [-.38, .38]) t.box(M.steel, .06, .9, .06, x, .45, z);
		t.box(M.metal, .4, .3, .3, -.4, 1.09, 0);
		t.box(M.screenGreen, .35, .22, .02, .4, 1.12, -.1, -.3);
		def("labTable", t, [[
			-.9,
			0,
			-.45,
			.9,
			1,
			.45
		]], "metal");
		const tube = new PropTemplate();
		tube.cyl(M.metalDark, .6, .6, .3, 16, 0, .15, 0);
		tube.add(new MeshStandardMaterial({
			color: 5963642,
			emissive: 2787898,
			emissiveIntensity: 1.2,
			transparent: true,
			opacity: .55,
			roughness: .1
		}), new CylinderGeometry(.5, .5, 2, 16, 1, true), 0, 1.3, 0);
		tube.cyl(M.metalDark, .6, .6, .3, 16, 0, 2.45, 0);
		def("tube", tube, [[
			-.6,
			0,
			-.6,
			.6,
			2.6,
			.6
		]], "glass");
		const l = new PropTemplate();
		l.box(M.metal, .9, 1.9, .5, 0, .95, 0);
		for (const x of [-.22, .22]) l.box(M.metalDark, .02, .2, .01, x, 1.6, .26);
		def("locker", l, "bounds", "metal");
		const s = new PropTemplate();
		s.box(M.metal, 2.4, .06, .6, 0, .3, 0);
		s.box(M.metal, 2.4, .06, .6, 0, 1, 0);
		s.box(M.metal, 2.4, .06, .6, 0, 1.7, 0);
		for (const x of [-1.18, 1.18]) s.box(M.metalDark, .05, 1.9, .6, x, .95, 0);
		s.box(M.white, 2.2, .3, .45, 0, 1.2, 0);
		s.box(M.plaster, 2, .3, .45, 0, .5, 0);
		def("shelf", s, "bounds", "metal");
		const c = new PropTemplate();
		c.box(M.wood, 3, 1, .8, 0, .5, 0);
		c.box(M.plaster, 3.1, .06, .9, 0, 1.03, 0);
		def("counter", c, "bounds", "wood");
		const d = new PropTemplate();
		d.box(M.wood, 1.6, .06, .8, 0, .75, 0);
		for (const x of [-.75, .75]) d.box(M.metalDark, .05, .75, .75, x, .37, 0);
		d.box(M.metalDark, .5, .35, .05, 0, .95, -.2);
		def("desk", d, [[
			-.8,
			0,
			-.4,
			.8,
			.8,
			.4
		]], "wood");
		const b = new PropTemplate();
		b.box(M.steel, 2.2, .08, .9, 0, .95, 0);
		b.box(M.metalDark, 2, .9, .8, 0, .45, 0);
		def("bench", b, "bounds", "metal");
	}
	{
		const t = new PropTemplate();
		for (let i = 0; i < 3; i++) {
			const rot = [
				[
					.6,
					0,
					0
				],
				[
					0,
					0,
					.6
				],
				[
					.6,
					Math.PI / 2,
					0
				]
			][i];
			t.box(M.rust, .14, 1.8, .14, 0, .8, 0, rot[0], rot[1], rot[2]);
			t.box(M.rust, .14, 1.8, .14, 0, .8, 0, -rot[0], rot[1], -rot[2]);
		}
		def("hedgehog", t, [[
			-.6,
			0,
			-.6,
			.6,
			1.4,
			.6
		]], "metal");
	}
	{
		const t = new PropTemplate();
		const plane = new PlaneGeometry(3, 2.6);
		const uv = plane.attributes.uv;
		for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 5.2);
		t.add(M.fence, plane, 0, 1.3, 0);
		t.cyl(M.steel, .04, .04, 2.7, 6, -1.5, 1.35, 0);
		t.cyl(M.steel, .03, .03, 3, 6, 0, 2.6, 0, 0, 0, Math.PI / 2);
		t.castShadow = false;
		def("fencePanel", t, [[
			-1.5,
			0,
			-.06,
			1.5,
			2.7,
			.06
		]], "metal", { solid: false });
	}
	{
		const t = new PropTemplate();
		for (const x of [-2.9, 2.9]) t.box(M.metalDark, .3, 5.2, .3, x, 2.6, 0);
		t.box(M.metalDark, 6.2, .3, .6, 0, 5.1, 0);
		for (const [y, z, r] of [
			[
				5.6,
				-.2,
				.3
			],
			[
				5.55,
				.45,
				.22
			],
			[
				5.7,
				0,
				.18
			]
		]) t.cyl(M.steel, r, r, 6.2, 12, 0, y, z, 0, 0, Math.PI / 2);
		def("pipeRack", t, [[
			-3.05,
			0,
			-.15,
			-2.75,
			5.2,
			.15
		], [
			2.75,
			0,
			-.15,
			3.05,
			5.2,
			.15
		]], "metal");
	}
	return P;
}
// ../open-tas-ext-batch32/bridge-mind_claude-opus-5.5-zombies-game/src/world/Level.ts
var Level = class {
	M;
	root = new Group();
	world = new CollisionWorld(WORLD.minX, WORLD.minZ, WORLD.maxX, WORLD.maxZ);
	nav = new NavGrid(WORLD.minX, WORLD.minZ, WORLD.maxX, WORLD.maxZ);
	shapes = [];
	lights = [];
	beacons = [];
	poi;
	defenseRing;
	transmitterBeacon;
	lzMarker;
	spores;
	sporeBase;
	batch = new StaticBatch();
	noShadowBatch = new StaticBatch();
	inst = new InstanceSet();
	P;
	rng = new Rng(20260922);
	constructor(M) {
		this.M = M;
		this.P = buildProps(M);
		this.poi = {
			playerSpawn: {
				x: 0,
				z: 93,
				yaw: 0
			},
			transmitter: {
				x: 40,
				z: 6
			},
			lzPad: {
				x: 40,
				z: 46
			},
			radio: {
				x: 30.5,
				z: 46
			},
			heliLand: {
				x: 41,
				z: 46
			},
			boardPoint: {
				x: 41,
				z: 43.2
			},
			stations: [
				{
					x: 9.3,
					z: 88,
					yaw: -Math.PI / 2,
					kind: "buy"
				},
				{
					x: 13.2,
					z: 10,
					yaw: -Math.PI / 2,
					kind: "buy"
				},
				{
					x: -58.9,
					z: 13,
					yaw: Math.PI / 2,
					kind: "upgrade"
				}
			],
			crates: [],
			spawns: {
				low: [],
				medium: [],
				high: []
			},
			eliteSpawn: {
				x: 16,
				z: -60
			},
			compoundCenter: {
				x: 0,
				z: -72
			},
			reactor: {
				x: 0,
				z: -72
			}
		};
		this.buildGround();
		this.buildBoundary();
		this.buildLowDistrict();
		this.buildDepot();
		this.buildCompound();
		this.buildLZ();
		this.buildSkyline();
		this.buildStationsColliders();
		this.buildCrateSpots();
		this.batch.build(this.root, {
			castShadow: true,
			receiveShadow: true
		});
		this.noShadowBatch.build(this.root, {
			castShadow: false,
			receiveShadow: true
		});
		this.inst.build(this.root);
		this.nav.build(this.world);
		this.buildSpawnPoints();
	}
	solid(x0, y0, z0, x1, y1, z1, mat, tile = 2, opts = {}) {
		(opts.shadow === false ? this.noShadowBatch : this.batch).add(mat, worldBox(x0, y0, z0, x1, y1, z1, tile));
		this.world.add(x0, y0, z0, x1, y1, z1, {
			surface: opts.surface ?? surfaceFor(mat, this.M),
			floor: opts.floor,
			solid: opts.solid
		});
	}
	vis(x0, y0, z0, x1, y1, z1, mat, tile = 2, shadow = true) {
		(shadow ? this.batch : this.noShadowBatch).add(mat, worldBox(x0, y0, z0, x1, y1, z1, tile));
	}
	quad(x0, z0, x1, z1, y, mat, tile = 4) {
		this.noShadowBatch.add(mat, worldQuad(x0, z0, x1, z1, y, tile));
	}
	/** Places an instanced prop. `rot` is in quarter turns so colliders stay axis-aligned. */
	prop(name, x, z, rot = 0, y = 0, addShape = false) {
		const d = this.P[name];
		const ry = rot * (Math.PI / 2);
		this.inst.place(d.tpl, x, y, z, ry);
		const cols = d.colliders === "bounds" ? [[
			d.tpl.bounds.min.x,
			d.tpl.bounds.min.y,
			d.tpl.bounds.min.z,
			d.tpl.bounds.max.x,
			d.tpl.bounds.max.y,
			d.tpl.bounds.max.z
		]] : d.colliders === "none" ? [] : d.colliders;
		for (const c of cols) {
			const [ax, az] = rotXZ(c[0], c[2], rot);
			const [bx, bz] = rotXZ(c[3], c[5], rot);
			this.world.add(x + Math.min(ax, bx), y + c[1], z + Math.min(az, bz), x + Math.max(ax, bx), y + c[4], z + Math.max(az, bz), {
				surface: d.surface,
				solid: d.solid ?? true,
				floor: d.floor
			});
			if (addShape) this.shapes.push({
				x0: x + Math.min(ax, bx),
				z0: z + Math.min(az, bz),
				x1: x + Math.max(ax, bx),
				z1: z + Math.max(az, bz),
				kind: name.startsWith("container") ? "container" : "prop"
			});
		}
	}
	/** Decorative prop with free rotation and no collider (debris, trash). */
	deco(name, x, z, ry, y = 0) {
		this.inst.place(this.P[name].tpl, x, y, z, ry);
	}
	/** Wall running along X at depth z, with door openings (a..b along X). */
	wallX(z, x0, x1, h, t, mat, openings = [], y0 = 0) {
		const segs = splitSpan(x0, x1, openings);
		for (const [a, b] of segs) this.solid(a, y0, z - t / 2, b, h, z + t / 2, mat, 2.5);
		for (const o of openings) {
			this.solid(o.a, o.h, z - t / 2, o.b, h, z + t / 2, mat, 2.5);
			this.vis(o.a - .12, 0, z - t / 2 - .04, o.a, o.h + .12, z + t / 2 + .04, this.M.metalDark, 1);
			this.vis(o.b, 0, z - t / 2 - .04, o.b + .12, o.h + .12, z + t / 2 + .04, this.M.metalDark, 1);
			this.vis(o.a, o.h, z - t / 2 - .04, o.b, o.h + .12, z + t / 2 + .04, this.M.metalDark, 1);
		}
	}
	wallZ(x, z0, z1, h, t, mat, openings = [], y0 = 0) {
		const segs = splitSpan(z0, z1, openings);
		for (const [a, b] of segs) this.solid(x - t / 2, y0, a, x + t / 2, h, b, mat, 2.5);
		for (const o of openings) {
			this.solid(x - t / 2, o.h, o.a, x + t / 2, h, o.b, mat, 2.5);
			this.vis(x - t / 2 - .04, 0, o.a - .12, x + t / 2 + .04, o.h + .12, o.a, this.M.metalDark, 1);
			this.vis(x - t / 2 - .04, 0, o.b, x + t / 2 + .04, o.h + .12, o.b + .12, this.M.metalDark, 1);
			this.vis(x - t / 2 - .04, o.h, o.a, x + t / 2 + .04, o.h + .12, o.b, this.M.metalDark, 1);
		}
	}
	sign(text, x, y, z, ry, w, h, opts) {
		const tex = signTexture(text, {
			bg: opts.bg,
			fg: opts.fg,
			hazard: opts.hazard,
			symbol: opts.symbol,
			border: opts.border,
			w: 512,
			h: Math.round(512 * (h / w))
		});
		const mat = new MeshStandardMaterial({
			map: tex,
			roughness: .7,
			metalness: .1
		});
		if (opts.glow) {
			mat.emissive = new Color(0xffffff);
			mat.emissiveMap = tex;
			mat.emissiveIntensity = .55;
		}
		const m = new Mesh(new PlaneGeometry(w, h), mat);
		m.position.set(x, y, z);
		m.rotation.y = ry;
		this.root.add(m);
		return m;
	}
	building(s) {
		const { x0, z0, x1, z1, h } = s;
		const M = this.M;
		const t = .3;
		this.shapes.push({
			x0,
			z0,
			x1,
			z1,
			kind: s.enterable ? "interior" : "building"
		});
		if (s.enterable) {
			const ih = s.interiorH ?? 3.4;
			const doors = s.doors ?? [];
			const op = (side) => doors.filter((d) => d.side === side).map((d) => ({
				a: d.a,
				b: d.b,
				h: d.h
			}));
			this.wallX(z0 + t / 2, x0, x1, h, t, s.wall, op("n"));
			this.wallX(z1 - t / 2, x0, x1, h, t, s.wall, op("s"));
			this.wallZ(x0 + t / 2, z0 + t, z1 - t, h, t, s.wall, op("w"));
			this.wallZ(x1 - t / 2, z0 + t, z1 - t, h, t, s.wall, op("e"));
			this.solid(x0 + t, 0, z0 + t, x1 - t, .12, z1 - t, s.floorMat ?? M.concreteDark, 3, {
				floor: true,
				shadow: false
			});
			this.solid(x0 + t, ih, z0 + t, x1 - t, ih + .25, z1 - t, s.interiorWall ?? M.plaster, 3);
			const iw = s.interiorWall ?? M.plaster;
			this.vis(x0 + t, .12, z0 + t, x1 - t, ih, z0 + t + .02, iw, 2.5, false);
			this.vis(x0 + t, .12, z1 - t - .02, x1 - t, ih, z1 - t, iw, 2.5, false);
			this.vis(x0 + t, .12, z0 + t, x0 + t + .02, ih, z1 - t, iw, 2.5, false);
			this.vis(x1 - t - .02, .12, z0 + t, x1 - t, ih, z1 - t, iw, 2.5, false);
			this.vis(x0, h, z0, x1, h + .3, z1, M.concreteDark, 3);
		} else {
			this.solid(x0, 0, z0, x1, h, z1, s.wall, 2.5);
			this.vis(x0, h, z0, x1, h + .25, z1, M.concreteDark, 3);
		}
		const pt = .25;
		this.vis(x0 - .1, h, z0 - .1, x1 + .1, h + .7, z0 + pt, s.trim ?? M.concrete, 2);
		this.vis(x0 - .1, h, z1 - pt, x1 + .1, h + .7, z1 + .1, s.trim ?? M.concrete, 2);
		this.vis(x0 - .1, h, z0, x0 + pt, h + .7, z1, s.trim ?? M.concrete, 2);
		this.vis(x1 - pt, h, z0, x1 + .1, h + .7, z1, s.trim ?? M.concrete, 2);
		this.vis(x0 - .06, 0, z0 - .06, x1 + .06, .5, z0 + .1, M.concreteDark, 2);
		this.vis(x0 - .06, 0, z1 - .1, x1 + .06, .5, z1 + .06, M.concreteDark, 2);
		this.vis(x0 - .06, 0, z0, x0 + .1, .5, z1, M.concreteDark, 2);
		this.vis(x1 - .1, 0, z0, x1 + .06, .5, z1, M.concreteDark, 2);
		if (s.windows !== false) this.windows(s);
		if (s.roofClutter) {
			const rx = (x0 + x1) / 2, rz = (z0 + z1) / 2;
			this.deco("acUnit", rx - 2, rz, 0, h);
			this.deco("acUnit", rx + 3, rz + 1.5, Math.PI / 2, h);
			this.vis(rx + 4, h, rz - 3, rx + 5.2, h + 2.2, rz - 1.8, M.metalDark, 1);
		}
		if (s.sign) {
			const sg = s.sign;
			const w = sg.w ?? 6, hh = w * .28, y = sg.y ?? 4.2;
			const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
			const off = .08;
			const [px, pz, ry] = {
				n: [
					cx,
					z0 - off,
					Math.PI
				],
				s: [
					cx,
					z1 + off,
					0
				],
				e: [
					x1 + off,
					cz,
					Math.PI / 2
				],
				w: [
					x0 - off,
					cz,
					-Math.PI / 2
				]
			}[sg.side];
			this.sign(sg.text, px, y, pz, ry, w, hh, {
				bg: sg.bg,
				fg: sg.fg,
				glow: sg.glow
			});
		}
	}
	windows(s) {
		const { x0, z0, x1, z1, h } = s;
		const floors = Math.floor((h - 1) / 3.3);
		const doors = s.doors ?? [];
		const lit = s.lit ?? .06;
		const put = (side) => {
			const along = side === "n" || side === "s";
			const a0 = along ? x0 : z0;
			const len = (along ? x1 : z1) - a0;
			const n = Math.floor((len - 1.5) / 3.2);
			if (n <= 0) return;
			const gap = len / n;
			for (let f = 0; f < floors; f++) {
				const y = 1.1 + f * 3.3;
				if (y + 1.7 > h - .4) continue;
				for (let i = 0; i < n; i++) {
					const c = a0 + gap * (i + .5);
					if (f === 0 && doors.some((d) => d.side === side && c > d.a - 1.2 && c < d.b + 1.2)) continue;
					if (f === 0 && s.enterable && this.rng.chance(.3)) continue;
					const boarded = this.rng.chance(.18);
					const mat = !boarded && this.rng.chance(lit) ? this.M.windowLit : this.M.windowFacade;
					const w = 1.4, wh = 1.7, d = .05;
					let bx0, bx1, bz0, bz1;
					if (along) {
						const z = side === "n" ? z0 - d : z1;
						bx0 = c - w / 2;
						bx1 = c + w / 2;
						bz0 = z;
						bz1 = z + d;
					} else {
						const x = side === "w" ? x0 - d : x1;
						bz0 = c - w / 2;
						bz1 = c + w / 2;
						bx0 = x;
						bx1 = x + d;
					}
					this.vis(bx0, y, bz0, bx1, y + wh, bz1, mat, 1.4, false);
					if (along) this.vis(bx0 - .1, y - .12, side === "n" ? z0 - .15 : z1, bx1 + .1, y, side === "n" ? z0 : z1 + .15, this.M.concrete, 1, false);
					else this.vis(side === "w" ? x0 - .15 : x1, y - .12, bz0 - .1, side === "w" ? x0 : x1 + .15, y, bz1 + .1, this.M.concrete, 1, false);
					if (boarded) for (let k = 0; k < 3; k++) {
						const py = y + .3 + k * .5;
						if (along) this.vis(bx0 - .1, py, side === "n" ? bz0 - .04 : bz1, bx1 + .1, py + .22, side === "n" ? bz0 : bz1 + .04, this.M.wood, 1, false);
						else this.vis(side === "w" ? bx0 - .04 : bx1, py, bz0 - .1, side === "w" ? bx0 : bx1 + .04, py + .22, bz1 + .1, this.M.wood, 1, false);
					}
				}
			}
		};
		put("n");
		put("s");
		put("e");
		put("w");
	}
	streetlight(x, z, rot, real = false) {
		this.prop("streetlight", x, z, rot);
		const [dx, dz] = rotXZ(0, 1.75, rot);
		const lx = x + dx, lz = z + dz;
		const pool = new Mesh(new PlaneGeometry(10, 10), this.M.lightPoolWarm);
		pool.rotation.x = -Math.PI / 2;
		pool.position.set(lx, .05, lz);
		this.root.add(pool);
		const g = new Sprite(this.M.glowWarm);
		g.position.set(lx, 6.9, lz);
		g.scale.set(2.4, 2.4, 1);
		this.root.add(g);
		if (real) this.addLight(0xffb070, 22, 20, lx, 6.5, lz, "steady");
	}
	addLight(color, intensity, dist, x, y, z, mode) {
		intensity *= 4;
		const l = new PointLight(color, intensity, dist * 1.3, 1.6);
		l.position.set(x, y, z);
		this.root.add(l);
		this.lights.push({
			light: l,
			base: intensity,
			mode,
			phase: this.rng.range(0, 10)
		});
		return l;
	}
	beacon(x, y, z, mat, size = 1.6) {
		const s = new Sprite(mat.clone());
		s.position.set(x, y, z);
		s.scale.set(size, size, 1);
		s.userData.phase = this.rng.range(0, 6);
		this.root.add(s);
		this.beacons.push(s);
		return s;
	}
	buildGround() {
		const M = this.M;
		this.quad(-90, -130, 90, 120, 0, M.concreteDark, 6);
		const road = (x0, z0, x1, z1) => {
			this.quad(x0, z0, x1, z1, .015, M.asphalt, 7);
			this.shapes.push({
				x0,
				z0,
				x1,
				z1,
				kind: "road"
			});
		};
		road(-7, -27, 7, 100);
		road(-70, 58, 70, 70);
		road(-69, -24, 69, -13);
		road(-66, 31, 7, 37.5);
		for (let z = -25; z < 98; z += 6) {
			if (z > 56 && z < 72) continue;
			this.quad(-.1, z, .1, z + 3, .025, M.laneYellow, 1);
		}
		for (let x = -68; x < 68; x += 6) {
			if (x > -9 && x < 9) continue;
			this.quad(x, 63.9, x + 3, 64.1, .025, M.laneLine, 1);
		}
		for (let x = -66; x < 66; x += 6) {
			if (x > -9 && x < 9) continue;
			this.quad(x, -18.6, x + 3, -18.4, .025, M.laneLine, 1);
		}
		for (let i = 0; i < 7; i++) {
			const x = -6 + i * 2;
			this.quad(x, 71.2, x + 1, 74, .025, M.laneLine, 1);
			this.quad(x, 54, x + 1, 56.8, .025, M.laneLine, 1);
		}
		const walk = (x0, z0, x1, z1) => {
			this.solid(x0, 0, z0, x1, .15, z1, M.sidewalk, 3, {
				floor: true,
				shadow: false
			});
			this.vis(x0, 0, z0, x1, .16, z0 + .12, M.concrete, 1, false);
			this.shapes.push({
				x0,
				z0,
				x1,
				z1,
				kind: "sidewalk"
			});
		};
		walk(-12, 73, -7, 99);
		walk(7, 73, 12, 99);
		walk(-70, 70, -12, 73);
		walk(12, 70, 69, 73);
		walk(-69, 55, -7, 58);
		walk(7, 55, 69, 58);
		walk(-12, 40, -7, 55);
		walk(7, 38, 12, 55);
		for (const [x, z, w, d] of [
			[
				-3,
				80,
				2.6,
				1.6
			],
			[
				4,
				66,
				3.4,
				1.8
			],
			[
				-5,
				40,
				2.2,
				1.4
			],
			[
				2,
				20,
				3,
				2
			],
			[
				-2,
				-6,
				3.6,
				2.2
			],
			[
				20,
				62,
				4,
				2
			],
			[
				-40,
				64,
				3,
				1.5
			],
			[
				-20,
				-18,
				4,
				2.5
			],
			[
				30,
				-20,
				3,
				1.8
			],
			[
				-4,
				-40,
				3,
				2
			],
			[
				18,
				-70,
				3.5,
				2.2
			],
			[
				45,
				48,
				3,
				1.6
			],
			[
				-30,
				34,
				3,
				1.6
			]
		]) {
			const m = new Mesh(new CircleGeometry(1, 20), M.puddle);
			m.rotation.x = -Math.PI / 2;
			m.position.set(x, .03, z);
			m.scale.set(w, d, 1);
			m.rotation.z = this.rng.range(0, 3);
			this.root.add(m);
		}
	}
	buildBoundary() {
		const M = this.M;
		const H = 6;
		this.solid(-71, 0, 99.2, 71, H, 101, M.concreteDark, 3);
		this.solid(-71, 0, -111, 71, H, -109.2, M.concreteDark, 3);
		this.solid(-71, 0, -111, -69.2, H, 101, M.concreteDark, 3);
		this.solid(69.2, 0, -111, 71, H, 101, M.concreteDark, 3);
		this.shapes.push({
			x0: -71,
			z0: 99.2,
			x1: 71,
			z1: 101,
			kind: "wall"
		}, {
			x0: -71,
			z0: -111,
			x1: 71,
			z1: -109.2,
			kind: "wall"
		}, {
			x0: -71,
			z0: -111,
			x1: -69.2,
			z1: 101,
			kind: "wall"
		}, {
			x0: 69.2,
			z0: -111,
			x1: 71,
			z1: 101,
			kind: "wall"
		});
		const fenceTop = (ax, az, bx, bz) => {
			const len = Math.hypot(bx - ax, bz - az);
			const n = Math.floor(len / 3);
			for (let i = 0; i < n; i++) {
				const t = (i + .5) / n;
				this.deco("fencePanel", ax + (bx - ax) * t, az + (bz - az) * t, Math.abs(bx - ax) > 1 ? 0 : Math.PI / 2, H);
			}
		};
		fenceTop(-69, 100, 69, 100);
		fenceTop(-69, -110, 69, -110);
		fenceTop(-70, -108, -70, 98);
		fenceTop(70, -108, 70, 98);
		const qs = ["QUARANTINE ZONE", "NO ENTRY - LETHAL FORCE AUTHORISED"];
		for (const z of [
			-80,
			-40,
			10,
			45,
			85
		]) {
			this.sign(qs, -69.15, 3, z, Math.PI / 2, 4, 1.4, {
				bg: "#c9a227",
				fg: "#111",
				hazard: true
			});
			this.sign(qs, 69.15, 3, z + 7, -Math.PI / 2, 4, 1.4, {
				bg: "#c9a227",
				fg: "#111",
				hazard: true
			});
		}
		for (const s of [-1, 1]) {
			const x = s * 66;
			this.prop("rubbleBig", x - s * .5, 61, 1);
			this.prop("container1", x, 66.5, 0);
			this.prop("jersey", x - s * 4.5, 60, 1);
			this.prop("jersey", x - s * 4.5, 63.4, 1);
			this.prop("hedgehog", x - s * 7, 68, 0);
			this.deco("rubble", x - s * 5, 68.5, .7);
		}
		for (const s of [-1, 1]) {
			this.prop("rubbleBig", s * 65.5, -18.5, 1);
			this.prop("jersey", s * 61, -22, 1);
			this.prop("hedgehog", s * 61, -15, 0);
		}
		this.solid(-8, 0, 98.6, 8, 5, 99.2, M.metalDark, 2);
		for (let i = 0; i < 8; i++) this.vis(-7.6 + i * 2, .3, 98.4, -7.2 + i * 2, 4.8, 98.6, M.hazardYellow, 1);
		this.sign(["QUARANTINE CHECKPOINT 7", "JOINT TASK FORCE ARGUS"], 0, 4.1, 98.35, Math.PI, 7, 1.6, {
			bg: "#1b1f1c",
			fg: "#e8e2cf",
			border: "#c9a227"
		});
	}
	buildLowDistrict() {
		const M = this.M;
		this.building({
			x0: -28,
			z0: 76,
			x1: -12,
			z1: 92,
			h: 7.5,
			wall: M.brick,
			trim: M.concrete,
			enterable: true,
			interiorH: 3.4,
			doors: [{
				side: "e",
				a: 82,
				b: 84.6,
				h: 2.6
			}, {
				side: "n",
				a: -21,
				b: -19,
				h: 2.5
			}],
			sign: {
				text: ["PHARMACY", "24 HR"],
				side: "e",
				bg: "#1c3b2f",
				fg: "#7dffb0",
				y: 3.3,
				w: 5,
				glow: true
			},
			lit: .1,
			roofClutter: true
		});
		this.prop("shelf", -24, 80, 0);
		this.prop("shelf", -24, 84, 0);
		this.prop("shelf", -18, 80, 0);
		this.prop("counter", -16, 88.5, 0);
		this.prop("shelf", -26.9, 88, 1);
		this.deco("trash", -19, 85, 1);
		this.deco("crateSmall", -21.5, 88.5, .4);
		this.addLight(0xffc890, 9, 12, -20, 3, 84, "flicker");
		this.building({
			x0: 12,
			z0: 76,
			x1: 30,
			z1: 94,
			h: 6.5,
			wall: M.plasterBlue,
			trim: M.concreteDark,
			enterable: true,
			interiorH: 4.2,
			doors: [{
				side: "w",
				a: 80,
				b: 88,
				h: 3.6
			}, {
				side: "n",
				a: 24,
				b: 26,
				h: 2.4
			}],
			sign: {
				text: ["MERIDIAN AUTO", "REPAIR · TIRES"],
				side: "w",
				bg: "#2a2d31",
				fg: "#f0b04a",
				y: 4.8,
				w: 6
			},
			lit: .05
		});
		this.solid(24, 1.25, 75.95, 26, 2.4, 76.35, M.corrugated, 1, { surface: "metal" });
		this.vis(23.9, 1.2, 75.8, 26.1, 1.3, 75.95, M.metalDark, 1);
		this.prop("sedan2", 20, 85, 0);
		this.prop("locker", 29.2, 80, 3);
		this.prop("locker", 29.2, 81, 3);
		this.prop("bench", 16, 92.5, 0);
		this.prop("barrel", 28.5, 92.5, 0);
		this.deco("spool", 26, 88, 0);
		this.building({
			x0: -64,
			z0: 76,
			x1: -32,
			z1: 98,
			h: 12,
			wall: M.brickDark,
			trim: M.concrete,
			lit: .08,
			roofClutter: true
		});
		this.building({
			x0: 36,
			z0: 78,
			x1: 66,
			z1: 98,
			h: 10,
			wall: M.plaster,
			trim: M.concreteDark,
			lit: .07,
			roofClutter: true,
			sign: {
				text: ["HOTEL VANTAGE"],
				side: "w",
				bg: "#401d1d",
				fg: "#ffcf8a",
				y: 7,
				w: 7,
				glow: true
			}
		});
		this.building({
			x0: -64,
			z0: 40,
			x1: -42,
			z1: 54,
			h: 9,
			wall: M.brick,
			trim: M.concrete,
			lit: .05
		});
		this.building({
			x0: -36,
			z0: 40,
			x1: -12,
			z1: 54,
			h: 11,
			wall: M.plaster,
			trim: M.concreteDark,
			lit: .08,
			roofClutter: true,
			sign: {
				text: ["CIVIC RECORDS"],
				side: "s",
				bg: "#23282c",
				fg: "#d8d4c8",
				y: 4.5,
				w: 6
			}
		});
		this.prop("humvee", -4, 87, 0);
		this.prop("truck", 5.5, 93.5, 2);
		this.prop("tent", -8.5, 95, 0);
		this.prop("sandbags", -3, 80.5, 0);
		this.prop("sandbags", -1, 80.5, 0);
		this.prop("sandbags", 3, 80.5, 0);
		this.prop("sandbags", 5, 80.5, 0);
		this.prop("sandbags", -5.3, 81.5, 1);
		this.prop("crate", 9.5, 91.5, 0);
		this.prop("crateSmall", 10, 85, 1);
		this.prop("crateSmall", 8.2, 97.5, 0);
		this.prop("floodlight", -3.5, 96.8, 0);
		this.prop("generator", 1.5, 97.5, 0);
		this.addLight(0xd8e6ff, 28, 28, -6, 7, 93, "steady");
		const flood = new Mesh(new PlaneGeometry(16, 16), M.lightPoolCold);
		flood.rotation.x = -Math.PI / 2;
		flood.position.set(-4, .05, 88);
		this.root.add(flood);
		this.prop("jersey", -4.5, 77.5, 0);
		this.prop("jersey", 4.5, 77.5, 0);
		this.streetlight(-8.2, 84, 1, false);
		this.streetlight(8.2, 71.8, 3, true);
		this.streetlight(-8.2, 48, 1);
		this.streetlight(8.2, 26, 3);
		this.streetlight(-8.2, 6, 1, true);
		this.streetlight(-30, 71.5, 2);
		this.streetlight(34, 56.5, 0);
		this.streetlight(-52, 56.5, 0);
		this.streetlight(56, 71.5, 2);
		this.prop("sedan0", -4, 66, 1);
		this.prop("sedanBurnt", 3.5, 60.5, 0);
		this.prop("sedan1", -24, 61, 1);
		this.prop("van", 22, 67, 1);
		this.prop("sedan3", 44, 60.5, 1);
		this.prop("sedanBurnt", -46, 66, 1);
		this.prop("sedan2", 4.5, 45, 0);
		this.prop("sedan0", -4.5, 29, 2);
		this.prop("sedanBurnt", 3.8, 8, 0);
		this.prop("dumpster", -31, 94, 1);
		this.prop("dumpster", -39, 43, 1);
		this.prop("dumpster", 33, 80, 1);
		this.deco("trash", -30.5, 90, .4);
		this.deco("trash", 32.5, 88, 2);
		this.deco("trash", -10.8, 76, 1);
		this.deco("trash", 10.8, 60, 2);
		this.deco("trash", -38, 50, .2);
		this.deco("trash", 10.5, 40, 1.5);
		this.prop("pole", -11.2, 56.5, 0);
		this.prop("pole", 11.2, 42, 0);
		this.prop("pole", -11.2, 20, 0);
		this.prop("barrier", -3, 72, 0);
		this.prop("barrier", 36, 64, 1);
		this.prop("cone", -1, 58.5, 0);
		this.deco("cone", 1.2, 57.8, .4);
		this.deco("cone", 5.6, 71.2, 0);
		this.prop("rubble", -18, 64.5, 0);
		this.prop("rubble", 50, 66.5, 1);
		this.prop("sandbags", 12, 57, 0);
		this.prop("sandbags", 14, 57, 0);
		this.cables([
			[
				-11.2,
				8.8,
				56.5
			],
			[
				11.2,
				8.8,
				42
			],
			[
				-11.2,
				8.8,
				20
			]
		]);
	}
	cables(pts) {
		const verts = [];
		for (let i = 0; i < pts.length - 1; i++) for (const off of [-.9, .9]) {
			const a = pts[i], b = pts[i + 1];
			for (let s = 0; s < 16; s++) {
				const t0 = s / 16, t1 = (s + 1) / 16;
				const sag = (t) => -Math.sin(t * Math.PI) * 1.4;
				verts.push(a[0] + (b[0] - a[0]) * t0 + off, a[1] + sag(t0), a[2] + (b[2] - a[2]) * t0);
				verts.push(a[0] + (b[0] - a[0]) * t1 + off, a[1] + sag(t1), a[2] + (b[2] - a[2]) * t1);
			}
		}
		const g = new BufferGeometry();
		g.setAttribute("position", new Float32BufferAttribute(verts, 3));
		this.root.add(new LineSegments(g, this.M.cable));
	}
	buildDepot() {
		const M = this.M;
		this.building({
			x0: -60,
			z0: -8,
			x1: -20,
			z1: 26,
			h: 10,
			wall: M.corrugated,
			trim: M.metalDark,
			enterable: true,
			interiorH: 8.6,
			doors: [
				{
					side: "e",
					a: 4,
					b: 12,
					h: 5.2
				},
				{
					side: "n",
					a: -42,
					b: -39.6,
					h: 2.5
				},
				{
					side: "s",
					a: -32,
					b: -29.6,
					h: 2.5
				}
			],
			windows: false,
			interiorWall: M.corrugatedGreen,
			floorMat: M.concrete,
			sign: {
				text: ["KESSLER FREIGHT", "DEPOT 4"],
				side: "e",
				bg: "#1e2a36",
				fg: "#e3e0d6",
				y: 7.2,
				w: 9
			}
		});
		this.vis(-19.9, 5.2, 3.8, -19.5, 6.2, 12.2, M.corrugated, 1);
		this.vis(-19.9, 0, 3.6, -19.4, 5.4, 4, M.hazardYellow, 1);
		this.vis(-19.9, 0, 12, -19.4, 5.4, 12.4, M.hazardYellow, 1);
		for (let x = -54; x <= -26; x += 7) this.vis(x - .2, 8.3, -4, x + .2, 8.4, 22, M.lampCold, 1, false);
		this.addLight(0xc8dcff, 40, 34, -44, 7.5, 5, "steady");
		this.addLight(0xc8dcff, 30, 28, -30, 7.5, 16, "steady");
		this.prop("rack", -50, 1.6, 0);
		this.prop("rack", -42, 1.6, 0);
		this.prop("rack", -34, 1.6, 0);
		this.prop("rack", -50, 10.6, 0);
		this.prop("rack", -42, 10.6, 0);
		this.prop("rack", -46, 18.6, 0);
		this.prop("rack", -38, 18.6, 0);
		this.prop("rack", -30, 18.6, 0);
		this.prop("forklift", -26, 17, 1);
		this.prop("pallets", -25, -4, 0);
		this.prop("pallets", -27, -5.8, 0);
		this.prop("crate", -23.2, -6, 0);
		this.prop("pallets", -56, 22.5, 0);
		this.prop("barrel", -57.5, 24.5, 0);
		this.prop("barrel", -58.5, 23.7, 0);
		this.prop("bench", -58.5, 6.5, 1);
		this.prop("locker", -59.2, 17.5, 1);
		this.prop("locker", -59.2, 18.5, 1);
		this.solid(-58, 0, 26, -40, 1.2, 30.5, M.concrete, 2, { floor: true });
		for (let i = 0; i < 3; i++) this.solid(-40 + i * .8, 0, 26.6, -40 + (i + 1) * .8, 1.2 - .3 * (i + 1), 29.6, M.concrete, 1, { floor: true });
		this.vis(-58, 1.2, 30.2, -40, 1.26, 30.5, M.hazardYellow, 1);
		for (const x of [
			-55,
			-49,
			-43
		]) {
			this.vis(x - 1.8, 1.2, 25.8, x + 1.8, 4.6, 26, M.corrugated, 1);
			this.vis(x - 1.9, .3, 30.5, x - 1.5, 1, 30.8, M.rubber, 1);
			this.vis(x + 1.5, .3, 30.5, x + 1.9, 1, 30.8, M.rubber, 1);
		}
		this.solid(-58, 1.2, 26, -57.8, 2.2, 30.5, M.hazardYellow, 1, { surface: "metal" });
		this.shapes.push({
			x0: -58,
			z0: 26,
			x1: -40,
			z1: 30.5,
			kind: "prop"
		});
		this.prop("truck", -50, 34.9, 0);
		this.prop("crateSmall", -46, 27.5, 0, 1.2);
		this.prop("pallets", -44, 28, 0, 1.2);
		this.prop("sedan1", -30, 34, 1);
		this.shapes.push({
			x0: 12,
			z0: -10,
			x1: 66,
			z1: 28,
			kind: "yard"
		});
		this.quad(12, -12, 69, 29, .012, M.dirt, 6);
		const c = (n, x, z, rot, stack = 1) => {
			this.prop(`container${n}`, x, z, rot, 0, true);
			if (stack > 1) this.prop(`container${(n + 2) % 6}`, x, z, rot, 2.6);
		};
		c(0, 19, -6, 1, 1);
		c(1, 25.2, -6, 1, 2);
		c(3, 47, -6, 1, 1);
		c(4, 53.2, -6, 1, 2);
		c(2, 18.5, 23.5, 1, 2);
		c(5, 24.7, 23.5, 1, 1);
		c(0, 50, 23.5, 1, 1);
		c(1, 56.2, 23.5, 1, 2);
		c(3, 62.4, 23.5, 1, 1);
		c(4, 63, 2, 0, 2);
		c(2, 63, 11, 0, 1);
		c(5, 28, 8, 0, 1);
		c(3, 52, 12, 0, 2);
		c(1, 35.5, 17, 1, 1);
		for (const [x, z] of [
			[30, -1],
			[30, 17],
			[50, -1],
			[50, 17]
		]) this.solid(x - .5, 0, z - .5, x + .5, 13, z + .5, M.hazardYellow, 2, { surface: "metal" });
		this.vis(29.5, 13, -1.5, 30.5, 14.2, 17.5, M.hazardYellow, 2);
		this.vis(49.5, 13, -1.5, 50.5, 14.2, 17.5, M.hazardYellow, 2);
		this.vis(29, 14.2, 3, 51, 15.4, 5, M.hazardYellow, 2);
		this.vis(29, 14.2, 11, 51, 15.4, 13, M.hazardYellow, 2);
		this.vis(37, 12.5, 2.6, 41, 14.2, 5.4, M.metalDark, 1);
		this.beacon(30, 15.8, 4, M.glowRed, 1.2);
		this.beacon(50, 15.8, 12, M.glowRed, 1.2);
		const T = this.poi.transmitter;
		this.solid(T.x - 3, 0, T.z - 3, T.x + 3, .3, T.z + 3, M.concrete, 2, {
			floor: true,
			shadow: false
		});
		this.solid(T.x - .6, .3, T.z - .6, T.x + .6, 16, T.z + .6, M.metalDark, 1, { surface: "metal" });
		for (let y = 1.3; y < 16; y += 1.4) this.vis(T.x - .75, y, T.z - .75, T.x + .75, y + .08, T.z + .75, M.steel, 1);
		this.vis(T.x - .05, 16, T.z - .05, T.x + .05, 19, T.z + .05, M.steel, 1);
		for (const [dx, dz] of [
			[1, 0],
			[-1, 0],
			[0, 1]
		]) this.vis(T.x + dx * .6 - .35, 12, T.z + dz * .6 - .35, T.x + dx * .6 + .35, 13.4, T.z + dz * .6 + .35, M.white, 1);
		this.prop("generator", T.x + 2.6, T.z - 1.4, 1, .3);
		this.solid(T.x - 2.4, .3, T.z + 1.2, T.x - 1.2, 1.5, T.z + 2.2, M.olive, 1, { surface: "metal" });
		this.vis(T.x - 2.3, 1.1, T.z + 2.21, T.x - 1.3, 1.4, T.z + 2.24, M.screenAmber, 1, false);
		this.transmitterBeacon = this.beacon(T.x, 19.3, T.z, M.glowRed, 2.2);
		this.addLight(16724e3, 10, 18, T.x, 4, T.z, "pulse");
		const ring = new Mesh(new PlaneGeometry(18, 18), new MeshBasicMaterial({
			map: M.tex.ring,
			color: 0xffa040,
			transparent: true,
			opacity: .5,
			depthWrite: false,
			blending: 2
		}));
		ring.rotation.x = -Math.PI / 2;
		ring.position.set(T.x, .35, T.z);
		ring.visible = false;
		this.root.add(ring);
		this.defenseRing = ring;
		this.sign(["UPLINK RELAY 03", "ARGUS SIGNALS"], T.x - 1.8, 2.4, T.z + 2.25, 0, 1.8, .6, {
			bg: "#20262a",
			fg: "#ffb34d"
		});
		this.prop("forklift", 40, 20, 0);
		this.prop("spool", 22, 14, 0);
		this.prop("spool", 45, 0, 1);
		this.prop("pallets", 58, -1, 0);
		this.prop("barrel", 36, -2.5, 0);
		this.prop("barrel", 36.8, -1.8, 0);
		this.prop("floodlight", 16, -1, 1);
		this.prop("crate", 57, 17, 0);
		this.prop("crate", 58.3, 17.5, 0);
		this.prop("jersey", 14, 30, 0);
		this.prop("jersey", 60, 30, 0);
		for (let x = 18; x < 58; x += 3) if (x < 34 || x > 44) this.prop("fencePanel", x, 30.5, 0);
		this.shapes.push({
			x0: 16.5,
			z0: 30.4,
			x1: 33.5,
			z1: 30.6,
			kind: "fence"
		}, {
			x0: 44.5,
			z0: 30.4,
			x1: 57.5,
			z1: 30.6,
			kind: "fence"
		});
		this.prop("sedanBurnt", -30, -20, 1);
		this.prop("truck", 26, -18.5, 1);
		this.prop("barrier", -48, -15, 0);
		this.prop("sedan3", 52, -21, 1);
		this.prop("rubble", -10, -14.5, 0);
		this.streetlight(-24, -12.4, 0);
		this.streetlight(40, -12.4, 0);
	}
	buildCompound() {
		const M = this.M;
		const wz0 = -27, wz1 = -26;
		const H = 4.6;
		this.solid(-69.2, 0, wz0, -6, H, wz1, M.concrete, 2);
		this.solid(6, 0, wz0, 44, H, wz1, M.concrete, 2);
		this.solid(50, 0, wz0, 69.2, H, wz1, M.concrete, 2);
		this.shapes.push({
			x0: -69.2,
			z0: wz0,
			x1: -6,
			z1: wz1,
			kind: "wall"
		}, {
			x0: 6,
			z0: wz0,
			x1: 44,
			z1: wz1,
			kind: "wall"
		}, {
			x0: 50,
			z0: wz0,
			x1: 69.2,
			z1: wz1,
			kind: "wall"
		});
		for (let x = -67.5; x < 68; x += 3) {
			if (x > -7 && x < 7 || x > 43 && x < 51) continue;
			this.deco("fencePanel", x, -26.5, 0, H);
		}
		const coils = new InstancedMesh(new TorusGeometry(.35, .02, 4, 10), M.steel, 180);
		let ci = 0;
		const tmp = new Object3D();
		for (let x = -68; x < 68 && ci < 180; x += .8) {
			if (x > -6 && x < 6 || x > 44 && x < 50) continue;
			tmp.position.set(x, 7.3999999999999995, -26.5);
			tmp.rotation.set(0, Math.PI / 2, 0);
			tmp.updateMatrix();
			coils.setMatrixAt(ci++, tmp.matrix);
		}
		coils.count = ci;
		this.root.add(coils);
		this.prop("rubble", 43, -24, 0);
		this.prop("rubble", 51, -29, 1);
		this.deco("rubble", 47, -26.5, .4);
		this.vis(44, 0, -27.3, 45.2, 2.2, -25.8, M.concreteDark, 1);
		this.vis(48.8, 0, -27.2, 50, 3, -25.7, M.concreteDark, 1);
		this.solid(6.5, 0, -32, 9.5, 2.8, -29, M.white, 2);
		this.vis(6.4, 2.8, -32.1, 9.6, 3, -28.9, M.metalDark, 1);
		this.vis(6.45, 1.2, -31, 6.5, 2.2, -29.6, M.glass, 1, false);
		this.vis(-6, 1, -26.6, .5, 1.12, -26.4, M.red, 1);
		this.vis(-.5, 1, -26.6, 0, 1.12, -26.4, M.white, 1);
		this.solid(-6.4, 0, -26.8, -5.8, 1.2, -26.2, M.metalDark, 1);
		this.solid(5.8, 0, -26.8, 6.4, 1.2, -26.2, M.metalDark, 1);
		this.sign(["HALCYON BIOTECHNICA", "RESTRICTED · BIOHAZARD LEVEL 4"], 0, 5.2, -25.9, 0, 9, 1.8, {
			bg: "#e6e6e0",
			fg: "#8a1a14",
			symbol: "bio"
		});
		this.vis(-6, 4.3, -26.8, 6, 6.2, -26.2, M.metalDark, 1);
		for (const x of [
			-30,
			25,
			60
		]) this.sign(["BIOHAZARD", "CONTAMINATION BEYOND"], x, 2.5, -25.95, 0, 3, 1.2, {
			bg: "#c9a227",
			fg: "#111",
			symbol: "bio"
		});
		this.shapes.push({
			x0: -69,
			z0: -109,
			x1: 69,
			z1: -27,
			kind: "compound"
		});
		this.quad(-69, -109, 69, -27, .012, M.concrete, 5);
		this.quad(-5, -70, 5, -27, .02, M.asphalt, 7);
		const R = this.poi.reactor;
		const tower = new Group();
		tower.position.set(R.x, 0, R.z);
		const shell = new Mesh(new CylinderGeometry(7.2, 9, 26, 32, 1, true), M.concreteDark);
		shell.position.y = 13;
		shell.castShadow = shell.receiveShadow = true;
		tower.add(shell);
		const cap = new Mesh(new CylinderGeometry(7.4, 7.4, 1.2, 32), M.metalDark);
		cap.position.y = 26.4;
		tower.add(cap);
		for (let i = 0; i < 6; i++) {
			const ring = new Mesh(new CylinderGeometry(9.15 - i * .33, 9.15 - i * .33, .4, 32, 1, true), M.metalDark);
			ring.position.y = 2.2 + i * 4.2;
			tower.add(ring);
		}
		for (let i = 0; i < 8; i++) {
			const a = i / 8 * Math.PI * 2;
			const v = new Mesh(new BoxGeometry(1.6, .9, .2), M.toxicGlow);
			v.position.set(Math.cos(a) * 8.85, 3.5, Math.sin(a) * 8.85);
			v.lookAt(Math.cos(a) * 20, 3.5, Math.sin(a) * 20);
			tower.add(v);
			const band = new Mesh(new BoxGeometry(1.2, .3, .2), M.toxicGlow);
			band.position.set(Math.cos(a) * 7.5, 22, Math.sin(a) * 7.5);
			band.lookAt(Math.cos(a) * 20, 22, Math.sin(a) * 20);
			tower.add(band);
		}
		const ladder = new Mesh(new BoxGeometry(.8, 24, .3), M.steel);
		ladder.position.set(0, 13, 8.4);
		ladder.rotation.x = -.075;
		tower.add(ladder);
		this.root.add(tower);
		this.beacon(R.x, 27.8, R.z, M.glowRed, 3.5);
		this.beacon(R.x + 7, 26.5, R.z, M.glowRed, 1.6);
		this.beacon(R.x - 7, 26.5, R.z, M.glowRed, 1.6);
		const toxicPool = new Mesh(new PlaneGeometry(34, 34), M.lightPoolToxic);
		toxicPool.rotation.x = -Math.PI / 2;
		toxicPool.position.set(R.x, .06, R.z);
		this.root.add(toxicPool);
		this.addLight(7012170, 30, 34, R.x, 5, R.z + 12, "pulse");
		this.world.add(R.x - 9, 0, R.z - 3.7, R.x + 9, 26, R.z + 3.7, { surface: "concrete" });
		this.world.add(R.x - 3.7, 0, R.z - 9, R.x + 3.7, 26, R.z + 9, { surface: "concrete" });
		this.world.add(R.x - 6.5, 0, R.z - 6.5, R.x + 6.5, 26, R.z + 6.5, { surface: "concrete" });
		this.shapes.push({
			x0: R.x - 9,
			z0: R.z - 9,
			x1: R.x + 9,
			z1: R.z + 9,
			kind: "building"
		});
		this.prop("pipeRack", -14, -63, 1);
		this.prop("pipeRack", -20, -58.5, 0);
		this.prop("pipeRack", -26, -58.5, 0);
		this.vis(-29.5, 5.35, -59.1, -9, 5.8, -58.6, M.steel, 1);
		this.building({
			x0: -58,
			z0: -68,
			x1: -30,
			z1: -44,
			h: 7.5,
			wall: M.white,
			trim: M.metalDark,
			enterable: true,
			interiorH: 3.6,
			doors: [
				{
					side: "e",
					a: -57,
					b: -54.4,
					h: 2.6
				},
				{
					side: "s",
					a: -47,
					b: -44.4,
					h: 2.6
				},
				{
					side: "n",
					a: -40,
					b: -37.6,
					h: 2.6
				}
			],
			interiorWall: M.white,
			floorMat: M.metal,
			lit: .12,
			sign: {
				text: ["HALCYON LAB B", "VECTOR ANALYSIS"],
				side: "s",
				bg: "#dfe3e3",
				fg: "#1d3a4a",
				y: 4.3,
				w: 6
			}
		});
		this.wallZ(-44, -67.7, -44.3, 3.6, .2, M.white, [{
			a: -59,
			b: -56.6,
			h: 2.4
		}, {
			a: -51,
			b: -49,
			h: 2.4
		}]);
		this.prop("labTable", -52, -64, 0);
		this.prop("labTable", -52, -60, 0);
		this.prop("labTable", -37, -64, 0);
		this.prop("tube", -35, -48.5, 0);
		this.prop("tube", -38, -48.5, 0);
		this.prop("tube", -41, -48.5, 0);
		this.prop("desk", -33, -60, 1);
		this.prop("locker", -57.2, -47, 1);
		this.prop("locker", -57.2, -48, 1);
		this.prop("shelf", -48.5, -66.9, 0);
		this.addLight(0x9affc0, 8, 14, -44, 3, -56, "flicker");
		this.prop("deconTent", 24, -40, 0);
		this.prop("deconTent", 31, -40, 0);
		this.prop("humvee", 16, -48, 0);
		this.prop("sandbags", 20, -34, 0);
		this.prop("sandbags", 22, -34, 0);
		this.prop("hazBarrel", 28, -46, 0);
		this.prop("hazBarrel", 28.7, -46.6, 0);
		this.prop("hazBarrel", 27.4, -46.8, 0);
		this.prop("floodlight", -20, -38, 3);
		this.prop("floodlight", 26, -96, 0);
		this.prop("crateSmall", 34, -46, 0);
		this.prop("crateSmall", 35, -45, 1);
		const wreck = new Group();
		wreck.position.set(42, 0, -82);
		wreck.rotation.set(.12, .6, -.3);
		const body = new Mesh(new CapsuleGeometry(1.4, 4.2, 4, 10), M.burnt);
		body.rotation.x = Math.PI / 2;
		body.position.y = 1.4;
		body.castShadow = true;
		wreck.add(body);
		const boom = new Mesh(new CylinderGeometry(.35, .6, 5, 8), M.burnt);
		boom.rotation.x = Math.PI / 2 - .2;
		boom.position.set(0, 1.9, -5);
		boom.castShadow = true;
		wreck.add(boom);
		for (let i = 0; i < 3; i++) {
			const blade = new Mesh(new BoxGeometry(.4, .06, 5.5), M.metalDark);
			blade.position.set(0, 3, 0);
			blade.rotation.set(.2 * i, i * 2.1, .3);
			blade.castShadow = true;
			wreck.add(blade);
		}
		this.root.add(wreck);
		this.world.add(39.5, 0, -85, 45, 2.6, -79, { surface: "metal" });
		this.world.add(38, 0, -88, 41, 2.6, -85, { surface: "metal" });
		this.shapes.push({
			x0: 38,
			z0: -88,
			x1: 45,
			z1: -79,
			kind: "prop"
		});
		const fire = new Sprite(M.glowWarm.clone());
		fire.position.set(42, 1.5, -82);
		fire.scale.set(4, 4, 1);
		this.root.add(fire);
		this.beacons.push(fire);
		fire.userData.phase = 0;
		fire.userData.fire = true;
		this.prop("container2", -50, -95, 1, 0, true);
		this.prop("container5", -43.8, -95, 1, 0, true);
		this.prop("container0", -50, -95, 1, 2.6);
		this.prop("container4", 54, -60, 0, 0, true);
		this.prop("container1", 54, -52, 0, 0, true);
		this.building({
			x0: -20,
			z0: -104,
			x1: -2,
			z1: -92,
			h: 5,
			wall: M.concreteDark,
			trim: M.metalDark,
			windows: false,
			sign: {
				text: ["COLD STORAGE", "AUTHORISED PERSONNEL"],
				side: "s",
				bg: "#3a3f44",
				fg: "#e0e0da",
				y: 3.2,
				w: 5
			}
		});
		for (const [x, z] of [
			[-12, -88],
			[-10.8, -88.6],
			[12, -95],
			[13, -94.2],
			[48, -40],
			[-60, -34],
			[-59.2, -34.8],
			[58, -100]
		]) this.prop("hazBarrel", x, z, 0);
		for (const [x, z, s] of [
			[
				-11,
				-86.5,
				3
			],
			[
				12.5,
				-93,
				4
			],
			[
				47.5,
				-42,
				3.5
			],
			[
				30,
				-60,
				5
			],
			[
				-24,
				-80,
				4
			]
		]) {
			const g = new Mesh(new CircleGeometry(1, 20), new MeshBasicMaterial({
				color: 3866426,
				transparent: true,
				opacity: .35,
				blending: 2,
				depthWrite: false
			}));
			g.rotation.x = -Math.PI / 2;
			g.position.set(x, .035, z);
			g.scale.set(s, s * .7, 1);
			this.root.add(g);
		}
		this.prop("jersey", -30, -34, 0);
		this.prop("jersey", -33, -34, 0);
		this.prop("hedgehog", 8, -40, 0);
		this.prop("hedgehog", -10, -46, 0);
		this.prop("truck", -8, -34, 1);
		this.prop("sedanBurnt", 60, -80, 0);
		this.prop("rubble", 20, -100, 0);
		this.prop("rubble", -64, -70, 1);
		this.prop("barrier", 36, -64, 0);
		this.prop("barrier", 40, -64, 0);
		const n = 400;
		const pos = new Float32Array(n * 3);
		this.sporeBase = new Float32Array(n * 4);
		for (let i = 0; i < n; i++) {
			const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(9, 38);
			this.sporeBase[i * 4] = R.x + Math.cos(a) * r;
			this.sporeBase[i * 4 + 1] = this.rng.range(.3, 9);
			this.sporeBase[i * 4 + 2] = R.z + Math.sin(a) * r;
			this.sporeBase[i * 4 + 3] = this.rng.range(0, 10);
		}
		const sg = new BufferGeometry();
		sg.setAttribute("position", new BufferAttribute(pos, 3));
		this.spores = new Points(sg, new PointsMaterial({
			color: 0x9aff6a,
			size: .14,
			map: M.tex.glow,
			transparent: true,
			opacity: .8,
			blending: 2,
			depthWrite: false
		}));
		this.spores.frustumCulled = false;
		this.root.add(this.spores);
	}
	buildLZ() {
		const M = this.M;
		const L = this.poi.lzPad;
		this.shapes.push({
			x0: 14,
			z0: 38,
			x1: 64,
			z1: 54,
			kind: "lot"
		});
		this.quad(14, 38, 64, 54, .018, M.asphalt, 7);
		for (let x = 16; x < 62; x += 3) {
			if (x > 30 && x < 52) continue;
			this.quad(x, 38.5, x + .12, 43, .026, M.laneLine, 1);
			this.quad(x, 49, x + .12, 53.5, .026, M.laneLine, 1);
		}
		const padTex = signTexture(["H"], {
			bg: "#3b3f40",
			fg: "#e8e4d8",
			w: 512,
			h: 512,
			border: "#c9a227",
			font: "Arial Black, Arial, sans-serif"
		});
		const pad = new Mesh(new CircleGeometry(7, 40), new MeshStandardMaterial({
			map: padTex,
			roughness: .8,
			polygonOffset: true,
			polygonOffsetFactor: -3
		}));
		pad.rotation.x = -Math.PI / 2;
		pad.position.set(L.x, .03, L.z);
		pad.receiveShadow = true;
		this.root.add(pad);
		this.lzMarker = pad;
		for (let i = 0; i < 12; i++) {
			const a = i / 12 * Math.PI * 2;
			const l = new Mesh(new CylinderGeometry(.12, .14, .12, 8), M.screenAmber);
			l.position.set(L.x + Math.cos(a) * 7.3, .06, L.z + Math.sin(a) * 7.3);
			this.root.add(l);
		}
		const R = this.poi.radio;
		this.solid(R.x - .5, 0, R.z - .4, R.x + .5, .9, R.z + .4, M.olive, 1, { surface: "metal" });
		this.vis(R.x - .35, .9, R.z - .25, R.x + .15, 1.2, R.z + .25, M.oliveDark, 1);
		this.vis(R.x + .3, .9, R.z - .02, R.x + .34, 2.1, R.z + .02, M.steel, 1);
		this.vis(R.x - .3, 1, R.z + .26, R.x + .1, 1.15, R.z + .27, M.screenGreen, 1, false);
		this.sign(["EXFIL LZ", "CALL SIGN: RAVEN 2-1"], 34, 1.4, 38.2, 0, 2.6, .9, {
			bg: "#1b1f1c",
			fg: "#c9a227"
		});
		this.solid(33, 0, 38, 35, .9, 38.15, M.metalDark, 1);
		this.addLight(0xffb060, 10, 22, L.x, 5, L.z, "steady");
		this.prop("sedan0", 18, 41, 0);
		this.prop("sedan3", 21, 51, 2);
		this.prop("sedanBurnt", 58, 40.5, 0);
		this.prop("van", 60, 50.5, 2);
		this.prop("floodlight", 16, 47, 1);
		this.prop("jersey", 64.5, 46, 1);
		this.prop("sandbags", 25, 43, 1);
		this.prop("sandbags", 25, 49, 1);
		this.prop("crate", 55, 44, 0);
		this.prop("crateSmall", 55, 46, 1);
	}
	buildSkyline() {
		const M = this.M;
		const rng = new Rng(7);
		const mat = new MeshStandardMaterial({
			color: 1777961,
			roughness: 1
		});
		const litMat = new MeshBasicMaterial({ color: 0xffb060 });
		const blocks = [];
		const lits = [];
		const add = (x, z, w, d, h) => {
			blocks.push(new BoxGeometry(w, h, d).translate(x, h / 2, z));
			for (let i = 0; i < 6; i++) {
				if (!rng.chance(.5)) continue;
				const g = new PlaneGeometry(1.2, 1.4);
				const wy = rng.range(4, h - 3);
				const off = rng.range(-.4, .4);
				const toC = Math.atan2(-x, -z);
				const fx = Math.sin(toC), fz = Math.cos(toC);
				const half = Math.min(w, d) / 2 + .05;
				g.rotateY(toC);
				g.translate(x + fx * half + fz * off * w, wy, z + fz * half - fx * off * d);
				lits.push(g);
			}
		};
		for (let i = 0; i < 90; i++) {
			const a = rng.range(0, Math.PI * 2);
			const r = rng.range(120, 190);
			const x = Math.cos(a) * r * .9, z = Math.sin(a) * r * 1.1 - 5;
			if (Math.abs(x) < 85 && z > -125 && z < 115) continue;
			add(x, z, rng.range(10, 26), rng.range(10, 26), rng.range(14, 55));
		}
		for (const z of [-40, 30]) {
			blocks.push(new CylinderGeometry(.4, 1.2, 60, 6).translate(140, 30, z));
			this.beacon(140, 61, z, M.glowRed, 4);
		}
		const bm = mergeGeometries(blocks.map((g) => prep(g)), false);
		if (bm) this.root.add(new Mesh(bm, mat));
		if (lits.length) {
			const lm = mergeGeometries(lits.map((g) => prep(g)), false);
			if (lm) this.root.add(new Mesh(lm, litMat));
		}
	}
	buildStationsColliders() {
		for (const s of this.poi.stations) {
			const w = s.kind === "upgrade" ? 1.1 : .8;
			const d = s.kind === "upgrade" ? 2.2 : 2;
			const alongZ = Math.abs(Math.sin(s.yaw)) > .5;
			const hx = alongZ ? w / 2 : d / 2, hz = alongZ ? d / 2 : w / 2;
			this.world.add(s.x - hx, 0, s.z - hz, s.x + hx, 1.6, s.z + hz, { surface: "metal" });
			this.shapes.push({
				x0: s.x - hx,
				z0: s.z - hz,
				x1: s.x + hx,
				z1: s.z + hz,
				kind: "prop"
			});
		}
	}
	buildCrateSpots() {
		for (const [x, z, y, region] of [
			[
				-25.5,
				90.5,
				0,
				"low"
			],
			[
				27,
				90.6,
				0,
				"low"
			],
			[
				-30,
				97.3,
				0,
				"low"
			],
			[
				-39,
				47.5,
				0,
				"low"
			],
			[
				-66.5,
				44,
				0,
				"low"
			],
			[
				33,
				96.5,
				0,
				"low"
			],
			[
				-56,
				-4.5,
				0,
				"medium"
			],
			[
				-23.5,
				22.5,
				0,
				"medium"
			],
			[
				-55,
				28.3,
				1.2,
				"medium"
			],
			[
				62,
				-9.3,
				0,
				"medium"
			],
			[
				37,
				25.5,
				0,
				"medium"
			],
			[
				-64,
				-25.1,
				0,
				"medium"
			],
			[
				-54,
				-49,
				0,
				"high"
			],
			[
				34.5,
				-48.5,
				0,
				"high"
			],
			[
				47,
				-88.5,
				0,
				"high"
			],
			[
				-14,
				-90.5,
				0,
				"high"
			],
			[
				62,
				-104,
				0,
				"high"
			]
		]) {
			this.poi.crates.push({
				x,
				z,
				y,
				yaw: 0,
				region
			});
			this.world.add(x - .55, y, z - .35, x + .55, y + .62, z + .35, { surface: "metal" });
		}
	}
	buildSpawnPoints() {
		const raw = {
			low: [
				[-66, 64],
				[66, 64],
				[-30, 97],
				[33, 98],
				[-39, 49],
				[-66, 47],
				[-20, 74.5],
				[22, 74.5],
				[-50, 71.5],
				[50, 71.5],
				[0, 56]
			],
			medium: [
				[-66, -18],
				[66, -18],
				[-40, -6],
				[-62, 34],
				[66, 6],
				[64, 28],
				[20, -9],
				[-28, 20],
				[10, 34],
				[-50, 5],
				[44, 32],
				[-16, -2]
			],
			high: [
				[-66, -40],
				[66, -40],
				[-50, -104],
				[50, -104],
				[0, -106],
				[-44, -50],
				[30, -62],
				[-20, -90],
				[62, -72],
				[-62, -80],
				[20, -32],
				[-36, -38]
			]
		};
		const c = {
			x: 0,
			z: 0
		};
		for (const r of Object.keys(raw)) for (const [x, z] of raw[r]) {
			const i = this.nav.nearestWalkable(x, z, 5);
			if (i < 0) continue;
			this.nav.cellCenter(i, c);
			this.poi.spawns[r].push({
				x: c.x,
				z: c.z
			});
		}
	}
	update(time, dt) {
		for (const b of this.beacons) {
			const m = b.material;
			if (b.userData.fire) m.opacity = .55 + Math.sin(time * 17) * .15 + Math.sin(time * 7.3) * .15;
			else m.opacity = (time * 1.1 + b.userData.phase) % 1.6 < .35 ? 1 : .12;
		}
		for (const l of this.lights) if (l.mode === "flicker") {
			const f = Math.sin(time * 23 + l.phase) * Math.sin(time * 3.1 + l.phase * 2);
			l.light.intensity = f > .85 ? l.base * .15 : l.base * (.9 + Math.sin(time * 40 + l.phase) * .05);
		} else if (l.mode === "pulse") l.light.intensity = l.base * (.75 + Math.sin(time * 2.2 + l.phase) * .25);
		if (this.spores) {
			const pos = this.spores.geometry.attributes.position;
			const b = this.sporeBase;
			for (let i = 0; i < pos.count; i++) {
				const ph = b[i * 4 + 3] + time * .3;
				pos.setXYZ(i, b[i * 4] + Math.sin(ph * 1.3) * 1.5, b[i * 4 + 1] + (time * .4 + ph) % 6, b[i * 4 + 2] + Math.cos(ph) * 1.5);
			}
			pos.needsUpdate = true;
		}
	}
	regionShapes() {
		return this.shapes;
	}
};
function rotXZ(x, z, rot) {
	const r = (rot % 4 + 4) % 4;
	if (r === 0) return [x, z];
	if (r === 1) return [z, -x];
	if (r === 2) return [-x, -z];
	return [-z, x];
}
function splitSpan(a0, a1, openings) {
	const out = [];
	const sorted = [...openings].sort((p, q) => p.a - q.a);
	let cur = a0;
	for (const o of sorted) {
		if (o.a > cur) out.push([cur, o.a]);
		cur = Math.max(cur, o.b);
	}
	if (cur < a1) out.push([cur, a1]);
	return out;
}
function surfaceFor(mat, M) {
	if (mat === M.corrugated || mat === M.corrugatedGreen || mat === M.metal || mat === M.metalDark || mat === M.steel || mat === M.olive || mat === M.hazardYellow) return "metal";
	if (mat === M.wood) return "wood";
	if (mat === M.dirt || mat === M.sandbag) return "dirt";
	return "concrete";
}
// headless_entry_v5.ts
function installCanvasStub() {
	const g = globalThis;
	if (typeof g.document !== "undefined") return;
	const noop = () => {};
	const grad = { addColorStop: noop };
	const makeCtx = (w, h) => ({
		fillStyle: "#000",
		strokeStyle: "#000",
		lineWidth: 1,
		font: "16px sans-serif",
		textAlign: "left",
		textBaseline: "alphabetic",
		globalAlpha: 1,
		shadowColor: "#000",
		shadowBlur: 0,
		fillRect: noop,
		strokeRect: noop,
		clearRect: noop,
		beginPath: noop,
		closePath: noop,
		moveTo: noop,
		lineTo: noop,
		arc: noop,
		rect: noop,
		fill: noop,
		stroke: noop,
		save: noop,
		restore: noop,
		translate: noop,
		rotate: noop,
		scale: noop,
		setTransform: noop,
		fillText: noop,
		strokeText: noop,
		measureText: (s) => ({ width: (s ? s.length : 0) * 8 }),
		drawImage: noop,
		createLinearGradient: () => grad,
		createRadialGradient: () => grad,
		getImageData: (_x, _y, iw = w, ih = h) => ({
			data: new Uint8ClampedArray(Math.max(1, iw * ih * 4)),
			width: iw,
			height: ih
		}),
		putImageData: noop,
		createImageData: (iw = w, ih = h) => ({
			data: new Uint8ClampedArray(Math.max(1, iw * ih * 4)),
			width: iw,
			height: ih
		}),
		setLineDash: noop
	});
	const makeCanvas = () => {
		const c = {
			width: 256,
			height: 256,
			style: {},
			getContext: () => makeCtx(c.width, c.height),
			addEventListener: noop,
			removeEventListener: noop,
			toDataURL: () => ""
		};
		return c;
	};
	g.document = {
		createElement: (tag) => tag.toLowerCase() === "canvas" ? makeCanvas() : {
			style: {},
			addEventListener: noop,
			removeEventListener: noop
		},
		addEventListener: noop,
		removeEventListener: noop,
		pointerLockElement: null,
		hidden: false,
		getElementById: () => ({ style: {} })
	};
	if (typeof g.ImageData === "undefined") g.ImageData = class ImageData {
		data;
		width;
		height;
		constructor(a, b, c) {
			if (typeof a === "number") {
				this.width = a;
				this.height = b;
				this.data = new Uint8ClampedArray(a * b * 4);
			} else {
				this.data = a;
				this.width = b;
				this.height = c ?? Math.floor(a.length / (4 * b));
			}
		}
	};
	if (typeof g.window === "undefined") g.window = {
		innerWidth: 1280,
		innerHeight: 720,
		devicePixelRatio: 1,
		addEventListener: noop,
		removeEventListener: noop
	};
}
installCanvasStub();
const BIT = {
	FORWARD: 1,
	BACK: 2,
	LEFT: 4,
	RIGHT: 8,
	SPRINT: 16,
	JUMP: 32,
	CROUCH: 64,
	RELOAD: 128,
	INTERACT: 256,
	WEAPON1: 512,
	WEAPON2: 1024,
	GRENADE: 2048,
	PLATE: 4096,
	FIRE: 8192,
	AIM: 16384,
	BUY3: 32768,
	BUY4: 65536,
	BUY5: 1 << 17,
	BUY6: 1 << 18
};
var VirtualInput = class {
	held = /* @__PURE__ */ new Set();
	pressed = /* @__PURE__ */ new Set();
	mouseDX = 0;
	mouseDY = 0;
	wheel = 0;
	fireHeld = false;
	firePressed = false;
	aimHeld = false;
	locked = true;
	virtualLock = true;
	get active() {
		return true;
	}
	get canFire() {
		return this.fireHeld;
	}
	isHeld(a) {
		return this.held.has(a);
	}
	consume(a) {
		if (this.pressed.has(a)) {
			this.pressed.delete(a);
			return true;
		}
		return false;
	}
	consumeFire() {
		const p = this.firePressed;
		this.firePressed = false;
		return p;
	}
	clear() {
		this.held.clear();
		this.pressed.clear();
		this.mouseDX = this.mouseDY = this.wheel = 0;
		this.fireHeld = this.firePressed = this.aimHeld = false;
	}
	endFrame() {
		this.mouseDX = 0;
		this.mouseDY = 0;
	}
	endStep() {
		this.wheel = 0;
		this.pressed.clear();
		this.firePressed = false;
	}
	applyMask(mask, dx, dy) {
		const pairs = [
			[BIT.FORWARD, "forward"],
			[BIT.BACK, "back"],
			[BIT.LEFT, "left"],
			[BIT.RIGHT, "right"],
			[BIT.SPRINT, "sprint"],
			[BIT.JUMP, "jump"],
			[BIT.CROUCH, "crouch"],
			[BIT.RELOAD, "reload"],
			[BIT.INTERACT, "interact"],
			[BIT.WEAPON1, "weapon1"],
			[BIT.WEAPON2, "weapon2"],
			[BIT.GRENADE, "grenade"],
			[BIT.PLATE, "plate"],
			[BIT.BUY3, "buy3"],
			[BIT.BUY4, "buy4"],
			[BIT.BUY5, "buy5"],
			[BIT.BUY6, "buy6"]
		];
		for (const [b, name] of pairs) if ((mask & b) !== 0) {
			if (!this.held.has(name)) this.pressed.add(name);
			this.held.add(name);
		} else this.held.delete(name);
		const wantFire = (mask & BIT.FIRE) !== 0;
		if (wantFire && !this.fireHeld) this.firePressed = true;
		this.fireHeld = wantFire;
		this.aimHeld = (mask & BIT.AIM) !== 0;
		this.mouseDX = dx;
		this.mouseDY = dy;
	}
};
function makeMulberry32(seed) {
	let s = seed >>> 0;
	return () => {
		let t = s += 0x6d2b79f5;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
const noop = () => {};
function makeAudioStub() {
	return new Proxy({}, { get: () => noop });
}
function makeFxStub() {
	return new Proxy({ group: new Group() }, { get: (t, prop) => prop in t ? t[prop] : noop });
}
function makeVmStub() {
	return {
		scene: new Scene(),
		camera: new PerspectiveCamera(),
		setWeapon: noop,
		setTier: noop,
		fire: noop,
		resize: noop,
		update: noop,
		muzzleCameraSpace: (out) => out.set(.2, -.15, -.6)
	};
}
var HeadlessGame = class {
	tex = new TextureLib();
	M;
	level;
	player = new Player();
	enemies;
	spawner;
	grenades = new Grenades();
	interact;
	input = new VirtualInput();
	vm = makeVmStub();
	audio = makeAudioStub();
	fx = makeFxStub();
	weapons;
	mission;
	loadout;
	state = "playing";
	station = null;
	currentInteraction = null;
	simTime = 0;
	ticks = 0;
	damageTaken = 0;
	hitsReceived = 0;
	rng = makeMulberry32(42);
	virtualNow = 0;
	camPos = new Vector3();
	camQuat = new Quaternion();
	camEuler = new Euler(0, 0, 0, "YXZ");
	origRandom = Math.random;
	origPerfNow = performance.now.bind(performance);
	origDateNow = Date.now;
	patchDepth = 0;
	seed = 42;
	constructor(seed = 42) {
		this.seed = seed >>> 0;
		this.rng = makeMulberry32(this.seed);
		this.virtualNow = 1e3;
		this.patchGlobals();
		try {
			this.tex.build();
			this.M = new Materials(this.tex);
			this.level = new Level(this.M);
			this.enemies = new EnemyManager(this.tex, this.level, this.fx, this.audio, {
				onKill: (z, head) => this.onKill(z, head),
				onPlayerHit: (dmg) => this.onPlayerHit(dmg)
			});
			this.spawner = new Spawner(this.level, this.enemies);
			this.interact = new Interactables(this.M, this.level.poi.crates, this.level.poi.stations);
			this.loadout = this.newLoadout();
			this.weapons = new WeaponSystem(this.loadout, this.vm, this.audio, this.fx, {
				onHit: () => {},
				onShot: () => {
					this.mission.stats.shots++;
				}
			});
			this.reset(this.seed);
		} finally {
			this.unpatchGlobals();
		}
	}
	patchGlobals() {
		if (this.patchDepth === 0) {
			this.origRandom = Math.random;
			this.origPerfNow = performance.now.bind(performance);
			this.origDateNow = Date.now;
			Math.random = () => this.rng();
			Object.defineProperty(performance, "now", {
				value: () => this.virtualNow,
				configurable: true,
				writable: true
			});
			Date.now = () => Math.floor(this.virtualNow);
		}
		this.patchDepth++;
	}
	unpatchGlobals() {
		this.patchDepth--;
		if (this.patchDepth <= 0) {
			this.patchDepth = 0;
			Math.random = this.origRandom;
			Object.defineProperty(performance, "now", {
				value: this.origPerfNow,
				configurable: true,
				writable: true
			});
			Date.now = this.origDateNow;
		}
	}
	newLoadout() {
		return {
			cash: PLAYER.startCash,
			slots: [createWeapon("rifle"), createWeapon("pistol")],
			active: 0,
			grenades: PLAYER.startGrenades
		};
	}
	reset(seed = this.seed) {
		this.seed = seed >>> 0;
		this.rng = makeMulberry32(this.seed);
		this.virtualNow = 1e3;
		this.patchGlobals();
		try {
			const poi = this.level.poi;
			this.enemies.reset();
			this.spawner.reset();
			this.grenades.reset();
			this.interact.reset();
			this.mission = new Mission(poi.compoundCenter, poi.lzPad, poi.radio, poi.boardPoint);
			this.mission.defenseCenter = poi.transmitter;
			this.loadout = this.newLoadout();
			this.weapons.reset(this.loadout);
			this.player.reset(poi.playerSpawn.x, poi.playerSpawn.z, poi.playerSpawn.yaw);
			this.spawner.populate();
			this.enemies.group.updateMatrixWorld(true);
			for (const z of this.enemies.zombies) if (z.alive && z.bones && z.bones[1]) {
				z.bones[1].getWorldPosition(z.headPos);
				z.headPos.y += .07 * z.scale;
			}
			this.station = null;
			this.currentInteraction = null;
			this.input.clear();
			this.simTime = 0;
			this.ticks = 0;
			this.damageTaken = 0;
			this.hitsReceived = 0;
			this.state = "playing";
			this.updateCamera();
		} finally {
			this.unpatchGlobals();
		}
	}
	updateCamera() {
		const p = this.player;
		this.camPos.set(p.pos.x, p.eyeY, p.pos.z);
		this.camEuler.set(p.pitch, p.yaw, 0, "YXZ");
		this.camQuat.setFromEuler(this.camEuler);
	}
	step(mask, dx = 0, dy = 0) {
		if (this.state !== "playing") return;
		this.patchGlobals();
		try {
			const dt = SIM_DT;
			this.virtualNow += dt * 1e3;
			this.simTime += dt;
			this.ticks++;
			this.input.applyMask(mask, dx, dy);
			this.player.look(this.input.mouseDX, this.input.mouseDY, 1);
			const p = this.player;
			const v = p.vitals;
			const input = this.input;
			const world = this.level.world;
			if (input.consume("plate")) {
				if (beginPlate(v)) {
					const w = this.weapons.active;
					if (w) cancelReload(w);
				}
			}
			const plating = v.plateT > 0;
			p.update(dt, input, world, {
				canSprintExtra: !input.fireHeld && !plating,
				speedMult: plating ? .65 : 1
			});
			for (const z of this.enemies.zombies) {
				if (!z.alive) continue;
				if (Math.abs(z.pos.x - p.pos.x) < 1.5 && Math.abs(z.pos.z - p.pos.z) < 1.5 && Math.abs(z.pos.y - p.pos.y) < 1.5) p.pushOut(z.pos.x, z.pos.z, z.radius, world);
			}
			if (updateVitals(v, dt, p.sprinting)) this.mission.stats.platesUsed++;
			this.updateCamera();
			this.weapons.update(dt, input, p, {
				plating,
				menu: false
			}, world, this.enemies, this.camPos, this.camQuat);
			if (input.consume("grenade")) {
				if (this.loadout.grenades > 0 && !plating && !this.weapons.switching && this.weapons.throwT <= 0) {
					this.loadout.grenades--;
					const f = new Vector3(0, 0, -1).applyQuaternion(this.camQuat);
					const o = this.camPos.clone().addScaledVector(f, .4);
					o.y -= .1;
					this.grenades.throw(o.x, o.y, o.z, f.x, f.y, f.z, p.vel.x, p.vel.z);
					this.weapons.throwT = .5;
				}
			}
			const blasts = this.grenades.update(dt, world, noop);
			for (const b of blasts) this.explode(b.x, b.y, b.z);
			this.enemies.update(dt, {
				x: p.pos.x,
				y: p.pos.y,
				z: p.pos.z,
				eyeY: p.eyeY,
				alive: v.alive && this.state === "playing"
			});
			this.enemies.group.updateMatrixWorld(true);
			const fwd = new Vector3(0, 0, -1).applyQuaternion(this.camQuat);
			const fl = Math.hypot(fwd.x, fwd.z) || 1;
			this.spawner.update(dt, {
				px: p.pos.x,
				pz: p.pos.z,
				eyeY: p.eyeY,
				fx: fwd.x / fl,
				fz: fwd.z / fl,
				pressure: this.mission.pressure,
				defenseActive: this.mission.defense.status === "active",
				finalHorde: this.mission.extraction.state === "called" || this.mission.extraction.state === "landed"
			});
			this.enemies.animate(dt, this.camPos.x, this.camPos.z);
			this.mission.update(dt, {
				x: p.pos.x,
				z: p.pos.z
			}, v.alive);
			if (this.mission.inContamination(p.pos.x, p.pos.z) && v.alive) applyDamage(v, MISSION.contaminationDps * dt, true);
			this.updateInteraction();
			this.updateStation();
			if (this.interact.collectDrops(p.pos.x, p.pos.z) > 0) {
				for (const s of this.loadout.slots) if (s) addReserve(s, effectiveStats(s.id, s.tier).magSize);
			}
			if (!v.alive) {
				this.mission.outcome = "dead";
				this.state = "dead";
			} else if (this.mission.outcome === "timeout") this.state = "timeout";
			input.endStep();
			input.endFrame();
		} finally {
			this.unpatchGlobals();
		}
	}
	explode(x, y, z) {
		this.enemies.radiusDamage(x, y, z, GRENADE.radius, GRENADE.maxDamage);
		this.enemies.noise(x, z, 40);
		const p = this.player;
		const d = Math.hypot(p.pos.x - x, p.pos.z - z, p.pos.y + 1 - y);
		if (d < GRENADE.radius && p.vitals.alive) {
			if (!(this.level.world.segmentBlocked(x, y + .3, z, p.pos.x, p.eyeY, p.pos.z) && this.level.world.segmentBlocked(x, y + .3, z, p.pos.x, p.pos.y + .8, p.pos.z))) {
				const dmg = GRENADE.maxDamage * GRENADE.playerDamageMult * (1 - d / GRENADE.radius);
				applyDamage(p.vitals, dmg);
				this.damageTaken += dmg;
			}
		}
	}
	findInteraction() {
		const p = this.player.pos;
		const poi = this.level.poi;
		const near = (x, z, r, y = 0) => Math.hypot(x - p.x, z - p.z) < r && Math.abs(p.y - y) < 1.6;
		const ex = this.mission.extraction;
		if (ex.state === "landed" && ex.canBoard({
			x: p.x,
			z: p.z
		}, this.player.vitals.alive)) return { kind: "board" };
		if (near(poi.radio.x, poi.radio.z, MISSION.radioRadius)) return { kind: "radio" };
		if (near(poi.transmitter.x, poi.transmitter.z, 3.6, .3) && this.mission.defense.status === "inactive") return { kind: "transmitter" };
		for (const s of poi.stations) if (near(s.x, s.z, 2.4)) return {
			kind: "station",
			station: s.kind
		};
		let best = null, bd = 2;
		for (const c of this.interact.crates) {
			if (c.opened) continue;
			const d = Math.hypot(c.spot.x - p.x, c.spot.z - p.z);
			if (d < bd && Math.abs(p.y - c.spot.y) < 1.4) {
				bd = d;
				best = c;
			}
		}
		return best ? {
			kind: "crate",
			crate: best
		} : null;
	}
	updateInteraction() {
		const it = this.findInteraction();
		this.currentInteraction = it;
		const pressed = this.input.consume("interact");
		if (!it) {
			if (pressed && this.station) this.station = null;
			return;
		}
		if (!pressed) return;
		switch (it.kind) {
			case "crate":
				this.lootCrate(it.crate);
				break;
			case "station":
				this.station = this.station === it.station ? null : it.station;
				break;
			case "transmitter":
				if (this.mission.defense.activate()) this.enemies.noise(this.player.pos.x, this.player.pos.z, 70);
				break;
			case "radio": {
				const ex = this.mission.extraction;
				if (ex.state !== "locked" && ex.call({
					x: this.player.pos.x,
					z: this.player.pos.z
				})) this.enemies.noise(this.player.pos.x, this.player.pos.z, 120);
				break;
			}
			case "board": if (this.mission.extraction.board({
				x: this.player.pos.x,
				z: this.player.pos.z
			}, this.player.vitals.alive)) {
				this.mission.outcome = "victory";
				this.state = "victory";
			}
		}
	}
	lootCrate(c) {
		if (!this.interact.open(c)) return;
		const loot = rollLoot(c.spot.region);
		const v = this.player.vitals;
		let cash = loot.cash;
		for (let i = 0; i < loot.plates; i++) if (v.plates < PLAYER.maxPlateInventory) v.plates++;
		else cash += 100;
		for (let i = 0; i < loot.grenades; i++) if (this.loadout.grenades < PLAYER.maxGrenades) this.loadout.grenades++;
		else cash += 100;
		for (const s of this.loadout.slots) if (s) addReserve(s, effectiveStats(s.id, s.tier).magSize * loot.ammoMags);
		addCash(this.loadout, cash);
		this.mission.stats.salvageEarned += cash;
		this.mission.stats.cratesLooted++;
	}
	updateStation() {
		if (this.station) {
			const it = this.currentInteraction;
			if (!it || it.kind !== "station" || it.station !== this.station) this.station = null;
		}
		if (!this.station) return;
		const ids = this.station === "buy" ? [
			"ammo",
			"plate",
			"grenade",
			"shotgun"
		] : ["upgrade0", "upgrade1"];
		const keys = [
			"buy3",
			"buy4",
			"buy5",
			"buy6"
		];
		for (let i = 0; i < ids.length; i++) if (this.input.consume(keys[i])) applyPurchase(this.loadout, this.player.vitals, ids[i]);
	}
	onKill(z, head) {
		if (this.state !== "playing") return;
		this.mission.stats.kills++;
		if (head) this.mission.stats.headshots++;
		if (z.elite) {
			if (this.mission.onEliteKilled()) {
				addCash(this.loadout, MISSION.huntReward);
				this.mission.stats.salvageEarned += MISSION.huntReward;
				this.player.vitals.plates = Math.min(PLAYER.maxPlateInventory, this.player.vitals.plates + 2);
			}
			return;
		}
		const reward = Math.round(z.reward + (head ? ENEMIES.headshotBonus : 0));
		addCash(this.loadout, reward);
		this.mission.stats.salvageEarned += reward;
		if (Math.random() < ENEMIES.ammoDropChance) this.interact.spawnDrop(z.pos.x, z.pos.z);
	}
	onPlayerHit(dmg) {
		if (this.state !== "playing") return;
		this.hitsReceived++;
		this.damageTaken += dmg;
		applyDamage(this.player.vitals, dmg);
	}
	getSummary() {
		const p = this.player;
		const v = p.vitals;
		const m = this.mission;
		const w0 = this.loadout.slots[0];
		const w1 = this.loadout.slots[1];
		return {
			state: this.state,
			outcome: m.outcome,
			ticks: this.ticks,
			sim_time: Number(this.simTime.toFixed(4)),
			px: Number(p.pos.x.toFixed(4)),
			py: Number(p.pos.y.toFixed(4)),
			pz: Number(p.pos.z.toFixed(4)),
			yaw: Number(p.yaw.toFixed(4)),
			pitch: Number(p.pitch.toFixed(4)),
			hp: Number(v.health.toFixed(2)),
			armor: Number(v.armor.toFixed(2)),
			plates: v.plates,
			cash: this.loadout.cash,
			grenades: this.loadout.grenades,
			kills: m.stats.kills,
			headshots: m.stats.headshots,
			salvage_earned: m.stats.salvageEarned,
			crates_looted: m.stats.cratesLooted,
			plates_used: m.stats.platesUsed,
			shots: m.stats.shots,
			hits: this.weapons.stats.hits,
			damage_taken: Number(this.damageTaken.toFixed(2)),
			hits_received: this.hitsReceived,
			defense_status: m.defense.status,
			defense_progress: Number(m.defense.progress.toFixed(4)),
			hunt_status: m.hunt.status,
			extraction_state: m.extraction.state,
			contracts_done: m.contractsDone,
			alive_zombies: this.enemies.aliveCount,
			elite_alive: !!(this.enemies.elite && this.enemies.elite.alive),
			elite_hp: this.enemies.elite && this.enemies.elite.alive ? Number(this.enemies.elite.hp.toFixed(1)) : 0,
			rifle_tier: w0 ? w0.tier : -1,
			sidearm_id: w1 ? w1.id : null,
			sidearm_tier: w1 ? w1.tier : -1
		};
	}
	getCanonicalStateString() {
		return JSON.stringify(this.getSummary());
	}
};
export { BIT, ENEMIES, GRENADE, HeadlessGame, MISSION, NavGrid, PLAYER, SIM_DT, WEAPONS, effectiveStats, purchaseCost, regionAt, validatePurchase };

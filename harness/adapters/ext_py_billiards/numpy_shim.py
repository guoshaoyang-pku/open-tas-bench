"""Minimal pure-Python stdlib shim for the numpy subset used by markus-ebke/python-billiards.

Supports only the operations called inside src/billiards/{obstacles,physics,simulation}.py
so the upstream exact-collision engine runs headlessly on Python 3.10 stdlib without numpy.
"""
from __future__ import annotations

import math

float64 = float
int64 = int


def _to_nested(data, dtype=None):
    if isinstance(data, ndarray):
        data = data.tolist()
    if isinstance(data, (list, tuple)):
        return [_to_nested(x, dtype) for x in data]
    if dtype is float64:
        return float(data)
    if dtype is int64:
        return int(data)
    return data


def _infer_shape(data):
    if not isinstance(data, list):
        return ()
    if len(data) == 0:
        return (0,)
    if isinstance(data[0], list):
        return (len(data), len(data[0]))
    return (len(data),)


def _infer_dtype(data, dtype=None):
    if dtype is not None:
        return dtype
    stack = [data]
    saw_float = False
    while stack:
        cur = stack.pop()
        if isinstance(cur, (list, tuple)):
            stack.extend(cur)
        elif isinstance(cur, float):
            saw_float = True
        elif isinstance(cur, bool):
            return bool
    return float64 if saw_float else int64


def _coerce_scalar(x, dtype):
    if dtype is float64:
        return float(x)
    if dtype is int64:
        return int(x)
    if dtype is bool:
        return bool(x)
    return x


class ndarray:
    """Lightweight 1D/2D ndarray supporting exact operations used by billiards."""

    def __init__(self, shape=None, dtype=float64, _data=None):
        self.dtype = dtype
        if _data is not None:
            self._data = _data
            self.shape = _infer_shape(_data)
        else:
            if isinstance(shape, int):
                shape = (shape,)
            self.shape = tuple(shape)
            if len(self.shape) == 1:
                fill = 0.0 if dtype is float64 else (0 if dtype is int64 else False)
                self._data = [fill for _ in range(self.shape[0])]
            elif len(self.shape) == 2:
                fill = 0.0 if dtype is float64 else (0 if dtype is int64 else False)
                self._data = [
                    [fill for _ in range(self.shape[1])] for _ in range(self.shape[0])
                ]
            else:
                raise NotImplementedError(f"Unsupported shape: {self.shape}")

    def __len__(self):
        return len(self._data)

    def __iter__(self):
        if len(self.shape) == 2:
            for row in self._data:
                yield ndarray(_data=row, dtype=self.dtype)
        else:
            yield from self._data

    def __repr__(self):
        return f"array({self._data!r})"

    def __getitem__(self, key):
        if isinstance(key, tuple):
            r, c = key
            val = self._data[r]
            if isinstance(r, slice):
                return ndarray(_data=[row[c] for row in val], dtype=self.dtype)
            res = val[c]
            if isinstance(res, list):
                return ndarray(_data=res, dtype=self.dtype)
            return res
        res = self._data[key]
        if isinstance(key, slice):
            return ndarray(_data=res, dtype=self.dtype)
        if isinstance(res, list):
            return ndarray(_data=res, dtype=self.dtype)
        return res

    def __setitem__(self, key, value):
        if isinstance(key, tuple):
            r, c = key
            if isinstance(value, ndarray):
                value = value.tolist()
            if isinstance(r, slice):
                rows = self._data[r]
                if isinstance(value, list) and rows and isinstance(value[0], list):
                    for row, vrow in zip(rows, value):
                        row[c] = vrow
                else:
                    for row in rows:
                        row[c] = _coerce_scalar(value, self.dtype)
            else:
                self._data[r][c] = (
                    [_coerce_scalar(x, self.dtype) for x in value]
                    if isinstance(value, list)
                    else _coerce_scalar(value, self.dtype)
                )
        else:
            if isinstance(value, ndarray):
                value = value.tolist()
            if len(self.shape) == 2:
                if isinstance(value, (list, tuple)):
                    self._data[key] = [_coerce_scalar(x, self.dtype) for x in value]
                else:
                    sv = _coerce_scalar(value, self.dtype)
                    self._data[key] = [sv for _ in range(self.shape[1])]
            else:
                self._data[key] = _coerce_scalar(value, self.dtype)

    @property
    def size(self):
        total = 1
        for d in self.shape:
            total *= d
        return total

    @property
    def ndim(self):
        return len(self.shape)

    def dot(self, other):
        b = other._data if isinstance(other, ndarray) else list(other)
        if len(self.shape) == 1:
            return sum(a * c for a, c in zip(self._data, b))
        raise NotImplementedError("dot only implemented for 1D vectors")

    def copy(self):
        if len(self.shape) == 2:
            return ndarray(_data=[row[:] for row in self._data], dtype=self.dtype)
        return ndarray(_data=self._data[:], dtype=self.dtype)

    def tolist(self):
        if len(self.shape) == 2:
            return [row[:] for row in self._data]
        return self._data[:]

    def argmin(self):
        if len(self.shape) != 1 or len(self._data) == 0:
            raise ValueError("argmin only implemented for non-empty 1D arrays")
        best_i = 0
        best_v = self._data[0]
        for i in range(1, len(self._data)):
            v = self._data[i]
            if v < best_v:
                best_v = v
                best_i = i
        return int64(best_i)

    def max(self):
        if len(self.shape) == 2:
            return max(max(row) for row in self._data)
        return max(self._data)

    def min(self):
        if len(self.shape) == 2:
            return min(min(row) for row in self._data)
        return min(self._data)

    def _binop(self, other, op):
        if isinstance(other, ndarray):
            other_d = other._data
        elif isinstance(other, (list, tuple)):
            other_d = list(other)
        else:
            if len(self.shape) == 2:
                return ndarray(
                    _data=[[op(x, other) for x in row] for row in self._data],
                    dtype=_infer_dtype([[op(self._data[0][0], other)]] if self._data and self._data[0] else [], None),
                )
            res = [op(x, other) for x in self._data]
            return ndarray(_data=res, dtype=_infer_dtype(res, None))
        if len(self.shape) == 2:
            if other_d and isinstance(other_d[0], list):
                res = [[op(a, b) for a, b in zip(ra, rb)] for ra, rb in zip(self._data, other_d)]
            else:
                res = [[op(a, b) for a, b in zip(ra, other_d)] for ra in self._data]
        else:
            res = [op(a, b) for a, b in zip(self._data, other_d)]
        return ndarray(_data=res, dtype=_infer_dtype(res, None))

    def _rbinop(self, other, op):
        if isinstance(other, (list, tuple)):
            other_d = list(other)
            if len(self.shape) == 2:
                if other_d and isinstance(other_d[0], (list, tuple)):
                    res = [[op(a, b) for a, b in zip(ra, rb)] for ra, rb in zip(other_d, self._data)]
                else:
                    res = [[op(a, b) for a, b in zip(other_d, rb)] for rb in self._data]
            else:
                res = [op(a, b) for a, b in zip(other_d, self._data)]
            return ndarray(_data=res, dtype=_infer_dtype(res, None))
        if len(self.shape) == 2:
            res = [[op(other, x) for x in row] for row in self._data]
        else:
            res = [op(other, x) for x in self._data]
        return ndarray(_data=res, dtype=_infer_dtype(res, None))

    def __add__(self, other):
        return self._binop(other, lambda a, b: a + b)

    def __radd__(self, other):
        return self._rbinop(other, lambda a, b: a + b)

    def __sub__(self, other):
        return self._binop(other, lambda a, b: a - b)

    def __rsub__(self, other):
        return self._rbinop(other, lambda a, b: a - b)

    def __mul__(self, other):
        return self._binop(other, lambda a, b: a * b)

    def __rmul__(self, other):
        return self._rbinop(other, lambda a, b: a * b)

    def __truediv__(self, other):
        return self._binop(other, lambda a, b: a / b)

    def __rtruediv__(self, other):
        return self._rbinop(other, lambda a, b: a / b)

    def __neg__(self):
        if len(self.shape) == 2:
            return ndarray(_data=[[-x for x in row] for row in self._data], dtype=self.dtype)
        return ndarray(_data=[-x for x in self._data], dtype=self.dtype)

    def __ne__(self, other):
        return self._binop(other, lambda a, b: a != b)

    def __eq__(self, other):
        return self._binop(other, lambda a, b: a == b)

    def __lt__(self, other):
        return self._binop(other, lambda a, b: a < b)

    def __le__(self, other):
        return self._binop(other, lambda a, b: a <= b)

    def __gt__(self, other):
        return self._binop(other, lambda a, b: a > b)

    def __ge__(self, other):
        return self._binop(other, lambda a, b: a >= b)

    def __bool__(self):
        if len(self.shape) == 1 and len(self._data) == 1:
            return bool(self._data[0])
        raise ValueError("The truth value of an array with more than one element is ambiguous.")


def array(obj, dtype=None):
    if isinstance(obj, ndarray):
        if dtype is None or obj.dtype is dtype:
            return obj.copy()
        data = _to_nested(obj.tolist(), dtype)
        return ndarray(_data=data, dtype=dtype)
    inferred = _infer_dtype(obj, dtype)
    data = _to_nested(obj, inferred)
    return ndarray(_data=data, dtype=inferred)


def asarray(obj, dtype=None):
    if isinstance(obj, ndarray) and (dtype is None or obj.dtype is dtype):
        return obj
    return array(obj, dtype=dtype)


def empty(shape, dtype=float64):
    return ndarray(shape=shape, dtype=dtype)


def subtract(a, b):
    aa = asarray(a)
    bb = asarray(b)
    return aa - bb


def append(arr, values, axis=None):
    if axis is None:
        base = arr.tolist() if isinstance(arr, ndarray) else list(arr)
        if isinstance(values, ndarray):
            vals = values.tolist()
        elif isinstance(values, (list, tuple)):
            vals = list(values)
        else:
            vals = [values]
        # Flatten 1D append
        flat = []
        for x in base:
            if isinstance(x, list):
                flat.extend(x)
            else:
                flat.append(x)
        for x in vals:
            if isinstance(x, list):
                flat.extend(x)
            else:
                flat.append(x)
        dtype = arr.dtype if isinstance(arr, ndarray) else _infer_dtype(flat)
        return ndarray(_data=[_coerce_scalar(x, dtype) for x in flat], dtype=dtype)
    if axis == 0:
        base = arr.tolist() if isinstance(arr, ndarray) else list(arr)
        vals = values.tolist() if isinstance(values, ndarray) else [list(r) for r in values]
        dtype = arr.dtype if isinstance(arr, ndarray) else _infer_dtype(base + vals)
        merged = [[_coerce_scalar(x, dtype) for x in r] for r in (base + vals)]
        return ndarray(_data=merged, dtype=dtype)
    raise NotImplementedError(f"append axis={axis} not implemented")


def any(a, axis=None):
    if axis is None:
        data = a.tolist() if isinstance(a, ndarray) else list(a)
        if data and isinstance(data[0], list):
            return __builtins__["any"](__builtins__["any"](row) for row in data)
        return __builtins__["any"](data)
    if axis == 1:
        data = a.tolist() if isinstance(a, ndarray) else list(a)
        return ndarray(_data=[__builtins__["any"](row) for row in data], dtype=bool)
    raise NotImplementedError(f"any axis={axis} not implemented")


def flatnonzero(a):
    data = a.tolist() if isinstance(a, ndarray) else list(a)
    if data and isinstance(data[0], list):
        flat = [x for row in data for x in row]
    else:
        flat = data
    return ndarray(_data=[i for i, x in enumerate(flat) if x], dtype=int64)


class _Linalg:
    @staticmethod
    def norm(x):
        vals = x.tolist() if isinstance(x, ndarray) else list(x)
        return math.sqrt(sum(float(v) * float(v) for v in vals))


linalg = _Linalg()

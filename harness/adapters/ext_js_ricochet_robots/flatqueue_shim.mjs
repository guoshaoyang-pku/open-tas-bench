// Deterministic binary min-heap drop-in replacement for flatqueue (MIT).
// Uses a monotonic sequence counter for strict FIFO tie-breaking on equal priorities.
export default class FlatQueue {
  constructor() {
    this.ids = [];
    this.values = [];
    this.seqs = [];
    this.length = 0;
    this._seq = 0;
  }

  clear() {
    this.ids.length = 0;
    this.values.length = 0;
    this.seqs.length = 0;
    this.length = 0;
    this._seq = 0;
  }

  push(id, value) {
    const pos = this.length++;
    const seq = this._seq++;
    this.ids[pos] = id;
    this.values[pos] = value;
    this.seqs[pos] = seq;
    this._up(pos);
  }

  pop() {
    if (this.length === 0) return undefined;
    const top = this.ids[0];
    this.length--;
    if (this.length > 0) {
      this.ids[0] = this.ids[this.length];
      this.values[0] = this.values[this.length];
      this.seqs[0] = this.seqs[this.length];
      this._down(0);
    }
    return top;
  }

  peek() {
    return this.length > 0 ? this.ids[0] : undefined;
  }

  peekValue() {
    return this.length > 0 ? this.values[0] : undefined;
  }

  _less(i, j) {
    const vi = this.values[i];
    const vj = this.values[j];
    if (vi !== vj) return vi < vj;
    return this.seqs[i] < this.seqs[j];
  }

  _swap(i, j) {
    let t = this.ids[i]; this.ids[i] = this.ids[j]; this.ids[j] = t;
    t = this.values[i]; this.values[i] = this.values[j]; this.values[j] = t;
    t = this.seqs[i]; this.seqs[i] = this.seqs[j]; this.seqs[j] = t;
  }

  _up(pos) {
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (this._less(pos, parent)) {
        this._swap(pos, parent);
        pos = parent;
      } else {
        break;
      }
    }
  }

  _down(pos) {
    const half = this.length >> 1;
    while (pos < half) {
      let left = (pos << 1) + 1;
      const right = left + 1;
      if (right < this.length && this._less(right, left)) {
        left = right;
      }
      if (this._less(left, pos)) {
        this._swap(left, pos);
        pos = left;
      } else {
        break;
      }
    }
  }
}

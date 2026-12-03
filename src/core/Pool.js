/**
 * Lightweight zero-allocation object pool for runtime effects, physics debris,
 * contrail segments, and streamed world objects.
 */
export class ObjectPool {
  /**
   * @param {() => any} factory Creates a new pooled instance.
   * @param {(item: any) => void} [onAcquire] Optional reset/enable hook.
   * @param {(item: any) => void} [onRelease] Optional disable/park hook.
   * @param {number} [prewarm=0] Number of instances to pre-allocate.
   */
  constructor(factory, onAcquire = null, onRelease = null, prewarm = 0) {
    this._factory = factory;
    this._onAcquire = onAcquire;
    this._onRelease = onRelease;
    this._free = [];
    this._active = new Set();
    for (let i = 0; i < prewarm; i++) this._free.push(factory());
  }

  acquire(...args) {
    const item = this._free.length > 0 ? this._free.pop() : this._factory();
    this._active.add(item);
    if (this._onAcquire) this._onAcquire(item, ...args);
    return item;
  }

  release(item) {
    if (!this._active.delete(item)) return;
    if (this._onRelease) this._onRelease(item);
    this._free.push(item);
  }

  releaseAll() {
    for (const item of this._active) {
      if (this._onRelease) this._onRelease(item);
      this._free.push(item);
    }
    this._active.clear();
  }

  get activeCount() { return this._active.size; }
  get freeCount() { return this._free.length; }
}

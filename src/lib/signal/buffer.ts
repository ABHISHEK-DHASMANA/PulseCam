/**
 * Ring buffer with timestamps.
 * Stores a fixed-capacity sliding window of (timestamp, value) pairs.
 * When full, the oldest entry is overwritten.
 */

export interface Sample {
  t: number;  // timestamp in ms (e.g. from performance.now())
  r: number;
  g: number;
  b: number;
}

export class RingBuffer {
  private readonly buf: Sample[];
  private head: number = 0;   // next write position
  private _size: number = 0;  // number of valid entries

  constructor(public readonly capacity: number) {
    this.buf = new Array<Sample>(capacity);
  }

  push(sample: Sample): void {
    this.buf[this.head] = sample;
    this.head = (this.head + 1) % this.capacity;
    if (this._size < this.capacity) this._size++;
  }

  /** Number of valid samples currently stored. */
  get size(): number {
    return this._size;
  }

  /**
   * Returns all stored samples in chronological order (oldest first).
   */
  toArray(): Sample[] {
    if (this._size === 0) return [];
    const result: Sample[] = new Array(this._size);
    const start = this._size === this.capacity
      ? this.head           // buffer is full: oldest is at head
      : 0;                  // not yet full: oldest is at index 0

    for (let i = 0; i < this._size; i++) {
      result[i] = this.buf[(start + i) % this.capacity];
    }
    return result;
  }

  clear(): void {
    this.head = 0;
    this._size = 0;
  }

  /** Duration of data currently stored (ms). */
  duration(): number {
    const arr = this.toArray();
    if (arr.length < 2) return 0;
    return arr[arr.length - 1].t - arr[0].t;
  }
}

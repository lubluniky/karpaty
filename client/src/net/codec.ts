/** Чтение и запись протокола. Формы сообщений: proto/karpaty.txt. Близнец server/internal/proto/codec.go. */
const enc = new TextEncoder();
const dec = new TextDecoder();
export const POS_UNIT = 64;
const TAU = Math.PI * 2;

export class W {
  buf: Uint8Array<ArrayBuffer>;
  view: DataView<ArrayBuffer>;
  n = 0;
  constructor(size = 256) {
    this.buf = new Uint8Array(size);
    this.view = new DataView(this.buf.buffer);
  }
  reset(): this { this.n = 0; return this; }
  bytes(): Uint8Array<ArrayBuffer> { return this.buf.subarray(0, this.n); }
  private room(k: number): number {
    const at = this.n;
    this.n += k;
    if (this.n > this.buf.length) {
      const b = new Uint8Array(Math.max(this.n, this.buf.length * 2));
      b.set(this.buf);
      this.buf = b;
      this.view = new DataView(b.buffer);
    }
    return at;
  }
  u8(v: number): void { const i = this.room(1); this.view.setUint8(i, v); }
  u16(v: number): void { const i = this.room(2); this.view.setUint16(i, v, true); }
  u32(v: number): void { const i = this.room(4); this.view.setUint32(i, v, true); }
  i8(v: number): void { const i = this.room(1); this.view.setInt8(i, v); }
  i16(v: number): void { const i = this.room(2); this.view.setInt16(i, v, true); }
  f32(v: number): void { const i = this.room(4); this.view.setFloat32(i, v, true); }
  bool(v: boolean): void { this.u8(v ? 1 : 0); }
  pos(v: number): void { this.i16(Math.floor(Math.max(-32768, Math.min(32767, v * POS_UNIT)) + 0.5)); }
  far(v: number): void { const q = Math.floor(v * POS_UNIT + 0.5); this.var((q << 1) ^ (q >> 31)); }
  ang(v: number): void { this.u8(Math.floor((v * 128) / Math.PI + 0.5) & 255); }
  var(v: number): void {
    v >>>= 0;
    while (v > 127) { this.u8((v & 127) | 128); v >>>= 7; }
    this.u8(v);
  }
  str(s: string): void {
    const b = enc.encode(s);
    this.var(b.length);
    const i = this.room(b.length);
    this.buf.set(b, i);
  }
}

export class R {
  view!: DataView;
  n = 0;
  constructor(b?: ArrayBuffer | Uint8Array) { if (b) this.set(b); }
  set(b: ArrayBuffer | Uint8Array): this {
    this.view = b instanceof Uint8Array ? new DataView(b.buffer, b.byteOffset, b.byteLength) : new DataView(b);
    this.n = 0;
    return this;
  }
  get left(): number { return this.view.byteLength - this.n; }
  u8(): number { return this.view.getUint8(this.n++); }
  u16(): number { const v = this.view.getUint16(this.n, true); this.n += 2; return v; }
  u32(): number { const v = this.view.getUint32(this.n, true); this.n += 4; return v; }
  i8(): number { return this.view.getInt8(this.n++); }
  i16(): number { const v = this.view.getInt16(this.n, true); this.n += 2; return v; }
  f32(): number { const v = this.view.getFloat32(this.n, true); this.n += 4; return v; }
  bool(): boolean { return this.u8() !== 0; }
  pos(): number { return this.i16() / POS_UNIT; }
  far(): number { const v = this.var(); return ((v >>> 1) ^ -(v & 1)) / POS_UNIT; }
  /** [0, 2π) */
  ang(): number { return (this.u8() * TAU) / 256; }
  var(): number {
    let v = 0;
    for (let k = 1; ; k *= 128) {
      const b = this.u8();
      v += (b & 127) * k;
      if (b < 128) return v;
      if (k > 2 ** 28) throw new RangeError('proto: varint');
    }
  }
  count(): number {
    const n = this.var();
    if (n > this.left) throw new RangeError('proto: list is longer than the message');
    return n;
  }
  str(): string {
    const n = this.count();
    const s = dec.decode(new Uint8Array(this.view.buffer, this.view.byteOffset + this.n, n));
    this.n += n;
    return s;
  }
}

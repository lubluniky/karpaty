/** Те же байты, что проверяет Go: proto/golden.json. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { R, W } from './codec.ts';
import * as P from './proto.gen.ts';

const golden = JSON.parse(readFileSync(new URL('../../../proto/golden.json', import.meta.url), 'utf8')) as { name: string; hex: string; tag: boolean }[];
for (const g of golden)
  test(`${g.name} туда и обратно`, () => {
    const mod = P as unknown as Record<string, (...a: unknown[]) => unknown>;
    const r = new R(Uint8Array.from(Buffer.from(g.hex, 'hex')));
    if (g.tag) r.u8();
    const m = mod[`read${g.name}`]!(r, mod[`new${g.name}`]!());
    assert.equal(r.left, 0, 'прочитано не всё');
    const w = new W(4);
    mod[`write${g.name}`]!(w, m);
    assert.equal(Buffer.from(w.bytes()).toString('hex'), g.hex);
  });

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BARE } from './bare.ts';

const root = new URL('../../../', import.meta.url), file = (k: string): boolean => existsSync(new URL(`assets/models/props/${k}.json`, root));
const builds = JSON.parse(readFileSync(new URL('data/builds.json', root), 'utf8')) as Record<string, { fixed?: boolean }>, loose = Object.keys(builds).filter((k) => !builds[k]!.fixed);

test('постройка либо с моделью, либо в списке «без модели», но не то и другое сразу', () => {
  assert.ok(loose.length > 5); for (const k of loose) assert.equal(BARE.has(k), !file(k), `${k}: ${file(k) ? 'модель уже есть, убери имя из BARE' : 'модели нет, страница попросит файл и получит 404'}`);
});

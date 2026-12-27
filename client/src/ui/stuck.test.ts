import test from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON, NOBODY, Stuck } from './stuck.ts';

test('экран ожидания: часы настоящие, загрузка мира не считается, новое ожидание с нуля', () => {
  let t = 50; const s = new Stuck(() => t);
  t = 90; assert.equal(s.at(false), 0, 'пока грузим мир, поезд не виноват');
  assert.equal(s.at(true), 0); t += 7; assert.ok(s.at(true) < NOBODY);
  t += 6; assert.ok(s.at(true) > NOBODY); t += 6; assert.ok(s.at(true) < BUTTON); t += 2; assert.ok(s.at(true) > BUTTON, 'три кадра за 21 секунду — кнопка всё равно есть');
  s.at(false); t += 30; assert.equal(s.at(true), 0);
});

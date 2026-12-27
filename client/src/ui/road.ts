/** Сколько до станции, спокойно и редко: шаг 50 м. Последние триста метров до огней без чисел: там поворот, и огни за ним. Видно огни — строки нет, искать уже нечего. Без DOM: проверяется отдельно. */
import { LISOVA, LIT } from '../world/lit.ts';

const SEEN = LISOVA - LIT, BEND = SEEN + 300;
/** n — метры до станции. Ключ слова и число к нему; null — молчим. */
export const road = (n: number): { key: string; n?: string } | null => n <= SEEN ? null : n < BEND ? { key: 'ui.go.turn' } : n < 1000 ? { key: 'ui.go.m', n: String(Math.round(n / 50) * 50) } : { key: 'ui.go.km', n: (Math.round(n / 100) / 10).toString().replace('.', ',') };

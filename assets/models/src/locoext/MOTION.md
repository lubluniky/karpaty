# Паровоз снаружи: как крутить ходовую

Файл `assets/models/loco-ext.glb`, ноль общий с кабиной (frame `loco`): центр по длине, y=0 головка рельса, вперёд +Z, левый борт +X. Числа живут в `gear.py`, здесь те же.

| Что | Значение |
| --- | --- |
| Радиус колеса `R` | 0,35 м |
| Вынос кривошипа `C` | 0,18 м (ход поршня 0,36 м) |
| Высота оси | 0,35 м |
| Оси `wheel1…4`, z | 1,55; 0,50 (ведущая); −0,55; −1,60 |
| Длина шатуна `L` | 1,40 м |
| Правая сторона | на 90° впереди левой: четыре «чух» на оборот |

**Угол.** `θ += v·dt / R`, вперёд — плюс. На 14 м/с это 6,4 оборота в секунду. В покое θ=0: левый кривошип вверху, правый впереди. `φ = θ` слева, `φ = θ + π/2` справа.

| Узел | Ось в покое | Что меняет игра |
| --- | --- | --- |
| `mv.wheel1…4` | (0; 0,35; z оси) | `rotation.x = θ` |
| `mv.rod_l`, `mv.rod_r` (спарники) | палец ведущей оси | `y = 0,35 + C·cos φ`, `z = 0,50 + C·sin φ`; не поворачиваются |
| `mv.main_l`, `mv.main_r` (шатуны) | там же | те же y и z, `rotation.x = asin(C·cos φ / L)` |
| `mv.piston_l`, `mv.piston_r` (крейцкопф со скалкой) | центр крейцкопфа | `z = 0,50 + C·sin φ + √(L² − (C·cos φ)²)` |
| `mv.ecc_l`, `mv.ecc_r` (тяга эксцентрика) | палец контркривошипа | `ey = 0,35 + 0,075·sin φ`, `ez = 0,50 − 0,075·cos φ`; `rotation.x = asin((ey − 0,46) / Le)`, `Le = 0,7086` |
| `mv.link_l`, `mv.link_r` (кулиса) | (±0,70; 0,76; 1,20) | `d = ez + √(Le² − (0,46 − ey)²) − 1,20`; `rotation.x = −asin(d / 0,30)` |
| `mv.valve_l`, `mv.valve_r` (золотник) | z = 1,20 | `z = 1,20 + d/3` |

`x` у всех остаётся как в файле. Готовый код без новых объектов в кадре:

```ts
export function loco(root: Object3D) {
  const g = (n: string) => root.getObjectByName('mv.' + n)!, W = [1, 2, 3, 4].map((i) => g('wheel' + i)), S = ['l', 'r'].map((s) => ['rod_', 'main_', 'piston_', 'ecc_', 'link_', 'valve_'].map((n) => g(n + s)));
  const R = .35, C = .18, L = 1.4, Z = .5, E = .075, F = .46, LE = Math.hypot(.7, .11);
  return (t: number) => {                                   // t — пройденный путь в метрах
    const a = (t / R) % (Math.PI * 2); for (const w of W) w.rotation.x = a;
    for (let i = 0; i < 2; i++) {
      const p = a + i * Math.PI / 2, c = C * Math.cos(p), s = C * Math.sin(p), [rod, main, pis, ecc, link, val] = S[i];
      rod.position.y = main.position.y = R + c; rod.position.z = main.position.z = Z + s; main.rotation.x = Math.asin(c / L); pis.position.z = Z + s + Math.sqrt(L * L - c * c);
      const ey = R + E * Math.sin(p), ez = Z - E * Math.cos(p), d = ez + Math.sqrt(LE * LE - (F - ey) ** 2) - 1.2;
      ecc.position.y = ey; ecc.position.z = ez; ecc.rotation.x = Math.asin((ey - F) / LE); link.rotation.x = -Math.asin(d / .3); val.position.z = 1.2 + d / 3;
    }
  };
}
```

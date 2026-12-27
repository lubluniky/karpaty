/** Сторона, где стоит чужой, от взгляда по часовой стрелке: 0 впереди, π/2 справа, ±π сзади. dx, dz — от героя к нему. */
export const side = (yaw: number, dx: number, dz: number): number => {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.atan2(dz * s - dx * c, dx * s + dz * c);
};
/** Стоит прямо перед глазами: его и так видно, тень нужна только при ударе. */
export const AHEAD = 0.6;

/** Плохой Wi-Fi: TCP-посредник, который задерживает, замирает, душит и рвёт. Порядок байтов цел, как у настоящего TCP. */
import net from 'node:net';

export interface Weather { /** в одну сторону, мс */ min: number; max: number; /** байт в секунду к клиенту, 0 — без предела */ rate: number; /** доля потерянных пакетов: в TCP это не дыра, а пауза всего потока, пока пакет не пошлют снова, rto мс */ loss?: number; rto?: number }
interface Pipe { q: { at: number; b: Buffer }[]; size: number; free: number; from: net.Socket; to: net.Socket; down: boolean; over: boolean }

export class Proxy {
  weather: Weather = { min: 0, max: 0, rate: 0 };
  /** До этого мига не проходит ничего, потом всё разом. */
  private until = 0;
  /** Связь умерла молча: никто не узнаёт, новые соединения не отвечают. */
  dead = false;
  private pipes = new Set<Pipe>();
  private socks = new Set<net.Socket>();
  private waiting: net.Socket[] = [];
  private srv: net.Server;
  private timer: NodeJS.Timeout;
  port = 0; sent = 0; lost = 0;
  private target: number;
  constructor(target: number) {
    this.target = target;
    this.srv = net.createServer((c) => { this.keep(c); if (this.dead) this.waiting.push(c); else this.join(c); });
    this.timer = setInterval(() => this.pump(), 2);
  }
  private keep(s: net.Socket): void { this.socks.add(s); s.setNoDelay(true); s.on('error', () => {}); s.on('close', () => this.socks.delete(s)); }
  private join(c: net.Socket): void {
    const h = net.connect(this.target, '127.0.0.1');
    this.keep(h);
    for (const [from, to, down] of [[c, h, false], [h, c, true]] as const) {
      const p: Pipe = { q: [], size: 0, free: 0, from, to, down, over: false };
      this.pipes.add(p);
      from.on('data', (b: Buffer) => {
        const w = this.weather, last = p.q.at(-1)?.at ?? 0;
        let late = w.min + Math.random() * (w.max - w.min); if (w.loss && Math.random() < w.loss) { late += w.rto ?? 250; this.lost++; } this.sent++;
        p.q.push({ at: Math.max(last, performance.now() + late), b });
        // Радио держит немного, остальное копится у отправителя.
        if ((p.size += b.length) > 32768) from.pause();
      });
      from.on('close', () => { p.over = true; });
    }
  }
  private pump(): void {
    const now = performance.now();
    if (this.dead || now < this.until) return;
    for (const p of this.pipes) {
      while (p.q.length && p.q[0]!.at <= now && p.free <= now) {
        const { b } = p.q.shift()!;
        p.size -= b.length;
        if (this.weather.rate && p.down) p.free = Math.max(p.free, now - 20) + (b.length / this.weather.rate) * 1000;
        if (!p.to.destroyed) p.to.write(b);
      }
      if (p.over && !p.q.length) { this.pipes.delete(p); p.to.end(); setTimeout(() => p.to.destroy(), 100); } else if (p.size < 16384 && p.from.isPaused()) p.from.resume();
    }
  }
  async listen(): Promise<number> {
    await new Promise<void>((r) => this.srv.listen(0, '127.0.0.1', r));
    return (this.port = (this.srv.address() as net.AddressInfo).port);
  }
  stall(ms: number): void { this.until = performance.now() + ms; }
  /** Соединения пропали навсегда и без прощания; новые проходят. */
  vanish(): void { for (const p of this.pipes) { p.from.removeAllListeners('data'); p.from.on('data', () => {}); } this.pipes.clear(); }
  /** Вся сеть пропала; revive — вернулась, но прежние соединения мертвы. */
  revive(): void { this.vanish(); this.dead = false; for (const c of this.waiting.splice(0)) if (!c.destroyed) this.join(c); }
  close(): void { clearInterval(this.timer); this.srv.close(); for (const s of this.socks) s.destroy(); }
}

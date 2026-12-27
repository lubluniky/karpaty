/**
 * Сколько видеокарта возилась с кадром. Промежуток между кадрами этого не говорит: в нём и скрипт, и соседние вкладки, и ожидание экрана.
 * Ставим метку после кадра и заглядываем, пройдена ли она. Точность — шаг таймера, поэтому храним вилку: в lo мс ещё не готово, в hi мс уже готово.
 * Метка есть в любом WebGL2, таймеры видеокарты Safari не даёт.
 */
const EVERY = 5, FIRST = 3, NEXT = 1, GIVE_UP = 100;

export class GpuClock {
  /** Последний замер, мс; fresh гасит тот, кто его забрал. */
  lo = 0; hi = 0; fresh = false;
  private sync: WebGLSync | null = null; private at = 0; private no = 0; private n = 0; private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly gl: WebGL2RenderingContext;
  constructor(gl: WebGL2RenderingContext) { this.gl = gl; }

  /** Звать сразу после кадра. */
  mark(): void {
    if (this.sync || ++this.n % EVERY) return;
    this.sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!this.sync) return;
    this.gl.flush(); this.at = performance.now(); this.no = 0; clearTimeout(this.timer); this.timer = setTimeout(this.look, FIRST);
  }
  /** Звать в начале кадра: длинный скрипт не даст сработать таймеру, а готовность уже видна. */
  peek(): void { if (this.sync) this.look(); }
  /** Контекст потерян: метка умерла вместе с ним. */
  drop(): void { this.sync = null; this.fresh = false; }

  private readonly look = (): void => {
    const { gl, sync } = this;
    if (!sync) return;
    if (gl.isContextLost()) { this.drop(); return; }
    const done = gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED, t = performance.now() - this.at;
    if (!done && t < GIVE_UP) { this.no = t; clearTimeout(this.timer); this.timer = setTimeout(this.look, NEXT); return; }
    this.lo = done ? this.no : t; this.hi = t; this.fresh = true; gl.deleteSync(sync); this.sync = null;
  };
}

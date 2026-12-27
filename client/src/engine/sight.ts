/**
 * Видно ли на холсте хоть что-то. Последний проход красит каждую точку непрозрачно, а холст у three всегда с прозрачностью, даже когда просим alpha: false.
 * Поэтому прозрачно во всех точках — проход ничего не нарисовал: игрок смотрит на голый фон страницы, а игра и видеокарта об этом молчат.
 * Читаем раз в секунду через буфер и метку: кадр не ждёт видеокарту.
 */
const EVERY = 1000, /** Столько пустых проверок подряд — уже не случайность. */ TWICE = 2, /** Метка не проходит: карта занята, спросим заново. */ LATE = 4000,
  /** После старта и возврата карты идёт сборка: молчим, пока кадры не пойдут ровно столько времени подряд, иначе отнимем карту второй раз посреди неё. */ CALM = 3000, ROUGH = 500, AT = [0.13, 0.37, 0.61, 0.87], N = AT.length * AT.length;
type GL = Pick<WebGL2RenderingContext, 'createBuffer' | 'bindBuffer' | 'bufferData' | 'readPixels' | 'fenceSync' | 'flush' | 'getSyncParameter' | 'deleteSync' | 'getBufferSubData' | 'drawingBufferWidth' | 'drawingBufferHeight'
  | 'PIXEL_PACK_BUFFER' | 'STREAM_READ' | 'RGBA' | 'UNSIGNED_BYTE' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'>;

export class Sight {
  /** Пустых проверок подряд. */
  empty = 0;
  private buf: WebGLBuffer | null = null; private sync: WebGLSync | null = null; private at = 0; private last = 0; private seen = 0; private calm = 0; private readonly px = new Uint8Array(N * 4);
  private readonly gl: GL;
  constructor(gl: GL) { this.gl = gl; } // без сокращения: тесты гоняет сам Node

  /** Сразу после последнего прохода: читаемый буфер — экран. true — холст пуст не первый раз. */
  look(now: number): boolean {
    const { gl } = this;
    if (this.calm < CALM) { const gap = now - this.seen; this.seen = now; this.calm = gap > ROUGH ? 0 : this.calm + gap; return false; }
    if (this.sync) {
      if (gl.getSyncParameter(this.sync, gl.SYNC_STATUS) !== gl.SIGNALED) { if (now - this.at > LATE) { gl.deleteSync(this.sync); this.sync = null; } return false; }
      gl.deleteSync(this.sync); this.sync = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let seen = false; for (let i = 3; i < this.px.length; i += 4) if (this.px[i]) { seen = true; break; }
      this.empty = seen ? 0 : this.empty + 1; return this.empty >= TWICE;
    }
    if (now - this.last < EVERY) return false; this.last = this.at = now;
    if (!this.buf) { this.buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, this.px.length, gl.STREAM_READ); } else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf);
    for (let i = 0; i < N; i++) gl.readPixels(gl.drawingBufferWidth * AT[i % AT.length]! | 0, gl.drawingBufferHeight * AT[i / AT.length | 0]! | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, i * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return false;
  }
  /** Контекст потерян: буфер и метка умерли вместе с ним. */
  drop(): void { this.sync = this.buf = null; this.empty = this.calm = this.seen = 0; }
}

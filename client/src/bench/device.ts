/** На чём меряли. Safari модель не говорит: узнаём по размеру экрана и так и пишем, «похоже на». ?device=… — назвать самому. */
const KNOWN: Record<string, string> = { '420x912@3': 'iPhone Air', '820x1180@2': 'iPad Air 11″', '834x1194@2': 'iPad 11″', '1024x1366@2': 'iPad 13″', '834x1210@2': 'iPad Pro 11″', '1032x1376@2': 'iPad Pro 13″', '402x874@3': 'iPhone Pro', '440x956@3': 'iPhone Pro Max', '390x844@3': 'iPhone', '393x852@3': 'iPhone' };
export interface Device { name: string; system: string; screen: string; card: string; /** рисует процессор — скорость не считается */ soft: boolean; secure: boolean; apple: boolean }

export function device(gl: WebGLRenderingContext | WebGL2RenderingContext): Device {
  const ua = navigator.userAgent, w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height), touch = navigator.maxTouchPoints > 1, dpr = Math.round(devicePixelRatio * 100) / 100;
  const i = gl.getExtension('WEBGL_debug_renderer_info'), card = String(i ? gl.getParameter(i.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).replace(/^ANGLE \((.*)\)$/, '$1');
  const apple = touch && /iPhone|iPad|Macintosh/.test(ua), like = apple ? KNOWN[`${w}x${h}@${dpr}`] : undefined, own = new URLSearchParams(location.search).get('device');
  const v = /Version\/([\d.]+)/.exec(ua)?.[1], chrome = /(?:Chrome|CriOS)\/(\d+)/.exec(ua)?.[1], os = /(?:iPhone )?OS (\d+[_\d]*) like Mac/.exec(ua)?.[1]?.replace(/_/g, '.');
  return {
    name: own ?? (like ? `похоже на ${like}` : apple ? (/iPhone/.test(ua) ? 'iPhone, размер незнаком' : 'iPad, размер незнаком') : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'не Apple'),
    system: `${chrome ? `Chrome ${chrome}` : v ? `Safari ${v}` : 'браузер неизвестен'}${os ? `, в строке браузера iOS ${os}` : ''}`,
    screen: `${screen.width}×${screen.height} @${dpr}, страница ${innerWidth}×${innerHeight}`, card, soft: /llvmpipe|swiftshader|softpipe/i.test(card), secure: isSecureContext, apple: /iPhone|iPad|Macintosh/.test(ua),
  };
}

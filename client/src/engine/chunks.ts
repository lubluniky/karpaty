/**
 * Правки шейдеров three, общие для всех материалов: туман с лучами, помещения, запечённый свет, руки.
 * Подключается раньше, чем соберётся первый материал: его тянет engine/index.ts.
 */
import { Color, Matrix4, ShaderChunk, ShaderLib, UniformsLib, Vector2, Vector3, Vector4, type IUniform } from 'three';
import { BEAMS, shared } from './shared.ts';

/** three копирует униформы каждому материалу. Эти значения при копировании отдают сами себя, и одна запись видна всем. */
function one<T extends { clone(): unknown }>(v: T): T { v.clone = () => v; return v; }
const many = <T extends { clone(): unknown }>(n: number, make: () => T) => Array.from({ length: n }, () => one(make()));

export const ROOMS = 3;
/** Матрица, в которой любая точка снаружи. */
export const nowhere = (m: Matrix4) => m.set(0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 1);

export const fogU = {
  uFogA: { value: one(new Color()) },
  uFogB: { value: one(new Color()) },
  /** дымка вокруг солнца: цвет и направление, ночью чёрный. Пишет небо */
  uFogSun: { value: one(new Color(0)) },
  uFogSunDir: { value: one(new Vector3(0, 0, 1)) },
  /** высота земли, 1/высота слоя, плотность у земли, плотность везде */
  uFogShape: { value: one(new Vector4(0, 0.2, 0.02, 0.004)) },
  uBeamGlow: { value: one(new Vector4(0.02, 0, 0, 0)) },
  /** помещение, в котором камера: мир → коробка от −1 до 1 */
  uFogRoom: { value: one(nowhere(new Matrix4())) },
  uCaveA: { value: one(shared.uCaveA.value) }, uCaveB: { value: one(shared.uCaveB.value) }, uCaveTop: { value: one(shared.uCaveTop.value) }, uCave: { value: one(shared.uCave.value) },
  uCaveSky: { value: one(shared.uCaveSky.value) }, uCaveGlow: { value: one(shared.uCaveGlow.value) }, uCaveHaze: { value: one(shared.uCaveHaze.value) },
  uBeamPos: { value: shared.uBeamPos.value.map(one) },
  uBeamDir: { value: shared.uBeamDir.value.map(one) },
  uBeamColor: { value: shared.uBeamColor.value.map(one) },
};
/** Сколько ночных вещей разом светится и дрожит. */
export const MARKS = 4;
/** Ночные вещи (game/night.ts): отсвет и мелкая дрожь вокруг точки. Не лампа: мест у движка не занимает, теней и вызовов не прибавляет, а слитую обстановку вагона иначе не тронуть. */
export const markU = {
  /** место в сцене и 1/радиус */ uMarkAt: { value: many(MARKS, () => new Vector4(0, -1e4, 0, 1)) },
  /** цвет × сила, w — доля металлического блеска; меньше нуля — пятно только на полу, край мягкий */ uMarkGlow: { value: many(MARKS, () => new Vector4()) },
  /** сдвиг вершин в этом кадре, м */ uMarkShake: { value: many(MARKS, () => new Vector3()) },
  /** x — сколько занято; 0 — шейдер их не считает */ uMarkInfo: { value: one(new Vector2()) },
};
Object.assign(fogU, markU);
export const litU = {
  uRoom: { value: many(ROOMS, () => nowhere(new Matrix4())) },
  uRoomSky: { value: many(ROOMS, () => new Color(0)) },
  uRoomGround: { value: many(ROOMS, () => new Color(0)) },
  /** цвет × яркость запечённых ламп, улицы, огня; последний — низ карты в помещении */
  uBakeLight: { value: [...many(3, () => new Color(1, 1, 1)), one(new Color(0.7, 0.61, 0.52))] },
  /** x — число активных помещений 0..ROOMS */
  uRoomInfo: { value: one(new Vector4(0, 0, 0, 0)) },
  /** ряд окон помещения в осях коробки: первое по z, шаг, последний номер, половина ширины; w = 0 — окон нет */
  uRoomRow: { value: many(ROOMS, () => new Vector4()) },
  /** середина по y, половина высоты, мягкость края по y и по z */
  uRoomPane: { value: many(ROOMS, () => new Vector4(0, 1, 1, 1)) },
  /** две лампы помещения: доли яркости от средней (задняя, передняя) и их z в осях коробки; 1 1 — ровно */
  uRoomLamp: { value: many(ROOMS, () => new Vector4(1, 1, 0, 1)) },
  /** x = 1 — хоть в одном помещении лампы горят неровно; почти всегда 0, и стены долю не считают */
  uRoomUneven: { value: one(new Vector2(0, 0)) },
  /** отсвет топки: отдельно, потому что от ламп он не зависит; на пол идёт 0,6 */
  uRoomFire: { value: many(ROOMS, () => new Color(0)) },
  /** Свет помещения для рук: небо и доля «внутри», пол. Сглажен по времени, иначе на пороге вагона рука меняет цвет за кадр. */
  uHandRoom: { value: many(2, () => new Vector4(0, 0, 0, 0)) },
  /** x — растяжение под свой угол обзора, y — доля глубины */
  uHands: { value: one(new Vector2(1, 0.02)) },
};

/** Для своего ShaderMaterial: { fog: true, uniforms: { ...fogUniforms(), … } }, в шейдере — обычные include fog_*. Нужен mvPosition. */
export const fogUniforms = (): Record<string, IUniform> => ({
  fogColor: { value: new Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2 }, ...fogU,
});

function patch(chunk: keyof typeof ShaderChunk, from: string, to: string): void {
  const s = ShaderChunk[chunk];
  if (s.includes(to)) return;
  if (!s.includes(from)) throw new Error(`three изменился: в ${chunk} нет «${from}»`);
  ShaderChunk[chunk] = s.replace(from, () => to);
}

ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWorld;
  uniform vec4 uMarkAt[ ${MARKS} ];
  uniform vec3 uMarkShake[ ${MARKS} ];
  uniform vec2 uMarkInfo;
#endif
`;
ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogWorld = cameraPosition + mvPosition.xyz * mat3( viewMatrix );
#endif
`;
ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec4 uMarkAt[ ${MARKS} ];
  uniform vec4 uMarkGlow[ ${MARKS} ];
  uniform vec2 uMarkInfo;
  uniform vec3 uFogA;
  uniform vec3 uFogB;
  uniform vec3 uFogSun, uFogSunDir;
  uniform vec4 uFogShape;
  uniform vec4 uBeamGlow;
  uniform mat4 uFogRoom;
  uniform vec4 uBeamPos[ ${BEAMS} ];
  uniform vec4 uBeamDir[ ${BEAMS} ];
  uniform vec4 uBeamColor[ ${BEAMS} ];
  uniform vec4 uCaveA, uCaveB, uCaveTop, uCave, uCaveGlow;
  uniform vec3 uCaveSky, uCaveHaze;
  varying vec3 vFogWorld;

  // Сколько метров до ближайшего портала изнутри горы; 0 — снаружи. От каждого портала гора — это полупространство ниже потолка.
  float karpatyCave( vec3 p ) {
    if ( uCave.x <= 0.0 ) return 0.0;
    float a = dot( p.xz - uCaveA.xy, uCaveA.zw ), b = dot( p.xz - uCaveB.xy, uCaveB.zw );
    vec2 top = a < b ? uCaveTop.xy : uCaveTop.zw; float deep = min( a, b );
    return deep > 0.0 && p.y < top.x + ( top.y + 0.03 ) * deep ? deep : 0.0;
  }
  float karpatyCut( float a, float b ) { return a < 0.0 ? ( b < 0.0 ? 1.0 : a / ( a - b ) ) : ( b < 0.0 ? b / ( b - a ) : 0.0 ); }

  // Цвет дали по направлению взгляда. Небо у горизонта зовёт её же, поэтому шва нет.
  vec3 karpatyHaze( vec3 dir ) { float s = max( dot( dir, uFogSunDir ), 0.0 ); s *= s; return mix( uFogA, uFogB, smoothstep( 0.0, 0.35, dir.y ) ) + uFogSun * ( s * s * ( .3 + .7 * s * s ) ); }

  // Сколько метров до выхода из помещения, в котором камера; 0 — мы на улице.
  float karpatyExit( vec3 dir ) {
    if ( uBeamGlow.y < 0.5 ) return 0.0;
    vec3 q = ( uFogRoom * vec4( cameraPosition, 1.0 ) ).xyz;
    if ( max( abs( q.x ), max( abs( q.y ), abs( q.z ) ) ) >= 1.0 ) return 0.0;
    vec3 v = mat3( uFogRoom ) * dir;
    v += vec3( 1e-5 ) * ( step( vec3( 0.0 ), v ) * 2.0 - 1.0 );
    vec3 t = ( sign( v ) - q ) / v;
    return min( t.x, min( t.y, t.z ) );
  }

  // Свечение лучей в тумане между глазом и точкой в d метрах по dir: отрезок взгляда внутри конуса, на нём обратный квадрат.
  vec3 karpatyBeamsAt( vec3 dir, float d, float home ) {
    if ( uBeamGlow.x <= 0.0 ) return vec3( 0.0 );
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < ${BEAMS}; i ++ ) {
      float far = uBeamPos[ i ].w;
      if ( far <= 0.0 ) continue;
      vec3 axis = uBeamDir[ i ].xyz, w = cameraPosition - uBeamPos[ i ].xyz;
      float c2 = uBeamDir[ i ].w * uBeamDir[ i ].w, b = dot( dir, axis ), e = dot( axis, w ), n = dot( w, dir );
      float A = b * b - c2, B = b * e - c2 * n, C = e * e - c2 * dot( w, w ), D = B * B - A * C;
      if ( D <= 0.0 ) continue;
      // Взгляд вдоль края конуса: A около нуля. Корни без вычитания близких чисел, иначе по кадру идёт пунктирная дуга.
      if ( abs( A ) < 1e-7 ) A = A < 0.0 ? -1e-7 : 1e-7;
      float q = B < 0.0 ? sqrt( D ) - B : - sqrt( D ) - B, r0 = q / A, r1 = C / q, t0 = 0.0, t1 = d;
      if ( A < 0.0 ) { t0 = max( 0.0, min( r0, r1 ) ); t1 = min( d, max( r0, r1 ) ); }
      else if ( b > 0.0 ) t0 = max( 0.0, max( r0, r1 ) );
      else t1 = min( d, min( r0, r1 ) );
      if ( t1 <= t0 || e + b * 0.5 * ( t0 + t1 ) <= 0.0 ) continue;
      // Ближе всего к оси: там ярче. Дальше света уже нет.
      float t = clamp( ( b * e - n ) / max( 1.0 - b * b, 1e-3 ), t0, t1 );
      vec3 v = w + dir * t, u = w + dir * t1;
      float c = max( dot( v, axis ) / max( length( v ), 1e-3 ), dot( u, axis ) / max( length( u ), 1e-3 ) );
      float g = clamp( ( c - uBeamDir[ i ].w ) / ( 1.0 - uBeamDir[ i ].w ), 0.0, 1.0 ), tail = max( 0.0, 1.0 - ( e + b * t ) / far );
      float h = sqrt( max( 0.0, dot( w, w ) - n * n ) + 1.0 );
      float path = ( atan( ( t1 + n ) / h ) - atan( ( t0 + n ) / h ) ) / h;
      // Навстречу луч слепит, от глаз — едва виден.
      float mie = 0.84 / pow( 1.16 + 0.8 * b, 1.5 );
      sum += uBeamColor[ i ].rgb * ( path * mie * tail * tail * ( 0.25 + 0.75 * g ) * smoothstep( 0.0, 0.25, g ) * ( t < home ? 0.12 : 1.0 ) );
    }
    return sum * uBeamGlow.x;
  }
  vec3 karpatyBeams( vec3 dir, float d ) {
    if ( uBeamGlow.x <= 0.0 ) return vec3( 0.0 );
    return karpatyBeamsAt( dir, d, karpatyExit( dir ) );
  }

  // Отрезок взгляда под горой и на воле: сколько закрыла дымка снаружи (x) и под горой (y). Снаружи портал чёрный, изнутри светится туман.
  vec2 karpatyDeep( vec3 p, float d, float home, float low ) {
    float open = min( 1.0, karpatyCut( dot( cameraPosition.xz - uCaveA.xy, uCaveA.zw ), dot( p.xz - uCaveA.xy, uCaveA.zw ) ) + karpatyCut( dot( cameraPosition.xz - uCaveB.xy, uCaveB.zw ), dot( p.xz - uCaveB.xy, uCaveB.zw ) ) );
    float far = d * open, near = d - far;
    if ( uCave.z > 0.0 ) near = max( 0.0, near - home ); else far = max( 0.0, far - home );
    return 1.0 - exp( - vec2( far * ( uFogShape.w + uFogShape.z * low ), near * uCave.y ) );
  }

  // Только плотность дымки (0..1), без расчёта цвета и лучей.
  float karpatyFogAlpha( vec3 p ) {
    vec3 v = p - cameraPosition;
    float d = length( v );
    vec3 dir = v / max( d, 1e-4 );
    float b = clamp( v.y * uFogShape.y, -30.0, 30.0 );
    float a = clamp( ( cameraPosition.y - uFogShape.x ) * uFogShape.y, -1.0, 30.0 );
    float low = min( exp( - a ) * ( abs( b ) > 1e-3 ? ( 1.0 - exp( - b ) ) / b : 1.0 ), 2.5 );
    if ( uCave.x > 0.0 && ( uCave.z > 0.0 || karpatyCave( p ) > 0.0 ) ) { vec2 k = karpatyDeep( p, d, karpatyExit( dir ), low ); return 1.0 - ( 1.0 - k.x ) * ( 1.0 - k.y ); }
    return 1.0 - exp( - max( 0.0, d - karpatyExit( dir ) ) * ( uFogShape.w + uFogShape.z * low ) );
  }

  // rgb — свет дымки, a — сколько она закрывает
  vec4 karpatyFog( vec3 p ) {
    vec3 v = p - cameraPosition;
    float d = length( v );
    vec3 dir = v / max( d, 1e-4 );
    float home = karpatyExit( dir );
    float b = clamp( v.y * uFogShape.y, -30.0, 30.0 );
    float a = clamp( ( cameraPosition.y - uFogShape.x ) * uFogShape.y, -1.0, 30.0 );
    float low = min( exp( - a ) * ( abs( b ) > 1e-3 ? ( 1.0 - exp( - b ) ) / b : 1.0 ), 2.5 );
    if ( uCave.x > 0.0 && ( uCave.z > 0.0 || karpatyCave( p ) > 0.0 ) ) {
      vec2 k = karpatyDeep( p, d, home, low );
      vec3 c = uCave.z > 0.0 ? uCaveHaze * k.y + karpatyHaze( dir ) * k.x * ( 1.0 - k.y ) : karpatyHaze( dir ) * k.x + uCaveHaze * k.y * ( 1.0 - k.x );
      return vec4( c + karpatyBeamsAt( dir, d, home ), 1.0 - ( 1.0 - k.x ) * ( 1.0 - k.y ) );
    }
    float amount = 1.0 - exp( - max( 0.0, d - home ) * ( uFogShape.w + uFogShape.z * low ) );
    return vec4( karpatyHaze( dir ) * amount + karpatyBeamsAt( dir, d, home ), amount );
  }
#endif
`;
/** FOG_ADD в defines — для искр и прочего сложения: дымка гасит, а не красит. */
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_ADD
    gl_FragColor.rgb *= 1.0 - karpatyFogAlpha( vFogWorld );
  #else
    vec4 fogHere = karpatyFog( vFogWorld );
    gl_FragColor.rgb = gl_FragColor.rgb * ( 1.0 - fogHere.a ) + fogHere.rgb;
  #endif
#endif
`;

// Фонарь: яркая середина и слабый ореол вместо ровного круга.
patch('lights_pars_begin', 'return smoothstep( coneCosine, penumbraCosine, angleCosine );', /* glsl */`
	float k = saturate( ( angleCosine - coneCosine ) / ( 1.0 - coneCosine ) );
	return smoothstep( coneCosine, penumbraCosine, angleCosine ) * ( 0.22 + 0.78 * k * k );`);
// Отрицательное затухание — метка лампы, которая уже есть в карте света.
patch('lights_pars_begin', 'pow( lightDistance, decayExponent )', 'pow( max( lightDistance, LAMP_NEAR ), abs( decayExponent ) )');

// Ручной фонарь (отрицательное затухание у прожектора) вплотную не ярче HAND_TOP: глаз привык, видно ткань и черты. Потолок растёт с расстоянием: в лесу на 4 м луч слабее на десятую, с 5 м прежний.
// Рукам в кадре потолок свой, LAMP_NEAR.
patch('lights_pars_begin', 'light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );', `float zFall = getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
#ifndef HANDS
			if ( spotLight.decay < 0.0 ) { float hot = max( spotLight.color.r, max( spotLight.color.g, spotLight.color.b ) ) * zFall / ( HAND_TOP * max( 1.0, lightDistance / 1.5 ) ); hot *= hot; zFall /= sqrt( sqrt( 1.0 + hot * hot ) ); }
#endif
			light.color *= zFall;`);

// Лампа из карты света (отрицательное затухание) на людях и вещах без своей карты: в 30–60 см от плафона не ярче LAMP_TOP, иначе от лица и вязки остаётся белый лист. Стенам её свет уже запечён, они прежние.
patch('lights_pars_begin', 'light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );', `float zFall = getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
#if ! defined( HANDS ) && ! defined( USE_LIGHTMAP )
		if ( pointLight.decay < 0.0 ) { float hot = max( pointLight.color.r, max( pointLight.color.g, pointLight.color.b ) ) * zFall / LAMP_TOP; hot *= hot; zFall /= sqrt( sqrt( 1.0 + hot * hot ) ); }
#endif
		light.color *= zFall;
#ifdef HANDS
		if ( pointLight.decay < 0.0 ) light.color = mix( light.color, vec3( dot( light.color, vec3( 0.35, 0.5, 0.15 ) ) ), LAMP_PALE );
#endif`);

// Помещения и запечённое.
// Руки в двух ладонях от своего фонаря: ближе LAMP_NEAR лампа для них не разгорается, иначе свет режется в белое и чёрное.
patch('lights_pars_begin', 'float getDistanceAttenuation', /* glsl */`
#ifdef HANDS
  #define LAMP_NEAR 2.4
  // Кожа рыжая сама: под рыжей лампой и топкой кисти в кабине выходили кирпичными. Их свет для рук бледнее, но тёплый.
  #define LAMP_PALE 0.45
#else
  #define LAMP_NEAR 0.0
#endif
#define HAND_TOP 4.3
#define LAMP_TOP 3.0
#ifdef USE_FOG
  uniform mat4 uRoom[ ${ROOMS} ];
  uniform vec3 uRoomSky[ ${ROOMS} ];
  uniform vec3 uRoomGround[ ${ROOMS} ];
  // x — сколько помещений, y z w — лампа 0 1 2 стоит на улице
  uniform vec4 uRoomInfo;
  uniform vec4 uRoomRow[ ${ROOMS} ];
  uniform vec4 uRoomPane[ ${ROOMS} ];
  uniform vec4 uRoomLamp[ ${ROOMS} ];
  uniform vec3 uRoomFire[ ${ROOMS} ];
  uniform vec2 uRoomUneven;
#ifdef HANDS
  uniform vec4 uHandRoom[ 2 ];
#endif
  // Доля ближней лампы на длине z: погасла одна — темно под ней, а не во всём вагоне.
  float karpatyHalf( vec4 l, float z ) { return l.x + ( l.y - l.x ) * smoothstep( l.z, l.w, z ); }
  // То же для стен, потолка и плафона: доля от той комнаты, где точка глубже. Стены стоят на самой границе коробки, поэтому край мягче и дальше, чем у karpatyRoom; по длине захвачены и тамбуры.
  float karpatyTilt( vec3 p ) {
    if ( uRoomUneven.x < 0.5 ) return 1.0;
    int n = int( uRoomInfo.x + 0.5 ); float best = 0.0, tilt = 1.0;
    for ( int i = 0; i < ${ROOMS}; i ++ ) {
      if ( i >= n ) break;
      vec3 q = ( uRoom[ i ] * vec4( p, 1.0 ) ).xyz;
      float k = 1.0 - smoothstep( 1.03, 1.15, max( abs( q.x ), max( abs( q.y ), abs( q.z ) * 0.83 ) ) );
      if ( k > best ) { best = k; tilt = 1.0 + ( karpatyHalf( uRoomLamp[ i ], q.z ) - 1.0 ) * k; }
    }
    return tilt;
  }
  // rgb — рассеянный свет помещения, a — насколько мы внутри
  vec4 karpatyRoom( vec3 p, float up ) {
#ifdef HANDS
    return vec4( mix( uHandRoom[ 1 ].rgb, uHandRoom[ 0 ].rgb, up * 0.5 + 0.5 ), uHandRoom[ 0 ].a );
#endif
    vec4 sum = vec4( 0.0 );
    int n = int( uRoomInfo.x + 0.5 );
    for ( int i = 0; i < ${ROOMS}; i ++ ) {
      if ( i >= n ) break;
      vec3 b = ( uRoom[ i ] * vec4( p, 1.0 ) ).xyz, q = abs( b );
      float k = 1.0 - smoothstep( 0.98, 1.03, max( q.x, max( q.y, q.z ) ) );
      sum = max( sum, vec4( mix( uRoomGround[ i ], uRoomSky[ i ], up * 0.5 + 0.5 ) * karpatyHalf( uRoomLamp[ i ], b.z ) + uRoomFire[ i ] * ( 0.8 + 0.2 * up ), 1.0 ) * k );
    }
    return sum;
  }
  // Сколько света уличной лампы доходит до точки p, to — вектор до лампы: в помещение только через окна боковых стен.
  float karpatyPane( vec3 p, vec3 to ) {
    int n = int( uRoomInfo.x + 0.5 );
    for ( int i = 0; i < ${ROOMS}; i ++ ) {
      if ( i >= n ) break;
      vec3 q = ( uRoom[ i ] * vec4( p, 1.0 ) ).xyz;
      if ( max( abs( q.x ), max( abs( q.y ), abs( q.z ) ) ) >= 1.03 ) continue;
      vec3 d = mat3( uRoom[ i ] ) * to;
      if ( uRoomRow[ i ].w <= 0.0 || abs( d.x ) < 1e-4 ) return 0.0;
      // где луч к лампе выходит сквозь стену; лампа ближе стены — стоит в самой стене
      float t = ( sign( d.x ) - q.x ) / d.x;
      if ( t < 0.0 || t > 1.0 ) return 0.0;
      vec3 h = q + d * t;
      float k = clamp( floor( ( h.z - uRoomRow[ i ].x ) / uRoomRow[ i ].y + 0.5 ), 0.0, uRoomRow[ i ].z );
      vec2 e = vec2( uRoomPane[ i ].y - abs( h.y - uRoomPane[ i ].x ), uRoomRow[ i ].w - abs( h.z - uRoomRow[ i ].x - k * uRoomRow[ i ].y ) );
      vec2 s = smoothstep( vec2( 0.0 ), uRoomPane[ i ].zw, e );
      return s.x * s.y;
    }
    return 0.0;
  }
#endif
float getDistanceAttenuation`);
patch('lights_fragment_begin', 'IncidentLight directLight;', /* glsl */`
#if defined( USE_FOG ) && !defined( USE_LIGHTMAP )
  vec4 zRoom = karpatyRoom( vFogWorld, dot( geometryNormal, viewMatrix[ 1 ].xyz ) );
#else
  vec4 zRoom = vec4( 0.0 );
#endif
// Уличной лампе стена помещения — преграда: тени у неё нет, и она светила бы насквозь.
float zIn = zRoom.a;
#if defined( USE_FOG ) && defined( USE_LIGHTMAP )
  zIn = karpatyRoom( vFogWorld, 0.0 ).a;
#endif
  // Гора: x — сколько рассеянного света съела, y — сколько луны. Нужна и запечённому: вагон въезжает в тоннель вместе со всеми.
  vec2 zCave = vec2( 0.0 ); vec3 zGlow = vec3( 0.0 );
#ifdef USE_FOG
  if ( uCave.x > 0.0 ) {
    float deep = karpatyCave( vFogWorld ); zCave = vec2( smoothstep( 0.0, 10.0, deep ), smoothstep( 0.0, 2.5, deep ) );
#ifndef USE_LIGHTMAP
    vec3 v = vFogWorld - uCaveGlow.xyz; zGlow = vec3( 1.0, 0.8, 0.55 ) * uCaveGlow.w * ( 1.0 - zRoom.a ) / ( 1.0 + dot( v, v ) * 0.012 );
#endif
  }
#endif
vec3 zKeep, zShine, zLamp = vec3( 0.0 ), zOpen = vec3( 0.0 );
IncidentLight directLight;`);
// Запечённая поверхность уже несёт весь неподвижный свет: ей остаются живые прожекторы и блики ламп.
patch('lights_fragment_begin', 'getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n#ifdef USE_FOG\nif ( directLight.visible && zIn * uRoomInfo[ UNROLLED_LOOP_INDEX + 1 ] > 0.0 ) directLight.color *= mix( 1.0, karpatyPane( vFogWorld, ( vec4( pointLight.position - geometryPosition, 0.0 ) * viewMatrix ).xyz ), zIn );\n#endif\nzKeep = reflectedLight.directDiffuse; zShine = reflectedLight.directSpecular;');
{
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const s = ShaderChunk.lights_fragment_begin, i = s.indexOf(call), tail = '\n#ifdef USE_LIGHTMAP\nif ( pointLight.decay < 0.0 ) { reflectedLight.directDiffuse = zKeep; zLamp += reflectedLight.directSpecular - zShine; reflectedLight.directSpecular = zShine; zOpen += directLight.color * saturate( dot( geometryNormal, directLight.direction ) ); }\n#endif\n';
  if (i < 0) throw new Error('three изменился: нет RE_Direct');
  if (!s.includes(tail)) ShaderChunk.lights_fragment_begin = s.slice(0, i + call.length) + tail + s.slice(i + call.length);
}
patch('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
#ifdef USE_LIGHTMAP
directLight.color = vec3( 0.0 );
#else
directLight.color *= 1.0 - zRoom.a;
directLight.color *= 1.0 - zCave.y;
#endif
`);
patch('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', `#ifdef USE_LIGHTMAP
irradiance = vec3( 0.0 );
#else
#ifdef USE_FOG
irradiance = mix( irradiance, uCaveSky + zGlow, zCave.x );
#endif
irradiance = irradiance * ( 1.0 - zRoom.a ) + zRoom.rgb;
#endif
#if NUM_LIGHT_PROBE_GRIDS > 0`);
// three отражает полусферу неба ещё и бликом, под горой вместо неба отсвечивает прожектор.
patch('lights_fragment_begin', 'vec3 clearcoatRadiance = vec3( 0.0 );', '\n#ifdef USE_FOG\n\tradiance = mix( radiance, uCaveSky * 0.05 + zGlow * 0.42, zCave.x );\n#endif\n\tvec3 clearcoatRadiance = vec3( 0.0 );');
// Карта света: R лампы (их мигание — lightMapIntensity от Glow), G улица, B огонь, A затенение. В карте корень, чтобы тени не шли ступенями.
patch('lights_fragment_maps', 'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;', `vec3 zBake = lightMapTexel.rgb * lightMapTexel.rgb * 4.0;
#ifdef USE_FOG
zBake.r *= karpatyTilt( vFogWorld );
#endif
vec3 lightMapIrradiance = zBake.r * lightMapIntensity * uBakeLight[ 0 ] + zBake.g * uBakeLight[ 1 ] * ( 1.0 - zCave.x ) + zBake.b * uBakeLight[ 2 ];
// Низ карты: в помещении без ламп глаз привыкает к темноте и различает лавку и проход. Тон тёплый. Форму даёт след погасших ламп: затенение в карте считалось от неба, под крышей оно ноль.
lightMapIrradiance += uBakeLight[ 3 ] * ( 0.55 + 0.45 * min( 1.0, lightMapTexel.r * 2.0 ) ) * zIn;
// У лампы нет тени, и блик светил бы сквозь стену. В помещении он остаётся как есть, на улице — только там, где лампа есть и в карте:
// zOpen — сколько её света дошло бы без стен.
if ( zLamp.r + zLamp.g + zLamp.b > 1e-4 ) {
  float zSeen = min( 1.0, 3.0 * dot( zBake.r * lightMapIntensity * uBakeLight[ 0 ] + zBake.b * uBakeLight[ 2 ], vec3( 1.0 ) ) / ( dot( zOpen, vec3( 1.0 ) ) + 0.01 ) );
  zSeen = mix( zSeen, 1.0, zIn );
  reflectedLight.directSpecular += zLamp * zSeen;
}
// Блик полусферы неба three считает сам, отдельно от карты отражений. Под крышей неба нет: без этого пол в тёмной комнате отсвечивает синим.
#ifdef RE_IndirectSpecular
  radiance *= lightMapTexel.a * min( 1.0, dot( lightMapIrradiance, vec3( 0.6 ) ) + 0.15 );
  radiance *= 1.0 - zIn;
#endif`);
patch('lightmap_pars_fragment', 'uniform float lightMapIntensity;', 'uniform float lightMapIntensity;\nuniform vec3 uBakeLight[ 4 ];');
patch('lights_fragment_maps', 'radiance += iblRadiance;', `iblRadiance *= 1.0 - zCave.x;
#ifdef USE_LIGHTMAP
iblRadiance *= lightMapTexel.a * min( 1.0, dot( lightMapIrradiance, vec3( 0.6 ) ) + 0.15 );
#endif
radiance += iblRadiance;`);
// Рассеянный свет дают небо и помещения, карта отражений — только блики.
patch('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', '');

// Руки: свой угол обзора и узкая полоска глубины у самых глаз, поэтому в стену они не уходят.
patch('common', '#define PI 3.141592653589793', `#ifdef HANDS
uniform vec2 uHands;
#endif
#define PI 3.141592653589793`);
patch('project_vertex', 'gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
#ifdef HANDS
gl_Position.xy *= uHands.x;
gl_Position.z = ( gl_Position.z + gl_Position.w ) * uHands.y - gl_Position.w;
#endif`);

// Ночная вещь дрожит на месте. Люди и руки рядом с ней — нет.
patch('project_vertex', 'mvPosition = modelViewMatrix * mvPosition;', /* glsl */`mvPosition = modelViewMatrix * mvPosition;
#if defined( USE_FOG ) && ! defined( HANDS ) && ! defined( USE_SKINNING )
if ( uMarkInfo.x > 0.5 ) {
  vec3 zAt = cameraPosition + mvPosition.xyz * mat3( viewMatrix ), zMove = vec3( 0.0 );
  for ( int i = 0; i < ${MARKS}; i ++ ) zMove += uMarkShake[ i ] * ( 1.0 - smoothstep( 0.45, 1.0, distance( zAt, uMarkAt[ i ].xyz ) * uMarkAt[ i ].w ) );
  mvPosition.xyz += mat3( viewMatrix ) * zMove;
}
#endif`);
// И светится сама: рассеянный отсвет её же цветом и блик навстречу взгляду, поэтому видно и со стороны, куда лампа не достаёт.
patch('lights_fragment_end', '#if defined( RE_IndirectDiffuse )', /* glsl */`#if defined( USE_FOG ) && ! defined( HANDS )
if ( uMarkInfo.x > 0.5 ) for ( int i = 0; i < ${MARKS}; i ++ ) {
  float zNear = 1.0 - smoothstep( uMarkGlow[ i ].w < 0.0 ? 0.35 : 0.0, 1.0, distance( vFogWorld, uMarkAt[ i ].xyz ) * uMarkAt[ i ].w ), zFace = saturate( dot( geometryNormal, geometryViewDir ) );
  if ( uMarkGlow[ i ].w < 0.0 ) zNear *= smoothstep( 0.3, 0.75, inverseTransformDirection( geometryNormal, viewMatrix ).y ); // круг под ногами: ножки верстака и ведро под ним не загораются
  reflectedLight.indirectDiffuse += uMarkGlow[ i ].rgb * zNear * ( diffuseColor.rgb * ( 0.35 + 0.65 * zFace ) + max( uMarkGlow[ i ].w, 0.0 ) * pow( zFace, 12.0 ) );
}
#endif
#if defined( RE_IndirectDiffuse )`);

Object.assign(UniformsLib.fog, fogU);
for (const s of Object.values(ShaderLib) as { uniforms: Record<string, IUniform> }[]) if (s.uniforms?.fogColor) Object.assign(s.uniforms, fogU, litU);

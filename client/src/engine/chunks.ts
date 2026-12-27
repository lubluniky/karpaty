/**
 * Правки шейдеров three, общие для всех материалов: туман с лучами, помещения, запечённый свет, руки.
 * Подключается раньше, чем соберётся первый материал: его тянет engine/index.ts.
 */
import { Color, Matrix4, ShaderChunk, ShaderLib, UniformsLib, Vector2, Vector4, type IUniform } from 'three';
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
  /** высота земли, 1/высота слоя, плотность у земли, плотность везде */
  uFogShape: { value: one(new Vector4(0, 0.2, 0.02, 0.004)) },
  uBeamGlow: { value: one(new Vector4(0.02, 0, 0, 0)) },
  /** помещение, в котором камера: мир → коробка от −1 до 1 */
  uFogRoom: { value: one(nowhere(new Matrix4())) },
  uBeamPos: { value: shared.uBeamPos.value.map(one) },
  uBeamDir: { value: shared.uBeamDir.value.map(one) },
  uBeamColor: { value: shared.uBeamColor.value.map(one) },
};
export const litU = {
  uRoom: { value: many(ROOMS, () => nowhere(new Matrix4())) },
  uRoomSky: { value: many(ROOMS, () => new Color(0)) },
  uRoomGround: { value: many(ROOMS, () => new Color(0)) },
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
#endif
`;
ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogWorld = cameraPosition + mvPosition.xyz * mat3( viewMatrix );
#endif
`;
ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 uFogA;
  uniform vec3 uFogB;
  uniform vec4 uFogShape;
  uniform vec4 uBeamGlow;
  uniform mat4 uFogRoom;
  uniform vec4 uBeamPos[ ${BEAMS} ];
  uniform vec4 uBeamDir[ ${BEAMS} ];
  uniform vec3 uBeamColor[ ${BEAMS} ];
  varying vec3 vFogWorld;

  // Цвет дали по направлению взгляда. Небо у горизонта зовёт её же, поэтому шва нет.
  vec3 karpatyHaze( vec3 dir ) { return mix( uFogA, uFogB, smoothstep( 0.0, 0.35, dir.y ) ); }

  // Сколько метров до выхода из помещения, в котором камера; 0 — мы на улице.
  float karpatyExit( vec3 dir ) {
    vec3 q = ( uFogRoom * vec4( cameraPosition, 1.0 ) ).xyz;
    if ( max( abs( q.x ), max( abs( q.y ), abs( q.z ) ) ) >= 1.0 ) return 0.0;
    vec3 v = mat3( uFogRoom ) * dir;
    v += vec3( 1e-5 ) * ( step( vec3( 0.0 ), v ) * 2.0 - 1.0 );
    vec3 t = ( sign( v ) - q ) / v;
    return min( t.x, min( t.y, t.z ) );
  }

  // Свечение лучей в тумане между глазом и точкой в d метрах по dir.
  vec3 karpatyBeams( vec3 dir, float d ) {
    vec3 sum = vec3( 0.0 );
    float home = karpatyExit( dir );
    for ( int i = 0; i < ${BEAMS}; i ++ ) {
      float far = uBeamPos[ i ].w;
      if ( far <= 0.0 ) continue;
      vec3 axis = uBeamDir[ i ].xyz, w = cameraPosition - uBeamPos[ i ].xyz;
      float b = dot( dir, axis ), e = dot( axis, w ), open = max( 1.0 - b * b, 1e-3 );
      // Где взгляд ближе всего к оси луча. Когда смотрим вдоль неё, берём точку недалеко перед глазами.
      float t = clamp( ( b * e - dot( dir, w ) ) / open, min( d * 0.5, 1.6 ), d );
      vec3 v = w + dir * t;
      float s = dot( v, axis );
      if ( s <= 0.0 || s >= far ) continue;
      float c = uBeamDir[ i ].w, edge = 0.06 + s * sqrt( 1.0 - c * c ) / c;
      float g = max( 0.0, 1.0 - max( 0.0, dot( v, v ) - s * s ) / ( edge * edge ) ), tail = 1.0 - s / far;
      sum += uBeamColor[ i ] * ( g * g * tail * tail * min( min( d, 14.0 ), 1.3 * edge / sqrt( open ) ) / ( 1.5 + s * s * 0.25 ) * ( t < home ? 0.12 : 1.0 ) );
    }
    return sum * uBeamGlow.x;
  }

  // rgb — свет дымки, a — сколько она закрывает
  vec4 karpatyFog( vec3 p ) {
    vec3 v = p - cameraPosition;
    float d = length( v );
    vec3 dir = v / max( d, 1e-4 );
    float b = clamp( v.y * uFogShape.y, -30.0, 30.0 );
    float a = clamp( ( cameraPosition.y - uFogShape.x ) * uFogShape.y, -1.0, 30.0 );
    float low = min( exp( - a ) * ( abs( b ) > 1e-3 ? ( 1.0 - exp( - b ) ) / b : 1.0 ), 2.5 );
    float amount = 1.0 - exp( - max( 0.0, d - karpatyExit( dir ) ) * ( uFogShape.w + uFogShape.z * low ) );
    return vec4( karpatyHaze( dir ) * amount + karpatyBeams( dir, d ), amount );
  }
#endif
`;
/** FOG_ADD в defines — для искр и прочего сложения: дымка гасит, а не красит. */
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  vec4 fogHere = karpatyFog( vFogWorld );
  gl_FragColor.rgb *= 1.0 - fogHere.a;
  #ifndef FOG_ADD
    gl_FragColor.rgb += fogHere.rgb;
  #endif
#endif
`;

// Фонарь: яркая середина и слабый ореол вместо ровного круга.
patch('lights_pars_begin', 'return smoothstep( coneCosine, penumbraCosine, angleCosine );', /* glsl */`
	float k = saturate( ( angleCosine - coneCosine ) / ( 1.0 - coneCosine ) );
	return smoothstep( coneCosine, penumbraCosine, angleCosine ) * ( 0.22 + 0.78 * k * k );`);
// Отрицательное затухание — метка лампы, которая уже есть в карте света.
patch('lights_pars_begin', 'pow( lightDistance, decayExponent )', 'pow( lightDistance, abs( decayExponent ) )');

// Помещения и запечённое.
patch('lights_pars_begin', 'float getDistanceAttenuation', /* glsl */`
#ifdef USE_FOG
  uniform mat4 uRoom[ ${ROOMS} ];
  uniform vec3 uRoomSky[ ${ROOMS} ];
  uniform vec3 uRoomGround[ ${ROOMS} ];
  // rgb — рассеянный свет помещения, a — насколько мы внутри
  vec4 karpatyRoom( vec3 p, float up ) {
    vec4 sum = vec4( 0.0 );
    for ( int i = 0; i < ${ROOMS}; i ++ ) {
      vec3 q = abs( ( uRoom[ i ] * vec4( p, 1.0 ) ).xyz );
      float k = 1.0 - smoothstep( 0.98, 1.03, max( q.x, max( q.y, q.z ) ) );
      sum = max( sum, vec4( mix( uRoomGround[ i ], uRoomSky[ i ], up * 0.5 + 0.5 ), 1.0 ) * k );
    }
    return sum;
  }
#endif
float getDistanceAttenuation`);
patch('lights_fragment_begin', 'IncidentLight directLight;', /* glsl */`
#ifdef USE_FOG
  vec4 zRoom = karpatyRoom( vFogWorld, dot( geometryNormal, viewMatrix[ 1 ].xyz ) );
#else
  vec4 zRoom = vec4( 0.0 );
#endif
vec3 zKeep;
IncidentLight directLight;`);
// Запечённая поверхность уже несёт весь неподвижный свет: ей остаются живые прожекторы и блики ламп.
patch('lights_fragment_begin', 'getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); zKeep = reflectedLight.directDiffuse;');
{
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const s = ShaderChunk.lights_fragment_begin, i = s.indexOf(call), tail = '\n#ifdef USE_LIGHTMAP\nif ( pointLight.decay < 0.0 ) reflectedLight.directDiffuse = zKeep;\n#endif\n';
  if (i < 0) throw new Error('three изменился: нет RE_Direct');
  if (!s.includes(tail)) ShaderChunk.lights_fragment_begin = s.slice(0, i + call.length) + tail + s.slice(i + call.length);
}
patch('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
#ifdef USE_LIGHTMAP
directLight.color = vec3( 0.0 );
#else
directLight.color *= 1.0 - zRoom.a;
#endif
`);
patch('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', `#ifdef USE_LIGHTMAP
irradiance = vec3( 0.0 );
#else
irradiance = irradiance * ( 1.0 - zRoom.a ) + zRoom.rgb;
#endif
#if NUM_LIGHT_PROBE_GRIDS > 0`);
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

Object.assign(UniformsLib.fog, fogU);
for (const s of Object.values(ShaderLib) as { uniforms: Record<string, IUniform> }[]) if (s.uniforms?.fogColor) Object.assign(s.uniforms, fogU, litU);

/** Туман: густой у земли, редеет с высотой, теплеет вокруг огня. Заменяет ShaderChunk.fog_*, поэтому работает во всех материалах three и в чужих шейдерах с теми же include. */
import { Color, ShaderChunk, ShaderLib, UniformsLib, Vector4, type IUniform } from 'three';

/** three копирует униформы каждому материалу. Эти значения при копировании отдают сами себя, и одна запись видна всем. */
function one<T extends { clone(): unknown }>(v: T): T { v.clone = () => v; return v; }

export const fog = {
  uFogA: { value: one(new Color()) },
  uFogB: { value: one(new Color()) },
  uFogWarm: { value: one(new Color()) },
  /** xyz огня и радиус */
  uFogFire: { value: one(new Vector4(0, -999, 0, 0)) },
  /** высота земли, 1/высота слоя, плотность у земли, плотность везде */
  uFogShape: { value: one(new Vector4(0, 0.2, 0.02, 0.004)) },
};

/** Для своего ShaderMaterial: { fog: true, uniforms: { ...fogUniforms(), … } }, в шейдере — обычные include fog_*. Нужен mvPosition. */
export const fogUniforms = (): Record<string, IUniform> => ({
  fogColor: { value: new Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2 }, ...fog,
});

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
  uniform vec3 uFogWarm;
  uniform vec4 uFogFire;
  uniform vec4 uFogShape;
  varying vec3 vFogWorld;
  // Цвет дали по направлению взгляда. Небо у горизонта зовёт её же, поэтому шва нет.
  vec3 karpatyHaze( vec3 dir ) { return mix( uFogA, uFogB, smoothstep( 0.0, 0.35, dir.y ) ); }
  // rgb — цвет дымки, a — сколько её между глазом и точкой
  vec4 karpatyFog( vec3 p ) {
    vec3 v = p - cameraPosition;
    float d = length( v );
    vec3 dir = v / max( d, 1e-4 );
    float b = clamp( v.y * uFogShape.y, -30.0, 30.0 );
    float a = clamp( ( cameraPosition.y - uFogShape.x ) * uFogShape.y, -1.0, 30.0 );
    float low = min( exp( - a ) * ( abs( b ) > 1e-3 ? ( 1.0 - exp( - b ) ) / b : 1.0 ), 2.5 );
    vec3 q = cameraPosition + dir * clamp( dot( uFogFire.xyz - cameraPosition, dir ), 0.0, d ) - uFogFire.xyz;
    float g = clamp( 1.0 - dot( q, q ) / max( uFogFire.w * uFogFire.w, 1e-3 ), 0.0, 1.0 );
    g *= g;
    float amount = 1.0 - exp( - d * ( uFogShape.w + uFogShape.z * low ) * ( 1.0 + g ) );
    return vec4( karpatyHaze( dir ) + uFogWarm * g, amount );
  }
#endif
`;
/** FOG_ADD в defines — для искр и прочего сложения: дымка гасит, а не красит. */
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  vec4 fogHere = karpatyFog( vFogWorld );
  #ifdef FOG_ADD
    gl_FragColor.rgb *= 1.0 - fogHere.a;
  #else
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogHere.rgb, fogHere.a );
  #endif
#endif
`;

// Край карты теней растворяется, а не обрывается чертой. Первое вхождение — ветка PCF, она у нас единственная.
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(
  'return mix( 1.0, shadow, shadowIntensity );',
  'vec2 rim = abs( shadowCoord.xy * 2.0 - 1.0 ); return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.8, 0.98, max( rim.x, rim.y ) ) ) );',
);

Object.assign(UniformsLib.fog, fog);
for (const s of Object.values(ShaderLib) as { uniforms: Record<string, IUniform> }[]) if (s.uniforms?.fogColor) Object.assign(s.uniforms, fog);

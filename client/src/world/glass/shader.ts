/** Шейдер стекла: один проход, фон не читает. Цвет уже умножен на прозрачность: отражение прибавляется, пар и грязь закрывают. */

export const PANES = 16;

/** Улица и лампы: нужны и вершинам, и точкам. */
const BOTH = /* glsl */`
uniform vec3 uFogLow, uFogHigh, uMoonC;
uniform vec4 uMoon;
uniform float uFlash;
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
#endif
#if NUM_SPOT_LIGHTS > 0
struct SpotLight { vec3 position; vec3 direction; vec3 color; float distance; float decay; float coneCos; float penumbraCos; };
uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
#endif

// Улица в направлении d (в осях камеры): низ чёрный, у горизонта светлее, вверху ночь.
vec3 street( vec3 d ) {
  float up = dot( d, viewMatrix[ 1 ].xyz );
  vec3 c = mix( uFogLow, uFogHigh, smoothstep( .02, .55, up ) );
  c *= mix( .1, 1., smoothstep( -.12, .16, up ) );
  float m = max( dot( d, ( viewMatrix * vec4( uMoon.xyz, 0. ) ).xyz ), 0. );
  return c * ( 1. + 9. * uFlash ) + uMoonC * uMoon.w * ( pow( m, 90. ) * 1.4 + pow( m, 8. ) * .05 );
}
float falloff( float d, float range, float decay ) {
  float a = 1. / max( pow( d, abs( decay ) ), .01 ); if ( range > 0. ) { float k = d / range; k *= k; a *= pow2( saturate( 1. - k * k ) ); }
  return a;
}
`;

export const VERT = /* glsl */`
#include <common>
${BOTH}
attribute vec3 aT, aN;
attribute vec4 aPane;
attribute float aId;
uniform vec4 uPane[ ${PANES} ];
uniform float uFrost[ ${PANES} ];
/** дрожь: x — где по вагону, y — сейчас, z — 1/ширина² */
uniform vec3 uShake;

varying vec4 vPane;
varying vec3 vView, vP;
flat varying vec3 vT, vB, vN, vLT, vLN, vEye;
flat varying vec4 vOwn;
flat varying float vId, vFrost;
uniform vec3 uBoxMin, uBoxMax, uFogA, uFogB;
uniform vec4 uFogShape;
/** свет ламп на стекле, улица за точкой, дымка перед стеклом: всё это плавное, вершин хватает */
varying vec3 vLit, vNight;
varying vec4 vHaze;
flat varying vec3 vAhead;
void main() {
  vPane = aPane; vP = position; vLT = aT; vLN = aN; vId = aId; vOwn = uPane[ int( aId ) ]; vFrost = uFrost[ int( aId ) ];
  vEye = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;
  mat3 m = mat3( modelViewMatrix );
  vT = normalize( m * aT ); vB = normalize( m * vec3( 0.0, 1.0, 0.0 ) ); { float d = position.z - uShake.x, k = abs( aN.x ) > .5 ? uShake.y * exp( - d * d * uShake.z ) : 0.; vec3 t = normalize( aN + aT * k + vec3( 0., k * .7, 0. ) ); vLN = t; vN = normalize( m * t ); }
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  vView = mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  vLit = vec3( 0.0 );
#if NUM_POINT_LIGHTS > 0
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) { vec3 l = pointLights[ i ].position - vView; float d = length( l ); vLit += pointLights[ i ].color * falloff( d, pointLights[ i ].distance, pointLights[ i ].decay ) * abs( dot( l, vN ) ) / d; }
#endif
  float dist = length( vView ); vNight = street( vView / dist ); vAhead = street( dot( position - vEye, aN ) > 0.0 ? vN : - vN );
  vec3 w = ( modelMatrix * vec4( position, 1.0 ) ).xyz; float b = clamp( ( w.y - cameraPosition.y ) * uFogShape.y, -30.0, 30.0 ), a = clamp( ( cameraPosition.y - uFogShape.x ) * uFogShape.y, -1.0, 30.0 );
  float low = min( exp( - a ) * ( abs( b ) > 1e-3 ? ( 1.0 - exp( - b ) ) / b : 1.0 ), 2.5 ); vec3 q = max( uBoxMin - vEye, vEye - uBoxMax );
  // из своего вагона дымки перед стеклом нет
  float haze = ( 1.0 - exp( - dist * ( uFogShape.w + uFogShape.z * low ) ) ) * step( -0.02, max( q.x, max( q.y, q.z ) ) );
  vHaze = vec4( mix( uFogA, uFogB, smoothstep( 0.0, 0.35, ( w.y - cameraPosition.y ) / dist ) ), haze );
}`;

export const FRAG = /* glsl */`
#include <common>
${BOTH}
uniform float uTime, uRain, uSteam, uDirt, uFast, uInside, uMirror, uVeil, uSnapOn;
/** пробег ручейков, м: у борта и у стекла по ходу */
uniform vec2 uRun;
/** куда течёт: xy — нынешнее направление, zw — прежнее; у борта и у стекла по ходу */
uniform vec4 uFlow[ 2 ];
/** xy — какая доля столбцов уже течёт по-новому, zw — чётность узора */
uniform vec4 uTurn;
uniform vec3 uBoxMin, uBoxMax, uAt;
uniform vec4 uMarkAt[ MARKS ], uMarkGlow[ MARKS ];
uniform vec2 uMarkInfo;
uniform samplerCube uEnv;
uniform sampler2D uTile, uMask, uCrack, uSnap;
uniform mat4 uSnapM;
varying vec4 vPane;
varying vec3 vView, vP;
flat varying vec3 vT, vB, vN, vLT, vLN, vEye;
flat varying vec4 vOwn;
flat varying float vId, vFrost;
varying vec3 vLit, vNight;
varying vec4 vHaze;
flat varying vec3 vAhead;

#ifdef CLEAR
#define BIG .023
#else
#define BIG .0175
#endif
vec3 h3( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }

// Стоячие капли. xy — наклон капли, z — сколько она закрывает, w — насколько близко к краю
vec4 still( vec2 q, float cell, float amt, float seed, float px, float wiped ) {
  vec2 g = q / cell, i = floor( g ), f = g - i - .5;
  vec3 r = h3( i + seed );
  float t = uTime * ( .015 + .04 * r.z ) + r.x * 7., c = floor( t ), a = t - c;
  vec3 k = h3( i + seed + mod( c, 97. ) * 3.17 );
#ifdef CLEAR
  k.z = sqrt( k.z ) * .92; // на лобовом капли крупнее и ровнее
#endif
  float R = ( .1 + .34 * k.z * k.z * k.z ) * smoothstep( 0., .06, a ) * smoothstep( 1., .8, a ) * wiped;
  if ( r.y > amt || R < .02 ) return vec4( 0. );
#ifdef CLEAR
  R *= smoothstep( 0., .09, amt - r.y ); // к середине капля мельчает, а не режется
#endif
  vec2 d = f - ( k.xy - .5 ) * ( 1. - 2. * R );
  d.y *= .9; d.x *= 1. + .3 * clamp( d.y / R, -.6, 1. );
  float e = length( d ) / R;
  return vec4( d / R, smoothstep( 1., 1. - clamp( px / ( R * cell ), .06, .9 ), e ) * smoothstep( 1.1, .35, px / ( R * cell ) ), e );
}

// Дорожка почти прямая: крупная волна читалась червяком.
float bend( float y, float h ) { return .0014 * sin( y * 13. + h * 40. ) + .0006 * sin( y * 53. + h * 91. ); }

// Ползущие капли: столбцы вдоль течения, за каплей мокрый след с бусинами. Возвращает как still, в track — чистая полоса.
vec4 slide( vec2 q, vec2 dir, float run, float amt, float seed, float px, inout float track, vec2 turn ) {
  const float W = .036;
  vec2 p = vec2( q.x * dir.y - q.y * dir.x, dot( q, dir ) );
  float col = floor( p.x / W ); vec3 r = h3( vec2( col, seed ) );
  if ( r.z < turn.x || r.z >= turn.y ) return vec4( 0. );
  float x = ( p.x / W - col - .5 ) * W, L = mix( .16, .42, r.y );
  float v = p.y - run * ( .45 + 1.1 * r.x ) - r.y * 9., n = floor( v / L ), s = v - n * L;
  vec3 k = h3( vec2( col * 7. + seed, n ) );
  if ( k.x > amt ) return vec4( 0. );
  // держится, потом срывается
  float w = run * 5. + k.z * 6.28, s0 = L * ( .72 + .2 * sin( w + .8 * sin( w ) ) );
  float R = .0022 + .0042 * k.y * k.y, back = s0 - s;
#ifdef CLEAR
  R *= smoothstep( 0., .09, amt - k.x );
#endif
  vec2 d = vec2( x - bend( p.y + back, r.x ), - back );
  d.y *= ( back > 0. ? .62 : 1. ) / ( 1. + 1.6 * uFast ); d.x *= 1. + max( 0., back / R ) * .25;
  float e = length( d ) / R, m = x - bend( p.y, r.x );
  vec4 o = vec4( d / R, smoothstep( 1., 1. - clamp( px / R, .06, .9 ), e ) * smoothstep( 1.3, .4, px / R ), e );
  float tail = step( 0., back ) * smoothstep( s0, s0 * .35, back );
#ifdef CLEAR
  R *= .5; // след у машиниста тонкий: глаз близко, широкий читался шнурком
#endif
  track = max( track, smoothstep( R * 1.05, R * .5, abs( m ) ) * tail );
  // сам след — тонкая линза вдоль течения
  float film = smoothstep( R * .95, R * .6, abs( m ) ) * tail * ( .3 + .4 * uFast ) * smoothstep( 1.3, .4, px / R );
  if ( film > o.z ) o = vec4( m / R, 0., film, abs( m ) / R );
  // бусины остаются на стекле и сохнут
  float B = .0085, b = floor( p.y / B ), z = h3( vec2( b, col + seed ) ).x;
  float Rb = R * ( .2 + .42 * z ) * tail * step( .3, z ) * step( R, back );
  vec2 db = vec2( m + ( z - .5 ) * R * .8, p.y - ( b + .5 ) * B );
  float eb = Rb > 1e-5 ? length( db ) / Rb : 9., cb = smoothstep( 1., 1. - clamp( px / max( Rb, 1e-5 ), .06, .9 ), eb ) * smoothstep( 1.1, .35, px / max( Rb, 1e-5 ) );
  if ( cb > o.z ) o = vec4( db / Rb, cb, eb );
  o.xy = vec2( o.x * dir.y + o.y * dir.x, - o.x * dir.x + o.y * dir.y );
  return o;
}

// Морозные перья: растут от рамы внутрь. d — расстояние до рамы, u — место вдоль неё. x — лёд, y — грань, которая ловит свет
vec2 fern( float u, float d, float reach, float W, float seed, float px ) {
  vec2 best = vec2( 0. ); float i = floor( u / W );
  for ( float k = -1.; k < 1.5; k ++ ) {
    vec3 r = h3( vec2( i + k, seed ) ), z = h3( vec2( i + k, seed + 9. ) ); float L = reach * ( .25 + 1.05 * r.z * r.z ), t = d / L;
    if ( t >= 1. ) continue;
    // стволы гнутся и клонятся кто куда
    float x = u - ( i + k + .5 + ( r.x - .5 ) * .9 ) * W - d * ( r.y - .5 ) * 1.9 - d * d * ( z.x - .5 ) * 9. / max( .3, reach * 6. ), ax = abs( x ), left = step( 0., x );
    float gap = W * ( .06 + .05 * z.y ), v = ( d - ax * ( .75 + .7 * z.z ) - ax * ax * 6. ) / gap, n = floor( v ), ridge = 1. - abs( fract( v ) - .5 ) * 2., keep = smoothstep( .8, .25, px / gap );
    vec3 b = h3( vec2( n, seed + r.x * 50. + left * 3. ) );
    float len = W * ( .25 + .75 * b.x ) * sqrt( 1. - t ), body = smoothstep( len, len * .3, ax ) * ( .45 + .55 * b.y );
    float stem = smoothstep( .0014 + px, .0002, ax ) * ( 1. - t );
    float ice = max( body * mix( .45, .15 + .7 * smoothstep( .15, .9, ridge ), keep ), stem * .8 ) * smoothstep( 1., .5, t );
    best = max( best, vec2( ice, max( stem, ridge * ridge * body * keep * b.z ) ) );
  }
  return best;
}

// Салон через куб с поправкой на стены: отражение сдвигается вместе с головой. d — в осях вагона.
vec3 room( vec3 d ) {
  vec3 e = d + vec3( 1e-5 ), t = ( mix( uBoxMin, uBoxMax, step( vec3( 0. ), e ) ) - vP ) / e;
  vec3 hit = vP + d * max( 0., min( t.x, min( t.y, t.z ) ) );
  vec3 c = textureCube( uEnv, hit - uAt ).rgb;
#ifdef MIRROR
  vec4 s = uSnapM * vec4( hit, 1. ); vec2 u = s.xy / max( s.w, 1e-3 ) * .5 + .5, m = smoothstep( vec2( 0. ), vec2( .04 ), u ) * smoothstep( vec2( 1. ), vec2( .96 ), u );
  c = mix( c, texture2D( uSnap, u ).rgb, m.x * m.y * step( .01, s.w ) * uSnapOn );
#endif
  return min( c, vec3( 12. ) );
}
// Блик без exp: дешевле, а край мягче
float glint( vec3 d, vec3 l, float k ) { float x = 1. + ( 1. - dot( d, l ) ) * k; x *= x; return 1. / ( x * x ); }

void main() {
  vec2 q = vPane.xy, uv = q / vPane.zw * .5 + .5;
  float dist = length( vView ), px = max( length( dFdx( q ) ), length( dFdy( q ) ) );
  vec3 V = vView / dist, LV = normalize( vP - vEye );
  float in_ = step( 0., dot( LV, vLN ) );
  vec3 Nf = in_ > .5 ? - vN : vN, LNf = in_ > .5 ? - vLN : vLN;
  float rain = uRain * vOwn.z * ( 1. - vOwn.y );

  vec4 tile = texture2D( uTile, q * 1.35 + vId * .37 ), fine = texture2D( uTile, q * 5.1 + vId * .61 );
  vec2 cellUv = vec2( mod( vId, 4. ), floor( vId * .25 ) );
  vec2 mask = texture2D( uMask, ( cellUv + clamp( uv, .01, .99 ) ) * .25 ).rg;

  // --- вода ---
  vec2 qw = q + ( fine.ra - .5 ) * .0035;
  vec4 drop = vec4( 0. ); float track = 0., thin = 1., lane = 1., rim = 1.;
#ifdef CLEAR
  // окно машиниста: по краям густо, середина чище, путь должен читаться
  { vec2 k = abs( q ) / vPane.zw; rim = smoothstep( .4, .95, max( k.x, k.y ) + ( tile.r - .5 ) * .3 ); thin = mix( .32, 1.45, rim ); lane = mix( .1, .9, smoothstep( .35, .9, k.x ) ); }
#endif
  if ( rain > .003 ) {
    int kind = abs( vLN.z ) > .7 ? 1 : 0;
    float run = kind == 0 ? uRun.x : uRun.y, turn = kind == 0 ? uTurn.x : uTurn.y; vec4 flow = uFlow[ kind ]; float odd = kind == 0 ? uTurn.z : uTurn.w; vec2 qs = q + vId * 1.7;
    float many = min( 1., rain * ( .8 + .7 * uFast ) ) * lane;
#ifdef CLEAR
    many = max( many, .22 * lane ); // старые дорожки, сухие
#endif
    drop = slide( qs, flow.xy, run, many, 3. + odd, px, track, vec2( 0., turn ) );
#ifndef LOW
    if ( turn < 1. ) { vec4 o = slide( qs, flow.zw, run, many, 4. - odd, px, track, vec2( turn, 1. ) ); if ( o.z > drop.z ) drop = o; }
#endif
    float dry = ( 1. - track * .95 ) * ( 1. - .3 * uFast ), bead = rain;
#ifdef CLEAR
    bead = .6 + .4 * rain; // мелкие капли сидят на лобовом и после дождя
#endif
    vec4 o = still( qw + vId, BIG, max( rain * ( .7 - .4 * uFast ), ( bead - rain ) * .5 ) * min( 1.2, thin * 1.4 ), 11., px, dry ); if ( o.z > drop.z ) drop = o;
#ifndef LOW
    o = still( mix( q, qw, .35 ) * mat2( .8, .6, -.6, .8 ) + vId, .0066, bead * .5 * min( 1.4, thin * 1.5 ), 29., px, dry ); o.xy = o.xy * mat2( .8, -.6, .6, .8 ); if ( o.z > drop.z ) drop = o;
#endif
  }
  float cov = drop.z * step( .001, dot( drop, drop ) );

  // --- пар и грязь ---
  vec2 side = vPane.zw - abs( q );
  float edge = min( side.x, side.y ) + ( tile.r - .5 ) * .11 + ( tile.b - .5 ) * .05;
  float low = uv.y * .22;
  float steam = saturate( uSteam * 1.5 - smoothstep( 0., .34, edge + low * .5 - uSteam * .16 ) * ( 1.25 - uSteam * .55 ) );
  steam = saturate( steam * ( .82 + .36 * fine.b ) );
#ifdef CLEAR
  steam *= mix( .25, 1., rim );
#endif
  steam = max( steam, mask.g * ( .75 + .3 * fine.b ) ) * ( 1. - mask.r ) * ( 1. - .55 * track );
  // --- иней: от рамы к середине, середина всегда чистая ---
  float ice = 0., facet = 0.;
  if ( vFrost > .001 ) {
    float small = min( vPane.z, vPane.w ), reach = small * ( .12 + .5 * vFrost + .3 * vFrost * vFrost ) * smoothstep( 0., .12, vFrost );
    bool tall = side.x < side.y; float d = min( side.x, side.y ), u = tall ? q.y : q.x, wall = tall ? step( 0., q.x ) : 2. + step( 0., q.y );
    // в углах холоднее, снизу тоже; край гуляет, поэтому перья не стоят по линейке
    float cold = reach * ( .72 + .45 * smoothstep( small * .95, 0., max( side.x, side.y ) ) + .2 * step( 1.5, wall ) * step( wall, 2.5 ) + .5 * ( tile.r - .5 ) );
    vec2 wq = vec2( u, d ) + ( vec2( tile.b, fine.r ) - .5 ) * vec2( .02, .012 );
    vec2 big = fern( wq.x, wq.y, cold * 1.2, .1, wall * 7. + vId * 13. + 5., px ), tiny = fern( wq.x + .031, wq.y, cold * .9, .038, wall * 11. + vId * 17. + 71., px );
    // сплошная корка у рамы: зерно, просветы, рваный край
    vec4 grain = textureLod( uTile, q * 13. + vId * .23, max( 0., log2( px * 13. * 256. ) ) );
    float crust = smoothstep( cold * .85, cold * .1, d + ( tile.b - .5 ) * .07 + ( fine.b - .5 ) * .03 ), pick = smoothstep( .35, .75, grain.b * .55 + grain.a * .45 );
    ice = 1. - ( 1. - big.x * .92 ) * ( 1. - tiny.x * .7 ) * ( 1. - crust * ( .3 + .2 * vFrost + .5 * pick * fine.b + .3 * smoothstep( cold * .3, 0., d ) ) );
    ice = saturate( ice ) * ( 1. - mask.r ); facet = max( max( big.y, tiny.y * .7 ), crust * pick * .45 );
    // середину держим открытой при любом узоре
    ice *= smoothstep( small * .9, small * .62, d ); facet *= ice;
    cov *= 1. - ice; track *= 1. - ice; steam = max( steam * ( 1. - ice ), vFrost * .1 * smoothstep( cold * 1.5, cold * .4, d ) );
  }
  float dirt = uDirt * saturate( ( .04 + .5 * smoothstep( .11, .0, edge ) + .22 * smoothstep( .5, .95, tile.r ) ) * ( .5 + fine.r ) + .35 * fine.g * smoothstep( .3, .7, tile.a ) );

  // --- трещина ---
  vec3 bent = vec3( 0. ); float crack = 0.;
#ifndef LOW
  if ( vOwn.x > .001 ) {
    vec2 cq = ( q + ( fine.ra - .5 ) * .0028 - ( h3( vec2( vOwn.w, 2. ) ).xy - .5 ) * vPane.zw * .8 ) / .9;
    vec2 cr = texture2D( uCrack, cq + .5 ).rg; float reach = smoothstep( vOwn.x * .75, vOwn.x * .55, length( cq ) );
    float wd = max( px * .55, .00022 + .0004 * smoothstep( .3, .0, length( cq ) ) ), line = smoothstep( wd * 1.7, wd * .5, cr.r * .02 );
    // скол ловит свет под своим углом: где вспыхнул, где чёрный; у середины крошка
    float spark = smoothstep( .42, .85, tile.b * .6 + fine.b * .5 ); crack = line * reach * ( .1 + 1.3 * spark * spark ) + smoothstep( .035, .0, length( cq ) ) * smoothstep( .5, .8, fine.a ) * reach * .7;
    bent = ( h3( vec2( floor( cr.g * 24. + .5 ), 5. ) ) - .5 ) * .05 * reach;
  }
#endif

  // --- свет: что падает на стекло, что видно в капле, чем бликует гладкое ---
  vec3 dN = vT * drop.x + vB * drop.y;
  vec3 through = normalize( Nf * -.72 - dN * 1.05 + V * .35 );
  vec3 dropN = normalize( Nf * max( .15, 1. - drop.w * drop.w * .8 ) + dN * .9 );
  vec3 mirrorN = normalize( Nf + vT * ( ( tile.r - .5 ) * .011 + bent.x ) + vB * ( ( .5 - tile.r ) * .007 + bent.y ) );
  vec3 R = reflect( V, mirrorN ), Rd = reflect( V, dropN );
  vec3 lit = vLit, lens = vec3( 0. ), glare = vec3( 0. ); bool drops = cov > .002;
#if NUM_POINT_LIGHTS > 0
  if ( drops ) for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
    vec3 l = pointLights[ i ].position - vView; float d = length( l ); l /= d;
    lens += pointLights[ i ].color * falloff( d, pointLights[ i ].distance, pointLights[ i ].decay ) * ( 1.6 * glint( through, l, 22. ) + .5 * glint( Rd, l, 34. ) );
  }
#endif
#if NUM_SPOT_LIGHTS > 0
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
    if ( spotLights[ i ].color.g < .01 ) continue;
    vec3 l = spotLights[ i ].position - vView; float d = length( l ); l /= d;
    float a = dot( l, spotLights[ i ].direction ), cone = smoothstep( spotLights[ i ].coneCos, spotLights[ i ].penumbraCos, a );
    vec3 c = spotLights[ i ].color * falloff( d, spotLights[ i ].distance, spotLights[ i ].decay );
    lit += c * cone * abs( dot( l, vN ) );
    // мимо конуса фонарь всё равно виден яркой точкой
    c *= cone + .06 * smoothstep( -.2, .8, a );
    if ( drops ) lens += c * ( 1.6 * glint( through, l, 22. ) + .5 * glint( Rd, l, 34. ) );
    glare += c * ( .05 * glint( R, l, 330. ) + .003 * glint( R, l, 14. ) );
  }
#endif
  lit *= RECIPROCAL_PI;
  float veil = in_ > .5 ? uVeil * min( 1., uInside ) : 0.; vec3 night = vNight * ( 1. - veil );

  // --- складываем: снизу вверх ---
  float a = 0.; vec3 rgb = vec3( 0. );
  // щит снаружи: доски съедают улицу
  a = vOwn.y;
  rgb += dirt * lit * vec3( .16, .14, .115 ); a = 1. - ( 1. - a ) * ( 1. - dirt * .55 );
  if ( drops ) {
    vec3 c = in_ > .5 ? street( through ) * 1.5 : room( normalize( vLT * dot( through, vT ) + vec3( 0., 1., 0. ) * dot( through, vB ) + vLN * dot( through, vN ) ) ) * uInside * .8;
#ifdef CLEAR
    // капля против ночи: тёмное тело, мягкий светлый ободок снизу; искра от лампы слабая, иначе стекло в звёздах
    lens *= .3; c = c * .55 + vNight * 2.2 * smoothstep( .45, .8, drop.w ) * ( .55 - .45 * drop.y ); cov *= .8;
#endif
    c = ( c + lens ) * ( 1. - .75 * smoothstep( .62, 1., drop.w ) );
    c += lit * .018 * smoothstep( .5, .95, drop.w );
    // след сам не светится: он только темнит, и яркое видно сквозь него там, где за стеклом свет
    c = mix( c, night * 1.1, .85 * track ); cov *= 1. - .6 * track;
    rgb = mix( rgb, c, cov * .93 ); a = mix( a, 1., cov * .86 );
  }
  { float far = rain * thin * smoothstep( .0012, .004, px ) * .16; rgb = mix( rgb, lit * .05 + night * .8, far ); a = 1. - ( 1. - a ) * ( 1. - far * .6 ); }
  rgb += track * ( lit * .012 + night * .05 ) * ( 1. - cov );
  // отсвет ночной вещи ловят только пар и иней: чистое стекло пропускает его насквозь
  vec3 omen = vec3( 0. );
  if ( uMarkInfo.x > .5 ) { vec3 w = transpose( mat3( viewMatrix ) ) * vView + cameraPosition; for ( int i = 0; i < MARKS; i ++ ) omen += uMarkGlow[ i ].rgb * ( 1. - smoothstep( 0., 1., distance( w, uMarkAt[ i ].xyz ) * uMarkAt[ i ].w ) ); omen *= .05; }
  // пар: рассеивает и лампу, и луч снаружи
  { float s = steam * .9; vec3 c = lit * .17 + ( in_ > .5 ? night * .55 : vec3( 0. ) ) + vAhead * .15 + omen; rgb = mix( rgb, c, s ); a = 1. - ( 1. - a ) * ( 1. - s ); }
  rgb += fine.g * uDirt * lit * .035;
  // иней светится насквозь: ночью синим, от лампы и топки тёплым, грани ярче
  if ( ice > .001 ) { vec3 glow = mix( lit, vec3( dot( lit, vec3( .3, .5, .2 ) ) ), .6 ), c = glow * ( in_ > .5 ? .1 + .34 * facet : .3 + .8 * facet ) + ( in_ > .5 ? night : vNight ) * ( .8 + 1.1 * facet ) + vAhead * .3 + omen; float s = ice * .92; rgb = mix( rgb, c, s ); a = 1. - ( 1. - a ) * ( 1. - s ); }

  // а при горящей лампе глаз привык к лампе: улица для него почти чёрная, пока свет не мигнёт
  if ( in_ > .5 ) a = 1. - ( 1. - a ) * ( 1. - veil );

  // глаз привык к темноте за окном, поэтому сильнее честных 8 %
  float f = .19 + .81 * pow( 1. - saturate( - dot( V, Nf ) ), 4. );
  vec3 LR = reflect( LV, normalize( LNf + vLT * dot( mirrorN - Nf, vT ) + vec3( 0., dot( mirrorN - Nf, vB ), 0. ) ) );
  vec3 seen = in_ > .5 ? room( LR ) * uInside : street( R );
  float clean = ( 1. - steam * .88 ) * ( 1. - cov * .75 ) * ( 1. - dirt * .5 ) * ( 1. - ice * .85 );
  rgb += ( seen * uMirror + glare ) * f * clean + glare * steam * .1;
  a = max( a, f * .9 * clean );
  rgb += crack * ( lit * .55 + night * .8 + seen * .1 ); a = max( a, min( 1., crack ) * .55 );
  rgb = rgb * ( 1. - vHaze.a ) + vHaze.rgb * ( vHaze.a * a );
  gl_FragColor = vec4( rgb, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

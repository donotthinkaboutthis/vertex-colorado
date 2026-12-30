import * as THREE from 'three';
// How light meets a surface, for every material: soft shadows that sharpen where things touch, sun glints from the roughness map, the sky mirrored by its own HDR picture, and light that shines through leaves, skin and snow.
export const L = { uTex: { value: null }, uEnv: { value: null }, uShB: { value: null }, uShM: { value: new THREE.Matrix4() }, uShS: { value: new THREE.Vector4(.01, 1400, 0, 0) }, uHQ: { value: 1 } };
// Light falls in two soft steps, the way a background painter lays it down, mixed half and half with how light really falls off. The edge between lit and shaded glows warm
THREE.ShaderChunk.lights_lambert_pars_fragment = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = dot( geometryNormal, directLight.direction );\n#ifdef SOFT_AT\n float nl0 = saturate( dotNL ); dotNL = mix( nl0, smoothstep( -.02, .24, dotNL ) * .54 + smoothstep( .28, .74, dotNL ) * .42, .55 );\n#else\n dotNL = saturate( dotNL );\n#endif').replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color * mix( vec3( 1.20, .90, .74 ), vec3( 1. ), smoothstep( .02, .42, dotNL ) );');
// uShS: size of a metre in the shadow map, its depth in metres, whether shadows are soft
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('bool frustumTest = inFrustum && shadowCoord.z <= 1.0;', `bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
  #ifdef SOFT_AT
  if ( frustumTest && uShS.z > .5 ) {
    vec2 eg = min( shadowCoord.xy, 1. - shadowCoord.xy ); float edge = smoothstep( 0., .05, min( eg.x, eg.y ) );
    vec3 q = ( uShM * vec4( SOFT_AT, 1. ) ).xyz; float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, far = 0., cnt = 0., mt = uShS.x, tx = 1. / shadowMapSize.x;
    for ( int i = 0; i < 8; i ++ ) { float d = ( textureLod( uShB, q.xy + vogelDiskSample( i, 8, phi ) * max( 1.7 * mt, 3. * tx ), 0. ).r - q.z ) * uShS.y; if ( d > .12 ) { far += d; cnt += 1.; } }
    if ( cnt < .5 ) return 1.;
    float rad = clamp( far / cnt * .021 * mt, .9 * tx, 2.4 * mt ); shadow = 0.;
    for ( int i = 0; i < 12; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 12, phi ) * rad, shadowCoord.z ) );
    return mix( 1., shadow / 12., shadowIntensity * edge );
  }
  #endif`);
export const PARS = `
uniform highp sampler2DArray uTex; uniform sampler2D uEnv, uShB; uniform mat4 uShM; uniform vec4 uShS; uniform float uHQ;
float gRough=.92, gSpec=.035, gThru=0.; vec3 gSun=vec3(0.);
vec3 envAt(vec3 d,float r){ vec2 e=vec2(atan(d.z,d.x)*.1591549+.5,asin(clamp(d.y,-1.,1.))*.3183099+.5); return textureLod(uEnv,e,r).rgb; }
// a tiling detail map laid on a surface: p is where on it, in metres
vec4 dt(vec2 p,float k){ vec4 a=texture(uTex,vec3(p,k)); return vec4((a.xy-.5)*2.,a.zw); }`;
export const LIT = `
  if(uHQ>.5){ vec3 vD=normalize(vViewPosition), sD=directionalLights[0].direction; float nv=saturate(dot(normal,vD)), sh=gSun.g>1e-4?directLight.color.g/gSun.g:0.;
    float a=max(gRough*gRough,.012), f5=pow(1.-nv,5.); vec3 hD=normalize(vD+sD); float nh=saturate(dot(normal,hD)), nl=saturate(dot(normal,sD)), dd=nh*nh*(a*a-1.)+1.;
    float sp=a*a/(PI*dd*dd)*.25/max(mix(nl*nv*4.,1.,.5+.5*a)*.5+.12,.1)*(gSpec+(1.-gSpec)*pow(1.-saturate(dot(vD,hD)),5.)); reflectedLight.directDiffuse+=min(sp,24.)*nl*directLight.color;
    vec3 rD=inverseTransformDirection(reflect(-vD,normal),viewMatrix); reflectedLight.indirectDiffuse+=envAt(rD,gRough*6.5)*(gSpec+(max(1.-gRough,gSpec)-gSpec)*f5)*mix(.55,1.,sh)*(1.-uTunL);
    if(gThru>0.){ float th=pow(saturate(dot(vD,-normalize(sD+normal*.45))),2.6)*1.5+.30*saturate(.5-.5*dot(normal,sD)); reflectedLight.directDiffuse+=diffuseColor.rgb*mix(vec3(1.),diffuseColor.rgb/max(max(diffuseColor.r,diffuseColor.g),max(diffuseColor.b,.02)),.6)*gSun*th*gThru*(.35+.65*sh)*.3183; } }`.replaceAll('*(1.-uTunL)', '');

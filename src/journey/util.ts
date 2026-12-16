import * as THREE from 'three';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const range = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
export const smooth = (x: number, a = 0, b = 1) => {
  const t = range(x, a, b);
  return t * t * (3 - 2 * t);
};

/** Shared, smoothed input. `still` rises to 1 when nobody moves or scrolls. */
export type Input = { x: number; y: number; still: number; time: number; dt: number; aspect: number; reduced: boolean };

export interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(T: number, input: Input): void;
}

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
export function fbm(x: number, y: number, oct = 5) {
  let a = 0.5;
  let s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y);
    [x, y] = [1.6 * x + 1.2 * y + 7.3, -1.2 * x + 1.6 * y + 3.1];
    a *= 0.5;
  }
  return s;
}
/** Sharp-crested noise, roughly 0..1. */
export function ridged(x: number, y: number, oct = 6) {
  let a = 0.5;
  let s = 0;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise(x, y) * 2 - 1);
    n *= n * w;
    w = clamp(n * 1.8);
    s += a * n;
    [x, y] = [1.6 * x + 1.2 * y + 7.3, -1.2 * x + 1.6 * y + 3.1];
    a *= 0.5;
  }
  return s;
}

export const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
`;

/** Atmosphere shared by every material in one world. */
export function makeEnv() {
  return {
    uFog: { value: new THREE.Color('#aeb9c4') },
    uSkyTop: { value: new THREE.Color('#5d7796') },
    uFogDen: { value: 0.02 },
    uFogFall: { value: 0.03 },
    uFogBase: { value: 0 },
    uSun: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
    uSunCol: { value: new THREE.Color('#ffffff') },
    uAmb: { value: new THREE.Color('#8ea2b8') },
    uGlow: { value: 0.35 },
    uTime: { value: 0 },
  };
}
export type Env = ReturnType<typeof makeEnv>;

const ENV_GLSL = /* glsl */ `
uniform vec3 uFog,uSkyTop,uSun,uSunCol,uAmb; uniform float uFogDen,uFogFall,uFogBase,uGlow,uTime;
`;

type MatOpts = {
  color?: string;
  uniforms?: Record<string, THREE.IUniform>;
  decl?: string;
  /** may edit: p (local position), n */
  vert?: string;
  /** may edit: col, emi, N, alpha. Reads vW, vL, vNl, vScale, vId, vUv */
  frag?: string;
  side?: THREE.Side;
  transparent?: boolean;
};

export function envMat(env: Env, o: MatOpts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...env, uColor: { value: new THREE.Color(o.color ?? '#ffffff') }, ...(o.uniforms ?? {}) },
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    vertexShader: /* glsl */ `
      ${ENV_GLSL} ${GLSL_NOISE} ${o.decl ?? ''}
      varying vec3 vW,vN,vL,vNl,vScale; varying float vId; varying vec2 vUv;
      void main(){
        vec3 p=position, n=normal; mat4 M=modelMatrix; vScale=vec3(1.); vId=0.;
        #ifdef USE_INSTANCING
          M=modelMatrix*instanceMatrix;
          vScale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vId=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*43758.5);
        #endif
        { ${o.vert ?? ''} }
        vec4 w=M*vec4(p,1.); vW=w.xyz; vL=p; vNl=n; vUv=uv;
        vN=normalize(mat3(M)*(n/(vScale*vScale)));
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `
      ${ENV_GLSL} ${GLSL_NOISE} uniform vec3 uColor; ${o.decl ?? ''}
      varying vec3 vW,vN,vL,vNl,vScale; varying float vId; varying vec2 vUv;
      void main(){
        vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
        vec3 col=uColor, emi=vec3(0.); float alpha=1.;
        { ${o.frag ?? ''} }
        float d=max(dot(N,uSun),0.);
        vec3 lit=col*(uAmb*(.62+.38*N.y)+uSunCol*d)+emi;
        vec3 ray=vW-cameraPosition; float dist=length(ray);
        float f=1.-exp(-pow(dist*uFogDen,1.35));
        f*=mix(1.,clamp(exp(-(vW.y-uFogBase)*uFogFall),0.,1.),.75);
        vec3 fogc=uFog+uSunCol*uGlow*pow(max(dot(ray/dist,uSun),0.),6.);
        gl_FragColor=vec4(mix(lit,fogc,clamp(f,0.,1.)),alpha);
      }`,
  });
}

export function sky(env: Env, radius = 400, extra = '') {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: { ...env },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `${ENV_GLSL} ${GLSL_NOISE} varying vec3 vD; void main(){ vec3 d=normalize(vD);
        vec3 c=mix(uFog,uSkyTop,smoothstep(0.,.55,d.y));
        c+=uSunCol*uGlow*pow(max(dot(d,uSun),0.),6.);
        ${extra}
        gl_FragColor=vec4(c,1.); }`,
    }),
  );
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

/** Soft round light, additive. */
export function glow(color: string, size: number, strength = 1) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(color) }, uS: { value: strength } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); c.xy+=position.xy; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `varying vec2 vUv; uniform vec3 uC; uniform float uS; void main(){ float d=length(vUv-.5)*2.; float a=pow(max(1.-d,0.),3.)+.8*smoothstep(.16,.0,d); gl_FragColor=vec4(uC*a*uS,a*min(uS,1.)); }`,
    }),
  );
}

/** Tube that draws itself from 0 to uP. */
export function routeMat(color = '#ffc46b', gain = 1.6) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uP: { value: 0 }, uG: { value: gain } },
    vertexShader: `varying float vU; void main(){ vU=uv.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying float vU; uniform vec3 uC; uniform float uP,uG; void main(){ if(vU>uP) discard; float head=smoothstep(uP-.12,uP,vU)*step(uP,.999); gl_FragColor=vec4(uC*(uG+head*3.),1.); }`,
  });
}

export function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((x, i) => m.setMatrixAt(i, x));
  m.frustumCulled = false;
  return m;
}

const _o = new THREE.Object3D();
export function trs(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) {
  _o.position.set(x, y, z);
  _o.rotation.set(0, ry, 0);
  _o.scale.set(sx, sy, sz);
  _o.updateMatrix();
  return _o.matrix.clone();
}

export function mixColor(target: THREE.Color, a: string, b: string, t: number) {
  return target.set(a).lerp(_c.set(b), t);
}
const _c = new THREE.Color();

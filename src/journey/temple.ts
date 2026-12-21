import * as THREE from 'three';
import { envMat, type Env } from './util';

/** The Golden Temple (Harmandir Sahib): marble below, gold above, alone in its pool. Simplified. */
export function goldenTemple(env: Env, uWarm: THREE.IUniform<number>) {
  const g = new THREE.Group();
  const o = { uniforms: { uWarm }, decl: 'uniform float uWarm;', side: THREE.DoubleSide };
  const GOLD = `vec3 V=normalize(cameraPosition-vW); vec3 R=reflect(-V,N); float sk=smoothstep(-.3,.8,R.y);
    col=vec3(.86,.42,.06); emi+=mix(vec3(.62,.2,.015),vec3(1.,.56,.12),sk)*(.2+.62*uWarm)*(.75+.25*sin(vW.y*26.));`;
  const gold = envMat(env, { ...o, frag: GOLD });
  // Window and door openings are drawn on the wall, glowing from inside.
  const opening = (n: string, y0: string, y1: string) =>
    `if(abs(vNl.y)<.5){ float u=(abs(vNl.x)>.5?vUv.x:vUv.x)*${n}; float x=abs(fract(u)-.5); float y=(vUv.y-${y0})/(${y1}-${y0});
      float a=smoothstep(.02,0.,x-.27*sqrt(clamp((1.-y)*2.6,0.,1.)))*step(0.,y)*step(y,1.); float rim=smoothstep(.02,0.,x-.34*sqrt(clamp((1.08-y)*2.4,0.,1.)))*step(0.,y)*step(y,1.08);
      col=mix(col,col*.6,rim*(1.-a)); emi=mix(emi,vec3(1.,.56,.2)*(.35+1.1*uWarm)*(1.1-.5*y),a); }`;
  const upper = envMat(env, { ...o, frag: GOLD + opening('7.', '.2', '.8') });
  const lower = envMat(env, { ...o, frag: `col=vec3(.9,.87,.82); emi=vec3(1.,.66,.36)*.16*uWarm*(1.-vUv.y*.5);` + opening('5.', '0.', '.82') });
  const marble = envMat(env, { ...o, frag: `col=vec3(.88,.86,.83); emi=vec3(1.,.66,.36)*.1*uWarm;` });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const q = new THREE.Mesh(geo, m);
    q.position.set(x, y, z);
    g.add(q);
    return q;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);
  // An onion dome with fluted ribs, a collar and a finial.
  const prof = [[0.55, 0], [0.62, 0.05], [0.56, 0.1], [0.74, 0.24], [0.8, 0.4], [0.74, 0.58], [0.56, 0.75], [0.3, 0.88], [0.1, 0.97], [0.05, 1.04], [0.1, 1.1], [0.04, 1.17], [0.015, 1.45], [0, 1.46]].map(([x, y]) => new THREE.Vector2(x, y));
  const rib = new THREE.LatheGeometry(prof, 48);
  const p = rib.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const y = p.getY(i);
    const k = y > 0.12 && y < 0.95 ? 1 - 0.07 * Math.abs(Math.sin(a * 8)) : 1;
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
  }
  rib.computeVertexNormals();
  const small = new THREE.LatheGeometry(prof, 14);
  const dome = (s: number, x: number, y: number, z: number, geo = small) => add(geo, gold, x, y, z).scale.setScalar(s);

  box(15, 0.45, 15, marble, 0, 0, 0);
  box(9, 2.7, 9, lower, 0, 0.45, 0);
  box(9.5, 0.18, 9.5, gold, 0, 3.15, 0);
  box(9, 2.5, 9, upper, 0, 3.33, 0);
  box(10, 0.16, 10, gold, 0, 5.83, 0);
  box(9.3, 0.5, 9.3, gold, 0, 5.99, 0);
  for (const s of [-1, 1])
    for (let i = -4; i <= 4; i++) {
      dome(0.36, i * 1.02, 6.45, s * 4.5);
      if (Math.abs(i) < 4) dome(0.36, s * 4.5, 6.45, i * 1.02);
    }
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), gold, x * 4.1 + a * 0.5, 7, z * 4.1 + b * 0.5);
      box(1.5, 0.12, 1.5, gold, x * 4.1, 7.5, z * 4.1);
      dome(0.95, x * 4.1, 7.6, z * 4.1);
    }
  box(4.6, 1.25, 4.6, upper, 0, 6.45, 0);
  box(5, 0.14, 5, gold, 0, 7.7, 0);
  dome(2.15, 0, 7.8, 0, rib);

  // The causeway runs back to the far bank.
  box(2.4, 0.4, 40, marble, 0, 0, -27);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    box(0.12, 1.5, 0.12, gold, s * 1.1, 0.4, -9 - i * 3.6);
    add(new THREE.SphereGeometry(0.2, 10, 8), envMat(env, { ...o, frag: 'emi=vec3(1.,.7,.34)*(.5+1.5*uWarm);' }), s * 1.1, 2, -9 - i * 3.6);
  }
  return g;
}

/** White arcades around the pool, on the far side. */
export function arcade(env: Env, uWarm: THREE.IUniform<number>) {
  const g = new THREE.Group();
  const wall = envMat(env, {
    uniforms: { uWarm },
    decl: 'uniform float uWarm;',
    side: THREE.DoubleSide,
    frag: `col=vec3(.84,.83,.83); if(abs(vNl.z)>.5){ float n=vL.x*vScale.x/1.9; float y=vUv.y; float x=abs(fract(n)-.5); float lo=step(y,.5); float q=lo>.5?y/.42:(y-.56)/.32;
      float a=smoothstep(.03,0.,x-.32*sqrt(clamp((1.-q)*2.4,0.,1.)))*step(0.,q)*step(q,1.); emi=mix(emi,vec3(1.,.58,.24)*(.12+.5*uWarm)*(.5+hash21(vec2(floor(n),lo))),a); }`,
  });
  const white = envMat(env, { color: '#d9d8da' });
  const bar = (w: number, h: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
    m.position.set(x, h / 2, z);
    g.add(m);
  };
  bar(190, 6, 5, 0, -38);
  bar(16, 9.5, 7, 0, -37);
  const cap = new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, Math.PI / 2);
  for (const x of [-46, -32, -18, -6, 6, 18, 32, 46, 62, -62]) {
    const tall = Math.abs(x) === 32;
    const big = Math.abs(x) === 6;
    if (tall) bar(4, 17, 4, x, -38);
    const c = new THREE.Mesh(cap, white);
    const s = tall ? 2.2 : big ? 1.9 : 1.3;
    c.position.set(x, tall ? 17 : big ? 9.5 : 6, -37.5);
    c.scale.set(s, s * 1.25, s);
    g.add(c);
  }
  return g;
}

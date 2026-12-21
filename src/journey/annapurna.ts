import * as THREE from 'three';
import { ACTS } from './story';
import { envMat, fbm, instanced, lerp, makeEnv, mixColor, range, ridged, routeMat, sky, smooth, trs, type Input, type World } from './util';

const R = 27;
function height(x: number, z: number) {
  const r = Math.hypot(x, z);
  const core = smooth(1 - r / 34);
  const ring = smooth(r, 56, 100);
  const rg = ridged(x * 0.042 + 5.2, z * 0.042 + 1.7, 7);
  return fbm(x * 0.07, z * 0.07) * 2.6 + core * (4 + rg * 38) + ring * (4 + rg * 24) + rg * 2.4;
}
const trailR = (a: number) => R + Math.sin(a * 3) * 1.8 + Math.sin(a * 7 + 1) * 0.8;

/** One slow walk around the massif, from before dawn to full sun. */
export class Annapurna implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 600);
  private env = makeEnv();
  private trail: THREE.ShaderMaterial;
  private path: THREE.CatmullRomCurve3;

  constructor() {
    const { env, scene } = this;
    env.uFogDen.value = 0.0078;
    env.uFogFall.value = 0.085;
    env.uFogBase.value = 2;
    env.uGlow.value = 0.3;
    scene.add(sky(env));
    const g = new THREE.PlaneGeometry(250, 250, 380, 380).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    scene.add(
      new THREE.Mesh(
        g,
        envMat(env, {
          frag: `float n=fbm(vW.xz*.55); float s=smoothstep(.52,.68,N.y+(n-.5)*.55)*smoothstep(5.,10.,vW.y+n*5.);
            vec3 rock=mix(vec3(.16,.18,.21),vec3(.34,.34,.35),n); vec3 low=mix(vec3(.2,.24,.21),vec3(.33,.33,.27),fbm(vW.xz*1.4));
            col=mix(mix(low,rock,smoothstep(4.,9.,vW.y)),vec3(.9,.94,.98),s);`,
        }),
      ),
    );

    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 260; i++) {
      const a = lerp(-0.5, 4.5, i / 260);
      const r = trailR(a);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pts.push(new THREE.Vector3(x, height(x, z) + 0.3, z));
    }
    this.trail = routeMat('#ffc46b', 1.5);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 900, 0.11, 5), this.trail));

    const cams: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const a = lerp(-0.95, 2.75, u);
      const r = lerp(56, 47, smooth(u));
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      cams.push(new THREE.Vector3(x, Math.max(height(x, z) + 2.4, lerp(17, 6.5, smooth(u, 0, 0.75))), z));
    }
    this.path = new THREE.CatmullRomCurve3(cams);
    this.flags();
  }

  /** Prayer flags strung across the path, always in the same order: blue, white, red, green, yellow. */
  private flags() {
    const at = this.path.getPoint(0.9);
    const ahead = at.clone().multiplyScalar(-1).setY(0).normalize();
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
    const list: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const palette = ['#3d6fb5', '#f2f1ea', '#c2463f', '#4f9163', '#e8b94a'].map((c) => new THREE.Color(c));
    const ry = Math.atan2(ahead.x, ahead.z);
    for (let s = 0; s < 3; s++) {
      const a = at.clone().addScaledVector(ahead, 3.4 + s * 1.9).addScaledVector(side, -7.5).add(new THREE.Vector3(0, 3.2 + s * 0.5, 0));
      const b = at.clone().addScaledVector(ahead, 4.6 + s * 1.1).addScaledVector(side, 7).add(new THREE.Vector3(0, 2.4 + s * 0.7, 0));
      const rope: THREE.Vector3[] = [];
      for (let i = 0; i <= 34; i++) {
        const u = i / 34;
        const q = a.clone().lerp(b, u);
        q.y -= Math.sin(u * Math.PI) * 1.5;
        rope.push(q);
        if (i && i < 34) {
          list.push(trs(q.x, q.y, q.z, 0.36, 0.42, 1, ry));
          cols.push(palette[i % 5]);
        }
      }
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rope), 60, 0.012, 4), envMat(this.env, { color: '#4a4038' })));
    }
    const m = instanced(
      new THREE.PlaneGeometry(1, 1, 8, 6).translate(0, -0.5, 0),
      envMat(this.env, {
        side: THREE.DoubleSide,
        decl: 'varying vec3 vC;',
        vert: `vC=instanceColor; float k=-p.y; p.z+=sin(uTime*3.6+vId*20.+p.x*3.+k*3.5)*.22*k+k*.35; p.x+=sin(uTime*2.1+vId*9.)*.08*k;`,
        frag: `col=vC*(.8+.35*fbm(vL.xy*9.+vId*40.)); emi=col*.16;`,
      }),
      list,
    );
    cols.forEach((c, i) => m.setColorAt(i, c));
    this.scene.add(m);
  }

  update(T: number, input: Input) {
    const [a, b] = ACTS.annapurna;
    const t = range(T, a, b);
    const { env } = this;
    env.uTime.value = input.time;
    const d = smooth(t, 0.05, 0.75);
    mixColor(env.uFog.value, '#93a3bd', '#cfdbe6', d);
    mixColor(env.uSkyTop.value, '#51699a', '#6f9cca', d);
    mixColor(env.uSunCol.value, '#ffab78', '#fff0d8', d);
    mixColor(env.uAmb.value, '#5b6f98', '#7d95b8', d);
    env.uSunCol.value.multiplyScalar(1.35);
    const sa = lerp(-2.3, 0.6, t);
    env.uSun.value.set(Math.cos(sa), lerp(0.2, 0.75, d), Math.sin(sa)).normalize();
    this.trail.uniforms.uP.value = range(t, 0.12, 0.95);
    const cam = this.camera;
    this.path.getPoint(smooth(t, -0.1, 1.06), cam.position);
    cam.position.y += input.y * 0.5;
    const look = new THREE.Vector3(0, lerp(9, 13, t), 0);
    look.x += input.x * 3 * Math.sin(Math.atan2(cam.position.z, cam.position.x));
    cam.lookAt(look);
  }
}

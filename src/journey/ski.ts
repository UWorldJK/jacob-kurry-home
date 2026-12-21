import * as THREE from 'three';
import { ACTS } from './story';
import { envMat, fbm, glow, instanced, lerp, makeEnv, mixColor, noise, range, ridged, rng, sky, smooth, trs, type Input, type World } from './util';

const END_Z = -178;
const line = (z: number) => 5.2 * Math.sin(z * 0.1) * smooth(z, END_Z + 8, END_Z + 45) * smooth(-z, 0, 18);
const slope = (z: number) => (z > END_Z + 34 ? z * 0.34 : lerp(END_Z + 34, z, 0.5) * 0.34 - 0.0) ;
const base = (z: number) => {
  // Runs out flat near the road.
  const k = smooth(z, END_Z + 2, END_Z + 60);
  return lerp(-52, slope(z), k);
};
const ground = (x: number, z: number) => {
  const off = Math.abs(x - line(z));
  const road = smooth(Math.abs(z - END_Z), 3, 10);
  return base(z) + (fbm(x * 0.09, z * 0.09, 4) * 2.2 - 1.1) * smooth(off, 1, 9) * road + smooth(off, 9, 60) * 13 * road;
};

/** You ski by scrolling. The run ends at the road, where the ride home is waiting. */
export class Ski implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.05, 900);
  private env = makeEnv();
  private skis = new THREE.Group();
  private car = new THREE.Group();
  private rack = new THREE.Group();
  private beams: THREE.Mesh[] = [];
  private cabin = { value: 0 };
  private called = 0;
  shotgun = false;

  constructor() {
    const { env, scene } = this;
    env.uFogFall.value = 0.012;
    env.uFogBase.value = -60;
    env.uFogDen.value = 0.0085;
    scene.add(sky(env, 800));
    scene.add(this.camera);

    const g = new THREE.PlaneGeometry(170, 250, 260, 420).rotateX(-Math.PI / 2).translate(0, 0, -92);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    scene.add(
      new THREE.Mesh(
        g,
        envMat(env, {
          frag: `float sw=5.2*sin(vW.z*.1)*smoothstep(${(END_Z + 8).toFixed(1)},${(END_Z + 45).toFixed(1)},vW.z)*smoothstep(0.,18.,-vW.z);
            float o=abs(abs(vW.x-sw)-.17); float tr=smoothstep(.085,.05,o)*step(vW.z,-1.)*step(${(END_Z + 9).toFixed(1)},vW.z);
            float n=fbm(vW.xz*1.6); col=vec3(.86,.91,.97)*(.93+.1*n); col=mix(col,vec3(.5,.6,.75),tr*.75);
            float road=1.-smoothstep(1.9,2.2,abs(vW.z-(${END_Z.toFixed(1)})-sin(vW.x*.06)*1.2)); col=mix(col,vec3(.16,.17,.2)*(.85+.3*n),road);`,
        }),
      ),
    );

    const r = rng(23);
    const trunk: THREE.Matrix4[] = [];
    for (let i = 0; i < 2100; i++) {
      const z = lerp(8, END_Z - 24, r());
      const side = r() < 0.5 ? -1 : 1;
      const x = line(z) + side * (3.6 + Math.pow(r(), 1.7) * 62);
      if (Math.abs(z - END_Z) < 5 || noise(x * 0.08, z * 0.08) < 0.3) continue;
      if (z < END_Z + 16 && Math.abs(x) < 9) continue;
      const h = 2.2 + r() * 3.4;
      trunk.push(trs(x, ground(x, z) - 0.15, z, h * 0.27, h, h * 0.27, r() * 6));
    }
    // Stacked skirts read as a spruce and cost one draw call.
    const prof = [[0.1, 0], [0.1, 0.1]];
    for (let i = 0; i < 6; i++) {
      const y = 0.1 + i * 0.15;
      prof.push([1 - i * 0.165, y], [0.42 - i * 0.07, y + 0.17]);
    }
    prof.push([0, 1.2]);
    const pine = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 9);
    scene.add(
      instanced(
        pine,
        envMat(env, {
          side: THREE.DoubleSide,
          vert: `float w=.8+.4*vnoise(vec2(atan(p.x,p.z)*3.+vId*30.,p.y*14.)); p.xz*=w; p.x+=sin(uTime*1.1+vId*30.)*.05*p.y*p.y;`,
          frag: `float s=smoothstep(.1,.55,N.y+(vnoise(vW.xz*5.+vW.y*3.)-.5)*.7); col=mix(mix(vec3(.05,.1,.1),vec3(.1,.17,.15),vId),vec3(.85,.9,.96),s*.85);`,
        }),
        trunk,
      ),
    );

    // The range behind, as three ridgelines fading into the air.
    for (let k = 0; k < 3; k++) {
      const m = new THREE.PlaneGeometry(900, 1, 420, 26);
      const q = m.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const v = q.getY(i) + 0.5;
        const x = q.getX(i);
        const top = 18 + k * 20 + 62 * ridged(x * 0.0085 + k * 3.1 + 4, k * 1.7, 6);
        q.setXYZ(i, x, v * top, (1 - v) * 46 + (ridged(x * 0.03 + k, v * 2.4, 4) - 0.5) * 22 * (1 - v));
      }
      m.computeVertexNormals();
      const o = new THREE.Mesh(m, envMat(env, { side: THREE.DoubleSide, frag: `float s=smoothstep(.2,.55,N.y+fbm(vL.xy*.13)*.5); col=mix(vec3(.22,.27,.34),vec3(.88,.92,.98),s);` }));
      o.position.set(0, -62, -255 - k * 75);
      scene.add(o);
    }

    const N = 3600;
    const a = new Float32Array(N * 3);
    for (let i = 0; i < a.length; i++) a[i] = r();
    const sg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3));
    const snow = new THREE.Points(
      sg,
      new THREE.ShaderMaterial({
        uniforms: { uTime: env.uTime },
        transparent: true,
        depthWrite: false,
        vertexShader: `uniform float uTime; varying float vA; void main(){ vec3 b=vec3(26.,16.,26.); vec3 p=position*b; p.y-=uTime*(1.+position.x); p.x+=sin(uTime*.6+position.z*30.)*.6;
          p=mod(p-cameraPosition,b)-b*.5+cameraPosition; vec4 c=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*c; gl_PointSize=clamp((.6+position.y)*34./-c.z,1.,12.); vA=smoothstep(13.,7.,-c.z)*smoothstep(.4,1.4,-c.z); }`,
        fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.),smoothstep(.5,.15,d)*vA*.8); }`,
      }),
    );
    snow.frustumCulled = false;
    scene.add(snow);

    // Your skis, just in view.
    const top = envMat(env, { frag: `col=mix(vec3(.93,.6,.16),vec3(.1,.13,.2),smoothstep(.02,.03,abs(vL.z+.62)-.1)*step(-.5,vL.z));` });
    for (const s of [-1, 1]) {
      const b = new THREE.BoxGeometry(0.1, 0.014, 1.5, 4, 1, 40);
      const q = b.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const tip = smooth(-q.getZ(i), 0.5, 0.75);
        q.setX(i, q.getX(i) * (1 - tip * tip * 0.75) * (1 + 0.25 * smooth(-q.getZ(i), 0.25, 0.55)));
        q.setY(i, q.getY(i) + tip * tip * 0.17);
      }
      b.computeVertexNormals();
      const m = new THREE.Mesh(b, top);
      m.position.x = s * 0.15;
      this.skis.add(m);
    }
    this.skis.position.set(0, -0.78, -1.15);
    this.camera.add(this.skis);
    this.buildCar();
  }

  private buildCar() {
    const { env, car } = this;
    const paint = envMat(env, { color: '#2f5f74' });
    const dark = envMat(env, { color: '#14181f' });
    const glass = envMat(env, { uniforms: { uIn: this.cabin }, decl: 'uniform float uIn;', frag: `col=vec3(.12,.16,.22); emi=vec3(1.,.68,.34)*(.22+1.1*uIn);` });
    const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material, to: THREE.Object3D = car) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      b.position.set(x, y, z);
      to.add(b);
      return b;
    };
    const side = new THREE.Shape();
    ([[-2.1, 0.45], [-2.15, 0.95], [-2.0, 1.1], [-1.75, 1.66], [0.45, 1.72], [1.05, 1.16], [2.0, 1.02], [2.15, 0.8], [2.12, 0.45]] as const).forEach(([x, y], i) => (i ? side.lineTo(x, y) : side.moveTo(x, y)));
    car.add(new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: 1.7, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2 }).translate(0, 0, -0.85), paint));
    for (const z of [-0.925, 0.925]) {
      const w = new THREE.Shape();
      ([[-1.72, 1.12], [-1.55, 1.56], [0.36, 1.6], [0.82, 1.14]] as const).forEach(([x, y], i) => (i ? w.lineTo(x, y) : w.moveTo(x, y)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(w), glass);
      (glass as THREE.ShaderMaterial).side = THREE.DoubleSide;
      m.position.z = z;
      car.add(m);
      for (const x of [-0.85, -0.1]) box(0.07, 0.5, 0.02, x, 1.36, z, paint);
      for (const x of [-1.3, 1.3]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.24, 22).rotateX(Math.PI / 2), dark);
        t.position.set(x, 0.37, z * 0.93);
        car.add(t);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.26, 12).rotateX(Math.PI / 2), envMat(env, { color: '#a9b4be' }));
        hub.position.copy(t.position);
        car.add(hub);
      }
    }
    const ws = box(0.02, 0.72, 1.5, 0.79, 1.44, 0, glass);
    ws.rotation.z = 0.82;
    for (const x of [-1.2, 0.1]) box(0.06, 0.06, 1.7, x, 1.84, 0, dark);
    for (const z of [-0.5, -0.36]) box(2.3, 0.03, 0.1, -0.5, 1.89, z, envMat(env, { color: '#e6e1d4' }));
    for (const z of [0.3, 0.44]) box(2.3, 0.03, 0.1, -0.5, 1.89, z, envMat(env, { color: '#ed9929' }), this.rack);
    car.add(this.rack);
    for (const z of [-0.66, 0.66]) {
      const l = glow('#ffe1ae', 2.4, 1);
      l.position.set(2.24, 0.84, z);
      car.add(l);
      this.beams.push(l);
      const t = glow('#ff4a32', 0.8, 0.7);
      t.position.set(-2.22, 0.9, z);
      car.add(t);
    }
    car.position.set(0.6, base(END_Z) + 0.06, END_Z + 0.6);
    car.rotation.y = -0.5;
    this.scene.add(car);
  }

  update(T: number, input: Input) {
    const [a, b] = ACTS.ski;
    const t = range(T, a, b);
    const { env } = this;
    env.uTime.value = input.time;
    const dusk = smooth(t, 0.35, 0.9);
    mixColor(env.uFog.value, '#c6d6e6', '#8c93b4', dusk);
    mixColor(env.uSkyTop.value, '#6f9ac6', '#37477a', dusk);
    mixColor(env.uSunCol.value, '#fff1da', '#f2a183', dusk);
    mixColor(env.uAmb.value, '#93abc9', '#6676a6', dusk);
    env.uSun.value.set(-0.55, lerp(0.5, 0.2, dusk), -0.45).normalize();
    env.uGlow.value = 0.4;

    const run = smooth(t, 0.02, 0.76);
    const z = lerp(2, END_Z + 9.5, lerp(run, range(t, 0.02, 0.76), 0.5));
    const x = line(z);
    const ahead = line(z - 3);
    const turn = (ahead - x) / 3;
    const curve = (line(z - 6) - 2 * line(z - 3) + x) * 0.5;
    const stop = smooth(t, 0.68, 0.8);
    const steer = input.x * (1 - stop);
    const cam = this.camera;
    const gx = x + steer * 1.1;
    cam.position.set(gx + stop * -0.6, ground(gx, z) + lerp(1.25, 1.55, stop), z);
    const look = new THREE.Vector3(lerp(line(z - 9) + steer * 2, this.car.position.x + 1.2, stop), lerp(base(z - 10) + 1.1, this.car.position.y + 1.35, stop), lerp(z - 10, END_Z, stop));
    cam.up.set(-curve * 0.16 * (1 - stop) + steer * 0.09, 1, 0).normalize();
    cam.lookAt(look);
    this.skis.rotation.set(0.03, -turn * 0.35 - steer * 0.35, -curve * 0.3 - steer * 0.25);
    this.skis.position.y = lerp(-0.78, -1.6, stop) + Math.sin(z * 2.2) * 0.008;
    this.skis.position.x = steer * 0.05;

    this.called = lerp(this.called, this.shotgun ? 1 : 0, 1 - Math.exp(-input.dt * 5));
    this.cabin.value = this.called;
    this.rack.visible = this.called > 0.02;
    this.rack.position.y = (1 - this.called) * 1.6;
    this.beams.forEach((l) => ((l.material as THREE.ShaderMaterial).uniforms.uS.value = 0.8 + this.called * (0.9 + 0.5 * Math.sin(input.time * 18) * (1 - smooth(this.called, 0.9, 0.995)))));
  }
}

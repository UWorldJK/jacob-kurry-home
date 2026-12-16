import * as THREE from 'three';
import { ACTS } from './story';
import { clamp, envMat, fbm, glow, lerp, makeEnv, range, rng, sky, smooth, type Input, type World } from './util';

/** Light takes about 1.28 s from Earth to the Moon. The rover waits exactly that long. */
const DELAY = 1.28;
const craters: [number, number, number][] = [];
{
  const r = rng(1969);
  for (let i = 0; i < 150; i++) {
    const size = 0.7 + Math.pow(r(), 5) * 15;
    const x = (r() - 0.5) * 170;
    const z = (r() - 0.5) * 170;
    if (Math.hypot(x, z) > size * 1.5 + 5) craters.push([x, z, size]);
  }
}
function height(x: number, z: number) {
  let h = fbm(x * 0.045 + 9, z * 0.045, 5) * 3.4 - 1.6 + (fbm(x * 0.6, z * 0.6, 3) - 0.45) * 0.16;
  for (const [cx, cz, s] of craters) {
    const d = Math.hypot(x - cx, z - cz) / s;
    if (d < 1.7) h += s * (d < 1 ? lerp(-0.2, 0.085, d * d * d) : 0.085 * Math.pow(1 - (d - 1) / 0.7, 2));
  }
  return h + smooth(Math.hypot(x, z), 55, 110) * 5 * fbm(x * 0.03, z * 0.03, 3);
}

export class Moon implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, 1, 0.05, 900);
  /** Called when a command leaves Earth (false) and when it lands (true). */
  onSignal: (arrived: boolean) => void = () => {};
  private env = makeEnv();
  private rover = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private mast = new THREE.Group();
  private goal = new THREE.Vector2(0, 0);
  private pending: { at: THREE.Vector2; sent: number } | null = null;
  private heading = 0.6;
  private speed = 0;
  private clock = 0;
  private scan = { value: 99 };
  private scanAt = { value: new THREE.Vector3() };
  private pulse = glow('#ffd28a', 5, 0);
  private marker: THREE.Mesh;
  private earth: THREE.Mesh;
  private ray = new THREE.Raycaster();

  constructor(earthMat: THREE.ShaderMaterial) {
    const { env, scene } = this;
    env.uFog.value.set('#010206');
    env.uSkyTop.value.set('#010206');
    env.uFogDen.value = 0.0001;
    env.uGlow.value = 0;
    env.uAmb.value.set('#0f1523');
    env.uSunCol.value.set('#fff4e2').multiplyScalar(1.55);
    env.uSun.value.set(-0.82, 0.3, 0.35).normalize();
    scene.add(sky(env, 800, 'vec2 q=vec2(atan(d.x,d.z)*70.,d.y*80.); vec2 k=floor(q); float s=step(.975,hash21(k+.5)); vec2 o=vec2(hash21(k+3.1),hash21(k+7.7))*.6+.2; c+=s*smoothstep(.11,.0,length(fract(q)-o))*(.3+hash21(k+1.3));'));

    const g = new THREE.PlaneGeometry(220, 220, 480, 480).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    scene.add(
      new THREE.Mesh(
        g,
        envMat(env, {
          uniforms: { uScan: this.scan, uAt: this.scanAt },
          decl: 'uniform float uScan; uniform vec3 uAt;',
          // The rover's cameras sweep the ground: near reads warm, far reads blue, like a depth map.
          frag: `float n=fbm(vW.xz*3.1); col=vec3(.37,.365,.36)*(.72+.5*n); col*=.85+.3*vnoise(vW.xz*.22);
            float r=length(vW.xz-uAt.xz); float reach=uScan*11.; float inside=smoothstep(reach,reach-.6,r)*smoothstep(17.,11.,r)*smoothstep(3.6,1.8,uScan);
            float k=clamp(r/14.,0.,1.); vec3 dc=mix(vec3(1.,.62,.2),vec3(.16,.42,.95),smoothstep(.1,.8,k));
            vec2 c=abs(fract(vW.xz*1.6)-.5); float grid=smoothstep(.42,.49,max(c.x,c.y)); float iso=smoothstep(.36,.5,abs(fract(vW.y*5.)-.5));
            emi+=dc*inside*(.1+.5*grid+.4*iso); emi+=vec3(1.,.8,.5)*smoothstep(.45,0.,abs(r-reach))*step(uScan,1.5)*.9;
            float sh=smoothstep(1.05,.35,length((vW.xz-uAt.xz-vec2(.45,-.2))*vec2(.8,1.1))); col*=1.-.8*sh;`,
        }),
      ),
    );

    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), earthMat);
    this.earth.position.set(26, 62, -190);
    this.earth.scale.setScalar(19);
    this.earth.rotation.set(0.25, 3.0, 0.1);
    scene.add(this.earth);
    const halo = glow('#4f86c9', 70, 0.35);
    halo.position.copy(this.earth.position).add(new THREE.Vector3(0, 0, -20));
    scene.add(halo, this.pulse);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffc46b', transparent: true, depthTest: false }),
    );
    this.marker.visible = false;
    scene.add(this.marker);
    this.buildRover();
  }

  private buildRover() {
    const { env, rover } = this;
    const white = envMat(env, { color: '#d7d9db' });
    const foil = envMat(env, { color: '#c58b3a' });
    const dark = envMat(env, { color: '#23272e' });
    const panel = envMat(env, { frag: `vec2 c=abs(fract(vUv*vec2(6.,4.))-.5); col=mix(vec3(.04,.07,.2),vec3(.35),smoothstep(.44,.48,max(c.x,c.y)));` });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = rover) => {
      const q = new THREE.Mesh(geo, m);
      q.position.set(x, y, z);
      to.add(q);
      return q;
    };
    const B = (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c);
    add(B(0.8, 0.26, 1.15), foil, 0, 0.5, 0);
    add(B(0.86, 0.05, 1.2), white, 0, 0.65, 0);
    add(B(0.76, 0.02, 0.8), panel, 0, 0.69, -0.14);
    for (const x of [-1, 1]) {
      add(B(0.05, 0.06, 1.1), dark, x * 0.46, 0.42, 0);
      for (const z of [-0.5, 0.5]) {
        const w = new THREE.Group();
        w.position.set(x * 0.58, 0.25, z);
        add(new THREE.CylinderGeometry(0.25, 0.25, 0.2, 22).rotateZ(Math.PI / 2), dark, 0, 0, 0, w);
        add(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 8).rotateZ(Math.PI / 2), white, 0, 0, 0, w);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          add(B(0.21, 0.03, 0.035), white, 0, Math.sin(a) * 0.255, Math.cos(a) * 0.255, w).rotation.x = -a;
        }
        rover.add(w);
        this.wheels.push(w);
      }
    }
    // Stereo cameras on the mast, dish at the back.
    this.mast.position.set(0, 0.66, 0.42);
    add(new THREE.CylinderGeometry(0.025, 0.035, 0.62, 8), white, 0, 0.31, 0, this.mast);
    add(B(0.4, 0.13, 0.14), white, 0, 0.66, 0.02, this.mast);
    for (const x of [-0.13, 0.13]) {
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 14).rotateX(Math.PI / 2), dark, x, 0.66, 0.11, this.mast);
      const l = glow('#ffc46b', 0.22, 0.6);
      l.position.set(x, 0.66, 0.15);
      this.mast.add(l);
    }
    rover.add(this.mast);
    const dish = add(new THREE.SphereGeometry(0.28, 20, 8, 0, 7, 0, 0.95), envMat(env, { color: '#e3e5e6', side: THREE.DoubleSide }), 0, 0.92, -0.42);
    dish.rotation.x = Math.PI - 0.7;
    dish.position.y = 1.1;
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6), white, 0, 0.82, -0.42);
    rover.scale.setScalar(1.15);
    this.scene.add(rover);
  }

  /** Send the rover to a pointer position in NDC, or to a spot nearby when none is given. */
  command(x?: number, y?: number) {
    const to = new THREE.Vector2();
    if (x === undefined || y === undefined) {
      const a = Math.random() * 6.283;
      to.set(Math.cos(a) * 5, Math.sin(a) * 4 - 1);
    } else {
      this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
      const { origin, direction } = this.ray.ray;
      let d = 0;
      const q = new THREE.Vector3();
      for (; d < 60; d += 0.15) {
        q.copy(origin).addScaledVector(direction, d);
        if (q.y < height(q.x, q.z)) break;
      }
      if (d >= 60) return;
      to.set(q.x, q.z);
    }
    if (to.length() > 11) to.setLength(11);
    this.pending = { at: to, sent: this.clock };
    this.marker.position.set(to.x, height(to.x, to.y) + 0.06, to.y);
    this.marker.visible = true;
    this.onSignal(false);
  }

  update(T: number, input: Input) {
    const [a, b] = ACTS.moon;
    const t = range(T, a, b);
    const dt = input.dt;
    this.clock += dt;
    this.env.uTime.value = input.time;
    const { rover, goal } = this;

    if (this.pending) {
      const k = clamp((this.clock - this.pending.sent) / DELAY);
      const from = this.earth.position;
      const to = rover.position;
      this.pulse.position.lerpVectors(from, to, k);
      this.pulse.scale.setScalar(lerp(1.6, 0.12, Math.pow(k, 0.5)));
      (this.pulse.material as THREE.ShaderMaterial).uniforms.uS.value = 2;
      if (k >= 1) {
        goal.copy(this.pending.at);
        this.pending = null;
        this.scan.value = 0;
        (this.pulse.material as THREE.ShaderMaterial).uniforms.uS.value = 0;
        this.onSignal(true);
      }
    }
    this.scan.value += dt;

    const dx = goal.x - rover.position.x;
    const dz = goal.y - rover.position.z;
    const d = Math.hypot(dx, dz);
    const want = d > 0.25 ? Math.atan2(dx, dz) : this.heading;
    const turn = ((((want - this.heading + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    this.heading += clamp(turn, -1.7 * dt, 1.7 * dt);
    this.speed = lerp(this.speed, d > 0.25 && Math.abs(turn) < 0.7 ? Math.min(2.2, d * 1.5) : 0, 1 - Math.exp(-dt * 4));
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const x = rover.position.x + s * this.speed * dt;
    const z = rover.position.z + c * this.speed * dt;
    const h = (f: number, r: number) => height(x + s * f + c * r, z + c * f - s * r);
    const [f1, f2, r1, r2] = [h(0.6, 0), h(-0.6, 0), h(0, 0.6), h(0, -0.6)];
    rover.position.set(x, (f1 + f2 + r1 + r2) / 4, z);
    rover.rotation.set(-Math.atan2(f1 - f2, 1.2), this.heading, Math.atan2(r1 - r2, 1.2), 'YXZ');
    this.wheels.forEach((w) => (w.rotation.x += (this.speed * dt) / 0.29));
    this.mast.rotation.y = Math.sin(this.clock * 0.5) * 0.5 + input.x * 0.4;
    this.scanAt.value.copy(rover.position);
    if (d < 0.3 && !this.pending) this.marker.visible = false;
    this.marker.scale.setScalar(1 + 0.12 * Math.sin(this.clock * 6));
    this.earth.rotation.y = 3.0 + this.clock * 0.01;

    // Down from orbit, settle by the rover, then up toward Earth.
    const land = smooth(t, 0.04, 0.42);
    const leave = smooth(t, 0.82, 1);
    const cam = this.camera;
    const ang = lerp(0.9, 0.1, land) + input.x * 0.12;
    const r = lerp(60, 9.2, land);
    cam.position.set(Math.sin(ang) * r + 0.5, lerp(58, 2.5, land) + input.y * 0.35, Math.cos(ang) * r);
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.9);
    const look = new THREE.Vector3(1, 2.9, -8).lerp(new THREE.Vector3(0, 0, 0), 1 - land);
    cam.position.lerp(this.earth.position, leave * 0.6);
    look.lerp(this.earth.position, smooth(t, 0.76, 0.9));
    cam.lookAt(look);
    const sun = (this.earth.material as THREE.ShaderMaterial).uniforms.uSun.value as THREE.Vector3;
    sun.set(-0.75, 0.35, 0.55).normalize();
  }
}

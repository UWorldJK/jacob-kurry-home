import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import landTopo from 'world-atlas/land-50m.json';
import { ACTS, BOULDER, HOPS, INDIA, NEPAL, PARIS, SPIN, hopT, type Place } from './story';
import { GLSL_NOISE, clamp, glow, lerp, range, ridged, rng, routeMat, smooth, type Input, type World } from './util';

export function toVec(lat: number, lng: number, r = 1, out = new THREE.Vector3()) {
  const phi = ((lng + 180) * Math.PI) / 180;
  const c = Math.cos((lat * Math.PI) / 180);
  return out.set(-r * c * Math.cos(phi), r * Math.sin((lat * Math.PI) / 180), r * c * Math.sin(phi));
}

/** Red: land. Green: blurred land, used for the coast and fake relief. */
function landTexture() {
  const w = 4096;
  const h = 2048;
  const topo = landTopo as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topo, topo.objects.land);
  const path = new Path2D();
  for (const f of land.features) {
    const g = f.geometry;
    const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
    for (const poly of polys)
      for (const ring of poly) {
        // Unwrap rings that cross the date line, then draw them on both edges of the map.
        const pts: [number, number][] = [];
        let turn = 0;
        ring.forEach(([x, y], i) => {
          if (i) {
            const d = x - ring[i - 1][0];
            if (d > 180) turn -= 360;
            else if (d < -180) turn += 360;
          }
          pts.push([x + turn, y]);
        });
        // Antarctica circles the pole, so close it along the bottom.
        if (turn) pts.push([pts[pts.length - 1][0], -90], [pts[0][0], -90]);
        const xs = pts.map((p) => p[0]);
        for (const shift of [-360, 0, 360]) {
          if (Math.max(...xs) + shift < -180 || Math.min(...xs) + shift > 180) continue;
          pts.forEach(([x, y], i) => {
            const px = ((x + shift + 180) / 360) * w;
            const py = ((90 - y) / 180) * h;
            if (i) path.lineTo(px, py);
            else path.moveTo(px, py);
          });
          path.closePath();
        }
      }
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#f00';
  ctx.fill(path, 'evenodd');
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = '#0f0';
  ctx.fill(path, 'evenodd');
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

type Key = { T: number; lat: number; lng: number; dist: number; tilt?: number; ox?: number; oy?: number };

/** Camera stops. Longitudes are unwrapped so lerping takes the route a plane would. */
const KEYS: Key[] = [
  { T: -1, lat: 38.2, lng: -97.6, dist: 1.04, tilt: 1 },
  { T: 1.1, lat: 37.2, lng: -96.6, dist: 1.06, tilt: 1 },
  { T: 2.3, lat: 34, lng: -84, dist: 2.7, ox: -0.45 },
  { T: 3.3, lat: 40, lng: -5, dist: 2.7, ox: -0.45 },
  { T: 4.4, lat: 24, lng: 72, dist: 2.4, ox: -0.3 },
  { T: 5.4, lat: 21.5, lng: 78.5, dist: 1.12 },
  { T: 14.3, lat: 28.6, lng: 83.8, dist: 1.15 },
  { T: 15.2, lat: 32, lng: 62, dist: 2.7, ox: -0.4 },
  ...HOPS.map((h, i) => ({
    T: hopT(i),
    lat: h.lat * 0.82,
    lng: h.lng + (h.lng < -30 ? 8 : 4),
    dist: h.lng < -30 ? 2.75 : 2.15,
    ox: -0.22,
  })),
  { T: SPIN[0], lat: 24, lng: -22, dist: 3.2, ox: -0.66 },
  { T: SPIN[1], lat: 24, lng: -18, dist: 3.2, ox: -0.66 },
  { T: 24.2, lat: 45, lng: 4, dist: 1.9, ox: -0.25 },
  { T: 25.0, lat: 48.86, lng: 2.35, dist: 1.1 },
  { T: 36.4, lat: 48.86, lng: 2.35, dist: 1.12 },
  { T: 37.3, lat: 46, lng: -35, dist: 2.5, ox: -0.4 },
  { T: 38.5, lat: 40, lng: -100, dist: 2.0, ox: -0.25 },
  { T: 39.4, lat: 40.01, lng: -105.27, dist: 1.12 },
  { T: ACTS.globeEnd[0], lat: 30, lng: -40, dist: 5.2 },
  { T: ACTS.globeEnd[0] + 1.8, lat: 30, lng: -84, dist: 3.3, ox: -0.72 },
  { T: ACTS.globeEnd[0] + 20, lat: 30, lng: -84, dist: 3.3, ox: -0.72 },
];

type Pin = { place: Place; pos: THREE.Vector3; T: number; mesh: THREE.Mesh; key: string };

export class Globe implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.002, 60);
  pins: Pin[] = [];
  /** Extra rotation from dragging, in degrees. */
  spin = { lat: 0, lng: 0, vLat: 0, vLng: 0 };
  /** When set, the camera leans toward this place. */
  focus: Place | null = null;
  private focusAmt = 0;
  private focusAt = { lat: 0, lng: 0 };
  private routes: { mat: THREE.ShaderMaterial; from: number; to: number }[] = [];
  private earth: THREE.ShaderMaterial;
  private stems: { key: string; group: THREE.Group; light: THREE.Mesh }[] = [];
  hot: string | null = null;
  private range = new THREE.Group();

  constructor() {
    this.earth = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: landTexture() }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vP,vW; varying vec2 vUv; void main(){ vP=position; vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        varying vec3 vP,vW; varying vec2 vUv; uniform sampler2D uMap; uniform vec3 uSun; uniform float uTime;
        float relief(vec2 uv){ vec2 q=uv*vec2(2.,1.)*38.; return fbm(q)*.75+fbm(q*3.7)*.35; }
        void main(){
          vec3 N=normalize(vP); vec3 V=normalize(cameraPosition-vW);
          vec2 m=texture2D(uMap,vUv).rg;
          float land=smoothstep(.35,.65,m.r);
          float e=.0011; float h=relief(vUv);
          vec2 g=vec2(relief(vUv+vec2(e,0.))-h, relief(vUv+vec2(0.,e))-h)/e*.0042;
          vec3 east=normalize(cross(vec3(0.,1.,0.),N)), north=cross(N,east);
          vec3 Nl=normalize(N-(east*g.x+north*g.y)*land);
          float day=smoothstep(-.18,.55,dot(N,uSun));
          float d=max(dot(Nl,uSun),0.);
          vec3 ocean=mix(vec3(.018,.045,.098),vec3(.05,.125,.2),m.g);
          ocean+=vec3(.5,.45,.36)*pow(max(dot(reflect(-uSun,N),V),0.),26.)*.35;
          vec3 ground=mix(vec3(.23,.27,.28),vec3(.5,.49,.44),smoothstep(.3,.8,h));
          ground=mix(ground,vec3(.82,.86,.88),smoothstep(.9,.97,abs(N.y)+h*.06));
          vec3 col=mix(ocean*(.35+.9*day),ground*(.1+1.05*d),land);
          float rim=pow(1.-max(dot(N,V),0.),3.2);
          col+=vec3(.3,.48,.72)*rim*(.12+.9*day);
          gl_FragColor=vec4(col,1.);
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), this.earth));

    const air = new THREE.Mesh(
      new THREE.SphereGeometry(1.14, 96, 64),
      new THREE.ShaderMaterial({
        uniforms: { uSun: this.earth.uniforms.uSun },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        // Closest approach of the view ray to the globe's centre sets how much air it crosses.
        fragmentShader: `varying vec3 vW; uniform vec3 uSun; void main(){ vec3 r=normalize(vW-cameraPosition); vec3 c=cameraPosition-r*dot(cameraPosition,r); float b=length(c);
          float a=pow(clamp(1.-(b-1.)/.14,0.,1.),3.4); float day=smoothstep(-.35,.7,dot(normalize(c),uSun));
          gl_FragColor=vec4(mix(vec3(.16,.26,.46),vec3(.62,.72,.82),day*a)*a*(.22+.95*day),a); }`,
      }),
    );
    this.scene.add(air);

    const r = rng(4);
    const stars = new Float32Array(2400);
    for (let i = 0; i < stars.length; i += 3) {
      const z = r() * 2 - 1;
      const a = r() * 6.283;
      const s = Math.sqrt(1 - z * z) * 30;
      stars.set([s * Math.cos(a), z * 30, s * Math.sin(a)], i);
    }
    const sg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stars, 3));
    this.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#7f93b5', size: 1.6, sizeAttenuation: false })));
    this.scene.background = new THREE.Color('#131e36');

    this.rockies();

    const trip = (a: Place, b: Place, from: number, to: number) => this.route(a, b, from, to);
    trip(BOULDER, INDIA, 1.7, 4.4);
    trip(INDIA, NEPAL, 5, 10);
    let prev = NEPAL;
    HOPS.forEach((h, i) => {
      trip(prev, h, hopT(i) - 0.46, hopT(i));
      prev = h;
    });
    trip(prev, PARIS, SPIN[1], 24.4);
    trip(PARIS, BOULDER, 36.9, 38.6);

    this.pin(BOULDER, -5, 0.05);
    this.pin(INDIA, 4.3);
    this.pin(NEPAL, 10);
    HOPS.forEach((h, i) => this.pin(h, hopT(i)));
    this.pin(PARIS, 24.4);
  }

  private pin(place: Place, T: number, size = 0.075) {
    const mesh = glow('#ffc46b', size, 1.5);
    // Lights draw over the globe and are hidden by hand once they pass the horizon.
    (mesh.material as THREE.ShaderMaterial).depthTest = false;
    mesh.renderOrder = 5;
    toVec(place.lat, place.lng, 1.006, mesh.position);
    this.scene.add(mesh);
    this.pins.push({ place, pos: mesh.position.clone(), T, mesh, key: place.name });
  }

  private route(a: Place, b: Place, from: number, to: number) {
    const pts: THREE.Vector3[] = [];
    const span = Math.hypot(b.lat - a.lat, (b.lng - a.lng) * 0.8);
    const lift = clamp(span / 180, 0.015, 0.34) * 0.6;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      pts.push(toVec(lerp(a.lat, b.lat, t) + Math.sin(t * Math.PI) * span * 0.09, lerp(a.lng, b.lng, t), 1.004 + Math.sin(t * Math.PI) * lift));
    }
    const mat = routeMat();
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0026, 6), mat));
    this.routes.push({ mat, from, to });
  }

  /** The Front Range, hugely exaggerated, with the Flatirons leaning on it. */
  private rockies() {
    const N = 110;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const v = j / N;
        const lng = lerp(-114, -106, u);
        const lat = lerp(35.5, 44.5, v);
        const edge = smooth(u, 0, 0.3) * smooth(1 - u, 0, 0.16) * smooth(v, 0, 0.2) * smooth(1 - v, 0, 0.2);
        const h = -0.002 + edge * (0.004 + 0.036 * ridged(u * 3.1 + 2, v * 4.2, 4));
        const p = toVec(lat, lng, 1 + h);
        pos.push(p.x, p.y, p.z);
        if (i < N && j < N) {
          const k = j * (N + 1) + i;
          idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
        }
      }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g = g.toNonIndexed();
    g.computeVertexNormals();
    const stone = (a: string, b: string) =>
      new THREE.ShaderMaterial({
        uniforms: { uSun: this.earth.uniforms.uSun, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } },
        side: THREE.DoubleSide,
        vertexShader: `varying vec3 vN,vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vN,vP; uniform vec3 uSun,uA,uB; void main(){ vec3 N=normalize(vN); if(dot(N,vP)<0.) N=-N; float h=length(vP)-1.; float d=max(dot(N,uSun),0.);
          vec3 c=mix(uA,uB,smoothstep(.012,.022,h)*smoothstep(.3,.7,dot(N,normalize(vP)))); c*=.8+.32*smoothstep(.2,.8,sin(h*1500.+dot(vP,vec3(700.,0.,500.)))*.5+.5); c*=vec3(.1,.14,.22)+vec3(1.15,1.,.82)*d;
          float f=1.-exp(-max(length(vP-cameraPosition)-.08,0.)*3.2); gl_FragColor=vec4(mix(c,vec3(.2,.3,.44),f*.75),1.); }`,
      });
    this.range.add(new THREE.Mesh(g, stone('#4d5c66', '#e6edf2')));
    this.scene.add(this.range);

    const base = toVec(BOULDER.lat, BOULDER.lng);
    const up = base.clone().normalize();
    const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
    const south = east.clone().cross(up);
    const g2 = new THREE.Group();
    g2.position.copy(base);
    g2.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, up, south));
    const mat = stone('#8d6f62', '#b08d7c');
    const r = rng(11);
    for (let i = 0; i < 5; i++) {
      const h = [0.02, 0.025, 0.029, 0.025, 0.018][i];
      const w = h * [0.46, 0.36, 0.42, 0.34, 0.5][i];
      const s = new THREE.Shape();
      s.moveTo(-w, -0.006);
      s.lineTo(-w * 0.75, h * 0.45);
      s.lineTo(-w * 0.2, h * 0.9);
      s.lineTo(w * (0.05 + r() * 0.2), h);
      s.lineTo(w * 0.5, h * 0.62);
      s.lineTo(w, -0.006);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false }), mat);
      // Slab faces east and leans back to the west.
      const holder = new THREE.Group();
      m.rotation.x = -0.62;
      holder.rotation.y = Math.PI / 2;
      holder.position.set(-0.004, 0, (i - 2) * 0.0185);
      holder.add(m);
      g2.add(holder);
    }
    this.range.add(g2);
  }

  /** Tall lit stems for the projects, fanned out so the Colorado ones stay apart. */
  addProjects(list: { key: string; place: Place; lean: [number, number]; height: number }[]) {
    for (const p of list) {
      const base = toVec(p.place.lat, p.place.lng, 0.99);
      const up = base.clone().normalize();
      const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
      const north = up.clone().cross(east);
      const tip = base.clone().addScaledVector(up, p.height).addScaledVector(east, p.lean[0]).addScaledVector(north, p.lean[1]);
      const mid = base.clone().addScaledVector(up, p.height * 0.7).addScaledVector(east, p.lean[0] * 0.25).addScaledVector(north, p.lean[1] * 0.25);
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(base, mid, tip), 24, 0.0022, 5), new THREE.MeshBasicMaterial({ color: '#c9d4e0' })));
      const light = glow('#ffc46b', 0.14, 1.2);
      light.position.copy(tip);
      group.add(light);
      this.scene.add(group);
      this.stems.push({ key: p.key, group, light });
    }
  }

  /** A copy of the Earth for other skies. */
  earthCopy() {
    const m = this.earth.clone();
    m.uniforms.uMap.value = this.earth.uniforms.uMap.value;
    // Light the turned globe in world space.
    m.vertexShader = m.vertexShader.replace('vP=position', 'vP=mat3(modelMatrix)*position');
    return m;
  }

  /** Nearest lit pin or project to a pointer position, in NDC. */
  pick(x: number, y: number, T: number): string | null {
    let best: string | null = null;
    let bd = 0.06;
    const v = new THREE.Vector3();
    const test = (key: string, p: THREE.Vector3) => {
      if (p.length() < 1.05 && p.dot(this.camera.position) < 1.02) return;
      v.copy(p).project(this.camera);
      const d = Math.hypot((v.x - x) * this.camera.aspect, v.y - y);
      if (d < bd) [bd, best] = [d, key];
    };
    if (T > ACTS.globeEnd[0]) this.stems.forEach((s) => test(s.key, s.light.position));
    else this.pins.forEach((p) => T >= p.T && test(p.key, p.pos));
    return best;
  }

  update(T: number, input: Input) {
    let i = 0;
    while (i < KEYS.length - 2 && T > KEYS[i + 1].T) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = smooth(T, a.T, b.T);
    const narrow = input.aspect < 0.9;
    let lat = lerp(a.lat, b.lat, t);
    let lng = lerp(a.lng, b.lng, t);
    const tilt = lerp(a.tilt ?? 0, b.tilt ?? 0, t);
    // Long hops rise in the middle, like a flight.
    const leap = Math.abs(b.lng - a.lng) > 50 && a.T > 15 && b.T < 22.4 ? Math.sin(t * Math.PI) * 0.45 : 0;
    let dist = lerp(a.dist, b.dist, t) + leap;
    if (narrow) dist = 1 + (dist - 1) * 1.35;
    const ox = narrow ? 0 : lerp(a.ox ?? 0, b.ox ?? 0, t);

    const free = Math.max(smooth(T, 21.9, 22.3) * (1 - smooth(T, 23.5, 23.9)), smooth(T, ACTS.globeEnd[0] + 1.2, ACTS.globeEnd[0] + 1.8));
    const s = this.spin;
    s.lng += s.vLng;
    s.lat = clamp(s.lat + s.vLat, -60, 50);
    s.vLng *= 0.94;
    s.vLat *= 0.9;
    if (free < 0.5) {
      s.lng = ((((s.lng + 180) % 360) + 360) % 360) - 180;
      s.lng *= 0.93;
      s.lat *= 0.93;
    } else if (!input.reduced && !this.focus) s.lng += input.dt * 2.2;
    if (this.focus) {
      const f = this.focus;
      this.focusAt = { lat: f.lat * 0.7, lng: f.lng };
    }
    this.focusAmt = lerp(this.focusAmt, this.focus ? 1 : 0, 1 - Math.exp(-input.dt * 4));
    lat += s.lat;
    lng += s.lng;
    const fa = this.focusAmt * free;
    const dl = ((((this.focusAt.lng - lng + 180) % 360) + 360) % 360) - 180;
    lat = lerp(lat, this.focusAt.lat, fa);
    lng += dl * fa;
    if (tilt < 0.5) {
      lng -= input.x * 2.5;
      lat += input.y * 1.8;
    } else {
      lng += input.x * 0.35;
      dist += input.y * 0.004;
    }

    const cam = this.camera;
    toVec(lat, lng, dist, cam.position);
    const radial = cam.position.clone().normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(radial).normalize();
    const upv = radial.clone().cross(right);
    // On a phone the globe moves up to leave room for the list below it.
    const target = right.clone().multiplyScalar(ox).lerp(toVec(BOULDER.lat - 1.1, BOULDER.lng, 1.012), tilt);
    cam.up.copy(upv).lerp(radial, tilt).normalize();
    if (narrow) target.addScaledVector(upv, -0.95 * free);
    cam.lookAt(target);

    const sun = this.earth.uniforms.uSun.value as THREE.Vector3;
    sun.copy(radial).multiplyScalar(0.5).addScaledVector(right, -0.75).addScaledVector(upv, 0.42);
    // Opening: low sun from the east so the Flatirons catch it.
    const low = toVec(22, -62);
    sun.normalize().lerp(low, tilt).normalize();
    this.earth.uniforms.uTime.value = input.time;

    this.routes.forEach((r) => (r.mat.uniforms.uP.value = T >= r.to ? 1 : range(T, r.from, r.to)));
    this.pins.forEach((p) => {
      const on = smooth(T, p.T - 0.08, p.T + 0.05);
      const pulse = this.hot === p.key || this.focus?.name === p.key ? 1.9 : 1;
      const near = clamp((cam.position.distanceTo(p.pos) - 0.05) / 1.1, 0.16, 1);
      p.mesh.scale.setScalar(Math.max(0.001, on * pulse * near * (1 + 2.2 * Math.max(0, 1 - Math.abs(T - p.T) * 5) * on)));
      p.mesh.visible = on > 0 && !(tilt > 0.5 && p.key !== 'Boulder') && p.pos.dot(cam.position) > 1.0;
    });
    // Seen from far away the exaggerated mountains look silly, so they sink.
    this.range.scale.setScalar(lerp(1, 0.93, smooth(dist, 1.35, 2)));
    const grow = smooth(T, ACTS.globeEnd[0] + 0.5, ACTS.globeEnd[0] + 1.6);
    this.stems.forEach((st) => {
      st.group.visible = grow > 0;
      st.light.scale.setScalar(Math.max(0.001, grow * (st.key === this.hot ? 2 : 1)));
    });
  }
}

import * as THREE from 'three';
import { ACTS } from './story';
import { Liquid } from './liquid';
import { envMat, glow, instanced, lerp, makeEnv, mixColor, range, rng, sky, smooth, trs, type Input, type World } from './util';

// One unit is roughly ten metres. x runs east, z runs south. Geography is compressed.
const seine = (x: number) => 4 * Math.sin(x * 0.05);
const HILL = new THREE.Vector2(12, -44);
const hill = (x: number, z: number) => 6.4 * Math.exp(-((x - HILL.x) ** 2 + (z - HILL.y) ** 2) / 95);
const ground = (x: number, z: number) => hill(x, z) + 0.55 * smooth(Math.abs(z - seine(x)), 2.5, 2.9);
const EIFFEL = new THREE.Vector2(-25, 11.5);
const SCIPO = new THREE.Vector2(4, 13);
const WIN = new THREE.Vector3(18.5, ground(18.5, -34.5) + 3.4, -34.5);
const BASILICA = new THREE.Vector3(HILL.x, hill(HILL.x, HILL.y) + 0.2, HILL.y);
const WIN_FWD = new THREE.Vector3(BASILICA.x - WIN.x, 0, BASILICA.z - WIN.z).normalize();
const FIELD = 150; // world size covered by the liquid grid

const LIQ = /* glsl */ `
uniform sampler2D uLiq; uniform float uRise,uLiqAmt,uNight,uPaper; uniform vec2 uCentre;
float liquid(vec2 c){ return texture2D(uLiq,c/${FIELD.toFixed(1)}+.5).r; }
float rise(vec2 c,float id){ float d=length(c-uCentre); return smoothstep(0.,1.,clamp((uRise*150.-d+id*10.)/26.,0.,1.)); }
`;

export class Paris implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 0.05, 600);
  private env = makeEnv();
  private liquid = new Liquid();
  private u = {
    uLiq: { value: this.liquid.texture },
    uRise: { value: 0 },
    uLiqAmt: { value: 1 },
    uNight: { value: 0 },
    uPaper: { value: 1 },
    uCentre: { value: new THREE.Vector2(-28, 2) },
  };
  private pos: THREE.CatmullRomCurve3;
  private look: THREE.CatmullRomCurve3;
  private room = new THREE.Group();
  private leaves: THREE.Group[] = [];
  private halo = glow('#ffe2b0', 17, 0);
  private ray = new THREE.Raycaster();
  private last = new THREE.Vector2(9, 9);

  constructor() {
    const { env, scene } = this;
    env.uFogFall.value = 0.05;
    scene.add(sky(env, 400, 'float st=step(.9982,hash21(floor(d.xz/(abs(d.y)+.25)*210.)+.37))*smoothstep(.12,.4,d.y); c+=st*(1.-smoothstep(.05,.2,uFog.r))*.6;'));
    this.terrain();
    this.city();
    this.eiffel();
    this.bridges();
    this.sciencesPo();
    this.basilica();
    this.window();

    const W = WIN;
    const f = WIN_FWD;
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.pos = new THREE.CatmullRomCurve3(
      [P(-66, 44, 34), P(-61, 34, 25), P(-52, 14, 8), P(-40, 2.6, seine(-40)), P(-30, 1.1, seine(-30)), P(-19, 1.0, seine(-19)), P(-8, 1.1, seine(-8)), P(1.5, 1.5, 1.6), P(4, 1.65, 6.2), P(4, 1.65, 8), P(5.5, 3.6, 7.6), P(8, 8.5, -2), P(11, 9.5, -16), P(16.5, 8, -29), W.clone().addScaledVector(f, 1.6), W.clone().addScaledVector(f, -1.4), W.clone().addScaledVector(f, -2.45)],
      false,
      'centripetal',
    );
    const S = P(BASILICA.x, BASILICA.y + 2.1, BASILICA.z);
    this.look = new THREE.CatmullRomCurve3(
      [P(-30, 0, 2), P(-26, 0, 2), P(-22, 2, 2), P(-20, 2.6, 1), P(-14, 2.4, 1), P(-6, 1.5, 0), P(4, 1.5, 3), P(4, 1.9, 13), P(4, 2, 13), P(6, 2, 13.5), P(24, 3, 4), P(20, 5, -30), S, S, S, S, S],
      false,
      'centripetal',
    );
  }

  private mat(o: Parameters<typeof envMat>[1] = {}) {
    return envMat(this.env, { ...o, decl: LIQ + (o.decl ?? ''), uniforms: { ...this.u, ...(o.uniforms ?? {}) } });
  }

  private terrain() {
    const g = new THREE.PlaneGeometry(260, 260, 325, 325).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    this.scene.add(
      new THREE.Mesh(
        g,
        this.mat({
          frag: `float r=abs(vW.z-4.*sin(vW.x*.05)); float w=1.-smoothstep(2.5,2.62,r);
            col=mix(vec3(.4,.39,.37),vec3(.2,.27,.19),smoothstep(9.,5.5,length(vW.xz-vec2(12.,-41.)))*smoothstep(1.5,2.5,vW.y));
            col=mix(col,vec3(.86),uPaper);
            emi+=vec3(1.,.62,.26)*uNight*.16*(1.-w)*vnoise(vW.xz*.8);
            vec3 V=normalize(cameraPosition-vW); float n=vnoise(vW.xz*vec2(1.6,4.)+uTime*.35)+.5*vnoise(vW.xz*vec2(4.,9.)-uTime*.5);
            vec3 wat=mix(vec3(.12,.17,.18),uFog*.82,clamp(pow(1.-max(V.y,0.),3.)+(n-.75)*.3,0.,1.));
            wat+=vec3(1.,.68,.32)*uNight*pow(vnoise(vec2(vW.x*1.7,n*.6)),5.)*1.7;
            wat=mix(wat,vec3(.78,.81,.84),uPaper); col=mix(col,vec3(0.),w); emi=mix(emi,wat,w);`,
        }),
      ),
    );
  }

  private city() {
    const r = rng(1870);
    const body: THREE.Matrix4[] = [];
    const roof: THREE.Matrix4[] = [];
    const chim: THREE.Matrix4[] = [];
    const bx = 4.5;
    const bz = 3.5;
    const toSacre = new THREE.Vector2(BASILICA.x - WIN.x, BASILICA.z - WIN.z);
    const len = toSacre.length();
    toSacre.normalize();
    for (let i = -17; i <= 17; i++)
      for (let j = -23; j <= 16; j++) {
        if (i % 5 === 0 && r() < 0.35) continue;
        const split = 3;
        for (let a = 0; a < split; a++)
          for (let b = 0; b < 2; b++) {
            const w = (bx - 0.95) / split;
            const d = (bz - 0.9) / 2;
            const gx = i * bx + 4 + bx / 2 + (a - (split - 1) / 2) * w;
            const gz = j * bz + (b - 0.5) * d;
            const bend = Math.abs(gx - 4) < 6 && gz > -2 && gz < 17 ? 0 : 1;
            const x = gx + bend * 1.6 * Math.sin(gz * 0.11);
            const z = gz + bend * 1.6 * Math.sin(gx * 0.09);
            const ry = bend * -Math.atan(1.6 * 0.09 * Math.cos(gx * 0.09));
            if (Math.abs(z - seine(x)) < 4.3) continue;
            if (Math.hypot(x - EIFFEL.x, z - EIFFEL.y) < 5.4) continue;
            if (Math.abs(x - 4) < 1.15 && z > 0 && z < 12) continue;
            if (Math.abs(x - SCIPO.x) < 3.1 && Math.abs(z - SCIPO.y - 0.6) < 2) continue;
            if (Math.hypot(x - BASILICA.x, z - BASILICA.z) < 4.6) continue;
            if (Math.hypot(x - 13, z + 39) < 4) continue; // the square below the basilica
            const px = x - WIN.x;
            const pz = z - WIN.z;
            const along = px * toSacre.x + pz * toSacre.y;
            const off = Math.abs(px * toSacre.y - pz * toSacre.x);
            if (along > -4.5 && along < len && off < 2.6) continue;
            const h = 1.75 + r() * 0.4 + (r() < 0.04 ? 0.5 : 0);
            const y = Math.min(ground(x - w / 2, z), ground(x + w / 2, z), ground(x, z - d / 2), ground(x, z + d / 2)) - 0.05;
            body.push(trs(x, y, z, w * 0.995, h, d, ry));
            roof.push(trs(x, y + h, z, w * 0.995, 0.5 + r() * 0.12, d, ry));
            for (let c = 0; c < 2; c++) chim.push(trs(x + (c - 0.5) * w * 0.86 * Math.cos(ry), y + h + 0.42, z + (r() - 0.5) * d * 0.4, 0.07, 0.34, 0.3, ry));
          }
      }

    // Everything on one lot rides the same swell: grow from the ground, then bob on the liquid.
    const ride = (top: string) => `vec2 c0=instanceMatrix[3].xz; vec2 lot=floor(c0/1.17)*1.17; float k=rise(lot,fract(sin(dot(lot,vec2(12.98,78.23)))*43758.5));
      float lq=liquid(lot)*uLiqAmt; ${top}`;
    const bodyMat = this.mat({
      vert: ride('p.y=p.y*(.04+.96*k)+(p.y>.5?1.:0.)*lq/vScale.y;'),
      frag: `
        col=mix(vec3(.74,.68,.57),vec3(.85,.8,.7),vId); col*=.82+.18*smoothstep(0.,.3,vL.y);
        if(abs(vNl.y)<.5){
          float u=(abs(vNl.x)>.5?vL.z*vScale.z:vL.x*vScale.x)+vId*9.; float v=vL.y*vScale.y;
          vec2 g=vec2(u/.2,v/.34); vec2 f=fract(g); vec2 aa=fwidth(g); float vis=1.-smoothstep(.35,1.,max(aa.x,aa.y));
          float win=smoothstep(.27,.27-aa.x-.02,abs(f.x-.5))*smoothstep(.36,.36-aa.y-.02,abs(f.y-.5));
          float fl=floor(g.y); float shop=step(fl,.5);
          float bal=(abs(fl-2.)<.5||abs(fl-5.)<.5)?smoothstep(.2,.1,f.y):0.;
          col*=1.-.4*bal*vis; col*=1.-.12*smoothstep(.9,1.,f.y)*vis;
          vec3 glass=mix(vec3(.2,.25,.3),uSkyTop*.6,.5); col=mix(col,glass,win*vis*.85*(1.-uPaper));
          float lit=step(hash21(floor(g)+vId*71.),.16+.4*uNight)*smoothstep(.1,.6,uNight*1.3-hash21(floor(g)*1.7+vId*13.)*.5);
          emi+=vec3(1.,.66,.3)*lit*mix(.16,win,vis)*1.25*(1.+shop*.5);
        }
        col=mix(col,vec3(.93),uPaper);`,
    });
    const box = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1).translate(0, 0.5, 0);
    const mans = box.clone();
    const mp = mans.attributes.position;
    for (let i = 0; i < mp.count; i++) if (mp.getY(i) > 0.5) mp.setXYZ(i, mp.getX(i) * 0.97, 1, mp.getZ(i) * 0.58);
    mans.computeVertexNormals();
    const roofMat = this.mat({
      vert: ride('p.y=p.y*k+lq/vScale.y-(1.-k)*2.2/vScale.y;'),
      frag: `col=mix(vec3(.33,.38,.43),vec3(.46,.5,.54),vId);
        if(vNl.y<.75&&abs(vNl.z)>.2){ float u=vL.x*vScale.x/.28+vId*7.; vec2 f=vec2(fract(u),vL.y); float aw=fwidth(u); float vis=1.-smoothstep(.35,1.,aw);
          float win=smoothstep(.24,.18,abs(f.x-.5))*smoothstep(.3,.24,abs(f.y-.42)); col=mix(col,vec3(.16,.19,.23),win*vis*(1.-uPaper)); emi+=vec3(1.,.66,.3)*win*vis*step(hash21(vec2(floor(u),vId*91.)),.4*uNight)*1.3; }
        col=mix(col,vec3(.97),uPaper);`,
    });
    const chimMat = this.mat({ vert: ride('p.y=(p.y*k)+lq/vScale.y-(1.-k)*3.2/vScale.y;'), frag: `col=mix(vec3(.6,.42,.33),vec3(.93),uPaper);` });
    this.scene.add(instanced(box, bodyMat, body), instanced(mans, roofMat, roof), instanced(box, chimMat, chim));
  }

  private eiffel() {
    const g = new THREE.Group();
    const H = 9.6;
    const half = (y: number) => 1.95 * Math.pow(1 - y / H, 2.1) + 0.07;
    const mat = this.mat({
      side: THREE.DoubleSide,
      frag: `vec2 q=vUv*vec2(3.,46.); q.y*=.6+vUv.y*1.6; vec2 f=abs(fract(q)-.5); float x=min(abs(f.x-f.y),abs(f.x+f.y-.5)*1.); float e=smoothstep(.1,.16,vUv.x)*smoothstep(.9,.84,vUv.x);
        float dist=length(vW-cameraPosition); if(dist<42.&&vUv.y<.72&&x>.12&&e>.5) discard;
        col=mix(vec3(.3,.25,.21),vec3(.93),uPaper); emi=vec3(1.,.6,.24)*uNight*.75;
        emi+=vec3(1.)*uNight*step(.985,hash21(floor(vUv*vec2(7.,80.))+floor(uTime*7.)))*2.;`,
    });
    const strip = (fn: (t: number) => [THREE.Vector3, THREE.Vector3], n = 40) => {
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i++) {
        const [a, b] = fn(i / n);
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
        uv.push(0, i / n, 1, i / n);
        if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      q.setIndex(idx);
      q.computeVertexNormals();
      return q;
    };
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
      for (const face of [0, 1, 2, 3])
        g.add(
          new THREE.Mesh(
            strip((t) => {
              const y = t * H;
              const o = half(y);
              const w = Math.min(o, 0.62 * (1 - t) + 0.06);
              const c = [[o, o], [o - w, o], [o - w, o - w], [o, o - w]];
              const [a, b] = [c[face], c[(face + 1) % 4]];
              return [new THREE.Vector3(a[0] * sx, y, a[1] * sz), new THREE.Vector3(b[0] * sx, y, b[1] * sz)];
            }),
            mat,
          ),
        );
    const solid = this.mat({ frag: `col=mix(vec3(.3,.25,.21),vec3(.93),uPaper); emi=vec3(1.,.6,.24)*uNight*.8;` });
    for (const [y, h] of [[1.75, 0.2], [3.5, 0.16], [8.5, 0.14]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(half(y) * 2.15, h, half(y) * 2.15), solid);
      m.position.y = y;
      g.add(m);
    }
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.05, 0.8, 6), solid);
    tip.position.y = H + 0.3;
    g.add(tip);
    for (let i = 0; i < 4; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 4, 24, Math.PI), solid);
      const a = (i * Math.PI) / 2;
      arch.position.set(Math.sin(a) * 1.62, 0.5, Math.cos(a) * 1.62);
      arch.rotation.y = a;
      g.add(arch);
    }
    g.position.set(EIFFEL.x, 0.5, EIFFEL.y);
    g.rotation.y = 0.5;
    this.scene.add(g);
  }

  private bridges() {
    const stone = this.mat({ frag: `col=mix(vec3(.66,.62,.54)*(.9+.1*vnoise(vL.xz*8.)),vec3(.93),uPaper); emi=vec3(1.,.62,.28)*uNight*.1;` });
    for (const x of [-36, -27, -15, -5, 8, 20, 34]) {
      const s = new THREE.Shape();
      s.moveTo(-3.3, 0.2);
      s.lineTo(-3.3, 1.72);
      s.quadraticCurveTo(0, 2.05, 3.3, 1.72);
      s.lineTo(3.3, 0.2);
      s.lineTo(3.05, 0.2);
      // Three arches, right to left.
      for (const c of [2.05, 0, -2.05]) {
        s.lineTo(c + 0.9, 0.2);
        s.absellipse(c, 0.45, 0.9, 1.12, 0, Math.PI, false, 0);
        s.lineTo(c - 0.9, 0.2);
      }
      s.lineTo(-3.3, 0.2);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.5), stone);
      m.position.set(x, -0.2, seine(x));
      m.rotation.y = Math.PI / 2 + Math.atan(0.2 * Math.cos(x * 0.05)) * -1;
      this.scene.add(m);
      for (const s2 of [-1, 1]) {
        const l = glow('#ffbf73', 1.3, 0);
        l.position.set(x + 0.5 * s2, 2.1, seine(x) + s2 * 2);
        l.userData.night = 0.8;
        this.scene.add(l);
      }
    }
  }

  private sciencesPo() {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const x = c.getContext('2d')!;
    x.fillStyle = '#d8cdb6';
    x.fillRect(0, 0, 2048, 1024);
    x.fillStyle = 'rgba(90,75,55,.16)';
    for (let i = 0; i < 12; i++) x.fillRect(0, i * 86, 2048, 4);
    const win = (cx: number, y: number, w: number, h: number) => {
      x.fillStyle = '#b9ac92';
      x.fillRect(cx - w / 2 - 14, y - 18, w + 28, h + 26);
      x.fillStyle = '#34414d';
      x.fillRect(cx - w / 2, y, w, h);
      x.fillStyle = '#e9e4d6';
      x.fillRect(cx - 3, y, 6, h);
      x.fillRect(cx - w / 2, y + h * 0.36, w, 5);
    };
    for (let i = 0; i < 9; i++) {
      const cx = 130 + i * 223.5;
      win(cx, 90, 92, 190);
      win(cx, 370, 92, 210);
      if (i !== 4) win(cx, 720, 92, 190);
    }
    x.fillStyle = '#b3a587';
    x.fillRect(850, 640, 348, 384);
    x.fillStyle = '#23423a';
    x.beginPath();
    x.moveTo(905, 1024);
    x.lineTo(905, 820);
    x.arc(1024, 820, 119, Math.PI, 0);
    x.lineTo(1143, 1024);
    x.fill();
    x.fillStyle = '#c4b89d';
    x.fillRect(0, 586, 2048, 100);
    x.fillStyle = '#e6142d';
    x.font = '750 84px "Mulish Variable", sans-serif';
    x.textAlign = 'center';
    x.fillText('SciencesPo', 1024, 661);
    x.fillStyle = '#c4b89d';
    x.fillRect(0, 0, 2048, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const facade = this.mat({
      uniforms: { uTex: { value: tex } },
      decl: 'uniform sampler2D uTex;',
      frag: `if(vNl.z<-.5){ vec3 t=texture2D(uTex,vUv).rgb; col=t; float gl=smoothstep(.12,.05,t.r)*step(.02,t.b); emi=vec3(1.,.7,.38)*gl*.85*uNight; } else col=vec3(.7,.64,.54); col=mix(col,vec3(.93),uPaper);`,
    });
    const b = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.7, 2.2), facade);
    b.position.set(SCIPO.x, 0.5 + 1.35, SCIPO.y + 1.1);
    const roof = new THREE.BoxGeometry(5.4, 0.6, 2.2);
    const p = roof.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setZ(i, p.getZ(i) * 0.5);
    roof.computeVertexNormals();
    const rm = new THREE.Mesh(roof, this.mat({ frag: `col=mix(vec3(.36,.41,.46),vec3(.95),uPaper);` }));
    rm.position.set(SCIPO.x, 3.5, SCIPO.y + 1.1);
    this.scene.add(b, rm);
  }

  private basilica() {
    const g = new THREE.Group();
    const white = this.mat({ side: THREE.DoubleSide, frag: `col=vec3(.9,.89,.85)*(.93+.07*sin(vW.y*34.)); emi=vec3(1.,.86,.62)*uNight*(.3+.42*smoothstep(.5,-.6,N.y))*smoothstep(-1.,2.,vL.y+1.2);` });
    const dark = this.mat({ frag: `col=vec3(.2,.21,.24); emi=vec3(1.,.6,.25)*uNight*.28;` });
    const V = (a: number[][]) => a.map(([x, y]) => new THREE.Vector2(x, y));
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = white) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      g.add(o);
      return o;
    };
    // The egg-shaped dome on its colonnaded drum, with a lantern on top.
    const dome = (s: number, x: number, y: number, z: number) => {
      const pts = [[0.62, 0], [0.62, 0.12], [0.54, 0.14], [0.54, 0.62], [0.63, 0.66], [0.63, 0.74]];
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * Math.PI * 0.5;
        pts.push([0.58 * Math.pow(Math.cos(a), 0.82) + 0.002, 0.76 + 1.42 * Math.sin(a)]);
      }
      const d = add(new THREE.LatheGeometry(V(pts), 28), x, y, z);
      d.scale.setScalar(s);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const w = add(new THREE.BoxGeometry(0.13 * s, 0.34 * s, 0.05 * s), x + Math.sin(a) * 0.545 * s, y + 0.38 * s, z + Math.cos(a) * 0.545 * s, dark);
        w.rotation.y = a;
      }
      add(new THREE.CylinderGeometry(0.1 * s, 0.12 * s, 0.34 * s, 10), x, y + 2.28 * s, z);
      add(new THREE.SphereGeometry(0.13 * s, 12, 8), x, y + 2.48 * s, z);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.3 * s, 4), x, y + 2.72 * s, z);
    };
    add(new THREE.BoxGeometry(3.1, 1.7, 3.6), 0, 0.85, 0);
    add(new THREE.BoxGeometry(2.3, 0.6, 2.6), 0, 1.95, 0);
    dome(1.28, 0, 2.15, -0.15);
    for (const [x, z] of [[-1.05, 0.95], [1.05, 0.95], [-1.05, -1.25], [1.05, -1.25]]) dome(0.56, x, 1.65, z);
    // Portico with three arches.
    const s = new THREE.Shape();
    s.moveTo(-1.35, 0);
    s.lineTo(-1.35, 1.25);
    s.lineTo(1.35, 1.25);
    s.lineTo(1.35, 0);
    for (const c of [0.82, 0, -0.82]) {
      s.lineTo(c + 0.27, 0);
      s.lineTo(c + 0.27, 0.62);
      s.absarc(c, 0.62, 0.27, 0, Math.PI, false);
      s.lineTo(c - 0.27, 0);
    }
    add(new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }), 0, 0, 1.75);
    add(new THREE.BoxGeometry(2.4, 1.1, 0.1), 0, 0.5, 1.8, dark);
    const gable = new THREE.Shape(V([[-0.7, 0], [0.7, 0], [0, 0.85]]));
    add(new THREE.ExtrudeGeometry(gable, { depth: 0.4, bevelEnabled: false }), 0, 1.6, 1.5);
    // Bell tower at the back.
    add(new THREE.BoxGeometry(0.72, 4.4, 0.72), 0, 2.2, -2.35);
    for (const x of [-0.18, 0.18]) add(new THREE.BoxGeometry(0.2, 0.8, 0.78), x, 3.7, -2.35, dark);
    add(new THREE.ConeGeometry(0.42, 1, 12), 0, 4.9, -2.35);
    // Steps and terraces down the square.
    for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(2.6 + i * 0.12, 0.3, 0.5), 0, -0.2 - i * 0.2, 2.5 + i * 0.42);
    g.position.copy(BASILICA);
    g.scale.setScalar(1.06);
    this.scene.add(g);
    this.halo.position.set(BASILICA.x, BASILICA.y + 2.6, BASILICA.z - 3);
    this.halo.userData.night = 0.3;
    this.scene.add(this.halo);

    const r = rng(7);
    const trees: THREE.Matrix4[] = [];
    for (let i = 0; i < 150; i++) {
      const a = r() * 6.283;
      const d = 2.6 + r() * 5;
      const x = 12.6 + Math.cos(a) * d;
      const z = -39.4 + Math.sin(a) * d * 0.8;
      if (Math.abs(x - 12) < 1.9 || Math.hypot(x - BASILICA.x, z - BASILICA.z) < 3.4) continue;
      const s2 = 0.22 + r() * 0.24;
      trees.push(trs(x, ground(x, z) + s2 * 0.9, z, s2, s2 * 1.25, s2, r() * 6));
    }
    this.scene.add(instanced(new THREE.IcosahedronGeometry(1, 2), this.mat({ vert: 'p*=.82+.34*vnoise(p.xy*2.6+vId*30.+p.z*2.);', frag: `col=mix(vec3(.15,.2,.14),vec3(.27,.31,.19),vId)*(.7+.5*vnoise(vL.xy*7.)); col=mix(col,vec3(.9),uPaper);` }), trees));
  }

  /** 3 rue Charles Nodier: the wall closes in around the view as you step back into the room. */
  private window() {
    const g = this.room;
    const inside = this.mat({ side: THREE.DoubleSide, frag: `col=vec3(.42,.36,.31); float d=length(vL.xy-vec2(-1.7,-.6)); emi=vec3(1.,.62,.32)*(.05+.16*exp(-d*.9));` });
    const wood = this.mat({ side: THREE.DoubleSide, frag: `col=vec3(.78,.76,.71); emi=vec3(1.,.66,.36)*.07;` });
    const iron = this.mat({ frag: `col=vec3(.05,.055,.065);` });
    const w = 0.78;
    const lo = -1.25;
    const hi = 1.3;
    const s = new THREE.Shape();
    s.moveTo(-9, -6); s.lineTo(9, -6); s.lineTo(9, 6); s.lineTo(-9, 6);
    const hole = new THREE.Path();
    hole.moveTo(-w, lo); hole.lineTo(-w, hi); hole.lineTo(w, hi); hole.lineTo(w, lo);
    s.holes.push(hole);
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15), inside));
    const bar = (parent: THREE.Object3D, x: number, y: number, sx: number, sy: number, sz = 0.05, m: THREE.Material = wood, z = 0) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      b.position.set(x, y, z);
      parent.add(b);
    };
    for (const x of [-w, w]) bar(g, x, 0.02, 0.1, hi - lo + 0.1, 0.4);
    for (const y of [lo, hi]) bar(g, 0, y, w * 2 + 0.1, 0.1, 0.4);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Group();
      leaf.position.set(side * (w - 0.05), 0, 0.14);
      const lw = w - 0.06;
      const cx = (-side * lw) / 2;
      for (const x of [0, -side * lw]) bar(leaf, x, 0.02, 0.07, hi - lo - 0.1);
      for (const y of [lo + 0.08, -0.45, 0.4, hi - 0.08]) bar(leaf, cx, y, lw, y === lo + 0.08 ? 0.14 : 0.05);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(lw, hi - lo - 0.1), new THREE.MeshBasicMaterial({ color: '#b9cbe0', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
      glass.position.set(cx, 0.02, 0);
      leaf.add(glass);
      leaf.userData.side = side;
      this.leaves.push(leaf);
      g.add(leaf);
    }
    bar(g, 0, -0.42, w * 2, 0.035, 0.035, iron, -0.2);
    bar(g, 0, -1.1, w * 2, 0.025, 0.025, iron, -0.2);
    for (let i = 0; i <= 12; i++) bar(g, lerp(-w + 0.06, w - 0.06, i / 12), -0.78, 0.016, 0.7, 0.016, iron, -0.2);
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.009, 5, 18), iron);
      ring.position.set(lerp(-w + 0.18, w - 0.18, i / 5), -0.55, -0.2);
      g.add(ring);
    }
    g.position.copy(WIN);
    g.lookAt(WIN.clone().sub(WIN_FWD));
    this.scene.add(g);
  }

  update(T: number, input: Input) {
    const [a, b] = ACTS.paris;
    const t = range(T, a, b - 0.55);
    const { env, u } = this;
    env.uTime.value = input.time;
    const night = smooth(t, 0.52, 0.84);
    const paper = 1 - smooth(t, 0.13, 0.27);
    u.uNight.value = night;
    u.uPaper.value = paper;
    u.uRise.value = smooth(t, 0.02, 0.17);
    u.uLiqAmt.value = 1 - smooth(t, 0.14, 0.24);
    mixColor(env.uFog.value, '#c8ccce', '#1b2947', night).lerp(new THREE.Color('#e9ebec'), paper);
    mixColor(env.uSkyTop.value, '#8ea3b5', '#0d1730', night).lerp(new THREE.Color('#dfe4e8'), paper);
    mixColor(env.uSunCol.value, '#fff0d6', '#26365a', night).multiplyScalar(lerp(1.3, 1, Math.max(night, paper)));
    mixColor(env.uAmb.value, '#8f9aa6', '#2a3a5c', night);
    const dusk = smooth(t, 0.46, 0.6) * (1 - smooth(t, 0.66, 0.82));
    (env.uFog.value as THREE.Color).lerp(new THREE.Color('#d79a78'), dusk * 0.6);
    env.uGlow.value = 0.22 * (1 - night);
    env.uFogDen.value = lerp(lerp(0.03, 0.011, paper), 0.02, night);
    env.uSun.value.set(-0.7, lerp(0.55, 0.2, smooth(t, 0.4, 0.65)), -0.5).normalize();

    const cam = this.camera;
    const c = t;
    this.pos.getPoint(c, cam.position);
    const look = this.look.getPoint(c);
    const near = smooth(t, 0.9, 1);
    cam.position.y += input.y * lerp(0.25, 0.12, near);
    const sideways = new THREE.Vector3().subVectors(look, cam.position).cross(new THREE.Vector3(0, 1, 0)).normalize();
    cam.position.addScaledVector(sideways, input.x * lerp(0.2, 0.28, near));
    cam.lookAt(look);
    cam.updateMatrixWorld();

    this.room.visible = t > 0.9;
    this.leaves.forEach((l) => (l.rotation.y = l.userData.side * lerp(2.0, 1.25, smooth(t, 0.93, 1))));
    this.scene.children.forEach((o) => {
      if (o.userData.night) ((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uS.value = night * o.userData.night;
    });

    // The cursor stirs the city while it is still a white model.
    if (u.uLiqAmt.value > 0) {
      const p = new THREE.Vector2(input.x, input.y);
      const moved = p.distanceTo(this.last);
      this.last.copy(p);
      this.ray.setFromCamera(p, cam);
      const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -1), new THREE.Vector3());
      if (hit && moved > 0.002 && moved < 1) this.liquid.push(hit.x / FIELD + 0.5, hit.z / FIELD + 0.5, Math.min(moved * 14, 1.5));
      else if (Math.random() < input.dt * 1.4 && !input.reduced) this.liquid.push(0.3 + Math.random() * 0.25, 0.4 + Math.random() * 0.2, 1.6);
      this.liquid.step(input.dt);
    }
  }
}

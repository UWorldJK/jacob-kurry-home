import * as THREE from 'three';
import { ACTS } from './story';
import { envMat, glow, lerp, makeEnv, mixColor, range, sky, smooth, GLSL_NOISE, type Input, type World } from './util';

/** Ten days, ten lamps on still water. The flames settle and grow when you stop moving. */
export class Silence implements World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  private env = makeEnv();
  private lamps: { group: THREE.Group; flame: THREE.ShaderMaterial; halo: THREE.Mesh; mirror: THREE.Mesh }[] = [];

  constructor() {
    const { env, scene } = this;
    env.uFogDen.value = 0.018;
    env.uFogFall.value = 0.12;
    env.uGlow.value = 0.5;
    env.uSun.value.set(0.25, 0.04, -1).normalize();
    scene.add(sky(env));

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...env },
        transparent: true,
        vertexShader: `varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
        fragmentShader: `${GLSL_NOISE} varying vec3 vW; uniform vec3 uFog,uSkyTop; uniform float uTime,uFogDen;
          void main(){ vec3 r=vW-cameraPosition; float d=length(r); float g=pow(1.-abs(r.y)/d,5.);
          float n=vnoise(vec2(vW.x*.7,vW.z*2.6)+vec2(uTime*.12,uTime*.2));
          vec3 c=mix(uSkyTop*.42,uFog,clamp(g+(n-.5)*.16*(1.-g),0.,1.));
          gl_FragColor=vec4(c,mix(.62,1.,smoothstep(12.,70.,d))); }`,
      }),
    );
    scene.add(water);

    // Far hills, as flat layers in the mist.
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(340, 1, 160, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++)
        if (p.getY(i) > 0) p.setY(i, 5 + k * 5 + Math.sin(p.getX(i) * 0.035 + k * 2) * 3 + Math.sin(p.getX(i) * 0.09 + k * 5) * 1.6);
        else p.setY(i, 0);
      const m = new THREE.Mesh(g, envMat(env, { color: '#24344a', side: THREE.DoubleSide }));
      m.position.z = -60 - k * 34;
      scene.add(m);
    }

    const bowl = new THREE.LatheGeometry([[0, 0], [0.2, 0.01], [0.34, 0.1], [0.4, 0.2], [0.36, 0.2], [0.3, 0.12], [0, 0.08]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
    const clay = envMat(env, { color: '#8a5a44', side: THREE.DoubleSide, uniforms: { uOn: { value: 0 } }, decl: 'uniform float uOn;', frag: 'emi=vec3(1.,.5,.18)*uOn*.55*smoothstep(.02,.2,vL.y);' });
    for (let i = 0; i < 10; i++) {
      const group = new THREE.Group();
      const mat = clay.clone();
      Object.assign(mat.uniforms, env, { uOn: { value: 0 } });
      const b = new THREE.Mesh(bowl, mat);
      const flame = new THREE.ShaderMaterial({
        uniforms: { uTime: env.uTime, uOn: { value: 0 }, uStill: { value: 0 }, uLean: { value: 0 }, uSeed: { value: i * 3.7 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 vUv; uniform float uLean,uOn,uStill,uTime,uSeed; void main(){ vUv=uv; float h=uv.y; float j=sin(uTime*9.+uSeed)*sin(uTime*5.3+uSeed*2.)*(1.-uStill)*.07;
          vec3 p=position; p.y*=(.55+.65*uStill)*uOn; p.x+=(uLean*.35+j)*h*h;
          vec4 c=modelViewMatrix*vec4(0.,p.y,0.,1.); c.x+=p.x; gl_Position=projectionMatrix*c; }`,
        fragmentShader: `varying vec2 vUv; uniform float uOn; void main(){ float y=vUv.y; float w=.36*pow(y+.04,.45)*pow(max(1.-y,0.),.85); float d=abs(vUv.x-.5)/max(w,.001);
          float a=smoothstep(1.,.25,d)*smoothstep(0.,.1,y); vec3 c=mix(vec3(1.,.42,.1),vec3(1.,.86,.55),smoothstep(.9,.0,d)*(1.-y*.5)); gl_FragColor=vec4(c*a*2.6*uOn,a*uOn); }`,
      });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1).translate(0, 0.5, 0), flame);
      f.position.y = 0.16;
      const halo = glow('#ff9d45', 5, 0.5);
      halo.position.y = 0.5;
      group.add(b, f, halo);
      const z = 3 - i * 2.9;
      const x = Math.sin(i * 0.62 - 0.5) * (1.5 + i * 0.32);
      const mirror = new THREE.Mesh(bowl, mat);
      const mf = new THREE.Mesh(f.geometry, flame);
      const refl = new THREE.Group();
      mf.position.y = 0.16;
      refl.add(mirror, mf);
      refl.scale.y = -1;
      refl.position.set(x, 0, z);
      group.position.set(x, 0, z);
      scene.add(group, refl);
      this.lamps.push({ group, flame, halo, mirror });
    }
  }

  update(T: number, input: Input) {
    const [a, b] = ACTS.silence;
    const t = range(T, a + 0.7, b - 0.8);
    const { env } = this;
    env.uTime.value = input.time;
    mixColor(env.uFog.value, '#1f2d4a', '#d8a98c', smooth(t, 0.25, 1));
    mixColor(env.uSkyTop.value, '#0f1a32', '#54709a', smooth(t, 0.2, 1));
    mixColor(env.uSunCol.value, '#1d2c48', '#ffc59a', smooth(t, 0.4, 1));
    mixColor(env.uAmb.value, '#1a2740', '#8c8fa6', t);
    this.lamps.forEach((l, i) => {
      const on = smooth(t, i * 0.092, i * 0.092 + 0.06);
      const u = l.flame.uniforms;
      u.uOn.value = on;
      u.uStill.value = input.still;
      u.uLean.value = input.x * (1 - input.still * 0.8);
      ((l.mirror.material as THREE.ShaderMaterial).uniforms.uOn as THREE.IUniform<number>).value = on;
      (l.halo.material as THREE.ShaderMaterial).uniforms.uS.value = on * (0.32 + 0.3 * input.still);
      l.group.position.y = Math.sin(input.time * 0.7 + i) * 0.012;
    });
    const cam = this.camera;
    cam.position.set(lerp(-0.6, 0.9, t) + input.x * 0.25, lerp(1.25, 3.3, smooth(t)) + input.y * 0.12, lerp(8.2, 9.4, t));
    cam.lookAt(lerp(0.2, 0.6, t), lerp(0.75, 0.4, t), -7);
  }
}

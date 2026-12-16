import '@fontsource-variable/bricolage-grotesque/index.css';
import '@fontsource-variable/mulish/index.css';
import './journey.css';
import Lenis from 'lenis';
import * as THREE from 'three';
import { profile, workloads } from '../content';
import { Annapurna } from './annapurna';
import { Globe } from './globe';
import { Moon } from './moon';
import { Paris } from './paris';
import { Silence } from './silence';
import { Ski } from './ski';
import { ACTS, BEATS, BOULDER, END, HOPS, INDIA, NEPAL, SPIN, hopT, type Beat, type Place } from './story';
import { GLSL_NOISE, clamp, lerp, smooth, range, type Input, type World } from './util';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const el = (tag: string, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/* ---------- Renderer: one scene at a time, then bloom, cloud, grain ---------- */

const canvas = $<HTMLCanvasElement>('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const rt = (samples = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
const main = rt(4);
const blurA = rt();
const blurB = rt();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 vUv; ${frag}`,
  });
const bright = pass(`uniform sampler2D t; void main(){ vec3 c=min(texture2D(t,vUv).rgb,vec3(6.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.95,1.7,l),1.); }`, { t: { value: main.texture } });
const blur = pass(
  `uniform sampler2D t; uniform vec2 d; void main(){ vec3 s=texture2D(t,vUv).rgb*.196; s+=(texture2D(t,vUv+d*1.41).rgb+texture2D(t,vUv-d*1.41).rgb)*.297; s+=(texture2D(t,vUv+d*3.3).rgb+texture2D(t,vUv-d*3.3).rgb)*.095; gl_FragColor=vec4(s,1.); }`,
  { t: { value: null }, d: { value: new THREE.Vector2() } },
);
const final = pass(
  `${GLSL_NOISE} uniform sampler2D t,tB; uniform float m,uTime,uAspect; uniform vec3 uCloud;
  void main(){
    float w=1.-abs(m*2.-1.); // 1 when fully inside the cloud
    float z=m<.5?1.-m*.34:1.+(1.-m)*.16;
    vec2 uv=(vUv-.5)*z+.5;
    vec3 c=texture2D(t,uv).rgb+texture2D(tB,uv).rgb*.75;
    if(m>0.&&m<1.){
      vec2 q=(vUv-.5)*vec2(uAspect,1.); float rush=m*1.9;
      float n=fbm(q*(3.4-rush)+vec2(uTime*.04,-m*2.4)); n=n*.65+.35*fbm(q*(8.-rush*2.4)+n*2.+m*3.);
      float k=smoothstep(0.,.62,n+w*2.1-1.12);
      c=mix(c,uCloud*(.74+.42*n),k);
    }
    c=c*(1.+c*.06)/(1.+c*.22)*1.1;
    c*=1.-.24*pow(length((vUv-.5)*vec2(1.1,1.))*1.25,2.6);
    c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
    c+=(hash21(gl_FragCoord.xy+fract(uTime)*97.)-.5)*.034;
    gl_FragColor=vec4(c,1.);
  }`,
  { t: { value: main.texture }, tB: { value: blurA.texture }, m: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uCloud: { value: new THREE.Color() } },
);
const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
  quad.material = m;
  renderer.setRenderTarget(to);
  renderer.render(quad, quadCam);
};

/* ---------- Worlds ---------- */

// Canvas lettering needs its font before the city is drawn.
await document.fonts.load('750 40px "Mulish Variable"').catch(() => []);

const globe = new Globe();
const ski = new Ski();
const moon = new Moon(globe.earthCopy());
const worlds: { act: readonly [number, number]; world: World }[] = [
  { act: ACTS.globeOut, world: globe },
  { act: ACTS.silence, world: new Silence() },
  { act: ACTS.annapurna, world: new Annapurna() },
  { act: ACTS.globeHops, world: globe },
  { act: ACTS.paris, world: new Paris() },
  { act: ACTS.globeHome, world: globe },
  { act: ACTS.ski, world: ski },
  { act: ACTS.moon, world: moon },
  { act: ACTS.globeEnd, world: globe },
];
/** Cloud colour entering act i. */
const CLOUDS = ['#ffffff', '#31415f', '#b9c6d8', '#8fa0ba', '#eef0f1', '#26344f', '#dde7f0', '#59688f', '#0b1226'];

/* ---------- Words ---------- */

const story = $('#story');
type Live = { beat: Beat; root: HTMLElement; chars: HTMLElement[]; body?: HTMLElement; shown: boolean };
function makeBeat(beat: Beat): Live {
  const root = el('section', `beat ${beat.pos} ${beat.ink ?? 'light'} ${beat.size ?? ''}`);
  const h = el(beat === BEATS[0] ? 'h1' : 'h2');
  h.append(el('span', 'sr', beat.title));
  const vis = el('span');
  vis.setAttribute('aria-hidden', 'true');
  const chars: HTMLElement[] = [];
  for (const word of beat.title.split(' ')) {
    const w = el('span', word.startsWith('SciencesPo') ? 'word scpo' : 'word');
    for (const ch of word) {
      const s = el('span', 'ch', ch);
      chars.push(s);
      w.append(s);
    }
    vis.append(w, ' ');
  }
  h.append(vis);
  root.append(h);
  let body: HTMLElement | undefined;
  if (beat.body) root.append((body = el('p', '', beat.body)));
  story.append(root);
  return { beat, root, chars, body, shown: true };
}
const beats = BEATS.map(makeBeat);
const scatter = (i: number) => [Math.sin(i * 12.9) * 0.5, Math.cos(i * 7.3) * 0.65, Math.sin(i * 4.1) * 24];

function updateBeat(b: Live, T: number) {
  const [a, z] = b.beat.at;
  const on = T > a && T < z;
  if (!on) {
    if (b.shown) b.root.style.visibility = 'hidden';
    b.shown = false;
    return;
  }
  if (!b.shown) b.root.style.visibility = 'visible';
  b.shown = true;
  const n = b.chars.length;
  b.chars.forEach((c, i) => {
    const inn = smooth(T, a + (i / n) * 0.3, a + 0.22 + (i / n) * 0.3);
    const out = smooth(T, z - 0.42 + (((i * 7) % n) / n) * 0.18, z - 0.2 + (((i * 7) % n) / n) * 0.18);
    const k = inn * (1 - out);
    const off = 1 - k;
    c.style.opacity = String(k);
    if (reduced) return;
    const [x, y, r] = scatter(i);
    c.style.transform = off < 0.001 ? '' : `translate(${x * off}em,${(y * off - out * 0.5).toFixed(3)}em) rotate(${r * off}deg)`;
    c.style.filter = off < 0.02 || coarse ? '' : `blur(${(off * 9).toFixed(1)}px)`;
  });
  if (b.body) b.body.style.opacity = String(smooth(T, a + 0.4, a + 0.65) * (1 - smooth(T, z - 0.35, z - 0.15)));
}

/* Country names, one per hop. */
const ticker = el('p', 'ticker');
story.append(ticker);
let hopShown = -2;

/* Places you can open once the globe is yours to spin. */
const places = el('section', 'places');
places.append(el('h2', '', 'Spin it. Pick a place.'));
const placeList = el('ul');
const card = el('aside', 'card');
card.setAttribute('aria-live', 'polite');
const allPlaces: Place[] = [INDIA, NEPAL, ...HOPS];
const openPlace = (p: Place | null) => {
  globe.focus = p;
  card.classList.toggle('open', !!p);
  placeList.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === p?.name)));
  if (p) card.replaceChildren(el('div', 'photo', 'Your photo'), el('h3', '', p.name), el('p', '', `Placeholder: one line about ${p.name}.`));
};
for (const p of allPlaces) {
  const li = el('li');
  const b = el('button', '', p.name) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = () => openPlace(globe.focus === p ? null : p);
  b.onpointerenter = () => (globe.hot = p.name);
  b.onpointerleave = () => (globe.hot = null);
  li.append(b);
  placeList.append(li);
}
places.append(placeList, card);
story.append(places);

/* Lift2Lift, at the bottom of the run. */
const lift = el('section', 'lift');
lift.append(el('h2', '', 'So I built Lift2Lift.'), el('p', '', 'Ski carpools for CU Boulder students. Drivers post open seats, riders call shotgun.'));
const shot = el('button', 'primary', 'Call shotgun') as HTMLButtonElement;
shot.type = 'button';
shot.onclick = () => {
  ski.shotgun = !ski.shotgun;
  shot.textContent = ski.shotgun ? 'Give up the seat' : 'Call shotgun';
};
lift.append(shot);
story.append(lift);

/* The Moon: commands really do take this long to arrive. */
const lunar = el('section', 'lift lunar');
const status = el('p', 'status');
status.setAttribute('role', 'status');
const send = el('button', 'primary', 'Send the rover') as HTMLButtonElement;
send.type = 'button';
send.onclick = () => moon.command();
moon.onSignal = (arrived) => (status.textContent = arrived ? 'Command received.' : 'Command on its way from Earth, 1.3 seconds at the speed of light.');
lunar.append(
  el('h2', '', 'At Lunar Outpost, I worked on the link to the Moon.'),
  el('p', '', 'The Go adapter I built routes commands and telemetry between mission control and lunar surface systems. Click the ground to send the rover there.'),
  send,
  status,
);
story.append(lunar);

/* Everything I build. */
const work = el('section', 'work');
work.id = 'projects';
work.tabIndex = -1;
work.append(el('h2', '', 'What I build'));
const list = el('ul');
const detail = el('article', 'detail');
const at: Record<string, { place: Place; lean: [number, number]; height: number }> = {
  'lunar-outpost': { place: { name: 'Golden', lat: 39.76, lng: -105.22 }, lean: [-0.34, 0.14], height: 0.4 },
  'pure-fishing': { place: BOULDER, lean: [0.3, 0.24], height: 0.3 },
  ula: { place: { name: 'Centennial', lat: 39.58, lng: -104.88 }, lean: [-0.02, 0.36], height: 0.46 },
  janus: { place: BOULDER, lean: [0.14, -0.04], height: 0.62 },
  lift2lift: { place: BOULDER, lean: [-0.2, -0.16], height: 0.5 },
  pool: { place: BOULDER, lean: [0.34, -0.08], height: 0.4 },
  'wildfire-risk': { place: { name: 'Western US', lat: 44, lng: -116 }, lean: [-0.16, 0.02], height: 0.2 },
  'lfr-map': { place: { name: 'London', lat: 51.5, lng: -0.12 }, lean: [0.02, 0.05], height: 0.24 },
};
globe.addProjects(Object.entries(at).map(([key, v]) => ({ key, ...v })));
let opened: string | null = null;
function openWork(id: string | null) {
  opened = id;
  const w = workloads.find((x) => x.id === id);
  globe.focus = w ? at[w.id].place : null;
  globe.hot = id;
  work.classList.toggle('reading', !!w);
  list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.id === id)));
  if (!w) return;
  const back = el('button', 'back', 'All projects') as HTMLButtonElement;
  back.type = 'button';
  back.onclick = () => {
    openWork(null);
    list.querySelector<HTMLButtonElement>(`[data-id="${id}"]`)?.focus({ preventScroll: true });
  };
  const ul = el('ul');
  w.events.slice(0, 3).forEach((e) => ul.append(el('li', '', e)));
  detail.replaceChildren(back, el('h3', '', w.title), el('p', 'role', `${w.subtitle}, ${w.when}`), ul);
  if (id === 'lunar-outpost') {
    const go = el('button', 'primary', 'Go to the Moon') as HTMLButtonElement;
    go.type = 'button';
    go.onclick = () => goto(48.9);
    detail.append(go);
  }
  back.focus({ preventScroll: true });
}
for (const w of workloads) {
  const li = el('li');
  const b = el('button') as HTMLButtonElement;
  b.type = 'button';
  b.dataset.id = w.id;
  b.append(el('strong', '', w.title), el('span', '', w.subtitle));
  b.onclick = () => openWork(w.id);
  b.onpointerenter = b.onfocus = () => (globe.hot = w.id);
  b.onpointerleave = b.onblur = () => (globe.hot = opened);
  li.append(b);
  list.append(li);
}
const foot = el('p', 'foot');
for (const [label, href] of [['Email', `mailto:${profile.email}`], ['GitHub', profile.github], ['CV', profile.cv]]) {
  const a = el('a', '', label) as HTMLAnchorElement;
  a.href = href;
  foot.append(a);
}
work.append(list, detail, foot);
story.append(work);

/* ---------- Scroll and pointer ---------- */

const unit = () => innerHeight * 0.8;
const track = $('#track');
const lenis = new Lenis({ lerp: reduced ? 1 : 0.075, wheelMultiplier: 0.9 });
const input: Input = { x: 0, y: 0, still: 0, time: 0, dt: 0, aspect: 1, reduced };
const raw = { x: 0, y: 0, moved: 0 };

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  const keep = track.offsetHeight ? scrollY / unit() : 0;
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  renderer.setSize(w, h, false);
  const s = renderer.getDrawingBufferSize(new THREE.Vector2());
  main.setSize(s.x, s.y);
  blurA.setSize(s.x >> 2, s.y >> 2);
  blurB.setSize(s.x >> 2, s.y >> 2);
  input.aspect = w / h;
  final.uniforms.uAspect.value = w / h;
  for (const { world } of worlds) {
    const c = world.camera;
    c.userData.fov ??= c.fov;
    c.fov = input.aspect < 0.9 ? Math.min(c.userData.fov * 1.35, 72) : c.userData.fov;
    c.aspect = input.aspect;
    c.updateProjectionMatrix();
  }
  track.style.height = `${END * unit() + h}px`;
  return keep;
}
resize();
let lastW = innerWidth;
addEventListener('resize', () => {
  // Mobile browsers resize when the address bar hides; don't jump for that.
  if (coarse && innerWidth === lastW) return;
  lastW = innerWidth;
  const keep = lenis.scroll / unit();
  resize();
  lenis.resize();
  lenis.scrollTo(keep * unit(), { immediate: true });
});

const goto = (T: number, immediate = false) => lenis.scrollTo(T * unit(), immediate ? { immediate: true, force: true } : { duration: 2.5 });
$('.skip').addEventListener('click', (e) => {
  e.preventDefault();
  goto(END, true);
  requestAnimationFrame(() => requestAnimationFrame(() => work.focus({ preventScroll: true })));
});

let drag: { x: number; y: number; moved: number } | null = null;
let T = 0;
const LAST = ACTS.globeEnd[0];
const onMoon = () => T > 47.9 && T < 50.2;
const spinning = () => (T > SPIN[0] - 0.3 && T < SPIN[1] + 0.3) || T > LAST + 1.4;
addEventListener('pointermove', (e) => {
  raw.x = (e.clientX / innerWidth) * 2 - 1;
  raw.y = -(e.clientY / innerHeight) * 2 + 1;
  raw.moved = performance.now();
  if (drag) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 6 && globe.focus && T < LAST) openPlace(null);
    globe.spin.vLng = -dx * 0.16;
    if (e.pointerType === 'mouse') globe.spin.vLat = dy * 0.1;
    drag.x = e.clientX;
    drag.y = e.clientY;
  } else if (spinning() && e.target === document.documentElement) {
    globe.hot = globe.pick(raw.x, raw.y, T) ?? opened;
  }
});
addEventListener('pointerdown', (e) => {
  if ((spinning() || onMoon()) && !(e.target as HTMLElement).closest('button, a, .detail, .card')) drag = { x: e.clientX, y: e.clientY, moved: 0 };
});
const release = (e: PointerEvent) => {
  if (drag && drag.moved < 6 && e.type === 'pointerup') {
    const nx = (e.clientX / innerWidth) * 2 - 1;
    const ny = -(e.clientY / innerHeight) * 2 + 1;
    if (onMoon()) {
      moon.command(nx, ny);
      drag = null;
      return;
    }
    const hit = globe.pick(nx, ny, T);
    if (T > LAST) hit && openWork(hit);
    else openPlace(allPlaces.find((p) => p.name === hit) ?? null);
  }
  drag = null;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  openPlace(null);
  if (opened) openWork(null);
});

/* ---------- Frame ---------- */

const fade = (node: HTMLElement, k: number) => {
  node.style.opacity = String(k);
  node.style.visibility = k > 0.01 ? 'visible' : 'hidden';
  node.style.pointerEvents = k > 0.6 ? '' : 'none';
};

let then = performance.now();
let settled = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  lenis.raf(now);
  const dt = Math.min((now - then) / 1000, 0.1);
  then = now;
  T = clamp(lenis.scroll / unit(), 0, END);

  const ease = 1 - Math.exp(-dt * 5);
  input.x = lerp(input.x, raw.x, ease);
  input.y = lerp(input.y, raw.y, ease);
  const restless = Math.abs(lenis.velocity) > 0.4 || now - raw.moved < 250;
  settled = restless ? Math.max(0, settled - dt * 2.5) : Math.min(1, settled + dt * 0.45);
  input.still = smooth(settled);
  input.dt = dt;
  input.time = reduced ? 0 : now / 1000;

  let i = worlds.length - 1;
  while (i > 0 && T < worlds[i].act[0]) i--;
  // Inside an overlap the cloud covers the cut from one world to the next.
  const start = worlds[i].act[0];
  const prevEnd = i > 0 ? worlds[i - 1].act[1] : -1;
  let m = 0;
  let active = i;
  if (i > 0 && T < prevEnd) {
    m = range(T, start, prevEnd);
    if (m < 0.5) active = i - 1;
    (final.uniforms.uCloud.value as THREE.Color).set(CLOUDS[i]);
  }
  const { world } = worlds[active];
  world.update(T, input);
  renderer.setRenderTarget(main);
  renderer.render(world.scene, world.camera);
  draw(bright, blurA);
  for (const s of [1, 2.2, 4]) {
    blur.uniforms.t.value = blurA.texture;
    blur.uniforms.d.value.set(s / blurA.width, 0);
    draw(blur, blurB);
    blur.uniforms.t.value = blurB.texture;
    blur.uniforms.d.value.set(0, s / blurA.height);
    draw(blur, blurA);
  }
  final.uniforms.m.value = m;
  final.uniforms.uTime.value = now / 1000;
  draw(final, null);

  beats.forEach((b) => updateBeat(b, T));
  let hop = -1;
  HOPS.forEach((_, k) => T > hopT(k) - 0.26 && T < hopT(k) + 0.24 && (hop = k));
  if (hop !== hopShown) {
    hopShown = hop;
    ticker.textContent = hop < 0 ? '' : HOPS[hop].name;
    ticker.classList.remove('in');
    if (hop >= 0) {
      void ticker.offsetWidth;
      ticker.classList.add('in');
    }
  }
  const pk = smooth(T, SPIN[0] - 0.1, SPIN[0] + 0.15) * (1 - smooth(T, SPIN[1] - 0.15, SPIN[1] + 0.1));
  fade(places, pk);
  if (pk < 0.05 && globe.focus && T < LAST) openPlace(null);
  fade(lift, smooth(T, 44.1, 44.5) * (1 - smooth(T, 45.3, 45.6)));
  fade(lunar, smooth(T, 47.8, 48.2) * (1 - smooth(T, 50, 50.3)));
  const wk = smooth(T, LAST + 1.5, LAST + 2.1);
  fade(work, wk);
  if (wk < 0.05 && opened) openWork(null);
  document.documentElement.classList.toggle('grab', spinning());
}

const q = new URLSearchParams(location.search).get('t');
const begin = () => {
  lenis.resize();
  if (q) goto(Number(q), true);
  requestAnimationFrame(frame);
  document.documentElement.classList.add('ready');
};
history.scrollRestoration = 'manual';
void document.fonts.load('600 40px "Bricolage Grotesque Variable"').finally(begin);
if (import.meta.env.DEV) Object.assign(window, { journey: { goto, renderer, get T() { return T; } } });

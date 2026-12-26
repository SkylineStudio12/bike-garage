// The 3D bike on a bike's page. Built by build.mjs into /bike3d.js and loaded only
// when a bike page needs it, so the garage itself starts as fast as before.
// Models: bikes/<kind>.glb, one mesh per part, named "<part>__<material>",
// with the ambient occlusion baked into the vertex colours.
import {
  AmbientLight, Box3, Color, DirectionalLight, Group, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, LinearToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Raycaster, Scene, SphereGeometry, BackSide, TextureLoader, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const DUE = '#E5654E', SOON = '#EFFF3B';
// colour, roughness, metalness
const LOOK = {
  frame: ['#26282b', 0.24, 0.45], gloss: ['#222326', 0.2, 0.4], blk: ['#2b2c2f', 0.46, 0],
  rub: ['#2c2c2e', 0.78, 0], tape: ['#2a2a2c', 0.8, 0], bot: ['#2d2e30', 0.45, 0],
  steel: ['#c2c3c5', 0.3, 1], dksteel: ['#5d5e61', 0.34, 1], alu: ['#cdcecf', 0.36, 1],
  chain: ['#b4b4b2', 0.3, 1], spk: ['#3c3d3f', 0.4, 0.8], rh: ['#1c1c1d', 0.8, 0],
  lowers: ['#232426', 0.36, 0], stan: ['#2e2e30', 0.15, 0.9],
};
// The gravel bike has an orange band on the down tube, the city bike a silver frame.
const STRIPE = { cross: '#f9702a' }, FRAME = { city: '#bcbec0' };

let gl; // one renderer for the whole app: phones allow only a few
const models = new Map();

function studio(renderer) {
  const s = new Scene();
  s.add(new Mesh(new SphereGeometry(10, 24, 12), new MeshBasicMaterial({ color: '#63665f', side: BackSide })));
  const box = (w, h, at, k) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(k, k, k) }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  box(8, 1.5, [0, 6, 2.6], 17);
  box(2, 5, [-6, 2, 3], 5);
  box(2, 5, [6, 2, 3], 5);
  box(7, 2, [0, 4, -5], 6);
  box(5, 1.6, [1.5, 2.2, 8], 4);
  box(4, 2, [5.5, -0.4, 7], 2.4);
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture;
  p.dispose();
  return t;
}

function renderer() {
  if (gl) return gl;
  const r = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  r.toneMapping = LinearToneMapping;
  r.toneMappingExposure = 0.9;
  gl = { r, env: studio(r) };
  return gl;
}

// painted in the shader, so the edges stay sharp at any size
function stripe(m, color) {
  m.userData.place = { value: new Matrix4() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.band = { value: new Color(color) };
    sh.uniforms.place = m.userData.place;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 place; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (place * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 band; varying vec3 vAt;')
      .replace('#include <color_fragment>', `
        vec2 a = vec2(.4125, .7797), b = vec2(0., .299), dir = normalize(b - a), q = vAt.xy - a;
        float len = distance(a, b), side = dot(q, vec2(-dir.y, dir.x)), e = (dot(q, dir) + side * 1.6) / len, w = fwidth(e);
        #define BAND(x, y) (smoothstep(x - w, x + w, e) - smoothstep(y - w, y + w, e))
        float k = (BAND(.30, .74) + BAND(.255, .269) + BAND(.225, .239)) * step(abs(side), .045);
        diffuseColor.rgb = mix(diffuseColor.rgb, band, clamp(k, 0., 1.));
        #include <color_fragment>`);
  };
}

function material(name, kind) {
  const look = name === 'paint' ? 'frame' : name;
  const [c, rough, metal] = LOOK[look] || LOOK.blk;
  const m = new MeshStandardMaterial({ color: (look === 'frame' && FRAME[kind]) || c, roughness: rough, metalness: metal, vertexColors: true });
  if (name === 'paint' && STRIPE[kind]) stripe(m, STRIPE[kind]);
  return m;
}

function load(kind, base) {
  if (!models.has(kind)) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const job = Promise.all([
      loader.loadAsync(`${base}${kind}.glb`),
      new TextureLoader().loadAsync(`${base}${kind}-shadow.webp`),
    ]).then(([g, shadow]) => {
      const root = g.scene, looks = {}, parts = [];
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isMesh) return;
        let n = o;
        while (n && !n.name.includes('__')) n = n.parent;
        const [part, look] = n.name.split('__');
        o.userData = { part, plain: (looks[look] ||= material(look, kind)) };
        o.material = o.userData.plain;
        o.userData.plain.userData.place?.value.copy(o.matrixWorld);
        parts.push(o);
      });
      const floor = new Mesh(
        new PlaneGeometry(2.6, 1.3),
        new MeshBasicMaterial({ alphaMap: shadow, color: '#0F110F', transparent: true, depthWrite: false }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.x = 0.09;
      root.add(floor);
      return { root, parts };
    });
    job.catch(() => models.delete(kind)); // try again next time
    models.set(kind, job);
  }
  return models.get(kind);
}

/**
 * show({ el, kind, base, wear, pins, onPick, alive }) puts the bike in `el`.
 * wear: { partName: 'over' | 'near' }, pins: [{ id, part, state, label }]
 * Returns { set({ wear, pins }), stop() }.
 */
export async function show({ el, kind, base = 'bikes/', wear = {}, pins = [], onPick, alive: wanted = () => true }) {
  const { root, parts } = await load(kind, base);
  if (!wanted()) return null; // the page is gone already, the model may be in use elsewhere
  const { r, env } = renderer();
  const canvas = r.domElement;
  const scene = new Scene(), pivot = new Group(), camera = new PerspectiveCamera(17, 1, 1, 20);
  scene.environment = env;
  const key = new DirectionalLight('#fff', 1.2);
  key.position.set(-1, 4, 3);
  scene.add(key, new AmbientLight('#fff', 0.15), pivot);
  const box = new Box3().setFromObject(root), mid = 0.09;
  root.position.x = -mid;
  pivot.add(root);

  const layer = document.createElement('div');
  layer.className = 'b3d__pins';
  el.append(canvas, layer);

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw = calm ? 0.32 : 1.15, to = 0.32, alive = true, queued = 0, dots = [], W = 0, H = 0;

  const tint = {};
  const mat = (state) => (tint[state] ||= new MeshStandardMaterial({
    color: new Color(state === 'over' ? DUE : SOON).multiplyScalar(0.62), emissive: state === 'over' ? DUE : SOON,
    emissiveIntensity: 0.45, roughness: 0.6, envMapIntensity: 0.35, toneMapped: false,
  }));
  const paint = () => parts.forEach((m) => {
    const s = wear[m.userData.part];
    m.material = s ? mat(s) : m.userData.plain;
  });
  const anchor = (part) => {
    const b = new Box3();
    parts.forEach((m) => m.userData.part === part && b.expandByObject(m));
    if (b.isEmpty()) return null;
    const c = b.getCenter(new Vector3());
    if (part === 'chain') c.y = b.min.y + (b.max.y - b.min.y) * 0.08; // on the lower run, not in the empty middle
    if (/^(tyre|rim)/.test(part)) c.y = b.max.y - 0.012;
    return pivot.worldToLocal(c);
  };
  const drawPins = () => {
    layer.textContent = '';
    pivot.updateMatrixWorld(true);
    dots = pins.flatMap((p) => {
      const at = anchor(p.part);
      if (!at) return [];
      const b = document.createElement('button');
      b.className = `b3d__pin b3d__pin--${p.state}`;
      b.setAttribute('aria-label', p.label);
      b.onclick = () => onPick({ id: p.id });
      layer.append(b);
      return [{ b, at }];
    });
  };

  const size = () => {
    W = el.clientWidth;
    H = el.clientHeight;
    if (!W || !H) return;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.setSize(W, H, false);
    camera.aspect = W / H;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const d = Math.max(1.9 / (2 * half * camera.aspect), 1.12 / (2 * half));
    camera.position.set(0, 0.62, d);
    camera.lookAt(0, (box.max.y - 0.02) / 2, 0);
    camera.updateProjectionMatrix();
    ask();
  };
  const v = new Vector3();
  let last = 0;
  const frame = (t) => {
    queued = 0;
    if (!alive) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    yaw += (to - yaw) * (1 - Math.exp(-dt * 7));
    const moving = Math.abs(to - yaw) > 0.0005;
    if (!moving) yaw = to;
    last = moving ? t : 0;
    pivot.rotation.y = yaw;
    r.render(scene, camera);
    dots.forEach(({ b, at }) => {
      v.copy(at).applyMatrix4(pivot.matrixWorld).project(camera);
      b.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
    });
    if (moving) ask();
  };
  const ask = () => { queued ||= requestAnimationFrame(frame); };

  // drag turns the bike, a tap picks a part; vertical swipes still scroll the page
  let from = null;
  const ray = new Raycaster(), p2 = new Vector2();
  const hit = (x, y) => {
    const b = canvas.getBoundingClientRect();
    p2.set(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2);
    ray.setFromCamera(p2, camera);
    return ray.intersectObjects(parts, false)[0]?.object.userData.part;
  };
  const down = (e) => {
    from = { x: e.clientX, y: e.clientY, yaw: to, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) > 6) from.moved = true;
    if (from.moved) { to = from.yaw + dx * 0.011; ask(); }
  };
  const up = (e) => {
    const f = from;
    from = null;
    if (!f || f.moved || e.type === 'pointercancel' || Math.abs(e.clientY - f.y) > 8) return;
    // a finger is wide and a chain is thin: everything near the tap counts
    const near = [];
    for (const d of [0, 7, 14]) for (let i = 0; i < (d ? 8 : 1); i++) {
      const g = hit(e.clientX + d * Math.cos(i * 0.785), e.clientY + d * Math.sin(i * 0.785));
      if (g && !near.includes(g)) near.push(g);
    }
    if (near.length) onPick({ near });
  };
  const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  Object.entries(on).forEach(([k, f]) => canvas.addEventListener(k, f));
  const watch = new ResizeObserver(size);
  watch.observe(el);
  paint();
  drawPins();
  size();

  return {
    set(next) {
      ({ wear, pins } = next);
      paint();
      drawPins();
      ask();
    },
    stop() {
      alive = false;
      cancelAnimationFrame(queued);
      watch.disconnect();
      Object.entries(on).forEach(([k, f]) => canvas.removeEventListener(k, f));
      Object.values(tint).forEach((m) => m.dispose());
      parts.forEach((m) => { m.material = m.userData.plain; });
      pivot.remove(root);
      canvas.remove();
      layer.remove();
    },
  };
}

// The 3D bike on a bike's page. Built by build.mjs into /bike3d.js and loaded only
// when a bike page needs it, so the garage itself starts as fast as before.
// Models: bikes/<kind>.glb, one mesh per part, named "<part>__<material>",
// with the ambient occlusion baked into the vertex colours.
import {
  AmbientLight, Box3, Color, DirectionalLight, Group, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, LinearToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight,
  Raycaster, Scene, SphereGeometry, BackSide, TextureLoader, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const DUE = '#E5654E', SOON = '#EFFF3B', OK = '#D9DBD6';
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

// The side a part is best seen from. The brakes sit on the left of the bike, the drivetrain on the right.
const LEFT = Math.PI - 0.55;
const SIDE = {
  pads: LEFT, rotor: LEFT, caliper: LEFT, bar: -0.75, grips: -0.6, shifter: -0.75, lever: -0.75, stem: 0.7,
  headset: 0.5, fork: -0.5, hanger: 0.6, rd: 0.45, fd: 0.35, saddle: 0.6, seatpost: 0.5, hub: 0.7, axle: 0.7,
};

// The chain runs along the whole drivetrain, so its picture is the cassette end, from behind.
const SHOT = { chain: { x: 0.085, y: 0.13, w: 0.24, h: 0.27, yaw: 0.5, tilt: 0.1 } };

// cubic-bezier(.3, 0, .1, 1), the same curve as the page around the bike
function ease(x) {
  let a = 0, b = 1, t = x;
  for (let i = 0; i < 20; i++) {
    const at = 0.9 * t * (1 - t) ** 2 + 0.3 * t * t * (1 - t) + t ** 3;
    if (at < x) a = t; else b = t;
    t = (a + b) / 2;
  }
  return 3 * t * t * (1 - t) + t ** 3;
}

// The pictures on the Parts page: one part alone, seen from here. A flight from such a picture starts the same way.
// Some only make sense with their neighbours.
const ALONE = {
  crank: ['crank', 'chainring'], pedals: ['pedals', 'crank', 'chainring'], rim: ['rim_r', 'spokes_r', 'hub_r'],
  bar: ['bar', 'grips', 'shifter', 'lever', 'stem'], stem: ['stem', 'bar'], grips: ['grips', 'shifter'], shifter: ['shifter', 'lever', 'bar', 'grips'],
  lever: ['lever', 'shifter', 'bar', 'grips'],
};
const stillYaw = (part) => ({ chain: 0.4, bottle: 0.35, cage: 0.35, frame: 0.35 })[part] ?? SIDE[part] ?? 0.65;
function stillGoal(boxes, on, part) {
  const b = new Box3(), yaw = stillYaw(part);
  on.forEach((o) => boxes[o] && b.union(boxes[o]));
  const s = b.getSize(new Vector3());
  const side = Math.max(s.x * Math.abs(Math.cos(yaw)) + s.z * Math.abs(Math.sin(yaw)), s.y) / 0.94;
  return { at: b.getCenter(new Vector3()), w: side, h: side, tilt: 0.12, dark: 0, yaw };
}

let gl; // one renderer for the whole app: phones allow only a few
const models = new Map();

function studio(renderer, fill, size = 256) {
  const s = new Scene();
  s.add(new Mesh(new SphereGeometry(10, 24, 12), new MeshBasicMaterial({ color: fill, side: BackSide })));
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
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, 0.03, 0.1, 100, { size }).texture;
  p.dispose();
  return t;
}

function renderer() {
  if (gl) return gl;
  const r = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  r.toneMapping = LinearToneMapping;
  r.toneMappingExposure = 0.9;
  // the same lamps from a light room to a dark one: the steps between are only seen in flight
  const day = new Color('#63665f'), night = new Color('#0b0c0b');
  gl = { r, sky: [0, 0.25, 0.5, 0.75, 1].map((k) => studio(r, day.clone().lerp(night, k), k % 1 ? 64 : 256)) };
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
      floor.name = 'floor';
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

export const preload = (kind, base = 'bikes/') => load(kind, base).then(() => {});

/** Draws one part alone on a transparent canvas and returns it as a data URL: made bikes/<kind>-parts.webp. */
export async function still(kind, part, size, base = 'bikes/') {
  const { root, parts } = await load(kind, base), { r, sky } = renderer(), boxes = {};
  root.position.x = 0;
  root.updateMatrixWorld(true); // it may still be turned from the last picture
  const ends = /^(pads|rotor|caliper)$/.test(part) ? '_f' : '_r';
  parts.forEach((m) => (boxes[m.userData.part] ||= new Box3()).expandByObject(m));
  const on = ALONE[part] || [boxes[part] ? part : part + ends];
  if (!boxes[on[0]]) return null;
  const g = stillGoal(boxes, on, part), scene = new Scene(), pivot = new Group(), HALF = Math.tan((8.5 * Math.PI) / 180);
  const camera = new PerspectiveCamera(17, 1, 0.01, 30), key = new DirectionalLight('#fff', 1.2);
  key.position.set(-1, 4, 3);
  scene.environment = sky[0];
  scene.add(pivot, key, new AmbientLight('#fff', 0.15));
  pivot.add(root);
  pivot.rotation.y = g.yaw;
  root.children.forEach((o) => { if (o.name === 'floor') o.visible = false; });
  parts.forEach((m) => { m.visible = on.includes(m.userData.part); });
  const d = g.h / (2 * HALF), at = g.at.clone().applyAxisAngle(camera.up, g.yaw);
  camera.position.set(at.x, at.y + g.tilt * d, at.z + d);
  camera.lookAt(at);
  r.toneMappingExposure = 1.35;
  r.setPixelRatio(1);
  r.setSize(size, size, false);
  r.render(scene, camera);
  parts.forEach((m) => { m.visible = true; });
  pivot.remove(root);
  return r.domElement.toDataURL();
}

/**
 * show({ el, kind, base, wear, pins, onPick, alive }) puts the bike in `el`.
 * wear: { partName: 'over' | 'near' }, pins: [{ id, part, state, label }]
 * Returns { set({ wear, pins }), focus(el, parts), home(), stop() }: focus moves the bike into another
 * element and flies to the first of the parts, home brings it back.
 */
export async function show({ el, kind, base = 'bikes/', wear = {}, pins = [], onPick, alive: wanted = () => true }) {
  const { root, parts } = await load(kind, base);
  if (!wanted()) return null; // the page is gone already, the model may be in use elsewhere
  const { r, sky } = renderer();
  const canvas = r.domElement;
  const scene = new Scene(), pivot = new Group(), camera = new PerspectiveCamera(17, 1, 0.1, 20);
  const key = new DirectionalLight('#fff', 1.2);
  key.position.set(-1, 4, 3);
  scene.add(key, new AmbientLight('#fff', 0.15), pivot);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root), mid = 0.09;
  root.position.x = -mid;
  pivot.add(root);
  pivot.updateMatrixWorld(true);
  const boxes = {}; // where every part is, with the bike seen from the side
  parts.forEach((m) => (boxes[m.userData.part] ||= new Box3()).expandByObject(m));

  const floor = root.children.find((c) => c.name === 'floor');
  const layer = document.createElement('div');
  layer.className = 'b3d__pins';
  el.append(canvas, layer);

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw = calm ? 0.32 : 1.15, to = 0.32, alive = true, queued = 0, dots = [], W = 0, H = 0;

  const tint = {};
  const alone = () => {
    const name = only[0].replace(/_[fr]$/, '');
    return stillGoal(boxes, ALONE[name]?.map((o) => o.replace(/_r$/, only[0].slice(-2))) || [only[0]], name);
  };
  const paintOf = { over: DUE, near: SOON, ok: OK };
  const mat = (state) => (tint[state] ||= new MeshStandardMaterial({
    color: new Color(paintOf[state]).multiplyScalar(0.85), emissive: paintOf[state],
    emissiveIntensity: state === 'ok' ? 0.06 : 0.28, roughness: 0.6, envMapIntensity: 0.5, toneMapped: false, vertexColors: true,
  }));
  // up close only the chosen part keeps its colour, and the caliper lets the pads inside show
  let only = [];
  let mood = 'ok'; // how worn that part is
  const glow = new PointLight('#fff', 0, 0.5, 1.6); // a worn part lights up what is around it
  pivot.add(glow);
  const glass = new MeshStandardMaterial({ color: '#2b2c2f', roughness: 0.4, transparent: true, opacity: 0.28, depthWrite: false });
  const paint = () => parts.forEach((m) => {
    const { part, plain } = m.userData, s = only.length ? only.includes(part) && mood : wear[part];
    m.material = s ? mat(s)
      : only.some((o) => o.replace('pads', 'caliper') === part && o !== part) ? glass : plain;
  });
  const anchor = (part) => {
    const b = boxes[part];
    if (!b) return null;
    const c = b.getCenter(new Vector3());
    if (part === 'chain') c.y = b.min.y + (b.max.y - b.min.y) * 0.08; // on the lower run, not in the empty middle
    if (/^(tyre|rim)/.test(part)) c.y = b.max.y - 0.012;
    return c;
  };
  const drawPins = () => {
    layer.textContent = '';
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

  // What to show: a point on the bike, the width and height around it, how far the camera looks down,
  // and how dark the room is. `area` is the element it has to fit in, the canvas may be larger.
  const whole = () => ({ at: new Vector3(0, (box.max.y - 0.02) / 2, 0), w: 1.9, h: 1.12, tilt: 0.02, dark: 0 });
  let goal = whole(), home = true, place = el, area = el, glowing = 0;
  // the same in pixels: ppu = pixels per metre, x and y = from the middle of the canvas, ref = lens
  const pose = (g, within) => {
    const c = canvas.getBoundingClientRect(), a = within.getBoundingClientRect();
    return {
      at: g.at.clone(), tilt: g.tilt, dark: g.dark, ref: a.height || 1,
      ppu: Math.min(a.width / g.w, a.height / g.h) || 1,
      x: a.left + a.width / 2 - c.left - c.width / 2, y: a.top + a.height / 2 - c.top - c.height / 2,
    };
  };
  let now = null, end = null, flight = null;
  const turn = (a) => { to = a + Math.round((to - a) / (2 * Math.PI)) * 2 * Math.PI; };
  const fly = (ms) => {
    end = pose(goal, area);
    flight = calm || !ms ? null : { from: { ...now, at: now.at.clone(), yaw }, ms, t0: 0 };
    ask();
  };
  const HALF = Math.tan((8.5 * Math.PI) / 180);
  const aim = () => {
    const d = now.ref / (2 * HALF * now.ppu);
    camera.fov = (2 * Math.atan((H / now.ref) * HALF) * 180) / Math.PI;
    camera.setViewOffset(W, H, -now.x, -now.y, W, H);
    v.copy(now.at).applyAxisAngle(camera.up, yaw);
    camera.position.set(v.x, v.y + now.tilt * d, v.z + d);
    camera.lookAt(v);
    const k = now.dark;
    r.toneMappingExposure = 0.9 + 0.1 * k;
    scene.environment = sky[Math.round(k * 4)];
    key.intensity = 1.2 - 0.5 * k;
    floor.material.opacity = 1 - k;
    floor.visible = k < 1;
    glow.intensity = glowing * k;
  };

  const v = new Vector3();
  const size = () => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.setSize(W, H, false);
    camera.aspect = W / H;
    end = pose(goal, area);
    now ||= end;
    ask();
  };
  let last = 0;
  const frame = (t) => {
    queued = 0;
    if (!alive) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    let k = 1;
    if (flight) {
      flight.t0 ||= t;
      k = Math.min(1, (t - flight.t0) / flight.ms);
      const f = flight.from, e = ease(k), mix = (a, b) => a + (b - a) * e;
      now = {
        at: f.at.clone().lerp(end.at, e), ppu: f.ppu * (end.ppu / f.ppu) ** e, ref: f.ref * (end.ref / f.ref) ** e,
        tilt: mix(f.tilt, end.tilt), dark: mix(f.dark, end.dark), x: mix(f.x, end.x), y: mix(f.y, end.y),
      };
      if (!flight.turned) yaw = mix(f.yaw, to);
      if (k === 1) flight = null;
    } else now = end;
    if (!flight || flight.turned) yaw += (to - yaw) * (calm ? 1 : 1 - Math.exp(-dt * 7));
    const moving = flight || Math.abs(to - yaw) > 0.0005;
    if (!moving) yaw = to;
    last = moving ? t : 0;
    pivot.rotation.y = yaw;
    pivot.updateMatrixWorld();
    aim();
    r.render(scene, camera);
    if (!home) return moving && ask();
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
  const chainGap = (x, y) => {
    if (Math.cos(yaw) < 0.2) return Infinity; // seen from the other side it is behind the bike
    const b = canvas.getBoundingClientRect();
    let best = Infinity;
    parts.filter((m) => m.userData.part === 'chain').forEach((m) => {
      const at = m.geometry.attributes.position;
      for (let i = 0; i < at.count; i += 12) {
        v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).project(camera);
        best = Math.min(best, Math.hypot(b.left + ((v.x + 1) / 2) * b.width - x, b.top + ((1 - v.y) / 2) * b.height - y));
      }
    });
    return best;
  };
  const down = (e) => {
    from = { x: e.clientX, y: e.clientY, yaw: to, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) > 6) from.moved = true;
    if (from.moved) { if (flight) flight.turned = true; to = from.yaw + dx * 0.011; ask(); }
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
    // the chain is two pixels thin and slips between those points: measure how far it is instead
    const gap = chainGap(e.clientX, e.clientY);
    if (gap < 12) near[gap < 7 ? 'unshift' : 'push']('chain');
    if (near.length) onPick({ near });
  };
  const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  Object.entries(on).forEach(([k, f]) => canvas.addEventListener(k, f));
  const watch = new ResizeObserver(size);
  watch.observe(el);
  paint();
  drawPins();
  size();

  // into another element, without a jump on the screen
  const moveTo = (next, within) => {
    const a = canvas.getBoundingClientRect();
    watch.disconnect();
    place = next;
    area = within;
    place.append(canvas, layer);
    const b = canvas.getBoundingClientRect();
    if (now && a.width) {
      now.x += a.left + a.width / 2 - b.left - b.width / 2;
      now.y += a.top + a.height / 2 - b.top - b.height / 2;
    }
    size();
    watch.observe(place);
    if (area !== place) watch.observe(area);
  };

  return {
    // opts.area: where in `next` the part has to be, opts.from: an element the bike starts from, opts.ms
    focus(next, on, state = 'ok', opts = {}) {
      const [part] = on, b = boxes[part];
      if (!b) return false;
      only = on;
      mood = state;
      paint();
      home = false;
      layer.hidden = true;
      turn(SIDE[part.replace(/_[fr]$/, '')] ?? 0.32);
      const s = b.getSize(new Vector3()), c = Math.abs(Math.cos(to)), n = Math.abs(Math.sin(to));
      goal = {
        at: b.getCenter(new Vector3()),
        w: Math.min(1.9, Math.max(0.34, (s.x * c + s.z * n) * 1.45)),
        h: Math.min(1.12, Math.max(0.3, s.y * 1.45)),
        tilt: 0.12,
        dark: 1,
      };
      const shot = SHOT[part];
      if (shot) {
        turn(shot.yaw);
        Object.assign(goal, { at: new Vector3(b.min.x + shot.x, b.min.y + shot.y, (b.min.z + b.max.z) / 2), w: shot.w, h: shot.h, tilt: shot.tilt });
      }
      glow.color.set(paintOf[state]);
      glow.position.copy(goal.at);
      glowing = state === 'ok' ? 0 : 0.3;
      if (next !== place || opts.area !== area) moveTo(next, opts.area || next);
      if (opts.still) {
        const g = alone();
        now = pose(g, opts.still);
        yaw = g.yaw;
        turn(to);
      } else if (opts.from) now = pose(whole(), opts.from);
      fly(opts.ms ?? 700);
      return true;
    },
    // back to how the whole bike looks inside `within`, or to the picture of the part, still in the same canvas
    land(within, ms, picture) {
      goal = picture ? alone() : whole();
      area = within;
      turn(goal.yaw ?? 0.32);
      fly(ms);
    },
    home() {
      if (home || !alive) return;
      home = true;
      only = [];
      paint();
      layer.hidden = false;
      const landed = goal.dark === 0 && !flight;
      goal = whole();
      turn(0.32);
      moveTo(el, el);
      fly(landed ? 0 : 500);
    },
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
      [glass, ...Object.values(tint)].forEach((m) => m.dispose());
      parts.forEach((m) => { m.material = m.userData.plain; });
      floor.visible = true;
      floor.material.opacity = 1;
      pivot.remove(root);
      canvas.remove();
      layer.remove();
    },
  };
}

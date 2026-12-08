// 3D view of the memory box for the configurator, built in the browser with
// three.js (assets/vendor/three, loaded through the import map on the page).
//
// The shapes follow the generator in product-tools/memory-box (same thickness,
// foot, legs, finger joints, lid parts), so the lid mechanism and the feet look
// like the real thing. It is a picture, not the cut file: the generator stays
// the source of truth.
//
// Axes: x = width (right), y = up, z = towards the viewer (front).
// Flat parts are drawn as 2D shapes in "top view" coordinates (x right,
// y towards the back) and lifted into place.

import * as THREE from "three";
import { OrbitControls } from "./../vendor/three/OrbitControls.js";

// Same numbers as product-tools/memory-box/generator/config.py
const T = 3, FOOT = 8, LEG_W = 26, ARCH_H = 4.5, FINGER_W = 10;
const THUMB = [34, 9], DIVIDER_DIP = 12;
const LID_OVERHANG = 4, LID_RADIUS = 6, LID_CLEAR = 0.5, LIP_W = 9;
const RAIL_IN = 4.5, SLIDE_PLAY = 0.4, SLIDE_PULL = 7;
const HINGE_INSET = 18, HINGE_KNUCKLE_H = 24, HINGE_PIN_D = 3, HINGE_RING = 3;
// The book box (bookbox.py): covers stick out BOOK_SQUARE past the pages, the cover bends around the spine with
// inside radius BOOK_BEND_R, BOOK_SPINE_GAP between the wall behind the spine and the bend.
const BOOK_SQUARE = 3, BOOK_BEND_R = 12, BOOK_SPINE_GAP = 2, BOOK_CORNER = 2;
const BOOK_RIB_PITCH = 110;   // SPINE_RIB_PITCH: ribs behind the pages hold the spine
// What keeps the book shut (bookbox.py lock_parts): ELASTIC_D, ELASTIC_FROM_EDGE, RIBBON_W, STRAP_W, the button
const ELASTIC_D = 2.5, ELASTIC_FROM_EDGE = 20, RIBBON_W = 12, STRAP_W = 16, CLASP_AT = 13, CLASP_D = [10, 18];
const LOCK_NOTCH = BOOK_SQUARE + T + 4;   // the notches run from the cover's edge to 4 mm inside the wall
// The snap catch: variant B of the test strip (snapcatch.py Snap defaults), body 8 mm under its pad; FIT = config.FIT
const SNAP = { wRoot: 2.5, wTip: 1.7, catch: 1.0, hold: 55, length: 30, entry: 30, clear: 0.4, play: 0.2, stopPlay: 0.35, bodyH: 8 };
const FIT = 0.1;

/** The snap catch's sizes (snapcatch.py _barb, body_depth, window). */
function snapSizes(s = SNAP) {
  const run = s.catch + s.clear, tan = (a) => Math.tan((a * Math.PI) / 180);
  const rIn = run / tan(s.entry), rOut = run / tan(s.hold);
  const vT = -s.bodyH - s.length;                                    // tip of the arm
  const B = s.clear + s.wRoot + s.catch + s.stopPlay + 3.5;          // depth of the hook's body
  const vb = vT - 0.8, vt = vT + rIn + 0.5 + s.catch / tan(s.hold) + s.play;   // the keeper's window
  return { rIn, rOut, vT, B, vb, vt, tab: [s.clear + 1, B - 1] };
}

/** Outline of the SNAP_HOOK in (u, v) (snapcatch.hook with no flange or lug, plus the tab that goes in the pad):
 *  u = from the face of the keeper into the box, v = up, v = 0 under the pad. */
function snapHookShape(s = SNAP) {
  const { rIn, rOut, vT, B, tab } = snapSizes(s);
  const c = s.clear, vR = -s.bodyH, gap = s.catch + s.stopPlay, rf = 1.5;
  const cx = c + s.wRoot + rf;                                        // the rounded relief at the root of the arm
  // the stop's inner edge, from the bottom up, until it runs into the relief
  const p2 = [c + s.wTip + gap, vT], p1 = [c + s.wRoot + gap, vR];
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2, u = p2[0] + (p1[0] - p2[0]) * t, v = p2[1] + (p1[1] - p2[1]) * t;
    if (Math.hypot(u - cx, v - vR) < rf) hi = t; else lo = t;
  }
  const meet = [p2[0] + (p1[0] - p2[0]) * lo, p2[1] + (p1[1] - p2[1]) * lo];
  const a0 = Math.atan2(meet[1] - vR, meet[0] - cx), arc = [];
  for (let i = 1; i <= 16; i++) { const a = a0 + ((Math.PI - a0) * i) / 16; arc.push([cx + rf * Math.cos(a), vR + rf * Math.sin(a)]); }
  return polyShape([
    [c, 0], [tab[0], 0], [tab[0], T - 0.3], [tab[1], T - 0.3], [tab[1], 0], [B, 0], [B, vT], p2, meet, ...arc,
    [c + s.wTip, vT], [c, vT], [-s.catch, vT + rIn], [-s.catch, vT + rIn + 0.5], [c, vT + rIn + 0.5 + rOut],
  ]);
}

/** A rectangle with a rectangular hole, as a shape. */
function frameShape([x0, y0, x1, y1], [a0, b0, a1, b1]) {
  const s = polyShape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  s.holes.push(new THREE.Path([[a0, b0], [a0, b1], [a1, b1], [a1, b0]].map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
}

const BG = 0xf5f2ef;

// The box is always built in one base layout: the sliding lid opens to the front (+z), the hinge sits at the
// back (-z). Any other side is that same box turned about the vertical axis by quarter turns (counter-clockwise
// seen from above), with the inside width and depth swapped for left / right. Same scheme as the generator
// (memorybox.py: SLIDE_TURNS, HINGE_TURNS, base_dividers).
const SLIDE_TURNS = { front: 0, right: 1, back: 2, left: 3 };
const HINGE_TURNS = { back: 0, left: 1, front: 2, right: 3 };

function quarterTurns(o) {
  if (o.style === "book") return HINGE_TURNS[o.lidSide || "left"] || 0;   // base layout: spine at the back
  if (o.lid === "slide") return SLIDE_TURNS[o.lidSide] || 0;
  if (o.lid === "hinge") return HINGE_TURNS[o.lidSide] || 0;
  return 0;
}

/** Dividers as the customer gave them (fractions of the width from the left / of the depth from the front) in the base layout. */
function baseDividers(turns, xs, ys) {
  const flip = (a) => a.map((f) => 1 - f);
  if (turns === 1) return [ys, flip(xs)];
  if (turns === 2) return [flip(xs), flip(ys)];
  if (turns === 3) return [flip(ys), xs];
  return [xs, ys];
}

/** The lid drawing (seen from above, as the customer sees it) turned into the base layout of the lid. */
function turnCanvas(src, turns) {
  if (!turns) return src;
  const odd = turns % 2 === 1;
  const c = document.createElement("canvas");
  c.width = odd ? src.height : src.width;
  c.height = odd ? src.width : src.height;
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  g.rotate((turns * Math.PI) / 2);               // clockwise on screen: the opposite of the box's turn
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

// ------------------------------------------------------------------ textures

function woodCanvas(seed, base, w = 512, h = 512) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const wave = Math.sin(y * 0.09 + seed) * 0.5 + Math.sin(y * 0.31 + seed * 2) * 0.3;
    const a = 0.025 + 0.04 * Math.pow(0.5 + 0.5 * Math.sin(y * 0.7 + wave * 3), 4);
    g.fillStyle = `rgba(150,100,55,${a.toFixed(3)})`;
    g.fillRect(0, y, w, 1);
  }
  return c;
}

function woodTexture(seed, base) {
  const t = new THREE.CanvasTexture(woodCanvas(seed, base));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 220, 1 / 220);          // UVs of the shapes are in mm
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Engraved page lines on the three page sides of the book (bookbox.py, page_lines): ~1.4 mm apart, a little irregular.
function pageLinesTexture() {
  const MM = 8, TILE = 64;                       // px per mm, tile size in mm
  const c = woodCanvas(5, "#e9d2ad", 16, TILE * MM);
  const g = c.getContext("2d");
  g.fillStyle = "rgba(110,72,40,.55)";
  for (let v = 0.6, i = 0; v < TILE; i++) {
    g.fillRect(0, Math.round(v * MM), 16, 2);
    v += 1.4 * (1 + 0.22 * Math.sin(i * 2.39) + 0.12 * Math.sin(i * 0.71));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / TILE, 1 / TILE);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The spine of the book: two pairs of bands near head and tail, the title in between (bookbox.py, spine_art).
// L = length along the spine, H = height of its flat part (mm). Transparent where nothing is engraved.
function spineCanvas(L, H, title) {
  const s = 6;                                   // px per mm
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(L * s)); c.height = Math.max(1, Math.round(H * s));
  const g = c.getContext("2d");
  if (H < 8) return c;
  g.fillStyle = "rgba(70,42,20,.85)";
  for (const u of [0.1 * L, 0.9 * L]) {
    for (const d of [-1.1, 1.1]) g.fillRect((u + d - 0.35) * s, 1.2 * s, 0.7 * s, (H - 2.4) * s);
  }
  if (title) {
    let size = Math.min(0.5 * H, 14) * s;
    g.font = `600 ${size}px Georgia, "Times New Roman", serif`;
    const w = g.measureText(title).width;
    if (w > 0.62 * L * s) { size *= (0.62 * L * s) / w; g.font = `600 ${size}px Georgia, "Times New Roman", serif`; }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(title, c.width / 2, c.height / 2);
  }
  return c;
}

function photoTexture() {
  const c = document.createElement("canvas");
  c.width = 320; c.height = 220;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 220);
  sky.addColorStop(0, "#c9d6dc"); sky.addColorStop(0.6, "#e8e2d6"); sky.addColorStop(1, "#b9b09c");
  g.fillStyle = sky; g.fillRect(0, 0, 320, 220);
  g.fillStyle = "rgba(90,80,64,.55)";
  g.font = "500 22px Manrope, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("jouw foto", 160, 118);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// -------------------------------------------------------------------- shapes

function roundedRect(x0, y0, x1, y1, r) {
  const s = new THREE.Shape();
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function rectPath(x0, y0, x1, y1, r = 0) {
  const p = r ? roundedRect(x0, y0, x1, y1, r) : new THREE.Path([
    new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1),
  ]);
  return new THREE.Path(p.getPoints(6));
}

function polyShape(pts) {
  return new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** A polyline with its inner corners rounded (radius r), as points. */
function filletPts(pts, r, n = 6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py) || 1, l2 = Math.hypot(nx - x, ny - y) || 1;
    const k = Math.min(r, l1 / 2, l2 / 2);
    const a = [x - ((x - px) / l1) * k, y - ((y - py) / l1) * k], b = [x + ((nx - x) / l2) * k, y + ((ny - y) / l2) * k];
    for (let j = 0; j <= n; j++) {
      const t = j / n, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * x + t * t * b[0], u * u * a[1] + 2 * u * t * y + t * t * b[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A strip th thick centred on a path (a ribbon or strap seen from its side), as a shape. */
function stripShape(pts, th) {
  const left = [], right = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * th / 2, ny = (dx / l) * th / 2;
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  });
  return polyShape(left.concat(right.reverse()));
}

/**
 * The book's back cover (top view) with the notches the closures run through (bookbox.py lock_parts):
 * front: [[x0, x1, depth]] in the front edge (y0); sides: [[y0, y1, depth]] in both side edges.
 */
function notchedCover(x0, y0, x1, y1, r, front = [], sides = []) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  for (const [a, b, d] of [...front].sort((p, q) => p[0] - q[0])) {
    s.lineTo(a, y0); s.lineTo(a, y0 + d); s.lineTo(b, y0 + d); s.lineTo(b, y0);
  }
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  for (const [a, b, d] of [...sides].sort((p, q) => p[0] - q[0])) {
    s.lineTo(x1, a); s.lineTo(x1 - d, a); s.lineTo(x1 - d, b); s.lineTo(x1, b);
  }
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  for (const [a, b, d] of [...sides].sort((p, q) => q[0] - p[0])) {
    s.lineTo(x0, b); s.lineTo(x0 + d, b); s.lineTo(x0 + d, a); s.lineTo(x0, a);
  }
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

// Finger rows on the corners: the same rows for every wall so they interlock.
function fingerRows(height) {
  let n = Math.max(3, Math.round(height / FINGER_W));
  if (n % 2 === 0) n += 1;
  const rows = [];
  for (let k = 0; k < n; k++) rows.push([(k * height) / n, ((k + 1) * height) / n]);
  return rows;
}

/**
 * A wall as a 2D outline, x along the wall (0..L), y up (0..H).
 * full(end, y0, y1): does the wall reach the very end (x = 0 or L) on this row?
 * arch: cut the bracket-foot arch between the legs. notch: [width, depth] scoop in the top.
 */
function wallShape(L, H, rows, full, { arch = false, notch = null } = {}) {
  const pts = [];
  const endX = (end, isFull) => (end === 0 ? (isFull ? 0 : T) : isFull ? L : L - T);
  // bottom, left to right (with the arch)
  pts.push([endX(0, full(0, rows[0][0], rows[0][1])), 0]);
  if (arch && L - 2 * LEG_W > 30) {
    const n = 32;
    pts.push([LEG_W, 0]);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pts.push([LEG_W + t * (L - 2 * LEG_W), ARCH_H * Math.pow(Math.sin(Math.PI * t), 0.35)]);
    }
    pts.push([L - LEG_W, 0]);
  }
  // right end, bottom to top
  for (const [y0, y1] of rows) {
    if (y0 >= H) break;
    const x = endX(1, full(1, y0, y1));
    pts.push([x, y0], [x, Math.min(y1, H)]);
  }
  // top, right to left (with the thumb scoop)
  if (notch) {
    const [nw, nd] = notch, cx = L / 2, n = 16;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      pts.push([cx + (nw / 2) * Math.cos(a), H - nd * Math.sin(a)]);
    }
  }
  // left end, top to bottom
  for (let i = rows.length - 1; i >= 0; i--) {
    const [y0, y1] = rows[i];
    if (y0 >= H) continue;
    const x = endX(0, full(0, y0, y1));
    pts.push([x, Math.min(y1, H)], [x, y0]);
  }
  return polyShape(pts);
}

// ---------------------------------------------------------------------- view

export function createViewer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const camera = new THREE.PerspectiveCamera(30, 4 / 3, 5, 10000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minPolarAngle = 0.05;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const mats = {
    wall: new THREE.MeshStandardMaterial({ map: woodTexture(3, "#e3c79c"), roughness: 0.75 }),
    pages: new THREE.MeshStandardMaterial({ map: pageLinesTexture(), roughness: 0.8 }),
    plate: new THREE.MeshStandardMaterial({ map: woodTexture(7, "#ecd4ad"), roughness: 0.7 }),
    edge: new THREE.MeshStandardMaterial({ color: 0x7a4f2c, roughness: 0.9 }),    // laser-burnt edges
    photo: new THREE.MeshStandardMaterial({ map: photoTexture(), roughness: 0.5 }),
    rod: new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.6, roughness: 0.35 }),
    engraving: new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: false }),
    ribbon: new THREE.MeshStandardMaterial({ color: 0x4f5f4c, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide }),
    leather: new THREE.MeshStandardMaterial({ color: 0x8a4f2b, roughness: 0.62 }),
    elastic: new THREE.MeshStandardMaterial({ color: 0x2b2724, roughness: 0.85 }),
  };

  let box = null;          // THREE.Group of the current box
  let lid = null;          // { group, open(t) }
  let openTarget = 0, openNow = 0;
  let camAnim = null;
  let running = false;
  let lidTexture = null;
  let fitted = false;

  function part(shape, depth, mat, place) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
    const m = new THREE.Mesh(g, [mat, mats.edge]);
    m.castShadow = m.receiveShadow = true;
    place(m);
    return m;
  }

  // A flat part lying down: shape in top-view coords, bottom at height y.
  const flat = (shape, y, mat = mats.plate, depth = T) =>
    part(shape, depth, mat, (m) => { m.rotation.x = -Math.PI / 2; m.position.y = y; });

  // The engraving: a thin layer on top of the lid with the drawing from the 2D preview.
  function addEngraving(lg, texRect) {
    const top = lg.userData.top;
    const eng = new THREE.Mesh(new THREE.ShapeGeometry(top.shape, 8), mats.engraving);
    eng.rotation.x = -Math.PI / 2;
    eng.position.y = top.y + 0.05;
    eng.receiveShadow = true;
    lg.add(eng);
    lg.userData.texRect = texRect;
  }

  // A soft part (ribbon, leather, elastic): one material all round.
  function soft(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // A ribbon or strap seen from the side: a path in the side plane (u = top-view y, towards the back; v = up),
  // th thick, w wide across the book, centred on x.
  function band(pts, th, w, x, mat, r = 2) {
    const geo = new THREE.ExtrudeGeometry(stripShape(filletPts(pts, r), th), { depth: w, bevelEnabled: false });
    const m = soft(geo, mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(x - w / 2, 0, 0);
    return m;
  }

  // A bow in the front plane, the knot at the origin: two loops and two tails.
  function bow(w, mat) {
    const b = new THREE.Group();
    const L = 2 * w, sy = 1.5, n = 24;
    for (const side of [1, -1]) {
      const pts = [];
      for (let i = 1; i < n; i++) {
        const t = -Math.PI / 2 + (i / n) * Math.PI, d = 1 + Math.sin(t) ** 2;
        pts.push([(L * Math.cos(t)) / d, (sy * L * Math.sin(t) * Math.cos(t)) / d]);
      }
      const cx = L * 0.55, hole = pts.map(([x, y]) => [cx + (x - cx) * 0.8, y * 0.72]);
      const shape = polyShape(pts);
      shape.holes.push(new THREE.Path(hole.reverse().map(([x, y]) => new THREE.Vector2(x, y))));
      const loop = soft(new THREE.ExtrudeGeometry(shape, { depth: w * 0.7, bevelEnabled: false }), mat);
      loop.scale.x = side;
      loop.rotation.z = side * 0.2;
      loop.position.z = -w * 0.35;
      b.add(loop);
      const tl = Math.min(26, w * 2.2);
      const tail = soft(new THREE.ExtrudeGeometry(polyShape([[-w / 2, 0], [w / 2, 0], [w / 2, -tl], [0, -tl + w * 0.45], [-w / 2, -tl]]),
        { depth: 0.6, bevelEnabled: false }), mat);
      tail.rotation.z = side * 0.4;
      tail.position.set(side * 2, 0, w * 0.2);
      b.add(tail);
    }
    const knot = soft(new THREE.CapsuleGeometry(w * 0.32, w * 0.45, 4, 12), mat);
    knot.scale.z = 0.7;
    b.add(knot);
    return b;
  }

  // What keeps the book shut (bookbox.py lock_parts), on the box g and the cover lg in the base layout.
  // Returns the parts that only show when the book is shut (they hold the cover down, so they come off to open it).
  function addBookLock(lock, g, lg, d) {
    const { Wo, Do, H, Lx, front: E } = d;
    const F = -Do / 2, top = 2 * T + H;      // front face of the pages (top-view y), top of the front cover
    const shut = [];
    if (lock === "snap") {
      // Placed like bookbox.py: generator coordinates (x across 0..Wo, y back from the front of the pages, z up)
      // and its part frames (o, ex, ey, ez), turned into this view's axes.
      const P = ([x, y, z]) => new THREE.Vector3(x - Wo / 2, z, Do / 2 - y);
      const V = ([x, y, z]) => new THREE.Vector3(x, z, -y);
      const place = (shape, f) => {
        const m = part(shape, T, mats.plate, () => {});
        m.applyMatrix4(new THREE.Matrix4().makeBasis(V(f.ex), V(f.ey), V(f.ez)).setPosition(P(f.o)));
        return m;
      };
      const { B, vb, vt, rOut, tab } = snapSizes();
      const z0 = H, py = Do + BOOK_SPINE_GAP, pz = 2 * T + H;               // under the pad; the cover's pivot
      const drop = pz - (z0 - SNAP.bodyH - SNAP.length);
      let yh = T + 2;                                                        // front face of the hook
      for (let i = 0; i < 4; i++) { const dy = py - yh; yh = T + Math.hypot(dy, drop) - dy + 1.5; }
      const tilt = (pz - (z0 + vb)) / (py - yh);
      const wy0 = yh - tilt * (rOut + 0.5 + SNAP.play + 1) - 0.3, wy1 = yh + T + 0.3;
      const keeper = frameShape([Math.max(T + 0.5, wy0 - 5), z0 + vb - 4, wy1 + 5, z0 + vt + 4], [wy0, z0 + vb, wy1, z0 + vt]);
      const pad = frameShape([T + 0.5, yh - 3, 2 * T + B + 2.5, yh + T + 3],
        [2 * T + tab[0] - FIT / 2, yh - FIT / 2, 2 * T + tab[1] + FIT / 2, yh + T + FIT / 2]);
      const hook = snapHookShape();
      const YZ = { ex: [0, 1, 0], ey: [0, 0, 1], ez: [1, 0, 0] };
      for (const o of [[T, 0, 0], [Wo - 2 * T, 0, 0]]) g.add(place(keeper, { o, ...YZ }));
      lg.add(place(hook, { o: [2 * T, yh + T, z0], ex: [1, 0, 0], ey: [0, 0, 1], ez: [0, -1, 0] }),
        place(hook, { o: [Wo - 2 * T, yh, z0], ex: [-1, 0, 0], ey: [0, 0, 1], ez: [0, 1, 0] }),
        place(pad, { o: [0, 0, z0], ex: [1, 0, 0], ey: [0, 1, 0], ez: [0, 0, 1] }),
        place(pad, { o: [Wo, 0, z0 + T], ex: [-1, 0, 0], ey: [0, 1, 0], ez: [0, 0, -1] }));
    } else if (lock === "elastic") {
      // a round cord from inside, through the notches under the side walls, up the head and tail, over the cover
      const r = ELASTIC_D / 2, z = -(E + ELASTIC_FROM_EDGE);
      const half = [[Wo / 2 - T - 4, T + 1.2], [Wo / 2 - T - 1, r + 0.1], [Wo / 2 + r, r + 0.1], [Wo / 2 + r, T + H - 1.5],
        [Lx / 2 + r, T + H + 0.5], [Lx / 2 + r, top], [Lx / 2 - 5, top + r]];
      const pts = filletPts(half.map(([x, y]) => [-x, y]).concat([...half].reverse()), 2.5);
      const path = new THREE.CurvePath();
      for (let i = 1; i < pts.length; i++) {
        path.add(new THREE.LineCurve3(new THREE.Vector3(pts[i - 1][0], pts[i - 1][1], z), new THREE.Vector3(pts[i][0], pts[i][1], z)));
      }
      const cord = soft(new THREE.TubeGeometry(path, pts.length * 3, r, 8, false), mats.elastic);
      g.add(cord);
      shut.push(cord);
      for (const s of [-1, 1]) {      // the knots inside
        const k = soft(new THREE.SphereGeometry(r * 1.8, 12, 8), mats.elastic);
        k.position.set(s * (Wo / 2 - T - 4.5), T + 1.5, z);
        g.add(k);
      }
    } else if (lock === "ribbon" || lock === "strap") {
      const ribbon = lock === "ribbon";
      const w = ribbon ? RIBBON_W : STRAP_W, th = ribbon ? 0.5 : 2, mat = ribbon ? mats.ribbon : mats.leather;
      const c = th / 2;
      // the end clamped inside on the floor under the anchor, out through the notch, up the front
      const vb = T + H - Math.min(14, H * 0.3);            // the bow, under the cover's front edge
      const upTo = ribbon ? [[F - c, vb - 8], [E - 1.5, vb]] : [[F - c, T + H - 2]];
      g.add(band([[F + T + 16, T + c], [F + T + 2, T + c], [F + T + 0.5, c + 0.2], [F - c, c + 0.2], ...upTo], th, w, 0, mat));
      g.add(flat(rectShapeTop(-w / 2 - 5, F + T + 0.3, w / 2 + 5, F + T + 16), T + th));
      if (ribbon) {
        // the short ribbon: clamped under the cover, up through its slot, over the front edge, down to the bow
        lg.add(band([[F + T + 16, T + H - c], [F + T + 2.25, T + H - c], [F + T + 2.25, top + c], [E - c, top + c], [E - c, T + H - 3]],
          th, w, 0, mat, 1.5));
        lg.add(flat(rectShapeTop(-w / 2 - 5, F + T + 0.8, w / 2 + 5, F + T + 16), H - th));
        const hang = band([[E - c, T + H - 3.5], [E - c, T + H - 5], [E - 1.5, vb]], th, w, 0, mat);
        const b = bow(w, mat);
        b.position.set(0, vb, -(E - 4));
        g.add(hang, b);
        shut.push(hang, b);
      } else {
        // the strap: round the cover's front edge and back over the top, its slit over the button
        const over = band([[F - c, T + H - 2.5], [F - c, T + H - 1], [E - c, T + H + 0.2], [E - c, top + c], [E + 3, top + c],
          [E + CLASP_AT + 22, top + c]], th, w, 0, mat, 2.5);
        g.add(over);
        shut.push(over);
        const z = -(E + CLASP_AT);
        CLASP_D.forEach((dia, i) => {
          const btn = new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, T, 40), [mats.edge, mats.plate, mats.plate]);
          btn.castShadow = btn.receiveShadow = true;
          btn.position.set(0, top + (i + 0.5) * T, z);
          lg.add(btn);
        });
      }
    }
    return shut;
  }

  // The book box, in its base layout: the spine at the back (-z), the pages standing on the back cover.
  // Same shapes as bookbox.py; the bends are drawn as solid curves and the front cover turns about the top of the spine.
  function buildBook(o) {
    const g = new THREE.Group();
    const turns = quarterTurns(o);
    const swap = turns % 2 === 1;
    const W = swap ? o.inner.d : o.inner.w, D = swap ? o.inner.w : o.inner.d, H = o.inner.h;
    const [divX, divY] = baseDividers(turns, o.dividers, o.dividersY);
    const Wo = W + 2 * T, Do = D + 2 * T;
    const SQ = BOOK_SQUARE, R = BOOK_BEND_R;
    const Lx = Wo + 2 * SQ;                        // length of the book, along the spine
    const c = Do / 2 + BOOK_SPINE_GAP;             // where the bends start (top-view y, towards the back)
    const front = -Do / 2 - SQ;                    // front edge of the covers

    // the pages: walls standing on the back cover; page lines on the three outer sides, not behind the spine
    const rows = fingerRows(H);
    const fb = (end, y0) => rows.findIndex((r) => r[0] === y0) % 2 === 0;
    const sd = (end, y0) => rows.findIndex((r) => r[0] === y0) % 2 === 1;
    g.add(part(wallShape(Wo, H, rows, fb, { notch: THUMB }), T, mats.pages, (m) => m.position.set(-Wo / 2, T, Do / 2 - T)));
    g.add(part(wallShape(Wo, H, rows, fb), T, mats.wall, (m) => m.position.set(-Wo / 2, T, -Do / 2)));
    const sideShape = wallShape(Do, H, rows, sd);
    for (const x of [-Wo / 2, Wo / 2 - T]) {
      g.add(part(sideShape, T, mats.pages, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, T, Do / 2); }));
    }
    // what holds the spine upright (bookbox.py): the side walls reach back to it (the "ears"), with ribs in between
    // about every BOOK_RIB_PITCH; their outline is the free space inside the spine: both back corners rounded like
    // the two bends (0.5 mm from the upper bend, which must stay free to flex)
    const ub = Do + BOOK_SPINE_GAP, hs = H - R;
    const earPts = [[Do, 0], [ub, 0]];
    for (let i = 1; i <= 12; i++) { const a = -Math.PI / 2 + (i / 12) * (Math.PI / 2); earPts.push([ub + (R - 0.2) * Math.cos(a), R + (R - 0.2) * Math.sin(a)]); }
    earPts.push([ub + R - 0.2, hs]);
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * (Math.PI / 2); earPts.push([ub + (R - 0.5) * Math.cos(a), hs + (R - 0.5) * Math.sin(a)]); }
    earPts.push([ub, H], [Do, H]);
    const ear = polyShape(earPts);
    const span = Wo - 2 * T, nRib = Math.max(0, Math.ceil(span / BOOK_RIB_PITCH) - 1);
    const earX = [-Wo / 2, Wo / 2 - T];
    for (let k = 0; k < nRib; k++) earX.push(-Wo / 2 + T + (span * (k + 1)) / (nRib + 1) - T / 2);
    earX.forEach((x, i) => {
      g.add(part(ear, T, i < 2 ? mats.pages : mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, T, Do / 2); }));
    });

    // dividers, standing on the back cover, almost as high as the pages
    const crossing = divX.length > 0 && divY.length > 0;
    const hdiv = H - 1.5, dip = crossing ? 0 : DIVIDER_DIP;
    const divShape = (L) => {
      const pts = [[0, 0], [L, 0], [L, hdiv]];
      if (dip) for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; pts.push([L / 2 + dip * Math.cos(a), hdiv - dip * Math.sin(a)]); }
      pts.push([0, hdiv]);
      return polyShape(pts);
    };
    for (const f of divX) {
      g.add(part(divShape(D), T, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(-W / 2 + f * W - T / 2, T, D / 2); }));
    }
    for (const f of divY) {
      g.add(part(divShape(W), T, mats.plate, (m) => m.position.set(-W / 2, T, D / 2 - f * D - T / 2)));
    }

    // the cover: back cover on the table, then the lower bend, the spine and the upper bend (one piece, drawn in
    // the side plane: u = towards the back, v = up), then the front cover resting on the pages
    const lock = o.lock || "snap";
    const notchW = lock === "ribbon" ? RIBBON_W + 1 : lock === "strap" ? STRAP_W + 1 : 0;
    const eY = front + ELASTIC_FROM_EDGE, eW = (ELASTIC_D + 0.6) / 2;
    g.add(flat(notchedCover(-Lx / 2, front, Lx / 2, c, BOOK_CORNER,
      notchW ? [[-notchW / 2, notchW / 2, LOCK_NOTCH]] : [],
      lock === "elastic" ? [[eY - eW, eY + eW, LOCK_NOTCH]] : []), 0));
    const sp = new THREE.Shape();
    sp.moveTo(c, 0);
    sp.absarc(c, T + R, R + T, -Math.PI / 2, 0, false);
    sp.lineTo(c + R + T, T + H - R);
    sp.absarc(c, T + H - R, R + T, 0, Math.PI / 2, false);
    sp.lineTo(c, T + H);
    sp.absarc(c, T + H - R, R, Math.PI / 2, 0, true);
    sp.lineTo(c + R, T + R);
    sp.absarc(c, T + R, R, 0, -Math.PI / 2, true);
    sp.lineTo(c, 0);
    // extruded along the spine: the curved outside is the wood face, only the two cut ends are burnt
    const spine = part(sp, Lx, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(-Lx / 2, 0, 0); });
    spine.material = [mats.edge, mats.plate];
    g.add(spine);
    // the title on the spine, read from behind the spine (left to right, upright)
    const Ls = H - 2 * R;
    if (Ls >= 8) {
      const tex = new THREE.CanvasTexture(spineCanvas(Lx, Ls, o.name));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const title = new THREE.Mesh(new THREE.PlaneGeometry(Lx, Ls),
        new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, depthWrite: false }));
      title.rotation.y = Math.PI;
      title.position.set(0, T + H / 2, -(c + R + T) - 0.1);
      g.add(title);
    }

    const lg = new THREE.Group();
    const coverShape = roundedRect(-Lx / 2, front, Lx / 2, c, BOOK_CORNER);
    lg.add(flat(coverShape, T + H));
    lg.userData.top = { shape: coverShape, y: 2 * T + H };
    addEngraving(lg, [-Lx / 2, front, Lx / 2, c]);
    const pivot = new THREE.Group();
    pivot.position.set(0, 2 * T + H, -c);
    lg.position.set(0, -(2 * T + H), c);
    pivot.add(lg);
    g.add(pivot);
    const shut = addBookLock(lock, g, lg, { Wo, Do, H, Lx, front });
    const open = (t) => {
      const e = t * t * (3 - 2 * t);
      pivot.rotation.x = -THREE.MathUtils.degToRad(100) * e;
      for (const m of shut) m.visible = e < 0.01;
    };

    // centre the book (with its spine) on the turning axis, then turn it to the side of the spine
    const outer = new THREE.Group();
    g.position.z = (c + R + T + front) / 2;
    outer.add(g);
    outer.rotation.y = (turns * Math.PI) / 2;
    const Lb = c - front;
    return {
      group: outer, lidGroup: lg, open, turns,
      size: { Wo: Lx, Do: Lb + R + T, Hw: H + 2 * T, reach: H + 2 * T + Lb * 0.85 },
      key: [W, D, H, "book", o.lidSide].join("x"),
    };
  }

  function build(o) {
    if (o.style === "book") return buildBook(o);
    const g = new THREE.Group();
    const turns = quarterTurns(o);
    const swap = turns % 2 === 1;
    const W = swap ? o.inner.d : o.inner.w, D = swap ? o.inner.w : o.inner.d, H = o.inner.h;
    const [divX, divY] = baseDividers(turns, o.dividers, o.dividersY);
    const Wo = W + 2 * T, Do = D + 2 * T;
    const Hw = FOOT + T + H;                       // wall height
    const slide = o.lid === "slide";
    const frontH = slide ? Hw - T - SLIDE_PLAY : Hw;
    // Rows up to the (lower) front wall; above it the sides and back join on one more row.
    const rows = fingerRows(frontH);
    if (frontH < Hw) rows.push([frontH, Hw]);
    const arch = o.feet === "arch";
    const notch = slide ? null : THUMB;

    // Front and back reach the corners on even rows, the sides on odd rows.
    const fb = (end, y0) => rows.findIndex((r) => r[0] === y0) % 2 === 0;
    const side = (end, y0) => {
      const k = rows.findIndex((r) => r[0] === y0);
      if (end === 0 && y0 >= frontH - 0.01) return true;   // above a low front wall
      return k % 2 === 1;
    };
    const front = wallShape(Wo, frontH, rows, fb, { arch, notch });
    const back = wallShape(Wo, Hw, rows, fb, { arch });
    g.add(part(front, T, mats.wall, (m) => m.position.set(-Wo / 2, 0, Do / 2 - T)));
    g.add(part(back, T, mats.wall, (m) => m.position.set(-Wo / 2, 0, -Do / 2)));
    // side wall: x = 0 is the front end
    const sideShape = wallShape(Do, Hw, rows, side, { arch });
    for (const x of [-Wo / 2, Wo / 2 - T]) {
      g.add(part(sideShape, T, mats.wall, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, 0, Do / 2); }));
    }

    // floor
    g.add(flat(rectShapeTop(-W / 2, -D / 2, W / 2, D / 2), FOOT));

    // dividers
    const liner = slide ? T : 0;
    const Wu = W - 2 * liner;
    const crossing = divX.length > 0 && divY.length > 0;
    const hdiv = Math.max(20, H - 12);
    const dip = crossing ? 0 : DIVIDER_DIP;
    const divShape = (L) => {
      const pts = [[0, 0], [L, 0], [L, hdiv]];
      if (dip) for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; pts.push([L / 2 + dip * Math.cos(a), hdiv - dip * Math.sin(a)]); }
      pts.push([0, hdiv]);
      return polyShape(pts);
    };
    for (const f of divX) {
      const x = -Wu / 2 + f * Wu - T / 2;
      g.add(part(divShape(D), T, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, FOOT + T, D / 2); }));
    }
    for (const f of divY) {
      const z = D / 2 - f * D - T / 2;
      g.add(part(divShape(Wu), T, mats.plate, (m) => m.position.set(-Wu / 2, FOOT + T, z)));
    }

    // lid
    const lg = new THREE.Group();
    let holder = lg;                             // what moves when the lid opens
    let open;
    let texRect;                                 // texture area in top-view coords
    if (o.lid === "slide") {
      // liners inside the side walls, the lid on them, the U-shaped rail on top
      for (const x of [-W / 2, W / 2 - T]) {
        const ls = polyShape([[0, 0], [D, 0], [D, frontH - FOOT - T], [0, frontH - FOOT - T]]);
        g.add(part(ls, T, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, FOOT + T, D / 2); }));
      }
      const rail = polyShape([
        [-Wo / 2, -Do / 2], [-Wo / 2 + T + RAIL_IN, -Do / 2], [-Wo / 2 + T + RAIL_IN, Do / 2 - T - RAIL_IN],
        [Wo / 2 - T - RAIL_IN, Do / 2 - T - RAIL_IN], [Wo / 2 - T - RAIL_IN, -Do / 2], [Wo / 2, -Do / 2],
        [Wo / 2, Do / 2], [-Wo / 2, Do / 2],
      ]);
      g.add(flat(rail, Hw));
      const lx = W / 2 - LID_CLEAR, back = D / 2 - LID_CLEAR, frontEdge = -Do / 2;
      const lidPts = [[-lx, frontEdge]];
      for (let i = 0; i <= 12; i++) { const a = Math.PI - (i / 12) * Math.PI; lidPts.push([SLIDE_PULL * Math.cos(a), frontEdge + SLIDE_PULL * Math.sin(a)]); }
      lidPts.push([lx, frontEdge], [lx, back], [-lx, back]);
      const lidShape = polyShape(lidPts);
      lg.add(flat(lidShape, frontH + SLIDE_PLAY / 2));
      lg.userData.top = { shape: lidShape, y: frontH + SLIDE_PLAY / 2 + T };
      texRect = [-Wo / 2, -Do / 2, Wo / 2, Do / 2];
      const travel = D * 0.55;
      open = (t) => { lg.position.z = travel * t; };
    } else {
      const LW = Wo + 2 * LID_OVERHANG;
      const front = -Do / 2 - LID_OVERHANG;
      // hinge: the lid reaches back over the knuckles behind the back wall
      const ring = HINGE_PIN_D / 2 + HINGE_RING, behind = ring + 1;
      const backEdge = o.lid === "hinge" ? Do / 2 + behind + ring : Do / 2 + LID_OVERHANG;
      const lidShape = roundedRect(-LW / 2, front, LW / 2, backEdge, LID_RADIUS);
      const pw = o.photoWindow;
      let win = null;
      if (pw) {
        const LD = backEdge - front;
        const wy1 = backEdge - (LD - pw.h) * 0.35;
        win = [-pw.w / 2, wy1 - pw.h, pw.w / 2, wy1];
        lidShape.holes.push(rectPath(win[0], win[1], win[2], win[3], 4));
      }
      lg.add(flat(lidShape, Hw));
      lg.userData.top = { shape: lidShape, y: Hw + T };
      texRect = [-LW / 2, front, LW / 2, backEdge];

      if (o.lid === "lift") {
        // lip rings under the lid (the first one a solid panel behind a photo window)
        const ox = W / 2 - LID_CLEAR, oy = D / 2 - LID_CLEAR;
        for (let k = 0; k < 2; k++) {
          const ring = roundedRect(-ox, -oy, ox, oy, 2);
          if (!(pw && k === 0)) ring.holes.push(rectPath(-ox + LIP_W, -oy + LIP_W, ox - LIP_W, oy - LIP_W, 2));
          lg.add(flat(ring, Hw - (k + 1) * T));
        }
        if (win) {
          const photo = new THREE.Mesh(new THREE.PlaneGeometry(win[2] - win[0] + 6, win[3] - win[1] + 6), mats.photo);
          photo.rotation.x = -Math.PI / 2;
          photo.position.set(0, Hw + 0.05, -(win[1] + win[3]) / 2);
          lg.add(photo);
        }
        // lifted and tilted towards the viewer, around the middle of the lid
        const pivot = new THREE.Group();
        pivot.position.set(0, Hw, 0);
        lg.position.set(0, -Hw, 0);
        pivot.add(lg);
        holder = pivot;
        open = (t) => {
          const e = t * t * (3 - 2 * t);
          pivot.position.set(0, Hw + 60 * e, 30 * e);
          pivot.rotation.x = THREE.MathUtils.degToRad(22) * e;
        };
      } else {
        // hinge: box knuckles behind the back wall (tabs through it), lid knuckles under the
        // back of the lid, a rod through all four.
        // Knuckle shapes are drawn in the side plane: u = distance behind the back wall, v = height.
        const pinY = Hw - ring - 0.5, pinZ = -Do / 2 - behind;
        const holeAt = (s) => {
          const hole = new THREE.Path();
          hole.absarc(behind, pinY, HINGE_PIN_D / 2 + 0.2, 0, Math.PI * 2, true);
          s.holes.push(hole);
          return s;
        };
        const sidePlate = (s, x) => part(s, T, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, 0, -Do / 2); });
        const xo = Wo / 2 - HINGE_INSET;
        for (const x of [-xo, xo - T]) {
          const s = new THREE.Shape();
          s.moveTo(-T, pinY - HINGE_KNUCKLE_H);
          s.lineTo(behind + ring, pinY - HINGE_KNUCKLE_H);
          s.lineTo(behind + ring, pinY);
          s.absarc(behind, pinY, ring, 0, Math.PI, false);       // round top over the rod
          s.lineTo(-T, pinY);
          g.add(sidePlate(holeAt(s), x));
        }
        for (const x of [-xo + T + 1, xo - 2 * T - 1]) {
          const s = new THREE.Shape();
          s.moveTo(0.5, Hw);
          s.lineTo(behind + ring, Hw);
          s.lineTo(behind + ring, pinY);
          s.absarc(behind, pinY, ring, 0, -Math.PI, true);       // round bottom under the rod
          s.lineTo(0.5, pinY);
          lg.add(sidePlate(holeAt(s), x));
        }
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(HINGE_PIN_D / 2, HINGE_PIN_D / 2, 2 * xo + 10, 16), mats.rod);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(0, pinY, pinZ);
        rod.castShadow = true;
        g.add(rod);
        // turn around the rod
        const pivot = new THREE.Group();
        pivot.position.set(0, pinY, pinZ);
        lg.position.set(0, -pinY, -pinZ);
        pivot.add(lg);
        holder = pivot;
        open = (t) => { const e = t * t * (3 - 2 * t); pivot.rotation.x = -THREE.MathUtils.degToRad(105) * e; };
      }
    }
    g.add(holder);

    addEngraving(lg, texRect);

    // how high the open lid reaches, so the camera keeps it in view
    const reach = o.lid === "hinge" ? Hw + Do * 0.85 : o.lid === "lift" ? Hw + 75 : Hw;
    g.rotation.y = (turns * Math.PI) / 2;          // turn the base layout to the side the customer chose
    return { group: g, lidGroup: lg, open, turns, size: { Wo, Do, Hw, reach }, key: [W, D, H, o.lid, o.lidSide].join("x") };
  }

  function rectShapeTop(x0, y0, x1, y1) {
    return polyShape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }

  function applyLidTexture() {
    if (!lid) return;
    const r = lid.lidGroup.userData.texRect;
    if (lidTexture) {
      lidTexture.repeat.set(1 / (r[2] - r[0]), 1 / (r[3] - r[1]));
      lidTexture.offset.set(-r[0] / (r[2] - r[0]), -r[1] / (r[3] - r[1]));
      mats.engraving.map = lidTexture;
      mats.engraving.color.set(0xffffff);
    } else {
      mats.engraving.map = mats.plate.map;
      mats.engraving.color.set(0xffffff);
    }
    mats.engraving.needsUpdate = true;
  }

  function disposeGroup(g) {
    g.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
  }

  function frame(size, keepView) {
    const max = Math.max(size.Wo, size.Do, size.reach * 1.3);
    const target = new THREE.Vector3(0, size.reach * 0.42, 0);
    const dir = keepView && fitted
      ? camera.position.clone().sub(controls.target).normalize()
      : new THREE.Vector3(0.75, 0.62, 1.05).normalize();
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(dir, max * 3.0);
    controls.minDistance = max * 1.4;
    controls.maxDistance = max * 6;
    sun.position.set(-max * 1.2, max * 2.6, max * 1.4);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -max * 1.4; sc.right = sc.top = max * 1.4;
    sc.near = 1; sc.far = max * 8;
    sc.updateProjectionMatrix();
    fitted = true;
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function tick() {
    if (!running) return;
    requestAnimationFrame(tick);
    if (Math.abs(openTarget - openNow) > 0.001) {
      openNow += Math.sign(openTarget - openNow) * Math.min(Math.abs(openTarget - openNow), 0.025);
      if (lid) lid.open(openNow);
    }
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + 0.03);
      const e = camAnim.t * camAnim.t * (3 - 2 * camAnim.t);
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      s.phi = camAnim.from + (camAnim.to - camAnim.from) * e;
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
      if (camAnim.t >= 1) camAnim = null;
    }
    controls.update();
    renderer.render(scene, camera);
  }

  let lastSize = "";
  return {
    /** Rebuild the box for a configuration's options. */
    update(o) {
      if (box) { scene.remove(box.group); disposeGroup(box.group); }
      box = lid = build(o);
      scene.add(box.group);
      lid.open(openNow);
      applyLidTexture();
      // re-frame when the size or lid changes, keeping the angle the visitor turned to
      if (box.key !== lastSize) frame(box.size, !!lastSize);
      lastSize = box.key;
    },
    /** Canvas with the engraving (transparent elsewhere), covering the lid's texture area. */
    setLidCanvas(engraving, o) {
      engraving = turnCanvas(engraving, o ? quarterTurns(o) : 0);
      const c = document.createElement("canvas");
      c.width = engraving.width; c.height = engraving.height;
      const g = c.getContext("2d");
      // grain at about the same scale as the other plates, then the engraving burnt into it
      g.drawImage(woodCanvas(7, "#ecd4ad", Math.ceil(c.width / 2), Math.ceil(c.height / 2)), 0, 0, c.width, c.height);
      g.globalCompositeOperation = "multiply";
      g.drawImage(engraving, 0, 0);
      g.drawImage(engraving, 0, 0);          // twice: laser engraving reads darker than the drawing
      if (lidTexture) lidTexture.dispose();
      lidTexture = new THREE.CanvasTexture(c);
      lidTexture.colorSpace = THREE.SRGBColorSpace;
      lidTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      applyLidTexture();
    },
    setOpen(v) { openTarget = v ? 1 : 0; },
    isOpen() { return openTarget === 1; },
    /** Look from low down (to show the feet) or back to the normal angle. */
    lookLow(low) {
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      camAnim = { t: 0, from: s.phi, to: low ? Math.PI * 0.46 : Math.PI * 0.3 };
    },
    start() { if (!running) { running = true; resize(); tick(); } },
    stop() { running = false; },
  };
}

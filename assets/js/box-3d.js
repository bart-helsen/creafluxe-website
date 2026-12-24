// 3D view of the box for the configurator, built in the browser with
// three.js (assets/vendor/three, loaded through the import map on the page).
//
// The shapes follow the generator in product-tools/box (same thickness,
// foot, legs, finger joints, lid parts), so the lid mechanism and the feet look
// like the real thing. It is a picture, not the cut file: the generator stays
// the source of truth.
//
// Axes: x = width (right), y = up, z = towards the viewer (front).
// Flat parts are drawn as 2D shapes in "top view" coordinates (x right,
// y towards the back) and lifted into place.

import * as THREE from "three";
import { OrbitControls } from "./../vendor/three/OrbitControls.js";

// Same numbers as product-tools/box/generator/config.py
const T = 3, FOOT = 8, LEG_W = 26, ARCH_H = 4.5, FINGER_W = 10;
const THUMB = [34, 9], DIVIDER_DIP = 12;
const LID_OVERHANG = 4, LID_RADIUS = 6, LID_CLEAR = 0.5, LIP_W = 9;
const RAIL_IN = 4.5, SLIDE_PLAY = 0.4, SLIDE_PULL = 7;
const HINGE_INSET = 18, HINGE_KNUCKLE_H = 24, HINGE_PIN_D = 3, HINGE_RING = 3;
// The book box (clothbook.py, 4 mm basswood): flat covers and a flat spine, joined by one strip of cloth. The covers stick
// out `square` past the pages; the gap between the front cover and the spine is the hinge; the trim lies over the edge of
// the cloth. Same numbers as BOOK in configurator-box.js and generator/config.py (CLOTH_*, HINGE_GAP, CLASP_*).
const BOOK = { t: 4, square: 4, gap: 3, lap: 30, under: 20, trim: 12, corner: 2, cloth: 0.9, button: [10, 17], fromEdge: 26,
  cord: 2.5, holes: 14, holeUp: 8, strapW: 16, strapT: 2, strapTail: 14 };

const BG = 0xf5f2ef;

// The box is always built in one base layout: the sliding lid opens to the front (+z), the hinge sits at the
// back (-z). Any other side is that same box turned about the vertical axis by quarter turns (counter-clockwise
// seen from above), with the inside width and depth swapped for left / right. Same scheme as the generator
// (box.py: SLIDE_TURNS, HINGE_TURNS, base_dividers).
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

// Engraved page lines on the three page sides of the book (clothbook.py, page_lines): ~1.4 mm apart, a little irregular.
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

// The dark cloth of the book: a fine twill.
function clothTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#2b3d5e"; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(150,170,205,.16)"; g.lineWidth = 3;
  for (let i = -64; i < 128; i += 8) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 9, 1 / 9);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The engraving on the cloth of the spine (clothbook.py, spine_art): two pairs of bands near head and tail, the name in
// between; the date and the ornament when the spine is long enough. L = length, H = height (mm). Transparent elsewhere.
function spineCanvas(L, H, o) {
  const s = Math.min(6, 2000 / L);               // px per mm
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(L * s)); c.height = Math.max(1, Math.round(H * s));
  const g = c.getContext("2d");
  g.fillStyle = "rgba(214,212,204,.85)";         // dark cotton turns light where the laser touches it
  if (!o.name) return c;
  for (const u of [14, 17, L - 17, L - 14]) g.fillRect((u - 0.5) * s, 5 * s, 1 * s, (H - 10) * s);
  const { name: nameFont, date: dateFont } = o.lettering;      // [css font-family, weight], see FONTS in configurator-box.js
  const at = (font, size) => `${font[1]} ${size}px ${font[0]}`;
  // a text with its ink centred on u (mm along the spine), at most h high and w wide (mm); returns its width
  const put = (str, font, u, h, w, ref) => {
    g.font = at(font, 100);
    const m = g.measureText(str), wide = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100;
    const high = ref ? g.measureText(ref).actualBoundingBoxAscent / 100 : (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100;
    const size = Math.min(h / high, w / wide);
    if (u !== null) {
      g.font = at(font, size * s);
      const y = H / 2 + ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 200) * size;
      g.fillText(str, (u - (wide * size) / 2 + (m.actualBoundingBoxLeft / 100) * size) * s, y * s);
    }
    return wide * size;
  };
  let w = 0.62 * L;
  if (o.date) {
    const ref = o.font === "montecarlo" || o.font === "satisfy" ? "0" : "H";
    const half = put(o.date, dateFont, null, 6.5, 1e9, ref) / 2, u = Math.min(L - 36, L - 22 - half);
    const room = 2 * (u - half - 8 - L / 2);
    if (room > 0.4 * L) {
      w = Math.min(w, room);
      put(o.date, dateFont, u, 6.5, 1e9, ref);
      const sign = { heart: "\u2665", hearts: "\u2665", star: "\u2605" }[o.ornament];
      if (sign) put(sign, ["Georgia, serif", 400], L - u, 7.5, 1e9);
    }
  }
  put(o.name, nameFont, L / 2, Math.min(22, H - 14), w);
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

/** Rounded path through 3D points: the corners cut off a few times. */
function dense(pts, rounds = 3) {
  for (let k = 0; k < rounds; k++) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) out.push(pts[i - 1].clone().lerp(pts[i], 0.25), pts[i - 1].clone().lerp(pts[i], 0.75));
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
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
 * arch: cut the bracket-foot arch between the legs. notch: [width, depth] scoop in the top, at the fractions `at` of L.
 * t: thickness of the plate (= depth of the fingers).
 */
function wallShape(L, H, rows, full, { arch = false, notch = null, at = [0.5], t: th = T } = {}) {
  const pts = [];
  const endX = (end, isFull) => (end === 0 ? (isFull ? 0 : th) : isFull ? L : L - th);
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
    const [nw, nd] = notch, n = 16;
    for (const cx of at.map((f) => f * L).sort((a, b) => b - a)) {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI;
        pts.push([cx + (nw / 2) * Math.cos(a), H - nd * Math.sin(a)]);
      }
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
    cloth: new THREE.MeshStandardMaterial({ map: clothTexture(), roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x5f3a22, roughness: 0.8 }),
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

  // A soft part (cloth, leather, elastic): one material all round.
  function soft(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // A strap seen from the side: a path in the side plane (u = top-view y, towards the back; v = up),
  // th thick, w wide across the book, centred on x.
  function band(pts, th, w, x, mat, r = 2) {
    const geo = new THREE.ExtrudeGeometry(stripShape(filletPts(pts, r), th), { depth: w, bevelEnabled: false });
    const m = soft(geo, mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(x - w / 2, 0, 0);
    return m;
  }

  // A block (x across, y towards the back, h up) in the book's own coordinates.
  function block(mat, [x0, x1], [y0, y1], [h0, h1]) {
    const m = soft(new THREE.ExtrudeGeometry(rectShapeTop(x0, y0, x1, y1), { depth: h1 - h0, bevelEnabled: false }), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = h0;
    return m;
  }

  // The book box, in its base layout: the spine at the back (-z), the pages standing on the back cover (clothbook.py).
  function buildBook(o) {
    const g = new THREE.Group();
    const turns = quarterTurns(o);
    const swap = turns % 2 === 1;
    const W = swap ? o.inner.d : o.inner.w, D = swap ? o.inner.w : o.inner.d, H = o.inner.h;
    const [divX, divY] = baseDividers(turns, o.dividers, o.dividersY);
    const { t, square: SQ, cloth: e } = BOOK;
    const lock = o.lock || "elastic";
    const Wo = W + 2 * t, Do = D + 2 * t, top = H + 2 * t;
    const Lx = Wo + 2 * SQ;                        // length of the book, along the spine
    const F = -Do / 2, front = F - SQ;             // front face of the pages, front edge of the covers (top-view y)
    const ys = Do / 2 - t, yb = ys - BOOK.gap;     // inside face of the spine, back edge of the front cover
    const deep = yb - front;
    const lap = Math.min(BOOK.lap, Math.round(0.2 * deep));
    const yl = yb - lap;                           // where the cloth starts on the front cover
    const fromEdge = lock === "elastic" ? Math.min(BOOK.fromEdge, Math.max(16, 0.12 * deep)) : BOOK.fromEdge;
    const X = [-Lx / 2, Lx / 2];

    // back cover, the three walls with page lines, the spine
    g.add(flat(bookCoverShape(front, ys), 0, mats.plate, t));
    const rows = fingerRows(H);
    const fb = (end, y0) => rows.findIndex((r) => r[0] === y0) % 2 === 0;
    const sd = (end, y0) => end === 1 || rows.findIndex((r) => r[0] === y0) % 2 === 1;   // no fingers at the spine
    g.add(part(wallShape(Wo, H, rows, fb, { notch: THUMB, at: lock === "none" ? [0.5] : [0.27, 0.73], t }), t, mats.pages,
      (m) => m.position.set(-Wo / 2, t, Do / 2 - t)));
    const sideShape = wallShape(Do - t, H, rows, sd, { t });
    for (const x of [-Wo / 2, Wo / 2 - t]) {
      g.add(part(sideShape, t, mats.pages, (m) => { m.rotation.y = Math.PI / 2; m.position.set(x, t, Do / 2); }));
    }
    g.add(part(polyShape([[X[0], 0], [X[1], 0], [X[1], top], [X[0], top]]), t, mats.plate, (m) => m.position.set(0, 0, -Do / 2)));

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
      g.add(part(divShape(D), t, mats.plate, (m) => { m.rotation.y = Math.PI / 2; m.position.set(-W / 2 + f * W - t / 2, t, D / 2); }));
    }
    for (const f of divY) {
      g.add(part(divShape(W), t, mats.plate, (m) => m.position.set(-W / 2, t, D / 2 - f * D - t / 2)));
    }

    // the front cover, turning in the gap at the top of the spine
    const lg = new THREE.Group();
    const coverShape = bookCoverShape(front, yb);
    lg.add(flat(coverShape, t + H, mats.plate, t));
    lg.userData.top = { shape: coverShape, y: top };
    addEngraving(lg, [X[0], front, X[1], yb]);
    const py = yb + BOOK.gap / 2;
    const pivot = new THREE.Group();
    pivot.position.set(0, top, -py);
    lg.position.set(0, -top, py);
    pivot.add(lg);
    g.add(pivot);

    // the cloth: over the front cover, the gap and the spine, a little under the back cover, its ends around the wood
    const out = [[X[0] - e, X[0]], [X[1], X[1] + e]], all = [X[0] - e, X[1] + e];
    lg.add(block(mats.cloth, all, [yl, py], [top + 0.06, top + e]));
    g.add(block(mats.cloth, all, [py, Do / 2 + e], [top + 0.06, top + e]),
      block(mats.cloth, all, [Do / 2 + 0.02, Do / 2 + e], [-e, top + e]),
      block(mats.cloth, all, [Do / 2 - BOOK.under, Do / 2 + e], [-e, -0.02]));
    for (const x of out) {
      lg.add(block(mats.cloth, x, [yl, yb], [t + H, top + e]));
      g.add(block(mats.cloth, x, [ys, Do / 2 + e], [0, top]), block(mats.cloth, x, [Do / 2 - BOOK.under, ys], [-e, t]));
    }
    // the trim over the edge of the cloth, around the cover as well
    const e2 = e + 0.7, yt = [yl - BOOK.trim / 2, yl + BOOK.trim / 2];
    lg.add(block(mats.trim, [X[0] - e2, X[1] + e2], yt, [top + 0.08, top + e2]));
    for (const x of [[X[0] - e2, X[0]], [X[1], X[1] + e2]]) lg.add(block(mats.trim, x, yt, [t + H, top + e2]));

    // the title on the spine, read from behind the spine (left to right, upright)
    const tex = new THREE.CanvasTexture(spineCanvas(Lx, top, o));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const title = new THREE.Mesh(new THREE.PlaneGeometry(Lx, top),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, depthWrite: false }));
    title.rotation.y = Math.PI;
    title.position.set(0, top / 2, -(Do / 2 + e) - 0.1);
    g.add(title);

    const show = lock === "none" ? null : addBookLock(lock, g, lg, { F, front, top, H, yc: front + fromEdge, mids: divX.map((f) => (f - 0.5) * W) });
    const open = (v) => {
      const s = v * v * (3 - 2 * v);
      pivot.rotation.x = -THREE.MathUtils.degToRad(105) * s;
      if (show) { for (const m of show.shut) m.visible = s < 0.01; for (const m of show.loose) m.visible = s >= 0.01; }
    };

    // centre the book on the turning axis, then turn it to the side of the spine; the cloth lies under the back cover
    const outer = new THREE.Group();
    g.position.set(0, e, -SQ / 2);
    outer.add(g);
    outer.rotation.y = (turns * Math.PI) / 2;
    return {
      group: outer, lidGroup: lg, open, turns,
      size: { Wo: Lx, Do: Do + SQ, Hw: top, reach: top + deep * 0.85 },
      key: [W, D, H, "book", o.lidSide].join("x"),
    };

    function bookCoverShape(y0, y1) {              // rounded at the front edge, square at the spine
      const c = BOOK.corner, sh = new THREE.Shape();
      sh.moveTo(X[0] + c, y0); sh.lineTo(X[1] - c, y0); sh.quadraticCurveTo(X[1], y0, X[1], y0 + c);
      sh.lineTo(X[1], y1); sh.lineTo(X[0], y1); sh.lineTo(X[0], y0 + c); sh.quadraticCurveTo(X[0], y0, X[0] + c, y0);
      return sh;
    }
  }

  // What keeps the book shut (clothbook.py): a wooden button on the front cover, and a loop of elastic or a leather strap
  // from the front wall over the edge of the cover. mids: where dividers meet the front wall (x from the middle).
  // Returns what only shows when the book is shut, and what only shows when it is open.
  function addBookLock(lock, g, lg, { F, front, top, H, yc, mids }) {
    const t = BOOK.t, shut = [], loose = [];
    let xc = 0;
    if (lock === "strap" && mids.length) {         // the strap moves aside for a divider
      const need = t / 2 + BOOK.strapW / 2 + 2;
      for (let k = 0; k < 80; k++) {
        const s = [k / 2, -k / 2].find((v) => mids.every((m) => Math.abs(v - m) >= need));
        if (s !== undefined) { xc = s; break; }
      }
    }
    BOOK.button.forEach((dia, i) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, t, 40), [mats.edge, mats.plate, mats.plate]);
      btn.castShadow = btn.receiveShadow = true;
      btn.position.set(xc, top + (i + 0.5) * t, -yc);
      lg.add(btn);
    });
    lg.add(block(mats.edge, [xc - t / 2, xc + t / 2], [yc - t / 2, yc + t / 2], [top, top + 2 * t + 0.05]));   // the peg

    if (lock === "elastic") {
      const r = BOOK.cord / 2, z = t + BOOK.holeUp, rh = r + 0.625;
      let xh = BOOK.holes / 2;                     // the holes keep clear of the dividers
      while (xh < BOOK.holes / 2 + 14 && !mids.every((m) => Math.abs(Math.abs(m) - xh) >= t / 2 + rh + 2)) xh += 0.5;
      const split = mids.some((m) => Math.abs(m) < xh);              // a divider in between: a knot in each end
      const P = (x, y, h) => new THREE.Vector3(x, h, -y);
      const mirror = (pts) => pts.map((p) => new THREE.Vector3(-p.x, p.y, p.z)).reverse();
      const inside = split ? [] : [P(-xh / 2, F + t + r, z), P(xh / 2, F + t + r, z)];
      const cord = (pts) => soft(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, !split, "centripetal"), 220, r, 8, !split), mats.elastic);
      // shut: up the front, over the edge of the cover, around the button
      const R = BOOK.button[0] / 2 + r;
      const up = dense([P(xh, F + t + r, z), P(xh, F - r, z), P(xh, F - r, top - t - 7), P(xh, front - r, top - t), P(xh, front - r, top + r),
        P(xh - 1, F + 4, top + r), P(R, yc, top + r)]);
      const bow = [];
      for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; bow.push(P(R * Math.cos(a), yc + R * Math.sin(a), top + r)); }
      const closed = cord([...up, ...bow, ...mirror(up), ...inside]);
      // open: the loop hangs down and lies in front of the book
      let len = -t;
      for (let i = 1; i < up.length; i++) len += up[i].distanceTo(up[i - 1]);
      const far = F - len + 12, low = r - BOOK.cloth;
      const down = dense([P(xh, F + t + r, z), P(xh, F, z), P(xh, F - 7, z), P(xh, F - 13, low + 1), P(xh, F - 20, low), P(xh, far, low)]);
      const end = [];
      for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; end.push(P(xh * Math.cos(a), far - xh * Math.sin(a), low)); }
      const lying = cord([...down, ...end, ...mirror(down), ...inside]);
      g.add(closed, lying);
      shut.push(closed); loose.push(lying);
      for (const x of split ? [-xh, xh] : [0]) {
        const k = soft(new THREE.SphereGeometry(r * 2.2, 12, 8), mats.elastic);
        k.position.copy(P(x, F + t + 2.6, z));
        g.add(k);
      }
    } else {
      // out through a slot low in the front wall, up the front, over the edge of the cover, its slit over the button
      const w = BOOK.strapW, th = BOOK.strapT, c = th / 2, z = t + 7.5;
      const start = [[F + t + c, z + 20], [F + t + c, z], [F - c, z]];
      const closed = band([...start, [F - c, top - t - 6], [front - c, top - t], [front - c, top + c], [yc + BOOK.button[0] / 2 + BOOK.strapTail, top + c]],
        th, w, xc, mats.leather, 2.5);
      const len = top - z + yc - front + 20;
      const bend = [];                             // open: the leather springs away from the front
      for (let i = 0; i <= 14; i++) { const a = (i / 14) * 2.6, R = len / 2.6; bend.push([F - c - R * (1 - Math.cos(a)), z + 8 + R * Math.sin(a)]); }
      const lying = band([...start, ...bend], th, w, xc, mats.leather, 1.5);
      g.add(closed, lying);
      shut.push(closed); loose.push(lying);
    }
    return { shut, loose };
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

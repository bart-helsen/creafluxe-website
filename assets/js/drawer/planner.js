// Drawer organizer: the layout brain (no page code in here, so it also runs in node for the tests).
//
// A layout is a tree.  Every branch cuts a rectangle in strips, side by side (t = "x") or one behind the other
// (t = "y", first = back of the drawer); every leaf is one loose box, or an open space ("gap").  Because boxes
// always come from cutting the drawer up, they fit together and fill it, whatever somebody does with them.
//
//   plan(input)          the automatic part: finds the best layouts for a list of contents
//   moveDivider, setSize, split, remove, swap ...   the manual part: each gives a NEW tree, or null when it cannot
//   rects(tree)          where every box and every divider is
//   check(tree)          warnings per box ("too short for the knives")
//
// Sizes in the tree are CELLS: the outside of a box plus the gap to the next one, so cells touch exactly.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./settings.js"), require("./kinds.js"));
  else root.LadePlanner = factory(LADE_SETTINGS, LADE_KINDS);
})(typeof self !== "undefined" ? self : this, function (S, K) {
  "use strict";

  var EPS = 0.01, nextId = 1;
  function uid() { return "n" + (nextId++); }
  function other(t) { return t === "x" ? "y" : "x"; }
  function dim(t) { return t === "x" ? "w" : "d"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function sum(a, f) { return a.reduce(function (s, v) { return s + f(v); }, 0); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // ------------------------------------------------------------------ sizes that everything depends on
  function context(drawer, material) {
    var m = S.materials[material] || S.materials[S.default_material];
    var gap = S.box_gap, usable = 2 * S.plate.margin + m.KERF;
    return {
      W: drawer.w - S.drawer_play + gap, D: drawer.d - S.drawer_play + gap,      // the cells fill this
      T: m.T, gap: gap, E: 2 * m.T + gap,                                        // cell = inside + E
      long: S.plate.w - usable + gap, short: S.plate.h - usable + gap,           // biggest cell the plate can make
      min: S.min_inner + 2 * m.T + gap
    };
  }
  function fitsPlate(c, w, d) { return Math.min(w, d) <= c.short + EPS && Math.max(w, d) <= c.long + EPS; }

  // ------------------------------------------------------------------ PLANNING: from contents to modules
  // spec of one box: inside sizes [smallest, comfortable, largest] over its two sides
  function boxSpecs(item, squeeze) {
    var k = K.kinds[item.kind], n = item.qty, out = [], a, b;
    if (item.kind === "eigen") { a = [item.w, item.w, item.w]; b = [item.d, item.d, item.d]; }
    else {
      a = [Math.max(35, k.across[0] * squeeze), k.across[1], k.across[2]];
      b = k.length ? [item.length + 6, item.length + 20, item.length + 80]
                   : [Math.max(35, k.along[0] * squeeze), k.along[1], k.along[2]];
    }
    for (var i = 0; i < n; i++) {
      out.push({ item: item.id, kind: item.kind, label: item.label || k.label, length: k.length ? item.length : 0,
                 across: a, along: b, exact: item.kind === "eigen", front: k.front });
    }
    return out;
  }

  // Modules are the pieces the planner moves around: a family of cutlery, a set of equal boxes, one loose box ...
  function makeModules(c, items, locks, squeeze, grouped) {
    var mods = [], fam = {};
    locks.forEach(function (l) {                              // boxes somebody fixed: exact size, not turned
      mods.push({ specs: [{ item: l.item, kind: l.kind, label: l.label, length: l.length, exact: true, front: l.front,
                            fixed: [l.w - c.E, l.d - c.E], scoop: l.scoop }], front: l.front, locked: true });
    });
    items.forEach(function (item) {
      if (item.qty < 1) return;
      var k = K.kinds[item.kind], specs = boxSpecs(item, squeeze);
      if (item.kind === "gelijk" || item.kind === "eigen") { mods.push({ specs: specs, front: k.front, equal: true }); return; }
      var key = k.family && (grouped ? k.family : item.id);
      if (key && fam[key] && Math.abs(fam[key].length - item.length) <= 60) {
        fam[key].specs = fam[key].specs.concat(specs); fam[key].front = Math.max(fam[key].front, k.front); return;
      }
      if (key) { fam[key] = { specs: specs, front: k.front, length: item.length }; mods.push(fam[key]); return; }
      specs.forEach(function (s) { mods.push({ specs: [s], front: k.front }); });
    });
    mods.forEach(function (m) {                               // one family = one length, so the boxes line up
      var longest = Math.max.apply(null, m.specs.map(function (s) { return s.length || 0; }));
      if (longest && !m.locked) m.specs.forEach(function (s) { s.along = [longest + 6, longest + 20, longest + 80]; });
    });
    return mods;
  }

  function leafOf(c, spec, turn) {
    var a = spec.across, b = spec.along;
    if (spec.fixed) { a = [spec.fixed[0], spec.fixed[0], spec.fixed[0]]; b = [spec.fixed[1], spec.fixed[1], spec.fixed[1]]; }
    var x = turn ? b : a, y = turn ? a : b;
    function cell(v, max) { return [v[0] + c.E, Math.min(v[1] + c.E, max), Math.min(Math.max(v[2] + c.E, v[0] + c.E), max)]; }
    var longSide = spec.length || spec.exact ? c.long : c.short;
    var leaf = { spec: spec, x: cell(x, turn ? longSide : c.short), y: cell(y, turn ? c.short : longSide) };
    if (spec.exact && Math.max(x[0], y[0]) === x[0]) { leaf.x = cell(x, c.long); leaf.y = cell(y, c.short); }
    leaf.bad = !fitsPlate(c, leaf.x[0], leaf.y[0]);
    return leaf;
  }

  // three-number envelope [smallest, comfortable, largest] of a branch, over x and over y
  function branch(t, kids) {
    if (kids.length === 1) return kids[0];
    var flat = [];
    kids.forEach(function (k) { if (k.t === t) flat = flat.concat(k.k); else flat.push(k); });
    var n = { t: t, k: flat }, u = other(t);
    n[t] = [0, 1, 2].map(function (i) { return sum(flat, function (k) { return k[t][i]; }); });
    n[u] = [0, 1, 2].map(function (i) { return Math.max.apply(null, flat.map(function (k) { return k[u][i]; })); });
    return n;
  }

  // every sensible way to arrange the boxes of one module: rows, columns, turned a quarter
  function moduleShapes(c, m) {
    var shapes = [], n = m.specs.length;
    (m.locked ? [false] : [false, true]).forEach(function (turn) {
      var leaves = m.specs.map(function (s) { return leafOf(c, s, turn); });
      if (leaves.some(function (l) { return l.bad; })) return;
      if (turn && m.specs[0].kind === "gelijk") return;                          // rows and columns already cover this
      var side = turn ? "y" : "x";                                               // boxes stand next to each other this way
      for (var rows = 1; rows <= n; rows++) {
        var uneven = n % rows !== 0;
        if (!m.equal && rows > 2) break;
        if (uneven && (rows > 4 || n < 4)) continue;
        var lines = [], at = 0;
        for (var r = 0; r < rows; r++) {
          var cnt = Math.floor(n / rows) + (r < n % rows ? 1 : 0);
          lines.push(branch(side, leaves.slice(at, at + cnt))); at += cnt;
        }
        var node = branch(other(side), lines);
        if (node.x[0] > c.W + EPS || node.y[0] > c.D + EPS) continue;
        shapes.push({ w: node.x[0], d: node.y[0], node: node, area: 0,
                      pen: (turn && m.specs[0].length ? 0.45 : 0) + (uneven ? 0.5 : 0) + (!m.equal && rows > 1 ? 0.25 : 0) });
      }
    });
    shapes.forEach(function (s) { s.area = s.w * s.d; });
    return shapes;
  }

  // keep the useful candidates of a subset: small ones, and ones without holes
  function reduce(list, keep) {
    if (list.length <= keep) return list;
    list.sort(function (a, b) { return a.w - b.w || a.d - b.d || a.pen - b.pen; });
    var stairs = [], best = Infinity;
    list.forEach(function (s) { if (s.d < best - EPS) { stairs.push(s); best = s.d; } });
    var out = [], half = Math.ceil(keep / 2), i;
    if (stairs.length <= half) out = stairs;
    else for (i = 0; i < half; i++) out.push(stairs[Math.round(i * (stairs.length - 1) / (half - 1 || 1))]);
    list.forEach(function (s) { s.q = (s.w * s.d - s.area) / 20000 + s.pen; });
    list.sort(function (a, b) { return a.q - b.q; });
    for (i = 0; i < list.length && out.length < keep; i++) if (out.indexOf(list[i]) < 0) out.push(list[i]);
    return out;
  }

  // All ways to cut the drawer: every subset of modules is built from two smaller subsets, next to or behind each other.
  function candidates(c, mods) {
    var n = mods.length, full = (1 << n) - 1, best = [], m;
    var keep = n <= 5 ? 26 : n <= 7 ? 16 : n <= 8 ? 11 : n <= 9 ? 7 : 5;
    for (m = 0; m < n; m++) {
      best[1 << m] = moduleShapes(c, mods[m]);
      if (!best[1 << m].length) return [];
    }
    for (var set = 1; set <= full; set++) {
      if ((set & (set - 1)) === 0) continue;
      var list = [], low = set & -set;
      for (var a = (set - 1) & set; a; a = (a - 1) & set) {
        if (!(a & low)) continue;
        var A = best[a], B = best[set ^ a];
        for (var i = 0; i < A.length; i++) for (var j = 0; j < B.length; j++) {
          var p = A[i], q = B[j], pen = p.pen + q.pen, area = p.area + q.area;
          if (p.w + q.w <= c.W + EPS) list.push({ w: p.w + q.w, d: Math.max(p.d, q.d), t: "x", a: p, b: q, pen: pen, area: area });
          if (p.d + q.d <= c.D + EPS) list.push({ w: Math.max(p.w, q.w), d: p.d + q.d, t: "y", a: p, b: q, pen: pen, area: area });
        }
      }
      best[set] = reduce(list, set === full ? 500 : keep);
    }
    return best[full];
  }
  function build(s) { return s.node || branch(s.t, [build(s.a), build(s.b)]); }

  // ------------------------------------------------------------------ PLANNING: from a cut pattern to real sizes
  function frontness(n) { return n.t ? Math.max.apply(null, n.k.map(frontness)) : n.spec.front; }
  function lengthOf(n) { return n.t ? Math.max.apply(null, n.k.map(lengthOf)) : (n.spec.length ? n.spec.along ? n.spec.along[1] : n.spec.length : 0); }
  function sorted(t, kids) {                                  // most used in front (y: last) and on the left (x: first)
    var list = kids.map(function (k, i) { return { k: k, f: frontness(k), l: lengthOf(k), i: i }; });
    list.sort(function (a, b) { return (b.f - a.f) || (a.l - b.l) || (a.i - b.i); });
    if (t === "y") list.reverse();
    return list.map(function (e) { return e.k; });
  }

  function gapLeaf(w, d) { return { id: uid(), kind: "gap", w: w, d: d }; }
  function freeLeaf(w, d) { return { id: uid(), kind: "vrij", label: "Vrij bakje", item: null, length: 0, w: w, d: d }; }
  function freeSpace(c, w, d) {                               // room that is left: one or a few free boxes of a handy size
    function count(size, handy, max) { return Math.max(1, Math.round(size / handy), Math.ceil((size - EPS) / max)); }
    var nx = count(w, 190, c.short), ny = count(d, 210, c.short), rows = [], i, j, kids;
    if (Math.min(w, d) < 120) { nx = w >= d ? count(w, 240, c.long) : 1; ny = d > w ? count(d, 240, c.long) : 1; }
    for (i = 0; i < ny; i++) {
      kids = [];
      for (j = 0; j < nx; j++) kids.push(freeLeaf(w / nx, d / ny));
      rows.push(nx === 1 ? kids[0] : { id: uid(), t: "x", k: kids, w: w, d: d / ny });
    }
    return ny === 1 ? rows[0] : { id: uid(), t: "y", k: rows, w: w, d: d };
  }

  function share(total, kids, t) {                            // divide a length over strips with [smallest, comfortable, largest]
    var lo = sum(kids, function (k) { return k[t][0]; }), mid = sum(kids, function (k) { return k[t][1]; }), hi = sum(kids, function (k) { return k[t][2]; });
    if (total <= mid + EPS) {
      var f = mid > lo ? (total - lo) / (mid - lo) : 1;
      return kids.map(function (k) { return k[t][0] + (k[t][1] - k[t][0]) * f; });
    }
    if (total <= hi + EPS) {
      var g = hi > mid ? (total - mid) / (hi - mid) : 0;
      return kids.map(function (k) { return k[t][1] + (k[t][2] - k[t][1]) * g; });
    }
    var soft = kids.filter(function (k) { return k[t][2] - k[t][0] > EPS; });    // a little too much room: stretch the ones that may
    if (!soft.length) return kids.map(function (k) { return k[t][2]; });      // all exact: under a millimetre stays open
    var extra = (total - hi) / soft.length;
    return kids.map(function (k) { return k[t][2] + (soft.indexOf(k) >= 0 ? extra : 0); });
  }

  function realize(c, n, w, d) {                              // envelope tree -> tree with real sizes, free boxes where there is room left
    var worth = 45 + c.E, size = { x: w, y: d }, t, rest;
    var axes = ["y", "x"];
    for (var i = 0; i < 2; i++) {
      t = axes[i];
      var exact = n[t][2] - n[t][0] < EPS;
      rest = size[t] - n[t][2];
      if (rest > worth || (exact && rest > 0.6)) {
        var own = exact ? n[t][2] : clamp(size[t] - 130, n[t][1], n[t][2]);
        rest = size[t] - own;
        var a = t === "x" ? realize(c, n, own, d) : realize(c, n, w, own);
        var b = t === "x" ? [rest, d] : [w, rest];
        b = rest > worth ? freeSpace(c, b[0], b[1]) : gapLeaf(b[0], b[1]);
        return { id: uid(), t: t, k: t === "x" ? [a, b] : [b, a], w: w, d: d };
      }
    }
    if (!n.t) {
      var s = n.spec;
      return { id: uid(), kind: s.kind, label: s.label, item: s.item, length: s.length, lock: !!s.exact, scoop: s.scoop, w: w, d: d };
    }
    var kids = sorted(n.t, n.k), sizes = share(size[n.t], kids, n.t), out = { id: uid(), t: n.t, w: w, d: d };
    out.k = kids.map(function (k, i) { return n.t === "x" ? realize(c, k, sizes[i], d) : realize(c, k, w, sizes[i]); });
    return out;
  }

  function score(c, tree, pen) {                              // lower = better; what a tidy person would object to
    var cost = pen, free = 0, freeCount = 0, xs = {}, ys = {}, equal = {}, fam = {};
    rects(c, tree).boxes.forEach(function (r) {
      var b = r.node, w = r.w - c.E, d = r.d - c.E, k = K.kinds[b.kind];
      xs[Math.round(r.x / 3)] = 1; ys[Math.round(r.y / 3)] = 1;
      if (b.kind === "gap") { cost += 0.1 + r.w * r.d / (c.W * c.D); return; }
      if (!fitsPlate(c, r.w, r.d)) cost += 50;
      if (b.kind === "vrij") { free += r.w * r.d; freeCount++; if (Math.min(w, d) < 60) cost += 0.3; if (Math.max(w, d) / Math.min(w, d) > 3) cost += 0.2; return; }
      if (b.kind === "gelijk") { (equal[b.item] = equal[b.item] || []).push([w, d]); return; }
      if (b.lock) return;
      var along = b.length ? (d >= w ? d : w) : Math.max(w, d), across = b.length ? (d >= w ? w : d) : Math.min(w, d);
      var want = k.across[1];
      if (across < want) cost += 5 * Math.pow((want - across) / want, 2);
      if (across > 1.35 * want) cost += 0.7 * (across - 1.35 * want) / want;
      if (b.length) {
        cost += 0.5 * Math.max(0, along - b.length - 45) / b.length;
        if (across > along) cost += 1;
        (fam[k.family] = fam[k.family] || []).push([w, d]);
      } else {
        cost += 0.5 * Math.max(0, along / across - 1.7);
        if (w * d < 0.8 * k.across[1] * k.along[1]) cost += 0.3;
      }
      if (k.front >= 8) cost += 0.35 * (c.D - r.y - r.d) / c.D;                  // often used, but far from the front
    });
    Object.keys(equal).forEach(function (key) {
      var list = equal[key], w0 = list[0][0], d0 = list[0][1];
      var ratio = Math.max(w0, d0) / Math.min(w0, d0);
      cost += 1.2 * Math.max(0, ratio - 1.25);
      if (list.some(function (e) { return Math.abs(e[0] - w0) > 1 || Math.abs(e[1] - d0) > 1; })) cost += 0.4;
      if (Math.min(w0, d0) < 60) cost += (60 - Math.min(w0, d0)) / 40;
    });
    Object.keys(fam).forEach(function (key) {
      var f = fam[key];
      if (f.some(function (e) { return Math.abs(e[1] - f[0][1]) > 2 && Math.abs(e[0] - f[0][0]) > 2; })) cost += 0.3;
    });
    return cost + 1.3 * free / (c.W * c.D) + 0.15 * freeCount + 0.05 * (Object.keys(xs).length + Object.keys(ys).length);
  }

  function signature(c, tree) {                               // two layouts that look the same get the same text
    return rects(c, tree).boxes.map(function (r) { return r.node.kind + Math.round((r.x + r.w / 2) / 45) + "," + Math.round((r.y + r.d / 2) / 45); }).sort().join("|");
  }

  // The automatic layout.  input: { drawer {w,d}, material, items [{id, kind, qty, length, w, d, label}], locked [leaves],
  //                                 leaveOpen: true = no free boxes where there is room left }
  // -> { layouts [best first], squeezed, dropped [labels that did not fit] }
  function plan(input, max) {
    var result = planBoxes(input, max);
    if (input.leaveOpen) result.layouts.forEach(function (l) { leaves(l.tree).forEach(function (n) { if (n.kind === "vrij" && !n.lock) { n.kind = "gap"; n.label = ""; } }); });
    return result;
  }
  function planBoxes(input, max) {
    var c = context(input.drawer, input.material), items = input.items.map(clone), dropped = [];
    var locks = (input.locked || []).map(function (l) {
      var k = K.kinds[l.kind], it = items.filter(function (i) { return i.id === l.item; })[0];
      if (it) it.qty -= 1;                                    // this box of the list already has its place
      return { item: l.item, kind: l.kind, label: l.label, length: l.length || 0, w: l.w, d: l.d, scoop: l.scoop, front: k ? k.front : 1 };
    });
    var steps = [1, 0.88, 0.75];
    for (;;) {
      var active = items.filter(function (i) { return i.qty > 0; });
      if (!active.length && !locks.length) {
        return { layouts: [{ tree: freeSpace(c, c.W, c.D), cost: 0 }], squeezed: false, dropped: dropped };
      }
      for (var s = 0; s < steps.length; s++) {
        var found = [], tries = [true, false];
        for (var g = 0; g < 2; g++) {
          var mods = makeModules(c, active, locks, steps[s], tries[g]);
          if (g === 1 && (mods.length > 8 || mods.length === count)) continue;
          var count = mods.length;
          while (mods.length > 10) {                          // very long lists: put the small ones together first
            var small = mods.filter(function (m) { return !m.locked && !m.equal; }).slice(-2), y = small[0], x = small[1];
            if (!x) break;
            mods = mods.filter(function (m) { return m !== x && m !== y; });
            mods.unshift({ specs: y.specs.concat(x.specs), front: Math.max(x.front, y.front) });
          }
          if (mods.length > 11) continue;
          candidates(c, mods).forEach(function (cand) {
            var tree = realize(c, build(cand), c.W, c.D);
            found.push({ tree: tidy(tree), cost: score(c, tree, cand.pen + (g ? 0.5 : 0)) });
          });
        }
        if (found.length) {
          found.sort(function (a, b) { return a.cost - b.cost; });
          var seen = {}, out = [];
          for (var i = 0; i < found.length && out.length < (max || 6); i++) {
            var sig = signature(c, found[i].tree);
            if (!seen[sig]) { seen[sig] = 1; out.push(found[i]); }
          }
          return { layouts: out, squeezed: s > 0, dropped: dropped };
        }
      }
      // It does not fit.  Leave out one box, the least important first, and say so.
      if (!active.length) return { layouts: [], squeezed: true, dropped: dropped };
      var victim = active.reduce(function (a, b) { return K.kinds[b.kind].front < K.kinds[a.kind].front ? b : a; });
      victim.qty -= 1;
      dropped.push(victim.label || K.kinds[victim.kind].label);
    }
  }

  // ------------------------------------------------------------------ THE TREE: looking at it
  function rects(c, tree) {
    var boxes = [], dividers = [];
    (function walk(n, x, y) {
      if (!n.t) { boxes.push({ node: n, x: x, y: y, w: n.w, d: n.d }); return; }
      var at = n.t === "x" ? x : y;
      n.k.forEach(function (k, i) {
        if (n.t === "x") walk(k, at, y); else walk(k, x, at);
        at += k[dim(n.t)];
        if (i < n.k.length - 1) dividers.push({ parent: n.id, index: i, t: n.t, x: n.t === "x" ? at : x, y: n.t === "x" ? y : at, length: n.t === "x" ? n.d : n.w });
      });
    })(tree, 0, 0);
    return { boxes: boxes, dividers: dividers };
  }
  function find(tree, id) {                                   // -> { node, path: [{ node, index }] from the root down }
    var hit = null;
    (function walk(n, path) {
      if (hit) return;
      if (n.id === id) { hit = { node: n, path: path }; return; }
      if (n.t) n.k.forEach(function (k, i) { walk(k, path.concat([{ node: n, index: i }])); });
    })(tree, []);
    return hit;
  }
  function leaves(tree) { return tree.t ? tree.k.reduce(function (a, k) { return a.concat(leaves(k)); }, []) : [tree]; }

  function check(c, leaf) {                                   // -> [warnings in Dutch] for one box
    var out = [], w = leaf.w - c.E, d = leaf.d - c.E, longest = Math.max(w, d);
    if (leaf.kind === "gap") return out;
    if (leaf.length && longest < leaf.length + 2) out.push("Te kort: binnen is het " + Math.round(longest) + " mm, het langste stuk is " + leaf.length + " mm.");
    if (Math.min(w, d) < 38) out.push("Erg smal: je kan er moeilijk iets uit nemen.");
    if (!fitsPlate(c, leaf.w, leaf.d)) out.push("Te groot voor één plaat: splits dit bakje.");
    return out;
  }

  // ------------------------------------------------------------------ THE TREE: changing it
  function tidy(n) {                                          // drop empty gaps, unwrap single children, merge strips in the same direction
    if (!n.t) return n;
    var kids = [];
    n.k.forEach(function (k) {
      k = tidy(k);
      if (k.kind === "gap" && k[dim(n.t)] < 0.6 && n.k.length > 1) return;
      if (k.t === n.t) kids = kids.concat(k.k); else kids.push(k);
    });
    if (kids.length === 1) return kids[0];
    n.k = kids;
    return n;
  }
  function rigid(n, t) {                                      // can this branch not change its size along t?
    if (!n.t) return !!n.lock;
    return n.t === t ? n.k.every(function (k) { return rigid(k, t); }) : n.k.some(function (k) { return rigid(k, t); });
  }
  function smallest(c, n, t) {
    if (!n.t) return n.kind === "gap" ? 0 : n.lock ? n[dim(t)] : c.min;
    var v = n.k.map(function (k) { return smallest(c, k, t); });
    return n.t === t ? sum(v, Number) : Math.max.apply(null, v);
  }

  // Give a branch a new size; everything in it moves along.  Changes n in place, returns false when it cannot.
  function resize(c, n, w, d) {
    if (!n.t) {
      if (n.kind === "gap") { n.w = Math.max(0, w); n.d = Math.max(0, d); return w > -EPS && d > -EPS; }
      if (n.lock && (Math.abs(w - n.w) > EPS || Math.abs(d - n.d) > EPS)) return false;
      if (w < c.min - EPS || d < c.min - EPS || !fitsPlate(c, w, d)) return false;
      n.w = w; n.d = d; return true;
    }
    var t = n.t, u = other(t), main = dim(t), cross = dim(u), total = t === "x" ? w : d, over = t === "x" ? d : w;
    var free = n.k.filter(function (k) { return !rigid(k, t) && k.kind !== "gap"; });
    var gaps = n.k.filter(function (k) { return k.kind === "gap"; });
    var delta = total - sum(n.k, function (k) { return k[main]; });
    var want = new Map(); n.k.forEach(function (k) { want.set(k, k[main]); });
    if (Math.abs(delta) > EPS / 10) {
      if (delta < 0) gaps.forEach(function (g) { var take = Math.min(-delta, g[main]); want.set(g, g[main] - take); delta += take; });   // open space goes first
      var pool = free.slice();
      while (pool.length && Math.abs(delta) > 1e-6) {         // share the rest in proportion, nobody below its smallest size
        var base = sum(pool, function (k) { return want.get(k); }), stuck = [];
        pool.forEach(function (k) { if (want.get(k) * (1 + delta / base) < smallest(c, k, t) - 1e-6) stuck.push(k); });
        if (!stuck.length) { pool.forEach(function (k) { want.set(k, want.get(k) * (1 + delta / base)); }); delta = 0; break; }
        stuck.forEach(function (k) { var m = Math.min(want.get(k), smallest(c, k, t)); delta += want.get(k) - m; want.set(k, m); });
        pool = pool.filter(function (k) { return stuck.indexOf(k) < 0; });
      }
      if (delta > 1e-6) {
        if (gaps.length) want.set(gaps[0], want.get(gaps[0]) + delta);
        else { var g = t === "x" ? gapLeaf(delta, over) : gapLeaf(over, delta); n.k.push(g); want.set(g, delta); }
      } else if (delta < -EPS) return false;
    }
    for (var i = 0; i < n.k.length; i++) {
      var k = n.k[i], m = want.get(k);
      if (!k.t && k.lock && over > k[cross] + EPS) {          // a fixed box in a strip that got wider: open space next to it
        var rest = over - k[cross], open = u === "x" ? gapLeaf(rest, m) : gapLeaf(m, rest);
        n.k[i] = { id: uid(), t: u, k: [k, open], w: t === "x" ? m : over, d: t === "x" ? over : m };
        continue;
      }
      if (!resize(c, k, t === "x" ? m : over, t === "x" ? over : m)) return false;
    }
    n.w = w; n.d = d;
    return true;
  }

  // Move `amount` mm from child j to child i of a branch; as much as possible when it does not all fit.
  function transfer(c, tree, parentId, i, j, amount) {
    function attempt(a) {
      var copy = clone(tree), p = find(copy, parentId).node, A = p.k[i], B = p.k[j], m = dim(p.t);
      var a1 = A[m] + a, b1 = B[m] - a;
      if (a1 < -EPS || b1 < -EPS) return null;
      var ok = p.t === "x" ? resize(c, A, a1, p.d) && resize(c, B, b1, p.d) : resize(c, A, p.w, a1) && resize(c, B, p.w, b1);
      return ok ? copy : null;
    }
    var best = attempt(amount);
    if (best) return { tree: best, done: amount };
    var lo = 0, hi = amount;
    for (var s = 0; s < 12; s++) {
      var mid = (lo + hi) / 2, r = attempt(mid);
      if (r) { best = r; lo = mid; } else hi = mid;
    }
    return { tree: best || clone(tree), done: best ? lo : 0 };
  }

  function moveDivider(c, tree, parentId, index, amount) { return transfer(c, tree, parentId, index, index + 1, amount); }

  // Give one box an exact inside size over one side.  -> { tree, reached }: reached = the inside size it became
  function setSize(c, tree, id, t, inner) {
    var work = clone(tree), leaf = find(work, id).node, was = leaf.lock, target = inner + c.E;
    leaf.lock = false;
    for (var level = find(work, id).path.length - 1; level >= 0; level--) {
      var at = find(work, id).path[level];
      if (at.node.t !== t) continue;
      var pid = at.node.id, n = at.node.k.length, order = [];
      at.node.k.forEach(function (k, i) { if (i !== at.index) order.push({ i: i, r: k.kind === "gap" ? 0 : k.kind === "vrij" ? 1 : 2, far: Math.abs(i - at.index) + (i < at.index ? 0.5 : 0) }); });
      order.sort(function (a, b) { return a.r - b.r || a.far - b.far; });        // open space first, then free boxes, then the nearest neighbour
      for (var o = 0; o < order.length && n; o++) {
        var need = target - find(work, id).node[dim(t)];
        if (Math.abs(need) < EPS) break;
        work = transfer(c, work, pid, at.index, order[o].i, need).tree;
      }
    }
    leaf = find(work, id).node; leaf.lock = was;
    return { tree: work, reached: leaf[dim(t)] - c.E };
  }

  function replaceChild(tree, hit, node) {
    if (!hit.path.length) return node;
    var p = hit.path[hit.path.length - 1]; p.node.k[p.index] = node;
    return tree;
  }
  function split(c, tree, id, t) {                            // cut one box in two; the second half is a free box
    var work = clone(tree), hit = find(work, id), leaf = hit.node, m = dim(t), half = leaf[m] / 2;
    if (half < c.min) return null;
    var twin = t === "x" ? freeLeaf(half, leaf.d) : freeLeaf(leaf.w, half);
    if (leaf.kind === "gap") twin = t === "x" ? gapLeaf(half, leaf.d) : gapLeaf(leaf.w, half);
    var node = { id: uid(), t: t, k: t === "x" ? [leaf, twin] : [twin, leaf], w: leaf.w, d: leaf.d };
    leaf[m] = half; leaf.lock = false;
    return tidy(replaceChild(work, hit, node));
  }
  function remove(c, tree, id) {                              // take a box away; the neighbours use the room
    var work = clone(tree), hit = find(work, id);
    if (!hit.path.length) return freeSpace(c, tree.w, tree.d);
    var p = hit.path[hit.path.length - 1], n = p.node, w = n.w, d = n.d;
    n.k.splice(p.index, 1);
    if (resize(c, n, w, d)) return tidy(work);
    return setKind(c, tree, id, { kind: "gap" });                // no neighbour can grow that far: leave the space open
  }
  var CONTENT = ["kind", "label", "item", "length", "scoop"];
  function canBeBox(c, n) { return n.w >= c.min - EPS && n.d >= c.min - EPS && fitsPlate(c, n.w, n.d); }
  function swap(c, tree, a, b) {                                 // the contents change places, the boxes stay where they are
    var work = clone(tree), A = find(work, a).node, B = find(work, b).node, keep = {};
    CONTENT.forEach(function (f) { keep[f] = A[f]; A[f] = B[f]; B[f] = keep[f]; });
    [A, B].forEach(function (n) { if (n.kind === "gap") n.lock = false; });
    return [A, B].every(function (n) { return n.kind === "gap" || canBeBox(c, n); }) ? work : null;
  }
  function setKind(c, tree, id, content) {
    var work = clone(tree), n = find(work, id).node;
    CONTENT.forEach(function (f) { n[f] = content[f]; });
    if (n.kind === "gap") n.lock = false;
    return n.kind === "gap" || canBeBox(c, n) ? work : null;
  }
  function setProp(tree, id, name, value) { var work = clone(tree); find(work, id).node[name] = value; return work; }

  function resizeDrawer(c, tree) { var work = clone(tree); return resize(c, work, c.W, c.D) ? tidy(work) : null; }

  // the free box that suits a new thing best, or null
  function freeSpot(c, tree, kind, length) {
    var k = K.kinds[kind], best = null;
    leaves(tree).forEach(function (l) {
      if (l.kind !== "vrij") return;
      var w = l.w - c.E, d = l.d - c.E, hi = Math.max(w, d), lo = Math.min(w, d);
      var along = length ? length + 2 : (k.along ? k.along[0] : 0), across = k.across ? k.across[0] : 0;
      if (hi < along || lo < across) return;
      if (!best || w * d < best.area) best = { id: l.id, area: w * d };
    });
    return best && best.id;
  }

  // ------------------------------------------------------------------ RESULT for the generator
  function boxHeight(drawer, wanted) { return Math.min(wanted, drawer.h - S.top_clear); }
  function exportBoxes(c, tree) {
    var r = rects(c, tree), keys = {}, n = 0, out = { boxes: [], gaps: [] };
    function down(v) { return Math.floor(v * 10 + 1e-3) / 10; }
    r.boxes.forEach(function (b) {
      var o = { label: b.node.label || "", kind: b.node.kind, x: +(b.x + S.drawer_play / 2).toFixed(2), y: +(b.y + S.drawer_play / 2).toFixed(2), w: down(b.w - c.gap), d: down(b.d - c.gap) };
      if (b.node.kind === "gap") { delete o.label; delete o.kind; out.gaps.push(o); return; }
      o.scoop = !!b.node.scoop; o.length = b.node.length || 0;
      var sig = o.w + "x" + o.d + (o.scoop ? "s" : "");       // boxes with the same letter are identical
      if (!keys[sig]) { keys[sig] = letter(n); n++; }
      o.key = keys[sig]; out.boxes.push(o);
    });
    return out;
  }
  function letter(n) { return (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : "") + String.fromCharCode(65 + n % 26); }

  // Everything about one drawer in one file: the generator cuts `boxes`, the page can open it again with `items` and `tree`.
  function toConfig(state) {
    var c = context(state.drawer, state.material), e = exportBoxes(c, state.tree);
    return { product: "drawer-organizer", version: 1, name: state.name || "", options: {
      drawer: state.drawer, height: boxHeight(state.drawer, state.height), material: state.material,
      boxes: e.boxes, gaps: e.gaps, items: state.items, tree: state.tree, wantedHeight: state.height, leaveOpen: !!state.leaveOpen, manual: !!state.manual } };
  }

  // keep new ids clear of the ones in a layout that was opened from a file
  function adopt(tree) {
    (function walk(n) { var v = parseInt(String(n.id).slice(1), 10); if (v >= nextId) nextId = v + 1; if (n.t) n.k.forEach(walk); })(tree);
    return tree;
  }

  // A file can come from anywhere: is this a layout this page can work with?  -> "" or what is wrong (Dutch)
  function invalid(cfg) {
    function num(v, lo, hi) { return typeof v === "number" && isFinite(v) && v >= lo && v <= hi; }
    if (!cfg || cfg.product !== "drawer-organizer") return "Dit is geen bestand van de ladeverdeler.";
    if (cfg.version !== 1) return "Dit bestand komt van een andere versie van de ladeverdeler.";
    var o = cfg.options || {}, dr = o.drawer || {}, L = S.limits, ids = {}, items = {};
    if (!num(dr.w, L.w[0], L.w[1]) || !num(dr.d, L.d[0], L.d[1]) || !num(dr.h, L.h[0], L.h[1]) || !S.materials[o.material]) return "De maten van de lade in dit bestand kloppen niet.";
    if (!Array.isArray(o.items) || o.items.length > 60 || !o.items.every(function (i) {
      if (!i || typeof i.id !== "string" || items[i.id]) return false;
      items[i.id] = 1;
      return Object.prototype.hasOwnProperty.call(K.kinds, i.kind) && num(i.qty, 0, 40) && (!K.kinds[i.kind].length || num(i.length, 20, 600)) && (i.kind !== "eigen" || (num(i.w, 20, 590) && num(i.d, 20, 590)));
    })) return "De inhoud in dit bestand klopt niet.";
    var c = context(dr, o.material), n = 0;
    function near(a, b) { return Math.abs(a - b) < 1.5; }
    function ok(t, depth) {
      if (!t || depth > 30 || ++n > 400 || typeof t.id !== "string" || !/^n\d+$/.test(t.id) || ids[t.id] || !num(t.w, 0, 2000) || !num(t.d, 0, 2000)) return false;
      ids[t.id] = 1;
      if (t.t === undefined) return t.kind === "gap" || ((t.kind === "vrij" || Object.prototype.hasOwnProperty.call(K.kinds, t.kind)) && t.w > c.min - 1 && t.d > c.min - 1 && fitsPlate(c, t.w, t.d) && (!t.item || !!items[t.item]) && (!t.length || num(t.length, 0, 600)));
      if ((t.t !== "x" && t.t !== "y") || !Array.isArray(t.k) || !t.k.length || !t.k.every(function (k) { return ok(k, depth + 1); })) return false;
      return near(sum(t.k, function (k) { return k[dim(t.t)]; }), t[dim(t.t)]) && t.k.every(function (k) { return near(k[dim(other(t.t))], t[dim(other(t.t))]); });
    }
    if (!ok(o.tree, 0) || !near(o.tree.w, c.W) || !near(o.tree.d, c.D)) return "De indeling in dit bestand klopt niet.";
    return "";
  }

  return { invalid: invalid, tidy: tidy, context: context, plan: plan, rects: rects, find: find, leaves: leaves, check: check, moveDivider: moveDivider, setSize: setSize,
           split: split, remove: remove, swap: swap, setKind: setKind, setProp: setProp, resizeDrawer: resizeDrawer, freeSpot: freeSpot,
           exportBoxes: exportBoxes, toConfig: toConfig, boxHeight: boxHeight, fitsPlate: fitsPlate, adopt: adopt, clone: clone };
});

// Drawer organizer page: shows the layout, lets people change it, saves it.  All layout rules are in planner.js.
// This file runs on two pages: product-tools/drawer-organizer/configurator (for the maker, with save and open) and
// ladeverdeler.html on the website (with a request form).  A field that is not on the page is simply skipped.
// Change it in product-tools and copy it to the website, see the README there.
(function () {
  "use strict";
  var P = LadePlanner, S = LADE_SETTINGS, K = LADE_KINDS, NS = "http://www.w3.org/2000/svg", STORE = "creafluxe-ladeverdeler";
  var $ = function (id) { return document.getElementById(id); };
  var svg = $("drawer");
  if (!svg) return;
  function on(id, type, fn) { if ($(id)) $(id).addEventListener(type, fn); }
  function put(id, prop, value) { if ($(id)) $(id)[prop] = value; }

  // Everything that undo has to bring back is in `state`; the rest is only about this moment on the screen.
  var state = null, past = [], future = [];
  var selected = null, layouts = [], shown = 0, drag = null, template = "", swapFrom = null;

  function el(tag, attrs, kids) {                             // always text, never markup: names can come from a file
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) n.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function node(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function ctx() { return P.context(state.drawer, state.material); }
  function say(text, warning) { $("status").textContent = text || ""; $("status").className = "dl-note" + (warning ? " is-warning" : ""); }
  function leaf(id) { var h = id && P.find(state.tree, id); return h && !h.node.t ? h.node : null; }
  function mm(v) { return Math.round(v); }
  function itemOf(id) { return state.items.filter(function (i) { return i.id === id; })[0]; }
  function newItem(kind, qty) {
    var k = K.kinds[kind], n = 1;
    while (itemOf("i" + n)) n++;
    var it = { id: "i" + n, kind: kind, qty: qty == null ? 1 : qty, length: k.length || 0 };
    if (k.exact) { it.w = k.exact[0]; it.d = k.exact[1]; }
    return it;
  }

  // ------------------------------------------------------------------ undo, remember
  function remember() { past.push(JSON.stringify(state)); if (past.length > 100) past.shift(); future = []; }
  function step(from, to) {
    swapFrom = null;
    if (!from.length) return;
    to.push(JSON.stringify(state)); state = JSON.parse(from.pop());
    layouts = []; template = ""; say(""); if (!leaf(selected)) selected = null;
    render(true);
  }
  function memory() { return svg.getAttribute("data-store") === "session" ? sessionStorage : localStorage; }     // session: forgotten when the tab closes
  function store() { try { memory().setItem(STORE, JSON.stringify(P.toConfig(state))); } catch (e) { /* only a convenience */ } }

  // ------------------------------------------------------------------ the automatic layout
  function replan(why) {
    var locked = P.leaves(state.tree || { kind: "gap", w: 0, d: 0 }).filter(function (l) { return l.lock && l.kind !== "eigen" && (!l.item || itemOf(l.item)); });
    function run(l) { return P.plan({ drawer: state.drawer, material: state.material, items: state.items, locked: l, leaveOpen: state.leaveOpen }); }
    var r = run(locked), text = why || "", warning = false;
    if (locked.length && (!r.layouts.length || r.dropped.length)) {
      var loose = run([]);
      if (!r.layouts.length || loose.dropped.length < r.dropped.length) { r = loose; text = "De vastgezette maten pasten niet meer in de lade. Ik heb ze losgelaten."; warning = true; }
    }
    if (!r.layouts.length) { say("Hiervoor vind ik geen indeling. Kies minder of kleinere bakjes.", true); return; }
    layouts = r.layouts.map(function (l) { return l.tree; }); shown = 0;
    if (r.dropped.length) { text = "Dit past er niet meer bij: " + r.dropped.join(", ").toLowerCase() + ". Kies minder bakjes of een kortere maat."; warning = true; }
    else if (r.squeezed && !warning) text = (text ? text + " " : "") + "Het is krap: de bakjes zijn smaller dan ik zou kiezen.";
    show(0);
    say(text, warning);
  }
  function show(i) {
    var keep = {};                                            // the scoop belongs to a wish, so it survives another layout
    if (state.tree) P.leaves(state.tree).forEach(function (l) { if (l.scoop) keep[l.item || l.kind] = true; });
    var all = $("scoop-all").checked;
    shown = i; state.tree = P.clone(layouts[i]); state.manual = false; selected = null;
    P.leaves(state.tree).forEach(function (l) { if (l.kind !== "gap") l.scoop = all || !!l.scoop || !!keep[l.item || l.kind]; });
  }

  // a change of the wishes: everything again while the layout is still automatic, otherwise as little as possible
  function manualEdit(tree) {
    state.tree = tree; state.manual = true; layouts = [];
    state.items.forEach(function (i) { i.qty = P.leaves(tree).filter(function (l) { return l.item === i.id; }).length; });
    state.items = state.items.filter(function (i) { return i.qty > 0; });
  }
  function contentFor(it) { return { kind: it.kind, label: it.label || K.kinds[it.kind].label, item: it.id, length: it.length || 0, scoop: $("scoop-all").checked }; }

  function addWish(kind) {
    remember();
    var it = state.items.filter(function (i) { return i.kind === kind && kind !== "eigen"; })[0], label = K.kinds[kind].label;
    var fresh = !it;
    if (fresh) it = newItem(kind, 0);
    more(it, fresh, label);
  }
  function more(it, fresh, label) {
    if (state.manual) {
      var spot = it.kind !== "eigen" && P.freeSpot(ctx(), state.tree, it.kind, it.length);
      var next = spot && P.setKind(ctx(), state.tree, spot, contentFor(it));
      if (next) { if (fresh) state.items.push(it); it.qty += 1; manualEdit(next); selected = spot; say(label + " staat in een vrij bakje. Je eigen indeling is verder gelijk gebleven."); render(true); return; }
    }
    if (fresh) state.items.push(it);
    it.qty += 1;
    replan(state.manual ? "Er was geen vrij bakje dat groot genoeg is, dus ik heb de lade opnieuw ingedeeld. Met Ongedaan maken krijg je je eigen indeling terug." : "");
    render(true);
  }
  function fewer(it, all) {
    remember();
    if (state.manual) {
      var tree = state.tree, mine = P.leaves(tree).filter(function (l) { return l.item === it.id; });
      (all ? mine : mine.slice(-1)).forEach(function (l) { tree = P.setKind(ctx(), tree, l.id, { kind: "vrij", label: "Vrij bakje", item: null, length: 0, scoop: l.scoop }); });
      manualEdit(tree);
      state.items = state.items.filter(function (i) { return i !== it || i.qty > 0; });
      say("Het bakje is nu vrij. Je eigen indeling is verder gelijk gebleven.");
    } else {
      it.qty -= all ? it.qty : 1;
      state.items = state.items.filter(function (i) { return i.qty > 0; });
      replan();
    }
    render(true);
  }
  function setLength(it, v) {
    remember(); it.length = v;
    if (state.manual) { state.tree = P.clone(state.tree); P.leaves(state.tree).forEach(function (l) { if (l.item === it.id) l.length = v; }); say(""); }
    else replan();
    render(true);
  }
  function setDrawer(dim, v) {
    remember(); state.drawer[dim] = v;
    if (dim === "h") { render(true); return; }
    var fit = state.manual && P.resizeDrawer(ctx(), state.tree);
    if (fit) { state.tree = fit; say("Je eigen indeling is meegegroeid met de lade."); }
    else replan(state.manual ? "Je eigen indeling past niet in deze lade, dus ik heb ze opnieuw gemaakt." : "");
    render(true);
  }

  // ------------------------------------------------------------------ changing one box
  function edit(next, message, keep) {
    if (!next) { say(message || "Dat kan niet: een bakje zou te klein of te groot worden.", true); return; }
    remember(); manualEdit(next); if (!keep || !leaf(selected)) selected = null; say(""); render(true);
  }
  function sizeTo(id, t, inner) {
    var c = ctx(), l = leaf(id), r = P.setSize(c, state.tree, id, t, inner);
    remember();
    manualEdit(P.setProp(P.tidy(r.tree), id, "lock", true));
    var it = itemOf(l.item);
    if (it && it.kind === "eigen" && it.qty === 1) { var n = leaf(id); it.w = mm(n.w - c.E); it.d = mm(n.d - c.E); }
    if (Math.abs(r.reached - inner) > 0.6) say((t === "x" ? "Breder of smaller" : "Dieper of ondieper") + " dan " + mm(r.reached) + " mm gaat hier niet. Zet een ander bakje los of verwijder er een.", true);
    else say("De maat van dit bakje staat nu vast.");
    render(true);
  }

  function panel() {
    var box = $("panel"), l = leaf(selected);
    box.textContent = "";
    if (!l) {
      box.appendChild(el("p", { class: "hint", text: "Klik op een bakje om het aan te passen. Versleep een lijn tussen twee bakjes om ze groter of kleiner te maken. Sleep een bakje op een ander om ze te wisselen." }));
      return;
    }
    var c = ctx(), gap = l.kind === "gap", w = mm(l.w - (gap ? 0 : c.E)), d = mm(l.d - (gap ? 0 : c.E));
    box.appendChild(el("h2", { text: gap ? "Open ruimte" : l.label || "Bakje" }));
    var warn = P.check(c, l);
    if (warn.length) box.appendChild(el("ul", { class: "is-warning" }, warn.map(function (t) { return el("li", { text: t }); })));

    var pick = el("select", { id: "p-kind", onchange: function () {
      var v = pick.value, next;
      if (v === "vrij") next = { kind: "vrij", label: "Vrij bakje", item: null, length: 0, scoop: l.scoop };
      else if (v === "gap") next = { kind: "gap", label: "", item: null, length: 0 };
      else {
        var it = state.items.filter(function (i) { return i.kind === v; })[0], fresh = !it;
        if (fresh) it = newItem(v, 1);
        next = contentFor(it); next.scoop = l.scoop || next.scoop;
      }
      var tree = P.setKind(c, state.tree, l.id, next);
      if (!tree) { edit(null, "Deze ruimte is te klein voor een bakje."); return; }
      remember(); if (fresh) state.items.push(it); manualEdit(tree); say(""); render(true);
    } });
    fillKinds(pick, l.kind, true);
    var fields = [el("div", { class: "field" }, [el("label", { for: "p-kind", text: "Inhoud" }), pick])];
    if (!gap) {
      var name = el("input", { id: "p-name", type: "text", maxlength: 40, value: l.label || "", onchange: function () {
        remember(); state.tree = P.setProp(state.tree, l.id, "label", name.value.trim() || (K.kinds[l.kind] || {}).label || "Vrij bakje");
        var it = itemOf(l.item); if (it && it.qty === 1) it.label = leaf(l.id).label;
        render(true);
      } });
      fields.push(el("div", { class: "field" }, [el("label", { for: "p-name", text: "Naam" }), name]));
      [["x", "Breedte binnen", w, "p-w"], ["y", "Diepte binnen", d, "p-d"]].forEach(function (f) {
        var input = el("input", { id: f[3], type: "number", inputmode: "numeric", min: S.min_inner, value: f[2], onchange: function () {
          var v = parseFloat(input.value);
          if (!(v >= S.min_inner)) { input.value = f[2]; say("Een bakje is binnen minstens " + S.min_inner + " mm.", true); return; }
          if (v !== f[2]) sizeTo(l.id, f[0], v);
        } });
        fields.push(el("div", { class: "field" }, [el("label", { for: f[3], text: f[1] }), input]));
      });
    }
    box.appendChild(el("div", { class: "dl-grid" }, fields));
    if (!gap) {
      box.appendChild(el("div", { class: "dl-checks" }, [["lock", "Maat vastzetten"], ["scoop", "Uitsparing om het uit de lade te tillen"]].map(function (f) {
        var input = el("input", { type: "checkbox", id: "p-" + f[0], checked: !!l[f[0]], onchange: function () { remember(); state.tree = P.setProp(state.tree, l.id, f[0], input.checked); if (f[0] === "lock") state.manual = true; render(true); } });
        return el("div", { class: "dl-check" }, [input, el("label", { for: "p-" + f[0], text: f[1] })]);
      })));
    }
    box.appendChild(el("div", { class: "dl-buttons" }, [
      el("button", { type: "button", class: "btn btn-ghost", id: "p-splitx", text: "Splits naast elkaar", onclick: function () { edit(P.split(c, state.tree, l.id, "x"), "Dit bakje is te smal om te splitsen.", true); } }),
      el("button", { type: "button", class: "btn btn-ghost", id: "p-splity", text: "Splits achter elkaar", onclick: function () { edit(P.split(c, state.tree, l.id, "y"), "Dit bakje is te kort om te splitsen.", true); } }),
      el("button", { type: "button", class: "btn btn-ghost", id: "p-swap", text: "Wissel", onclick: function () { swapFrom = l.id; say("Kies nu het bakje waarmee je wil wisselen."); } }),
      el("button", { type: "button", class: "btn btn-ghost", id: "p-remove", text: gap ? "Vul met de buren" : "Verwijder", onclick: function () { edit(P.remove(c, state.tree, l.id)); } })
    ]));
  }

  // ------------------------------------------------------------------ drawing
  function text(g, x, y, size, str, cls, turn) {
    var t = node("text", { class: cls, x: x, y: y, "font-size": size, "dominant-baseline": "central" }, str);
    if (turn) t.setAttribute("transform", "rotate(-90 " + x + " " + y + ")");
    g.appendChild(t);
  }
  function drawBox(c, r, big) {                               // big: on a small screen the letters are drawn larger
    var b = r.node, gap = b.kind === "gap", x = r.x, y = r.y, w = r.w - c.gap, d = r.d - c.gap, T = c.T, iw = w - 2 * T, id = d - 2 * T;
    var warn = P.check(c, b), sel = b.id === selected;
    var g = node("g", { class: "box" + (sel ? " selected" : "") + (warn.length ? " warn" : "") + (b.kind === "vrij" ? " free" : "") + (drag && drag.over === b.id ? " target" : ""),
      "data-id": b.id, tabindex: 0, role: "button", "aria-pressed": sel ? "true" : "false",
      "aria-label": gap ? "Open ruimte, " + mm(r.w) + " bij " + mm(r.d) + " mm" : b.label + ", binnen " + mm(iw) + " bij " + mm(id) + " mm" + (b.lock ? ", maat vast" : "") + (warn.length ? ". " + warn.join(" ") : "") });
    if (gap) { g.appendChild(node("rect", { class: "open", x: x + 1.5, y: y + 1.5, width: Math.max(0, w - 3), height: Math.max(0, d - 3) })); }
    else {
      g.appendChild(node("rect", { class: "wood", x: x, y: y, width: w, height: d }));
      g.appendChild(node("rect", { class: "floor", x: x + T, y: y + T, width: iw, height: id }));
      var k = K.kinds[b.kind], along = Math.max(iw, id), lying = iw > id, L = b.length || 0, side = Math.min(iw, id);
      if (k && k.glyph !== "none" && along > L && side > 30 && (L || along > 70)) {
        var parts = LADE_GLYPHS[k.glyph](L || 60), s = L ? Math.min(1, side / 70) : Math.min(1.2, side / 80);
        var cx = x + w / 2, cy = y + d / 2 + (!lying ? Math.max(0, Math.min((id - L) / 2 - 6, 18)) : 0);
        if (!L) cy = y + d / 2 + Math.min(18, id / 6);
        var gl = node("g", { class: "glyph", transform: "translate(" + cx + " " + cy + ")" + (lying && L ? " rotate(90)" : "") + " scale(" + s + " " + (L ? 1 : s) + ")" });
        parts[0].forEach(function (p) { gl.appendChild(node("path", { class: "f", d: p })); });
        parts[1].forEach(function (p) { gl.appendChild(node("path", { d: p })); });
        g.appendChild(gl);
      }
      // name and inside size: across the box when that is readable, otherwise turned
      var name = b.label || "", dims = mm(iw) + " × " + mm(id), fit = function (room) { return Math.min(15 * big, room / (0.6 * Math.max(name.length, 7))); };
      var turn = fit(iw - 4) < 8.5 * big && id > iw, size = Math.max(6.5 * big, fit((turn ? id : iw) - 4));
      while (name.length > 3 && name.length * size * 0.56 > (turn ? id : iw)) name = name.slice(0, -2).trim() + "…";
      var small = Math.max(6.5 * big, Math.min(12 * big, size));
      if (turn && gl) gl.setAttribute("opacity", 0.5);         // the letters lie over the picture here
      if (turn) { text(g, x + T + size * 0.85, y + d / 2, size, name, "name", true); if (iw > size + small + 6) text(g, x + T + size * 1.3 + small, y + d / 2, small, dims, "name dims", true); }
      else { text(g, x + w / 2, y + T + size * 0.95, size, name, "name"); if (id > size + small + 8) text(g, x + w / 2, y + T + size * 1.5 + small, small, dims, "name dims"); }
      if (b.lock) {
        var lx = x + w - T - 8, ly = y + d - T - 8;
        g.appendChild(node("path", { class: "lock-arc", d: "M" + (lx - 3) + " " + (ly - 1) + "v-3a3 3 0 0 1 6 0v3" }));
        g.appendChild(node("rect", { class: "lock", x: lx - 5, y: ly - 1.5, width: 10, height: 7 }));
      }
    }
    g.appendChild(node("rect", { class: "edge", x: x + 1, y: y + 1, width: Math.max(0, w - 2), height: Math.max(0, d - 2) }));
    return g;
  }
  function drawDivider(r, scale) {
    var v = r.t === "x", hit = Math.max(12, 14 / scale), active = drag && drag.type === "line" && drag.parent === r.parent && drag.index === r.index;
    var kids = P.find(state.tree, r.parent).node.k;
    var g = node("g", { class: "divider " + r.t + (active ? " active" : ""), "data-parent": r.parent, "data-index": r.index, tabindex: 0, role: "separator",
      "aria-orientation": v ? "vertical" : "horizontal", "aria-valuenow": mm(kids[r.index][v ? "w" : "d"]), "aria-label": "Lijn tussen bakjes. Verschuif met de pijltjes." });
    var x = r.x - 0.25, y = r.y - 0.25, mid = r.length / 2;
    g.appendChild(v ? node("line", { class: "line", x1: x, x2: x, y1: y + 2, y2: y + r.length - 2 }) : node("line", { class: "line", y1: y, y2: y, x1: x + 2, x2: x + r.length - 2 }));
    g.appendChild(v ? node("rect", { class: "grip", x: x - 1.5, y: y + mid - 9, width: 3, height: 18 }) : node("rect", { class: "grip", x: x + mid - 9, y: y - 1.5, width: 18, height: 3 }));
    g.appendChild(v ? node("rect", { class: "hit", x: x - hit / 2, y: y, width: hit, height: r.length }) : node("rect", { class: "hit", x: x, y: y - hit / 2, width: r.length, height: hit }));
    return g;
  }
  function scaleNow() { var m = svg.getScreenCTM(); return m && m.a ? m.a : 1; }
  function draw() {
    var c = ctx(), W = state.drawer.w, D = state.drawer.d, r = P.rects(c, state.tree), focus = document.activeElement, back = null, rim = 12, play = S.drawer_play / 2;
    if (focus && svg.contains(focus)) back = focus.dataset.id ? '[data-id="' + focus.dataset.id + '"]' : '[data-parent="' + focus.dataset.parent + '"][data-index="' + focus.dataset.index + '"]';
    svg.setAttribute("viewBox", [-rim - 2, -rim - 2, W + 2 * rim + 4, D + rim + 52].join(" "));
    var scale = scaleNow();
    svg.textContent = "";
    svg.appendChild(node("rect", { class: "rim", x: -rim, y: -rim, width: W + 2 * rim, height: D + rim + 18 }));
    svg.appendChild(node("rect", { class: "ground", x: 0, y: 0, width: W, height: D }));
    svg.appendChild(node("rect", { class: "handle", x: W / 2 - 45, y: D + 6, width: 90, height: 6 }));
    text(svg, W / 2, D + 34, 13, "voorkant van de lade", "side");
    var layer = node("g", { transform: "translate(" + play + " " + play + ")" });
    r.boxes.forEach(function (b) { layer.appendChild(drawBox(c, b, Math.max(1, Math.min(1.7, 1 / scale)))); });
    r.dividers.forEach(function (d) { layer.appendChild(drawDivider(d, scale)); });
    svg.appendChild(layer);
    if (back) { var again = svg.querySelector(back); if (again) again.focus({ preventScroll: true }); }

    var e = P.exportBoxes(c, state.tree), H = P.boxHeight(state.drawer, state.height), sizes = {}, wood = 0;
    e.boxes.forEach(function (b) { sizes[b.key] = 1; wood += b.w * b.d + 2 * (b.w + b.d) * H; });
    $("facts").textContent = e.boxes.length + (e.boxes.length === 1 ? " bakje, " : " bakjes in ") + (e.boxes.length === 1 ? "" : Object.keys(sizes).length + (Object.keys(sizes).length === 1 ? " maat, " : " maten, ")) +
      "samen ongeveer " + (wood / 1e6).toFixed(2).replace(".", ",") + " m² hout. De maten in de tekening zijn binnenmaten in mm.";
  }

  // ------------------------------------------------------------------ the list and the other fields
  function fillKinds(select, value, forBox) {
    var groups = {};
    if (forBox) { select.appendChild(el("option", { value: "vrij", text: "Vrij bakje" })); select.appendChild(el("option", { value: "gap", text: "Open laten (geen bakje)" })); }
    else select.appendChild(el("option", { value: "", text: "Kies…" }));
    Object.keys(K.kinds).forEach(function (key) {
      var k = K.kinds[key];
      if (forBox && (key === "gelijk" || key === "eigen") && key !== value) return;
      if (!groups[k.group]) { groups[k.group] = el("optgroup", { label: k.group }); select.appendChild(groups[k.group]); }
      groups[k.group].appendChild(el("option", { value: key, text: k.label }));
    });
    select.value = value || "";
  }
  function number(input, lo, hi, use) {                       // a number field that puts the old value back when it cannot be used
    var old = input.value;
    input.addEventListener("change", function () {
      var v = Math.round(parseFloat(input.value));
      if (!(v >= lo && v <= hi)) { say("Kies een getal tussen " + lo + " en " + hi + " mm.", true); input.value = old; return; }
      if (String(v) !== old) use(v);
    });
  }
  function list() {
    var box = $("items"), focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : null;
    box.textContent = "";
    state.items.forEach(function (it) {
      var k = K.kinds[it.kind], name = it.label || k.label, size = el("div", { class: "dl-size" });
      function field(prop, label, lo, hi, use) {
        var i = el("input", { type: "number", inputmode: "numeric", id: "it-" + it.id + "-" + prop, value: it[prop], "aria-label": label + " van " + name.toLowerCase() + " in mm" });
        number(i, lo, hi, use); return i;
      }
      if (k.length) { size.appendChild(el("span", { text: "langste" })); size.appendChild(field("length", "Langste stuk", 40, 500, function (v) { setLength(it, v); })); size.appendChild(el("span", { text: "mm" })); }
      if (it.kind === "eigen") {
        var use = function (prop) { return function (v) { remember(); it[prop] = v; replan(state.manual ? "Voor de nieuwe maat heb ik de lade opnieuw ingedeeld." : ""); render(true); }; };
        size.appendChild(field("w", "Breedte", S.min_inner, 580, use("w"))); size.appendChild(el("span", { text: "×" })); size.appendChild(field("d", "Diepte", S.min_inner, 580, use("d")));
      }
      box.appendChild(el("div", { class: "dl-item" }, [
        el("strong", { text: name }), size,
        el("div", { class: "dl-qty", role: "group", "aria-label": "Aantal bakjes voor " + name.toLowerCase() }, [
          el("button", { type: "button", id: "it-" + it.id + "-less", "aria-label": "Eén minder", text: "−", onclick: function () { fewer(it); } }),
          el("span", { text: it.qty }),
          el("button", { type: "button", id: "it-" + it.id + "-more", "aria-label": "Eén meer", text: "+", onclick: function () { if (it.qty < 40) { remember(); more(it, false, name); } } })]),
        el("button", { type: "button", class: "dl-x", "aria-label": name + " weglaten", text: "×", onclick: function () { fewer(it, true); } })
      ]));
    });
    if (!state.items.length) box.appendChild(el("p", { class: "hint", text: "Nog niets gekozen. Neem een voorbeeld hierboven of voeg zelf iets toe." }));
    if (focus && $(focus)) $(focus).focus({ preventScroll: true });
  }
  function fileName() {
    var s = (state.name || "indeling").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return "lade-" + (s || "indeling") + ".json";
  }
  function render(all) {
    draw();
    if (!all) return;
    list(); panel(); store();
    [["d-w", "w"], ["d-d", "d"], ["d-h", "h"]].forEach(function (f) { if (document.activeElement !== $(f[0]) || $("drawer-error").hidden) $(f[0]).value = state.drawer[f[1]]; });
    Array.prototype.forEach.call($("templates").children, function (b) { b.setAttribute("aria-pressed", b.dataset.key === template ? "true" : "false"); });
    var H = P.boxHeight(state.drawer, state.height), m = S.materials[state.material];
    $("height").value = state.height; $("leave-open").checked = !!state.leaveOpen; put("name", "value", state.name); put("material", "value", state.material);
    $("height-hint").textContent = (H < state.height ? "Je lade is te laag: de bakjes worden " + H + " mm, zo blijft er boven " + S.top_clear + " mm vrij. " : "") + "Binnen blijft er " + mm(H - S.foot - m.T) + " mm hoogte over.";
    put("material-note", "textContent", !m.tested ? "Dit materiaal is nog niet getest. Snij eerst een passtrip en één klein bakje." : m.fit_confirmed ? "" : "Getest om te snijden. De speling in de verbindingen is nog niet bevestigd: snij eerst één klein bakje.");
    put("command", "textContent", "python generate.py --config pad\\naar\\" + fileName());
    $("undo").disabled = !past.length; $("redo").disabled = !future.length;
    $("next").disabled = !state.items.length || (!state.manual && layouts.length === 1);
    var boxes = P.leaves(state.tree).filter(function (l) { return l.kind !== "gap"; });
    $("scoop-all").checked = boxes.length > 0 && boxes.every(function (l) { return l.scoop; });
  }

  // ------------------------------------------------------------------ dragging
  function point(e) { var p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: p.x - S.drawer_play / 2, y: p.y - S.drawer_play / 2 }; }
  function boxAt(p) { var hit = P.rects(ctx(), state.tree).boxes.filter(function (r) { return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.d; })[0]; return hit && hit.node.id; }

  svg.addEventListener("pointerdown", function (e) {
    if (e.button || drag) return;
    var line = e.target.closest(".divider"), box = e.target.closest(".box"), at = point(e);
    if (line) {
      var parent = line.dataset.parent, index = +line.dataset.index, r = P.rects(ctx(), state.tree).dividers.filter(function (d) { return d.parent === parent && d.index === index; })[0];
      drag = { type: "line", id: e.pointerId, parent: parent, index: index, t: r.t, from: r[r.t], start: at[r.t], tree: state.tree, before: JSON.stringify(state) };
      // the other lines in the same direction pull a little, so boxes line up without measuring
      drag.lines = P.rects(ctx(), state.tree).dividers.filter(function (d) { return d.t === r.t && Math.abs(d[r.t] - r[r.t]) > 1; }).map(function (d) { return d[r.t]; });
      svg.setPointerCapture(e.pointerId); e.preventDefault(); draw();
    } else if (box) drag = { type: "box", id: e.pointerId, box: box.dataset.id, x: e.clientX, y: e.clientY, moved: false };
  });
  svg.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var at = point(e);
    if (drag.type === "line") {
      var pos = drag.from + at[drag.t] - drag.start, near = drag.lines.filter(function (l) { return Math.abs(l - pos) < 4; }).sort(function (a, b) { return Math.abs(a - pos) - Math.abs(b - pos); })[0];
      var amount = near !== undefined ? near - drag.from : Math.round(pos - drag.from), r = P.moveDivider(ctx(), drag.tree, drag.parent, drag.index, amount);
      state.tree = r.tree; drag.done = r.done;
      say(Math.abs(r.done - amount) > 1 ? "Verder gaat niet: een bakje staat vast, of wordt te klein of te groot voor de laser." : near !== undefined && Math.abs(r.done) > 0.5 ? "Op één lijn met een ander bakje." : "");
      draw();
    } else {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add("dragging"); }
      var over = boxAt(at); over = over !== drag.box ? over : null;
      if (over !== drag.over) { drag.over = over; draw(); }
    }
  });
  function drop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null; svg.classList.remove("dragging");
    if (d.type === "line") {
      if (e.type === "pointercancel" || !d.done || Math.abs(d.done) < 0.5) { state.tree = d.tree; render(true); return; }
      past.push(d.before); future = []; manualEdit(P.tidy(P.clone(state.tree))); if (!leaf(selected)) selected = null; render(true);
    } else if (e.type === "pointercancel") draw();
    else if (!d.moved) choose(d.box);
    else if (d.over) { var keep = d.over; edit(P.swap(ctx(), state.tree, d.box, d.over), "Wisselen gaat hier niet: de open ruimte is te klein voor een bakje."); if (leaf(keep)) { selected = keep; render(true); } }
    else draw();
  }
  svg.addEventListener("pointerup", drop);
  svg.addEventListener("pointercancel", drop);
  function choose(id) {
    if (swapFrom && leaf(swapFrom) && swapFrom !== id) {
      var from = swapFrom; swapFrom = null;
      edit(P.swap(ctx(), state.tree, from, id), "Wisselen gaat hier niet: de open ruimte is te klein voor een bakje.", true); selected = id; render(true); return;
    }
    swapFrom = null; selected = selected === id ? null : id; say(""); render(true);
    if (selected && $("panel").scrollIntoView) $("panel").scrollIntoView({ block: "nearest" });
  }
  svg.addEventListener("keydown", function (e) {
    var t = e.target.closest("[data-id], [data-parent]");
    if (!t) return;
    if (t.dataset.id) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(t.dataset.id); } return; }
    var keys = t.classList.contains("x") ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 }, move = keys[e.key];
    if (!move) return;
    e.preventDefault();
    var r = P.moveDivider(ctx(), state.tree, t.dataset.parent, +t.dataset.index, move * (e.shiftKey ? 10 : 1));
    if (Math.abs(r.done) < 0.05) { say("Verder gaat niet: een bakje staat vast, of wordt te klein of te groot voor de laser.", true); return; }
    remember(); manualEdit(P.tidy(r.tree)); say(""); render(true);
  });

  // ------------------------------------------------------------------ buttons and fields
  on("auto", "click", function () { remember(); replan(P.leaves(state.tree).some(function (l) { return l.lock && l.kind !== "eigen"; }) ? "Vastgezette bakjes houden hun maat." : ""); render(true); });
  on("next", "click", function () {
    remember();
    if (state.manual || !layouts.length) { replan(); render(true); return; }
    show((shown + 1) % layouts.length); say("Voorstel " + (shown + 1) + " van " + layouts.length + "."); render(true);
  });
  on("undo", "click", function () { step(past, future); });
  on("redo", "click", function () { step(future, past); });
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (k === "z") { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); }
    if (k === "y") { e.preventDefault(); step(future, past); }
  });

  var errors = {};
  [["d-w", "w", "De breedte"], ["d-d", "d", "De diepte"], ["d-h", "h", "De hoogte"]].forEach(function (f) {
    $(f[0]).addEventListener("change", function () {
      var lim = S.limits[f[1]], v = parseFloat($(f[0]).value), cm = v < lim[0] && v * 10 >= lim[0] && v * 10 <= lim[1];
      if (cm) v *= 10;                                        // somebody measured in centimetres
      v = Math.round(v);
      var bad = !(v >= lim[0] && v <= lim[1]);
      errors[f[1]] = bad ? f[2] + " kan van " + lim[0] + " tot " + lim[1] + " mm." : "";
      $(f[0]).setAttribute("aria-invalid", bad ? "true" : "false");
      var text = ["w", "d", "h"].map(function (k) { return errors[k]; }).filter(Boolean).join(" ");
      $("drawer-error").textContent = text; $("drawer-error").hidden = !text;
      if (bad || v === state.drawer[f[1]]) { if (!bad) $(f[0]).value = v; return; }
      setDrawer(f[1], v);
      if (cm) say("Ik las " + v / 10 + " cm als " + v + " mm.");
    });
  });
  on("add-kind", "change", function () { var v = $("add-kind").value; $("add-kind").value = ""; if (v) addWish(v); });
  on("leave-open", "change", function () {
    remember(); state.leaveOpen = $("leave-open").checked;
    if (state.manual) {                                       // keep the layout, only free boxes and open space change
      var c = ctx();
      P.leaves(state.tree).forEach(function (l) {
        if (state.leaveOpen && l.kind === "vrij" && !l.lock) state.tree = P.setKind(c, state.tree, l.id, { kind: "gap" });
        if (!state.leaveOpen && l.kind === "gap") state.tree = P.setKind(c, state.tree, l.id, { kind: "vrij", label: "Vrij bakje", item: null, length: 0 }) || state.tree;
      });
    } else replan();
    if (!leaf(selected)) selected = null;
    render(true);
  });
  on("height", "change", function () {
    var v = Math.round(parseFloat($("height").value)), lim = S.limits.height;
    if (!(v >= lim[0] && v <= lim[1])) { $("height").value = state.height; $("height-hint").textContent = "Kies een hoogte van " + lim[0] + " tot " + lim[1] + " mm."; return; }
    remember(); state.height = v; render(true);
  });
  on("scoop-all", "change", function () {
    remember(); var on = $("scoop-all").checked;
    state.tree = P.clone(state.tree); P.leaves(state.tree).forEach(function (l) { if (l.kind !== "gap") l.scoop = on; });
    render(true);
  });
  on("material", "change", function () {
    remember(); state.material = $("material").value;
    if (!state.manual) replan(); else { var fit = P.resizeDrawer(ctx(), state.tree); if (fit) state.tree = fit; else replan("Met dit materiaal paste je indeling niet meer, dus ik heb ze opnieuw gemaakt."); }
    render(true);
  });
  on("name", "change", function () { state.name = $("name").value.trim(); render(true); });

  function saved(t, warning) { $("save-status").textContent = t; $("save-status").className = "dl-note" + (warning ? " is-warning" : ""); }
  on("save", "click", function () {
    var short = P.leaves(state.tree).filter(function (l) { return P.check(ctx(), l).length; });
    if (!P.exportBoxes(ctx(), state.tree).boxes.length) { saved("Er staat nog geen bakje in de lade.", true); return; }
    var url = URL.createObjectURL(new Blob([JSON.stringify(P.toConfig(state), null, 1)], { type: "application/json" }));
    var a = el("a", { href: url, download: fileName() }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    saved("Bewaard als " + fileName() + "." + (short.length ? " Let op: kijk nog eens naar " + short.map(function (l) { return l.label.toLowerCase(); }).join(", ") + "." : ""), short.length > 0);
  });
  on("copy", "click", function () {
    var c = ctx(), e = P.exportBoxes(c, state.tree), H = P.boxHeight(state.drawer, state.height), d = state.drawer;
    var lines = ["Ladeverdeler" + (state.name ? ": " + state.name : ""), "Lade binnen: " + d.w + " × " + d.d + " × " + d.h + " mm", "Bakjes: " + e.boxes.length + ", " + H + " mm hoog, " + S.materials[state.material].label, ""];
    e.boxes.forEach(function (b) { lines.push("- " + b.label + ": binnen " + mm(b.w - 2 * c.T) + " × " + mm(b.d - 2 * c.T) + " mm" + (b.scoop ? ", met uitsparing" : "")); });
    var textOut = lines.join("\n");
    function fallback() { var t = el("textarea", {}); t.value = textOut; document.body.appendChild(t); t.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (x) { ok = false; } t.remove(); saved(ok ? "Overzicht gekopieerd." : "Kopiëren lukt niet in deze browser.", !ok); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(textOut).then(function () { saved("Overzicht gekopieerd."); }, fallback); else fallback();
  });
  function load(cfg) {
    var o = cfg.options;
    return { name: String(cfg.name || "").slice(0, 60), drawer: { w: o.drawer.w, d: o.drawer.d, h: o.drawer.h }, material: o.material,
      height: o.wantedHeight >= S.limits.height[0] && o.wantedHeight <= S.limits.height[1] ? o.wantedHeight : S.default_height,
      items: o.items.map(function (i) { return { id: i.id, kind: i.kind, qty: i.qty, length: i.length || 0, w: i.w, d: i.d, label: i.label ? String(i.label).slice(0, 40) : undefined }; }),
      tree: P.adopt(cleanTree(o.tree)), leaveOpen: !!o.leaveOpen, manual: !!o.manual };
  }
  function cleanTree(n) {
    if (n.t) return { id: n.id, t: n.t, w: n.w, d: n.d, k: n.k.map(cleanTree) };
    if (n.kind === "gap") return { id: n.id, kind: "gap", w: n.w, d: n.d };
    return { id: n.id, kind: n.kind, label: String(n.label || "").slice(0, 40), item: n.item || null, length: n.length || 0, lock: !!n.lock, scoop: !!n.scoop, w: n.w, d: n.d };
  }
  on("open", "click", function () { $("file").click(); });
  on("file", "change", function () {
    var f = $("file").files[0]; $("file").value = "";
    if (!f) return;
    f.text().then(function (t) {
      var cfg; try { cfg = JSON.parse(t); } catch (e) { cfg = null; }
      var wrong = P.invalid(cfg);
      if (wrong) { saved(wrong, true); return; }
      remember(); state = load(cfg); layouts = []; selected = null; template = ""; say(""); render(true); saved(f.name + " is geopend.");
    }, function () { saved("Dit bestand kan ik niet lezen.", true); });
  });

  // ------------------------------------------------------------------ start
  function useTemplate(key) {
    template = key;
    state.items = []; state.tree = null; state.manual = false;
    K.templates[key].items.forEach(function (e) { state.items.push(newItem(e[0], e[1])); });
    replan();
  }
  Object.keys(K.templates).forEach(function (key) {
    var t = K.templates[key];
    $("templates").appendChild(el("button", { type: "button", "data-key": key, onclick: function () { remember(); useTemplate(key); render(true); } }, [document.createTextNode(t.label), el("small", { text: t.hint })]));
  });
  if ($("material")) Object.keys(S.materials).forEach(function (m) { $("material").appendChild(el("option", { value: m, text: S.materials[m].label })); });
  fillKinds($("add-kind"));

  state = { name: "", drawer: { w: 540, d: 480, h: 90 }, height: S.default_height, material: S.default_material, items: [], tree: null, leaveOpen: false, manual: false };
  var old = null;
  try { old = JSON.parse(memory().getItem(STORE)); } catch (e) { old = null; }
  if (old && !P.invalid(old)) state = load(old); else useTemplate("keuken");
  render(true);
  window.addEventListener("resize", draw);

  // for the request form on the website
  window.CreafluxeDrawer = {
    config: function () { return P.toConfig(state); },
    problem: function () {
      if ($("drawer-error") && !$("drawer-error").hidden) return "Kijk de maten van de lade na.";
      return P.exportBoxes(ctx(), state.tree).boxes.length ? "" : "Er staat nog geen bakje in de lade.";
    }
  };
})();

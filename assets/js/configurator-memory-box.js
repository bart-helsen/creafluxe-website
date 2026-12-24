// Memory box configurator (herinneringsdoos.html).
//
// The customer's choices become one JSON object, sent with the form as
// "configuration". The admin app stores it on the request, and the generator
// in product-tools/memory-box reads exactly this shape (generate.py --config).
// Keep the three in step: see creafluxe-admin/src/lib/product-config.ts.
// "artworkMode": "vector" or "photo" (grey tones as fine dots) for the customer's own picture; null without artwork.
// "lidSide": where a sliding lid opens to / where the hinge sits ("front", "back", "left" or
// "right", seen from the front of the box); null for the lift lid.
// "style": "classic" (the box with a lid) or "book" (looks like a closed hardcover book). A book has no "lid", no
// "feet" and no photo window; its "lidSide" is the side of the spine ("left" = a book lying in front of you).
// "lock" (book only): what keeps the book shut - "elastic" (default), "strap" or "none"; generator: BOOK_LOCK in
// clothbook.py.
(function () {
  "use strict";

  var form = document.getElementById("config-form");
  if (!form) return;
  // "?v=6" of this script (tools/build.py), passed on to the 3D module so a new version is fetched as well.
  var assetVersion = document.currentScript ? new URL(document.currentScript.src).search : "";

  // Same limits as the admin schema (tested in the generator at every corner).
  var LIMITS = { w: [120, 340], d: [100, 250], h: [50, 150] };
  var T = 3;                 // material thickness used for the preview and the checks
  var MIN_COMPARTMENT = 15;  // mm, the generator refuses narrower compartments
  // The inside must be this much bigger than a photo window, or the window runs into the
  // border and leaves no room for the name (the generator sits it 35% from the back).
  var PHOTO_MARGIN = { w: 30, d: 63 };
  var LID_OVERHANG = 4, LID_RADIUS = 6, BORDER_INSET = 12, RAIL_IN = 4.5;
  // Book (generator: clothbook.py, 4 mm basswood): flat covers and a flat spine, joined by one strip of cloth. The covers
  // stick out BOOK.square past the pages; the gap between front cover and spine is the hinge; a ribbon (trim) lies over
  // the edge of the cloth. Same numbers as BOOK in memory-box-3d.js and as generator/config.py (CLOTH_*, HINGE_GAP, CLASP_*).
  var BOOK = { t: 4, square: 4, gap: 3, lap: 30, trim: 12, corner: 2, button: [10, 17], fromEdge: 26, strapW: 16, strapTail: 14 };
  var SPINE_WORDS = { left: "links", right: "rechts", back: "achteraan", front: "vooraan" };
  var LOCK_NAMES = { elastic: "elastiek", strap: "leren riempje", none: "geen sluiting" };
  // The strap needs a cover this deep (inside size from the spine to the front edge, mm), or it leaves no room for the
  // name. Same as MB_STRAP_MIN in php/memory-box.php.
  var STRAP_MIN = 150;

  var $ = function (id) { return document.getElementById(id); };
  var radio = function (name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : null; };
  var svg = $("preview-svg");
  var view = "3d";          // falls back to "lid" when 3D is not available
  var viewer = null;        // the 3D view (assets/js/memory-box-3d.js), once loaded
  var artworkUrl = null;    // the customer's picture as a data URL (also used in the 3D lid)

  // ---------------------------------------------------------------- state

  function innerSize() {
    var preset = radio("size");
    if (preset && preset !== "custom") {
      var p = preset.split("x").map(Number);
      return { w: p[0], d: p[1], h: p[2] };
    }
    var clamp = function (v, lim) { v = Math.round(Number(v)); return isNaN(v) ? lim[0] : Math.min(lim[1], Math.max(lim[0], v)); };
    return { w: clamp($("c-w").value, LIMITS.w), d: clamp($("c-d").value, LIMITS.d), h: clamp($("c-h").value, LIMITS.h) };
  }

  function fractions(n) {
    var out = [];
    for (var k = 1; k < n; k++) out.push(Math.round((k / n) * 10000) / 10000);
    return out;
  }

  // Narrowest compartment for n evenly spaced compartments over `size` mm.
  function thickness() { return isBook() ? BOOK.t : T; }
  function compartmentWidth(size, n) { return size / n - thickness(); }

  // A sliding lid rides on two liners inside two opposite walls: the walls next to the open side
  // (front / back: the side walls, so the width shrinks; left / right: the front and back walls, so the depth shrinks).
  function slideAlongWidth(lid, side) { return lid === "slide" && (side === "front" || side === "back"); }
  function slideAlongDepth(lid, side) { return lid === "slide" && (side === "left" || side === "right"); }
  function usableWidth(inner, lid, side) { return slideAlongWidth(lid, side) ? inner.w - 2 * T : inner.w; }
  function usableDepth(inner, lid, side) { return slideAlongDepth(lid, side) ? inner.d - 2 * T : inner.d; }

  function isBook() { return radio("style") === "book"; }

  // Sizes (mm) of the front cover of a book, measured from its front edge (the side opposite the spine) towards the spine.
  // Same rules as clothbook.py: on a small cover the cloth is narrower and the button sits closer to the edge.
  function bookCover(inner, side, lock) {
    var sideways = side === "left" || side === "right";
    var W = sideways ? inner.d : inner.w, D = sideways ? inner.w : inner.d;
    var along = W + 2 * BOOK.t + 2 * BOOK.square, deep = D + BOOK.t - BOOK.gap + BOOK.square;
    var lap = Math.min(BOOK.lap, Math.round(0.2 * deep));
    var button = lock === "elastic" ? Math.min(BOOK.fromEdge, Math.max(16, 0.12 * deep)) : BOOK.fromEdge;
    return {
      along: along, deep: deep, total: D + 2 * BOOK.t + BOOK.square, lap: lap, button: button,
      wood: deep - lap - BOOK.trim / 2 - 1,                       // up to here the wood shows
      clear: lock === "elastic" ? button + BOOK.button[1] / 2 + 2.5 : lock === "strap" ? button + BOOK.button[0] / 2 + BOOK.strapTail + 2 : 0
    };
  }
  function strapFits(inner, side) { return (side === "left" || side === "right" ? inner.w : inner.d) >= STRAP_MIN; }

  function dividerChoice() {
    return { dividers: fractions(Number($("c-div-x").value)), dividersY: fractions(Number($("c-div-y").value)) };
  }

  // Where the lid opens (sliding lid) or where the hinge sits (hinge); null for the lift lid.
  // Book: the side of the spine.
  function lidSide(lid) {
    if (isBook()) return radio("spine-side") || "left";
    if (lid === "slide") return radio("slide-side") || "front";
    if (lid === "hinge") return radio("hinge-side") || "back";
    return null;
  }

  function photoSize() {
    var p = $("c-photo").value.split("x").map(Number);
    return { w: p[0], h: p[1] };
  }

  function photoFits(p, inner) { return p.w <= inner.w - PHOTO_MARGIN.w && p.h <= inner.d - PHOTO_MARGIN.d; }

  // An SVG is drawn shapes, so it can only be engraved as a drawing.
  function isSvg(file) { return !!file && /\.svgz?$/i.test(file.name); }
  function artworkMode(file) { return isSvg(file) ? "vector" : radio("artwork-mode") || "vector"; }

  function readConfig() {
    var inner = innerSize();
    var lid = radio("lid");
    var motif = radio("motif");
    var file = $("c-artwork").files[0];
    var qty = Math.min(50, Math.max(1, Math.round(Number($("f-quantity").value) || 1)));
    var book = isBook();
    var c = {
      product: "memory-box",
      version: 1,
      quantity: qty,
      options: {
        style: book ? "book" : "classic",
        lid: lid,
        lidSide: lidSide(lid),
        inner: inner,
        dividers: fractions(Number($("c-div-x").value)),
        dividersY: fractions(Number($("c-div-y").value)),
        feet: radio("feet"),
        border: $("c-border").value,
        ornament: motif === "ornament" ? $("c-ornament").value : "none",
        name: $("c-name").value.trim(),
        date: $("c-date").value.trim(),
        photoWindow: motif === "photo" ? photoSize() : null,
        artwork: motif === "artwork" && file ? file.name : null,
        // How the artwork is engraved: "vector" = solid shapes (logo, drawing), "photo" = grey tones as fine dots.
        artworkMode: motif === "artwork" && file ? artworkMode(file) : null,
        lock: radio("lock") || "elastic"
      }
    };
    // A book has no lid type, no feet and no photo window; only a book has a lock.
    if (book) { delete c.options.lid; delete c.options.feet; c.options.photoWindow = null; }
    else delete c.options.lock;
    return c;
  }

  // ------------------------------------------------- keep choices valid

  function syncControls() {
    var inner = innerSize();
    var book = isBook();
    var lid = book ? null : radio("lid");
    $("custom-size").hidden = radio("size") !== "custom";
    $("classic-lid-fields").hidden = book;
    $("spine-side-field").hidden = !book;
    $("lock-field").hidden = !book;
    $("lid-step-title").textContent = book ? "Rug en sluiting" : "Deksel";
    $("engrave-step-title").textContent = book ? "Op de kaft" : "Op het deksel";
    $("tab-lid").textContent = book ? "Kaft" : "Deksel";
    $("spine-name-hint").hidden = !book;
    $("slide-side-field").hidden = lid !== "slide";
    $("hinge-side-field").hidden = lid !== "hinge";

    var side = lidSide(lid);
    // Book: the strap needs a deep enough cover.
    var strap = form.querySelector('input[name="lock"][value="strap"]');
    strap.disabled = book && !strapFits(inner, side);
    if (book && strap.disabled && strap.checked) form.querySelector('input[name="lock"][value="elastic"]').checked = true;
    $("lock-hint").hidden = !(book && strap.disabled);
    $("lock-hint").textContent = book && strap.disabled
      ? "Een leren riempje past enkel als het boek van de rug tot de voorrand binnenin minstens " + STRAP_MIN + " mm is." : "";

    // Photo window: lift lid only (not on the book).
    var photoInput = form.querySelector('input[name="motif"][value="photo"]');
    $("motif-photo-wrap").hidden = book;
    photoInput.disabled = lid !== "lift";
    if (photoInput.disabled && photoInput.checked) form.querySelector('input[name="motif"][value="ornament"]').checked = true;
    $("motif-photo-wrap").title = photoInput.disabled ? "Enkel bij het opliggende deksel" : "";

    // Photo sizes that do not fit this box.
    var photoSel = $("c-photo");
    Array.prototype.forEach.call(photoSel.options, function (o) {
      var p = o.value.split("x").map(Number);
      o.disabled = !photoFits({ w: p[0], h: p[1] }, inner);
    });
    if (photoSel.selectedOptions[0] && photoSel.selectedOptions[0].disabled) {
      var ok = Array.prototype.filter.call(photoSel.options, function (o) { return !o.disabled; });
      if (ok.length) photoSel.value = ok[ok.length - 1].value;
      else form.querySelector('input[name="motif"][value="ornament"]').checked = true;
    }
    if (!Array.prototype.some.call(photoSel.options, function (o) { return !o.disabled; })) photoInput.disabled = true;

    var motif = radio("motif");
    $("ornament-field").hidden = motif !== "ornament";
    $("artwork-field").hidden = motif !== "artwork";
    $("artwork-mode-field").hidden = motif !== "artwork";
    var svgFile = isSvg($("c-artwork").files[0]);
    var photoMode = form.querySelector('input[name="artwork-mode"][value="photo"]');
    photoMode.disabled = svgFile;
    if (svgFile) form.querySelector('input[name="artwork-mode"][value="vector"]').checked = true;
    $("artwork-mode-photo-wrap").title = svgFile ? "Een SVG kan enkel als tekening" : "";
    $("photo-field").hidden = motif !== "photo";
    $("c-artwork").disabled = motif !== "artwork";   // only sent when chosen

    // Compartments that would be too narrow.
    var hint = [];
    [["c-div-x", usableWidth(inner, lid, side)], ["c-div-y", usableDepth(inner, lid, side)]].forEach(function (pair) {
      var sel = $(pair[0]);
      Array.prototype.forEach.call(sel.options, function (o) {
        o.disabled = compartmentWidth(pair[1], Number(o.value)) < MIN_COMPARTMENT;
      });
      while (sel.selectedOptions[0].disabled && sel.selectedIndex > 0) sel.selectedIndex -= 1;
    });
    var nx = Number($("c-div-x").value), ny = Number($("c-div-y").value);
    if (nx * ny > 1) {
      hint.push("Elk vak is binnenin ongeveer " + Math.floor(compartmentWidth(usableWidth(inner, lid, side), nx) + (nx === 1 ? thickness() : 0)) +
        " × " + Math.floor(compartmentWidth(usableDepth(inner, lid, side), ny) + (ny === 1 ? thickness() : 0)) + " mm.");
      if (nx > 1 && ny > 1) hint.push("De tussenschotten worden in elkaar geschoven.");
    }
    if (slideAlongWidth(lid, side)) hint.push("Bij een schuifdeksel is de doos binnenin 6 mm smaller (de geleiders).");
    if (slideAlongDepth(lid, side)) hint.push("Bij een schuifdeksel is de doos binnenin 6 mm minder diep (de geleiders).");
    $("div-hint").textContent = hint.join(" ");
  }

  // --------------------------------------------------------- preview

  var NS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  }
  var f1 = function (v) { return Math.round(v * 10) / 10; };

  function heartPath(cx, cy, s) {
    // s = width; point at the bottom
    var r = s / 4;
    return "M" + f1(cx) + " " + f1(cy + s * 0.42) +
      " C" + f1(cx - s * 0.62) + " " + f1(cy + s * 0.02) + " " + f1(cx - s * 0.5) + " " + f1(cy - s * 0.42) + " " + f1(cx - r) + " " + f1(cy - s * 0.36) +
      " C" + f1(cx - s * 0.08) + " " + f1(cy - s * 0.33) + " " + f1(cx) + " " + f1(cy - s * 0.2) + " " + f1(cx) + " " + f1(cy - s * 0.12) +
      " C" + f1(cx) + " " + f1(cy - s * 0.2) + " " + f1(cx + s * 0.08) + " " + f1(cy - s * 0.33) + " " + f1(cx + r) + " " + f1(cy - s * 0.36) +
      " C" + f1(cx + s * 0.5) + " " + f1(cy - s * 0.42) + " " + f1(cx + s * 0.62) + " " + f1(cy + s * 0.02) + " " + f1(cx) + " " + f1(cy + s * 0.42) + " Z";
  }

  function starPath(cx, cy, s) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var r = i % 2 ? s * 0.22 : s * 0.5;
      var a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(f1(cx + r * Math.cos(a)) + " " + f1(cy + r * Math.sin(a)));
    }
    return "M" + pts.join(" L") + " Z";
  }

  // Points every ~step along the rectangle (x0,y0)-(x1,y1), corners included.
  function perimeterPoints(x0, y0, x1, y1, step) {
    var pts = [];
    var side = function (ax, ay, bx, by) {
      var len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / step));
      for (var i = 0; i < n; i++) pts.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, Math.atan2(by - ay, bx - ax)]);
    };
    side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
    return pts;
  }

  function drawBorder(kind, x0, y0, x1, y1, k) {
    var g = el("g", {});
    if (kind === "none") return;
    el("rect", { x: x0 - 3 * k, y: y0 - 3 * k, width: x1 - x0 + 6 * k, height: y1 - y0 + 6 * k, class: "engrave", "stroke-width": 0.6 }, g);
    if (kind === "double") {
      el("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, class: "engrave" }, g);
      el("rect", { x: x0 + 3 * k, y: y0 + 3 * k, width: x1 - x0 - 6 * k, height: y1 - y0 - 6 * k, class: "engrave" }, g);
    } else if (kind === "dots") {
      perimeterPoints(x0, y0, x1, y1, 8 * k).forEach(function (p) { el("circle", { cx: f1(p[0]), cy: f1(p[1]), r: f1(1.6 * k), class: "engrave-fill" }, g); });
    } else if (kind === "hearts") {
      perimeterPoints(x0, y0, x1, y1, 14 * k).forEach(function (p) { el("path", { d: heartPath(p[0], p[1], 7 * k), class: "engrave" }, g); });
    } else if (kind === "stars") {
      perimeterPoints(x0, y0, x1, y1, 14 * k).forEach(function (p) { el("path", { d: starPath(p[0], p[1], 8 * k), class: "engrave" }, g); });
    } else if (kind === "scallop") {
      var d = "", pts = perimeterPoints(x0, y0, x1, y1, 10 * k);
      pts.forEach(function (p, i) {
        var q = pts[(i + 1) % pts.length];
        d += (i ? " " : "M" + f1(p[0]) + " " + f1(p[1])) + " A" + f1(5 * k) + " " + f1(5 * k) + " 0 0 1 " + f1(q[0]) + " " + f1(q[1]);
      });
      el("path", { d: d, class: "engrave" }, g);
    } else if (kind === "vine") {
      var pv = perimeterPoints(x0, y0, x1, y1, 6 * k), dv = "";
      pv.forEach(function (p, i) {
        var a = p[2] + Math.PI / 2, off = (i % 2 ? 1.6 : -1.6) * k;
        dv += (i ? " L" : "M") + f1(p[0] + off * Math.cos(a)) + " " + f1(p[1] + off * Math.sin(a));
        if (i % 3 === 0) {
          var lx = p[0] + off * 2.6 * Math.cos(a), ly = p[1] + off * 2.6 * Math.sin(a);
          el("ellipse", { cx: f1(lx), cy: f1(ly), rx: f1(2.4 * k), ry: f1(1.1 * k), class: "engrave-fill", transform: "rotate(" + f1((p[2] * 180) / Math.PI + 35) + " " + f1(lx) + " " + f1(ly) + ")" }, g);
        }
      });
      el("path", { d: dv + " Z", class: "engrave" }, g);
    }
  }

  function fitText(node, maxWidth) {
    try {
      var w = node.getComputedTextLength();
      if (w > maxWidth) node.setAttribute("font-size", f1((Number(node.getAttribute("font-size")) * maxWidth) / w));
    } catch (e) { /* not rendered yet */ }
  }

  function drawLid(c) {
    var o = c.options, inner = o.inner;
    var Wo = inner.w + 2 * T, Do = inner.d + 2 * T;
    var slide = o.lid === "slide";
    var side = o.lidSide;
    if (o.style === "book") return drawCover(o);
    var LW = slide ? Wo : Wo + 2 * LID_OVERHANG, LD = slide ? Do : Do + 2 * LID_OVERHANG;
    var k = Math.min(340 / LW, 230 / LD);                        // px per mm
    var x = (400 - LW * k) / 2, y = (300 - LD * k) / 2;
    if (o.lid === "hinge") {                                     // make room for the knuckles on the hinge side
      if (side === "back") y += 6; else if (side === "front") y -= 6;
      else if (side === "left") x += 6; else if (side === "right") x -= 6;
    }
    var engr;                                                    // engraving area in px

    if (o.lid === "hinge") {
      [0.12, 0.3, 0.7, 0.88].forEach(function (f, i) {
        var cls = i % 3 ? "wood" : "wood-dark";
        if (side === "back" || side === "front") {
          var kx = x + LW * k * f - 7 * k;
          el("rect", { x: f1(kx), y: f1(side === "back" ? y - 7 * k : y + LD * k - 2 * k), width: f1(14 * k), height: f1(9 * k), class: cls });
        } else {
          var ky = y + LD * k * f - 7 * k;
          el("rect", { x: f1(side === "left" ? x - 7 * k : x + LW * k - 2 * k), y: f1(ky), width: f1(9 * k), height: f1(14 * k), class: cls });
        }
      });
    }
    if (slide) {
      // The U-shaped rail is closed on three sides; the lid slides out where it is open (with the finger notch).
      el("rect", { x: f1(x), y: f1(y), width: f1(LW * k), height: f1(LD * k), class: "wood-dark" });
      var rail = (T + RAIL_IN) * k;
      var inL = side === "left" ? 0 : rail, inR = side === "right" ? 0 : rail;
      var inT = side === "back" ? 0 : rail, inB = side === "front" ? 0 : rail;
      el("rect", { x: f1(x + inL), y: f1(y + inT), width: f1(LW * k - inL - inR), height: f1(LD * k - inT - inB), class: "wood" });
      engr = [x + inL + (side === "left" ? 10 : 8) * k, y + inT + (side === "back" ? 10 : 8) * k,
              x + LW * k - inR - (side === "right" ? 10 : 8) * k, y + LD * k - inB - (side === "front" ? 10 : 8) * k];
    } else {
      el("rect", { x: f1(x), y: f1(y), width: f1(LW * k), height: f1(LD * k), rx: f1(LID_RADIUS * k), class: "wood" });
      engr = [x + BORDER_INSET * k, y + BORDER_INSET * k, x + (LW - BORDER_INSET) * k, y + (LD - BORDER_INSET) * k];
    }

    drawEngraving(o, engr, k, x, y, LW, LD);
    return { x: x, y: y, w: LW * k, h: LD * k };   // the lid (slide: the box top), in viewBox px
  }

  // The book seen from above: the front cover, the cloth over the spine side of it and what keeps it shut.
  function drawCover(o) {
    var side = o.lidSide || "left", lock = o.lock || "elastic", c = bookCover(o.inner, side, lock);
    var sideways = side === "left" || side === "right";
    var LW = sideways ? c.total : c.along, LD = sideways ? c.along : c.total;
    var k = Math.min(340 / LW, 230 / LD);
    var x0 = (400 - LW * k) / 2, y0 = (300 - LD * k) / 2;
    // a rectangle on the cover: u along the spine, v from the front edge towards the spine (mm) -> px
    function on(u0, v0, u1, v1) {
      var a = v0 * k, b = v1 * k;
      if (side === "back") return [x0 + u0 * k, y0 + LD * k - b, x0 + u1 * k, y0 + LD * k - a];
      if (side === "front") return [x0 + u0 * k, y0 + a, x0 + u1 * k, y0 + b];
      if (side === "left") return [x0 + LW * k - b, y0 + u0 * k, x0 + LW * k - a, y0 + u1 * k];
      return [x0 + a, y0 + u0 * k, x0 + b, y0 + u1 * k];
    }
    function box(r, cls, round) {
      el("rect", { x: f1(r[0]), y: f1(r[1]), width: f1(r[2] - r[0]), height: f1(r[3] - r[1]), rx: f1((round || 0) * k), class: cls });
    }
    var cover = on(0, 0, c.along, c.deep);
    box(cover, "wood", BOOK.corner);
    var wood = on(BORDER_INSET, BORDER_INSET, c.along - BORDER_INSET, c.wood - BORDER_INSET);
    var keep = c.clear ? on(0, c.clear, c.along, c.deep) : null;
    drawEngraving(o, wood, k, cover[0], cover[1], (cover[2] - cover[0]) / k, (cover[3] - cover[1]) / k, keep);
    box(on(0, c.deep - c.lap, c.along, c.total), "prop cloth", 1);
    box(on(0, c.deep - c.lap - BOOK.trim / 2, c.along, c.deep - c.lap + BOOK.trim / 2), "prop trim");
    if (lock !== "none") {
      var mid = c.along / 2, b = on(mid, c.button, mid, c.button);
      if (lock === "strap") {
        box(on(mid - BOOK.strapW / 2, 0, mid + BOOK.strapW / 2, c.button + BOOK.button[0] / 2 + BOOK.strapTail), "prop strap", 6);
      } else {
        [-1, 1].forEach(function (s) { box(on(mid + s * 6 - 1.25, 0, mid + s * 6 + 1.25, c.button), "prop cord"); });
      }
      el("circle", { cx: f1(b[0]), cy: f1(b[1]), r: f1((BOOK.button[1] / 2) * k), class: "prop wood-dark" });
      el("rect", { x: f1(b[0] - 2 * k), y: f1(b[1] - 2 * k), width: f1(4 * k), height: f1(4 * k), class: "prop peg" });
    }
    return { x: cover[0], y: cover[1], w: cover[2] - cover[0], h: cover[3] - cover[1] };   // the front cover, in viewBox px
  }

  // Border, motif, name and date inside the engraving area engr (px) of a lid LW x LD mm at (x, y), k px per mm.
  // keep (px, optional): the motif, name and date stay inside this rectangle as well (clear of the button of a book).
  function drawEngraving(o, engr, k, x, y, LW, LD, keep) {
    drawBorder(o.border, engr[0], engr[1], engr[2], engr[3], k);
    var pad = o.border === "none" ? 2 * k : 10 * k;
    var left = engr[0] + pad, right = engr[2] - pad, top = engr[1] + pad, bottom = engr[3] - pad;
    if (keep) {
      left = Math.max(left, keep[0]); right = Math.min(right, keep[2]);
      top = Math.max(top, keep[1]); bottom = Math.min(bottom, keep[3]);
    }
    var cx = (left + right) / 2, maxW = right - left;
    var nameH = o.name ? Math.min(30, (LD - 2 * BORDER_INSET) * 0.24) * k : 0;
    var dateH = o.date ? 5.5 * k : 0;
    var textH = (nameH ? nameH * 1.1 : 0) + (dateH ? dateH + 6 * k : 0);
    var most = (o.artwork || o.ornament !== "none" ? 0.62 : 1) * (bottom - top);
    if (keep && textH > most) {                                  // small cover: the texts a bit smaller
      var q = Math.max(0.2, (most - (dateH ? 6 * k : 0)) / (nameH * 1.1 + dateH));
      nameH *= q; dateH *= q;
      textH = (nameH ? nameH * 1.1 : 0) + (dateH ? dateH + 6 * k : 0);
    }
    var motifTop = top, motifBottom = bottom - textH - (textH ? 4 * k : 0);

    if (o.photoWindow) {
      var pw = o.photoWindow.w * k, ph = o.photoWindow.h * k;
      var wy = y + (LD - o.photoWindow.h) * 0.35 * k;
      el("rect", { x: f1(cx - pw / 2), y: f1(wy), width: f1(pw), height: f1(ph), rx: f1(4 * k), class: "window" });
      el("rect", { x: f1(cx - pw / 2 - 4 * k), y: f1(wy - 4 * k), width: f1(pw + 8 * k), height: f1(ph + 8 * k), rx: f1(6 * k), class: "engrave", "stroke-width": 0.6 });
      var t = el("text", { x: f1(cx), y: f1(wy + ph / 2 + 4), "text-anchor": "middle", class: "photo-hint" });
      t.textContent = "jouw foto";
      // Like the generator: name and date share the strip between the window and the front border.
      var room = bottom - (wy + ph + 4 * k);
      nameH = o.name ? Math.min(30 * k, room * (o.date ? 0.62 : 0.9)) : 0;
      dateH = o.date ? Math.min(5.5 * k, room * 0.22) : 0;
      textH = (nameH ? nameH * 1.1 : 0) + (dateH ? dateH + 6 * k : 0);
      motifBottom = wy + ph + 4 * k + (room - textH) / 2;
    } else if (o.artwork) {
      var box = [cx - maxW / 2, motifTop, maxW, Math.max(10, motifBottom - motifTop)];
      if (artworkUrl) {
        el("image", { href: artworkUrl, x: f1(box[0]), y: f1(box[1]), width: f1(box[2]), height: f1(box[3]), preserveAspectRatio: "xMidYMid meet", style: (o.artworkMode === "photo" ? "filter: grayscale(1) sepia(.5)" : "filter: grayscale(1) sepia(.6) contrast(1.4)") + "; mix-blend-mode: multiply" });
      } else {
        el("rect", { x: f1(box[0]), y: f1(box[1]), width: f1(box[2]), height: f1(box[3]), class: "engrave", "stroke-dasharray": "4 3" });
        var ta = el("text", { x: f1(cx), y: f1(box[1] + box[3] / 2 + 4), "text-anchor": "middle", class: "photo-hint" });
        ta.textContent = o.artwork;
      }
    } else if (o.ornament !== "none") {
      var room = motifBottom - motifTop;
      var big = !o.name && !o.date;
      var s = Math.max(8, Math.min(big ? room * 0.8 : room * 0.75, maxW * 0.5, (big ? 90 : 34) * k));
      var oy = motifTop + room / 2;
      if (o.ornament === "heart") el("path", { d: heartPath(cx, oy, s), class: "engrave", "stroke-width": 1.6 });
      if (o.ornament === "star") el("path", { d: starPath(cx, oy, s), class: "engrave", "stroke-width": 1.6 });
      if (o.ornament === "hearts") {
        el("path", { d: heartPath(cx - s * 0.28, oy, s * 0.7), class: "engrave", "stroke-width": 1.6 });
        el("path", { d: heartPath(cx + s * 0.28, oy + s * 0.08, s * 0.7), class: "engrave", "stroke-width": 1.6 });
      }
    }

    var ty = o.photoWindow ? motifBottom : bottom - textH;
    if (o.name) {
      var n = el("text", { x: f1(cx), y: f1(ty + nameH * 0.85), "text-anchor": "middle", "font-size": f1(nameH), class: "name" });
      n.textContent = o.name;
      fitText(n, maxW);
      ty += nameH * 1.1;
    }
    if (o.date) {
      var dt = el("text", { x: f1(cx), y: f1(ty + dateH + 4 * k), "text-anchor": "middle", "font-size": f1(dateH * 1.35), class: "date" });
      dt.textContent = o.date;
      fitText(dt, maxW);
    }
  }

  function drawInside(c) {
    var o = c.options, inner = o.inner;
    var T = thickness(), Wo = inner.w + 2 * T, Do = inner.d + 2 * T;
    var k = Math.min(320 / Wo, 220 / Do);
    var x = (400 - Wo * k) / 2 + 8, y = (300 - Do * k) / 2 - 8;
    el("rect", { x: f1(x), y: f1(y), width: f1(Wo * k), height: f1(Do * k), class: "wood-dark" });
    var linerX = slideAlongWidth(o.lid, o.lidSide) ? T : 0, linerY = slideAlongDepth(o.lid, o.lidSide) ? T : 0;
    var ix = x + (T + linerX) * k, iy = y + (T + linerY) * k, iw = (inner.w - 2 * linerX) * k, ih = (inner.d - 2 * linerY) * k;
    el("rect", { x: f1(ix), y: f1(iy), width: f1(iw), height: f1(ih), class: "wood" });
    o.dividers.forEach(function (f) {
      el("rect", { x: f1(ix + iw * f - (T * k) / 2), y: f1(iy), width: f1(T * k), height: f1(ih), class: "wood-dark" });
    });
    o.dividersY.forEach(function (f) {
      el("rect", { x: f1(ix), y: f1(iy + ih * f - (T * k) / 2), width: f1(iw), height: f1(T * k), class: "wood-dark" });
    });
    // dimension lines: width under the box, depth on the left
    var by = y + Do * k + 16;
    el("line", { x1: f1(ix), y1: by, x2: f1(ix + iw), y2: by, class: "dim-line" });
    var tw = el("text", { x: f1(ix + iw / 2), y: by + 14, "text-anchor": "middle", class: "dim" });
    tw.textContent = (inner.w - 2 * linerX) + " mm";
    var lx = x - 14;
    el("line", { x1: lx, y1: f1(iy), x2: lx, y2: f1(iy + ih), class: "dim-line" });
    var td = el("text", { x: lx - 4, y: f1(iy + ih / 2), "text-anchor": "middle", class: "dim", transform: "rotate(-90 " + (lx - 4) + " " + f1(iy + ih / 2) + ")" });
    td.textContent = (inner.d - 2 * linerY) + " mm";
    var tf = el("text", { x: f1(x + (Wo * k) / 2), y: f1(y - 8), "text-anchor": "middle", class: "dim" });
    tf.textContent = o.style === "book" ? "achterkant · rug " + SPINE_WORDS[o.lidSide || "left"] : "achterkant";
  }

  var LID_NAMES = { lift: "opliggend deksel", slide: "schuifdeksel", hinge: "scharnierdeksel" };
  var SIDE_NAMES = { front: "de voorkant", back: "de achterkant", left: "links", right: "rechts" };
  function lidText(o) {
    if (o.style === "book") return "boek, rug " + SPINE_WORDS[o.lidSide || "left"] + ", " + LOCK_NAMES[o.lock || "elastic"];
    if (o.lid === "slide") return LID_NAMES.slide + " (schuift open naar " + SIDE_NAMES[o.lidSide] + ")";
    if (o.lid === "hinge") return LID_NAMES.hinge + " (scharnier " + (o.lidSide === "left" || o.lidSide === "right" ? "" : "aan ") + SIDE_NAMES[o.lidSide] + ")";
    return LID_NAMES.lift;
  }

  function render() {
    syncControls();
    var c = readConfig();
    $("preview-3d").hidden = view !== "3d";
    svg.toggleAttribute("hidden", view === "3d");   // an <svg> has no .hidden property
    if (view === "3d") {
      if (viewer) { viewer.update(c.options); scheduleLidTexture(c); }
    } else {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      svg.setAttribute("viewBox", "0 0 400 300");
      if (view === "lid") drawLid(c); else drawInside(c);
    }

    var o = c.options, extra = o.lid === "slide" ? 6 : 14;
    var outer = [o.inner.w + extra, o.inner.d + extra, o.inner.h + 14];
    if (o.style === "book") {
      // along the spine: pages + the covers sticking out on both sides; across: only at the front edge
      var sideways = o.lidSide === "left" || o.lidSide === "right";
      var plusAlong = 2 * BOOK.t + 2 * BOOK.square, plusAcross = 2 * BOOK.t + BOOK.square;
      outer = [o.inner.w + (sideways ? plusAcross : plusAlong), o.inner.d + (sideways ? plusAlong : plusAcross), o.inner.h + 2 * BOOK.t];
    }
    var parts = o.dividers.length + 1 === 1 && o.dividersY.length + 1 === 1 ? "1 vak" : (o.dividers.length + 1) * (o.dividersY.length + 1) + " vakken";
    $("preview-desc").textContent = "Binnenmaat " + o.inner.w + " × " + o.inner.d + " × " + o.inner.h + " mm, buitenmaat ca. " +
      outer.join(" × ") + " mm · " + lidText(o) + " · " + parts + ".";
  }

  // ----------------------------------------------------------- events

  form.addEventListener("input", render);
  form.addEventListener("change", render);
  ["c-w", "c-d", "c-h"].forEach(function (id) {
    $(id).addEventListener("blur", function () {
      var s = innerSize();
      $("c-w").value = s.w; $("c-d").value = s.d; $("c-h").value = s.h;
      render();
    });
  });
  // The picture is shrunk to a data URL: small enough to redraw quickly, and usable
  // inside the lid drawing that becomes the 3D texture (blob: links are not).
  $("c-artwork").addEventListener("change", function () {
    var f = this.files[0];
    artworkUrl = null;
    render();
    if (!f || !/^image\/(png|jpeg|svg\+xml)$/.test(f.type)) return;
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      var s = Math.min(1, 1200 / Math.max(img.naturalWidth || 1200, img.naturalHeight || 1200));
      var cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round((img.naturalWidth || 1200) * s));
      cv.height = Math.max(1, Math.round((img.naturalHeight || 1200) * s));
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      artworkUrl = cv.toDataURL("image/png");
      render();
    };
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.src = url;
  });

  var TABS = [["tab-3d", "3d"], ["tab-lid", "lid"], ["tab-inside", "inside"]];
  function showView(v) {
    view = v;
    TABS.forEach(function (t) { $(t[0]).setAttribute("aria-selected", String(t[1] === view)); });
    if (viewer) { if (view === "3d") viewer.start(); else viewer.stop(); }
    render();
  }
  TABS.forEach(function (pair) {
    $(pair[0]).addEventListener("click", function () { showView(pair[1]); });
  });

  // ------------------------------------------------------------ 3D view

  // The lid engraving in 3D is the 2D lid drawing, drawn off-screen and put on the lid as a texture.
  var offSvg = null, textureTimer = null, textureToken = 0;
  function scheduleLidTexture(c) {
    clearTimeout(textureTimer);
    textureTimer = setTimeout(function () { buildLidTexture(c); }, 120);
  }

  function buildLidTexture(c) {
    if (!offSvg) {
      offSvg = document.createElementNS(NS, "svg");
      offSvg.setAttribute("class", "preview-svg");
      offSvg.setAttribute("aria-hidden", "true");
      offSvg.style.cssText = "position:fixed;left:-10000px;top:0;width:400px;height:300px;visibility:hidden";
      document.body.appendChild(offSvg);
    }
    var main = svg;
    svg = offSvg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute("viewBox", "0 0 400 300");
    var rect;
    try { rect = drawLid(c); } finally { svg = main; }

    // Copy the styles from the stylesheet onto the elements: an SVG drawn as an image has no CSS.
    // The wood itself is left out (the 3D view puts its own grain under the engraving), and so are the cloth and the
    // button of a book ("prop"): those are real shapes in 3D.
    var clone = offSvg.cloneNode(true);
    var src = offSvg.querySelectorAll("*"), dst = clone.querySelectorAll("*");
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]);
      var wood = /\b(wood|prop)/.test(src[i].getAttribute("class") || "");
      dst[i].setAttribute("style", (wood ? "fill:none;stroke:none;" :
        "fill:" + cs.fill + ";stroke:" + cs.stroke + ";stroke-width:" + cs.strokeWidth + ";font-family:" + cs.fontFamily +
        ";letter-spacing:" + cs.letterSpacing + ";") + (src[i].getAttribute("style") || ""));
    }
    var W = 1024, H = Math.round((W * rect.h) / rect.w);
    clone.setAttribute("xmlns", NS);
    clone.setAttribute("viewBox", [rect.x, rect.y, rect.w, rect.h].join(" "));
    clone.setAttribute("width", W);
    clone.setAttribute("height", H);
    clone.removeAttribute("style");
    var token = ++textureToken;
    var img = new Image();
    img.onload = function () {
      if (token !== textureToken || !viewer) return;
      var cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      cv.getContext("2d").drawImage(img, 0, 0, W, H);
      viewer.setLidCanvas(cv, c.options);
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  }

  // Show what a choice does: open the lid when the lid type changes, look low for the feet.
  form.addEventListener("change", function (e) {
    if (!viewer || view !== "3d") return;
    if (e.target.name === "lid" || e.target.name === "slide-side" || e.target.name === "hinge-side") {
      viewer.lookLow(false); viewer.setOpen(true); syncLidButton();
    }
    if (e.target.name === "feet") { viewer.setOpen(false); viewer.lookLow(true); syncLidButton(); }
    // a new model or spine side: show the closed book (or box) first
    if (e.target.name === "style" || e.target.name === "spine-side") { viewer.lookLow(false); viewer.setOpen(false); syncLidButton(); }
  });
  function syncLidButton() {
    var open = viewer && viewer.isOpen();
    $("lid-toggle").textContent = isBook() ? (open ? "Sluit boek" : "Open boek") : (open ? "Sluit deksel" : "Open deksel");
  }
  $("lid-toggle").addEventListener("click", function () {
    if (!viewer) return;
    viewer.setOpen(!viewer.isOpen());
    syncLidButton();
  });

  function no3d() {
    $("tab-3d").hidden = true;
    $("preview-3d").hidden = true;
    showView("lid");
  }
  if (!window.WebGLRenderingContext) {
    no3d();
  } else {
    $("tab-3d").hidden = false;
    import(new URL("assets/js/memory-box-3d.js" + assetVersion, document.baseURI).href)
      .then(function (mod) {
        viewer = mod.createViewer($("preview-3d"));
        $("preview-3d-loading").hidden = true;
        // Only draw while the 3D view is on screen.
        if ("IntersectionObserver" in window) {
          new IntersectionObserver(function (entries) {
            if (!viewer) return;
            if (entries[0].isIntersecting && view === "3d") viewer.start(); else viewer.stop();
          }).observe($("preview-3d"));
        }
        if (view === "3d") viewer.start();
        render();
      })
      .catch(function (err) {
        if (window.console) console.warn("3D preview not available:", err);
        no3d();
      });
  }
  // Fonts change text widths: draw again once they are in.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
  render();

  // ----------------------------------------------------------- submit

  var started = $("f-started");
  started.value = String(Math.floor(Date.now() / 1000));
  var statusEl = $("form-status");
  var submitBtn = form.querySelector('button[type="submit"]');

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = "form-status" + (kind ? " is-" + kind : "");
  }

  function markError(input, message) {
    var field = input.closest(".field");
    field.classList.add("has-error");
    var msg = document.createElement("p");
    msg.className = "field-error";
    msg.id = input.id + "-error";
    msg.textContent = message;
    field.appendChild(msg);
    input.setAttribute("aria-describedby", msg.id);
  }

  function validate(c) {
    form.querySelectorAll(".has-error").forEach(function (f) { f.classList.remove("has-error"); });
    form.querySelectorAll(".field-error").forEach(function (m) { m.remove(); });
    var bad = null;
    var name = $("f-name"), email = $("f-email"), privacy = $("f-privacy"), art = $("c-artwork");
    if (radio("motif") === "artwork") {
      if (!art.files[0]) { markError(art, "Kies het bestand met je tekening, of kies een versiering."); bad = bad || art; }
      else if (art.files[0].size > 10 * 1024 * 1024) { markError(art, "Dit bestand is groter dan 10 MB."); bad = bad || art; }
    }
    if (!name.value.trim()) { markError(name, "Vul je naam in."); bad = bad || name; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { markError(email, "Vul een geldig e-mailadres in, bv. naam@voorbeeld.be."); bad = bad || email; }
    if (!privacy.checked) { markError(privacy, "Vink aan dat je akkoord gaat."); bad = bad || privacy; }
    if (bad) bad.focus();
    return !bad;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    render();
    var c = readConfig();
    if (!validate(c)) { setStatus("Controleer de gemarkeerde velden.", "error"); return; }
    $("c-configuration").value = JSON.stringify(c);

    submitBtn.disabled = true;
    setStatus("Bezig met versturen…");
    fetch(form.action, { method: "POST", body: new FormData(form), headers: { "Accept": "application/json" } })
      .then(function (res) { return res.json().catch(function () { return { ok: false }; }); })
      .then(function (data) {
        if (data.ok) {
          setStatus("Bedankt! Je aanvraag is verstuurd. Je krijgt zo dadelijk een bevestiging per e-mail, en binnen twee werkdagen een prijs.", "success");
        } else {
          submitBtn.disabled = false;
          setStatus(data.error || "Versturen is niet gelukt. Probeer het opnieuw of mail naar offer@creafluxe.be.", "error");
        }
      })
      .catch(function () {
        submitBtn.disabled = false;
        setStatus("Geen verbinding. Controleer je internet en probeer het opnieuw, of mail naar offer@creafluxe.be.", "error");
      });
  });
})();

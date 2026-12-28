// Simple pictures of what lies in a box, at their real length (mm).  Each returns SVG path data around (0, 0), pointing up:
// [outline paths that get a light fill, plain lines].  Own drawings, only meant to show size and direction.
var LADE_GLYPHS = (function () {
  function r(v) { return Math.round(v * 10) / 10; }
  function ellipse(cx, cy, a, b) { return "M" + r(cx - a) + " " + r(cy) + "a" + r(a) + " " + r(b) + " 0 1 0 " + r(2 * a) + " 0a" + r(a) + " " + r(b) + " 0 1 0 " + r(-2 * a) + " 0z"; }
  function bar(w, y0, y1) { return "M" + r(-w / 2) + " " + r(y0) + "h" + r(w) + "V" + r(y1) + "h" + r(-w) + "z"; }
  function line(x0, y0, x1, y1) { return "M" + r(x0) + " " + r(y0) + "L" + r(x1) + " " + r(y1); }
  return {
    fork: function (L) {
      var h = L / 2, n = -h + L * 0.27;
      return [["M-11 " + r(-h + L * 0.14) + "V" + r(-h + L * 0.18) + "Q-11 " + r(n) + " -4 " + r(n + 8) + "L-5 " + r(h) + "H5L4 " + r(n + 8) + "Q11 " + r(n) + " 11 " + r(-h + L * 0.18) + "V" + r(-h + L * 0.14) + "z"],
              [line(-11, -h + L * 0.14, -11, -h), line(-3.7, -h + L * 0.14, -3.7, -h), line(3.7, -h + L * 0.14, 3.7, -h), line(11, -h + L * 0.14, 11, -h)]];
    },
    knife: function (L) { var h = L / 2; return [["M-7 " + r(-h + 12) + "Q-6 " + r(-h) + " 3 " + r(-h) + "L7 " + r(h - L * 0.42) + "H-7z", bar(12, h - L * 0.42, h)], []]; },
    spoon: function (L) { var h = L / 2, b = L * 0.15; return [[bar(8, -h + 2 * b, h), ellipse(0, -h + b, Math.min(20, L * 0.1), b)], []]; },
    ladle: function (L) { var h = L / 2, b = L * 0.13; return [[bar(11, -h + 2 * b, h), ellipse(0, -h + b, 30, b)], [line(-8, -h + b * 0.6, -8, -h + b * 1.4), line(8, -h + b * 0.6, 8, -h + b * 1.4)]]; },
    chef: function (L) { var h = L / 2; return [["M-18 " + r(h - L * 0.38) + "Q-18 " + r(-h + L * 0.2) + " 14 " + r(-h) + "V" + r(h - L * 0.38) + "z", bar(20, h - L * 0.36, h)], []]; },
    scissors: function (L) { var h = L / 2, b = L * 0.12; return [[ellipse(-18, h - b, 15, b), ellipse(18, h - b, 15, b)], [line(-12, h - 2 * b, 6, -h), line(12, h - 2 * b, -6, -h)]]; },
    pen: function (L) {
      var h = L / 2, out = [], lines = [];
      [-20, 0, 20].forEach(function (x, i) { var y = i === 1 ? 0 : 8; out.push("M" + (x - 5) + " " + r(-h + y + 16) + "L" + x + " " + r(-h + y) + "L" + (x + 5) + " " + r(-h + y + 16) + "V" + r(h - 8 + y / 2) + "h-10z"); });
      return [out, lines];
    },
    brush: function (L) { var h = L / 2; return [[bar(14, -h + L * 0.4, h), "M-16 " + r(-h) + "H16V" + r(-h + L * 0.4) + "H-16z"], [line(-6, -h + 8, -6, -h + L * 0.32), line(6, -h + 8, 6, -h + L * 0.32)]]; },
    driver: function (L) { var h = L / 2; return [[bar(26, h - L * 0.42, h), bar(7, -h, h - L * 0.42)], []]; },
    dots: function () { return [[ellipse(-16, 10, 13, 13), ellipse(17, 14, 10, 10), ellipse(5, -15, 11, 11)], []]; },
    none: function () { return [[], []]; }
  };
})();

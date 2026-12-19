// Checks for ui/ribbon.js against a tiny DOM stub. Run: node test/ribbon.js
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");

function el(tag) {
  return { tagName: tag, style: {}, textContent: "", innerHTML: "", children: [], on: {}, offsetWidth: 100,
    appendChild: function (c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild: function (c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; },
    addEventListener: function (t, fn) { this.on[t] = fn; },
    removeEventListener: function (t) { delete this.on[t]; },
    getContext: function () { return g2d; } };
}
// a 2D context that records the styles it is given
var paints = [];
var g2d = new Proxy({}, {
  get: function (o, k) { return k in o ? o[k] : function () {}; },
  set: function (o, k, val) { o[k] = val; paints.push(k + "=" + val); return true; }
});

var PAL = { accent: "#123456", accentDark: "#000001", accentLight: "#000002", accentDeep: "#000003", focus: "#00AA00", glow: "#005500" };
var IDS = ["applications", "entertainment", "communication", "navigation", "settings"];

// load the layout; returns the registered impl and the "home" listener
function load() {
  var reg = {}, homeFns = [], clock = { now: 0, held: [] };
  // timers queue; a key or tap runs them to the end unless the clock is held (then L.tick runs them)
  var ctx = {
    Date: { now: function () { return clock.now; } },
    setTimeout: function (fn, ms) { clock.held.push([fn, ms]); return 1; },
    clearTimeout: function () { clock.held = []; },
    document: { createElement: el },
    RevisedHMI: { layout: function (k, impl) { reg[k] = impl; }, on: function (n, fn) { if (n === "home") homeFns.push(fn); } },
    module: {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "ui", "ribbon.js"), "utf8"), ctx);
  var impl = reg["cmu-re-home-ribbon/ribbon"];
  assert.ok(impl, "layout registered under its key");
  function tick() { var q = clock.held; clock.held = []; q.forEach(function (x) { clock.now += x[1]; x[0](); }); }
  function settle(r) { while (!clock.hold && clock.held.length) tick(); return r; }
  var wrapped = { mount: impl.mount, unmount: impl.unmount, key: function (ev) { return settle(impl.key(ev)); } };
  var X = ctx.module.exports;
  return { impl: wrapped, project: X.project, place: X.place, clock: clock, tick: tick, settle: settle,
    left: function (u) { var q = X.project(X.place(u)); return Math.round((q.xl + q.xr) / 2 - 235 / 2) + "px"; },
    home: function () { homeFns.forEach(function (f) { f({}); }); },
    settings: function (o) { ctx.RevisedRibbonSettings(o); } };
}

// a host: five coins, widgets with a "line" shape, mounts recorded
function host(widgets) {
  var h = { opened: [], mounted: {}, root: el("div"), widgets: widgets || [] };
  h.ctx = {
    root: h.root, palette: PAL, assets: "",
    coins: IDS.map(function (id) { return { id: id, label: id.toUpperCase(), icon: "coins/" + id + ".png", open: function () { h.opened.push(id); } }; }),
    widgets: function (shape) { return h.widgets.filter(function (w) { return w.sizes.indexOf(shape) >= 0; }); },
    mountWidget: function (key, e, shape) {
      var m = { key: key, el: e, shape: shape, shown: 0, hidden: 0, dead: false, avail: true, fns: [] };
      h.mounted[key] = m;
      return { available: function () { return m.avail; }, onAvailable: function (fn) { m.fns.push(fn); },
        show: function () { m.shown++; }, hide: function () { m.hidden++; }, unmount: function () { m.dead = true; },
        title: function () { return key; }, press: function () {} };
    },
    focusUp: function () {}
  };
  return h;
}
// ribbon root: seven cards, then the dot row
function rib(h) { return h.root.children[0]; }
function cards(h) { return rib(h).children.slice(0, 9); }
function title(c) { return c.children[1].children[0].textContent; }
function at(h, x) { return cards(h).filter(function (c) { return c.style.left === x; })[0]; }
function focused(h) { var c = cards(h).filter(function (c) { return c.style.opacity === 1; }); return c.length === 1 ? title(c[0]) : "?"; }
function shown(h) {   // visible titles left to right
  return cards(h).filter(function (c) { return c.style.opacity > 0; })
    .sort(function (a, b) { return parseInt(a.style.left, 10) - parseInt(b.style.left, 10); }).map(title);
}

var tests = [];
function test(name, fn) { tests.push([name, fn]); }

test("slot geometry: three turned cards per side in perspective, the outer slot hidden", function () {
  var X = load(), p = function (u) { return X.place(u); };
  var c = p(0), q = projectOf(c);
  assert.strictEqual(c.x, 400); assert.strictEqual(c.angle, 0); assert.strictEqual(c.opacity, 1); assert.strictEqual(c.lines, true);
  assert.strictEqual(Math.round(q.xl), 283); assert.strictEqual(Math.round(q.xr), 518); assert.strictEqual(Math.round(q.hl), 294);
  var w = [0, 1, 2, 3].map(function (d) { var r = projectOf(p(d)); return r.xr - r.xl; });
  for (var d = 1; d < 4; d++) assert.ok(w[d] < w[d - 1], "narrower further out: " + w);
  var r1 = projectOf(p(1)), l1 = projectOf(p(-1));
  assert.ok(r1.hr > r1.hl, "a right card's outer (right) edge is taller");
  assert.ok(l1.hl > l1.hr, "a left card's outer (left) edge is taller");
  var prev = projectOf(p(0));
  for (d = 1; d < 4; d++) { var cur = projectOf(p(d)); assert.ok(cur.xl > prev.xr, "slot " + d + " does not overlap the one inside it"); prev = cur; }
  assert.strictEqual(p(-4).opacity, 0);
  assert.ok(p(2).lines === false && p(1).lines === true);
  var h = p(0.5);   // in between: interpolated
  assert.ok(h.x > 400 && h.x < 596 && h.angle > 0 && h.angle < 50);
});
function projectOf(pl) { return load().project(pl); }

test("mount: nine cards, seven shown, Communication in the centre with the palette frame", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  assert.strictEqual(cards(h).length, 9);
  assert.strictEqual(focused(h), "COMMUNICATION");
  assert.deepStrictEqual(shown(h), ["SETTINGS", "APPLICATIONS", "ENTERTAINMENT", "COMMUNICATION", "NAVIGATION", "SETTINGS", "APPLICATIONS"]);
  var c = at(h, "283px");   // 400 - 235 / 2
  assert.strictEqual(c.style.color, "#FFFFFF");
  assert.ok(paints.indexOf("strokeStyle=#00AA00") >= 0, "the centre face framed in the focus colour");
  assert.ok(paints.indexOf("shadowColor=#005500") >= 0, "and lit by the glow");
  assert.ok(c.children[0].innerHTML.indexOf("<svg") === 0, "glyph icon");
  assert.strictEqual(rib(h).children[9].children[2].style.background, "#00AA00");   // dot 2
});

test("knob and tilt move with wrap, press opens the focused coin", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  assert.strictEqual(L.impl.key("cw"), true);
  assert.strictEqual(focused(h), "NAVIGATION");
  assert.deepStrictEqual(shown(h), ["APPLICATIONS", "ENTERTAINMENT", "COMMUNICATION", "NAVIGATION", "SETTINGS", "APPLICATIONS", "ENTERTAINMENT"]);
  L.impl.key("rightStart"); L.impl.key("right");
  assert.strictEqual(focused(h), "SETTINGS");
  L.impl.key("cw");
  assert.strictEqual(focused(h), "APPLICATIONS");
  L.impl.key("ccw"); L.impl.key("leftStart");
  assert.strictEqual(focused(h), "NAVIGATION");
  assert.strictEqual(L.impl.key("selectStart"), true);
  assert.deepStrictEqual(h.opened, []);
  L.impl.key("select");
  assert.deepStrictEqual(h.opened, ["navigation"]);
  assert.strictEqual(L.impl.key("upStart"), false);
  assert.strictEqual(L.impl.key("goBack"), false);
});

test("a step animates eight cards by timer; the one that changes ends jumps", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var first = at(h, L.left(-4));
  assert.ok(first, "a card at slot -4");
  var centre = at(h, "283px");
  L.clock.hold = true;
  L.impl.key("cw");
  assert.strictEqual(first.style.left, L.left(4), "jumped at once");
  assert.strictEqual(first.style.opacity, 0);
  assert.strictEqual(centre.style.left, "283px", "a moving card starts where it was");
  assert.ok(!centre.style.OTransition, "no CSS transition");
  for (var i = 0; i < 12; i++) L.tick();   // part way: in between
  var x = parseInt(centre.style.left, 10);
  assert.ok(x < 283 && x > parseInt(L.left(-1), 10), "in between: " + x);
  for (i = 0; i < 40; i++) L.tick();
  assert.strictEqual(centre.style.left, L.left(-1));
  assert.strictEqual(L.clock.held.length, 0, "the timer stops when the step ends");
});


test("focus survives a remount", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  L.impl.key("ccw");
  L.impl.unmount();
  var h2 = host();
  L.impl.mount(h2.ctx);
  assert.strictEqual(focused(h2), "ENTERTAINMENT");
});

test("tap: a side card rolls to the centre, then opens; the centre card opens at once", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), side = at(h, L.left(-2));   // slot -2: Applications
  L.clock.hold = true;
  r.on.mousedown({ target: side.children[1] }); r.on.mouseup({ target: side.children[1] });
  assert.deepStrictEqual(h.opened, [], "not before the card is in the centre");
  L.clock.hold = false; L.settle();
  assert.strictEqual(focused(h), "APPLICATIONS");
  assert.deepStrictEqual(h.opened, ["applications"]);
  r.on.mousedown({ target: side }); r.on.mouseup({ target: side });
  assert.deepStrictEqual(h.opened, ["applications", "applications"]);
  r.on.mousedown({ target: cards(h)[1] }); r.on.mouseup({ target: cards(h)[2] });   // slid off: nothing
  assert.strictEqual(focused(h), "APPLICATIONS");
});

test("a knob turn or a new touch during the roll cancels the open", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), side = at(h, L.left(-2));
  L.clock.hold = true;
  r.on.mousedown({ target: side }); r.on.mouseup({ target: side });
  L.impl.key("cw");
  L.clock.hold = false; L.settle();
  assert.deepStrictEqual(h.opened, [], "the focus moved on: nothing opens");
  side = at(h, L.left(-2));
  L.clock.hold = true;
  r.on.mousedown({ target: side }); r.on.mouseup({ target: side });
  r.on.mousedown({ target: side });
  L.clock.hold = false; L.settle();
  assert.deepStrictEqual(h.opened, []);
});

test("tap two cards away: the card rolls to the centre, it does not jump", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), side = at(h, L.left(-2)), next = at(h, L.left(-1));
  L.clock.hold = true;
  r.on.mousedown({ target: side }); r.on.mouseup({ target: side });
  assert.strictEqual(side.style.left, L.left(-2), "starts where it was");
  assert.strictEqual(next.style.left, L.left(-1), "so does the card between");
  L.clock.hold = false; L.settle();
  assert.strictEqual(side.style.left, "283px");
  assert.deepStrictEqual(h.opened, ["applications"]);
});

test("settings: settings.js is loaded on mount and on Home; Kinetic scrolling off stops the fling", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  function src() { return rib(h).children.filter(function (e) { return e.tagName === "script"; }).map(function (e) { return e.src; }); }
  assert.deepStrictEqual(src(), ["settings.js?1"]);
  L.home();
  assert.deepStrictEqual(src(), ["settings.js?2"], "loaded again, the old script removed");
  L.settings({ fling: false });
  var r = rib(h), c = at(h, "283px");
  r.on.mousedown({ target: c, clientX: 500 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 420 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 340 });
  L.clock.now += 16; r.on.mouseup({ target: c }); L.settle();
  assert.strictEqual(focused(h), "NAVIGATION", "a fast swipe settles on the nearest card");
});

test("finger drag: the cards follow, the focus shifts past half a card, release settles; a short move is a tap", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), centre = at(h, "283px");
  r.on.mousedown({ target: centre, clientX: 400 });
  r.on.mousemove({ target: centre, clientX: 340 });   // 60 px left: 0.375 of a card
  var x = parseInt(centre.style.left, 10);
  assert.ok(x < 283 && x > parseInt(L.left(-1), 10), "follows the finger: " + x);
  assert.strictEqual(focused(h), "?", "no card exactly centred mid-drag");
  r.on.mousemove({ target: centre, clientX: 220 });   // 180 px left: 1.125 cards
  r.on.mouseup({ target: centre }); L.settle();
  assert.strictEqual(focused(h), "NAVIGATION");
  assert.deepStrictEqual(h.opened, [], "a drag never opens");
  r.on.mousedown({ target: centre, clientX: 300 }); r.on.mousemove({ target: centre, clientX: 600 }); r.on.mouseup({ target: centre }); L.settle();
  assert.strictEqual(focused(h), "ENTERTAINMENT", "300 px right: two cards back");
  var mid = at(h, "283px");
  r.on.mousedown({ target: mid, clientX: 400 }); r.on.mousemove({ target: mid, clientX: 405 }); r.on.mouseup({ target: mid }); L.settle();
  assert.deepStrictEqual(h.opened, ["entertainment"], "5 px is a tap");
});

test("fling: a fast swipe rolls on past where the finger let go; a slow one settles", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), c = at(h, "283px");
  r.on.mousedown({ target: c, clientX: 500 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 420 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 340 });   // 5 px/ms, one card dragged
  L.clock.now += 16; r.on.mouseup({ target: c }); L.settle();
  assert.strictEqual(focused(h), "ENTERTAINMENT", "rolled on three more cards");
  assert.deepStrictEqual(h.opened, [], "a fling never opens");
  r.on.mousedown({ target: c, clientX: 500 });
  L.clock.now += 400; r.on.mousemove({ target: c, clientX: 420 });
  L.clock.now += 400; r.on.mousemove({ target: c, clientX: 340 });   // slow: 0.2 px/ms
  L.clock.now += 16; r.on.mouseup({ target: c }); L.settle();
  assert.strictEqual(focused(h), "COMMUNICATION", "slow: one card");
  r.on.mousedown({ target: c, clientX: 500 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 420 });
  L.clock.now += 16; r.on.mousemove({ target: c, clientX: 340 });
  L.clock.now += 300; r.on.mouseup({ target: c }); L.settle();   // the finger stopped before it let go
  assert.strictEqual(focused(h), "NAVIGATION", "stopped: no fling");
});

test("line widgets sit on their coin card nearest the centre, follow availability and unmount", function () {
  var L = load(), h = host([
    { key: "p/np", coin: "entertainment", sizes: ["tall", "line"] },
    { key: "p/np2", coin: "entertainment", sizes: ["line"] },
    { key: "p/tall", coin: "communication", sizes: ["tall"] }
  ]);
  L.impl.mount(h.ctx);
  assert.deepStrictEqual(Object.keys(h.mounted), ["p/np"]);
  var m = h.mounted["p/np"];
  assert.strictEqual(m.shape, "line");
  assert.strictEqual(m.shown, 1);
  assert.strictEqual(title(m.el.parentNode.parentNode), "ENTERTAINMENT");
  assert.strictEqual(m.el.parentNode.parentNode.style.left, L.left(-1));
  assert.strictEqual(m.el.parentNode.style.display, "block");
  L.impl.key("ccw"); L.impl.key("ccw");   // Entertainment at slot +1, its duplicate at -4 is further out
  assert.strictEqual(m.el.parentNode.parentNode.style.left, L.left(1));
  m.avail = false; m.fns.forEach(function (f) { f(false); });
  assert.strictEqual(m.el.style.display, "none");
  m.fns.forEach(function (f) { f(true); });
  assert.strictEqual(m.el.style.display, "block");
  L.impl.unmount();
  assert.strictEqual(m.hidden, 1);
  assert.strictEqual(m.dead, true);
  assert.strictEqual(h.root.children.length, 0);
});

test("home event: a late widget binds, a disabled one is dropped", function () {
  var L = load(), h = host([]);
  L.impl.mount(h.ctx);
  h.widgets.push({ key: "p/calls", coin: "communication", sizes: ["line"] });
  L.home();
  assert.ok(h.mounted["p/calls"], "late widget mounted");
  assert.strictEqual(title(h.mounted["p/calls"].el.parentNode.parentNode), "COMMUNICATION");
  h.widgets.length = 0;
  L.home();
  assert.strictEqual(h.mounted["p/calls"].dead, true);
  assert.strictEqual(h.mounted["p/calls"].el.parentNode, null);
  L.impl.unmount();
  L.home();   // unmounted: nothing happens
});

test("no palette: a neutral frame, no throw", function () {
  var L = load(), h = host();
  h.ctx.palette = null;
  paints.length = 0;
  L.impl.mount(h.ctx);
  assert.ok(paints.indexOf("strokeStyle=#FFFFFF") >= 0);
});

var failed = 0;
tests.forEach(function (t) {
  try { t[1](); console.log("ok   " + t[0]); }
  catch (e) { failed++; console.log("FAIL " + t[0] + "\n     " + (e && e.message)); }
});
if (failed) { console.log(failed + " failed"); process.exit(1); }
console.log(tests.length + " passed");

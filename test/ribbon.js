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
    removeEventListener: function (t) { delete this.on[t]; } };
}

var PAL = { accent: "#123456", accentDark: "#000001", accentLight: "#000002", accentDeep: "#000003", focus: "#00AA00", glow: "#005500" };
var IDS = ["applications", "entertainment", "communication", "navigation", "settings"];

// load the layout; returns the registered impl and the "home" listener
function load() {
  var reg = {}, homeFns = [];
  var ctx = {
    document: { createElement: el },
    RevisedHMI: { layout: function (k, impl) { reg[k] = impl; }, on: function (n, fn) { if (n === "home") homeFns.push(fn); } },
    module: {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "ui", "ribbon.js"), "utf8"), ctx);
  var impl = reg["cmu-re-home-ribbon/ribbon"];
  assert.ok(impl, "layout registered under its key");
  return { impl: impl, home: function () { homeFns.forEach(function (f) { f({}); }); }, place: ctx.module.exports.place };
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
function cards(h) { return rib(h).children.slice(0, 7); }
function title(c) { return c.children[1].children[0].textContent; }
function at(h, x) { return cards(h).filter(function (c) { return c.style.left === x; })[0]; }
function focused(h) { var c = cards(h).filter(function (c) { return c.style.opacity === 1; }); return c.length === 1 ? title(c[0]) : "?"; }
function shown(h) {   // visible titles left to right
  return cards(h).filter(function (c) { return c.style.opacity > 0; })
    .sort(function (a, b) { return parseInt(a.style.left, 10) - parseInt(b.style.left, 10); }).map(title);
}

var tests = [];
function test(name, fn) { tests.push([name, fn]); }

test("demo formulas", function () {
  var p = load().place;
  assert.strictEqual(JSON.stringify(p(0)), JSON.stringify({ x: 400, scale: 1, opacity: 1, z: 10, lines: true }));
  var a = p(1), b = p(2), c = p(-3);
  assert.strictEqual(a.x, 584); assert.strictEqual(a.scale, 0.75); assert.strictEqual(a.opacity, 0.65); assert.strictEqual(a.lines, true);
  assert.strictEqual(b.x, 736); assert.strictEqual(b.scale, 0.55); assert.strictEqual(b.opacity, 0.3); assert.strictEqual(b.lines, false);
  assert.strictEqual(c.x, -104); assert.strictEqual(c.scale, 0.55); assert.strictEqual(c.opacity, 0);
});

test("mount: seven cards, Communication in the centre with the palette frame", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  assert.strictEqual(cards(h).length, 7);
  assert.strictEqual(focused(h), "COMMUNICATION");
  assert.deepStrictEqual(shown(h), ["APPLICATIONS", "ENTERTAINMENT", "COMMUNICATION", "NAVIGATION", "SETTINGS"]);
  var c = at(h, "283px");   // 400 - 235 / 2
  assert.strictEqual(c.style.borderColor, "#00AA00");
  assert.ok(c.style.boxShadow.indexOf("#005500") >= 0);
  assert.ok(c.children[0].innerHTML.indexOf("<svg") === 0, "glyph icon");
  assert.strictEqual(rib(h).children[7].children[2].style.background, "#00AA00");   // dot 2
});

test("knob and tilt move with wrap, press opens the focused coin", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  assert.strictEqual(L.impl.key("cw"), true);
  assert.strictEqual(focused(h), "NAVIGATION");
  assert.deepStrictEqual(shown(h), ["ENTERTAINMENT", "COMMUNICATION", "NAVIGATION", "SETTINGS", "APPLICATIONS"]);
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

test("a step animates six cards; the one that changes ends jumps", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var first = at(h, "-221px");   // slot -3: 400 - 3 * 200 * 0.84 - 117.5, rounded
  assert.ok(first, "a card at slot -3");
  L.impl.key("cw");
  assert.strictEqual(first.style.OTransition, "none");
  assert.strictEqual(first.style.left, Math.round(400 + 504 - 117.5) + "px");
  assert.strictEqual(first.style.opacity, 0);
  var moved = cards(h).filter(function (c) { return c.style.OTransition.indexOf("250ms") >= 0; });
  assert.strictEqual(moved.length, 6);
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

test("tap: a side card moves to the centre, the centre card opens", function () {
  var L = load(), h = host();
  L.impl.mount(h.ctx);
  var r = rib(h), side = at(h, Math.round(400 - 336 - 117.5) + "px");   // slot -2: Applications
  r.on.mousedown({ target: side.children[1] }); r.on.mouseup({ target: side.children[1] });
  assert.strictEqual(focused(h), "APPLICATIONS");
  assert.deepStrictEqual(h.opened, []);
  r.on.mousedown({ target: side }); r.on.mouseup({ target: side });
  assert.deepStrictEqual(h.opened, ["applications"]);
  r.on.mousedown({ target: cards(h)[1] }); r.on.mouseup({ target: cards(h)[2] });   // slid off: nothing
  assert.strictEqual(focused(h), "APPLICATIONS");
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
  assert.strictEqual(m.el.parentNode.parentNode.style.left, Math.round(400 - 184 - 117.5) + "px");
  assert.strictEqual(m.el.parentNode.style.display, "block");
  L.impl.key("ccw"); L.impl.key("ccw");   // Entertainment at slot +1, its duplicate at -4 does not exist
  assert.strictEqual(m.el.parentNode.parentNode.style.left, Math.round(400 + 184 - 117.5) + "px");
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
  L.impl.mount(h.ctx);
  assert.strictEqual(at(h, "283px").style.borderColor, "#FFFFFF");
});

var failed = 0;
tests.forEach(function (t) {
  try { t[1](); console.log("ok   " + t[0]); }
  catch (e) { failed++; console.log("FAIL " + t[0] + "\n     " + (e && e.message)); }
});
if (failed) { console.log(failed + " failed"); process.exit(1); }
console.log(tests.length + " passed");

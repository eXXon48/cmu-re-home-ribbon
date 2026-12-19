/* Home layout "Card ribbon": the five main-menu entries as cards in a horizontal wrap-around
 * ribbon, as in the approved browser demo. ES5 for the Opera 12 (Presto) HMI browser.
 *
 * Nine card elements sit in nine slots, from four left of the focused card to four right; the outer
 * slots are hidden. Side cards are turned about their vertical axis, more so the further out they sit.
 * Presto has no 3D transforms, so the turn is projected here: one canvas under the cards draws each
 * card face as its perspective trapezoid, and the card content (DOM, with the live widgets) is scaled
 * to that trapezoid's width and mean height.
 * A knob step or a finger drag moves the cards by a timer animation over a continuous slot position;
 * the card leaving at one end jumps unseen (opacity 0) to the other end and takes the next entry.
 * Card text is laid out once per entry change, never per frame.
 */
(function () {
  var KEY = "cmu-re-home-ribbon/ribbon";
  // demo geometry (tuned on a 680 px wide copy, scaled by 800 / 680): card 235 x 294 at the
  // centre, centre y 230 on the screen = 198 in the layout root (screen y 32)
  var W = 235, H = 294, CY = 198, SLOTS = 9, MID = 4, RADIUS = 14;
  // per slot distance 0..4 (interpolated in between): card centre offset from the screen centre,
  // size, turn about the vertical axis in degrees, opacity. Three turned cards per side, more
  // edge-on the further out; slot 4 is the hidden wrap slot. The offsets keep the projected cards apart.
  var OFFSET = [0, 196, 306, 362, 400], SCALE = [1, 0.85, 0.75, 0.7, 0.7], ANGLE = [0, 50, 68, 84, 88], OPACITY = [1, 0.9, 0.7, 0.5, 0];
  var PERSPECTIVE = 700;   // eye distance in px: the outer edge of a turned card comes nearer and grows
  var DRAG_PX = 160, TAP_PX = 10;   // finger travel per card; less than TAP_PX is a tap
  // a swipe let go at speed rolls on: the finger's speed over FLING_MS more, up to FLING_MAX cards;
  // a finger that rested FLING_IDLE ms before it let go does not fling
  var FLING_MS = 100, FLING_MAX = 3, FLING_IDLE = 100;
  // a knob step is animated by a timer writing static transforms frame by frame: Presto paints a
  // CSS transition of these transforms as an empty (black) screen until it ends
  var STEP_MS = 400, FRAME_MS = 16, STEP_MORE_MS = 120;   // each slot past the first adds STEP_MORE_MS

  // Tabler Icons (MIT), outline paths: the demo's map-2, music, phone, apps and settings icons
  var ICONS = {
    navigation: '<path d="M12 18.5l-3 -1.5l-6 3v-13l6 -3l6 3l6 -3v7.5"/><path d="M9 4v13"/><path d="M15 7v5.5"/>' +
      '<path d="M21.121 20.121a3 3 0 1 0 -4.242 0c.418 .419 1.125 1.045 2.121 1.879c1.051 -.89 1.759 -1.516 2.121 -1.879z"/><path d="M19 18v.01"/>',
    entertainment: '<path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/>' +
      '<path d="M9 17v-13h10v13"/><path d="M9 8h10"/>',
    communication: '<path d="M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2"/>',
    applications: '<path d="M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/>' +
      '<path d="M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/>' +
      '<path d="M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M14 7l6 0"/><path d="M17 4l0 6"/>',
    settings: '<path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37' +
      'a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37' +
      'a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37' +
      'a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37' +
      'c1 .608 2.296 .07 2.572 -1.065z"/><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/>'
  };
  function svg(id) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="75" height="75" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[id] || "") + "</svg>";
  }

  // where a card at a signed, possibly fractional slot distance u sits
  function place(u) {
    var a = Math.min(Math.abs(u), 4), i = Math.min(Math.floor(a), 3), t = a - i, side = u < 0 ? -1 : 1;
    function at(tab) { return tab[i] + (tab[i + 1] - tab[i]) * t; }
    return { x: 400 + side * at(OFFSET), scale: at(SCALE), angle: side * at(ANGLE), opacity: at(OPACITY),
      z: 10 - Math.round(a) * 2, lines: a < 1.2 };
  }
  // the card's left and right edge on screen (x, height): a card of that size turned by p.angle
  // about its vertical centre line, in perspective. A side card's outer edge comes nearer.
  function project(p) {
    var w = W / 2 * p.scale, th = p.angle * Math.PI / 180, q = {};
    function edge(e) {
      var f = PERSPECTIVE / (PERSPECTIVE - e * w * Math.sin(th));
      return { x: p.x + e * w * Math.cos(th) * f, h: H * p.scale * f };
    }
    var l = edge(-1), r = edge(1);
    q.xl = l.x; q.hl = l.h; q.xr = r.x; q.hr = r.h;
    return q;
  }
  function wrap(i, n) { return ((i % n) + n) % n; }

  function el(parent, css) {
    var e = document.createElement("div");
    e.style.cssText = css;
    parent.appendChild(e);
    return e;
  }

  var focus = 2;      // focused entry, kept across mounts; 2 = Communication, where the drum starts
  var view = null;    // the mounted ribbon, or null

  // show entry `entry` on card c (only when it changes: a relayout of that card)
  function fill(v, c, entry) {
    if (c.entry === entry) return;
    c.entry = entry;
    var coin = v.ctx.coins[entry];
    c.icon.innerHTML = svg(coin.id);
    c.title.textContent = coin.label;
    c.title.style.fontSize = "24px";
    var w = c.title.offsetWidth;   // a long localized name shrinks to fit, never cut
    if (w > W - 16) c.title.style.fontSize = Math.floor(24 * (W - 16) / w) + "px";
  }

  function r3(n) { return Math.round(n * 1000) / 1000; }
  // put card c at slot distance u: its content scaled to the projected face
  function apply(c, u) {
    var p = place(u), q = project(p), s = c.box.style;
    s.left = Math.round((q.xl + q.xr) / 2 - W / 2) + "px";
    s.OTransform = s.transform = "scale(" + r3((q.xr - q.xl) / W) + ", " + r3((q.hl + q.hr) / 2 / H) + ")";
    s.opacity = r3(p.opacity);
    s.zIndex = p.z;
    c.u = u; c.p = p; c.q = q;
  }

  // a closed polygon with rounded corners (Presto's arcTo draws wrong arcs: quadratic corners instead)
  function roundedPath(g, pts, r) {
    function toward(a, b) {   // the point r from a toward b
      var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1;
      return [a[0] + dx * r / l, a[1] + dy * r / l];
    }
    var n = pts.length, i, p, s0 = toward(pts[0], pts[1]);
    g.beginPath();
    g.moveTo(s0[0], s0[1]);
    for (i = 1; i <= n; i++) {
      p = pts[i % n];
      var a = toward(p, pts[i - 1]), b = toward(p, pts[(i + 1) % n]);
      g.lineTo(a[0], a[1]);
      g.quadraticCurveTo(p[0], p[1], b[0], b[1]);
    }
    g.closePath();
  }

  // the faces, back to front, on the canvas under the cards; the one nearest the centre is lit
  function drawFaces(v) {
    var g = v.g, list = v.slots.slice(0), k, c, q, r, t, b;
    g.clearRect(0, 0, 800, 452);
    list.sort(function (a, b) { return a.p.z - b.p.z; });
    for (k = 0; k < list.length; k++) {
      c = list[k]; q = c.q;
      if (c.p.opacity <= 0) continue;
      var on = Math.abs(c.u) < 0.5, lt = CY - q.hl / 2, lb = CY + q.hl / 2, rt = CY - q.hr / 2, rb = CY + q.hr / 2;
      r = Math.min(RADIUS * c.p.scale, (q.xr - q.xl) / 2);
      g.save();
      g.globalAlpha = c.p.opacity;
      roundedPath(g, [[q.xl, lt], [q.xr, rt], [q.xr, rb], [q.xl, lb]], r);
      if (on) { g.shadowColor = v.pal.glow; g.shadowBlur = 16; }
      g.fillStyle = on ? "#202026" : "#1A1A1E";
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1;
      g.strokeStyle = on ? v.pal.focus : "#2E2E33";
      g.stroke();
      g.restore();
      c.box.style.color = on ? "#FFFFFF" : "#DDDDDD";
    }
  }

  // one animation frame for every moving card; a new step mid-way starts from where the cards are
  function frame(v) {
    var t = Math.min(1, (Date.now() - v.t0) / v.dur), e = 1 - (1 - t) * (1 - t) * (1 - t), k, c;   // ease-out
    for (k = 0; k < SLOTS; k++) {
      c = v.slots[k];
      if (c.to === null) continue;
      apply(c, t < 1 ? c.from + (c.to - c.from) * e : c.to);
      if (t >= 1) c.to = null;
    }
    drawFaces(v);
    v.timer = t < 1 ? setTimeout(function () { frame(v); }, FRAME_MS) : null;
  }
  function stop(v) {
    clearTimeout(v.timer);
    v.timer = null;
    for (var k = 0; k < SLOTS; k++) v.slots[k].to = null;
  }

  // entries, slot numbers, line rows and dots after the focus changed
  function relabel(v) {
    var n = v.ctx.coins.length, k, c;
    for (k = 0; k < SLOTS; k++) {
      c = v.slots[k];
      c.d = k - MID;
      fill(v, c, wrap(focus + c.d, n));
      c.lines.style.display = place(c.d).lines ? "block" : "none";
    }
    for (k = 0; k < v.dots.length; k++) v.dots[k].style.background = k === focus ? v.pal.focus : "#444444";
    placeWidgets(v);
  }

  // lay the cards out around the focused entry; with animate = the number of slots the focus moved,
  // cards roll from where they are, and a card that changes ends (it moves further) jumps
  function paint(v, animate) {
    var k, c;
    relabel(v);
    for (k = 0; k < SLOTS; k++) {
      c = v.slots[k];
      if (animate && c.u !== undefined && Math.abs(c.d - c.u) <= animate + 0.5) { c.from = c.u; c.to = c.d; }
      else { c.to = null; apply(c, c.d); }
    }
    if (animate) { v.t0 = Date.now(); v.dur = STEP_MS + STEP_MORE_MS * (Math.ceil(animate) - 1); if (!v.timer) frame(v); }
    else drawFaces(v);
  }

  // shift the focus one entry: the card at the trailing end goes to the leading end
  function shift(v, one) {
    if (one > 0) v.slots.push(v.slots.shift()); else v.slots.unshift(v.slots.pop());
    focus = wrap(focus + one, v.ctx.coins.length);
  }
  function move(step) {
    var v = view, n = Math.abs(step);
    for (; step; step -= step > 0 ? 1 : -1) shift(v, step > 0 ? 1 : -1);
    paint(v, n);
  }

  // a finger drag: the cards follow it; past half a card the focus shifts; release settles on a slot
  function dragTo(v, x) {
    var dr = v.drag, dx = x - dr.x0, total, k, now = Date.now();
    if (now > dr.t) { dr.vx = (x - dr.x) / (now - dr.t); dr.x = x; dr.t = now; }
    if (!dr.moved && Math.abs(dx) < TAP_PX) return;
    if (!dr.moved) { dr.moved = true; stop(v); }
    total = dr.total = -dx / DRAG_PX;
    while (total - dr.done > 0.5) { shift(v, 1); dr.done++; relabel(v); }
    while (total - dr.done < -0.5) { shift(v, -1); dr.done--; relabel(v); }
    for (k = 0; k < SLOTS; k++) apply(v.slots[k], v.slots[k].d - (total - dr.done));
    drawFaces(v);
  }

  // ---- settings: ui/settings.js, rendered by the Store from ui/settings.js.tpl, loaded again on
  // every mount and every Home event; without it (the SDK preview has no Store) the defaults stay ----
  var flingOn = true, loads = 0;
  window.RevisedRibbonSettings = function (o) { flingOn = !(o && o.fling === false); };
  function loadSettings(v) {
    if (v.script && v.script.parentNode) v.script.parentNode.removeChild(v.script);
    v.script = document.createElement("script");   // a new element per load: Opera reads the file again for a new query
    v.script.src = v.ctx.assets + "settings.js?" + (++loads);
    v.root.appendChild(v.script);
  }

  // the finger let go: settle on the nearest card, or roll on with the swipe's speed (Kinetic scrolling)
  function fling(v, dr) {
    var vx = !flingOn || Date.now() - dr.t > FLING_IDLE ? 0 : dr.vx;
    var more = Math.round(dr.total - vx * FLING_MS / DRAG_PX) - dr.done;
    more = Math.max(-FLING_MAX, Math.min(FLING_MAX, more));
    for (var k = more; k; k -= k > 0 ? 1 : -1) shift(v, k > 0 ? 1 : -1);
    paint(v, Math.abs(more) + 0.5);
  }

  // one line widget per entry; its element sits on the card that shows the entry nearest the centre
  function syncWidgets(v) {
    var list = v.ctx.widgets("line"), i, j, w, b;
    for (i = 0; i < v.ctx.coins.length; i++) {
      w = null;
      for (j = 0; j < list.length; j++) if (list[j].coin === v.ctx.coins[i].id) { w = list[j]; break; }
      b = v.widgets[i];
      if (b && (!w || w.key !== b.key)) {
        b.handle.hide();
        b.handle.unmount();
        if (b.el.parentNode) b.el.parentNode.removeChild(b.el);
        v.widgets[i] = b = null;
      }
      if (w && !b) v.widgets[i] = bindWidget(v, w);
    }
    placeWidgets(v);
  }
  function bindWidget(v, w) {
    var e = document.createElement("div");
    var handle = v.ctx.mountWidget(w.key, e, "line");
    if (!handle) return null;
    var show = function (on) { e.style.display = on ? "block" : "none"; };
    show(handle.available());
    handle.onAvailable(show);
    handle.show();
    return { key: w.key, handle: handle, el: e };
  }
  function placeWidgets(v) {
    var i, k, best, c;
    for (i = 0; i < v.widgets.length; i++) {
      if (!v.widgets[i]) continue;
      best = null;
      for (k = 0; k < SLOTS; k++) {
        c = v.slots[k];
        if (c.entry === i && (!best || Math.abs(c.d) < Math.abs(best.d))) best = c;
      }
      if (best && v.widgets[i].el.parentNode !== best.lines) best.lines.appendChild(v.widgets[i].el);
    }
  }

  function tapTarget(t) {
    for (var e = t; e && e !== view.root; e = e.parentNode) if (e.rbCard) return e.rbCard;
    return null;
  }

  RevisedHMI.layout(KEY, {
    mount: function (ctx) {
      var v = { ctx: ctx, pal: ctx.palette || { focus: "#FFFFFF", glow: "#808080" }, slots: [], dots: [], widgets: [], down: null };
      v.root = el(ctx.root, "position:absolute; left:0px; top:0px; width:800px; height:452px; overflow:hidden; font-family:sans-serif");
      for (var k = 0; k < SLOTS; k++) {
        var box = el(v.root, "position:absolute; top:" + (CY - H / 2) + "px; width:" + W + "px; height:" + H + "px; " +
          "overflow:hidden; color:#DDDDDD");   // the face is drawn on the canvas
        var c = { box: box, entry: -1, to: null };
        box.rbCard = c;
        c.icon = el(box, "position:absolute; left:0px; width:" + (W - 2) + "px; top:33px; height:75px; text-align:center; line-height:0px");
        var t = el(box, "position:absolute; left:0px; width:" + (W - 2) + "px; top:141px; text-align:center; white-space:nowrap; font-weight:500");
        c.title = document.createElement("span");
        t.appendChild(c.title);
        c.lines = el(box, "position:absolute; left:8px; width:" + (W - 18) + "px; top:184px; height:64px; overflow:hidden; " +
          "text-align:center; color:#999999; font-size:18px; line-height:30px");
        v.slots.push(c);
      }
      var dotRow = el(v.root, "position:absolute; left:0px; top:417px; width:800px; height:6px; text-align:center; font-size:0px");
      for (var i = 0; i < ctx.coins.length; i++) {
        v.dots.push(el(dotRow, "display:inline-block; width:6px; height:6px; margin:0px 4px; border-radius:3px; background:#444444"));
      }
      var cv = document.createElement("canvas");
      cv.width = 800; cv.height = 452;
      cv.style.cssText = "position:absolute; left:0px; top:0px; width:800px; height:452px; z-index:0";
      v.root.appendChild(cv);
      v.g = cv.getContext("2d");
      view = v;
      if (focus >= ctx.coins.length) focus = 0;
      paint(v, false);
      v.onDown = function (e) { clearTimeout(v.openT); v.down = tapTarget(e.target); v.drag = { x0: e.clientX || 0, done: 0, moved: false, total: 0, x: e.clientX || 0, t: Date.now(), vx: 0 }; };
      v.onMove = function (e) { if (v.drag) dragTo(v, e.clientX || 0); };
      v.onUp = function (e) {
        var dr = v.drag, c = tapTarget(e.target);
        v.drag = null;
        if (dr && dr.moved) { v.down = null; fling(v, dr); return; }
        if (!c || c !== v.down) return;
        v.down = null;
        if (c.d === 0) { v.ctx.coins[focus].open(); return; }
        // a side card rolls to the centre, then opens
        clearTimeout(v.openT);
        move(c.d);
        var f = focus;
        v.openT = setTimeout(function () { if (view === v) v.ctx.coins[f].open(); }, v.dur + 100);
      };
      v.root.addEventListener("mousedown", v.onDown, false);
      v.root.addEventListener("mousemove", v.onMove, false);
      v.root.addEventListener("mouseup", v.onUp, false);
      syncWidgets(v);
      loadSettings(v);
    },
    key: function (ev) {
      if (!view) return false;
      clearTimeout(view.openT); // the focus may move: a tap's pending open is dropped
      switch (ev) {
        case "cw": case "rightStart": move(1); return true;
        case "ccw": case "leftStart": move(-1); return true;
        case "select": view.ctx.coins[focus].open(); return true;
        case "selectStart": case "left": case "right": case "downStart": case "down": return true;
        default: return false;
      }
    },
    unmount: function () {
      var v = view, i;
      view = null;
      if (!v) return;
      stop(v);
      clearTimeout(v.openT);
      for (i = 0; i < v.widgets.length; i++) if (v.widgets[i]) { v.widgets[i].handle.hide(); v.widgets[i].handle.unmount(); }
      v.widgets = [];
      v.root.removeEventListener("mousedown", v.onDown, false);
      v.root.removeEventListener("mousemove", v.onMove, false);
      v.root.removeEventListener("mouseup", v.onUp, false);
      if (v.root.parentNode) v.root.parentNode.removeChild(v.root);
    }
  });

  // widgets register after their scripts load, and the SDK disables one that throws: re-bind
  RevisedHMI.on("home", function () { if (view) { syncWidgets(view); loadSettings(view); } });

  // for the unit test
  if (typeof module !== "undefined") module.exports = { place: place, project: project, wrap: wrap };
})();

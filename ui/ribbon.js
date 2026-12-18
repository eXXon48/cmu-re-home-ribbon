/* Home layout "Card ribbon": the five main-menu entries as cards in a horizontal wrap-around
 * ribbon, as in the approved browser demo. ES5 for the Opera 12 (Presto) HMI browser.
 *
 * Seven card elements sit in seven slots, from three left of the focused card to three right.
 * A knob step moves every card one slot by CSS transitions (left, scale transform, opacity); the
 * card leaving at one end jumps unseen (opacity 0) to the other end and takes the next entry.
 * Card text is laid out once per entry change, never per frame.
 */
(function () {
  var KEY = "cmu-re-home-ribbon/ribbon";
  // demo geometry (tuned on a 680 px wide copy, scaled by 800 / 680): card 235 x 294 at the
  // centre, 200 px between cards, centre y 230 on the screen = 198 in the layout root (screen y 32)
  var W = 235, H = 294, GAP = 200, CY = 198, SLOTS = 7, MID = 3;
  var EASE = "250ms ease-out";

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

  // where a card at signed slot distance d sits: the demo's formulas
  function place(d) {
    var ad = Math.abs(d);
    return {
      x: 400 + d * GAP * (1 - Math.min(ad, 2) * 0.08),
      scale: Math.max(0.55, 1 - ad * 0.25),
      opacity: Math.max(0, Math.round((1 - ad * 0.35) * 100) / 100),
      z: 10 - ad * 2,
      lines: ad < 1.2
    };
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

  function paintCard(v, c, d, animate) {
    var p = place(d), s = c.box.style, on = d === 0;
    s.OTransition = animate ? "left " + EASE + ", -o-transform " + EASE + ", opacity " + EASE : "none";
    s.transition = animate ? "left " + EASE + ", transform " + EASE + ", opacity " + EASE : "none";
    s.left = Math.round(p.x - W / 2) + "px";
    s.OTransform = s.transform = "scale(" + p.scale + ")";
    s.opacity = p.opacity;
    s.zIndex = p.z;
    s.background = on ? "#202026" : "#1A1A1E";
    s.borderColor = on ? v.pal.focus : "#2E2E33";
    s.boxShadow = on ? "0 0 16px 2px " + v.pal.glow : "none";
    s.color = on ? "#FFFFFF" : "#DDDDDD";
    c.lines.style.display = p.lines ? "block" : "none";
    c.d = d;
  }

  // lay the cards out around the focused entry; the card that changes ends jumps without a transition
  function paint(v, animate) {
    var n = v.ctx.coins.length, k, c;
    for (k = 0; k < SLOTS; k++) {
      c = v.slots[k];
      var d = k - MID;
      var jump = !animate || c.d === undefined || Math.abs(d - c.d) > 1;
      fill(v, c, wrap(focus + d, n));
      paintCard(v, c, d, !jump);
    }
    for (k = 0; k < v.dots.length; k++) v.dots[k].style.background = k === focus ? v.pal.focus : "#444444";
    placeWidgets(v);
  }

  function move(step) {
    var v = view, n = v.ctx.coins.length;
    while (step) {
      var one = step > 0 ? 1 : -1;
      // the card at the trailing end goes to the leading end
      if (one > 0) v.slots.push(v.slots.shift()); else v.slots.unshift(v.slots.pop());
      focus = wrap(focus + one, n);
      step -= one;
    }
    paint(v, true);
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
        var box = el(v.root, "position:absolute; top:" + (CY - H / 2) + "px; width:" + (W - 2) + "px; height:" + (H - 2) + "px; " +
          "border:1px solid #2E2E33; border-radius:14px; overflow:hidden; background:#1A1A1E; color:#DDDDDD");
        var c = { box: box, entry: -1 };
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
      view = v;
      if (focus >= ctx.coins.length) focus = 0;
      paint(v, false);
      v.onDown = function (e) { v.down = tapTarget(e.target); };
      v.onUp = function (e) {
        var c = tapTarget(e.target);
        if (!c || c !== v.down) return;
        v.down = null;
        if (c.d === 0) v.ctx.coins[focus].open(); else move(c.d);
      };
      v.root.addEventListener("mousedown", v.onDown, false);
      v.root.addEventListener("mouseup", v.onUp, false);
      syncWidgets(v);
    },
    key: function (ev) {
      if (!view) return false;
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
      for (i = 0; i < v.widgets.length; i++) if (v.widgets[i]) { v.widgets[i].handle.hide(); v.widgets[i].handle.unmount(); }
      v.widgets = [];
      v.root.removeEventListener("mousedown", v.onDown, false);
      v.root.removeEventListener("mouseup", v.onUp, false);
      if (v.root.parentNode) v.root.parentNode.removeChild(v.root);
    }
  });

  // widgets register after their scripts load, and the SDK disables one that throws: re-bind
  RevisedHMI.on("home", function () { if (view) syncWidgets(view); });

  // for the unit test
  if (typeof module !== "undefined") module.exports = { place: place, wrap: wrap };
})();

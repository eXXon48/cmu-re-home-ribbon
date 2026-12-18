/* Test widgets for the layout checks: each shows fixed lines for its shape. ES5.
 * window.__lw records render/show/hide per key; window.__lwOff[key] = true makes a widget unavailable
 * on its next show. */
(function () {
  var TEXT = {
    music: ["Radio One", "FM 101.4"],
    phone: ["2 missed calls", "Alex"],
    route: ["Turn right in 400 m", "Home 23 min"]
  };
  function rec(key, what) {
    var w = window.__lw = window.__lw || {};
    w[key] = w[key] || { render: 0, show: 0, hide: 0, shape: "" };
    w[key][what]++;
    return w[key];
  }
  function widget(id) {
    var key = "cmu-re-test-line-widgets/" + id, c = null;
    RevisedHMI.home(key, {
      render: function (ctx) { c = ctx; rec(key, "render").shape = ctx.shape; ctx.lines(ctx.shape === "line" ? [TEXT[id][0]] : TEXT[id]); },
      show: function () { rec(key, "show"); c.available(!(window.__lwOff && window.__lwOff[key])); },
      hide: function () { rec(key, "hide"); }
    });
  }
  widget("music"); widget("phone"); widget("route");
})();

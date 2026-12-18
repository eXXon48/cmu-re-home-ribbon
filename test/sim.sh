#!/bin/sh
# Ribbon check in the SDK preview, on the Revised skin, against the stock baseline.
# Starts the preview from the skin project ($REVISED_SKIN, default ../cmu-re-skin-revised, built:
# its dist/ holds the skin package), installs the line test widgets (test/widgets) and this layout
# from a fake USB stick, then drives Home with knob keys and reads the page through
# `revised-sdk preview eval`. Every check prints PASS or FAIL; exits 1 if any failed.
# Usage, from the project directory, after `revised-sdk build`: sh test/sim.sh
# Running it means accepting the Opera 12.10 EULA on this machine (--accept-opera-license).
# REVISED_SDK / REVISED_ENGINE: the SDK binary and the container engine (default: on PATH, podman).
set -u
sdk=${REVISED_SDK:-revised-sdk}
engine=${REVISED_ENGINE:-podman}
skin=${REVISED_SKIN:-../cmu-re-skin-revised}
box=revised-sdk-preview
usb=/tmp/mnt/sda1   # the daemon scans <usb root>/sd*/ for packages
ver=$(sed -n 's/^version: //p' mod.yaml)
shots=$(pwd)/.revised
failed=0

die() { echo "FAIL: $*"; exit 1; }
pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1${2:+ ($2)}"; failed=1; }
check() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1" "got $2, want $3"; fi; }
inbox() { "$engine" exec "$box" "$@"; }
store() { inbox node /opt/revised/preview/wsclient.js 2777 "{\"control\":\"store\",$1}" "$2"; }

# page helpers, defined again before every expression (a restarted HMI forgets them)
P='var R = document.querySelector(".MainMenuCtrlLayoutRoot"), rib = R && R.firstChild;
function cards() { return rib ? Array.prototype.slice.call(rib.childNodes, 0, 9) : []; }
/* the focused entry = the dot whose colour differs from the others */
function foc() {
  var d = rib ? rib.childNodes[9].childNodes : [], c = [], i;
  for (i = 0; i < d.length; i++) c.push(getComputedStyle(d[i], null).backgroundColor);
  for (i = 0; i < c.length; i++) if (c[i] !== c[(i + 1) % c.length] && c[i] !== c[(i + 2) % c.length]) return i;
  return -1;
}
/* the visible cards left to right (seven: three per side); entry i sits at index 3 + its distance from the focus */
function vis() {
  return cards().filter(function (c) { return parseFloat(c.style.opacity) > 0; })
    .sort(function (a, b) { return parseInt(a.style.left, 10) - parseInt(b.style.left, 10); });
}
function slotOf(i) { var d = ((i - foc()) % 5 + 5) % 5; return 3 + (d > 2 ? d - 5 : d); }
function card(i) { return vis()[slotOf(i)]; }
function txt(i) { var c = card(i); return c ? c.textContent : ""; }
function key(k) {
  var t = document.activeElement || document.body, ty = ["keydown", "keyup"], i, e;
  for (i = 0; i < 2; i++) { e = document.createEvent("Events"); e.initEvent(ty[i], true, true); e.keyCode = k; e.which = k; t.dispatchEvent(e); }
}
function mouse(type, x, y) {
  var e = document.createEvent("MouseEvents");
  e.initMouseEvent(type, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null);
  (document.elementFromPoint(x, y) || document.body).dispatchEvent(e);
}
'
J() { "$sdk" preview eval "$P
$1" 2>/dev/null; }
# keys: 77 cw, 78 ccw, 13 press
K() { J "key($1); 0" >/dev/null; sleep "${2:-0.5}"; }
until_js() {
  end=$(( $(date +%s) + ${2:-10} ))
  until [ "$(J "$1")" = true ]; do
    [ "$(date +%s)" -lt "$end" ] || return 1
    sleep 0.5
  done
}
home() { "$sdk" preview key home >/dev/null 2>&1; until_js 'framework.getCurrCtxtId() === "HomeScreen" && !!rib' 30; }
restart_hmi() {
  "$sdk" preview key home >/dev/null 2>&1
  inbox /opt/revised/preview/opera.sh restart || die "opera.sh restart"
  until_js 'framework.getCurrCtxtId() === "HomeScreen"' 60 || die "the HMI did not come back after the restart"
}
install_usb() {   # <rvp> <package name>
  inbox mkdir -p $usb
  "$engine" cp "$1" "$box:$usb/"
  store '"action":"usb-scan"' '"t":"usb"' | grep -q "\"name\":\"$2\"" || die "usb scan does not list $2"
  r=$(store "\"action\":\"install-usb\",\"value\":{\"path\":\"$usb/$(basename "$1")\",\"unsigned\":true}" '"op":"install-usb"')
  case $r in *'"ok":true'*) ;; *) die "install $2: $r" ;; esac
}
uninstall() {
  r=$(store "\"action\":\"uninstall\",\"value\":{\"name\":\"$1\"}" '"op":"uninstall"')
  case $r in *'"ok":true'*) ;; *) fail "uninstall $1" "$r" ;; esac
}

[ -f "dist/cmu-re-home-ribbon-$ver.rvp" ] || die "run revised-sdk build first"
(cd test/widgets && "$sdk" build --json >/dev/null) || die "build the test widgets"
skin=$(cd "$skin" && pwd) || die "no skin project at $skin"
mkdir -p "$shots"
(cd "$skin" && "$sdk" preview up --accept-opera-license --stock --json >/dev/null) || die "preview up from $skin"
trap '(cd "$skin" && "$sdk" preview down >/dev/null 2>&1) || true' EXIT
install_usb test/widgets/dist/cmu-re-test-line-widgets-0.1.0.rvp cmu-re-test-line-widgets
install_usb "dist/cmu-re-home-ribbon-$ver.rvp" cmu-re-home-ribbon
restart_hmi
until_js '!!rib && cards().length === 9 && vis().length === 7' 20 || die "the ribbon did not mount"
pass ribbon_mounts

check focus_starts_on_communication "$(J 'foc()')" 2
until_js 'txt(1).indexOf("Radio One") >= 0 && txt(2).indexOf("2 missed calls") >= 0 && txt(3).indexOf("Turn right") >= 0' 10 \
  && pass widget_lines_on_their_cards || fail widget_lines_on_their_cards "$(J 'txt(1) + "|" + txt(2) + "|" + txt(3)')"
check no_line_on_a_coin_without_widget "$(J 'card(0).childNodes[2].textContent === ""')" true
# the SDK writes shots inside the previewed project (the skin): take it there, move it here
"$sdk" preview shot .revised/home-ribbon.png --json >/dev/null && mv "$skin/.revised/home-ribbon.png" "$shots/ribbon.png" || fail shot

K 77; check knob_cw_moves_right "$(J 'foc()')" 3
K 78; K 78; check knob_ccw_moves_left "$(J 'foc()')" 1
K 78; K 78; check knob_wraps "$(J 'foc()')" 4

# paint: a 10 ms timer chain runs during one knob step; report the longest gap (the drum's own
# step, measured the same way after the layout is removed, is the reference)
GAP='window.__gap = { max: 0, n: 0 }; (function () { var last = Date.now(), end = last + 800;
  (function tick() { var now = Date.now(); window.__gap.max = Math.max(window.__gap.max, now - last); window.__gap.n++; last = now;
    if (now < end) setTimeout(tick, 10); })(); })(); key(77); 0'
J "$GAP" >/dev/null; sleep 1.2
ribbon_gap=$(J 'window.__gap.max + "ms/" + window.__gap.n')
echo "INFO: ribbon knob step: longest timer gap $ribbon_gap"

# tap the focused card: it opens; Home again keeps the focus
foc_now=$(J 'foc()')
J 'mouse("mousedown", 400, 232); mouse("mouseup", 400, 232); 0' >/dev/null
until_js 'framework.getCurrCtxtId() !== "HomeScreen"' 10 && pass tap_opens_focused || fail tap_opens_focused "still on Home"
home || fail home_again "the ribbon did not come back"
check focus_kept_after_app "$(J 'foc()')" "$foc_now"
# a finger drag 180 px to the left moves one card on; a drag never opens
J 'mouse("mousedown", 400, 232); mouse("mousemove", 300, 232); mouse("mousemove", 220, 232); mouse("mouseup", 220, 232); 0' >/dev/null; sleep 0.8
check drag_moves_one_card "$(J 'foc()')" "$(( (foc_now + 1) % 5 ))"
check drag_does_not_open "$(J 'framework.getCurrCtxtId()')" HomeScreen
K 78
# a tap on a side card rolls it to the centre, then opens it
check tap_side_stays_first "$(J 'mouse("mousedown", 590, 232); mouse("mouseup", 590, 232); framework.getCurrCtxtId()')" HomeScreen
until_js 'framework.getCurrCtxtId() !== "HomeScreen"' 10 && pass tap_side_then_opens || fail tap_side_then_opens "still on Home"
home || fail home_again "the ribbon did not come back"
check tap_side_focuses "$(J 'foc()')" "$(( (foc_now + 1) % 5 ))"

# an unavailable widget: its card shows no line after Home is built again
J 'window.__lwOff = { "cmu-re-test-line-widgets/phone": true }; 0' >/dev/null
K 13; until_js 'framework.getCurrCtxtId() !== "HomeScreen"' 10; home
check unavailable_line_hidden "$(J 'card(2).childNodes[2].firstChild.style.display')" none
J 'window.__lwOff = {}; 0' >/dev/null

uninstall cmu-re-home-ribbon
restart_hmi
check drum_back_after_removal "$(J '!rib && !!document.querySelector(".MainMenuCtrlCoin, [class*=MainMenuCtrl]")')" true
J 'window.__gap = { max: 0, n: 0 }; (function () { var last = Date.now(), end = last + 800;
  (function tick() { var now = Date.now(); window.__gap.max = Math.max(window.__gap.max, now - last); window.__gap.n++; last = now;
    if (now < end) setTimeout(tick, 10); })(); })(); key(77); 0' >/dev/null; sleep 1.2
echo "INFO: drum knob step: longest timer gap $(J 'window.__gap.max + "ms/" + window.__gap.n')"
uninstall cmu-re-test-line-widgets

[ $failed = 0 ] && echo "ribbon sim PASS (screenshot: $shots/ribbon.png)" || { echo "ribbon sim FAIL"; exit 1; }

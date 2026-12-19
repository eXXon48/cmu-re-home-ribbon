# cmu-re-home-ribbon

A Home screen layout for the Mazda Connect CMU150 head unit with the Revised skin. The five
main-menu entries become cards in a horizontal wrap-around ribbon: the focused card sits in the
centre at full size with the accent frame, three cards on each side are turned away in perspective,
more so the further out they sit, and page dots show where you are.

Requires the Revised skin with `revised-home` 2 or later. Only one Home layout can be installed at
a time; removing it brings the drum back.

## Controls

| Input | Action |
|---|---|
| Knob turn, tilt left or right | Move the focus to the previous or next card (wraps around) |
| Knob press | Open the focused entry |
| Tilt up | Move the focus to the status bar |
| Drag left or right | Scroll the cards; release settles on the nearest card |
| Swipe fast | The cards roll on past where the finger let go, up to three more (Kinetic scrolling) |
| Tap a side card | Bring it to the centre, then open it |
| Tap the centre card | Open it |

## Settings

In the Store, on the package page, **Configuration**: **Kinetic scrolling** (on by default). Off, a
swipe settles on the nearest card however fast it was.

## Live data on the cards

Each card can show a Home widget of its entry: the first installed widget whose `coin` matches the
card and that supports the `line` shape. The centre card and its two neighbours show it; a widget
that reports itself unavailable is hidden and the card shows only its icon and name.

## Development

- Unit tests: `node test/ribbon.js`
- Preview check (local, needs the stock baseline and a built Revised skin project):
  `REVISED_SKIN=<skin project> sh test/sim.sh`. It installs the line test widgets from
  `test/widgets` and this layout into the SDK preview, drives Home with knob keys and taps, and
  saves a screenshot to `.revised/ribbon.png`.

Icons: [Tabler Icons](https://tabler.io/icons) (MIT).

## License

PolyForm Shield 1.0.0, see [LICENSE](LICENSE).

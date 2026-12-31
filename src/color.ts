/*{"parent": "css", "description": "The Color class: parse CSS colors, do color math (brighten, saturate, blend, mix), convert between HSL and RGB, generate contrasting colors."}*/
/*#
# Color

`tosijs` includes a lightweight, powerful `Color` class for manipulating colors.
I hope at some point CSS will provide sufficiently capable native color calculations
so that this will no longer be needed. Some of these methods have begun to appear,
and are approaching wide implementation.

## Color

The most straightforward methods for creating a `Color` instance are to use the
`Color()` constructor to create an `rgb` or `rgba` representation, or using the
`Color.fromCss()` to create a `Color` from any CSS (s)rgb representation,
e.g.

```
new Color(255, 255, 0)               // yellow
new Color(0, 128, 0, 0.5)            // translucent dark green
Color.fromCss('#000')                // black
Color.fromCss('hsl(90deg 100% 50%)')  // chartreuse
Color.fromCss('color(srgb 1 0 0.5)')  // rose
```

Note that `Color.fromCss()` is not compatible with non-srgb color spaces. The new CSS
color functions produce color specifications of the form `color(<space> ....)` and
`Color.fromCss()` will handle `color(srgb ...)` correctly (this is so it can parse the
output of `color-mix(in hsl ...)` but not other [color spaces](https://developer.mozilla.org/en-US/blog/css-color-module-level-4/#whats_new_in_css_colors_module_level_4).

## Manipulating Colors

```js
import { elements, Color } from 'tosijs'

const { label, span, div, input, button } = elements

const swatches = div({ class: 'swatches' })
function makeSwatch(text) {
  const color = Color.fromCss(colorInput.value)
  const adjustedColor = eval('color.' + text)
  swatches.style.setProperty('--original', color)
  swatches.append(
    div(
      text,
      {
        class: 'swatch',
        title: `${adjustedColor.html} ${adjustedColor.hsla}`,
        style: {
          _adjusted: adjustedColor,
          _text: adjustedColor.contrasting()
        }
      }
    )
  )
}

const colorInput = input({
  type: 'color',
  value: '#000',
  onInput: update
})
const red = Color.fromCss('#f00')
const gray = Color.fromCss('#888')
const teal = Color.fromCss('teal')
const aliceblue = Color.fromCss('aliceblue')

function update() {
  swatches.textContent = ''
  makeSwatch('brighten(-0.5)')
  makeSwatch('brighten(0.5)')
  makeSwatch('saturate(0.25)')
  makeSwatch('saturate(0.5)')
  makeSwatch('desaturate(0.5)')
  makeSwatch('desaturate(0.75)')
  makeSwatch('contrasting()')
  makeSwatch('contrasting(0.05)')
  makeSwatch('contrasting(0.25)')
  makeSwatch('contrasting(0.45)')
  makeSwatch('inverseLuminance')
  makeSwatch('mono')
  makeSwatch('rotate(-330)')
  makeSwatch('rotate(60)')
  makeSwatch('rotate(-270)')
  makeSwatch('rotate(120)')
  makeSwatch('rotate(-210)')
  makeSwatch('rotate(180)')
  makeSwatch('rotate(-150)')
  makeSwatch('rotate(240)')
  makeSwatch('rotate(-90)')
  makeSwatch('rotate(300)')
  makeSwatch('rotate(-30)')
  makeSwatch('opacity(0.1)')
  makeSwatch('opacity(0.5)')
  makeSwatch('opacity(0.75)')
  makeSwatch('rotate(-90).opacity(0.75)')
  makeSwatch('brighten(0.5).desaturate(0.5)')
  makeSwatch('blend(Color.black, 0.5)')
  makeSwatch('mix(Color.white, 0.4)')
  makeSwatch('blend(gray, 0.4)')
  makeSwatch('mix(red, 0.25)')
  makeSwatch('mix(red, 0.5)')
  makeSwatch('mix(red, 0.75)')
  makeSwatch('mix(teal, 0.25)')
  makeSwatch('mix(teal, 0.5)')
  makeSwatch('mix(teal, 0.75)')
  makeSwatch('colorMix(aliceblue, 0.25)')
  makeSwatch('colorMix(aliceblue, 0.5)')
  makeSwatch('colorMix(aliceblue, 0.75)')
}

function randomColor() {
  colorInput.value = Color.fromHsl(Math.random() * 360, Math.random(), Math.random() * 0.5 + 0.25)
  update()
}

randomColor()

preview.append(
  label(
    span('base color'),
    colorInput
  ),
  button(
    'Random(ish) Color',
    {
      onClick: randomColor
    }
  ),
  swatches
)
```
```css
.preview .swatches {
  display: flex;
  gap: 4px;
  padding: 4px;
  flex-wrap: wrap;
  font-size: 80%;
}
.preview .swatch {
  display: inline-block;
  padding: 2px 6px;
  color: var(--text);
  background: var(--adjusted);
  border: 2px solid var(--original);
}
```

Each of these methods creates a new color instance based on the existing color(s).

In each case `amount` is from 0 to 1, and `degrees` is an angle in degrees.

- `brighten(amount: number)`
- `darken(amount: number)`
- `saturate(amount: number)`
- `desaturate(amount: number)`
- `rotate(angle: number)`
- `opacity(amount: number)` — this just creates a color with that opacity (it doesn't adjust it)
- `mix(otherColor: Color, amount)` — produces a mix of the two colors in HSL-space
- `colorMix(otherColor: Color, amount)` — uses `color-mix(in hsl...)` to blend the colors
- `blend(otherColor: Color, amount)` — produces a blend of the two colors in RGB-space (usually icky)
- `contrasting(amount = 1)` — produces a **contrasting color** by blending the color by `amount`
  toward black or white, whichever has the higher
  [WCAG contrast ratio](https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio) against it. The new
  color will always have opacity 1. At `amount = 1` the result is black or white, and its
  contrast with an opaque base color is never below 4.58:1 (√21), so it meets WCAG AA for
  body text.

> **Note** the captions in the example above are colored using `contrasting()` and thus
> should always be readable. The worst case is a base color whose relative luminance is
> about 0.18, such as the grey `#767676`, where black and white contrast with it about
> equally. The CSS
> [contrast-color()](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/contrast-color)
> function also answers with black or white.
>
> Through 1.10.13 `contrasting()` chose by `brightness` (BT.601 luma) instead, and picked
> the worse of the two for about 15% of colors: white on `#009688`, at 3.67:1 where black
> gives 5.72:1.
>
> **Also note** that highly translucent colors might produce disappointing `.contrasting()`
> results since it's the blended color you need to worry about.

Where-ever possible, unless otherwise indicated, all of these operations are performed in HSL-space.
HSL space is not great! For example, `desaturate` essentially blends you with medium gray (`#888`)
rather than a BT.601 `brightness` value where "yellow" is really bright and "blue" is really dark.

If you want to desaturate colors more nicely, you can try blending them with their own `mono`.

## Static Methods

These are alternatives to the standard `Color(r, g, b, a = 1)` constructor.

`Color.fromVar(cssVariableName: string, element = document.body): Color` evaluates
the color at the specified element and then returns a `Color` instance with that
value. It will accept both bare variable names (`--foo-bar`) and wrapped (`var(--foo-bar)`).

`Color.fromCss(cssColor: string): Color` produces a `Color` instance from any
css color definition the browser can handle, `oklch()`, `lab()` and
`color-mix()` included. A `Color` is sRGB, so a color outside it is clipped.
Named colors, hex, `rgb()` and `hsl()` need no browser, and work in a worker or
on a server.

`Color.fromHsl(h: number, s: number, l: number, a = 1)` produces a `Color`
instance from HSL/HSLA values. The HSL values are cached internally and
used for internal calculations to reduce precision problems that occur
when converting HSL to RGB and back. It's nowhere near as sophisticated as
the models used by (say) Adobe or Apple, but it's less bad than doing all
computations in rgb.

## Static Properties

- `black`, `white` — handy constants

## Properties

- `r`, `g`, `b` are numbers from 0 to 255.
- `a` is a number from 0 to 1

## Properties (read-only)

- `html` — the color in HTML `#rrggbb[aa]` format
- `inverse` — the photonegative of the color (light is dark, orange is blue)
- `opaque` - the color, but guaranteed opaque
- `inverseLuminance` — inverts luminance but keeps hue, great for "dark mode"
- `rgb` and `rgba` — the color in `rgb(...)` and `rgba(...)` formats.
- `hsl` and `hsla` — the color in `hsl(...)` and `hsla(...)` formats.
- `RGBA` and `ARGB` — return the values as arrays of numbers from 0 to 1 for use with
  [WebGL](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API) (for example).
- `brightness` — this is the brightness of the color based on [BT.601](https://www.itu.int/rec/R-REC-BT.601)
- `mono` — this produces a `Color` instance that a greyscale version (based on `brightness`)

## Utilities

- `swatch()` emits the color into the console with a swatch and returns the color for chaining.
- `toString()` emits the `html` property
*/

import { lerp, clamp } from './more-math'
import { getCssVar } from './get-css-var'
import { CSSSystemColor } from './css-system-color'
import { cssColors } from './css-colors'
import { pageRoot } from './page-root'

// WCAG 2.x relative luminance, the quantity contrast ratios are measured in
// (https://www.w3.org/TR/WCAG22/#dfn-relative-luminance); alpha is ignored.
// ONE copy: `contrasting()` chooses by it and the accessibility audit's
// contrast rule measures by it, so the two cannot disagree about a colour.
export const relativeLuminance = (r: number, g: number, b: number): number => {
  const channel = (v: number): number => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

const hex2 = (n: number): string => Math.round(n).toString(16).padStart(2, '0')

const whole = (n: number): string => n.toFixed(0)

interface Hsl {
  h: number
  s: number
  l: number
}

const toHsl = (r: number, g: number, b: number): Hsl => {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const chroma = max - Math.min(r, g, b)
  const l = max - chroma / 2
  // a grey has no hue, and no saturation
  if (chroma === 0) return { h: 0, s: 0, l }
  const h =
    max === r
      ? (g - b) / chroma
      : max === g
        ? 2 + (b - r) / chroma
        : 4 + (r - g) / chroma
  return {
    h: h < 0 ? 60 * h + 360 : 60 * h,
    // by the LIGHTNESS. It was split by whether the brightest channel was over
    // a half, which is another question for 36% of the cube: `#800000` came
    // out 34% saturated, and `rotate(0)` changed it (#4382)
    s: chroma / (1 - Math.abs(2 * l - 1)),
    l,
  }
}

// what a browser computes any other CSS color to: oklch(), lab(), var(--x),
// a system color. Mixed with itself IN SRGB, because oklch() and friends
// compute to themselves, and their numbers are not r, g and b (#5446)
const computedColor = (css: string): string => {
  if (globalThis.document === undefined) return ''
  const probe = document.createElement('span')
  probe.style.display = 'none'
  // a declaration the browser doesn't understand leaves the one before it
  for (const color of ['black', css, `color-mix(in srgb, ${css}, ${css})`])
    probe.style.color = color
  pageRoot().append(probe)
  const { color } = getComputedStyle(probe)
  probe.remove()
  return color.replace(/none/g, '0')
}

// The spellings that need no browser: #hex, rgb(), hsl() and color(srgb …),
// with commas or spaces. `undefined` for any other.
const parseColor = (css: string): Color | undefined => {
  const hex = css.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i)?.[1]
  if (hex) {
    const [r, g, b, a = 255] = hex
      .match(hex.length < 5 ? /./g : /../g)!
      .map((digits) =>
        parseInt(digits.length < 2 ? digits + digits : digits, 16)
      )
    return new Color(r, g, b, a / 255)
  }
  // numbers, percentages and degrees; anything else in there is the browser's
  const [, kind, list] =
    css.match(/^(rgb|hsl|color\(srgb )a?\(?([-+\d.%,/\sdeg]+)\)$/i) ?? []
  if (!list) return undefined
  const hsl = /^h/i.test(kind)
  // what a channel is here, and what 1 of it is written as; 1% is always 1%
  const full = hsl ? 1 : 255
  const unit = hsl ? 100 : /^r/i.test(kind) ? 255 : 1
  const [x, y, z, a = 1] = list
    .trim()
    .split(/[\s,/]+/)
    .map((part, index) => {
      const n = parseFloat(part) * (index < 3 ? full : 1)
      return n / (part.endsWith('%') ? 100 : index < 3 ? unit : 1)
    })
  if (Number.isNaN(x + y + z + a)) return undefined
  return hsl
    ? Color.fromHsl(parseFloat(list), clamp(0, y, 1), clamp(0, z, 1), a)
    : new Color(x, y, z, a)
}

// Computed color variable management
let computedColorStylesheet: HTMLStyleElement | undefined
const computedColors = new Map<
  string,
  { varName: string; scale: number; method: string }
>()
let recomputeQueued = false

export class Color {
  r: number
  g: number
  b: number
  a: number

  static fromVar(varName: string, element = pageRoot()): Color {
    return Color.fromCss(getCssVar(varName, element))
  }

  static fromCss(spec: CSSSystemColor | string): Color {
    const css = String(spec).trim()
    // Named CSS colors resolve from the table, so they work with no DOM at all
    // (SSR, workers, tests), like everything parseColor() reads
    return (
      parseColor(cssColors[css.toLowerCase()] ?? css) ??
      parseColor(computedColor(css)) ??
      new Color(0, 0, 0, 0)
    )
  }

  static fromHsl(h: number, s: number, l: number, a = 1): Color {
    h = ((h % 360) + 360) % 360
    // https://www.w3.org/TR/css-color-4/#hsl-to-rgb
    const channel = (n: number): number => {
      const k = (n + h / 30) % 12
      const reach = s * Math.min(l, 1 - l)
      return 255 * (l - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
    }
    const color = new Color(channel(0), channel(8), channel(4), a)
    // Cache the HSL value to avoid re-calculating it later
    color.hslCached = { h, s, l }
    return color
  }

  static black = new Color(0, 0, 0)
  static white = new Color(255, 255, 255)

  constructor(r: number, g: number, b: number, a = 1) {
    this.r = clamp(0, r, 255)
    this.g = clamp(0, g, 255)
    this.b = clamp(0, b, 255)
    this.a = clamp(0, a, 1)
  }

  get inverse(): Color {
    return new Color(255 - this.r, 255 - this.g, 255 - this.b, this.a)
  }

  /** This color with part of its HSL, or its alpha, replaced. */
  private adjust(change: { h?: number; s?: number; l?: number; a?: number }) {
    const { h, s, l, a } = { ...this._hsl, a: this.a, ...change }
    return Color.fromHsl(h, clamp(0, s, 1), clamp(0, l, 1), a)
  }

  get inverseLuminance(): Color {
    return this.adjust({ l: 1 - this._hsl.l })
  }

  get opaque(): Color {
    return this.a === 1 ? this : new Color(this.r, this.g, this.b, 1)
  }

  contrasting(amount = 1): Color {
    // Black or white, whichever has the higher WCAG contrast ratio against
    // this colour. This chose black when `brightness` (BT.601 luma) was above
    // a half, which is not what contrast is measured in: `#009688` got white
    // at 3.67:1 where black gives 5.72:1, and so did 15% of the RGB cube
    // (#4405). The better of the two ratios is never below √21 (4.58:1).
    const l = relativeLuminance(this.r, this.g, this.b)
    const againstBlack = (l + 0.05) / 0.05
    const againstWhite = 1.05 / (l + 0.05)
    return this.opaque.blend(
      againstBlack > againstWhite ? Color.black : Color.white,
      amount
    )
  }

  get rgb(): string {
    return `rgb(${[this.r, this.g, this.b].map(whole)})`
  }

  get rgba(): string {
    const { r, g, b, a } = this
    return `rgba(${[r, g, b].map(whole)},${a.toFixed(2)})`
  }

  get RGBA(): number[] {
    return [this.r / 255, this.g / 255, this.b / 255, this.a]
  }

  get ARGB(): number[] {
    return [this.a, this.r / 255, this.g / 255, this.b / 255]
  }

  private hslCached?: Hsl

  get _hsl(): Hsl {
    return (this.hslCached ??= toHsl(this.r, this.g, this.b))
  }

  get hsl(): string {
    const { h, s, l } = this._hsl
    return `hsl(${whole(h)}deg ${whole(s * 100)}% ${whole(l * 100)}%)`
  }

  get hsla(): string {
    return this.hsl.replace(')', ` / ${whole(this.a * 100)}%)`)
  }

  get mono(): Color {
    const v = this.brightness * 255
    return new Color(v, v, v)
  }

  get brightness(): number {
    // http://www.itu.int/rec/R-REC-BT.601
    return (0.299 * this.r + 0.587 * this.g + 0.114 * this.b) / 255
  }

  get html(): string {
    return this.toString()
  }

  toString(): string {
    // hex2 rounds alpha as it does r, g and b: floor biased it down (0.5 -> 7f)
    const channels = [this.r, this.g, this.b]
    if (this.a !== 1) channels.push(255 * this.a)
    return '#' + channels.map(hex2).join('')
  }

  brighten(amount: number): Color {
    const { l } = this._hsl
    return this.adjust({ l: l + amount * (1 - l) })
  }

  darken(amount: number): Color {
    return this.adjust({ l: this._hsl.l * (1 - amount) })
  }

  saturate(amount: number): Color {
    const { s } = this._hsl
    return this.adjust({ s: s + amount * (1 - s) })
  }

  desaturate(amount: number): Color {
    return this.adjust({ s: this._hsl.s * (1 - amount) })
  }

  rotate(amount: number): Color {
    return this.adjust({ h: this._hsl.h + amount })
  }

  // through HSL, which carries a grey's hue: it has none in r, g and b
  opacity(alpha: number): Color {
    return this.adjust({ a: alpha })
  }

  swatch(): Color {
    console.log(
      `%c      %c ${this.html}, ${this.rgba}`,
      `background-color: ${this.html}`,
      'background-color: transparent'
    )
    return this
  }

  blend(otherColor: Color, t: number): Color {
    return new Color(
      lerp(this.r, otherColor.r, t),
      lerp(this.g, otherColor.g, t),
      lerp(this.b, otherColor.b, t),
      lerp(this.a, otherColor.a, t)
    )
  }

  static blendHue(a: number, b: number, t: number): number {
    const delta = (b - a + 720) % 360
    if (delta < 180) {
      return a + t * delta
    } else {
      return a - (360 - delta) * t
    }
  }

  mix(otherColor: Color, t: number): Color {
    const a = this._hsl
    const b = otherColor._hsl
    return Color.fromHsl(
      a.s === 0 ? b.h : b.s === 0 ? a.h : Color.blendHue(a.h, b.h, t),
      lerp(a.s, b.s, t),
      lerp(a.l, b.l, t),
      lerp(this.a, otherColor.a, t)
    )
  }

  colorMix(otherColor: Color, t: number): Color {
    return Color.fromCss(
      `color-mix(in hsl, ${this.html}, ${otherColor.html} ${(t * 100).toFixed(
        0
      )}%)`
    )
  }

  /**
   * Register a computed color variable. Called by vars proxy when a computed
   * color like `vars.primaryColor50b` is accessed.
   */
  static registerComputedColor(
    outputVar: string,
    sourceVar: string,
    scale: number,
    method: string
  ): void {
    if (!computedColors.has(outputVar)) {
      computedColors.set(outputVar, {
        varName: sourceVar,
        scale,
        method,
      })
      Color.queueRecompute()
    }
  }

  /**
   * Queue a recomputation of all computed color variables.
   * Called when observant stylesheets change.
   */
  static queueRecompute(): void {
    if (recomputeQueued) return
    recomputeQueued = true
    queueMicrotask(() => {
      recomputeQueued = false
      recomputeColors()
    })
  }
}

// what the suffix of a computed variable (`vars.primary50b`) asks for
const adjustments: Record<string, (color: Color, scale: number) => Color> = {
  b: (color, scale) =>
    scale > 0 ? color.brighten(scale) : color.darken(-scale),
  s: (color, scale) =>
    scale > 0 ? color.saturate(scale) : color.desaturate(-scale),
  h: (color, scale) => color.rotate(scale * 100),
  o: (color, scale) => color.opacity(scale),
}

/**
 * Recompute all registered computed color variables and update the stylesheet.
 */
const recomputeColors = (): void => {
  const rules: string[] = []
  for (const [outputVar, { varName, scale, method }] of computedColors) {
    try {
      const { rgba } = adjustments[method](Color.fromVar(varName), scale)
      rules.push(`  ${outputVar}: ${rgba};`)
    } catch (_e) {
      // Skip if the source color can't be resolved, or the suffix is unknown
    }
  }
  if (rules.length === 0) return

  if (computedColorStylesheet === undefined) {
    computedColorStylesheet = document.createElement('style')
    computedColorStylesheet.id = 'tosijs-computed-colors'
    document.head.append(computedColorStylesheet)
  }
  computedColorStylesheet.textContent = `:root {\n${rules.join('\n')}\n}`
}

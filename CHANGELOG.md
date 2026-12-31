# Changelog

All notable changes to **tosijs** are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

For releases before 1.6.0, see the git history (`git log`) and tags.

## [1.12.0] - 2026-12-30

Follow-ups to an outside audit of the 1.11.1 code (#5442, #5447, #5449,
#5450) and to 1.11.1's own review. Twelve change what you get, towards what
the docs promise (marked Breaking), and two change what TypeScript accepts; the
[Migration guide](https://tosijs.net/Migration/#upgrading-to-1120) has what to
check.

### Added

- **`tosijs/eslint` finds a box used as if it were its value.** `if (app.flag)`,
  `app.name === 'Ada'` and `app.nick ?? 'none'` compile and never look at the
  value, because a box is an object. An ESLint rule, `tosijs/no-bare-box`,
  reports them and says what to write: the value, or, in code that makes an
  element, a binding. `checkBoxes(ts, program)` is the same check for a
  project without ESLint. It adds nothing to your app, and tosijs
  still has no dependencies.
  [How to set it up](https://tosijs.net/eslint/) (#5973).
- **`this.isDisabled` on a component** is `true` while it is disabled, by its
  own `disabled` or by a `<fieldset>` it is in
  ([Form Validation](https://tosijs.net/form-validation/#disabled-and-isdisabled),
  #6112).
- **A virtual list has `data-anchor="none"` on its container**, so a page
  that does its own scroll anchoring can tell not to pick one of its rows.
  iOS's WebKit has no `overflow-anchor` and drops the style, which left
  nothing to read there. A `data-anchor` you set yourself is left alone
  (#4685).

### Fixed

- **Breaking: `null`, `undefined` and `false` remove an attribute.** An
  element creator, or a binding, wrote the text `"null"` or `"undefined"`
  where a prop is an attribute (`div({ dataFoo: null })`, a bound path going
  missing), including an SVG `href`, a `style`, and a component attribute
  declared as a number. `true` still sets it empty (`"true"` on SVG, where
  that is the word). One `setAttr()` now serves element creators, component
  attribute reflection and declarative binding, which already did this
  (#5442).
- **Breaking: a list whose `idPath` holds `[`, `]` or `=` throws.** A row's
  path is built from the idPath, and a bracket in it does not parse, so every
  row rendered blank with nothing said. An idPath is a key or a dotted path
  (#5450).
- **Breaking: a form-associated component validates on every value change.**
  Its form value is synced and validated in one place, before `render()`.
  A component with its own `value` setter (committing with
  `queueRender(true)`) was synced and never validated; one whose `render()`
  skipped `super.render()` likewise; and the built-in setter synced twice
  (#5449).
- **Breaking: a form-associated component is disabled only as long as its
  `<fieldset>` is.** The default `formDisabledCallback` set the component's
  own `disabled` attribute. That disabled it by itself, so enabling the
  fieldset changed nothing about it, the browser never called back, and it
  stayed disabled and out of the form's data for good. Now it queues a render
  and leaves `disabled` to whoever set it, as a native control does. Read
  `this.isDisabled` in `render()`, and style `:host(:disabled)` (#6112).

  > If you use tosijs-ui, use 1.21.4 or later with this version: before it,
  > `<tosi-otp>` looks enabled in a disabled `<fieldset>`.
- **Breaking: resetting a form puts a component back to its `value`
  attribute**, as it does an `<input>`. It was emptied. A `defaultValue` of
  your own still wins (#6112).
- **`describe()` says `disabled` for a control in a disabled `<fieldset>`**,
  native or component. It read only the control's own property (#6112).
- **Breaking: `auditAccessibility()` measures contrast on black, red, yellow
  and green.** It took any background with no blue in it (`rgb(0, 0, 0)`) for a
  transparent one and skipped it, so a dark theme was never checked. Two other
  readings were wrong: a tint such as `rgba(0, 0, 0, 0.05)` was measured as solid
  black, which reported errors on readable text and is now skipped, saying so;
  and translucent text was measured as if it were opaque, so faint text passed.
  `contrastRatio()` returns `null` for a background that isn't opaque (#4251).
- **Breaking: a path to a `constructor` or `prototype` an object doesn't have
  reads as `undefined`**, in every spelling (1.6.0 to 1.11.1). Every object inherits a `constructor`, so
  `boxed['user.constructor'].value` was `Object`, and one step on was
  `Object.prototype`, for an app to change by mistake or for someone else's
  key. A table with a column named `constructor` showed
  `function Object() { [native code] }`. Your own keys with those names read as
  before, and so do getters on your classes (#4271, #4383).
- **`[=key]` in a path is the dotted key, for every operation.** Writing
  `undefined` through one changed nothing and said it had, so a share or sync
  delta could be lost; and `m[=k].x` with no `m` made `m` an array, whose keys
  JSON drops (#4796).
- **`a.tosi.value = { ref: b }` stores what `b` holds**, as `a.value = …` does.
  It stored the proxy itself (#5443).
- **`for…of` over an array box you held from before the array existed gives
  proxied rows**, as a fresh read does. It gave raw ones, whose changes
  nothing heard (#5390).
- **Breaking: a list that isn't virtual adds nothing but its rows.** It put two
  empty `.virtual-list-padding` elements around them, which in a grid or a flex
  container took a cell each and a gap, and made `:first-child` match nothing
  useful. A header or footer around a list in SVG stays where you put it, too
  (#5280).
- **Breaking: items in a virtual list have ARIA that is allowed there.** They
  were `listitem`s with `aria-rowindex`, in a list with `aria-rowcount`, and axe
  failed every one. Now a list's items have `aria-posinset` and
  `aria-setsize`; in a container you made a `grid`, `table` or `treegrid` they
  are `row`s with `aria-rowindex`. A `role` in your template is kept (#3638).
- **An element creator gives a function, an object or an array to the
  property.** If a component's field was still `undefined`, or had an accessor
  that returned it, `myPart({ test: (x) => … })` set an attribute holding the
  function's source and left the property alone. An array on an ordinary
  element, or under `data-` or `aria-`, is still an attribute, so
  `strokeDasharray: [4, 2]` works as before (#2464).
- **Several `style` props on one element are merged**, as the docs say. Only
  the last was applied (#5445).
- **A component's declared attribute reads back what was written.**
  `myPart({ mode: 'x' }).mode` was the default until the end of the tick, and
  two writes that change the value but not its text (`true` then `'off'`,
  `false` then `'false'`) didn't render (#5441).
- **`list.tosi.as(total)` runs when a row changes.** Editing an item in place
  left a total or a count of done items as it was. It runs once however many
  rows changed together (#5281).
- **`bind(element, '^.name', …)` works on an element in a row that is already
  there**, and so does inserting a bound element into one. It said the element
  was not part of a list. A `.tosi.as()` that mixes a row's path with another
  resolves there as well (#5444).
- **Breaking: a contract `type` list naming no type refuses every value.**
  `type: []` and `type: [1]` dropped their non-string entries and then
  checked nothing, so they accepted everything; a misspelt string type
  (`['strnig']`) already refused everything (#5491).
- **Breaking: `delete` through a proxy notifies, and deleting a list row
  removes it.** `delete app.user.name` deleted the key and told no one, so
  bound elements kept showing it. It now notifies like a write.
  `delete box.value` deletes what the box names, and a path in one string
  (`delete xin['app.user.name']`) means what it means to a read or a write,
  where it deleted nothing. `share()` and `sync()` pass it on: a message with
  no `value` deletes the key on the other side, where it used to set it to
  `undefined`. A computed property (a getter) there stays. `delete app.items[1]` removes the row, as
  `splice` does, where it left a hole (#5508).
- **TypeScript agrees that a missing path is a box at every depth.** Since
  1.11.1 the runtime gives a box under a missing or `null` record (#5320),
  but `BoxedProxy` distributed over `| undefined` and kept the `?`, so
  `request.seller.name` for an optional `seller`, as Building Apps shows it,
  failed to compile (TS18048, TS2339). Every member is a box now, and a
  value under an optional or nullable record keeps its `undefined` or
  `null`, so `request.seller.name.value` is `string | undefined`. A string
  box under an optional record no longer offers `String` methods, which
  would throw on `undefined`; read `.value` first (#5481).
- **Breaking for TypeScript only: a list template's `item` is typed as the box
  it is.** It was `any` on `.tosi.listBinding()` and the raw row on the
  array's own `.listBinding()`, so `url(item.artwork)`, which hands `url` a box
  and not a string, compiled both ways, and so did a misspelt field on the
  first. Both are errors now, and `item.artwork.tosi.as(url)`, which works,
  compiles by either spelling. The same goes for the selectors of
  `.tosi.listFind`, `.listUpdate` and `.listRemove`. A template may return any
  `Element`: an `article` or SVG row worked and didn't compile. Nothing
  changes at runtime (#5965).
- **Breaking for TypeScript only: a boxed array is typed as what it does.** It
  was typed as an array of boxes with a plain `length`. Its methods have always
  passed your callback raw items and returned raw items, apart from `find`,
  `findLast` and `at`, which box an object they return, and its `length` is a
  box. So `app.rows.push(row)` and `app.rows.find((r) => r.id === 'a')`
  didn't compile, and these did:
  `app.rows.filter((r) => r.done.value)`, which matches nothing, and
  `app.rows.length === 0`, which is never true. Now it is the other way round.
  `app.rows.length > 0` works and no longer compiles, like any other boxed
  number; write `app.rows.length.value > 0`. Nothing changes at runtime
  (#5989).
- **A bound `class` or `style` compiles.** `class: app.name`,
  `class: item.done.tosi.as((v) => (v ? 'done' : ''))` and a box or a
  `.tosi.as()` in a `style` have always worked, and were type errors.
- **`share()` saves a path shared inside another shared path.** With both
  `app` and `app.settings` shared, a change in `app.settings` was saved for
  `app` only, so the next start put the old settings back. (A copy that an
  earlier version saved comes back once more, until `app.settings` changes.)
- **State exported from a module that imports `tosijs/state` can have its
  declarations emitted.** `tsc --declaration` failed with TS2742, because the
  entry didn't export the types a box is made of (#5989).
- **A list of objects with no `idPath` shows the right rows after they
  move.** Each row bound the index it was created at, so removing `b` from
  `a,b,c` showed `a,` (by `splice`, `listRemove`, `delete`, or a raw change
  and a touch), a row added at the top showed `z,z,a,b`, and a filtered
  list was wrong from the start (hiding `a` and `c` of `a,b,c,d` showed
  `a,b`). A row kept for its item now follows it to its index in the list
  (#5620).
- **A virtual list lets go when it leaves the page.** One that scrolls with
  the window (`scrollContainer: 'window'`) left its `scroll` and `resize`
  listeners on it, so the list, its element and its array were kept for good
  and rebuilt on every scroll of whatever page came next. It stops listening
  when it is removed and starts again when it is put back, with its rows as
  they were. In Firefox every virtual list was kept, however it scrolled, by
  the `ResizeObserver` all of tosijs shared; each has its own now (#4242).
- **A static class survives a bound class on the same element**, such as a
  component's host class beside a `class` bound through its creator. The
  first bound update removed it (#5442).
- **A bound `style` object no longer adds a binding per update.** Its
  container entries arrived as proxies and were bound again on every touch
  (#5442).
- **An inline contract gates the path `describe()` gives it.** On an element
  with two bindings (`bindText` and `bindValue`), `describe()` gave the
  contract to the two-way path, while `agent.write()` applied it to both, so
  a write to the label was refused by a contract nothing advertised for it
  (#5447).
- **A `contenteditable` region whose value is withheld says
  `valueWithheld`**, as a form control does, instead of leaving `value` out
  (#5447).
- **`agent.disable()` always finishes.** If a subscriber had retired itself by
  returning `OBSERVER_SHOULD_BE_REMOVED`, `disable()` threw part-way: the
  subscribers after it kept running, `globalThis.tosiAgent` stayed, and calling
  it again did nothing. A WebMCP host that threw while unregistering a tool
  stopped it the same way; the other tools are unregistered now, and the one it
  kept is named in a `console.error` (#4252).
- **`Color.fromCss()` reads `oklch()`, `oklab()`, `lab()`, `lch()`,
  `color-mix()` and wide-gamut colors.** It took their numbers for r, g and b,
  so `oklch(0.7 0.15 200)`, a bright teal, came out nearly black, and
  `contrasting()`, `brighten()` and the accessibility audit went wrong with it.
  A color outside sRGB is clipped to it (#5446).
- **`Color.fromCss()` reads `rgb()` and `hsl()` without a browser.** On a
  server or in a worker `hsl(120, 100%, 50%)` was `#786432`. In a page it no
  longer adds an element and forces a style recalculation for each one
  (#5446).
- **`Color.fromCss()`, `Color.fromVar()` and `getCssVar()` work in a `<head>`
  script.** They threw before `<body>` was parsed (#6071).
- **Breaking: `agent.write()` to a parent path asks the inline contracts below
  it.** `write('app.form', { level: 'seven' })` was accepted where
  `write('app.form.level', 'seven')` was refused (1.8.0 to 1.11.1). What the new value leaves
  out, a row or a field, has nothing to check (#4288).
- **`describe()` lists the map in document order.** It was four walks over
  the page (bound elements, then handlers, then editable regions, then links)
  and listed by walk; it is one now (#5447).
- **A component's value-contract violation is logged again after an empty
  value.** Clearing the field cleared only the empty value's own reason, so a
  bad value with another reason fired `contractviolation` and said nothing on
  the console (#5449).
- **`exerciseComponent()` and `exerciseContract()` compare keys.** An
  expected `{ a: undefined }` was met by `{ b: undefined }` (#5450).
- **`xinProxy(obj, true)` warns once**, not twice (#5450).

### Changed

- **The docs teach `setContractValidator(contractValidator)`**, from
  tosijs-schema 1.15 or later. It checks every item and says why a value was
  refused. The strict `validate` wrapper still works (#5831).
- **A write through a missing record warns.** It still creates the record
  (`request.seller.name.value = 'Ada'` with no `seller`, or an input bound
  to it), and now says so with a `console.warn` once per path, because the
  data it was meant for may not have arrived. A write through `null` still
  throws. Proxy writes only (share and sync deltas are quiet), and
  `settings.quiet` silences it.

### Removed

- **The `_auto_` idPath.** It gave rows ids under a private symbol, so since
  1.0.10 nothing could learn an id to ask for; `[_auto_=…]` is now an
  ordinary idPath (#5450).

### Size

gz bytes against v1.11.1. In `module.js` about 135 is the missing-record
warning, about 120 the `idPath` guard (nearly all its message), about 87
`delete` notifying, and about 70 rows of a list with no `idPath` following
their item. The other fixes came to nothing together, because each group of
them came with a pass that took duplicated code out. Budgets, all
owner-approved: `module.js` and `main.js` 50_050 → 50_500, `index.js` 32_550 →
32_900, `core.js` 29_950 → 30_200, `state.js` 20_550 → 20_700; the reasons are
in [bin/bundles.ts](https://github.com/tonioloewald/tosijs/blob/main/bin/bundles.ts).

| bundle | v1.11.1 | 1.12.0 | Δ |
| --- | --- | --- | --- |
| `index.js` | 31_419 | 31_738 | **+319** |
| `module.js` | 48_717 | 49_110 | **+393** |
| `main.js` | 49_002 | 49_430 | **+428** |
| `core.js` | 28_727 | 29_057 | **+330** |
| `state.js` | 19_224 | 19_666 | **+442** |

## [1.11.1] - 2026-12-17

Bug fixes. Two of them change what you get back, towards what the docs
promise (marked Breaking below); the
[Migration guide](https://tosijs.net/Migration/#upgrading-to-1111) has the
list of what to check.

### Added

- **`'withheld'` is in `describe().version.capabilities`.** It announces
  1.11.0's `valueWithheld` record field, so a reader can tell "this value was
  not withheld" from "this version cannot say". 1.11.0 added the field
  without the capability, which the rule above `AGENT_SURFACE_VERSION` asks
  for; the surface version stays `1.0.0`, because an added optional field
  does not change the shape (#4806).

### Fixed

- **A missing path gives a box at every depth, as
  [Building Apps](https://tosijs.net/Building-Apps/) promises.** One level under a missing key gave a box, two levels gave plain
  `undefined`. So for an optional record (`request.seller.for`, where only
  some requests have a `seller`), building the binding threw `Cannot read
  properties of undefined (reading 'tosi')` for every request without one.
  The box under a missing or `null` value now has boxes under it too, at any
  depth, and they bind when the path appears. Each reads what the path
  engine reads: `undefined`, or `null` through a `null`. A box you kept from
  before its path held an object now answers the way a fresh read does, so its
  children are boxes, not raw values. The same holds for a path named in one
  string, `boxed['request.seller.for']`, the form an observer's
  `boxed[path].value` uses (#5320). Writing through such a box creates the
  missing record (`seller: { for: … }`); writing through a `null` throws, as
  a write through any non-container does.
  **Breaking, towards what the docs promise** (breaking towards correct is
  acceptable when documented): `a.missing.deeper` was `undefined` and
  is now a box, which is truthy, as `a.missing` already was. Test
  `a.missing.deeper.value` instead; `?? fallback` on the box itself no longer
  falls back. The unboxed `xin` proxy is unchanged.
- **`describe()` names every event handler by the same scope rule.** A
  handler held in the binding metadata as a proxy, rather than as the path
  `on()` stores, printed its path under a manifest even when the path was
  undeclared. No public API stores one that way, so this tidies a second copy
  of the rule rather than closing a route an app could take (#4805).
- **`tosiValue()` unwraps a proxy over a missing path, and a function
  proxy.** It took a proxy whose value is `undefined` for "not a proxy" and
  returned the proxy itself, so `b.x = a.missing` stored a live proxy in
  state, and tosijs-ui's `<tosi-table>` crashed when its data was missing
  (#5383).
- **`listFind()`, `listUpdate()` and `listRemove()` read the list as it is
  now.** A proxy kept across `list.value = …` searched the array it was
  created over, so `listRemove()` could splice the wrong row out of the new
  one (#5384).
- **`withAttributes()` composes with `static contract.attributes`.** A
  contract entry that left out `default` threw although `withAttributes()`
  supplied one, and `describe()` lost an attribute's `type` and `default`
  (#5385).
- **A list bound before its array exists renders empty** instead of
  throwing, and a `null` item no longer throws (#5386).
- **A nested `idPath` (`idPath: 'meta.id'`) works in a list binding.** Every
  update detached and reinserted every row, removed rows leaked, and a
  filtered list rendered blank (#5387).
- **An observer that returns `OBSERVER_SHOULD_BE_REMOVED` no longer makes
  the next observer miss that update**, and an observer removed twice no
  longer aborts the rest of the round (#5388).
- **A `.tosi.as()` with several inputs, in a list row, runs once per
  change**, not once per input, and one mixing absolute and relative inputs
  hydrates (#5389).
- **`style: null` removes the style attribute** instead of throwing, a
  `.tosi.as()` inside a `style` object binds, `css()` skips a `null` value
  instead of throwing, and `vars` caches what it is asked for (#5391).
- **A contract's `type` may be an array, and `number` excludes `NaN` and
  `±Infinity`.** In a component's `static contract.value`, or an inline
  `contract` under the agent surface, `type: ['string', 'null']` accepted
  every value without a warning, and `type: 'number'` accepted `NaN` and
  `Infinity`. **Breaking, towards correct**: such a value is now refused as
  any contract violation is. A direct write (`el.value = NaN`) throws a
  `TypeError`, an agent write is refused, and a write through a binding logs
  an error and dispatches `contractviolation`. To accept the value again,
  widen `type` to include it, or check for `NaN` and `Infinity` before you
  assign. `exerciseComponent()` puts a component's starting value back,
  `undefined` included, without throwing, and `describe({ scope })` includes
  the scope element itself in every pass, headings and landmarks included
  (#5392).
- **`share()` and `sync()` don't send an inbound change back out** when it
  lands on a row of a list with an `idPath`, or when two inbound changes to
  one path overlap (#5393). A touch at an index the path engine refuses
  (`rows[01]`) no longer adds id-path touches for another row.
- **A time input's fractional seconds read as milliseconds**: where the
  browser gives no `valueAsNumber`, `00:00:01.5` read as 1,005 ms and now
  reads as 1,500 (`getValue()`, so `bindValue` too); and
  `validateAgainstConstraints()` lets an empty optional field pass
  `minlength`, as a native input does, and keeps the first failing message
  (#5394).
- **A `.tosi.as()` passed as an element's child renders as live text**, as a
  proxy child does. It was read as props, so its paths and its function's
  source became attributes and nothing rendered (#5284).
- **A getter-only property is set as an attribute**:
  `input({ list: 'known-items' })` threw (#5237). A writable property on an
  SVG element is assigned as a property, so
  `svgElements.text({ textContent: 'hello' })` renders its text instead of
  setting an attribute named `textContent` (#5442).
- **`describe()` no longer throws** on a page without `<body>` (a classic
  script in `<head>`) or with a `ShadowRoot` as its scope (#5447).
- **A path with two adjacent brackets reads the right value**:
  `xin['grid[0][1]']` was `undefined`. A path through a function reads the
  property instead of returning the function (#5443).

### Size

gz bytes against v1.11.0. Almost all of it is the thirteen fixes of #5383 to
#5394, #5284 and #5237. Before raising any budget, a pass merged the copies
of existing code those fixes had written and took about 235 back. Budgets, to
keep the 1 kB floor (owner-approved): `module.js` and `main.js` 49_700 →
50_050. `index.js`, `core.js` and `state.js` keep theirs.

| bundle | v1.11.0 | 1.11.1 | Δ |
| --- | --- | --- | --- |
| `index.js` | 30_937 | 31_419 | **+482** |
| `module.js` | 48_231 | 48_717 | **+486** |
| `main.js` | 48_543 | 49_002 | **+459** |
| `core.js` | 28_327 | 28_727 | **+400** |
| `state.js` | 18_921 | 19_224 | **+303** |

## [1.11.0] - 2026-12-05

The agent surface stops behaving like a security layer, because it is not
one (`DECISIONS.md`, 2026-12-05). About 1,200 lines of hardening that
earlier reviews added go, two UI bugs that hardening caused are fixed, and
`describe()` shows what the screen shows.

### Security

- **`read()`, `changes()` and `when()` no longer withhold a path bound to a
  password field.** They returned `⟨secret⟩` for a path learned from the
  page (a password field, an `autocomplete` credential, a hidden input, a
  `data-tosi-secret` region), and now return exposed state as it is. No
  vulnerability is fixed and there is no advisory: this removes a
  convenience. Affected: anyone on 1.8.0 to 1.10.15 who relied on the
  sentinel to keep a credential that lives under an exposed root away from
  an agent. Move it out of the exposed roots; the manifest decides what an
  agent may read (`SECURITY.md` § Scope). `describe()` still keeps a
  password field's value, a hidden input's value, a password-drawing
  component's bound value and a marked region's content off the map.
- **`describe()` printed the typed value of a password field drawn two or
  more levels deep inside a light-DOM component**, such as tosijs-ui's
  `<tosi-field type="password">` (label > span > input), so `tosi_describe`
  could copy it to a model-context host. Affected: 1.10.15 and earlier
  (earlier versions not probed). 1.11.0 withholds it. No advisory:
  `describe()`'s withholding is a precaution against copying a password by
  accident, not a boundary (`SECURITY.md` § Scope), and `read()` of the same
  exposed path returns the value by design.
- **Where the browser provides a WebMCP host, `tosi_write` registers wherever
  the surface allows writes** (`write: true`, or `expose: 'all'`), with no
  separate `allowWrites` opt-in, so a model-context host can write. Affected:
  pages on 1.8.0 to 1.10.15 that granted writes and relied on `tosi_write`
  staying unregistered; pass `webmcp: false` to keep the surface off the host.
  No advisory: the grant is the author's.

### Changed

- **`describe()` decides what to withhold from the element, never from a
  learned path.** Withheld: the value of a password field, a hidden input, a
  component that draws a password field (on its host, whether the field is
  in its shadow root or, new, its light DOM, as in tosijs-ui's
  `<tosi-field type="password">`), a `<select>` whose options include a
  marked one, and anything marked `data-tosi-secret` or inside a marked
  region. An
  element that renders such a value (a mirror, a label) shows what it
  renders. `autocomplete="cc-…"`, `one-time-code`, `current-password` and
  `new-password` no longer mark a field secret: the screen shows what was
  typed.
- **Under a manifest, the map shows the screen.** Links, contenteditable
  regions, components that declare a contract, text that renders undeclared
  state and an unbound control's live value now appear, as under
  `expose: 'all'`. An undeclared path still never appears, and every verb
  still refuses it.
- **Text in the map skips `aria-hidden` subtrees** as well as marked
  regions, the way assistive tech reads the page.
- **`settled()` waits for all state to go quiet**, not only declared state,
  and `notCovered` no longer lists `out-of-scope-state`. Undeclared state that
  keeps changing holds it until its timeout; wait on the end state with
  `when()`.
- **`auditAccessibility()` verdicts can move under a manifest**, because
  links, contenteditable regions, components and text now reach the map; a
  CI gate pinned to `report.failed` may change.
- **WebMCP: `tosi_write` registers wherever the surface allows writes**
  (`describe().writable`: a manifest with `write: true`, or `expose: 'all'`).
  `allowWrites` is accepted and does nothing.
- **`setContractValidator(v, { final: true })` no longer locks the
  validator.** A later replacement warns, as every replacement does; code in
  your page could replace it regardless. The option is accepted and does
  nothing.
- **No document sweep on every call.** Every verb used to scan the whole
  document for secret controls first, measured at about 350 µs at 2,000
  elements and 1–2 ms at 7,000 in Chromium, per call.
- **Smaller, and the budgets follow.** Gzipped, against 1.10.15:
  `module.js` −1,448 B, `main.js` −1,471 B, `index.js` −204 B, `core.js`
  −201 B (the validator lock). The `module.js`/`main.js` budgets drop from
  51,150 to 49,700, `index.js` to 32,550, `core.js` to 29,950, and the npm
  payload budget from 2.6 to 2.5 MB.

### Added

- **`valueWithheld: true` on a wiring record** whose value was withheld while
  the rest of it shows (a light-DOM component drawing a password field, a
  `<select>` with a marked option), so its `⟷ path` does not read as an empty
  field.

### Fixed

- **`aria-hidden` hid content only within 12 ancestors and not across a
  shadow root**, so a bound control deep inside a modal's hidden background
  was mapped. It now hides at any depth, and across shadow roots.
- **The README that `bunx tosijs create app` writes taught the 1.9.0 model**
  ("`expose` scopes the MAP"). It now says the map shows the screen and names
  `data-tosi-secret`. Projects scaffolded earlier keep the old paragraph.
- **A password field wrapped in a `<label>` had no name on the map**
  (`<label>Password <input type=password></label>`), while the same idiom
  named a text field. It is named now.
- **A button holding a hidden input lost its text**:
  `button(span('Sign in'), input({ type: 'hidden' }))` came out with no text
  and `textWithheld: true`. It reads "Sign in".

### Removed

- **`WebMCPAdapterOptions.allowReads`.** It published `tosi_read` and
  `tosi_changes` on a closed surface, which refuses every path. A TypeScript
  caller passing it gets a type error; delete it.

## [1.10.15] - 2026-12-05

Two path-engine fixes, the engine's read and write walks merged into one, and
the agent surface's scope written down: it is a user interface, not a
security layer. **The rewrite of the agent surface's gates (#4312) is not in
this release:** it was reverted before the tag, and the Security section says
why.

### Security

- **The agent surface is a user interface, not a security layer** (tosijs#32
  and #52, closed as out of scope). No code changes, so no advisory.
  Affected: every release with an agent surface (1.8.0 onwards), which this
  scope statement now covers. Its manifest curates what an agent may see and
  depend on; it does not isolate data, so keep sensitive data out of the
  state you expose. The manifest's scope fails closed on any spelling a root
  was not declared in. Secret withholding, declared actions and inline
  contracts match the path as it was bound or declared, and another spelling
  of the same place is not covered. `SECURITY.md` § Scope has the one list;
  `DECISIONS.md` has the reasons. A rewrite that resolved every spelling to a
  place against live state drew three review BLOCKs and was reverted (the
  reviews are in the repository's `reviews/` folder).

### Fixed

- **`[=key]` read nothing on anything with a `length` of 0.** The read walk
  took such a value for an empty array and read `[Number(key)]`, so
  `getByPath({ box: { length: 0, foo: 1 } }, 'box[=foo]')` was `undefined`,
  and so was the proxy's read of `box[=foo].v`. That covers an object with a
  `length` field, a zero-argument function and an empty array. A write to the
  same path landed on `box.foo`. Measured in 1.10.14. (The proxy's read of a
  path that ENDS in `[=key]` takes its own route, and is #4261.)
- **A `[field=value]` selector over a string, a number or an object threw a
  TypeError from inside the engine** (`getByPath(state, 'user.name[id=a]')`).
  It names nothing now and reads `undefined`, as does a selector that matches
  no row, even when the container has a property called `"undefined"`. The
  proxy's own read of a selector over a string still disagrees with the
  engine (#4261).
- **Two more reads on length-0 containers changed with the shortcut:** an
  index into a length-0 object reads the property (`z[0]` where `z` is
  `{ length: 0, 0: 'zero' }` reads `'zero'`, not `undefined`), and
  `[=__proto__]` over one throws `UnsafePathError`, as it does over any other
  container, instead of reading `undefined`.

### Changed

- **`getByPath` and `setByPath` are one walk** (`walk()` in `by-path.ts`).
  They were two, and had drifted: the first fix above was a shortcut only the
  read walk had. Reading and writing now differ only in their guards (a write
  refuses `constructor` and `prototype` on the way down, descends only into
  its own members and creates what is missing) and in the last step. A
  `[=key]` segment still takes its own step through `byIdPath`. Speed measured
  at parity on 2026-12-05: within 5 ns per call on a 1,000-row state. A
  generated test writes 20,000 distinct paths and requires each of the 4,871
  the write accepts to read back.

## [1.10.14] - 2026-12-04

One security fix in how a path is read (a malformed array index), two
`Color` fixes, and `Component` no longer writing a component's private
`_value`. `tosijs/debug` and `tosijs/safe` are retired, and both still
resolve. **The agent surface's spelling gates (tosijs#32 and #52) are not
fixed here:** the candidate fix was reverted before the tag, and the
Security section says what stays open.

**Breaking only for code that relied on a defect**, which is why this is a
patch: compatibility there would preserve the defect (`DECISIONS.md`,
"Breaking changes wait for 2.0"). Each such entry is marked **Behaviour
change** and says what used to pass and now throws or comes out different:
a malformed array index, colours derived through HSL, `contrasting()` on
saturated mid-tones, and a component with its own `value` setter.
[Upgrading to 1.10.14](https://tosijs.net/Migration/#upgrading-to-11014)
lists what to check.

What the release costs, gzipped, from the build of the release commit:

| bundle | 1.10.13 | 1.10.14 | Δ gz |
| --- | --- | --- | --- |
| `index.js` | 31_271 | 31_151 | **-120** |
| `module.js` | 49_914 | 49_695 | **-219** |
| `main.js` | 50_221 | 50_014 | **-207** |
| `core.js` | 28_648 | 28_541 | **-107** |
| `state.js` | 18_799 | 18_952 | **+153** |

The shortened messages and the deleted dead code (below) took more out than
the colour and path-engine fixes put in, except in `state.js`, which carried
almost none of either. The npm package is 2.36 MB unpacked.

Budgets, against 1.10.13: `module.js` and `main.js` come down 350 each, and
`index.js`, `core.js` and `state.js` go up 250, 150 and 550. The raises are
the owner-approved room for WCAG `contrasting()` (2026-11-29, #4405), net of
the decreases that followed the messages and the dead code down.

### Security

- **A malformed array index named a row, and got past redaction** (board
  #4338). The path engine read a bracket segment with `parseInt`, which takes
  the digits it finds and ignores the rest. So `rows[ 0]`, `rows[0x0]` and
  `rows[0abc]` were all row 0, under spellings the agent surface's redaction
  did not recognise: `agent.read('rows[ 0].pw')` returned a password that
  `agent.read('rows[0].pw')` withholds.
  **Affected: 1.8.0 to 1.10.13**, every release with the agent surface
  (reproduced on 1.10.13).
  An index is now `0`, or digits with no sign, space or leading zero. Any
  other spelling names no row: a read answers `undefined`, and a write or a
  delete throws and changes nothing.
- **Known, and not fixed here: the agent surface's gates still compare the
  path as the caller spelled it** (board #4312; tosijs#32 and #52). The rule:
  a place named by a different spelling from the one its binding or
  declaration used gets past the gates in `read()`, `describe()`,
  `changes()` and `write()`. That holds for an index, a dotted index
  (`rows.0`), an id selector (`rows[id=r1]`), `[=key]` and any
  `[prop=value]` selector, in either direction, whether or not the list has
  an `idPath`. Under a manifest, on 1.10.13 and on this release, for example:
  - `read('app[=login].password')` returns a secret that
    `read('app.login.password')` withholds, and `read('list[label=work]')`
    returns a row with its password;
  - with a password field bound to `rows[0].pw`, `read('rows.0.pw')` and
    `read('rows[id=r1].pw')` return it, and the id spelling still does after
    the rows are sorted or the row's id is edited;
  - a dictionary with digit keys has two spellings (`users[42]` and
    `users.42`), and the one the binding did not use reads the secret;
  - a selector on the secret field itself (`cards[pin=0917]`) answers whether
    a guess is right;
  - `describe()` publishes a secret through a second element that binds it
    under another spelling (`span({ bindText: 'list[label=work].pw' })`), and
    `changes()` reports a secret under a row's id spelling after the rows
    move and the app writes it;
  - `write('app[=checkout]', x)` replaces a declared action with data, and so
    does `write('rows[id=r1].go', x)` for an action declared as
    `rows[0].go`; `write('app.gate[=level]', x)` skips an inline contract,
    as does a write to a parent path (board #4288).

  **Affected: 1.8.0 to 1.10.14**, every release with the agent surface.
  This release's candidate resolved every spelling to one string before the
  gates, and was reverted before the tag. Its review
  (`reviews/1.10.14-pre-release.md`) found two regressions in it: a key
  holding `]` turned a path the engine refuses into a valid one a level
  deeper, past a declared action and both kinds of contract; and a secret
  filed under one spelling read in cleartext once the rows were sorted. Tests
  in `src/agent.test.ts` pin both regressions back to 1.10.13's behaviour, for
  the spellings they used: the sorted-rows test asks by index, and the id
  spelling of the same row is one of the open routes above. A path's
  canonical spelling depends on
  live state (row order, id values, which lists have an `idPath`), so the
  planned fix compares the places paths resolve to at the moment of the
  check, not their spellings.
  Until then, as in 1.10.13: treat redaction as defence in depth beneath the
  manifest's scope, and do not count on an inline contract or a declared
  action to stop a writer you gave `write: true`. A model host needs
  `write: true` and `allowWrites: true` to write.

### Fixed

- **`Color`'s RGB to HSL conversion was wrong for about a third of colours**
  (#4382, reported by tosijs-ui). It chose its saturation formula by the
  brightest channel where the formula is split by lightness, so any colour
  with a channel above a half and a lightness below it came out less
  saturated than it is: dark red `#800000` reported 34%, not 100%. Every
  operation that goes through HSL (`brighten`, `darken`, `saturate`,
  `desaturate`, `rotate`, `inverseLuminance`, `opacity`, the HSL blends, and
  the `.hsl` / `.hsla` strings) started from that, so an operation that should
  change nothing did: `Color.fromCss('#800000').rotate(0)` was `#552b2b`. And
  a colour had two HSLs, the right one if an operation made it and the wrong
  one if it was parsed from its own hex, which gave tosijs-ui two different
  dark themes from one palette. `rotate(0)` now returns the same colour for
  every colour sampled (140,608 of them; it changed 36% before).
  **Behaviour change, and you will see it:** a colour derived from an
  affected one comes out more saturated than it did, which is what was asked
  for. `Color.fromCss('#d92270').darken(0.15)` is `#b81d5f`; it was
  `#b61f60`. A theme built by darkening, brightening or inverting brand
  colours will shift. Unchanged: greys, colours whose lightness is a half or
  more, and colours with no channel above a half.
- **`Color.contrasting()` chose the worse of black and white for about 15% of
  colours** (#4405, reported by tosijs-ui). It chose black when `brightness`
  (BT.601 luma) was above a half, which is not what contrast is measured in.
  On `#009688` it gave white at 3.67:1 where black gives 5.72:1, and on
  `#ff0000` white at 4.0:1 where black gives 5.25:1; on a 4,096-colour grid
  it picked the lower ratio 613 times, and 573 of those picks failed WCAG AA
  (4.5:1) where the other colour passes. It now picks whichever has the
  higher WCAG contrast ratio, so `contrasting()` is never below 4.58:1 (√21)
  against an opaque colour. The docs claimed it matched CSS
  `contrast-color()`; that claim is gone. The relative-luminance function is
  now shared with `auditAccessibility()`'s contrast rule, which had its own
  copy. **Behaviour change:** text coloured with `contrasting()` on a
  saturated mid-tone (teal, red, green) turns from white to black.
  `brightness` itself is unchanged and still BT.601.
- **A malformed array index could write or delete the wrong row** (#4338),
  in any app, with or without the agent surface. `rows[0x2] = x` wrote row 0,
  `rows[1abc] = x` wrote row 1, `rows[abc] = x` reported success and added a
  property called `NaN`, deleting `rows[abc]` deleted row 0, and deleting
  `rows[-1]` deleted the last row. All of these now throw and change nothing.
  **Behaviour change:** a path that relied on the old reading (`rows[01]`,
  `rows[ 1]`, `rows[-1]` for the last row) reads `undefined` and throws on a
  write. Write the index as plain digits.

- **`Component` no longer writes your component's private `_value`** (#4254).
  The base class wrote a property called `_value` on every instance:
  `undefined` in the constructor, and the `value` attribute every time the
  element was connected. Nothing in tosijs read it. But a component that
  implements `value` as its own getter and setter usually keeps its store in
  `private _value`, so the attribute string landed in that store without the
  setter being asked, and landed again on every re-attach, undoing any change
  made since. Now such a component is handed the attribute through its own
  setter, once, on first connect, after its content is built.
  **What changes for a component with its own `value` accessor:**
  - its setter runs once on first connect if the element has a `value`
    attribute (it did not run before), so it can normalise, parse or refuse;
  - moving the element in the document no longer resets its value;
  - a store that starts `null` is seeded too (the old write skipped it);
  - a getter with no setter is not seeded: add a setter.

  A component with an ordinary `value = …` field behaves as before. No
  instance carries an own `_value` property any more.

### Changed

- **Five advisory messages are shorter and end in a link** (#4285). A message
  that gives advice now says what it found and what to write instead, then
  links to the docs section that explains why. The explanation used to ship in
  every bundle. The five:
  - the `on<Event>` member-name warning (566 characters to about 250) and the
    `onResize` deprecation link to
    [Naming handlers](https://tosijs.net/component/#naming-handlers), a new
    section of the component page;
  - the `xinSlot()`, `<xin-slot>` and `blueprint()` deprecations link to
    [the rename table](https://tosijs.net/Migration/#deprecated-but-still-working)
    in Migration.md.

  Every sentence taken out of a message is on the page it links to. The
  long-list warning's link is now a full URL, so a console makes it
  clickable. **If a test of yours matches on warning text,** these six
  strings changed.
  Nothing that reports a fault changed: a contract that is not enforced, a
  binding that threw, a refused blueprint source and the agent surface's
  refusals read as before. That is the rule `settings.quiet` already draws
  between advice and a defect report, and it is why the saving is small.

  Measured at that change (611e7ab1), not at the release: the security and
  colour fixes above came after it and added bytes. The release's totals are
  at the top of this entry.

  | bundle | 1.10.13 | 611e7ab1 | Δ gz |
  | --- | --- | --- | --- |
  | `index.js` | 31_271 | 30_977 | **-294** |
  | `module.js` | 49_914 | 49_600 | **-314** |
  | `main.js` | 50_221 | 49_911 | **-310** |
  | `core.js` | 28_648 | 28_351 | **-297** |
  | `state.js` | 18_799 | 18_804 | **+5** |

  The budgets for the first four came down by 250 with it. `state.js` grew
  by the `https://` on the long-list link.
- **The shipped `llms.txt` follows [llmstxt.org](https://llmstxt.org/)**: an
  H1, the description as a `>` summary, then the pages. It comes from the doc
  system in tosijs-ui, which this repo now builds its site with at 1.20.1
  (was 1.16.38). The site also gains `llms-full.txt`, the whole manual as one
  markdown file, and a `/page.html` copy of every page for hosts that resolve
  extensionless paths. Nothing in the library's bundles changed. Two
  build-only advisories (cross-spawn GHSA-ghv9-86vm-4v8m, ws
  GHSA-37g9-w4hg-h9qr, both reached through dev tooling) are cleared by
  `overrides` pins to the patched releases.
- **The css page no longer says `contrast-color()` has no browser support.**
  It has been in every major engine since Chrome 147 (April 2026), and the
  note now carries a date so the next release re-checks it.

### Removed

- **Dead code** (#4274). Fifteen things nothing used: a module nothing
  imported (`object-property-list`), a binding counter nothing read, a
  registry of made components nothing consulted, three unreachable branches
  and their like. **Nothing you can import changed:** `tosijs`,
  `tosijs/core` and `tosijs/state` export the same 90, 59 and 24 names.

### Deprecated

- **`tosijs/debug` and `tosijs/safe` are retired.** They were two experimental
  bundles built by running a converter over the source, to carry runtime type
  checks. No check ever fired in them, so they behaved exactly as `tosijs`
  does, at 259 kB each. **Both subpaths still resolve.** They are now the
  ordinary library, the same module instance as `tosijs` (importing both used
  to give an app two state registries), and they warn once. Import `tosijs`
  instead; the subpaths are removed in 2.0.
  The npm package is about 2.4 MB unpacked, down from 2.85 MB.

## [1.10.13] - 2026-11-27

Four defects found by lining up duplicate code for the lean plan
(`reviews/lean-plan-2026-11.md`), and the documentation that was wrong. None
is new in 1.10.12.

### Security

- **A contract validator that returns `false` was read as "valid"** (#4250).
  `setContractValidator()` documented its verdict as `true` or an `Error`, and
  the check read `verdict.message`, which is `undefined` for `false`; both
  callers took "no reason" as "no violation". tosijs-schema's `validate`
  returns a boolean, and the unenforced-keyword warning said to register it
  directly, as did the `{ final: true }` example. Doing that enforced nothing
  beyond the built-in `type` / `enum` / `const` subset, on component `value`
  contracts and on `agent.write()` through an inline contract, and silenced
  the warning that would have said so. **Anything but `true` is now a
  violation**: `false`, `undefined`, a result object, a Promise. An `Error`
  still gives the reason; without one it is "schema violation".
  **Affected: 1.8.0 to 1.10.12**, if you registered a validator that returns a
  boolean. A validator that returns `true` or an `Error` was always enforced.
  **Register it strict.** The docs and the warning now teach
  `setContractValidator((value, schema) => validate(value, schema, { strict: true }))`.
  Bare `validate` checks a sample of a large array or object: one bad item
  in a 1,000-item array was accepted at 900 of the 1,000 positions (the same
  on tosijs-schema 1.6.0 and 1.14.0), and the positions are predictable. On
  1.6.0 it also skipped `maxProperties`. The wrapped example in earlier
  releases sampled the same way.
  **What an inline contract covers on `agent.write()`:** the path as the
  binding spells it. A respelling, or a write to a parent path, is not
  checked (the last entry here, and board #4288).
  **Behaviour change:** a validator that returned some other truthy value to
  mean "valid" now refuses everything. Return `true`.
  **Type change:** `ContractValidator` returns `boolean | Error`; it was
  `true | Error`. Code that reads `.message` from a validator's result after
  checking only `!== true` needs an `instanceof Error` check to compile.
- **A read could hand out the raw prototype through `__proto__`** (found
  while fixing #4241, and by this release's review). 1.10.11 made the proxy
  refuse `__proto__` as a key. Two ways round it were left:
  - the `[=key]` spelling: `proxy['[=__proto__]']` passed the check as
    `=__proto__` and came back as a boxed scalar, whose `.value` (and
    `tosiValue()`, and `valueOf()`) was `Object.prototype` itself;
  - any path where `__proto__` is not the last segment
    (`boxed['map.__proto__.value']`, `boxed['map[=__proto__].value']`),
    because the base of a compound path is resolved by the path engine, whose
    reads were unguarded.

  Nothing wrote through the proxy, so no guard ran: app code that changed
  what it had read changed every object. And under `expose: 'all'`,
  `agent.call('list[=__proto__].push', x)` ran `push` on `Array.prototype`
  and left `[][0] === x` page-wide. The path engine now refuses `__proto__`
  for a read, as it always has for a write: every compound path and every
  `.value` resolves through it. The proxy also refuses the key of a `[=key]`
  segment. `src/proto-corpus.test.ts` generates the spellings that earlier
  releases listed by hand: 5,187 probes, none returns a built-in prototype
  or a proxy over one, and 583 do with the two read guards removed.
  **Affects every version tested, 1.6.0 to 1.10.12.** It is reached by app
  code that indexes a proxy with an untrusted key or path and then mutates
  what it read, or by a caller-chosen path into `agent.call()` under
  `expose: 'all'` (reproduced on 1.10.12; a manifest refuses it, and so do
  the WebMCP tools, which are generated per declared action). Writes through
  the proxy, `agent.write()`, `share()` and `sync()` were already refused.
  **Behaviour change:** most paths with `__proto__` in them now throw, where
  only a final `__proto__` key did. A few spellings read `undefined` or stop
  at a scalar instead (`map[__proto__].x`, a path that runs past a string;
  board #4261); none returns a prototype. Recognise the refusal by
  `error.name === 'UnsafePathError'`: the class is not exported.
  **Not fixed here:** the agent surface reads bound paths without catching
  that refusal. An element bound to such a path makes `agent.describe()`
  throw until it leaves the DOM (one bound to a final `__proto__` already
  did), `agent.when()` on such a path throws where it should reject, and one
  such path in the ledger stops `agent.changes()` (board #4321).
  **Not closed here:** a path that goes through an inherited `constructor`
  still reads the built-in constructor (board #4271; the same test pins it as
  an expected failure). Do not mutate a value you read with an untrusted key.
- **Appending `=` to an id read a secret in cleartext through the agent
  surface** (#4241). The proxy split an id segment on every `=`, so
  `agent.read('rows[id=r1=]')` returned the row whose id is `r1`, under a
  spelling the redaction did not recognise: a `pw` that
  `read('rows[id=r1]')` withheld came back in cleartext. Closed by the id
  lookup fix below.
  **Affected: 1.8.0 to 1.10.12**, every release with the agent surface
  (reproduced on 1.10.12).
- **Known, and not fixed here: the agent surface's gates compare the path as
  the caller spelled it** (board #4312; same cause as tosijs#32 and #52).
  Under a manifest, `write('app[=checkout]', x)` gets past the guard on a
  declared action, `write('app.gate[=level]', x)` gets past an inline
  contract, and `read('app[=login].password')` returns a secret that
  `read('app.login.password')` withholds. All three are the same in 1.10.12.
  A model host needs `write: true` and `allowWrites: true` to write. Until it
  is fixed, treat redaction as defence in depth beneath the manifest's scope,
  and do not count on an inline contract or a declared action to stop a
  writer you gave `write: true`.
- **npm notice:** the notice on `>=1.8.0-0 <1.10.11` tells users to upgrade
  to 1.10.11, which the entries above affect. It moves to `<1.10.13`,
  pointing here, when this version is published.

### Fixed

- **Case conversion followed the browser's language** (#4239). `camelToKabob`
  and `kabobToCamel` used the `toLocale*` string methods. In a Turkish or
  Azerbaijani locale `I` lower-cases to dotless `ı` and `i` upper-cases to
  dotted `İ`, so `css({ '.x': { alignItems: 'center', zIndex: 2 } })` emitted
  `align-ıtems: center; z-ındex: 2px;`, `elements.myInput()` made
  `<my-ınput>`, a component named from its class (`TosiInfoIcon`) failed the
  tag check and became `custom-elt0`, and an `initAttributes` key such as
  `maxItems` was observed as `max-ıtems`, so `max-items="7"` in markup never
  arrived. Reproduced with the published 1.10.12 bundle in Firefox and WebKit
  with a Turkish locale; WebKit is every browser on iOS. Chromium did not
  reproduce under locale emulation, so Chrome on a Turkish operating system is
  unverified. **Every earlier version is affected.** The conversions now use
  the locale-independent methods, in one implementation (two copies are
  gone). `tests/locale-case.pw.ts` runs under `tr-TR` in Firefox and WebKit.
- **`null` inside an array threw when read through a proxy** (#4240).
  `xin.list[0]`, `xin['list[0]']`, `boxed.list[0]` and `for…of` all threw "A
  Proxy's 'target' should be an Object", and so did `agent.read('list[0]')`.
  It now reads as `null`. With it:
  - an id lookup over an array that holds a `null` (`xin['list[id=x]']`, and
    `agent.read()` or `agent.write()` by id) threw "null is not an object" from
    the path engine, and now finds its row;
  - the path engine answers `null` for a path that runs through `null`, as the
    proxy always has, where it threw a `TypeError`.

  A list binding over such an array still reports that a binding threw: it
  expects its items to be objects (#4261).
- **An object with no prototype came back from the proxy unproxied** (#4240),
  with no `.path` or `.value`, and a write through it notified nobody.
  `Object.groupBy()` returns such objects, and so does a regex match's
  `groups`. They are proxied like any other object now, and writing a property
  of one held in an array no longer throws "expected Object". The same goes
  for an object from another realm (an iframe).
  **Behaviour change:** reading such an object from state gives a proxy where
  it gave the raw object. `tosiValue()` or `.value` gives the object.
- **An id containing `=` named another row through the proxy** (#4241). With
  ids `YWJj` and `YWJj=` (base64 padding), `xin['list[id=YWJj=]']` returned
  the unpadded row, and its `.path` named a row it was not holding. The same
  path with a property after it (`list[id=YWJj=].name`) was already correct.
  The proxy now asks the path engine, like every other id-path read. (Only
  for a real id segment: `[=text]` on an array is still the item whose text
  is `text`.)
  **Behaviour change:** if two rows share an id, `xin['list[id=1]']` and
  `xin['list[id=1].name']` now name the same row. Which of the two rows is
  not specified. The proxy used to name the first, while the path with a
  property after it could name another.
  A by-id read that ends at the row is now a map lookup where it scanned the
  array: on a 10,000-row list, about 0.2 ms became about 0.0003 ms (Bun,
  measured). One that finds nothing, or that asks for a row appended since
  the last lookup, rebuilds the map, at about twice the cost of the old scan
  (0.2 ms to 0.4 ms).
- **A row whose id is a name every object inherits** (`__proto__`,
  `constructor`, `valueOf`) is an id like any other. The path engine's id map
  was a plain object, so `list[id=__proto__].name` read `undefined`, and an
  upsert at `list[id=valueOf]` stored its row under the function's source
  text and reported success. Found by this release's review.

### Added

- **`src/proxy-vs-path.test.ts`** generates state trees and every path into
  them, and asks the walk, `getByPath`, `xin[path]` and `boxed[path]` the same
  question. The proxy and the path engine were written separately and nothing
  compared them. Six disagreements it found are **not fixed here**; each is
  pinned as a test that fails on purpose (#4261): adjacent brackets
  (`grid[0][1]` reads `undefined` through the proxy), a final `[=key]` segment
  through `xin`, object keys that contain `=` or `.`, a path that runs past a
  scalar, and `[=key]` on an object that has `length: 0`.

### Documentation

- **The README's component example threw when run** (`css()` around a
  `shadowStyleSpec`). Corrected, and run.
- **`Migration.md` repeated secrecy advice the agent page had retracted.** It
  said that marking the control itself works in the three shapes of tosijs#41.
  It does not (re-checked against this release): mark the element that
  carries the binding, or an ancestor of it.
- The list binding documented `initInstance` and `updateInstance` options,
  which do not exist, and left out `filter` and `needle`.
- `<xin-slot>` was listed as removed in 1.8.0. It is still registered,
  composes, and warns until 2.0.
- `styleNode` was described as what gives a component a shadow root
  (`shadowStyleSpec` does; `styleNode` is deprecated). The metadata page
  documented the deprecated `xinValue()` / `xinPath()` in place of
  `tosiValue()` / `tosiPath()`. The CSS page taught `initVars()` with a
  `toHTML` that `Color` does not have.
- Smaller ones: `Stylesheet()` for `StyleSheet()`, `Color.fromCSS()` for
  `fromCss()`, a throttle example that called `debounce` twice, a `:root`
  example with a comma for a colon, a live list example that called `touch`
  without importing it, and two hand-typed "15 kB" figures for the agent
  surface (README's figure is generated).

### Sizes

Gzipped, against 1.10.12, from the build's ledger: `index.js` +28 B, `core.js`
+32, `state.js` +3, `module.js` -24, `main.js` -24, `module.debug.js` -31,
`module.safe.js` -42. No budget moved.

## [1.10.12] - 2026-11-18

Three fixes reported by tosijs-ui 1.18.0.

### Fixed

- **`on()` handlers inside a Component's shadow root now see events that are
  not composed** (#4160). `change`, and most events a component dispatches
  itself, stop at their shadow root, so the delegated listener on `<body>`
  never saw them: `onChange` on a field in a shadow-DOM component silently
  never fired. Each shadow root a Component attaches now gets the same
  delegated listeners, for non-composed events only (composed ones are still
  handled once, at `<body>`), and only for events that start inside that
  root: content slotted into it is still handled once, at `<body>`. Delegation of a non-composed event stops at the
  root, where the event itself stops, so a light-DOM ancestor's handler does
  not fire for it. Shadow roots tosijs did not attach still see composed
  events only. Verified in-browser by a doc test (*bind* page).
  **Blast radius:** a component that worked around this with its own
  listeners (tosijs-ui's `<tosi-theme-editor>`) will now see each such event
  twice, once from each, until the workaround is removed.
- **`StyleSheet(id, spec)` with an id that is already a `<style>` updates that
  element in place** and returns it (#4161). Calling it on every theme change
  used to add a `<style>` to `<head>` each time. If the earlier spec was a
  proxy, it stops driving the sheet, so a stale theme cannot overwrite the new
  one (also when the old sheet was removed from `<head>` in between). tosijs-ui's `replaceStyleSheet()` is no longer needed.
- **`vars`: a hyphen before trailing digits keeps them in the name** (#4159).
  `vars['elevation-2']` is `var(--elevation-2)`; it used to be
  `calc(var(--elevation-) * 0.02)`, so a variable whose name ends in digits
  had no spelling. `vars.elevation2` is unchanged (trailing digits scale), and
  the rule is now stated where `vars` is introduced. No warning is added: the
  value of the variable is only known to the browser, after the fact.

## [1.10.11] - 2026-11-11

### Security

- **Indexing a proxy with `'__proto__'` handed out the raw prototype**
  (GitHub #56, from a closed-source app). `proxy.map['__proto__'].x = v` wrote
  `Object.prototype.x`, and a boxed string's `['__proto__']` reached
  `String.prototype` the same way. The bite was a computed key from data:
  `settings[storageKey].value = …` with `storage-key="__proto__"` in markup, or
  a key from parsed JSON (where `__proto__` is an ordinary own key). The proxy's
  `get` now refuses `'__proto__'` with the same `UnsafePathError` the string-path
  spelling (`xin['a.__proto__.x']`) already threw, checked on the key after the
  trap normalises it, so the bracketed and compound spellings
  (`proxy['[__proto__]']`, `xin['app.map[__proto__]']`) are refused too.
  `constructor` and `prototype` were already refused when descending, and
  remain readable as data keys.
  **Behaviour change:** reading `proxy.__proto__` now throws where it returned
  a value. `Object.getPrototypeOf(proxy)` is unaffected (it is a different
  trap), and is the spelling to use.
  Unlike 1.10.10's `[=key]` fix, this is reached only by app code indexing a
  proxy with an untrusted key: `agent.write()`, `share()` and `sync()` take
  string paths, which were already guarded.
  **Affects every version tested, 1.5.0 through 1.10.10** (the boxed-string
  spelling since 1.6.0; versions before 1.5.0 were not probed and are
  presumably affected). **Deprecated on npm (2026-11-18):**
  `>=1.8.0-0 <1.10.11`, pointing at 1.10.11 and replacing 1.10.10's notice
  (which pointed at a version this affects). Older lines are not deprecated:
  this hole needs app code that indexes a proxy with an untrusted key, and
  deprecating every version since 1.5.0 would bury the notice for 1.10.10's
  issue, which is reachable from untrusted sync and agent input by default.

### Added

- **`enableDeclarativeBinding()`: bindings declared in markup** (#3254, and
  GitHub #54, from a closed-source app). Markup that can't carry a script (a model's
  output, a saved view, a server-rendered fragment, a doc page under a strict
  CSP) can be live: `data-tosi-text`, `data-tosi-value`,
  `data-tosi-bind-value`, `data-tosi-attr-*`, `data-tosi-prop-*` and
  `data-tosi-on-*` become ordinary `bind()` and `on()` calls. Nothing is
  evaluated. It is opt-in and closed by default: markup may only read, write
  and call the paths you grant (`read`, `write`, `actions`). `actions` match
  exactly, as the agent surface's do, so granting `app` never makes
  `app.items.splice` callable; a two-way binding may not write on, under or
  above a granted action (the agent surface's SEC-9 rule, shared with it); an
  unknown option or a malformed grant throws. Showing is not
  acting: binding into `href`, `src`, a component property or any target not
  known to be inert also needs an `actions` grant; `<script>` and `<style>`
  are never bound (an empty parser-inserted script runs text set into it);
  `on*`, `innerHTML`, `outerHTML` and `srcdoc` are never bound; a
  `__proto__`, `constructor` or `prototype` segment is not a plain path; a
  two-way binding writes only over a leaf, never an object or function;
  `data-*` targets are not inert (htmx reads `data-hx-*` as behaviour); and
  only gesture events
  (`click`, `input`, `change`, `submit`, keys) may call anything. A handler is
  a state path, called like `on(el, 'click', 'app.save')`. Not in
  `tosijs/core` or the `<script>` build; an app that doesn't import it doesn't
  carry it.

### Fixed

- **WebMCP on Chrome: an unhandled `AbortError` on every enable, and tools
  that outlived `disable()`** (GitHub #57, from a closed-source app). Chrome's
  `registerTool(tool, { signal })` returns a promise that rejects with
  `AbortError` when the signal aborts, and its `getTools()` is async. The
  adapter left the promise unhandled, and its capability probe read the
  `getTools()` promise as a list, threw, and concluded abort was unsupported,
  so revocation fell back to stubbing. A promise-returning `registerTool` is now
  taken as the host honouring the signal (no probe needed); an `AbortError` is
  expected and ignored; any other rejection is a refusal, warned about and
  removed from `agent.webmcp.tools`, which used to claim it. The probe
  awaits an async `getTools()` and caches the answer for the next
  registration. Verified against a mock of Chrome 156's shape, not yet a real
  Chrome (#4040), so keep a `modelContext` Proxy workaround until that check.
- **`share()` threw over plain http** (#3985, reported by tosijs-ui from
  tosijs-pattern). Its per-tab id came from `crypto.randomUUID()`, which
  exists only in a secure context, so on an http page with a non-localhost
  name (or a LAN IP) the first `share()` threw and nothing was shared. The id
  now comes from `crypto.getRandomValues()`, which exists everywhere.

### Size

gz bytes against v1.10.10. Most of it is `enableDeclarativeBinding()`, which
the whole-bundle figures for `module.js`, `main.js` and the debug/safe builds
include; an ESM app that doesn't import it shakes it away. `index.js`,
`core.js` and `state.js` don't carry it, so their growth is the three fixes. Budgets, to
keep the 1 kB floor (owner-approved): `module.js` and `main.js` 50_500 →
51_500, `module.debug.js` and `module.safe.js` 67_000 → 69_000.

| bundle | v1.10.10 | 1.10.11 | Δ |
| --- | --- | --- | --- |
| `index.js` | 30_953 | 31_026 | **+73** |
| `module.js` | 48_100 | 49_669 | **+1569** |
| `main.js` | 48_407 | 49_983 | **+1576** |
| `core.js` | 28_348 | 28_393 | **+45** |
| `state.js` | 18_647 | 18_686 | **+39** |
| `module.debug.js` | 65_402 | 67_310 | **+1908** |
| `module.safe.js` | 65_249 | 67_173 | **+1924** |

## [1.10.10] - 2026-10-29

### Security

- **A `[=key]` path segment bypassed the prototype guard** (found by the
  1.10.10 pre-release review). **Affects 1.8.0 through 1.10.9.** `[=key]` is a
  key access spelled as an id-path, and `setByPath` guarded only the dotted
  spelling, so through `agent.write()` (including its contract proposal clone),
  `share()` inbound and `sync()` inbound:
  - `app.cart[=constructor].x = 1` set a property on the global `Object`, and
    `…[=constructor].assign` could replace `Object.assign` for the origin;
  - `app[=__proto__] = { isAdmin: true }` reassigned a registry object's
    prototype, so the write showed up nowhere in the map or the audit ledger.

  `[=key]` now takes exactly the dotted key's guard (`__proto__`, `constructor`
  and `prototype` refused when descending, `__proto__` at the leaf), and an
  `[idPath=value]` idPath may not name them either. A table test covers every
  segment syntax `pathParts` emits against every forbidden name; the agent,
  share and sync sinks each have a test that fails on 1.10.9.

  Every affected published version (1.8.0-rc.1 through 1.10.9) is deprecated
  on npm, pointing at 1.10.10 (2026-10-31); superseded on 2026-11-18 by the
  1.10.11 notice, which covers this range too.

### Fixed

- **`agent.call()` refused with plain `Error`s** (#53, reported from a
  closed-source app).
  Calling an undeclared action, or a path that isn't a function, threw an
  error with no `tosiRefusal`, so `isAgentRefusal(e)` was false and a caller
  couldn't tell "the surface refused" from "the action threw". An action the
  manifest doesn't declare now refuses with kind `'scope'`, like `read()` and
  `observe()` outside the roots; a declared action that isn't a function
  refuses with `'callable'`. `AgentRefusalKind` now documents each kind. The WebMCP tools' "no active surface" error after
  `disable()` is now a `'revoked'` refusal, matching the surface's own. A test
  enumerates every refusal site across the verbs.
- **`share()` and `sync()` ignored writes by index under an array root**
  (#3544). With an array shared or synced (`tosi({ items: [...] })`),
  `items[0].name = 'x'` was neither broadcast nor sent, and an inbound delta at
  `items[0].name` was dropped as "not shared". The change went out only when
  something later touched the whole array. Both channels tested "is this path
  under a root" with their own `startsWith(root + '.')`, a copy of
  `path-listener`'s `extendsPath()` that missed `[`; they use `extendsPath()`
  now. Found by deduplicating share.ts and sync.ts.
- **tosijs loaded by a classic `<script>` in `<head>` threw on load** (#3511,
  found by tosijs-product). The script runs before `<body>` is parsed, and the
  module-scope hydration observer called `observe(document.body)` with `body`
  still null. The `TypeError` aborted the whole bundle: no exports, no custom
  elements, an inert page with no error anyone would connect to it. The
  delegated `change`/`input` listeners and `on()` used `document.body` too. All
  three now hang on `<body>` where it exists, and on `<html>` before it does.
  Pasting a CDN script into `<head>` is the default way people load a library,
  and anything that bundles tosijs into a classic script inherited this.
- **`unobserve()` takes the stop function a proxy's `.observe()` returns**
  (#3485, from tosijs-ui). The two handles looked interchangeable and were not:
  passing the stop function threw `unobserve failed, listener not found` and
  left the observer running. Now either handle releases it. Only the stop
  functions tosijs hands out are accepted: any other function (commonly the
  observer's own callback) still throws rather than being called.
- **A library whose components use `Component.computed()` can emit its own
  declarations** (#3456, from tosijs-ui). `withAttributes({ x:
  Component.computed('') })` and `static initAttributes = { x:
  Component.computed('') }` compiled under `tsc --noEmit` but failed
  `tsc --declaration` with TS2742, because the `ComputedAttribute` marker was
  not exported. It is now, and a new gate runs `tsc --declaration` from a
  consumer that imports `tosijs` by package name.

### Changed

- **The vendored tosijs-floorplan (`schematic`, `schematicSVG`) is 0.6.0**, up
  from 0.5.2 (#2804). It adds `introspected: true` on a description (a producer
  that checked every record for affordances suppresses the "couldn't tell"
  note) and `refStyle: 'pill'`, a high-contrast ref stamp. Out-of-range options
  now mean their default: a negative `pad`, a zero or negative `fontSize`, a
  `maxCaption` below 1, and NaN.
- **A result's `note` is no longer only "the producer couldn't tell".** It is
  also set when nothing was drawn because the `within` region is unusable or
  the extent overflows. Those notes start with `nothing drawn:`; check the
  prefix if you read `note != null` as blindness. On overflow the legend is
  still complete.
- **Verdict change, same input, different answer:** a `within` with a `null`
  x or y, or an `Infinity` width or height, drew in 0.5.2. It now draws
  nothing, with a note, so the records under it lose their legend entries,
  `undersized` included. No other input changes an `undersized` answer.
  `isInteractive` and `targetSizeFinding`, which `auditAccessibility()` uses,
  are unchanged.

- **Dev dependencies:** tosijs-ui 1.16.15 → 1.16.38 (#3453: per-device tunnel
  edit passes) and happy-dom 20 → 21.0.4, which fixes GHSA-834v-8h66-3h79 in
  the unit-test DOM. Neither ships.

### Size

gz bytes against v1.10.9. The bundles that carry the agent surface grow by floorplan 0.6.0's additions
(about +315); deduplicating five code paths took about 170 B back from every
bundle. The path-guard fix, the share/sync index-path fix and the `unobserve`
check add about 100 back, which is most of `state.js`'s growth. The
`module.js` and `main.js` budgets rose 49_500 → 50_500 to keep the 1 kB floor.

| bundle | v1.10.9 | this build | Δ |
| --- | --- | --- | --- |
| `index.js` | 31_008 | 30_956 | **-52** |
| `module.js` | 47_858 | 48_109 | **+251** |
| `main.js` | 48_151 | 48_416 | **+265** |
| `core.js` | 28_387 | 28_359 | **-28** |
| `state.js` | 18_532 | 18_650 | **+118** |
| `module.debug.js` | 65_129 | 65_411 | **+282** |
| `module.safe.js` | 64_984 | 65_261 | **+277** |

## [1.10.9] - 2026-10-15

### Changed

- **`.take()` is renamed `.as()`**: `proxy.tosi.as(transformation)` transforms a
  proxied value in a binding. `take` named nothing about what it does. The old
  name still works and warns once; it goes away in 2.0. `TakeDescriptor` and
  `TAKE_DESCRIPTOR` keep their names. **`as` is therefore a reserved name on a
  boxed proxy**, like `value` and `path`: until data named `as` exists,
  `proxy.as` is the function, so read such data through `.tosi` or declare it
  before you bind it.
- **Empty lists get the class `-tosi-empty-list`.** The old `-xin-empty-list` is
  still set alongside it, is deprecated, and goes away in 2.0.
- One runtime warning in `Component` said "reactive accessor restored"; it now
  says "attribute accessor restored". Nothing in tosijs is reactive.

### Fixed

- **Variable-height virtual lists (`virtual: { minHeight }`) scroll smoothly**
  (#3302, reported from virta on iOS). Content moved two to two-and-a-half times
  as far as the scroll, jumped by up to a card's height whenever a row was
  added or removed (worst near the bottom), and in Chromium could stop short of
  the last item. Now the rows move exactly with the scroll, a row that stays
  built keeps its place when others come and go, the scroll area is estimated
  from the average measured row height instead of `minHeight`, and after a
  jump the estimate's error is absorbed gradually so the first item still
  lands flush at the top. Measured in WebKit, Chromium and Firefox: motion
  1.00 and no step over 8px, against 2.0–2.6 and 75–128px before. The list
  sets `overflow-anchor: none` on its container, and ignores rubber-band
  overscroll. A row that changes height now pushes only the rows below it
  (#3230). `scrollListItemIntoView` lands exactly, smooth or not: a row that is
  not built is reached by estimate, built and measured, then scrolled to where
  it really is (a smooth scroll to an estimate went stale on the way: #1999
  landed on #1887). A list that measures nothing (hidden) no longer grows its
  built rows on every update. The docs example is now the hard case, with a
  switch between 2,000 items and six with one taller than the view. Items
  added or removed above the view (a `splice`, an `unshift`) leave what is on
  screen where it was, and scrolling back up to the top stays smooth.

### Size

Measured by `bun run build` against v1.10.8 (gzipped bytes). Almost all of it
is the variable-height list rewrite; budgets were raised in the same commit.

| bundle | v1.10.8 | 1.10.9 | Δ |
| --- | --- | --- | --- |
| `index.js` | 29_662 | 31_008 | +1346 |
| `module.js` | 46_499 | 47_858 | +1359 |
| `main.js` | 46_773 | 48_151 | +1378 |
| `core.js` | 27_048 | 28_387 | +1339 |
| `state.js` | 17_151 | 18_532 | +1381 |

### Documented

- **When to use `filter`/`needle` and when `.tosi.as()`.** Filtering or sorting a
  bound list is `filter`/`needle`'s job: rows stay bound to their items and the
  filter is throttled. A list bound to `array.tosi.as(…)` gets an array with no
  path. Stated on the Array Bindings page and under `.tosi.as()`.
- **The docs are organised by purpose.** Three overview pages (Managing State,
  Building the DOM, Binding to the DOM) and an Entry Points page sit at the
  top level, each short and linking to the detail pages beneath it. The
  "tosi, xin, and xinProxy" page is merged into the proxy page. `/tosi/` is now
  `/managing-state/` and `/xin-proxy/` is gone.
- **Page titles** are title case with the code name in the heading, and the
  sidebar shows the plain title.
- **Web Components** opens with a live light-DOM component, and has one table
  of instance properties and one of static properties, each followed by a
  section per property in the same order.
- **A stateful component is like an `<input>`**, stated once in Building Apps
  for every component, with or without a shadow DOM: the app binds its
  `value`, `render()` reflects it in place, a user's edit sets it and emits
  `change`. `render()` guidance now says what the anti-pattern is (rebuilding
  the interior), and that setting `textContent` there is fine.
- **Light DOM versus shadow DOM** is described as what it is, a difference in
  CSS isolation; binding into a light-DOM component's content is for
  high-level components such as an app layout.
- **Lists**: which of `deleteListItem`, `listRemove` and `splice` to use, and
  what removing a row costs (one row removed, none moved, every remaining
  rendered row's bindings applied again); that a virtual list needs a
  container that scrolls; the more-than-10-items warning in README and
  Building Apps. `deleteListItem` without an `idPath` logs and returns
  `false`; the docs said it throws.
- **The docs teach `tosi()`, not `xin`.** The proxy page is rewritten around
  `tosi()`, examples on the other pages no longer import `xin`, and `xin`,
  `boxed` and `xinProxy()` are explained in one "under the hood" section.
- **The `.tosi` accessors** are a table, and now include `as`.
- **Element Creators**: one section on event handlers (there were two), the
  binding section says which forms are one-way and which two-way, and two
  snippets with mismatched braces are fixed. Building Apps says the same about
  `value: proxy` versus `bindValue`.
- **Hot Reload** says what it is (a way to pick parts of state that survive a
  refresh, written as a debugging aid), why not to use it for anything
  serious, and why a production version is something you build for your own
  app. `makeComponent` no longer has a page of its own; it is described on the
  blueprints page, which is where it is used.
- **Development** notes moved from the README to their own page.
- "O(1)" is now "O(~1)": large datasets have overheads.
- "Reactive" no longer describes anything in tosijs.

### Fixed (docs site only)

- `HALTIJA=0 bun start` runs the dev server without the haltija dev channel,
  which replaces `alert()` with a silent recorder.

## [1.10.8] - 2026-10-13

A documentation release. No library behaviour changes; the five main bundles
are the same size as 1.10.7 to the byte count.

### Changed

- **The package description** is now "create and update the DOM, and manage
  state, simply and expressively, using a path-observer model". The old one,
  "path-based state management", named only half of what the library is for.

### Documented

- **How virtual lists treat rows, and what that means for record keys.** Rows
  that stay on screen keep their elements across scrolls; a row that scrolls
  out is discarded, and one that scrolls in is cloned fresh from the template.
  So a record's `key` lasts while its row stays on screen, and a row scrolled
  out and back has a new one. 1.10.7's agent docs said this in a way that read
  as rows being rebuilt needlessly; now stated precisely, and pinned by a test
  that scrolls a real virtual list.
- **Start Here**, a ten-minute tutorial on the observer proxy and the element
  creators, built around one small example with the code, a console and its
  test in the page.
- **Principles**, stated once, in the README: a page is elements showing data,
  an app is a page whose data changes, and the three principles (let the
  browser do what it does best; elements; state) plus the one about what you
  already know. Start Here now opens from them: element creators for the
  elements, the observer proxy for the state.
- **A documentation pass**, from three cold reads of the published docs
  (newcomer, coding agent, expert lookup). The README now opens with what
  tosijs is, an install line and a first example, and moves entry points and
  scaffolding below the pitch. The agent reference pages moved from Utilities
  to One User Interface. "Migrating from xinjs to tosijs" is now "Upgrading
  and Migration", which is what it has been for five releases.
- **`.value`, `.path`, `.observe()` and friends on a proxy are not
  deprecated.** The proxy page headed them "(deprecated)" while every guide
  taught them. They are the everyday spelling; `.tosi.*` is for data whose own
  properties would shadow them.
- **The script-tag build (`dist/index.js`) sets no global.** The README said a
  script tag gives you "the library". It registers `<tosi-blueprint>` so
  components load from markup; for the API without a build step, import
  `dist/module.js` in a module script. The README now says so.
- Checkbox and radio binding through `bindValue`, and proxies as event
  handlers (`onClick: app.save` binds the path, not the function), are now
  documented on the pages where you would look for them.

### Fixed (docs site only; nothing published changes)

- The site is built with tosijs-ui 1.16.15 (was 1.12.0): examples can open
  with their code or a console beside the preview, headings have ids, and
  every page is also served as markdown at `/<page>/index.md`.
- The docs bundle's cache stamp now comes from the bundle the pages load. It
  was taken from tosijs-ui's own bundle, so it changed only when tosijs-ui
  did and a returning visitor could run the previous release's library.
  The build now also refuses a docs bundle that defines no doc system or
  carries two copies of CodeMirror (tosijs-ui's `restampSite`, strict).

## [1.10.7] - 2026-10-03

Two things haltija asked for on the agent surface (`settled()`, record keys),
a warning for the commonest way a tosijs page gets slow, and the vendored
floorplan security fixes. Additive throughout; nothing removed, no behaviour
an app relies on changes. The new warning will fire in apps with long
unvirtualized lists: that is its job.

### Security — vendored tosijs-floorplan 0.5.0 → 0.5.2

`schematic()` (re-exported on the agent surface) is vendored from
tosijs-floorplan, pinned exactly. 0.5.1 and 0.5.2 fix:
- **SVG attribute injection** (floorplan #2739): a record whose bounds were not
  numbers, or a string `pad`/`fontSize`/`within`, was written verbatim into an
  attribute. Non-finite bounds now mean the record is not drawn. tosijs's own
  `describe()` never emitted such bounds, and now guarantees it (below).
- **Read once**: an `<image>` draws only the `data:` URI that was checked, and
  bounds, `within`, `pad`, `fontSize` and style colours are read once, so a
  getter cannot pass a check and then print markup.
- A non-string `style` value no longer makes `schematic()` fail for the whole
  map.


### Added — a long list must virtualize, or say why

A list binding of **more than 10 items** with neither `virtual` nor the new
`nonVirtualReason` option now logs one warning per list. An unvirtualized list
keeps one live, bound DOM subtree per item and updates them all, which is the
commonest way a tosijs page gets slow, and nothing used to say so. The warning
names the bound path, the item count and the element (`<ul.todo-list>`), and
gives both fixes to copy: `{ virtual: { height: 32 } }`, or
`{ nonVirtualReason: 'fixed list of 12 months' }` when rendering every item is
deliberate. It fires when a list first crosses 10 items, including after data
arrives. In SVG/MathML, where virtual scrolling is unavailable, it offers only
the reason. It is advice: `settings.quiet` silences it. Every doc example was
checked in a real browser and none trips it.

**Expect it in existing apps**, including tosijs-ui: that is the point. Each
warning is a list to virtualize, or a reason to write down. tosijs-ui's own
internal lists that authors cannot reach are tracked on the virta board
(tosijs-ui #2842).

Cost: about 290 bytes gzipped in every bundle, `state.js` included (it
already carried list binding; filed separately). The message was cut from a
first draft that cost 480: it names the list and both fixes, and links to the
docs for the explanation.

### Added — a stable `key` on every `describe().wiring` record

Asked by haltija ([#47](https://github.com/tonioloewald/tosijs/issues/47)): an
agent working across turns had only a record's INDEX to refer back to, and the
index moves whenever the list changes, so "the third record" could be a
different control on the next turn. Every record now carries an opaque `key`
that stays the same while its element exists and is bound to the same paths.
It changes when the element is replaced (a virtual list replaces rows as they
scroll in and out), and if an element is ever re-pointed at different paths,
so a key never follows an element to different data. `'keys'` is in
`describe().version.capabilities`. Additive; the record shape gains one field.

### Added — `agent.settled()`, and exactly what it can and cannot see

Asked by haltija ([#48](https://github.com/tonioloewald/tosijs/issues/48)):
after an action, how does an agent know it is safe to look, when it does not
know what it is waiting for? `await agent.settled({ timeout, quietMs })`
resolves once nothing tosijs knows about is pending and no state the surface
can see has changed for `quietMs`.

**The definition is the feature.** `settled: true` vouches for four things only,
listed in the result's `covers`: queued state notifications delivered, visible
state quiet for `quietMs`, no Component render queued, and every promise
*returned* by an action started through this surface's `call()` settled. Every
result also lists `notCovered`: network, timers, async work tosijs did not
start (including an action's work it does not return), throttled list updates,
share/sync queues, unbound DOM and paint, and, under a manifest, undeclared
state. Each of those is pinned by a test in which `settled` resolves true while
that work is still pending. Under a manifest only the quiet window is scoped:
the notification and render queues are page-wide, so a render caused by
undeclared state can delay `settled` and is counted in `pending.renders`
(timing only, never a path or a value). It does not mean the app is idle or that data has
loaded. A timeout resolves `{ settled: false, reason: 'timeout', pending }`;
it never rejects. `'settled'` is in `describe().version.capabilities`, and
`SETTLED_COVERS` / `SETTLED_NOT_COVERED` are exported.

### Fixed — record bounds are finite numbers, or absent

`describe()` built bounds with `Math.round(...)`, so they were always numbers,
but `Math.round(NaN)` is `NaN`: a shim or polyfill whose `getBoundingClientRect`
returned non-numeric geometry (or a custom element with a non-numeric
`scrollLeft`) produced `NaN` bounds. A record now carries finite numbers or no
`bounds` at all. Prompted by tosijs-floorplan 0.5.1, which stops drawing
records with non-finite bounds after a string `x` reached an SVG attribute.

### Size — what this release costs, and who pays

Measured by the build, which now also reports brotli and gates the
**no-agent consumer**: every non-agent export imported from the shipped
`dist/module.js` and tree-shaken, the way a consumer's bundler would. The build
fails if any agent-surface code survives that.

| | v1.10.6 gz | 1.10.7 gz | Δ | 1.10.7 br |
| --- | --- | --- | --- | --- |
| no-agent consumer | 29_140 | 29_441 | **+301** | 25_878 |
| `index.js` (script tag) | 29_365 | 29_663 | **+298** | 26_029 |
| `module.js` (everything) | 45_074 | 46_498 | **+1_424** | 40_660 |
| `main.js` (CJS, cannot shake) | 45_335 | 46_773 | **+1_438** | 40_872 |
| `core.js` | 26_762 | 27_046 | **+284** | 23_808 |
| `state.js` | 16_858 | 17_151 | **+293** | 15_249 |

Who pays for what: the long-list warning is ~290 B in every bundle;
`settled()` and record keys are agent-surface only (4 B to a non-agent
consumer, the render counter); the floorplan fixes are agent-surface only.
Budgets raised to keep the 1 kB minimum headroom: `module.js` and `main.js`
47_000 → 48_000, the experimental debug/safe pair 63_500 → 65_000; new
`NO_AGENT_CONSUMER` budget 31_000.

## [1.10.6] - 2026-10-01

Development dependencies and release tooling only. **Nothing a consumer installs
changes**: tosijs has no runtime dependencies, and the shipped bundles differ
from 1.10.5 only by the version stamp (checked bundle by bundle: four are
byte-identical, the rest differ in the version string and the `debugId` hash
that follows from it).

### Security — development dependency

- **`brace-expansion` 5.0.9 → 5.0.12** (the existing `overrides` floor, raised).
  Two high-severity, DoS-only advisories —
  [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7) and
  [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) —
  plus a moderate one,
  [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr),
  which is the one that sets the 5.0.12 floor (the highs are fixed by 5.0.11).
  They were published the day after 1.10.5, in a package eslint pulls in through
  `minimatch`. It is not in the published package. The build's dependency
  audit refused every build until it was patched. 5.0.12 is published by the
  same maintainer as 5.0.9, signed, from the same repository.

### Internal — publish workflow

- `publish.yml` is the current shared template. Its `verify_only` re-run (for
  an approval that comes after the run's 60-minute wait) now runs the
  dependency audit in `warn` mode: 1.10.5 could not be verified because an
  advisory published after the release failed the audit when the re-run
  rebuilt the tag. With the fixed template, `verify_only` for 1.10.5 is green:
  published bytes identical to the staged tarball, `latest` → 1.10.5, and the
  consumer smoke test passing against the registry's copy, with the advisories
  reported rather than blocking.

## [1.10.5] - 2026-09-29

Documentation only; no code changes.

### Documented

- **`llms.txt` now says how to declare a component's attributes.** An agent
  reading the 1.10.x typings sees `Component` has no index signature, but
  nothing it reads first said what replaced it: `llms.txt` and the README
  never mentioned `withAttributes`. Both do now. The Component and Migration
  page descriptions, which feed `llms.txt` and the site metadata, say it:
  declare attributes with `withAttributes()`; since 1.10.0 an undeclared
  `this.foo` is a type error; `static initAttributes` is not deprecated. The
  README's `Component` section says the same. Prompted by an agent that reported the 1.10.0
  change as "likely TS fallout" after reading only the `.d.ts`.

**Release totals** (v1.10.4 → this tag): every bundle within ±1 byte gzipped
(the version stamp).

## [1.10.4] - 2026-09-26

One fix, one boundary written down, and the first release through the new
publish workflow. Additive; no behaviour a consumer relies on changes.

### Fixed

- **A heading whose text scope withheld now says so.** Under a manifest, a
  structural-tier heading bound to an undeclared path correctly published no
  text, but carried no mark, so a consumer could not tell withheld from empty.
  It now carries `textWithheld: true`, as every other suppressed harvest does
  — and so does a heading whose text any content guard withheld (a
  `data-tosi-secret` mark, a bound child), not only scope.
  Filed in the 1.9.0 round-2 review and dropped twice since.

### Documented — what scope does NOT cover in `describe()`

1.9.0's entry said flatly *"the structural tier obeys scope, secrecy and
`aria-hidden`"*. Secrecy and `aria-hidden` hold unconditionally; **scope holds
only for text tosijs can trace to a path.** An unbound heading's text is
published under a manifest, including text interpolated from state at creation
time (`` h2(`Token: ${app.t.value}`) `` is a copy, not a binding). That is now
a documented decision, not an oversight: withholding every unbound heading
would withhold the page's structure. To keep authored text out, bind it or mark
the heading `data-tosi-secret` / `aria-hidden`. See *Secrets* in the agent
surface docs.

### Changed — packaging

- **`src/index-iife.ts` no longer ships.** It is the doc site's bundle entry,
  not a package entry, and was in the tarball only because `/src` is in
  `files` — importing `tosijs-ui`, which is a devDependency. Nothing exported
  or mapped references it.

### Internal — how releases are made

- Published through `.github/workflows/publish.yml` (OIDC trusted publishing +
  npm staged publishing): CI rebuilds from the tag and must reproduce every
  shipped file byte-for-byte, checks the tarball against a local test
  attestation, and stages; the maintainer approves with 2FA. `.bun-version`
  pins the Bun the committed `dist/` is built with.
- Two tests only passed on macOS, found by the workflow's first dry run: the
  type-surface gates captured an npm warning as `tsc` errors (they now run the
  local `tsc`), and the shadow-root `bind()` warning test depended on test-file
  order to find a once-per-process latch unspent.

**Release totals** (v1.10.3 → this tag, Bun zlib, pasted from the build's own
emitter at release-final state):

| bundle | v1.10.3 | 1.10.4 | Δ |
| --- | --- | --- | --- |
| `index.js` | 29_370 | 29_364 | **-6** |
| `module.js` | 45_046 | 45_074 | **+28** |
| `main.js` | 45_329 | 45_334 | **+5** |
| `core.js` | 26_763 | 26_761 | **-2** |
| `state.js` | 16_856 | 16_858 | **+2** |
| `module.debug.js` | 61_611 | 61_692 | **+81** |
| `module.safe.js` | 61_467 | 61_550 | **+83** |

## [1.10.3] - 2026-09-19

Two things 1.10.2 told you that were not true, and one new export. Additive
throughout; nothing is removed and no behaviour changes.

### Fixed — a security note that recommended something that does not work

`src/agent.ts` said, of the `#41` secrecy gap:

> *"Marking the control itself, or its immediate wrapper, works in all of
> these and is the reliable form."*

**The first half is false, and worse than the bullet list implied** — it sat
directly beneath a list whose first entry is a case where it fails, a list that
says so two lines earlier. Executed against the published 1.10.2 tarball,
marking the control itself returns the value in cleartext in **all three**
known-uncovered shapes, not just the first:

| shape | mark the CONTROL (old advice) | mark the BINDING's element (new) |
| --- | --- | --- |
| custom element in a bound `<form>` | ❌ cleartext | ✅ withheld |
| shadow component w/ password, bound `<form>` | ❌ cleartext | ✅ withheld |
| light-DOM container 2+ levels up | ❌ cleartext | ✅ withheld |

The "or its immediate wrapper" half of the old advice is true where the wrapper
*is* the bound element — which is exactly the new rule, stated in a way that
only happens to hold sometimes.

The reliable form is to **mark the element that carries the BINDING, or any
ancestor of it** — discovery works outward from a secret control looking for a
binding, so marking the binding's own element leaves nothing to discover. The
note now says that, and names the old advice as wrong so anyone who followed it
re-checks. `src/` ships in the tarball and this text renders on the doc site,
so the wrong version was reaching readers both ways.

### Added — `OBSERVER_SHOULD_BE_REMOVED`, which was unreachable

Return it from an observer callback to retire that observer — the only teardown
form usable from *inside* the callback, and the natural one for "stop when the
thing I was updating is gone".

It was implemented, handled, documented in a comment, and **exported from
`path-listener.ts` and from no entry point**, so no consumer could import it
([tosijs#45](https://github.com/tonioloewald/tosijs/issues/45)). Its absence was
silent in the worst way: `return undefined` retires nothing, so the observer
kept running against a detached node forever.

Renamed from `observerShouldBeRemoved` to match every other exported constant
here (`TOSI_ACCESSOR`, `BOUND_CLASS`, `TARGET_SIZE_DEFAULT`). The rename strands
nobody — `exports` has no wildcard, so a deep import could never have resolved
the old name, which is both why the gap existed and why it was invisible.

**Gated, because the class is "a companion symbol nobody named":**
`src/entries.test.ts` now asserts that anything required to *use* an export
ships from every entry that ships the export.

### Added — *Why `bind`, and when to use `observe`*

A new documentation page under **binding**. The rule:

> Using `observe` to persist a value is entirely legitimate. If you `observe`
> and then shove something into the DOM, you are almost certainly adding code
> and bugs for no good reason.

`observe` is for reactions that touch **no DOM** — persist, sync, telemetry,
process control, derived state. Everything else has an element to bind to, and
`bind` accepts an arbitrary `toDOM` whose effect may land on a different node
entirely, so the shapes people reach for `observe` for (a global CSS-variable
write, a structural rebuild, handing state to a canvas) are all bindings.

The page deliberately does not argue from a feature list — that framing is
finite and closable. It argues that `bind` is one implementation refined over
ten years across many environments, while every hand-rolled observer is a new
one whose edge-case coverage is whatever its author thought of, and whose fixes
reach nobody else.

**Release totals** (v1.10.2 → this tag, Bun zlib, pasted from the build's own
emitter at release-final state):

| bundle | v1.10.2 | 1.10.3 | Δ |
| --- | --- | --- | --- |
| `index.js` | 29_327 | 29_370 | **+43** |
| `module.js` | 45_018 | 45_046 | **+28** |
| `main.js` | 45_302 | 45_329 | **+27** |
| `core.js` | 26_732 | 26_763 | **+31** |
| `state.js` | 16_811 | 16_856 | **+45** |
| `module.debug.js` | 61_587 | 61_611 | **+24** |
| `module.safe.js` | 61_439 | 61_467 | **+28** |

Every bundle grows, because the new export is on the ordinary `observe` path
and reaches `tosijs/state` too. ~30–45 bytes for a mechanism that previously
could not be used at all.

Pinned by `tests/bind-lifecycle.pw.ts` in real Chromium and Firefox — detaching
an element *is* `bind`'s teardown; `bind` applies on setup and `observe` does
not; all three teardown forms retire and stay retired. The proposal to make
`observe` state a reason is
[tosijs#44](https://github.com/tonioloewald/tosijs/issues/44).

## [1.10.2] - 2026-09-14

### Fixed — redaction is not deletion, and `secret` is not proximity

Two defects the tenth pre-release review found, both created by *this
release's own* secrecy work and both invisible to a green suite.

- **A secret link vanished from the map instead of appearing redacted.**
  Withholding `href` inside a `data-tosi-secret` region was correct — but the
  only route by which a bare `<a>` became *wired* asked the **published
  record** (`record.href != null`), not the element. So suppressing the field
  made the link unwired, and it was dropped from `describe()` entirely: an
  agent could not see that a navigation affordance existed at all, and
  `auditAccessibility()` went silent on exactly the login/reset regions
  authors mark most carefully. `expose: 'all'` only; under a manifest bare
  links were never mapped. Now the question goes to the DOM, and a redacted
  link additionally carries `interactive: true` — the producer's own affordance
  assertion — so an agent can see that an affordance exists there **without**
  the destination being published.

  The general rule, which is the part worth keeping: **never decide an
  element's fate by reading a record you just redacted.** Suppression is not
  absence.

- **…but `auditAccessibility()` no longer reports name-dependent rules on
  redacted records, and says so.** Putting secret links back in the map made
  the audit *fabricate* findings: `anonymous-affordance` and `target-size` fire
  on a correctly-named, inline-exempt `a({href}, 'Forgot password?')` at 120×18,
  because both rules read exactly the fields secrecy removes — and
  `anonymous-affordance` is an `error`, so it inflated `report.failed`, the
  number a CI gate asserts on. The identical link outside the region reported
  nothing, and the printed remedy was "add visible text" to an element that has
  visible text.

  Nothing downstream can distinguish *"this has no name"* from *"you may not
  see its name"*, so `anonymous-affordance` now **abstains and says so** in
  `report.skipped` — the same answer this module already gives for unmeasurable
  contrast. `aria-label` survives redaction deliberately and restores the rule.

  **The record now carries `textWithheld`** for this, a separate field from
  `secret`. They are different facts: `secret` is a *redaction order* the
  renderer obeys, while `textWithheld` says only "an absent `text` here means
  not-shown, not not-there". Gating the audit on `secret` was wrong in **both**
  directions — an element suppressed by mere containment carries no `secret`
  flag, so `anonymous-affordance` still fired, as an `error`, about a button
  whose visible text reads "Sign in"; and `bounds` are never redacted, so
  abstaining from `target-size` on every secret record hid genuinely undersized
  secret controls. `target-size` now abstains only for the one shape whose
  missing text would have exempted it — a wider-than-tall `<a>`, WCAG 2.5.8's
  inline exception — and runs everywhere else.

  Worth naming, because it is the same mistake three times in one release:
  **asking a flag where the question is a decision.** It produced the
  `<select>` leak below, and then produced this, one file over, inside the fix
  for it.

- **A `<select>` holding a `data-tosi-secret` `<option>` published its value.**
  Found by re-reviewing the fix above. The unbound-form-control harvest gated
  on `record.secret !== true` — the *flag* — while its two sibling harvests
  gate on `mayNotCarryContent`, the *decision*. Identical questions only while
  the flag was set for every reason the harvest was suppressed; the moment
  containment correctly stopped setting it, this gate opened.
  `<input>`/`<textarea>` admit no element children, so this is the only
  reachable shape, which is how fifteen secrecy tests missed it.

- **`secret: true` was set on mere CONTAINMENT.** Until floorplan 0.5.0 that
  flag was inert metadata; 0.5.0 — new in this release — makes it a *redaction
  order*, so the renderer draws `<tag> [withheld]` and legends
  `redacted: true`. One bare `<input type="hidden" name="csrf">`, the commonest
  shape on the web, therefore blanked the caption of every wired ancestor, and
  produced records carrying `secret: true` beside the very text they claimed
  was withheld — which floorplan's own contract forbids. The two meanings are
  now separate: containment still stops the free-text harvest (it must), but
  only record-level secrecy — a secret control, a marked region, or a binding
  to a secret path — sets the flag. Pinned by an invariant test over every
  record; a bare provenance arrow (`⟷ app.path`) is explicitly *not* content.

### Added

- **`SECURITY.md`**, and it ships in the tarball. This release publishes a
  repro-grade inventory of known-uncovered leak shapes and tells users to
  rotate tokens, and until now the only route for reporting a new one was the
  public issue tracker. Six consecutive reviews asked.

**One implementation of "can I act here" and "is this big enough."**
`auditAccessibility()` and the vendored floorplan renderer drew their verdicts
from two separate copies of the same rules, and the copies had drifted into
contradicting each other on real elements — a divergence this repo had already
written down at `src/audit.ts` rather than fixed, because the fix had to happen
upstream. tosijs-floorplan 0.4.0 exports `isInteractive`, `targetSizeFinding`
and `TARGET_SIZE_DEFAULT` (tosijs-floorplan#4); the local copies are deleted.

**A patch, deliberately, though it adds four exports** (`schematic`,
`isInteractive`, `targetSizeFinding`, `TARGET_SIZE_DEFAULT` — 84 → 88 on
`dist/module.js`). Semver says minor for that, and the minor was carried for
twelve review rounds before being dropped.

The reasoning: **adding an export cannot break a consumer.** The minor exists
to announce a new capability, and the capability here is on the agent surface,
which has no consumers — verified across eight sibling repos, where the single
grep hit is a string inside an error message. Bumping a minor to signal to
nobody, on a surface still iterating this fast, is ceremony. The changes that
*could* bite a consumer are the audit's verdicts (stamped `EXPERIMENTAL — rules
and shapes may change` in its own doc block) and `describe()` withholding more
than it used to, which is the security fix.

So: **`auditAccessibility()` returns different findings for the same input**, in
both directions — read *Changed — audit verdicts* below before pinning a CI gate
to `report.failed`. Nothing else in the public API moves, and nothing is
removed.

*(This is the second time a 1.11.0 has been reverted here as version inflation;
`bin/bundles.ts` carries the note. The number is still available for whenever
the agent surface is worth announcing.)* *It was used in the end on
2026-12-05, for the agent-surface strip: the 1.11.0 above is that release,
not this one.*

### Changed — audit verdicts, deliberately

Stricter (now flagged, previously clean):

- **An accessible name never sized a box.** The old `target-size` rule exempted
  any `<a>` carrying a name, so an icon-only `<a href aria-label="Buy">` at
  20×20 audited clean. WCAG 2.5.8's inline exception is geometric, and is now
  applied as such: a link is exempt when it has **text** *and* its box is
  **wider than tall** — the shape text layout produces.
- **A square link is not a text link.** A 16×16 `<a>` carrying one glyph was
  exempt under the old text-or-name rule; it flags now.
- **A producer may assert affordance it cannot introspect** (`interactive` /
  `editable`). tosijs never emits these — it reads handlers directly — so this
  only affects foreign maps handed to `auditAccessibility()`.

Looser (now clean, previously flagged):

- **A forged arrow in an IDENTITY field confers nothing.** The old predicate
  scanned *every* string property for the two-way binding glyph, so
  user-controlled text in a `label` or `placeholder` could dress an inert
  `<div>` as a control. The eleven never-bindable fields
  (`tag`/`id`/`part`/`role`/`label`/`placeholder`/`type`/`description`/`href`/
  `ref`/`image`) are no longer scanned. **This narrows the hole; it does not
  close it** — the record shape is open (`[boundProp: string]: unknown`), so a
  forged arrow in `text` or an unrecognised key still counts as evidence.
  tosijs's own `describe()` strips arrows at every harvest, so this is reachable
  only with a FOREIGN map. Filed upstream.
- **An empty `href` is not a destination.** `href != null` counted; `href` must
  now be a non-empty string.

`0×0` records stay exempt. A hidden or unlaid-out element is not a target too
small to hit. This was briefly a condition `audit.ts` applied itself; as of the
floorplan 0.5.0 adoption below it lives in the shared rule, and this module
applies nothing of its own.

**The five changes are pinned by tests written to fail against the 1.10.1
predicate, and watched doing so** — the existing audit suite went 11/11 green
straight through the adoption, reaching not one changed case. Two of the pins
were themselves no-ops on first writing (their fixtures were cleared by a
*different* clause of the same predicate, so they passed against 1.10.1 too);
a pre-release review caught that, and both were rebuilt around fixtures that
discriminate.

### Security — `describe()` published secrets in cleartext through the attribute harvest

**`describe()` emitted `href`, `placeholder`, `title`-as-`label`,
`aria-description` and a checkbox's `checked` state past `data-tosi-secret`.** A password-reset or
magic-link token in an `href` travelled in cleartext — beside a `text` field on
the *same record* that had been correctly withheld, so the response contradicted
itself. In the ancestor-region case no `secret: true` was set either, so the
suppression that did happen read as plain absence.

Reachable by a different principal: `webmcp.ts` gates `tosi_read` and
`tosi_changes` behind `canRead` but registers **`tosi_describe`
unconditionally**, so the surface handed a model-context host exactly the value
the read gate exists to withhold.

> **Which versions are affected: 1.8.0, 1.8.1, 1.8.2, 1.9.0, 1.9.1, 1.9.2,
> 1.10.0 and 1.10.1 — every release that has ever had the agent surface.**
> Verified by reading each tag: all of them harvest `href` with no secrecy
> check *and* honour `data-tosi-secret`, so an author who marked a
> password-reset region had reason to believe they were covered and was not.
> Fixed in 1.10.2.
>
> **Keep the severity in proportion: `data-tosi-secret` is a hint to tosijs's
> own harvest, not a privilege boundary — and the name is wrong, which is
> tracked for 1.12.0 (`TODO.md`).** Everything that leaked here —
> `href`, `placeholder`, `title`, `aria-description`, `checked` — is ordinary
> client-side DOM. Any script on the page, any extension, and anyone who opens
> devtools or reads the bundle can obtain all of it with `querySelector`,
> whatever tosijs does. The marker asks *this library* not to copy those
> attributes into a description; it has never been, and cannot be, a control
> against code already running in the origin. So this is a **redaction
> convenience that did not work**, not an escalation: it disclosed nothing to
> an attacker who was not already able to read it.
>
> The one case where it is more than that is when `describe()` output **leaves
> the origin** — a model-context host receiving `tosi_describe`, which is
> registered unconditionally in every posture even though `tosi_read` sits
> behind `canRead`. If you were piping descriptions to such a host from a page
> with token-bearing links, those tokens went with them; rotate on that basis,
> not on the page-local one. `read()` was never affected; this is the
> `describe()` channel only.
>
> **Advisory decision, recorded 2026-09-13: no `npm deprecate`, no security
> advisory.** The affected range is 1.8.0 … 1.10.1 and stays undeprecated. The
> reasoning is the paragraph above — no page-local disclosure that
> `querySelector` did not already permit — together with the exposure
> conditions: the surface is opt-in (`enableAgentInterface` must be called and
> tree-shakes away otherwise), and from 1.9.0 it is CLOSED by default, so a
> posture had to be deliberately opened as well. 1.8.0–1.8.2 are the only
> releases where enabling alone sufficed. Publishing 1.10.2 moves `latest` off
> the range. This is the answer eight consecutive reviews asked for; it is
> settled, and should not be re-litigated without new information — a report of
> a real adopter piping `describe()` to an external host would be new
> information.
>
> **And a criticism of the mechanism, not just of this bug:** `data-tosi-secret`
> is an *attribute*, so `querySelectorAll('[data-tosi-secret]')` hands a reader
> the developer's own curation of what is sensitive — work an attacker would
> otherwise do themselves. It discloses no data that was not already reachable,
> but a marker meant to reduce exposure mildly increases it. 1.12.0 renames it
> to say what it does and adds a way to declare withholding in code instead of
> in markup; see `TODO.md`.

`describeElement` was *given* a `ContentGuard` and asked it only inside
`referencedText()` and `associatedLabel()`; the attribute harvest ran unguarded.
This is the seventh address of the invariant that guard was introduced to close,
and it is the same defect wording as the blocker found in the 1.8.x review
cycle — the work that shipped as 1.9.0. (**Review-round labels are not releases, and `reviews/` has two examples now:
there is no 1.8.3 release, and the twelve rounds filed as
`reviews/1.11.0-*.md` (before 2026-12) are the review history of what
shipped as **1.10.2**, not of the 1.11.0 released on 2026-12-05.
Tags go
`v1.8.2` → `v1.9.0`, and `1.8.3-*` is a review-round label in `reviews/`. An
earlier draft of this entry cited it as though a consumer could be running it.) Pre-existing — the code
is untouched by the rest of this release — and found by a scoped re-review of
the remediation.

The fix asks **element-or-ancestor** secrecy —
`isSecretControl(el) || closestAcrossRoots(el, '[data-tosi-secret]')` —
deliberately *not* the `contentWithheld` guard the text harvests use (that one
answers secrecy **and scope**, so routing `href` through it would strip the
destination from every link outside the exposed roots), and deliberately *not*
`referencedNodeIsSecret`, whose third arm is **containment**. An earlier cut of
this fix did use `referencedNodeIsSecret`, and containment turned out to be
catastrophic there: `record.secret` is read downstream as an *identity* signal
that appends to a module-level, append-only secret-path set, so an ordinary
login form — a bound container that merely *contained* a password field —
permanently marked its own state path `⟨secret⟩` for the rest of the session.
Caught pre-tag; the narrow guard is what ships. Over-redaction is this class's other
failure mode — in 1.10.0 one password field marked a whole state root secret,
permanently — so a name still survives secrecy (`aria-label` is kept; dropping
it would trade a leak for a false `anonymous-affordance` on every secret control
in the app) while content and live state do not.

Two further holes in the same harvest were found by re-reviewing this fix and
are closed here: **`aria-description`** (both its spellings — `referencedText`
asked about the referenced *target* and never about the element itself), and a
checkbox's **`checked`**, which was gated on element-local marking while every
sibling channel asks the *path* — so two toggles bound to one secret path gave
opposite answers, the unmarked mirror publishing the state `read()` refuses.
That one is fixed at `suppressHarvest`, the single place that already knows
path-derived secrecy at record level, so a live-state field added later
inherits the guard instead of needing another gate.

Pinned by tests that assert the **token substring is absent from the whole
serialised map**, not that a named field is missing — the previous fixtures used
*unwired* anchors and so passed for a reason unrelated to secrecy. A substring
assertion is inherited automatically by whatever harvest is added next. Both
fail with the withholding reverted; a third test is the over-redaction control
and passes either way.

### Packaging — the tarball is 44% smaller, and you get the source

**4.51 MB → 2.51 MB unpacked.** Source maps no longer inline `sourcesContent`;
`src/` ships once instead, and `sources` entries already read `../src/foo.ts`
relative to `dist/`, so every one resolves with no rewriting.

What was in there: 3.27 MB of the old payload was maps, and **2.71 MB of that
was inlined source** — five bundles each embedding the subset of `src/` they
compiled, with `module.js.map` and `main.js.map` byte-identical because they
are the same library built ESM and CJS.

And 60% of the inlined text was **prose**: 0.90 MB of `/*# … */` doc blocks and
0.72 MB of design comments. The doc blocks are already published twice — as
tosijs.net and as the `llms.txt` in this same tarball — so every install was
downloading the documentation a third time, as JSON strings nothing reads.

**This is a strict gain for consumers.** Maps still work; devtools now opens the
real `src/*.ts` from `node_modules` — comments, rationale and all — rather than
a copy embedded in a map file. Nothing is removed from the published API.

Not done by stripping prose out of `sourcesContent`, which would break the maps:
`mappings` encodes line/column offsets into that exact text, so deleting 0.9 MB
of comments points devtools at the wrong lines. Dropping the field is the only
edit that keeps a map honest.

Pinned by a gate that asks **the tarball** — not the working tree — whether
every source in every shipped map is actually packed. Checking `existsSync` on
disk would pass while `files` shipped none of it, which is exactly how the
exports gate once went green over a commit whose bundles had been deleted.

### Security — secrecy is learned through more light-DOM shapes (partial)

**[#41](https://github.com/tonioloewald/tosijs/issues/41), and it is still
open.** `refreshSecretPaths` walked up from a secret control only across a
**shadow** boundary. Light DOM has no `.host`, so a container carrying the value
binding over a contained `<input type="password">` was never harvested and the
path was never learned as secret — defeating `read()` and `changes()` as well as
`describe()`. Present in every released version; verified back to v1.10.1, so
this is a fix, not a regression.

**Now covered**, each pinned by a test that fails without it:

- the immediate parent — `div({ bindValue: creds.password })`
- through a wrapping `<label>` — `<label>Password <input type="password"></label>`,
  the commonest way to write a labelled field — **and on the label itself**
  (`label({ bindValue: creds.pw }, …)`). The first cut of this made the two a
  straight trade: stepping *through* the label stopped harvesting the label's
  own bindings, so one shape closed and another opened. Both directions are
  pinned together now.
- the owning `<form>` at any depth, via `el.form` (not `closest('form')`: under
  happy-dom that returns a *different wrapper object* for the same element, so
  the binding lookup silently comes back empty)
- controls whose secrecy comes from `autocomplete` (`cc-*`, `one-time-code`,
  `current-password`, `new-password`), not only from `type`
- a toggle's `checked` state is stripped for path-derived secrecy **even when
  the record already carries a text binding** — the guard that strips it sat
  behind `record.text === undefined`, so a mirror checkbox with `bindText`
  published the state `read()` refuses

**Still NOT covered — verified leaking at this tag:**

- a **custom element** carrying `data-tosi-secret` inside a bound `<form>`.
  `el.form` is `undefined` on a custom element (a form-associated one puts its
  owner on `internals.form`), so **an explicit author marker is currently
  weaker than the heuristic** — the worst shape on this list.
- a **shadow component containing a password**, inside a bound `<form>`: the
  shadow arm reaches the host, and the form above the host is not consulted.
- a **light-DOM container two or more levels up with no `<form>`** —
  `div({bindValue}) > div.row > input[type=password]`.

Marking the **control itself** (`<input type="password" data-tosi-secret>`) or
its immediate region works in all of these and remains the reliable mitigation.

The gap is bounded by construction — every uncovered shape needs a binding on an
ancestor *and* a secret control below it *and* no `<form>` or direct parent
relationship between them. But it is a real gap, it is enumerated in #41 with
repros, and this release does **not** close the class.

> **On the previous wording.** An earlier draft of this entry said the form arm
> covered the case "at any depth" and called #41 closed. A sixth pre-release
> review found six shapes that still leaked, three of which survive above. The
> code was never worse than 1.10.1 at any point — the claim was.

### Added — the shared affordance rules are reachable

`isInteractive`, `targetSizeFinding`, `TARGET_SIZE_DEFAULT` and `schematic()`
now export from the **ESM and CJS** builds of `tosijs`, and from `tosijs/agent`,
with the record/result types their signatures name — `SchematicRecord`,
`SchematicDescription`, `SchematicResult` and `SchematicLegendEntry`.

**Not from the `<script src=…>` IIFE.** `dist/index.js` is built from
`index-browser.ts`, which omits the agent surface by design so a script tag
does not pay for an opt-in feature (verified: zero occurrences of
`isInteractive` in that bundle). A CDN reader needs the ES module build; see
also tosijs#39.

Adopting one implementation is worth little if it
stops at this package's boundary: a downstream wanting the same verdict
`auditAccessibility()` reaches had to re-implement it or install a second,
independently-versioned copy of tosijs-floorplan — which is the duplication
floorplan#4 closed, one level out.

Types ship with the values on purpose. A value whose parameter type cannot be
named is only half-exported, and that is precisely the defect 1.10.1 spent a
release fixing. `src/type-surface.test.ts` now compiles a probe that *calls*
each of them against the built `.d.ts`; removing the exports fails it with
TS2305, watched.

Costs +59 gz on the two EXPERIMENTAL tjs bundles (budget 61_500 → 62_500, with
the measurement) and +53/+56 on `module.js`/`main.js`, which absorbed it inside
their existing ceilings.

**Release totals** (v1.10.1 → this tag, Bun zlib, the same measurement the gate
uses — and **emitted by the build**, not retyped: `bun run build` now prints
this table. Three consecutive reviews found hand-transcribed byte figures
drifted here and in `bin/bundles.ts`, one of them a correction that drifted in
turn, so the numbers now come from the thing that measures them):

| bundle | v1.10.1 | this build | Δ |
| --- | --- | --- | --- |
| `index.js` | 29_265 | 29_327 | **+62** |
| `module.js` | 43_928 | 45_018 | **+1090** |
| `main.js` | 44_201 | 45_302 | **+1101** |
| `core.js` | 26_666 | 26_732 | **+66** |
| `state.js` | 16_747 | 16_811 | **+64** |
| `module.debug.js` | 59_515 | 61_587 | **+2072** |
| `module.safe.js` | 59_375 | 61_439 | **+2064** |

**A consumer who never imports the agent surface pays ~62 gzipped bytes** for
this release — not zero. That is the rewritten deprecation message in
`src/xin.ts`, which is on the ordinary path: the old one steered callers *off*
`tosiValue()`/`tosiPath()`, the canonical functions, so it was actively
misleading and the bytes buy a correct instruction. The tjs pair's 61_500 →
61_500 → 63_500 raise on the tjs pair is right-sized by their +2_068, and
`module.js` moved 46_000 → 47_000 for the same reason. **Both were found by the
minimum-headroom gate reading the new budget ledger, not by a failing build** —
which is the gate doing the job the ledger was added to make possible.

> **Four consecutive reviews caught this table stale, this one included.** The
> build emits it (`bun run build` prints "paste into the CHANGELOG") and a human
> pastes — and across the last five builds nobody re-pasted, so the table
> claimed `+0` for three bundles that had grown and the sentence under it
> promised a consumer they paid nothing. *Emitted by the build is not written by
> the build.* The durable fix is a gate that compares this table to a live
> measurement, or an emitter that writes the file; both are in `TODO.md`. Until
> one lands, treat any hand-pasted figure here as unverified.

### Fixed — where a lint and a drawing legitimately differ

Adopting the shared rule wholesale imported **two silences** that are correct
for a renderer and wrong for an audit. Both were caught by the pre-release
review; both are fixed here, and both are also filed upstream because the
better home for them is tosijs-floorplan.

- **A list-bound element that IS the control is audited again**
  ([floorplan#7](https://github.com/tonioloewald/tosijs-floorplan/issues/7)).
  `isGround` makes list-ness decisive, so `select({bindList, bindValue})` — the
  exact shape 1.10.1 shipped a fix to *enable* — was classified as structure
  and went silent on **three** rules, two of them errors. A bare `<ul
  bindList>` is still ground; direct evidence on the element now wins over its
  container role.
- **Producer `flags` no longer silence the audit's own rule**
  ([floorplan#8](https://github.com/tonioloewald/tosijs-floorplan/issues/8)).
  Any flag whose `kind` merely *contains* `"target"` suppressed the finding.
  Right for a drawing, which already painted the flag and must not double-mark;
  wrong for a lint, which never reads `flags` into its findings and so just
  reported nothing. `auditFlags()` emits `kind: 'target-size'`, so the
  documented draw-then-re-audit flow was clearing the very elements it had just
  flagged. Incidentally closes
  [floorplan#12](https://github.com/tonioloewald/tosijs-floorplan/issues/12) —
  a flag with no `kind` used to throw out of `auditAccessibility()`.

Both were fixed by a single `auditView()` that **composed** the shared predicate
over an adjusted record, re-implementing nothing. **Upstream then took #7 and
#8**, so — as that paragraph anticipated — the adjustments became no-ops and
`auditView` was deleted before this release shipped. See *the audit/renderer
split has no carve-out left*, below; nothing named `auditView` exists in 1.10.2.
The `record` on every finding is, as before, the original one.

**These two were regressions this release introduced**, which is why the
verdict list above is five and not seven: "a list container is ground" was
never an improvement, and against 1.10.1 it is not even a change — 1.10.1 also
called a bare container non-interactive, so the only records list-ness ever
decided were the ones carrying real evidence.

### Changed — the audit/renderer split has no carve-out left

`src/schematic.ts` is re-vendored from **tosijs-floorplan 0.5.0**, which lands
all nine issues this release's adoption of 0.4.0 filed (#7–#15) and, in its own
words, retires tosijs's private `auditView` workaround.

Three adjustments used to live in `audit.ts` — strip producer `flags` (a lint
never drew them), exempt `0×0` (hidden is not small), and treat a list-bound
element carrying its own evidence as a control. **All three are now in the
shared rule**, so `auditView` is deleted. `audit.ts` no longer contains a
definition of what evidence *is*, an adjustment to one, or a comment
justifying either. The audit suite passes unchanged across the deletion, which
is the only thing that makes the retirement real rather than nominal.

Also arriving from upstream, and relevant to this release's other half:
**`secret` records are scrubbed by the renderer, fail-closed** (floorplan#15) —
a secret record's label, text, value, placeholder, `href` and image never reach
the drawing or the legend *even if a producer bug leaves them in the record*,
and any truthy `secret` scrubs. It draws `<tag> [withheld]` and the legend says
`redacted: true`, because "no destination" and "destination withheld" are
different facts. Defence in depth for exactly the class this release spent
seven rounds on.

Costs +131 gz on `main.js` and +125 on `module.js`, net of the deletion;
`index.js`, `core.js` and `state.js` are **+0**, since none carries the agent
surface. `main.js`'s budget moves 46_000 → 47_000 with the measurement.

**The five verdict changes documented above are unaffected** — each was
re-verified against 0.5.0 by execution, along with the four upstream fixes.

### Changed — schematic rendering

`src/schematic.ts` is re-vendored from tosijs-floorplan 0.4.0. `href` now draws
as an affordance, and caption text is neutralized at one choke point rather
than on two of the paths that reach it. Upstream reports that maps using none
of the new constructs render byte-identical to 0.3.0; **that is upstream's
measurement, not ours** — this repo has no golden-SVG comparison, and
`src/schematic.test.ts` is untouched against a 267-line vendor change. Tracked
in `TODO.md`.

Note the neutralization is a caption-rendering fix, **not** a fix to what
counts as a binding: a forged arrow in a bindable field still earns the badge
(see the identity-field note above). Full detail in
[tosijs-floorplan's CHANGELOG](https://github.com/tonioloewald/tosijs-floorplan/blob/main/CHANGELOG.md).

## [1.10.1] - 2026-09-06

Public types that were wrong or unreachable, and **silent failures in element
creators**: positional arguments that rendered nothing now render, or say why
they did not. `dist/` and the gzip budgets changed — **+403 to +453 gz** per
shipped bundle (+724/+734 for the two EXPERIMENTAL tjs bundles), measured with
the build's own compressor.

> **Why a patch.** Every behaviour change here fixes a bug rather than adding
> functionality — `div(new Date())` producing an empty `<div>` was not a
> contract anyone relied on, and nobody passing a Date was expecting nothing.
> Warnings are additive, `Map`-as-props is additive, and the type changes are
> corrections. This project's policy makes patch the default even when the
> public API grows, and reserves a minor for a coherent body of new
> functionality — which this is not (`practices/releasing.md`).
>
> The one change that is not purely a fix is `div(false)`, which now renders
> `false` instead of nothing. Checked before calling it safe: **zero**
> occurrences of the `cond && child` shape in tosijs-ui's shipped bundle and
> **zero** in this repo's own docs and examples. If you do rely on a falsy
> positional argument rendering nothing, use `null`/`undefined`, which remain
> the nothing-signal.

### Changed

- **Positional arguments to element creators: values render, `Map` applies,
  mistakes complain.** The contents loop was "Element | Fragment | string |
  number is a child, **anything else is a props bag**" — and the props merge is
  `Object.assign`-shaped, so handed something with no enumerable own properties
  it iterated nothing, *succeeded*, and dropped the argument.

  ```js
  div(new Date())   // was: <div></div>   now: <div>Sun Sep 06 2026 …</div>
  div(10n)          // was: <div></div>   now: <div>10</div>
  div(false)        // was: <div></div>   now: <div>false</div>
  div([a, b])       // was: <div 0="<span>a</span>" 1="…">   now: warns
  new Map([['title','x']])  // was: ignored   now: <div title="x">
  ```

  The rule: an argument that is **not** a props bag but knows how to render
  itself as text (its `toString` is not `Object.prototype`'s) becomes a text
  child. A **`Map` is a props bag** — a cleaner one than an object literal, and
  now allowed though never required. An **array complains** rather than being
  flattened, because guessing would make `div(a)` and `div(...a)` mean the same
  thing and hide the forgotten spread that produced indexed attributes. Anything
  that is neither says so instead of vanishing.

  `null` and `undefined` still render nothing — they are the nothing-signal
  conditional children rely on (`div('a', cond ? b : null, 'c')`), and remain
  silent. A class instance carrying fields is still applied as props.

  This was framed by a review as "silently accepts garbage". It is the
  opposite: the API dispatches on what it is handed, and it was dispatching
  wrongly and saying nothing — silent failure, the class this ecosystem tracks.
  See `../tosijs-coding-practices/practices/model-priors.md` #12.

  `module.js`/`main.js` gzip budgets raised (+264 gz), deliberately and in the
  same commit; most of it is the two warning strings, which are the point.

- **`fragment()` now honours the same contract as every other creator**, in
  `elements`, `svgElements` and `mathML`. It appended every argument raw, so:

  | | before | now |
  | --- | --- | --- |
  | `fragment('a', null, 'b')` | `"anullb"` — the literal string `null` | `"ab"` |
  | `fragment({class:'x'})` | `"[object Object]"` | warns, ignored |
  | `fragment([span('a')])` | the element stringified as text | warns — spread it |
  | `fragment(app.name)` | a dead one-time text node | a **live** bound `<span>` |

- **Component `content` arrays go through the same dispatch as `div()`.**
  Values that previously vanished now render *at their argument position*
  (`content = [10n, span(' each')]` was `" each"`, is `"10 each"`), a nested
  array warns instead of becoming indexed host attributes, and a **single**
  non-array `content` is classified too — `content = someProxy` used to
  **throw** `expect text content or document node`.

  **Two shape changes worth checking against your CSS.** A proxy in `content`
  now produces a bound `<span class="-tosi-data">` where a bare text node used
  to sit, so selectors keyed on `:first-child`/`:nth-child`/`> *` or code
  indexing `childNodes` can shift by one. And **in shadow DOM the value no
  longer appears at all**: bindings are inert there by design, so where a stale
  string used to be painted silently, you now get an empty span *and* a warning
  naming the component and the correct pattern (bind its value from outside and
  implement `render()`). That is deliberate — a wrong value that looks right is
  worse than a visible gap that explains itself — but it is a visible change.

### Fixed

- **Four public types were unreachable from any entry.** `AgentPathRef` and
  `AgentObserveRef` are the declared parameter type of _every_ agent verb and
  of `expose.roots` / `expose.actions`; `ComponentClass` is the declared type
  of `TosiComponentSpec.type` and `TosiPackagedComponent.type`, which 1.10.0's
  own notes point blueprint authors at; `DeclaredAttributes` is named by
  `withAttributes`'s return type. None of them were exported, so a consumer
  could read a type in a signature and be unable to write it — the situation
  [#36](https://github.com/tonioloewald/tosijs/issues/36) set out to end,
  reproduced one layer up. `ComponentAttrs` was already exported and is
  unaffected; the documented `withAttributes` + subclass pattern compiled fine.

  The entry modules use **explicit** export lists rather than `export *`, so a
  type not named there reaches nobody — and the library's own code never
  notices, because it imports from the modules directly. That is the same trap
  that left 22 `Xin*` aliases unreachable for four releases.

- **`withAttributes()` made downstream `.d.ts` emit impossible**
  ([#38](https://github.com/tonioloewald/tosijs/issues/38), reported by
  tosijs-ui adopting 1.10.0). `tsc --noEmit` was clean; `tsc --declaration`
  failed with **TS2742/TS2883** on _every_ migrated class — 34 files in
  tosijs-ui — so the package would have shipped JS with no types for any
  component built this way. The mixin returned an anonymous intersection
  declared in `dist/component.d.ts`, which `exports` does not reach, so
  TypeScript could not write a portable reference. Not fixable downstream: a
  named base const moves the error verbatim, and a `paths` mapping emits an
  import _their_ consumers cannot resolve.

  Fixed by naming the return type — **`WithAttributes<A>`**, exported from
  `tosijs` — and by exporting `DeclaredAttributes`, which the control run
  showed was the piece actually being named in the error. Verified by emitting
  declarations for tosijs-ui's own component shape: it now writes
  `import("tosijs").WithAttributes<{…}>` with no reference to `dist/`
  internals. `dist/` layout stays private.

- **The declared accessor surfaces had drifted from the one the proxy serves.**
  `tosiBinding` and `take` are served at runtime on object *and* scalar
  proxies, and were declared on `TosiAccessor` only — so `proxy.take(…)` and
  `proxy.tosiBinding(…)` did not typecheck on either kind, despite `.take()`
  being the plain-prop binding form the component docs recommend. Fixed on
  `TosiProps` and `BoxedScalarAPI`.

  The cause is structural: **six hand-written surfaces describe one 197-line
  proxy, and nothing kept them in sync.** So the list the `get` trap actually
  consults is now exported as data (`ACCESSOR_PROP_NAMES`, `as const`) and a
  compile-time guard asserts every declared surface covers it —
  `TosiAccessor` in full, and `TosiProps`/`BoxedArrayProps`/`BoxedScalar`
  between them, minus the list methods that are array-only by design. The
  guard found `take` immediately, and the runtime spelling set is separately
  pinned by a test on both proxy kinds, including the three that are
  deliberately *not* spellings (`xinBinding`, `tosiTouch`, `xinTouch`).

- **A bare proxy is a live element child, and `ElementPart` said otherwise.**
  `div(app.name)` renders the value and keeps rendering it as state changes —
  `elements.test.ts` calls it "the most-used site" — but the type admitted only
  `Element | DocumentFragment | ElementProps | string | number`, so the
  idiomatic spelling was a type error for every consumer. Widened to accept
  `BoxedScalar<any> | TosiProps<any>`. **`div()`'s runtime is unchanged** —
  but `fragment()` and component `content` arrays are not; see below.

  **Not `BoxedProxy<any>`** — that spelling was written first and caught by
  review before it shipped. `any` distributes through `BoxedProxy`'s
  conditional and a union containing `any` *is* `any`, so it collapsed
  `ElementPart` to `any` and deleted argument checking on the whole element
  factory: `div(() => {})` began typechecking and
  `button({ onClick: (evt) => … })` broke with `TS7006` because there was no
  signature left to infer from. The type-surface gate could not see it —
  it asserted only that a probe compiles, which is trivially true once
  everything is `any`. It now also asserts what must *not* compile, and that
  `ElementPart` is not `any`.

- **The direct `.observe` on a boxed proxy was typed backwards.**
  `ProxyObserveFunc` declared `(path: string) => void`; the runtime takes a
  **callback** and returns an **unsubscribe function** — the same signature as
  the `.tosi` accessor it delegates to. So the working call
  (`proxy.items.observe(cb)`, which the docs show) was a type error, while the
  call the type prescribed threw `expect callback to be a path or function`.
  Fixed for all four spellings — `observe`, `tosiObserve`, `xinObserve`,
  `[XIN_OBSERVE]` — which are one implementation, and pinned by a test that
  asserts the shape and that unsubscribing works.

  Found by typechecking the test files, which **no lane does**: two of our own
  tests call it correctly and had been reported as errors by a check nobody
  ran. Same family as [#31](https://github.com/tonioloewald/tosijs/issues/31)
  (`bindText`) and [#35](https://github.com/tonioloewald/tosijs/issues/35)
  (`.value` disagreeing between the direct property and the accessor).

### Added

- **A gate for the class**, not the instance (`src/type-surface.test.ts`): it
  compiles a probe against the **built** `.d.ts` with `tsc` and fails, naming
  the type, if any of the public surface cannot be imported. Verified by
  deliberately un-exporting `AgentPathRef` and watching it go red.

  Two earlier versions of this gate were vacuous and are worth recording: the
  first regex-scanned `dist/index.d.ts`, which is a 24-line re-export stub, so
  it compared two nearly-empty sets and passed — including after the type was
  deliberately deleted. The second tried to _use_ each type rather than merely
  import it, which is an arity error on the generic ones. A gate that cannot
  fail is worse than no gate, because it reports safety.

## [1.10.0] - 2026-09-04

**`Component` no longer disables type checking for every component you write** —
and the agent surface stops guessing what you meant by a path.

> Version note: 1.10.0 and 1.10.1 were tagged locally during development and
> never published; those tags are gone. Everything they contained is here.
> **Tags are cut as part of publishing now, not ahead of it** — a tag that
> names nothing on npm is not a release, and tagging a fix for an unpublished
> version just inflates the number.

### Added

- **The agent surface takes proxies, not just path strings.** Every verb
  (`read`, `write`, `observe`, `call`, `when`) and both manifest lists
  (`expose.roots`, `expose.actions`) now accept a tosijs proxy _or_ a string:

  ```js
  const { app } = tosi({ app: { cart: [], checkout() {} } })
  enableAgentInterface({
    expose: { roots: [app.cart], actions: [app.checkout] },
  })
  agent.read(app.cart) // same as agent.read('app.cart')
  ```

  The proxy already knows where it lives, so nothing has to spell it twice, and
  the manifest survives a rename. Strings are unchanged and remain right when
  the path comes from outside the program — a tool call, config, or the wire.

### Fixed

- **A non-path object is now refused instead of coerced.** Passing something
  that is neither a string nor a proxy reached `String()`, and the results were
  silent and wrong in two different ways. `expose: { roots: [app.cart] }`
  declared a root literally named `"[object Object]"`, which matched no path —
  so the _manifest_ was broken while every subsequent `read()` refused with an
  out-of-scope error naming the reader. And for a boxed scalar `String()`
  yields the **value**, so `agent.read(app.filter)` read the path spelled by
  whatever text the filter contained: data-dependent, and indistinguishable
  from a scope bug. Both now throw at the point of the mistake — at
  `enableAgentInterface()` for a manifest entry — carrying
  `tosiRefusal: 'path'` (a new `AgentRefusalKind` member; widen any exhaustive
  switch over it).

  `agent.observe(app.cart, cb)` previously threw
  `path.startsWith is not a function`, which is how this was found.

- **`disable()` now revokes the capability, not just the global** — a
  behaviour change, and the reason to read this entry. It used to tear down
  everything _around_ a surface (observers, pending `when()`s, the WebMCP
  registration, `globalThis.tosiAgent`) and leave the verbs working on the
  handle the caller already held. Since `enableAgentInterface()` auto-disables
  the previous surface, **tightening a posture at runtime left the old, wider
  surface fully usable by anyone holding it** — revocation revoked the
  discovery of the capability, not the capability. Every verb now refuses with
  `tosiRefusal: 'revoked'`; `when()` rejects. `disable()` stays idempotent. If
  you hold a surface across a reconfigure, re-read `globalThis.tosiAgent`.

- **Redaction stays narrow.** The shadow-host rule above climbs exactly ONE
  boundary and considers only value-carrying bindings (`fromDOM`). Written
  unbounded it would walk every host to the top of the page and take every
  binding on each, so a bound app shell containing one password field anywhere
  below marked its whole state root secret and the surface answered
  `⟨secret⟩` to everything — and since secret paths are append-only for the
  session, permanently. Fail-closed, so never a leak: a silent availability
  break of the surface this release exists to harden.

- **Secrets inside shadow roots were not redacted.** Every secret scan used
  `document.querySelectorAll` / `closest`, which stop at a shadow boundary —
  while the _write_ path deliberately crosses it. So a password bound inside a
  styled `Component` (the supported pattern: `shadowStyleSpec`, bound from
  outside with `bindings.value`) wrote to state normally and reached
  `read()`, `changes()` and `describe()` **in cleartext**, against a guarantee
  the docs state unconditionally. Latent since 1.8.0, and untestable by the
  existing suite: ~15 secret tests, zero `attachShadow`. Three things now
  cross the boundary — the document sweep descends into open shadow trees, a
  `[data-tosi-secret]` region marks the paths bound _inside_ it, and a
  component that renders a secret control marks the path bound on its own
  **host**, which is where such a binding actually lives. Covered by unit
  tests and a new Playwright lane (`tests/shadow-secret.pw.ts`), because
  happy-dom is not a trustworthy witness for boundary behaviour.

- **A `[data-tosi-secret]` region did only half its job**, in light DOM as
  well. It withheld the marked element's rendered content, but never marked
  the paths bound to controls _inside_ it, so `read()` of those paths returned
  cleartext. The attribute is plainly a region marker — `contentWithheld` asks
  `closest('[data-tosi-secret]')` — so it now covers its subtree's bindings.

- **A subclass adding `initAttributes` silently dropped the base class's.**
  `_resolveInitAttributes()` ended in a bare `return this.initAttributes` — a
  _static_ lookup, which a subclass's own static shadows entirely — so

      class Base extends withAttributes({ label: 'base' }) {}
      class Sub extends Base { static initAttributes = { extra: 7 } }

  lost `label` from the instance **and** from `observedAttributes`, severing
  reflection in both directions with no error. The contract branch twenty
  lines above already did this merge, and its comment called the omission the
  defect it is; the two branches disagreed about the same question, decided
  only by whether a contract happened to be present. This is the migration
  shape the docs recommend, so it shipped documented and broken in 1.10.0's
  first tag. The whole prototype chain now merges, subclass winning per key.
  Related: `withAttributes` typed its `static initAttributes` as the exact
  literal type, making that same subclass a TS2417 static-side conflict — the
  typing forbade what the docs recommended. The static is now typed wide; the
  instance keeps its precise type.

- **`observe()` no longer INVOKES the action you asked it to watch.** A boxed
  proxy over a function reports `typeof === 'function'`, so
  `agent.observe(app.saveOrder, cb)` classified the action as a filter
  predicate and the path-listener **called it on every settled touch** — no
  scope check, no `call` permission check, and no `call:` entry in the audit
  ledger, so the invocations were invisible. Your callback never fired unless
  the action happened to return truthy. The path is now resolved before the
  argument is classified: a path ref resolves, a genuine pattern does not.

- **`when()` rejects instead of throwing synchronously.** Its guards threw out
  of a promise-returning method, so `agent.when(p, f).catch(handle)` — no
  `await` — got an uncaught exception. The CHANGELOG, the commit message and
  the test all said "rejects"; the test could not tell, because
  `try { await … } catch` catches both.

- **`log()` stays readable after `disable()`**, deliberately, like `version`.
  The natural incident flow is revoke-then-audit, and the ledger is closed
  over, so refusing there left no door at all. A historical record grants no
  capability.

- **The un-observe function returned by `observe()` no longer throws after
  `disable()`.** It still held its listener after `disable()` had unobserved
  and cleared the set, so an app following the documented reconfigure flow
  ("enable auto-disables the previous surface, then the app runs its own
  cleanup") threw on the first `off()` and skipped every teardown line after
  it.

- **`tosijs/debug` and `tosijs/safe` could publish as broken subpaths.**
  `buildSite()` wipes `dist/` on every run — dev server included — and a dev
  run rebuilds only five of seven bundles, so the release checklist's own
  order (build, then browser tests, then publish) deleted them between build
  and publish. A publish from that tree threw `ERR_MODULE_NOT_FOUND` on both.
  Both bundles are tracked in git, and both `bun run build` and
  `prepublishOnly` now refuse when any `package.json` `exports` target is
  missing **or present but untracked** — the first version of those gates used
  `existsSync`, which passed over a commit that no longer contained them. Root cause filed upstream as tosijs-ui#130.

- **`observe()` accepts patterns again, and refuses them honestly.** It has
  always passed its argument straight to the path-listener, which also takes a
  `RegExp` or a predicate — undocumented, but used by the docs' own "redraw on
  any change" examples. That was invisible to the type (`path: string`) and to
  the unit suite, so widening the type for proxies broke every one of them.
  Now typed (`AgentObserveRef`), allowed under `expose: 'all'`, and refused
  under a manifest with an explanation — a pattern cannot be checked against a
  manifest, and it used to fail there with a raw
  `path.startsWith is not a function`.

- **A live doc example threw.** The `this.X` → `dynamic(this).X` rewrite escaped
  the code and edited the `/*# … */` doc block, putting a module-private helper
  into a published ` ```js ` example — so the component reference threw
  `ReferenceError: dynamic is not defined` on the doc site and in the epub, and
  again on every keystroke. The example had declared `value = ''` all along, so
  the line was correct before it was "fixed". Nothing caught it: the Playwright
  lane harvests ` ```test ` fences only.
- **Two comments described a fix that was never written.** They promised these
  members were "declared by interface merging below"; the merge was abandoned
  when `tjs convert` rejected it (tjs-lang#49) and the comments outlived it,
  leaving a `value` JSDoc orphaned above an unrelated private field — so the
  published types documented a tracking `Set` as the component's value.
- Prettier formatting on the files the #36 work touched (`bun run build` does
  not gate on it).

### Changed

- **`Component` no longer declares `value` — declare it in your component.**
  This was true in 1.10.0 and undocumented, which is what made it a defect.
  `value = 0`, `declare value: T` and `get value()` are all legal, and that is
  exactly why the base class cannot pick one: a base property makes
  `get value()` a TS2611, a base accessor makes `value = ''` a TS2610. The
  runtime already required an own `value` descriptor (or a `contract.value`).
  Now documented in Migration.md with the three forms and the one case that
  needs a new line.

### Breaking (types only — no runtime change)

- **`Component`'s `[key: string]: any` index signature is gone**
  ([#36](https://github.com/tonioloewald/tosijs/issues/36)). An index signature
  on a class propagates to every subclass, so this compiled cleanly in _any_
  component:

  ```ts
  class Thing extends Component {
    greet() {
      this.definitelyNotAMethod() // no error
      const n: number = this.alsoNotAThing // no error, and it typed as number
    }
  }
  ```

  It was reported after five methods were lost to a mis-splice: typecheck
  green, 312 tests green, and the failure found by clicking on the page. That
  is the worst shape a type error can have — the tool that exists to catch it
  reports success, so you trust it and look elsewhere.

  **Nothing changes at runtime.** What changes is that `tsc` now tells you the
  truth about your own components.

- **Migration: move `static initAttributes` into the class header.** Attributes
  are now typed from the _value_, so there is no second declaration to keep in
  step — and this is a **move**, not an addition:

  ```ts
  // before — `this.month` was `any`
  export class TosiMonth extends Component<MonthParts> {
    static initAttributes = { month: NaN, year: NaN, selectable: false }
  }

  // after — `this.month` is a number
  export class TosiMonth extends withAttributes({
    month: NaN,
    year: NaN,
    selectable: false,
  })<MonthParts> {}
  ```

  Measured on tosijs-ui: `month.ts` went from **44 errors to 0**. Across the
  project, **413 of 415** errors are this one pattern, at roughly one migration
  per component. The other 2 were a genuine bug the index signature had been
  hiding (`this.elements` — a static reached through an instance).

- **`static initAttributes` is NOT deprecated and is not going away.**
  `withAttributes()` _sets_ it, and it remains the only way to add attributes
  to an **existing** component class (`withAttributes` always extends
  `Component`). The two compose: build a base with `withAttributes`, extend it
  and add more with `static initAttributes`.

- **`TosiComponentSpec.type` / `TosiPackagedComponent.type` are now typed as a
  CLASS** (`ComponentClass<T>`), not as `Component<T>`. They always held a
  constructor; the instance-type declaration was wrong, and invisible because
  the index signature made _any_ object structurally assignable to `Component`
  — so those public fields accepted anything at all.

### Added

- **`withAttributes(attributes)`** — declares a component's attributes as a
  value and types them on `this`. Available as a normal export and through the
  blueprint hydration factory, so blueprints can use it too. Computed
  attributes (`Component.computed()`) are deliberately excluded from the
  declared shape: the class implements those itself, so declaring them twice
  was the bug. A computed setter may call `this.queueRender()` — verified
  non-re-entrant.
- **`ComponentAttrs<T>`** — the declaration-merging alternative, for a class
  you cannot restructure:
  `export interface Widget extends ComponentAttrs<typeof Widget.initAttributes> {}`

### Fixed

- Three separate class/instance confusions inside the library, all masked by
  the index signature: `elementCreator()` and the shadow-style resolver both
  cast the class to the _instance_ type inside static methods, and the two
  spec interfaces above. Every static access through them was wrong.
- Members the library used but never declared — `value`, `_value`,
  `defaultValue`, `handleResize`, `onResize`, `_onResize` — are now reached
  through a named `dynamic()` seam inside the library rather than by every
  subclass paying for an index signature.

  **`Component` therefore no longer declares `value`.** Declare it in your own
  component (`value = 0`, `declare value: T`, or `get value()`) — all three
  shapes are legal, which is precisely why the base class cannot pick one: a
  base property makes `get value()` a TS2611 and a base accessor makes
  `value = ''` a TS2610. The runtime already required this. See Migration.md.

## [1.9.2] - 2026-09-03

### Fixed

- **A held boxed proxy is now a live view of its path, not a snapshot of the
  object it was created over** ([#35](https://github.com/tonioloewald/tosijs/issues/35)).

  ```js
  const store = tosi({ doc: { name: 'empty' } })
  const held = store.doc // captured once, e.g. in a field
  held.tosi.value = { name: 'loaded' } // the write ALWAYS worked
  held.tosi.value.name // was 'empty' forever — now 'loaded'
  ```

  `.value` resolved the path for **scalar** proxies and returned the captured
  target for **object** proxies, so the two halves of one API disagreed. That
  asymmetry is what made it cost an afternoon downstream: it presents as a
  failed _write_, so every hypothesis goes to the writer. `valueOf()`,
  `toJSON()` and therefore `JSON.stringify()` were stale too — the worse half,
  because serialization is implicit and a stale object travels into a fetch
  body with nothing at the call site to suggest it.

### ⚠️ Potentially breaking — a bug fix you may have been relying on

This is a fix, and the suite passed both before and after it. But code written
against the old behaviour can change meaning, so it is called out rather than
buried. Four observable changes, each pinned by a test that fails on 1.9.1:

- **A held proxy to a deleted key now reads `undefined`** instead of the value
  it was created over. `held.value.x` throws where it used to work.
- **An INDEX path names a slot, not an item.** A held `rows[0]` is a live view
  of _index 0_, so after a splice or reorder it reports a **different item**,
  silently. Use the id-path form (`rows[id=x]`) when you mean the item — that
  is what id-paths are for, and it follows the item across a reorder.
- **`valueOf()` / `toJSON()` / `JSON.stringify()` follow the registry**, so
  anything that serialized a held proxy now emits current data.
- **A held proxy no longer retains the object it was created over**, which is a
  behaviour change if you were (accidentally) relying on it to keep a replaced
  graph alive.

If you were depending on a captured proxy as an immutable snapshot, take one
explicitly: `structuredClone(proxy.value)` at capture time.

## [1.9.1] - 2026-09-02

### Changed

- **No `bind*` element-prop shortcut is deprecated any more.** `bindText`,
  `bindEnabled` and `bindDisabled` no longer warn in any form (`bindValue` and
  `bindList` never did).

  1.9.0 narrowed the deprecation to the _proxy_ form, on the rule "deprecated
  iff a plain prop expresses it exactly". The rule is sound and the narrowing
  was right, but it left deprecation-ness depending on the **value** — which
  TypeScript cannot express. So the typings carried no `@deprecated` while the
  runtime still warned: a typings/runtime mismatch introduced while fixing the
  previous one, reported by tosijs-ui against the published 1.9.0.

  Removed rather than re-marked, because the nudge was never worth much:
  `bindText` is barely more writing than `textContent`, and the shortcut is the
  **only** form that binds a path string (`textContent: 'path'` sets literal
  text; `disabled: 'path'` is a non-empty, always-truthy string that
  permanently disables the control). That made it console spam in someone
  else's build for a stylistic preference. The preference now lives in the
  types and the docs, where it costs nobody a log line.

## [1.9.0] - 2026-09-02

**The agent surface exposes nothing until you say so** — and the library stops
warning its own users about API they never wrote.

### Breaking

> **A breaking change in a MINOR, deliberately.** Semver says this wants 2.0,
> and it is not waiting: the agent surface is marked EXPERIMENTAL, shipped in
> 1.8.0 five weeks ago, and the break makes it _less_ permissive — code that
> keeps working keeps working, and code that stops was reading state it never
> declared. Deferring to 2.0 would mean knowingly leaving a default that leaked
> secrets in four distinct ways. **Restoring the old behaviour is one word**
> (`expose: 'all'`), and the surface says so at runtime.
>
> One break is _compile-time_: `describe().exposure`'s union changed, so
> `'read-only'` / `'introspection'` no longer typecheck. Nothing else in
> tosijs — `Component`, `bind`, `tosi`, the element factories — changes.

- **`enableAgentInterface()` with no manifest now exposes NOTHING.** It used to
  mean "read-only over the entire registry": every state root, every value,
  every bound element on the page, published to `globalThis.tosiAgent` and to
  any WebMCP host, on one unargumented call. `describe()` now reports an empty
  app and every verb refuses.

  This is the root-cause fix for four separate secret leaks found across four
  review rounds of the 1.8.x cycle that shipped as this release. **Every one of
  them was reachable only in that
  default posture.** Each was patched where it was found — `boundValue`, then
  the list-redaction walk, then the same walk's descent, then `describe()`'s
  live-DOM harvests — which was four symptoms of one permissive default. An
  allowlist would have made all four unreachable.

  Undeclared state is now **absent, not redacted**: it never enters the map,
  the elements bound to it never appear in `wiring`, and reads refuse the path.
  Redaction returns to its honest role — defence in depth for what you _did_
  declare, and the only guard under `expose: 'all'`.

  **To restore the old behaviour, say so**: `expose: 'all'` while developing
  (it warns), or `expose: { roots, actions }` to declare a surface. Nothing
  else changes; the manifest path already did all of this.

- **The closed posture maps nothing — including the DOM.** The first cut of
  this change gated only _state_, and `describe()` still returned wiring
  records for a bare `<a href>` (tokens in query strings), a contenteditable
  (a user's live draft), a self-declaring custom element (its private action
  namespace and attribute defaults) and the entire structural tier — including
  **a heading printing the very secret `read()` refused on the next line**, in
  the posture that logs "nothing is exposed". Of five ways an element could
  become `wired`, only two consulted posture. There is now one gate on the
  walk rather than five conditions to keep in step.
- **A MANIFEST closes the DOM walk too.** The first attempt at the above put
  one gate on the walk keyed to the _closed_ posture — which closed the closed
  posture and left the **manifest** posture, the one this page calls the
  production floor, publishing exactly what `read()` refuses: a token in an
  `<a href>`, a user's live contenteditable text, a private component's
  description and action namespace, and the rendered text of a binding to an
  undeclared path. Under any allowlist an element now earns its place on the
  map by being _declared_ — an in-scope binding or an in-scope handler — never
  by merely existing in the DOM.
- **The harvest guards can see out-of-scope bindings.** `boundPaths` was built
  after the publishing loop's in-scope filter, so an element bound only to
  undeclared paths reached the secrecy guard with an empty list and its text
  was published. Scope-filtering what is _published_ is right; scope-filtering
  what the guards can _see_ is what let it out.
- **`aria-labelledby` / `aria-describedby` cannot launder a secret.** Those
  resolve an id to any node in the document, while every other guard is a
  subtree query — so a heading labelled from a `data-tosi-secret` span
  published it, and an element whose own record was correctly suppressed had
  its content republished as a neighbour's label.
- **`exerciseContract()` no longer reports a false green.** It classified
  "the surface refused before any contract ran" by substring-matching the
  refusal's prose, which coupled a security gate to its own wording. 1.9.0
  rewrote every message: all three substrings became unreachable and the
  refusal that _does_ fire ("is callable, not writable") matched none, so a
  contract of nothing but `$counterexamples` returned `{ passed: 2, failed: 0 }`
  — identical to a validated run, in an API consumers run in their own CI.
  Refusals now carry `err.tosiRefusal`; `isAgentRefusal()` is exported.
- **The structural tier obeys scope, secrecy and `aria-hidden`.** It re-visits
  elements the main walk deliberately rejected — and read their `textContent`
  with none of the main walk's guards, defeating all three independently _in
  every posture, including a correctly-narrowed manifest_. A heading bound to
  an undeclared path published what a manifest refused; a heading containing a
  `data-tosi-secret` descendant laundered the author's own opt-in.
- **`describe().exposure` values renamed**: `'read-only'` → `'closed'`,
  `'introspection'` → `'all'`. The old names described a posture that no longer
  exists — `'read-only'` now reads nothing.

- Internally, every disclosure gate that asked "is there a manifest?" now asks
  "is an allowlist in force?". They were the same question until the default
  became closed, after which the old one would have kept harvesting live
  control values, root names and actions for a caller who exposed nothing.

### Security

- **`describe()` no longer publishes what `read()` refuses.** `boundValue()`
  redacted on a DOM record's own flag and never consulted the PATH, violating
  the invariant the module states out loud. Two shapes leaked, both in the
  **read-only default posture** and both through `tosi_describe` — the one
  WebMCP tool published in _every_ posture, while `tosi_read` sits behind a
  gate precisely because reads are considered too much to publish unasked:
  an element bound to an **ancestor** of a secret serialised the whole subtree,
  and an element bound to the **exact** secret path with a non-value binding
  leaked too (nothing of the value reaches the DOM, so the record's flag is
  false). Pre-existing in 1.8.0–1.8.2.
- **Reading a list no longer hands back the secrets inside it.** Secrets are
  learned from bound controls, and a control in a list template binds through
  one spelling while the redaction walk used another — so `read('rows')`
  returned every secret it contained in cleartext. Every spelling that can name
  a row is now tried: bracket index, dot index, and each registered id-path.
- **`describe()`'s live-DOM harvests no longer publish secrets either.** Three
  harvests read the DOM directly; one gated on secrecy and two gated on
  nothing, so a secret reached the map as `text` or as a contenteditable
  `value` while `read()` refused it — in the read-only default posture. Three
  shapes, and no single signal covers them: an element **bound** to a secret
  path without being a secret control itself (no flag at all), a secret
  `<select>` that redacted its `value` and printed the option text beside it,
  and a contenteditable carrying the author's own `data-tosi-secret`. All three
  now suppress the harvest while keeping `secret: true` on the record, so
  suppression does not read as absence.

- **Differently-spelled paths no longer leak.** `rows[0].pw`, `rows.0.pw` and
  `rows[id=r1].pw` name the same value and had no string relation, so the
  redaction missed all but the spelling the binding used. This was **not** only
  an agent constructing an odd query: tosijs's own id-path synthesis records
  both spellings on an ordinary write, so `changes()` handed them over side by
  side with the agent constructing nothing — and a manifest did not contain it,
  because the aliased path is _inside_ the declared root and declaring the
  manifest is what turns reads on. Now fails closed: an index-spelled path into
  an array that has a registered idPath and a secret beneath it is treated as
  secret, comparing the part after the index so ordinary fields still describe.
- ⚠️ **Narrowed, not closed: [#32](https://github.com/tonioloewald/tosijs/issues/32).**
  The containment above is a conservative rule, not full canonicalisation of a
  queried path. An array with no registered `idPath`, or a spelling the rule
  does not anticipate, can still diverge. Treat the agent surface as a
  disclosure boundary, not a redaction guarantee.

### Performance

- **`read()` over a secret-bearing collection is no longer quadratic.** Every
  node of a read tested secrecy by linearly scanning every known secret path,
  so a page whose _secret count_ grows with its row count read quadratically:
  800 password-bound rows took **686ms**, growing 4.1× per doubling. Now
  **5.0ms** and linear. `extendsPath` is a segment-boundary prefix test, which
  makes the two predicates exact restatements — an ancestor walk for "is this
  secret", a precomputed prefix set for "does this contain a secret" — so the
  guarantee is unchanged; a 54-query differential corpus (29 of them
  redacting, and covering descent beneath a secret, dot/bracket/id spellings,
  and name-prefix siblings) returns byte-identical output before and after.
  The ordinary shape — a few secrets and many rows — was already linear and
  sub-millisecond, and still is.

### Changed

- **The `bind*` deprecation rule now applies uniformly, and depends on the
  VALUE.** A shortcut is deprecated iff a plain prop expresses it _exactly_:
  true for a **proxy** (`{ textContent: proxy }`, `{ disabled: proxy }`), false
  for a **path string**, where `textContent: 'path'` sets literal text and
  `disabled: 'path'` assigns an always-truthy string that permanently disables
  the control. So `bindText` / `bindEnabled` / `bindDisabled` warn only for the
  proxy form; the string form is legitimate and silent. tosijs-ui reached this
  independently for `bindText` — it is the same argument that kept `bindValue`
  and `bindList`, and applying it to only those two was the inconsistency. The
  published `.d.ts` no longer marks the whole prop `@deprecated`, which had
  been striking through correct code in every editor.

### Documentation

- **The exposure ladder is documented consistently.** `agent-surface.md` still
  taught "read-only introspection — what a bare `enableAgentInterface()` gives
  you" _directly beneath_ "Off (default) — nothing", and that contradiction
  shipped in the served site. `src/webmcp.ts`'s doc block still described the
  no-options default as read-only over the whole registry while its own code
  comment twenty lines below said the opposite, and its worked example used a
  posture where every generated tool refuses. Also fixed in
  `one-user-interface.md` and the scaffolder's generated README — which
  `bunx tosijs create` writes onto a user's disk, and which no test read until
  now.
- **`Migration.md` has a 1.9.0 section**, which is the one page whose job is
  announcing breaks.
- **The agent docs now document secrets at all.** The page never mentioned
  redaction, so neither the guarantee nor its limit was discoverable. Adds a
  _Secrets_ section: secrecy is a property of the path (it follows the path to
  every element bound to it and to every field beneath it), it is one-way for
  the session, and — stated plainly — it is **not** a defence against script
  running in your own page, which can read the state directly. It exists
  because `describe()` output is built to leave the machine. Scope remains the
  real control; #32 is called out inline.

### Fixed

- **`bind` composes instead of clobbering.** A container can be list-bound
  _and_ carry its own binding. Previously one order silently dropped the
  caller's binding and the other **destroyed the entire list**, with no error.
  Fixed at both addresses that fold element props — `create()` and
  `Component.hydrate()` — via one shared helper.
- **A `null` row no longer takes the agent surface down.** `read`, `describe`
  and `changes` all threw on a list containing a null element, and `changes`
  threw inside its coalescing loop, killing every subsequent poll.
- **`elements.div(proxy)` no longer warns.** The most idiomatic call form in
  the library emitted a deprecation warning for a key the caller never wrote.
- **`.tosi.listBinding()` no longer warns**, and its default content no longer
  uses a deprecated key.
- **Deprecation messages you can actually type.** Two told users to write props
  keys that do not exist, and following the `bindEnabled` advice literally
  shipped a **permanently disabled button**. They now branch on whether the
  value is a proxy or a path string, and say SPREAD where a spread is meant.

### Changed

- **`bindList` is no longer deprecated, and `.tosi.listBinding()` returns the
  same shape it always did.** `.tosi.listBinding()` is _sugar over_ `bindList`,
  so deprecating the primitive made the recommended API warn its own callers
  from inside itself — and the warning could not even be phrased as a props key
  (_"Use `{ .tosi.listBinding(): ... }`"_), because the suggested replacement is
  a spread, not a prop. That was a category error, and routing around it rather
  than questioning it produced a silent list-destroying `bind` collision and a
  breaking change to a documented public return shape. Both are now moot.

  **The rule, stated so it does not recur: a `bind*` shortcut is deprecated iff
  a plain prop expresses it exactly.** `bindText` → `textContent`,
  `bindDisabled` → `disabled`, `bindEnabled` → `disabled` inverted — all
  deprecated, and none saves more than a few characters. `bindValue` (two-way;
  `value: proxy` is one-way only) and `bindList` (needs a `<template>` sibling
  and options) have no plain-prop equivalent and are **kept**.

- The inline `bind` form now forwards `options` to `bind()`'s fourth argument;
  it silently dropped them before, which is why a list binding could not be
  expressed without the deprecated key.
- `ElementProps.bind` accepts a single inline binding or an array.
- Bundle budgets raised ~1 kB across the board for the above.

## [1.8.2] - 2026-09-01

### Changed

- **All 27 `Xin*` type names are now `Tosi*`, with the old spellings kept as
  `@deprecated` type aliases.** The library is tosijs; these names were
  xinjs-era. The blueprint five were renamed in 1.7.6 — the other **22**
  (`XinStyleRule`, `XinStyleSheet`, `XinStyleMap`, `XinObject`, `XinBinding`,
  `XinProxy`, `XinProps`, `XinEventHandler`, …) were simply missed, and
  untracked, for four releases. They were in the _documented_ API: the
  component reference told you to type a stylesheet as `XinStyleSheet`.

  **Nothing breaks.** The aliases are type-only — no runtime cost, no bundle
  cost, and old and new spellings are assignment-compatible in both directions
  (verified by compiling a consumer against both). They are **scheduled for
  removal in 2.0**, stated in the alias block itself so this does not drift a
  fifth time.

- The `<xin-slot>` runtime tombstone is unaffected and still warns — that is
  markup, not a type, and it keeps misplaced content composing until renamed.

### Fixed

- **The DOM-free gate no longer misdiagnoses an old `node` as a broken bundle.**
  Both copies spawned whatever `node` was on PATH and blamed the _artifact_ for
  any non-zero exit, so on a machine whose default node predates modern ESM it
  reported `dist/state.js requires a DOM` — confident, specific and wrong,
  sending you to debug a shipped bundle instead of your toolchain. They now
  distinguish cannot-run from found-a-problem: below node 20 they skip **out
  loud**, saying the artifact is UNVERIFIED; at 20+ the gate is unchanged and
  still fails closed. Found by running the new shared `release-doctor` Tier 0
  script against tosijs.

## [1.8.1] - 2026-08-30

**The attribute API everyone uses was invisible to agents.** A component
declaring `static initAttributes` — the terse form nearly every component uses,
and until now the only one the component reference documented — appeared in
`describe()` with **no attribute description at all**. The identical component
declaring `contract.attributes` was fully described. So 1.8.0's headline
feature systematically under-described real applications, and the population it
under-described was the majority one.

> **🚧 THE CONTRACT API IS IN FLUX.** `ComponentMap` / `static contract` /
> `expose.contract` will change shape **without a deprecation cycle** while the
> layering questions settle (tosijs#29, #30) — how `contract.attributes` and
> `initAttributes` divide the work, and whether an integrator's overlay may
> _embellish_ a component's own declaration rather than replace it wholesale.
> Changes will land in patch and minor releases and will be called out here.
>
> **Nothing else in `Component` is in flux.** `initAttributes`, `content`,
> `parts`, form association and the rest are stable — and if you want stability
> today, `initAttributes` is the answer: it is stable, terser, and as of this
> release described to agents identically.

### Fixed

- **`describe()` now reports a component's attributes however they were
  declared** (#29). Types are inferred exactly as the attribute machinery
  infers them — from the default, including through a `Component.computed()`
  marker, whose `shape` is the type example. A `contract.attributes` entry
  still wins per key, being the richer statement.

  Deliberately gated on an element already being _wired_, and it never makes
  one wired: declaration remains the announce signal. Every component has
  attributes, so letting them announce would flood the map with every custom
  element on the page.

### Changed

- **`initAttributes` and `contract.attributes` now COMPOSE instead of throwing**
  (#29). `initAttributes` **declares** (name, default, inferred type);
  `contract.attributes` **enriches** (`enum`, `const`, and whatever a
  registered schema engine adds). Declaring both is the intended shape.

  The old rule was wrong twice over: the same two declarations _split across a
  prototype chain_ already merged cleanly — identical intent, opposite
  outcomes, decided only by where you wrote them — and "one source of truth" is
  a property of an attribute **name**, not of a class, so two disjoint
  declarations threw despite creating no ambiguity.

  A contract entry **may now omit `default`** when `initAttributes` supplies
  one, so constraining a single attribute costs one line rather than a rewrite.
  With no default anywhere it still throws, naming the attribute.

- **The "ideally attributes live in the contract" nudge is gone.** Its only
  real force was _"so one declaration feeds … the agents"_ — true only because
  `initAttributes` never reached `describe()`. It does now.

### Documentation

- **`static contract` is documented in the component reference** (#28), which
  previously mentioned `initAttributes` nine times and contracts zero times
  while contracts were documented thoroughly in `agent-surface.md` — a file
  nobody opens to build a component. The two APIs were taught in disjoint
  documents with the relationship stated nowhere, which is how an agent
  building a component discovered the old throw by hitting it. The
  `initAttributes` section now forward-references the contract, so neither can
  be read alone and mistaken for the whole story. `CLAUDE.md` gets the
  conventions bullet four consecutive pre-release reviews asked for.

### Build host

- `tosijs-ui` 1.9.4 → **1.12.0** and the duplicated `watchPaths` array deleted
  (tosijs-ui#49 is fixed: `resolveWatchPaths()` folds `docPaths` in).
- `tjs-lang` 0.10.1 → **0.13.6**. 0.13.0–0.13.5 were unusable — `convert`
  stripped `new` from every class declared in the module being converted, so
  the output threw at _import_ time on a static field initialiser (tjs-lang#37,
  fixed upstream the day it was filed). Caught by the published-bundle smoke
  gate and by nothing else: all unit tests passed under the broken toolchain,
  because they exercise `src/` and the bug was in the emitter.

  Build-host only — no consumer-facing bundle changed as a result.

## [1.8.0] - 2026-08-25

**One source of truth for state, UI, and AI.** An app's affordances — what
exists, what it's bound to, what it does — have always been recorded by tosijs
in order to _run_ the app. 1.8.0 lets you ask for them.

The three release candidates below carry the detail; this is what changed since
**1.7.9**, and what to know before upgrading.

> **Licence: tosijs is Apache-2.0 as of 1.8.0** (BSD-3-Clause through 1.7.x).
> It adds an explicit patent grant and a patent-retaliation clause, cannot be
> combined with **GPLv2-only** code (GPLv3+ is fine), and — the part semver
> cannot express — §4(d) asks **redistributors** to carry the [`NOTICE`](./NOTICE)
> text. Hosting an app you built with it is unaffected.

> **This release deviates from semver, and says so.** A minor is supposed to be
> additive and most of this is. But it also removes `data-ref` (the only
> pre-announced removal), removes `<xin-slot>` markup handling, reduces
> `<xin-blueprint>`/`<xin-loader>` to warning tombstones, and flips two
> behaviours — `on<Event>` member precedence, and what a type-contradicting
> attribute write does — neither of which carried a prior deprecation warning.
> A consumer on `^1.7.9` receives all of it on a routine update. The deprecated
> _exports_ survive as working aliases naming 2.0, so nothing breaks at import;
> the markup path and the two flips are the real exposure.

> **Size, measured rather than claimed.** The agent surface is opt-in and shakes
> away if you never import it — **6.7 kB gzipped** in a real app bundle, 10.6 kB
> with the schematic renderer and the accessibility audit. But 1.8.0 is **not**
> size-neutral: an identical consumer app touching no agent API measured
> **+2.9 kB (+13.7%) against 1.7.9**, because the contract seam, the
> path-segment guard and the binding bookkeeping sit on the ordinary path. If
> that matters more than the features, `tosijs/core` is the smaller door.

### The headline

- **The agent surface** — `enableAgentInterface()` gives
  `describe`/`read`/`write`/`observe`/`call`/`changes`/`when`/`log` over the
  wiring tosijs already records. **Read-only by default**; a manifest scopes
  what may be _seen_, and `write: true` is a separate grant.
  `agent.version` reports shape and capabilities so consumers can ask instead
  of duck-typing.
- **WebMCP auto-registration** where the browser provides a host, with the tool
  set _generated_ from the map rather than hand-written.
- **Contracts at three granularities** — app (`expose.contract`), component
  (`static contract`), and inline (`contract` on an element) — executable as
  tests via `exerciseContract()` / `exerciseComponent()`.
- **An accessibility audit over the same map** (`auditAccessibility`), because
  the records that serve an agent are the records that catch anonymous
  affordances, unnameable actions, contrast and target-size failures.
- **`tosijs/core`** (slim) and **`tosijs/state`** (DOM-free, imports under bare
  node) as new entry points.
- **The scaffolder**: `bunx tosijs create app|component|blueprint`.
- **Computed attributes**: `Component.computed('')` declares an attribute your
  class implements with an ordinary `get`/`set`; tosijs wraps the setter so a
  change always re-renders, and markup reaches it.

### Closed by this release

tosijs **#18** (DOM-free entry), **#22** (`on<Event>` shadowing component
methods), **#23** (agent version/capability marker), **#24** (wrong-typed
attribute writes silently discarded), **#27** (computed/derived attributes).

**Known, still open:** **#26** — an unknown _key_ passed to `elementCreator` is
still absorbed by `ElementProps`' index signature and silently dropped. Note the
boundary, since 1.8.0 fixed its sibling: a wrong-_type_ write to a _declared_
prop is applied and reported (#24); an unknown _key_ is still dropped (#26).
Also open: **#17** (proxy-identity seam — `src/xin.ts` is unchanged in 1.8.0, so
fresh-proxy-per-access still holds), **#16** (semantic-parent accessor),
**#9** (virtual-list resize).

### A note on how this was built

Four adversarial pre-release reviews ran against this release. They found — and
this is the part worth publishing — a **secret-redaction regression in rc.2**
(reverted in rc.3, rc.2 is deprecated on npm), a caching optimisation that
corrupted `HTMLElement.prototype` page-wide, and a hardened build gate that
silently disabled the browser test lane. Every one passed the local test suite.
If you are relying on the agent surface's redaction guarantees, prefer 1.8.0
over any rc.

## [1.8.0-rc.3] - 2026-08-25

**Supersedes 1.8.0-rc.2, which is deprecated.** rc.2 shipped a secret-redaction
regression in the agent surface; if you installed it, upgrade.

### Fixed — security

- **`agent.read()` could return values it had promised to redact.** rc.2 added
  a cache to the secret-path scan, keyed on a binding-generation counter. The
  counter was bumped from three call sites, two of them inside a
  `dataBindings == null` guard — so only an element's **first** binding bumped
  it, and a control that _became_ secret afterwards was never re-learned. Five
  reachable paths returned cleartext where rc.1 returned `⟨secret⟩`:

  1. `type` flipped to `password` after a read (a show/hide toggle)
  2. `data-tosi-secret` added later — the author's explicit opt-in
  3. `autocomplete="cc-…"` set when a payment method is chosen
  4. a **second** `bind()` on an already-mounted element — permanent, because
     no DOM mutation follows to rescue it
  5. same-task append after a detached bind, and `cloneWithBindings()`

  Reachable under every posture, since `read`/`changes`/`when` share the path,
  and `tosi_read` publishes it to a WebMCP host.

  **The cache is reverted, not repaired.** Three of the five are _attribute_
  changes on an element that never re-binds, so no binding-shaped signal can
  observe them; correctness would need a MutationObserver on
  `type`/`autocomplete`/`data-tosi-secret` plus a bump at every binding
  mutation — at which point the ~24% saving is gone. The scan runs on every
  read again, over a selector narrow enough that this costs about 1.3µs.

  No disclosure is known to have occurred: the affected build was tagged `rc`,
  had no published dependents, and this project's own site binds no secret
  controls.

### Fixed

- **The `contractviolation` latch was one-way.** Bad value → event; valid value
  → nothing; the _same_ bad value again → silence, on both the event and the
  console. An app showing a validation banner could never re-show it after the
  user corrected and re-broke the field. The latch now clears on recovery.
- **`detail.repeated` is removed.** rc.2's notes advertised it as the way to
  tell repeats apart; it was hard-coded `false` at the only dispatch site and
  could never have distinguished anything.
- **tosijs#24 now covers every declared attribute type.** rc.2 fixed only
  string-declared attributes while the error message and the release notes
  claimed otherwise: `el.count = false` on a number-declared attribute read
  back `null`, and `el.flag = 'off'` on a boolean-declared one read back
  `true` — a value that inverts its own meaning. Warn-once per tag+attribute,
  so instances 2..N were silent.

### Added

- **Computed attributes.** `Component.computed('')` (or `false`) in
  `initAttributes` declares an attribute the class implements itself with an
  ordinary `get`/`set`. tosijs wraps the setter so a change always re-renders —
  you never call `queueRender()` — and the name joins `observedAttributes`, so
  markup changes re-render too. The argument is a _shape_, not a default:
  markup delivers strings and presence, so those are the two. A getter with no
  setter is a read-only derived attribute.

### Internal

- The internal-link gate had a blind spot over `src/docs/**` — including the
  file whose broken link rc.2 fixed — because it expanded `docPaths`
  differently from the site. It now expands them the same way.
- `bun start` no longer rewrites tracked `README.md`; both generators that
  write into tracked sources share one guard.
- Coverage for `contract-check`'s fail-open warning, and the record correction
  that the `tosijs-ui@1.9.4` pin rested on a peer constraint every 1.9.x
  already carries.

## [1.8.0-rc.2] - 2026-08-24

No API changes from rc.1 — this is the fix-and-gate pass over it. One
behaviour change worth reading if you listened to `contractviolation`, and one
documented claim that turned out to be false.

### Fixed

- **`contractviolation` fired on every binding pass, forever.** The
  `console.error` beside it is warn-once; the event was not. For an object- or
  array-valued contract the upstream identity guard never matches — the proxy
  returns a fresh object per access — so a persistently violating contract
  dispatched a bubbling event on _every_ pass for the life of the page.
  Measured with the fix bypassed: 6 events over 6 passes, still climbing.
  **Now once per element per distinct reason.** That changes what a listener
  counts — distinct violations rather than binding-dispatch frequency — which
  is the number you wanted. The latch clears the moment a VALID value
  arrives, so the event fires on entering a bad state and again on re-entering
  it after recovery — which is what a validation banner needs. The event is
  also now documented and tested, both of which it shipped without.
- **A type-contradicting attribute write now reads back as written**
  (completes tosijs#24). rc.1 applied and reported the write instead of
  silently discarding it, but the setter reflects to the attribute as a
  _string_ and the getter prefers the attribute — so `el.mode = false` on a
  string-declared attribute read back the truthy string `"false"`, which is
  precisely the bug the error message says it does not have. An external
  `setAttribute` still wins, and a correctly-typed write clears the override.
- **A node bound while detached now hydrates when inserted as the root.**
  `getElementsByClassName` is descendants-only, so an element that was itself
  bound was skipped. Affects cached dialogs and re-attached views.
- **`settings.quiet` means something.** It promised to silence "advisory
  warnings and friends" while being honoured at 2 of ~20 sites. Deprecations
  and the `on<Event>` collision advice now honour it; everything that reports
  something _wrong_ deliberately does not, and the docs now enumerate both
  lists.
- Three internal links that 404 on the deployed site (case-sensitive host,
  case-insensitive filesystem — they looked fine locally). One was from the
  README, which is the site's home page.

### Changed

- **The tarball is 5.48 MB → 3.81 MB unpacked** (packed 1.54 → 1.17 MB): the
  source maps for `module.debug.js` and `module.safe.js` are no longer
  published, since both bundles are EXPERIMENTAL and currently inert. The
  other five keep theirs.

### Documentation

- **A size claim was false, not merely stale.** The README said this release
  "tree-shakes to about 1.7.x's size when you don't use it". Measured: an
  identical consumer app importing no agent API went **20,995 → 23,862 bytes
  gzipped, +2.9 kB, +13.7%**. The agent surface genuinely does shake away
  (6.7 kB), but the contract seam, the path-segment guard and the binding
  bookkeeping sit on the ordinary path. The README now says so and points
  minimalists at `tosijs/core`. Size figures are now **generated** by the
  build rather than hand-maintained in four places.

### Internal — gates and de-duplication

Three gates were reporting green without checking anything: a bundle test that
skipped via a silent `return` (during `bun run build`, always), a gzip-budget
"test" that was three string assertions against the build script's source, and
a browser-tier gate asserting only that _something_ ran. All three now fail
when they should — each verified by making it fail.

The published-artifact list existed five times and had drifted (`main.js` was
built, kept and budgeted but never executed); it is now one declaration in
`bin/bundles.ts` that every gate derives from. Same treatment for the
CDN-entry export list, the curation predicate, and the own-`static contract`
lookup that was copy-pasted at six sites.

One performance fix: `agent.write()` no longer scans the document when no
inline contract exists — **roughly 6× faster** on a page with 2,000 bound
elements.

> **On that number.** It is a one-off measurement under happy-dom in a shared
> test process, not a benchmark: there is no benchmark harness in this repo, so
> nothing defends it against drift and it is a ratio rather than a wall-clock
> promise. Your numbers will differ. It is quoted because the shape of the win
> (skip a whole-document scan when nothing can match) is the part that
> generalises.

The second "fix" in this pair — caching the secret-path scan — **was reverted**
before release. It was a security regression: see the 1.8.0-rc.3 entry.

## [1.8.0-rc.1] - 2026-08-17

> Upgrading from 1.7.x? See **[Migration.md](./Migration.md)** — it lists the
> removals, the two behaviour changes that shipped without a prior
> deprecation warning, and the Apache-2.0 relicense.

> **This release deviates from semver, and it should say so.** A minor version
> is supposed to be additive, and most of 1.8.0 is. But it also **removes** > `data-ref` (the only removal that was pre-announced with a version),
> **removes** `<xin-slot>` markup handling, reduces `<xin-blueprint>` and
> `<xin-loader>` to inert warning tombstones, and **flips two behaviours** —
> `on<Event>` member precedence, and what happens on a type-contradicting
> attribute write — neither of which carried a prior deprecation warning. A
> consumer on `^1.7.9` receives all of it on a routine update. The deprecated
> _exports_ (`xinSlot`, `blueprint`, `blueprintLoader`) were restored as
> working aliases naming 2.0, so nothing breaks at import; the markup path and
> the two behaviour flips are the real exposure. We judged one honest note
> better than a 2.0 nobody is ready for — but you are entitled to know which
> promise was bent.

**One source of truth for state, UI, and AI.** An app's affordances — what
exists, what it's bound to, what it does — have always been recorded by
tosijs in order to _run_ the app. 1.8.0 lets you ask for them.

### Added — the agent surface

> **EXPERIMENTAL.** The agent surface, schematic renderer, audit and
> contract harnesses are new public API. What 1.x promises: the _record
> shape_ is a versioned contract (`agent.version.surface` plus an
> enumerable capability list), and we bump it rather than change the shape
> silently. Names and options may still move in a minor.

- **`enableAgentInterface()`** — one call exposes `describe` / `read` /
  `write` / `observe` / `call` / `changes(cursor)` / `when(path, predicate)`
  / `log`, installs `globalThis.tosiAgent`, and (where the browser provides
  `document.modelContext`) **auto-registers a generated WebMCP tool set** —
  verified registering _and executing_ in Chrome Canary 153 (as of
  2026-08).
  Nothing new is
  recorded: `describe()` assembles the picture from the registry, the
  binding metadata, and the handler wiring the framework already had.
  ~11 KB gzipped for the whole surface (agent + WebMCP + schematic +
  audit + contract harnesses), tree-shakeable if you never import it, and
  absent entirely from the `<script>`/CDN build.
- **The map is flat and legible**: one record per wired element, bound props
  as `"value ⟷ path"` (`⟷` two-way, `⟵` display-only), handlers as
  `{click: 'app.doThing'}`, plus geometry (`bounds`), live control state
  (`type`, `checked`, `focused`, `invalid`, `required`, `disabled`),
  resolved ARIA, `href`, `contentEditable`, and a structural tier
  (headings/landmarks/containers).
- **ARIA runs both ways.** `aria-label(ledby)`, `<label>` association,
  `aria-describedby`/`aria-description`, `disabled`/`required` and
  `aria-hidden` flow _into_ the map (the agent reads the page the way
  assistive tech does). Going the other way, a component's contract
  materializes into the **matching** slots: `description` →
  `aria-description`, `role` → `role`. It deliberately does **not** touch
  `aria-label` — a description is not a name, and the name belongs to
  content and the author (an earlier rc did stamp it, which made components
  announce developer prose instead of their own text). Describe a component
  for agents and screen-reader users inherit the description; declare its
  `role` and the accessibility audit's `missing-role` finding is fixed from
  the same declaration.
- **`agent.version`** — `{ surface, tosijs, capabilities[] }` (tosijs#23):
  ask what a surface _is_ instead of duck-typing it. Rides `describe()`
  output, and exposed as the `tosi_surface` WebMCP tool.
- **`auditAccessibility(map)`** — anonymous affordances, unnameable actions,
  missing roles, WCAG contrast, target size, placeholder-as-label. Pure over
  the description; `auditFlags()` turns findings into schematic flags so
  they can be drawn. It skips _loudly_ rather than passing silently whenever
  it cannot measure — computed styles weren't requested, or a background is
  transparent so the effective colour is unknown. Known divergence:
  `target-size` is currently decided twice (here and in the vendored
  renderer) and the two disagree on named icon-links —
  [tosijs-floorplan#4](https://github.com/tonioloewald/tosijs-floorplan/issues/4).

### Security posture — safe by default

Three modes, and the safest is the one you get for free:

| call                                                             | what it grants                                                                                                                                             |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enableAgentInterface()`                                         | **read-only introspection** — `describe`/`read`/`observe`/`changes`/`when`/`log` over everything; `write()` and `call()` refuse and say how to enable them |
| `enableAgentInterface({ expose: { roots, actions, contract } })` | the **production shape**: an allowlist — scoped **reads** and declared calls, nothing outside it visible                                                   |
| `enableAgentInterface({ expose: { roots, write: true } })`       | the same allowlist, plus permission to **change** what it scopes                                                                                           |
| `enableAgentInterface({ expose: 'all' })`                        | everything read/write/call, deliberately, with a warning on every transition into it                                                                       |

**A manifest scopes sight, not reach.** `roots` says what may be seen;
`write: true` is a separate grant to change it. Without that split the only
two reachable postures were unscoped-read and scoped-read-_plus-write_, so
the safest-sounding option granted the most, and "scoped reads, no writes" —
what a production surface usually wants — was inexpressible.
`describe().writable` reports which you have. Declared `actions` stay
callable either way, and a write can no longer land on (or above, or under)
a declared action, so `write('app', {})` can't wipe the action namespace.

Provenance arrows (`⟷`, `⟵`) are **structure, not content**: values and
harvested page text that contain them are neutralized to `<->` / `<-`, so a
string can no longer forge itself a live binding — which the schematic drew
as a real affordance and the audit reported on. Parsers should split on the
**last** occurrence. Secrets are a property of the **path**, not of a DOM
record: a path bound to a password (or hidden, or `autocomplete="cc-*"`, or
`data-tosi-secret`) control redacts in `read`, `changes`, `when` and inside
any ancestor read. And `__proto__`/`constructor`/`prototype` are refused as
path segments at the sink, which covers `agent.write()`, `share()` and
`sync()` at once.

`tosi_write` now requires **explicit `allowWrites: true`** — being in
introspection mode is no longer treated as consent to publish an
unvalidated write endpoint to the browser's tool registry. And
`bunx tosijs create app` scaffolds the allowlist form with a commented line
showing how to widen it while developing.

### Added — contracts, at three granularities

- **App level**: `expose.contract = { check, describe }` — a zero-dependency
  seam (the core knows a _check_, not a schema language). Sub-path writes
  are **routed, not bypassed**: a write under a contracted root is judged as
  the whole root it would produce. Refusals throw the _reason_ and land in
  the audit log. The blessed adapter now ships upstream as
  tosijs-schema's `agentContract()`.
- **Component level**: `static contract` (a `ComponentMap`) unifies contract
  - description + parts map + test fixture. `Component<typeof contract>`
    types `this.parts` from the declared tags — **the declaration is the
    type** — and subsumes `initAttributes`. Blueprints carry it too
    (`TosiComponentSpec.contract`, stamped at hydration).
- **Element level**: a `contract` prop on any element — declared where you
  build, aggregated into `describe().contract` by bound path, enforced on
  agent writes. **Declaration is distributed; curation is central** (a
  top-level contract supersedes everything beneath it).
- **Contracts are tests.** `exerciseContract()` writes every `examples:`
  entry through the real surface (and requires a faithful round-trip),
  refuses every `$counterexamples:` entry; `exerciseComponent()` verifies
  declared parts, methods, value examples, and serializable step tests.

### Added — the map, drawn

- **`schematicSVG(map)` / `rasterizeSVG(svg)`** — the affordance map as an
  SVG at true geometry, with an explicit grammar (bold = wired to act,
  `↔` = editable, `*` = required, red corner = invalid, `✕`/dot = toggle
  state, faded = disabled, faint dotted = structure, white-backed number =
  the record's index). Cramped elements draw bare and point at a legend
  instead of lying. Implementation lives in **tosijs-floorplan**, vendored
  at build time — tosijs keeps zero runtime dependencies.

### Added — scaffolding

- **`bunx tosijs create app|component|blueprint`** (`npx` too). Components
  scaffold in **blueprint form by default** — consumable straight from
  markup, zero-dependency bundles — with `--bare` for a plain class. Every
  template is born with a contract and a declared test, and passes
  `exerciseComponent()` out of the box. Replaces `create-xinjs-blueprint`.

### Added — entry points

- **`tosijs/agent`** — the agent surface, schematic renderer, audit and
  contract harnesses under one import, with a narrower type surface. It
  resolves to the _same file_ as `tosijs`: a separately-bundled agent
  surface carried its own copy of the state registry and described an empty
  app, so there is exactly one runtime copy, always. ESM consumers who never
  import it tree-shake it away.
- **The `<script>`/CDN build omits the agent surface** (~26 KB gz) — an IIFE
  cannot tree-shake, so it must not carry an opt-in feature. Load the ES
  module build if you want the agent surface from a script tag.
- **`tosijs/core`** — the library minus the blueprint loader, `share`/`sync`,
  `hotReload` and the agent surface (~24 KB gz — _smaller than 1.7.9's
  entire library_). Opt-in, because blueprints hydrate from _markup_:
  shaking their registration would fail silently. Slim core warns in dev if
  the page holds blueprint elements it can't hydrate.
- **`tosijs/state`** — the **DOM-free** state layer (~16 KB gz), importable
  in plain Node with no shim. Closes tosijs#18.
- Per-entry **gzip budgets** are asserted by the test suite, so the next
  unplanned kilobyte fails a build instead of shipping.

### Changed

- **Relicensed BSD-3-Clause → Apache-2.0**, adding an explicit patent grant
  and a patent-retaliation clause. (Apache-2.0 is incompatible with
  GPLv2-_only_ projects; GPLv3+ is fine.)
- An `on<Event>`-named component **member** is no longer hijacked by the
  elements factory's event sugar (tosijs#22): on a custom element, when the
  member already **holds a function** and the passed value is a function,
  the creator **assigns the member** instead of attaching a listener — and
  that name then carries no event sugar. A member declared but left
  undefined/null still gets event sugar (give it a function default if you
  want the assignment). Plain-element event sugar is unchanged: the
  platform's own handlers are lowercase (`onclick`), so they never collide
  with the camelCase sugar.
- A proxy event handler (`onClick: app.doThing`) is normalized to its path
  at registration, so it behaves identically to the string form everywhere.

### Fixed

- **A type-contradicting attribute write is no longer silently discarded**
  (tosijs#24): `false` written to an attribute declared `'on' | 'off'` used
  to remove the attribute so the _default_ read back — a feature explicitly
  turned off stayed on. The write now lands as given and reports once.
- Observers no longer require a DOM: the global binding dispatch returns
  early when there is no `document` (the state layer's precondition).

### Deprecated (still working; removed in 2.0)

- **`xinSlot()`, `blueprint()`, `blueprintLoader()`** — these were
  deprecated in 1.7 _without_ a named removal version, so they keep working
  through 1.x and now warn naming **2.0**. They create the modern elements
  (`<tosi-slot>`, `<tosi-blueprint>`, `<tosi-loader>`).

### Removed

- **`data-ref`** — the one deprecation whose 1.7 warning explicitly named
  1.8.0. Use `part="…"` (bare CSS-selector refs still work).
- **`<xin-slot>`** — the element. `xinSlot()` still works (see Deprecated).
- **`<xin-blueprint>` and `<xin-loader>` no longer function**, but the tags
  remain registered for one more cycle as **tombstones**: they render
  nothing and log exactly what to rename. An unregistered custom element is
  inert — no hydration, no error, no output — and a page using blueprint
  _markup_ has no import statement that could fail, so removing the
  registration outright would have been this release's only silent
  breakage. They go for real in 2.0.

### Build

- Every published bundle is **smoke-imported** during the build (loaded,
  with every export asserted defined). A `sideEffects` array — even an
  accurate one — had produced a bundle exporting names whose definitions
  were shaken away, with tests, `tsc` and lint all green; only executing the
  artifact caught it.

## [1.7.9] - 2026-08-07

### Fixed

- **`take()` transforms now work inside list templates (relative paths), and
  cloned rows no longer share a change-detection cache.** The take descriptor
  used to live in a closure that captured the template's `^.` paths forever —
  in a `listBinding` template the transform ran against `xin['^.…']`
  (`undefined`) instead of the row's value — and held ONE `lastInputs` memo
  shared by every cloned row, so the first row's update suppressed its
  siblings' (observed as one row transformed-wrong and the next not updated at
  all). The descriptor is now **data on the binding entry**
  (`DataBinding.take`): row instantiation rewrites its relative paths exactly
  like the entry's own path (both dispatchers — `touchElement` and list
  instantiation — route through a shared `applyDataBinding`), and the memo
  rides the per-element (per-row-cloned) take object. Also fixes one
  descriptor reused across two elements starving the second. Regression
  suite: `src/take-list-binding.test.ts`.

## [1.7.8] - 2026-07-27

### Fixed

- **A cached part that is detached (with no replacement) no longer makes
  `this.parts` throw (tosijs#21).** 1.7.7's self-healing re-validated cached
  parts with `isConnected` and re-resolved stale ones — but when a part had been
  _removed from the tree and not replaced_ (e.g. `<tosi-segmented>`'s optional
  `custom` input: a structural rebuild does `options.textContent = ''` and only
  conditionally re-appends it), the re-resolution found nothing and **threw**
  where 1.7.5 had leniently returned the detached node. That throw fired inside
  change handlers that destructure `this.parts` unconditionally, killing the
  handler _before_ it committed `this.value` — the "stale value, correct DOM"
  symptom on Firefox/WebKit. The cache now returns the previously-resolved
  (detached) node when no replacement exists; self-healing still wins when a
  replacement _is_ present; the throw is reserved for refs that never resolved
  at all. **1.7.7 is deprecated on npm.**
  - Verified against tosijs-ui's real `<tosi-segmented>` Playwright lane:
    Firefox went from 2/2 failing to green; WebKit 4/4; Chromium green.
  - New interaction coverage: unit tests for the detach-then-access pattern and
    the full click → change → `this.value`-commit round-trip, plus a real-browser
    Playwright test (`tests/value-commit.pw.ts`) running the same round-trip in
    every engine the lane covers.

## [1.7.7] - 2026-07-27

### Fixed

- **`this.parts.foo` now resolves your _own_ part — by ownership, not structure
  (tosijs#20).** A component's `[part]` elements are captured from its content
  when it hydrates, _before_ the content is inserted and before any nested
  sub-components hydrate or slot. At that moment the tree is exactly what the
  component built, so every `[part]` is unambiguously its own — regardless of how
  deeply it nests, whether it's projected through a `<tosi-slot>`, or whether a
  sub-component is light- or shadow-DOM. `parts.foo` returns the captured node
  (while it's still in the tree) and falls back to `querySelector` for
  lazily-built parts, static (cloned) content, or a part a `render()` replaced —
  so it never throws where 1.7.5 wouldn't. This supersedes **1.7.6, which is
  deprecated on npm** (its custom-element-boundary attempt broke `parts` for any
  component that lays its parts out inside a sub-component like `<tosi-tabs>`).

### Deprecated

- **`data-ref` as a `parts` fallback.** A fossil from when this was a React-style
  "refs" proxy, predating parts-as-binding. It still resolves (`parts.foo` →
  `[part="foo"]` → `[data-ref="foo"]` → CSS selector) but now warns once, and is
  removed from the documentation. It will be removed entirely in 1.8.0 — use
  `part="…"`.

Everything else from 1.7.6 is retained: the computed-property registration fix,
the `xinValue`/`xinPath`-on-`XinProps` fix (tosijs#19), the `Tosi*` blueprint
types, and the documentation overhaul.

## [1.7.6] - 2026-07-27

### Fixed

- **Light-DOM `parts` no longer reaches into nested components.** For a light-DOM
  component, `this.parts.foo` resolved via an unscoped `querySelector('[part="foo"]')`,
  so a component containing a nested instance (of itself or any component sharing
  `part` names) could get the **nested** component's element instead of its own
  (first pre-order match wins). Part resolution now stops at nested custom-element
  boundaries — a component's parts are the `[part]`/`data-ref` elements between its
  host and any nested custom element. Shadow-DOM components were already correctly
  scoped by the shadow boundary. (tosijs#20)
- **Registering an object with a computed (getter) property no longer crashes.**
  `tosi({ … })`'s set-trap shallow-unwrap loop rewrote every key, throwing
  `TypeError: Attempted to assign to readonly property` on a getter-only property.
  It now only rewrites writable data properties (and never invokes a getter just to
  register state), so computed properties are legal state: they resolve on read and
  see current dependency values.
- **`xinValue`/`xinPath` restored to `XinProps`.** In 1.7 they were dropped from
  `XinProps` but kept on `BoxedScalarAPI`, so `proxy.someObject.xinValue` failed
  `tsc` while `proxy.someScalar.xinValue` didn't — a silent, typecheck-only break
  invisible to `bun build`. Restored in parity (they still work at runtime). Prefer
  `.value` / `.tosi.value` in new code. (tosijs#19)

### Added

- **`TosiBlueprint`, `TosiFactory`, `TosiPackagedComponent`, `TosiComponentSpec`** —
  the canonical blueprint type names, matching the `<tosi-blueprint>` / `<tosi-loader>`
  tags. The `Xin*` spellings remain exported as `@deprecated` type aliases, so
  existing `import { XinBlueprint } from 'tosijs'` keeps compiling. Type-only; no
  runtime change.

### Changed

- Accessor documentation now leads with `.value` / `.tosi.value` (and `.path` /
  `.tosi.path`); the `tosiPath()` / `tosiValue()` functions are presented as the
  programmatic "works on any value / proxy-test" alternative.
- **(dev only)** `editableSources: true` in the site config enables the doc-site's
  in-browser "edit page source" / live-example "save to source" against local files.
- Build host bumped to tosijs-ui 1.7.2 (doc-site builder; not a runtime dependency).

### Documentation

- README sharpened: "Better apps with less code" case, an ecosystem table with
  tosijs at its heart (tosijs-ui, tjs-lang, react-tosijs, ngx-tosijs, tosijs-schema,
  tosijs-product, tosijs-3d), all `xin`-proxy references replaced with `tosi`/`boxed`,
  and the b8rjs → xinjs → tosijs history moved to a dedicated **tosijs history** page.
- New **Angular and tosijs** page (`tosiSignal`, zoneless-first, off-ramp); expanded
  **React and tosijs** page (`useTosi`, `reactWebComponents`).
- Building-Apps note: boxed proxies are minted fresh per access — never key on their
  identity.

## [1.7.5] - 2026-07-23

### Changed

- **The `on<Event>` member-collision warning now suggests a name by intent.**
  When a component defines an `on<Event>`-named member (shadowed by the elements
  factory's event-handler sugar), the warning previously offered only
  `handle<Event>`. It now distinguishes the two real cases: use **`handle<Event>`**
  for a handler function the component invokes (e.g. `handleClick`), or
  **`add<Event>Listener`** for a method that registers listeners for a synthetic
  event the component dispatches (e.g. `addClickListener`). The Component docs
  carry the same guidance. No behavior change — warning text and docs only.

## [1.7.4] - 2026-07-23

### Changed

- **Faster state→DOM dispatch.** The bound-element scans — the global "any state
  changed" observer, the `MutationObserver` that re-discovers inserted elements,
  and the list-binding relative-path refresh — now enumerate with
  `getElementsByClassName` (which gathers from the browser's class-name bucket
  index) instead of `querySelectorAll` (a whole-tree walk). Measured **1.6–2.6×
  faster** in Blink on the global scan, with the gap widening as the DOM grows —
  this is the library's hottest path, so it matters most in exactly the large,
  frequently-updating apps where it was slowest. The result set is identical; the
  scan is still snapshotted to a static array so `toDOM` mutations during dispatch
  can't perturb a live collection.

- **Renamed the data-binding marker class `-xin-data` → `-tosi-data`.** The last
  `xin`-era name in the runtime DOM. **Potentially breaking (unlikely):** if you
  were selecting or styling `.-xin-data` (an undocumented internal), use
  `.-tosi-data` — or better, bind your own class. This marker is required and
  retained (unlike the retired `-xin-event`): data dispatch starts from a _path_
  and must _enumerate_ bound elements, which a WeakMap can't do — the class is the
  DOM's queryable index. `getElementsByClassName` is class-only (there is no
  attribute equivalent), which is why the marker stays a class rather than moving
  to a `data-*` attribute.

### Added

- **`BOUND_CLASS` and `BOUND_SELECTOR` are now exported** from the package root.
  They were internal, so any integration referencing the marker had to hardcode
  the literal — which is the _only_ reason the rename above is breaking. Import
  the constant (`import { BOUND_CLASS } from 'tosijs'`) and your code follows any
  future rename automatically. Use them to _find_ bound elements
  (`document.getElementsByClassName(BOUND_CLASS)`); bind your own class for styling.

## [1.7.3] - 2026-07-23

### Changed

- **`on()` no longer stamps a `-xin-event` marker class onto your elements.**
  Event delegation used to climb the ancestor chain by matching that class with
  `closest()`; it now consults the internal `elementToHandlers` WeakMap directly,
  which is already the authoritative record of which elements have handlers. The
  behavior of `on()` is unchanged — handlers fire exactly as before, including
  across open shadow roots — but `on()`-bound elements are no longer mutated, so
  nothing appears in their `className` and clones no longer carry a stray marker.

  **Potentially breaking (unlikely):** if you were selecting or styling elements
  via `.-xin-event` (an undocumented internal), that class is gone. Bind your own
  class instead. The `-xin-data` marker on _data_-bound elements is retained — a
  `MutationObserver` re-discovers those via `querySelectorAll`, which a WeakMap
  can't provide.

## [1.7.2] - 2026-07-22

### Fixed

- **Custom-property `line-height` lost its `px` suffix** (regression introduced
  in 1.7.0). A declaration like `_lineHeight: 25` emitted `--line-height: 25`
  instead of `--line-height: 25px`. Cause: 1.7.0's `_opacity: 0.5px` fix began
  stripping the `_` prefix before testing the unitless-property list, and
  `line-height` was in that list — so custom-property line-heights matched and
  their `px` was suppressed. Subtle and lethal: the `vars` system uses
  `lineHeight` as a length (`calc(vars.lineHeight + vars.spacing200)`), so the
  missing unit silently broke computed sizes downstream.

  `line-height` is now treated as **dual-mode**: a real declaration
  (`lineHeight: 1.5`) keeps the unitless multiplier idiom; a **custom property**
  (`_lineHeight: 25`) gets `px` per tosijs's bare-number→px convention. Opt out
  with a string — `_lineHeight: '1.5'` → `--line-height: 1.5`. The `_opacity`,
  `_zIndex`, etc. fix from 1.7.0 is preserved (those are always-unitless — a `px`
  value is invalid CSS, so it is suppressed for both real and custom props).

## [1.7.1] - 2026-07-21

Packaging fix and internal cleanup. No API or behavior changes.

### Fixed

- **`CHANGELOG.md` and `llms.txt` are now published to npm.** Both were built
  and committed but omitted from the package `files` allowlist, so they never
  reached installers. `llms.txt` in particular is meant to travel with the
  package for LLM-assisted consumers.

### Changed (internal, no observable effect)

- `on()`'s origin resolution now guards `composedPath()` behind the event's
  `composed` flag before falling back to `event.target` (defensive; same
  result for the events tosijs dispatches).
- Removed a dead `DATEISH` constant from `dom.ts`.
- Extracted the duplicated `__tjs` bootstrap in `configure-tjs-debug.ts` /
  `configure-tjs-safe.ts` into a shared `configure-tjs.ts` helper, and the two
  copy-pasted blueprint-batch loaders into one `settleBlueprints()`.
- Corrected a `list-binding.ts` comment (the null-anchor branch is the
  SVG/MathML namespaced case, not HTML table mode).

### Documentation

- New Building-Apps "Gotchas" note: boxed proxies are minted fresh per access,
  so never key identity/memoization on them — compare on `.tosi.path`/`.value`.
- Added date-family control round-trip test coverage (`dom.test.ts`).

## [1.7.0] - 2026-07-20

The **correctness release** — the outcome of a whole-codebase review (~45 verified
defects, every one of which passed the previous happy-path test suite). No API was
removed or renamed; a handful of fixes are observable behavior changes (below), which
is why this is a minor. Ships with a new multi-engine (Chromium + Firefox) real-browser
CI lane and a comprehensive `Migration.md` "Upgrading to 1.7.0" section.

(Shipped incrementally as `1.7.0-beta.1`/`beta.2`; this is the consolidated stable entry.)

### ⚠️ Behavior changes (observable — the reason this is a minor)

- **`on()` handlers now fire inside open shadow roots.** Composed events cross
  the shadow boundary and the dispatcher resolves the true origin via
  `composedPath()`, continuing delegation up through shadow hosts to light-DOM
  ancestors. Handlers that were silently dead will now run. (Data bindings still
  do not operate inside shadow DOM — by design; a shadow component is bound like
  an `<input>`, via its `value`.)
- **Path matching is now segment-exact.** An observer on `'foo'` no longer hears
  `'foobar'`; `touch('foo')` no longer swallows a later `touch('foobar')`; and a
  bound element no longer re-renders when an unrelated sibling-prefix path (e.g.
  `list[50]` vs `list[5]`) changes. Hierarchical matching (parent hears child,
  child hears parent) is unchanged.
- **`getValue()` returns typed values for typed controls.** `number`/`range`
  inputs return numbers; the date family (`date`, `datetime-local`, `month`,
  `week`) returns `Date` objects (was an ISO string for `type=date`); `time`
  returns ms-since-midnight. Bound numeric state now stays numeric across edits
  instead of silently becoming a string.
- **List updates no longer re-insert every item element** on every change, so
  focus/selection in list inputs and CSS animations survive unrelated updates.
- **`deepClone()` now preserves `Date`, `Map`, and `Set`** (were becoming `{}`
  or shallow) and no longer stack-overflows on circular references.
- **`Component.change` now bubbles and composes** — it was dispatched
  non-bubbling, so an ancestor `addEventListener('change', …)` never heard a
  component's value change (breaking the "bound like a native `<input>`"
  contract). It now behaves like a native input's `change`. (The delegated
  binding was unaffected — it listens in the capture phase.)
- **Reactive `class` bindings replace instead of accumulating** — binding
  `class` to state and changing `'red'` → `'blue'` no longer leaves `"red blue"`.
- **`getValue()` on the date family returns `Date`** (see above) — and named CSS
  colors (`Color.fromCss('red')`) now parse without a DOM.
- **Data-binding sugar inside shadow-DOM content now warns** (once per class /
  session) instead of failing silently.

### Fixed

- **Nested list bindings** — a `bindList` inside another list's item template now
  renders and updates: options pass through to the inner binding, compound
  id-paths no longer double-bracket (`list[[id=x]]`), and `<template>` cloning
  targets `.content` per spec (verified in a real browser).
- **`Component` attribute drain is last-write-wins** — the second of two
  pre-connect property writes is no longer dropped.
- **`initAttributes` accessors survive class-field shadowing** — a leftover
  subclass field of the same name no longer throws a cryptic `TypeError` at
  element creation under modern class-field semantics; the value is adopted, the
  accessor restored, and a once-per-class warning points at the fix.
- **Boxed `.value` assignment respects shadowing** — assigning `.value` on an
  object that has a real `value` property writes the property instead of
  replacing the whole object.
- **`share()`** no longer re-broadcasts its (possibly stale) restored snapshot
  over live tabs, and doesn't clobber a delta that arrives mid-restore.
- **`sync()`** requeues outbound deltas when `transport.send()` throws instead of
  losing them silently.
- **`hotReload()`** restores saved state wholesale (was `Object.assign`, which
  dropped root scalars and left stale array tails) and saves on deep writes.
- **Blueprint loader** — one failing blueprint no longer wedges the loader:
  failures are evicted from the cache (so a retry re-imports) and the loader uses
  `Promise.allSettled`, reporting failures while still firing `allLoaded()`.
- **Events on `cloneNode` copies** of bound elements no longer throw in the
  global dispatchers (and no longer abort ancestor delegation).
- **`parts` honors the documented `data-ref="foo"` lookup** (order is now
  `part=` → `data-ref=` → CSS selector); symbol keys are no longer treated as
  refs, so thenable-probing a `parts` proxy no longer throws.
- **`css-colors.ts` (a complete named-color table, previously dead code) is wired
  into `Color.fromCss`**, so named colors parse with no DOM (SSR/workers/tests
  got transparent black before); consequently `invertLuminance` no longer drops
  named colors.
- **`bind()` no longer mutates the caller's spec**, so one `bindList` spec can
  bind two containers; and **`bind: { value, binding: 'name' }`** (string binding
  name) resolves and renders instead of being a silent no-op.
- **Unitless custom properties no longer get `px`** (`--opacity: 0.5`, not
  `0.5px`); **`Color` alpha hex rounds** (`0.5` → `80`, not `7f`).
- **External `removeAttribute` is observable again** (the in-memory
  `initAttributes` fallback masked it); **`<slot>` fallback children survive** the
  `tosi-slot` rewrite; **`Component.isSlotted`** no longer always-true.
- **Symbol-keyed proxy assignment** stores on the target instead of throwing;
  **`debounce`/`throttle` preserve `this`**; **duplicate list `idPath` values**
  warn once instead of silently collapsing rows.

### Added

- **`Component.hydrated` / `Component.whenHydrated`** (from 1.6.9) and the
  shadow-DOM value doctrine, documented throughout.
- **Experimental `tosijs/debug` and `tosijs/safe` bundles** — the config
  eval-order bug is fixed (they now ship complete per-function `__tjs` runtime
  type metadata and wired config; runtime enforcement arrives with native-TJS
  modules in 2.0). Flagged experimental; the debug bundle announces itself.
  Built with tjs-lang 0.10.1.
- **`StyleSheet()` returns its `<style>` element** (previously nothing), so a
  proxy-backed sheet you create can be removed or updated.
- **Documented observant stylesheets & dynamic theming** — pass a tosi proxy to
  `StyleSheet()` and it regenerates in place on change, **and derived colors from
  the `vars` sugar recompute with it** (a runnable "change the brand color, the
  whole card follows" live example, verified in-browser). The old docs' Caution
  that computed colors "won't be recomputed on theme change" was wrong and is
  corrected.
- **`setModuleLoader()`** (blueprint loader) and **`setShareStore()`** test seams.
- **Multi-engine real-browser CI lane** — `bun run test:browser` runs the inline
  ```test doc fences through Chromium + Firefox via Playwright (behaviors
  happy-dom can't observe: composed-event retargeting, spec-correct `<template>`
  cloning, `getComputedStyle`-resolved derived CSS vars), gated in CI.
  ```

### Changed

- **Packaging:** `types` is now the **first** condition in every `exports` entry
  (TS matches conditions in order, so it could be skipped before), and
  `*.tsbuildinfo` / `dist/bun-plugin` are excluded from the tarball.
- Build host is **tosijs-ui 1.7.0-rc.1**; **tjs-lang 0.10.1**.
- First **GitHub Actions CI** (unit suite + the Playwright browser lane).
- `dist/` bundles regenerated under the current Bun toolchain.

## [1.6.10] - 2026-07-17

### Fixed

- **Stale id-path cache could read — and overwrite — the wrong array item.** The
  id→index map for `list[id=…]` paths merged fresh entries over stale ones, so an item
  removed outside `setByPath` (a proxied `splice`/`pop`, or direct mutation plus
  `touch`) left its old key behind: `getByPath('arr[id=2]')` could return a different
  item, and `setByPath('arr[id=2].v', …)` could silently overwrite it. Maps are now
  rebuilt fresh, so removed ids resolve to `undefined`. Relatedly, deleting a
  nonexistent id no longer removes the _first_ item (`splice(undefined, 1)` coerces to
  `splice(0, 1)`).
- **`await updates()` could hang forever when an observer wrote state.** A write
  inside an observer callback re-arms the update queue mid-drain, which replaced the
  module-level promise resolver: earlier awaiters were orphaned (hung), and the next
  round's promise resolved before its round had run. Each round now resolves exactly
  the promise that belongs to it. The one-`await`-per-settling-round semantics are
  unchanged (and now pinned by a regression test). This also fixes a silent-death mode
  in `share()`/`sync()`, whose inbound echo-suppression cleanup waits on `updates()` —
  an orphaned promise left paths suppressed forever, permanently stopping outbound
  sync for that subtree.
- **A throwing observer _test_ function no longer aborts the whole dispatch batch.**
  It was rethrown after the touched-path queue had already been cleared, silently
  dropping every remaining notification and hanging `updates()`. Now logged and
  skipped, matching how callback exceptions are handled.
- **`throttle()` fired the wrapped function twice per isolated call** — an
  uncancelled trailing timer duplicated every leading-edge call. A lone call now fires
  exactly once; the documented "the last call always goes through" trailing behavior
  for suppressed calls is preserved.

### Changed

- `dist/` bundles regenerated with the current Bun toolchain (smaller minified
  output; deferred from the dev-only tosijs-ui bump so published artifacts wouldn't
  change under a devDependency patch).

## [1.6.9] - 2026-07-15

### Fixed

- **`Component.parts` no longer poisons itself when read before hydration.**
  Content is instantiated on `connectedCallback` (via `hydrate()`), not at
  construction — so on an uninserted element (e.g. one fresh from
  `elementCreator()`) there is no shadow root yet and the `parts` proxy would
  bind to the light-DOM root. Because the proxy was cached, that binding
  persisted for the life of the element: after insertion `parts.host` still
  threw `elementRef "host" does not exist!`, silently, forever. This bricked
  components whose public getters read `parts` before insertion (e.g. reading
  `el.showingDiff` on a detached `<tosi-code>` left CodeMirror unmounted with no
  error). `hydrate()` now discards the cached proxy so the next access rebuilds
  against the correct root. ([#13](https://github.com/tonioloewald/tosijs/issues/13))

### Added

- **`Component.hydrated: boolean` and `Component.whenHydrated: Promise<void>`.**
  A supported way to ask whether an element is hydrated instead of probing
  `parts` (which was itself the thing that poisoned the proxy). Gate
  parts-dependent public getters on `this.hydrated`, or `await this.whenHydrated`
  before doing parts-dependent work on an element that may not be inserted yet.
  Already-hydrated elements resolve immediately.

## [1.6.8] - 2026-07-11

### Added

- **`Component` warns when a subclass defines an `on<Event>`-named member**
  (e.g. `onClick`, `onMousedown`). The elements factory treats `on<Event>` prop
  names as event-handler sugar — `creator({ onClick })` attaches a `click`
  listener rather than assigning the property — so such a member is shadowed and
  can't be set or read via the element creator. The warning (once per class,
  deferred to a microtask so it catches arrow-function class fields) names the
  members and points to the `handle<Event>` convention (e.g. `handleClick`).

### Changed

- **`Component` resize hook renamed `onResize` → `handleResize`.** Component
  callbacks now use the `handle<Event>` convention, because the `on<Event>` prefix
  is reserved for event-handler sugar in the elements factory (and is being
  retired for component callbacks). `onResize` still works but is **deprecated**
  and warns once per class, pointing to `handleResize`.

## [1.6.7] - 2026-07-05

### Fixed

- **`ElementProps.class` type** widened to match the runtime (which has accepted
  arrays and boolean maps since 1.6.5). It was still typed `class?: string`, so
  TypeScript rejected `div({ class: ['a', 'b'] })` and
  `div({ class: { active: isActive } })` — forcing a cast. The new `XinClassSpec`
  type is `string | false | null | Array<string | false | null | undefined> |
Record<string, boolean>` (top-level and array falsy values add no class, matching
  the runtime). Type-only change.

### Changed

- **`static initAttributes` now throws for a boolean attribute defaulting to
  `true`.** HTML boolean attributes are false-by-default (presence = true, absence
  = false), and a reflected boolean attribute cannot default to `true` — the
  element would have to "gain" the attribute during construction (which the
  custom-elements spec forbids), so a `true` default silently read back as `false`.
  Rather than surprise you, this is now a hard error explaining the fix (`{ foo:
false }`, or a string/number attribute or a plain property). A `false` default is
  unchanged.

## [1.6.6] - 2026-07-03

### Fixed

- **Attribute-timing regression** in the constructor `setAttribute` deferral
  (introduced in the 1.6.x line): a value assigned to an `initAttributes`-backed
  property between `createElement` and a _synchronous_ `append` was queued but
  not yet reflected to the DOM when a subclass's `connectedCallback` ran. A
  subclass that read the attribute early (e.g. `getAttribute('url')`, or asset
  loading / `sceneReady` logic before calling `super.connectedCallback()`) saw
  the empty default and never retried. The deferred-attribute drain now runs
  before the subclass's `connectedCallback` body — regardless of whether or when
  it calls `super` — by wrapping `connectedCallback` at registration.
- Element factory `class` property: falsy values (`''`, `null`, `undefined`,
  `false`) now add no class instead of the literal strings `"null"`/
  `"undefined"`/`"false"` (regression from the 1.6.5 `class` rework). Conditional
  expressions like `cond ? 'active' : undefined` and `cond && 'active'` now work
  directly, and falsy array entries are skipped.

## [1.6.5] - 2026-07-02

### Added

- Element factory `class` property now accepts an **array** of class names
  (`{ class: ['card', 'selected'] }`) and a **boolean map**
  (`{ class: { foo: true, bar: false } }`, which adds `foo` and removes `bar`)
  in addition to the existing space-separated string form.

### Fixed

- Passing an empty or all-whitespace `class` (e.g. `{ class: '' }`) no longer
  throws from `classList.add('')`; the empty class is ignored with a console
  warning, and extra whitespace between class names is tolerated.

## [1.6.4] - 2026-06-27

### Fixed

- Narrowed the constructor `setAttribute` mask to `initAttributes`-named
  attributes so it no longer interferes with composition.

## [1.6.3]

### Changed

- Constructor-spec `setAttribute` deferral.
- Doc-site migration: `dev.ts`/`docs.js`/`demo/index.ts` replaced by
  `bin/site.ts` + `tosijs-site.config.ts` using `tosijs-ui/site` (prerendered
  HTML, sitemap, `llms.txt`, ePub).

## [1.6.2]

### Added

- `scrollListItemIntoView` behavior option; coercion tests and docs.

## [1.6.1]

### Added

- Footer rows and template anchoring for list bindings.

### Changed

- Hex color parsing refactor.

## [1.6.0]

### Added

- `itemsPerRow` for virtual grid layouts.
- Pinned row support.

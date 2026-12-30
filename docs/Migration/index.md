# Upgrading and Migration

<!--{ "pin": "bottom", "description": "Upgrading tosijs: the 1.12.0 fixes (form components follow their fieldset and form reset, null removes an attribute, delete notifies, list markup and ARIA, list and boxed-array types), the 1.11.1 fixes (a missing path gives a box at every depth; array contract types; element-creator props), the 1.11.0 agent-surface change (read() returns exposed state as it is; the map shows the screen), the 1.10.14 fixes (array indexes are plain digits, derived colours, contrasting(), a component's own value setter), the 1.10.13 fixes that change what a read or a contract validator returns, the 1.10.2 agent-surface disclosure fix (rotate link tokens), the 1.10.0 typed-attributes change (Component lost its index signature: declare attributes with withAttributes()), the 1.9.0 agent-surface default change, the 1.8.0 removals and behaviour changes, the 1.7.0 correctness release, and the original xinjs to tosijs rename." }-->

In a nutshell:

1. Update to `xinjs` (and `xinjs-ui`) 1.0.6
2. Fix any issues
3. Replace all references to "xinjs" with "tosijs"

`xinjs` and `tosijs` 1.0.6 should be identical (likewise `xinjs-ui` and `tosijs-ui`), so the only thing you need to change
should be the module names.

> Please [let me know](https://discord.gg/ramJ9rgky5) if there are any issues.

# Upgrading to 1.12.0

- **`null`, `undefined` and `false` remove an attribute.** Where a prop
  becomes an attribute (`div({ dataState: x })`, or bound), a `null` or
  `undefined` used to write the text `"null"` or `"undefined"`. If CSS or
  code matched that text (`[data-state="null"]`), match the missing
  attribute instead (`:not([data-state])`), or pass the string you mean.
- **A list `idPath` with `[`, `]` or `=` throws.** Such a list rendered every
  row blank. Use a key or a dotted path (`'meta.id'`).
- **A contract `type` list must name a type.** `type: []`, or a list of
  non-strings, used to accept every value and now refuses every value. Name
  the types (`['string', 'null']`), or leave `type` out.
- **A form-associated component validates on every value change**, before
  `render()`, whether or not `render()` calls `super.render()`, and whether
  `value` is the built-in property or your own setter committing with
  `queueRender(true)`. A component that was never validated before may now
  report itself invalid; that is its constraints being checked.
- **A disabled `<fieldset>` no longer sets `disabled` on a component in it.**
  Setting it meant the component stayed disabled when the fieldset was
  enabled again. In a form-associated component:
  - read `this.isDisabled` where you read `this.disabled` in `render()` or a
    handler. `this.disabled` is now only what its author set, so a component
    that reads nothing else looks enabled in a disabled fieldset;
  - style `:host(:disabled)` instead of `:host([disabled])`;
  - delete a `formDisabledCallback` that does `this.disabled = disabled`. It
    is the same bug, and the default now queues the render you need;
  - rename a member of your own called `isDisabled`.
- **Resetting a form gives a component its `value` attribute back**, where it
  used to be emptied. For another value, give the component a `defaultValue`.
- **A path to an inherited `constructor` or `prototype` reads as
  `undefined`**: `xin['user.constructor']`, a binding to it, or `.value` on its
  box. For a value's class, ask the value: `app.user.value.constructor`.
- **A list that isn't virtual has no `.virtual-list-padding` elements.** Delete
  any CSS that hid them, and check code that counts a list's `children` or
  skips its first and last. A virtual list still has both.
- **Items in a virtual list have different ARIA attributes.** If a test or a
  stylesheet looks for `aria-rowindex` or `aria-rowcount` on an ordinary list,
  look for `aria-posinset` and `aria-setsize`. If you set `role="row"` on rows
  after tosijs did, you can stop: a container with `role="grid"`, `"table"` or
  `"treegrid"` gets that now.
- **An accessibility audit can report contrast errors it used to skip.**
  `auditAccessibility()` never measured text on a background with no blue in it:
  black, red, yellow, green. If a test asserts `report.failed` is 0, it may now
  fail on a dark theme, and the finding is real. Text on a translucent tint is no
  longer reported, because what shows through isn't known.
- **`delete` through a proxy notifies, and `delete list[i]` removes the
  row.** A delete used to change the data and tell no one, so bound
  elements kept showing what was gone; now they update. If you deleted an
  array entry to leave a hole and keep the length, write `undefined`
  instead (`app.items[3] = undefined`). `delete app.items[3]` now removes
  the row, as `splice` does.
- **TypeScript: a list template's `item` is a box.** It was typed `any`, or as
  the raw row, and has always been a box at runtime. This may stop compiling:
  - `url(item.artwork)`, which was a bug: `url` ran once, on a box. Write
    `item.artwork.tosi.as(url)`.
  - a misspelt field, which bound nothing.
  - a parameter annotated as the row, `(elements, item: Row) =>` or
    `listUpdate((item: { id: string }) => item.id, row)`. It ran correctly and
    was typed wrongly. Remove the annotation.

  `item as unknown as Row`, and casts of `listBinding` itself, still compile,
  and you no longer need them.
- **TypeScript: a boxed array is typed as what it does.** Its methods work on
  raw items and its `length` is a box, as they always have at runtime. This may
  stop compiling:
  - `.value` on an item in a callback, or on what `filter`, `slice` or `pop`
    returned. It was a bug: the item is raw, so `app.rows.filter((r) =>
    r.done.value)` matched nothing. Drop the `.value`.
  - `app.rows.length` used as a number. `=== 0` was never true and
    `if (app.rows.length)` always was (the second still compiles). `> 0`
    worked. Write `app.rows.length.value` for all three.
  - a boxed array where a plain array is wanted, such as a field declared
    `any[]`, or a cast, `app.rows as any[]`. Use `app.rows.value`, or declare
    the field `BoxedProxy<Row[]>`.

  `app.rows.push(row as any)` still compiles, and you no longer need the cast.
- **`agent.write()` to a parent path can be refused.** It is checked against
  the inline contracts of the fields below it, as a write to the field itself
  is. Send values those contracts accept.
- **A `sync()` or `share()` message with no `value` deletes the key.** It set
  the key to `undefined`. A server that keeps the state as a tree should delete
  it as well ([Network Sync](https://tosijs.net/sync/#transport-interface)).
- **A write through a missing record logs a warning** (once per path). It
  still works. If a form builds a record field by field, start the record
  as `{}` to keep it quiet, or set `settings.quiet`.

# Upgrading to 1.11.1

- **A missing path gives a box at every depth.** `record.seller.for`, where
  `record` has no `seller`, used to be plain `undefined`, so
  `record.seller.for.tosi` threw. It is now a box that reads `undefined` and
  binds when the path appears, the same as `record.seller` one level up.
  A box is truthy, so `if (record.seller.for)` and `record.seller.for ??
  'none'` no longer see "missing". Test `.value`:
  `record.seller.for.value ?? 'none'`. The same goes for a path named in one
  string, `boxed['record.seller.for']`. The unboxed `xin` proxy is unchanged.
  Writing through such a box (`bindValue`, or `.value =`) creates the missing
  record when `seller` is missing, and throws when `seller` is `null`, so
  give an optional record `undefined` rather than `null` if a field of it
  is bound for input.
- **A contract's `type` may be an array, and `number` excludes `NaN` and
  `±Infinity`.** This applies to a component's `static contract.value` and an
  inline `contract` under the agent surface. `type: ['string', 'null']` used
  to accept every value; a value of neither type is now refused, and so is
  `NaN` or `Infinity` for `number`. A direct write throws a `TypeError`, an
  agent write is refused, and a write through a binding logs an error and
  dispatches `contractviolation`. To accept the value again, widen `type`
  (`['number', 'null']`), or check for `NaN` and `Infinity` before you
  assign.
- **Element creators set a few props differently.** A getter-only property,
  such as `input({ list: 'ids' })`, becomes an attribute instead of throwing.
  A writable property on an SVG element is assigned as a property, so
  `svgElements.text({ textContent: 'hi' })` renders its text instead of
  setting an attribute named `textContent`. A `.tosi.as()` passed as a child
  renders as live text instead of becoming attributes. `style: null` removes
  the style attribute.
- **`describe({ scope })` includes the scope element itself**, in every
  pass, so a scoped map can have one more record than before.
- **Constraint validation:** an empty optional field passes `minlength`, as a
  native input does, and the first failing check's message is the one shown.
- **A time input's fractional seconds read as milliseconds.** Where the
  browser gives no `valueAsNumber`, `00:00:01.5` read as 1,005 ms and now
  reads as 1,500.

# Upgrading to 1.11.0

The agent surface is a user interface, not a security layer, and 1.11.0
removes the parts that behaved as if it were one. Nothing changes unless you
call `enableAgentInterface()`, `webmcpAdapter()` or `setContractValidator()`.

- **`read()`, `changes()` and `when()` return exposed state as it is.** A path
  bound to a password field used to read back as `⟨secret⟩`; it now returns
  the value. If credentials live under a root you expose, move them out of it,
  or out of the manifest: the manifest is what decides what an agent may read.
- **`describe()` decides what to withhold from the element.** A password
  field, a hidden input, a component that draws a password field (in its
  shadow root or its light DOM), a `<select>` whose options include a marked
  one, and anything marked `data-tosi-secret` keep their value off the map,
  as before. An element that merely renders such a value (a mirror, a label)
  now shows what it renders, and an `autocomplete="cc-…"` or
  `one-time-code` field is no longer treated as secret. A password field
  wrapped in a `<label>` now has its label, and a button holding a hidden
  input keeps its text. A record whose value alone was withheld says
  `valueWithheld: true`, and `aria-hidden` now hides at any depth and across
  shadow roots.
- **Under a manifest, the map shows the screen.** Links, contenteditable
  regions, components that declare a contract, and text that renders
  undeclared state appear as they do under `expose: 'all'`. An undeclared
  path still never appears, and every verb still refuses it.
- **`settled()` waits for all state to go quiet**, not only declared state,
  and `notCovered` no longer lists `out-of-scope-state`. Undeclared state that
  keeps changing now holds `settled()` until its timeout (5 s by default);
  wait on the end state you expect with `when()` instead.
- **`auditAccessibility()` can report differently under a manifest**, because
  links, contenteditable regions, components and text now reach the map. A CI
  gate pinned to `report.failed` may move.
- **WebMCP: `tosi_write` registers wherever the surface allows writes**
  (`expose: { roots, write: true }` or `expose: 'all'`). `allowWrites` is
  accepted and does nothing; `allowReads` is gone (a closed surface had
  nothing to read). If you passed `allowReads` from TypeScript, delete it.
- **`setContractValidator(v, { final: true })` no longer locks.** A later
  replacement warns, as any replacement does, instead of throwing.

# Upgrading to 1.10.14

A security fix, two colour fixes and a `Component` fix. Each item below
changes what you get back. The
[changelog](https://github.com/tonioloewald/tosijs/blob/main/CHANGELOG.md) has
the detail.

- **An array index is plain digits.** `rows[0]` and `rows.0` work as before.
  `rows[01]`, `rows[ 1]`, `rows[0x1]` and `rows[-1]` name no row any more: a
  read gives `undefined`, and a write or a delete throws and changes nothing.
  They used to pick a row (`rows[0x1]` was row 0, deleting `rows[-1]` deleted
  the last one). Write the index as plain digits.
- **Colours you derive through HSL come out more saturated**, as they should
  have: `brighten`, `darken`, `saturate`, `desaturate`, `rotate`,
  `inverseLuminance`, `opacity`, the HSL blends and the `.hsl` / `.hsla`
  strings, for colours with a channel above a half and a lightness below it.
  A theme built by darkening or brightening brand colours will shift, so look
  at it. Greys, and colours with a lightness of a half or more, are unchanged.
- **`contrasting()` turns from white to black on saturated mid-tones** such as
  teal, red and green. It picks whichever of black and white has the higher
  WCAG contrast ratio now, so it never falls below 4.58:1 on an opaque
  colour. `brightness` is unchanged.
- **A component with its own `value` getter and setter** is no longer written
  behind its back: `Component` stopped writing `_value`. If the element has a
  `value` attribute, your setter runs once on first connect, after the content
  is built. Moving the element no longer resets its value. A getter with no
  setter is not seeded, so add a setter. A component with an ordinary
  `value = …` field is unaffected.
- **`tosijs/debug` and `tosijs/safe` are the ordinary library now**, and warn
  once. Import `tosijs`; the two subpaths are removed in 2.0.

# Upgrading to 1.10.13

Bug fixes, and six of them change what you get back or must write. The
[changelog](https://github.com/tonioloewald/tosijs/blob/main/CHANGELOG.md) has
the detail.

- **A contract validator must return `true` to accept a value.** Anything else
  is a violation now, `false` included. If you call `setContractValidator()`,
  check what your validator returns. A boolean one used to enforce nothing and
  now enforces. One that returned some other truthy value to mean "valid" now
  refuses every value. In TypeScript the type is `=> boolean | Error`, so code
  that reads `.message` from a result needs an `instanceof Error` check.
- **Register tosijs-schema's `validate` with `{ strict: true }`**:
  `setContractValidator((value, schema) => validate(value, schema, { strict: true }))`.
  With tosijs-schema 1.15 or later, `setContractValidator(contractValidator)`
  does this and says why a value was refused.
  Passed in bare, it checks only a sample of a large array or object. Earlier
  docs showed it without `strict`.
- **An object with no prototype is a proxy when you read it from state**, like
  any other object. `Object.groupBy()` results and a regex match's `groups` are
  the usual ones. If you compared what you read with the raw object using
  `===`, unwrap it first with `tosiValue()`.
- **`null` inside an array reads as `null`** through a proxy. It used to throw.
- **When two rows share an id, `list[id=x]` and `list[id=x].name` are the same
  row.** Which of the two is not specified; they used to be able to differ.
- **Most paths with `__proto__` in them now throw** (`a.__proto__.b`,
  `a[=__proto__]`), where since 1.10.11 only a final `__proto__` key did. A
  few spellings read `undefined` instead; none returns a prototype. Recognise
  the refusal by `error.name === 'UnsafePathError'`.

# Upgrading to 1.10.2

**Nothing you wrote needs to change.** No API is removed or renamed. Two
behaviours move, both narrowing what the *agent surface* discloses, and one is
worth acting on outside your code.

## If you use the agent surface: rotate tokens in links

`describe()` published an element's `href`, `placeholder`, `title`-derived name
and a checkbox's `checked` state **past `data-tosi-secret`** — in cleartext,
beside a record already stamped `secret: true`. This affects **1.8.0 through
1.10.1**, every release that has had the agent surface, and those versions
*do* honour `data-tosi-secret`, so marking a region was reasonable and did not
protect the destination.

`tosi_describe` is registered with model-context hosts unconditionally in every
posture, so if you enabled the surface on a page with token-bearing links
(password reset, magic links), treat those tokens as disclosed to anything that
called `describe()` and rotate them. `read()` was never affected.

## If you audit: five verdicts changed

`auditAccessibility()` reports differently for the same input — stricter on
icon-only and square links (an `aria-label` never sized a box), looser where
evidence was forged or absent. The full list is in the CHANGELOG. If you
snapshot audit output, re-baseline it.

## If you rely on `describe()` output shape

Records for secret-marked elements no longer carry `href`, `placeholder`,
`title`-as-`label`, `aria-description` or `checked`. `aria-label` survives —
names survive secrecy, content and live state do not. A consumer that read
`record.href` unconditionally should now expect it to be absent on those
records.

## Nice surprise: the package is 44% smaller, and ships its source

4.51 MB → 2.51 MB unpacked. Source maps stopped inlining `sourcesContent` and
`src/` ships once instead, so devtools now opens the real `src/*.ts` from
`node_modules` — comments and design rationale included — rather than a copy
embedded in a map file. Nothing to do; maps keep working.

## Known limitation

Secrecy is discovered by finding a secret control and locating the binding that
feeds it. Three shapes are not yet discovered — a custom element carrying
`data-tosi-secret` inside a bound `<form>`, a shadow component holding a
password inside a bound `<form>`, and a light-DOM container two or more levels
up with no `<form>` between. In each of them the value reads back in cleartext.
**Mark the element that carries the binding, or any ancestor of it.** That is
the reliable form, because it leaves nothing to discover. Tracked as
[tosijs#41](https://github.com/tonioloewald/tosijs/issues/41).

> **Corrected in 1.10.13.** Until then this section said that marking the
> control itself, or its immediate wrapper, works in all three shapes. It does
> not: with only the control marked, `read()` returns the value in cleartext in
> every one of them (re-checked against 1.10.13). If you marked a control on
> the strength of that advice, re-check it. The detail is under
> [Secrets](/agent/#secrets) on the agent surface page.

# Upgrading to 1.10.0

**Type-only. Nothing changes at runtime**, and if you do not write components
in TypeScript there is nothing to do.

`Component` declared `[key: string]: any`. An index signature on a class
propagates to every subclass, so TypeScript accepted **any property or method
name at all** on every component anyone has ever written:

```typescript
class Thing extends Component {
  greet() {
    this.definitelyNotAMethod() // compiled clean
    const n: number = this.alsoNotAThing // compiled clean, typed as number
  }
}
```

Removing it means `tsc` now reports real errors in your components. Expect
them; they were always there.

## The migration: move `initAttributes` into the class header

Attribute keys become _instance_ properties at hydration, and TypeScript cannot
derive an instance type from a static declared in the same class — which is why
the index signature existed. Passing the map as a **value** lets inference do
the work:

```typescript
// before — `this.month` was `any`
export class TosiMonth extends Component<MonthParts> {
  static initAttributes = { month: NaN, year: NaN, selectable: false }
  render() {
    this.month + 1
  }
}

// after — `this.month` is a number
import { withAttributes } from 'tosijs'

export class TosiMonth extends withAttributes({
  month: NaN,
  year: NaN,
  selectable: false,
})<MonthParts> {
  render() {
    this.month + 1
  }
}
```

It is a **move**, not an addition — the attribute map is the same object, just
declared where inference can reach it. In tosijs-ui this took one component
from 44 errors to 0, and 413 of that project's 415 errors are this one pattern.

**If you cannot restructure the class**, declare the same thing in one line:

```typescript
import type { ComponentAttrs } from 'tosijs'
export interface Widget extends ComponentAttrs<typeof Widget.initAttributes> {}
```

## `Component` no longer declares `value`

Along with the index signature went the type for `value` (and `defaultValue`).
If your component has a value, **declare it** — which is almost certainly what
you already do:

```typescript
class Stepper extends Component {
  value = 0                    // a field
}
class Picker extends Component {
  declare value: Thing[]       // or just the type
}
class Editor extends Component {
  get value(): string { … }    // or an accessor
  set value(v: string) { … }
}
```

All three shapes are legal, which is exactly why `Component` cannot declare it
for you: a base _property_ makes `get value()` a TS2611, and a base _accessor_
makes `value = ''` a TS2610. Whichever we picked would break the other half.

The runtime has always required this — `initValue()` does nothing unless the
instance has its own `value` descriptor or the contract declares one. The one
case that now needs a line it did not before is a component that declares
`static contract = { value: … }` and no `value` member: it gets a working
accessor at runtime, so add `declare value: T` to match.

## You depend on a library that hasn't migrated yet

Removing `Component`'s index signature is a **compile-time** change, and it
reaches past your own components: a library built against 1.9.x declares its
attributes as `static initAttributes` only, with no instance property. Under
1.9.x `el.month` typed as `any` through the index signature. Under 1.10.0 it
does not exist, so **imperative instance access stops compiling**:

```
TS2551: Property 'month' does not exist on type 'TosiMonth'.
```

Three things worth knowing before you treat this as a blocker:

- **Nothing breaks at runtime.** The attribute still installs, reflects and
  renders. This is a typecheck failure, not a behaviour change.
- **The idiomatic path is unaffected.** Creating elements through the factory
  — `tosiMonth({ month, year })` — compiles clean, because props are typed
  from the creator, not from the instance. Only reaching into a live element
  afterwards is affected.
- **Importing the library is safe.** Its own shipped `.d.ts` still compile.

If you hit it, you have three options, cheapest first:

1. **Wait for the library to migrate.** It is one line per component on their
   side (see above), and nothing about your code is wrong.
2. **Declare the attributes yourself**, in your own project, without touching
   theirs:

   ```typescript
   import type { ComponentAttrs } from 'tosijs'
   import type { TosiMonth } from 'their-library'

   declare module 'their-library' {
     interface TosiMonth
       extends ComponentAttrs<{ month: number; year: number }> {}
   }
   ```

3. **Cast at the call site** — `(el as any).month` — which is what the index
   signature was doing for you invisibly, now written where a reader can see
   it.

Option 2 is the one to prefer: it is checked, it is local to you, and it
disappears when the library migrates.

## What does NOT change

- **`static initAttributes` still works and is not deprecated.**
  `withAttributes()` sets it, and it is still the only way to add attributes to
  an **existing** component class. Build a base with `withAttributes`, extend
  it and add more with `static initAttributes` — they compose, with the
  subclass winning per key:

  ```typescript
  class Base extends withAttributes({ label: 'base' }) {
    /* … */
  }

  class Sub extends Base {
    static initAttributes = { extra: 7 } // declare ONLY what you add
  }
  export interface Sub extends ComponentAttrs<typeof Sub.initAttributes> {}
  ```

  Two things that are easy to get wrong, and were wrong here before 1.10.0:

  - **Declare only the new keys.** Do not spread the base's map in. tosijs
    merges the whole prototype chain for you, so a spread is redundant — and
    it silently papers over the merge, which is how a version of this shipped
    where declaring `extra` dropped `label` from the instance _and_ from
    `observedAttributes`, with no error.
  - **The `interface` line is required on a subclass that adds attributes.**
    `withAttributes` types the instance of the class it creates; it cannot
    reach back into a class it did not create, so `this.extra` has no type
    without it. `this.label`, being inherited, is typed already.

- **Computed attributes** (`Component.computed()`) work unchanged. They are
  deliberately excluded from the type `withAttributes` declares, because your
  class implements them itself — usually as `get`/`set`. A computed setter may
  call `this.queueRender()`.
- **Runtime behaviour is identical.** Attributes install the same way, coerce
  the same way, and trigger renders the same way, whichever form you use.

## Also worth knowing

`TosiComponentSpec.type` and `TosiPackagedComponent.type` are now typed as a
class (`ComponentClass<T>`) rather than `Component<T>`. They always held a
constructor — the instance-type declaration was simply wrong, and invisible
because the index signature made any object assignable to `Component`. If you
author blueprints you should see no change; if you were relying on that field
accepting arbitrary objects, you will now get an error.

# Upgrading to 1.9.0

**One break, and only if you call `enableAgentInterface()`.** Nothing else
changes; apps that never touch the agent surface upgrade with no action.

**`enableAgentInterface()` with no manifest now exposes NOTHING.** It used to
mean "read-only over the entire registry" — every state root, every value, and
every bound element on the page, reachable through `globalThis.tosiAgent` and
published to any WebMCP host, from one unargumented call. `describe()` now
reports an empty app (`roots: {}`, `wiring: []`, `actions: []`) and
`read`/`write`/`call`/`observe`/`when` refuse every path.

| if you had                 | you now want                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| `enableAgentInterface()`   | `enableAgentInterface({ expose: { roots: [...], actions: [...] } })` — name what an agent may see |
| …and you're just exploring | `enableAgentInterface({ expose: 'all' })` — everything, deliberately, with a warning              |

The surface tells you which it is: a bare call logs _"nothing is exposed"_ and
names both escape hatches, and `describe().exposure` reports `'closed'`.

**Why:** four separate secret leaks were found in 1.8.x, and every one of them
was reachable **only** in that default posture — a heading printing a password,
a token in a link, a half-typed draft. Each was patched where it was found,
which was four symptoms of one permissive default. Undeclared state is now
_absent_ rather than redacted: it never enters the map, and the elements bound
to it never appear in `wiring`. (1.11.0 changed the second half: the map shows
the screen, and only undeclared paths are absent. See "Upgrading to 1.11.0".)

**Also renamed:** `describe().exposure` values — `'read-only'` → `'closed'`,
`'introspection'` → `'all'`. If you branched on those strings, update them;
`'read-only'` in particular now describes a posture that no longer exists.

# Upgrading to 1.8.0

**Removed.** Only one deprecation named 1.8.0 in its 1.7 warning, and it is
the only thing actually removed:

| was                                      | now                                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `data-ref="thing"`                       | `part="thing"` (bare CSS-selector refs still work)                                                                                     |
| `<xin-blueprint>`, `<xin-loader>` markup | `<tosi-blueprint>`, `<tosi-loader>`. The old tags are **tombstones**: still registered, render nothing, and log exactly what to rename |

## Deprecated but still working

Their 1.7 warnings named no version, so they survive 1.x and now warn naming
**2.0**. Each warns once, with the rename and a link to this table.

| still works         | prefer |
| ------------------- | ------ |
| `xinSlot()`         | `tosiSlot()`. `xinSlot()` now creates a `<tosi-slot>`: identical composition, and the tag name differs, which only matters if you styled `xin-slot` |
| `<xin-slot>` markup | `<tosi-slot>` (same attributes, same composition; a light-DOM `<slot>` is rewritten to it for you). `<xin-slot>` is registered only so your content keeps landing in the right place until you rename it |
| `blueprint()`       | `tosiBlueprint()`. `blueprint()` now creates a `<tosi-blueprint>`, the element that hydrates; `<xin-blueprint>` is an inert tombstone |
| `blueprintLoader()` | `tosiLoader()`. `blueprintLoader()` now creates a `<tosi-loader>` |

> This page listed `<xin-slot>` under **Removed** until 1.10.13. It was not
> removed: the element is still registered, composes as before, and warns once.

**Behaviour changes worth checking even if you use no removed names** —
neither had a prior deprecation warning:

- **A component member named `on<Event>` now wins over the event sugar.** If
  your component holds a _function_ under, say, `onClose`, then
  `creator({ onClose: fn })` now **assigns the member** instead of attaching
  a `close` listener; previously the sugar won and your member was shadowed.
  Rename to `handle<Event>` if you want the event channel. (A member left
  `undefined`/`null` still gets event sugar.) The component page has the
  whole rule: [Naming handlers](/component/#naming-handlers).
- **A type-contradicting attribute write is applied and reported, not
  silently discarded.** Writing `false` to an attribute declared
  `'on' | 'off'` used to _remove_ the attribute — so the default read back
  and a feature you turned off stayed on. It now lands as written, with one
  `console.error` naming both types.

**New, and opt-in:** the agent surface (`enableAgentInterface()`). In 1.8.0
it defaulted to **read-only** introspection — `write()` and `call()` refused
until you declared `expose: { roots, actions }` (production) or
`expose: 'all'` (development). **1.9.0 closed that default entirely** — see
above. A manifest scopes what may be **seen**; add `write: true` to
let an agent change it. Nothing changes for apps that never call it.

**License:** tosijs is **Apache-2.0** as of 1.8.0 (BSD-3-Clause through
1.7.x) — adding an explicit patent grant and a patent-retaliation clause.
Apache-2.0 cannot be combined with **GPLv2-only** code; GPLv3+ is fine.

**One new obligation, easy to miss because semver cannot express it.**
Apache-2.0 §4(d) requires that redistributors carry the `NOTICE` text. If you
ship a build containing tosijs to anyone else, include the contents of our
`NOTICE` file (it also credits the vendored schematic renderer) in your
attribution notices — a THIRD-PARTY-NOTICES file, an about screen, or
alongside your own licence text. BSD-3-Clause imposed no equivalent duty, so
this is genuinely new for existing users, and it applies to _redistribution_
— using tosijs to build something you host yourself is unaffected.

# Upgrading to 1.7.0

1.7.0 is the **correctness release** — a large batch of bug fixes. Most are pure
fixes (things that were broken now work), but a few are **observable behavior
changes**. If your code depended on the old (buggy) behavior, these are the ones
to check. No API was removed or renamed.

## Observer/touch matching is now segment-exact

Before 1.7, path matching used a raw prefix test, so an observer or binding on
`foo` also heard `foobar`, and `touch('foo')` swallowed a later `touch('foobar')`.
Now matching respects path segment boundaries.

```
// before 1.7: this observer fired for BOTH 'app.user' and 'app.username'
observe('app.user', cb)
// 1.7+: fires only for 'app.user' and its children ('app.user.name', …),
// NOT the sibling 'app.username'
```

Hierarchical matching is unchanged (a parent still hears its children and vice
versa). **If you relied on the sloppy prefix match** — e.g. an observer on `item`
that you expected to also fire for `items` — give it the exact path, a RegExp, or
a filter function.

## `getValue()` returns typed values for typed inputs

`getValue(element)` (and therefore `bindings.value`'s `fromDOM`) now returns the
control's native type instead of a string:

- `type="number"` / `type="range"` → a **number** (was a string). Empty input
  still returns `''`, never a fabricated `0`.
- `type="date"` / `datetime-local` / `month` / `week` → a **`Date`** (was an ISO
  string for `type=date`).
- `type="time"` → **milliseconds since midnight**.

Bound numeric state now _stays_ numeric across edits. **If you read `getValue()`
directly and expected a string**, coerce explicitly (`String(getValue(el))`), or
read `el.value`. If you bound a `type=date` input and stored the ISO string, note
the stored value is now a `Date` — bind to string state and it keeps the control's
ISO string (the H-6 two-layer coercion, in `src/dom.ts` — `getValue`
reads typed controls natively, and `handleChange` coerces on the way back).

## `Component` `change` events now bubble (and compose)

A component's `change` event (fired when its `value` changes) now bubbles and
crosses shadow boundaries — matching how native `<input>` `change` events behave.
This makes a shadow-DOM component bindable **like an `<input>`**, as every
stateful component should be (bind its `value`; see
[Building Apps](/Building-Apps/#a-stateful-component-is-like-an-input)).

**If you have a `change` listener on an ancestor** of a tosijs component, it will
now fire for the component's changes where before it did not. If that causes
double-handling, scope the listener (check `event.target`) or use capture-phase
delegation.

## Other fixes worth a glance (not breaks, but visible)

- Bound `class` values now **replace** instead of accumulating.
- `on()` handlers now fire inside **open shadow roots**.
- Named CSS colors (`Color.fromCss('red')`) now parse **without a DOM**.
- Component data-binding sugar placed **inside shadow DOM** now **warns** (it
  never operated there — bind the component by its `value` instead).

See `CHANGELOG.md` for the complete list.

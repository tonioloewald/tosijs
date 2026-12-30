import { test, expect } from 'bun:test'
import { existsSync } from 'node:fs'

// The local compiler, NOT `npx tsc`: these gates assert tsc's output is EMPTY,
// and npx routes through npm, which prints its own warnings into it. On the
// GitHub runner, setup-node's `.npmrc` made npm 11 print `Unknown user config
// "always-auth"` — three compile-clean gates failed on an npm config notice.
const TSC = `${process.cwd()}/node_modules/.bin/tsc`

const CLEAN = { errors: '', exitCode: 0 }

// Writes a probe, compiles it as a strict consumer would, removes it, and says
// what the compiler said.
const typecheck = async (
  path: string,
  source: string,
  args = ['--noEmit'],
  cwd = process.cwd()
): Promise<{ errors: string; exitCode: number }> => {
  await Bun.write(path, source)
  const { stdout, stderr, exitCode } = Bun.spawnSync(
    [
      TSC,
      ...args,
      '--strict',
      '--target',
      'es2022',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--skipLibCheck',
      path,
    ],
    { cwd, stdout: 'pipe', stderr: 'pipe' }
  )
  await Bun.file(path).unlink()
  return { errors: (stdout.toString() + stderr.toString()).trim(), exitCode }
}

/*
 * THE PUBLIC TYPE SURFACE MUST BE IMPORTABLE — CHECKED BY THE COMPILER,
 * AGAINST THE BUILT ARTIFACT.
 *
 * `index-core-exports.ts`, `index-agent.ts` and `index-state.ts` use EXPLICIT
 * export lists rather than `export *`, so a type not named there never reaches
 * a consumer — and nothing notices, because the library's own code imports
 * from the modules directly and compiles fine.
 *
 * That has cost us twice. Twenty-two `Xin*` aliases sat unreachable for four
 * releases, some of them named in the docs. Then 1.10.0 shipped
 * `AgentPathRef` / `AgentObserveRef` — the declared parameter type of every
 * agent verb — plus `ComponentClass`, the declared type of two public
 * blueprint fields the CHANGELOG points authors at, with none of them
 * exported: you could read a name in a signature and be unable to write it.
 *
 * Two design notes, both learned the hard way while writing this:
 *
 * 1. It runs `tsc` over the BUILT `.d.ts`, because that is what a consumer
 *    resolves. Our own source compiling proves nothing about the export list.
 * 2. It does NOT parse `.d.ts` with regexes. The first version did, scored
 *    `dist/index.d.ts` — a 24-line re-export stub — found almost nothing on
 *    either side of the comparison, and passed. It still passed after
 *    `AgentPathRef` was deliberately deleted from the export lists. A gate
 *    that cannot fail is worse than no gate, because it reports safety.
 */
/*
 * A GATE THAT ONLY ASSERTS SUCCESS CANNOT SEE A TYPE WIDENED TO `any`.
 *
 * The idiomatic-spellings probe below compiles a file and requires no errors.
 * That is satisfied trivially once a type becomes `any` — and it was: widening
 * `ElementPart` with `BoxedProxy<any>` collapsed the union to `any` (any
 * distributes through the conditional), which made the probe pass while
 * deleting argument checking on the whole element factory. THE WIDENING MADE
 * TO SATISFY THE GATE IS WHAT BLINDED THE GATE.
 *
 * So this asserts the other direction: things that MUST NOT compile, and the
 * anti-`any` property directly. A success-only type gate is half a gate.
 */
test('the element factory still REJECTS what it should, and is not `any`', async () => {
  const probe = `
import { elements } from '${process.cwd()}/dist/index'
import type { ElementPart, ElementProps } from '${process.cwd()}/dist/xin-types'
import type { AgentPathRef, AgentObserveRef } from '${process.cwd()}/dist/agent'

// if any of these ever becomes \`any\` the assignment fails. THREE addresses
// so far: ElementPart, AgentPathRef and AgentObserveRef all collapsed the same
// way, because \`any\` distributes through BoxedProxy's conditional and a union
// containing \`any\` IS \`any\`. Two were found by review, one by extending this.
type IsAny<T> = 0 extends (1 & T) ? true : false
const _notAny: IsAny<ElementPart> = false
const _notAnyPath: IsAny<AgentPathRef> = false
const _notAnyObserve: IsAny<AgentObserveRef> = false
const _notAnyClass: IsAny<ElementProps['class']> = false
const _notAnyStyle: IsAny<ElementProps['style']> = false

// inline handlers must still infer their event type (TS7006 if the factory
// signature has degraded to any)
const _btn = elements.button({ onClick: (evt) => evt.clientX })

// @ts-expect-error a bare function is not an element part
const _fn = elements.div(() => {})
// @ts-expect-error a number is no class
const _class = elements.div({ class: 5 })
// @ts-expect-error nor a style
const _style = elements.div({ style: 5 })
export { _notAny, _notAnyPath, _notAnyObserve, _notAnyClass, _notAnyStyle }
export { _btn, _fn, _class, _style }
`
  const probePath = `${process.cwd()}/dist/.type-negative-probe.ts`
  const result = await typecheck(probePath, probe)
  // an UNUSED @ts-expect-error is itself an error, so this fails in BOTH
  // directions: if the rejections stop happening, and if they start over-firing
  expect(result).toEqual(CLEAN)
}, 60_000)

// None of these compiled, and every one of them works: `class` and `style`
// were typed as what you may pass once, and not as what you may bind.
test('a bound class or style compiles, whole and entry by entry', async () => {
  const probe = `
import { elements, tosi } from '${process.cwd()}/dist/index'
const { app } = tosi({
  app: {
    name: 'a', on: true, names: ['a'], map: { a: true }, look: { color: 'red' },
    rows: [{ id: 1, done: false }],
  },
})
const { div, ul } = elements
export const made = [
  div({ class: app.name }),
  div({ class: app.names }),
  div({ class: app.map }),
  div({ class: app.on.tosi.as((on) => (on ? 'on' : 'off')) }),
  div({ class: { on: true } }, { class: ['a', false, null] }),
  div({ style: app.look }),
  div({ style: app.on.tosi.as((on) => ({ color: on ? 'red' : 'blue' })) }),
  div({ style: { color: app.name, width: app.on.tosi.as((on) => (on ? 1 : 2)) } }),
  div({ style: 'color: red' }, { style: null }, { style: false }),
  ul(
    ...app.rows.tosi.listBinding(({ li }, item) =>
      li({ class: item.done.tosi.as((done) => (done ? 'done' : 'todo')) })
    )
  ),
]
`
  expect(
    await typecheck(`${process.cwd()}/dist/.type-bound-probe.ts`, probe)
  ).toEqual(CLEAN)
}, 60_000)

/*
 * THE DECLARED ACCESSOR SURFACE MUST MATCH THE IMPLEMENTATION'S OWN LIST.
 *
 * `ACCESSOR_PROP_NAMES` in `xin.ts` is what the `get` trap actually serves —
 * the implementation's own answer to "what is the accessor API", and so the
 * only authoritative one. Six declaration surfaces restate it by hand, nothing
 * kept them in sync, and they drifted: `tosiBinding` sat on two of them and
 * was missing from a third.
 *
 * This is the cheap half of the fix — it makes MEMBERSHIP derived rather than
 * remembered. It does NOT make any signature true: a name being present says
 * nothing about whether its declared type describes what the function does.
 */
test('the declared accessor type covers every name the proxy serves', async () => {
  const probe = `
import type {
  TosiAccessor,
  TosiProps,
  BoxedArrayProps,
  BoxedScalar,
} from '${process.cwd()}/src/xin-types'
import { ACCESSOR_PROP_NAMES } from '${process.cwd()}/src/xin'
type Served = (typeof ACCESSOR_PROP_NAMES)[number]

// TosiAccessor is THE accessor — it must name everything the trap serves.
type MissingFromAccessor = Exclude<Served, keyof TosiAccessor<any>>
const _a: [MissingFromAccessor] extends [never] ? true : MissingFromAccessor = true

// The direct-property surfaces SPLIT the same set on purpose, and that split
// is the types doing real work: the runtime serves all twelve on any proxy
// (an object proxy will hand you a listBinding), while TosiProps carries the
// universal ones and BoxedArrayProps the list ones -- so calling listBinding
// on a non-array is caught at compile time even though the trap would serve
// it. The invariant is therefore about the UNION, not about either half.
type MissingFromDirect = Exclude<
  Served,
  keyof TosiProps<any> | keyof BoxedArrayProps<any>
>
const _d: [MissingFromDirect] extends [never] ? true : MissingFromDirect = true

// SCALARS ARE A THIRD SURFACE, and were the one this guard still missed:
// after TosiProps was fixed, take(...) still did not typecheck on a boxed
// scalar. Anything not list-shaped must be reachable there too.
type ScalarServed = Exclude<
  Served,
  'listBinding' | 'listFind' | 'listUpdate' | 'listRemove'
>
type MissingFromScalar = Exclude<ScalarServed, keyof BoxedScalar<number>>
const _s: [MissingFromScalar] extends [never] ? true : MissingFromScalar = true
export { _a, _d, _s }
`
  const probePath = `${process.cwd()}/src/.accessor-surface-probe.ts`
  const result = await typecheck(probePath, probe)
  expect(result).toEqual(CLEAN)
}, 60_000)

/*
 * AND THE TYPES MUST ADMIT THE IDIOMATIC SPELLING.
 *
 * Importability is not enough: a type can be reachable and still be narrower
 * than the runtime it describes, which is worse than missing because it sends
 * a consumer away from working code. Two shipped that way and were found only
 * by typechecking the test files, which no lane does:
 *
 *   - the direct `.observe` was typed `(path: string) => void` when it takes a
 *     CALLBACK and returns an unsubscribe — the working call was an error and
 *     the type-prescribed call threw;
 *   - `ElementPart` excluded boxed proxies, so `div(app.name)` — a LIVE bound
 *     text child, and what elements.test.ts calls "the most-used site" — did
 *     not typecheck.
 *
 * So compile the spellings the docs actually show, against the BUILT `.d.ts`.
 */
test.skipIf(!existsSync('dist/index.d.ts'))(
  'the documented spellings compile against the built package',
  async () => {
    const probe = `
import { tosi, elements, bindings, Component } from '${process.cwd()}/dist/index'
import {
  isInteractive, targetSizeFinding, TARGET_SIZE_DEFAULT, schematic,
  auditAccessibility,
} from '${process.cwd()}/dist/index'
import type { SchematicRecord, SchematicResult } from '${process.cwd()}/dist/index'

// THE SHARED AFFORDANCE RULES ARE REACHABLE AND USABLE (1.10.2). Exporting
// them is the point of adopting one implementation: a consumer that reaches a
// DIFFERENT verdict from auditAccessibility() is the drift floorplan#4 closed,
// reappearing one level out. A value whose parameter type cannot be named is
// only half-exported, so the types are exercised here too, not just imported.
const rec: SchematicRecord = {
  tag: 'button',
  on: { click: 'app.go' },
  bounds: { x: 0, y: 0, width: 20, height: 20 },
}
const act: boolean = isInteractive(rec)
const finding: string | null = targetSizeFinding(rec, TARGET_SIZE_DEFAULT)
const floor: number = TARGET_SIZE_DEFAULT
void act
void finding
void floor
void ((d: Parameters<typeof schematic>[0]): SchematicResult => schematic(d))
void auditAccessibility

const { app } = tosi({ app: { name: 'Ada', count: 0, items: [{ id: 1 }] } })

// a bare proxy child is a live text node
const a = elements.div(app.name)
// mixed with ordinary parts
const b = elements.span('hello ', app.name, 1)
// the direct observer API: a callback in, an unsubscribe out
const off: () => void = app.name.observe((path: string) => void path)
const off2: () => void = app.items.observe(() => {})
// the accessor spelling must agree with the direct one
const off3: () => void = app.name.tosi.observe(() => {})

// AND THE COMPONENT CONTENT SHAPES. Round 4's B3: the runtime accepted values
// and proxies in a content array and the docs described it, while ContentPart
// still said Element | DocumentFragment | string — so writing the documented
// shape was TS2416 on the property. This probe covered ELEMENT creators only,
// which is exactly why it did not notice.
class Probe extends Component {
  static preferredTagName = 'type-probe'
  content = [elements.span('x'), app.name, 10n, false, null]
}
class ProbeSingle extends Component {
  static preferredTagName = 'type-probe-single'
  content = app.name
}

// A BOX AT EVERY DEPTH, as Building Apps documents for an optional record:
// the runtime gives one under a missing record (#5320), and the type says so
// (#5481). Each member is a box; a value under the optional record keeps
// its undefined, and the expect-error fails this probe if it stops doing so
interface Req { id: string; seller?: { name: string; for?: { who: string } } }
const { request } = tosi({ request: { id: 'r1' } as Req })
const sellerName: string | undefined = request.seller.name.value
const who: string | undefined = request.seller.for.who.value
const id: string = request.id.value
const sellerInput = elements.input({ bindValue: request.seller.name })
// @ts-expect-error a name under a missing seller can be undefined
const tooSure: string = request.seller.name.value
export { a, b, off, off2, off3, bindings, Probe, ProbeSingle }
export { sellerName, who, id, sellerInput, tooSure }
`
    const probePath = `${process.cwd()}/dist/.type-usage-probe.ts`
    const result = await typecheck(probePath, probe)
    expect(result).toEqual(CLEAN)
  },
  60_000
)

/*
 * A LIST ROW IS A BOX, AND THE TYPE SAYS SO (#5965).
 *
 * A template's `item` was `any` on `.tosi.listBinding` and the raw row on the
 * array's own `.listBinding`. So `url(item.artwork)`, which hands a function a
 * box where it wants a string, compiled either way, and the right spelling
 * (`item.artwork.tosi.as(url)`) was an error on one of them.
 *
 * Every wrong form is an expect-error, which is itself an error when nothing is
 * wrong, so this fails if `item` ever goes back to `any`.
 */
test.skipIf(!existsSync('dist/index.d.ts'))(
  'a list row is a box in the types, for both spellings',
  async () => {
    const probe = `
import { tosi, svgElements } from '${process.cwd()}/dist/index'
interface Row { id: number; artwork: string; done: boolean; tags: string[]; who: { name: string } | null }
const url = (remote: string): string => remote
const { s } = tosi({ s: {
  rows: [] as Row[],
  maybe: null as Row[] | null,
  fixed: [] as readonly Row[],
  names: ['a'],
  empty: [],
} })

// right, by both spellings: a box as a prop, a child, a two-way binding or a
// transform; a field under a record that may be null; a list in a row
s.rows.tosi.listBinding(({ img }, item) => img({ src: item.artwork.tosi.as(url) }))
s.rows.listBinding(({ img }, item) => img({ src: item.artwork.tosi.as(url) }))
s.rows.tosi.listBinding(({ li, input, span }, item, column) =>
  li(item.id, span({ title: item.artwork }), input({ bindValue: item.done }), item.who.name, String(column)))
s.rows.tosi.listBinding(({ ul }, item) =>
  ul(...item.tags.tosi.listBinding(({ li }, tag) => li(tag))))
s.maybe.tosi.listBinding(({ li }, item) => li(item.artwork))
s.names.tosi.listBinding(({ li }, item) => li(item))
s.rows.tosi.listFind((item) => item.who.name, 'Ada')?.artwork.value
// a row may be any element, not only an HTMLElement
s.rows.tosi.listBinding(({ article }, item) => article(item.artwork))
s.rows.tosi.listBinding((_, item) => svgElements.g({ id: item.artwork }))
// a bare [] says nothing about its rows, so nothing is checked
s.empty.tosi.listBinding(({ li }, item) => li(item.anything))
s.empty.listBinding(({ li }, item) => li(item.anything))

// @ts-expect-error a box is not a string
s.rows.tosi.listBinding(({ img }, item) => img({ src: url(item.artwork) }))
// @ts-expect-error a box is not a string
s.rows.listBinding(({ img }, item) => img({ src: url(item.artwork) }))
// @ts-expect-error a box is not a string, in a list that may be null
s.maybe.tosi.listBinding(({ img }, item) => img({ src: url(item.artwork) }))
// @ts-expect-error a box is not a string, in a readonly list
s.fixed.tosi.listBinding(({ img }, item) => img({ src: url(item.artwork) }))
// @ts-expect-error the row itself is a box
s.names.tosi.listBinding(({ img }, item) => img({ src: url(item) }))
// @ts-expect-error a typo
s.rows.tosi.listBinding(({ img }, item) => img({ src: item.artwrok }))
// @ts-expect-error a typo
s.rows.listBinding(({ img }, item) => img({ src: item.artwrok }))
// @ts-expect-error a typo
s.rows.tosi.listFind((item) => item.artwrok, 'x')
// @ts-expect-error the row is a box, not a Row
s.rows.tosi.listBinding(({ li }, item: Row) => li(item.artwork))
`
    const probePath = `${process.cwd()}/dist/.type-list-row-probe.ts`
    expect(await typecheck(probePath, probe)).toEqual(CLEAN)
  },
  60_000
)

// ONE LINE PER FILE. tsc's answer depends on what it compared earlier in the
// same file: after a `listBinding` call it accepts these even when a list is
// not a `TosiProps<any>`, so in the probe above they could not fail.
test.skipIf(!existsSync('dist/index.d.ts'))(
  'a typed list goes where any proxy does',
  async () => {
    const uses = [
      'elements.div(app.rows)',
      'const proxy: TosiProps<any> = app.rows',
      'const path: AgentPathRef = app.rows',
    ]
    for (const [i, use] of uses.entries()) {
      const probe = `
import { tosi, elements, type AgentPathRef, type TosiProps } from '${process.cwd()}/dist/index'
const { app } = tosi({ app: { rows: [] as { id: string }[] } })
${use}
`
      const path = `${process.cwd()}/dist/.type-any-proxy-probe-${i}.ts`
      expect({ use, ...(await typecheck(path, probe)) }).toEqual({
        use,
        ...CLEAN,
      })
    }
  },
  60_000
)

/*
 * WHAT A BOXED ARRAY IS TYPED AS IS WHAT IT DOES (#5989). It was typed as an
 * array of boxes: `rows.push(row)` didn't compile, and
 * `rows.filter((r) => r.done.value)` did, and matched nothing. So the lines
 * below are compiled against the built types AND run against the source.
 */
const boxedArrayProbe = (from: string) => `
import { tosi } from '${from}'
interface Row { id: string; done: boolean; tags: string[]; kids?: Row[] }
const row = (id: string, done = false): Row => ({ id, done, tags: [id] })
const { boxedArray: s } = tosi({ boxedArray: {
  rows: [row('a', true), row('b')],
  more: [row('m')],
  names: ['x', 'y'],
  fixed: [row('f', true)] as readonly Row[],
  gaps: [null, row('g')] as (Row | null)[],
  pair: [1, 2] as [number, number],
  grid: [[1], [2, 3]],
  tasks: [() => 'ran'],
  empty: [],
  loose: [] as any[],
} })
const ids = (rows: readonly Row[]): string => rows.map((r) => r.id).join('')
const text = (x: string): string => x
const each: string[] = []
s.rows.forEach((r) => each.push(text(r.id)))

// a method is the stored array's own: raw rows in, raw rows out
export const raw = {
  forEach: each.join(''),
  filter: ids(s.rows.filter((r) => r.done && r.tags.length === 1)),
  guard: s.rows.filter((r): r is Row & { done: true } => r.done)[0].done,
  map: s.rows.map((r) => text(r.id)).join(''),
  flatMap: s.rows.flatMap((r) => r.tags).join(''),
  some: s.rows.some((r) => r.id === 'b'),
  every: s.rows.every((r) => r.done),
  findIndex: s.rows.findIndex((r) => r.id === 'b'),
  reduce: s.rows.reduce((n, r) => n + (r.done ? 1 : 0), 0),
  third: s.rows.map((_r, _i, all) => all.length === 2).join(),
  slice: ids(s.rows.slice(1)),
  concat: ids(s.rows.concat([row('z')], s.more, s.rows[0])),
  values: [...s.rows.values()].map((r) => text(r.id)).join(''),
  names: s.names.map((n) => n.toUpperCase()).join(''),
  fixed: ids(s.fixed.filter((r) => r.done)),
  gaps: s.gaps.filter((r) => r !== null).length,
  pair: s.pair.map((n) => n + 1).join(''),
  grid: s.grid.map((g) => g.length).join(''),
  empty: s.empty.filter((r) => r.anything).length,
  loose: s.loose.filter((r) => r.anything).length,
}

// a row read through the box is a box, and so is one that is found
const [first] = s.rows
const looped: string[] = []
for (const r of s.rows) looped.push(r.id.path)
export const boxes = {
  index: s.rows[1].id.path,
  destructured: first.id.path,
  spread: [...s.rows][1].id.path,
  looped,
  find: s.rows.find((r) => r.id === 'b')?.id.path,
  findLast: s.rows.findLast((r) => r.id === 'a')?.id.path,
  at: s.rows.at(-1)?.id.path,
  readonly: s.fixed.find((r) => r.done)?.id.path,
  gap: s.gaps.find((r) => r !== null)?.id.path,
  length: s.rows.length.path,
  nested: s.rows[0].tags.length.path,
}
// a scalar or a function is found as it is
export const found = {
  name: s.names.find((n) => n === 'y')?.toUpperCase() === 'Y',
  at: s.names.at(0) === 'x',
  task: s.tasks.find(() => true)?.() === 'ran',
}
export const lengths = [s.rows.length.value === 2, s.empty.length.value === 0]

// rows go in raw or boxed, and are stored raw
export const writes = {
  includes: [s.rows.includes(s.rows[1]), s.names.includes('y'), s.names.includes(s.names[0])],
  indexOf: [s.rows.indexOf(s.rows[1]), s.names.lastIndexOf('y')],
  push: s.rows.push(row('c'), s.more[0]),
  unshift: s.rows.unshift(row('d')),
  splice: ids(s.rows.splice(0, 1, row('e'), row('h'))),
  pop: text(s.rows.pop()!.id),
  shift: text(s.rows.shift()!.id),
  sort: ids(s.rows.sort((a, b) => b.id.localeCompare(a.id))),
  scalar: s.names.push('z', s.names[0]),
  bare: s.empty.push({ anything: 1 }),
  stored: ids(s.rows.value),
}

// None of these does what it says: a raw row has no .value, a box is never
// === 0, and a readonly list has no push
export const wrong = () => [
  // @ts-expect-error
  s.rows.filter((r) => r.done.value),
  // @ts-expect-error
  s.rows.find((r) => r.id.value === 'a'),
  // @ts-expect-error
  s.rows.forEach((r) => r.tosi.touch()),
  // @ts-expect-error
  s.rows.sort((a, b) => a.id.value.localeCompare(b.id.value)),
  // @ts-expect-error
  s.rows.pop()!.id.value,
  // @ts-expect-error
  s.rows.slice(1)[0].id.value,
  // @ts-expect-error
  s.names.find((n) => n === 'x')?.value,
  // @ts-expect-error
  s.tasks.find(() => true)?.tosi,
  // @ts-expect-error
  s.rows.length === 0,
  // @ts-expect-error
  text(s.rows[0].id),
  // @ts-expect-error
  s.fixed.push(row('x')),
  // @ts-expect-error
  s.fixed.filter((r) => r.done.value),
  // @ts-expect-error
  s.rows.push({ id: 1 }),
  // @ts-expect-error
  s.rows.fliter(() => true),
]
`

test('a boxed array does what its types say', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(`${tmpdir()}/tosijs-boxed-array-`)
  try {
    const path = `${dir}/probe.ts`
    await Bun.write(path, boxedArrayProbe(`${process.cwd()}/src/index`))
    const { raw, boxes, found, lengths, writes } = await import(path)
    expect(raw).toEqual({
      forEach: 'ab',
      filter: 'a',
      guard: true,
      map: 'ab',
      flatMap: 'ab',
      some: true,
      every: false,
      findIndex: 1,
      reduce: 1,
      third: 'true,true',
      slice: 'b',
      concat: 'abzma',
      values: 'ab',
      names: 'XY',
      fixed: 'f',
      gaps: 1,
      pair: '23',
      grid: '12',
      empty: 0,
      loose: 0,
    })
    const at = (rest: string) => `boxedArray.${rest}`
    expect(boxes).toEqual({
      index: at('rows[1].id'),
      destructured: at('rows[0].id'),
      spread: at('rows[1].id'),
      looped: [at('rows[0].id'), at('rows[1].id')],
      find: at('rows[1].id'),
      findLast: at('rows[0].id'),
      at: at('rows[1].id'),
      readonly: at('fixed[0].id'),
      gap: at('gaps[1].id'),
      length: at('rows.length'),
      nested: at('rows[0].tags.length'),
    })
    expect(found).toEqual({ name: true, at: true, task: true })
    expect(lengths).toEqual([true, true])
    expect(writes).toEqual({
      includes: [true, true, true],
      indexOf: [1, 1],
      push: 4,
      unshift: 5,
      splice: 'd',
      pop: 'm',
      shift: 'e',
      sort: 'hcba',
      scalar: 4,
      bare: 1,
      stored: 'hcba',
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test.skipIf(!existsSync('dist/index.d.ts'))(
  'and its types say what it does',
  async () => {
    const source = boxedArrayProbe(`${process.cwd()}/dist/index`)
    const path = `${process.cwd()}/dist/.type-boxed-array-probe.ts`
    expect(await typecheck(path, source)).toEqual(CLEAN)
  },
  60_000
)

test.skipIf(!existsSync('dist/index.d.ts'))(
  'every type the public API names can be imported from the built package',
  async () => {
    // The list is EXPLICIT on purpose — deriving it from the same export
    // lists it is checking would be circular. It is the set a consumer is
    // told to use: anything named in a public signature, in the docs, or in
    // Migration.md. Adding a public type means adding a line here.
    const PUBLIC_TYPES = [
      // component authoring
      'ComponentAttrs',
      'DeclaredAttributes',
      'WithAttributes',
      'ComputedAttribute',
      'ComponentClass',
      'PartsOf',
      'ComponentMap',
      'ComponentTestStep',
      // agent surface
      'AgentInterface',
      'AgentInterfaceOptions',
      'AgentExpose',
      'AgentDescription',
      'AgentWiringRecord',
      'AgentPathRef',
      'AgentObserveRef',
      'AgentRefusalKind',
      'AgentRefusalError',
      // the schematic / shared affordance rules (1.10.2) — these are named in
      // the signatures of exported VALUES (isInteractive, targetSizeFinding,
      // schematic), and shipping a value whose parameter type is unreachable
      // is the defect 1.10.1 spent a release fixing
      'SchematicRecord',
      'SchematicDescription',
      'SchematicOptions',
      'SchematicBounds',
      'SchematicResult',
      'SchematicLegendEntry',
      // blueprints
      'TosiBlueprint',
      'TosiComponentSpec',
      'TosiPackagedComponent',
      // state + binding
      'BoxedProxy',
      'BoxedScalar',
      'BoxedArray',
      'BoxedReadonlyArray',
      'TosiBinding',
      'TosiObject',
      'ElementProps',
    ]
    // a floor, so the list cannot be silently emptied and keep passing
    expect(PUBLIC_TYPES.length).toBeGreaterThan(20)

    // THE IMPORT IS THE WHOLE CHECK. `import type { Missing }` is a TS2305
    // whether or not the name is used, and trying to *use* each one instead
    // was a mistake: half of these are generic, so `ComponentAttrs extends
    // never` is an arity error (TS2314) and the probe failed on types that
    // were perfectly reachable.
    const probe =
      `import type {\n${PUBLIC_TYPES.join(',\n')}\n} from ` +
      `'${process.cwd()}/dist/index'\nexport {}\n`
    const probePath = `${process.cwd()}/dist/.type-surface-probe.ts`
    const { errors, exitCode } = await typecheck(probePath, probe)

    // TS2305 is "module has no exported member X" — the failure this exists
    // for. Report the NAMES, so the message says what to add where.
    const missing = [
      ...errors.matchAll(/no exported member (?:named )?'(\w+)'/g),
    ]
      .map((m) => m[1])
      .sort()
    expect({ missing, exitCode }).toEqual({
      missing: [],
      exitCode: 0,
    })
  },
  60_000
)

/*
 * A DOWNSTREAM LIBRARY MUST BE ABLE TO EMIT ITS OWN DECLARATIONS.
 *
 * `tsc --noEmit` is clean in exactly the cases that break here, so the gates
 * above cannot see this class: a type that is reachable only through
 * `dist/<module>.d.ts`, which `package.json` `exports` does not expose, fails a
 * consumer's `tsc --declaration` with TS2742 ("cannot be named without a
 * reference to …/dist/component"). tosijs#38 (withAttributes' return type) and
 * #3456 (Component.computed()'s marker) were both this.
 *
 * The probe has to stand where a consumer stands — outside the repo, importing
 * `tosijs` by package name through node_modules — because a file inside the
 * package can name `./component` directly and never reproduces it.
 */
const emitDeclarations = async (source: string) => {
  const { mkdtempSync, mkdirSync, symlinkSync, rmSync } = await import(
    'node:fs'
  )
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(`${tmpdir()}/tosijs-decl-`)
  try {
    mkdirSync(`${dir}/node_modules`)
    symlinkSync(process.cwd(), `${dir}/node_modules/tosijs`, 'dir')
    return await typecheck(
      `${dir}/probe.ts`,
      source,
      ['--declaration', '--emitDeclarationOnly', '--outDir', `${dir}/out`],
      dir
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test.skipIf(!existsSync('dist/index.d.ts'))(
  'a consumer can emit declarations for components built with withAttributes and computed()',
  async () => {
    const result = await emitDeclarations(`
import { Component, withAttributes } from 'tosijs'
export class Mixed extends withAttributes({
  position: Component.computed(''),
  inside: Component.computed(false),
  fallback: '',
}) {
  get position(): string { return '' }
  set position(_v: string) {}
  get inside(): boolean { return false }
  set inside(_v: boolean) {}
}
export class Plain extends withAttributes({ label: '', count: 0 }) {}
export class Static extends Component {
  static initAttributes = { position: Component.computed(''), fallback: '' }
  get position(): string { return '' }
  set position(_v: string) {}
}
`)
    expect(result).toEqual(CLEAN)
  },
  60_000
)

for (const entry of ['tosijs', 'tosijs/state']) {
  test.skipIf(!existsSync('dist/index.d.ts'))(
    `a consumer can emit declarations for state it exports from ${entry}`,
    async () => {
      const result = await emitDeclarations(`
import { tosi } from '${entry}'
export interface Row { id: string; done: boolean }
export const { app } = tosi({ app: {
  rows: [] as Row[], fixed: [] as readonly Row[], user: { name: '' },
} })
export const { rows, fixed, user } = app
export const count = app.rows.length
export const { push, find } = app.rows
`)
      expect(result).toEqual(CLEAN)
    },
    60_000
  )
}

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
import type { ElementPart } from '${process.cwd()}/dist/xin-types'
import type { AgentPathRef, AgentObserveRef } from '${process.cwd()}/dist/agent'

// if any of these ever becomes \`any\` the assignment fails. THREE addresses
// so far: ElementPart, AgentPathRef and AgentObserveRef all collapsed the same
// way, because \`any\` distributes through BoxedProxy's conditional and a union
// containing \`any\` IS \`any\`. Two were found by review, one by extending this.
type IsAny<T> = 0 extends (1 & T) ? true : false
const _notAny: IsAny<ElementPart> = false
const _notAnyPath: IsAny<AgentPathRef> = false
const _notAnyObserve: IsAny<AgentObserveRef> = false

// inline handlers must still infer their event type (TS7006 if the factory
// signature has degraded to any)
const _btn = elements.button({ onClick: (evt) => evt.clientX })

// @ts-expect-error a bare function is not an element part
const _fn = elements.div(() => {})
export { _notAny, _notAnyPath, _notAnyObserve, _btn, _fn }
`
  const probePath = `${process.cwd()}/dist/.type-negative-probe.ts`
  const result = await typecheck(probePath, probe)
  // an UNUSED @ts-expect-error is itself an error, so this fails in BOTH
  // directions: if the rejections stop happening, and if they start over-firing
  expect(result).toEqual(CLEAN)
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
test.skipIf(!existsSync('dist/index.d.ts'))(
  'a consumer can emit declarations for components built with withAttributes and computed()',
  async () => {
    const { mkdtempSync, mkdirSync, symlinkSync, rmSync } = await import(
      'node:fs'
    )
    const { tmpdir } = await import('node:os')
    const dir = mkdtempSync(`${tmpdir()}/tosijs-decl-`)
    try {
      mkdirSync(`${dir}/node_modules`)
      symlinkSync(process.cwd(), `${dir}/node_modules/tosijs`, 'dir')
      const result = await typecheck(
        `${dir}/probe.ts`,
        `import { Component, withAttributes } from 'tosijs'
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
`,
        ['--declaration', '--emitDeclarationOnly', '--outDir', `${dir}/out`],
        dir
      )
      expect(result).toEqual(CLEAN)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
  60_000
)

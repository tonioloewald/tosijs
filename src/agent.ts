/*{"parent": "One User Interface", "title": "Agent API Reference", "description": "EXPERIMENTAL agent interface: expose a tosijs app's state, wiring, and actions to AI agents (and test harnesses) as a described, observable, path-addressed surface."}*/
/*#
# Agent API Reference (EXPERIMENTAL)

`enableAgentInterface()` turns a tosijs app's existing records — the state
registry, the binding wiring, the event handlers — into a described,
path-addressed surface for *non-human users*: AI agents, test harnesses,
automation. Nothing is recorded that tosijs doesn't already know; `describe()`
assembles the picture on demand.

**Nothing is exposed until you say so.** Say what an agent may see, and that
is exactly what it sees:

    import { tosi, enableAgentInterface } from 'tosijs'

    const { app } = tosi({ app: { cart: [], filter: '', addItem() {} } })

    const agent = enableAgentInterface({
      expose: {
        roots: [app.cart, app.filter],
        actions: [app.addItem, app.checkout],
        write: true, // omit for scoped reads with no writes
      },
    })

    agent.describe()          // roots, wiring (elements ↔ paths ↔ handlers), actions
    agent.read(app.filter)    // serializable value
    agent.observe(app.cart, (path) => { ... }) // push; returns un-observe
    agent.changes(cursor)     // turn-based drain: final value per changed path
    await agent.when(app.order.status, (s) => s === 'confirmed') // await a condition
    await agent.settled()     // await quiet — read what it could NOT see, below
    agent.write(app.filter, 'milk') // through the same observers as any write
    agent.call(app.addItem, 'buy milk')           // invoke an action by path
    agent.log()               // the audit trail

**Paths or proxies, everywhere.** Every verb and every manifest entry takes
either — `agent.read(app.filter)` and `agent.read('app.filter')` are the same
call, because the proxy already carries its path. Prefer the proxy: it survives
a rename and it cannot be misspelled. Strings remain fully supported, and are
what you want when the path arrives from outside the program (a tool call, a
config file, a wire message).

**Every record in `describe().wiring` has a `key`.** Refer back to a control by
its key, not its index: the index moves whenever the list changes (a row is
added, a section renders), the key does not. A key lasts while the element
exists *and* stays bound to the same paths. It changes when the element is
replaced. In a virtual list, rows that stay on screen keep their elements
across scrolls; a row that scrolls out is discarded, and one that scrolls in is
cloned fresh from the template (faster than cleaning up and reusing an old
row). So a row's key lasts while it stays on screen. It also
changes if an element is ever re-pointed at different paths, so a key never
follows an element to different data. Keys are opaque (`k1`, `k2`, …): they
say nothing about paths or position.

Anything that is *neither* — a plain object, a raw value read out of the tree —
is **refused**, with `kind: 'path'`. It used to be coerced with `String()`, so
`roots: [app.cart]` declared a root named `"[object Object]"` and every read
then failed as out-of-scope: a broken manifest whose error blamed the reader.
Worse for a scalar, where `String()` yields the *value*, so `read(app.filter)`
quietly read whatever path the filter text happened to spell.

A manifest is a curated interface, like a public API: it says what an agent
may see and depend on, so an agent does not couple to your implementation.
Undeclared **paths** are absent: they never appear in the map, and every verb
refuses them. What the page renders from undeclared state is on the map, as
it is on screen (see *Secrets*). A manifest grants reading, not reach —
`roots` says what may be read, `write: true` is a separate grant to change
it, and declared `actions` stay callable either way. `describe().writable`
reports which you have.

While developing, one word opens everything:

    const dev = enableAgentInterface({ expose: 'all' }) // and warns that it did

`enableAgentInterface()` with no manifest is legal and **exposes nothing** —
`describe()` reports an empty app and every verb refuses. That is deliberate:
the default used to be read-only over the *entire registry*, and an interface
nobody declared is not one an agent should depend on.

## `settled()` — what it means, and what it does not

After an action, an agent often needs to know when it is safe to look again.
**If you know what you are waiting for, use `when()`**: it waits for that
exact condition and is right every time. `settled()` is for when you don't.

    const r = await agent.settled({ timeout: 5000, quietMs: 50 })
    // { settled: true, waitedMs: 63, quietMs: 50,
    //   covers: ['state-notifications', 'state-quiet', 'component-renders', 'agent-calls'],
    //   notCovered: ['network', 'timers', 'external-async', 'list-throttle',
    //                'share-sync', 'unbound-dom'] }

**`settled: true` means exactly this:** at the moment it resolved, tosijs had
nothing pending *that it knows about*, and no state had changed for
`quietMs`. "Nothing pending" is the four items in `covers`:

| `covers` | |
| --- | --- |
| `state-notifications` | every queued observer and binding notification has been delivered (`bind()`'s DOM updates happen there) |
| `state-quiet` | no state changed during the last `quietMs` — the window starts when you call, never earlier |
| `component-renders` | no `Component` render is queued |
| `agent-calls` | every promise **returned** by an action started through *this surface's* `call()` has settled |

**It does not mean** that the app is idle, that data has loaded, that a request
has finished, that the screen has painted, or that nothing will change a
millisecond later. tosijs can only vouch for work it queues or starts itself.
Everything else is listed in `notCovered`, on every result, settled or not:

| `notCovered` | why tosijs cannot see it |
| --- | --- |
| `network` | a request in flight is not state until its result is written, which can happen after `settled` resolves |
| `timers` | `setTimeout`, `setInterval` and animation-frame loops outside tosijs |
| `external-async` | async work tosijs did not start — **including work an action starts without returning its promise** |
| `list-throttle` | a `bindList`'s throttled DOM update changes the DOM, not state |
| `share-sync` | `share()` / `sync()` outbound queues |
| `unbound-dom` | DOM changed outside bindings, CSS transitions and animations, paint |

Every item is page-wide, under a manifest too: quiet means the app is quiet,
not only the part of it the manifest declares. So undeclared state that keeps
changing (a clock, a poll) holds `settled()` until its timeout; if you know
the end state you are waiting for, wait for it with `when()`.

Each of those is pinned by a test in which `settled` resolves **true while that
work is still pending**, so the limits are part of the contract, not a caveat.
**Pass `notCovered` on** to whatever trusts the answer (a test runner, a model),
rather than turning the result into a bare yes.

Two things make an app easier to settle: return the promise from an async
action (then `agent-calls` covers it), and when you know the end state, wait
for it with `when()` instead. `settled: false` is not an error: it resolves with
`reason: 'timeout'` and a `pending` summary of what was still busy. It rejects
only for bad options or a surface revoked while waiting. While the page is
hidden, animation frames stop, so a queued render keeps it unsettled until the
page is visible again.

## Secrets

**The agent surface is a user interface, not a security layer.** `expose`
curates what an agent may see and depend on; it does not isolate data. Keep
sensitive data out of the state you expose: `read()`, `changes()` and
`when()` return exposed state as it is.

`describe()` withholds a few things as a **precaution against copying a
password into a description by accident**, the way a screen shows dots. It is
not protection: an agent that can script the page reads the state directly.
A password field's record carries
its kind, name, bound path and geometry, never its typed value, because the
screen shows dots:

    input({ type: 'password', bindValue: app.login.password })

    agent.describe()  // { tag: 'input', type: 'password', secret: true,
                      //   value: '⟷ app.login.password', … }

The bound `value` is only the arrow and the path: an agent can see what the
field is bound to, not what was typed. The same holds for a hidden input (it
shows nothing), and for any element you mark `data-tosi-secret` or that sits
inside a marked region. Such a record carries `secret: true` and no value, `href`,
`placeholder`, `title`/`alt` name, `aria-description` or `checked` state. Its
`aria-label` survives, because it is written to be announced. Text gathered
from an element skips marked regions and `aria-hidden` subtrees, and a record
whose text skipped a marked region says `textWithheld: true`, so the absence
reads as withheld rather than empty.

A component that draws a password field keeps its bound value off the map
too, because its value binding sits on its host. A component with its own
shadow root is treated as a password field (`secret: true`). One with a
password field anywhere in its light DOM, the default mode (tosijs-ui's
`<tosi-field type="password">` and `<tosi-form>`), withholds only its value,
since its label is on screen, and its record says `valueWithheld: true`, so
`⟷ path` does not read as an empty field. That check is deliberately broad:
a tabs container with a login pane withholds its tab value too. A `<select>`
whose options include a marked one withholds its value the same way.

Not covered, so mark these `data-tosi-secret` if you want them off the map: a
plain `div` or `form` bound over a password field (typing never reaches state
through its binding), a component nested inside another's shadow root (it
masks its own host), a value fed through a prop not named `value`, and a
customized built-in (no `-` in its tag).

> ⚠️ **`data-tosi-secret` is not protection, and the name will change.** What
> it covers is ordinary DOM that any script in your origin can read, and the
> attribute points at what you considered sensitive. It keeps content out of
> a description that **leaves the page** (a model-context host receiving
> `tosi_describe`). A rename, and a way to declare it in code rather than in
> markup, are planned for 1.12.0.

Under a manifest, the map shows the screen too. A binding to an undeclared
path never appears in it, and every verb refuses that path, but what an
element renders is shown: text, headings, a link's destination, a
contenteditable region's text and a component that declares a contract appear
as they do under `expose: 'all'`.

> **Declared actions and inline contracts match by spelling, by design**
> (tosijs#32 and #52, out of scope). The path language is deliberately
> flexible, so one place has several spellings, and the surface does not try
> to make every spelling meet a declared action or a contract: each matches
> the path as it was declared. The manifest's own scope fails closed: a
> spelling its roots were not declared in is refused. The exact shapes are in
> [SECURITY.md, Scope](https://github.com/tonioloewald/tosijs/blob/main/SECURITY.md#scope-and-what-the-agent-surface-changes-about-it).

One call is the whole story: where the browser provides a WebMCP host
(`document.modelContext`), `enableAgentInterface()` also registers the
generated tool set automatically — `agent.webmcp` is the receipt, and
`webmcp: false` opts out. No host, no-op.

> **🚧 CONTRACTS ARE IN FLUX.** `ComponentMap` / `static contract` /
> `expose.contract` will change shape without a deprecation cycle while the
> layering questions settle (tosijs#29, #30) — how `contract.attributes` and
> `initAttributes` divide the work, and whether an integrator's overlay may
> embellish a component's own declaration rather than replace it. Changes land
> in patch and minor releases and are called out in the CHANGELOG. For stable
> attribute declaration today, use `static initAttributes`; since 1.8.1 it is
> described to agents identically.
>
> **EXPERIMENTAL.** Shapes and names may change. The surface is deliberately
> protocol-neutral — MCP / WebMCP adapters sit on top of it; the WebMCP
> auto-registration is a convenience over that adapter, not a dependency.
*/
import { registry } from './registry'
import { version } from './version'
import { settings } from './settings'
import {
  observe,
  unobserve,
  extendsPath,
  overlapsPath,
  Listener,
  updates,
  pendingUpdates,
} from './path-listener'
import { pendingRenders } from './component'
import { setByPath } from './by-path'
import { xin } from './xin'
import {
  BOUND_CLASS,
  getElementBindings,
  elementToHandlers,
  elementContract,
  anyInlineContracts,
  tosiValue,
  tosiPath,
} from './metadata'
import { contractViolation, ownContract } from './contract-check'
import { bindings } from './bindings'
import { propBindingKey } from './elements'
import { closestAcrossShadow, delegationRoot } from './bind'
import { webmcpAdapter, WebMCPAdapterOptions } from './webmcp'
import type { BoxedScalar, TosiProps } from './xin-types'

/**
 * The contract seam — tosijs stays zero-dependency, so the core doesn't know
 * any schema language; it knows a CHECK. The blessed adapter is a few lines
 * over tosijs-schema (`validate` on write, schemas into `describe()`), but
 * anything that can say "no, and here's why" fits.
 */
/**
 * **What a contract gates, and what it does not.** A contract is checked at
 * two boundaries: `agent.write()` (a non-human actor writing into your app)
 * and a Component's `value` setter. It is deliberately NOT a registry-wide
 * invariant — `share()`, `sync()` and `hotReload()` write straight to state.
 *
 * That is a trust boundary, not a gap: `share()` peers are same-origin by
 * construction (anything that can post to that channel can already assign
 * to `xin` directly), a `SyncTransport` is chosen and wired by the app
 * itself, and `hotReload()` restores what the same app wrote. Validation
 * would add ceremony, not safety. Those writes remain **auditable** — the
 * agent ledger observes every touch in scope.
 *
 * The case that MAY warrant enforcement is version skew (a peer or server
 * ahead of this client pushing a shape it doesn't expect); that is planned
 * as an opt-in on those APIs rather than a default, because refusing an
 * inbound delta leaves the receiver stuck rather than merely inconsistent.
 */
export interface AgentContract {
  /**
   * Validate a write at `path`; `true`, or an Error saying WHY (the refusal
   * is part of the surface — agents self-correct from reasons, not booleans).
   *
   * When the write lands at or under a contracted root (a key of
   * `describe()`), core supplies `proposal`: the root path and the
   * HYPOTHETICAL value of that whole root after this write. Validate the
   * proposal, not the leaf — sub-path writes then bypass nothing, and
   * root-level cross-field constraints and $predicates see every edit in
   * full context (a write to `app.docs[2].editor.value` is judged as the
   * docs array it would produce).
   */
  check: (
    path: string,
    value: any,
    proposal?: { root: string; proposed: any }
  ) => true | Error
  /** serializable per-root contract (JSON-Schema-shaped, by convention) —
   * lands in describe().contract: "what's legal", not just what exists.
   * Its KEYS also tell core which roots are contracted (read once at
   * enable time) so proposals can be routed. */
  describe?: () => Record<string, any>
}

/**
 * A component's self-declaration: contract, description, part map, and test
 * fixture in ONE structure. Declared as `static contract` on a Component
 * subclass (one word everywhere: the app manifest takes `expose.contract`,
 * the component declares `static contract`); harvested by describe() for any
 * wired instance; exercised by `exerciseComponent()` — a declaration that
 * feeds the map, the agent, and the harness breaks visibly when it lies.
 *
 * Declared tests here are SHIPPED, serializable claims (an agent can
 * self-verify a component wherever it mounts). Dev-only tests belong in tjs
 * `test {}` blocks instead (stripped from bundles) — and once components go
 * native-TJS, the bridge is a test block that calls exerciseComponent().
 */
/**
 * One step of a declared component test — PURE DATA, deliberately: today the
 * runner is exerciseComponent, tomorrow the same steps can be authored in
 * AJS, shipped over the wire, and replayed anywhere the component mounts.
 */
export interface ComponentTestStep {
  /** assign properties on the instance, e.g. { value: 3 } */
  set?: Record<string, any>
  /** click a declared part by name */
  click?: string
  /** assertions: value (faithful deep-equal) and/or per-part textContent */
  expect?: { value?: any; text?: Record<string, string> }
}

export interface ComponentMap {
  /** one line for humans and agents alike. Materializes as
   * `aria-description` — a description is NOT a name, and stamping it as
   * one made components announce developer prose instead of their content. */
  description?: string
  /** the ARIA role this component plays (`'button'`, `'tablist'`, …).
   * Materializes as the `role` attribute unless the author set one — which
   * fixes the audit's `missing-role` finding from the same declaration that
   * feeds the map, the types and the tests. */
  role?: string
  /** the value contract (JSON-Schema-shaped; examples/$counterexamples make
   * it executable — see exerciseComponent) */
  value?: Record<string, any>
  /** attribute contracts by attribute name (JSON-Schema-shaped) */
  attributes?: Record<string, Record<string, any>>
  /** methods the component exposes, by name */
  methods?: Record<string, { description?: string }>
  /** declared parts: part name → expected tag (lowercase). When the class is
   * declared `Component<typeof map>` (map `as const`), these tags TYPE
   * `this.parts` — the declaration is the type. */
  parts?: Record<string, string>
  /** named behavioral tests as serializable step scripts — run by
   * exerciseComponent, declared beside the behavior they pin. An ARRAY, on
   * purpose: execution order should be explicit in a serializable contract
   * (JS objects reorder integer-like keys, and other languages' maps promise
   * nothing) — and each test still snapshot/restores, so order-independence
   * remains the goal, just not a load-bearing assumption. */
  tests?: Array<{ name: string; steps: ComponentTestStep[] }>
}

export interface AgentExpose {
  /** state roots this surface may see — paths, or the proxies themselves:
   * `roots: [app.cart]` and `roots: ['app.cart']` are the same manifest */
  roots?: AgentPathRef[]
  /** actions this surface may `call()` — paths or proxies, as with `roots` */
  actions?: AgentPathRef[]
  contract?: AgentContract
  /**
   * Allow `write()` into the declared roots. **Defaults to false** — a
   * manifest scopes what may be SEEN; changing the world is a separate,
   * explicit grant.
   *
   * The 1.8.0 security pass found the two reachable postures were
   * unscoped-read and scoped-read-*plus-write*: narrowing reads with
   * `roots` simultaneously made those roots writable, so the safest-sounding
   * option was the one that granted the most. There was no way to say
   * "scoped reads, no writes" — the posture a production surface most often
   * wants. This flag is that posture's other half; `expose: 'all'` still
   * grants everything at once.
   *
   * Declared `actions` remain callable without it: `call()` invokes what the
   * app chose to publish, `write()` assigns arbitrary values into state.
   */
  write?: boolean
}

export interface AgentInterfaceOptions {
  /**
   * What this surface may expose. **Omit it and nothing is exposed** —
   * `describe()` reports an empty app and every verb refuses (1.9.0; it used
   * to mean read-only over the entire registry). Pass a manifest —
   * `{ roots, actions, contract }` — for the production shape, or the literal
   * `'all'` for full read/write/call over everything, deliberately and with a
   * warning.
   */
  expose?: AgentExpose | 'all'
  /**
   * POST-HOC component contracts, by tag name — for lofting components whose
   * classes you don't control (a legacy app, a library's widgets, the doc
   * system itself). A class's OWN `static contract` always wins; these fill
   * the gaps. Works in ANY mode: the whole surface can be attached from
   * outside the app — a console, a userscript, an extension — and with this,
   * so can the component-level self-descriptions.
   */
  components?: Record<string, ComponentMap>
  /** install as globalThis.tosiAgent (default true); pass a string to rename */
  global?: boolean | string
  /**
   * Auto-register the generated WebMCP tool set when the browser provides a
   * model-context host (default true — a no-op where no host exists). Pass
   * adapter options to configure, or `false` to keep the surface off the
   * browser's tool registry. NOTE: per-action tools snapshot the surface at
   * enable time — enable AFTER the UI is wired (re-enabling reconfigures).
   */
  webmcp?: boolean | WebMCPAdapterOptions
  /** audit-ledger cap (default 10,000 entries). The ledger records every
   * settled touch and surfaces are meant to be enabled once and left, so
   * it is a ring buffer; `changes()` reports `truncated: true` if a drain
   * spans dropped entries. */
  maxLog?: number
  /**
   * Silence THIS surface's posture notice (default false).
   *
   * `settings.quiet` is global and silences every advisory tosijs emits; this
   * is per-surface, for a page that enables one deliberately and does not want
   * the console line — and for tests, which want one surface quiet without
   * muting the library for every other test in the process.
   *
   * It was passed at 16 test call sites before it existed. Nothing caught that:
   * `tsconfig.json` and `tsconfig.build.json` both EXCLUDE `*.test.ts`, so no
   * lane typechecks tests, and the calls were silently accepted as excess
   * properties on a widened object. They passed only because the posture notice
   * dedupes on `lastPostureAnnounced`.
   */
  quiet?: boolean
}

/**
 * Provenance tokens for bound properties in describe() output. A bound prop
 * reads `"<current value> <arrow> <path>"` — the arrow both marks the value
 * as live and carries its direction:
 *   ⟵  state flows to the DOM only (display)
 *   ⟷  two-way (fromDOM present — a user-writable affordance)
 * Chosen as tokens unlikely to occur in real values; parsers should split on
 * ` ⟷ ` / ` ⟵ ` (spaces included). A plain value with no arrow is static.
 */
export const BOUND_TO_DOM = '⟵'
export const BOUND_TWO_WAY = '⟷'

/**
 * One wired element, flat: semantically visible facts (tag, label, text,
 * bound props, handlers) at the top; anything that can't be expressed flat
 * drops one level into `detail`.
 */
export interface AgentWiringRecord {
  tag: string
  /**
   * A stable handle on this record across `describe()` calls (tosijs#47).
   * Set on every record `describe()` returns. The index in `wiring` moves
   * whenever the list changes; the key does not. It stays the same while
   * the element exists AND is bound to the same paths, and changes when the
   * element is replaced or re-pointed at different paths, so a key never
   * follows an element to different data. In a virtual list a row keeps its
   * key while it stays on screen; one that scrolls out and back is a fresh
   * clone, with a new key. Opaque: it carries no path or position.
   */
  key?: string
  id?: string
  part?: string
  role?: string
  /** harvested from aria-label(ledby) / title / alt — the accessible NAME */
  label?: string
  /** the placeholder hint, kept distinct from label: an empty input with a
   * placeholder must never read as an input with content */
  placeholder?: string
  /** input kind when it isn't plain text (checkbox, radio, range, …) */
  type?: string
  /** live checked state for checkboxes and radios — DOM truth at map time */
  checked?: boolean
  /** the screen does not show this control's content (a password field, a
   * hidden input, a component drawing a password field in its own shadow
   * root) or the author marked it, or a region around it,
   * `data-tosi-secret`: its VALUE is never emitted, only the fact that it
   * exists and what it's bound to. A REDACTION ORDER — the renderer draws
   * `<tag> [withheld]` for it. (A light-DOM component drawing a password
   * field withholds only its bound value, and says so with `valueWithheld`:
   * its label shows.) */
  secret?: boolean
  /** some or all of this record's free text was NOT harvested, so an absent
   * `text` means "not shown", not "not there". Set on a `secret` record, and
   * on one whose text skipped a marked region inside it, where nothing about
   * the record itself is secret and `secret` is correctly unset. A lint must
   * not read an empty `text` as a missing name without checking this. */
  textWithheld?: boolean
  /** this record's VALUE was not emitted, though the rest of it was: a
   * component that draws a password field in its light DOM, or a `<select>`
   * whose options include a marked one. Its bound value reads `⟷ path`, which
   * would otherwise look like an empty field. (A `secret` record says the
   * same with `secret`, and does not carry this.) */
  valueWithheld?: boolean
  /** this element holds keyboard focus right now — where the user IS */
  focused?: boolean
  /** resolved aria-describedby text — the author's own explanation */
  description?: string
  /** present and true when the affordance is currently disabled */
  disabled?: boolean
  /** present and true when the field is required */
  required?: boolean
  /** present and true when the control's live ValidityState says invalid
   * (or aria-invalid is set) — the map reads what :invalid styles */
  invalid?: boolean
  /** a link's destination — "says X" is not "goes to Y". Links are
   * intrinsic affordances: enumerated even when nothing else wires them;
   * the renderer captions nameless links by their href and normally carries
   * href in the legend (URLs are the facts most often too long to draw)
   *
   * WITHHELD on a secret-marked element or one inside a `data-tosi-secret`
   * region (1.10.2): a reset/magic-link token lives here. Such a record
   * carries `secret: true`, `interactive: true` and no `href` at all, so a
   * renderer's caption fallback has nothing to fall back to — filed upstream.
   */
  href?: string
  /** contenteditable: surfaces AS an input field. What matters to an agent
   * is that the region EXISTS and which path feeds it — it will read and
   * write the bound state directly, not synthesize keystrokes — so the
   * record leads with existence + bindings (live text as value,
   * aria-placeholder as hint), mapped even before bindings attach */
  contentEditable?: boolean
  /** textContent — static ("foo") or bound ("foo ⟵ path") */
  text?: string
  /** event handlers by type — a path string when nameable, 'ƒ' when anonymous */
  on?: Record<string, string | string[]>
  /** a list binding rendering a collection */
  list?: { path: string; idPath?: string }
  /** the component's own self-declaration, when its class carries a
   * `static componentMap` — the element doesn't just have affordances, it
   * DESCRIBES them */
  component?: ComponentMap
  /** inline contract declared where the element was built
   * (`input({ bindValue, contract })`) — JSON-Schema-shaped; also aggregated
   * into describe().contract under the element's bound path */
  contract?: Record<string, any>
  /** page-relative geometry — the layout IS part of the semantics; zero-size
   * means "not currently visible", which is itself information */
  bounds?: { x: number; y: number; width: number; height: number }
  /** the element rides the VIEWPORT (fixed/sticky ancestry): bounds are
   * viewport coordinates, not page coordinates — screen furniture has no
   * stable page position */
  viewportFixed?: boolean
  /** structure, not affordance: headings, landmarks, and the containers of
   * wired elements — the page's information architecture, mappable and
   * filterable */
  structural?: boolean
  /** computed colors, harvested when describe({ styles: true }) */
  style?: { background: string; borderColor: string; color: string }
  /** bindings that couldn't be named as a flat prop */
  detail?: Array<{ path: string; readable: boolean; writable: boolean }>
  /** named bound props (value, checked, disabled, …): "value ⟷ path" strings */
  [boundProp: string]: unknown
}

/** the interrogable identity of an agent surface (tosijs#23) */
export interface AgentSurfaceVersion {
  /** shape-contract version — bump when describe()'s shape changes */
  surface: string
  /** the tosijs version that produced this surface */
  tosijs: string
  /** enumerable feature names — test membership, don't infer from semver */
  capabilities: string[]
}

/**
 * The SHAPE contract version. Bump on any change a consumer reading
 * describe() could notice: renamed/removed record fields, changed
 * provenance tokens, changed nesting. Additive optional fields do NOT
 * require a bump (they can't break a reader) — but DO add a capability.
 */
export const AGENT_SURFACE_VERSION = '1.0.0'

/**
 * Capabilities of this build's surface. A consumer asks
 * `agent.version.capabilities.includes('bounds')` rather than inferring
 * from a version number — the whole point of tosijs#23.
 */
export const AGENT_CAPABILITIES = [
  'describe', // the affordance map
  'read',
  'write',
  'observe',
  'call',
  'changes', // turn-based drain with a cursor
  'when', // await a state condition
  'keys', // a stable key on every wiring record
  'settled', // await quiet — with what it checked and what it cannot see
  'log', // the audit ledger
  'bounds', // per-record geometry
  'styles', // describe({ styles: true }) computed colors
  'scope', // describe({ scope: element }) hierarchy scoping
  'viewport', // describe({ view: 'viewport' }) camera mode
  'structure', // the structural tier (headings/landmarks/containers)
  'aria', // resolved accessible names, describedby, disabled/required
  'validity', // live ValidityState + required as record facts
  'contract', // declared contracts in describe().contract
  'components', // per-component self-declaration (ComponentMap)
  'webmcp', // generated WebMCP tool set (auto-registered where hosted)
  'withheld', // a record whose value alone was withheld says valueWithheld
] as const

/**
 * What `settled()` CHECKS. Each is something tosijs itself queues or starts,
 * so it can know when it is done.
 */
export const SETTLED_COVERS = [
  /** every queued observer and binding notification has been delivered
   * (bind()'s DOM updates run in that drain) */
  'state-notifications',
  /** no state changed for `quietMs` */
  'state-quiet',
  /** no Component render is queued */
  'component-renders',
  /** every promise returned by an action started through THIS surface's
   * call() has settled, resolved or rejected */
  'agent-calls',
] as const

/**
 * What `settled()` CANNOT see. Reported on every result, settled or not,
 * because each is true of every result: a `settled: true` says nothing
 * about any of these.
 */
export const SETTLED_NOT_COVERED = [
  /** requests in flight: a response can land a millisecond after settled */
  'network',
  /** setTimeout, setInterval and animation-frame loops outside tosijs */
  'timers',
  /** async work tosijs did not start — including work an action starts
   * without returning its promise */
  'external-async',
  /** a bindList's throttled DOM update: it changes the DOM, not state */
  'list-throttle',
  /** share() and sync() outbound queues */
  'share-sync',
  /** DOM changed outside tosijs bindings, CSS transitions and animations,
   * and paint */
  'unbound-dom',
] as const

export type SettledCoverage = (typeof SETTLED_COVERS)[number]

export interface AgentSettled {
  /** true: when it resolved, nothing in `covers` was pending and no
   * visible state had changed for `quietMs`. A statement about that
   * instant, not about the app, and not about the future. */
  settled: boolean
  /** present when `settled` is false */
  reason?: 'timeout'
  /** how long the call waited */
  waitedMs: number
  /** the quiet window that was required */
  quietMs: number
  /** what was checked — the ONLY things `settled: true` vouches for */
  covers: SettledCoverage[]
  /** what was not, and could not be */
  notCovered: string[]
  /** on a timeout: what was still pending when the time ran out */
  pending?: {
    notifications: boolean
    renders: number
    calls: number
    /** ms since visible state last changed */
    changedMsAgo: number
  }
}

export interface AgentDescription {
  /** the surface's identity — travels WITH the map, so a serialized
   * description is self-describing wherever it lands (tosijs#23) */
  version: AgentSurfaceVersion
  roots: Record<string, string>
  wiring: AgentWiringRecord[]
  actions: string[]
  /** 'closed' (the default since 1.9.0: nothing is exposed until you say so),
   * 'manifest' (the declared roots/actions), or 'all' (everything,
   * deliberately). Renamed from 'read-only'/'introspection' when the default
   * stopped exposing the whole registry — the old names described a posture
   * that no longer exists. */
  exposure: 'closed' | 'manifest' | 'all'
  /** whether `write()` can land at all. Orthogonal to `exposure`, because a
   * manifest scopes what may be SEEN: `expose: { roots }` is readable but
   * not writable until it says `write: true`. Read this rather than
   * inferring writability from the posture name. */
  writable: boolean
  /** what's LEGAL, per root — present when the manifest declares a contract */
  contract?: Record<string, any>
}

export interface AgentChange {
  path: string
  value: any
}

export interface AgentLogEntry {
  seq: number
  path: string
  /** synthetic audit notes (e.g. when() arming/resolution) — not state touches */
  note?: string
}

/**
 * Why the SURFACE refused, as a tag rather than as prose.
 *
 * `exerciseContract()` has to tell "the surface refused this write before any
 * contract ran" (inconclusive) from "the contract rejected it" (a pass), and
 * it did so by substring-matching the error message. That is a coupling
 * between a security gate and its own wording, and it broke exactly as you
 * would expect: 1.9.0 rewrote every refusal message, and by the re-review ALL
 * THREE substrings were unreachable while the one refusal that does fire —
 * "is callable, not writable" — matched none of them, so a contract suite of
 * nothing but `$counterexamples` returned `{ passed: 2, failed: 0 }`,
 * byte-identical to a genuinely validated run, in a public API consumers run
 * in their own CI.
 */
export type AgentRefusalKind =
  /** the path or action is not exposed by this surface's manifest */
  | 'scope'
  /** the surface does not permit this verb (no write: true, or exposes nothing) */
  | 'mutability'
  /** the action/data boundary: write() to an action, or call() on a non-function */
  | 'callable'
  /** the argument is not a path or a proxy carrying one */
  | 'path'
  /** the surface has been disabled */
  | 'revoked'

/** an Error carrying why the surface refused; `kind` survives message edits */
export interface AgentRefusalError extends Error {
  tosiRefusal: AgentRefusalKind
}

export const isAgentRefusal = (e: unknown): e is AgentRefusalError =>
  e instanceof Error && typeof (e as any).tosiRefusal === 'string'

const refuse = (kind: AgentRefusalKind, message: string): AgentRefusalError => {
  const error = new Error(message) as AgentRefusalError
  error.tosiRefusal = kind
  return error
}

/**
 * A path, or the thing that lives at it.
 *
 * Every verb and every manifest entry takes either — `agent.read('app.cart')`
 * and `agent.read(app.cart)` mean the same thing, because a tosijs proxy
 * already carries its own path and nobody should have to spell it twice.
 *
 * Hand-written paths are a transcription problem: they duplicate a fact the
 * proxy knows, they don't move when you rename a root, and nothing checks
 * them. This is the fix — but note what it does NOT fix, because a real
 * session confused the two. A **wrong string** is still just a wrong string;
 * only the proxy form is checked, and only because it isn't a string at all.
 */
export type AgentPathRef = string | BoxedScalar<any> | TosiProps<any>
// NOT `BoxedProxy<any>` — `any` distributes through its conditional and a
// union containing `any` IS `any`, so both these types silently became `any`
// and every verb stopped checking its argument. The identical mistake was made
// in `ElementPart` in the same release and caught by review; this is the
// second address. `TosiProps<any>` covers object and array proxies without the
// conditional.

/**
 * What `observe()` accepts: a path or proxy, or — under `expose: 'all'` only
 * — a pattern matching many paths, which the underlying observer has always
 * supported and which the map's own "redraw on any change" examples use.
 */
export type AgentObserveRef =
  | AgentPathRef
  | RegExp
  | ((path: string) => boolean)

/**
 * Resolve a path-or-proxy to a path, and REFUSE anything else.
 *
 * The refusal is the point. Passing a non-proxy object used to reach
 * `String(value)` — so `expose: { roots: [{}] }` declared a root literally
 * named `"[object Object]"`, matched nothing, and every subsequent read was
 * refused for being out of scope. The manifest was the broken thing and the
 * error pointed at the reader: exactly the failure mode where you debug the
 * wrong end for an hour. Fail where the mistake is.
 */
const toPath = (ref: AgentPathRef, where: string): string => {
  if (typeof ref === 'string') return ref
  const path = tosiPath(ref)
  if (typeof path === 'string' && path !== '') return path
  const got =
    ref === null
      ? 'null'
      : Array.isArray(ref)
      ? 'a raw array'
      : typeof ref === 'object'
      ? 'a plain object'
      : typeof ref
  throw refuse(
    'path',
    `agent interface: ${where} takes a path string ("app.cart") or a tosijs ` +
      `proxy that knows its own path (what tosi() handed you) — got ${got}, ` +
      `which carries none. A raw value read OUT of the state tree is not a ` +
      `proxy: pass \`app.cart\`, not \`app.cart.value\` or a spread copy.`
  )
}

export interface AgentInterface {
  /**
   * `scope` limits the wiring walk to one element's SUBTREE — hierarchy
   * scoping ("this part of the app"), stable regardless of how big the
   * subtree renders. Contrast schematicSVG's `within` rect, which is
   * REGIONAL ("this area of the page") and includes whatever overlaps it.
   */
  describe: (options?: {
    styles?: boolean
    scope?: Element
    /** include the structural tier (headings/landmarks/containers) —
     * default true; pass false for affordances only */
    structure?: boolean
    /** 'page' (default): every record, true unrolled-document coordinates —
     * the atlas. 'viewport': only what is VISIBLE right now, in screen
     * coordinates — the camera. Users see the viewport; pages are designed
     * to be legible in that frame, and so is its map. */
    view?: 'page' | 'viewport'
  }) => AgentDescription
  read: (path: AgentPathRef) => any
  write: (path: AgentPathRef, value: any) => void
  observe: (
    path: AgentObserveRef,
    callback: (path: string) => void
  ) => () => void
  call: (actionPath: AgentPathRef, ...args: any[]) => any
  changes: (since?: number) => {
    cursor: number
    changes: AgentChange[]
    /** present and true when the drain reached past entries the ring
     * buffer had already dropped — you did not see everything */
    truncated?: boolean
  }
  /**
   * Await a state CONDITION, not a change: resolves (with the satisfying
   * value) as soon as the value at `path` satisfies `predicate` — immediately
   * if it already does. The episodic agent's missing middle: name the world
   * you're waiting for and spend no inference until it arrives. The wait is
   * audit-logged. No built-in timeout — Promise.race one in if you need it.
   */
  when: (path: AgentPathRef, predicate: (value: any) => boolean) => Promise<any>
  /**
   * Await QUIET when you don't know what you're waiting for. (When you do,
   * use `when()`: it is exact.)
   *
   * Resolves `{ settled: true }` once nothing tosijs knows about is pending —
   * queued notifications, queued Component renders, promises returned by
   * actions started through this surface's `call()` — and no state this
   * surface can see has changed for `quietMs` (default 50). Resolves
   * `{ settled: false, reason: 'timeout', pending }` if that does not happen
   * within `timeout` (default 5000). It does not reject on a timeout; it
   * rejects only if the surface is revoked, or for bad options.
   *
   * **What `settled: true` does NOT mean**: that the app is idle, that data
   * has loaded, that a request has finished, that the screen has painted, or
   * that nothing will change a millisecond later. Every result lists what it
   * could not see in `notCovered`; pass that list on to whoever trusts the
   * answer. See *settled* in the agent docs.
   */
  settled: (options?: {
    timeout?: number
    quietMs?: number
  }) => Promise<AgentSettled>
  log: () => AgentLogEntry[]
  disable: () => void
  /**
   * What this surface IS, so consumers can ask instead of assume
   * (tosijs#23, raised by haltija after a shape mismatch rendered a
   * confident blank).
   *
   * - `surface` — the SHAPE contract version, bumped when the record/map
   *   shape changes in a way a consumer could notice. Independent of the
   *   library version: shape stability is the thing being promised.
   * - `tosijs` — the library version, for provenance.
   * - `capabilities` — enumerable feature names. Test membership rather
   *   than inferring from a version number.
   */
  version: AgentSurfaceVersion
  /** names of the WebMCP tools auto-registered at enable time — set only
   * when a model-context host was present (feature-detect by presence) */
  webmcp?: { tools: string[] }
}

// a path is "under" a root if it IS the root or extends it by a segment
// (the segment-boundary rule lives in path-listener as extendsPath — one
// helper, every site. A second implementation here would be a second thing
// to keep true, and this one guards what a production manifest may read
// and write.)

// values leave the surface as plain serializable data — proxies unwrapped,
// functions elided (they are actions, addressed by path, not data)
const serialize = (value: any): any => {
  const raw = tosiValue(value)
  if (raw === undefined || typeof raw === 'function') return undefined
  try {
    return JSON.parse(JSON.stringify(raw))
  } catch (_e) {
    return undefined
  }
}

// measure an element in TRUE DOCUMENT coordinates: accumulate every
// ancestor's scroll (apps commonly scroll an inner container, not the
// window; the walk reaches <html>, whose scrollTop IS the window scroll).
// Fixed/sticky elements ride the viewport: they keep viewport coordinates
// and are flagged, because screen furniture has no stable page position.
const measureBounds = (
  el: Element,
  viewportView = false
): {
  bounds: NonNullable<AgentWiringRecord['bounds']>
  fixed: boolean
} | null => {
  const rect = (el as HTMLElement).getBoundingClientRect?.()
  if (rect == null) return null
  // FINITE NUMBERS OR NOTHING. A conforming DOM always returns finite
  // numbers; a shim or polyfill may not, and Math.round(NaN) is NaN. The
  // record format promises numbers to every consumer — tosijs-floorplan 0.5.1
  // stops drawing anything else, after a string x reached an SVG attribute
  // (tosijs #2755) — so unmeasurable geometry is treated like no rect at all.
  if (
    ![rect.x, rect.y, rect.width, rect.height].every((n) => Number.isFinite(n))
  ) {
    return null
  }
  if (viewportView) {
    // the camera: screen coordinates, and only what the screen shows
    const vw = (globalThis as any).innerWidth ?? 0
    const vh = (globalThis as any).innerHeight ?? 0
    const onScreen =
      rect.x < vw &&
      rect.y < vh &&
      rect.x + rect.width > 0 &&
      rect.y + rect.height > 0
    if (!onScreen) return null
    return {
      bounds: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      fixed: false, // everything is viewport-anchored in this view
    }
  }
  let fixed = false
  if (typeof (globalThis as any).getComputedStyle === 'function') {
    let probe: Element | null = el
    for (let hop = 0; probe != null && hop < 12; hop++) {
      const position = (globalThis as any).getComputedStyle(probe).position
      if (position === 'fixed' || position === 'sticky') {
        fixed = true
        break
      }
      probe = probe.parentElement
    }
  }
  let scrollX = 0
  let scrollY = 0
  if (!fixed) {
    let ancestor: Element | null = el.parentElement
    while (ancestor != null) {
      scrollX += (ancestor as HTMLElement).scrollLeft ?? 0
      scrollY += (ancestor as HTMLElement).scrollTop ?? 0
      ancestor = ancestor.parentElement
    }
  }
  // a non-numeric scrollLeft/scrollTop (a custom element can define its own)
  // would make these non-finite too
  if (!Number.isFinite(scrollX) || !Number.isFinite(scrollY)) {
    scrollX = 0
    scrollY = 0
  }
  return {
    bounds: {
      x: Math.round(rect.x + scrollX),
      y: Math.round(rect.y + scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    fixed,
  }
}

/*
 * WHAT `describe()` WITHHOLDS: what the screen does not show.
 *
 * The agent surface is a user interface, not a security layer (DECISIONS.md,
 * 2026-12-05). A password field shows dots, so its record carries no value,
 * and a region the author marks `data-tosi-secret` stays out of the
 * description. Both are decided by asking the ELEMENT. Nothing here learns
 * paths: state read through read(), changes() and when() is returned as it is.
 */

/**
 * Is this element, or an ancestor of it, marked `data-tosi-secret`? Across
 * shadow boundaries, so `describe({ scope })` inside a marked host's shadow
 * root still sees the host's marker.
 */
const inMarkedRegion = (el: Element): boolean =>
  closestAcrossShadow(el, '[data-tosi-secret]') != null

/**
 * Is this element a control whose content the screen does not show? A
 * password field, a hidden input (it shows nothing), an element the author
 * marked, or a component whose OWN shadow root draws a password field: such a
 * component carries its value binding on its host, so the host is the record
 * that must not print it, and nothing else of the host shows either.
 */
const isSecretControl = (el: Element): boolean => {
  if (el.hasAttribute?.('data-tosi-secret')) return true
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type
    return type === 'password' || type === 'hidden'
  }
  const shadow = (el as any).shadowRoot as ShadowRoot | null | undefined
  return shadow?.querySelector?.('input[type="password"]') != null
}

/**
 * Does this element carry a VALUE the screen does not show, though the rest
 * of it shows? A precaution against copying a typed password into a
 * description by accident, not protection (DECISIONS.md). Decided once, and
 * asked by every value harvest (a bound value, an unbound control's live
 * value, a contenteditable's text), because two sites asking two questions
 * is how a marked option leaked in 1.10.2 and again in 1.11.0's first cut
 * (review F-B):
 *   - a custom element with a password field anywhere in its own LIGHT DOM,
 *     the default component mode (tosijs-ui's `<tosi-field type="password">`,
 *     and `<tosi-form>`, whose two-way value is an object holding the
 *     password): its value binding sits on the host, as for a shadow host,
 *     but its label and other text are on screen, so only the value is
 *     withheld (1.11.0 review B1). Deliberately broad, slotted content
 *     included: the cost is that a tabs container with a login pane
 *     withholds its tab value too, which fails toward withholding;
 *   - a `<select>` whose options include a marked one: its value would be
 *     that option's.
 * Not covered: a plain `div` or `form` bound over a password field (typing
 * never reaches state through its own binding); a nested component's shadow
 * root (that component masks its own host); a value fed through a prop not
 * named `value`; a customized built-in (no `-` in its tag). Mark those
 * `data-tosi-secret`.
 */
// `secret` is isSecretControl(el) || inMarkedRegion(el), which describe()
// has already asked (as record.secret) by the time it asks this
const withholdsValue = (el: Element, secret: boolean): boolean =>
  secret ||
  (el.tagName.includes('-') &&
    el.querySelector?.('input[type="password"]') != null) ||
  (el.tagName === 'SELECT' && el.querySelector?.('[data-tosi-secret]') != null)

/**
 * The text a person sees in this element: its text nodes, skipping
 * `aria-hidden` subtrees (assistive tech skips them too) and marked regions.
 * `withheld` says a marked region was skipped, so a missing or partial text
 * reads as withheld rather than absent.
 *
 * An input's value is not a text node, and a shadow root is not walked (as
 * with `textContent`), so a wrapper never picks up a child control's value: a
 * button holding "Sign in" and a hidden input reads "Sign in", and a label
 * wrapping a password field still names it. Gathering stops once `max`
 * characters are in.
 */
const visibleText = (
  node: Element,
  max = Infinity
): { text: string; withheld: boolean } => {
  let text = ''
  let withheld = false
  const visit = (parent: Node): void => {
    for (
      let child = parent.firstChild;
      child != null && text.length <= max;
      child = child.nextSibling
    ) {
      if (child.nodeType === 3) {
        const chunk = child.nodeValue ?? ''
        // leading whitespace does not count toward `max`
        text += text === '' ? chunk.trimStart() : chunk
      } else if (child.nodeType === 1) {
        const el = child as Element
        if (el.hasAttribute('data-tosi-secret')) withheld = true
        else if (el.getAttribute('aria-hidden') !== 'true') visit(el)
      }
    }
  }
  visit(node)
  return { text: text.trim(), withheld }
}

// the join: the element's own semantic self-description, harvested from
// attributes the developer wrote for humans and a11y. An id reference can
// point anywhere in the document, so the TARGET is asked whether it sits in a
// marked region, not the element that points at it (re-review M-2).
const referencedText = (el: Element, attr: string): string | null => {
  const ids = el.getAttribute(attr)
  if (!ids) return null
  const text = ids
    .split(/\s+/)
    .map((id) => {
      const target = el.ownerDocument?.getElementById(id)
      if (target == null || inMarkedRegion(target)) return undefined
      return visibleText(target).text
    })
    .filter(Boolean)
    .join(' ')
  return text || null
}

// a form control's <label> — wrapping, or associated via for="id" — names
// it, exactly as the accessible-name algorithm says (the kitchen-sink
// lesson: real HTML names controls with <label>, not aria-label)
const associatedLabel = (el: Element): string | undefined => {
  const tag = el.tagName
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
    return undefined
  }
  let labelEl: Element | null = el.closest?.('label') ?? null
  if (labelEl == null && el.id) {
    // an id is author data, and it was interpolated RAW into a selector: one
    // element with a `"` or `]` in its id threw, and because describeElement
    // is called bare, the exception blinded the entire map — describe(), the
    // audit and the schematic all went dark at once (SEC-10)
    const escaped = (globalThis as any).CSS?.escape
      ? (globalThis as any).CSS.escape(el.id)
      : el.id.replace(/["\\\]]/g, '\\$&')
    try {
      labelEl =
        el.ownerDocument?.querySelector?.(`label[for="${escaped}"]`) ?? null
    } catch (_e) {
      labelEl = null // a shim without CSS.escape and an exotic id: no label
    }
  }
  // a label inside a marked region is part of what the author withheld; a
  // label that merely WRAPS a password field is not: it names the field
  if (labelEl == null || inMarkedRegion(labelEl)) return undefined
  const text = visibleText(labelEl, 60).text.slice(0, 60)
  return text || undefined
}

/*
 * RECORD KEYS (tosijs#47). One per element, kept beside the signature of what
 * the element is bound to: same element and same bindings → same key; a new
 * element, or an element re-pointed at other paths, → a new key. (ListBinding
 * does not re-point rows: it replaces them. The signature is a defence against
 * anything that does, so a key cannot follow an element to different data.) Module-level, so a key
 * survives re-renders elsewhere and a re-enabled surface; WeakMap, so it
 * never keeps a removed element alive.
 */
const recordKeys = new WeakMap<Element, { signature: string; key: string }>()
let recordKeySeq = 0
const keyFor = (el: Element): string => {
  const signature = bindingPathsOf(el).join('\n')
  const known = recordKeys.get(el)
  if (known != null && known.signature === signature) return known.key
  const key = `k${(++recordKeySeq).toString(36)}`
  recordKeys.set(el, { signature, key })
  return key
}

/** every record describe() returns goes out through here — the one place
 * keys are assigned, so no push site can forget */
const withKey = (el: Element, record: AgentWiringRecord): AgentWiringRecord => {
  record.key = keyFor(el)
  return record
}

/** the data-binding paths an element carries, or `[]` */
const bindingPathsOf = (el: Element): string[] => {
  try {
    const { dataBindings } = getElementBindings(el)
    if (dataBindings == null) return []
    return dataBindings.map((b: any) => b.path).filter((p: any) => p != null)
  } catch {
    return [] // a key signature, nothing more: no bindings, no paths
  }
}

const describeElement = (el: Element): AgentWiringRecord => {
  const record: AgentWiringRecord = {
    tag: el.tagName.toLowerCase(),
  }
  if (el.id) record.id = el.id
  const part = el.getAttribute('part')
  if (part) record.part = part
  const role = el.getAttribute('role')
  if (role) record.role = role
  /*
   * DECIDED ONCE, FROM THE ELEMENT, BEFORE ANY CONTENT-BEARING ATTRIBUTE IS
   * READ. A secret control, or anything inside a `data-tosi-secret` region,
   * keeps its tag, role, name, bound path and geometry, and carries
   * `secret: true` so suppression never reads as absence. Every content
   * attribute below asks this one answer: a reset-link token in an `href`
   * once travelled beside a correctly withheld `text` on the same record
   * (1.10.2).
   */
  const secretHere = isSecretControl(el) || inMarkedRegion(el)
  if (secretHere) record.secret = true
  // the accessible-name algorithm, abridged: what a screen reader would say.
  // placeholder is deliberately NOT folded in — it's a hint, not a name, and
  // conflating them makes an empty input read like it has content
  //
  // A NAME SURVIVES SECRECY, CONTENT DOES NOT. `aria-label` is authored to be
  // announced, and dropping it would make every secret control anonymous to
  // assistive tech and to the audit. `title`/`alt` are free-text fallbacks far
  // likelier to carry incidental content, so a secret record withholds them.
  const label =
    el.getAttribute('aria-label') ||
    referencedText(el, 'aria-labelledby') ||
    associatedLabel(el) ||
    (secretHere ? null : el.getAttribute('title') || el.getAttribute('alt'))
  if (label) record.label = label
  const placeholder =
    el.getAttribute('placeholder') || el.getAttribute('aria-placeholder')
  if (placeholder && !secretHere) record.placeholder = placeholder
  // a link IS an affordance — its destination is a fact of the map, EXCEPT
  // where the destination is what was withheld (a reset/magic-link token)
  const href = el.getAttribute?.('href')
  if (href && !secretHere) record.href = href
  // A REDACTED LINK IS STILL A LINK. `interactive` is the producer's own
  // affordance assertion (floorplan's channel for "this acts, you cannot see
  // why"), so `auditAccessibility` still sees the affordance while the
  // destination stays withheld.
  if (href && secretHere) record.interactive = true
  // contenteditable IS an input field — an affordance in itself, whatever
  // custom bindings ride it (and they usually do)
  const editableAttr = el.getAttribute?.('contenteditable')
  if (
    (el as any).isContentEditable === true ||
    editableAttr === '' ||
    editableAttr === 'true' ||
    editableAttr === 'plaintext-only'
  ) {
    record.contentEditable = true
  }
  // where the user IS: keyboard focus is part of the scene
  if ((globalThis as any).document?.activeElement === el) {
    record.focused = true
  }
  // form controls: the control's kind and LIVE state are facts of the map.
  // Whether a secret-marked toggle is on is exactly what its marking withholds.
  if (record.tag === 'input') {
    const type = (el as any).type || 'text'
    if (type !== 'text') record.type = type
    if ((type === 'checkbox' || type === 'radio') && !secretHere) {
      record.checked = (el as any).checked === true
    }
  }
  // a description is content, not a name: a secret record withholds it
  const description = secretHere
    ? null
    : referencedText(el, 'aria-describedby') ||
      el.getAttribute('aria-description')
  if (description) record.description = description
  // `:disabled` as well as the property: a control in a disabled fieldset is
  // disabled, and its own `disabled` stays false (#6112)
  if (
    (el as any).disabled === true ||
    el.matches(':disabled') ||
    el.getAttribute('aria-disabled') === 'true'
  ) {
    record.disabled = true
  }
  if (
    (el as any).required === true ||
    el.getAttribute('aria-required') === 'true'
  ) {
    record.required = true
  }
  // live validity — the same truth :invalid styling and screen readers get:
  // the platform's ValidityState (native controls AND form-associated
  // components via ElementInternals) or an explicit aria-invalid
  if (
    el.getAttribute('aria-invalid') === 'true' ||
    ((el as any).willValidate === true && (el as any).validity?.valid === false)
  ) {
    record.invalid = true
  }
  return record
}

// The one path an element's inline contract governs: its two-way binding's
// (the value a person edits), else its first. describe() and write() both ask
// this. write() asked "is the path ANY of the element's bindings", so a
// contract beside bindValue also gated the bindText path, which describe()
// never showed as contracted (#5447).
const inlineContractPath = (
  dataBindings: any[] | undefined,
  inScope: (path: string) => boolean
): string | undefined => {
  let first: string | undefined
  for (const b of dataBindings ?? []) {
    if (!inScope(b.path)) continue
    if (b.binding.fromDOM != null) return b.path
    first ??= b.path
  }
  return first
}

// resolve the inline contract governing a path, if any element declares one:
// scanned from the live bound elements at write time — deliberately NOT a
// path→element index (virtual lists thrash those; the DOM is the registry)
const inlineSchemaFor = (
  path: string,
  inScope: (path: string) => boolean
): Record<string, any> | undefined => {
  // the common case, answered without touching the DOM: no element on this
  // page has ever declared an inline contract, so there is nothing to find
  if (!anyInlineContracts()) return undefined
  const doc = (globalThis as any).document
  if (doc?.getElementsByClassName == null) return undefined
  for (const el of Array.from(
    doc.getElementsByClassName(BOUND_CLASS)
  ) as Element[]) {
    const schema = elementContract(el)
    if (schema == null) continue
    const { dataBindings } = getElementBindings(el)
    if (inlineContractPath(dataBindings, inScope) === path) return schema
  }
  return undefined
}

// aria-hidden means invisible to assistive tech — and the agent reads the
// page the way assistive tech does. Hidden is hidden, however deep (a modal's
// background is often more than a dozen levels) and across a shadow root
// (describe({ scope }) inside an aria-hidden host). It used to stop after 12
// ancestors and at the shadow boundary (1.11.0 re-review).
const ariaHidden = (el: Element): boolean =>
  closestAcrossShadow(el, '[aria-hidden="true"]') != null

/**
 * Neutralize provenance tokens inside DATA. The arrows are structure, not
 * content: an attacker-controlled string containing ` ⟷ ` forged one, and
 * every consumer believed it — the schematic truncated the shown value at
 * the fake arrow and decided editability by `includes(BOUND_TWO_WAY)`, so a
 * plain string could DRAW itself a false affordance, and the audit reported
 * on it (SEC-8). Fixed here at the source, which fixes every consumer at
 * once; the replacement character is visually honest about what happened.
 */
const stripArrows = (text: string): string =>
  text.includes(BOUND_TWO_WAY) || text.includes(BOUND_TO_DOM)
    ? text.split(BOUND_TWO_WAY).join('<->').split(BOUND_TO_DOM).join('<-')
    : text

/**
 * What the screen shows of an element's text, minus marked regions; a secret
 * record shows none, and says so. One function, because the wiring tier and
 * the structural tier must answer it the same way (review B-2), and
 * stripArrows because data must not forge a provenance arrow (SEC-8).
 */
const harvestText = (
  record: AgentWiringRecord,
  el: Element,
  max: number
): void => {
  if (record.secret === true) {
    record.textWithheld = true
    return
  }
  const visible = visibleText(el, max)
  const text = stripArrows(visible.text).slice(0, max)
  if (text) record.text = text
  if (visible.withheld) record.textWithheld = true
}

// "value ⟷ path" — current value plus provenance in one parseable string. A
// secret record prints the arrow and the path, never the value: the path is
// useful to an agent, the content is what the screen does not show.
const boundValue = (path: string, twoWay: boolean, secret = false): string => {
  const arrow = twoWay ? BOUND_TWO_WAY : BOUND_TO_DOM
  if (secret) return `${arrow} ${path}`
  const raw = serialize(xin[path])
  const shown =
    raw === undefined ? '' : typeof raw === 'string' ? raw : JSON.stringify(raw)
  return shown ? `${stripArrows(shown)} ${arrow} ${path}` : `${arrow} ${path}`
}

// name a binding by identity: the shared bindings collection first, then the
// element-prop binding cache; textContent surfaces under the friendlier `text`
const bindingName = (binding: any): string | undefined => {
  for (const key of Object.keys(bindings)) {
    if ((bindings as any)[key] === binding) return key
  }
  const propKey = propBindingKey(binding)
  return propKey === 'textContent' ? 'text' : propKey
}

/** the posture last announced — notices fire on CHANGE, not once per process */
let lastPostureAnnounced: string | undefined

/**
 * Reset the once-per-process posture notices (testing only). Without this
 * the `expose: 'all'` consent warning could not be asserted — the latch is
 * spent by the first surface any test creates, so the assertion had to be
 * written as "…or no warnings at all", which can never fail. That warning
 * is the only signal that every state root is writable through a global.
 */
export function _resetPostureNotices(): void {
  lastPostureAnnounced = undefined
}
let active: AgentInterface | undefined

export function enableAgentInterface(
  options: AgentInterfaceOptions = {}
): AgentInterface {
  // re-enabling reconfigures: tear down the previous surface first
  if (active != null) active.disable()

  const {
    expose,
    components,
    global = true,
    webmcp = true,
    quiet = false,
  } = options
  let webmcpRegistration:
    | { tools: string[]; unregister: () => void }
    | undefined
  // THE POSTURE (1.9.0). Three modes, and the default is EMPTY:
  //
  //   enableAgentInterface()                    nothing is exposed
  //   enableAgentInterface({ expose: {roots} }) manifest — the production shape
  //   enableAgentInterface({ expose: 'all' })   everything, deliberately
  //
  // This has taken two goes to get right. 1.8.0 narrowed a default that meant
  // read, write AND call over the entire registry, on a global any script on
  // the page shares, with an unvalidated `tosi_write` auto-published to the
  // browser's tool registry — but it kept "the part that only LOOKS", on the
  // reasoning that a map of the app is the point and looking is harmless.
  //
  // Looking was not harmless, and the default WAS the defect: an interface
  // nobody declared is one nobody should depend on. Say nothing, see nothing.
  const exposeAll = expose === 'all'
  const manifest =
    typeof expose === 'object' && expose !== null ? expose : undefined
  // resolved ONCE, at enable time, so a bad entry fails while you are still
  // looking at the manifest — not later, from a read that names the wrong file
  const roots = manifest?.roots?.map((ref) => toPath(ref, 'expose.roots'))
  const exposedActions = manifest?.actions?.map((ref) =>
    toPath(ref, 'expose.actions')
  )
  const contract = manifest?.contract
  // contracted roots (the describe() keys) are read ONCE at enable time so
  // sub-path writes can be routed to a whole-root proposal
  const contractRoots =
    contract?.describe != null ? Object.keys(contract.describe()) : []
  /**
   * Is this path already governed by top-level curation?
   *
   * Two callers must agree on this and only this: `describe()`, which drops
   * superseded inline schemas so THE MAP DOES NOT ADVERTISE WHAT `write()`
   * WILL NOT ENFORCE, and `write()`, which skips inline checking under a
   * curated root. They were two copies of one expression sitting either side
   * of a comment calling their disagreement "the worst possible defect" — so
   * now there is one expression.
   */
  const supersededByCuration = (path: string): boolean =>
    contract != null && contractRoots.some((root) => extendsPath(root, path))

  const manifestMode = manifest != null
  /**
   * IS AN ALLOWLIST IN FORCE? (1.9.0 — this replaced `manifestMode` at every
   * scope gate.)
   *
   * The ladder: say nothing and see nothing; declare roots and see those; ask
   * for `'all'` and own it.
   *
   * Gating on `manifestMode` would have been the bug again: "no manifest"
   * stopped meaning "no scoping" here, so any gate still asking that question
   * would spill in the new default exactly as before.
   */
  const scoped = !exposeAll
  /** nothing declared and nothing demanded: the surface describes an empty app */
  const closed = !manifestMode && !exposeAll
  // A MANIFEST SCOPES SIGHT, NOT REACH. `expose: { roots }` used to confer
  // writes over those roots as a side effect of narrowing reads, which made
  // the safest-sounding posture the most permissive one available and left
  // "scoped reads, no writes" inexpressible (1.8.0 security pass, SEC-7).
  // Writes now need saying so — `write: true`, or `expose: 'all'`.
  const writesAllowed = exposeAll || (manifestMode && manifest?.write === true)
  const callsAllowed = exposeAll || manifestMode

  // ANNOUNCE EVERY TRANSITION, not just the first one. These were
  // once-per-process latches, so the documented dev workflow — open it up,
  // narrow it to a manifest, open it up again — announced full access ONCE
  // and stayed silent through every later widening (SEC-14). Latching on the
  // posture keeps repeated identical enables quiet while making each change
  // of posture speak.
  const posture = exposeAll ? 'all' : manifestMode ? 'manifest' : 'closed'
  const announce =
    posture !== lastPostureAnnounced && settings.quiet !== true && !quiet
  if (announce) lastPostureAnnounced = posture
  if (closed && announce) {
    // NOT a warning: exposing nothing is the correct, safe outcome. It is
    // announced because it is also almost certainly not what the caller
    // wanted, and an empty map with no explanation reads as a broken library.
    console.info(
      'tosijs agent: nothing is exposed. describe() reports an empty app and ' +
        'read/observe/changes/when refuse every path, because no manifest was ' +
        "declared. Pass expose: 'all' while developing, or " +
        'expose: { roots, actions } to declare what an agent may see.'
    )
  }
  if (exposeAll && announce) {
    console.warn(
      "tosijs agent: expose: 'all' — every state root is readable, WRITABLE " +
        'and callable through globalThis.tosiAgent, which any script on this ' +
        'page can reach, and writable through tosi_write where the browser ' +
        'provides a WebMCP host (webmcp: false opts out). Intended for ' +
        'development. Production posture is expose: { roots, actions } with ' +
        'a contract.'
    )
  }

  let disabled = false

  /**
   * A REVOKED SURFACE REFUSES.
   *
   * `disable()` used to tear down everything AROUND the surface — observers,
   * pending `when()`s, the WebMCP registration, the global — and leave the
   * verbs working on the handle the caller already had. So revocation revoked
   * the discovery of the capability, not the capability: anyone holding the
   * object returned by `enableAgentInterface()` could still read, write and
   * call, forever, including after a re-enable had narrowed the manifest.
   * `enableAgentInterface()` auto-disables the previous surface, so tightening
   * a posture at runtime left the OLD, wider one fully usable.
   *
   * The WebMCP delegate already got this right and its comment already said
   * so out loud — "Disabled means REFUSED, and dead surfaces get to be
   * garbage" — but only the delegate consulted `active`. This makes the
   * statement true of the surface itself.
   */
  const assertLive = (verb: string): void => {
    if (!disabled) return
    throw refuse(
      'revoked',
      `agent interface: ${verb}() refused — this surface has been disabled. ` +
        'Disabling revokes the capability, not just the global: get a fresh ' +
        'surface from enableAgentInterface() (or globalThis.tosiAgent) ' +
        'rather than holding one across a reconfigure.'
    )
  }
  let myGlobalName: string | undefined
  const surfaceVersion: AgentSurfaceVersion = {
    surface: AGENT_SURFACE_VERSION,
    tosijs: version,
    capabilities: [...AGENT_CAPABILITIES],
  }

  const inScope = (path: string): boolean =>
    !scoped ||
    (roots ?? []).some((root) => extendsPath(root, path)) ||
    (exposedActions ?? []).some((action) => extendsPath(action, path))

  // writes are gated on declared ROOTS only: a declared action is callable,
  // not writable — otherwise `actions: ['app.checkout']` would let an agent
  // REPLACE app.checkout (a function) with agent-supplied data.
  //
  // Consulting the roots alone did not actually achieve that, because an
  // action normally LIVES under a declared root: with
  // `{ roots: ['app'], actions: ['app.checkout'] }`,
  // `write('app.checkout', 'x')` disabled the action and `write('app', {})`
  // wiped every one of them (SEC-9). So a write is refused when it lands ON
  // a declared action, UNDER one, or on an ancestor that CONTAINS one.
  const hitsDeclaredAction = (path: string): boolean =>
    (exposedActions ?? []).some((action) => overlapsPath(action, path))
  const writable = (path: string): boolean =>
    !hitsDeclaredAction(path) &&
    (!scoped || (roots ?? []).some((root) => extendsPath(root, path)))

  const assertScope = (path: string): void => {
    if (!inScope(path)) {
      throw refuse(
        'scope',
        closed
          ? `agent interface: "${path}" is not exposed — this surface ` +
              "declares no manifest, so nothing is. Pass expose: 'all' while " +
              'developing, or expose: { roots } to declare what may be read.'
          : `agent interface: "${path}" is not exposed (manifest mode)`
      )
    }
  }

  /** the verbs that CHANGE things need consent; looking does not */
  const assertMutable = (verb: string, path: string): void => {
    const allowed = verb === 'call' ? callsAllowed : writesAllowed
    if (allowed) return
    if (closed) {
      throw refuse(
        'mutability',
        `agent interface: ${verb}("${path}") refused — this surface exposes ` +
          `nothing. Declare expose: { roots${
            verb === 'call' ? ', actions' : ''
          }${verb === 'write' ? ', write: true' : ''} } to allow it, or ` +
          "expose: 'all' while developing."
      )
    }
    throw refuse(
      'mutability',
      `agent interface: ${verb}("${path}") refused — this manifest exposes ` +
        'its roots for reading only. Add write: true to the manifest to ' +
        "allow writes, or use expose: 'all' while developing."
    )
  }

  // the audit ledger — one global observer; every touch lands here.
  // log/changes are two consumptions of this one stream. Entries with a
  // `note` are synthetic audit events (when() arming etc.), visible in
  // log() but skipped by the changes() drain.
  let seq = 0
  // RING BUFFER. `observe(() => true, …)` records every settled touch, and
  // the documented pattern is enable-once-and-leave — 20k touches measured
  // 3.2 MB. `seq` stays monotonic so cursors keep working across a trim,
  // and a drain that spans dropped entries says so rather than pretending
  // it saw everything.
  const maxLog = options.maxLog ?? 10_000
  let dropped = 0
  const ledger: AgentLogEntry[] = []
  // TRIM IN BATCHES, not on every touch. splice(0, 1) once the ledger is full
  // re-indexes the whole array per touch — measured 155.6ms per 200k touches
  // against 1.6ms batched, ~100×, and it starts silently once an app has been
  // running a while (which is the documented usage: enable once and leave).
  // Let it grow 10% past the cap, then trim back to it in one move.
  const trimAt = Math.max(maxLog + 1, Math.ceil(maxLog * 1.1))
  const record = (entry: AgentLogEntry): void => {
    ledger.push(entry)
    if (ledger.length >= trimAt) {
      const excess = ledger.length - maxLog
      dropped += excess
      ledger.splice(0, excess)
    }
  }
  const pendingWhens = new Set<{ reject: (reason: Error) => void }>()
  // promises returned by actions started through call(), until they settle:
  // the only async work outside tosijs's own queues that settled() can see
  const pendingCalls = new Set<PromiseLike<unknown>>()
  const ledgerListener: Listener = observe(
    () => true,
    (path: string) => {
      if (inScope(path)) record({ seq: ++seq, path })
    }
  )
  const subscriptions = new Set<Listener>()

  const read = (pathRef: AgentPathRef): any => {
    assertLive('read')
    const path = toPath(pathRef, 'read')
    assertScope(path)
    return serialize(xin[path])
  }

  const surface: AgentInterface = {
    describe(
      options: {
        styles?: boolean
        scope?: Element
        structure?: boolean
        view?: 'page' | 'viewport'
      } = {}
    ): AgentDescription {
      assertLive('describe')
      const viewportView = options.view === 'viewport'
      // `scoped`, not `manifestMode`: with no manifest `roots` is undefined,
      // so the closed posture lists nothing rather than enumerating every
      // root name (and its type) in the registry.
      const rootNames = scoped ? (roots ?? []).slice() : Object.keys(registry)
      const rootSummary: Record<string, string> = {}
      for (const root of rootNames) {
        rootSummary[root] = Array.isArray(tosiValue(xin[root]))
          ? 'array'
          : typeof tosiValue(xin[root])
      }

      // wiring: every data-bound element (enumerable via the marker class),
      // plus every event-wired element (probe the handler map on a tree walk).
      // With `scope`, both walks are confined to that element's subtree —
      // hierarchy scoping, stable however large the subtree renders.
      const wiring: AgentWiringRecord[] = []
      // inline element contracts aggregate here, keyed by bound path —
      // merged into describe().contract below (curation keys win)
      const inlineContracts: Record<string, any> = {}
      /*
       * THE CLOSED POSTURE MAPS NOTHING (1.9.0 pre-minor review, B-1). One
       * gate on the whole walk rather than one per way an element can become
       * `wired`: a bare link, a contenteditable, a self-declaring component
       * and the structural tier once reached the map of a surface that
       * declared nothing, because only two of five ways asked about posture.
       * A harvest added later inherits this gate by construction.
       */
      if (typeof document !== 'undefined' && !closed) {
        // delegationRoot(), not document.body: <body> is null while a classic
        // <script> in <head> runs (#3511), and bind.ts already answers this
        const walkRoot: Element = options.scope ?? delegationRoot()
        const seen = new Set<Element>()
        const recordFor = (el: Element): AgentWiringRecord | undefined => {
          if (seen.has(el)) return undefined
          seen.add(el)
          if (ariaHidden(el)) return undefined // hidden from AT = hidden here
          const { dataBindings, eventBindings } = getElementBindings(el)
          const record = describeElement(el)
          // inline contract: declared at the element, aggregated (below) into
          // describe().contract under the element's bound path — declaration
          // is distributed, curation is central
          const inline = elementContract(el)
          let wired = false
          // asked lazily: most records carry no value to withhold
          let withheldMemo: boolean | undefined
          const valueWithheld = (): boolean =>
            (withheldMemo ??= withholdsValue(el, record.secret === true))
          if (dataBindings != null) {
            for (const b of dataBindings) {
              // an undeclared path is not part of the interface: it never
              // appears in the map
              if (!inScope(b.path)) continue
              wired = true
              const idPath = (b.options as any)?.idPath
              if (idPath != null || b.binding === (bindings as any).list) {
                record.list = idPath
                  ? { path: b.path, idPath }
                  : { path: b.path }
                continue
              }
              const name = bindingName(b.binding)
              const twoWay = b.binding.fromDOM != null
              // a secret record shows no bound value at all; an element that
              // withholds only its value hides the binding that carries it
              const masked =
                record.secret === true ||
                ((twoWay || name === 'value') && valueWithheld())
              if (name != null && record[name] === undefined) {
                record[name] = boundValue(b.path, twoWay, masked)
                // SUPPRESSION IS NOT ABSENCE: `⟷ path` alone reads like an
                // empty field. A secret record says so with `secret`; one that
                // withholds only its value says so here.
                if (masked && record.secret !== true)
                  record.valueWithheld = true
              } else {
                // obscure stuff one level deeper
                record.detail ??= []
                record.detail.push({
                  path: b.path,
                  readable: b.binding.toDOM != null,
                  writable: b.binding.fromDOM != null,
                })
              }
            }
          }
          if (eventBindings != null) {
            const on: Record<string, string | string[]> = {}
            // SCOPE COMES FROM PROVENANCE, NEVER FROM THE RENDERED STRING.
            // This used to test `name !== 'ƒ'`, so a plain named function
            // (`button({ onClick: addItem })` — our own documented idiom)
            // rendered as "ƒ addItem" and counted as in-scope. A plain
            // function has no path and can never be in-manifest.
            let anyHandlerInScope = false
            for (const [type, set] of Object.entries(eventBindings)) {
              // an undeclared action path is not part of the interface
              // either: the element is still visibly interactive, so the
              // handler is reported as anonymous rather than by its path
              const names = Array.from(set as Set<any>, (h) => {
                // on() stores a proxy handler as its path; tosiPath() covers
                // one put in the map some other way, so both meet the same
                // scope rule
                const path = typeof h === 'string' ? h : tosiPath(h)
                if (path != null) {
                  if (inScope(path)) {
                    anyHandlerInScope = true
                    return path
                  }
                  return 'ƒ'
                }
                // A raw function contributes its NAME as a breadcrumb when it
                // has a real one ('ƒ addThing' — worth little under
                // minification, but free) — prop-key artifacts (onClick,
                // handleClick method shorthand) say nothing, so they stay
                // plain 'ƒ'
                const name = (h as any)?.name
                return name && !/^(on|handle)[A-Z]/.test(name)
                  ? `ƒ ${name}`
                  : 'ƒ'
              })
              on[type] = names.length === 1 ? names[0] : names
            }
            if (Object.keys(on).length > 0) {
              record.on = on
              // under an allowlist, handlers that are ALL out of scope do not
              // make this element part of the exposed surface
              if (!scoped || anyHandlerInScope) wired = true
            }
          }
          // static text, when textContent isn't already surfaced as bound
          const harvested = record.secret === true || record.text === undefined
          if (harvested) harvestText(record, el, 40)
          // an UNBOUND form control still holds a live value, and an editable
          // region's live text is its value: harvest it (no provenance arrow:
          // a plain string means "current, not bound"), unless it is a value
          // the screen does not show. One branch for both: as two, only the
          // form control said valueWithheld, and the region read its text
          // twice (#5447).
          const live =
            record.value !== undefined || record.checked !== undefined
              ? undefined
              : record.tag === 'input' ||
                record.tag === 'textarea' ||
                record.tag === 'select'
              ? String((el as any).value ?? '')
              : record.contentEditable === true
              ? harvested
                ? record.text ?? ''
                : visibleText(el, 40).text
              : undefined
          if (live !== undefined) {
            if (!valueWithheld()) {
              const shown = stripArrows(live).slice(0, 40)
              if (shown) record.value = shown
            } else if (record.secret !== true) {
              record.valueWithheld = true
            }
          }
          // LINKS, EDITABLE REGIONS AND SELF-DECLARED COMPONENTS ARE ON THE
          // MAP BECAUSE THEY ARE ON THE SCREEN. A manifest lists state and
          // actions; the map shows the screen (owner, 2026-12-05). Ask the
          // element, not the record: a secret link has no `record.href`, and
          // it is still a link.
          if (record.tag === 'a' && el.getAttribute('href') != null) {
            wired = true
          }
          // contenteditable: live text is its value; the region is an
          // affordance in itself, mapped even before bindings attach
          if (record.contentEditable === true) wired = true
          if (inline != null) {
            record.contract = inline
            const inlinePath = inlineContractPath(dataBindings, inScope)
            if (
              inlinePath != null &&
              inlineContracts[inlinePath] === undefined
            ) {
              inlineContracts[inlinePath] = inline
            }
          }
          // a custom element may carry its own self-declaration. OWN statics
          // only: statics inherit through the prototype chain, and a subclass
          // must not silently wear its parent's claims (the _elementCreator
          // lesson, applied to contracts). Post-hoc contracts (expose.
          // components, keyed by tag) fill the gaps for classes you don't
          // control — the class's own declaration always wins.
          if (record.tag.includes('-')) {
            const cls = (globalThis as any).customElements?.get?.(record.tag)
            const own = ownContract(cls)
            const declared =
              own !== undefined ? own : components?.[record.tag] ?? undefined
            if (declared != null) {
              record.component = declared
            }
            // a self-DECLARED component is an affordance by declaration:
            // carrying a contract announces it to the surface, shadow
            // internals or not
            if (record.component != null) {
              wired = true
            }
            // ATTRIBUTES, HOWEVER THEY WERE DECLARED (tosijs#29). Reading them
            // off `static contract` alone meant a component using
            // `static initAttributes` — the terse form nearly every component
            // uses, and the only one the component reference documents — sat
            // in the map with no attribute description at all.
            //
            // DELIBERATELY GATED ON `wired`, and it never sets it. Declaration
            // stays the announce signal: every component has attributes, so
            // letting them make an element wired would flood the map with
            // every custom element on the page. This only fills in the surface
            // of something already in the map.
            if (wired) {
              const described =
                typeof (cls as any)?._describedAttributes === 'function'
                  ? (cls as any)._describedAttributes()
                  : undefined
              if (described != null && Object.keys(described).length > 0) {
                record.component = {
                  ...(record.component ?? {}),
                  attributes: described,
                }
              }
            }
          }
          // BAIL FIRST. measureBounds is a getBoundingClientRect plus a
          // fixed/sticky ancestor walk that calls getComputedStyle up to 12
          // times — and every custom element on the page is fed in here.
          // Measuring before the wired check meant ~70% of that work was
          // thrown away on a redraw the docs recommend running on every
          // state change.
          if (!wired) {
            seen.delete(el) // release the claim; the structural tier may want it
            return undefined
          }
          // geometry: the layout is part of the semantics
          const measured = measureBounds(el, viewportView)
          if (measured != null) {
            record.bounds = measured.bounds
            if (measured.fixed) record.viewportFixed = true
          } else if (viewportView) {
            return undefined // the camera doesn't record what it can't see
          }
          if (
            options.styles === true &&
            typeof (globalThis as any).getComputedStyle === 'function'
          ) {
            const cs = (globalThis as any).getComputedStyle(el)
            record.style = {
              background: cs.backgroundColor,
              borderColor: cs.borderTopColor,
              color: cs.color,
            }
          }
          return record
        }
        // THE SCOPE ELEMENT COUNTS TOO: querySelectorAll sees only
        // descendants, so describe({ scope: button }) left the button out
        // (#5392). That fix was written out three different ways, one per
        // pass; every pass now asks this.
        const rootAndBelow = (selector: string): Element[] => [
          // matches?.: a ShadowRoot passed as scope from plain JS has none
          ...(walkRoot.matches?.(selector) ? [walkRoot] : []),
          ...Array.from(walkRoot.querySelectorAll(selector)),
        ]
        const visit = (el: Element): void => {
          const record = recordFor(el)
          if (record) wiring.push(withKey(el, record))
        }
        // ONE WALK, so the map is in document order. It was four passes
        // (bound, then handlers, then editable regions, then links), which
        // walked the tree four times and ordered the map by pass (#5447).
        for (const el of rootAndBelow('*')) {
          const editable = el.getAttribute('contenteditable')
          if (
            el.classList.contains(BOUND_CLASS) ||
            elementToHandlers.has(el) ||
            // a custom element may be self-declared (own static contract,
            // post-hoc components map): recordFor decides, this makes sure
            // it gets ASKED
            el.tagName.includes('-') ||
            // editable regions and links are affordances in themselves,
            // bindings or not
            (editable != null && editable !== 'false') ||
            (el.localName === 'a' && el.hasAttribute('href'))
          ) {
            visit(el)
          }
        }
        // the structural tier (unless structure: false): headings and
        // landmarks — the page's information architecture — plus the
        // custom-element containers wired elements live inside. Structure
        // is what turns a scatter of affordances into a MAP.
        if (options.structure !== false) {
          const structural: Element[] = rootAndBelow(
            'h1,h2,h3,h4,h5,h6,main,article,section,nav,aside,header,footer'
          )
          for (const wired of Array.from(seen)) {
            let ancestor = wired.parentElement
            while (ancestor != null && ancestor !== walkRoot) {
              if (ancestor.tagName.includes('-')) structural.push(ancestor)
              ancestor = ancestor.parentElement
            }
          }
          for (const el of structural) {
            if (seen.has(el)) continue
            seen.add(el)
            // recordFor RELEASES elements it rejects ("the structural tier
            // may want it"), so this loop asks the same questions of a
            // heading's text that any other harvest asks: aria-hidden, a
            // secret record, marked regions (review B-2)
            if (ariaHidden(el)) continue
            const record = describeElement(el)
            record.structural = true
            if (/^H[1-6]$/.test(el.tagName)) harvestText(record, el, 60)
            const measured = measureBounds(el, viewportView)
            if (
              measured == null ||
              measured.bounds.width === 0 ||
              measured.bounds.height === 0
            ) {
              continue
            }
            record.bounds = measured.bounds
            if (measured.fixed) record.viewportFixed = true
            wiring.push(withKey(el, record))
          }
        }
      }

      // actions: functions reachable from exposed roots (bounded walk).
      // `scoped` again — the closed posture declares no actions, and must not
      // fall through to walking the registry for them.
      const actions: string[] = []
      if (scoped) {
        actions.push(...(exposedActions ?? []))
      } else {
        const walk = (value: any, path: string, depth: number): void => {
          if (depth > 3 || value == null || typeof value !== 'object') return
          for (const key of Object.keys(value)) {
            const child = value[key]
            const childPath = `${path}.${key}`
            if (typeof child === 'function') actions.push(childPath)
            else walk(child, childPath, depth + 1)
          }
        }
        for (const root of rootNames) {
          walk(registry[root], root, 0)
        }
      }

      const description: AgentDescription = {
        version: surfaceVersion,
        roots: rootSummary,
        wiring,
        actions,
        exposure: manifestMode ? 'manifest' : exposeAll ? 'all' : 'closed',
        writable: writesAllowed,
      }
      // inline declarations fill the contract; top-level curation OVERRIDES
      // on collision — declare where you build, curate at the top
      const declared =
        contract?.describe != null ? contract.describe() : undefined
      // THE MAP MUST NOT ADVERTISE WHAT write() WILL NOT ENFORCE. Curation
      // supersedes inline declarations beneath its roots — that is the
      // documented precedence — but the inline schema was still emitted, so
      // describe().contract stated a rule the surface would then accept a
      // violation of. For a surface whose whole claim is that its
      // description is honest, that is the worst possible defect: drop the
      // superseded entries instead.
      const enforceable: Record<string, any> = {}
      for (const [path, schema] of Object.entries(inlineContracts)) {
        if (!supersededByCuration(path)) enforceable[path] = schema
      }
      const merged = { ...enforceable, ...(declared ?? {}) }
      if (Object.keys(merged).length > 0) {
        description.contract = merged
      }
      return description
    },

    read,

    write(pathRef: AgentPathRef, value: any): void {
      assertLive('write')
      const path = toPath(pathRef, 'write')
      assertMutable('write', path)
      assertScope(path)
      if (!writable(path)) {
        throw refuse(
          'callable',
          `agent interface: "${path}" is callable, not writable (declare it under roots to allow writes)`
        )
      }
      if (contract != null) {
        // route the WRITE, not the schema: judge a sub-path write as the
        // whole contracted root it would produce (clone + hypothetical
        // apply) — closes the sub-path bypass, and root-level cross-field
        // constraints and $predicates see the edit in context
        let proposal: { root: string; proposed: any } | undefined
        const root = contractRoots
          .filter((contractRoot) => extendsPath(contractRoot, path))
          .sort((a, b) => b.length - a.length)[0]
        if (root != null) {
          if (path === root) {
            proposal = { root, proposed: value }
          } else {
            const wrapper = { root: serialize(xin[root]) }
            const relative = path.slice(root.length)
            setByPath(
              wrapper,
              relative.startsWith('[')
                ? `root${relative}`
                : `root.${relative.replace(/^\./, '')}`,
              value
            )
            proposal = { root, proposed: wrapper.root }
          }
        }
        const verdict = contract.check(path, value, proposal)
        if (verdict !== true) {
          // refusals are audit events: what an agent TRIED matters as much
          // as what it did
          record({
            seq: ++seq,
            path,
            note: `write rejected: ${verdict.message}`,
          })
          throw verdict
        }
      }
      // inline contracts gate wherever top-level curation does NOT cover the
      // path — declared at the element, enforced at the surface. Curation
      // always wins: an expose.contract root supersedes ("curate away") any
      // inline declarations beneath it.
      if (!supersededByCuration(path)) {
        const schema = inlineSchemaFor(path, inScope)
        if (schema != null) {
          const err = contractViolation(value, schema)
          if (err != null) {
            record({
              seq: ++seq,
              path,
              note: `write rejected: ${err}`,
            })
            throw new TypeError(
              `agent interface: inline contract violation at "${path}": ${err}`
            )
          }
        }
      }
      xin[path] = value
    },

    observe(
      pathRef: AgentObserveRef,
      callback: (path: string) => void
    ): () => void {
      // A PATTERN IS NOT A PATH, and cannot be proven in scope. The
      // underlying observer accepts a RegExp or a predicate and the map's own
      // "redraw on anything" examples use `/./` — but a pattern says which
      // paths it wants only by running, so under a manifest there is nothing
      // to check it against. `expose: 'all'` has nothing to protect, so it is
      // allowed there and refused everywhere else. It already failed under a
      // manifest, with a raw `path.startsWith is not a function`; this says
      // what is wrong instead.
      assertLive('observe')
      // RESOLVE THE PATH BEFORE CLASSIFYING. A boxed proxy over a FUNCTION
      // reports `typeof === 'function'` (xin.ts returns a Proxy over
      // `value.bind(target)`, and a Proxy preserves its target's typeof), so
      // asking `typeof pathRef === 'function'` first classified an ACTION
      // PROXY as a filter predicate — and the path-listener then CALLED it on
      // every settled touch. `agent.observe(app.saveOrder, cb)` ran
      // saveOrder('app.n') on every keystroke, forever: no assertScope, no
      // assertMutable('call'), and no `call:` entry in the ledger, so the
      // invocations were invisible to audit. The caller's own callback never
      // fired unless the action happened to return truthy.
      //
      // A path ref resolves; a genuine pattern does not. Ask that instead.
      const resolved =
        typeof pathRef === 'string' ? pathRef : tosiPath(pathRef as any)
      const pattern =
        resolved == null &&
        (pathRef instanceof RegExp || typeof pathRef === 'function')
      if (pattern && scoped) {
        throw refuse(
          'scope',
          'agent interface: observe() takes a pattern (RegExp or predicate) ' +
            "only under expose: 'all' — a pattern cannot be checked against " +
            'a manifest, so it would observe outside the declared roots. ' +
            'Name the paths you want, or observe a declared root directly.'
        )
      }
      const path = pattern
        ? (pathRef as unknown as string)
        : resolved ?? toPath(pathRef as AgentPathRef, 'observe')
      if (!pattern) assertScope(path)
      const listener = observe(path, callback)
      subscriptions.add(listener)
      let off = false
      return () => {
        if (off) return // idempotent: unobserve throws on a stranger
        off = true
        // ONLY UNOBSERVE WHAT IS STILL OURS. disable() unobserves every
        // subscription and clears the set, but this closure still holds the
        // listener — so an app following the documented reconfigure flow
        // ("enableAgentInterface auto-disables the previous surface, then the
        // app calls its own cleanup") threw 'unobserve failed, listener not
        // found' on the first off() and skipped every teardown line after it.
        // Same defect class disable()'s own comment says was fixed for
        // double-disable.
        if (subscriptions.delete(listener)) unobserve(listener)
      }
    },

    call(actionRef: AgentPathRef, ...args: any[]): any {
      assertLive('call')
      const actionPath = toPath(actionRef, 'call')
      assertMutable('call', actionPath)
      // typed like every other refusal (tosijs #53): these two were plain
      // Errors, so a caller could not tell "not callable" from "the action threw"
      if (manifestMode && !(exposedActions ?? []).includes(actionPath)) {
        throw refuse(
          'scope',
          `agent interface: action "${actionPath}" is not exposed (manifest mode)`
        )
      }
      const fn = xin[actionPath]
      if (typeof fn !== 'function') {
        throw refuse(
          'callable',
          `agent interface: "${actionPath}" is not an action`
        )
      }
      // THE INVOCATION IS THE AUDIT EVENT. The ledger records in-scope
      // TOUCHES, so a call-only surface (`roots: []`) mutating state through
      // its action left no trace at all — the one posture where the app has
      // told us exactly what an agent is allowed to do was the one where the
      // log went blank. Arguments are deliberately not recorded: they are
      // arbitrary caller data and can carry secrets.
      record({
        seq: ++seq,
        path: actionPath,
        note: `call: ${args.length} arg${args.length === 1 ? '' : 's'}`,
      })
      const result = fn(...args)
      // a returned promise is work this surface started, so settled() can
      // wait for it. An action that starts async work WITHOUT returning it
      // is invisible here — that is 'external-async' in SETTLED_NOT_COVERED.
      if (result != null && typeof result.then === 'function') {
        pendingCalls.add(result)
        const done = (): void => {
          pendingCalls.delete(result)
        }
        result.then(done, done)
      }
      return result
    },

    settled(
      options: { timeout?: number; quietMs?: number } = {}
    ): Promise<AgentSettled> {
      const timeout = options.timeout ?? 5000
      // the DEFAULT window shrinks to fit a short timeout: settled({ timeout:
      // 40 }) used to reject over a quietMs the caller never passed
      const quietMs = options.quietMs ?? Math.min(50, timeout / 2)
      try {
        assertLive('settled')
        if (!(Number.isFinite(timeout) && timeout > 0)) {
          throw new TypeError(
            `agent interface: settled() timeout must be a positive number of ms, got ${timeout}`
          )
        }
        if (!(Number.isFinite(quietMs) && quietMs >= 0 && quietMs < timeout)) {
          throw new TypeError(
            `agent interface: settled() quietMs must be at least 0 and less than timeout (${timeout}), got ${quietMs}`
          )
        }
      } catch (e) {
        return Promise.reject(e)
      }
      const start = Date.now()
      // the quiet window starts NOW: what happened before the call was not
      // watched, so it cannot count as quiet
      let lastChange = start
      // every state change counts, declared or not: quiet means the app is
      // quiet, not only the part of it this surface describes
      const listener = observe(
        () => true,
        () => {
          lastChange = Date.now()
        }
      )
      subscriptions.add(listener)
      const notCovered: string[] = [...SETTLED_NOT_COVERED]
      const finish = (
        settled: boolean,
        pending?: AgentSettled['pending']
      ): AgentSettled => {
        if (subscriptions.delete(listener)) unobserve(listener)
        const waitedMs = Date.now() - start
        record({
          seq: ++seq,
          path: '',
          note: `settled: ${
            settled ? 'settled' : 'timeout'
          } after ${waitedMs}ms`,
        })
        const result: AgentSettled = {
          settled,
          waitedMs,
          quietMs,
          covers: [...SETTLED_COVERS],
          notCovered,
        }
        if (!settled) {
          result.reason = 'timeout'
          result.pending = pending
        }
        return result
      }
      return (async () => {
        for (;;) {
          if (disabled) {
            if (subscriptions.delete(listener)) unobserve(listener)
            throw refuse(
              'revoked',
              'agent interface: settled() refused — this surface was disabled while waiting.'
            )
          }
          await updates()
          const now = Date.now()
          const notifications = pendingUpdates()
          const renders = pendingRenders()
          const calls = pendingCalls.size
          if (
            !notifications &&
            renders === 0 &&
            calls === 0 &&
            now - lastChange >= quietMs
          ) {
            return finish(true)
          }
          if (now - start >= timeout) {
            return finish(false, {
              notifications,
              renders,
              calls,
              changedMsAgo: now - lastChange,
            })
          }
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
      })()
    },

    // await a state condition: the value now if it already satisfies,
    // otherwise the first settling round where it does
    when(
      pathRef: AgentPathRef,
      predicate: (value: any) => boolean
    ): Promise<any> {
      // ONE CHANNEL FOR EVERY FAILURE, and that channel is the promise.
      // These guards used to throw SYNCHRONOUSLY out of a promise-returning
      // method, so `agent.when(p, f).catch(handle)` — no await, no try — got
      // an uncaught exception instead of a rejection. The predicate-error
      // path below already got this right and said so; the guards did not,
      // and the CHANGELOG, the commit message and the test all claimed
      // otherwise. The test could not tell: `try { await … } catch` catches
      // both.
      let path: string
      try {
        assertLive('when')
        path = toPath(pathRef, 'when')
        assertScope(path)
      } catch (e) {
        return Promise.reject(e)
      }
      const current = serialize(xin[path])
      let alreadySatisfied: boolean
      try {
        alreadySatisfied = predicate(current)
      } catch (e) {
        // predicate errors use one channel: the returned promise
        return Promise.reject(e)
      }
      if (alreadySatisfied) {
        record({ seq: ++seq, path, note: 'when: already satisfied' })
        // the value the predicate accepted, as read() would return it
        return Promise.resolve(current)
      }
      record({
        seq: ++seq,
        path,
        note: `when: armed ${String(predicate).slice(0, 80)}`,
      })
      return new Promise((resolve, reject) => {
        const pending = { reject }
        pendingWhens.add(pending)
        const settle = (fn: () => void) => {
          pendingWhens.delete(pending)
          subscriptions.delete(listener)
          unobserve(listener)
          fn()
        }
        const listener = observe(path, () => {
          const value = serialize(xin[path])
          let satisfied: boolean
          try {
            satisfied = predicate(value)
          } catch (e) {
            settle(() => reject(e as Error))
            return
          }
          if (satisfied) {
            record({ seq: ++seq, path, note: 'when: resolved' })
            settle(() => resolve(value))
          }
        })
        subscriptions.add(listener)
      })
    },

    // turn-based drain: everything since the cursor, coalesced to one entry
    // per path (final value read at drain time — updates()' settling
    // semantics, extended across agent turns)
    changes(since = 0): {
      cursor: number
      changes: AgentChange[]
      truncated?: boolean
    } {
      assertLive('changes')
      const seenPaths = new Set<string>()
      const coalesced: AgentChange[] = []
      for (let i = ledger.length - 1; i >= 0; i--) {
        const entry = ledger[i]
        if (entry.seq <= since) break
        if (entry.note != null) continue // audit notes are not state changes
        if (seenPaths.has(entry.path)) continue
        seenPaths.add(entry.path)
        // push + one reverse: unshift in a loop is O(n²) — a 10,000-path
        // drain measured 5.46ms against 0.25ms, for identical output
        // the ledger holds in-scope paths only, so no scope check is due here
        coalesced.push({ path: entry.path, value: serialize(xin[entry.path]) })
      }
      coalesced.reverse()
      // a drain that reaches past trimmed entries cannot claim completeness:
      // compare against the OLDEST entry still held, not a computed offset
      const oldestHeld = ledger.length > 0 ? ledger[0].seq : seq + 1
      const truncated = dropped > 0 && oldestHeld > since + 1
      return truncated
        ? { cursor: seq, changes: coalesced, truncated: true }
        : { cursor: seq, changes: coalesced }
    },

    log(): AgentLogEntry[] {
      // DELIBERATELY NOT GUARDED, like `version`. The natural incident flow
      // is "an agent did something alarming -> revoke -> read the ledger",
      // and `ledger` is closed over, so refusing here left no door at all.
      // A historical record grants no capability; withholding it only makes
      // a revoked surface unauditable at the moment you most want the audit.
      return ledger.slice()
    },

    version: surfaceVersion,

    disable(): void {
      // IDEMPOTENT. A second disable() used to throw out of unobserve —
      // after already unregistering WebMCP, so subscriptions, pending
      // when()s and the global were left behind. The documented reconfigure
      // flow (enableAgentInterface auto-disables the previous surface, then
      // the app calls its own cleanup) hit this every time.
      if (disabled) return
      disabled = true
      webmcpRegistration?.unregister()
      webmcpRegistration = undefined
      delete surface.webmcp
      unobserve(ledgerListener)
      for (const listener of subscriptions) unobserve(listener)
      subscriptions.clear()
      for (const pending of pendingWhens) {
        pending.reject(new Error('agent interface disabled'))
      }
      pendingWhens.clear()
      pendingCalls.clear()
      // delete OUR global, and only if it is still ours: a stale surface
      // must never remove the current one's (activeGlobalName was
      // module-level, so it did exactly that)
      if (
        myGlobalName != null &&
        (globalThis as any)[myGlobalName] === surface
      ) {
        delete (globalThis as any)[myGlobalName]
      }
      if (active === surface) active = undefined
    },
  }

  if (global !== false) {
    myGlobalName = typeof global === 'string' ? global : 'tosiAgent'
    ;(globalThis as any)[myGlobalName] = surface
  }
  // one call, whole surface: where the browser provides a model-context
  // host, the generated WebMCP tool set registers automatically (and a
  // re-enable or disable() unregisters it — where the host allows). The
  // tools are LATE-BOUND: they always talk to the currently active surface,
  // so on hosts without unregistration (Canary today) a re-enable can't
  // strand the browser's tools on a disabled surface.
  active = surface
  if (webmcp !== false) {
    // the delegate deliberately captures NOTHING but the module-level
    // `active` (registration happens after it's set, above): on hosts
    // without unregistration the browser's tools live forever, and a
    // `?? surface` fallback would pin the first (long-disabled) surface —
    // and its ledger — for the page's lifetime, then talk to the ghost.
    // Disabled means REFUSED, and dead surfaces get to be garbage.
    const live = (): AgentInterface => {
      if (active == null) {
        throw refuse('revoked', 'agent interface: disabled (no active surface)')
      }
      return active
    }
    const delegate: AgentInterface = {
      describe: (o) => live().describe(o),
      read: (path) => live().read(path),
      write: (path, value) => live().write(path, value),
      observe: (path, cb) => live().observe(path, cb),
      call: (path, ...args) => live().call(path, ...args),
      changes: (since) => live().changes(since),
      when: (path, predicate) => live().when(path, predicate),
      settled: (options) => live().settled(options),
      log: () => live().log(),
      disable: () => live().disable(),
      // the delegate must be interrogable too — a WebMCP consumer asking
      // tosi_surface gets the CURRENT surface's identity, not a snapshot
      get version() {
        return live().version
      },
    }
    webmcpRegistration = webmcpAdapter(
      delegate,
      typeof webmcp === 'object' ? webmcp : {}
    )
    if (webmcpRegistration != null) {
      surface.webmcp = { tools: webmcpRegistration.tools }
    }
  }
  return surface
}

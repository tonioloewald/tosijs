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

# Decisions

Settled design decisions, with the reason each was made. Read the entry before
re-proposing something it rules out; if the reason no longer holds, say why and
reopen it deliberately. Full evidence for each lives in the archived backlog,
[`reviews/TODO-archive-2026-09-26.md`](reviews/TODO-archive-2026-09-26.md)
("archive" below). Tasks live on the virta board, not here.

## Bind dispatch is DOM-as-registry; a path→element index is rejected

Tried, and rejected twice (2026-07-17). Virtual list bindings keep the DOM at
O(visible): rows that stay on screen keep their elements, a row that scrolls
out is discarded, and one that scrolls in is cloned fresh from the template
(faster than cleaning up and reusing an old row). So bound elements are created
and destroyed continuously while scrolling, and any path-keyed index would churn
with them on the hot path virtual scrolling exists to keep flat. A leak-free
path→element map is also genuinely hard: strong refs leak subtrees, WeakRefs
leak keys. The `querySelectorAll` scan is bounded because virtual lists cap live
DOM; the two are co-designed. Archive § "SB-1", item 3.

*Corrected 2026-10-04:* this entry used to say virtual lists recycle elements
and rewrite their binding paths in place. They do not: rows are cloned per item
and discarded when they leave the slice (owner; `list-binding.ts`'s removal
phase; pinned by the record-key test in `agent.test.ts`). The decision stands
on the churn, which is real either way.

## Virtual lists clone rows; they do not recycle them

A row that scrolls in is cloned fresh from the template; a row that scrolls
out is discarded; rows that stay on screen are left alone. Recycling (reusing
departing rows for arriving items and re-pointing their bindings) **was tried
and found both slower and buggier** than cloning (owner, 2026-10-04; the
attempt predates this repo's history). Cloning a template is cheap, and a
recycled row carries state from its previous item — listeners, focus, form
values, component internals — that every reuse must remember to reset. Do not
reintroduce recycling as an optimisation without measuring it against cloning
and covering that stale-state class. Consequences that depend on it: a
record's `key` lasts while its row stays on screen (`agent.test.ts`), and
path-indexed dispatch is rejected partly because rows churn (above).

## A list's idPath stays registered after the list has gone

Binding a list with an `idPath` registers it for that array, and from then on a
write to `rows[1].name` also touches `rows[id=b].name`. Unregistering when the
list leaves the page was proposed as part of a leak fix (#4242) and rejected
(2026-12-29): a detail view bound to `rows[id=b].name` normally outlives the
list it was opened from, and it went stale. What is kept is one string per array
path, never an element. Pinned in `list-binding.test.ts`.

## A shadow-DOM component binds like an `<input>`, through its `value`

Binding into a shadow tree is unsupported by design (SB-1, 2026-07-17): bind the
component with `bindings.value`, and let `render()` reflect value into its shadow
DOM. `bind()` inside a shadow root warns once; `on()` works across open shadow
roots via `composedPath()`. A registry of shadow roots was rejected: it decays in
exactly the stress case (a table of custom input widgets). Archive § "SB-1".

## The DOM↔state value boundary has two layers (H-6)

The binding layer is the type boundary: DOM speaks strings, state speaks typed
values. A control that declares its type (`number`, `range`, the date family) is
read natively, independent of state, and an empty or partial entry falls back to
the raw string rather than fabricating a value. Archive § "H-6".

## Contracted roots deep-clone on write; copy-on-write was built and reverted

Structural sharing cut a sub-path write 4.3× and was reverted anyway, because it
changes what a validator sees: a sibling `Date` reached `check()` as a real
`Date`, a method as a live function, where the JSON round-trip had normalised
both. Do not re-attempt without reading archive § "Copy-on-write was BUILT,
MEASURED, and REVERTED".

## share / sync / hot-reload bypassing contracts is a trust boundary, not a hole

`share()` peers are same-origin by construction, so injecting a message needs
code execution that could write state directly. `sync()`'s transport is chosen
by the app. Contract validation is not the layer that defends either. Opt-in
validation for version skew is a task, not a security fix. Archive § "ESCALATED
on review".

## The agent surface is a user interface, not a security layer

Owner, 2026-12-05; tosijs#32 and #52 closed as out of scope (board #4312).
"The agent surface is a user interface not a security layer. The curation is
designed to prevent dependency on implementation not isolated data." The
manifest (roots, actions, the closed default) is a curated interface, like a
public API: it decides what an agent may see and depend on. Security means
not putting sensitive data where an agent may read it: "not trying to figure
out how to confine access to the mix by making a deliberately flexible and
complex access interface secure."

So the path language stays flexible (one place has several spellings), and
nothing tries to make every spelling meet the surface's conveniences
(declared actions and inline contracts match the path as declared). Two
attempts did, and were abandoned: a canonicaliser reverted before 1.10.14,
then a rewrite that resolved each path to a place against live state and drew
three review BLOCKs in 1.10.15 (`reviews/1.10.14-pre-release.md`,
`reviews/1.10.15-*.md`). What matches the path as declared, and what
is out of scope, is listed once, in `SECURITY.md` § Scope.

What stays strict, because it is a different thing: the manifest's own scope,
which fails closed on a spelling it was not declared in; `describe()` showing
what the screen shows (a password field's dots); and the path engine's
prototype guards, which protect the library from every caller (share, sync,
the proxy).

**Stripped in 1.11.0** (owner, 2026-12-05, board #4795: "All your suggestions
… including versioning seem solid to me so consider this a go"). The hardening
earlier reviews added on the theory that the surface was a boundary went,
about 1,200 lines of `agent.ts`; `CHANGELOG.md` [1.11.0] lists what changed.
The decisions it took:

1. **A manifest lists state and actions; the map shows the screen.** Scope
   decides which paths are part of the interface; it does not withhold what
   the page displays. Under a manifest an undeclared path never appears in
   `describe()` and every verb refuses it, but links, contenteditable
   regions, components that declare a contract, and text that renders
   undeclared state are on the map, as on screen. The author's controls for
   keeping displayed text off the map are `data-tosi-secret` and
   `aria-hidden` (*Secrets*, `src/agent.ts`). This replaces "Unbound
   structural text is published under a manifest" (b17d53d), which drew the
   line at whether text could be traced to a path.
2. **A component that draws a password field is masked on its host**,
   element-locally, with no path learned: a shadow-root component is treated
   as a password field, and a light-DOM one (the default mode) withholds only
   its value, since its label is on screen. The light-DOM half came from the
   1.11.0 review's blocker B1 (owner's choice, 2026-12-05), with a `<select>`
   holding a marked option withholding its value by the same decision.
3. **`tosi_write` registers wherever the surface allows writes**
   (`describe().writable`); `allowWrites` is a no-op, and `allowReads` is
   gone.
4. **Kept for now:** a hidden input's value stays off the map (it shows
   nothing), and the WebMCP revocation stubs stay until a survey of which
   hosts can unregister a tool.
5. **A minor, 1.11.0**, because `read`/`changes`/`when` return what they used
   to withhold. It supersedes #4793, which parked the question for 2.0.

## No `sideEffects` array in `package.json`

A `sideEffects` array shipped bundles whose exports had been shaken away, caught
only by executing the built bundle. Opt-in weight is split by entry point
(`tosijs/core`, `tosijs/state`) instead. Archive § "Bundle diet".

## tosijs stays in TypeScript; 2.0 is not a tjs port

Owner, 2026-12-27 (board #5962; the port card, #1730, is closed as superseded).
Agents write most of the code now and already know TypeScript and JavaScript's
quirks, and a transpiler can't fix the boundary it was meant to: the DOM and
other people's code decide what a box means there (`input.disabled = box` is
`true` for a box over `false`, in every engine). So tosijs adopts the tjs
project's TypeScript pipeline when it ships (inline tests, runnable doc
examples), and tjs continues beside it as an experiment.

What the port was for and what it found is in
[`reviews/TJS-PORT-DX-2026-08.md`](reviews/TJS-PORT-DX-2026-08.md).

## 2.0 is boxed-only: `xin` and `xinProxy()` stop being exported

Owner, 2026-12-27 (board #4329). `tosi()` and `boxed` are the only proxies 2.0
hands out; the raw one stays inside the library. The plan predates the end of
the tjs port and was looked at again after it, because tjs was meant to make
boxes painless. It stands, because each proxy has a trap and only one of them
can be caught:

- **Boxed:** `if (app.flag)` is always true, and the types show it, so a lint
  rule can report it.
- **Unboxed:** `div({ textContent: app.name })` never updates. The value is an
  ordinary string by the time the element sees it, so no type, lint rule or
  runtime warning can tell.

Two things ship first: types that say what is a box and what is raw, for a list
template's row (#5965) and for a boxed array (#5989), and the lint rule (#5973,
below). An adapter that has to
give another framework a live object with plain values (ngx-tosijs, bindinator's
port) builds it over `boxed`; #4329 has one that was tried. Nothing changes in
1.x.

## The box check is ours, ships in `tosijs`, and is run by the build

Owner, 2026-12-28 (board #5973).

- **Not `@typescript-eslint/no-unnecessary-condition`.** Over 23 projects it
  made 2,344 reports, 2 of them about a box. A check that looks only for boxes
  made 3, all real mistakes.
- **It ships here** (`tosijs/eslint`, `src/box-check.ts`), because what counts
  as a box is this version's types. It takes the caller's TypeScript as an
  argument, so tosijs still depends on nothing.
- **It is a function first**, with an ESLint rule around it. Of the nine
  projects that use boxes in code, three have ESLint, and the three mistakes
  were in one that doesn't. tosijs-ui's build can call the function in eight of
  the nine, and on doc examples, which no linter reads. It warns in 1.x and
  fails the build from 2.0.
- **It reports only an answer that can't depend on the value, or a throw.**
  `app.count == 5` and `typeof app.save === 'function'` work, so they pass.
  `src/box-check.test.ts` holds it to that by running every form.

## Breaking changes wait for 2.0

Maintainer policy (2026-09-01): the great purge is 2.0; until then, don't break
anyone. Keep compatibility where it is cheap (a type alias costs nothing) and
break only where compatibility preserves a design error. Exception: the
contract API is explicitly in flux (see CLAUDE.md). Inventory: archive § "2.0 —
THE PURGE INVENTORY".

**Breaking towards correct does not wait** (owner, 2026-12-13, #5320): "I
think breaking towards correct is always acceptable if well documented." A
fix that makes the library do what its docs promise lands in 1.x, even when
someone could depend on the wrong behaviour. Well documented means the
CHANGELOG entry says what you used to get, what you get now and what to write
instead, and `Migration.md` carries it for the release. What waits for 2.0 is
removing spellings that work, not correcting behaviour that doesn't.

A new deprecation warning is not free either (owner, 2026-12-04, #4328). It
lands in someone else's console for a spelling that still works. So the
duplicate spellings the lean plan's Phase 2 removes get no 1.x warning and no
`@deprecated` mark: 2.0 removes them, and Migration.md and a codemod per
spelling carry consumers across. The warnings that already exist stay.

## Don't infer an API is absent from a probe that never asked for it

WebMCP's `registerTool(tool, { signal })` already did what we were compensating
for with refusing stubs; we had only probed for a returned handle and
`unregisterTool`. Feature-probe the actual seam before building around its
absence. Archive § "E2".

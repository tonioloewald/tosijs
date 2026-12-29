/*{"parent": "managing-state", "order": 2, "title": "Path Listener", "description": "The path-based observer engine behind tosijs: touch(), observe(), unobserve(), and updates() for direct interaction with the observer system."}*/
/*#
# Path Listener (path-listener)

`path-listener` implements the `tosijs` observer model. Although these events
are exported from `tosijs` they shouldn't need to be used very often. Mostly
they're used to manage state.

## `touch(path: string)` and `.touch()`

This is used to say that a value at a path has changed. Remember that the
observer proxy simply wraps an object, and if you change the object directly,
the proxy won't know about it.

The two most common uses for `touch()` are:

1. You want to make lots of changes to a large data structure, possibly
   over a period of time (e.g. update hundreds of thousands of values
   in a table that involve service calls or heavy computation) and don't
   want to thrash the UI so you just change the object directly.
2. You want to change the content of an object but need a something that
   is bound to the "outer" object to be refreshed.

Every `BoxedProxy` also has a `.touch()` method, so you can call it directly
on any proxied value:

    app.user.name.touch()   // force update for this scalar
    app.user.touch()        // force update for the whole object
    app.items[2].touch()    // force update for a list item

### Id-path synthesis

When you touch a path that contains an array index (e.g. `items[2]` or
`items[2].name`), `touch()` automatically synthesizes the equivalent id-path
touches (e.g. `items[id=abc]` or `items[id=abc].name`). This means that
`.touch()` on list items correctly updates DOM elements bound via `idPath`,
even when you've mutated the underlying data behind the proxy's back.

## `observe()` and `unobserve()`

    const listener = observe(
      path: string | RegExp | (path: string) => boolean,
      (changedPath: string) => {
        ...
      }
    )

    // and later, when you're done
    unobserve(listener);

`observe(…)` lets you call a function whenever a specified path changes. You'll
be passed the path that changed and you can do whatever you like. It returns
a reference to the listener to allow you to dispose of it later.

`unobserve(listener)` removes the listener. It also takes the stop function a
proxy's `.observe()` returns, so either handle can be stored and released the
same way.

### If the callback updates the DOM, you almost certainly want `bind` instead

This is the single commonest way to write more code than you need in tosijs,
and the cost is not the extra lines — it is that **the element becomes
invisible to the agent surface.**

Two divs, both driven by state:

```
// hand-rolled: observe, then write the DOM yourself
const rolled = div({})
observe('app.name', () => { rolled.textContent = app.name.value })

// bound
const bound = div({ bindText: app.name })
```

Both update correctly. But `describe()` returns **one record, not two** — the
agent map is built from bound elements, and an element becomes *wired* by being
bound and by nothing else. The hand-rolled div is absent from the map, so an
agent cannot see what it shows or what drives it.

`bind` also brings what you would otherwise write yourself: the initial value
applied on setup, surgical list updates via `idPath`, the async-batched touch,
and bindings that accumulate on one element rather than clobbering each other.

**`observe` is right when the reaction is not a DOM update** — persisting to
storage, sending an analytics event, kicking off a fetch, driving a canvas or a
WebGL scene. Reach for it there, and for anything the DOM is not the output of.

If you are calling `touch()` often, that is usually the same signal from the
other end: bindings would be doing that work.

### Which path does the callback receive?

**The path that was TOUCHED — as specific as the write was — not the path you
observed.** An observer on a root therefore sees different spellings depending
on what happened, and that is the rule rather than an inconsistency:

    observe('app', cb)

    app.rows[id=a].f.k = 2   // cb('app.rows[id=a].f.k')  — a leaf write
    app.value = nextDoc      // cb('app')                 — the root replaced
    touch('app')             // cb('app')                 — an explicit touch

So a callback that *parses* the path must handle the root case explicitly.
Rounding "the field this path names" silently does nothing when the path IS
the root, and code that then falls through to a full re-render will destroy the
widget under the user's pointer — reported that way in tosijs#35. If you only
care that *something* under a path changed, ignore the argument and re-read
what you need.

Note also that `tosi()` schedules a touch on the root as it registers, so an
observer installed immediately afterwards sees that root touch first. `await
updates()` between registering state and observing it drains that, and is
usually what you want in tests.

> This is how binding works. When you bind a path to an interface element, an
> observer is created that knows when to update the interface element. (If the
> binding is "two-way" (i.e. provides a `fromDOM` callback) then an `input` or
> `change` event that hits that element will update the value at the bound
> path.

## `async updates()`

You can `await updates()` or use `updates().then(…)` to execute code
after any changes have been rendered to the DOM. Typically, you shouldn't
have to mess with this, but sometimes—for example—you might need to know
how large a rendered UI element is to adjust something else.

It's also used a lot in unit tests. After you perform some logic, does
it appear correctly in the UI?

### ⚠️ Drain after `tosi()` before you observe

Registering state **queues a touch on the root path**, and `touch()` is
async-batched — so if you observe immediately after `tosi()`, that pending
notification is still in flight and lands on your callback:

```
tosi({ app: { a: 0, b: 0 } })
observe('app.a', (path) => console.log(path))   // registration touch pending
app.a.value = 1
await updates()                                 // logs 'app', not 'app.a'
```

Because a root touch notifies every descendant, an observer on `app.b` fires
too — so it reads convincingly as *"writing `a` woke every sibling"*. It isn't.
Add `await updates()` after `tosi()` and before installing observers:

```
tosi({ app: { a: 0, b: 0 } })
await updates()                                 // <- drain the registration
observe('app.a', (path) => console.log(path))
app.a.value = 1
await updates()                                 // logs 'app.a', and only that
```

Writes are surgical: every form (`app.a.value = 1`, `app.a = 1`, and the
string-path form `boxed['app.a'] = 1`) touches exactly `app.a`. If a probe
suggests otherwise, check for an undrained registration first — the symptom is
specific and stable enough to look like a real finding.
*/

import {
  PathTestFunction,
  ObserverCallbackFunction,
  AnyFunction,
  TosiTouchableType,
} from './xin-types'
import { tosiPath, getArrayIdPaths } from './metadata'
import { settings } from './settings'
import { getByPath } from './by-path'
import { registry } from './registry'

/**
 * Return this from an observer callback to retire that observer.
 *
 * The only teardown form usable from INSIDE the callback, which makes it the
 * natural one for "stop when the thing I was updating is gone":
 *
 *     observe('app.thing', () => {
 *       if (!el.isConnected) return OBSERVER_SHOULD_BE_REMOVED
 *       ...
 *     })
 *
 * ⚠️ It was `observerShouldBeRemoved` and exported from THIS MODULE ONLY, so
 * it reached no entry point and no consumer could import it — the mechanism
 * was implemented, documented and unusable, and returning `undefined` instead
 * silently retired nothing (tosijs#45). Renamed to match the convention every
 * other exported constant here follows (TOSI_ACCESSOR, BOUND_CLASS,
 * TARGET_SIZE_DEFAULT) and wired into the entries. The rename is safe because
 * the `exports` map has no wildcard, so a deep import could never have
 * resolved it.
 */
export const OBSERVER_SHOULD_BE_REMOVED = Symbol('observer should be removed')
export const listeners: Listener[] = [] // { path_string_or_test, callback }
const touchedPaths: string[] = []
let updateTriggered: number | boolean = false
let round = 0
/** Counts rounds of updates, for work that need be done once in each. */
export const currentRound = (): number => round
let updatePromise: Promise<undefined>
let resolveUpdate: AnyFunction | undefined

/**
 * The id-path touches a touch of `path` adds, when `path` names an array item
 * by index: `list[3].name` also touches `list[id=17].name` for each idPath a
 * list binding registered on `list`. touch() emits them, and an inbound
 * delta's echo suppressor (inbound.ts) must recognise them, so both ask this.
 * inbound.ts had a copy of these lines (#5393).
 *
 * The item is read with the index exactly as written: the path engine says
 * `list[01]` names no row (1.10.14), and both copies used to parseInt it into
 * row 1 and synthesize touches for a row nothing had changed.
 */
export const idPathTouchesFor = (path: string): string[] => {
  const indexMatch = path.match(/^(.+)\[(\d+)\](.*)$/)
  if (indexMatch === null) return []
  const [, arrayPath, index, suffix] = indexMatch
  const idPaths = getArrayIdPaths(arrayPath)
  if (idPaths === undefined) return []
  const item = getByPath(registry, `${arrayPath}[${index}]`)
  if (item == null) return []
  const synthesized: string[] = []
  for (const idPath of idPaths) {
    const idValue = getByPath(item, idPath)
    if (idValue !== undefined) {
      synthesized.push(`${arrayPath}[${idPath}=${idValue}]${suffix}`)
    }
  }
  return synthesized
}

// True when `path` IS `prefix` or lies under it — the character after the
// prefix must be a segment boundary ('.' or '['). A raw startsWith matched
// name-prefix SIBLINGS: observers on 'foo' heard 'foobar', touch dedupe
// swallowed 'foobar' after 'foo', and bound elements re-rendered for
// unrelated paths like list[50] when list[5] changed.
export const extendsPath = (prefix: string, path: string): boolean => {
  if (!path.startsWith(prefix)) return false
  if (path.length === prefix.length) return true
  const c = path.charAt(prefix.length)
  return c === '.' || c === '['
}

/**
 * Does a write at `path` land on, under, or above `action`? Either way it
 * can replace the function (SEC-9). The agent surface's write gate and
 * enableDeclarativeBinding's two-way bindings both ask this.
 */
export const overlapsPath = (a: string, b: string): boolean =>
  extendsPath(a, b) || extendsPath(b, a)

export class Listener {
  description: string
  test: PathTestFunction
  callback: ObserverCallbackFunction

  constructor(
    test: string | RegExp | PathTestFunction,
    callback: ObserverCallbackFunction
  ) {
    let testDescription
    if (typeof test === 'string') {
      this.test = (t) =>
        typeof t === 'string' &&
        t !== '' &&
        (extendsPath(t, test) || extendsPath(test, t))
      testDescription = `test = "${test}"`
    } else if (test instanceof RegExp) {
      this.test = test.test.bind(test)
      testDescription = `test = "${test.toString()}"`
    } else if (test instanceof Function) {
      this.test = test
      testDescription = `test = function ${test.name}`
    } else {
      throw new Error(
        'expect listener test to be a string, RegExp, or test function'
      )
    }
    // a path to a function is resolved by the public observe() (xin.ts)
    // before it gets here; this is for a JavaScript caller that passes
    // something else
    if (typeof callback !== 'function') {
      throw new Error('expect callback to be a path or function')
    }
    this.description = `${testDescription}, function ${callback.name}`
    this.callback = callback
    listeners.push(this)
  }
}

/**
 * Whether a notification drain is queued right now: a touch has been made and
 * its observers (bind()'s DOM updates included) have not run yet. Synchronous,
 * unlike `updates()`, so a caller can ask "is anything pending" without
 * waiting — the agent surface's `settled()` is the one that needs to.
 */
export const pendingUpdates = (): boolean => updateTriggered !== false

export const updates = async (): Promise<void> => {
  if (updatePromise === undefined) {
    return
  }
  await updatePromise
}

const update = (): void => {
  if (settings.perf) {
    console.time('xin async update')
  }
  round++
  const paths = Array.from(touchedPaths)
  touchedPaths.length = 0
  updateTriggered = false
  // Capture THIS drain's resolver before dispatch. An observer that writes
  // state re-arms the queue mid-drain, which creates a new promise and
  // resolver for the NEXT round — without the capture, that overwrite
  // orphans the promise our awaiters hold (it never resolves) and the
  // resolve call below would settle the next round's promise before its
  // drain has run. Each round resolves exactly the promise that belongs to
  // it, so the long-standing "one await per settling round" semantics hold.
  const resolve = resolveUpdate
  resolveUpdate = undefined

  try {
    for (const path of paths) {
      const toRemove: Listener[] = []
      const matched = listeners.filter((listener) => {
        let heard
        try {
          heard = listener.test(path)
        } catch (e) {
          // a throwing test must not abort the drain: touchedPaths is
          // already cleared, so rethrowing would silently drop every
          // remaining notification in this batch
          console.error(
            `Listener ${listener.description} threw "${
              e as string
            }" at "${path}"`
          )
          return false
        }
        if (heard === OBSERVER_SHOULD_BE_REMOVED) {
          toRemove.push(listener)
          return false
        }
        return heard as boolean
      })
      for (const listener of toRemove) removeListener(listener)
      matched.forEach((listener) => {
        let outcome
        try {
          outcome = listener.callback(path)
        } catch (e) {
          console.error(
            `Listener ${listener.description} threw "${
              e as string
            }" handling "${path}"`
          )
        }
        if (outcome === OBSERVER_SHOULD_BE_REMOVED) removeListener(listener)
      })
    }
  } finally {
    if (typeof resolve === 'function') {
      resolve()
    }
    if (settings.perf) {
      console.timeEnd('xin async update')
    }
  }
}

export const touch = (touchable: TosiTouchableType): void => {
  const path = typeof touchable === 'string' ? touchable : tosiPath(touchable)

  if (path === undefined) {
    console.error('touch was called on an invalid target', touchable)
    throw new Error('touch was called on an invalid target')
  }

  if (updateTriggered === false) {
    updatePromise = new Promise((resolve) => {
      resolveUpdate = resolve
    })
    updateTriggered = setTimeout(update) as unknown as number
  }

  if (
    touchedPaths.find((touchedPath) => extendsPath(touchedPath, path)) == null
  ) {
    touchedPaths.push(path)
  }

  for (const idTouch of idPathTouchesFor(path)) {
    if (
      touchedPaths.find((touchedPath) => extendsPath(touchedPath, idTouch)) ==
      null
    ) {
      touchedPaths.push(idTouch)
    }
  }
}

export const observe = (
  test: string | RegExp | PathTestFunction,
  callback: ObserverCallbackFunction
): Listener => {
  return new Listener(test, callback)
}

// the stop functions a proxy's .observe() hands out, and the Listener each stops
const stopFunctions = new WeakMap<Function, Listener>()

export const stopFunction = (listener: Listener): (() => void) => {
  const stop = () => unobserve(listener)
  stopFunctions.set(stop, listener)
  return stop
}

export const unobserve = (listener: Listener | (() => void)): void => {
  // a proxy's .observe() hands out a stop function, not the Listener (tosijs
  // #3485: a stored stop function passed here leaked the observer). Only
  // OUR stop functions: any other function is a mistake, commonly the
  // observer's own callback, and must throw rather than be called
  if (typeof listener === 'function') {
    const stopped = stopFunctions.get(listener)
    if (stopped === undefined) {
      throw new Error(
        'unobserve failed: pass the Listener observe() returned, or the stop ' +
          "function a proxy's .observe() returned, not the callback"
      )
    }
    listener = stopped
  }
  if (!removeListener(listener)) {
    throw new Error('unobserve failed, listener not found')
  }
}

// Remove a listener if it is still registered. unobserve() throws when it is
// not, so the drain in update(), retiring observers that asked to go
// (#5388), checked `listeners.includes()` before each unobserve: two scans
// for one removal, written out twice. The agent surface asks it too: a
// subscription may have retired itself, which is not an error there (#4252).
export const removeListener = (listener: Listener): boolean => {
  const index = listeners.indexOf(listener)
  if (index > -1) listeners.splice(index, 1)
  return index > -1
}

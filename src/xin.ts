/*{"parent": "managing-state", "order": 1, "title": "The Observer Proxy", "description": "How the tosi observer proxy works: an object wrapped in a proxy that surgically updates bound DOM elements when its properties change."}*/
/*#
# The Observer Proxy (tosi)

`tosi()` assigns an object passed to it to a global state object,
and returns an observer proxy (`BoxedProxy`, a JavaScript
[`Proxy`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Proxy)) wrapped around the global state object.

BoxedProxy wraps any object you pull out of it in an observer
proxy. It boxes booleans, numbers, and strings in lightweight proxies
that know their path and can access/modify the underlying value.

In rough terms:

```
const state = {}
const boxed = new Proxy(state, ...)
tosi = (obj<T>): BoxedProxy<T> => {
  Object.assign(state, obj)
  return boxed
}
```

This allows the following pattern, which gives Typescript a lot of useful
information for free, allowing autocomplete, etc. with a minimum of
boilerplate.

```
import { tosi, elements, bind } from 'tosijs'

const { prefs } = tosi({
  prefs: {
    theme: 'system',
    highcontrast: false
  }
})

// this example continues…
```

So `{ prefs: ... }` is assigned to the state object, and now `prefs`
holds the same stuff except it's wrapped in a `BoxedProxy`.

The `BoxedProxy` behaves just like the original object, except
that it:

- knows where it came from, so `prefs.path === 'prefs'`
- will automatically trigger updates if its properties are changed through it
- can return the underlying value:
  `prefs.value === prefs.valueOf() === the prefs property of the object passed to `tosi()`
- it will wrap its non-object properties in objects and wrap those objects
  in a BoxedProxy, so `prefs.theme.path === 'prefs.theme'`

```
prefs.theme.value === 'system'          // true
prefs.theme.path === 'prefs.theme'      // true
prefs.theme.valueOf() === 'system'      // true
String(prefs.theme) === 'system'        // true (via Symbol.toPrimitive)
```

The `BoxedProxy` observes changes made through it and updates bound elements
accordingly:

```
bind(document.body, prefs.theme, {
  toDOM(element, value) {
    element.classList.toggle('dark-mode', value === 'dark')
  }
})

const { select, option } = elements

document.body.append(
  select(
    { bindValue: prefs.theme },
    option('system'),
    option('dark'),
    option('light')
  )
)
```

Setting up the binding to `document.body` will set the `class`
appropriately, and modifying `prefs.theme` will update the
bound element automatically.

```
prefs.theme.value = 'dark'
```

> In javascript you can just write `prefs.theme = 'dark'` (TypeScript
> doesn't allow this due to asymmetric get/set type limitations).

This, in a nutshell, explains exactly what `tosijs` is designed to do.

`tosi` tracks state and allows you to bind data to your user interface
directly and with almost no code, with clean separation between business
logic and presentation.

The [`elements` proxy](/elements/) lets you build HTML elements with
data and event bindings more compactly and efficiently than you can using
JSX/TSX, and it deals in regular `HTMLElement`—no virtual DOM, transpilation
magic, spooky action at a distance, or any similar nonsense.

If you need to do complex bindings, the `bind` method lets you directly
link data to the DOM and automatically sets up observers for you.

`Component` lets you create reusable web-components.

`css` lets you write CSS economically and makes it easy to leverage the power
of CSS variables, while `Color` allows you to do color math quickly and
easily until similar functionality is added to CSS.

> In Finnish, *tosi* means true or really.
>
> As conceived, `tosi()` is an observer `Proxy` wrapped around your application's
> state. It's the **single source of truth for application state**.
>
> Note that the interactive examples on the tosijs.net website allow TypeScript
> but the Typescript is simply stripped to javascript using [sucrase](https://sucrase.io/).


## In a nutshell

`tosi()` registers your object as state and hands back an **observer proxy** for it.

- The object you registered is still your object, untouched. What you get back
  is a **proxy** of it:
  ```
  const foo = { bar: 'baz' }
  const { foo: fooProxy } = tosi({ foo })
  fooProxy.bar.value === 'baz'
  fooProxy !== foo             // it is a proxy
  fooProxy.value === foo       // and foo is still there
  ```
- If you change a property through the proxy, the change is **observed**, and
  anything listening for changes to the value at that **path** is notified.
- `bind` uses this to keep the page in step with the state.

In the following example there's a `<div>` and an `<input>`. The text of the
former and the value of the latter are bound to the **path**
`tosiExample.string`.

Open the example's **Console** tab and try `tosiExample.string = 'changed'`.
You can also turn on your browser's rendering tools to see how little of the
DOM is updated. And note that typing into the input field doesn't lose any
state: your text selection and insertion point are stable.

```js
import { tosi, elements } from 'tosijs'

const { tosiExample } = tosi({
  tosiExample: {
    string: 'hello, tosi'
  }
})

const { label, input, div, span } = elements

preview.append(
  div(
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 10
      }
    },
    div(tosiExample.string),
    label(
      span('Edit this'),
      input({ bindValue: tosiExample.string })
    )
  )
)
```

- a **path** typically resembles the way you'd reference a value inside
  a javascript object: `tosiExample.string`.
- an **index** into an array is written `foo.array[3]`: digits, with no sign,
  space or leading zero. Anything else in the brackets with no `=` names no
  row, so `foo.array[03]` reads `undefined` and a write to it throws.
- **id-paths** give you stable references to items in arrays, using a
  (hopefully unique) identifier. Instead of referring to an item as
  `foo.array[3]`, if it has an `id` of `abcd1234` its path can be
  `foo.array[id=abcd1234]`. This makes handling large arrays much more efficient.
- when you pull an object out of the proxy it comes wrapped in a proxy too,
  so it continues to know its path.

### A Calculator

```js
import { tosi, elements, touch } from 'tosijs'

// here's a vanilla javascript calculator
const calculator = {
  x: 4,
  y: 3,
  op: '+',
  result: 0,
  evaluate() {
    this.result = eval(`${this.x} ${this.op} ${this.y}`)
  }
}

calculator.evaluate()

const { calculatorExample } = tosi({ calculatorExample: calculator })

// now we'll give it a user interface…
const { input, select, option, div, span } = elements

preview.append(
  div(
    {
      onChange() {
        calculator.evaluate()
        touch(calculatorExample.result)
      }
    },
    input({ bindValue: calculatorExample.x, placeholder: 'x' }),
    select(
      {
        bindValue: calculatorExample.op
      },
      option('+'),
      option('-'),
      option({value: '*'}, '×'),
      option({value: '/'}, '÷'),
    ),
    input({ bindValue: calculatorExample.y, placeholder: 'y' }),
    span('='),
    span(calculatorExample.result)
  )
)
```

Important points:

- All registered state lives in a single object. It's a
  [Singleton](https://en.wikipedia.org/wiki/Singleton_pattern), and every proxy
  `tosi()` returns is a view of it.
- The proxy is an observer. It tracks changes made **through it**.
- Because `calculator.evaluate()` changes `calculator.result` directly, on the
  plain object, `touch()` is needed to say that the change occurred.
  See [Path Listener](/path-listener/) for more on `touch()`.

Changing state through the proxy is simple. Try this in the example's console:

```
calculatorExample.x = 17
```

This will update the `x` field in the calculator, but not the result.
The result is updated when a `change` event is triggered.

If you wanted the calculator to update based on *any* change to its
internal state, you could instead write:

```
observe('calculatorExample', () => {
  calculator.evaluate()
  touch(calculatorExample.result)
})
```

Now the `onChange` handler isn't necessary at all. `observe`
is documented in [Path Listener](/path-listener/).

```js
import { observe, boxed, elements } from 'tosijs'

const { h3, div } = elements

const history = div('This shows changes made to the preceding example')

preview.append(
  h3('Changes to the calculatorExample'),
  history
)

observe(/calculatorExample\./, path => {
  // an observer is told the path; `boxed` looks any registered path up
  const value = boxed[path].value
  history.insertBefore(div(`${path} = ${value}`), history.firstChild)
})
```

Now, if you make changes behind the proxy's back, by modifying the plain
object directly:

```
const rawEmails = await getEmails()
const { emails } = tosi({ emails: rawEmails })

// the proxy cannot see any of these
rawEmails.push(...)
rawEmails.splice(...)
rawEmails[17].from = '...'
```

Then nothing is notified and observers won't fire. So you `touch` the path
that changed:

```
import { touch } from 'tosijs'
touch(emails)        // or touch('emails')
```

In the calculator example, the vanilla `calculator` code calls `evaluate` behind
the proxy's back and uses `touch(calculatorExample.result)` to say that the
result has changed, which updates the DOM.

## How it works

The state is a bare object: effectively a map of names to values. The observer
proxy is a `Proxy` wrapped around it.

When you access the properties of an object in the state, the proxy wraps the
values in similar proxies, and tracks the **path** that got you there:

```
const { foo } = tosi({
  foo: {
    bar: 'baz',
    luhrman: {
      job: 'director'
    }
  }
})

const luhrman = foo.luhrman
```

`foo` is a `Proxy` wrapped around the original *untouched* object, and it knows it came from 'foo'.
Similarly `luhrman` is a `Proxy` that knows it came from 'foo.luhrman'.

If you **change** a value through a proxy, e.g.

```
foo.bar = 'bob'
luhrman.job = 'writer'
```

Then it will trigger any observers looking for relevant changes. And each change will fire the observer
and tell it the `path` that was changed. E.g. an observer watching `luhrman` will be fired if `luhrman`
or one of `luhrman`'s properties is changed.

**Deleting is a change too** (since 1.12.0). `delete luhrman.job` removes the
key and notifies `foo.luhrman.job`, so anything bound to it clears, and
`delete luhrman.value` deletes `foo.luhrman`, as `luhrman.value = x` writes it.
Deleting a row of a list (`delete app.items[1]`) removes it, as `splice` does,
rather than leaving a hole, and the list redraws. Before 1.12.0 a `delete`
changed the data and told no one, so the page kept showing what was gone.

## Scalars are boxed

Strings, numbers and booleans cannot carry a path, so the proxy **boxes** them:
it wraps each one in a lightweight proxy that knows its path and gives you the
underlying value on request.

```
const { test, box } = tosi({
  test: { answer: 42 },
  box: { pie: 'apple' },
})

test.answer.value === 42
box.pie.value === 'apple'
test.answer.path === 'test.answer'
box.pie.path === 'box.pie'
// valueOf() works for coercion
test.answer.valueOf() === 42
String(box.pie) === 'apple'
```

Boxed scalars also delegate to the underlying value's prototype methods,
so you can call string, number, and boolean methods directly:

```
box.pie.toUpperCase() === 'APPLE'
box.pie.startsWith('app') === true
box.pie.length === 5
test.answer.toFixed(2) === '42.00'
```

Boxing changes what you *get*, not what is stored. If you set `box.pie` to a
new string, a string is what is stored; your values are never altered.

### Why?!

Because a boxed value knows its path, you can write bindings with type-checking
and autocomplete and never use string literals. So something like this *just works*:

```
const div = elements.div({ textContent: box.pie })
```

…because `box.pie` carries its path, which is what is actually used for binding.
A bare `'apple'` could not.

Note the distinction: `textContent` binds a **proxy**. Given a path **string** it
would set literal text, so the string form needs the inline binding —
`bind: { value: 'box.pie', binding: 'text' }` — and you get no lint support or
autocomplete that way. (Also, in some cases, you might even mangle the names of
an object during minification, and the proxy will know the mangled name.)

### If you need the thing itself or the path to the thing…

`.tosi.path` gives you the path (`string`) of a proxy and `.tosi.value` (or
just `.value`) gives its "bare" value. The `tosiPath()` and `tosiValue()` functions do the
same and also work on non-proxies — `tosiPath(x)` returns `undefined` for a regular object,
so it doubles as a proxy test.

E.g.

```
tosiPath(luhrman) === 'foo.luhrman'     // true
const bareLuhrman = tosiValue(luhrman)  // not wrapped
```

You may want the thing itself to, for example, perform a large number of changes to an
object without firing observers. Then say that you have, using `touch`:

```
doTerribleThings(tosiValue(luhrman))
touch(luhrman)
```

### Comparing

There is a downside to boxing! `box.pie !== 'apple'` and even
`box.pie !== box.pie`, because they're proxies, not primitives.
This is critical for comparisons such as `===` and `!==`.
Always use `.value`, `tosiValue()`, or `valueOf()` when comparing:
`box.pie.value === 'apple'` or `tosiValue(box.pie) === 'apple'`.

The same goes for truthiness. A box is an object, so it is always truthy,
including a box for a path that is missing at any depth (since 1.11.1):
`if (box.order.seller)` is true whether or not there is a seller, and
`box.order.seller ?? 'none'` never gives `'none'`. Test the value:
`box.order.seller.value ?? 'none'`. TypeScript allows all of these, so
[`tosijs/eslint`](/eslint/) finds them for you.

## The `.tosi` accessor

Every boxed proxy has a `.tosi` property that provides the full observer API
without risk of name collisions. If your data has properties named `value`,
`path`, `observe`, etc., those will shadow the proxy's direct API — but `.tosi`
is always available.

| accessor | what it does |
| --- | --- |
| `.tosi.value` | The underlying value. Assign to it to change the state, which notifies observers and updates bound elements. |
| `.tosi.path` | The path as a string, e.g. `'app.user.name'`. |
| `.tosi.observe(callback)` | Calls `callback(path)` when the value changes. Returns a function that stops observing. |
| `.tosi.touch()` | Notifies observers and bound elements without changing the value, for a change the proxy could not see. |
| `.tosi.as(transformation)` | Transforms the value in a binding: `{ textContent: price.tosi.as((n) => n.toFixed(2)) }`. See [below](#proxytosiastransformation). |
| `.tosi.bind(element, binding, options?)` | Binds the value to an element you already have. |
| `.tosi.on(element, eventType)` | When the value is a function, makes it the handler for that event on the element. |
| `.tosi.binding(binding)` | Returns a `{ bind: … }` spec to pass to an element creator, for a custom binding. |
| `.tosi.listBinding(templateBuilder, options?)` | Binds an array to a container: returns what you spread into the container's creator. See [Array Bindings](/list-binding/). |
| `.tosi.listFind(selector, value)` | Finds an item of an array by a field's value (or by a DOM element in its row) and returns it proxied. |
| `.tosi.listUpdate(selector, newValue)` | Updates the matching item in place, or adds it if there is none. |
| `.tosi.listRemove(selector, value)` | Removes the matching item. Returns whether one was found. |

Use it wherever your data might have a property with one of those names. The
only reserved name is `tosi` itself — don't use it as a property name in your
data.

If you do have data with a `tosi` property, use `tosiAccessor(proxy)` or
the `TOSI_ACCESSOR` symbol directly — these are guaranteed collision-free:

```
import { tosiAccessor, TOSI_ACCESSOR } from 'tosijs'

const acc = tosiAccessor(proxy.foo)  // always works
const acc2 = proxy.foo[TOSI_ACCESSOR]  // also always works
acc.value  // underlying value
acc.path   // path string
```

## Direct helper properties

The same API is available directly on a boxed proxy, and this is the everyday
spelling: `app.user.name.value`, `app.user.name.observe(…)`. **These are not
deprecated.** Their one hazard is shadowing: if your data has its own property
called `value`, `path`, `observe` and so on, that property wins, and `.tosi.*`
(above) is how you reach the proxy's.

- `.value` gets or sets the underlying value
- `.path` gets the string path
- `.observe(callback)` watches for changes, returns an unsubscribe function
- `.touch()` forces an update notification
- `.bind(element, binding, options?)` binds the value to a DOM element
- `.on(element, eventType)` binds an event handler
- `.binding(binding)` returns an inline binding spec for use with elements
- `.listBinding(templateBuilder, options?)` returns a list binding spec
- `.as(transformation)` transforms the value in a binding
- `.valueOf()` / `.toJSON()` for type coercion (scalars also have `.toString()`)

Boxed scalars also expose all methods from the underlying primitive's prototype
(e.g. `.toUpperCase()`, `.startsWith()`, `.toFixed()`, `.length`, index access).

### Type coercion

`Number()`, `String()`, arithmetic, template literals, and `==` comparison
all work on boxed scalars via `Symbol.toPrimitive`:

    Number(proxy.score)       // 42
    String(proxy.name)        // 'Alice'
    proxy.score + 1           // 43
    `hello ${proxy.name}`     // 'hello Alice'
    proxy.score == 42         // true

**`Boolean()` is the exception** — in JavaScript, `Boolean(anyObject)` always
returns `true`. This is a language-level behavior, not a tosijs limitation
(`Boolean(new Boolean(false))` is also `true`). For boolean checks, use
`.value` or `.valueOf()`:

    // ❌ Always true — Boolean() on any object
    if (Boolean(proxy.flag)) ...

    // ✅ Correct
    if (proxy.flag.value) ...
    if (proxy.flag.valueOf()) ...

An array's `length` is a boxed number, so the same goes for it:
`if (proxy.items.length.value)`, not `if (proxy.items.length)`.

Arrays also have:
- `.tosi.listFind(selector, value)` finds an item by field and returns it proxied
- `.tosi.listFind(element)` finds the array item bound to a DOM element
- `.tosi.listUpdate(selector, newValue)` updates an existing item in place or pushes if not found
- `.tosi.listRemove(selector, value)` removes an item by field match

> Note: the `xinValue` / `xinPath` / `xinObserve` / `xinBind` / `xinOn`
> **properties** on a boxed proxy still work but are deprecated — use
> `.tosi.value`, `.tosi.path`, `.tosi.observe()` and friends.
>
> **The `tosiValue()` and `tosiPath()` FUNCTIONS are not deprecated.** They are
> canonical, they are what this file uses internally (26 call sites), and they
> accept a non-proxy — which `.tosi.value` cannot. Migrating off them onto
> `.tosi.*` loses that.

## `<proxy>.tosi.as(<transformation>)`

`.tosi.as()` lets you transform a proxied value in a binding. Use it when an
element should show something computed from the state and not the state itself:
a formatted price, a button that is disabled while a list is empty, a full name
made from a first and a last name.

    span({ textContent: cart.total.tosi.as((n) => `$${n.toFixed(2)}`) })
    button('Delete', { disabled: cart.items.tosi.as((list) => list.length === 0) })

You can pass the result anywhere you would pass the proxy itself. The element is
bound to the same path as usual, and the transformation is applied to the value
on its way to the element. This eliminates the need for most
[custom bindings](/binding-to-the-dom/#custom-binding).

Two things to know:

- It goes **one way**, from state to the element. There is nothing to write back.
- The transformation runs **only when its inputs have changed** (compared by
  identity). If something touches the path but the value is the same, it is
  skipped. An array or an object has changed when anything in it has, so a
  total made from a list stays right when one row is edited, and edits made
  together run it once.

> `.tosi.as()` was called `.take()` before 1.10.9. The old name still works and
> warns once.

### One value

```js
import { tosi, elements } from 'tosijs'

const { asDemo } = tosi({ asDemo: { count: 3, items: ['a', 'b', 'c'] } })

const { span, button } = elements

preview.append(
  span({ textContent: asDemo.count.tosi.as(n => `Count: ${n}`) }),
  button('Delete', {
    disabled: asDemo.items.tosi.as(list => list.length === 0),
  })
)
```

### Several values

To compute from more than one path, pass the other proxies before the function.
It is called with all of the current values whenever any of them changes.

```js
import { tosi, elements } from 'tosijs'

const { asMultiDemo } = tosi({
  asMultiDemo: { firstName: 'Alice', lastName: 'Smith' }
})

const { span, input, label } = elements

preview.append(
  span({ textContent: asMultiDemo.firstName.tosi.as(
    asMultiDemo.lastName,
    (first, last) => `${first} ${last}`
  ) }),
  label('First', input({ bindValue: asMultiDemo.firstName })),
  label('Last', input({ bindValue: asMultiDemo.lastName })),
)
```

### In a filtered list

To filter or sort a list, use the list binding's
[`filter` and `needle`](/list-binding/#filter-and-needle) options, not `.tosi.as()`
on the array: they were built for the job, keep each row bound to its item, and
are throttled.

`.tosi.as()` still has two uses here. The `needle` can be one, so the filter can
depend on a computed value (below, the search text in lower case), and it is the
way to show something about the list, such as a count. The filter runs again when
any of the paths involved changes, and the list still updates row by row.

```js
import { elements, tosi, touch } from 'tosijs'

const { asFilterDemo } = tosi({
  asFilterDemo: {
    search: '',
    items: [
      { id: 1, name: 'Alice', role: 'engineer' },
      { id: 2, name: 'Bob', role: 'designer' },
      { id: 3, name: 'Carol', role: 'engineer' },
      { id: 4, name: 'Dave', role: 'manager' },
      { id: 5, name: 'Eve', role: 'designer' },
    ]
  }
})

const { div, input, label, ul } = elements

preview.append(
  div(
    { style: { display: 'flex', flexDirection: 'column', gap: 10, padding: 10 } },
    label('Filter', input({
      placeholder: 'type to filter...',
      bindValue: asFilterDemo.search,
    })),
    div({
      textContent: asFilterDemo.items.tosi.as(
        asFilterDemo.search,
        (items, search) => {
          const s = search.toLowerCase()
          const count = s ? items.filter(i => i.name.toLowerCase().includes(s) || i.role.includes(s)).length : items.length
          return `Showing ${count} of ${items.length}`
        }
      ),
      style: { fontStyle: 'italic', opacity: 0.7 },
    }),
    ul(
      ...asFilterDemo.items.tosi.listBinding(
        ({li, span}, item) => li(
          span({ textContent: item.name, style: { fontWeight: 'bold' } }),
          ' — ',
          span({ textContent: item.role }),
        ),
        {
          idPath: 'id',
          filter: (items, needle) => needle
            ? items.filter(i => i.name.toLowerCase().includes(needle) || i.role.includes(needle))
            : items,
          needle: asFilterDemo.search.tosi.as(s => s.toLowerCase()),
        }
      )
    )
  )
)
```

## List Operations

When working with list-bound arrays, you often need to find, update, or remove
items efficiently. The `listFind`, `listUpdate`, and `listRemove` methods on
proxied arrays handle this with the same selector pattern used by `listBinding`.

### Selectors

All three methods use a **selector callback** to identify which field to match on.
The callback receives a placeholder proxy (the same `^` proxy trick used by
`listBinding`) and should return a property of the item:

    (item) => item.id        // match on the 'id' field
    (item) => item.uid       // match on 'uid'
    (item) => item.meta.key  // nested field paths work too

### `listFind(selector, value)` / `listFind(element)`

Find an item and return it as a proxied object (so mutations trigger observers):

    const item = app.items.tosi.listFind((item) => item.id, 'abc')
    if (item) {
      item.name.value = 'Updated'  // triggers observers + DOM updates
    }

You can also pass a DOM element to find the array item bound to it — useful
in click handlers on list-bound elements:

    container.addEventListener('click', (e) => {
      const item = app.items.tosi.listFind(e.target)
      if (item) console.log('Clicked:', item.name.value)
    })

### `listUpdate(selector, newValue)`

Upsert: update an existing item **in place** or push a new one. This is the
recommended way to update list items because it preserves object identity —
the `itemToElement` WeakMap still maps to the same DOM element, so no
teardown/recreation occurs:

    // Update existing — only changed properties fire observers
    app.items.tosi.listUpdate((item) => item.id, {
      id: 'abc', name: 'New Name', score: 100
    })

    // Item not found — pushes as new
    app.items.tosi.listUpdate((item) => item.id, {
      id: 'xyz', name: 'Brand New'
    })

Returns the proxied item (existing or newly pushed).

### `listRemove(selector, value)`

Remove an item by field match. Returns `true` if removed, `false` if not found:

    app.items.tosi.listRemove((item) => item.id, 'abc')  // true if found

### To Do List Example

Each of the features described thus far, along with the features of the
`elementCreator` functions provided by the [elements](/elements/) proxy
are designed to eliminate boilerplate, simplify your code, and reduce
the chance of making costly errors.

This example puts all of this together.

```js
import { elements, tosi } from 'tosijs'

const { todos } = tosi({
  todos: {
    list: [],
    newItem: ''
  }
})

const { h3, div, label, input, button, template } = elements

const addItem = () => {
  todos.list.push({
    description: todos.newItem.value
  })
  todos.newItem.value = ''
}

preview.append(
  h3('To do'),
  div(
    ...todos.list.tosi.listBinding(({ div }) =>
      div({ bind: { value: '^.description', binding: 'text' } })
    )
  ),
  div(
    input({
      placeholder: 'task',
      bindValue: todos.newItem,
      onKeyup(event) {
        if(event.key === 'Enter' && todos.newItem.value !== '') {
          addItem()
        }
      }
    }),
    button('Add', {
      disabled: todos.newItem.tosi.as(text => !text),
      onClick: addItem
    })
  )
)
```

## Under the hood: `xin`, `boxed` and `xinProxy()`

> You do not need any of this to use `tosijs`. Use `tosi()`. This section
> explains the implementation, and the older names you may meet in existing code.

There are two proxies over the same single state object, and both are exported:

- **`boxed`** is the one `tosi()` returns. It boxes scalars, as described above.
- **`xin`** is the older, raw proxy. It does **not** box scalars:
  `xin.box.pie === 'apple'`, a plain string with no `.value`, no `.path` and
  nothing to bind by reference.

Both accept a path as a string: `boxed['box.pie']` and `xin['box.pie']` look up
the same value, which is occasionally useful when all you have is a path (in an
observer callback, for instance).

`xin` is where the library began. It is a path-based implementation of the
**observer** or **pub/sub** pattern, designed to be simple to use, to work with
TypeScript's type-checking and autocompletion, and to need no build magic.

> `tosi()` was formerly called `boxedProxy()`.

After coding with `xin` for a while, it became apparent that a common pattern
was something like this:

    import myThing as _myThing from 'path/to/my-thing'
    import { xin } from 'tosijs'

    xin.myThing = _myThing
    export const myThing = xin.myThing as typeof _myThing

Now we can use the new `myThing` in a pretty intuitive way, leverage autocomplete
most of the time, and it's all pretty nice.

And because `myThing.path.to.something` is actually a `TosiProxy` we can actually
bind to it directly. So instead of typing (or mis-typing):

    customElement({bindValue: 'mything.path.to.something'}))

We can type the following and even use autocomplete:

    customElement({bindValue: mything.path.to.something}))

This gets you:

    const { myThing } = xinProxy({ myThing: ... })

And after working with that for a while, the question became, what if we could
leverage autocomplete even for non-object properties?

This gets us to:

    const { myThing } = tosi({ myThing: ... })

…(and also `boxed`). `boxedProxy()` is the old name for `tosi()`; it still
works and warns.

`boxed` and `boxedProxy` deliver a proxy wrapped around an object wrapped around
the original `string`, `boolean`, or `number`. This gets you autocomplete and
strong typing in general, at the cost of slight annoyances (e.g. having to write
`myThing.path.to.string.valueOf() === 'some value'`). That's the tradeoff. In
practice it's really very nice.

`xinProxy(foo)` takes an object of type T and returns a **`TosiProxy<T>`** — the
raw `xin` proxy, NOT a boxed one. **It is not an alias for `tosi()`.** `tosi()`
assigns into `boxed` and returns `boxed`; `xinProxy()` assigns into `xin` and
returns `xin`, and `xin` is created with `boxScalars: false`. So a scalar read
off an `xinProxy` result is the raw value: `foo.value`, `foo.path`,
`foo.observe()` and `[TOSI_ACCESSOR]` are all absent.

Prefer `tosi()` unless you specifically want unboxed scalars.

    import { tosi } from 'tosijs'

    const { foo, bar } = tosi({
      foo: 'bar',
      bar: {
        director: 'luhrmann'
      }
    })

This is syntax sugar for:

    import { boxed } from 'tosijs'

    const stuff = {
      foo: 'bar',
      bar: {
        director: 'luhrmann',
        born: 1962
      }
    }

    Object.assign(boxed, stuff)

    const { foo, bar } = boxed as TosiProxy<typeof stuff>

So, Typescript will know that `foo` is a `string` and `bar` is a `TosiProxy<typeof stuff.bar>`.

Now, `tosi()` is the same except replace `TosiProxy` with `BoxedProxy` and
now Typescript will know that `foo` is a `BoxedProxy<string>`, `bar` is a `BoxedProxy<typeof stuff.bar>`
and `bar.born` is a `BoxedProxy<number>`.

This lets you write bindings that support autocomplete and lint. Yay!

## `tosiUnique()`

`tosiUnique()` creates an observer proxy stored under a guaranteed unique key.
This is useful for component instances or any situation where you need
per-instance state without worrying about key collisions.

It returns a tuple of `[proxy, removeFunc]`:

- `proxy` is a `BoxedProxy<T>` — the observer proxy for your object
- `removeFunc` is a cleanup function that removes the state from the registry

If you pass an `owner` object (e.g. `this` in a component), the state will
be automatically cleaned up when the owner is garbage collected — no need
to call the remove function manually.

Typical usage in a component:

    class MyComponent extends Component {
      proxy = tosiUnique({ count: 0, name: '' }, this)[0]
    }

Or if you want explicit cleanup control:

    const [proxy, remove] = tosiUnique({ count: 0, name: '' })
    // ... later ...
    remove()
*/

import {
  TosiObject,
  TosiProxy,
  BoxedProxy,
  TosiArray,
  TosiValue,
  TosiBinding,
  PathTestFunction,
  ObserverCallbackFunction,
  TosiEventHandler,
} from './xin-types'
import { settings } from './settings'
import {
  Listener,
  touch,
  observe as _observe,
  unobserve,
  stopFunction,
  updates,
  OBSERVER_SHOULD_BE_REMOVED,
} from './path-listener'
import {
  getByPath,
  setByPath,
  deleteByPath,
  builtOnWrite,
  ROW_SUFFIX,
  assertSafeLeafKey,
  isContainer,
  byIdSegment,
  isInheritedBuiltIn,
} from './by-path'
import { getBind, getOn, registry, setXinProxy } from './registry'
import { ElementsProxy } from './elements-types'
import { elements } from './elements'
import {
  tosiValue,
  XIN_VALUE,
  XIN_PATH,
  XIN_OBSERVE,
  XIN_BIND,
  XIN_ON,
  TOSI_ACCESSOR,
  TAKE_DESCRIPTOR,
  getListInstance,
  warnDeprecated,
} from './metadata'

interface ProxyConstructor {
  revocable: <T extends object, P extends object>(
    target: T,
    handler: ProxyHandler<P>
  ) => { proxy: P; revoke: () => void }
  new <T extends object>(target: T, handler: ProxyHandler<T>): T
  new <T extends object, P extends object>(
    target: T,
    handler: ProxyHandler<P>
  ): P
}
declare let Proxy: ProxyConstructor

// list of Array functions that change the array
const ARRAY_MUTATIONS = [
  'sort',
  'splice',
  'copyWithin',
  'fill',
  'pop',
  'push',
  'reverse',
  'shift',
  'unshift',
]

// in essence this very liberally matches foo ( .bar | [17] | [id=123] ) *
const validPath =
  /^\.?([^.[\](),])+(\.[^.[\](),]+|\[\d+\]|\[[^=[\](),]*=[^[\]()]+\])*$/

const isValidPath = (path: string): boolean => validPath.test(path)

const extendPath = (path = '', prop = ''): string => {
  if (path === '') {
    return prop
  } else {
    if (prop.startsWith('[') && prop.endsWith(']')) {
      // already a bracketed segment — the compound-path branch hands us
      // basePaths like '[0]' or '[id=x]'. Append verbatim: re-bracketing
      // produced 'list[[id=x]]' and dot-joining produced 'list.[0]', either
      // way a malformed path whose bindings never resolve or fire
      return `${path}${prop}`
    } else if (prop.match(/^\d+$/) !== null || prop.includes('=')) {
      return `${path}[${prop}]`
    } else {
      return `${path}.${prop}`
    }
  }
}

// Single shared target for all boxed scalar proxies - the proxy handler
// closure contains all the actual information (path), and values are
// always read from/written to the registry
const boxedScalarTarget = {}

/**
 * What a read hands out for `value` at `path`: a proxy over an object, an array
 * or a function (bound to `owner`, whose method it is), and for anything else a
 * box, or the value itself where scalars aren't boxed. The get trap made this
 * choice in seven places (#5443).
 */
const wrap = (
  value: any,
  path: string,
  boxScalars: boolean,
  owner?: any
): any => {
  const container = isContainer(value)
  if (!container && !boxScalars) return value
  let target = container ? tosiValue(value) : boxedScalarTarget
  if (owner !== undefined && typeof target === 'function')
    target = target.bind(owner)
  return new Proxy(target, regHandler(path, boxScalars))
}

const listElement = () => new Proxy({}, regHandler('^', true))

// List operation helpers

const selectorToFieldPath = (selector: (item: any) => any): string => {
  const result = selector(listElement())
  const resultPath = result?.path
  if (!resultPath?.startsWith('^.')) {
    throw new Error('selector must return a property of the item')
  }
  return resultPath.substring(2)
}

const findByField = (target: any[], fieldPath: string, value: any): number =>
  target.findIndex((item) => `${getByPath(item, fieldPath)}` === `${value}`)

const makeListMethods = (path: string) => {
  const getLiveArray = (): any[] => {
    const live = getByPath(registry, path)
    return Array.isArray(live) ? live : []
  }
  return {
    listFind(selectorOrElement: any, value?: any) {
      const live = getLiveArray()
      if (selectorOrElement instanceof Element) {
        const rawItem = getListInstance(selectorOrElement)?.item
        if (rawItem == null) return undefined
        const index = live.indexOf(rawItem)
        return index !== -1 ? boxed[path][index] : undefined
      }
      const fieldPath = selectorToFieldPath(selectorOrElement)
      const index = findByField(live, fieldPath, value)
      return index !== -1 ? boxed[path][index] : undefined
    },

    listUpdate(selector: any, newValue: any) {
      const live = getLiveArray()
      const fieldPath = selectorToFieldPath(selector)
      const matchValue = getByPath(newValue, fieldPath)
      const index = findByField(live, fieldPath, matchValue)
      if (index !== -1) {
        const proxiedItem = boxed[path][index]
        for (const key of Object.keys(newValue)) {
          proxiedItem[key] = (newValue as any)[key]
        }
        return proxiedItem
      }
      boxed[path].push(newValue)
      return boxed[path][getLiveArray().length - 1]
    },

    listRemove(selector: any, value: any) {
      const live = getLiveArray()
      const fieldPath = selectorToFieldPath(selector)
      const index = findByField(live, fieldPath, value)
      if (index === -1) return false
      boxed[path].splice(index, 1)
      return true
    },
  }
}

// Single deprecation warning for all legacy property names
let deprecationWarned = false
function warnDeprecation() {
  if (!deprecationWarned) {
    console.warn(
      // NAME ONLY WHAT IS ACTUALLY DEPRECATED. This message used to say
      // "xinValue, tosiValue, xinPath, tosiPath ... are deprecated", which is
      // false for two of them: `tosiValue()` and `tosiPath()` are the
      // CANONICAL free functions (metadata.ts), they work on non-proxies, and
      // this file alone calls `tosiValue` 22 times. A user obeying the warning
      // migrated off the recommended API. The deprecated things are the
      // PROPERTY spellings and the `xin*` free functions.
      'The .xinValue / .tosiValue / .xinPath / .tosiPath properties and the ' +
        'xinValue() / xinPath() functions are deprecated. Use .tosi.value, ' +
        '.tosi.path, .tosi.observe() — or the tosiValue() / tosiPath() ' +
        'functions, which are NOT deprecated and work on non-proxies too.'
    )
    deprecationWarned = true
  }
}

// Check if target is a boxed scalar proxy
const isBoxedScalar = (target: any): boolean => {
  return target === boxedScalarTarget
}

// Accessor handler — wraps the same target, dispatches accessor API via get/set
const accessorHandler = (path: string, target: any): ProxyHandler<any> => ({
  get(_t, prop) {
    switch (prop) {
      case 'value':
        return getByPath(registry, path)
      case 'path':
        return path
      case 'touch':
        return () => touch(path)
      case 'observe':
        return (callback: ObserverCallbackFunction) => {
          return stopFunction(_observe(path, callback))
        }
      case 'bind':
        return (
          element: Element,
          binding: TosiBinding,
          options?: TosiObject
        ) => {
          getBind()(element, path, binding, options)
        }
      case 'on': {
        const val =
          target === boxedScalarTarget
            ? getByPath(registry, path)
            : target.valueOf
              ? target.valueOf()
              : target
        return (
          element: HTMLElement,
          eventType: keyof HTMLElementEventMap
        ): VoidFunction => getOn()(element, eventType, val as TosiEventHandler)
      }
      case 'binding':
        return (binding: TosiBinding) => ({
          bind: { value: path, binding },
        })
      case 'listBinding':
        return (
          content: (
            e: ElementsProxy,
            obj: BoxedProxy,
            columnIndex?: number
          ) => Element = ({ span }) =>
            // NOT `{ textContent: '^' }` — that sets the LITERAL string. A
            // path only binds through the inline `bind` form; `textContent`
            // binds a proxy, not a path.
            span({ bind: { value: '^', binding: 'text' } }),
          options: TosiObject = {}
        ) => {
          const n = options.virtual?.itemsPerRow ?? 1
          const templates = []
          for (let col = 0; col < n; col++) {
            templates.push(content(elements, listElement(), col))
          }
          return [
            // `bindList` is the low-level prop form and this is its sugar.
            // (An earlier fix emitted `{ bind: { binding: 'list', options } }`
            // to dodge a deprecation warning — which collided with a caller's
            // own `bind:` and silently destroyed the list. The warning was the
            // bug; the key is fine.)
            { bindList: { value: path, ...options } },
            elements.template(...templates),
          ]
        }
      case 'listFind':
      case 'listUpdate':
      case 'listRemove':
        return makeListMethods(path)[
          prop as 'listFind' | 'listUpdate' | 'listRemove'
        ]
      case 'take':
        warnDeprecated(
          'take',
          '.take() is deprecated: it has been renamed .as() — proxy.tosi.as(transform)'
        )
      // falls through
      case 'as':
        return (...args: any[]) => {
          const transform = args[args.length - 1]
          const extraSources = args.slice(0, -1)
          const extraPaths = extraSources.map((p: any) =>
            typeof p === 'string' ? p : p[XIN_PATH]
          )
          return {
            [TAKE_DESCRIPTOR]: true,
            paths: [path, ...extraPaths],
            transform,
          }
        }
    }
    return undefined
  },
  set(_t, prop, v) {
    if (prop === 'value') {
      // the root proxy's write, so the accessor's `.value =` is the same
      // write as every other (it had its own copy, which skipped unwrapping
      // proxied children)
      xin[path] = v
      return true
    }
    return false
  },
})

const makeTosiAccessor = (path: string, target: any) =>
  new Proxy(target, accessorHandler(path, target))

// Accessor API property names — looked up on every get, so use a Set
/**
 * THE ACCESSOR SURFACE, AS DATA. This list is what the `get` trap actually
 * serves — it is the implementation's own answer to "what is the accessor
 * API", and therefore the only authoritative one.
 *
 * It is `as const` so the TYPES can be checked against it rather than
 * hand-restating it. Six declaration surfaces describe this one proxy
 * (`TosiAccessor`, `TosiProps`, `BoxedScalarAPI`, `BoxedArrayProps`,
 * `BoxedScalar`, `BoxedProxy`), nothing kept them in sync, and they drifted:
 * `tosiBinding` was present on two and missing from a third for an unknown
 * number of releases. `src/type-surface.test.ts` now fails if a name here is
 * absent from the declared accessor type.
 */
export const ACCESSOR_PROP_NAMES = [
  'path',
  'value',
  'touch',
  'observe',
  'bind',
  'on',
  'binding',
  'listBinding',
  'listFind',
  'listUpdate',
  'listRemove',
  'as',
  'take',
] as const

const ACCESSOR_PROPS = new Set<string>(ACCESSOR_PROP_NAMES)

/*
 * SYMBOLS ARE NOT DEPRECATED — they are the unshadowable escape hatch, and the
 * library uses them internally (bind.ts alone reads `[XIN_PATH]` eight times).
 * They were in the same map as the deprecated STRING spellings, so every one of
 * those internal reads fired "xinValue, tosiValue, xinPath, tosiPath … are
 * deprecated" at the consumer, for API the consumer never touched (tosijs#31).
 *
 * Split: symbols resolve silently, strings warn.
 */
const SYMBOL_MAP = new Map<symbol, string>([
  [XIN_PATH, 'path'],
  [XIN_VALUE, 'value'],
  // ONLY THESE TWO. `XIN_OBSERVE` and `XIN_ON` are *strings* — 'xinObserve'
  // and 'xinOn', the deprecated spellings themselves — so they belong in
  // LEGACY_MAP and must keep warning. tsc caught this; the first draft
  // silenced two genuinely deprecated names.
])

// Legacy/deprecated property names → accessor property they map to
const LEGACY_MAP = new Map<string | symbol, string>([
  [XIN_PATH, 'path'],
  ['xinPath', 'path'],
  ['tosiPath', 'path'],
  [XIN_VALUE, 'value'],
  ['xinValue', 'value'],
  ['tosiValue', 'value'],
  [XIN_OBSERVE, 'observe'], // the string 'xinObserve'
  ['tosiObserve', 'observe'],
  [XIN_ON, 'on'], // 'xinOn'
  ['tosiOn', 'on'],
  [XIN_BIND, 'bind'], // 'xinBind'
  ['tosiBind', 'bind'],
  ['tosiBinding', 'binding'],
  ['tosiListBinding', 'listBinding'],
])

const regHandler = (
  path: string,
  boxScalars: boolean
): ProxyHandler<TosiObject> => ({
  get(target: TosiObject | TosiArray, _prop: string | symbol): TosiValue {
    // `proxy['__proto__']` reached the raw prototype: `Object.prototype
    // instanceof Object` is false, so it fell to the scalar branch and came
    // back unwrapped, and a boxed string's passthrough handed out
    // String.prototype the same way. Either was then writable directly
    // (GitHub #56). Checked here for the scalar branch, and again below on
    // the key as NORMALISED (brackets stripped): '[__proto__]' and
    // 'a.map[__proto__]' got past a check of the raw spelling alone.
    //
    // THIS IS NOT THE WHOLE GUARD, and a comment here once said it was ("the
    // compound branch re-enters this trap for each part, so every spelling
    // reaches it"). The compound branch re-enters the trap for the SUB-path;
    // its BASE is resolved by getByPath, so 'map.__proto__.value' and
    // 'map[=__proto__].value' never reached a check and returned the raw
    // prototype (1.10.13 review, B1). The guard for every path read is in
    // getByPath, the one function compound paths and `.value` resolve
    // through. These checks cover the key this trap reads itself.
    if (typeof _prop === 'string') assertSafeLeafKey(_prop)

    // .tosi / TOSI_ACCESSOR — collision-free accessor API
    if ((_prop === 'tosi' || _prop === TOSI_ACCESSOR) && boxScalars) {
      return makeTosiAccessor(path, target)
    }

    // For boxed scalars, intercept property access - value always comes from registry
    if (isBoxedScalar(target)) {
      const getValue = () => getByPath(registry, path)

      // Coercion methods — must live on the main proxy
      switch (_prop) {
        case 'valueOf':
        case 'toJSON':
          return () => getValue()
        case Symbol.toPrimitive:
          return (hint: string) => {
            const val = getValue()
            if (hint === 'number') return Number(val)
            if (hint === 'string') return String(val)
            return val
          }
        case 'toString':
          return () => String(getValue())
      }

      // Accessor API — delegate to accessor proxy
      if (ACCESSOR_PROPS.has(_prop as string)) {
        return makeTosiAccessor(path, target)[_prop]
      }

      // Symbol escape hatches — current API, resolve silently
      const bySymbol =
        typeof _prop === 'symbol' ? SYMBOL_MAP.get(_prop) : undefined
      if (bySymbol !== undefined) {
        return makeTosiAccessor(path, target)[bySymbol]
      }

      // Deprecated prefixed names — delegate to accessor
      const mapped = LEGACY_MAP.get(_prop)
      if (mapped !== undefined) {
        warnDeprecation()
        return makeTosiAccessor(path, target)[mapped]
      }

      const val = getValue()
      // A box held from before its path held an object (a field of an
      // optional record, read while the record lacked it) answers a key the
      // way a fresh read would, so its children are boxes too. An array
      // answers a symbol so as well: `for…of` over a held box asked for the
      // iterator, got the raw array's, and handed out raw rows (#5390).
      if (
        isContainer(val) &&
        (typeof _prop === 'string' || Array.isArray(val))
      ) {
        return wrap(val, path, boxScalars)[_prop]
      }

      // Delegate to underlying primitive for unrecognized properties
      // (string methods, number methods, index access, etc.)
      if (val != null) {
        const wrapped = Object(val)
        if (_prop in wrapped) {
          const member = wrapped[_prop]
          return typeof member === 'function' ? member.bind(wrapped) : member
        }
      }

      // A key under a missing value is a missing path, and a missing path
      // gets a box at every depth, as it does one level down (the object
      // branch below), so `record.seller.for.tosi` binds before `seller`
      // exists (#5320). Building-Apps.md promises this.
      if (val == null && typeof _prop === 'string') {
        return wrap(undefined, extendPath(path, _prop), true)
      }

      return undefined
    }

    // valueOf/toJSON — must override the inherited Object.prototype versions.
    // RESOLVED BY PATH, not from the captured target: a held object proxy whose
    // parent was replaced must not serialize the value it was created over.
    if (boxScalars && (_prop === 'valueOf' || _prop === 'toJSON')) {
      return () => getByPath(registry, path)
    }

    // For non-boxed-scalar objects: accessor API (only when not shadowed by target)
    if (
      boxScalars &&
      !(_prop in target) &&
      ACCESSOR_PROPS.has(_prop as string)
    ) {
      return makeTosiAccessor(path, target)[_prop]
    }

    // Legacy prefixed API — works for both xin and boxed proxies
    const legacyMapped = LEGACY_MAP.get(_prop)
    if (legacyMapped !== undefined) {
      return makeTosiAccessor(path, target)[legacyMapped]
    }
    if (typeof _prop === 'symbol') {
      return (target as TosiObject)[_prop]
    }

    // Check for non-configurable, non-writable properties (e.g., String character indices)
    // Proxy invariant: must return the exact target value for such properties
    const descriptor = Object.getOwnPropertyDescriptor(target, _prop)
    if (
      descriptor &&
      !descriptor.configurable &&
      !descriptor.writable &&
      'value' in descriptor
    ) {
      return descriptor.value
    }

    let prop = _prop
    const compoundProp =
      prop.match(/^([^.[]+)\.(.+)$/) ?? // basePath.subPath (omit '.')
      prop.match(/^([^\]]+)(\[.+)/) ?? // basePath[subPath
      prop.match(/^(\[[^\]]+\])\.(.+)$/) ?? // [basePath].subPath (omit '.')
      prop.match(/^(\[[^\]]+\])(\[.+)$/) // [basePath][subPath (keeps its '[', #5443)
    if (compoundProp !== null) {
      const [, basePath, subPath] = compoundProp
      const currentPath = extendPath(path, basePath)
      const value = getByPath(target, basePath)
      // the last key of a path in one string, which no walk checks: without
      // this a binding to `row.constructor` rendered `function Object() {…}`
      // (#4383). Reached by property (`row.constructor`) it is JavaScript's
      if (isInheritedBuiltIn(value, subPath))
        return wrap(undefined, extendPath(currentPath, subPath), boxScalars)
      // The base answers the rest of the path the way a chained read does, so
      // `boxed['a.missing.deeper']` is a box like `a.missing.deeper` (#5320)
      return isContainer(value) || boxScalars
        ? wrap(value, currentPath, boxScalars)[subPath]
        : value
    }
    if (prop.startsWith('[') && prop.endsWith(']')) {
      prop = prop.substring(1, prop.length - 1)
      // a bracket is path syntax wherever it is used, so `[constructor]` is
      // never JavaScript's: it gave `bound Object` (1.12.0 review, M1)
      if (isInheritedBuiltIn(target, prop))
        return wrap(undefined, extendPath(path, _prop), boxScalars)
    }
    assertSafeLeafKey(prop)
    // `[=key]` is a KEY spelled as an id segment, so its key is what follows
    // the '=' and it takes the same rule. It was the one spelling the 1.10.11
    // guard did not normalise: `proxy['[=__proto__]']` passed the check as
    // '=__proto__', came back as a boxed scalar, and its `.value` (read by
    // path, and by-path's reads were unguarded then) was the raw prototype.
    if (prop.charCodeAt(0) === 61 /* = */) assertSafeLeafKey(prop.slice(1))
    if (
      (!Array.isArray(target) && target[prop] !== undefined) ||
      (Array.isArray(target) && prop.includes('='))
    ) {
      let value: TosiValue
      if (prop.includes('=')) {
        // ASK THE PATH ENGINE which row an id segment names. This split the
        // segment on every '=' and searched the array itself, so an id that
        // contains one matched another row: `[id=YWJj=]` (base64 padding)
        // returned the item whose id is `YWJj`, while the same path with a
        // property after it (which already went through by-path) found the
        // right one. Two lookups for one question, and they differed.
        //
        // Only a REAL id segment goes to the engine. `[=text]` on an array
        // stays what it was here (the item whose text is `text`): in the
        // engine it is a property read of the array, inherited members
        // included, and sending it there made `list[=__proto__]` hand out
        // Array.prototype. The two still differ on it (board #4261).
        value =
          prop.charCodeAt(0) === 61 /* = */
            ? (target as TosiArray).find(
                (candidate: any) => `${candidate}` === prop.slice(1)
              )
            : byIdSegment(target as any[], prop)
      } else {
        // we're working around Typescript's incorrect understanding of arrays
        value = (target as TosiArray)[prop as unknown as number]
      }
      return wrap(value, extendPath(path, prop), boxScalars, target)
    } else if (Array.isArray(target)) {
      const value = target[prop as unknown as number]
      return typeof value === 'function'
        ? (...items: any[]) => {
            // Unwrap any proxied/boxed values before passing to array methods
            // to prevent proxy objects from leaking into the underlying data
            const unwrappedItems = items.map((item) => tosiValue(item))
            const result = value.apply(target, unwrappedItems)
            if (ARRAY_MUTATIONS.includes(prop)) {
              touch(path)
            }
            // Wrap results from methods that return array items by reference
            if (result != null && typeof result === 'object') {
              if (prop === 'find' || prop === 'findLast' || prop === 'at') {
                const index = target.indexOf(result)
                if (index !== -1)
                  return wrap(result, extendPath(path, `${index}`), boxScalars)
              }
            }
            return result
          }
        : wrap(value, extendPath(path, prop), boxScalars)
    } else {
      // not an array, and `target[prop]` is undefined (the first branch
      // took every other case)
      return wrap(undefined, extendPath(path, prop), boxScalars)
    }
  },
  set(target, prop: string | symbol, value: any) {
    value = tosiValue(value)
    // A symbol key (other than the XIN_VALUE boxed-value escape hatch) is not
    // a state path — store it on the target directly. extendPath would call
    // prop.match() on it and throw. Mirrors the get trap, which passes
    // symbols through.
    if (typeof prop === 'symbol' && prop !== XIN_VALUE) {
      ;(target as any)[prop] = value
      return true
    }
    // Shallow-unwrap proxied children (e.g. from { ...proxy } spreads). Only
    // rewrite WRITABLE DATA properties: a getter/setter (computed properties are
    // legal state) or a non-writable property can't be reassigned and would throw
    // "Attempted to assign to readonly property". Reading the descriptor (rather
    // than value[k]) also means we never invoke a getter just to register state.
    if (value !== null && typeof value === 'object') {
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          const desc = Object.getOwnPropertyDescriptor(value, i)
          if (desc === undefined || desc.writable !== true) continue
          if (desc.value !== null && typeof desc.value === 'object') {
            value[i] = tosiValue(desc.value)
          }
        }
      } else {
        for (const k of Object.keys(value)) {
          const desc = Object.getOwnPropertyDescriptor(value, k)
          if (desc === undefined || desc.writable !== true) continue
          if (desc.value !== null && typeof desc.value === 'object') {
            value[k] = tosiValue(desc.value)
          }
        }
      }
    }
    const fullPath = writePath(path, boxScalars, target, prop)
    const existing = tosiValue(xin[fullPath])
    if (existing !== value && setByPath(registry, fullPath, value)) {
      if (builtOnWrite()) warnMissingRecord(fullPath)
      touch(fullPath)
    }
    return true
  },
  // `delete app.user.name` notifies like a write (#5508). Without this trap
  // JavaScript deleted the key from the stored object and told no one, so
  // bound elements kept showing it. A symbol key is not a path (see set).
  // Deleting `list[1]` or `list[id=7]` removes the row (deleteByPath), which
  // moves every row after it, so the LIST changed: touching only the row
  // made a bound list update that one row and show `a,c,c`
  deleteProperty(target, prop: string | symbol) {
    if (typeof prop === 'symbol' && prop !== XIN_VALUE) {
      return delete (target as any)[prop]
    }
    const fullPath = writePath(path, boxScalars, target, prop)
    if (deleteByPath(registry, fullPath)) {
      touch(fullPath.replace(ROW_SUFFIX, ''))
    }
    return true
  },
})

// A write through a missing record creates it, and says so once per path
// (owner, 2026-12-20): the data it was meant for may not have arrived. A
// write through null throws instead (#5480). Advice, so settings.quiet
// silences it, and the reasons are on the page it links (#4285). Only proxy
// writes reach it: share and sync deltas go to setByPath directly
const missingRecordWarned = new Set<string>()
const warnMissingRecord = (path: string): void => {
  if (settings.quiet !== true && !missingRecordWarned.has(path)) {
    missingRecordWarned.add(path)
    console.warn(
      `tosijs: writing ${path} created the missing record above it; ` +
        'the data may not have arrived yet. ' +
        'https://tosijs.net/Building-Apps/#deeply-async-by-default'
    )
  }
}

// The path a write or a delete through a proxy names. `.value` names the
// box's own path, for boxed scalars AND boxed objects/arrays — UNLESS the
// target has a real 'value' member, mirroring the get side's shadowing rule:
// with { slider: { value: 5, … } }, boxed.slider.value reads 5, so assigning
// it must write slider.value, not replace the whole slider with the scalar.
// The symbol key (XIN_VALUE) remains the unshadowable escape hatch.
const writePath = (
  path: string,
  boxScalars: boolean,
  target: any,
  prop: string | symbol
): string => {
  const fullPath =
    prop === XIN_VALUE ||
    prop === 'xinValue' ||
    prop === 'tosiValue' ||
    (prop === 'value' &&
      (isBoxedScalar(target) || (boxScalars && !('value' in target))))
      ? path
      : extendPath(path, prop as string)
  if (!isValidPath(fullPath)) throw new Error(`invalid path ${fullPath}`)
  return fullPath
}

const observe = (
  test: string | RegExp | PathTestFunction,
  callback: string | ObserverCallbackFunction
): Listener => {
  const func = typeof callback === 'function' ? callback : xin[callback]

  if (typeof func !== 'function') {
    throw new Error(
      `observe expects a function or path to a function, ${
        callback as string
      } is neither`
    )
  }

  return _observe(test, func as ObserverCallbackFunction)
}

const xin = new Proxy<TosiObject, TosiProxy<TosiObject>>(
  registry,
  regHandler('', false)
)

// Register xin proxy for use by bind.ts (breaks circular dependency)
setXinProxy(xin)

const boxed = new Proxy<TosiObject, BoxedProxy<TosiObject>>(
  registry,
  regHandler('', true)
)

// settings and isValidPath are only used for internal testing
export {
  xin,
  boxed,
  updates,
  touch,
  observe,
  unobserve,
  settings,
  isValidPath,
  OBSERVER_SHOULD_BE_REMOVED,
}

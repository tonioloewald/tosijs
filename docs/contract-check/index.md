# Contract Validation

Contracts (a component's `static contract`, an element's inline `contract`)
are enforced by one gate, shared by every declaration site. The gate is two
layers:

1. the **built-in structural subset** — `type`, `enum`, `const`. Zero
   dependencies, always on, covers the common case. Since 1.11.1 `type` may
   be an array (`['string', 'null']`), and `number` and `integer` exclude
   `NaN` and `±Infinity`.
2. an optional **full schema engine** you register. Everything else a schema
   can say (`required`, `minimum`, `pattern`, `items`, …) is inert until you
   plug one in — tosijs warns once per unenforceable keyword set so a
   contract never quietly means less than it says.

    import { setContractValidator } from 'tosijs'
    import { contractValidator } from 'tosijs-schema' // 1.15 or later

    setContractValidator(contractValidator)

`contractValidator` checks every item, never throws, and says why. A schema
that uses something it can't enforce, a misspelt keyword say, is refused for
every value, with the keyword named, so a contract never means less than it
says.

You can write your own. A validator returns `true` for a valid value, and
**anything else is a violation**. A plain `false` is reported as "schema
violation"; return an `Error` to say why, and its `message` becomes the reason:

    setContractValidator((value, schema) =>
      myCheck(value, schema) || new Error('what is wrong with it')
    )

> **Don't pass tosijs-schema's `validate` itself.** It gives no reason, and
> before tosijs-schema 1.16 it checked a SAMPLE of a large array or object,
> which a writer can predict. If you can't use 1.15 or later, pass
> `(value, schema) => validate(value, schema, { strict: true })`.

> **Before 1.10.13 only an `Error` counted.** A validator that returned
> `false` was read as "valid", so a boolean validator enforced nothing, and
> installing it silenced the unenforced-keyword warning too. That warning
> told you to pass tosijs-schema's `validate` in directly, which is a boolean
> validator. Affects 1.8.0 to 1.10.12; if you registered a validator that
> returns a boolean, upgrade, and make it strict.

## The plug is process-global

Whoever calls it last decides what "valid" means for the whole app. So:

- **Replacing an installed validator warns**, naming what was swapped for
  what. Removing one (`setContractValidator(null)`) warns too: uninstalling
  enforcement is the same event wearing a different hat.
- **`getContractValidator()`** reads back what is actually installed, so an
  app, a test, or an audit can assert on it rather than assume.

Re-registering the *same* function is a no-op (a module evaluated twice, or
hot reload). The built-in subset keeps running whatever happens here.

> **`{ final: true }` is a no-op since 1.11.0.** It made a later replacement
> throw, as a defence against code in your own bundle; code in your page can
> change what it likes, so the lock defended nothing. The warning above stays.

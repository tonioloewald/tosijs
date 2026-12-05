# Security policy

## Reporting a vulnerability

**Email `tloewald@gmail.com`** with `tosijs security` in the subject. Please do
not open a public issue for an unreported vulnerability.

Include what you have — a minimal reproduction is worth more than a careful
writeup, and a careful writeup is worth more than nothing. You should get an
acknowledgement within a few days.

This is a small project maintained by one person. There is no bounty and no
guaranteed response time. What there is: a private address, and a maintainer who
would rather hear about it from you than from a consumer.

## Supported versions

Fixes land on the current minor. There are no maintenance branches — if you are
on an older line, the upgrade path is forward.

| version | supported |
| --- | --- |
| the current minor | ✅ |
| anything older | ❌ — upgrade |

(Deliberately not numbered. A hardcoded table here said `1.11.x ✅ / ≤ 1.10.x ❌`
while the published `latest` was 1.10.2 — so the policy told every reporter their
version was unsupported and pointed them at a release that did not exist. It
shipped that way, because a renumber updated the two references further down this
file and missed these two.)

## Scope, and what the agent surface changes about it

Most of tosijs has no security boundary in it: it is a state library and a DOM
binding layer, running entirely in the page, with the same privileges as the
code that called it.

**The agent surface (`enableAgentInterface`) is a user interface, not a
security layer** (`DECISIONS.md`, 2026-12-05). It describes your app to
something that is not the author (a model-context host, a browser agent, an
automation) the way a screen describes it to a person. Its manifest curates
what an agent may see and depend on, so that an agent does not couple to your
implementation; it does not isolate data. It is CLOSED by default and refuses
every verb until you declare a manifest; `expose: 'all'` is a development
posture and says so at runtime. **Keep sensitive data out of the state you
expose**: an agent may read whatever lives under a root you list.

The path language is deliberately flexible (`rows[0]`, `rows.0`, `rows[id=r1]`,
`rows[label=x]` and `app[=key]` can all name one place), and the surface does
not try to make it an access-control system. The manifest's own scope fails
closed: a path is in scope only as a root or action was spelled, so another
spelling of an exposed place is refused.

`read()`, `changes()` and `when()` return exposed state as it is.
`describe()` shows what the screen shows: a password field, a hidden input, a
component that draws a password field (in its shadow root or its light DOM),
a `<select>` whose options include a marked one, and anything you mark
`data-tosi-secret` keep their value off the map, decided from the element (the
screen shows dots). Under a manifest, a binding to an undeclared path never
appears in the map, while what an element renders (text, a link's
destination, a contenteditable region's text) is shown, as on screen.

Two conveniences match the path as it was declared, and neither is a
boundary:

- a declared action (a write on, under or above it is refused);
- an inline contract.

Not covered, and out of scope (tosijs#32 and #52):

- another spelling of a declared action's or a contracted field's place;
- a write to a parent path, which skips an inline contract on a field beneath
  it (#4288).

Reports about this surface most likely to be real:

- a path the manifest does not cover reaching `read()`, `changes()` or
  `when()`, under any spelling, or an undeclared path's name appearing in
  `describe()`;
- a typed password, a hidden input's value or a `data-tosi-secret` region's
  content appearing in `describe()`;
- a write or `call()` reaching a path or action the manifest did not declare.

**Two more places take untrusted input and are in scope:**

- **`enableDeclarativeBinding()`** (opt-in): markup that is not the author's
  binds against explicit `read`/`write`/`actions` grants. In scope: markup
  reading, writing or calling anything ungranted; a bound value executing
  (script, style, an `on*` or HTML sink); a value granted only `read` acting
  (`href`, `src` and other non-inert targets); a write replacing a granted
  action. Not in scope: disclosure of what you granted `read` to whoever wrote
  the markup, including a bound field inside a `<form action>` elsewhere (a
  `form-action` CSP is the control for that).
- **The path sink** (`setByPath`, the proxy, `share()`/`sync()` inbound): a
  path or key from data must never reach the prototype chain, whatever its
  spelling. (One known residual, for READS: a path through an inherited
  `constructor`. See below.)

### Changed in 1.11.0

No boundary was fixed, because the agent surface is not one. One precaution
now covers more: through 1.10.15, `describe()` printed the typed value of a
password field drawn two or more levels deep inside a light-DOM component
(tosijs-ui's `<tosi-field type="password">`), so `tosi_describe` could copy it
to a model-context host; 1.11.0 withholds it (earlier versions not probed).
Following the scope above, the agent surface stopped treating itself as a
boundary: `read()`, `changes()` and `when()` no longer
withhold a path bound to a password field (they returned `⟨secret⟩`), and
`describe()` decides what to withhold from the element alone, with no paths
learned from the page. Under a manifest the map now shows what elements
render. Where the browser provides a WebMCP host, `tosi_write` now registers
wherever the surface allows writes (`write: true`, or `expose: 'all'`), with no
separate opt-in; `webmcp: false` keeps the surface off the host.
`setContractValidator(v, { final: true })` no longer locks the
validator: code in your page could replace it regardless. Details in
`CHANGELOG.md`.

### Decided in 1.10.15

No security fixes. The agent surface's scope is written down above: it is a
user interface whose manifest curates what an agent may depend on. Its
conveniences match the path as it was bound or declared, and tosijs#32 and
#52 (other spellings get past them) are closed as out of scope. A rewrite
that resolved every spelling to a place was reverted before the tag.

### Disclosed in 1.10.14

Fixed in 1.10.14, with the detail in `CHANGELOG.md`:

- **A malformed array index named a row.** The path engine read an index
  with `parseInt`, so `agent.read('rows[ 0].pw')` returned a secret that
  `rows[0].pw` withholds (1.8.0 to 1.10.13), and in any app `rows[0x2] = x`
  wrote row 0. An index is plain digits now; anything else names no row.

Known and still open, so not news if you find them:

- **The agent surface's gates compare the path as the caller spelled it**,
  1.8.0 onwards (tosijs#32 and #52; out of scope since 1.10.15, see Scope
  above). The rule: a place named by a
  different spelling from the one its binding or declaration used gets past
  the gates in `read()`, `describe()`, `changes()` and `write()`. That holds
  for an index, a dotted index, an id selector, `[=key]` and any
  `[prop=value]` selector, in either direction, whether or not the list has
  an `idPath`. Examples: `app[=login].password`; `list[label=work]`;
  `rows.0.pw` or `rows[id=r1].pw` where the binding spells `rows[0].pw`, also
  after a sort or an id edit; `users.42.password` where it spells
  `users[42]`; a selector on the secret field (`cards[pin=0917]`) that
  answers whether a guess is right; `describe()` through a second element
  bound under another spelling; `changes()` under a row's id spelling after
  the rows move; `write('app[=checkout]', x)` and `write('rows[id=r1].go', x)`
  over a declared action; `write('app.gate[=level]', x)` past an inline
  contract. A fix that resolved every spelling to one string was reverted
  before the 1.10.14 tag, because its review found it opened worse routes
  (`CHANGELOG.md`, 1.10.14).
- **A read through an inherited `constructor`** returns the built-in
  constructor, and from it the prototype (`boxed.x.constructor.prototype.value`).
  Writes through the proxy are refused; the hand-out is to code that mutates
  what it read.
- **A write to a parent path skips an inline contract** on a field beneath
  it: `agent.write('app.form', {...})` where an element binds `app.form.level`
  with a contract.

Since 1.10.15 the first of these is out of scope rather than open, and
since 1.11.0 no path is withheld by spelling at all; the "most likely to be
real" list under Scope says what is a bug.

### Disclosed in 1.10.13

Fixed in 1.10.13, with the detail in `CHANGELOG.md`:

- **A read could hand out a built-in prototype** through a `__proto__`
  segment: the `[=__proto__]` spelling, or `__proto__` anywhere but the end
  of a path. Every version tested from 1.6.0. App code that then changed
  what it had read changed every object; under `expose: 'all'`,
  `agent.call()` could run a prototype's method. The path engine refuses
  `__proto__` for reads now, as it did for writes.
- **A contract validator that returned `false` enforced nothing**, 1.8.0 to
  1.10.12. Register tosijs-schema's `validate` with `{ strict: true }`: bare,
  it samples.
- **Appending `=` to an id read a secret in cleartext through
  `agent.read()`**, 1.8.0 to 1.10.12.

### Disclosed in 1.10.2

`describe()` published `href`, `placeholder`, `title`-as-`label`,
`aria-description` and a checkbox's `checked` state past `data-tosi-secret`, in
**every release that has ever had the agent surface** (1.8.0 through 1.10.1).
Fixed in 1.10.2.

**Deliberately not deprecated or filed as an advisory**, and it is worth being
clear why, because it also tells you what `data-tosi-secret` is for. Everything
that leaked is ordinary client-side DOM: any script on the page, any extension,
and anyone with devtools can read all of it with `querySelector` regardless of
what this library does. The marker asks *tosijs* not to copy those attributes
into a description — it is a redaction convenience, **not a control against
code already running in your origin**, and it cannot be made into one. The
failure disclosed nothing to a page-local attacker who could not already read
it.

The exception, and the reason the fix still matters: a description can **leave
the origin** — `tosi_describe` is registered with a model-context host in every
posture. If you pipe descriptions to such a host from a page carrying tokens in
links, treat those as having travelled. Full entry in `CHANGELOG.md`.

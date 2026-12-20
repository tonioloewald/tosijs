// unique tokens passed to set by path to delete or create properties

import { TosiObject, TosiArray } from './xin-types'
import { makeError } from './make-error'

const now36 = (): string =>
  new Date(parseInt('1000000000', 36) + Date.now())
    .valueOf()
    .toString(36)
    .slice(1)
let _seq = 0
const seq = (): string =>
  (parseInt('10000', 36) + ++_seq).toString(36).slice(-5)
export const id = (): string => now36() + seq()

const _delete_ = Symbol('delete')
const _newObject_ = Symbol('new-object')

type Part = string | string[]
type PartArray = Part[]

function pathParts(path: string | PartArray): PartArray {
  if (path === '') {
    return []
  }

  if (Array.isArray(path)) {
    return path
  } else {
    const parts: PartArray = []
    while (path.length > 0) {
      let index = path.search(/\[[^\]]+\]/)
      if (index === -1) {
        parts.push(path.split('.'))
        break
      } else {
        const part = path.slice(0, index)
        path = path.slice(index)
        if (part !== '') {
          parts.push(part.split('.'))
        }
        index = path.indexOf(']') + 1
        parts.push(path.slice(1, index - 1))
        // handle paths dereferencing array element like foo[0].id
        if (path.slice(index, index + 1) === '.') {
          index += 1
        }
        path = path.slice(index)
      }
    }
    return parts
  }
}

/**
 * The one answer to "can this value hold properties", which is also "does it
 * get a proxy of its own" (xin.ts) and "may a write descend into it" (below).
 *
 * It was asked five ways, each wrong for a different input. `instanceof
 * Object` is false for a null-prototype object (`Object.groupBy` returns one,
 * so does a regex match's `groups`) and for an object from another realm, so
 * those came back from the proxy unproxied, with no path and silent writes,
 * and a write into one held in an array threw "expected Object". `typeof x
 * === 'object'` alone is true for null, and `new Proxy(null)` throws.
 */
export const isContainer = (value: unknown): boolean =>
  value !== null && (typeof value === 'object' || typeof value === 'function')

const idPathMaps = new WeakMap()

interface IdPathMap {
  [key: string]: number
}

function buildIdPathValueMap(array: TosiObject[], idPath: string): IdPathMap {
  // NO PROTOTYPE on either map: their keys are ids and id paths, which are
  // data. On a plain `{}` an id of `__proto__` could not be stored, so that
  // row was not found by id, and an id of `constructor` or `valueOf` "found"
  // the inherited function: an upsert stored its row under that function's
  // source text, and a delete spliced row 0.
  if (idPathMaps.get(array) === undefined) {
    idPathMaps.set(array, Object.create(null))
  }
  // Always rebuild into a FRESH map. Merging into the existing one preserves
  // stale keys for items removed outside setByPath (proxied splice/pop, direct
  // mutation + touch), and keyToIndex's validation fallback reads those stale
  // entries back — so a read returns, and a write clobbers, the wrong item.
  const map: IdPathMap = Object.create(null)
  idPathMaps.get(array)[idPath] = map

  // (an `_auto_` idPath stood here, giving rows ids under a private symbol.
  // Since 1.0.10 nothing could learn an id to ask for, and keyToIndex checked
  // its cache by the string key, so every lookup rebuilt the map. #5450)
  array.forEach((item, idx) => {
    map[(getByPath(item, idPath) as string) + ''] = idx
  })
  return map
}

function keyToIndex(array: TosiObject[], idPath: string, idValue: any): number {
  idValue = (idValue as string) + ''
  const cached: IdPathMap | undefined = idPathMaps.get(array)?.[idPath]
  let idx = cached?.[idValue]
  // Build when there is no map, when the id is not in it (a row appended
  // since), or when the row it names no longer has that id (rows moved). One
  // build answers all three: a cold miss used to build the map twice.
  if (
    idx === undefined ||
    (getByPath(array[idx], idPath) as string) + '' !== idValue
  ) {
    idx = buildIdPathValueMap(array, idPath)[idValue]
  }
  return idx
}

/**
 * Path segments that would escape the object graph into the prototype chain.
 * A path is untrusted data — it arrives from an agent, a WebMCP host, a
 * sync server or a peer tab — so a segment must never be able to reach
 * `Object.prototype`. Rejected at the SINK, which covers every caller at
 * once: `agent.write()`, its contract proposal clone, `share()` and
 * `sync()`. (Found by the 1.8.0 security pass: a manifest-scoped
 * `write('app.cart.__proto__.isAdmin', true)` polluted Object.prototype
 * origin-wide, left the registry untouched so nothing showed in the map or
 * the audit ledger, and passed a schema contract — because the polluted
 * write never appeared in the proposed value being validated.)
 */
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

export class UnsafePathError extends Error {
  constructor(key: string) {
    super(
      `unsafe path segment "${key}": it would escape the object graph into ` +
        'the prototype chain'
    )
    this.name = 'UnsafePathError'
  }
}

/**
 * Throws on a segment that would reach the prototype chain while DESCENDING.
 * All three names are refused here, because descending through any of them
 * lands outside the object graph.
 */
export const isUnsafeKey = (key: string): boolean => FORBIDDEN_SEGMENTS.has(key)

export function assertSafeKey(key: string): void {
  if (isUnsafeKey(key)) throw new UnsafePathError(key)
}

/**
 * The same guard for a TERMINAL assignment — deliberately narrower.
 *
 * Only `__proto__` is a sink at a leaf: `obj.__proto__ = x` reassigns the
 * prototype, so it must never be a data key. `constructor` and `prototype` are
 * ordinary own properties when you merely ASSIGN them — and they are real
 * data keys in real apps, because dictionaries get keyed by user data (an i18n
 * table, a cache, a colour-name map). Refusing them at a leaf broke code that
 * worked in 1.7.9 and bought nothing: descent is where they are dangerous, and
 * descent still refuses all three (assertSafeKey above, plus byKey's
 * own-property check).
 */
export function assertSafeLeafKey(key: string): void {
  if (key === '__proto__') throw new UnsafePathError(key)
}

// whether the last setByPath built a missing container on its way down: a
// write through a missing record, which the proxy warns about (owner,
// 2026-12-20). A write through null throws instead (#5480)
let built = false
export const builtOnWrite = (): boolean => built

function byKey(obj: TosiObject, key: string, valueToInsert?: any): any {
  assertSafeKey(key)
  // TWO different things are "not a container here", and only one of them is
  // about ownership:
  //   - an INHERITED member (toString, valueOf, …) — never ours to descend
  //     into or overwrite, which is why this asks hasOwnProperty rather than
  //     `=== undefined`
  //   - an own property whose VALUE is undefined — ours, but empty
  // Testing ownership alone conflated them: `{ app: { config: undefined } }`
  // reported the key as present, so nothing was created and `undefined` came
  // back for the descent to dereference. That is ordinary state — a TS
  // placeholder (`user: undefined as User | undefined`, which our own
  // bind-before-data guidance encourages) or a cleared subtree
  // (`xin['app.config'] = undefined` writes an own undefined) — so the very
  // next deep write crashed, and inbound share()/sync() deltas crashed inside
  // the receive handler.
  const own = Object.prototype.hasOwnProperty.call(obj, key)
  if ((!own || obj[key] === undefined) && valueToInsert !== undefined) {
    obj[key] = valueToInsert
    built = true
  }
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined
}

/**
 * The key an id segment reads: a `[=key]`'s key, or the index of the row a
 * `[field=value]` selector names (undefined if none). Shared by `byIdPath`
 * and the walk, so a read and a write agree on which row a selector means.
 */
function idSegmentIndex(
  array: any[] | TosiObject,
  idPath: string,
  idValue: string
): any {
  if (idPath === '') {
    // `__proto__` is refused for a READ too (1.10.13), like every other use
    // of it: see getByPath. `constructor` and `prototype` stay readable here,
    // because refusing them made a [=constructor] data key writable but
    // unreadable (so share and sync silently stopped sending it).
    assertSafeLeafKey(idValue)
    return idValue
  }
  for (const key of idPath.split('.')) assertSafeKey(key)
  return keyToIndex(array as any[], idPath, idValue)
}

function byIdPath(
  array: any[] | TosiObject,
  idPath: string,
  idValue: string,
  valueToInsert?: any
): any {
  // `[=key]` is a KEY, spelled as an id-path, so it takes the same guard as
  // a dotted key. It took none: `x[=constructor].y = 1` wrote onto Object,
  // `x[=constructor].assign` replaced Object.assign, and `x[=__proto__] =
  // {...}` swapped a prototype, through agent.write, share and sync alike
  // (found in the 1.10.10 review; in every release since the 1.8.0 guard).
  // Descending goes through byKey, which is where the dotted form is guarded.
  if (idPath === '' && valueToInsert === _newObject_)
    return byKey(array as TosiObject, idValue, {})
  let idx = idSegmentIndex(array, idPath, idValue)
  if (valueToInsert === _delete_) {
    // true if something was deleted. A `[=key]` deletes its key (it called
    // splice on an object, and threw). A selector removes its row, and one
    // that names nothing removes nothing: splice(undefined, 1) is splice(0, 1)
    if (idx === undefined) return false
    if (idPath === '') {
      return Object.hasOwn(array, idx) && delete (array as TosiObject)[idx]
    }
    ;(array as any[]).splice(idx, 1)
    idPathMaps.delete(array)
    return true
  } else if (valueToInsert === _newObject_) {
    // descending through [idPath=value]: an existing item or nothing
  } else if (valueToInsert !== undefined) {
    if (idx !== undefined) {
      array[idx as number] = valueToInsert
    } else if (
      idPath !== '' &&
      (getByPath(valueToInsert, idPath) as string) + '' === idValue + ''
    ) {
      array.push(valueToInsert)
      idx = array.length - 1
    } else {
      throw new Error(`byIdPath insert failed at [${idPath}=${idValue}]`)
    }
  }
  // a selector that matches no row names nothing: not `array['undefined']`
  return idx === undefined ? undefined : array[idx as number]
}

/**
 * The row an id segment (`idPath=value`) names, for a READ, for the proxy's
 * get trap. It and `getByPath` both find the row through `idSegmentIndex`, so
 * the two cannot disagree about which row an id means. The value is everything after
 * the FIRST `=`, so an id that contains one (base64 padding) stays whole. The
 * proxy split on every `=` and searched the array itself, and `[id=YWJj=]`
 * named the row whose id is `YWJj`.
 */
export function byIdSegment(array: any[] | TosiObject, segment: string): any {
  const at = segment.indexOf('=')
  return byIdPath(array, segment.slice(0, at), segment.slice(at + 1))
}

function expectArray(obj: any): void {
  if (!Array.isArray(obj)) {
    throw makeError('setByPath failed: expected array, found', obj)
  }
}

function expectObject(obj: any): void {
  if (!isContainer(obj)) {
    throw makeError('setByPath failed: expected Object, found', obj)
  }
}

/**
 * The row a bracket segment names, or -1 if it names none.
 *
 * AN INDEX IS `0`, OR DIGITS WITH NO LEADING ZERO. This was `parseInt(part,
 * 10)`, which takes the digits it finds and ignores the rest: `rows[1abc]`
 * was row 1, `rows[0x2]` was row 0, `rows[ 0]` was row 0. A write to
 * `rows[abc]` added a property called `NaN`, and a delete of it removed row 0
 * (`splice(NaN, 1)`); `rows[-1]` deleted the last row. And each was a second
 * spelling of a row, which the agent surface's redaction and contract gates
 * (they compare spellings) did not recognise: `read('list[ 0].pw')` returned
 * the password that `read('list[0].pw')` withheld until 1.11.0 (#4312).
 *
 * The test is that the number prints back as the text it came from, which is
 * true of exactly one spelling per row.
 */
const arrayIndex = (part: string): number => {
  const index = parseInt(part, 10)
  return index >= 0 && String(index) === part ? index : -1
}

/**
 * THE ONE WALK (1.10.15). `getByPath` and `setByPath` are this function,
 * reading and writing. They were two walks, and they drifted: a shortcut only
 * the read walk had (anything with `length: 0` read `[=key]` as
 * `[Number(key)]`) made `box[=foo]` read nothing on an object with a
 * `length` of 0, where a write lands on `box.foo`. Now each step's container
 * and key are found by the same code, and reading and writing differ only
 * where they must:
 *
 * - on the way down, a read refuses `__proto__` and follows inherited
 *   members (a getter on a class is legal state); a write refuses
 *   `__proto__`, `constructor` and `prototype`, descends only into its own
 *   members, and creates a container that is missing (`byKey`);
 * - at the last step, a read returns the value; a write assigns, deletes or
 *   (for a selector that matches no row) inserts, and says whether anything
 *   changed.
 *
 * `found != null` ends a walk: a path THROUGH null stops there and answers
 * null, which is what the proxy has always answered (descending through a
 * null used to throw a TypeError from inside the engine).
 */
function walk(
  root: TosiObject | TosiArray,
  path: string,
  write: boolean,
  val?: any
): any {
  if (write && path === '')
    throw new Error('setByPath cannot be used to set the root object')
  const parts = pathParts(path)
  const lastPart = parts.length - 1
  let found: any = root
  for (let i = 0; found != null && i <= lastPart; i++) {
    const part = parts[i]
    if (Array.isArray(part)) {
      if (write) {
        if (part.length === 0)
          throw new Error(`setByPath failed, bad path ${path}`)
        expectObject(found)
      }
      for (let j = 0; found != null && j < part.length; j++) {
        const key = part[j]
        const last = i === lastPart && j === part.length - 1
        if (!write || last) {
          // `__proto__` IS NEVER A SEGMENT, FOR A READ EITHER. A read can
          // hand out: compound paths, a boxed scalar's `.value` and an
          // accessor's `.value` all resolve here, so `a.map.__proto__.value`
          // returned Object.prototype itself (1.10.10, 1.10.11, 1.10.13).
          // `constructor` and `prototype` are data keys in real apps, and an
          // inherited one is #4271. (assertSafeLeafKey's rule, written inline:
          // this is the hottest loop in the library.)
          if (key === '__proto__') throw new UnsafePathError(key)
        }
        if (!write) {
          found = found[key]
        } else if (last) {
          if (val !== _delete_) {
            if (found[key] === val) return false
            found[key] = val
          } else {
            if (!Object.prototype.hasOwnProperty.call(found, key)) return false
            delete found[key]
          }
          return true
        } else if (val === _delete_) {
          // a delete descends only through what is there: it built the
          // containers a write needs, then deleted nothing (#5450). byKey
          // with nothing to insert reads an own member and creates nothing
          found = byKey(found, key)
        } else {
          // descend, creating what is missing: an object when the next
          // segment is a key, an array when it is a bracket
          found = byKey(found, key, j < part.length - 1 ? {} : [])
          if (found == null) {
            throw new Error(
              `setByPath failed at "${key}" in "${path}": not a container`
            )
          }
        }
      }
    } else {
      const last = i === lastPart
      const at = part.indexOf('=')
      if (at > -1) {
        const idPath = part.slice(0, at)
        const idValue = part.slice(at + 1)
        if (write) {
          if (at === 0) expectObject(found)
          else expectArray(found)
          if (last) {
            const deleted = byIdPath(found, idPath, idValue, val)
            return val !== _delete_ || deleted
          }
          // descending: `[=key]` is a key (created if missing, except by a
          // delete); a selector names an existing row or nothing
          found =
            at === 0 && val === _delete_
              ? byKey(found, idValue)
              : byIdPath(found, idPath, idValue, _newObject_)
        } else {
          // a selector over something that is not a list names nothing (it
          // threw a TypeError from inside the id map, so observe() and when()
          // on a placeholder failed raw); a `[=key]` reads any container
          const idx =
            idPath !== '' && !Array.isArray(found)
              ? undefined
              : idSegmentIndex(found, idPath, idValue)
          // a selector that names nothing reads undefined, not a property
          // that happens to be called "undefined"
          found = idx === undefined ? undefined : found[idx]
        }
      } else {
        // a malformed index names no row (see arrayIndex). Not `found[-1]`:
        // that would read a property called "-1" if something had one
        const idx = arrayIndex(part)
        if (write) {
          expectArray(found)
          if (idx === -1) {
            // not a read: a write or a delete that names no row must not
            // land on one, and must not report success
            throw new Error(
              `setByPath failed: [${part}] is not an array index. An index is ` +
                `digits with no sign, space or leading zero; a row can also be ` +
                `named [idPath=value].`
            )
          }
          if (last) {
            if (val === _delete_) return found.splice(idx, 1).length > 0
            if (found[idx] === val) return false
            found[idx] = val
            return true
          }
        }
        found = idx === -1 ? undefined : found[idx]
      }
    }
  }
  // a write stopped short of its last step. A delete has nothing to delete
  if (write) {
    if (val === _delete_) return false
    throw new Error(`setByPath(${root}, ${path}, ${val}) failed`)
  }
  return found
}

/** read a path */
function getByPath(obj: TosiObject | TosiArray, path: string): any {
  return walk(obj, path, false)
}

/** write a path; true if anything changed. Throws on a path it cannot write */
function setByPath(
  orig: TosiObject | TosiArray,
  path: string,
  val: any
): boolean {
  built = false
  return walk(orig, path, true, val)
}

/**
 * delete a path; true if anything was there. An index or a `[field=value]`
 * row is removed from its list (a splice, not a hole); a key is deleted
 */
function deleteByPath(orig: TosiObject | TosiArray, path: string): boolean {
  return setByPath(orig, path, _delete_)
}

export { getByPath, setByPath, deleteByPath, pathParts }

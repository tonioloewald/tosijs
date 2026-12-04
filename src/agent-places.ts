/*
 * WHERE A PATH LANDS, COMPARED BY IDENTITY (board #4312, tosijs#32 and #52).
 *
 * The agent surface's gates decide by asking whether two paths are the same
 * place: is this read a secret, is this write a declared action, is this path
 * under a granted root. Every release up to 1.10.14 answered by comparing
 * strings, and a place has many spellings (`app.login` and `app[=login]`;
 * `rows[0]`, `rows.0` and `rows[label=work]`). 1.10.13 compared the caller's
 * spelling, so each review found another one past a gate. 1.10.14's first
 * cut rewrote every spelling to one canonical string and was reverted before
 * the tag, for two reasons that are general (reviews/1.10.14-pre-release.md):
 *
 *   - a canonical spelling depends on live state (row order, id values,
 *     which lists registered an idPath), so one worked out and filed goes
 *     stale: after a sort, a filed secret no longer matched the query;
 *   - a rewriter that emits engine syntax must invert the parser exactly, or
 *     it turns a path the engine refuses into a valid one (a key holding `]`).
 *
 * So nothing here rewrites a path. A path is resolved by the engine's own
 * walk (`resolvePath`, the same loop as `getByPath`) into steps: the
 * container each segment was read from and the key used there. Two paths
 * are the same place when their last steps are: same container (by
 * identity), same key. Protected entries (learned secrets, manifest roots and
 * actions, contract keys) stay in the spelling they arrived in, and are
 * resolved again for every operation, so nothing goes stale.
 *
 * A step past the point where the walk stopped (the data is not there yet)
 * has no container. Two such steps are the same place when they stopped at
 * the same place and name the same keys since. A step that names nothing (a
 * malformed index, a selector with no match) cannot be compared, and every
 * caller treats "cannot tell" as the answer that refuses.
 */

import {
  getByPath,
  arrayIndex,
  isContainer,
  PathStep,
  pathParts,
  setByPath,
} from './by-path'
import { registry } from './registry'
import { tosiValue } from './metadata'

export interface Resolved {
  steps: PathStep[]
  value: any
}

/**
 * Identity, with any proxy unwrapped. A proxy's get trap hands out a NEW
 * proxy on every access, so a proxy stored in state (it should not be, but
 * the set trap only unwraps one level) would never compare equal to itself
 * twice, and a gate comparing it would fail open.
 */
const raw = tosiValue

/** a segment the walk never reached, named from its text alone */
const unreached = (part: string, bracketed: boolean): PathStep => {
  if (!bracketed) return { parent: undefined, key: part }
  if (part[0] === '=') return { parent: undefined, key: part.slice(1), part }
  if (part.includes('=')) return { parent: undefined, key: undefined, part }
  const index = arrayIndex(part)
  return {
    parent: undefined,
    key: index === -1 ? undefined : String(index),
    part,
  }
}

/**
 * Walk `path` from `root` exactly as `getByPath` does (it IS getByPath,
 * recording its steps: a second parser is how 1.10.14's canonicaliser came
 * to accept a path the engine refuses), then name the segments it did not
 * reach, so every segment has one step. Throws what getByPath throws.
 */
export const resolvePath = (root: any, path: string): Resolved => {
  const steps: PathStep[] = []
  const value = getByPath(root, path, steps)
  const done = steps.length
  let n = 0
  for (const part of pathParts(path)) {
    const bracketed = !Array.isArray(part)
    for (const segment of bracketed ? [part] : part) {
      if (n++ >= done) steps.push(unreached(segment, bracketed))
    }
  }
  return { steps, value }
}

/** resolve against live state, as the engine reads it. Throws what it throws */
export const resolveLive = (path: string): Resolved =>
  resolvePath(registry, path)

/** a `[field=value]` selector's text, if this step is one */
const selectorOf = (step: PathStep): string | undefined =>
  step.part !== undefined && step.part.indexOf('=') > 0 ? step.part : undefined

/** are a[i] and b[j] the same place? true, false, or undefined (cannot tell) */
const samePlace = (
  a: PathStep[],
  i: number,
  b: PathStep[],
  j: number
): boolean | undefined => {
  const x = a[i]
  const y = b[j]
  const xRead = x.parent !== undefined
  if (xRead && y.parent !== undefined) {
    if (raw(x.parent) !== raw(y.parent)) return false
    // a step that names nothing here (a selector with no match, a malformed
    // index) is not the place of one that names something. Two that both
    // name nothing might name the same row once it exists: cannot tell.
    if (x.key === undefined && y.key === undefined) return undefined
    return x.key === y.key
  }
  // one exists and the other's container does not: not the same place
  if (xRead !== (y.parent !== undefined)) return false
  // both past a stop: the same place if they stopped at the same place
  // (the last step actually read) and name the same keys since
  let ai = i
  let bj = j
  while (ai > 0 && a[ai].parent === undefined) ai--
  while (bj > 0 && b[bj].parent === undefined) bj--
  if (i - ai !== j - bj) return false
  for (let k = 1; k <= i - ai; k++) {
    const ka = a[ai + k].key
    const kb = b[bj + k].key
    if (ka === undefined || kb === undefined) return undefined
    if (ka !== kb) return false
  }
  return samePlace(a, ai, b, bj)
}

/**
 * How far into `q` is the place `p` names? The number of q's steps that
 * reach it, if q is p or inside it; undefined if q is not; null if it cannot
 * tell. Every relation the gates ask is one or two of these:
 * at-or-below is a number, the same place is `q.length`, and two paths
 * overlap (a write to one touches the other) unless both directions say no.
 */
export const reach = (
  q: PathStep[],
  p: PathStep[]
): number | null | undefined => {
  if (p.length === 0) return 0
  let unsure = false
  for (let i = 0; i < q.length; i++) {
    const r = samePlace(q, i, p, p.length - 1)
    if (r === true) return i + 1
    if (r === undefined) unsure = true
  }
  return unsure ? null : undefined
}

/**
 * The steps a WRITE to a resolved path changes. A write to an array's
 * `length` rewrites the array (truncating it removes rows, and whatever the
 * rows held), so it is judged as a write to the array itself.
 */
export const writeSteps = (steps: PathStep[]): PathStep[] => {
  const last = steps[steps.length - 1]
  return last !== undefined &&
    last.key === 'length' &&
    Array.isArray(raw(last.parent))
    ? steps.slice(0, -1)
    : steps
}

/** q is p, or inside it (cannot tell: no) */
export const atOrBelow = (q: PathStep[], p: PathStep[]): boolean =>
  typeof reach(q, p) === 'number'

/** q is the same place as p, or it cannot tell */
export const sameOrUnsure = (q: PathStep[], p: PathStep[]): boolean => {
  const r = reach(q, p)
  return r === null || r === q.length
}

/** a write to q would touch p, or it cannot tell (the refusing answer) */
export const overlaps = (q: PathStep[], p: PathStep[]): boolean =>
  reach(q, p) !== undefined || reach(p, q) !== undefined

/** stands for "any element" in a rest: every row of a list */
const ANY_ROW = '\u0000row'

/**
 * The secrets known for one operation, resolved against state as it is now.
 * Built per operation (see `agent.ts`), never kept: kept, it is the filed
 * spelling problem again with a different key.
 */
export interface SecretIndex {
  /** container -> keys of secret places in it */
  places: Map<any, Set<string>>
  /** containers held AT a secret place: everything inside one is secret */
  values: Set<any>
  /**
   * container -> the keys below it that lead to a secret, relative to it,
   * each distinct one kept once. A secret below a row is a secret of EVERY
   * row: the array carries the rest with ANY_ROW at its head, and each row
   * object carries it too, so the field is withheld wherever that row object
   * turns up (another array, a `selected` field: the 1.10.15 review's M3),
   * in rows a virtual list has not rendered, and in rows that moved. An
   * index into a nested list is ANY_ROW as well (m2).
   */
  rests: Map<any, Map<string, string[]>>
}

export const emptySecretIndex = (): SecretIndex => ({
  places: new Map(),
  values: new Set(),
  rests: new Map(),
})

/** add a rest to a container's set; false if it was already there */
const addRest = (index: SecretIndex, container: any, rest: string[]) => {
  let byKey = index.rests.get(container)
  if (byKey === undefined) index.rests.set(container, (byKey = new Map()))
  const id = rest.join('\u0000')
  if (byKey.has(id)) return false
  byKey.set(id, rest)
  return true
}

/**
 * Add one learned secret (in its own spelling) to an index. A spelling the
 * engine refuses (an unsafe segment) names nothing it will read either, so
 * there is nothing for it to protect.
 */
export const indexSecret = (index: SecretIndex, path: string): void => {
  let resolved: Resolved
  try {
    resolved = resolveLive(path)
  } catch {
    return
  }
  const { steps, value } = resolved
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if (step.parent === undefined) break
    const parent = raw(step.parent)
    if (!Array.isArray(parent)) continue
    // the keys below this row, with any later row index as ANY_ROW
    const rest: string[] = []
    for (const later of steps.slice(i + 1)) {
      if (later.key === undefined) break
      rest.push(Array.isArray(raw(later.parent)) ? ANY_ROW : later.key)
    }
    if (rest.length !== steps.length - i - 1) continue
    // every row of a list teaches the same rest: expand it onto the rows
    // once, not once per learned row (800 rows made that 640,000 inserts)
    if (addRest(index, parent, [ANY_ROW, ...rest]) && rest.length > 0) {
      for (const row of parent) {
        if (isContainer(row)) addRest(index, raw(row), rest)
      }
    }
  }
  // A SECRET WHOSE PLACE DOES NOT EXIST RIGHT NOW protects no place: no
  // value in state is it (its row was removed, or its id edited, or its data
  // has not arrived). Its field is still secret in every row of its array,
  // through `rests` above. Treating it as "cannot tell" withheld every row of
  // that list whole, for the rest of the session, after one id edit.
  const last = steps[steps.length - 1]
  if (last === undefined || last.parent === undefined || last.key === undefined)
    return
  const parent = raw(last.parent)
  let keys = index.places.get(parent)
  if (keys === undefined) index.places.set(parent, (keys = new Set()))
  keys.add(last.key)
  if (isContainer(value)) index.values.add(raw(value))
}

/**
 * How much of `rest` do `keys` match from the start? ANY_ROW in a rest
 * matches any key; a key that names nothing matches anything (cannot tell
 * counts as a match: the refusing answer).
 */
const matched = (keys: (string | undefined)[], rest: string[]): number => {
  let k = 0
  while (
    k < rest.length &&
    k < keys.length &&
    (keys[k] === undefined || rest[k] === ANY_ROW || keys[k] === rest[k])
  ) {
    k++
  }
  return k
}

/**
 * What a resolved path is to the secrets: `true` if its place, or a place
 * above it, is secret; otherwise the rests still to match inside its value
 * (keys below it that lead to a secret, from the rows it is inside).
 */
export const secretState = (
  query: Resolved,
  index: SecretIndex
): true | string[][] => {
  const { steps } = query
  const carried: string[][] = []
  for (let i = 0; i < steps.length; i++) {
    const { parent: from, key } = steps[i]
    if (from === undefined) break
    const parent = raw(from)
    if (
      (key !== undefined && index.places.get(parent)?.has(key)) ||
      index.values.has(parent)
    ) {
      return true
    }
    const rests = index.rests.get(parent)
    if (rests === undefined) continue
    const keys = steps.slice(i).map((s) => s.key)
    for (const rest of rests.values()) {
      const k = matched(keys, rest)
      if (k === rest.length) return true
      if (k === keys.length) carried.push(rest.slice(k))
    }
  }
  const live = raw(query.value)
  return isContainer(live) && index.values.has(live) ? true : carried
}

/**
 * Judge one key of a live container: is it secret, and which rests continue
 * below it? The one rule both the redaction and the detection walks use.
 */
const judge = (
  node: any,
  key: string,
  pending: string[][],
  index: SecretIndex
): { secret: boolean; child: any; next: string[][] } => {
  const child = raw(node[key])
  const next: string[][] = []
  let secret =
    index.places.get(node)?.has(key) === true ||
    (isContainer(child) && index.values.has(child))
  for (const rest of pending) {
    if (secret) break
    if (rest[0] !== key && rest[0] !== ANY_ROW) continue
    if (rest.length === 1) secret = true
    else next.push(rest.slice(1))
  }
  return { secret, child, next }
}

/** the rests to match below a node: those carried in, and its own */
const pendingAt = (node: any, carried: string[][], index: SecretIndex) => {
  const own = index.rests.get(node)
  return own === undefined ? carried : [...carried, ...own.values()]
}

/**
 * Replace the secrets inside a serialized value, walking the live value
 * beside it and judging EVERY container by its place: a secret reached
 * through another array or field than the one it was bound at is still that
 * place, so it is still withheld.
 */
const redactInside = (
  live: any,
  out: any,
  carried: string[][],
  index: SecretIndex,
  sentinel: string
): any => {
  const node = raw(live)
  if (out == null || typeof out !== 'object' || !isContainer(node)) return out
  const clone: any = Array.isArray(out) ? [...out] : { ...out }
  const pending = pendingAt(node, carried, index)
  for (const key of Object.keys(clone)) {
    const { secret, child, next } = judge(node, key, pending, index)
    clone[key] = secret
      ? sentinel
      : redactInside(child, clone[key], next, index, sentinel)
  }
  return clone
}

/** does a live value hold a secret anywhere inside it? (cycles are skipped) */
export const holdsInside = (
  live: any,
  carried: string[][],
  index: SecretIndex,
  seen = new Set<any>()
): boolean => {
  const node = raw(live)
  if (!isContainer(node) || seen.has(node)) return false
  seen.add(node)
  const pending = pendingAt(node, carried, index)
  return Object.keys(node).some((key) => {
    const { secret, child, next } = judge(node, key, pending, index)
    return secret || holdsInside(child, next, index, seen)
  })
}

/**
 * The value at a resolved path as it may leave the surface: the sentinel if
 * the place is secret, otherwise the serialized value with every secret
 * inside it replaced.
 */
export const redactedValue = (
  query: Resolved,
  index: SecretIndex,
  serialize: (value: any) => any,
  sentinel: string
): any => {
  const state = secretState(query, index)
  return state === true
    ? sentinel
    : redactInside(query.value, serialize(query.value), state, index, sentinel)
}

/**
 * Does this path use a `[field=value]` selector whose field is (or is inside)
 * a secret of that array's rows? Such a selector answers whether a guess is
 * right: `cards[pin=0917]` returns a row only when the PIN is 0917, so ten
 * thousand reads recover a four-digit PIN (1.10.14 review, M2). Whatever the
 * value, the spelling is refused.
 */
export const selectsBySecret = (query: Resolved, index: SecretIndex) => {
  for (const step of query.steps) {
    const selector = selectorOf(step)
    const array = raw(step.parent)
    if (selector === undefined || !Array.isArray(array)) continue
    const field = selector.slice(0, selector.indexOf('=')).split('.')
    // the array's own rests (it is the list the secret was bound in), and
    // each row's (the same rows reached through another array: M3)
    const asRow = [ANY_ROW, ...field]
    for (const rest of index.rests.get(array)?.values() ?? []) {
      if (matched(asRow, rest) === rest.length) return true
    }
    for (const row of array) {
      for (const rest of index.rests.get(raw(row))?.values() ?? []) {
        if (matched(field, rest) === rest.length) return true
      }
    }
  }
  return false
}

/**
 * Apply a write to a copy of `rootValue`, with the segments of `path` after
 * its first `skip` (the ones below the copied root), in the engine's own
 * parse. Not by writing the rest of the path back out as text: that is what
 * let the 1.10.14 canonicaliser accept a path the engine refuses.
 */
export const proposeWrite = (
  rootValue: any,
  path: string,
  skip: number,
  value: any
): any => {
  const rest: any[] = []
  let n = 0
  for (const part of pathParts(path)) {
    if (Array.isArray(part)) {
      const keys = part.filter(() => n++ >= skip)
      if (keys.length > 0) rest.push(keys)
    } else if (n++ >= skip) {
      rest.push(part)
    }
  }
  if (rest.length === 0) return value
  const wrapper = { root: rootValue }
  const head = Array.isArray(rest[0])
    ? [['root', ...rest[0]], ...rest.slice(1)]
    : [['root'], ...rest]
  setByPath(wrapper, head as any, value)
  return wrapper.root
}

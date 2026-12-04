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
  /** containers some secret's walk passes through: a read of one descends */
  through: Set<any>
  /**
   * array -> the keys below one of its elements that lead to a secret. The
   * same keys under EVERY element are secret: a password column is a
   * password in every row, including rows a virtual list has not rendered
   * and rows that moved since the binding was learned. (1.10.13 had this rule
   * for arrays with an idPath, as a containment for spellings it could not
   * resolve; by identity it needs no condition.) Each distinct rest is kept
   * once: every row of a list teaches the same one, and 800 copies made
   * redacting an 800-row list quadratic.
   */
  rests: Map<any, Map<string, string[]>>
}

export const emptySecretIndex = (): SecretIndex => ({
  places: new Map(),
  values: new Set(),
  through: new Set(),
  rests: new Map(),
})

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
    if (isContainer(parent)) index.through.add(parent)
    if (Array.isArray(parent)) {
      const rest = steps.slice(i + 1).map((s) => s.key)
      if (rest.every((k) => k !== undefined)) {
        let byKey = index.rests.get(parent)
        if (byKey === undefined) index.rests.set(parent, (byKey = new Map()))
        byKey.set(rest.join('\u0000'), rest as string[])
      }
    }
  }
  // A SECRET WHOSE PLACE DOES NOT EXIST RIGHT NOW protects no place: no
  // value in state is it (its row was removed, or its id edited, or its data
  // has not arrived). Its field is still secret in every row of its array,
  // through `rests` above. Treating it as "cannot tell" withheld every row of
  // that list whole, for the rest of the session, after one id edit.
  const last = steps[steps.length - 1]
  if (last.parent === undefined || last.key === undefined) return
  const parent = raw(last.parent)
  let keys = index.places.get(parent)
  if (keys === undefined) index.places.set(parent, (keys = new Set()))
  keys.add(last.key)
  if (isContainer(value)) index.values.add(raw(value))
}

/**
 * How much of `rest` do `keys` match from the start? A key that names nothing
 * matches anything (cannot tell counts as a match: the refusing answer).
 */
const matched = (keys: (string | undefined)[], rest: string[]): number => {
  let k = 0
  while (
    k < rest.length &&
    k < keys.length &&
    (keys[k] === undefined || keys[k] === rest[k])
  ) {
    k++
  }
  return k
}

/**
 * What a resolved path is to the secrets, in one pass: `true` if its place,
 * or a place above it, is secret; `false` if its value holds none; otherwise
 * the rests still to match inside its value (it holds a secret somewhere
 * below, and those are the keys of the ones it is already inside a row of).
 */
export const secretState = (
  query: Resolved,
  index: SecretIndex
): boolean | string[][] => {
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
    const rests = Array.isArray(parent) ? index.rests.get(parent) : undefined
    if (rests === undefined) continue
    const keys = steps.slice(i + 1).map((s) => s.key)
    for (const rest of rests.values()) {
      const k = matched(keys, rest)
      if (k === rest.length) return true
      if (k === keys.length) carried.push(rest.slice(k))
    }
  }
  const live = raw(query.value)
  if (isContainer(live) && index.values.has(live)) return true
  return carried.length > 0 ||
    (isContainer(live) &&
      (index.through.has(live) ||
        (Array.isArray(live) && index.rests.has(live))))
    ? carried
    : false
}

/** stands for "any element" at the head of a row's rests */
const ANY_ROW = '\u0000row'

/**
 * Replace the secrets inside a serialized value, walking the live value
 * beside it so every node is judged by its place, not by how it was named.
 * `carried` holds the keys still to match below this node (a row's rests
 * start with ANY_ROW, which matches every element).
 */
const redactInside = (
  live: any,
  out: any,
  carried: string[][],
  index: SecretIndex,
  sentinel: string
): any => {
  if (out == null || typeof out !== 'object') return out
  const node = raw(live)
  const clone: any = Array.isArray(out) ? [...out] : { ...out }
  const ownKeys = isContainer(node) ? index.places.get(node) : undefined
  const pending = Array.isArray(node)
    ? [
        ...carried,
        ...[...(index.rests.get(node)?.values() ?? [])].map((r) => [
          ANY_ROW,
          ...r,
        ]),
      ]
    : carried
  for (const key of Object.keys(clone)) {
    const child = isContainer(node) ? raw(node[key]) : undefined
    let secret =
      ownKeys?.has(key) === true ||
      (isContainer(child) && index.values.has(child))
    const next: string[][] = []
    for (const rest of pending) {
      if (secret) break
      if (rest[0] !== key && rest[0] !== ANY_ROW) continue
      if (rest.length === 1) secret = true
      else next.push(rest.slice(1))
    }
    if (secret) {
      clone[key] = sentinel
    } else if (
      next.length > 0 ||
      (isContainer(child) &&
        (index.through.has(child) ||
          (Array.isArray(child) && index.rests.has(child))))
    ) {
      clone[key] = redactInside(child, clone[key], next, index, sentinel)
    }
  }
  return clone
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
  if (state === true) return sentinel
  const out = serialize(query.value)
  return state === false
    ? out
    : redactInside(query.value, out, state, index, sentinel)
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
    if (selector === undefined || step.parent === undefined) continue
    const rests = index.rests.get(raw(step.parent))
    if (rests === undefined) continue
    const field = selector.slice(0, selector.indexOf('=')).split('.')
    for (const rest of rests.values()) {
      if (matched(field, rest) === rest.length) return true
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

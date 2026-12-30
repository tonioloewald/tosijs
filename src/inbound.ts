// Shared by share.ts (cross-tab) and sync.ts (network): applying a delta that
// arrived from elsewhere, and recognising its echo so it is not sent back.
// Each channel keeps its OWN tracker: one shared set would let a sync delta
// suppress a share broadcast.
import { deleteByPath, getByPath, pathParts, setByPath } from './by-path'
import { registry } from './registry'
import { nearestDescriptor, tosiPath } from './metadata'
import { touch, updates, extendsPath, idPathTouchesFor } from './path-listener'

export const findRoot = (
  roots: Iterable<string>,
  path: string
): string | undefined => {
  // extendsPath, not a local startsWith(root + '.'): that copy missed index
  // paths, so a write to root[0].x was never sent (tosijs #3544)
  for (const root of roots) if (extendsPath(root, path)) return root
}

/** The path a proxy or a string handed to share() or sync() names. */
export const rootPath = (proxy: any, caller: string): string => {
  const path = typeof proxy === 'string' ? proxy : tosiPath(proxy)
  if (path === undefined)
    throw new Error(
      `${caller}() requires boxed proxies or string paths. Got a non-proxy value.`
    )
  return path
}

// NO VALUE is what a deleted key looks like (JSON has no undefined). Set, it
// stayed on this side as a key holding undefined. Two things look the same: a
// row, which is set (removing one sends its list, see deleteProperty in
// xin.ts), and a computed property, which sends what it returns when it is
// touched. That one is left alone: deleting it took the getter with it
const applyValue = (path: string, value: any): void => {
  const holder = value === undefined ? pathParts(path) : []
  const keys = holder.at(-1)
  // the last key, which leaves the path to what holds it. A row has none
  const key = Array.isArray(keys) ? keys.pop() : undefined
  if (key === undefined) setByPath(registry, path, value)
  else if (nearestDescriptor(getByPath(registry, holder), key)?.writable)
    deleteByPath(registry, path)
}

export const inboundTracker = () => {
  const inbound = new Map<string, number>()
  const add = (p: string) => inbound.set(p, (inbound.get(p) ?? 0) + 1)
  const release = (p: string) => {
    const n = (inbound.get(p) ?? 0) - 1
    if (n <= 0) inbound.delete(p)
    else inbound.set(p, n)
  }
  return {
    isInbound: (path: string): boolean =>
      findRoot(inbound.keys(), path) !== undefined,
    apply(path: string, value: any): void {
      const tracked = [path]
      add(path)
      try {
        applyValue(path, value)
        // touch(path) also touches the id-paths of the item it names, and
        // outbound observers must recognise those as this delta's echo too.
        // Asked of the function touch() uses, not a copy of it (#5393).
        for (const idTouch of idPathTouchesFor(path)) {
          tracked.push(idTouch)
          add(idTouch)
        }
        touch(path)
      } catch (e) {
        // A REFUSED DELTA MUST NOT POISON THE CHANNEL. The path is registered
        // as inbound BEFORE the write so the echo suppressor can recognize it;
        // if the write throws, the cleanup below is never scheduled, so the
        // path stayed inbound for the life of the page — and isInbound()
        // matches by PREFIX, so every later LOCAL change to that subtree was
        // mistaken for an echo and silently never sent. setByPath REFUSES
        // unsafe path segments (1.8.0), and a peer or server supplies paths.
        for (const p of tracked) release(p)
        console.error(
          `tosijs: refused an inbound delta at "${path}" —`,
          e,
          '(the local state is unchanged and this channel keeps working)'
        )
        return
      }
      updates().then(() => {
        for (const p of tracked) release(p)
      })
    },
  }
}

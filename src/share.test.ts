import { test, expect, describe, beforeEach } from 'bun:test'
import { xin, updates } from './xin'
import { tosi } from './xin-proxy'
import { registry } from './registry'
import { getByPath } from './by-path'
import { share, setShareStore, newOrigin, type ShareStore } from './share'

const CHANNEL_NAME = 'tosijs-share'

// Helper: wait for async BroadcastChannel delivery + observer batching
const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms))

// In-memory store that replaces IndexedDB in tests
class MemoryStore implements ShareStore {
  data = new Map<string, any>()

  async get(key: string): Promise<any> {
    const val = this.data.get(key)
    return val !== undefined ? JSON.parse(JSON.stringify(val)) : undefined
  }

  async set(key: string, value: any): Promise<void> {
    this.data.set(key, JSON.parse(JSON.stringify(value)))
  }
}

let memStore: MemoryStore

beforeEach(() => {
  memStore = new MemoryStore()
  setShareStore(memStore)
})

describe('share', () => {
  // --- Setup & Restore ---

  test('first share seeds store', async () => {
    const { t1 } = tosi({ t1: { color: 'red' } })
    await share(t1)

    const stored = await memStore.get('t1')
    expect(stored).toEqual({ color: 'red' })
  })

  test('returns empty restored for first tab', async () => {
    const { t2 } = tosi({ t2: { count: 0 } })
    const { restored } = await share(t2)

    expect(restored).toEqual([])
  })

  test('restores from pre-existing store', async () => {
    await memStore.set('t3', { name: 'from-other-tab' })

    const { t3 } = tosi({ t3: { name: 'default' } })
    const { restored } = await share(t3)

    await updates()

    expect(restored.length).toBe(1)
    expect(restored[0]).toBe(t3)
    expect(getByPath(registry, 't3')).toEqual({ name: 'from-other-tab' })
  })

  test('wholesale replace on restore, not merge', async () => {
    await memStore.set('t9', { replaced: true })

    const { t9 } = tosi({ t9: { original: true, extra: 'data' } })
    await share(t9)
    await updates()

    const value = getByPath(registry, 't9')
    expect(value).toEqual({ replaced: true })
    expect(value.original).toBeUndefined()
    expect(value.extra).toBeUndefined()
  })

  test('multiple proxies in one share() call', async () => {
    await memStore.set('t10a', { from: 'storage' })

    const { t10a, t10b, t10c } = tosi({
      t10a: { from: 'default' },
      t10b: { from: 'default' },
      t10c: { from: 'default' },
    })

    const { restored } = await share(t10a, t10b, t10c)

    expect(restored.length).toBe(1)
    expect(restored[0]).toBe(t10a)
    expect(await memStore.get('t10b')).toEqual({ from: 'default' })
    expect(await memStore.get('t10c')).toEqual({ from: 'default' })
  })

  // --- Idempotency & Validation ---

  test('idempotent — second share is a no-op', async () => {
    const { t4 } = tosi({ t4: { val: 1 } })
    await share(t4)
    const result2 = await share(t4)

    expect(result2.restored).toEqual([])
  })

  test('non-proxy argument throws', async () => {
    expect(() => share(42 as any)).toThrow(
      'share() requires boxed proxies or string paths'
    )
    expect(() => share(null as any)).toThrow(
      'share() requires boxed proxies or string paths'
    )
  })

  test('string paths work the same as proxies', async () => {
    const { t17 } = tosi({ t17: { lang: 'en' } })

    // Share via string path
    const { restored } = await share('t17')
    expect(restored).toEqual([])

    // Verify it seeded the store
    const stored = await memStore.get('t17')
    expect(stored).toEqual({ lang: 'en' })

    // Verify idempotent with proxy after string share
    const result2 = await share(t17)
    expect(result2.restored).toEqual([])

    // Verify inbound messages still work
    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't17',
      value: { lang: 'fr' },
      origin: 'other-tab-id',
    })

    await tick()
    await updates()

    expect(getByPath(registry, 't17')).toEqual({ lang: 'fr' })
    sender.close()
  })

  test('string path restores from pre-existing store', async () => {
    await memStore.set('t18', { pref: 'restored' })

    tosi({ t18: { pref: 'default' } })
    const { restored } = await share('t18')

    await updates()

    expect(restored.length).toBe(1)
    expect(restored[0]).toBe('t18')
    expect(getByPath(registry, 't18')).toEqual({ pref: 'restored' })
  })

  // --- Inbound Messages ---

  test('inbound message updates local state', async () => {
    const { t5 } = tosi({ t5: { theme: 'light' } })
    await share(t5)

    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't5',
      value: { theme: 'dark' },
      origin: 'other-tab-id',
    })

    await tick()
    await updates()

    expect(getByPath(registry, 't5')).toEqual({ theme: 'dark' })
    sender.close()
  })

  test('inbound delta at sub-path updates only that path', async () => {
    const { t5d } = tosi({ t5d: { a: 1, b: 2 } })
    await share(t5d)

    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't5d.a',
      value: 99,
      origin: 'other-tab-id',
    })

    await tick()
    await updates()

    // Only a changed, b untouched
    expect(getByPath(registry, 't5d')).toEqual({ a: 99, b: 2 })
    sender.close()
  })

  test('unshared paths ignored on inbound', async () => {
    tosi({ t12: { secret: 'original' } })

    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't12',
      value: { secret: 'hacked' },
      origin: 'other-tab-id',
    })

    await tick()
    await updates()

    expect(getByPath(registry, 't12')).toEqual({ secret: 'original' })
    sender.close()
  })

  // --- Outbound Messages ---

  test('local root change broadcasts outbound', async () => {
    const { t7 } = tosi({ t7: { x: 1 } })
    await share(t7)

    let received: any = null
    const listener = new BroadcastChannel(CHANNEL_NAME)
    listener.onmessage = (e) => {
      if (e.data.path && e.data.path.startsWith('t7')) {
        received = e.data
      }
    }

    xin['t7'] = { x: 2 }
    await updates()
    await tick()

    expect(received).not.toBeNull()
    expect(received.type).toBe('tosijs-share')
    expect(received.path).toBe('t7')
    expect(received.value).toEqual({ x: 2 })
    listener.close()
  })

  test('sub-path change broadcasts and reflects the new value', async () => {
    const { t15 } = tosi({ t15: { nested: { deep: 1 } } })
    await share(t15)

    // Flush the initial touch from share() setup before mutating
    await updates()
    await tick()

    let received: any = null
    const listener = new BroadcastChannel(CHANNEL_NAME)
    listener.onmessage = (e) => {
      if (e.data.path && e.data.path.startsWith('t15')) {
        received = e.data
      }
    }

    xin['t15'].nested.deep = 2
    await updates()
    await tick()

    expect(received).not.toBeNull()
    expect(received.type).toBe('tosijs-share')
    // The broadcast carries the value at the observed path
    // which includes the mutation
    expect(received.path).toBe('t15.nested.deep')
    expect(received.value).toBe(2)
    listener.close()
  })

  // tosijs #3544: index paths under an array root were neither broadcast nor
  // accepted (the root test was startsWith(root + '.'))
  test('index paths under an array root share both ways', async () => {
    const { t15a } = tosi({ t15a: [{ name: 'a' }] })
    await share(t15a)
    await updates()
    await tick()

    let received: any = null
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.onmessage = (e) => {
      if (e.data.path?.startsWith('t15a')) received = e.data
    }
    xin['t15a'][0].name = 'b'
    await updates()
    await tick()
    expect(received?.path).toBe('t15a[0].name')
    expect(received?.value).toBe('b')

    channel.postMessage({
      type: 'tosijs-share',
      path: 't15a[0].name',
      value: 'c',
      origin: 'other-tab-id',
    })
    await tick()
    await updates()
    expect(getByPath(registry, 't15a')).toEqual([{ name: 'c' }])
    channel.close()
  })

  test('an inbound [=key] delta cannot reach the prototype chain', async () => {
    const { t15p } = tosi({ t15p: { a: 1 } })
    await share(t15p)
    const sender = new BroadcastChannel(CHANNEL_NAME)
    for (const [path, value] of [
      ['t15p[=constructor].shareHijack', 'H'],
      ['t15p[=__proto__]', { isAdmin: true }],
    ])
      sender.postMessage({
        type: 'tosijs-share',
        path,
        value,
        origin: 'other-tab-id',
      })
    await tick()
    await updates()
    expect((Object as any).shareHijack).toBeUndefined()
    expect((xin.t15p as any).isAdmin).toBeUndefined()
    sender.close()
  })

  test('boxed .value= on scalar broadcasts correct value', async () => {
    const { t16 } = tosi({ t16: { a: 1, b: 2 } })
    await share(t16)

    const messages: any[] = []
    const listener = new BroadcastChannel(CHANNEL_NAME)
    listener.onmessage = (e) => {
      if (e.data.path && e.data.path.startsWith('t16')) {
        messages.push(e.data)
      }
    }

    t16.a.value = 99
    await updates()
    await tick()

    expect(messages.length).toBeGreaterThan(0)
    const msg = messages[0]
    expect(msg.type).toBe('tosijs-share')
    // Registry is updated synchronously — readable before observers fire
    expect(getByPath(registry, 't16.a')).toBe(99)
    listener.close()
  })

  test('boxed .value= on sub-object broadcasts and updates registry', async () => {
    const { t19 } = tosi({
      t19: {
        red: { x: 20, y: 20 },
        blue: { x: 100, y: 100 },
      },
    })
    await share(t19)

    await updates()
    await tick()

    const messages: any[] = []
    const listener = new BroadcastChannel(CHANNEL_NAME)
    listener.onmessage = (e) => {
      if (e.data.path && e.data.path.startsWith('t19')) {
        messages.push(e.data)
      }
    }

    // This is the pattern used in the share() demo — setting .value on a
    // boxed sub-object to replace it wholesale
    t19.red.value = { x: 50, y: 60 }

    // Registry should reflect the change immediately (synchronously)
    expect(getByPath(registry, 't19.red')).toEqual({ x: 50, y: 60 })
    // Other sub-objects untouched
    expect(getByPath(registry, 't19.blue')).toEqual({ x: 100, y: 100 })

    await updates()
    await tick()

    expect(messages.length).toBeGreaterThan(0)
    listener.close()
  })

  // --- Persistence ---

  test('local changes persist to store (debounced at root path)', async () => {
    const { t6 } = tosi({ t6: { size: 'sm' } })
    await share(t6)

    xin['t6'] = { size: 'lg' }
    await updates()
    // Wait for debounced persist (500ms) + margin
    await tick(700)

    const stored = await memStore.get('t6')
    expect(stored).toEqual({ size: 'lg' })
  })

  test('a deleted key is gone in the other tab, not undefined there', async () => {
    const { tDel } = tosi({
      tDel: {
        a: 1,
        b: 2,
        get computed() {
          return undefined
        },
      } as Record<string, any>,
    })
    await updates()
    await share(tDel)
    const otherTab = new BroadcastChannel(CHANNEL_NAME)
    const heard: any[] = []
    otherTab.onmessage = (e) => heard.push(e.data)
    delete tDel.a
    await updates()
    await tick()
    const sent = heard.filter(({ path }) => path === 'tDel.a')
    expect(sent.length).toBe(1)

    // the other tab, which still has it
    ;(registry as any).tDel.a = 1
    otherTab.postMessage({ ...sent[0], origin: 'other-tab' })
    // what a touched getter sends while it returns undefined
    otherTab.postMessage({
      ...sent[0],
      path: 'tDel.computed',
      origin: 'other-tab',
    })
    await tick()
    await updates()
    expect(Object.keys(getByPath(registry, 'tDel'))).toEqual(['b', 'computed'])
    otherTab.close()
  })

  // Only the first root the path matched was saved, so the other's stored copy
  // went stale, and replaced the newer value the next time the app started
  test('a change under two shared roots is saved for both', async () => {
    const { tNest } = tosi({ tNest: { inner: { a: 1 } } })
    await share(tNest, 'tNest.inner')
    await updates()
    tNest.inner.a = 2
    await updates()
    await tick(600)
    expect(memStore.data.get('tNest')).toEqual({ inner: { a: 2 } })
    expect(memStore.data.get('tNest.inner')).toEqual({ a: 2 })
  })

  // --- Loop Prevention ---

  test('inbound changes do NOT re-broadcast', async () => {
    const { t8 } = tosi({ t8: { a: 1 } })
    await share(t8)

    let echoCount = 0
    const echoListener = new BroadcastChannel(CHANNEL_NAME)
    echoListener.onmessage = (e) => {
      if (e.data.path === 't8' && e.data.origin !== 'other-tab') {
        echoCount++
      }
    }

    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't8',
      value: { a: 99 },
      origin: 'other-tab',
    })

    await tick()
    await updates()
    await tick(100)

    expect(echoCount).toBe(0)
    sender.close()
    echoListener.close()
  })

  test('restoring from store does not re-broadcast the snapshot (H-7)', async () => {
    // seed the store as if a prior tab persisted state
    await memStore.set('t99', { color: 'blue' })

    let broadcasts = 0
    const listener = new BroadcastChannel(CHANNEL_NAME)
    listener.onmessage = (e) => {
      if (e.data?.path && String(e.data.path).startsWith('t99')) broadcasts++
    }

    const { t99 } = tosi({ t99: { color: 'red' } })
    const { restored } = await share(t99)
    // let the restore's touch drain through the (now-registered) observer
    await updates()
    await tick(100)

    expect(restored).toContain(t99)
    expect(xin['t99'].color).toBe('blue') // inherited the stored value
    expect(broadcasts).toBe(0) // but must NOT have rebroadcast it over live tabs
    listener.close()
  })

  test('a live delta arriving mid-restore wins over the stale snapshot (H-7)', async () => {
    // A store whose get() we control: it does not resolve until we say so, so
    // we can inject a live delta during the await inside share().
    let releaseGet: (v: any) => void = () => {}
    const deferredStore: ShareStore = {
      get: (_key: string) =>
        new Promise((resolve) => {
          releaseGet = resolve
        }),
      set: async () => {},
    }
    setShareStore(deferredStore)

    const { t100 } = tosi({ t100: { v: 'local-default' } })
    const sharePromise = share(t100) // parks on the deferred get()

    // give share() a tick to add t100 to sharedPaths/restoringPaths
    await tick(10)

    // another tab broadcasts a FRESH value while the snapshot read is in flight
    const sender = new BroadcastChannel(CHANNEL_NAME)
    sender.postMessage({
      type: 'tosijs-share',
      path: 't100',
      value: { v: 'fresh-from-peer' },
      origin: 'some-other-tab',
    })
    await tick(30) // let the channel deliver + applyInbound run

    // NOW the stale snapshot read resolves
    releaseGet({ v: 'stale-snapshot' })
    await sharePromise
    await updates()
    await tick(50)

    // the fresh peer value must survive — the stale snapshot must NOT clobber it
    expect(xin['t100'].v).toBe('fresh-from-peer')
    sender.close()
    setShareStore(memStore) // restore the default harness store
  })
})

test('the tab id needs no secure context (#3985)', () => {
  // crypto.randomUUID is undefined over plain http; the id must not need it
  const randomUUID = crypto.randomUUID
  ;(crypto as any).randomUUID = undefined
  try {
    const a = newOrigin()
    expect(typeof a).toBe('string')
    expect(a.length).toBeGreaterThan(8)
    expect(newOrigin()).not.toBe(a)
  } finally {
    ;(crypto as any).randomUUID = randomUUID
  }
})

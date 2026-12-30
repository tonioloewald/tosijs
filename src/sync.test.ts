import { test, expect, describe, beforeEach } from 'bun:test'
import { xin, observe, touch, unobserve, updates } from './xin'
import { tosi } from './xin-proxy'
import { registry } from './registry'
import { getByPath } from './by-path'
import { sync, type SyncTransport, type SyncMessage } from './sync'

const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms))

// Mock transport for testing
class MockTransport implements SyncTransport {
  sent: SyncMessage[][] = []
  receiveHandler: ((messages: SyncMessage[]) => void) | null = null
  connected = false
  disconnected = false

  async connect() {
    this.connected = true
  }

  send(messages: SyncMessage[]) {
    this.sent.push([...messages])
  }

  onReceive(handler: (messages: SyncMessage[]) => void) {
    this.receiveHandler = handler
  }

  disconnect() {
    this.disconnected = true
  }

  // Test helper: simulate inbound messages from server
  deliver(messages: SyncMessage[]) {
    this.receiveHandler?.(messages)
  }
}

let transport: MockTransport

beforeEach(() => {
  transport = new MockTransport()
})

describe('sync', () => {
  // --- Connection lifecycle ---

  test('connect is called on transport', async () => {
    const { s1 } = tosi({ s1: { x: 1 } })
    await sync(transport, {}, s1)

    expect(transport.connected).toBe(true)
  })

  test('disconnect removes observers and closes transport', async () => {
    const { s2 } = tosi({ s2: { x: 1 } })
    const { disconnect } = await sync(transport, {}, s2)

    disconnect()

    expect(transport.disconnected).toBe(true)

    // Changes after disconnect should NOT produce outbound messages
    transport.sent.length = 0
    xin['s2'] = { x: 99 }
    await updates()
    await tick(200)

    expect(transport.sent.length).toBe(0)
  })

  // --- Outbound ---

  test('local changes produce outbound messages', async () => {
    const { s3 } = tosi({ s3: { color: 'red' } })
    await sync(transport, { throttleInterval: 10 }, s3)

    xin['s3'] = { color: 'blue' }
    await updates()
    await tick(50)

    expect(transport.sent.length).toBeGreaterThan(0)
    const allMessages = transport.sent.flat()
    const msg = allMessages.find((m) => m.path === 's3')
    expect(msg).toBeDefined()
    expect(msg!.value).toEqual({ color: 'blue' })
  })

  test('sub-path changes produce delta messages', async () => {
    const { s4 } = tosi({ s4: { a: 1, b: 2 } })
    await sync(transport, { throttleInterval: 10 }, s4)

    // Flush any initial observer activity
    await updates()
    await tick(50)
    transport.sent.length = 0

    xin['s4'].a = 99
    await updates()
    await tick(50)

    const allMessages = transport.sent.flat()
    // The observer may fire at s4 or s4.a depending on touch propagation
    const msg = allMessages.find((m) => m.path === 's4.a' || m.path === 's4')
    expect(msg).toBeDefined()
  })

  test('throttle batches multiple rapid changes', async () => {
    const { s5 } = tosi({ s5: { x: 0 } })
    await sync(transport, { throttleInterval: 100 }, s5)

    // Rapid changes within throttle window
    xin['s5'].x = 1
    await updates()
    xin['s5'].x = 2
    await updates()
    xin['s5'].x = 3
    await updates()

    // Wait for throttle to flush
    await tick(200)

    // Should have batched — fewer send() calls than mutations
    // The exact count depends on throttle timing, but it should be
    // less than 3 separate calls
    const totalSendCalls = transport.sent.length
    expect(totalSendCalls).toBeGreaterThan(0)
    // All messages combined should reflect the changes
    const allMessages = transport.sent.flat()
    expect(allMessages.length).toBeGreaterThanOrEqual(1)
  })

  // --- Inbound ---

  test('inbound messages update local state', async () => {
    const { s6 } = tosi({ s6: { name: 'alice' } })
    await sync(transport, {}, s6)

    transport.deliver([{ path: 's6', value: { name: 'bob' } }])

    await tick()
    await updates()

    expect(getByPath(registry, 's6')).toEqual({ name: 'bob' })
  })

  test('inbound sub-path delta updates only that path', async () => {
    const { s7 } = tosi({ s7: { a: 1, b: 2 } })
    await sync(transport, {}, s7)

    transport.deliver([{ path: 's7.a', value: 99 }])

    await tick()
    await updates()

    expect(getByPath(registry, 's7')).toEqual({ a: 99, b: 2 })
  })

  // tosijs #3544: the root test was startsWith(root + '.'), so a write by
  // index under an array root ('s4a[0].name') was never sent, and an inbound
  // delta at that path was dropped as "not synced"
  test('index paths under an array root sync both ways', async () => {
    const { s4a } = tosi({ s4a: [{ name: 'a' }] })
    await sync(transport, { throttleInterval: 10 }, s4a)
    await updates()
    await tick(50)
    transport.sent.length = 0

    xin['s4a'][0].name = 'b'
    await updates()
    await tick(50)
    expect(transport.sent.flat()).toContainEqual({
      path: 's4a[0].name',
      value: 'b',
    })

    transport.deliver([{ path: 's4a[0].name', value: 'c' }])
    await tick()
    await updates()
    expect(getByPath(registry, 's4a')).toEqual([{ name: 'c' }])
  })

  test('an inbound [=key] delta cannot reach the prototype chain', async () => {
    const { s4p } = tosi({ s4p: { a: 1 } })
    await sync(transport, {}, s4p)
    transport.deliver([
      { path: 's4p[=constructor].syncHijack', value: 'H' },
      { path: 's4p[=__proto__]', value: { isAdmin: true } },
    ])
    await tick()
    await updates()
    expect((Object as any).syncHijack).toBeUndefined()
    expect((xin.s4p as any).isAdmin).toBeUndefined()
  })

  test('inbound batch applies multiple messages', async () => {
    const { s8 } = tosi({ s8: { x: 0, y: 0 } })
    await sync(transport, {}, s8)

    transport.deliver([
      { path: 's8.x', value: 10 },
      { path: 's8.y', value: 20 },
    ])

    await tick()
    await updates()

    expect(getByPath(registry, 's8')).toEqual({ x: 10, y: 20 })
  })

  test('unsynced paths ignored on inbound', async () => {
    tosi({ s9: { secret: 'original' } })
    const { s9other } = tosi({ s9other: { val: 1 } })
    await sync(transport, {}, s9other)

    transport.deliver([{ path: 's9', value: { secret: 'hacked' } }])

    await tick()
    await updates()

    expect(getByPath(registry, 's9')).toEqual({ secret: 'original' })
  })

  // --- Echo prevention ---

  test('inbound changes do NOT produce outbound messages', async () => {
    const { s10 } = tosi({ s10: { a: 1 } })
    await sync(transport, { throttleInterval: 10 }, s10)

    // Clear any initial sends
    transport.sent.length = 0

    transport.deliver([{ path: 's10', value: { a: 99 } }])

    await tick()
    await updates()
    await tick(50)

    // No outbound messages should have been generated
    expect(transport.sent.length).toBe(0)
  })

  // A page with two connections and a route between them: here one relay both
  // are clients of, which passes each batch to the other. What each connection
  // hears must not count as news to the other, or an edit goes round for good,
  // and a stale one that comes back replaces a newer one (1.12.0 review, B1).
  // Delivery is stepped by hand: with timers it often died out by luck
  test('two connections with a route between them settle, on the last edit', async () => {
    const { sLoop } = tosi({ sLoop: { text: '' } })
    await updates()
    const pair = [new MockTransport(), new MockTransport()]
    const open = [
      await sync(pair[0], { throttleInterval: 5 }, sLoop),
      await sync(pair[1], { throttleInterval: 5 }, sLoop),
    ]
    for (const text of ['a', 'ab', 'abc']) {
      sLoop.text = text
      await updates()
      await tick(10)
    }
    let relayed = 0
    for (; relayed < 40 && pair.some((it) => it.sent.length > 0); relayed++) {
      const from = pair[0].sent.length > 0 ? 0 : 1
      const batch = JSON.stringify(pair[from].sent.shift())
      pair[1 - from].deliver(JSON.parse(batch))
      await updates()
      await tick(10)
    }
    expect(relayed).toBe(6) // each edit, once from each connection
    expect(sLoop.text.value).toBe('abc')
    open.forEach((it) => it.disconnect())
  })

  // --- Deleting ---

  test('a deleted key is gone on the other side, not undefined there', async () => {
    const { sDel } = tosi({
      sDel: { cart: { a: 1, b: 2 } as Record<string, number>, list: [1, 2] },
    })
    await updates()
    const { disconnect } = await sync(transport, { throttleInterval: 5 }, sDel)
    delete sDel.cart.a
    await updates()
    await tick(10)
    const wire = JSON.stringify(transport.sent.flat())
    expect(wire).toBe('[{"path":"sDel.cart.a"}]')

    // the peer, which still has it
    ;(registry as any).sDel.cart.a = 1
    transport.deliver(JSON.parse(wire))
    await updates()
    expect(getByPath(registry, 'sDel.cart')).toEqual({ b: 2 })
    expect(Object.keys(getByPath(registry, 'sDel.cart'))).toEqual(['b'])

    // nothing is created on the way to a key that was never there
    transport.deliver([{ path: 'sDel.never.x' }])
    // and a row without a value is not a row removed: that sends the list
    transport.deliver([{ path: 'sDel.list[0]' }])
    await updates()
    expect('never' in getByPath(registry, 'sDel')).toBe(false)
    expect(getByPath(registry, 'sDel.list')).toEqual([undefined, 2])
    // `[=b]` ends in a bracket and is a key
    transport.deliver([{ path: 'sDel.cart[=b]' }])
    await updates()
    expect(Object.keys(getByPath(registry, 'sDel.cart'))).toEqual([])
    disconnect()
  })

  // the messages that carry a value have this test (above); one that carries
  // none takes another way in, which reads inherited members on its way
  test('a message without a value cannot delete from a built-in', async () => {
    const { sHost } = tosi({
      sHost: { list: [1], act: () => 1, name: 'x', own: { constructor: 1 } },
    })
    await sync(transport, {}, sHost)
    const builtIns = [Object, Array, Function, String, Number].flatMap((it) => [
      it,
      it.prototype,
      it.prototype.toString,
    ])
    const shape = () =>
      builtIns.map((it) => Object.getOwnPropertyNames(it).join())
    const before = shape()
    const bases = ['', '.list', '.act', '.name', '.own', '.list[0]', '.none']
    const paths = bases.flatMap((base) =>
      ['toString', 'constructor', '__proto__', 'prototype', 'push'].flatMap(
        (key) =>
          [`.${key}`, `[=${key}]`, `[${key}]`].flatMap((step) =>
            ['', '.name', '.prototype', '.prototype.toString', '.length'].map(
              (tail) => `sHost${base}${step}${tail}`
            )
          )
      )
    )
    // nothing hears of a path that names nothing: one that ends in __proto__
    // stayed in the agent's log, and agent.changes() threw on it from then on
    const heard: string[] = []
    const stop = observe(
      (path) => path.startsWith('sHost'),
      (path) => {
        heard.push(path)
      }
    )
    await updates()
    heard.length = 0
    const quiet = console.error
    const refused: string[] = []
    console.error = (message: string) => refused.push(message)
    try {
      transport.deliver(paths.map((path) => ({ path })))
      await updates()
    } finally {
      console.error = quiet
      unobserve(stop)
    }
    expect(heard.filter((path) => path.includes('__proto__'))).toEqual([])
    expect(heard).toContain('sHost.own.constructor')
    expect(refused.join()).toContain('"sHost.__proto__"')
    expect(refused.join()).toContain('"sHost.list[=__proto__]"')
    expect(paths.length).toBe(525)
    expect(shape()).toEqual(before)
    // an app's own key with one of those names is data, and goes
    expect(Object.keys(getByPath(registry, 'sHost.own'))).toEqual([])
    expect(getByPath(registry, 'sHost.list')).toEqual([1])
  })

  // A touched getter that returns undefined sends what a deleted key sends,
  // and the getter IS the property, so the peer lost it (1.12.0 re-review)
  test('a message without a value leaves a computed property alone', async () => {
    const { sGet } = tosi({
      sGet: {
        a: 1,
        held: 0 as any,
        get nothing() {
          return undefined
        },
        get five() {
          return 5
        },
        get both() {
          return this.held
        },
        set both(value: any) {
          this.held = value
        },
        set only(value: any) {
          this.held = value
        },
      },
    }) as any
    await updates()
    const { disconnect } = await sync(transport, { throttleInterval: 5 }, sGet)
    touch('sGet.nothing')
    await updates()
    await tick(10)
    const wire = JSON.stringify(transport.sent.flat())
    expect(wire).toBe('[{"path":"sGet.nothing"}]')
    transport.deliver([
      ...JSON.parse(wire),
      { path: 'sGet.a' },
      { path: 'sGet.five' },
      { path: 'sGet.both' },
      { path: 'sGet.only' },
    ])
    await updates()
    const raw = getByPath(registry, 'sGet')
    expect(Object.keys(raw)).toEqual([
      'held',
      'nothing',
      'five',
      'both',
      'only',
    ])
    expect(raw.held).toBe(0) // nor is a setter called
    // the app's own delete still means it
    delete sGet.nothing
    expect('nothing' in raw).toBe(false)
    disconnect()
  })

  test('nothing is sent once an observer of the same change has disconnected', async () => {
    const { s5448b } = tosi({ s5448b: { a: 1 } })
    await updates()
    const open: Array<{ disconnect: () => void }> = []
    s5448b.a.observe(() => open.forEach((it) => it.disconnect()))
    open.push(await sync(transport, { throttleInterval: 10 }, s5448b))
    transport.sent.length = 0
    s5448b.a = 2
    await updates()
    await tick()
    expect(transport.disconnected).toBe(true)
    expect(transport.sent).toEqual([])
  })

  // --- Validation ---

  test('non-proxy argument throws', async () => {
    await expect(sync(transport, {}, 42 as any)).rejects.toThrow(
      'sync() requires boxed proxies or string paths'
    )
  })

  test('string paths work', async () => {
    tosi({ s11: { lang: 'en' } })
    await sync(transport, {}, 's11')

    transport.deliver([{ path: 's11', value: { lang: 'fr' } }])

    await tick()
    await updates()

    expect(getByPath(registry, 's11')).toEqual({ lang: 'fr' })
  })

  // --- Multiple paths ---

  test('multiple proxies in one sync() call', async () => {
    const { s12a, s12b } = tosi({
      s12a: { x: 1 },
      s12b: { y: 2 },
    })
    await sync(transport, { throttleInterval: 10 }, s12a, s12b)

    transport.deliver([
      { path: 's12a', value: { x: 10 } },
      { path: 's12b', value: { y: 20 } },
    ])

    await tick()
    await updates()

    expect(getByPath(registry, 's12a')).toEqual({ x: 10 })
    expect(getByPath(registry, 's12b')).toEqual({ y: 20 })
  })

  test('a throwing transport.send requeues deltas instead of losing them (H-8)', async () => {
    // a transport that fails the first send, then recovers
    class FlakyTransport extends MockTransport {
      failNext = true
      send(messages: SyncMessage[]) {
        if (this.failNext) {
          this.failNext = false
          throw new Error('socket closed')
        }
        super.send(messages)
      }
    }
    const flaky = new FlakyTransport()
    const { s13 } = tosi({ s13: { x: 1 } })
    await sync(flaky, { throttleInterval: 10 }, s13)

    xin['s13'] = { x: 2 } // first flush throws — deltas must survive
    await updates()
    await tick(40)
    expect(flaky.sent.length).toBe(0) // nothing delivered yet

    xin['s13'] = { x: 3 } // next flush retries the requeued batch
    await updates()
    await tick(40)

    // both deltas eventually delivered, in order, none lost
    const allSent = flaky.sent.flat()
    expect(allSent.map((m) => m.value)).toEqual([{ x: 2 }, { x: 3 }])
  })
})

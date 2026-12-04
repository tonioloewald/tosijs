/*
 * ONE ADMISSION, ONE PLACE, ONE OPERATION (1.10.15; board #4312).
 *
 * 1.10.15's first build compared places, and its review still found a
 * check and the operation it guards running as two code paths that
 * disagreed (reviews/1.10.15-pre-release.md): a refusal written into two of
 * five verbs (B1), the gates' walk and the write's walk reading `[=key]`
 * differently (B2), a raw call that skipped the proxy's notification (M1), a
 * per-operation cache living across app code (M2), redaction keyed to the
 * paths secrets were bound at rather than the data (M3), and seven changes
 * no test would notice. Each test here is one of those findings, written so
 * it fails on that build.
 */
import { test, expect, describe, afterEach } from 'bun:test'
import { enableAgentInterface, isAgentRefusal } from './agent'
import { tosi } from './xin-proxy'
import { xin } from './xin'
import { updates, observe, unobserve } from './path-listener'
import { elements } from './elements'
import { registry } from './registry'

const SENTINEL = '⟨secret⟩'
const { div, span, input, template } = elements

let surface: ReturnType<typeof enableAgentInterface> | undefined
afterEach(() => {
  surface?.disable()
  surface = undefined
  document.body.replaceChildren()
})
const enable = (expose: any) =>
  (surface = enableAgentInterface({ quiet: true, global: false, expose }))

/** what a verb answers, as one comparable string; never throws */
const outcome = async (f: () => any): Promise<string> => {
  try {
    const value = await f()
    return `ok:${JSON.stringify(value)}`
  } catch (e) {
    return isAgentRefusal(e)
      ? `refused:${(e as any).tosiRefusal}`
      : `threw:${String(e).slice(0, 40)}`
  }
}

describe('B1: a selector on a secret field answers nothing, in any verb', () => {
  test('read, write, call, when and observe give a right guess and a wrong one the same answer', async () => {
    tosi({
      sb: {
        cards: [
          { id: 'c1', label: 'visa', pin: '0917', go: () => 'went' },
          { id: 'c2', label: 'amex', pin: '4242', go: () => 'went' },
        ],
      },
    })
    await updates()
    document.body.append(
      div(
        { bindList: { value: 'sb.cards', idPath: 'id' } },
        template(input({ type: 'password', bindValue: '^.pin' }))
      )
    )
    await updates()
    const agent = enable({ roots: ['sb'], write: true })
    const verbs: Array<[string, (guess: string) => any]> = [
      ['read', (g) => agent.read(`sb.cards[pin=${g}].label`)],
      ['write', (g) => agent.write(`sb.cards[pin=${g}].label`, 'visa')],
      ['call', (g) => agent.call(`sb.cards[pin=${g}].go`)],
      ['when', (g) => agent.when(`sb.cards[pin=${g}]`, () => true)],
      ['observe', (g) => agent.observe(`sb.cards[pin=${g}]`, () => undefined)],
    ]
    for (const [verb, ask] of verbs) {
      const right = await outcome(() => ask('0917'))
      const wrong = await outcome(() => ask('0000'))
      expect(`${verb} ${right}`).toBe(`${verb} refused:scope`)
      expect(`${verb} ${wrong}`).toBe(`${verb} ${right}`)
    }
    // and nothing the writes tried landed
    expect((registry.sb.cards as any[]).map((c) => c.label)).toEqual([
      'visa',
      'amex',
    ])
  })

  test('when() reports a refusal by rejecting, never by throwing', async () => {
    tosi({ sw: { cards: [{ id: 'c1', pin: '0917' }] } })
    await updates()
    document.body.append(
      div(
        { bindList: { value: 'sw.cards', idPath: 'id' } },
        template(input({ type: 'password', bindValue: '^.pin' }))
      )
    )
    await updates()
    const agent = enable({ roots: ['sw'] })
    let threw = false
    let promise: Promise<any> | undefined
    try {
      promise = agent.when('sw.cards[pin=0917]', () => true)
    } catch {
      threw = true
    }
    expect(threw).toBe(false)
    await expect(promise!).rejects.toThrow()
  })
})

describe('B2: the place the gates judge is the place the write lands', () => {
  test('after `x.length = 0`, an action, a contract and a secret are still guarded', async () => {
    tosi({
      lz: {
        cart: { checkout: () => 'paid' },
        gate: { level: 3 },
        users: { 42: { password: 'digit-secret' } },
      },
    })
    await updates()
    document.body.append(
      input({
        type: 'number',
        bindValue: 'lz.gate.level',
        contract: { type: 'integer' },
      } as any),
      input({ type: 'password', bindValue: 'lz.users[42].password' })
    )
    await updates()
    const agent = enable({
      roots: ['lz'],
      actions: ['lz.cart.checkout'],
      write: true,
    })
    for (const container of ['cart', 'gate', 'users']) {
      agent.write(`lz.${container}.length`, 0)
    }
    expect(() => agent.write('lz.cart[=checkout]', 'pwned')).toThrow()
    expect(typeof registry.lz.cart.checkout).toBe('function')
    expect(() => agent.write('lz.gate[=level]', 'seven')).toThrow()
    expect(registry.lz.gate.level).toBe(3)
    for (const path of ['lz.users.42.password', 'lz.users[=42].password']) {
      expect(agent.read(path)).toBe(SENTINEL)
    }
    expect(JSON.stringify(agent.read('lz.users'))).not.toContain('digit-secret')
  })

  test("a write to an array's length is a write to the array (m4)", async () => {
    tosi({ lt: { rows: [{ id: 'r1', go: () => 'went' }] } })
    await updates()
    const agent = enable({
      roots: ['lt'],
      actions: ['lt.rows[0].go'],
      write: true,
    })
    expect(() => agent.write('lt.rows.length', 0)).toThrow()
    expect((registry.lt.rows as any[]).length).toBe(1)
  })
})

describe("M1: call() on an array's mutating method notifies, as the proxy does", () => {
  test('observers, bound elements and changes() see it, and no proxy is stored', async () => {
    const { mp } = tosi({
      mp: { items: [{ n: 1 }, { n: 2 }], other: { n: 9 } },
    })
    await updates()
    const shown = span({ bindText: 'mp.items.length' })
    document.body.append(shown)
    await updates()
    const agent = enable({ roots: ['mp'], actions: ['mp.items.push'] })
    const seen: string[] = []
    const listener = observe('mp.items', (path: string) => seen.push(path))
    const cursor = agent.changes().cursor
    agent.call('mp.items.push', mp.other)
    await updates()
    unobserve(listener)
    expect(seen.length).toBeGreaterThan(0)
    expect(shown.textContent).toBe('3')
    expect(agent.changes(cursor).changes.map((c) => c.path)).toContain(
      'mp.items'
    )
    // the proxy argument was unwrapped: the raw object is stored, not a proxy
    expect((registry.mp.items as any[])[2]).toBe(registry.mp.other)
  })

  test('an action runs on the object that holds it (`this`)', async () => {
    tosi({
      mt: {
        counter: {
          n: 41,
          bump() {
            return ++this.n
          },
        },
      },
    })
    await updates()
    const agent = enable({ roots: ['mt'], actions: ['mt.counter.bump'] })
    expect(agent.call('mt.counter[=bump]')).toBe(42)
  })
})

describe('M2: app code never runs inside an operation it could make stale', () => {
  test('an action that swaps in a new secret and reads it back gets the sentinel', async () => {
    tosi({
      mr: {
        login: { password: 'old-secret' },
        swap() {
          xin['mr.login'] = { password: 'NEW-SECRET' }
          return surface!.read('mr.login.password')
        },
      },
    })
    await updates()
    document.body.append(
      input({ type: 'password', bindValue: 'mr.login.password' })
    )
    await updates()
    const agent = enable({ roots: ['mr'], actions: ['mr.swap'] })
    expect(agent.call('mr.swap')).toBe(SENTINEL)
  })

  test("a write is refused if the app's contract moved the place it judged", async () => {
    tosi({
      mc: {
        rows: [
          { id: 'a', v: 1 },
          { id: 'b', v: 2 },
        ],
      },
    })
    await updates()
    const agent = enable({
      roots: ['mc'],
      write: true,
      contract: {
        describe: () => ({ mc: { type: 'object' } }),
        check: () => {
          ;(registry.mc.rows as any[]).reverse()
          return true
        },
      },
    })
    // the row named by id moves from index 0 to index 1 while the contract
    // runs (an index-named row would not move: index 0 is still index 0)
    expect(() => agent.write('mc.rows[id=a]', { id: 'a', v: 3 })).toThrow(
      'different place'
    )
    expect((registry.mc.rows as any[]).map((r) => r.v)).toEqual([2, 1])
  })
})

describe('M3: redaction follows the data, not the path a secret was bound at', () => {
  test('rows reached through another array or a field are still withheld', async () => {
    const c1 = { id: 'c1', label: 'visa', pin: '0917' }
    const c2 = { id: 'c2', label: 'amex', pin: '4242' }
    tosi({ al: { cards: [c1, c2], vis: [c1, c2], selected: c2 } })
    await updates()
    document.body.append(
      input({ type: 'password', bindValue: 'al.cards[0].pin' })
    )
    await updates()
    const agent = enable({ roots: ['al'] })
    for (const path of ['al', 'al.vis', 'al.selected', 'al.vis[1]']) {
      const text = JSON.stringify(agent.read(path))
      expect(`${path} ${text.includes('0917') || text.includes('4242')}`).toBe(
        `${path} false`
      )
    }
    expect(agent.read('al.selected.pin')).toBe(SENTINEL)
    // and the selector rule holds through the alias array too
    expect(await outcome(() => agent.read('al.vis[pin=0917]'))).toBe(
      'refused:scope'
    )
  })

  test('a secret field in a nested list is withheld in every inner row (m2)', async () => {
    tosi({
      nl: {
        folders: [
          { entries: [{ pw: 'a0' }, { pw: 'a1' }, { pw: 'a2' }] },
          { entries: [{ pw: 'b0' }, { pw: 'b1' }, { pw: 'b2' }] },
        ],
      },
    })
    await updates()
    document.body.append(
      input({ type: 'password', bindValue: 'nl.folders[0].entries[1].pw' })
    )
    await updates()
    const agent = enable({ roots: ['nl'] })
    expect(agent.read('nl.folders[1].entries[2].pw')).toBe(SENTINEL)
    expect(JSON.stringify(agent.read('nl'))).not.toMatch(/"[ab][0-9]"/)
  })
})

describe('M4: a stale learned secret does not rebuild an id map per operation', () => {
  test('one read after every id changed builds the map a bounded number of times', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({
      id: `r${i}`,
      pw: `p${i}`,
    }))
    tosi({ st: { rows } })
    await updates()
    document.body.append(
      div(
        { bindList: { value: 'st.rows', idPath: 'id' } },
        template(input({ type: 'password', bindValue: '^.pw' }))
      )
    )
    await updates()
    const agent = enable({ roots: ['st'] })
    agent.read('st.rows') // learns every row's secret, spelled by id
    const live = registry.st.rows as any[]
    for (const row of live) row.id = `${row.id}-x` // every learned id is stale
    let builds = 0
    const forEach = Array.prototype.forEach
    ;(live as any).forEach = function (...args: any[]) {
      builds++
      return forEach.apply(this, args as any)
    }
    try {
      agent.read('st.rows[0]')
    } finally {
      delete (live as any).forEach
    }
    expect(builds).toBeLessThanOrEqual(2)
  })
})

describe('M5: the ledger does not walk state it need not', () => {
  test('a closed surface runs no getter on a touch; a manifest only for its own roots', async () => {
    let reads = 0
    tosi({
      gx: {
        get v() {
          reads++
          return 1
        },
      },
    })
    await updates()
    const { touch } = await import('./path-listener')
    enableAgentInterface({ quiet: true, global: false })
    const before = reads
    for (let i = 0; i < 50; i++) touch('gx.v')
    await updates()
    expect(reads - before).toBe(0)
    surface = enable({ roots: ['other'] })
    const again = reads
    for (let i = 0; i < 50; i++) touch('gx.v')
    await updates()
    expect(reads - again).toBe(0)
  })
})

describe('M6: the behaviour changes each have a test', () => {
  test('changes() withholds an entry under a refused spelling and carries on', async () => {
    tosi({
      cg: { cards: [{ id: 'c1', label: 'visa', pin: '0917' }], note: 'a' },
    })
    await updates()
    document.body.append(
      div(
        { bindList: { value: 'cg.cards', idPath: 'id' } },
        template(input({ type: 'password', bindValue: '^.pin' }))
      )
    )
    await updates()
    const agent = enable({ roots: ['cg'] })
    const cursor = agent.changes().cursor
    xin['cg.cards[pin=0917].label'] = 'VISA'
    xin['cg.note'] = 'b'
    await updates()
    const drained = agent.changes(cursor).changes
    const refused = drained.find((c) => c.path.includes('[pin='))
    expect(refused?.value).toBe(SENTINEL)
    expect(drained.find((c) => c.path === 'cg.note')?.value).toBe('b')
  })

  test('when() reads through the engine, before and after it arms', async () => {
    tosi({ wn: { tags: ['a', 'b'] } })
    await updates()
    const agent = enable({ roots: ['wn'], write: true })
    expect(await agent.when('wn.tags[=1]', (v) => v === 'b')).toBe('b')
    const later = agent.when('wn.tags[=1]', (v) => v === 'c')
    // written under the observer's own spelling: core observers still match
    // by spelling (board #4744)
    agent.write('wn.tags[=1]', 'c')
    expect(await later).toBe('c')
  })

  test('a write whose relation to a contract key cannot be told is refused', async () => {
    tosi({ ck: { rows: [{ id: 'a', v: 1 }] } })
    await updates()
    const agent = enable({
      roots: ['ck'],
      write: true,
      contract: {
        describe: () => ({ 'ck.rows[id=zz]': { type: 'object' } }),
        check: () => true,
      },
    })
    expect(() => agent.write('ck.rows[id=yy].v', 2)).toThrow('cannot tell')
  })

  test('a declared action the engine refuses to resolve blocks writes (fail closed)', async () => {
    tosi({ hx: { a: 1 } })
    await updates()
    const agent = enable({
      roots: ['hx'],
      actions: ['hx.__proto__.boom'],
      write: true,
    })
    expect(() => agent.write('hx.a', 2)).toThrow()
    expect(registry.hx.a).toBe(1)
  })
})

import { describe, test, expect } from 'bun:test'
import {
  tosi,
  xin,
  elements,
  observe,
  unobserve,
  updates,
  touch,
  tosiValue,
  tosiPath,
  Component,
  withAttributes,
  css,
  vars,
  OBSERVER_SHOULD_BE_REMOVED,
} from './index'
import {
  cloneWithBindings,
  elementToBindings,
  registerArrayIdPath,
} from './metadata'
import { contractViolation } from './contract-check'
import { exerciseComponent } from './contract'
import { enableAgentInterface } from './agent'
import { inboundTracker } from './inbound'
import { getValue } from './dom'

describe('review regressions', () => {
  test('#5383: tosiValue unwraps missing/undefined proxies and function proxies without polluting registry', () => {
    const rawFn = () => 42
    const { rv5383a, rv5383b } = tosi({
      rv5383a: {} as Record<string, any>,
      rv5383b: {
        x: 'init' as any,
        obj: {} as any,
        arr: [] as any[],
        fn: rawFn,
      },
    })

    expect(tosiValue(rv5383a.missing)).toBeUndefined()
    expect(tosiValue(rv5383a.missing.deeper)).toBeUndefined()
    expect(tosiValue(rv5383b.fn)).toBe(rawFn)

    rv5383b.x = rv5383a.missing
    expect(rv5383b.x.value).toBeUndefined()
    expect(tosiPath(xin.rv5383b.x)).toBeUndefined()

    rv5383b.arr.push(rv5383a.missing.deeper)
    expect(xin.rv5383b.arr[0]).toBeUndefined()
    expect(tosiPath(xin.rv5383b.arr[0])).toBeUndefined()

    rv5383b.obj = { k: rv5383a.missing }
    expect(xin.rv5383b.obj.k).toBeUndefined()
    expect(tosiPath(xin.rv5383b.obj.k)).toBeUndefined()
  })

  test('#5384: listFind / listUpdate / listRemove read live registry state on held proxies', () => {
    const { rv5384 } = tosi({
      rv5384: { rows: [{ id: 1, name: 'Ada' }] },
    })
    const heldRows = rv5384.rows
    rv5384.rows.value = [{ id: 2, name: 'Bea' }]

    expect(heldRows.listFind((r: any) => r.id, 1)).toBeUndefined()
    expect(heldRows.listFind((r: any) => r.id, 2)?.name.value).toBe('Bea')
    expect(heldRows.listRemove((r: any) => r.id, 1)).toBe(false)
    expect(rv5384.rows.value).toEqual([{ id: 2, name: 'Bea' }])

    const { rv5384Late } = tosi({ rv5384Late: {} as Record<string, any> })
    const lateRows = rv5384Late.rows
    rv5384Late.rows = [{ id: 10, name: 'Cy' }]
    expect(lateRows.listFind((r: any) => r.id, 10)?.name.value).toBe('Cy')
    const updated = lateRows.listUpdate((r: any) => r.id, {
      id: 10,
      name: 'Cy2',
    })
    expect(rv5384Late.rows.value.length).toBe(1)
    expect(updated.name.value).toBe('Cy2')
    const pushed = lateRows.listUpdate((r: any) => r.id, {
      id: 11,
      name: 'Di',
    })
    expect(pushed.path).toBe('rv5384Late.rows[1]')
    expect(pushed.name.value).toBe('Di')
  })

  test('#5385: withAttributes() composes with static contract.attributes without repeating default', () => {
    class Rv5385Switch extends withAttributes({ mode: 'light', count: 0 }) {
      static preferredTagName = 'rv-5385-switch'
      static contract = {
        description: 'Theme switch',
        attributes: {
          mode: { enum: ['light', 'dark'] },
        },
      }
    }
    const creator = Rv5385Switch.elementCreator()
    const el = creator()
    expect(el.mode).toBe('light')
    expect(Rv5385Switch.observedAttributes).toContain('mode')
    expect(Rv5385Switch.observedAttributes).toContain('count')
    const described = Rv5385Switch._describedAttributes()
    expect(described?.mode).toEqual({
      type: 'string',
      default: 'light',
      enum: ['light', 'dark'],
    })
    expect(described?.count).toEqual({ type: 'number', default: 0 })
  })

  test('#5386: bindings.list handles missing/undefined array and ListBinding handles null items', async () => {
    const { rv5386 } = tosi({ rv5386: {} as Record<string, any> })
    await updates()
    // silence too: without the fix the missing array threw, the per-element
    // guard logged it, and the list was empty either way (#5475)
    const said: string[] = []
    const { error, warn } = console
    console.error = (...args: any[]) => said.push(String(args[0]))
    console.warn = (...args: any[]) => said.push(String(args[0]))
    let ul: HTMLElement
    try {
      ul = elements.ul(
        ...rv5386.items.tosi.listBinding(({ li }: any, item: any) =>
          li({ textContent: item })
        )
      )
      document.body.append(ul)
      await updates()
    } finally {
      console.error = error
      console.warn = warn
    }
    expect(said).toEqual([])
    expect(ul.querySelectorAll('li').length).toBe(0)

    rv5386.items = [null, 'hello', null]
    await updates()
    expect(ul.querySelectorAll('li').length).toBe(3)
    expect(ul.querySelectorAll('li')[1].textContent).toBe('hello')
    ul.remove()
  })

  test('#5387: ListBinding works with nested idPath (updates, removals, and filter)', async () => {
    const { rv5387 } = tosi({
      rv5387: {
        rows: [
          { meta: { id: 'a' }, label: 'Alpha', ok: true },
          { meta: { id: 'b' }, label: 'Beta', ok: false },
          { meta: { id: 'c' }, label: 'Gamma', ok: true },
        ],
      },
    })
    await updates()
    const ul = elements.ul(
      ...rv5387.rows.tosi.listBinding(
        ({ li }: any, item: any) => li({ textContent: item.label }),
        { idPath: 'meta.id', visibleProp: 'ok' }
      )
    )
    document.body.append(ul)
    await updates()
    const firstLi = ul.querySelectorAll('li')[0]
    expect(
      Array.from(ul.querySelectorAll('li')).map((e) => e.textContent)
    ).toEqual(['Alpha', 'Gamma'])

    rv5387.rows[0].label.value = 'Alpha 2'
    await updates()
    expect(ul.querySelectorAll('li')[0]).toBe(firstLi)
    expect(firstLi.textContent).toBe('Alpha 2')
    ul.remove()
  })

  test('#5388: OBSERVER_SHOULD_BE_REMOVED in test does not skip the next listener', async () => {
    const { rv5388 } = tosi({ rv5388: { v: 0 } })
    await updates()
    const hits: string[] = []
    const l1 = observe(
      () => OBSERVER_SHOULD_BE_REMOVED,
      () => {
        hits.push('l1')
      }
    )
    const l2 = observe('rv5388.v', () => {
      hits.push('l2')
    })
    const l3 = observe('rv5388.v', () => {
      hits.push('l3')
      unobserve(l3)
      return OBSERVER_SHOULD_BE_REMOVED
    })
    // after l3, so removing l3 twice (it unobserved itself, then asked to be
    // removed) would throw out of the drain before l4: with l3 last, that
    // revert passed (#5475)
    const l4 = observe('rv5388.v', () => {
      hits.push('l4')
    })
    rv5388.v.value = 1
    await updates()
    expect(hits).toEqual(['l2', 'l3', 'l4'])
    unobserve(l2)
    unobserve(l4)
    expect(l1).toBeDefined()
  })

  test('#5389: cloneWithBindings preserves shared take object across multi-path .as() entries', async () => {
    const { rv5389 } = tosi({
      rv5389: {
        currency: '$',
        rows: [{ id: 1, first: 'Ada', last: 'Lovelace', price: 10 }],
      },
    })
    await updates()
    let calls = 0
    const ul = elements.ul(
      ...rv5389.rows.tosi.listBinding(
        ({ li }: any, item: any) =>
          li({
            textContent: item.first.tosi.as(
              item.last,
              (f: string, l: string) => {
                calls++
                return `${f} ${l}`
              }
            ),
          }),
        { idPath: 'id' }
      )
    )
    document.body.append(ul)
    await updates()
    const li = ul.querySelector('li')!
    const bs = elementToBindings.get(li)!
    expect(bs.length).toBe(2)
    expect(bs[0].take).toBe(bs[1].take)
    expect(calls).toBe(1)

    const sample = elements.span({
      textContent: rv5389.currency.tosi.as(
        rv5389.rows[0].price,
        (c: string, p: number) => `${c}${p}`
      ),
    })
    const cloned = cloneWithBindings(sample) as Element
    const cbs = elementToBindings.get(cloned)!
    expect(cbs[0].take).toBe(cbs[1].take)
    ul.remove()
  })

  test('#5391, #5284, #5237: style: null, style .as(), css null, vars cache, .as() child, and getter-only input.list', async () => {
    const { rv5391 } = tosi({ rv5391: { active: true, note: 'hi' } })
    await updates()
    const d1 = elements.div({ style: null as any })
    expect(d1.getAttribute('style')).toBeNull()

    const d2 = elements.div({
      style: {
        color: rv5391.active.tosi.as((a: boolean) => (a ? 'red' : 'blue')),
      } as any,
    })
    document.body.append(d2)
    await updates()
    expect(d2.style.color).toBe('red')
    rv5391.active.value = false
    await updates()
    expect(d2.style.color).toBe('blue')
    d2.remove()

    // #5284: .as() passed as child
    const p = elements.p(
      rv5391.note.tosi.as((s: string) => s.toUpperCase()) as any
    )
    document.body.append(p)
    await updates()
    expect(p.textContent).toBe('HI')
    p.remove()

    // #5237: getter-only property (input.list) falls back to setAttribute
    const inp = elements.input({ list: 'known-items' } as any)
    expect(inp.getAttribute('list')).toBe('known-items')

    // css() null value and vars cache
    expect(css({ '.x': { color: null as any } })).toContain('.x')
    expect(vars.brandColor).toBe('var(--brand-color)')
    expect(vars.brandColor).toBe('var(--brand-color)')
  })

  test('#5392: contractViolation array type + NaN/Infinity, exerciseComponent undefined snapshot, describe({ scope })', async () => {
    expect(contractViolation('ok', { type: ['string', 'null'] })).toBeNull()
    expect(contractViolation(null, { type: ['string', 'null'] })).toBeNull()
    expect(contractViolation(123, { type: ['string', 'null'] })).toContain(
      'string | null'
    )
    // a type list naming no type refuses, as a misspelt type always did: it
    // dropped the non-strings and then checked nothing (#5491)
    expect(contractViolation(123, { type: [] })).toBe(
      'expected type (none), got number'
    )
    expect(contractViolation('x', { type: [1] })).toBe(
      'expected type 1, got string'
    )
    expect(contractViolation('x', { type: ['strnig'] })).toBe(
      'expected type strnig, got string'
    )
    // the message names NaN and Infinity, which typeof calls numbers
    expect(contractViolation(NaN, { type: 'number' })).toBe(
      'expected type number, got NaN'
    )
    expect(contractViolation(-Infinity, { type: 'number' })).toBe(
      'expected type number, got -Infinity'
    )

    class Rv5392Counter extends Component {
      static preferredTagName = 'rv-5392-counter'
      static contract = {
        description: 'Counter with no initial value field',
        value: { type: 'number', examples: [1, 2] },
      }
    }
    const el = Rv5392Counter.elementCreator()()
    document.body.append(el)
    const report = await exerciseComponent(el)
    expect(report.failed).toBe(0)
    el.remove()

    // 1.11.1 review: restoring skipped an `undefined` starting value, so a
    // component that starts unset kept its last value example, and the
    // declared tests after it saw that value instead of their own
    class Rv5392Unset extends Component {
      static preferredTagName = 'rv-5392-unset'
      static contract = {
        description: 'Starts unset; examples must not leak into its tests',
        value: { examples: [7] },
        tests: [
          { name: 'starts unset', steps: [{ expect: { value: undefined } }] },
        ],
      }
    }
    const unset = Rv5392Unset.elementCreator()()
    document.body.append(unset)
    const unsetReport = await exerciseComponent(unset)
    expect(unsetReport.trials.filter((t: any) => !t.passed)).toEqual([])
    expect((unset as any).value).toBe(undefined)
    unset.remove()

    const { rv5392 } = tosi({ rv5392: { name: 'Ada' } })
    await updates()
    const scopedInput = elements.input({ bindValue: rv5392.name })
    document.body.append(scopedInput)
    const agent = enableAgentInterface({ expose: { roots: [rv5392] } })
    const desc = agent.describe({ scope: scopedInput })
    expect(desc.wiring.length).toBe(1)
    expect(desc.wiring[0].tag).toBe('input')
    agent.disable()
    scopedInput.remove()
  })

  // The #5392 fix was written out separately in each describe() pass, and the
  // structural pass (headings and landmarks) was missed: a scoped landmark
  // listed what was inside it and never itself. One helper serves every pass
  // now; this asks each pass about a scope root it alone would find.
  test('describe({ scope }) counts the scope element itself in every pass', async () => {
    const sized = (el: Element) => {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({
          x: 0,
          y: 0,
          width: 200,
          height: 30,
          top: 0,
          left: 0,
          right: 200,
          bottom: 30,
        }),
        configurable: true,
      })
      return el
    }
    const agent = enableAgentInterface({ expose: 'all' })
    const tags = (scope: Element) =>
      agent.describe({ scope }).wiring.map((record: any) => record.tag)

    const link = sized(elements.a({ href: '#top' }, 'Top'))
    const editable = sized(elements.div({ contenteditable: 'true' }, 'note'))
    const plain = sized(elements.div({ contenteditable: 'false' }, 'note'))
    const nav = sized(elements.nav(sized(elements.h2('Menu'))))
    document.body.append(link, editable, plain, nav)
    try {
      expect(tags(link)).toEqual(['a'])
      expect(tags(editable)).toEqual(['div'])
      expect(tags(plain)).toEqual([])
      expect(tags(nav)).toContain('nav')
      expect(tags(nav)).toContain('h2')
    } finally {
      agent.disable()
      for (const el of [link, editable, plain, nav]) el.remove()
    }
  })

  // #5447: describe() took its root from document.body, which is null while a
  // classic <script> in <head> runs (pageRoot() knows),
  // and asked the root `matches()`, which a ShadowRoot passed from plain JS
  // does not have. Both threw.
  test('describe() survives a missing <body> and a ShadowRoot scope', async () => {
    const { rvRoot } = tosi({ rvRoot: { name: 'Ada' } })
    await updates()
    const agent = enableAgentInterface({ expose: 'all' })
    const host = elements.div()
    const shadow = host.attachShadow({ mode: 'open' })
    const field = elements.input({ bindValue: rvRoot.name })
    Object.defineProperty(field, 'getBoundingClientRect', {
      value: () => ({
        x: 0,
        y: 0,
        width: 200,
        height: 30,
        top: 0,
        left: 0,
        right: 200,
        bottom: 30,
      }),
      configurable: true,
    })
    shadow.append(field)
    document.body.append(host)
    try {
      const scoped = agent.describe({ scope: shadow as any })
      expect(scoped.wiring.map((record: any) => record.tag)).toEqual(['input'])
      const body = document.body
      body.remove()
      try {
        expect(() => agent.describe()).not.toThrow()
      } finally {
        document.documentElement.append(body)
      }
    } finally {
      agent.disable()
      host.remove()
    }
  })

  // touch() and inboundTracker each derived a touch's id-paths, both by
  // parseInt-ing the index, so `rows[01]` (which names no row since 1.10.14)
  // was read as row 1. One function reads the index as written now.
  test('a touch at an index the path engine refuses adds no id-path touch', async () => {
    tosi({
      idTouch: {
        rows: [
          { id: 'a', x: 0 },
          { id: 'b', x: 0 },
        ],
      },
    })
    registerArrayIdPath('idTouch.rows', 'id')
    await updates()
    let heard = 0
    const listener = observe('idTouch.rows[id=b].x', () => {
      heard += 1
    })
    try {
      touch('idTouch.rows[1].x')
      await updates()
      expect(heard).toBe(1)
      touch('idTouch.rows[01].x')
      await updates()
      expect(heard).toBe(1)
    } finally {
      unobserve(listener)
    }
  })

  test('#5393: inboundTracker suppresses synthesized id-paths and overlapping rounds', async () => {
    const { rv5393 } = tosi({
      rv5393: { items: [{ id: 'x1', name: 'old' }], v: 0 },
    })
    registerArrayIdPath('rv5393.items', 'id')
    await updates()

    const tracker = inboundTracker()
    const echoed: string[] = []
    const stop = observe('rv5393', (path) => {
      if (!tracker.isInbound(path)) echoed.push(path)
    })

    tracker.apply('rv5393.items[0].name', 'new')
    await updates()
    expect(rv5393.items[0].name.value).toBe('new')
    expect(echoed).toEqual([])

    // OVERLAPPING ROUNDS: a second delta for the same path applied while the
    // first round drains (here from an observer). Its touch lands in the
    // NEXT round, after the first delta's release, so the path must still
    // count as inbound then. Both applies used to sit in one round, which
    // passed with a Set in place of the counts (#5475)
    let chained = false
    const chain = observe('rv5393.v', () => {
      if (chained) return
      chained = true
      tracker.apply('rv5393.v', 2)
    })
    tracker.apply('rv5393.v', 1)
    await updates()
    await updates()
    expect(rv5393.v.value).toBe(2)
    expect(echoed).toEqual([])
    unobserve(chain)
    unobserve(stop)
  })

  test('#5394: timeStringToMs fractional seconds (.5 -> 500ms)', () => {
    const inp = document.createElement('input')
    inp.type = 'time'
    inp.value = '00:00:01.5'
    Object.defineProperty(inp, 'valueAsNumber', { value: NaN })
    expect(getValue(inp)).toBe(1500)
  })
})

test('for…of over an array box held from before the array existed gives proxied rows (#5390)', async () => {
  const { heldRows } = tosi({ heldRows: {} as any })
  await updates()
  const held = heldRows.items
  heldRows.items = [{ n: 1 }, { n: 2 }]
  await updates()
  const paths: string[] = []
  for (const row of held) paths.push(row.n.path)
  expect(paths).toEqual(['heldRows.items[0].n', 'heldRows.items[1].n'])
  expect([...held].map((row: any) => row.n.value)).toEqual([1, 2])
})

test('a binding to a key the row does not have renders nothing, constructor included (#4383)', async () => {
  tosi({ tableCell: { row: { name: 'Ada' } } })
  const { div } = elements
  const cells = ['name', 'constructor', 'prototype'].map((key) =>
    div({ bindText: `tableCell.row.${key}` })
  )
  document.body.append(...cells)
  await updates()
  expect(cells.map((cell) => cell.textContent)).toEqual(['Ada', '', ''])
  for (const cell of cells) cell.remove()
})

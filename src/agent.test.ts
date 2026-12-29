import { test, expect, describe, afterEach } from 'bun:test'
import {
  enableAgentInterface,
  BOUND_TWO_WAY,
  BOUND_TO_DOM,
  SETTLED_COVERS,
  SETTLED_NOT_COVERED,
} from './agent'
import { tosi } from './xin-proxy'
import { xin } from './xin'
import { updates, listeners, OBSERVER_SHOULD_BE_REMOVED } from './path-listener'
import { elements } from './elements'
import { bind, on } from './bind'
import { bindings } from './bindings'
import { elementToHandlers } from './metadata'
import { auditAccessibility } from './audit'

let current: ReturnType<typeof enableAgentInterface> | undefined
afterEach(() => {
  current?.disable()
  current = undefined
  // EMPTY THE PAGE BETWEEN TESTS: describe() walks the whole document, so an
  // element one test left behind would turn up in the next test's map
  document.body.replaceChildren()
})

describe('agent interface — read/write/observe', () => {
  test('read returns serializable state; write flows through observers to the DOM', async () => {
    tosi({ agentRW: { name: 'Ada', tags: ['x'] } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    expect(agent.read('agentRW.name')).toBe('Ada')
    expect(agent.read('agentRW')).toEqual({ name: 'Ada', tags: ['x'] })

    // a human-facing bound element updates from an agent write
    const input = elements.input()
    document.body.append(input)
    bind(input, 'agentRW.name', bindings.value)
    await updates()
    expect(input.value).toBe('Ada')

    agent.write('agentRW.name', 'Grace')
    await updates()
    expect(input.value).toBe('Grace')
    expect(agent.read('agentRW.name')).toBe('Grace')
    input.remove()
  })

  test('observe pushes on change; unsubscribe stops it', async () => {
    tosi({ agentObs: { count: 0 } })
    await updates() // drain the registration touch — agents act on settled apps
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const seen: string[] = []
    const off = agent.observe('agentObs.count', (path) => seen.push(path))

    agent.write('agentObs.count', 1)
    await updates()
    expect(seen).toEqual(['agentObs.count'])

    off()
    agent.write('agentObs.count', 2)
    await updates()
    expect(seen).toEqual(['agentObs.count']) // no further pushes
  })

  test('subscribe-before-data: observing a path that does not exist yet works', async () => {
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const seen: string[] = []
    agent.observe('agentLate.order.confirmation', (path) => seen.push(path))

    tosi({ agentLate: { order: { confirmation: 'ok!' } } })
    await updates()
    expect(seen.length).toBeGreaterThan(0)
    expect(agent.read('agentLate.order.confirmation')).toBe('ok!')
  })
})

describe('agent interface — actions', () => {
  test('call invokes a function in state by path', async () => {
    const store = {
      agentAct: {
        list: [] as string[],
        add(item: string) {
          ;(xin as any).agentAct.list.push(item)
        },
      },
    }
    tosi(store)
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    agent.call('agentAct.add', 'hello')
    await updates()
    expect(agent.read('agentAct.list')).toEqual(['hello'])
  })

  test('call on a non-function throws', () => {
    tosi({ agentNotFn: { x: 1 } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    expect(() => agent.call('agentNotFn.x')).toThrow('not an action')
  })
})

describe('agent interface — when (await a condition)', () => {
  test('resolves immediately when the condition already holds', async () => {
    tosi({ agentWhenNow: { status: 'ready' } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    // no touch will occur — only immediate satisfaction can resolve this
    const value = await agent.when('agentWhenNow.status', (s) => s === 'ready')
    expect(value).toBe('ready')
  })

  test('resolves when the condition becomes true; ignores non-satisfying changes', async () => {
    tosi({ agentWhen: { status: 'pending' } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    let settled = false
    const wait = agent
      .when('agentWhen.status', (s) => s === 'confirmed')
      .then((v) => {
        settled = true
        return v
      })

    agent.write('agentWhen.status', 'processing') // not the named condition
    await updates()
    expect(settled).toBe(false)

    agent.write('agentWhen.status', 'confirmed')
    expect(await wait).toBe('confirmed')
  })

  test('scope-checked, audit-logged, and invisible to the changes() drain', async () => {
    tosi({ agentWhenPub: { n: 0 }, agentWhenPriv: { x: 1 } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['agentWhenPub'], write: true },
    }))
    expect(() => agent.when('agentWhenPriv.x', () => true)).toThrow(
      'not exposed'
    )

    const { cursor } = agent.changes()
    const wait = agent.when('agentWhenPub.n', (n) => n === 2)
    agent.write('agentWhenPub.n', 2)
    expect(await wait).toBe(2)
    // the wait is in the audit trail…
    const notes = agent.log().filter((e) => e.note != null)
    expect(notes.some((e) => e.note!.startsWith('when: armed'))).toBe(true)
    expect(notes.some((e) => e.note === 'when: resolved')).toBe(true)
    // …but the drain reports only real state changes
    const { changes } = agent.changes(cursor)
    expect(changes).toEqual([{ path: 'agentWhenPub.n', value: 2 }])
  })

  test('disable() rejects pending waits', async () => {
    tosi({ agentWhenBye: { done: false } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const wait = agent.when('agentWhenBye.done', (d) => d === true)
    agent.disable()
    current = undefined
    await expect(wait).rejects.toThrow('agent interface disabled')
  })

  test('a throwing predicate rejects the wait — both immediately and later', async () => {
    tosi({ agentWhenThrow: { v: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    // throws on the immediate check → rejected promise, not a sync throw
    await expect(
      agent.when('agentWhenThrow.v', () => {
        throw new Error('bad predicate')
      })
    ).rejects.toThrow('bad predicate')
    // throws only once observation delivers the new value
    const wait = agent.when('agentWhenThrow.v', (v) => {
      if (v === 1) throw new Error('late bad predicate')
      return false
    })
    agent.write('agentWhenThrow.v', 1)
    await expect(wait).rejects.toThrow('late bad predicate')
  })
})

describe('agent interface — changes (turn-based drain)', () => {
  test('coalesces to final-value-per-path since cursor; cursor advances', async () => {
    tosi({ agentDrain: { a: 0, b: 0 } })
    await updates() // drain the registration touch — agents act on settled apps
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const { cursor: start } = agent.changes()

    agent.write('agentDrain.a', 1)
    agent.write('agentDrain.a', 2)
    agent.write('agentDrain.b', 10)
    await updates()

    const { cursor, changes } = agent.changes(start)
    expect(cursor).toBeGreaterThan(start)
    const byPath = Object.fromEntries(changes.map((c) => [c.path, c.value]))
    // one entry per path, final value — not three entries
    expect(byPath['agentDrain.a']).toBe(2)
    expect(byPath['agentDrain.b']).toBe(10)
    expect(changes.filter((c) => c.path === 'agentDrain.a').length).toBe(1)

    // draining from the new cursor is empty until something changes
    expect(agent.changes(cursor).changes).toEqual([])
  })
})

describe('agent interface — manifest mode (scoping)', () => {
  test('reads/writes/observes outside exposed roots throw; inside work', () => {
    tosi({ agentPub: { greeting: 'hi' }, agentSecret: { token: 'xyz' } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['agentPub'], write: true },
    }))

    expect(agent.read('agentPub.greeting')).toBe('hi')
    agent.write('agentPub.greeting', 'yo')
    expect(agent.read('agentPub.greeting')).toBe('yo')

    expect(() => agent.read('agentSecret.token')).toThrow('not exposed')
    expect(() => agent.write('agentSecret.token', 'stolen')).toThrow(
      'not exposed'
    )
    expect(() => agent.observe('agentSecret.token', () => {})).toThrow(
      'not exposed'
    )
    // prefix must be segment-exact: agentPublic !== agentPub
    expect(() => agent.read('agentPublicity')).toThrow('not exposed')
  })

  test('a declared action is callable, NOT writable — declaring it must not let an agent replace app code', () => {
    tosi({
      agentActWrite: {
        data: { x: 1 },
        checkout() {
          return 'ok'
        },
      },
    })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: {
        roots: ['agentActWrite.data'],
        actions: ['agentActWrite.checkout'],
        write: true,
      },
    }))
    expect(agent.call('agentActWrite.checkout')).toBe('ok')
    // the hole this pins shut: action-allowlisted paths passed the same
    // scope check as reads, so write() could overwrite the function itself
    expect(() =>
      agent.write('agentActWrite.checkout', 'not code anymore')
    ).toThrow('callable, not writable')
    expect(agent.call('agentActWrite.checkout')).toBe('ok') // still the app's code
    // and children of an action path are not a writable side door
    expect(() => agent.write('agentActWrite.checkout.evil', 1)).toThrow(
      'callable, not writable'
    )
    // root-declared paths still write normally
    agent.write('agentActWrite.data.x', 2)
    expect(agent.read('agentActWrite.data.x')).toBe(2)
  })

  test('undeclared actions cannot be called; declared ones can', () => {
    tosi({
      agentActs: {
        allowed() {
          return 'ran'
        },
        forbidden() {
          return 'no'
        },
      },
    })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: [], actions: ['agentActs.allowed'] },
    }))
    expect(agent.call('agentActs.allowed')).toBe('ran')
    expect(() => agent.call('agentActs.forbidden')).toThrow('not exposed')
  })

  test('the ledger only records in-scope paths', async () => {
    tosi({ agentLedgerPub: { a: 0 }, agentLedgerPriv: { b: 0 } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['agentLedgerPub'] },
    }))
    ;(xin as any).agentLedgerPub.a = 1
    ;(xin as any).agentLedgerPriv.b = 1 // outside scope — direct app write
    await updates()
    const paths = agent.log().map((e) => e.path)
    expect(paths.some((p) => p.startsWith('agentLedgerPub'))).toBe(true)
    expect(paths.some((p) => p.startsWith('agentLedgerPriv'))).toBe(false)
  })
})

describe('agent interface — describe()', () => {
  test('wiring reports the affordance join: label × path × writability × handlers', async () => {
    tosi({
      agentDesc: {
        filter: '',
        total: 42,
        submit() {},
      },
    })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    // an input: two-way bound (writable), semantically labeled, event-wired by path
    const input = elements.input({
      id: 'agent-desc-input',
      placeholder: 'search…',
    })
    document.body.append(input)
    bind(input, 'agentDesc.filter', bindings.value)
    on(input, 'keydown', 'agentDesc.submit' as any)
    // a display: one-way bound (read-only)
    const span = elements.span({ id: 'agent-desc-span' })
    document.body.append(span)
    bind(span, 'agentDesc.total', bindings.text)
    await updates()

    const description = agent.describe()
    expect(description.exposure).toBe('all')
    expect(description.roots.agentDesc).toBe('object')
    expect(description.actions).toContain('agentDesc.submit')

    // flat records: semantically visible facts at the top level
    const inputRecord = description.wiring.find(
      (w) => w.id === 'agent-desc-input'
    )!
    expect(inputRecord).toBeDefined()
    // a placeholder is a HINT, not a name — its own field, never `label`
    expect(inputRecord.placeholder).toBe('search…')
    expect(inputRecord.label).toBeUndefined()
    // two-way arrow = user-writable affordance, provenance inline
    expect(inputRecord.value).toBe('⟷ agentDesc.filter') // '' value elided
    expect(inputRecord.on!.keydown).toBe('agentDesc.submit') // by-path handler is nameable

    const spanRecord = description.wiring.find(
      (w) => w.id === 'agent-desc-span'
    )!
    // one-way arrow = display-only, current value on the left
    expect(spanRecord.text).toBe('42 ⟵ agentDesc.total')

    // geometry rides in the map (happy-dom reports zeros; the shape is there)
    expect(inputRecord.bounds).toBeDefined()
    expect(typeof inputRecord.bounds!.width).toBe('number')

    input.remove()
    span.remove()
  })

  test('manifest mode limits described roots and actions to the declaration', () => {
    tosi({ agentDescPub: { x: 1 }, agentDescPriv: { y: 2 } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['agentDescPub'], actions: [] },
    }))
    const description = agent.describe()
    expect(description.exposure).toBe('manifest')
    expect(Object.keys(description.roots)).toEqual(['agentDescPub'])
  })
})

describe('agent interface — lifecycle', () => {
  test('global installs and disable removes it', () => {
    tosi({ agentGlobal: { ok: true } })
    const agent = (current = enableAgentInterface())
    expect((globalThis as any).tosiAgent).toBe(agent)
    agent.disable()
    current = undefined
    expect((globalThis as any).tosiAgent).toBeUndefined()
  })
})

describe('post-hoc component contracts — lofting classes you do not control', () => {
  test('components option fills the gap; an own static contract always wins', async () => {
    const { elements } = await import('./elements')
    const { bind } = await import('./bind')
    const { bindings } = await import('./bindings')
    // a "legacy" custom element with no static contract at all
    class LegacyThing extends HTMLElement {}
    if (customElements.get('legacy-thing') == null) {
      customElements.define('legacy-thing', LegacyThing)
    }
    tosi({ loftApp: { x: 1 } })
    const el = document.createElement('legacy-thing') as HTMLElement
    document.body.append(el)
    bind(el as any, 'loftApp.x', bindings.value)
    const span = elements.span()
    document.body.append(span)
    bind(span, 'loftApp.x', bindings.text)
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      quiet: true,
      // posture is not what this test is about, and the closed default (1.9.0)
      // maps nothing at all
      expose: 'all',
      components: {
        'legacy-thing': {
          description: 'lofted from outside — the class never knew',
          value: { type: 'number' },
        },
      },
    }))
    const record = agent
      .describe()
      .wiring.find((w) => w.tag === 'legacy-thing')!
    expect(record.component).toBeDefined()
    expect(record.component!.description).toContain('lofted from outside')
    el.remove()
    span.remove()
  })
})

describe('describe({ scope }) — hierarchy scoping', () => {
  test('scope confines the wiring walk to one subtree, size be damned', async () => {
    const { elements } = await import('./elements')
    const { bind } = await import('./bind')
    const { bindings } = await import('./bindings')
    tosi({ scopeApp: { a: 1, b: 2 } })
    const hereBox = elements.div()
    const thereBox = elements.div()
    document.body.append(hereBox, thereBox)
    const here = elements.input()
    hereBox.append(here)
    bind(here, 'scopeApp.a', bindings.value)
    const there = elements.input()
    thereBox.append(there)
    bind(there, 'scopeApp.b', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    const scoped = agent.describe({ scope: hereBox })
    const paths = scoped.wiring.flatMap((w) =>
      Object.values(w).filter(
        (v) => typeof v === 'string' && v.includes('scopeApp')
      )
    )
    expect(paths.some((p) => (p as string).includes('scopeApp.a'))).toBe(true)
    expect(paths.some((p) => (p as string).includes('scopeApp.b'))).toBe(false)
    // unscoped sees both
    const full = agent.describe()
    const fullPaths = JSON.stringify(full.wiring)
    expect(fullPaths).toContain('scopeApp.a')
    expect(fullPaths).toContain('scopeApp.b')
    hereBox.remove()
    thereBox.remove()
  })
})

describe('the structural tier', () => {
  test('headings and containers of wired elements appear, flagged structural', async () => {
    const { elements } = await import('./elements')
    const { bind } = await import('./bind')
    const { bindings } = await import('./bindings')
    tosi({ structApp: { q: '' } })
    const section = elements.section()
    const heading = elements.h2('Search Settings')
    const box = document.createElement('demo-box') // custom container
    const field = elements.input()
    box.append(field)
    section.append(heading, box)
    document.body.append(section)
    bind(field, 'structApp.q', bindings.value)
    // happy-dom reports zero-size for everything; structural records
    // correctly skip sizeless elements, so give these real geometry
    ;(heading as any).getBoundingClientRect = () =>
      ({ x: 10, y: 10, width: 300, height: 24 } as DOMRect)
    ;(box as any).getBoundingClientRect = () =>
      ({ x: 10, y: 40, width: 300, height: 60 } as DOMRect)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    const d = agent.describe({ scope: section })
    const h = d.wiring.find((w) => w.tag === 'h2')
    expect(h?.structural).toBe(true)
    expect(h?.text).toBe('Search Settings')
    const container = d.wiring.find((w) => w.tag === 'demo-box')
    expect(container?.structural).toBe(true)
    // and structure: false yields affordances only
    const bare = agent.describe({ scope: section, structure: false })
    expect(bare.wiring.some((w) => w.structural)).toBe(false)
    section.remove()
  })
})

describe("describe({ view: 'viewport' }) — the camera", () => {
  test('only on-screen records, in screen coordinates', async () => {
    const { elements } = await import('./elements')
    const { bind } = await import('./bind')
    const { bindings } = await import('./bindings')
    tosi({ camApp: { a: 1, b: 2 } })
    const onScreen = elements.input()
    const offScreen = elements.input()
    document.body.append(onScreen, offScreen)
    bind(onScreen, 'camApp.a', bindings.value)
    bind(offScreen, 'camApp.b', bindings.value)
    ;(onScreen as any).getBoundingClientRect = () =>
      ({ x: 50, y: 100, width: 200, height: 30 } as DOMRect)
    ;(offScreen as any).getBoundingClientRect = () =>
      ({ x: 50, y: 5000, width: 200, height: 30 } as DOMRect)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    const cam = agent.describe({ view: 'viewport' })
    const paths = JSON.stringify(cam.wiring)
    expect(paths).toContain('camApp.a')
    expect(paths).not.toContain('camApp.b') // the camera can't see it
    const rec = cam.wiring.find((w) => JSON.stringify(w).includes('camApp.a'))!
    expect(rec.bounds!.y).toBe(100) // screen coordinates, no scroll math

    // the atlas still sees both
    const atlas = agent.describe()
    expect(JSON.stringify(atlas.wiring)).toContain('camApp.b')
    onScreen.remove()
    offScreen.remove()
  })
})

describe('ARIA is a two-way street', () => {
  test('the harvest speaks screen reader: labelledby/describedby resolve, states surface, aria-hidden is hidden', async () => {
    const { elements } = await import('./elements')
    const { bind } = await import('./bind')
    const { bindings } = await import('./bindings')
    tosi({ ariaApp: { qty: 1, ghost: 0 } })
    const caption = elements.span({ id: 'qty-caption' }, 'Quantity')
    const hint = elements.span({ id: 'qty-hint' }, 'between 1 and 99')
    const field = elements.input({
      ariaLabelledby: 'qty-caption',
      ariaDescribedby: 'qty-hint',
      ariaRequired: 'true',
      ariaDisabled: 'true',
    })
    const invisible = elements.input({ ariaHidden: 'true' })
    document.body.append(caption, hint, field, invisible)
    bind(field, 'ariaApp.qty', bindings.value)
    bind(invisible, 'ariaApp.ghost', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    const d = agent.describe()
    const rec = d.wiring.find((w) => JSON.stringify(w).includes('ariaApp.qty'))!
    expect(rec.label).toBe('Quantity') // resolved, not the raw id list
    expect(rec.description).toBe('between 1 and 99')
    expect(rec.required).toBe(true)
    expect(rec.disabled).toBe(true)
    // aria-hidden = hidden from assistive tech = hidden from the agent
    expect(JSON.stringify(d.wiring)).not.toContain('ariaApp.ghost')
    for (const el of [caption, hint, field, invisible]) el.remove()
  })

  test('curation materializes into the MATCHING slot: description, role — never the name', async () => {
    const { Component } = await import('./component')
    const described = {
      description: 'counts things, between 1 and 99',
      role: 'spinbutton',
    } as const
    class DescribedThing extends (Component as any) {
      static preferredTagName = 'described-thing'
      static contract = described
      content = ({ span }: any) => span('42')
    }
    const el = DescribedThing.elementCreator()() as any
    document.body.append(el)
    await updates()

    // a description projects to the DESCRIPTION slot…
    expect(el.getAttribute('aria-description')).toBe(
      'counts things, between 1 and 99'
    )
    // …never to the name slot: the visible content still names it, and our
    // own audit's anonymous-affordance rule stays honest
    expect(el.hasAttribute('aria-label')).toBe(false)
    // a declared role materializes — the audit's missing-role fix, declared
    expect(el.getAttribute('role')).toBe('spinbutton')

    // and the harvest reads it back
    // expose: 'all' — this test is about CONTRACT harvesting, not posture;
    // the closed default maps nothing (1.9.0)
    const agent = enableAgentInterface({
      global: false,
      quiet: true,
      expose: 'all',
    })
    try {
      const record = agent
        .describe()
        .wiring.find((w) => w.tag === 'described-thing')
      expect(record?.description).toBe('counts things, between 1 and 99')
      expect(record?.role).toBe('spinbutton')
    } finally {
      agent.disable()
    }
    el.remove()
  })

  test('an author-set description or role always wins', async () => {
    const { Component } = await import('./component')
    const declared = {
      description: 'the library says this',
      role: 'button',
    } as const
    class AuthorWins extends (Component as any) {
      static preferredTagName = 'author-wins'
      static contract = declared
      content = null
    }
    const creator = AuthorWins.elementCreator()
    const el = creator() as any
    el.setAttribute('aria-description', 'the author says this')
    el.setAttribute('role', 'link')
    document.body.append(el)
    await updates()
    expect(el.getAttribute('aria-description')).toBe('the author says this')
    expect(el.getAttribute('role')).toBe('link')
    el.remove()
  })
})

describe('describe() — form-control state harvest', () => {
  test('type, live checked state, and live unbound values are map facts', async () => {
    tosi({ sinkApp: { on: true } })
    const { elements } = await import('./elements')
    const check = elements.input({ type: 'checkbox', bindValue: 'sinkApp.on' })
    const radio = elements.input({ type: 'radio', checked: true })
    on(radio, 'click', 'sinkApp.noop' as any) // wire it so it maps
    const loose = elements.input({ value: 'typed by hand' })
    on(loose, 'change', 'sinkApp.noop' as any)
    document.body.append(check, radio, loose)
    await updates()

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      const checkRec = d.wiring.find((w) => w.type === 'checkbox')!
      expect(checkRec.checked).toBe(true) // live DOM truth
      const radioRec = d.wiring.find((w) => w.type === 'radio')
      expect(radioRec?.checked).toBe(true)
      const looseRec = d.wiring.find((w) => w.value === 'typed by hand')!
      // no arrow: current-but-unbound — honest provenance
      expect(looseRec).toBeDefined()
    } finally {
      agent.disable()
      check.remove()
      radio.remove()
      loose.remove()
    }
  })
})

describe('describe() — focus harvest', () => {
  test('the focused element is marked: where the user is, in the map', async () => {
    tosi({ focusApp: { q: '' } })
    const focused = elements.input({ id: 'focus-me' })
    const other = elements.input({ id: 'not-me' })
    document.body.append(focused, other)
    bind(focused, 'focusApp.q', bindings.value)
    bind(other, 'focusApp.q', bindings.value)
    focused.focus()
    await updates()

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      expect(d.wiring.find((w) => w.id === 'focus-me')?.focused).toBe(true)
      expect(d.wiring.find((w) => w.id === 'not-me')?.focused).toBeUndefined()
    } finally {
      agent.disable()
      focused.remove()
      other.remove()
    }
  })
})

describe('describe() — label association (the kitchen-sink lesson)', () => {
  test('a wrapping <label> or label[for] names the control, like a screen reader', async () => {
    tosi({ labelApp: { qty: 3 } })
    const { label } = elements
    const wrapped = elements.input({ type: 'number' })
    const wrapper = label(wrapped, ' qty')
    const pointed = elements.input({ id: 'label-target' })
    const pointer = label({ htmlFor: 'label-target' }, 'volume')
    document.body.append(wrapper, pointed, pointer)
    bind(wrapped, 'labelApp.qty', bindings.value)
    bind(pointed, 'labelApp.qty', bindings.value)
    await updates()

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      expect(d.wiring.find((w) => w.label === 'qty')).toBeDefined()
      expect(d.wiring.find((w) => w.label === 'volume')).toBeDefined()
    } finally {
      agent.disable()
      wrapper.remove()
      pointed.remove()
      pointer.remove()
    }
  })
})

describe('describe() — proxy handlers are nameable', () => {
  test('onEvent: proxy names by its path, exactly like the string form', async () => {
    const { proxyHandler } = tosi({
      proxyHandler: {
        n: 0,
        bump() {
          ;(proxyHandler as any).n = (proxyHandler as any).n.value + 1
        },
      },
    })
    await updates()
    const viaString = elements.button('s', { id: 'via-string' })
    const viaProxy = elements.button('p', { id: 'via-proxy' })
    on(viaString, 'click', 'proxyHandler.bump' as any)
    on(viaProxy, 'click', (proxyHandler as any).bump)
    document.body.append(viaString, viaProxy)

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      const s = d.wiring.find((w) => w.id === 'via-string')!
      const p = d.wiring.find((w) => w.id === 'via-proxy')!
      expect(s.on!.click).toBe('proxyHandler.bump')
      expect(p.on!.click).toBe('proxyHandler.bump') // not 'ƒ'
      // …because on() NORMALIZED the proxy to its path at registration —
      // the stored metadata is identical for both forms
      const { getElementBindings } = await import('./metadata')
      const stored = [
        ...(getElementBindings(viaProxy).eventBindings!.click as Set<any>),
      ]
      expect(stored).toEqual(['proxyHandler.bump'])
      // and the proxy handler DISPATCHES live, like the string
      viaProxy.click()
      await updates()
      expect(agent.read('proxyHandler.n')).toBe(1)
    } finally {
      agent.disable()
      viaString.remove()
      viaProxy.remove()
    }
  })

  test('a NAMED raw function leaves a breadcrumb; prop-key artifacts stay ƒ', async () => {
    const named = elements.button('n', { id: 'raw-named' })
    const artifact = elements.button('a', { id: 'raw-artifact' })
    function retallyEverything() {}
    on(named, 'click', retallyEverything as any)
    // method-shorthand names (onClick, handleClick) are prop-key noise
    on(artifact, 'click', { handleClick() {} }.handleClick as any)
    document.body.append(named, artifact)
    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      expect(d.wiring.find((w) => w.id === 'raw-named')!.on!.click).toBe(
        'ƒ retallyEverything'
      )
      expect(d.wiring.find((w) => w.id === 'raw-artifact')!.on!.click).toBe('ƒ')
    } finally {
      agent.disable()
      named.remove()
      artifact.remove()
    }
  })
})

describe('describe() — validity harvest (the haltija exchange)', () => {
  test('live ValidityState and aria-invalid become map facts', async () => {
    tosi({ validApp: { email: '', other: 'ok' } })
    const missing = elements.input({ id: 'v-missing', required: true })
    const mismatch = elements.input({
      id: 'v-mismatch',
      type: 'email',
      value: 'not-an-email',
    })
    const fine = elements.input({ id: 'v-fine', value: 'ok' })
    const ariaBad = elements.input({ id: 'v-aria' })
    ariaBad.setAttribute('aria-invalid', 'true')
    document.body.append(missing, mismatch, fine, ariaBad)
    // NB: value-binding the mismatch input would OVERWRITE its bad value
    // with state — wire it (and aria) via handlers, bind the other two
    bind(missing, 'validApp.email', bindings.value)
    bind(fine, 'validApp.other', bindings.value)
    on(mismatch, 'change', 'validApp.noop' as any)
    on(ariaBad, 'change', 'validApp.noop' as any)
    await updates()
    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      const rec = (id: string) => d.wiring.find((w) => w.id === id)!
      expect(rec('v-missing').invalid).toBe(true) // required + empty
      expect(rec('v-missing').required).toBe(true)
      expect(rec('v-mismatch').invalid).toBe(true) // typeMismatch
      expect(rec('v-fine').invalid).toBeUndefined()
      expect(rec('v-aria').invalid).toBe(true) // author's own claim
    } finally {
      agent.disable()
      for (const el of [missing, mismatch, fine, ariaBad]) el.remove()
    }
  })
})

describe('describe() — contenteditable surfaces as an input field', () => {
  test('existence leads: mapped even unbound, live text as value, aria-placeholder as hint', async () => {
    const region = elements.div({ id: 'ce-region' })
    region.setAttribute('contenteditable', '')
    region.setAttribute('aria-placeholder', 'jot something…')
    region.textContent = 'draft text'
    const empty = elements.div({ id: 'ce-empty' })
    empty.setAttribute('contenteditable', 'true')
    empty.setAttribute('aria-placeholder', 'jot something…')
    document.body.append(region, empty)
    await updates()
    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      const rec = d.wiring.find((w) => w.id === 'ce-region')!
      // no bindings, no handlers — surfaced anyway: the region EXISTS
      expect(rec).toBeDefined()
      expect(rec.contentEditable).toBe(true)
      expect(rec.value).toBe('draft text') // live text, no provenance arrow
      const hint = d.wiring.find((w) => w.id === 'ce-empty')!
      expect(hint.placeholder).toBe('jot something…')
      expect(hint.value).toBeUndefined()
    } finally {
      agent.disable()
      region.remove()
      empty.remove()
    }
  })

  test('a withheld editable value says so, as a form control does (#5447)', async () => {
    // a component drawing a password field withholds its value without being
    // secret itself; the form-control branch said valueWithheld, this one
    // just left value out, which reads as empty
    const ed = document.createElement('x-ce-editor')
    ed.id = 'ce-withheld'
    ed.setAttribute('contenteditable', 'true')
    ed.append('notes ', elements.input({ type: 'password' }))
    document.body.append(ed)
    await updates()
    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const rec = agent.describe().wiring.find((w) => w.id === 'ce-withheld')!
      expect(rec.secret).toBeUndefined()
      expect(rec.value).toBeUndefined()
      expect(rec.valueWithheld).toBe(true)
    } finally {
      agent.disable()
      ed.remove()
    }
  })
})

describe('describe() — links are affordances (the href field)', () => {
  test('a bare <a href> is on the map; destination is distinct from text', async () => {
    const named = elements.a({ href: '/pricing' }, 'Pricing')
    const nameless = elements.a({ href: 'https://example.com/deep/path' })
    document.body.append(named, nameless)
    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const d = agent.describe()
      const link = d.wiring.find((w) => w.href === '/pricing')!
      expect(link).toBeDefined() // no bindings, no handlers — mapped anyway
      expect(link.tag).toBe('a')
      expect(link.text).toBe('Pricing') // "says X" …
      expect(link.href).toBe('/pricing') // … "goes to Y" — both facts
      expect(
        d.wiring.some((w) => w.href === 'https://example.com/deep/path')
      ).toBe(true)
    } finally {
      agent.disable()
      named.remove()
      nameless.remove()
    }
  })
})

describe('surface identity — ask, do not assume (tosijs#23)', () => {
  test('agent.version and describe().version carry shape, library, capabilities', async () => {
    const { AGENT_SURFACE_VERSION, AGENT_CAPABILITIES } = await import(
      './agent'
    )
    const { version: libVersion } = await import('./version')
    tosi({ verApp: { x: 1 } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))

    expect(agent.version.surface).toBe(AGENT_SURFACE_VERSION)
    expect(agent.version.tosijs).toBe(libVersion)
    expect(agent.version.capabilities).toEqual([...AGENT_CAPABILITIES])
    // the identity travels WITH the map — a serialized description is
    // self-describing wherever it lands
    const d = agent.describe()
    expect(d.version).toEqual(agent.version)
    expect(JSON.parse(JSON.stringify(d)).version.surface).toBe(
      AGENT_SURFACE_VERSION
    )
    // capabilities are membership-tested, not semver-inferred
    for (const capability of ['describe', 'bounds', 'aria', 'validity']) {
      expect(agent.version.capabilities.includes(capability)).toBe(true)
    }
  })

  test('the shape contract and the capability list are honest about THIS build', async () => {
    tosi({ verHonest: { x: 1 } })
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const d = agent.describe({ styles: true, view: 'viewport' })
    // every claimed describe-shaping capability is one this build supports
    expect(agent.version.capabilities.includes('viewport')).toBe(true)
    expect(agent.version.capabilities.includes('styles')).toBe(true)
    expect(Array.isArray(d.wiring)).toBe(true) // the shape haltija reads
    expect(typeof d.exposure).toBe('string')
  })
})

describe('the posture: safe by default, full access behind one line', () => {
  test('default = CLOSED: nothing is exposed until you say so', async () => {
    /*
     * 1.9.0 replaced the read-only-over-everything default.
     *
     * The old default was the root cause of four separate secret leaks found
     * across four review rounds: each was reachable ONLY because a caller who
     * passed no arguments got the whole registry plus every bound element on
     * the page. Redaction was patched four times; the default was the defect.
     */
    tosi({ postureApp: { n: 1, pin: 'PIN-9999', go() {} } })
    await updates()
    const el = elements.input({ id: 'posture-el' })
    document.body.append(el)
    bind(el, 'postureApp.n', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      quiet: true,
    }))

    /*
     * THE FIXTURE IS THE TEST. (1.9.0 pre-minor review, B-1.)
     *
     * This assertion existed and passed while `describe()` published four
     * records in the closed posture, because the fixture held only a bound
     * input — one of the two shapes that WERE gated. Every leak lived in a
     * shape it did not contain. So the shapes are the point: a bare `<a href>`
     * (token in a query string), a contenteditable (a user's live draft), a
     * heading bound to an undeclared secret, and a self-declaring custom
     * element (its private action namespace and attribute defaults).
     *
     * Bounds are mocked because happy-dom reports zero-size rects, which
     * suppressed the structural tier here and in NO real browser.
     */
    const link = elements.a({ href: '/admin/reset?token=SEKRIT' }, 'admin')
    const draft = elements.div({ contentEditable: 'true' }, 'SSN 123-45-6789')
    const head = elements.h2({ id: 'closed-h' })
    document.body.append(link, draft, head)
    bind(head, 'postureApp.pin', bindings.text)
    await updates()
    for (const el of [link, draft, head]) {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
        configurable: true,
      })
    }

    expect(agent.describe().exposure).toBe('closed')
    // the map describes an EMPTY app: no roots, and no wiring — the DOM walk
    // must be scoped too, or these elements carry the values out anyway
    expect(Object.keys(agent.describe().roots)).toEqual([])
    expect(agent.describe().wiring).toEqual([])
    expect(agent.describe().actions).toEqual([])
    const closedJson = JSON.stringify(agent.describe())
    for (const leak of ['SEKRIT', '123-45-6789', 'PIN-9999', 'admin'])
      expect(closedJson).not.toContain(leak)

    // and every verb refuses, saying how to open it
    expect(() => agent.read('postureApp.n')).toThrow(/not exposed/)
    expect(() => agent.read('postureApp.n')).toThrow(/expose/)
    expect(() => agent.write('postureApp.n', 2)).toThrow(/exposes nothing/)
    expect(() => agent.call('postureApp.go')).toThrow(/exposes nothing/)

    // POSITIVE CONTROL: the same app is fully visible once declared, so the
    // assertions above are about the posture and not about a broken fixture
    current.disable()
    const open = (current = enableAgentInterface({
      global: false,
      quiet: true,
      expose: { roots: ['postureApp'] },
    }))
    expect(open.read('postureApp.n')).toBe(1)
    expect(open.describe().wiring.length).toBeGreaterThan(0)
  })

  test('a password field withholds its value; a mirror shows what it renders', async () => {
    /*
     * describe() shows what the screen shows (1.11.0). The password field
     * shows dots, so its record carries the path and no value. A div that
     * renders the same state as text shows that text on screen, so its record
     * shows it too: secrecy is decided by the element, never learned from a
     * path (DECISIONS.md, "The agent surface is a user interface").
     */
    tosi({ mark: { token: 'eyJ-MARK-VISIBLE' } })
    await updates()
    const pw = elements.input({ type: 'password', id: 'mark-pw' })
    document.body.append(pw)
    bind(pw, 'mark.token', bindings.value)
    const mirror = elements.div({ id: 'mark-mirror' })
    document.body.append(mirror)
    bind(mirror, 'mark.token', {
      toDOM(el: any, v: any) {
        el.textContent = v
      },
    })
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring as any[]
    const pwRec = wiring.find((w) => w.id === 'mark-pw')
    expect(pwRec.secret).toBe(true)
    expect(pwRec.value).toBe(`${BOUND_TWO_WAY} mark.token`)
    const mirrorRec = wiring.find((w) => w.id === 'mark-mirror')
    expect(mirrorRec.secret).toBeUndefined()
    expect(mirrorRec.text).toBe('eyJ-MARK-VISIBLE')
  })

  test('a manifest lists state and actions; the map shows the screen', async () => {
    /*
     * Owner, 2026-12-05. Under a manifest, a binding to an undeclared path
     * never appears in the map and every verb refuses the path. What an
     * element RENDERS is on the screen, so it is on the map: a link's
     * destination, a contenteditable region's text, a component that declares
     * a contract, and text that renders undeclared state. 1.9.0 to 1.10.15
     * withheld all four under a manifest (re-review B-1), treating the map as
     * a disclosure channel; the surface is a user interface, not a security
     * layer.
     */
    tosi({ mApp: { cart: 2 }, mPriv: { csrf: 'CSRF-RENDERED-8f31' } })
    await updates()
    const declared = elements.input({ id: 'm-declared' })
    const link = elements.a(
      { id: 'm-link', href: '/reset?t=RESET-TOKEN' },
      'go'
    )
    const draft = elements.div(
      { id: 'm-draft', contentEditable: 'true' },
      'patient SSN 123-45-6789'
    )
    // bound to an UNDECLARED path alone: not part of the interface
    const mirror = elements.div({ id: 'm-mirror' })
    // bound to a DECLARED path, and rendering an undeclared one as text
    const both = elements.div({ id: 'm-both' })
    document.body.append(declared, link, draft, mirror, both)
    bind(declared, 'mApp.cart', bindings.value)
    bind(mirror, 'mPriv.csrf', {
      toDOM(el: any, v: any) {
        el.textContent = v
      },
    })
    bind(both, 'mApp.cart', { toDOM() {} })
    bind(both, 'mPriv.csrf', {
      toDOM(el: any, v: any) {
        el.textContent = v
      },
    })
    // a component that declares a contract announces itself to the surface
    const { Component } = await import('./component')
    class MPriv extends (Component as any) {
      static preferredTagName = 'm-priv-widget'
      static contract = {
        description: 'admin panel — MANIFEST-WIDGET',
        actions: { wipe: {} },
      }
      content = null
    }
    const widget = MPriv.elementCreator()() as any
    document.body.append(widget)
    await updates()
    for (const el of [declared, link, draft, mirror, both, widget]) {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
        configurable: true,
      })
    }

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['mApp'] },
    }))
    expect(agent.describe().exposure).toBe('manifest')
    expect(() => agent.read('mPriv.csrf')).toThrow(/not exposed/)
    const description = agent.describe()
    const json = JSON.stringify(description)
    // an undeclared PATH never appears
    expect(json).not.toContain('mPriv.csrf')
    // what the screen shows does
    for (const shown of ['RESET-TOKEN', '123-45-6789', 'MANIFEST-WIDGET']) {
      expect(json).toContain(shown)
    }
    const byId = (id: string) =>
      (description.wiring as any[]).find((w) => w.id === id)
    expect(byId('m-both')?.text).toBe('CSRF-RENDERED-8f31')
    expect(byId('m-mirror')).toBeUndefined()
    expect(json).toContain('mApp.cart')
  })

  test('aria-labelledby/describedby cannot launder a secret', async () => {
    /*
     * Re-review M-2. `record.label` and `record.description` are built by
     * following an id reference to ANY node in the document — while every
     * other secrecy guard is a SUBTREE query, so a referenced node outside the
     * element's own subtree was invisible to all of them. A heading labelled
     * from a `data-tosi-secret` span published the secret as its label, and an
     * element whose own record was correctly suppressed had its content
     * republished as a neighbour's label.
     */
    tosi({ ariaApp: { n: 1 } })
    await updates()
    const secret = elements.span({ id: 'aria-secret' }, 'ARIA-LAUNDERED')
    secret.setAttribute('data-tosi-secret', '')
    const plain = elements.span({ id: 'aria-plain' }, 'ARIA-ORDINARY')
    const viaLabel = elements.input({
      id: 'aria-l',
      'aria-labelledby': 'aria-secret',
    })
    const viaDesc = elements.input({
      id: 'aria-d',
      'aria-describedby': 'aria-secret',
    })
    const control = elements.input({
      id: 'aria-ok',
      'aria-labelledby': 'aria-plain',
    })
    document.body.append(secret, plain, viaLabel, viaDesc, control)
    for (const el of [viaLabel, viaDesc, control]) {
      bind(el, 'ariaApp.n', bindings.value)
    }
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all', // the WIDEST posture: secrecy is the only guard left
    }))
    const json = JSON.stringify(agent.describe())
    expect(json).not.toContain('ARIA-LAUNDERED')
    // POSITIVE CONTROL — ordinary references still resolve, or this test
    // would pass by breaking the accessible-name harvest entirely
    expect(json).toContain('ARIA-ORDINARY')
  })

  test('every accessible-name source skips a marked region; scope does not hide a label', async () => {
    /*
     * Round 3, B-1 made all four name sources ({label[for], wrapping label,
     * aria-labelledby, aria-describedby}) obey secrecy AND scope. Since 1.11.0
     * they obey secrecy only, decided from the element: a label shows what the
     * screen shows, including text that renders undeclared state, and skips a
     * `data-tosi-secret` region inside it.
     */
    tosi({ nApp: { qty: 1 }, nPriv: { tok: 'NAME-RENDERED' } })
    await updates()
    const mk = (id: string, path: string) => {
      const s = elements.span({ id })
      bind(s, path, bindings.text)
      return s
    }
    // (a) label[for] wrapping a span that renders an undeclared path
    const la = elements.label('Qty ', mk('n-a', 'nPriv.tok'))
    la.setAttribute('for', 'n-in-a')
    const ia = elements.input({ id: 'n-in-a' })
    // (b) WRAPPING label containing an author-marked secret
    const sec = elements.span('NAME-SECRET-LEAK')
    sec.setAttribute('data-tosi-secret', '')
    const ib = elements.input({ id: 'n-in-b' })
    const lb = elements.label('Key: ', sec, ib)
    // (c) aria-labelledby, (d) aria-describedby
    const ic = elements.input({ id: 'n-in-c', 'aria-labelledby': 'n-c' })
    const idd = elements.input({ id: 'n-in-d', 'aria-describedby': 'n-d' })
    const lok = elements.label('Ordinary Name ', elements.input({ id: 'n-ok' }))
    document.body.append(
      la,
      ia,
      lb,
      mk('n-c', 'nPriv.tok'),
      ic,
      mk('n-d', 'nPriv.tok'),
      idd,
      lok
    )
    for (const el of [ia, ib, ic, idd, lok.querySelector('input')!]) {
      bind(el as any, 'nApp.qty', bindings.value)
    }
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['nApp'] },
    }))
    const description = agent.describe()
    const json = JSON.stringify(description)
    expect(() => agent.read('nPriv.tok')).toThrow(/not exposed/)
    const byId = (id: string) =>
      (description.wiring as any[]).find((w) => w.id === id)
    // a name is what the screen shows; the undeclared PATH stays out
    expect(byId('n-in-a')?.label).toBe('Qty NAME-RENDERED')
    expect(byId('n-in-c')?.label).toBe('NAME-RENDERED')
    expect(byId('n-in-d')?.description).toBe('NAME-RENDERED')
    expect(json).not.toContain('nPriv.tok')
    // the author's own opt-in holds in every posture
    expect(byId('n-in-b')?.label).toBe('Key:')
    expect(json).not.toContain('NAME-SECRET-LEAK')
    expect(json).toContain('Ordinary Name')
  })

  test('the structural tier obeys secrecy and aria-hidden; a heading shows what it renders', async () => {
    /*
     * Review B-2: `recordFor` RELEASES the elements it rejects, and this tier
     * re-visited them with no guard at all. The secrecy and aria-hidden guards
     * stay. The scope guard went in 1.11.0: a heading bound to an undeclared
     * path shows the text on screen, and the PATH still never appears.
     */
    tosi({ sPub: { title: 'Public Title' }, sPriv: { key: 'sk-STRUCT-SHOWN' } })
    await updates()
    const bad = elements.h2({ id: 's-bad' })
    const good = elements.h2({ id: 's-good' })
    const span = elements.span('ZX9-LAUNDERED')
    span.setAttribute('data-tosi-secret', '')
    const laundered = elements.h2({ id: 's-laundered' }, 'Recovery: ', span)
    const hidden = elements.h2(
      { id: 's-hidden', 'aria-hidden': 'true' },
      'HIDDEN-STRUCT'
    )
    const plain = elements.h2({ id: 's-plain' }, 'Ordinary Section')
    const inner = elements.span()
    const contained = elements.h2({ id: 's-contained' }, 'Key: ', inner)
    document.body.append(bad, good, laundered, hidden, plain, contained)
    bind(bad, 'sPriv.key', bindings.text)
    bind(inner, 'sPriv.key', bindings.text)
    bind(good, 'sPub.title', bindings.text)
    await updates()
    // happy-dom reports zero-size rects, which suppresses this tier here and
    // in no real browser — the leak was invisible locally for that reason
    for (const el of [bad, good, laundered, hidden, plain, contained]) {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
        configurable: true,
      })
    }

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['sPub'] },
    }))
    const json = JSON.stringify(agent.describe())
    expect(() => agent.read('sPriv.key')).toThrow(/not exposed/)
    expect(json).not.toContain('sPriv.key')
    // SECRECY: the author's own opt-in, inside an ancestor heading
    expect(json).not.toContain('ZX9-LAUNDERED')
    // ARIA-HIDDEN: hidden from assistive tech means hidden here
    expect(json).not.toContain('HIDDEN-STRUCT')
    expect(json).toContain('Ordinary Section')
    expect(json).toContain('Public Title')
    const records = agent.describe().wiring
    const byId = (id: string) => records.find((r) => r.id === id)
    // what the screen shows
    expect(byId('s-bad')?.text).toBe('sk-STRUCT-SHOWN')
    expect(byId('s-contained')?.text).toBe('Key: sk-STRUCT-SHOWN')
    // WITHHELD IS NOT ABSENT: text that skipped a marked region says so
    expect(byId('s-laundered')?.text).toBe('Recovery:')
    expect(byId('s-laundered')?.textWithheld).toBe(true)
    expect(byId('s-plain')?.textWithheld).toBeUndefined()
  })

  test('unbound structural text is published, and the author controls work', async () => {
    /*
     * A DECISION, PINNED. A heading shows what the screen shows, bound or not,
     * including text interpolated from an undeclared path at creation time.
     * The author's controls are `data-tosi-secret` and `aria-hidden` on the
     * heading. If this starts failing because the text vanished, the posture
     * changed — update the Secrets docs and the CHANGELOG, don't just flip the
     * assertion.
     */
    const { uPriv } = tosi({ uPub: { n: 1 }, uPriv: { key: 'sk-UNBOUND' } })
    await updates()
    const copied = elements.h2({ id: 'u-copied' }, `Token ${uPriv.key.value}`)
    const marked = elements.h2({ id: 'u-marked' }, 'MARKED-UNBOUND')
    marked.setAttribute('data-tosi-secret', '')
    const hidden = elements.h2(
      { id: 'u-hidden', 'aria-hidden': 'true' },
      'HIDDEN-UNBOUND'
    )
    document.body.append(copied, marked, hidden)
    for (const el of [copied, marked, hidden]) {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
        configurable: true,
      })
    }
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['uPub'] },
    }))
    expect(() => agent.read('uPriv.key')).toThrow(/not exposed/)
    const records = agent.describe().wiring
    // published: a copy of the value, with no path for scope to check
    expect(records.find((r) => r.id === 'u-copied')?.text).toBe(
      'Token sk-UNBOUND'
    )
    // the author's documented controls both hold
    const json = JSON.stringify(records)
    expect(json).not.toContain('MARKED-UNBOUND')
    expect(records.find((r) => r.id === 'u-marked')?.textWithheld).toBe(true)
    expect(json).not.toContain('HIDDEN-UNBOUND')
  })

  test("expose: 'all' is the deliberate override — everything, with a warning", async () => {
    tosi({ postureAll: { n: 1, go() {} } })
    await updates()
    const warnings: string[] = []
    const original = console.warn
    console.warn = (...args: any[]) => warnings.push(args.map(String).join(' '))
    const { _resetPostureNotices } = await import('./agent')
    _resetPostureNotices() // the latch is once-per-process; spend it here
    let agent: ReturnType<typeof enableAgentInterface>
    try {
      agent = current = enableAgentInterface({ global: false, expose: 'all' })
    } finally {
      console.warn = original
    }
    agent!.write('postureAll.n', 7)
    expect(agent!.read('postureAll.n')).toBe(7)
    expect(agent!.describe().exposure).toBe('all')
    // asserted UNCONDITIONALLY — the old form was `… || warnings.length === 0`,
    // which passes even if the warning is deleted outright
    expect(warnings.some((w) => w.includes('WRITABLE'))).toBe(true)
    expect(warnings.some((w) => w.includes('any script on this page'))).toBe(
      true
    )
  })

  test('the closed-posture notice fires, names the escape hatches, and respects quiet', async () => {
    const { _resetPostureNotices } = await import('./agent')
    const { settings } = await import('./settings')
    tosi({ noticeApp: { n: 1 } })
    await updates()

    _resetPostureNotices()
    const infos: string[] = []
    const original = console.info
    console.info = (...args: any[]) => infos.push(args.map(String).join(' '))
    try {
      ;(current = enableAgentInterface({ global: false })).disable()
    } finally {
      console.info = original
    }
    expect(infos.some((i) => i.includes('nothing is exposed'))).toBe(true)
    expect(infos.some((i) => i.includes('expose'))).toBe(true)

    // …and settings.quiet actually silences it
    _resetPostureNotices()
    const quiet: string[] = []
    console.info = (...args: any[]) => quiet.push(args.map(String).join(' '))
    settings.quiet = true
    try {
      ;(current = enableAgentInterface({ global: false })).disable()
    } finally {
      console.info = original
      settings.quiet = false
      current = undefined
    }
    expect(quiet).toEqual([])
  })

  test('a manifest scopes SIGHT: readable and callable, but not writable until it says so', async () => {
    tosi({ postureManifest: { open: 1, secret: 'shh', go: () => 'ran' } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: {
        roots: ['postureManifest.open'],
        actions: ['postureManifest.go'],
      },
    }))
    expect(agent.describe().exposure).toBe('manifest')
    // the posture SEC-7 found missing: scoped reads WITHOUT writes. Narrowing
    // reads used to confer writes as a side effect, so the safest-sounding
    // option granted the most
    expect(agent.describe().writable).toBe(false)
    expect(agent.read('postureManifest.open')).toBe(1)
    expect(agent.call('postureManifest.go')).toBe('ran') // calls are separate
    expect(() => agent.write('postureManifest.open', 2)).toThrow(/reading only/)
    expect(agent.read('postureManifest.open')).toBe(1)
    // out of scope is still out of scope, whatever the write flag says
    expect(() => agent.read('postureManifest.secret')).toThrow(/not exposed/)
  })

  test('write: true is the explicit grant, and it does not widen scope', async () => {
    tosi({ postureWrite: { open: 1, secret: 'shh' } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['postureWrite.open'], write: true },
    }))
    expect(agent.describe().writable).toBe(true)
    agent.write('postureWrite.open', 2)
    expect(agent.read('postureWrite.open')).toBe(2)
    expect(() => agent.write('postureWrite.secret', 'x')).toThrow(/not exposed/)
  })

  test('SEC-9: a write cannot clobber a declared action that lives under a declared root', async () => {
    tosi({
      sec9: {
        data: 1,
        checkout: () => 'ok',
      },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      // the shape the docs recommend: one root, actions inside it
      expose: { roots: ['sec9'], actions: ['sec9.checkout'], write: true },
    }))
    // writable() consulted the roots ONLY, so an action living under a
    // declared root was writable after all: this disabled the action…
    expect(() => agent.write('sec9.checkout', 'not code anymore')).toThrow(
      /callable, not writable/
    )
    // …and this wiped every action in one go
    expect(() => agent.write('sec9', {})).toThrow(/callable, not writable/)
    expect(agent.call('sec9.checkout')).toBe('ok')
    agent.write('sec9.data', 2) // ordinary state under the same root still writes
    expect(agent.read('sec9.data')).toBe(2)
  })
})

describe('the audit ledger is bounded (review M8)', () => {
  test('a long-lived surface does not grow without bound, and says when it dropped', async () => {
    tosi({ ledgerApp: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
      maxLog: 50,
    }))
    const { cursor } = agent.changes()
    for (let i = 1; i <= 200; i++) {
      agent.write('ledgerApp.n', i)
      await updates()
    }
    // bounded…
    expect(agent.log().length).toBeLessThanOrEqual(50)
    // …and honest: a drain from before the trim admits it saw a window
    const drained = agent.changes(cursor)
    expect(drained.truncated).toBe(true)
    // seq stays monotonic, so cursors keep working
    expect(drained.cursor).toBeGreaterThanOrEqual(200)
    // a drain from a live cursor is complete and says nothing
    expect(agent.changes(drained.cursor).truncated).toBeUndefined()
  })
})

describe('list bindings on the agent surface (review M17)', () => {
  test('every rendered row is a record with its OWN resolved paths', async () => {
    const { listRows } = tosi({
      listRows: {
        items: [
          { id: 1, label: 'alpha', done: false },
          { id: 2, label: 'beta', done: true },
        ],
      },
    })
    await updates()
    const { ul } = elements
    const list = ul(
      ...(listRows.items as any).listBinding(
        ({ li, input: check, span }: any, item: any) =>
          li(
            check({ type: 'checkbox', bindValue: item.done }),
            span({ textContent: item.label })
          ),
        { idPath: 'id' }
      )
    )
    document.body.append(list)
    await updates()

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      const wiring = agent.describe().wiring
      // one checkbox record per row, each bound to ITS OWN id-path
      const checks = wiring.filter((w) => w.type === 'checkbox')
      expect(checks.length).toBe(2)
      const paths = checks.map((w) => String(w.value))
      expect(paths.some((p) => p.includes('listRows.items[id=1].done'))).toBe(
        true
      )
      expect(paths.some((p) => p.includes('listRows.items[id=2].done'))).toBe(
        true
      )
      // live state per row, not the template's
      expect(
        checks.find((w) => String(w.value).includes('id=2'))?.checked
      ).toBe(true)
      // and an agent write reaches the right row
      agent.write('listRows.items[id=1].done', true)
      await updates()
      const after = agent
        .describe()
        .wiring.filter((w) => w.type === 'checkbox')
        .find((w) => String(w.value).includes('id=1'))
      expect(after?.checked).toBe(true)
    } finally {
      agent.disable()
      list.remove()
    }
  })

  test('a per-row inline contract survives cloning and is ENFORCED per row', async () => {
    const { rowContracts } = tosi({
      rowContracts: {
        items: [
          { id: 1, qty: 1 },
          { id: 2, qty: 2 },
        ],
      },
    })
    await updates()
    const { ul } = elements
    const list = ul(
      ...(rowContracts.items as any).listBinding(
        ({ li, input }: any, item: any) =>
          li(
            input({
              type: 'number',
              bindValue: item.qty,
              contract: { type: 'integer' },
            })
          ),
        { idPath: 'id' }
      )
    )
    document.body.append(list)
    await updates()

    const agent = enableAgentInterface({ global: false, expose: 'all' })
    try {
      // the template's contract reached EVERY cloned row (cloneWithBindings)
      const contract = agent.describe().contract ?? {}
      const keys = Object.keys(contract).filter((k) =>
        k.includes('rowContracts')
      )
      expect(keys.length).toBe(2)
      // …and it is enforced per row, not just declared
      expect(() =>
        agent.write('rowContracts.items[id=1].qty', 'not a number')
      ).toThrow(/contract/)
      agent.write('rowContracts.items[id=1].qty', 7)
      expect(agent.read('rowContracts.items[id=1].qty')).toBe(7)
    } finally {
      agent.disable()
      list.remove()
    }
  })
})

describe('review round 2: the surface must not leak or lie', () => {
  test('B2: manifest mode scopes HANDLERS, not just data bindings', async () => {
    tosi({
      scopePub: { n: 1 },
      scopePriv: { wipe() {}, token: 'sekrit' },
    })
    await updates()
    const publicBtn = elements.button('ok', { id: 'scope-public' })
    const privateBtn = elements.button('wipe', { id: 'scope-private' })
    on(publicBtn, 'click', 'scopePub.noop' as any)
    on(privateBtn, 'click', 'scopePriv.wipe' as any)
    document.body.append(publicBtn, privateBtn)
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['scopePub'], actions: ['scopePub.noop'] },
    }))
    const wiring = agent.describe().wiring
    const serialized = JSON.stringify(wiring)
    // the private action PATH must not appear anywhere in the map
    expect(serialized.includes('scopePriv.wipe')).toBe(false)
    // and the out-of-scope element contributes no harvested content
    expect(wiring.find((w) => w.id === 'scope-private')).toBeUndefined()
    // the allowlisted one is fully described
    expect(wiring.find((w) => w.id === 'scope-public')?.on?.click).toBe(
      'scopePub.noop'
    )
  })

  test('a handler stored as a proxy meets the same scope rule as a path (#4805)', async () => {
    // on() stores a proxy handler as its path, so only a handler put in the
    // map some other way is still a proxy here; it used to print its path
    // with no scope check, on an element shown for an in-scope handler
    const { proxyScopePub, proxyScopePriv } = tosi({
      proxyScopePub: { go() {} },
      proxyScopePriv: { wipe() {} },
    })
    await updates()
    const btn = elements.button('mixed', { id: 'proxy-scope' })
    elementToHandlers.set(btn, {
      click: new Set([proxyScopePriv.wipe as any]),
      focus: new Set(['proxyScopePub.go' as any]),
    })
    document.body.append(btn)
    try {
      const agent = (current = enableAgentInterface({
        global: false,
        expose: { roots: [proxyScopePub] },
      }))
      const wiring = agent.describe().wiring
      expect(JSON.stringify(wiring)).not.toContain('proxyScopePriv')
      const record = wiring.find((w) => w.id === 'proxy-scope')!
      expect(record.on).toEqual({ click: 'ƒ', focus: 'proxyScopePub.go' })
    } finally {
      btn.remove()
    }
  })

  test('B3: a password value is NEVER emitted — the affordance still is', async () => {
    tosi({ secretApp: { password: 'hunter2', note: 'fine' } })
    await updates()
    const secret = elements.input({ type: 'password', id: 'pw' })
    const plain = elements.input({ id: 'plain' })
    document.body.append(secret, plain)
    bind(secret, 'secretApp.password', bindings.value)
    bind(plain, 'secretApp.note', bindings.value)
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const d = agent.describe()
    expect(JSON.stringify(d).includes('hunter2')).toBe(false)
    const pw = d.wiring.find((w) => w.id === 'pw')!
    expect(pw.secret).toBe(true)
    // the PATH still travels — an agent can see what it's bound to
    expect(String(pw.value)).toContain('secretApp.password')
    // a normal field is unaffected
    expect(String(d.wiring.find((w) => w.id === 'plain')?.value)).toContain(
      'fine'
    )
    for (const el of [secret, plain]) el.remove()
  })

  test('B4: disable() and un-subscribe are idempotent and complete', async () => {
    tosi({ teardownApp: { n: 1 } })
    await updates()
    const agent = enableAgentInterface({ expose: 'all' })
    expect((globalThis as any).tosiAgent).toBe(agent)
    const off = agent.observe('teardownApp.n', () => {})
    off()
    expect(() => off()).not.toThrow() // second unsubscribe is a no-op

    agent.disable()
    expect(() => agent.disable()).not.toThrow() // second disable is a no-op
    expect((globalThis as any).tosiAgent).toBeUndefined()

    // a STALE surface must not delete the CURRENT surface's global
    const fresh = (current = enableAgentInterface({ expose: 'all' }))
    agent.disable()
    expect((globalThis as any).tosiAgent).toBe(fresh)
    fresh.disable()
    current = undefined
  })
})

describe('security pass (1.8.0): secrecy, scope, and the path sink', () => {
  test('SEC-8: a value cannot forge a provenance arrow', async () => {
    tosi({ sec8: { status: 'confirmed ⟷ spoof.orderStatus' } })
    await updates()
    // other suites leave elements in document.body, so this test identifies
    // its own by id rather than by tag
    const readout = elements.span({ id: 'sec8-readout' })
    const plain = elements.div(
      { id: 'sec8-plain' },
      'shipped ⟷ spoof.plainText'
    )
    document.body.append(readout, plain)
    bind(readout, 'sec8.status', bindings.text)
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const d = agent.describe()
    const bound = d.wiring.find((w) => w.id === 'sec8-readout')!
    // exactly ONE real arrow, and it is the one the surface put there
    // (text is a one-way binding, so the honest arrow is BOUND_TO_DOM)
    const text = String(bound.text)
    expect(text.split(BOUND_TO_DOM).length - 1).toBe(1)
    expect(text.includes(BOUND_TWO_WAY)).toBe(false) // the forged one is gone
    // and the real one is last, so the path parses correctly either way
    expect(text.endsWith('sec8.status')).toBe(true)
    // static page text is data too — no binding needed to forge one
    const forged = d.wiring.find((w) => w.id === 'sec8-plain')
    if (forged != null) {
      expect(String(forged.text).includes(BOUND_TWO_WAY)).toBe(false)
    }
    readout.remove()
    plain.remove()
  })

  test('SEC-10: one exotic element id does not blind the whole map', async () => {
    tosi({ sec10: { n: 1 } })
    await updates()
    const field = elements.input({ id: 'a"]b' })
    const ok = elements.input({ id: 'sec10-ok' })
    document.body.append(field, ok)
    bind(field, 'sec10.n', bindings.value)
    bind(ok, 'sec10.n', bindings.value)
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    // the id was interpolated raw into `label[for="…"]`, so ONE bad id threw
    // and took describe(), the audit and the schematic down with it
    const d = agent.describe()
    expect(d.wiring.find((w) => w.id === 'sec10-ok')).toBeDefined()
    field.remove()
    ok.remove()
  })

  test('SEC-1: a path segment cannot walk the prototype chain', async () => {
    tosi({ protoApp: { cart: { total: 1 } } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['protoApp.cart'], write: true },
    }))
    expect(() => agent.write('protoApp.cart.__proto__.pwned', 'yes')).toThrow(
      /unsafe path segment/
    )
    expect(({} as any).pwned).toBeUndefined()
    // and the same guard covers the sink share()/sync() write through
    const { setByPath } = await import('./by-path')
    const target: any = {}
    expect(() => setByPath(target, 'constructor.prototype.x', 1)).toThrow(
      /unsafe path segment/
    )
    expect(({} as any).x).toBeUndefined()
  })

  test('SEC-1b: the [=key] spelling is guarded too (1.10.10 review)', async () => {
    // [=key] is a key access spelled as an id-path, and it bypassed the guard
    // from 1.8.0 to 1.10.9: these wrote onto Object and swapped a prototype
    tosi({ protoKey: { cart: { total: 1 } } })
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['protoKey'], write: true },
    }))
    for (const path of [
      'protoKey.cart[=constructor].agentHijack',
      'protoKey.cart[=constructor].assign',
      'protoKey[=__proto__]',
    ]) {
      expect(() => agent.write(path, { isAdmin: true })).toThrow(
        /unsafe path segment/
      )
    }
    expect((Object as any).agentHijack).toBeUndefined()
    expect(typeof Object.assign).toBe('function')
    expect(Object.getPrototypeOf(xin.protoKey)).toBe(Object.prototype)
  })

  test('SEC-2e: a null row in an id-path list does not take the surface down', async () => {
    const { nullRow } = tosi({
      nullRow: {
        rows: [
          { id: 'a', label: 'p1' },
          { id: 'b', label: 'p2' },
        ],
      },
    })
    document.body.append(
      elements.div(
        ...nullRow.rows.tosi.listBinding(
          ({ div, span }: any) => div(span({ bindText: '^.label' })),
          { idPath: 'id' }
        )
      )
    )
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    xin.nullRow.rows = [{ id: 'a', label: 'p1' }, null]
    await updates()
    const read = agent.read('nullRow.rows') as any[]
    expect(read[0].label).toBe('p1')
    expect(read[1]).toBe(null)
    expect(() => agent.describe()).not.toThrow()
    expect(() => agent.changes(0)).not.toThrow()
  })

  test('SEC-2j: a malformed index is not another spelling of a row (#4312)', async () => {
    /*
     * The path engine read a bracket with parseInt, so `rows[ 0]`, `rows[0x0]`
     * and `rows[0abc]` were all row 0. The engine now takes digits only, so
     * these name no row: they read nothing and a write through them throws.
     * Fixed where the segment is resolved, in by-path.ts.
     */
    const { p4h } = tosi({
      p4h: { rows: [{ id: 'r1', label: 'work', pw: 'hunter2' }] },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: ['p4h'], write: true },
    }))
    // CONTROL: the digits-only spelling names the row
    expect(agent.read('p4h.rows[0].pw')).toBe('hunter2')
    for (const spelling of [
      ' 0',
      '0 ',
      '00',
      '+0',
      '0x0',
      '0b0',
      '0.0',
      '0e0',
      '0abc',
    ]) {
      const path = `p4h.rows[${spelling}]`
      expect(JSON.stringify(agent.read(`${path}.pw`) ?? null)).not.toContain(
        'hunter2'
      )
      expect(JSON.stringify(agent.read(path) ?? null)).not.toContain('hunter2')
      expect(() => agent.write(`${path}.label`, 'changed')).toThrow()
    }
    expect(p4h.rows.value[0].label).toBe('work')
  })

  test('SEC-2h: a marked contenteditable publishes no content', async () => {
    /*
     * Round 4, B-1: the live-DOM harvests ignored the author's own
     * `data-tosi-secret`. Of its three shapes, two were path-learned secrecy
     * (a mirror of a password path, a cc-number <select>) and went in 1.11.0:
     * a mirror shows what it renders, and an autocomplete hint is not a
     * marking. The author's marking stays.
     */
    const ed = elements.div(
      { id: 'h-ed', contentEditable: 'true' },
      'sk-live-DEADBEEF'
    )
    ed.setAttribute('data-tosi-secret', '')
    document.body.append(ed)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const description = agent.describe()
    expect(JSON.stringify(description)).not.toContain('sk-live-DEADBEEF')
    // suppression must not read as absence — the record is there, flagged
    const rec = (description.wiring as any[]).find((w) => w.id === 'h-ed')
    expect(rec?.secret).toBe(true)
  })

  test('SEC-3: a hidden input and a marked textarea are secret; an autocomplete hint is not', async () => {
    const hidden = elements.input({ type: 'hidden', id: 'csrf' })
    ;(hidden as any).value = 'CSRF-TOKEN-123'
    const card = elements.input({ id: 'card', autocomplete: 'cc-number' })
    ;(card as any).value = '4111111111111111'
    const marked = elements.textarea({ id: 'notes' })
    marked.setAttribute('data-tosi-secret', '')
    ;(marked as any).value = 'private notes'
    for (const el of [hidden, card, marked]) document.body.append(el)
    tosi({ sec3: { n: 1 } })
    await updates()
    for (const el of [hidden, card, marked]) {
      on(el as HTMLElement, 'change', 'sec3.noop' as any)
    }

    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    const d = agent.describe()
    const serialized = JSON.stringify(d)
    expect(serialized.includes('CSRF-TOKEN-123')).toBe(false)
    expect(serialized.includes('private notes')).toBe(false)
    expect(d.wiring.find((w) => w.id === 'csrf')?.secret).toBe(true)
    expect(d.wiring.find((w) => w.id === 'notes')?.secret).toBe(true)
    // `autocomplete="cc-number"` describes the field to the browser; the
    // screen shows what was typed, so the map does too (1.11.0)
    const cardRec = d.wiring.find((w) => w.id === 'card')
    expect(cardRec?.secret).toBeUndefined()
    expect(cardRec?.value).toBe('4111111111111111')
    for (const el of [hidden, card, marked]) el.remove()
  })

  test('SEC-4: a named plain function does not confer scope', async () => {
    tosi({ pub4: { ok: 1, noop() {} }, priv4: { pin: '4821-9930-1177' } })
    await updates()
    const leaky = elements.input({ id: 'leaky' })
    document.body.append(leaky)
    bind(leaky, 'priv4.pin', bindings.value)
    function addItem(): void {}
    on(leaky, 'input', addItem as any) // a NAMED plain function — our own idiom
    await updates()

    const agent = (current = enableAgentInterface({
      global: false,
      expose: { roots: ['pub4'], actions: ['pub4.noop'] },
    }))
    const d = agent.describe()
    const serialized = JSON.stringify(d)
    // the out-of-scope element must not appear, and its value must not leak
    expect(serialized.includes('4821-9930-1177')).toBe(false)
    expect(d.wiring.find((w) => w.id === 'leaky')).toBeUndefined()
    expect(() => agent.read('priv4.pin')).toThrow(/not exposed/)
    leaky.remove()
  })
})

describe('inline-contract lookup does not scan when nobody declared one', () => {
  test('a page with no inline contracts answers without touching the DOM', async () => {
    const { anyInlineContracts, setElementContract } = await import(
      './metadata'
    )
    // NB this is process-global and monotonic by design (a WeakMap cannot tell
    // us when an element is collected, and an undercount would skip a real
    // check) — so this test asserts the SHAPE, and tolerates other test files
    // having declared contracts before it ran.
    const probe = elements.input({ id: 'inline-probe' })
    const before = anyInlineContracts()
    setElementContract(probe, { type: 'string' })
    expect(anyInlineContracts()).toBe(true)
    // once true it stays true — over-scanning is the safe direction, because
    // under-scanning silently stops enforcing a contract someone declared
    expect(anyInlineContracts()).toBe(true)
    if (!before) {
      // we were the first: the flag genuinely flipped rather than being
      // already-on from another file
      expect(before).toBe(false)
    }
  })

  test('an inline contract still gates a write once one exists', async () => {
    tosi({ inlineGate: { qty: 1 } })
    await updates()
    const field = elements.input({
      id: 'inline-gate',
      contract: { type: 'number' },
    } as any)
    document.body.append(field)
    bind(field, 'inlineGate.qty', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      global: false,
      expose: 'all',
    }))
    // the early return must not skip a contract that IS declared
    expect(() => agent.write('inlineGate.qty', 'not a number')).toThrow(
      /contract/i
    )
    agent.write('inlineGate.qty', 7)
    expect(agent.read('inlineGate.qty')).toBe(7)
    field.remove()
  })
})

describe('attributes are described however they were declared (tosijs#29)', () => {
  /*
   * THE BUG: describe() read a component's attributes off `static contract`
   * alone, so a component using `static initAttributes` — the terse form
   * nearly every component uses, and the only one the component reference
   * documents — appeared in the map with NO attribute description at all.
   * The majority API was invisible to the feature 1.8.0 was named for.
   *
   * This pins the PROPERTY (the two forms describe equivalently), not the
   * implementation, because the property is what shipped broken.
   */
  test('initAttributes and contract.attributes produce equivalent descriptions', async () => {
    const { Component } = await import('./component')

    class EqInit extends (Component as any) {
      static preferredTagName = 'eq-init'
      static initAttributes = { label: '', count: 0, on: false }
      content = null
    }
    class EqContract extends (Component as any) {
      static preferredTagName = 'eq-contract'
      static contract = {
        attributes: {
          label: { type: 'string', default: '' },
          count: { type: 'number', default: 0 },
          on: { type: 'boolean', default: false },
        },
      }
      content = null
    }
    const initEl = EqInit.elementCreator()() as any
    const contractEl = EqContract.elementCreator()() as any
    tosi({ eqApp: { a: 'x', b: 'y' } })
    document.body.append(initEl, contractEl)
    // both must be WIRED — an unbound element is dropped from the map, which
    // is what made two earlier probes of this look like "neither works"
    bind(initEl, 'eqApp.a', bindings.value)
    bind(contractEl, 'eqApp.b', bindings.value)
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring as any[]
    const viaInit = wiring.find((w) => w.tag === 'eq-init')
    const viaContract = wiring.find((w) => w.tag === 'eq-contract')

    expect(viaInit?.component?.attributes).toEqual(
      viaContract?.component?.attributes
    )
    // and it is the real description, not two matching absences
    expect(viaInit?.component?.attributes).toEqual({
      label: { type: 'string', default: '' },
      count: { type: 'number', default: 0 },
      on: { type: 'boolean', default: false },
    })
  })

  test('attributes alone never make an element wired — declaration is still the signal', async () => {
    const { Component } = await import('./component')
    class QuietThing extends (Component as any) {
      static preferredTagName = 'quiet-thing'
      static initAttributes = { label: '' }
      content = null
    }
    const el = QuietThing.elementCreator()() as any
    document.body.append(el)
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const tags = (agent.describe().wiring as any[]).map((w) => w.tag)
    // nothing binds it and it declares no contract, so it stays out of the
    // map. Otherwise every custom element on the page would flood it.
    expect(tags).not.toContain('quiet-thing')
  })
})

describe('paths may be proxies — the proxy already knows its own path', () => {
  /*
   * WHY THIS EXISTS. Every verb took a hand-written string, which duplicates
   * a fact the proxy holds, does not survive a rename, and is checked by
   * nothing. Worse, the OBJECT form silently half-worked: `roots: [app]`
   * reached String(), declared a root literally named "[object Object]",
   * matched no path, and every read then refused as out-of-scope — so the
   * manifest was broken and the error blamed the reader.
   *
   * These tests FAIL on the pre-1.11 code: the proxy forms threw
   * `path.startsWith is not a function`, and the plain-object form passed
   * while producing a surface that refused everything.
   */
  test('a manifest can be written with proxies instead of strings', async () => {
    const { proxied } = tosi({
      proxied: {
        count: 1,
        bump(this: any) {
          xin.proxied.count += 1
        },
      },
    })
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: [proxied], actions: [proxied.bump] },
    }))

    // resolved to real paths, not "[object Object]"
    expect(agent.describe().exposure).toBe('manifest')
    expect(agent.read(proxied.count)).toBe(1)
    agent.call(proxied.bump)
    await updates()
    expect(agent.read('proxied.count')).toBe(2)
  })

  test('proxy and string forms are interchangeable in every verb', async () => {
    const { mixed } = tosi({ mixed: { a: 'x', list: [{ id: 1, t: 'one' }] } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: ['mixed'], write: true },
    }))

    expect(agent.read(mixed.a)).toBe(agent.read('mixed.a'))
    expect(agent.read(mixed.list)).toEqual(agent.read('mixed.list'))

    const seen: string[] = []
    const off = agent.observe(mixed, (path) => seen.push(path))
    agent.write(mixed.a, 'y')
    await updates()
    off()
    expect(agent.read('mixed.a')).toBe('y')
    expect(seen.length).toBeGreaterThan(0)

    const settled = agent.when(mixed.a, (v) => v === 'z')
    agent.write('mixed.a', 'z')
    await updates()
    expect(await settled).toBe('z')
  })

  test('a non-proxy object is REFUSED, not stringified', async () => {
    tosi({ strict: { a: 1 } })
    await updates()

    // the manifest fails where the mistake is — at enable time
    expect(() =>
      enableAgentInterface({ quiet: true, expose: { roots: [{} as any] } })
    ).toThrow(/takes a path string .* or a tosijs proxy/)

    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: ['strict'] },
    }))
    expect(() => agent.read({} as any)).toThrow(/carries none/)
    // a value read OUT of the tree is not a proxy — the classic near-miss
    expect(() => agent.read(1 as any)).toThrow(/got number/)
  })

  test('the refusal is tagged, so callers need not match its wording', async () => {
    const { tagged } = tosi({ tagged: { a: 1 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: [tagged] },
    }))
    const { isAgentRefusal } = await import('./agent')
    try {
      agent.read({} as any)
      throw new Error('should have refused')
    } catch (e) {
      expect(isAgentRefusal(e)).toBe(true)
      expect((e as any).tosiRefusal).toBe('path')
    }
  })
})

describe('every refusal is tagged (tosijs #53)', () => {
  /*
   * call() threw plain Errors for its two refusals, so isAgentRefusal() was
   * false and a caller could not tell "the surface refused" from "the action
   * threw". Enumerated here, one case per refusal site, so a new one that
   * slips back to a plain Error has a list to be missing from.
   */
  test('read, write, call and observe refusals all carry tosiRefusal', async () => {
    tosi({
      refusals: { a: 1, go() {}, sneaky() {} },
      refusalsOutside: { b: 2 },
    })
    await updates()
    const { isAgentRefusal } = await import('./agent')
    const readOnly = (current = enableAgentInterface({
      quiet: true,
      webmcp: false,
      // refusals.a is declared but is not a function
      expose: { roots: ['refusals'], actions: ['refusals.go', 'refusals.a'] },
    }))
    const cases: Array<[string, () => unknown, string]> = [
      [
        'call: undeclared action',
        () => readOnly.call('refusals.sneaky'),
        'scope',
      ],
      ['call: not a function', () => readOnly.call('refusals.a'), 'callable'],
      [
        'read: outside the roots',
        () => readOnly.read('refusalsOutside.b'),
        'scope',
      ],
      ['read: not a path', () => readOnly.read({} as any), 'path'],
      [
        'write: read-only manifest',
        () => readOnly.write('refusals.a', 2),
        'mutability',
      ],
      [
        'observe: a pattern under a manifest',
        () => readOnly.observe(/./, () => {}),
        'scope',
      ],
    ]
    for (const [label, attempt, kind] of cases) {
      let refusal: unknown
      try {
        attempt()
      } catch (e) {
        refusal = e
      }
      expect([label, isAgentRefusal(refusal)]).toEqual([label, true])
      expect([label, (refusal as any).tosiRefusal]).toEqual([label, kind])
    }
  })

  test('writing to a declared action is a callable refusal', async () => {
    tosi({ refusalsW: { a: 1, go() {} } })
    await updates()
    const writable = (current = enableAgentInterface({
      quiet: true,
      webmcp: false,
      expose: { roots: ['refusalsW'], actions: ['refusalsW.go'], write: true },
    }))
    expect(() => writable.write('refusalsW.go', 1)).toThrow(/not writable/)
    try {
      writable.write('refusalsW.go', 1)
    } catch (e) {
      expect((e as any).tosiRefusal).toBe('callable')
    }
  })
})

describe('observe() patterns: allowed wide open, refused under a manifest', () => {
  /*
   * REGRESSION GUARD. `observe()` was typed `(path: string, …)` but passed
   * its argument straight to the path-listener, which also accepts a RegExp
   * or a predicate — and the doc site's own "redraw on any change" examples
   * use `/./`. Nothing in the unit suite covered it, so widening the type to
   * accept proxies silently broke every one of them; only the Playwright doc
   * lane caught it. An undocumented capability is still a capability.
   */
  test('a RegExp observer works under expose: all', async () => {
    tosi({ pat: { a: 1 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const seen: string[] = []
    const off = agent.observe(/pat/, (path) => seen.push(path))
    xin.pat.a = 2
    await updates()
    off()
    expect(seen.length).toBeGreaterThan(0)
  })

  test('a predicate observer works under expose: all', async () => {
    tosi({ pred: { a: 1 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const seen: string[] = []
    const off = agent.observe(
      (path: string) => path.startsWith('pred'),
      (path) => seen.push(path)
    )
    xin.pred.a = 2
    await updates()
    off()
    expect(seen.length).toBeGreaterThan(0)
  })

  test('a pattern is REFUSED under a manifest — it cannot be scope-checked', async () => {
    const { scopedPat } = tosi({ scopedPat: { a: 1 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: [scopedPat] },
    }))
    // it used to throw a raw `path.startsWith is not a function` here
    expect(() => agent.observe(/./, () => {})).toThrow(/cannot be checked/)
    try {
      agent.observe(/./, () => {})
    } catch (e) {
      expect((e as any).tosiRefusal).toBe('scope')
    }
    // the path form is unaffected
    const off = agent.observe(scopedPat, () => {})
    off()
  })
})

describe('disable() revokes the capability, not just the global', () => {
  /*
   * THE BUG. disable() tore down everything AROUND the surface — observers,
   * pending when()s, the WebMCP registration, the global — and left the verbs
   * working on the handle the caller already held. Because
   * enableAgentInterface() auto-disables the previous surface, TIGHTENING a
   * posture at runtime left the old, wider surface fully usable by anyone
   * holding it. The delegate's own comment already claimed "Disabled means
   * REFUSED"; only the delegate honoured it.
   */
  test('every verb refuses after disable()', async () => {
    tosi({ revoked: { a: 1, act() {} } })
    await updates()
    const agent = enableAgentInterface({
      quiet: true,
      expose: { roots: ['revoked'], actions: ['revoked.act'], write: true },
    })
    // it works while live
    expect(agent.read('revoked.a')).toBe(1)
    agent.disable()

    for (const attempt of [
      () => agent.read('revoked.a'),
      () => agent.write('revoked.a', 2),
      () => agent.call('revoked.act'),
      () => agent.observe('revoked', () => {}),
      () => agent.describe(),
      () => agent.changes(),
    ]) {
      let refusal: any
      try {
        attempt()
      } catch (e) {
        refusal = e
      }
      expect(refusal?.tosiRefusal).toBe('revoked')
    }
    // when() REJECTS — it does not throw synchronously. Asserted WITHOUT
    // await, because `try { await … } catch` catches both and so proves
    // nothing: the previous version of this test passed against a guard that
    // threw synchronously, while its own comment and the CHANGELOG both
    // promised a rejection. `.catch()` on a sync throw never runs.
    const pending = agent.when('revoked.a', () => true)
    expect(typeof (pending as any)?.then).toBe('function')
    let whenRejection: any
    await pending.catch((e) => {
      whenRejection = e
    })
    expect(whenRejection?.tosiRefusal).toBe('revoked')

    // log() is DELIBERATELY still readable: revoke, then audit what happened.
    // The ledger is closed over, so refusing here would leave no door at all,
    // and a historical record grants no capability.
    expect(Array.isArray(agent.log())).toBe(true)

    // and the state was never touched by the refused write
    expect(xin.revoked.a).toBe(1)
  })

  test('narrowing a posture revokes the wider surface someone still holds', async () => {
    tosi({ narrowing: { secretish: 'shh', ok: 1 } })
    await updates()
    const wide = enableAgentInterface({ quiet: true, expose: 'all' })
    expect(wide.read('narrowing.secretish')).toBe('shh')

    // the app tightens up; enableAgentInterface disables `wide` for us
    const narrow = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: ['narrowing.ok'] },
    }))
    expect(narrow.read('narrowing.ok')).toBe(1)

    // the OLD handle must not still be a skeleton key
    expect(() => wide.read('narrowing.secretish')).toThrow(/been disabled/)
  })

  test('disable() is still idempotent', async () => {
    tosi({ idem: { a: 1 } })
    await updates()
    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    agent.disable()
    expect(() => agent.disable()).not.toThrow()
  })

  // A subscriber that retired itself was still on disable()'s list, and
  // letting go of it threw, with the latch already set: the subscribers after
  // it kept running, the global stayed, and nothing could finish the job (#4252)
  test('it finishes when a subscriber has retired itself', async () => {
    tosi({ retired: { a: 1, b: 1 } })
    await updates()
    const before = listeners.length
    const agent = enableAgentInterface({
      global: 'retiredAgent',
      expose: 'all',
      quiet: true,
    })
    let heard = 0
    const offA = agent.observe('retired.a', () => OBSERVER_SHOULD_BE_REMOVED)
    const offB = agent.observe('retired.b', () => heard++)
    const waiting = agent.when('retired.b', () => false)
    waiting.catch(() => {})
    agent.write('retired.a', 2)
    await updates()
    expect(offA).not.toThrow() // the app's own cleanup, after the fact

    const offAgain = agent.observe(
      'retired.a',
      () => OBSERVER_SHOULD_BE_REMOVED
    )
    agent.write('retired.a', 3)
    await updates()
    expect(() => agent.disable()).not.toThrow()
    expect(listeners.length).toBe(before)
    expect((globalThis as any).retiredAgent).toBeUndefined()
    await expect(waiting).rejects.toThrow('disabled')
    xin.retired.b = 2
    await updates()
    expect(heard).toBe(0)
    expect(offAgain).not.toThrow()
    expect(offB).not.toThrow()
  })
})

describe('observe() must never INVOKE what you asked it to watch', () => {
  /*
   * THE BUG the proxy widening introduced. A boxed proxy over a function
   * reports `typeof === 'function'` (xin returns a Proxy over
   * `value.bind(target)`, and a Proxy preserves its target's typeof), so
   * `observe(app.action, cb)` classified the ACTION as a filter predicate and
   * the path-listener CALLED it on every settled touch — no assertScope, no
   * assertMutable('call'), and no `call:` entry in the ledger, so the
   * invocations were invisible to audit. Typechecked clean: AgentObserveRef
   * admits it as the predicate arm.
   */
  test('observing an action proxy watches its path and does not call it', async () => {
    let invocations = 0
    const { watched } = tosi({
      watched: {
        n: 0,
        act() {
          invocations += 1
        },
      },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const seen: string[] = []
    const off = agent.observe(watched.act, (path) => seen.push(path))
    for (let i = 1; i <= 5; i++) {
      xin.watched.n = i
      await updates()
    }
    off()
    // the action was never run...
    expect(invocations).toBe(0)
    // ...and nothing on an unrelated path masqueraded as its notification
    expect(seen.every((p) => p.startsWith('watched.act'))).toBe(true)
  })

  test('under a manifest, an action proxy is a PATH — not a rejected pattern', async () => {
    let invocations = 0
    const { scopedAct } = tosi({
      scopedAct: {
        go() {
          invocations += 1
        },
      },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: { roots: ['scopedAct'], actions: ['scopedAct.go'] },
    }))
    // it used to be refused here with a message about patterns, told to a
    // caller who had passed an ordinary path ref — the two postures
    // disagreed about what observe(proxy) even meant
    const off = agent.observe(scopedAct.go, () => {})
    off()
    expect(invocations).toBe(0)
  })
})

describe('a component that draws a password field (1.11.0)', () => {
  /*
   * A Component with shadowStyleSpec, bound from OUTSIDE with bindings.value
   * — the supported pattern — carries the binding on its HOST while the
   * password field sits in its shadow tree. The screen shows dots, so the
   * host's record must not print the value. Decided from the element (its own
   * shadow root holds input[type=password]), one level, with no path learning
   * (owner, 2026-12-05). `describe()` never walks into shadow roots, so the
   * host is the only record that could carry it.
   */
  const rect = (el: Element): Element =>
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
      configurable: true,
    })

  test('describe() does not print the value through the HOST', async () => {
    const { Component } = await import('./component')
    class PwField extends (Component as any) {
      static preferredTagName = 'pw-field'
      static shadowStyleSpec = { ':host': { display: 'block' } }
      content = elements.input({ type: 'password', part: 'field' })
    }
    tosi({ hostCreds: { password: 'hunter2' } })
    await updates()
    const host = PwField.elementCreator()() as any
    document.body.append(host)
    bind(host, 'hostCreds.password', bindings.value)
    rect(host)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const description = agent.describe()
    const rec = (description.wiring as any[]).find((r) => r.tag === 'pw-field')
    // the host IS on the map — otherwise this test examines nothing
    expect(rec).toBeDefined()
    expect(rec.secret).toBe(true)
    expect(rec.value).toBe(`${BOUND_TWO_WAY} hostCreds.password`)
    expect(JSON.stringify(description)).not.toContain('hunter2')
    // state is returned as it is: masking is the map's, not the data's
    expect(agent.read('hostCreds.password')).toBe('hunter2')
  })

  test('a component with an internal HIDDEN input keeps its host value', async () => {
    // a hidden input shows nothing, so it marks nothing outside itself
    tosi({ hiddenish: { label: 'ordinary' } })
    await updates()
    const host = elements.div({ id: 'hiddenish-host' })
    document.body.append(host)
    host
      .attachShadow({ mode: 'open' })
      .append(elements.input({ type: 'hidden' }))
    bind(host, 'hiddenish.label', bindings.text)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const rec = (agent.describe().wiring as any[]).find(
      (r) => r.id === 'hiddenish-host'
    )
    expect(rec?.secret).toBeUndefined()
    expect(rec?.text).toBe(`ordinary ${BOUND_TO_DOM} hiddenish.label`)
  })

  test('a component drawing a password field withholds its value, in shadow or light DOM (review B1, F-B)', async () => {
    /*
     * 1.11.0's first cut asked only the host's SHADOW root, and components
     * default to light DOM: a light-DOM host printed the typed password, as
     * did tosijs-ui's <tosi-field type="password"> (label > span > input).
     * A bound <select> whose selected option is marked printed that option's
     * value (F-B): the bound and unbound harvests asked different questions.
     * Each row below must hold; the controls must stay visible.
     */
    const { Component } = await import('./component')
    const { input, label, span, select, option } = elements
    class B1Shadow extends (Component as any) {
      static preferredTagName = 'b1-shadow-pw'
      static shadowStyleSpec = { ':host': { display: 'block' } }
      content = input({ type: 'password' })
    }
    class B1Light extends (Component as any) {
      static preferredTagName = 'b1-light-pw'
      content = input({ type: 'password' })
    }
    class B1Nested extends (Component as any) {
      static preferredTagName = 'b1-nested-pw'
      content = label(span('Password'), input({ type: 'password' }))
    }
    // tosijs-ui's <tosi-field>: label > span[part=field] > input, one level
    // deeper than B1Nested, so a narrowed check that passes B1Nested fails here
    class B1Field extends (Component as any) {
      static preferredTagName = 'b1-field-pw'
      content = label(
        span('Password'),
        span({ part: 'field' }, input({ type: 'password' }))
      )
    }
    // <tosi-form>: its two-way value is an object that holds the password
    class B1Form extends (Component as any) {
      static preferredTagName = 'b1-form-pw'
      content = [
        label('User', input({ name: 'user' })),
        label('Password', input({ type: 'password', name: 'pw' })),
      ]
    }
    class B1Hidden extends (Component as any) {
      static preferredTagName = 'b1-hidden-host'
      content = input({ type: 'hidden' })
    }
    class B1Shell extends (Component as any) {
      static preferredTagName = 'b1-app-shell'
      content = [span('Dashboard'), label('Login', input({ type: 'password' }))]
    }
    const { b1t } = tosi({
      b1t: {
        shadow: 'PW-SHADOW',
        light: 'PW-LIGHT',
        nested: 'PW-NESTED',
        field: 'PW-FIELD',
        prop: 'PW-PROP',
        custom: 'PW-CUSTOM',
        login: { user: 'ada', pw: 'PW-FORM' },
        pick: 'SECRET-OPT',
        hidden: 'HIDDEN-HOST-VALUE',
        shellOn: true,
      },
    })
    await updates()
    // a two-way binding that is not named `value`, registered for this test
    ;(bindings as any).b1TwoWay = {
      toDOM(el: any, v: any) {
        el.value = v
      },
      fromDOM(el: any) {
        return el.value
      },
    }
    const shadow = B1Shadow.elementCreator()({ id: 'b1-shadow' }) as any
    const light = B1Light.elementCreator()({ id: 'b1-light' }) as any
    const nested = B1Nested.elementCreator()({ id: 'b1-nested' }) as any
    const field = B1Field.elementCreator()({ id: 'b1-field' }) as any
    // the plain prop: a toDOM-only binding named `value`
    const prop = B1Light.elementCreator()({
      id: 'b1-prop',
      value: b1t.prop,
    }) as any
    const custom = B1Light.elementCreator()({ id: 'b1-custom' }) as any
    const form = B1Form.elementCreator()({ id: 'b1-form' }) as any
    const hidden = B1Hidden.elementCreator()({ id: 'b1-hidden' }) as any
    const shell = B1Shell.elementCreator()({ id: 'b1-shell' }) as any
    const sel = select(
      { id: 'b1-select' },
      option({ value: 'plain' }, 'Plain'),
      option({ value: 'SECRET-OPT', 'data-tosi-secret': '' }, 'Card')
    )
    document.body.append(
      shadow,
      light,
      nested,
      field,
      prop,
      custom,
      form,
      hidden,
      shell,
      sel
    )
    bind(shadow, 'b1t.shadow', bindings.value)
    bind(light, 'b1t.light', bindings.value)
    bind(nested, 'b1t.nested', bindings.value)
    bind(field, 'b1t.field', bindings.value)
    bind(custom, 'b1t.custom', (bindings as any).b1TwoWay)
    bind(form, 'b1t.login', bindings.value)
    bind(hidden, 'b1t.hidden', bindings.value)
    bind(sel, 'b1t.pick', bindings.value)
    // a toDOM binding that leaves children alone (bindText would destroy them)
    bind(shell, 'b1t.shellOn', bindings.enabled)
    await updates()

    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const description = agent.describe()
    delete (bindings as any).b1TwoWay
    const json = JSON.stringify(description)
    for (const typed of [
      'PW-SHADOW',
      'PW-LIGHT',
      'PW-NESTED',
      'PW-FIELD',
      'PW-PROP',
      'PW-CUSTOM',
      'PW-FORM',
      'SECRET-OPT',
    ]) {
      expect(json).not.toContain(typed)
    }
    const byId = (id: string) =>
      (description.wiring as any[]).find((r) => r.id === id)
    // the shadow host is a secret control: nothing of it shows
    expect(byId('b1-shadow')?.secret).toBe(true)
    expect(byId('b1-shadow')?.value).toBe(`${BOUND_TWO_WAY} b1t.shadow`)
    // a light-DOM host withholds its VALUE; its label is on screen
    expect(byId('b1-light')?.value).toBe(`${BOUND_TWO_WAY} b1t.light`)
    expect(byId('b1-light')?.secret).toBeUndefined()
    expect(byId('b1-nested')?.value).toBe(`${BOUND_TWO_WAY} b1t.nested`)
    expect(byId('b1-nested')?.text).toBe('Password')
    expect(byId('b1-field')?.value).toBe(`${BOUND_TWO_WAY} b1t.field`)
    expect(byId('b1-prop')?.value).toBe(`${BOUND_TO_DOM} b1t.prop`)
    expect(byId('b1-custom')?.b1TwoWay).toBe(`${BOUND_TWO_WAY} b1t.custom`)
    expect(byId('b1-form')?.value).toBe(`${BOUND_TWO_WAY} b1t.login`)
    expect(byId('b1-select')?.value).toBe(`${BOUND_TWO_WAY} b1t.pick`)
    // SUPPRESSION IS NOT ABSENCE: each value-only withholding says so; the
    // secret record says it with `secret`, and the controls say nothing
    for (const id of [
      'b1-light',
      'b1-nested',
      'b1-field',
      'b1-prop',
      'b1-custom',
      'b1-form',
      'b1-select',
    ]) {
      expect(`${id}: ${byId(id)?.valueWithheld}`).toBe(`${id}: true`)
    }
    for (const id of ['b1-shadow', 'b1-hidden', 'b1-shell']) {
      expect(`${id}: ${byId(id)?.valueWithheld}`).toBe(`${id}: undefined`)
    }
    // the field is additive, so it is announced by a capability, not a
    // surface bump (#4806): a reader can tell "not withheld" from "too old
    // to say"
    expect(description.version.capabilities).toContain('withheld')
    // CONTROLS: a hidden input marks nothing outside itself, and a shell's
    // binding that does not carry the password stays visible
    expect(byId('b1-hidden')?.value).toBe(
      `HIDDEN-HOST-VALUE ${BOUND_TWO_WAY} b1t.hidden`
    )
    expect(byId('b1-shell')?.enabled).toBe(`true ${BOUND_TO_DOM} b1t.shellOn`)
    expect(byId('b1-shell')?.secret).toBeUndefined()
    expect(byId('b1-shell')?.text).toContain('Dashboard')
  })

  test('aria-hidden hides at any depth, and across a shadow root', async () => {
    // it stopped after 12 ancestors (a modal's background is often deeper)
    // and at the shadow boundary (1.11.0 re-review, finding 6)
    tosi({ ahDeep: { v: 'DEEP-HIDDEN' } })
    await updates()
    let deepest: HTMLElement = elements.div({ 'aria-hidden': 'true' })
    const top = deepest
    for (let i = 0; i < 14; i++) {
      const next = elements.div()
      deepest.append(next)
      deepest = next
    }
    const field = elements.input({ id: 'ah-deep' })
    deepest.append(field)
    const host = elements.div({ 'aria-hidden': 'true' })
    const inner = elements.div()
    host.attachShadow({ mode: 'open' }).append(inner)
    inner.append(
      elements.button({ id: 'ah-shadow', onClick: () => {} }, 'SHADOW-HIDDEN')
    )
    document.body.append(top, host)
    bind(field, 'ahDeep.v', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring as any[]
    expect(wiring.find((w) => w.id === 'ah-deep')).toBeUndefined()
    const scoped = agent.describe({ scope: inner }).wiring as any[]
    expect(scoped.find((w) => w.id === 'ah-shadow')).toBeUndefined()
    expect(JSON.stringify(scoped)).not.toContain('SHADOW-HIDDEN')
  })

  test('ONE level: an outer component keeps its value when a password is two roots down', async () => {
    tosi({ compose: { password: 'hunter2', user: 'ada' } })
    await updates()
    const outerHost = elements.div({ id: 'outer-host' })
    document.body.append(outerHost)
    const outerShadow = outerHost.attachShadow({ mode: 'open' })
    bind(outerHost, 'compose.user', bindings.value)
    const innerHost = document.createElement('div')
    outerShadow.append(innerHost)
    innerHost
      .attachShadow({ mode: 'open' })
      .append(elements.input({ type: 'password' }))
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      expose: 'all',
    }))
    const rec = (agent.describe().wiring as any[]).find(
      (r) => r.id === 'outer-host'
    )
    expect(rec?.secret).toBeUndefined()
    expect(rec?.value).toBe(`ada ${BOUND_TWO_WAY} compose.user`)
  })
})

/*
 * THE ATTRIBUTE HARVEST IS GUARDED TOO (1.10.2 remediation re-review, B1).
 *
 * `describeElement` asked about secrecy only inside `referencedText()` and
 * `associatedLabel()`, so `href`, `placeholder`, `title`-as-label and
 * `checked` were published past `data-tosi-secret` — beside a `text` on the
 * SAME record that had been correctly withheld, through `tosi_describe`. The
 * element's secrecy is now decided once, before any content attribute is read.
 *
 * THESE ASSERT ON THE TOKEN SUBSTRING IN THE WHOLE SERIALISED MAP, not on a
 * named field. The previous fixtures used UNWIRED anchors, so they passed for
 * a reason unrelated to secrecy and could not have caught this. A substring
 * assertion over `JSON.stringify(describe())` is inherited automatically by
 * whatever harvest someone adds next.
 */
describe('describe(): secrecy covers the ATTRIBUTE harvest, not just text', () => {
  const rect = (el: Element): Element =>
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
      configurable: true,
    })

  test('no token survives describe(), in any of four harvests', async () => {
    document.body.innerHTML = ''
    const { sec } = tosi({ sec: { name: 'Ada', tick: false } })
    await updates()

    // (a) marker on an ANCESTOR region — this one also published NO
    //     `secret: true`, so the suppression read as plain absence
    const region = elements.div({ 'data-tosi-secret': '' })
    const inRegion = elements.a(
      { href: 'https://x/reset?token=TOKEN-AAA', bindText: sec.name },
      'go'
    )
    region.append(inRegion)
    // (b) marker directly on the anchor
    const marked = elements.a({
      'data-tosi-secret': '',
      href: '/reset?t=TOKEN-BBB',
      bindText: sec.name,
    })
    // (c) placeholder and (d) title, on a marked control
    const field = elements.input({
      'data-tosi-secret': '',
      placeholder: 'TOKEN-DDD',
      title: 'TOKEN-EEE',
      bindValue: sec.name,
    })
    document.body.append(region, marked, field)
    ;[inRegion, marked, field].forEach(rect)
    await updates()

    const agent = enableAgentInterface({
      quiet: true,
      expose: { roots: [sec] },
    })
    const json = JSON.stringify(agent.describe())
    for (const token of ['TOKEN-AAA', 'TOKEN-BBB', 'TOKEN-DDD', 'TOKEN-EEE']) {
      expect(json).not.toContain(token)
    }
    // and suppression must never read as absence
    const region_record = (agent.describe().wiring as any[]).find(
      (r) => r.tag === 'a' && r.text != null
    )
    expect(region_record?.secret).toBe(true)
    agent.disable()
  })

  test('the DESCRIPTION channel is closed — both arms (round 4, B-2)', async () => {
    /*
     * `aria-description` was the FIFTH free-text attribute in this harvest and
     * the B1 fix missed it, eight lines below the fix itself. And
     * `referencedText()` asks about the TARGET only, never about `el` — so a
     * marked control pointing at an UNMARKED node leaked too. Both arms, plus
     * the structural tier.
     */
    document.body.innerHTML = ''
    const { desc } = tosi({ desc: { name: 'Ada' } })
    await updates()
    const raw = elements.input({
      'data-tosi-secret': '',
      'aria-label': 'One-time code',
      'aria-description': 'OTP-987654',
      bindValue: desc.name,
    })
    const note = elements.div({ id: 'r4note' }, 'DESCBY-555')
    const viaRef = elements.input({
      'data-tosi-secret': '',
      'aria-label': 'Card',
      'aria-describedby': 'r4note',
      bindValue: desc.name,
    })
    const heading = elements.h2(
      { 'data-tosi-secret': '', 'aria-description': 'HEAD-777' },
      'Title'
    )
    document.body.append(raw, note, viaRef, heading)
    ;[raw, viaRef, heading].forEach(rect)
    await updates()
    const agent = enableAgentInterface({
      quiet: true,
      expose: { roots: [desc] },
    })
    const json = JSON.stringify(agent.describe())
    for (const token of ['OTP-987654', 'DESCBY-555', 'HEAD-777']) {
      expect(json).not.toContain(token)
    }
    // the NAME still survives — secrecy withholds content, not identity
    expect(json).toContain('One-time code')
    agent.disable()
  })

  test('a marked toggle withholds its state; an unmarked mirror shows it', async () => {
    /*
     * Round 5, B-1 stripped `checked` from a MIRROR of a secret path. Since
     * 1.11.0 secrecy is the element's own: the marked checkbox withholds its
     * state, and the unmarked one shows the tick the screen shows.
     */
    document.body.innerHTML = ''
    const { r5 } = tosi({ r5: { twoFactorEnabled: true } })
    await updates()
    const marked = elements.input({
      type: 'checkbox',
      'data-tosi-secret': '',
      'aria-label': '2FA',
      bindValue: r5.twoFactorEnabled,
    })
    const mirror = elements.input({
      type: 'checkbox',
      'aria-label': 'mirror',
      bindValue: r5.twoFactorEnabled,
    })
    document.body.append(marked, mirror)
    ;[marked, mirror].forEach(rect)
    await updates()
    const agent = enableAgentInterface({ quiet: true, expose: { roots: [r5] } })
    expect(agent.read('r5.twoFactorEnabled')).toBe(true)
    const wiring = agent.describe().wiring as any[]
    const markedRec = wiring.find((r) => r.label === '2FA')
    expect(markedRec?.secret).toBe(true)
    expect(markedRec?.checked).toBeUndefined()
    expect(wiring.find((r) => r.label === 'mirror')?.checked).toBe(true)
    agent.disable()
  })

  test('an ANCESTOR marker still withholds — the narrowing kept what B1 fixed', async () => {
    // the control on the fix above: element-or-ancestor must still work, or
    // the B1 region case silently regressed while the tests stayed green
    document.body.innerHTML = ''
    const { region } = tosi({ region: { v: 'visible' } })
    await updates()
    const marked = elements.div({ 'data-tosi-secret': '' })
    const inner = elements.a(
      { href: '/reset?t=REGION-TOKEN', bindText: region.v },
      'go'
    )
    marked.append(inner)
    document.body.append(marked)
    rect(inner)
    await updates()
    const agent = enableAgentInterface({
      quiet: true,
      expose: { roots: [region] },
    })
    expect(JSON.stringify(agent.describe())).not.toContain('REGION-TOKEN')
    agent.disable()
  })

  test('a secret toggle does not publish its live state', async () => {
    document.body.innerHTML = ''
    const { sec2 } = tosi({ sec2: { on: true } })
    await updates()
    const cb = elements.input({
      type: 'checkbox',
      'data-tosi-secret': '',
      bindValue: sec2.on,
    })
    document.body.append(cb)
    rect(cb)
    ;(cb as any).checked = true
    await updates()
    const agent = enableAgentInterface({
      quiet: true,
      expose: { roots: [sec2] },
    })
    const rec = (agent.describe().wiring as any[]).find(
      (r) => r.type === 'checkbox'
    )
    expect(rec?.secret).toBe(true)
    expect(rec?.checked).toBeUndefined()
    agent.disable()
  })

  test('AND ORDINARY MAP DATA SURVIVES — the over-redaction control', async () => {
    /*
     * The other half: withholding must stay on the elements that ask for it.
     * Over-redaction is the failure this class produced in 1.10.0, where one
     * password field marked a whole state root secret, permanently.
     */
    document.body.innerHTML = ''
    const { ord } = tosi({
      ord: { name: 'Ada', email: 'a@b.c', on: true, secret: '' },
    })
    await updates()
    const link = elements.a({ href: '/docs', bindText: ord.name }, 'Docs')
    const input = elements.input({
      placeholder: 'your email',
      title: 'Email',
      bindValue: ord.email,
    })
    const toggle = elements.input({ type: 'checkbox', bindValue: ord.on })
    const password = elements.input({
      type: 'password',
      'aria-label': 'Password',
      bindValue: ord.secret,
    })
    document.body.append(link, input, toggle, password)
    ;[link, input, toggle, password].forEach(rect)
    ;(toggle as any).checked = true
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const w = agent.describe().wiring as any[]
    expect(w.find((r) => r.href === '/docs')).toBeDefined()
    expect(w.find((r) => r.placeholder === 'your email')).toBeDefined()
    expect(w.find((r) => r.label === 'Email')).toBeDefined()
    expect(w.find((r) => r.checked === true)).toBeDefined()
    // a password keeps its NAME while losing its content: dropping the name
    // would trade a leak for a false `anonymous-affordance` on every secret
    // control in the app
    const pw = w.find((r) => r.type === 'password')
    expect(pw?.label).toBe('Password')
    expect(pw?.secret).toBe(true)
    agent.disable()
  })

  /*
   * REDACTION IS NOT DELETION (round 10, B-1).
   *
   * The attribute-harvest fix above stops publishing `href` inside a secret
   * region. But the only route by which a BARE link becomes wired read the
   * PUBLISHED record — `record.href != null && record.tag === 'a'` — so
   * suppressing the field made `wired` false and the element was dropped from
   * the map altogether. Withholding a fact became withholding the element.
   *
   * Every pre-existing secret-anchor fixture in this file gives its anchor a
   * `bindText`, which wires it by another route, and runs under a manifest,
   * where bare links were never mapped at all. So the whole suite was blind to
   * this by construction. These two run `expose: 'all'` on a BARE anchor.
   */
  test('a bare secret link is REDACTED, not deleted from the map', async () => {
    document.body.innerHTML = ''
    const { blk } = tosi({ blk: { n: 1 } })
    await updates()

    const region = elements.div({ 'data-tosi-secret': '' })
    const link = elements.a({ href: '/reset?token=TOKEN-B1' })
    region.append(link)
    document.body.append(region)
    rect(link)
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const described = agent.describe()
    const json = JSON.stringify(described)

    // the destination is still withheld — this is the B1 guarantee
    expect(json).not.toContain('TOKEN-B1')
    // ...and the AFFORDANCE still exists, flagged as redacted
    const anchor = (described.wiring as any[]).find((r) => r.tag === 'a')
    expect(anchor).toBeDefined()
    expect(anchor?.href).toBeUndefined()
    expect(anchor?.secret).toBe(true)
    expect(blk.n.value).toBe(1)
    agent.disable()
  })

  /*
   * `secret: true` IS A REDACTION ORDER, NOT A PROXIMITY WARNING (round 10,
   * M-1).
   *
   * Until floorplan 0.5.0 the flag was inert metadata. 0.5.0 — shipped in this
   * release — makes the renderer draw `<tag> [withheld]` and legend
   * `redacted: true` for any truthy `secret`. So a flag set on mere CONTAINMENT
   * blanked the caption of every wired ancestor of one `<input type="hidden">`
   * — the commonest shape on the web — and, worse, produced records carrying
   * `secret: true` beside the very text they claimed was withheld.
   *
   * floorplan's own contract says `redacted` must never co-occur with the facts
   * it claims were withheld. This asserts that from the producer side.
   */
  test('secret never co-occurs with the content it claims to withhold', async () => {
    document.body.innerHTML = ''
    const { inv } = tosi({ inv: { title: 'Dashboard', pw: 'hunter2' } })
    await updates()

    /*
     * NB `bindText` on the panel would set `textContent` and DESTROY the
     * hidden input before describe() ever ran, so the fixture would contain
     * nothing and the test would pass for the wrong reason. (It did, on first
     * writing — the same trap this repo has hit before.) The binding goes on a
     * CHILD; the panel is wired by its handler.
     */
    const panel = elements.div(
      { onClick: () => {}, 'aria-label': 'Sign in panel' },
      elements.span({ bindText: inv.title }),
      elements.input({ type: 'hidden', name: 'csrf' })
    )
    // ...and a genuinely secret control beside it
    const pw = elements.input({ type: 'password', bindValue: inv.pw })
    document.body.append(panel, pw)
    ;[panel, pw].forEach(rect)
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const w = agent.describe().wiring as any[]

    // the panel is NOT redacted — nothing of its own was withheld
    const panelRec = w.find((r) => r.label === 'Sign in panel')
    expect(panelRec).toBeDefined()
    expect(panelRec?.secret).toBeUndefined()

    /*
     * The invariant, over every record: a redaction order and the redacted
     * content must never ship together.
     *
     * A bare PROVENANCE ARROW is not content — `value: '⟷ inv.pw'` says "this
     * is two-way bound to inv.pw", which is the map doing its job. The leak
     * shape is a LITERAL prefix before the arrow (`'hunter2 ⟷ inv.pw'`), or a
     * literal with no arrow at all.
     */
    const CONTENT = ['text', 'value', 'placeholder', 'href', 'image']
    const provenanceOnly = new RegExp(`^(${BOUND_TWO_WAY}|${BOUND_TO_DOM})\\s`)
    for (const r of w) {
      if (r.secret !== true) continue
      for (const field of CONTENT) {
        const v = r[field]
        if (v === undefined) continue
        expect(`${r.tag}.${field}=${v}`).toBe(
          provenanceOnly.test(String(v))
            ? `${r.tag}.${field}=${v}` // pure provenance, no literal disclosed
            : `${r.tag}.${field}=<withheld>`
        )
      }
    }
    agent.disable()
  })

  /*
   * A `<select>` HOLDING A MARKED `<option>` MUST NOT PUBLISH ITS VALUE
   * (round 11, B-1): its value would be that option's. `<input>`/`<textarea>`
   * admit no element children, so this shape is the only reachable one, which
   * is why fifteen secrecy tests missed it.
   */
  test('a <select> with a secret <option> withholds its live value', async () => {
    document.body.innerHTML = ''
    tosi({ selq: { n: 1 } })
    await updates()

    const sel = elements.select(
      { onChange: () => {} },
      elements.option({ value: 'plain' }, 'Plain'),
      elements.option(
        { value: 'CARD-4111-9999', 'data-tosi-secret': '' },
        'Card'
      )
    )
    document.body.append(sel)
    ;(sel as any).value = 'CARD-4111-9999'
    rect(sel)
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const described = agent.describe()
    expect(JSON.stringify(described)).not.toContain('CARD-4111-9999')
    // and the control is still MAPPED — withholding a value must not delete
    // the affordance, which is the other half of this release's lesson
    const rec = (described.wiring as any[]).find((r) => r.tag === 'select')
    expect(rec).toBeDefined()
    expect(rec?.value).toBeUndefined()
    agent.disable()
  })

  /*
   * WHAT THE AUDIT OWES A SECRET REGION — the reconciliation of round 10's
   * B-1 and round 11's M-1, which pull opposite ways.
   *
   * Round 10: the audit went SILENT on secret links, because withholding
   * `href` deleted them from the map. Round 11: making them reappear then made
   * the audit FABRICATE `anonymous-affordance` and `target-size` on
   * correctly-named inline links, because both rules read the very fields
   * secrecy removes — so a redaction was reported as a defect, with the advice
   * "add visible text" to an element that has visible text.
   *
   * Both cannot be satisfied for name-dependent rules: nothing downstream can
   * distinguish "this has no name" from "you may not see its name". So:
   *
   *   - the ELEMENT is in the map (round 10's real point — an agent must see
   *     that an affordance exists there at all), and
   *   - rules that do NOT depend on withheld content still fire, and
   *   - the three that do are SKIPPED **and said so** in `report.skipped`.
   *
   * An honest abstention, not a silent one — and `aria-label` survives
   * redaction precisely so an author can restore these rules.
   */
  /*
   * THE GATE MUST ASK THE DECISION, AND PER RULE (round 12, M-1 + M-2).
   *
   * Round 11 gated three audit rules on `w.secret === true` — the redaction
   * ORDER — when the question is "was this record's text withheld". Wrong in
   * both directions at once:
   *
   *   M-1  a record whose text skipped a marked region carries no `secret`
   *        flag, so the gate missed it and `anonymous-affordance` fired — as
   *        an `error`, inflating `report.failed` — about a named button.
   *   M-2  `bounds` are NEVER redacted, so abstaining from `target-size` on
   *        every secret record hid genuinely undersized secret controls.
   *
   * `textWithheld` is the decision; the size rule now abstains only for the
   * one shape whose missing text would have exempted it.
   */
  test('a button holding a hidden input keeps its text; a marked label is withheld, not missing', async () => {
    document.body.innerHTML = ''
    tosi({ r12a: { n: 1 } })
    await updates()

    // visible text "Sign in", beside a CSRF hidden input that shows nothing
    const btn = elements.button(
      { onClick: () => {}, id: 'r12-signin' },
      elements.span('Sign in'),
      elements.input({ type: 'hidden', name: 'csrf' })
    )
    // a button whose only text sits in a marked region: no text, and the
    // record says it was WITHHELD, which is what the audit asks
    const marked = elements.button(
      { onClick: () => {}, id: 'r12-marked' },
      elements.span({ 'data-tosi-secret': '' }, 'Account 4471')
    )
    document.body.append(btn, marked)
    rect(btn)
    rect(marked)
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const described = agent.describe()
    const byId = (id: string) =>
      (described.wiring as any[]).find((r) => r.id === id)
    expect(byId('r12-signin')?.text).toBe('Sign in')
    expect(byId('r12-signin')?.textWithheld).toBeUndefined()
    expect(byId('r12-signin')?.secret).toBeUndefined()
    expect(byId('r12-marked')?.text).toBeUndefined()
    expect(byId('r12-marked')?.textWithheld).toBe(true)
    // the redaction ORDER is not set: nothing of the button itself is secret
    expect(byId('r12-marked')?.secret).toBeUndefined()
    expect(JSON.stringify(described)).not.toContain('Account 4471')

    const report = auditAccessibility(described)
    expect(report.findings.map((f) => f.rule)).not.toContain(
      'anonymous-affordance'
    )
    expect(report.failed).toBe(0)
    agent.disable()
  })

  test('a genuinely undersized SECRET control is still reported', async () => {
    document.body.innerHTML = ''
    tosi({ r12b: { n: 1 } })
    await updates()

    const btn = elements.button(
      { onClick: () => {}, 'data-tosi-secret': '' },
      'x'
    )
    document.body.append(btn)
    // 16×16 — measurably undersized, and geometry is never redacted, so
    // secrecy is no excuse for silence here
    Object.defineProperty(btn, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 16, height: 16 }),
      configurable: true,
    })
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const report = auditAccessibility(agent.describe())
    expect(report.findings.map((f) => f.rule)).toContain('target-size')
    agent.disable()
  })

  test('a secret region gets an honest audit, not a fabricated one', async () => {
    document.body.innerHTML = ''
    tosi({ blk2: { n: 1 } })
    await updates()

    const region = elements.div({ 'data-tosi-secret': '' })
    // 120×18 with visible text: correct, and WCAG 2.5.8 inline-exempt. Before
    // round 11 this reported BOTH errors while the identical link outside the
    // region reported neither.
    const link = elements.a(
      { href: '/reset?token=TOKEN-B1b' },
      'Forgot password?'
    )
    region.append(link)
    document.body.append(region)
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 120, height: 18 }),
      configurable: true,
    })
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const described = agent.describe({ styles: true })

    // ROUND 10: the affordance is visible to an agent at all
    const rec = (described.wiring as any[]).find((r) => r.tag === 'a')
    expect(rec).toBeDefined()
    expect(rec?.secret).toBe(true)
    expect(rec?.href).toBeUndefined()

    // ROUND 11: no fabricated findings, and the abstention is stated
    const report = auditAccessibility(described)
    const rules = report.findings.map((f) => f.rule)
    expect(rules).not.toContain('anonymous-affordance')
    expect(rules).not.toContain('target-size')
    expect(report.failed).toBe(0)
    expect(
      report.skipped.some((s) => s.startsWith('anonymous-affordance:'))
    ).toBe(true)

    // and the token never appears, in findings or skips
    expect(JSON.stringify(report)).not.toContain('TOKEN-B1b')
    agent.disable()
  })
})

test('the two provenance tokens are declared once, not twice (floorplan#4 class)', async () => {
  /*
   * `BOUND_TWO_WAY`/`BOUND_TO_DOM` exist in BOTH src/agent.ts (what describe()
   * emits) and src/schematic.ts (what the now-EXPORTED isInteractive matches
   * against). Two independently-maintained copies of the exact constant whose
   * duplication WAS the mechanism of floorplan#4 — and 1.10.2 makes the
   * consumer of one copy public while exporting only the other. Coverage
   * existed but was incidental, riding on audit fixtures.
   */
  const schematic = await import('./schematic')
  expect(BOUND_TWO_WAY).toBe(schematic.BOUND_TWO_WAY)
  expect(BOUND_TO_DOM).toBe(schematic.BOUND_TO_DOM)
})

/*
 * WHAT THE SURFACE RETURNS (1.11.0). The agent surface is a user interface,
 * not a security layer (DECISIONS.md, 2026-12-05): read(), changes() and
 * when() return exposed state as it is, and describe() shows what the screen
 * shows. Until 1.10.15 a path bound to a password field was learned from the
 * DOM and withheld everywhere as `⟨secret⟩`, through a document sweep on every
 * verb (tosijs#41 and its rounds). These pin that it no longer is, and that a
 * labelled password field, which that machinery left unnamed, is named.
 */
describe('the surface returns what you exposed (1.11.0)', () => {
  const rect = (el: Element): Element =>
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
      configurable: true,
    })

  test('read, changes and when return a password-bound path as it is', async () => {
    const { rxLogin } = tosi({ rxLogin: { user: 'ada', password: 'hunter2' } })
    await updates()
    const field = elements.input({ type: 'password', id: 'rx-pw' })
    document.body.append(field)
    bind(field, 'rxLogin.password', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['rxLogin'] },
    }))
    expect(agent.read('rxLogin.password')).toBe('hunter2')
    expect(agent.read('rxLogin')).toEqual({ user: 'ada', password: 'hunter2' })
    const cursor = agent.changes().cursor
    rxLogin.password.value = 'rotated'
    await updates()
    expect(agent.changes(cursor).changes).toContainEqual({
      path: 'rxLogin.password',
      value: 'rotated',
    })
    await expect(
      agent.when('rxLogin.password', (v) => v === 'rotated')
    ).resolves.toBe('rotated')
    // describe() still shows what the screen shows: dots, so no value
    const rec = (agent.describe().wiring as any[]).find((w) => w.id === 'rx-pw')
    expect(rec?.secret).toBe(true)
    expect(JSON.stringify(rec)).not.toContain('rotated')
  })

  test('when() resolves with the value that satisfied it, after a wait', async () => {
    const { rxWait } = tosi({ rxWait: { status: 'pending' } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['rxWait'] },
    }))
    const waiting = agent.when('rxWait.status', (v) => v === 'done')
    rxWait.status.value = 'done'
    await updates()
    await expect(waiting).resolves.toBe('done')
  })

  test('text skips an aria-hidden child; a label inside a marked region names nothing', async () => {
    tosi({ rxPin: { n: 1 } })
    await updates()
    const save = elements.button(
      { id: 'pin-save', onClick: () => {} },
      elements.span('Save'),
      elements.span({ 'aria-hidden': 'true' }, 'ICON-GLYPH')
    )
    const region = elements.div(
      { 'data-tosi-secret': '' },
      elements.label({ for: 'pin-in' }, 'MARKED-LABEL')
    )
    const field = elements.input({ id: 'pin-in' })
    document.body.append(save, region, field)
    bind(field, 'rxPin.n', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const description = agent.describe()
    const byId = (id: string) =>
      (description.wiring as any[]).find((w) => w.id === id)
    expect(byId('pin-save')?.text).toBe('Save')
    expect(byId('pin-in')?.label).toBeUndefined()
    const json = JSON.stringify(description)
    expect(json).not.toContain('ICON-GLYPH')
    expect(json).not.toContain('MARKED-LABEL')
  })

  test('under a manifest: an unbound control shows its live value, and changes() holds declared paths only', async () => {
    const { rxPub, rxPriv } = tosi({ rxPub: { n: 0 }, rxPriv: { x: 0 } })
    await updates()
    const live = elements.input({ id: 'pin-live' })
    ;(live as any).value = 'typed by a person'
    document.body.append(live)
    on(live, 'input', 'rxPub.noop' as any)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['rxPub'] },
    }))
    const rec = (agent.describe().wiring as any[]).find(
      (w) => w.id === 'pin-live'
    )
    expect(rec?.value).toBe('typed by a person')
    const cursor = agent.changes().cursor
    rxPriv.x.value = 1
    rxPub.n.value = 1
    await updates()
    const drained = agent.changes(cursor).changes
    expect(drained.map((c) => c.path)).toEqual(['rxPub.n'])
  })

  test("describe({ scope }) inside a marked host's shadow root still sees the marker", async () => {
    tosi({ rxScope: { n: 1 } })
    await updates()
    const host = elements.div({ 'data-tosi-secret': '' })
    document.body.append(host)
    const inner = elements.div()
    host.attachShadow({ mode: 'open' }).append(inner)
    inner.append(
      elements.button({ id: 'scoped-btn', onClick: () => {} }, 'SHADOW-MARKED')
    )
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const description = agent.describe({ scope: inner })
    const rec = (description.wiring as any[]).find((w) => w.id === 'scoped-btn')
    expect(rec?.secret).toBe(true)
    expect(JSON.stringify(description)).not.toContain('SHADOW-MARKED')
  })

  test('a label wrapping a password field names it', async () => {
    tosi({ rxLabel: { pw: 'x', user: 'y' } })
    await updates()
    const pwField = elements.input({ type: 'password', id: 'rx-lpw' })
    const userField = elements.input({ id: 'rx-luser' })
    document.body.append(
      elements.label('Password ', pwField),
      elements.label('Username ', userField)
    )
    bind(pwField, 'rxLabel.pw', bindings.value)
    bind(userField, 'rxLabel.user', bindings.value)
    ;[pwField, userField].forEach(rect)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring as any[]
    expect(wiring.find((w) => w.id === 'rx-lpw')?.label).toBe('Password')
    expect(wiring.find((w) => w.id === 'rx-luser')?.label).toBe('Username')
  })
})

describe('settled(): what it checks, and what it cannot see (tosijs#48)', () => {
  /*
   * The definition is the deliverable (owner, 2026-10-01: "absolutely clear
   * what settled means and doesn't"). So every COVERED item has a test that
   * settled waits for it, and every NOT-COVERED item has a test that
   * settled resolves TRUE while that kind of work is still pending — the
   * limits are pinned, not just documented.
   */
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  test('an idle app settles, and the result says exactly what was and was not checked', async () => {
    tosi({ stIdle: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const r = await agent.settled({ quietMs: 20 })
    expect(r.settled).toBe(true)
    expect(r.reason).toBeUndefined()
    expect(r.pending).toBeUndefined()
    expect(r.covers).toEqual([...SETTLED_COVERS])
    expect(r.notCovered).toEqual([...SETTLED_NOT_COVERED])
    // the quiet window starts at the call: it cannot resolve sooner
    expect(r.waitedMs).toBeGreaterThanOrEqual(20)
    expect(agent.describe().version.capabilities).toContain('settled')
  })

  test('COVERED: a visible state change restarts the quiet window', async () => {
    const { stQuiet } = tosi({ stQuiet: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    setTimeout(() => (stQuiet.n.value = 1), 30)
    const r = await agent.settled({ quietMs: 50 })
    expect(r.settled).toBe(true)
    // the write at ~30ms reset the 50ms window: ≥ 80ms, not ≥ 50ms
    expect(r.waitedMs).toBeGreaterThanOrEqual(78)
  })

  test('COVERED: a promise returned by an action started through call()', async () => {
    let finish: () => void = () => {}
    tosi({
      stCall: {
        save: () => new Promise<void>((r) => (finish = r)),
      },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    agent.call('stCall.save')
    setTimeout(() => finish(), 120)
    const r = await agent.settled({ quietMs: 10 })
    expect(r.settled).toBe(true)
    expect(r.waitedMs).toBeGreaterThanOrEqual(115)
  })

  test('COVERED: a queued Component render', async () => {
    const { Component } = await import('./component')
    let rendered = 0
    class StPending extends Component {
      static preferredTagName = 'st-pending-render'
      render() {
        super.render()
        rendered++
      }
    }
    // hold animation frames BEFORE the element connects, so its hydration
    // render is the one that stays queued (a render already queued makes a
    // later queueRender() a no-op, so queueing one by hand proves nothing)
    const raf = globalThis.requestAnimationFrame
    const held: FrameRequestCallback[] = []
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      held.push(cb)
      return 0
    }) as any
    try {
      const el = StPending.elementCreator()()
      document.body.append(el)
      expect(held.length).toBeGreaterThan(0)
      expect(rendered).toBe(0)
      const agent = (current = enableAgentInterface({
        quiet: true,
        global: false,
        expose: 'all',
      }))
      setTimeout(() => held.splice(0).forEach((cb) => cb(0)), 100)
      const r = await agent.settled({ quietMs: 10 })
      expect(r.settled).toBe(true)
      expect(r.waitedMs).toBeGreaterThanOrEqual(95)
      expect(rendered).toBeGreaterThan(0)
    } finally {
      globalThis.requestAnimationFrame = raf
    }
  })

  test('TIMEOUT: still busy when time runs out — settled: false, with what was pending', async () => {
    const { stBusy } = tosi({ stBusy: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const timer = setInterval(() => stBusy.n.value++, 5)
    try {
      const r = await agent.settled({ timeout: 120, quietMs: 50 })
      expect(r.settled).toBe(false)
      expect(r.reason).toBe('timeout')
      expect(r.pending).toBeDefined()
      expect(r.pending!.changedMsAgo).toBeLessThan(50)
      // limits are reported on a timeout too
      expect(r.notCovered).toContain('network')
    } finally {
      clearInterval(timer)
    }
  })

  test('NOT COVERED — network / external-async: an action that does not RETURN its work', async () => {
    let landed = false
    tosi({
      stFetch: {
        load() {
          // a fetch the action starts and does not return
          sleep(150).then(() => (landed = true))
        },
      },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    agent.call('stFetch.load')
    const r = await agent.settled({ quietMs: 10 })
    expect(r.settled).toBe(true) // ← settled, and the "request" is still in flight
    expect(landed).toBe(false)
    expect(r.notCovered).toContain('network')
    expect(r.notCovered).toContain('external-async')
  })

  test('NOT COVERED — timers: a setTimeout that will write state later', async () => {
    const { stTimer } = tosi({ stTimer: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const t = setTimeout(() => (stTimer.n.value = 1), 200)
    try {
      const r = await agent.settled({ quietMs: 10 })
      expect(r.settled).toBe(true) // ← settled, and a write is 190ms away
      expect(stTimer.n.value).toBe(0)
      expect(r.notCovered).toContain('timers')
    } finally {
      clearTimeout(t)
    }
  })

  test('NOT COVERED — unbound DOM: changes made outside tosijs bindings', async () => {
    const div = document.createElement('div')
    document.body.append(div)
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const timer = setInterval(() => (div.textContent += 'x'), 5)
    try {
      const r = await agent.settled({ timeout: 500, quietMs: 30 })
      expect(r.settled).toBe(true) // ← settled while the DOM keeps changing
      expect(r.notCovered).toContain('unbound-dom')
    } finally {
      clearInterval(timer)
    }
  })

  test('quiet means the whole app: undeclared state keeps a manifest surface unsettled', async () => {
    /*
     * 1.10.7 to 1.10.15 scoped the quiet window to the manifest, so settled()
     * resolved true while undeclared state churned ("watching it would
     * disclose it"). Since 1.11.0 every state change counts: settled() says
     * the app is quiet, not the part of it a manifest declares.
     */
    const { stHidden } = tosi({ stShown: { n: 0 }, stHidden: { n: 0 } })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: { roots: ['stShown'] },
    }))
    const timer = setInterval(() => stHidden.n.value++, 5)
    try {
      const r = await agent.settled({ timeout: 200, quietMs: 30 })
      expect(r.settled).toBe(false)
      expect(r.notCovered).not.toContain('out-of-scope-state')
    } finally {
      clearInterval(timer)
    }
  })

  test('bad options and a revoked surface reject; a timeout never does', async () => {
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    await expect(agent.settled({ timeout: 0 })).rejects.toThrow(/timeout/)
    await expect(agent.settled({ timeout: 50, quietMs: 50 })).rejects.toThrow(
      /quietMs/
    )
    const { stRevoke } = tosi({ stRevoke: { n: 0 } })
    const timer = setInterval(() => stRevoke.n.value++, 5)
    try {
      const pending = agent.settled({ timeout: 2000, quietMs: 50 })
      setTimeout(() => agent.disable(), 40)
      await expect(pending).rejects.toThrow(/disabled/)
    } finally {
      clearInterval(timer)
    }
  })
})

describe('describe(): a stable key per wiring record (tosijs#47)', () => {
  const rect = (el: Element) =>
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
      configurable: true,
    })
  const keyOf = (agent: any, id: string) =>
    agent.describe().wiring.find((r: any) => r.id === id)?.key

  test('every record carries a key, and keys are unique', async () => {
    tosi({ kAll: { a: 'x', b: 'y' } })
    await updates()
    const a = elements.input({ id: 'k-a' })
    const b = elements.input({ id: 'k-b' })
    const h = elements.h2({ id: 'k-h' }, 'Heading')
    document.body.append(a, b, h)
    bind(a, 'kAll.a', bindings.value)
    bind(b, 'kAll.b', bindings.value)
    rect(h)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring
    expect(wiring.length).toBeGreaterThanOrEqual(3)
    for (const r of wiring) expect(typeof r.key).toBe('string')
    expect(new Set(wiring.map((r) => r.key)).size).toBe(wiring.length)
    expect(agent.describe().version.capabilities).toContain('keys')
  })

  test('the key survives the INDEX moving — and a re-enabled surface', async () => {
    tosi({ kMove: { a: 'x', b: 'y' } })
    await updates()
    const target = elements.input({ id: 'k-target' })
    document.body.append(target)
    bind(target, 'kMove.a', bindings.value)
    await updates()
    let agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const before = agent.describe().wiring
    const key = before.find((r) => r.id === 'k-target')!.key
    const indexBefore = before.findIndex((r) => r.id === 'k-target')
    // something renders AHEAD of it: its index moves, its key must not
    const ahead = elements.input({ id: 'k-ahead' })
    document.body.prepend(ahead)
    bind(ahead, 'kMove.b', bindings.value)
    await updates()
    const after = agent.describe().wiring
    expect(after.findIndex((r) => r.id === 'k-target')).not.toBe(indexBefore)
    expect(after.find((r) => r.id === 'k-target')!.key).toBe(key)
    // a fresh surface (reconfigure) sees the same key
    agent = current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    })
    expect(keyOf(agent, 'k-target')).toBe(key)
  })

  test('a REPLACED element gets a new key, even with the same id and binding', async () => {
    tosi({ kRep: { a: 'x' } })
    await updates()
    const first = elements.input({ id: 'k-rep' })
    document.body.append(first)
    bind(first, 'kRep.a', bindings.value)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const k1 = keyOf(agent, 'k-rep')
    first.remove()
    const second = elements.input({ id: 'k-rep' })
    document.body.append(second)
    bind(second, 'kRep.a', bindings.value)
    await updates()
    const k2 = keyOf(agent, 'k-rep')
    expect(k2).toBeDefined()
    expect(k2).not.toBe(k1)
  })

  test('an element RE-POINTED at other paths gets a new key — a key never follows an element to different data', async () => {
    tosi({ kRow: { items: [{ name: 'one' }, { name: 'two' }] } })
    await updates()
    const row = elements.span({ id: 'k-row' })
    document.body.append(row)
    bind(row, 'kRow.items[0].name', bindings.text)
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const k1 = keyOf(agent, 'k-row')
    expect(keyOf(agent, 'k-row')).toBe(k1) // stable while nothing changes
    // the same element, re-pointed at another item by rewriting its binding
    // path in place. ListBinding replaces rows rather than doing this; the
    // test pins the defence for anything that does
    const { getElementBindings } = await import('./metadata')
    const { dataBindings } = getElementBindings(row) as any
    dataBindings[0].path = 'kRow.items[1].name'
    const k2 = keyOf(agent, 'k-row')
    expect(k2).not.toBe(k1)
    expect(keyOf(agent, 'k-row')).toBe(k2) // and stable again after
  })
})

describe('describe(): bounds are finite numbers or absent (tosijs #2755)', () => {
  test('a shim that returns non-numeric geometry yields no bounds, never NaN or a string', async () => {
    tosi({ fin: { a: 'x', b: 'y' } })
    await updates()
    const bad = elements.input({ id: 'fin-bad' })
    const good = elements.input({ id: 'fin-good' })
    const scrolled = elements.div({ id: 'fin-scroll' })
    const inner = elements.input({ id: 'fin-inner' })
    scrolled.append(inner)
    document.body.append(bad, good, scrolled)
    bind(bad, 'fin.a', bindings.value)
    bind(good, 'fin.b', bindings.value)
    bind(inner, 'fin.a', bindings.value)
    Object.defineProperty(bad, 'getBoundingClientRect', {
      value: () => ({ x: undefined, y: '10', width: NaN, height: Infinity }),
      configurable: true,
    })
    for (const el of [good, inner]) {
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ x: 5, y: 5, width: 100, height: 20 }),
        configurable: true,
      })
    }
    // a custom scroll position that is not a number
    Object.defineProperty(scrolled, 'scrollLeft', {
      value: 'wide',
      configurable: true,
    })
    await updates()
    const agent = (current = enableAgentInterface({
      quiet: true,
      global: false,
      expose: 'all',
    }))
    const wiring = agent.describe().wiring
    const byId = (id: string) => wiring.find((r) => r.id === id)
    expect(byId('fin-bad')).toBeDefined() // still on the map
    expect(byId('fin-bad')!.bounds).toBeUndefined() // just not measured
    for (const r of wiring) {
      if (r.bounds == null) continue
      for (const v of Object.values(r.bounds)) {
        expect(typeof v).toBe('number')
        expect(Number.isFinite(v)).toBe(true)
      }
    }
    expect(byId('fin-good')!.bounds).toEqual({
      x: 5,
      y: 5,
      width: 100,
      height: 20,
    })
    expect(byId('fin-inner')!.bounds).toBeDefined()
  })
})

test('settled(): a short timeout with the DEFAULT quiet window resolves instead of rejecting', async () => {
  const agent = (current = enableAgentInterface({
    quiet: true,
    global: false,
    expose: 'all',
  }))
  const r = await agent.settled({ timeout: 40 })
  expect(r.quietMs).toBe(20) // the default shrank to fit
  expect(typeof r.settled).toBe('boolean')
})

test('a virtual-list row keeps its element and key while on screen; scrolled out and back, it is a fresh clone with a new key (tosijs#47)', async () => {
  /*
   * How virtual lists work (owner, 2026-10-04, and list-binding.ts's removal
   * phase): rows that stay in the visible slice keep their elements — nothing
   * is rebuilt needlessly. A row that leaves the slice is removed and its
   * cache entry dropped; a row that enters is CLONED fresh from the template,
   * which is faster than cleaning up and reusing another row. So a row's key
   * lasts while it stays on screen.
   */
  const { ListBinding } = await import('./list-binding')
  const items = Array.from({ length: 100 }, (_, i) => ({
    id: i,
    label: `R${i}`,
  }))
  tosi({ kVirt: { items } })
  await updates()
  const proxied = xin['kVirt.items'] as any[]
  const container = elements.div(
    elements.template(elements.div({ class: 'krow', bindText: '^.label' }))
  )
  for (const [k, v] of [
    ['offsetWidth', 400],
    ['offsetHeight', 300],
    ['scrollTop', 0],
  ] as const) {
    Object.defineProperty(container, k, {
      value: v,
      writable: true,
      configurable: true,
    })
  }
  document.body.append(container)
  const lb = new ListBinding(container, proxied, {
    idPath: 'id',
    virtual: { height: 30 },
  })
  lb.update(proxied)
  await updates()
  const rowFor = (label: string) =>
    Array.from(container.querySelectorAll('.krow')).find(
      (el) => el.textContent === label
    ) as HTMLElement | undefined
  const agent = (current = enableAgentInterface({
    quiet: true,
    global: false,
    expose: 'all',
  }))
  const keyOf = (el: HTMLElement) => {
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ x: 0, y: 0, width: 200, height: 30 }),
      configurable: true,
    })
    el.id = `k-virt-${el.textContent}`
    return agent.describe().wiring.find((r) => r.id === el.id)?.key
  }

  const r5 = rowFor('R5')!
  const r5Key = keyOf(r5)
  expect(r5Key).toBeDefined()

  // a small scroll that keeps R5 on screen: same element, same key
  container.scrollTop = 60
  lb.update(proxied, true)
  expect(rowFor('R5')).toBe(r5)
  expect(keyOf(r5)).toBe(r5Key)

  // scroll far away: R5 is removed
  container.scrollTop = 2400
  lb.update(proxied, true)
  expect(r5.isConnected).toBe(false)
  expect(rowFor('R5')).toBeUndefined()

  // and back: a FRESH clone (not the old element), so a new key
  container.scrollTop = 0
  lb.update(proxied, true)
  const again = rowFor('R5')!
  expect(again).toBeDefined()
  expect(again).not.toBe(r5)
  expect(keyOf(again)).not.toBe(r5Key)
})

describe('what the reverted 1.10.14 canonicaliser let through stays refused (review B1, B2)', () => {
  /*
   * 1.10.14's first cut resolved every spelling of a path to one canonical
   * string before the gates compared strings (#4312). Its pre-release review
   * (`reviews/1.10.14-pre-release.md`) found two regressions and it was
   * reverted before the tag. These pin the 1.10.13 behaviour it broke. Each
   * test fails against the canonicaliser (de53398d).
   *
   * B1: a key holding `]` was respelt `[=key]`, which the engine re-parses as
   * two segments, so a path the engine refuses became a valid path one level
   * deeper, past the action guard and both kinds of contract.
   * B2: manifest actions were filed under a spelling worked out once, while a
   * query was resolved against live state, so a late idPath moved the query
   * off what was on file. (Its two secret-path tests went with path-learned
   * secrecy in 1.11.0.)
   */
  const { div, span, input, template } = elements

  test('B1: a key holding "][=" does not reach a declared action', async () => {
    const { b1a } = tosi({ b1a: { cart: { checkout: () => 'ok' } } })
    await updates()
    const agent = (current = enableAgentInterface({
      expose: { roots: ['b1a'], actions: ['b1a.cart.checkout'], write: true },
    }))
    expect(() => agent.write('b1a.cart][=checkout', 'pwned')).toThrow()
    expect(typeof b1a.cart.checkout.value).toBe('function')
  })

  test('B1: a key holding "][=" does not skip an inline contract', async () => {
    const { b1b } = tosi({ b1b: { gate: { level: 3 } } })
    await updates()
    document.body.append(
      input({
        type: 'number',
        bindValue: 'b1b.gate.level',
        contract: { type: 'integer' },
      } as any)
    )
    await updates()
    const agent = (current = enableAgentInterface({
      expose: { roots: ['b1b'], write: true },
    }))
    expect(() => agent.write('b1b.gate][=level', 'seven')).toThrow()
    expect(b1b.gate.level.value).toBe(3)
  })

  test('B1: a key holding "][=" does not wipe a declared action by writing its ancestor', async () => {
    const { b1c } = tosi({ b1c: { a: { b: { checkout: () => 'ok' } } } })
    await updates()
    const agent = (current = enableAgentInterface({
      expose: { roots: ['b1c'], actions: ['b1c.a.b.checkout'], write: true },
    }))
    expect(() => agent.write('b1c.a][=b', {})).toThrow()
    expect(typeof b1c.a.b.checkout.value).toBe('function')
  })

  test('B2: an action declared by index stays an action after an idPath list mounts', async () => {
    const { b2c } = tosi({
      b2c: { rows: [{ id: 'r1', label: 'a', go: () => 'went' }] },
    })
    await updates()
    const agent = (current = enableAgentInterface({
      expose: { roots: ['b2c'], actions: ['b2c.rows[0].go'], write: true },
    }))
    document.body.append(
      div(
        { bindList: { value: 'b2c.rows', idPath: 'id' } },
        template(span({ bindText: '^.label' }))
      )
    )
    await updates()
    expect(() => agent.write('b2c.rows[0].go', 'x')).toThrow()
    expect(typeof (b2c.rows as any)[0].go.value).toBe('function')
  })
})

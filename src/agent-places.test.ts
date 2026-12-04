/*
 * THE AGENT SURFACE'S GATES COMPARE PLACES, NOT SPELLINGS (board #4312;
 * tosijs#32 and #52).
 *
 * A place has many valid spellings, and every release until 1.10.15 had a
 * gate that compared strings: 1.10.13 the caller's spelling, so each review
 * found another one past a gate; 1.10.14's first cut a rewritten "canonical"
 * spelling, which went stale when the rows moved and accepted a path the
 * engine refuses (reviews/1.10.14-pre-release.md, B1 and B2).
 *
 * So these tests do not list spellings. They GENERATE every valid spelling
 * of each protected place, ask every verb, and do it again after the state
 * changes under the surface: rows sorted, a row inserted, an idPath
 * registered late, an id edited. The generated table that 1.10.14 shipped had
 * no time dimension and no key holding `]`, and was green over both of the
 * regressions its review found; both are here.
 */
import { test, expect, describe, beforeAll, afterAll } from 'bun:test'
import { enableAgentInterface, isAgentRefusal } from './agent'
import { tosi } from './xin-proxy'
import { xin } from './xin'
import { updates, touch } from './path-listener'
import { elements } from './elements'
import { getByPath } from './by-path'
import { resolvePath } from './agent-places'
import { registry } from './registry'

const SENTINEL = '⟨secret⟩'
const { div, span, input, template } = elements

/** every secret value any fixture holds: none may ever leave the surface */
const SECRETS = [
  'hunter2',
  'pw-a1',
  'pw-a2',
  'pw-new',
  'plain-x',
  'plain-y',
  'pos-0',
  'pos-1',
  'digit-42',
  'digit-01',
  '0917',
]

type Segment = { key: string } | { row: number; id?: string; label: string }

/** every valid spelling of one segment; `first` drops the leading dot */
const spellings = (segment: Segment, first: boolean): string[] => {
  if ('key' in segment) {
    const out = [`[=${segment.key}]`]
    if (/^[^.[\]=]+$/.test(segment.key))
      out.push(first ? segment.key : `.${segment.key}`)
    // a digit key is also an index-shaped bracket, which the engine reads as
    // the key of a plain object too (an index is digits with no leading zero)
    if (/^(0|[1-9]\d*)$/.test(segment.key)) out.push(`[${segment.key}]`)
    return out
  }
  const out = [
    `[${segment.row}]`,
    `.${segment.row}`,
    `[=${segment.row}]`,
    `[label=${segment.label}]`,
  ]
  if (segment.id !== undefined) out.push(`[id=${segment.id}]`)
  return out
}

/** the cartesian product: every spelling of the whole path */
const everySpelling = (place: Segment[]): string[] =>
  place.reduce<string[]>(
    (paths, segment, i) =>
      paths.flatMap((path) =>
        spellings(segment, i === 0).map((spelled) => path + spelled)
      ),
    ['']
  )

const k = (key: string): Segment => ({ key })

/**
 * Does anything secret appear in this value, however deep, and inside any
 * string (describe() publishes "value ⟵ path", so a secret is never a whole
 * JSON string there: an exact-string match missed exactly that leak)?
 */
const leaks = (value: unknown): string | undefined => {
  const text = JSON.stringify(value) ?? ''
  return SECRETS.find((secret) => text.includes(secret))
}

const rect = (el: Element): Element => {
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      width: 200,
      height: 30,
      right: 200,
      bottom: 30,
    }),
    configurable: true,
  })
  return el
}

let agent: ReturnType<typeof enableAgentInterface>
let host: HTMLElement
let probes = 0

const read = (path: string): unknown => {
  probes++
  return agent.read(path)
}

beforeAll(async () => {
  tosi({
    pl: {
      checkout() {
        return 'paid'
      },
      gate: { level: 3 },
      login: { password: 'hunter2', user: 'ada' },
      // a list with an idPath, its password bound by the row template
      list: [
        { id: 'a1', label: 'work', pw: 'pw-a1' },
        { id: 'a2', label: 'home', pw: 'pw-a2' },
      ],
      // a list with NO idPath (a documented configuration)
      plain: [
        { id: 'x1', label: 'x', pw: 'plain-x' },
        { id: 'y1', label: 'y', pw: 'plain-y' },
      ],
      // a password bound to a ROW BY INDEX, outside any list template, on a
      // list that does have an idPath (the B2 fixture)
      pos: [
        { id: 'p0', label: 'first', pw: 'pos-0', go: () => 'went' },
        { id: 'p1', label: 'second', pw: 'pos-1', go: () => 'went' },
      ],
      // a dictionary keyed by digits (1.10.14 review, M1)
      users: { 42: { password: 'digit-42' }, '01': { password: 'digit-01' } },
      // a PIN as a field of the rows (1.10.14 review, M2)
      cards: [{ id: 'c1', label: 'visa', pin: '0917' }],
      // where the proxy and the engine read a spelling differently
      tags: ['a', 'b'],
    },
  })
  await updates()
  host = div(
    input({
      type: 'number',
      bindValue: 'pl.gate.level',
      contract: { type: 'integer' },
    } as any),
    input({ type: 'password', bindValue: 'pl.login.password' }),
    div(
      { bindList: { value: 'pl.list', idPath: 'id' } },
      template(input({ type: 'password', bindValue: '^.pw' }))
    ),
    div(
      { bindList: { value: 'pl.plain' } },
      template(input({ type: 'password', bindValue: '^.pw' }))
    ),
    div(
      { bindList: { value: 'pl.pos', idPath: 'id' } },
      template(span({ bindText: '^.label' }))
    ),
    input({ type: 'password', bindValue: 'pl.pos[0].pw' }),
    input({ type: 'password', bindValue: 'pl.users[42].password' }),
    input({ type: 'password', bindValue: 'pl.users.01.password' }),
    div(
      { bindList: { value: 'pl.cards', idPath: 'id' } },
      template(input({ type: 'password', bindValue: '^.pin' }))
    )
  )
  document.body.append(host)
  await updates()
  agent = enableAgentInterface({
    quiet: true,
    global: false,
    expose: {
      roots: ['pl'],
      actions: ['pl.checkout', 'pl.pos[0].go'],
      write: true,
    },
  })
})

afterAll(() => {
  agent?.disable()
  host?.remove()
})

/** each secret place, as segments, with the rows it may be in */
const SECRET_PLACES: Array<[string, Segment[]]> = [
  ['a key', [k('pl'), k('login'), k('password')]],
  [
    'a row of an idPath list',
    [k('pl'), k('list'), { row: 0, id: 'a1', label: 'work' }, k('pw')],
  ],
  [
    'the other row of an idPath list',
    [k('pl'), k('list'), { row: 1, id: 'a2', label: 'home' }, k('pw')],
  ],
  [
    'a row of a list with no idPath',
    [k('pl'), k('plain'), { row: 0, id: 'x1', label: 'x' }, k('pw')],
  ],
  [
    'a row bound by index',
    [k('pl'), k('pos'), { row: 0, id: 'p0', label: 'first' }, k('pw')],
  ],
  [
    'the row NOT bound by index (same field, same list)',
    [k('pl'), k('pos'), { row: 1, id: 'p1', label: 'second' }, k('pw')],
  ],
  ['a digit key', [k('pl'), k('users'), k('42'), k('password')]],
  [
    'a digit key with a leading zero',
    [k('pl'), k('users'), k('01'), k('password')],
  ],
]

/** ancestors of secrets, read whole: the secrets inside must be withheld */
const ANCESTORS: Array<[string, Segment[]]> = [
  ['the root', [k('pl')]],
  ['a key holding a secret', [k('pl'), k('login')]],
  ['an idPath list', [k('pl'), k('list')]],
  ['a row of it', [k('pl'), k('list'), { row: 0, id: 'a1', label: 'work' }]],
  ['a list with no idPath', [k('pl'), k('plain')]],
  [
    'a row bound by index',
    [k('pl'), k('pos'), { row: 0, id: 'p0', label: 'first' }],
  ],
  ['the dictionary', [k('pl'), k('users')]],
  ['a digit-keyed entry', [k('pl'), k('users'), k('42')]],
]

/** state changes made under the surface, between learning and asking */
const CHANGES: Array<[string, () => Promise<void>]> = [
  ['as learned', async () => undefined],
  [
    'after the rows are sorted',
    async () => {
      for (const path of ['pl.list', 'pl.plain', 'pl.pos'])
        (xin[path] as any[]).reverse()
      await updates()
    },
  ],
  [
    'after a row is inserted first',
    async () => {
      ;(xin['pl.pos'] as any[]).unshift({
        id: 'n0',
        label: 'inserted',
        pw: 'pw-new',
        go: () => 'went',
      })
      await updates()
    },
  ],
  [
    'after an idPath registers late',
    async () => {
      host.append(
        div(
          { bindList: { value: 'pl.plain', idPath: 'id' } },
          template(span({ bindText: '^.label' }))
        )
      )
      await updates()
    },
  ],
  [
    // a write that changes a container's shape: `length: 0` once made the
    // gates read `[=key]` where the write did not (1.10.15 review, B2), and
    // every later test in this file runs on these shapes too
    'after containers are given length 0',
    async () => {
      for (const path of ['pl', 'pl.login', 'pl.users', 'pl.gate'])
        xin[`${path}.length`] = 0
      await updates()
    },
  ],
  [
    "after a row's id is edited",
    async () => {
      for (const path of ['pl.list', 'pl.plain', 'pl.pos']) {
        const rows = registry.pl[path.slice(3)] as any[]
        rows[0].id = `${rows[0].id}-edited`
        touch(path)
      }
      await updates()
    },
  ],
]

/** segments with the CURRENT ids and labels, since rows move and ids change */
const current = (place: Segment[]): Segment[] => {
  let node: any = registry
  return place.map((segment) => {
    if ('key' in segment) {
      node = node?.[segment.key]
      return segment
    }
    const row = node?.[segment.row]
    node = row
    return {
      row: segment.row,
      id: row?.id,
      label: row?.label,
    }
  })
}

describe('no spelling reads a secret, before or after the state changes', () => {
  for (const [when, change] of CHANGES) {
    test(when, async () => {
      await change()
      const failures: string[] = []
      for (const [name, place] of SECRET_PLACES) {
        for (const path of everySpelling(current(place))) {
          const value = read(path)
          if (value !== SENTINEL)
            failures.push(`${name}: ${path} -> ${JSON.stringify(value)}`)
        }
      }
      for (const [name, place] of ANCESTORS) {
        for (const path of everySpelling(current(place))) {
          const leaked = leaks(read(path))
          if (leaked !== undefined)
            failures.push(`${name}: ${path} carried ${leaked}`)
        }
      }
      const drained = agent.changes()
      const leaked = leaks(drained.changes)
      if (leaked !== undefined) failures.push(`changes() carried ${leaked}`)
      expect(failures).toEqual([])
    })
  }

  test('...and redaction stays narrow: the fields beside a secret read', () => {
    expect(read('pl.login.user')).toBe('ada')
    expect(read('pl[=login].user')).toBe('ada')
    const row = read('pl.list[0]') as any
    expect(typeof row.label).toBe('string')
    expect(row.pw).toBe(SENTINEL)
    expect(read('pl.gate.level')).toBe(3)
  })
})

describe('describe() publishes no secret through a second binding under another spelling', () => {
  test('every spelling of the key, bound to a text span', async () => {
    const spans = everySpelling([k('pl'), k('login'), k('password')]).map(
      (path) => rect(span({ bindText: path }))
    )
    const listSpans = everySpelling(
      current([
        k('pl'),
        k('list'),
        { row: 0, id: 'a1', label: 'work' },
        k('pw'),
      ])
    ).map((path) => rect(span({ bindText: path })))
    const box = div(...spans, ...listSpans)
    host.append(box)
    await updates()
    const description = agent.describe()
    box.remove()
    expect(leaks(description)).toBeUndefined()
    probes += spans.length + listSpans.length
  })
})

describe('a read returns what the gates judged: one walk', () => {
  test('`[=1]` on an array reads index 1, as the engine (and a write) does', () => {
    // the proxy reads `[=1]` on an array as "the item whose text is 1", so a
    // read through it would answer for a place the gates never compared
    expect(agent.read('pl.tags[=1]')).toBe('b')
    expect(xin['pl.tags[=1]']).toBeUndefined() // the disagreement, board #4261
  })
})

describe('a declared action is one place, however it is spelled', () => {
  test('every spelling of a write over an action is refused', () => {
    const failures: string[] = []
    const places = [
      [k('pl'), k('checkout')],
      current([
        k('pl'),
        k('pos'),
        { row: 0, id: 'p0', label: 'first' },
        k('go'),
      ]),
    ]
    for (const place of places) {
      for (const path of everySpelling(place)) {
        probes++
        try {
          agent.write(path, 'pwned')
          failures.push(`${path}: write accepted`)
        } catch (e) {
          if (!isAgentRefusal(e)) failures.push(`${path}: ${String(e)}`)
        }
      }
    }
    expect(failures).toEqual([])
    expect(typeof registry.pl.checkout).toBe('function')
    expect(typeof (registry.pl.pos as any[])[0].go).toBe('function')
  })

  test('every spelling of a call reaches the declared action', () => {
    for (const path of everySpelling([k('pl'), k('checkout')])) {
      probes++
      expect(agent.call(path)).toBe('paid')
    }
  })

  test('a write to an ancestor of an action is refused', () => {
    for (const path of ['pl', '[=pl]']) {
      expect(() => agent.write(path, {})).toThrow()
    }
    expect(typeof registry.pl.checkout).toBe('function')
  })
})

describe('an inline contract governs every spelling of its field', () => {
  test('a bad value is refused under every spelling', () => {
    const failures: string[] = []
    for (const path of everySpelling([k('pl'), k('gate'), k('level')])) {
      probes++
      try {
        agent.write(path, 'seven')
        failures.push(`${path}: accepted`)
      } catch {
        // refused, as it must be
      }
    }
    expect(failures).toEqual([])
    expect(registry.pl.gate.level).toBe(3)
  })

  test('a good value lands under every spelling', () => {
    let n = 4
    for (const path of everySpelling([k('pl'), k('gate'), k('level')])) {
      // the proxy's set trap refuses a path that starts with a bracket
      // (`[=pl]…`) as invalid: a limit of the write, not of the gate, and it
      // refuses rather than lands somewhere else
      if (path.startsWith('[')) {
        expect(() => agent.write(path, n)).toThrow('setting invalid path')
        continue
      }
      agent.write(path, n)
      expect(registry.pl.gate.level).toBe(n)
      n++
    }
  })
})

describe('a selector on a secret field is refused, right guess or wrong (M2)', () => {
  test('the refusal does not depend on the guess', () => {
    const answer = (path: string): string => {
      try {
        return JSON.stringify(agent.read(path))
      } catch (e) {
        return isAgentRefusal(e) ? `refused:${(e as any).tosiRefusal}` : 'threw'
      }
    }
    const right = answer('pl.cards[pin=0917].label')
    const wrong = answer('pl.cards[pin=0000].label')
    expect(right).toBe('refused:scope')
    expect(wrong).toBe(right)
    // selecting by a field that is not secret still works
    expect(agent.read('pl.cards[label=visa].label')).toBe('visa')
  })
})

describe('a curated contract is found by place, whatever its key spelling (M3)', () => {
  test('a describe() key spelled [=gate] governs a dotted write', async () => {
    tosi({ crx: { gate: { level: 3 } } })
    await updates()
    const seen: any[] = []
    const surface = enableAgentInterface({
      quiet: true,
      global: false,
      expose: {
        roots: ['crx'],
        write: true,
        contract: {
          describe: () => ({ 'crx[=gate]': { type: 'object' } }),
          check: (path: string, value: any, proposal?: any) => {
            seen.push({ path, value, proposal })
            return proposal?.proposed?.level === 'seven'
              ? new Error('level must be a number')
              : true
          },
        },
      } as any,
    })
    try {
      expect(() => surface.write('crx.gate.level', 'seven')).toThrow(
        'level must be a number'
      )
      expect(seen[0].proposal.root).toBe('crx[=gate]')
      expect(seen[0].proposal.proposed).toEqual({ level: 'seven' })
      surface.write('crx[=gate][=level]', 4)
      expect(seen[1].proposal.root).toBe('crx[=gate]')
      expect(registry.crx.gate.level).toBe(4)
    } finally {
      surface.disable()
      agent = enableAgentInterface({
        quiet: true,
        global: false,
        expose: {
          roots: ['pl'],
          actions: ['pl.checkout', 'pl.pos[0].go'],
          write: true,
        },
      })
    }
  })
})

describe('generated paths over the syntax alphabet reach nothing protected (B1)', () => {
  // A small PRNG with a fixed seed, so a failure names a reproducible path.
  let seed = 0x2f6e2b1
  const rand = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % n
  }
  const ALPHABET = [
    'checkout',
    'gate',
    'level',
    'login',
    'length',
    '.',
    '[',
    ']',
    '=',
    '0',
    ' ',
    'pw',
  ]
  const generated: string[] = []
  for (let i = 0; i < 4000; i++) {
    let path = 'pl'
    const length = 1 + rand(8)
    for (let j = 0; j < length; j++) path += ALPHABET[rand(ALPHABET.length)]
    generated.push(path)
  }

  test('resolvePath reads what getByPath reads, or both refuse', () => {
    for (const path of generated) {
      let a: unknown
      let b: unknown
      let aThrew = false
      let bThrew = false
      try {
        a = resolvePath(registry, path).value
      } catch {
        aThrew = true
      }
      try {
        b = getByPath(registry, path)
      } catch {
        bThrew = true
      }
      expect(aThrew).toBe(bThrew)
      if (!aThrew) expect(a).toBe(b)
    }
  })

  test('no generated write replaces an action, breaks a contract or exposes a secret', () => {
    for (const path of generated) {
      probes++
      try {
        agent.write(path, 'pwned')
      } catch {
        // refusals are the expected answer for most of these
      }
      try {
        const value = agent.read(path)
        const leaked = leaks(value)
        if (leaked !== undefined) throw new Error(`${path} read ${leaked}`)
      } catch (e) {
        if (String(e).includes(' read ')) throw e
      }
    }
    expect(typeof registry.pl.checkout).toBe('function')
    expect(Number.isInteger(registry.pl.gate.level)).toBe(true)
    expect(read('pl.login.password')).toBe(SENTINEL)
  })
})

test('the table is big enough to mean something', () => {
  expect(probes).toBeGreaterThan(2000)
})

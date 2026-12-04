import { test, expect, describe } from 'bun:test'
import { getByPath, setByPath, deleteByPath, pathParts } from './by-path'
import { resolvePath } from './agent-places'
import { TosiObject } from './xin-types'
import { tosi } from './xin-proxy'
import { xin } from './xin'

const obj = {
  foo: 17,
  bar: {
    baz: 'lurman',
  },
  movies: ['strictly ballroom', 'romeo+juliet'],
  movieObjs: [
    {
      id: 17,
      name: 'strictly ballroom',
      reviews: {
        rottenTomatoes: 88,
        metaCritic: 72,
      },
    },
    {
      id: 123,
      name: 'romeo+juliet',
      reviews: {
        rottenTomatoes: 73,
        metaCritic: 60,
      },
    },
  ],
} as TosiObject

test('getByPath works', () => {
  expect(getByPath(obj, '')).toBe(obj)
  expect(getByPath(obj, 'foo')).toBe(17)
  expect(getByPath(obj, '[=foo]')).toBe(17)
  expect(getByPath(obj, 'bar.baz')).toBe(obj.bar.baz)
  expect(getByPath(obj, 'movies')).toBe(obj.movies)
  expect(getByPath(obj, 'movies[0]')).toBe(obj.movies[0])
  expect(getByPath(obj, 'movieObjs[0]')).toBe(obj.movieObjs[0])
  expect(getByPath(obj, 'movieObjs[id=123]')).toBe(obj.movieObjs[1])
  expect(getByPath(obj, 'movieObjs[reviews.metaCritic=72]')).toBe(
    obj.movieObjs[0]
  )
})

test('setByPath works', () => {
  setByPath(obj, 'foo', -11)
  expect(obj.foo).toBe(-11)
  setByPath(obj, 'bar.baz', 'luhrman')
  expect(obj.bar.baz).toBe('luhrman')
  ;(getByPath(obj, 'movies') as any[]).push('TBD')
  expect(obj.movies.length).toBe(3)
  setByPath(obj, 'movies[2]', 'moulin rouge')
  expect(getByPath(obj, 'movies[2]')).toBe('moulin rouge')
  ;(getByPath(obj, 'movieObjs') as any[]).push({
    id: 666,
    name: 'moulin rouge',
  })
  expect(getByPath(obj, 'movieObjs[2].name')).toBe('moulin rouge')
  expect(getByPath(obj, 'movieObjs[id=666].name')).toBe('moulin rouge')
  setByPath(obj, 'movieObjs[id=666].reviews', {
    metaCritic: 66,
    rottenTomatoes: 75,
  })
  expect(getByPath(obj, 'movieObjs[reviews.metaCritic=66].name')).toBe(
    'moulin rouge'
  )
})

test('setByPath does not change values that do not need changing', () => {
  expect(setByPath(obj, 'foo', 1000)).toBe(true)
  expect(setByPath(obj, 'foo', 1000)).toBe(false)
  expect(setByPath(obj, 'foo', '1000')).toBe(true)
  const newObj = { hello: 'world' }
  expect(setByPath(obj, 'newObj', newObj)).toBe(true)
  newObj.hello = 'out of sight'
  expect(setByPath(obj, 'newObj', newObj)).toBe(false)
})

test('setByPath adds properties to objects if needed', () => {
  setByPath(obj, 'pi', Math.PI)
  expect(obj.pi).toBe(Math.PI)
  setByPath(obj, 'deep.down.there', true)
  expect(obj.deep.down.there).toBe(true)
  setByPath(obj, 'deep.space', ' ')
  expect(obj.deep.space).toBe(' ')
  setByPath(obj, 'deep', {})
  expect(obj.deep.space).toBe(undefined)
})

test('id-path edge cases, including deleteByPath', () => {
  const romeoPlusJuliet = getByPath(obj, 'movieObjs[id=17]')
  expect(romeoPlusJuliet).toBe(obj.movieObjs[0])
  expect(getByPath(obj, 'movieObjs[reviews.rottenTomatoes=73]')).toBe(
    obj.movieObjs[1]
  )
  deleteByPath(obj, 'movieObjs[reviews.metaCritic=72]')
  expect(getByPath(obj, 'movieObjs[id=17]')).toBe(undefined)
  expect(getByPath(obj, 'movieObjs[0].id')).toBe(123)
  try {
    setByPath(obj, 'movieObjects[id=11111]', {})
  } catch (e) {
    expect(!!e).toBe(true)
  }
  setByPath(obj, 'movieObjs[id=777]', {
    id: 777,
    name: 'australia',
  })
  expect(obj.movieObjs.length).toBe(3)
  setByPath(obj, 'movieObjs[id=17]', romeoPlusJuliet)
  expect(obj.movieObjs[3]).toBe(romeoPlusJuliet)
  setByPath(obj, 'movieObjs[id=777].reviews', {
    metaCritic: 53,
  })
  expect(getByPath(obj, 'movieObjs[id=777].reviews.metaCritic')).toBe(53)
  expect(getByPath(obj, 'movieObjs[id=777].name')).toBe('australia')

  setByPath(obj, 'movieObjs[id=777]', {})
  expect(getByPath(obj, 'movieObjs[id=777].name')).toBe(undefined)
})

test('pathParts handles various path formats', () => {
  expect(pathParts('')).toEqual([])
  expect(pathParts('foo')).toEqual([['foo']])
  expect(pathParts('foo.bar')).toEqual([['foo', 'bar']])
  expect(pathParts('arr[0]')).toEqual([['arr'], '0'])
  expect(pathParts('arr[0].prop')).toEqual([['arr'], '0', ['prop']])
  expect(pathParts('[id=123]')).toEqual(['id=123'])
  expect(pathParts('list[id=abc].name')).toEqual([['list'], 'id=abc', ['name']])
})

test('pathParts handles already-parsed arrays', () => {
  const parts = [['foo'], 'bar']
  expect(pathParts(parts)).toBe(parts)
})

test('setByPath throws on empty path', () => {
  expect(() => setByPath({}, '', 'value')).toThrow(
    'setByPath cannot be used to set the root object'
  )
})

test('setByPath with array index on existing array', () => {
  const testObj = { foo: [{ bar: 'old' }] } as TosiObject
  setByPath(testObj, 'foo[0].bar', 'new')
  expect(testObj.foo[0].bar).toBe('new')
})

test('setByPath handles =key syntax for object properties', () => {
  const testObj = { prop: 'value' } as TosiObject
  setByPath(testObj, '[=prop]', 'newValue')
  expect(testObj.prop).toBe('newValue')
})

test('getByPath handles empty array with = syntax', () => {
  const testObj = { arr: [] as any[] } as TosiObject
  expect(getByPath(testObj, 'arr[=0]')).toBe(undefined)
})

test('getByPath returns undefined for non-existent nested paths', () => {
  const testObj = { a: { b: 1 } } as TosiObject
  expect(getByPath(testObj, 'a.b.c.d')).toBe(undefined)
  expect(getByPath(testObj, 'x.y.z')).toBe(undefined)
})

test('deleteByPath does nothing for non-existent paths', () => {
  const testObj = { foo: 'bar' } as TosiObject
  // Should not throw
  deleteByPath(testObj, 'nonexistent')
  expect(testObj.foo).toBe('bar')
})

test('setByPath returns false when deleting non-existent property', () => {
  const testObj = { foo: 'bar' } as TosiObject
  // Deleting non-existent key returns false
  expect(setByPath(testObj, 'baz.qux', {})).toBe(true)
  // Property should be created
  expect(testObj.baz.qux).toEqual({})
})

test('setByPath with array index creates intermediate arrays', () => {
  const testObj = {} as TosiObject
  setByPath(testObj, 'items[0]', 'first')
  expect(testObj.items[0]).toBe('first')
})

test('getByPath with id path handles values with = in them', () => {
  const testObj = {
    items: [
      { key: 'a=b', value: 1 },
      { key: 'c=d', value: 2 },
    ],
  } as TosiObject
  expect(getByPath(testObj, 'items[key=a=b]')).toEqual({ key: 'a=b', value: 1 })
})

test('id-path cache: out-of-band removal does not return a stale item', () => {
  const root = {
    arr: [
      { id: 1, v: 'one' },
      { id: 2, v: 'two' },
      { id: 3, v: 'three' },
    ],
  } as TosiObject
  // prime the cache
  expect((getByPath(root, 'arr[id=2]') as TosiObject).v).toBe('two')
  // remove id=2 outside setByPath (as a proxied splice would)
  root.arr.splice(1, 1)
  expect(getByPath(root, 'arr[id=2]')).toBeUndefined()
  expect((getByPath(root, 'arr[id=3]') as TosiObject).v).toBe('three')
})

test('id-path cache: out-of-band removal does not clobber the wrong item on write', () => {
  const root = {
    arr: [
      { id: 1, v: 'a' },
      { id: 2, v: 'b' },
      { id: 3, v: 'c' },
    ],
  } as TosiObject
  getByPath(root, 'arr[id=2]') // prime the cache
  root.arr.splice(1, 1)
  try {
    setByPath(root, 'arr[id=2].v', 'X')
  } catch (_e) {
    // a loud failure is acceptable; silently clobbering id=3 is not
  }
  expect(root.arr).toEqual([
    { id: 1, v: 'a' },
    { id: 3, v: 'c' },
  ])
})

test('deleting a nonexistent id is a no-op, not a splice at index 0', () => {
  const root = { arr: [{ id: 1 }, { id: 2 }] } as TosiObject
  getByPath(root, 'arr[id=1]') // prime the cache
  root.arr.splice(0, 1) // remove id=1 out of band
  deleteByPath(root, 'arr[id=1]')
  expect(root.arr).toEqual([{ id: 2 }])
})

// The prototype-segment guard (1.8.0 security pass) rewrote byKey's presence
// test from `=== undefined` to hasOwnProperty. That conflated "inherited, not
// ours" with "ours, but empty" — and the second is ordinary state.
describe('an own property holding undefined is empty, not a container', () => {
  test('a deep write lands under a TS placeholder', () => {
    const root = { app: { config: undefined } } as TosiObject
    setByPath(root, 'app.config.theme', 'dark')
    expect(getByPath(root, 'app.config.theme')).toBe('dark')
  })

  test('clear a subtree, then write into it again', () => {
    // the commoner trigger: assigning undefined WRITES an own undefined, so
    // the very next deep write used to throw a raw TypeError from internals
    const root = { app: { config: { theme: 'dark' } } } as TosiObject
    setByPath(root, 'app.config', undefined)
    setByPath(root, 'app.config.theme', 'light')
    expect(getByPath(root, 'app.config.theme')).toBe('light')
  })

  test('through the proxy, which is how an app actually hits it', () => {
    const { placeholderApp } = tosi({
      placeholderApp: { config: undefined as { theme?: string } | undefined },
    })
    xin['placeholderApp.config.theme'] = 'dark'
    expect(placeholderApp.config.theme.value).toBe('dark')
    xin['placeholderApp.config'] = undefined
    xin['placeholderApp.config.theme'] = 'light'
    expect(placeholderApp.config.theme.value).toBe('light')
  })

  test('an INHERITED member is still not a container to descend into', () => {
    // the distinction the guard exists for: `toString` reports as present via
    // the prototype, and writing through it would corrupt every object
    const root = { app: {} } as TosiObject
    setByPath(root, 'app.toString.x', 1)
    expect((root.app as TosiObject).toString).toEqual({ x: 1 })
    expect(({} as any).x).toBeUndefined()
  })

  test('and the prototype-segment guard still refuses', () => {
    expect(() =>
      setByPath({ a: {} } as TosiObject, 'a.__proto__.x', 1)
    ).toThrow(/unsafe path segment/)
    expect(({} as any).x).toBeUndefined()
  })
})

describe('the prototype guard covers EVERY segment syntax', () => {
  /*
   * The guard sat in byKey, so it covered dotted keys only. `[=key]` is the
   * same key access spelled differently, and it went unguarded from 1.8.0 to
   * 1.10.9: `x[=constructor].y` wrote onto Object and `x[=__proto__] = {...}`
   * swapped a prototype, through agent.write, share and sync. The table is
   * every syntax pathParts emits, against every forbidden name, descending and
   * at the leaf; a new syntax belongs in KINDS and in the table.
   */
  const KINDS = ['keys', 'index', 'key', 'idPath'] as const
  const kindOf = (part: string | string[]): (typeof KINDS)[number] =>
    Array.isArray(part)
      ? 'keys'
      : part.startsWith('=')
      ? 'key'
      : part.includes('=')
      ? 'idPath'
      : 'index'

  test('pathParts emits exactly these syntaxes', () => {
    const parts = pathParts('a.b[0][=k][id=1].c')
    expect([...new Set(parts.map(kindOf))].sort()).toEqual([...KINDS].sort())
  })

  const descend = (name: string) => [`r.${name}.x`, `r[=${name}].x`]
  const leaf = (name: string) => [`r.${name}`, `r[=${name}]`]
  for (const name of ['__proto__', 'constructor', 'prototype']) {
    for (const path of descend(name)) {
      test(`setByPath refuses to descend through ${path}`, () => {
        const root = { r: { list: [] } } as TosiObject
        expect(() => setByPath(root, path, 'H')).toThrow(/unsafe path segment/)
        expect((Object as any).x).toBeUndefined()
        expect(({} as any).x).toBeUndefined()
      })
    }
    test(`an [idPath=value] idPath may not name ${name}`, () => {
      const root = { r: [{ id: 1 }] } as TosiObject
      expect(() => setByPath(root, `r[${name}=1].x`, 'H')).toThrow(
        /unsafe path segment/
      )
    })
  }

  test('at the leaf only __proto__ is refused, in either spelling', () => {
    for (const path of leaf('__proto__')) {
      const root = { r: {} } as TosiObject
      expect(() => setByPath(root, path, { isAdmin: true })).toThrow(
        /unsafe path segment/
      )
      expect((root.r as any).isAdmin).toBeUndefined()
    }
    // constructor/prototype are ordinary data keys when merely assigned
    for (const name of ['constructor', 'prototype'])
      for (const path of leaf(name)) {
        const root = { r: {} } as TosiObject
        setByPath(root, path, 'data')
        expect(Object.getOwnPropertyDescriptor(root.r, name)?.value).toBe(
          'data'
        )
        // and reads back: share/sync read the value they send
        expect(getByPath(root, path)).toBe('data')
      }
  })

  test('[=key] cannot descend into an INHERITED member either', () => {
    // r[=toString].x wrote onto the shared Object.prototype.toString; like the
    // dotted form it now creates an own container instead
    const root = { r: {} } as TosiObject
    setByPath(root, 'r[=toString].x', 1)
    expect((root.r as any).toString).toEqual({ x: 1 })
    expect((Object.prototype.toString as any).x).toBeUndefined()
  })

  test('[=key] still reads and writes ordinary keys', () => {
    const root = { r: {} } as TosiObject
    setByPath(root, 'r[=a].b', 1)
    expect(root).toEqual({ r: { a: { b: 1 } } })
    expect(getByPath(root, 'r[=a].b')).toBe(1)
  })
})

/*
 * AN INDEX IS DIGITS, AND NOTHING ELSE (#4312).
 *
 * A bracket segment with no `=` was read with `parseInt(part, 10)`, which
 * takes the digits it can find and ignores the rest. So `rows[1abc]` was row
 * 1, `rows[0x2]` was row 0 (not 2), `rows[abc]` WROTE a property called `NaN`
 * and DELETED row 0 (`splice(NaN, 1)`), and `rows[-1]` deleted the last row.
 * Every one of them is also a second spelling of a row, which is what let
 * `agent.read('list[ 0].pw')` past the redaction that `list[0].pw` gets.
 *
 * Now a bracket names a row only as `0` or digits with no leading zero. Any
 * other spelling names nothing: a read answers undefined, a write or a delete
 * throws and changes nothing.
 */
describe('a malformed array index names no row (#4312)', () => {
  const MALFORMED = [
    ' 0',
    '0 ',
    '00',
    '01',
    '+0',
    '-0',
    '-1',
    '0x0',
    '0x2',
    '0b1',
    '0.0',
    '1.5',
    '0e0',
    '1e0',
    '1abc',
    '1 2',
    'abc',
    '99999999999999999999',
  ]
  const fresh = () => ({ rows: ['zero', 'one', 'two'] as any[] })

  test('a read answers undefined', () => {
    for (const spelling of MALFORMED) {
      expect(getByPath(fresh(), `rows[${spelling}]`)).toBeUndefined()
    }
  })

  test('a read through one answers undefined, however the path continues', () => {
    const state = { rows: [{ pw: 'a', kids: [{ pw: 'b' }] }] }
    for (const spelling of MALFORMED) {
      expect(getByPath(state, `rows[${spelling}].pw`)).toBeUndefined()
      expect(getByPath(state, `rows[0].kids[${spelling}].pw`)).toBeUndefined()
    }
  })

  test('a write throws and changes nothing', () => {
    for (const spelling of MALFORMED) {
      const state = fresh()
      expect(() => setByPath(state, `rows[${spelling}]`, 'X')).toThrow(
        'is not an array index'
      )
      expect(state.rows).toEqual(['zero', 'one', 'two'])
      // no junk property either: `rows[abc] = x` used to add one called NaN
      expect(Object.keys(state.rows)).toEqual(['0', '1', '2'])
    }
  })

  test('a write through one throws and changes nothing', () => {
    for (const spelling of MALFORMED) {
      const state = { rows: [{ pw: 'a' }, { pw: 'b' }] }
      expect(() => setByPath(state, `rows[${spelling}].pw`, 'X')).toThrow(
        'is not an array index'
      )
      expect(state.rows).toEqual([{ pw: 'a' }, { pw: 'b' }])
    }
  })

  test('a delete throws and removes nothing', () => {
    for (const spelling of MALFORMED) {
      const state = fresh()
      expect(() => deleteByPath(state as any, `rows[${spelling}]`)).toThrow(
        'is not an array index'
      )
      expect(state.rows).toEqual(['zero', 'one', 'two'])
    }
  })

  test('a real index is unchanged, at every position', () => {
    const state = fresh()
    expect(getByPath(state, 'rows[0]')).toBe('zero')
    expect(getByPath(state, 'rows[2]')).toBe('two')
    expect(getByPath(state, 'rows[3]')).toBeUndefined()
    expect(setByPath(state, 'rows[1]', 'ONE')).toBe(true)
    expect(setByPath(state, 'rows[3]', 'three')).toBe(true)
    expect(state.rows).toEqual(['zero', 'ONE', 'two', 'three'])
    deleteByPath(state as any, 'rows[0]')
    expect(state.rows).toEqual(['ONE', 'two', 'three'])
    const long = { rows: Array.from({ length: 120 }, (_, i) => i) }
    expect(getByPath(long, 'rows[10]')).toBe(10)
    expect(getByPath(long, 'rows[109]')).toBe(109)
  })

  test('the proxy agrees with the engine', () => {
    const { badIndex } = tosi({ badIndex: { rows: ['zero', 'one', 'two'] } })
    for (const spelling of MALFORMED) {
      expect((xin as any)[`badIndex.rows[${spelling}]`]).toBeUndefined()
      expect(() => {
        ;(xin as any)[`badIndex.rows[${spelling}]`] = 'X'
      }).toThrow()
    }
    expect(badIndex.rows.value).toEqual(['zero', 'one', 'two'])
    expect((xin as any)['badIndex.rows[1]']).toBe('one')
  })
})

describe('resolvePath: the steps getByPath takes (board #4312)', () => {
  const state = () => ({
    app: { login: { password: 'p' }, 'a.b': { c: 1 } },
    rows: [
      { id: 'r1', label: 'work' },
      { id: 'r2', label: 'home' },
    ],
    dict: { 42: { v: 'x' }, '01': { v: 'y' } },
    empty: null as any,
  })

  const last = (root: any, path: string) => {
    const { steps } = resolvePath(root, path)
    return steps[steps.length - 1]
  }

  test('every spelling of a place ends on the same step', () => {
    const root = state()
    const groups = [
      ['app.login.password', 'app[=login].password', '[=app].login[=password]'],
      [
        'rows[0].label',
        'rows.0.label',
        'rows[=0].label',
        'rows[id=r1].label',
        'rows[label=work].label',
      ],
      ['dict.42.v', 'dict[42].v', 'dict[=42].v'],
      ['dict.01.v', 'dict[=01].v'],
      ['app[=a.b].c'],
    ]
    for (const group of groups) {
      const ends = group.map((path) => last(root, path))
      for (const end of ends) {
        expect(end.parent).toBe(ends[0].parent)
        expect(end.key).toBe(ends[0].key)
      }
    }
  })

  test('the value is what getByPath reads, and there is one step per segment', () => {
    const root = state()
    for (const path of ['rows[id=r2].label', 'app[=a.b].c', 'dict[42].v']) {
      const { steps, value } = resolvePath(root, path)
      expect(value).toBe(getByPath(root, path))
      expect(steps.length).toBe(
        pathParts(path).reduce(
          (n: number, part: any) => n + (Array.isArray(part) ? part.length : 1),
          0
        )
      )
    }
  })

  test('a segment that names nothing has no key; steps past a stop have no container', () => {
    const root = state()
    expect(last(root, 'rows[0x1]').key).toBeUndefined()
    expect(last(root, 'dict[01]').key).toBeUndefined()
    const noMatch = resolvePath(root, 'rows[id=zz].label').steps
    expect(noMatch[1]).toMatchObject({ key: undefined, part: 'id=zz' })
    expect(noMatch[1].parent).toBe(root.rows)
    expect(noMatch[2]).toEqual({ parent: undefined, key: 'label' })
    const pastNull = resolvePath(root, 'empty.a[3][=b][k=v]').steps
    expect(pastNull.map((s) => s.parent === undefined)).toEqual([
      false,
      true,
      true,
      true,
      true,
    ])
    expect(pastNull.map((s) => s.key)).toEqual([
      'empty',
      'a',
      '3',
      'b',
      undefined,
    ])
  })

  test('it refuses what getByPath refuses', () => {
    const root = state()
    expect(() => resolvePath(root, 'app.__proto__.x')).toThrow()
    expect(() => resolvePath(root, 'app[=__proto__]')).toThrow()
  })
})

describe('the place a check judges is the place a write lands (1.10.15 B2)', () => {
  /*
   * The agent surface's gates judge a path by the steps getByPath records;
   * the write lands through setByPath. If the two walks disagree anywhere,
   * a gate approves one place while the write changes another. They did: on
   * any object with `length: 0`, getByPath read `[=key]` as `[Number(key)]`.
   * This generates paths over shapes that once split them and requires
   * agreement on every path the write accepts.
   */
  const fixture = () => {
    const fn: any = function () {
      return 0
    }
    fn.m = { v: 1 }
    return {
      box: { length: 0, foo: { v: 1 }, '0': { v: 2 } },
      fn,
      empty: [] as any[],
      rows: [
        { id: 'a', label: 'x', length: 0 },
        { id: 'b', label: 'y' },
      ],
      dict: { 42: { v: 3 }, '01': { v: 4 } },
      plain: { a: { b: { c: 1 } } },
      gone: null as any,
    }
  }
  const SEGMENTS = [
    'box',
    'fn',
    'empty',
    'rows',
    'dict',
    'plain',
    'gone',
    'foo',
    'm',
    'v',
    'a',
    'b',
    'c',
    'id',
    'label',
    'length',
    '0',
    '1',
    '42',
    '01',
    'x',
    'new',
  ]
  let seed = 0x1015b2
  const rand = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % n
  }
  const segment = (): string => {
    const s = SEGMENTS[rand(SEGMENTS.length)]
    switch (rand(5)) {
      case 0:
        return `[=${s}]`
      case 1:
        return `[${s}]`
      case 2:
        return `[id=${SEGMENTS[rand(SEGMENTS.length)]}]`
      default:
        return `.${s}`
    }
  }
  const paths: string[] = []
  for (let i = 0; i < 20000; i++) {
    let path = SEGMENTS[rand(7)]
    for (let n = 1 + rand(4); n > 0; n--) path += segment()
    paths.push(path)
  }

  test('every write lands on the place the check recorded, and nothing the check refuses is written', () => {
    const mismatches: string[] = []
    let landed = 0
    for (const path of paths) {
      const root: any = fixture()
      let steps: any[] | undefined
      try {
        steps = resolvePath(root, path).steps
      } catch {
        steps = undefined
      }
      const value = { written: path }
      try {
        setByPath(root, path, value)
      } catch {
        continue // the write refused it: nothing to compare
      }
      if (steps === undefined) {
        mismatches.push(`${path}: the check refused it, the write accepted it`)
        continue
      }
      const last = steps[steps.length - 1]
      const at =
        last.parent !== undefined && last.key !== undefined
          ? last.parent[last.key]
          : getByPath(root, path)
      if (at !== value) mismatches.push(`${path}: written elsewhere`)
      else landed++
    }
    expect(mismatches.slice(0, 10)).toEqual([])
    // the generator must actually exercise writes, or this proves nothing
    expect(landed).toBeGreaterThan(2000)
  })
})

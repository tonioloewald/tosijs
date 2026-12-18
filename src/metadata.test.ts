import { test, expect } from 'bun:test'
import { xinValue, xinPath } from './metadata'
import { xin, boxed } from './xin'

test('xinValue works', () => {
  const foo = {
    bar: 'hello',
  }
  xin.foo = foo

  expect(xin.foo === foo).toBe(false)
  expect(xin.foo.xinValue === foo).toBe(true)
  expect(xinValue(xin.foo) === foo).toBe(true)
  expect(xinValue(foo) === foo).toBe(true)
  expect(xin.foo.bar === 'hello').toBe(true)
  expect(boxed.foo.bar === 'hello').toBe(false)
  expect(boxed.foo.bar.xinValue === 'hello').toBe(true)
  expect(xinValue(boxed.foo.bar) === 'hello').toBe(true)
})

test('xinPath works', () => {
  const foo = {
    bar: 'hello',
  }
  xin.foo = foo

  expect(xinPath(xin.foo)).toBe('foo')
  expect(xin.foo.xinPath).toBe('foo')
  expect(boxed.foo.bar.xinPath).toBe('foo.bar')
  expect(xinPath(boxed.foo.bar)).toBe('foo.bar')
  expect(xinPath(foo)).toBe(undefined)
  expect(xinPath(xin.foo.bar)).toBe(undefined)
})

test('tosiValue reads a proxy in one trap, and tells a missing path from a plain object (#5483)', async () => {
  const { tosiValue } = await import('./metadata')
  const { tosi } = await import('./xin-proxy')
  tosi({ tvTraps: { n: 3, o: { k: 1 } } })
  // count the reads tosiValue makes of what it is handed
  const counted = (target: any) => {
    const reads: unknown[] = []
    const spy = new Proxy(target, {
      get(t, key) {
        reads.push(key)
        return t[key]
      },
    })
    return { spy, reads }
  }
  const box = counted((boxed as any).tvTraps.n)
  expect(tosiValue(box.spy)).toBe(3)
  expect(box.reads.length).toBe(1) // two: the path, then the value
  // a box for a missing path reads undefined, not the box itself
  expect(tosiValue((boxed as any).tvTraps.missing.deeper)).toBeUndefined()
  // a plain object is itself; so is one that is only object-shaped
  const plain = { k: 1 }
  expect(tosiValue(plain)).toBe(plain)
  expect(tosiValue((xin as any).tvTraps.o)).toEqual({ k: 1 })
})

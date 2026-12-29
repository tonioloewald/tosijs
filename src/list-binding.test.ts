import { test, expect, describe } from 'bun:test'
import { xin, updates } from './xin'
import { tosi } from './xin-proxy'
import { elements, svgElements } from './elements'
import { bind, touchElement } from './bind'
import { bindings } from './bindings'
import {
  ListBinding,
  getListBinding,
  scrollListItemIntoView,
} from './list-binding'

function mockDimensions(el: HTMLElement, width: number, height: number): void {
  Object.defineProperty(el, 'offsetWidth', {
    value: width,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(el, 'offsetHeight', {
    value: height,
    writable: true,
    configurable: true,
  })
}

// Happy DOM doesn't support :scope, so count direct children manually
function childCount(container: Element): number {
  let count = 0
  for (const child of Array.from(container.children)) {
    if (!child.classList.contains('virtual-list-padding')) {
      count++
    }
  }
  return count
}

function bottomPadHeight(container: Element): string {
  const pads = container.querySelectorAll('.virtual-list-padding')
  return (pads[1] as HTMLElement).style.height
}

describe('virtual list binding - dimensionless container race condition', () => {
  test('renders items when container goes from zero to real dimensions', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ vlTest1: { items } })
    const proxiedArray = xin['vlTest1.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 0, 0)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })

    // First render at zero dimensions (simulates initial layout in hidden container)
    lb.update(proxiedArray)
    const zeroCount = childCount(container)
    // At zero height, visibleRows = ceil(0/30) + 1 = 1, so at most 1 item
    expect(zeroCount).toBeLessThanOrEqual(1)

    // Container gets real dimensions (e.g. tab becomes visible)
    mockDimensions(container, 400, 300)

    // This is what the throttled resize handler calls — isSlice=true
    lb.update(proxiedArray, true)
    const realCount = childCount(container)

    // With 300px/30px = 10 visible rows + 1 chunk = 11 items
    expect(realCount).toBeGreaterThanOrEqual(10)
    expect(realCount).toBeGreaterThan(zeroCount)
  })

  test('visibleColumns recalculates when container width changes', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 200 }, (_, i) => ({
      id: i,
      label: `Cell ${i}`,
    }))
    tosi({ vlTest2: { items } })
    const proxiedArray = xin['vlTest2.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 0, 400)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 40, width: 100 },
    })

    // Render at zero width — columns = max(1, floor(0/100)) = 1
    lb.update(proxiedArray)
    const narrowCount = childCount(container)

    // Widen to 500px — columns = floor(500/100) = 5
    mockDimensions(container, 500, 400)
    lb.update(proxiedArray, true)
    const wideCount = childCount(container)

    // 5x more columns means ~5x more items rendered
    expect(wideCount).toBeGreaterThan(narrowCount)
    expect(wideCount).toBeGreaterThanOrEqual(narrowCount * 3)
  })

  test('update not skipped when only buffer sizes change (small list)', () => {
    document.body.textContent = ''

    // 3 items where firstItem=0 and lastItem=2 in both cases.
    // Without the buffer check fix, this update would be skipped.
    const items = Array.from({ length: 3 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ vlTest3: { items } })
    const proxiedArray = xin['vlTest3.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 0)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })

    // Render at zero height — only 1 item rendered
    lb.update(proxiedArray)
    const zeroCount = childCount(container)
    expect(zeroCount).toBe(1)

    // Resize to real height
    mockDimensions(container, 400, 300)
    lb.update(proxiedArray, true)

    // All 3 items should be rendered now
    expect(childCount(container)).toBe(3)
    // Bottom padding should be 0 since all items fit
    expect(bottomPadHeight(container)).toBe('0px')
  })

  test('bottom buffer updates correctly after dimension change', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 50 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ vlTest4: { items } })
    const proxiedArray = xin['vlTest4.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 0)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })

    // Render at zero height
    lb.update(proxiedArray)

    // Give it real dimensions
    mockDimensions(container, 400, 300)
    lb.update(proxiedArray, true)

    const rendered = childCount(container)
    expect(rendered).toBeGreaterThanOrEqual(10)

    // Total rows = 50, viewport shows ~11 rows, so bottom buffer should be > 0
    const bottomPx = parseInt(bottomPadHeight(container))
    expect(bottomPx).toBeGreaterThan(0)
  })

  test('visibleColumns not permanently cached on options object', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Cell ${i}`,
    }))
    tosi({ vlTest5: { items } })
    const proxiedArray = xin['vlTest5.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    const virtualOpts = { height: 40, width: 100 } as any

    mockDimensions(container, 200, 400)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: virtualOpts,
    })

    // First render at 200px width — 2 columns
    lb.update(proxiedArray)
    const twoColCount = childCount(container)

    // The options object should NOT have visibleColumns baked in
    expect(virtualOpts.visibleColumns).toBeUndefined()

    // Widen to 500px — should now compute 5 columns dynamically
    mockDimensions(container, 500, 400)
    lb.update(proxiedArray, true)
    const fiveColCount = childCount(container)

    expect(fiveColCount).toBeGreaterThan(twoColCount)
  })
})

describe('scrollListItemIntoView', () => {
  test('returns false when element has no list binding', () => {
    const { div } = elements
    const el = div()
    expect(scrollListItemIntoView(el, {})).toBe(false)
  })

  test('returns false when item is not in the array', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 10 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ scrollTest1: { items } })
    const proxiedArray = xin['scrollTest1.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
    lb.update(proxiedArray)

    expect(scrollListItemIntoView(container, { id: 999, label: 'nope' })).toBe(
      false
    )
  })

  test('scrolls to item in virtual list by setting scrollTop', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ scrollTest2: { items } })
    const proxiedArray = xin['scrollTest2.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    // Mock scrollTo
    let scrolledTo: { top: number; behavior: string } | undefined
    ;(container as any).scrollTo = (opts: any) => {
      scrolledTo = opts
    }

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })
    lb.update(proxiedArray)

    // Scroll to item 50 (row 50, top = 1500px)
    const result = scrollListItemIntoView(container, items[50])
    expect(result).toBe(true)
    expect(scrolledTo).toBeDefined()
    // Middle position: itemTop - (viewportHeight - itemHeight) / 2
    // = 1500 - (300 - 30) / 2 = 1500 - 135 = 1365
    expect(scrolledTo!.top).toBe(1365)
    expect(scrolledTo!.behavior).toBe('smooth')
  })

  test('scrolls to item in non-virtual list via scrollIntoView', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 5 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ scrollTest3: { items } })
    const proxiedArray = xin['scrollTest3.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
    lb.update(proxiedArray)

    // Find the element for item 2 and mock scrollIntoView
    const itemGroup = lb.itemToElement.get(items[2])
    expect(itemGroup).toBeDefined()
    const itemEl = itemGroup![0]
    let scrollIntoViewOpts: any
    ;(itemEl as any).scrollIntoView = (opts: any) => {
      scrollIntoViewOpts = opts
    }

    const result = scrollListItemIntoView(container, items[2])
    expect(result).toBe(true)
    expect(scrollIntoViewOpts).toEqual({
      block: 'center',
      behavior: 'smooth',
    })
  })

  test('position start scrolls item to top of viewport', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ scrollTest4: { items } })
    const proxiedArray = xin['scrollTest4.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    let scrolledTo: any
    ;(container as any).scrollTo = (opts: any) => {
      scrolledTo = opts
    }

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })
    lb.update(proxiedArray)

    scrollListItemIntoView(container, items[50], { position: 'start' })
    // Item 50 row top = 1500
    expect(scrolledTo!.top).toBe(1500)
  })
})

describe('variable-height virtual list (minHeight)', () => {
  test('renders items using minHeight for scroll calculation', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ varHeightTest1: { items } })
    const proxiedArray = xin['varHeightTest1.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, minHeight: 20 },
    })
    lb.update(proxiedArray)

    // With minHeight=20, visibleRows = ceil(300/20) + 1 = 16
    // So at least 15 items should be rendered
    expect(childCount(container)).toBeGreaterThanOrEqual(15)
  })

  test('scroll fraction interpolates correctly at extremes', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ varHeightTest2: { items } })
    const proxiedArray = xin['varHeightTest2.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, minHeight: 20 },
    })

    // At scrollTop=0, first items should render
    Object.defineProperty(container, 'scrollTop', {
      value: 0,
      writable: true,
      configurable: true,
    })
    lb.update(proxiedArray, true)

    // Check that the first child (non-padding) is item 0
    const firstChild = Array.from(container.children).find(
      (c) => !c.classList.contains('virtual-list-padding')
    )
    expect(firstChild).toBeDefined()
  })

  test('scrollListItemIntoView works with minHeight', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ varHeightTest3: { items } })
    const proxiedArray = xin['varHeightTest3.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    let scrolledTo: any
    ;(container as any).scrollTo = (opts: any) => {
      scrolledTo = opts
    }

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, minHeight: 20 },
    })
    lb.update(proxiedArray)

    // Scroll to item 50 — should succeed and use fraction-based math
    const result = scrollListItemIntoView(container, items[50])
    expect(result).toBe(true)
    expect(scrolledTo).toBeDefined()
    expect(scrolledTo!.top).toBeGreaterThan(0)
    expect(scrolledTo!.behavior).toBe('smooth')
  })

  test('top buffer tracks scroll position smoothly', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 200 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ varHeightTest4: { items } })
    const proxiedArray = xin['varHeightTest4.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, minHeight: 20 },
    })

    // Simulate scrolling partway
    Object.defineProperty(container, 'scrollTop', {
      value: 500,
      writable: true,
      configurable: true,
    })
    lb.update(proxiedArray, true)

    // Top padding should be positive and roughly track scroll position
    const pads = container.querySelectorAll('.virtual-list-padding')
    const topPad = parseInt((pads[0] as HTMLElement).style.height)
    expect(topPad).toBeGreaterThan(0)
    // Should be in the neighborhood of scrollTop (interpolated, not exact)
    expect(topPad).toBeLessThanOrEqual(500)
  })
})

describe('list binding element reuse with idPath on array replacement', () => {
  test('replacing array with new objects sharing same ids reuses elements', () => {
    document.body.textContent = ''

    const initial = [
      { name: 'Alice', score: 10 },
      { name: 'Bob', score: 20 },
      { name: 'Carol', score: 30 },
    ]
    tosi({ reuseTest1: { list: initial } })
    const proxiedArray = xin['reuseTest1.list'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.name' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'name' })
    lb.update(proxiedArray)

    expect(childCount(container)).toBe(3)

    // Capture the actual DOM elements
    const elementsBefore = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // Simulate polling: replace array with new objects, same ids, mostly same data
    const updated = [
      { name: 'Alice', score: 10 }, // unchanged
      { name: 'Bob', score: 25 }, // score changed
      { name: 'Carol', score: 30 }, // unchanged
    ]
    xin['reuseTest1.list'] = updated
    const newProxiedArray = xin['reuseTest1.list'] as any[]

    lb.update(newProxiedArray)

    expect(childCount(container)).toBe(3)

    const elementsAfter = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // Elements should be reused, not recreated
    expect(elementsAfter[0]).toBe(elementsBefore[0])
    expect(elementsAfter[1]).toBe(elementsBefore[1])
    expect(elementsAfter[2]).toBe(elementsBefore[2])
  })

  test('find + Object.assign + touch does not recreate elements', () => {
    document.body.textContent = ''

    const initial = [
      { name: 'Alice', score: 10 },
      { name: 'Bob', score: 20 },
      { name: 'Carol', score: 30 },
    ]
    const { reuseTest2 } = tosi({ reuseTest2: { list: initial } })
    const proxiedArray = xin['reuseTest2.list'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.name' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'name' })
    lb.update(proxiedArray)

    const elementsBefore = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // Simulate polling: find each existing item and Object.assign new data
    const polledData = [
      { name: 'Alice', score: 10 }, // unchanged
      { name: 'Bob', score: 25 }, // score changed
      { name: 'Carol', score: 30 }, // unchanged
    ]
    for (const newItem of polledData) {
      const existing = proxiedArray.find(
        (item: any) => item.name === newItem.name
      )
      if (existing) {
        Object.assign(existing, newItem)
      }
    }
    // Touch array proxy to trigger list update
    reuseTest2.list.tosi.touch()

    // Manually trigger update (simulating what the observer would do)
    lb.update(xin['reuseTest2.list'] as any[])

    const elementsAfter = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    expect(elementsAfter[0]).toBe(elementsBefore[0])
    expect(elementsAfter[1]).toBe(elementsBefore[1])
    expect(elementsAfter[2]).toBe(elementsBefore[2])
  })
})

describe('virtual list aria attributes', () => {
  test('each item says where it is in the list, and how long that is (#3638)', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 50 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ ariaTest1: { items } })
    const proxiedArray = xin['ariaTest1.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })
    lb.update(proxiedArray)

    expect(container.getAttribute('role')).toBe('list')
    // not allowed on a list
    expect(container.hasAttribute('aria-rowcount')).toBe(false)

    const rendered = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )
    expect(
      rendered
        .slice(0, 2)
        .map((row) =>
          ['role', 'aria-posinset', 'aria-setsize', 'aria-rowindex'].map(
            (name) => row.getAttribute(name)
          )
        )
    ).toEqual([
      ['listitem', '1', '50', null],
      ['listitem', '2', '50', null],
    ])
    lb.update((proxiedArray as any).slice(0, 40))
    expect(rendered[0].getAttribute('aria-setsize')).toBe('40')
  })

  test('in a grid, a table or a treegrid an item is a row (#3638)', () => {
    const { div, template } = elements
    tosi({
      ariaRows: { items: Array.from({ length: 9 }, (_, id) => ({ id })) },
    })
    const items = xin['ariaRows.items'] as any[]
    for (const role of ['grid', 'table', 'treegrid']) {
      const container = div({ role }, template(div({ bindText: '^.id' })))
      document.body.append(container)
      new ListBinding(container, items, {
        idPath: 'id',
        virtual: { height: 30 },
      }).update(items)
      const row = container.querySelector('[aria-rowindex]')!
      expect([
        container.getAttribute('aria-rowcount'),
        row.getAttribute('role'),
        row.getAttribute('aria-rowindex'),
        row.hasAttribute('aria-posinset'),
      ]).toEqual(['9', 'row', '1', false])
      container.remove()
    }
  })

  test("the template's own role is kept (#3638)", () => {
    const { div, template } = elements
    tosi({ ariaOwn: { items: [{ id: 1 }] } })
    const items = xin['ariaOwn.items'] as any[]
    const container = div(
      { role: 'listbox' },
      template(div({ role: 'option', bindText: '^.id' }))
    )
    document.body.append(container)
    new ListBinding(container, items, {
      idPath: 'id',
      virtual: { height: 30 },
    }).update(items)
    expect(
      container.querySelector('[aria-setsize]')!.getAttribute('role')
    ).toBe('option')
    container.remove()
  })

  test('padding elements have aria-hidden and role=presentation', () => {
    document.body.textContent = ''

    const items = [{ id: 1, label: 'a' }]
    tosi({ ariaTest2: { items } })
    const proxiedArray = xin['ariaTest2.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })

    const pads = container.querySelectorAll('.virtual-list-padding')
    expect(pads.length).toBe(2)
    for (const pad of Array.from(pads)) {
      expect(pad.getAttribute('aria-hidden')).toBe('true')
      expect(pad.getAttribute('role')).toBe('presentation')
    }
  })

  test('aria-posinset updates when slice shifts', () => {
    document.body.textContent = ''

    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      label: `Item ${i}`,
    }))
    tosi({ ariaTest3: { items } })
    const proxiedArray = xin['ariaTest3.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    Object.defineProperty(container, 'scrollTop', {
      value: 0,
      writable: true,
      configurable: true,
    })

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })
    lb.update(proxiedArray)

    // Scroll down
    Object.defineProperty(container, 'scrollTop', {
      value: 600,
      configurable: true,
    })
    lb.update(proxiedArray, true)

    const rendered = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )
    // First rendered item should now be ~item 20 (600/30), aria-posinset = 21
    const firstIndex = parseInt(rendered[0].getAttribute('aria-posinset')!)
    expect(firstIndex).toBeGreaterThan(1)
  })

  test('non-virtual lists do not get aria attributes', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, label: 'a' },
      { id: 2, label: 'b' },
    ]
    tosi({ ariaTest4: { items } })
    const proxiedArray = xin['ariaTest4.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
    lb.update(proxiedArray)

    expect(container.getAttribute('aria-rowcount')).toBeNull()
    expect(container.getAttribute('role')).toBeNull()
    const rendered = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )
    expect(rendered[0].getAttribute('aria-rowindex')).toBeNull()
    expect(rendered[0].getAttribute('role')).toBeNull()
  })
})

describe('a virtual list opts out of scroll anchoring by attribute (#4685)', () => {
  // WebKit without `overflow-anchor` (iOS) drops the style, so an attribute is
  // the only opt-out a page doing its own anchoring can read there.
  const anchorAttribute = (
    name: string,
    options: Record<string, any>,
    attributes: Record<string, string> = {}
  ): string | null => {
    tosi({ [name]: { items: [{ id: 1 }, { id: 2 }] } })
    const items = xin[`${name}.items`] as any[]
    const { div, template } = elements
    const container = div(attributes, template(div({ bindText: '^.id' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)
    new ListBinding(container, items, { idPath: 'id', ...options }).update(
      items
    )
    container.remove()
    return container.getAttribute('data-anchor')
  }

  test('however it scrolls and whatever its row heights', () => {
    const virtuals: Record<string, any> = {
      fixed: { height: 30 },
      variable: { height: 30, minHeight: 20 },
      // inside a scrolling ancestor, which is where another anchoring runs
      fixedInPage: { height: 30, scrollContainer: 'window' },
      variableInPage: { height: 30, minHeight: 20, scrollContainer: 'window' },
    }
    const found = Object.entries(virtuals).map(([name, virtual]) => [
      name,
      anchorAttribute(`anchor_${name}`, { virtual }),
    ])
    expect(found).toEqual(Object.keys(virtuals).map((name) => [name, 'none']))
  })

  test('a list that is not virtual says nothing', () => {
    expect(anchorAttribute('anchor_plain', {})).toBeNull()
  })

  test("the author's own value stands", () => {
    expect(
      anchorAttribute(
        'anchor_own',
        { virtual: { height: 30 } },
        { dataAnchor: 'auto' }
      )
    ).toBe('auto')
  })
})

describe('a virtual list listens where it scrolls', () => {
  // Which of its own element and the window a binding listens to, by event.
  // Recorded rather than fired: the handler is throttled, which Happy DOM
  // does not time reliably.
  const listeners = (
    name: string,
    container: Element,
    virtual: Record<string, any>,
    attached = true
  ): string[] => {
    tosi({ [name]: { items: [{ id: 1 }, { id: 2 }] } })
    if (attached) document.body.append(container)
    const heard: string[] = []
    const targets: [string, EventTarget][] = [
      ['list', container],
      ['window', window],
    ]
    // the global window owns its addEventListener, an element inherits it
    const restore = targets.map(([, target]) => {
      const own = Object.getOwnPropertyDescriptor(target, 'addEventListener')
      return () => {
        if (own) Object.defineProperty(target, 'addEventListener', own)
        else delete (target as any).addEventListener
      }
    })
    for (const [label, target] of targets) {
      const add = target.addEventListener
      target.addEventListener = function (this: any, ...args: any[]) {
        heard.push(`${label} ${args[0]}`)
        return (add as any).apply(target, args)
      } as any
    }
    const items = xin[`${name}.items`] as any[]
    try {
      new ListBinding(container, items, {
        idPath: 'id',
        virtual,
      } as any).update(items)
    } finally {
      restore.forEach((undo) => undo())
      container.remove()
    }
    return heard.sort()
  }
  const { div, template } = elements
  const list = () => div(template(div({ bindText: '^.id' })))

  test('on itself, by default', () => {
    expect(listeners('listen_self', list(), { height: 30 })).toEqual([
      'list resize',
      'list scroll',
    ])
  })

  test("on the window, with scrollContainer: 'window'", () => {
    expect(
      listeners('listen_window', list(), {
        height: 30,
        scrollContainer: 'window',
      })
    ).toEqual(['list resize', 'window resize', 'window scroll'])
  })

  // The window would hold it, and a list that is never inserted has nothing
  // to tell it to let go (#4242). Leaving and coming back are asked of real
  // browsers in tests/virtual-list-release.pw.ts
  test('not on the window while it is out of the document', () => {
    expect(
      listeners(
        'listen_detached',
        list(),
        { height: 30, scrollContainer: 'window' },
        false
      )
    ).toEqual(['list resize'])
  })

  test('nowhere in SVG, where virtual is refused with a warning', () => {
    const { g, circle } = svgElements
    const group = g(circle())
    const warn = console.warn
    const said: string[] = []
    console.warn = (message: string) => said.push(message)
    try {
      expect(listeners('listen_svg', group, { height: 30 })).toEqual([])
    } finally {
      console.warn = warn
    }
    expect(said.join()).toContain('not supported in SVG/MathML')
    expect(group.hasAttribute('data-anchor')).toBe(false)
  })
})

test('a detail view bound by id still hears the array after its list has gone', async () => {
  // which is why a list's idPath stays registered when it leaves (#4242)
  tosi({
    listGone: {
      rows: [
        { id: 'a', n: 'A' },
        { id: 'b', n: 'B' },
      ],
    },
  })
  const { div, template } = elements
  const list = div(
    { bindList: { value: 'listGone.rows', idPath: 'id' } },
    template(div({ bindText: '^.n' }))
  )
  const detail = div({ bindText: 'listGone.rows[id=b].n' })
  document.body.append(list, detail)
  await updates()
  expect(detail.textContent).toBe('B')
  list.remove()
  ;(xin['listGone.rows'] as any[])[1].n = 'B2'
  await updates()
  expect(detail.textContent).toBe('B2')
  detail.remove()
})

describe('itemsPerRow grid layout', () => {
  test('stamps multiple elements per array item', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice', score: 10 },
      { id: 2, name: 'Bob', score: 20 },
      { id: 3, name: 'Carol', score: 30 },
    ]
    tosi({ gridTest1: { items } })
    const proxiedArray = xin['gridTest1.items'] as any[]

    const { div, span, template } = elements
    const container = div(
      template(span({ bindText: '^.name' }), span({ bindText: '^.score' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })
    lb.update(proxiedArray)

    // 3 items × 2 elements each = 6 content elements
    expect(childCount(container)).toBe(6)
  })

  test('applies tosi-virtual-grid class and --tosi-columns CSS variable', () => {
    document.body.textContent = ''

    const items = [{ id: 1, name: 'a' }]
    tosi({ gridTest2: { items } })
    const proxiedArray = xin['gridTest2.items'] as any[]

    const { div, span, template } = elements
    const container = div(
      template(span({ bindText: '^.name' }), span({ bindText: '^.id' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })

    expect(container.classList.contains('tosi-virtual-grid')).toBe(true)
    expect(
      (container as HTMLElement).style.getPropertyValue('--tosi-columns')
    ).toBe('2')
  })

  test('padding elements span all columns', () => {
    document.body.textContent = ''

    const items = [{ id: 1, name: 'a' }]
    tosi({ gridTest3: { items } })
    const proxiedArray = xin['gridTest3.items'] as any[]

    const { div, span, template } = elements
    const container = div(
      template(span({ bindText: '^.name' }), span({ bindText: '^.id' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })

    const pads = container.querySelectorAll('.virtual-list-padding')
    for (const pad of Array.from(pads)) {
      expect((pad as HTMLElement).style.gridColumn).toBe('1 / -1')
    }
  })

  test('element groups are reused on array replacement', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice', score: 10 },
      { id: 2, name: 'Bob', score: 20 },
    ]
    tosi({ gridTest4: { items } })
    const proxiedArray = xin['gridTest4.items'] as any[]

    const { div, span, template } = elements
    const container = div(
      template(span({ bindText: '^.name' }), span({ bindText: '^.score' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })
    lb.update(proxiedArray)

    const elementsBefore = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // Replace array with new objects, same ids
    xin['gridTest4.items'] = [
      { id: 1, name: 'Alice', score: 15 },
      { id: 2, name: 'Bob', score: 25 },
    ]
    lb.update(xin['gridTest4.items'] as any[])

    const elementsAfter = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // All 4 elements should be reused
    expect(elementsAfter[0]).toBe(elementsBefore[0])
    expect(elementsAfter[1]).toBe(elementsBefore[1])
    expect(elementsAfter[2]).toBe(elementsBefore[2])
    expect(elementsAfter[3]).toBe(elementsBefore[3])
  })

  test('aria roles and indices for grid layout', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ]
    tosi({ gridTest5: { items } })
    const proxiedArray = xin['gridTest5.items'] as any[]

    const { div, span, template } = elements
    const container = div(
      template(span({ bindText: '^.name' }), span({ bindText: '^.id' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })
    lb.update(proxiedArray)

    // Container should have role="grid"
    expect(container.getAttribute('role')).toBe('grid')

    const rendered = Array.from(container.children).filter(
      (c) => !c.classList.contains('virtual-list-padding')
    )

    // Item 1: elements 0 and 1 share aria-rowindex="1"
    expect(rendered[0].getAttribute('aria-rowindex')).toBe('1')
    expect(rendered[1].getAttribute('aria-rowindex')).toBe('1')
    // Item 2: elements 2 and 3 share aria-rowindex="2"
    expect(rendered[2].getAttribute('aria-rowindex')).toBe('2')
    expect(rendered[3].getAttribute('aria-rowindex')).toBe('2')
    // All cells have role="gridcell"
    for (const el of rendered) {
      expect(el.getAttribute('role')).toBe('gridcell')
    }
    // aria-colindex (1-based)
    expect(rendered[0].getAttribute('aria-colindex')).toBe('1')
    expect(rendered[1].getAttribute('aria-colindex')).toBe('2')
    expect(rendered[2].getAttribute('aria-colindex')).toBe('1')
    expect(rendered[3].getAttribute('aria-colindex')).toBe('2')
  })

  test('itemsPerRow=1 (default) behaves identically to no itemsPerRow', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ]
    tosi({ gridTest6: { items } })
    const proxiedArray = xin['gridTest6.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.name' })))
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 1 },
    })
    lb.update(proxiedArray)

    // Should not apply grid class
    expect(container.classList.contains('tosi-virtual-grid')).toBe(false)
    // 2 items × 1 = 2 content elements
    expect(childCount(container)).toBe(2)
  })

  test('pinned header rows survive list updates', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice', score: 10 },
      { id: 2, name: 'Bob', score: 20 },
    ]
    tosi({ gridTest7: { items } })
    const proxiedArray = xin['gridTest7.items'] as any[]

    const { div, span, template } = elements
    const header1 = span('Name')
    const header2 = span('Score')
    const container = div(
      header1,
      header2,
      template(span({ bindText: '^.name' }), span({ bindText: '^.score' }))
    )
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30, itemsPerRow: 2 },
    })
    lb.update(proxiedArray)

    // 2 headers + 2 items × 2 cells + 2 padding = 8 total children
    expect(container.children.length).toBe(8)
    expect(container.contains(header1)).toBe(true)
    expect(container.contains(header2)).toBe(true)

    // Headers must survive repeated updates
    lb.update(proxiedArray)
    expect(container.contains(header1)).toBe(true)
    expect(container.contains(header2)).toBe(true)
    expect(container.children.length).toBe(8)
  })

  test('footer rows placed after list items', () => {
    document.body.textContent = ''

    const items = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ]
    tosi({ gridTest8: { items } })
    const proxiedArray = xin['gridTest8.items'] as any[]

    const { div, span, template } = elements
    const header = span('Header')
    const footer = span('Footer')
    const container = div(header, template(div({ bindText: '^.name' })), footer)
    mockDimensions(container, 400, 300)
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {
      idPath: 'id',
      virtual: { height: 30 },
    })
    lb.update(proxiedArray)

    const children = Array.from(container.children)
    // Order: header, pad, Alice, Bob, pad, footer
    expect(children[0]).toBe(header)
    expect(children[children.length - 1]).toBe(footer)
    expect(container.contains(header)).toBe(true)
    expect(container.contains(footer)).toBe(true)

    // Survives updates
    lb.update(proxiedArray)
    const children2 = Array.from(container.children)
    expect(children2[0]).toBe(header)
    expect(children2[children2.length - 1]).toBe(footer)
  })

  test('scalar list items are cleaned up with static content present', () => {
    document.body.textContent = ''

    tosi({ scalarPinTest: { items: ['a', 'b', 'c'] } })
    const proxiedArray = xin['scalarPinTest.items'] as any[]

    const { div, span, template } = elements
    const header = span('Header')
    const container = div(header, template(span({ bindText: '^' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, {})
    lb.update(proxiedArray)

    // 1 header + 3 scalar items, and nothing of the list's own (#5280)
    expect(container.children.length).toBe(4)
    expect(container.contains(header)).toBe(true)

    // Update again — should not duplicate scalars
    lb.update(proxiedArray)
    expect(container.children.length).toBe(4)
    expect(container.contains(header)).toBe(true)
  })
})

describe('update stability (no gratuitous reinsertion)', () => {
  test('a no-op update moves zero elements; item identity and order survive', () => {
    document.body.textContent = ''
    tosi({
      stableList: {
        items: [
          { id: 'a', label: 'alpha' },
          { id: 'b', label: 'beta' },
          { id: 'c', label: 'gamma' },
        ],
      },
    })
    const proxiedArray = xin['stableList.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
    lb.update(proxiedArray)
    const before = Array.from(container.children).filter(
      (el) => !el.classList.contains('virtual-list-padding')
    )
    expect(before.length).toBe(3)

    // count every DOM insertion during a no-op update — before the fix the
    // null insertion anchor judged the first item "moved" and the cascade
    // re-inserted the entire list on every update
    let insertions = 0
    const origInsertBefore = container.insertBefore.bind(container)
    const origAppend = container.append.bind(container)
    ;(container as any).insertBefore = (...args: any[]) => {
      insertions++
      return origInsertBefore(...(args as [Node, Node | null]))
    }
    ;(container as any).append = (...args: any[]) => {
      insertions++
      return origAppend(...args)
    }

    lb.update(proxiedArray)

    expect(insertions).toBe(0)
    const after = Array.from(container.children).filter(
      (el) => !el.classList.contains('virtual-list-padding')
    )
    expect(after.length).toBe(3)
    for (let i = 0; i < 3; i++) {
      expect(after[i]).toBe(before[i]) // identity preserved, not recreated
    }
  })

  test('a genuine reorder still lands elements in the right order', () => {
    document.body.textContent = ''
    tosi({
      reorderList: {
        items: [
          { id: 'a', label: 'alpha' },
          { id: 'b', label: 'beta' },
          { id: 'c', label: 'gamma' },
        ],
      },
    })
    const proxiedArray = xin['reorderList.items'] as any[]

    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
    lb.update(proxiedArray)
    const itemsBefore = Array.from(container.children).filter(
      (el) => !el.classList.contains('virtual-list-padding')
    )

    xin['reorderList.items'] = [
      { id: 'c', label: 'gamma' },
      { id: 'b', label: 'beta' },
      { id: 'a', label: 'alpha' },
    ]
    ;(getListBinding(container) ?? lb).update(xin['reorderList.items'] as any[])

    const itemsAfter = Array.from(container.children).filter(
      (el) => !el.classList.contains('virtual-list-padding')
    )
    expect(itemsAfter.map((el) => el.textContent)).toEqual([
      'gamma',
      'beta',
      'alpha',
    ])
    // reused by id, not recreated
    expect(itemsAfter[0]).toBe(itemsBefore[2])
    expect(itemsAfter[2]).toBe(itemsBefore[0])
  })
})

describe('nested list bindings (SB-2)', () => {
  test('a bindList inside a list item template renders, with options intact', async () => {
    document.body.textContent = ''
    tosi({
      nested1: {
        groups: [
          {
            gid: 'g1',
            subs: [
              { sid: 's1', label: 'one' },
              { sid: 's2', label: 'two' },
            ],
          },
          { gid: 'g2', subs: [{ sid: 's3', label: 'three' }] },
        ],
      },
    })
    const { div, span, template } = elements
    const container = div(
      template(
        div(
          { class: 'group' },
          div(
            { class: 'subs', bindList: { value: '^.subs', idPath: 'sid' } },
            template(span({ bindText: '^.label' }))
          )
        )
      ),
      { bindList: { value: xin['nested1.groups'], idPath: 'gid' } }
    )
    document.body.append(container)
    await updates()

    const labels = Array.from(container.querySelectorAll('span')).map(
      (el) => el.textContent
    )
    expect(labels).toEqual(['one', 'two', 'three'])

    // the inner ListBinding must have been constructed WITH its options —
    // before the fix updateRelativeBindings dropped them, so idPath was lost
    const innerContainers = Array.from(container.querySelectorAll('.subs'))
    expect(innerContainers.length).toBe(2)
    const innerLb = getListBinding(innerContainers[0])
    expect(innerLb?.options?.idPath).toBe('sid')
  })

  test('surgical updates reach into a nested list (paths are well-formed)', async () => {
    document.body.textContent = ''
    tosi({
      nested2: {
        groups: [
          {
            gid: 'a',
            subs: [{ sid: 'x', label: 'before' }],
          },
        ],
      },
    })
    const { div, span, template } = elements
    const container = div(
      template(
        div(
          { class: 'subs', bindList: { value: '^.subs', idPath: 'sid' } },
          template(span({ bindText: '^.label' }))
        )
      ),
      { bindList: { value: xin['nested2.groups'], idPath: 'gid' } }
    )
    document.body.append(container)
    await updates()
    expect(container.querySelector('span')?.textContent).toBe('before')

    // before the extendPath fix the inner bindings' paths were malformed
    // ('nested2.groups[[gid=a]].subs[0].label') so this write never rendered
    xin['nested2.groups[gid=a].subs[sid=x].label'] = 'after'
    await updates()
    expect(container.querySelector('span')?.textContent).toBe('after')
  })
})

describe('duplicate id-path warning (medium backlog)', () => {
  test('duplicate ids emit a console.error', () => {
    document.body.textContent = ''
    tosi({
      dupIdList: {
        items: [
          { id: 'a', label: 'first' },
          { id: 'a', label: 'second' }, // duplicate id
        ],
      },
    })
    const proxiedArray = xin['dupIdList.items'] as any[]
    const { div, template } = elements
    const container = div(template(div({ bindText: '^.label' })))
    document.body.append(container)

    const errors: string[] = []
    const origError = console.error
    console.error = (...args: any[]) => errors.push(args.map(String).join(' '))
    try {
      const lb = new ListBinding(container, proxiedArray, { idPath: 'id' })
      lb.update(proxiedArray)
    } finally {
      console.error = origError
    }
    expect(errors.some((e) => e.includes('duplicate idPath value'))).toBe(true)
  })
})

describe('a long list must virtualize or say why (NON_VIRTUAL_WARN_THRESHOLD)', () => {
  const capture = async (run: () => Promise<void>): Promise<string[]> => {
    const warnings: string[] = []
    const original = console.warn
    console.warn = (...args: any[]) => warnings.push(args.map(String).join(' '))
    try {
      await run()
    } finally {
      console.warn = original
    }
    return warnings.filter((w) => w.includes('renders all'))
  }
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i }))
  const mount = async (value: any, options: any = {}, tag = 'ul') => {
    const list = (elements as any)[tag](
      { class: 'todo-list', bindList: { value, ...options } },
      elements.template(elements.li())
    )
    document.body.append(list)
    await updates()
    return list
  }

  test('more than 10 items, neither virtual nor a reason: ONE actionable warning', async () => {
    const { lvWarn } = tosi({ lvWarn: { items: rows(25) } })
    await updates()
    const warnings = await capture(async () => {
      await mount(lvWarn.items)
      lvWarn.items.push({ n: 99 }) // further updates do not repeat it
      await updates()
    })
    expect(warnings.length).toBe(1)
    const w = warnings[0]
    // what, how many, where — and both fixes, copy-pasteable
    expect(w).toContain('`lvWarn.items`')
    expect(w).toContain('25 items')
    expect(w).toContain('<ul.todo-list>') // the developer's class, not -tosi-data
    expect(w).toContain('{ virtual: { height: 32 } }')
    expect(w).toContain("{ nonVirtualReason: '")
  })

  test('10 items or fewer: silent', async () => {
    const { lvTen } = tosi({ lvTen: { items: rows(10) } })
    await updates()
    expect(await capture(() => mount(lvTen.items).then(() => {}))).toEqual([])
  })

  test('virtual, or a stated nonVirtualReason: silent', async () => {
    const { lvOk } = tosi({ lvOk: { a: rows(50), b: rows(50) } })
    await updates()
    const warnings = await capture(async () => {
      await mount(lvOk.a, { virtual: { height: 20 } })
      await mount(lvOk.b, { nonVirtualReason: 'print layout: every row' })
    })
    expect(warnings).toEqual([])
  })

  test('a list that starts small and is REPLACED by a long one warns then, once', async () => {
    const { lvSwap } = tosi({ lvSwap: { items: rows(3) } })
    await updates()
    const warnings = await capture(async () => {
      await mount(lvSwap.items)
      lvSwap.items.push(...rows(5)) // 8: still under the threshold
      await updates()
      lvSwap.items = rows(30) as any // the whole array replaced
      await updates()
      lvSwap.items = rows(40) as any // and again: still once
      await updates()
    })
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toContain('30 items') // reports the size that tripped it
  })

  test('a list that GROWS past 10 later warns then, once', async () => {
    const { lvGrow } = tosi({ lvGrow: { items: [] as any[] } })
    await updates()
    const warnings = await capture(async () => {
      await mount(lvGrow.items)
      lvGrow.items.push(...rows(12)) // data arrives after the binding
      await updates()
      lvGrow.items.push(...rows(12))
      await updates()
    })
    expect(warnings.length).toBe(1)
  })

  test('settings.quiet silences it (advice, not a defect report)', async () => {
    const { settings } = await import('./settings')
    const { lvQuiet } = tosi({ lvQuiet: { items: rows(30) } })
    await updates()
    settings.quiet = true
    try {
      expect(await capture(() => mount(lvQuiet.items).then(() => {}))).toEqual(
        []
      )
    } finally {
      settings.quiet = false
    }
  })

  test('in SVG, where virtual is unavailable, the hint offers only the reason', async () => {
    const { lvSvg } = tosi({ lvSvg: { items: rows(15) } })
    await updates()
    const warnings = await capture(async () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      const tpl = document.createElement('template')
      tpl.content.append(
        document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      )
      g.append(tpl)
      svg.append(g)
      document.body.append(svg)
      const { bind } = await import('./bind')
      const { bindings } = await import('./bindings')
      bind(g, lvSvg.items as any, bindings.list)
      await updates()
    })
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toContain('SVG cannot virtualize')
    expect(warnings[0]).not.toContain('{ virtual:')
    expect(warnings[0]).toContain('nonVirtualReason')
  })
})

test('a bracketed idPath throws: its rows could never render (#5450)', () => {
  // the row path list[keys[0]=a] does not parse, so every row rendered blank
  // with nothing said
  tosi({ badIdPath: { rows: [{ keys: ['a'], label: 'A' }] } })
  const proxiedArray = xin['badIdPath.rows'] as any[]
  const { div, template } = elements
  const list = () => div(template(div({ bindText: '^.label' })))
  for (const idPath of ['keys[0]', 'a]b', 'k=v']) {
    expect(() => new ListBinding(list(), proxiedArray, { idPath })).toThrow(
      `idPath "${idPath}" holds [, ] or =`
    )
  }
  expect(
    () => new ListBinding(list(), proxiedArray, { idPath: 'meta.id' })
  ).not.toThrow()
})

describe('a list of objects with no idPath follows its rows when they move (#5620)', () => {
  // each row's bindings were resolved once, to the index it was created at
  // (list[2].n), and a row kept for its item never heard it had moved, so
  // removing b from a,b,c rendered "a," whichever way it was removed
  const shown = (el: Element) =>
    [...el.querySelectorAll('span')].map((s) => s.textContent).join(',')
  const fresh = () => [{ n: 'a' }, { n: 'b' }, { n: 'c' }]

  test('removed through the proxy, by listRemove, or raw and then touched', async () => {
    const { moved } = tosi({
      moved: { spliced: fresh(), removed: fresh(), raw: fresh() },
    })
    await updates()
    const { div, template, span } = elements
    const make = (list: any) => {
      const el = div(
        { bindList: { value: list } },
        template(span({ bindText: '^.n' }))
      )
      document.body.append(el)
      return el
    }
    const spliced = make(moved.spliced)
    const removed = make(moved.removed)
    const raw = make(moved.raw)
    await updates()
    moved.spliced.splice(1, 1)
    moved.removed.tosi.listRemove((item) => item.n, 'b')
    moved.raw.value.splice(1, 1) // the raw array: no proxy, no touch
    moved.raw.tosi.touch()
    await updates()
    expect([shown(spliced), shown(removed), shown(raw)]).toEqual([
      'a,c',
      'a,c',
      'a,c',
    ])
    // and a write to the moved row reaches it at its new index
    moved.spliced[1].n.value = 'C'
    await updates()
    expect(shown(spliced)).toBe('a,C')
    for (const el of [spliced, removed, raw]) el.remove()
  })

  test('a filtered list binds each row to its item in the list, not the slice', async () => {
    const { filtered } = tosi({
      filtered: {
        rows: [
          { n: 'a', hide: true },
          { n: 'b' },
          { n: 'c', hide: true },
          { n: 'd' },
        ],
      },
    })
    await updates()
    const { div, template, span } = elements
    const el = div(
      { bindList: { value: filtered.rows, hiddenProp: 'hide' } },
      template(span({ bindText: '^.n' }))
    )
    document.body.append(el)
    await updates()
    // the rows bound the filtered index, so hiding a and c showed "a,b"
    expect(shown(el)).toBe('b,d')
    filtered.rows[3].n.value = 'D'
    // a row's hide flag re-filters when the list is touched, as with an idPath
    filtered.rows[0].hide.value = false
    filtered.rows.tosi.touch()
    await updates()
    expect(shown(el)).toBe('a,b,D')
    el.remove()
  })

  test('a row added above the others, and a sort', async () => {
    const { shifted } = tosi({ shifted: { rows: fresh() } })
    await updates()
    const { div, template, span } = elements
    const el = div(
      { bindList: { value: shifted.rows } },
      template(span({ bindText: '^.n' }))
    )
    document.body.append(el)
    await updates()
    shifted.rows.unshift({ n: 'z' })
    await updates()
    expect(shown(el)).toBe('z,a,b,c')
    shifted.rows.sort((x: any, y: any) => (x.n < y.n ? 1 : -1))
    await updates()
    expect(shown(el)).toBe('z,c,b,a')
    shifted.rows[3].n.value = 'A'
    await updates()
    expect(shown(el)).toBe('z,c,b,A')
    el.remove()
  })
})

describe('a list that is not virtual adds nothing but its rows (#5280)', () => {
  const { div, template } = elements
  const texts = (el: Element) => Array.from(el.children, (c) => c.textContent)

  test('between what comes before the template and what comes after', async () => {
    const { bare } = tosi({ bare: { rows: [{ id: 'a' }, { id: 'b' }] } })
    const list = div(
      { bindList: { value: bare.rows, idPath: 'id' } },
      div('before'),
      template(div({ bindText: '^.id' })),
      div('after')
    )
    document.body.append(list)
    await updates()
    expect(texts(list)).toEqual(['before', 'a', 'b', 'after'])
    const [, a, b] = Array.from(list.children)
    bare.rows.splice(1, 0, { id: 'c' })
    await updates()
    expect(texts(list)).toEqual(['before', 'a', 'c', 'b', 'after'])
    // the rows that stayed were not touched
    expect([list.children[1], list.children[3]]).toEqual([a, b])
    bare.rows.value = []
    await updates()
    expect(texts(list)).toEqual(['before', 'after'])
    bare.rows.push({ id: 'd' })
    await updates()
    expect(texts(list)).toEqual(['before', 'd', 'after'])
    list.remove()
  })

  test('in SVG too, where rows used to be put after everything', async () => {
    const { bareSvg } = tosi({ bareSvg: { rows: [{ id: 'a' }, { id: 'b' }] } })
    const { g, text, title } = svgElements
    const group = g(
      title('before'),
      elements.template(text({ bindText: '^.id' })),
      text('after')
    )
    bind(group, bareSvg.rows, bindings.list, { idPath: 'id' })
    document.body.append(group)
    await updates()
    expect(texts(group)).toEqual(['before', 'a', 'b', 'after'])
    group.remove()
  })
})

describe('a take() of a list is about its rows (#5281)', () => {
  const { div } = elements

  test('it runs again when a row changes, once for a round of changes', async () => {
    const { bill } = tosi({
      bill: {
        rows: Array.from({ length: 5 }, (_, id) => ({ id: `r${id}`, n: 1 })),
        rate: 2,
        other: 0,
      },
    })
    let runs = 0
    const total = div({
      textContent: bill.rows.tosi.as(bill.rate, (rows: any[], rate: number) => {
        runs++
        return rows.reduce((sum, row) => sum + row.n, 0) * rate
      }),
    })
    document.body.append(total)
    await updates()
    expect(total.textContent).toBe('10')

    runs = 0
    bill.rows[0].n.value = 10
    await updates()
    expect([total.textContent, runs]).toEqual(['28', 1])

    // by id, which is what a field in a list row writes
    runs = 0
    ;(xin as any)['bill.rows[id=r1].n'] = 0
    await updates()
    expect([total.textContent, runs]).toEqual(['26', 1])

    // not once for each row
    runs = 0
    for (const row of bill.rows as any) row.n.value = 3
    await updates()
    expect([total.textContent, runs]).toEqual(['30', 1])

    runs = 0
    bill.other.value = 1
    await updates()
    expect(runs).toBe(0)

    // and what it missed while it was out of the page
    total.remove()
    bill.rows[0].n.value = 4
    await updates()
    expect(total.textContent).toBe('30')
    document.body.append(total)
    touchElement(total)
    expect(total.textContent).toBe('32')
    total.remove()
  })
})

describe('a binding added to a row that is already there (#5444)', () => {
  const { div, span, template } = elements

  test('finds its row, by id or by index, and a take() with a path of each kind', async () => {
    const warn = console.warn
    const said: string[] = []
    console.warn = (...args: any[]) => said.push(args.map(String).join(' '))
    try {
      for (const idPath of ['id', undefined]) {
        const name = `late${idPath ?? 'Index'}`
        const app = tosi({
          [name]: {
            unit: 'kg',
            rows: [
              { id: 'a', n: 1 },
              { id: 'b', n: 2 },
            ],
          },
        })[name] as any
        const list = div(
          { bindList: { value: app.rows, idPath } },
          template(div(span({ bindText: '^.id' })))
        )
        document.body.append(list)
        await updates()
        const row = list.children[1]
        const now = span()
        const inserted = span({ bindText: '^.n' })
        const both = span({
          textContent: app.unit.tosi.as(
            '^.n',
            (unit: string, n: number) => n + unit
          ),
        })
        row.append(now, inserted, both)
        bind(now, '^.n', bindings.text)
        await updates()
        const read = () =>
          Array.from(row.children, (child) => child.textContent)
        // Happy DOM's observer is unreliable; the page's hydrates these
        for (const el of [inserted, both]) touchElement(el)
        expect([name, read()]).toEqual([name, ['b', '2', '2', '2kg']])
        app.rows[1].n.value = 5
        await updates()
        expect([name, read()]).toEqual([name, ['b', '5', '5', '5kg']])
        list.remove()
      }
    } finally {
      console.warn = warn
    }
    expect(said).toEqual([])
  })
})

import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

/*
 * A window-scrolled virtual list lets go of the window when it leaves the
 * document, and takes hold again when it comes back (#4242). The window kept
 * its listeners, and with them the list, its element and its array, and ran
 * update() on every scroll of whatever page came next.
 *
 * In real engines, because what tells the list it has left is its
 * ResizeObserver (its size goes to nothing), and Happy DOM lays nothing out.
 * Firefox matters twice: its ResizeObserver keeps what it observes alive, so
 * the observer all of tosijs shares kept every virtual list, however it scrolls.
 */

const moduleSource = readFileSync(
  join(__dirname, '..', 'dist', 'module.js'),
  'utf-8'
)

test.beforeEach(async ({ page }) => {
  await page.route('**/__tosi-test/module.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: moduleSource })
  )
  // a blank page, not the doc site: see value-commit.pw.ts. The spacer keeps
  // it scrollable when the list is out of it.
  await page.route('**/__tosi-test/blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body:
        '<!doctype html><title>release</title>' +
        '<body style="margin:0"><div style="height:5000px;float:right;width:1px"></div></body>',
    })
  )
  await page.goto('/__tosi-test/blank.html')
  await page.evaluate(async () => {
    const w = window as any
    // what is listening to the window for scroll and resize, right now
    w.held = { scroll: new Set(), resize: new Set() }
    const { addEventListener, removeEventListener } = window
    window.addEventListener = function (type: string, fn: any, o: any) {
      w.held[type]?.add(fn)
      return addEventListener.call(window, type, fn, o)
    } as any
    window.removeEventListener = function (type: string, fn: any, o: any) {
      w.held[type]?.delete(fn)
      return removeEventListener.call(window, type, fn, o)
    } as any
    const { tosi, elements, updates } = (await import(
      '/__tosi-test/module.js' as string
    )) as any
    const { div, template } = elements
    w.make = (name: string, virtual: any, style = {}) => {
      const items = Array.from({ length: 500 }, (_, id) => ({ id }))
      const app = tosi({ [name]: { items } })[name]
      return div(
        { style, bindList: { value: app.items, idPath: 'id', virtual } },
        template(div({ bindText: '^.id', style: { height: '30px' } }))
      )
    }
    const frame = () => new Promise(requestAnimationFrame)
    w.settle = async () => {
      await updates()
      // past the list's 16ms throttle and the frame a resize is delivered in
      for (let i = 0; i < 4; i++) await frame()
      await new Promise((done) => setTimeout(done, 40))
    }
    w.scrollTo2 = async (top: number) => {
      window.scrollTo(0, top)
      await w.settle()
    }
    w.rows = (el: Element) =>
      Array.from(el.children)
        .filter((row) => !row.classList.contains('virtual-list-padding'))
        .map((row) => Number(row.textContent))
    // the rows on screen are the ones that belong where the page is scrolled
    // (the list starts at the top of it), and they fill it
    w.fits = (el: Element) => {
      const shown = Array.from(el.children).filter((row) => {
        const { top, bottom } = row.getBoundingClientRect()
        return bottom > 0 && top < innerHeight && row.textContent !== ''
      })
      const first = shown[0]?.textContent
      const end = shown.at(-1)?.getBoundingClientRect().bottom ?? 0
      return (
        first === String(Math.floor(window.scrollY / 30)) && end >= innerHeight
      )
    }
    w.listening = () => [w.held.scroll.size, w.held.resize.size]
  })
})

const run = <T>(page: Page, body: () => Promise<T>) => page.evaluate(body)

const IN_WINDOW = {
  'fixed height': { height: 30, scrollContainer: 'window' },
  'variable height': { height: 30, minHeight: 20, scrollContainer: 'window' },
}

for (const [kind, virtual] of Object.entries(IN_WINDOW))
  test(`${kind}: it stops listening when it leaves, with no scroll needed, and resumes when it is back`, async ({
    page,
  }) => {
    const seen = await page.evaluate(async (virtual) => {
      const w = window as any
      const list = w.make('release_back', virtual)
      const out: Record<string, any> = {}
      out.beforeItIsIn = w.listening()
      document.body.append(list)
      await w.settle()
      out.in = w.listening()
      await w.scrollTo2(3000)
      out.scrolledTo = w.rows(list)
      out.fits = w.fits(list)
      list.remove()
      await w.settle()
      out.out = w.listening()
      // out of the document it is left as it was
      await w.scrollTo2(0)
      out.rowsWhileOut = w.rows(list)
      document.body.append(list)
      await w.settle()
      out.back = w.listening()
      out.fitsAtTop = window.scrollY === 0 && w.fits(list)
      await w.scrollTo2(6000)
      out.fitsAfterScroll = window.scrollY > 5000 && w.fits(list)
      return out
    }, virtual)
    expect(seen.beforeItIsIn).toEqual([0, 0])
    expect(seen.in).toEqual([1, 1])
    expect(seen.scrolledTo).toContain(100)
    expect(seen.fits).toBe(true)
    expect(seen.out).toEqual([0, 0])
    expect(seen.rowsWhileOut).toEqual(seen.scrolledTo)
    expect(seen.back).toEqual([1, 1])
    expect(seen.fitsAtTop).toBe(true)
    expect(seen.fitsAfterScroll).toBe(true)
  })

test('moved within the document, it goes on listening', async ({ page }) => {
  const seen = await run(page, async () => {
    const w = window as any
    const list = w.make('release_move', {
      height: 30,
      scrollContainer: 'window',
    })
    const home = document.createElement('section')
    document.body.append(list, home)
    await w.settle()
    home.append(list)
    await w.settle()
    const listening = w.listening()
    await w.scrollTo2(3000)
    return { listening, rows: w.rows(list) }
  })
  expect(seen.listening).toEqual([1, 1])
  expect(seen.rows).toContain(100)
})

test('a list that has gone can be collected', async ({ page }) => {
  await run(page, async () => {
    const w = window as any
    w.refs = []
    const box = { height: '200px', overflow: 'auto' }
    for (const list of [
      w.make('release_gc1', { height: 30, scrollContainer: 'window' }),
      w.make('release_gc2', { height: 30 }, box),
      w.make('release_gc3', { height: 30, minHeight: 20 }, box),
    ]) {
      document.body.append(list)
      await w.settle()
      list.remove()
      w.refs.push(new WeakRef(list))
    }
    await w.settle()
  })
  // a collection is a request; ask until it is granted
  await expect
    .poll(
      async () => {
        await page.requestGC()
        return run(page, async () => {
          const w = window as any
          await w.settle()
          return w.refs.filter((ref: any) => ref.deref() !== undefined).length
        })
      },
      { timeout: 15_000 }
    )
    .toBe(0)
})

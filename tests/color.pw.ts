import { test, expect } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

/*
 * Color.fromCss reads the colors only a browser can (#5446, #6071).
 *
 * THE EXPECTATION IS THE BROWSER'S OWN: each color is painted on a canvas and
 * must come back as the same pixel. oklch() and friends compute to themselves,
 * so a parser that takes the numbers it finds for r, g and b read a bright teal
 * as near-black, in every engine.
 */

const dist = (name: string) =>
  readFileSync(join(__dirname, '..', 'dist', name), 'utf-8')

test('every kind of CSS color is the color the browser paints', async ({
  page,
}) => {
  await page.route('**/__tosi-test/module.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: dist('module.js'),
    })
  )
  await page.route('**/__tosi-test/blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body:
        '<!doctype html><title>color</title>' +
        '<style>body { --teal: oklch(0.7 0.15 200); color: rgb(9, 8, 7) }</style><body></body>',
    })
  )
  await page.goto('/__tosi-test/blank.html')
  const rows = await page.evaluate(async () => {
    const { Color, contrastRatio } = (await import(
      '/__tosi-test/module.js' as string
    )) as any
    const context = Object.assign(document.createElement('canvas'), {
      width: 1,
      height: 1,
    }).getContext('2d', { willReadFrequently: true })!
    const painted = (css: string) => {
      context.fillStyle = css
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
    }
    const colors: [string, string][] = [
      'tomato',
      'rgb(1 2 3)',
      'hsl(200 50% 50%)',
      'hsl(0.5turn 50% 50%)',
      'hwb(200 20% 30%)',
      'oklch(0.7 0.15 200)',
      'oklab(0.7 0.1 0.1)',
      'lab(50 40 20)',
      'lch(50 40 20)',
      'color(srgb 1 0.5 0)',
      'color(srgb-linear 0.5 0.5 0.5)',
      'color(display-p3 1 0 0)',
      'color-mix(in oklab, white, red)',
      'rgb(none 10 20)',
    ].map((css) => [css, css])
    // a canvas has no variables and no current color
    colors.push(
      ['var(--teal)', 'oklch(0.7 0.15 200)'],
      ['currentcolor', 'rgb(9, 8, 7)']
    )
    const before = document.querySelectorAll('*').length
    const read = colors.map(([css, paint]) => {
      const { r, g, b, a } = Color.fromCss(css)
      return { css, read: [r, g, b], a, painted: painted(paint) }
    })
    return {
      read,
      left: document.querySelectorAll('*').length - before,
      faint: Color.fromCss('oklab(0.7 0.1 0.1 / 0.25)').a,
      pale: contrastRatio('#000', 'oklch(0.95 0.02 100)'),
    }
  })
  for (const { css, read, a, painted } of rows.read) {
    // a pixel is rounded and Color is not
    read.forEach((channel: number, index: number) =>
      expect
        .soft(Math.abs(channel - painted[index]), `${css}: ${read}`)
        .toBeLessThanOrEqual(1)
    )
    expect.soft(a, css).toBe(1)
  }
  expect(rows.faint).toBeCloseTo(0.25, 3)
  // black on nearly white was measured at 1.19
  expect(rows.pale).toBeGreaterThan(15)
  expect(rows.left).toBe(0)
})

test('a script in <head> can resolve a color, or a variable, before <body>', async ({
  page,
}) => {
  await page.route('**/__tosi-test/module.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      // a classic script: a module waits for the whole page. main.js is
      // CommonJS, so it gets its `module`
      body: `(() => { const module = { exports: {} }, exports = module.exports;
        ${dist('main.js')}
        window.tosijs = module.exports })()`,
    })
  )
  await page.route('**/__tosi-test/head.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><head><style>:root { --teal: oklch(0.7 0.15 200) }</style>
        <script src="/__tosi-test/module.js"></script>
        <script>
          window.early = { body: document.body }
          try {
            const { Color, getCssVar } = tosijs
            early.named = Color.fromCss('rebeccapurple').html
            early.oklch = Color.fromCss('oklch(0.7 0.15 200)').html
            early.variable = Color.fromVar('--teal').html
            early.css = getCssVar('--teal')
          } catch (error) { early.error = String(error) }
        </script></head><body></body>`,
    })
  )
  await page.goto('/__tosi-test/head.html')
  const early = await page.evaluate(() => (window as any).early)
  expect(early).toEqual({
    body: null,
    named: '#663399',
    oklch: '#00b9c3',
    variable: '#00b9c3',
    css: 'oklch(0.7 0.15 200)',
  })
})

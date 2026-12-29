import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

/*
 * A form-associated component is disabled and reset the way a native control
 * is (#6112). Happy DOM has no form-associated custom elements, so none of
 * this can be asked in the unit suite.
 *
 * THE EXPECTATION IS THE BROWSER'S OWN: every step puts the same question to
 * an <input> beside the component and requires the same answer, so a wrong
 * idea of what native controls do fails here instead of being pinned.
 */

const moduleSource = readFileSync(
  join(__dirname, '..', 'dist', 'module.js'),
  'utf-8'
)

test.beforeEach(async ({ page }) => {
  await page.route('**/__tosi-test/module.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: moduleSource })
  )
  // a blank page, not the doc site: see value-commit.pw.ts
  await page.route('**/__tosi-test/blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>form-control</title><body></body>',
    })
  )
  await page.goto('/__tosi-test/blank.html')
  await page.evaluate(async () => {
    const w = window as any
    const tosijs = (w.tosijs = (await import(
      '/__tosi-test/module.js' as string
    )) as any)

    class TestField extends tosijs.Component {
      static preferredTagName = 'test-field'
      static formAssociated = true
      static initAttributes = { disabled: false }
      static shadowStyleSpec = {
        ':host': { opacity: '1' },
        ':host(:disabled)': { opacity: '0.5' },
      }
      value = ''
      content = ({ input }: any) => input({ part: 'field' })
      render() {
        const self = this as any
        self.parts.field.disabled = self.isDisabled
      }
    }
    // no declared `disabled`, no shadow root, nothing overridden
    class PlainField extends tosijs.Component {
      static preferredTagName = 'plain-field'
      static formAssociated = true
      static lightStyleSpec = {
        ':host': { opacity: '1' },
        ':host(:disabled)': { opacity: '0.5' },
      }
      value = ''
      renders = [] as boolean[]
      render() {
        this.renders.push((this as any).isDisabled)
      }
    }
    TestField.elementCreator()
    PlainField.elementCreator()

    const frame = () => new Promise(requestAnimationFrame)
    w.settle = async () => {
      await frame()
      await frame()
    }
    // the markup is parsed AFTER the elements are defined unless a test says
    // otherwise; every control has the same attributes
    w.setUp = async (attributes: string, fieldset = '') => {
      document.body.innerHTML =
        `<form><fieldset ${fieldset}>` +
        ['input', 'test-field', 'plain-field']
          .map((tag) => `<${tag} name="${tag}" ${attributes}></${tag}>`)
          .join('') +
        '</fieldset></form>'
      w.form = document.querySelector('form')
      w.fieldset = document.querySelector('fieldset')
      w.changes = [] as string[]
      w.controls = ['input', 'test-field', 'plain-field'].map((tag) =>
        document.querySelector(tag)
      )
      await w.settle()
      w.form.addEventListener('change', (event: Event) =>
        w.changes.push((event.target as Element).localName)
      )
    }
    // what a form, a stylesheet and an author can see of each control
    w.seen = async () => {
      await w.settle()
      const sent = new FormData(w.form)
      return w.controls.map((el: any) => ({
        disabled: el.matches(':disabled'),
        ownAttribute: el.hasAttribute('disabled'),
        sent: sent.get(el.localName),
      }))
    }
  })
})

/** Requires each component's answer to be the <input>'s, and returns it. */
const sameAsNative = async (page: Page) => {
  const [native, ...components] = await page.evaluate(() =>
    (window as any).seen()
  )
  for (const component of components) expect(component).toEqual(native)
  // what render() was told is what the browser says
  const told = await page.evaluate(() => {
    const [, field, plain] = (window as any).controls
    return [field.parts.field.disabled, plain.renders.at(-1)]
  })
  expect(told).toEqual([native.disabled, native.disabled])
  return native
}

const setFieldset = (page: Page, disabled: boolean) =>
  page.evaluate((disabled) => {
    ;(window as any).fieldset.disabled = disabled
  }, disabled)

test('a component is disabled with its fieldset, and only as long', async ({
  page,
}) => {
  await page.evaluate(() => (window as any).setUp('value="a"'))
  const live = { disabled: false, ownAttribute: false, sent: 'a' }
  const dead = { disabled: true, ownAttribute: false, sent: null }
  expect(await sameAsNative(page)).toEqual(live)
  // twice: the defect was that the first round could not be undone
  for (let round = 0; round < 2; round++) {
    await setFieldset(page, true)
    expect(await sameAsNative(page)).toEqual(dead)
    await setFieldset(page, false)
    expect(await sameAsNative(page)).toEqual(live)
  }
  // being disabled is not an edit
  expect(await page.evaluate(() => (window as any).changes)).toEqual([])
})

test("the author's own `disabled` survives its fieldset's", async ({
  page,
}) => {
  await page.evaluate(() => (window as any).setUp('value="a" disabled'))
  const own = { disabled: true, ownAttribute: true, sent: null }
  expect(await sameAsNative(page)).toEqual(own)
  await setFieldset(page, true)
  expect(await sameAsNative(page)).toEqual(own)
  await setFieldset(page, false)
  expect(await sameAsNative(page)).toEqual(own)
  await page.evaluate(() => {
    for (const el of (window as any).controls) el.removeAttribute('disabled')
  })
  expect(await sameAsNative(page)).toEqual({
    disabled: false,
    ownAttribute: false,
    sent: 'a',
  })
})

test('a component that starts in a disabled fieldset, or is moved in or out of one, knows it', async ({
  page,
}) => {
  await page.evaluate(() => (window as any).setUp('value="a"', 'disabled'))
  expect(await sameAsNative(page)).toMatchObject({ disabled: true })
  await page.evaluate(() => {
    const { form, controls } = window as any
    form.append(...controls)
  })
  expect(await sameAsNative(page)).toMatchObject({
    disabled: false,
    sent: 'a',
  })
  await page.evaluate(() => {
    const { fieldset, controls } = window as any
    fieldset.append(...controls)
  })
  expect(await sameAsNative(page)).toMatchObject({ disabled: true })
})

test('a component that is no form control is disabled by its own `disabled`', async ({
  page,
}) => {
  // `:disabled` never matches one, so isDisabled has to ask the property too
  const answers = await page.evaluate(async () => {
    const { Component } = (window as any).tosijs
    class PlainPanel extends Component {
      static preferredTagName = 'plain-panel'
      static initAttributes = { disabled: false }
    }
    const el = PlainPanel.elementCreator()()
    document.body.append(el)
    const asked = () => [el.isDisabled, el.matches(':disabled')]
    const before = asked()
    el.disabled = true
    return [before, asked()]
  })
  expect(answers).toEqual([
    [false, false],
    [true, false],
  ])
})

test('`:host(:disabled)` styles it, in a shadow root and out of one', async ({
  page,
}) => {
  await page.evaluate(() => (window as any).setUp(''))
  const opacity = () =>
    page.evaluate(async () => {
      await (window as any).settle()
      return ['test-field', 'plain-field'].map(
        (tag) => getComputedStyle(document.querySelector(tag)!).opacity
      )
    })
  expect(await opacity()).toEqual(['1', '1'])
  await setFieldset(page, true)
  expect(await opacity()).toEqual(['0.5', '0.5'])
  await setFieldset(page, false)
  expect(await opacity()).toEqual(['1', '1'])
})

test('a reset goes back to the value in the markup', async ({ page }) => {
  const values = () =>
    page.evaluate(async () => {
      const w = window as any
      await w.settle()
      return w.controls.map((el: any) => el.value)
    })
  const editAndReset = () =>
    page.evaluate(async () => {
      const w = window as any
      for (const el of w.controls) el.value = 'edited'
      await w.settle()
      w.form.reset()
    })
  await page.evaluate(() => (window as any).setUp('value="a"'))
  await editAndReset()
  expect(await values()).toEqual(['a', 'a', 'a'])
  // the markup as it is now, not as it was
  await page.evaluate(() => {
    for (const el of (window as any).controls) el.setAttribute('value', 'b')
  })
  await editAndReset()
  expect(await values()).toEqual(['b', 'b', 'b'])
  // and with none, empty
  await page.evaluate(() => (window as any).setUp(''))
  await editAndReset()
  expect(await values()).toEqual(['', '', ''])
})

test('the agent map says a control in a disabled fieldset is disabled', async ({
  page,
}) => {
  await page.evaluate(() => (window as any).setUp('value="a"'))
  const mapped = () =>
    page.evaluate(async () => {
      const w = window as any
      const { tosi, bind, bindings, enableAgentInterface, updates } = w.tosijs
      if (!w.agent) {
        tosi({ formMap: { native: 'n', field: 'f', plain: 'p' } })
        ;['native', 'field', 'plain'].forEach((name, index) =>
          bind(w.controls[index], `formMap.${name}`, bindings.value)
        )
        w.agent = enableAgentInterface({ global: false, expose: 'all' })
      }
      await updates()
      await w.settle()
      return ['input', 'test-field', 'plain-field'].map((tag) => {
        const record = w.agent.describe().wiring.find((r: any) => r.tag === tag)
        return record ? record.disabled === true : 'not in the map'
      })
    })
  expect(await mapped()).toEqual([false, false, false])
  await setFieldset(page, true)
  expect(await mapped()).toEqual([true, true, true])
  await setFieldset(page, false)
  expect(await mapped()).toEqual([false, false, false])
})

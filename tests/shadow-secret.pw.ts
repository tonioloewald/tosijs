import { test, expect } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

/*
 * A component that draws a password field, in REAL engines (1.11.0).
 *
 * The supported pattern binds a Component's value on its HOST while the
 * password field sits in its shadow tree. The screen shows dots, so the host's
 * describe() record must not print the value; that is decided from the
 * element, by asking whether the host's own shadow root holds a password
 * field. happy-dom is not a trustworthy witness for shadow roots, so a real
 * engine answers here (CLAUDE.md: an environment-suppressed assertion is a
 * passing test that proves nothing).
 *
 * State is returned as it is: read() is the data, describe() is the screen
 * (DECISIONS.md, "The agent surface is a user interface").
 */

const moduleSource = readFileSync(
  join(__dirname, '..', 'dist', 'module.js'),
  'utf-8'
)

test('a component drawing a password field: the host record withholds the value', async ({
  page,
}) => {
  await page.route('**/__tosi-test/module.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: moduleSource })
  )
  await page.goto('/')

  const result = await page.evaluate(async () => {
    const { tosi, elements, bind, bindings, updates, enableAgentInterface } =
      await import('/__tosi-test/module.js')

    tosi({ creds: { user: 'ada', password: 'hunter2' } })
    await updates()

    const host = document.createElement('div')
    host.id = 'pw-host'
    document.body.append(host)
    host
      .attachShadow({ mode: 'open' })
      .append(elements.input({ type: 'password' }))
    bind(host, 'creds.password', bindings.value)
    await updates()

    const agent = enableAgentInterface({ quiet: true, expose: 'all' })
    const description = agent.describe()
    const out = {
      record: description.wiring.find((r: any) => r.id === 'pw-host'),
      described: JSON.stringify(description),
      direct: agent.read('creds.password'),
    }
    agent.disable()
    host.remove()
    return out
  })

  expect(result.record).toBeDefined()
  expect(result.record.secret).toBe(true)
  expect(result.record.value).toBe('⟷ creds.password')
  expect(result.described).not.toContain('hunter2')
  expect(result.direct).toBe('hunter2')
})

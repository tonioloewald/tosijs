import { test, expect } from 'bun:test'
import { Glob } from 'bun'

/*
 * WHAT A RELEASE SAYS ABOUT ITSELF. Between releases the docs say "the next
 * release (unreleased)" and name a version nobody has decided yet, and nothing
 * looked at either when the version was bumped: 1.12.0's review found
 * Migration.md's heading and seven "since 1.11.2" (M7).
 *
 * The CHANGELOG decides. While it has an [Unreleased] section the rest may
 * speak of a release to come; once that section has a number, nothing may.
 */
const changelog = await Bun.file('CHANGELOG.md').text()
const released = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map(
  ([, version]) => version
)
const pending = /^## \[Unreleased\]/m.test(changelog)

const docs = ['Migration.md', 'Building-Apps.md', 'React.md', 'SECURITY.md']
for (const pattern of ['src/*.ts', 'src/docs/*.md'])
  docs.push(...new Glob(pattern).scanSync('.'))

test('the CHANGELOG has a section for this version, or one pending', async () => {
  const { version } = await Bun.file('package.json').json()
  expect(released).toContain(version)
  expect(released.length).toBeGreaterThan(30)
})

test('only a pending release is called unreleased', async () => {
  const migration = await Bun.file('Migration.md').text()
  expect(pending || !/\(unreleased\)/i.test(migration)).toBe(true)
})

test('every version the docs date something by was released, or is next', async () => {
  const order = (version: string) =>
    version.split('.').reduce((sum, n) => sum * 1000 + Number(n), 0)
  // (the CHANGELOG starts at 1.6.0)
  const oldest = Math.min(...released.map(order))
  const newest = Math.max(...released.map(order))
  const wrong: string[] = []
  let dated = 0
  for (const file of docs) {
    // (index-iife.ts builds the doc site, and dates things by tosijs-ui)
    if (/\.test\.ts$|index-iife/.test(file)) continue
    const text = await Bun.file(file).text()
    for (const [said, version] of text.matchAll(
      /\b(?:since|before|until|fixed in|planned for) (\d+\.\d+\.\d+)/gi
    )) {
      dated++
      if (released.includes(version) || order(version) < oldest) continue
      if (pending && order(version) > newest) continue
      wrong.push(`${file}: ${said}`)
    }
  }
  expect(wrong).toEqual([])
  expect(dated).toBeGreaterThan(20)
})

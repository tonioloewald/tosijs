import { test, expect } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { checkBoxes } from './box-check'
import { tosi } from './xin-proxy'
import { tosiValue } from './metadata'
import { updates } from './path-listener'

const ROOT = process.cwd()

/*
 * EACH FORM IS RUN AND CHECKED, and the two have to agree.
 *
 * A form is a mistake when its answer can't change with the data, or when it
 * throws. So each runs against EMPTY and FULL, which differ in everything, and
 * the runtime says which list it belongs in; checkBoxes() reads the same text
 * against the BUILT types. If a type change blinds the check, or the runtime
 * starts to answer one of these, this fails.
 */
const TYPES = `
interface State {
  flag: boolean
  name: string
  also: string
  count: number
  nick: string | null
  user?: { name: string; admin: boolean }
  items: number[]
  rows: { id: number; done: boolean }[]
  onDone?: () => string
  record: { value: boolean }
}`
const empty = () => ({
  flag: false,
  name: '',
  also: 'Ada',
  count: 0,
  nick: null,
  items: [],
  rows: [{ id: 1, done: false }],
  record: { value: false },
})
const full = () => ({
  flag: true,
  name: 'Ada',
  also: 'Ada',
  count: 5,
  nick: 'Bo',
  user: { name: 'Ada', admin: true },
  items: [1],
  rows: [{ id: 1, done: true }],
  onDone: () => 'done',
  record: { value: true },
})

const WRONG = `
app.flag ? 1 : 2
!app.flag
!(app.flag)
Boolean(app.flag)
(() => { if (app.flag) return 1; return 2 })()
(() => { while (app.flag) return 1; return 2 })()
(() => { for (; app.flag; ) return 1; return 2 })()
(() => { let n = 0; do { n++ } while (n < 3 && app.flag); return n })()
app.flag && 'x'
(app.count > -1 && app.flag) ? 1 : 2
(app.count > 99 || app.flag) ? 1 : 2
(app.count > 99 ? 0 : app.flag) ? 1 : 2
(app.count > -1 ? app.flag : 0) ? 1 : 2
(app.nick.value ?? app.flag) ? 1 : 2
app.flag! ? 1 : 2
(0, app.flag) ? 1 : 2
tosiValue(app.name || 'none') === 'none'
tosiValue(app.nick ?? 'none') === 'none'
(() => { app.name ||= 'new' as any; return app.name.value === 'new' })()
(() => { app.nick ??= 'new' as any; return app.nick.value === 'new' })()
(() => { app.nick &&= 'new' as any; return app.nick.value === 'new' })()
app.name === 'Ada'
'Ada' !== app.name
app.name === app.also
app.name == app.also
app.nick === null
app.nick == null
app.user != undefined
(() => { switch (app.name) { case 'Ada': return 1 } return 2 })()
(() => { switch ('Ada' as any) { case app.name: return 1 } return 2 })()
typeof app.nick === 'string'
app.onDone?.()
app.onDone ? 1 : 2
app.user ? 1 : 2
app.user.admin ? 1 : 2
app.items.length ? 1 : 2
app.items.length === 0
app.rows[0].done ? 1 : 2
app.rows.find((row) => row.id === 1)!.done ? 1 : 2
(() => { for (const row of app.rows) if (row.done) return 1; return 2 })()
app.record.value ? 1 : 2
`
const RIGHT = `
app.flag.value ? 1 : 2
!app.flag.value
app.flag.value && 'x'
app.name.value || 'none'
app.nick.value ?? 'none'
app.name.value === 'Ada'
app.nick.value == null
app.name == 'Ada'
app.count == 5
app.flag != true
app.count > 3
app.count + 1
\`\${app.name}\` ? 1 : 2
typeof app.nick.value === 'string'
typeof app.onDone === 'function'
app.onDone.value ? app.onDone() : 'none'
tosiValue(app.user?.name) === 'Ada'
app.items.length.value === 0
app.rows.find((row) => row.done) ? 1 : 2
app.rows.filter((row) => row.done).length
app.record.value.value ? 1 : 2
`
// Wrong, and nothing in the types says so: src/docs/eslint.md lists these
const UNSEEN = `
(app.flag as any) ? 1 : 2
[0].filter(() => app.flag).length
`
const forms = (list: string) => list.trim().split('\n')

const HEAD = `import { tosi, tosiValue } from './index'
${TYPES}
const { app } = tosi({ app: {} as State })
`
const FIRST = HEAD.split('\n').length

const DIST_FILE = `${ROOT}/dist/.box-forms.ts`
const options: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  types: [],
}
// one form to a line, in a file that exists only in memory
const programOf = (lines: string[]): ts.Program => {
  const text = HEAD + lines.map((line) => `;${line}`).join('\n')
  const host = ts.createCompilerHost(options)
  const { getSourceFile, fileExists } = host
  host.fileExists = (name) => name === DIST_FILE || fileExists(name)
  host.getSourceFile = (name, ...rest) =>
    name === DIST_FILE
      ? ts.createSourceFile(name, text, ts.ScriptTarget.ES2022, true)
      : getSourceFile(name, ...rest)
  return ts.createProgram([DIST_FILE], options, host)
}
const reported = (lines: string[]): string[] => {
  const hit = new Set(
    checkBoxes(ts, programOf(lines)).map(({ line }) => line - FIRST)
  )
  return lines.filter((_line, index) => hit.has(index))
}

const transpiler = new Bun.Transpiler({ loader: 'ts' })
const answer = async (form: string, state: object): Promise<string> => {
  const { app } = tosi({ app: state }) as any
  await updates()
  const run = new Function(
    'app',
    'tosiValue',
    transpiler.transformSync(`globalThis.boxFormAnswer = ${form}`)
  )
  try {
    run(app, tosiValue)
    return String(JSON.stringify((globalThis as any).boxFormAnswer))
  } catch {
    return 'throws'
  } finally {
    delete (globalThis as any).boxFormAnswer
  }
}
// what the runtime says is wrong, whatever the lists above say
const reallyWrong = async (lines: string[]): Promise<string[]> => {
  const wrong: string[] = []
  for (const form of lines) {
    const [a, b] = [await answer(form, empty()), await answer(form, full())]
    if (a === b || a === 'throws' || b === 'throws') wrong.push(form)
  }
  return wrong
}

test('a form is reported exactly when the runtime gets it wrong', async () => {
  const lines = [...forms(WRONG), ...forms(RIGHT)]
  expect(await reallyWrong(lines)).toEqual(forms(WRONG))
  expect(reported(lines)).toEqual(forms(WRONG))
}, 60_000)

test('what the docs say it cannot see, it does not see', async () => {
  expect(await reallyWrong(forms(UNSEEN))).toEqual(forms(UNSEEN))
  expect(reported(forms(UNSEEN))).toEqual([])
}, 60_000)

test('doing what the message says ends the report', () => {
  // `app.onDone?.()` is told to test first, which is a different statement
  const lines = forms(WRONG).filter((form) => !form.includes('?.()'))
  const said = checkBoxes(ts, programOf(lines))
  const fixed = lines.map((form, index) => {
    // from the right, so that the columns of what is left stay true
    for (const { message, column, line, start, end } of said.toReversed()) {
      if (line - FIRST !== index) continue
      const value = message.match(/[^`]+(?=`$)/)![0]
      const at = column - 2 // the line's own `;`
      form =
        form.slice(0, at) +
        value.replace(/^typeof /, '') +
        form.slice(at + end - start)
    }
    return form
  })
  expect(fixed.filter((form, index) => form === lines[index])).toEqual([])
  expect(reported(fixed)).toEqual([])
}, 60_000)

test('each message names the box, the problem and what to write', () => {
  const messages = (form: string) =>
    checkBoxes(ts, programOf([form])).map(({ message }) => message)
  expect(messages('app.flag ? 1 : 2')).toEqual([
    '`app.flag` is a box, and a box is always truthy. Test its value: `app.flag.value`',
  ])
  expect(messages("app.nick ?? 'none'")).toEqual([
    '`app.nick` is a box, never null or undefined, so `??` never uses the fallback. Ask its value: `app.nick.value`',
  ])
  expect(messages("'Ada' !== app.name")).toEqual([
    '`app.name` is a box, and `!==` compares the box, not what it holds. Compare its value: `app.name.value`',
  ])
  expect(messages('typeof app.name')).toEqual([
    "`app.name` is a box, so its type is always 'object'. Ask its value: `typeof app.name.value`",
  ])
  expect(messages('app.onDone?.()')).toEqual([
    '`app.onDone` is a box even when it holds no function, so `?.()` calls it and throws. Test its value first: `if (app.onDone.value) app.onDone()`',
  ])
  // the data's own `value` hides the box's
  expect(messages('!app.record')).toEqual([
    '`app.record` is a box, and a box is always truthy. Test its value: `app.record.tosi.value`',
  ])
}, 60_000)

/*
 * THE TWO WAYS IN, as src/docs/eslint.md gives them: its own code, run on a
 * project of its own. In a child process, because Happy DOM (preloaded here)
 * replaces the AbortSignal that ESLint hands to node.
 */
test('the config and the script in the docs both report every mistake', async () => {
  const page = await Bun.file(`${ROOT}/src/docs/eslint.md`).text()
  const [, config, script] = [
    ...page.matchAll(/^```typescript\n([\s\S]*?)^```$/gm),
  ].map(([, code]) => code)
  expect(config).toContain('no-bare-box')
  expect(script).toContain('checkBoxes(ts, program)')

  const lines = [...forms(WRONG), ...forms(RIGHT)]
  const program = programOf(lines)
  const expected = checkBoxes(ts, program).map(
    ({ line, column, message }) => `${line}:${column} ${message}`
  )
  expect(expected.length).toBeGreaterThan(forms(WRONG).length)

  // what runs is this source; what is type-checked is the built .d.ts
  const source = (code: string) =>
    code.replace('tosijs/eslint', `${ROOT}/src/box-check`)
  const dir = mkdtempSync(join(tmpdir(), 'tosijs-eslint-'))
  const run = (...args: string[]) => {
    const { stdout, stderr } = Bun.spawnSync(['bun', '--bun', ...args], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
    })
    return { out: stdout.toString(), err: stderr.toString() }
  }
  try {
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'))
    const files = {
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          strict: true,
          module: 'esnext',
          target: 'es2022',
          moduleResolution: 'bundler',
          skipLibCheck: true,
          types: [],
        },
        include: ['src'],
      }),
      'src/app.ts': program
        .getSourceFile(DIST_FILE)!
        .text.replace(`'./index'`, `'${ROOT}/dist/index'`),
      'eslint.config.mjs': source(config),
      'untyped.config.mjs': source(config).replace(/^.*projectService.*$/m, ''),
      'check.ts': source(script),
      'types/config.mts': config,
      'types/script.mts': script,
      'types/tsconfig.json': JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'nodenext',
          target: 'es2022',
          skipLibCheck: true,
          types: [],
          paths: { 'tosijs/eslint': [`${ROOT}/dist/box-check.d.ts`] },
        },
      }),
    }
    for (const [name, text] of Object.entries(files)) {
      await Bun.write(join(dir, name), text)
    }

    const eslint = ['node_modules/.bin/eslint', '--format', 'json', 'src']
    const linted = run(...eslint)
    expect(linted.err).toBe('')
    expect(
      JSON.parse(linted.out)[0].messages.map(
        ({ line, column, message }: any) => `${line}:${column} ${message}`
      )
    ).toEqual(expected)

    const checked = run('check.ts')
    expect(checked.err).toBe('')
    expect(
      checked.out
        .trim()
        .split('\n')
        .map((line) => line.replace(/^.*app\.ts:/, ''))
    ).toEqual(expected)

    // both compile as a strict nodenext project, the pickiest about imports
    expect(run('node_modules/.bin/tsc', '-p', 'types')).toEqual({
      out: '',
      err: '',
    })

    // with no types to go on, it says what is missing
    expect(run(...eslint, '--config', 'untyped.config.mjs').err).toContain(
      'parserOptions.projectService'
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 120_000)

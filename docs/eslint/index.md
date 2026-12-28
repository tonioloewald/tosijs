# tosijs/eslint (box check)
<!--{ "parent": "entry-points", "order": 3, "description": "tosijs/eslint finds the places where a box is used as if it were its value: if (app.flag), app.name === 'Ada', app.nick ?? 'none'. An ESLint rule, and the same check as a function." }-->

`tosi()` gives you [boxes](/xin/#comparing), and a box is an object, so it is
always truthy and never `===` the value it holds. This compiles, and is wrong:

```typescript
if (app.isAdmin) showAdminTools() // always shows them
```

TypeScript says nothing, because testing an object is legal. `tosijs/eslint`
finds these and says what to write instead:

> `app.isAdmin` is a box, and a box is always truthy. Test its value:
> `app.isAdmin.value`

## With ESLint

The rule needs types, so it needs
[typescript-eslint](https://typescript-eslint.io/getting-started/typed-linting/)
with `projectService` on:

```typescript
// eslint.config.mjs
import tseslint from 'typescript-eslint'
import { tosijs } from 'tosijs/eslint'

export default tseslint.config({
  files: ['src/**/*.ts'],
  extends: [tseslint.configs.base],
  languageOptions: { parserOptions: { projectService: true } },
  plugins: { tosijs },
  rules: { 'tosijs/no-bare-box': 'error' },
})
```

## Without ESLint

`checkBoxes()` is the same check as a function. Give it your TypeScript and a
program; tosijs doesn't depend on either.

```typescript
// check-boxes.ts
import ts from 'typescript'
import { checkBoxes } from 'tosijs/eslint'

const { fileNames, options } = ts.getParsedCommandLineOfConfigFile(
  'tsconfig.json',
  {},
  { ...ts.sys, onUnRecoverableConfigFileDiagnostic: console.error }
)!
const program = ts.createProgram(fileNames, options)

for (const { file, line, column, message } of checkBoxes(ts, program)) {
  console.log(`${file}:${line}:${column} ${message}`)
}
```

It checks the program's own files. Pass an array of source files as a third
argument to check only those.

## What it reports

Only code whose answer cannot depend on the value, or that throws:

| you wrote | what happens | write |
| --- | --- | --- |
| `if (app.flag)`, `!app.flag`, `app.flag ? a : b`, `while`, `Boolean()` | always truthy | `app.flag.value` |
| `app.flag && x`, `app.name \|\| x` (and `&&=`, `\|\|=`) | always truthy | `app.flag.value && x` |
| `app.nick ?? 'none'` (and `??=`) | never the fallback | `app.nick.value ?? 'none'` |
| `app.name === 'Ada'`, `!==`, `switch (app.name)` | never equal | `app.name.value === 'Ada'` |
| `app.nick == null`, `app.a == app.b` | never equal | `app.nick.value == null` |
| `typeof app.name === 'string'` | always `'object'` | `typeof app.name.value` |
| `app.onDone?.()` | throws when there is no function | `if (app.onDone.value) app.onDone()` |

These are right, and it leaves them alone:

- `app.count > 3`, `app.count + 1` and `app.count == 5`: JavaScript asks the
  box for its value.
- `typeof app.onDone === 'function'`: a box holding a function is callable.
- `app.user?.name`: the `?.` does nothing, and the answer is right without it.

## What it can't see

- **Anything typed `any`**, and plain JavaScript that isn't in the program.
- **A box returned from a callback**, as in `ids.filter((id) => app.on[id])`.
- **A value that may or may not be a box** (`string | BoxedProxy<string>`),
  which can't be called wrong either way.

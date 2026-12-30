// Finds a box used as if it were its value: `if (app.flag)`. Published as
// `tosijs/eslint`; src/docs/eslint.md is its page.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type * as TS from 'typescript'
import { version } from './version'

/** A place where a box is used as if it were its value. */
export interface BoxMistake {
  /** the file, as the program names it */
  file: string
  /** 1-based, as editors and tsc print them */
  line: number
  column: number
  /** where the box is in the file's text */
  start: number
  end: number
  /** what is wrong and what to write instead */
  message: string
}

/**
 * Finds the places in a program where a box is used as if it were its value.
 * `ts` is the TypeScript the program was made with.
 */
export function checkBoxes(
  ts: typeof TS,
  program: TS.Program,
  files: readonly TS.SourceFile[] = program
    .getSourceFiles()
    .filter(
      (file) =>
        !file.isDeclarationFile &&
        !program.isSourceFileFromExternalLibrary(file)
    )
): BoxMistake[] {
  const { SyntaxKind, TypeFlags } = ts
  const checker = program.getTypeChecker()
  const found: BoxMistake[] = []

  const partsOf = (node: TS.Node): TS.Type[] => {
    const type = checker.getTypeAtLocation(node)
    return type.isUnion() ? type.types : [type]
  }
  const isBoxType = (type: TS.Type): boolean =>
    ['tosi', 'observe', 'path'].every((name) => type.getProperty(name) != null)
  // Every part has to be a box: a `Box | undefined` may be tested.
  const isBox = (node: TS.Node): boolean => partsOf(node).every(isBoxType)

  const bare = (node: TS.Expression): TS.Expression =>
    ts.isParenthesizedExpression(node) ? bare(node.expression) : node

  // A call that makes an element: `li({ class: … }, …)`.
  const makesElement = (call: TS.CallExpression): boolean =>
    /(Element|Fragment)Creator$/.test(
      checker.getTypeAtLocation(call.expression).aliasSymbol?.name ?? ''
    )
  const isListTemplate = ({ parent }: TS.Node): boolean =>
    ts.isCallExpression(parent) &&
    ts.isPropertyAccessExpression(parent.expression) &&
    /listBinding$/i.test(parent.expression.name.text)

  // CODE THAT MAKES AN ELEMENT RUNS ONCE, and a list template once for all its
  // rows, so `.value` there is right for a moment, or (in a template, which
  // runs before there is a row) never. What it needs is a binding, so that is
  // what the message says (1.12.0 review, M6). An event handler inside one runs
  // later, and there `.value` is right. Undefined for any other code.
  const bindingAdvice = (node: TS.Node, box: string): string | undefined => {
    const bind = (when: string, code: string) =>
      `${when}, so bind it: \`${box}.tosi.as((value) => ${code})\``
    // from what the element creator is handed, down to the box
    const down: TS.Node[] = [node]
    for (let at = node; ; at = at.parent, down.unshift(at)) {
      const { parent } = at
      if (parent == null) return undefined
      if (ts.isFunctionLike(parent)) {
        return isListTemplate(parent)
          ? bind('A list template runs once, for all its rows', '…')
          : undefined
      }
      if (
        ts.isCallExpression(parent) &&
        at !== parent.expression &&
        makesElement(parent)
      )
        break
    }
    // What to bind is the whole child, or the whole value of a prop (a class
    // map or array is one value; each entry of a `style` can be bound).
    const [argument, prop, value, entry, inner] = down
    let whole = argument
    if (ts.isObjectLiteralExpression(argument)) {
      if (!ts.isPropertyAssignment(prop)) return undefined
      whole =
        prop.name.getText() === 'style' &&
        ts.isObjectLiteralExpression(value) &&
        ts.isPropertyAssignment(entry)
          ? inner
          : value
    }
    const boxText = node.getText()
    let code = whole.getText()
    const renameBox = (at: TS.Node): void => {
      if (
        at.getText() === boxText &&
        !ts.isPropertyAccessExpression(at.parent)
      ) {
        // measured from the end, which the renames before this one didn't move
        const start = code.length - (whole.getEnd() - at.getStart())
        code =
          code.slice(0, start) + 'value' + code.slice(start + boxText.length)
      } else ts.forEachChild(at, renameBox)
    }
    renameBox(whole)
    return bind(
      'This runs once, when the element is made',
      (ts.isObjectLiteralExpression(whole) ? `(${code})` : code).replace(
        /\s+/g,
        ' '
      )
    )
  }

  // Reports `tested` if it is a box: `problem` finishes "`app.flag` is a
  // box", and `fix` says what to write where the answer is wanted once.
  const check = (
    tested: TS.Expression,
    problem: string,
    fix: (value: string, box: string) => string
  ): void => {
    const node = bare(tested)
    if (!isBox(node)) return
    const file = node.getSourceFile()
    const start = node.getStart(file)
    const { line, character } = file.getLineAndCharacterOfPosition(start)
    const written = node.getText(file).replace(/\s+/g, ' ')
    const box = ts.isLeftHandSideExpression(node) ? written : `(${written})`
    // data with a `value` of its own hides the box's
    const own = checker.getTypeAtLocation(node).getProperty('value')
    const hidden =
      own != null && isBoxType(checker.getTypeOfSymbolAtLocation(own, node))
    const value = `${box}.${hidden ? 'tosi.value' : 'value'}`
    found.push({
      file: file.fileName,
      line: line + 1,
      column: character + 1,
      start,
      end: node.getEnd(),
      message: `\`${box}\` is a box${problem}. ${
        bindingAdvice(node, box) ?? fix(value, box)
      }`,
    })
  }

  // `tested` is tested for truth. The left of `a && b` is visited as a test of
  // its own, so here only the right is left to ask about.
  const condition = (tested: TS.Expression | undefined): void => {
    if (tested == null) return
    const node = bare(tested)
    if (ts.isBinaryExpression(node) && passesRightThrough(node)) {
      condition(node.right)
    } else if (ts.isConditionalExpression(node)) {
      condition(node.whenTrue)
      condition(node.whenFalse)
    } else {
      check(
        node,
        ', and a box is always truthy',
        (value) => `Test its value: \`${value}\``
      )
    }
  }
  const passesRightThrough = ({ operatorToken }: TS.BinaryExpression) =>
    [
      SyntaxKind.AmpersandAmpersandToken,
      SyntaxKind.BarBarToken,
      SyntaxKind.QuestionQuestionToken,
    ].includes(operatorToken.kind)

  // `==` asks a box for its value when the other side is a string, number or
  // boolean. Against null, or an object, it compares the box itself.
  const neverPrimitive = (type: TS.Type): boolean =>
    isBoxType(type) ||
    (type.flags &
      (TypeFlags.Null |
        TypeFlags.Undefined |
        TypeFlags.Object |
        TypeFlags.NonPrimitive)) !==
      0
  const comparison = (
    left: TS.Expression,
    right: TS.Expression,
    how: string
  ): void => {
    const loose = how === '==' || how === '!='
    for (const [side, other] of [
      [left, right],
      [right, left],
    ]) {
      if (loose && !partsOf(other).every(neverPrimitive)) continue
      check(
        side,
        `, and \`${how}\` compares the box, not what it holds`,
        (value) => `Compare its value: \`${value}\``
      )
    }
  }

  const visit = (node: TS.Node): void => {
    if (
      ts.isIfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node)
    ) {
      condition(node.expression)
    } else if (ts.isForStatement(node) || ts.isConditionalExpression(node)) {
      condition(node.condition)
    } else if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === SyntaxKind.ExclamationToken
    ) {
      condition(node.operand)
    } else if (ts.isBinaryExpression(node)) {
      const { left, right, operatorToken } = node
      switch (operatorToken.kind) {
        case SyntaxKind.AmpersandAmpersandToken:
        case SyntaxKind.AmpersandAmpersandEqualsToken:
        case SyntaxKind.BarBarToken:
        case SyntaxKind.BarBarEqualsToken:
          condition(left)
          break
        case SyntaxKind.QuestionQuestionToken:
        case SyntaxKind.QuestionQuestionEqualsToken:
          check(
            left,
            ', never null or undefined, so `??` never uses the fallback',
            (value) => `Ask its value: \`${value}\``
          )
          break
        case SyntaxKind.EqualsEqualsToken:
        case SyntaxKind.EqualsEqualsEqualsToken:
        case SyntaxKind.ExclamationEqualsToken:
        case SyntaxKind.ExclamationEqualsEqualsToken:
          comparison(left, right, operatorToken.getText())
      }
    } else if (ts.isSwitchStatement(node)) {
      check(
        node.expression,
        ', so no `case` ever matches it',
        (value) => `Switch on its value: \`${value}\``
      )
      for (const { expression } of node.caseBlock.clauses.filter(
        ts.isCaseClause
      )) {
        check(
          expression,
          ', so this `case` never matches',
          (value) => `Use its value: \`${value}\``
        )
      }
    } else if (ts.isTypeOfExpression(node)) {
      // a box that holds a function is one: `typeof app.save === 'function'`
      const holdsFunction = partsOf(node.expression).some(
        (type) => type.getCallSignatures().length > 0
      )
      if (!holdsFunction) {
        check(
          node.expression,
          ", so its type is always 'object'",
          (value) => `Ask its value: \`typeof ${value}\``
        )
      }
    } else if (ts.isCallExpression(node)) {
      const callee = bare(node.expression)
      if (
        ts.isIdentifier(callee) &&
        callee.text === 'Boolean' &&
        node.arguments.length === 1
      ) {
        condition(node.arguments[0])
      } else if (node.questionDotToken != null) {
        check(
          callee,
          ' even when it holds no function, so `?.()` calls it and throws',
          (value, box) => `Test its value first: \`if (${value}) ${box}()\``
        )
      }
    }
    ts.forEachChild(node, visit)
  }
  files.forEach(visit)
  return found.sort((a, b) =>
    a.file === b.file ? a.start - b.start : a.file < b.file ? -1 : 1
  )
}

// What the rule uses of ESLint and typescript-eslint, so that a consumer's
// types don't need either.
interface LintContext {
  cwd: string
  sourceCode: {
    ast: unknown
    parserServices?: {
      program?: TS.Program | null
      esTreeNodeToTSNodeMap?: { get(node: any): TS.Node }
    }
    getLocFromIndex(index: number): { line: number; column: number }
  }
  report(problem: {
    message: string
    loc: Record<'start' | 'end', { line: number; column: number }>
  }): void
}

const noBareBox = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: "Don't use a box as if it were its value",
      url: 'https://tosijs.net/eslint/',
    },
    schema: [],
  },
  create(context: any) {
    const { cwd, sourceCode, report }: LintContext = context
    return {
      Program(): void {
        const { program, esTreeNodeToTSNodeMap } =
          sourceCode.parserServices ?? {}
        if (program == null || esTreeNodeToTSNodeMap == null) {
          throw new Error(
            'tosijs/no-bare-box needs type information: use the typescript-eslint parser with parserOptions.projectService. See https://tosijs.net/eslint/#with-eslint'
          )
        }
        // the project's TypeScript, which is the one its parser uses
        const ts: typeof TS = createRequire(join(cwd, 'package.json'))(
          'typescript'
        )
        const file = esTreeNodeToTSNodeMap.get(sourceCode.ast)
        if (!ts.isSourceFile(file)) {
          throw new Error(
            `tosijs/no-bare-box: the parser uses a different TypeScript from the one in ${cwd} (${ts.version}). Install one version for both.`
          )
        }
        for (const { message, start, end } of checkBoxes(ts, program, [file])) {
          report.call(context, {
            message,
            loc: {
              start: sourceCode.getLocFromIndex(start),
              end: sourceCode.getLocFromIndex(end),
            },
          })
        }
      },
    }
  },
}

/**
 * The ESLint plugin: one rule, `no-bare-box`. Not a default export, because the
 * package's types are read as CommonJS under `nodenext`, where a default import
 * is the whole module and `plugins: { tosijs }` doesn't compile.
 */
export const tosijs = {
  meta: { name: 'tosijs', version },
  rules: { 'no-bare-box': noBareBox },
}

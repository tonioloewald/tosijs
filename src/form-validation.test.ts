import { test, expect, describe, beforeAll } from 'bun:test'
import type { ElementCreator } from './xin-types'
import { validateAgainstConstraints } from './form-validation'
import { Component } from './component'

// Mock ElementInternals — tracks setValidity calls for assertions
function mockInternals() {
  const calls: { flags: ValidityStateFlags; message?: string; anchor?: any }[] =
    []
  let currentFlags: ValidityStateFlags = {}
  let currentMessage = ''

  return {
    calls,
    get validity() {
      // Build a ValidityState-like object from current flags
      return {
        valueMissing: !!currentFlags.valueMissing,
        typeMismatch: !!currentFlags.typeMismatch,
        patternMismatch: !!currentFlags.patternMismatch,
        tooLong: !!currentFlags.tooLong,
        tooShort: !!currentFlags.tooShort,
        rangeUnderflow: !!currentFlags.rangeUnderflow,
        rangeOverflow: !!currentFlags.rangeOverflow,
        stepMismatch: !!currentFlags.stepMismatch,
        badInput: !!currentFlags.badInput,
        customError: !!currentFlags.customError,
        get valid() {
          return !Object.values(currentFlags).some(Boolean)
        },
      } as ValidityState
    },
    get validationMessage() {
      return currentMessage
    },
    willValidate: true,
    setValidity(flags: ValidityStateFlags, message?: string, anchor?: any) {
      currentFlags = flags
      currentMessage = message ?? ''
      calls.push({ flags, message, anchor })
    },
    setFormValue() {},
    checkValidity() {
      const valid = !Object.values(currentFlags).some(Boolean)
      return valid
    },
    reportValidity() {
      return this.checkValidity()
    },
    states: new Set<string>(),
  }
}

// Helper: create an element with mock internals and optional attributes
function makeElement(
  attrs: Record<string, string> = {}
): HTMLElement & { internals: ReturnType<typeof mockInternals> } {
  const el = document.createElement('div') as any
  el.internals = mockInternals()
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v)
  }
  return el
}

describe('validateAgainstConstraints', () => {
  test('valid value with no constraints — clears validity', () => {
    const el = makeElement()
    validateAgainstConstraints(el, 'hello')
    expect(el.internals.calls.length).toBe(1)
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('empty value with no required — valid', () => {
    const el = makeElement()
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('required — empty value triggers valueMissing', () => {
    const el = makeElement({ required: '' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags.valueMissing).toBe(true)
    expect(el.internals.calls[0].message).toBe('Please fill out this field.')
  })

  test('required — non-empty value is valid', () => {
    const el = makeElement({ required: '' })
    validateAgainstConstraints(el, 'hello')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('minlength — too short triggers tooShort', () => {
    const el = makeElement({ minlength: '5' })
    validateAgainstConstraints(el, 'abc')
    expect(el.internals.calls[0].flags.tooShort).toBe(true)
    expect(el.internals.calls[0].message).toBe(
      'Please use at least 5 characters.'
    )
  })

  test('minlength — exact length is valid', () => {
    const el = makeElement({ minlength: '3' })
    validateAgainstConstraints(el, 'abc')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('minlength — longer than min is valid', () => {
    const el = makeElement({ minlength: '3' })
    validateAgainstConstraints(el, 'abcdef')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('maxlength — too long triggers tooLong', () => {
    const el = makeElement({ maxlength: '5' })
    validateAgainstConstraints(el, 'abcdefgh')
    expect(el.internals.calls[0].flags.tooLong).toBe(true)
    expect(el.internals.calls[0].message).toBe(
      'Please use no more than 5 characters.'
    )
  })

  test('maxlength — exact length is valid', () => {
    const el = makeElement({ maxlength: '5' })
    validateAgainstConstraints(el, 'abcde')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('pattern — mismatch triggers patternMismatch', () => {
    const el = makeElement({ pattern: '[a-z]+' })
    validateAgainstConstraints(el, 'ABC123')
    expect(el.internals.calls[0].flags.patternMismatch).toBe(true)
    expect(el.internals.calls[0].message).toBe(
      'Please match the requested format.'
    )
  })

  test('pattern — match is valid', () => {
    const el = makeElement({ pattern: '[a-z]+' })
    validateAgainstConstraints(el, 'hello')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('pattern — empty value skips pattern check', () => {
    const el = makeElement({ pattern: '[a-z]+' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('pattern — anchored to full string (partial match fails)', () => {
    const el = makeElement({ pattern: '[a-z]+' })
    validateAgainstConstraints(el, 'hello123')
    expect(el.internals.calls[0].flags.patternMismatch).toBe(true)
  })

  test('invalid regex pattern is silently skipped', () => {
    const el = makeElement({ pattern: '[invalid(' })
    validateAgainstConstraints(el, 'anything')
    // No patternMismatch since the regex is invalid
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('minlength — empty optional field is valid (matches native HTML5)', () => {
    const el = makeElement({ minlength: '5' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags).toEqual({})
  })

  test('multiple constraints — first failing message wins', () => {
    const el = makeElement({ required: '', minlength: '5' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags.valueMissing).toBe(true)
    expect(el.internals.calls[0].flags.tooShort).toBeUndefined()
    expect(el.internals.calls[0].message).toBe('Please fill out this field.')
  })

  test('minlength + pattern — both can fail, first failing message wins', () => {
    const el = makeElement({ minlength: '3', pattern: '[a-z]+' })
    validateAgainstConstraints(el, 'A')
    expect(el.internals.calls[0].flags.tooShort).toBe(true)
    expect(el.internals.calls[0].flags.patternMismatch).toBe(true)
    expect(el.internals.calls[0].message).toBe(
      'Please use at least 3 characters.'
    )
  })

  test('no internals — early return, no crash', () => {
    const el = document.createElement('div') as any
    // no internals property at all
    validateAgainstConstraints(el, 'test')
    // Just verifying no error is thrown
  })

  test('clears validity when value becomes valid', () => {
    const el = makeElement({ required: '' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].flags.valueMissing).toBe(true)

    validateAgainstConstraints(el, 'now valid')
    expect(el.internals.calls[1].flags).toEqual({})
  })

  test('anchor element is passed to setValidity on error', () => {
    const el = makeElement({ required: '' })
    validateAgainstConstraints(el, '')
    expect(el.internals.calls[0].anchor).toBe(el)
  })

  test('anchor is not passed when valid (empty flags)', () => {
    const el = makeElement()
    validateAgainstConstraints(el, 'valid')
    expect(el.internals.calls[0].anchor).toBeUndefined()
  })
})

describe('Component validation methods with mocked internals', () => {
  class ValidatedComponent extends Component {
    static preferredTagName = 'validated-component'
    static formAssociated = true
    value = ''
    content = null
  }

  let validatedComponent: ElementCreator<ValidatedComponent>

  beforeAll(() => {
    validatedComponent = ValidatedComponent.elementCreator()
  })

  test('checkValidity delegates to internals', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    expect(el.checkValidity()).toBe(true)

    // Make it invalid
    internals.setValidity({ valueMissing: true }, 'required')
    expect(el.checkValidity()).toBe(false)

    el.remove()
  })

  test('reportValidity delegates to internals', () => {
    const el = validatedComponent()
    document.body.appendChild(el)
    ;(el as any).internals = mockInternals()

    expect(el.reportValidity()).toBe(true)
    el.remove()
  })

  test('validity getter returns internals.validity', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    expect(el.validity).toBeDefined()
    expect(el.validity!.valid).toBe(true)

    internals.setValidity({ tooShort: true }, 'too short')
    expect(el.validity!.tooShort).toBe(true)
    expect(el.validity!.valid).toBe(false)

    el.remove()
  })

  test('validationMessage getter returns internals.validationMessage', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    expect(el.validationMessage).toBe('')

    internals.setValidity({ customError: true }, 'custom error')
    expect(el.validationMessage).toBe('custom error')

    el.remove()
  })

  test('willValidate getter returns internals.willValidate', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    expect(el.willValidate).toBe(true)
    el.remove()
  })

  test('setCustomValidity sets customError flag', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    el.setCustomValidity('This is wrong')
    expect(internals.calls.length).toBe(1)
    expect(internals.calls[0].flags.customError).toBe(true)
    expect(internals.calls[0].message).toBe('This is wrong')

    el.remove()
  })

  test('setCustomValidity with empty string clears validity', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    el.setCustomValidity('error')
    el.setCustomValidity('')
    expect(internals.calls[1].flags).toEqual({})

    el.remove()
  })

  test('setValidity delegates to internals', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    el.setValidity({ rangeOverflow: true }, 'too high', el)
    expect(internals.calls[0].flags.rangeOverflow).toBe(true)
    expect(internals.calls[0].message).toBe('too high')
    expect(internals.calls[0].anchor).toBe(el)

    el.remove()
  })

  test('setFormValue delegates to internals', () => {
    const el = validatedComponent()
    document.body.appendChild(el)

    const internals = mockInternals()
    let formValue: any
    internals.setFormValue = (v: any) => {
      formValue = v
    }
    ;(el as any).internals = internals

    el.setFormValue('test-value')
    expect(formValue).toBe('test-value')

    el.remove()
  })

  test('validateValue runs constraint validation', () => {
    const el = validatedComponent({ required: '' })
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    el.value = ''
    el.validateValue()
    expect(internals.calls[0].flags.valueMissing).toBe(true)

    el.value = 'filled'
    el.validateValue()
    expect(internals.calls[1].flags).toEqual({})

    el.remove()
  })

  test('validateValue with minlength constraint', () => {
    const el = validatedComponent({ minlength: '3' })
    document.body.appendChild(el)

    const internals = mockInternals()
    ;(el as any).internals = internals

    el.value = 'ab'
    el.validateValue()
    expect(internals.calls[0].flags.tooShort).toBe(true)

    el.value = 'abc'
    el.validateValue()
    expect(internals.calls[1].flags).toEqual({})

    el.remove()
  })

  test('a value change syncs the form value once and validates, however value and render() are written (#5449)', async () => {
    // the sync was split: queueRender synced on a commit without validating,
    // render() synced and validated on a change. So the base setter synced
    // twice, a render() that skips super.render() never validated, and a
    // component's own setter (committing with queueRender(true)) never did
    class NoSuperRender extends Component {
      static preferredTagName = 'no-super-render'
      static formAssociated = true
      value = ''
      content = null
      render() {}
    }
    class OwnValueSetter extends Component {
      static preferredTagName = 'own-value-setter'
      static formAssociated = true
      private _v = ''
      // @ts-expect-error an accessor over Component's value property
      get value() {
        return this._v
      }
      set value(v: any) {
        this._v = v
        this.queueRender(true)
      }
      content = null
    }
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    for (const create of [
      validatedComponent,
      NoSuperRender.elementCreator(),
      OwnValueSetter.elementCreator(),
    ]) {
      const el = create() as any
      document.body.appendChild(el)
      await frame()
      const internals = mockInternals()
      const synced: any[] = []
      internals.setFormValue = (v: any) => synced.push(v)
      el.internals = internals
      el.value = 'x'
      await frame()
      expect([el.tagName, synced]).toEqual([el.tagName, ['x']])
      expect([el.tagName, internals.calls.length]).toEqual([el.tagName, 1])
      el.remove()
    }
  })

  // The flags were cleared after validateValue(), so what an override queued
  // was lost, and one that threw left the component never rendering, never
  // firing `change` and never syncing again (1.12.0 review, M2)
  test('a validateValue() that throws, or changes the value, does not stop the component', async () => {
    let renders = 0
    class OwnValidation extends Component {
      static preferredTagName = 'own-validation'
      static formAssociated = true
      value = ''
      content = null
      validateValue() {
        const value = this.value as string
        if (value === 'throw') throw new Error('from validateValue')
        this.value = value.trim()
      }
      render() {
        renders++
      }
    }
    const el = OwnValidation.elementCreator()() as any
    document.body.appendChild(el)
    const thrown: string[] = []
    const real = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((run: FrameRequestCallback) =>
      real((time) => {
        try {
          run(time)
        } catch (e: any) {
          thrown.push(e.message)
        }
      })) as typeof real
    const frames = async () => {
      for (let i = 0; i < 3; i++) await new Promise((next) => real(next))
    }
    try {
      await frames()
      let held: any
      let changes = 0
      const internals = mockInternals()
      internals.setFormValue = (v: any) => (held = v)
      el.internals = internals
      el.addEventListener('change', () => changes++)
      el.value = 'throw'
      await frames()
      expect(thrown).toEqual(['from validateValue'])
      const before = renders
      el.value = 'next'
      await frames()
      expect([held, changes, renders > before]).toEqual(['next', 2, true])
      el.value = ' padded '
      await frames()
      expect([el.value, held]).toEqual(['padded', 'padded'])
    } finally {
      globalThis.requestAnimationFrame = real
      el.remove()
    }
  })

  // What the browser does with these is asked in tests/form-control.pw.ts;
  // Happy DOM never calls them, so here they are called by hand (#6112)
  test('formDisabledCallback renders and leaves `disabled` to its author', async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    let renders = 0
    class DisabledField extends Component {
      static preferredTagName = 'disabled-field'
      static formAssociated = true
      static initAttributes = { disabled: false }
      declare disabled: boolean
      value = ''
      content = null
      render() {
        renders++
      }
    }
    const el = DisabledField.elementCreator()()
    let changes = 0
    el.addEventListener('change', () => changes++)
    document.body.appendChild(el)
    await frame()
    for (const own of [false, true]) {
      el.disabled = own
      await frame()
      for (const disabled of [true, false]) {
        const before = renders
        el.formDisabledCallback(disabled)
        await frame()
        expect(renders).toBe(before + 1)
        expect([el.disabled, el.hasAttribute('disabled')]).toEqual([own, own])
      }
    }
    expect(changes).toBe(0)
    el.remove()
  })

  test('isDisabled follows `disabled`, on a component that is in no form too', () => {
    class DisabledPanel extends Component {
      static preferredTagName = 'disabled-panel'
      static initAttributes = { disabled: false }
      declare disabled: boolean
    }
    const el = DisabledPanel.elementCreator()()
    document.body.appendChild(el)
    expect(el.isDisabled).toBe(false)
    el.disabled = true
    expect(el.isDisabled).toBe(true)
    el.disabled = false
    expect(el.isDisabled).toBe(false)
    el.remove()
    // and one that declares no `disabled` has an answer
    expect(validatedComponent().isDisabled).toBe(false)
  })

  test('a reset gives defaultValue, else the value attribute, else empty', () => {
    const el = validatedComponent()
    document.body.appendChild(el)
    const reset = () => {
      el.value = 'edited'
      el.formResetCallback()
      return el.value
    }
    expect(reset()).toBe('')
    el.setAttribute('value', 'markup')
    expect(reset()).toBe('markup')
    ;(el as any).defaultValue = 'mine'
    expect(reset()).toBe('mine')
    el.remove()
  })

  test('methods gracefully handle missing internals', () => {
    const el = validatedComponent()
    document.body.appendChild(el)
    ;(el as any).internals = undefined

    // All should return defaults without throwing
    expect(el.validity).toBeUndefined()
    expect(el.validationMessage).toBe('')
    expect(el.willValidate).toBe(false)
    expect(el.checkValidity()).toBe(true)
    expect(el.reportValidity()).toBe(true)
    el.setCustomValidity('test') // should not throw
    el.setValidity({ customError: true }, 'test') // should not throw
    el.setFormValue('test') // should not throw
    el.validateValue() // should not throw

    el.remove()
  })
})

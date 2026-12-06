import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import vm from 'node:vm'
import { FunctionsHttpError } from '@supabase/supabase-js'
import * as jsxRuntime from 'react/jsx-runtime'
import { transformWithOxc } from 'vite'
import * as zod from 'zod'
import * as accountValidation from '../src/features/accounts/validation.ts'
import * as teacherValidation from '../src/features/admin/teacher-validation.ts'
import * as enrollmentValidation from '../src/features/classes/enrollment-validation.ts'
import * as fieldErrors from '../src/lib/field-errors.ts'

async function loadForm(path, name) {
  const source = await readFile(new URL('../src/features/' + path, import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: 'automatic' } })
  return code
    .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g,
      (_, names, module) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(module)}];`)
    .replace(/import\s*["'][^"']+["'];?/g, '')
    .replace(/export function /g, 'function ')
    .replace(new RegExp('export\\s*\\{\\s*' + name + '\\s*\\};?'), '')
    .replaceAll('import.meta.env', 'env') + '\n' + name
}

const [signInCode, recoveryCode, addTeacherCode, addStudentCode] = await Promise.all([
  loadForm('accounts/sign-in.tsx', 'SignIn'),
  loadForm('accounts/teacher-password-recovery.tsx', 'TeacherPasswordRecovery'),
  loadForm('admin/add-teacher.tsx', 'AddTeacher'),
  loadForm('classes/add-student.tsx', 'AddStudent'),
])

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  return node?.props ? [node, ...nodes(node.props.children)] : []
}

function mount(code, props, overrides = {}) {
  const hooks = [], effects = [], pulses = []
  const toast = { dismiss() {}, success() {}, error() {} }
  let cursor, values, tree
  const origin = { elements: { namedItem: () => null }, querySelector: () => null }
  const imports = new Proxy({
    react: {
      useEffect(fn) {
        const index = cursor++
        if (!(index in hooks)) {
          hooks[index] = true
          effects.push(fn)
        }
      },
      useId: () => 'form',
      useRef(value) { return hooks[cursor++] ??= { current: value } },
      useState(initial) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = initial
        return [hooks[index], value => {
          hooks[index] = typeof value === 'function' ? value(hooks[index]) : value
        }]
      },
    },
    '@supabase/supabase-js': { FunctionsHttpError },
    'react-dom': { preconnect() {} },
    'react/jsx-runtime': jsxRuntime,
    sonner: { toast },
    zod,
    './validation': accountValidation,
    '../accounts/validation': accountValidation,
    './teacher-validation': teacherValidation,
    './enrollment-validation': enrollmentValidation,
    '../../lib/field-errors': fieldErrors,
    '../../components/mascots': { Mascot: 'Mascot', mascotOptions: [] },
    '../../components/workspace-notifications': { useWorkspaceToast: () => toast },
    '../../data/backend': { errorMessage: cause => cause.message },
    '../../lib/haptics': {
      feedbackForAction(element) {
        assert.equal(element, origin)
        return outcome => pulses.push(outcome)
      },
    },
    ...overrides,
  }, { get: (target, path) => target[path] ?? new Proxy({}, { get: (_, name) => name }) })
  const component = vm.runInNewContext(code, {
    imports,
    env: {},
    document: {},
    HTMLElement: class {},
    navigator: { onLine: true },
    FormData: function (element) {
      assert.equal(element, origin)
      const data = new FormData()
      for (const [key, value] of Object.entries(values)) data.set(key, value)
      return data
    },
  })
  function render() {
    cursor = 0
    tree = component(props)
    effects.splice(0).forEach(fn => fn())
  }
  render()
  return {
    pulses, render,
    find: predicate => nodes(tree).find(predicate)?.props,
    async submit(data) {
      render()
      values = data
      await nodes(tree).find(node => node.type === 'form' || node.type === 'AccountDialog').props.onSubmit({
        preventDefault() {},
        currentTarget: origin,
      })
      render()
    },
  }
}

test('sign-in typing stays quiet and a rejected submit gives one error cue', async () => {
  const form = mount(signInCode, { client: { auth: {} } })
  const email = form.find(node => node.props.name === 'email')
  email.onChange({ target: { value: 'invalid address' } })
  email.onBlur({ target: { value: 'invalid address' } })
  assert.deepEqual(form.pulses, [])
  await form.submit({ email: 'invalid address', password: 'fixture' })
  assert.deepEqual(form.pulses, ['error'])
  assert.equal(form.find(node => node.props.name === 'email')['aria-invalid'], true)
})

test('a delayed sign-in failure gives one error cue when the result arrives', async () => {
  const request = Promise.withResolvers()
  const form = mount(signInCode, { client: { auth: { signInWithPassword: () => request.promise } } })
  const submitted = form.submit({ email: 'teacher@example.test', password: 'fixture' })
  assert.deepEqual(form.pulses, [])
  request.resolve({ error: new Error('Invalid login credentials') })
  await submitted
  assert.deepEqual(form.pulses, ['error'])
  assert.equal(form.find(node => node.type === 'Notice').children, 'Invalid login credentials')
})

test('recovery email acknowledgement stays quiet and a visible rate limit gives one error cue', async () => {
  for (const [status, expected] of [[400, []], [429, ['error']]]) {
    const form = mount(recoveryCode, { client: { auth: { resetPasswordForEmail: async () => ({ error: { status } }) } } })
    await form.submit({ email: 'teacher@example.test' })
    assert.deepEqual(form.pulses, expected)
    assert.equal(Boolean(form.find(node => node.props.name === 'token')), status === 400)
  }
})

const classId = 'f535cf03-a07b-4bcf-8b51-ec4bd187070a'
const account = {
  email: 'account@example.test',
  password: 'A sample phrase for the test',
  confirmPassword: 'A sample phrase for the test',
}

test('teacher creation gives one error cue when the server cannot confirm the write', async () => {
  const client = { functions: { invoke: async (_name, { body }) => ({
    error: null,
    data: body.action === 'classes' ? { classes: [{ id: classId, name: 'Math' }] } : { ok: false },
  }) } }
  const form = mount(addTeacherCode, { client })
  await settle()
  await form.submit({ ...account, displayName: 'Test teacher' })
  assert.deepEqual(form.pulses, ['error'])
  form.find(node => node.type === 'Checkbox').onCheckedChange(true)
  assert.deepEqual(form.pulses, ['error'])
  await form.submit({ ...account, displayName: 'Test teacher' })
  assert.deepEqual(form.pulses, ['error', 'error'])
  assert.match(form.find(node => node.type === 'Notice').children, /server did not confirm creation/)
})

test('mixed-version teacher form submits the selected picture only when supported', async () => {
  for (const supported of [undefined, false, true]) {
    const requests = []
    const list = { classes: [{ id: classId, name: 'Math' }], ...(supported === undefined ? {} : { supportsTeacherAvatar: supported }) }
    const client = { functions: { invoke: async (_name, { body }) => {
      requests.push(body)
      return { error: null, data: body.action === 'classes' ? list : { ok: true } }
    } } }
    const form = mount(addTeacherCode, { client })
    await settle()
    form.render()
    const picture = form.find(node => node.props.children === 'Choose picture')
    assert.equal(Boolean(picture), supported === true)
    if (picture) {
      picture.onClick()
      form.render()
      form.find(node => node.type === 'AvatarPicker').onChange('fox')
      form.render()
    }
    form.find(node => node.type === 'Checkbox').onCheckedChange(true)
    assert.deepEqual(form.pulses, [])
    await form.submit({ ...account, displayName: 'Test teacher' })
    assert.equal(requests[1].action, supported ? 'create-with-avatar' : 'create')
    assert.equal(requests[1].avatarKey, supported ? 'fox' : undefined)
    assert.equal(form.find(node => node.type === 'Mascot').variant, supported ? 'fox' : 'owl')
    assert.deepEqual(form.pulses, ['success'])
  }
})

test('enrollment gives one error cue then one success cue for a successful retry', async () => {
  let fail = true
  const form = mount(addStudentCode, { client: {}, classId, className: 'Math', onAdded() {} }, {
    './enrollment': {
      enrollStudent: async () => { if (fail) throw new Error('Could not add student.') },
    },
  })
  await form.submit({ ...account, name: 'Test student' })
  assert.deepEqual(form.pulses, ['error'])
  assert.equal(form.find(node => node.props.role === 'alert').children, 'Could not add student.')
  fail = false
  await form.submit({ ...account, name: 'Test student' })
  assert.deepEqual(form.pulses, ['error', 'success'])
})


test('saving the same student name, including outer whitespace, does not write or vibrate', async () => {
  const code = await loadForm('classes/student-editor.tsx', 'StudentEditor')
  const writes = [], closes = []
  const form = mount(code, {
    mode: 'name', studentName: 'Sam', onClose: mode => closes.push(mode),
    setBusy() {}, refresh: async () => true,
  }, { '../../data/backend': { renameClassStudent: (...args) => writes.push(args) } })
  await form.submit({ name: '  Sam  ' })
  assert.deepEqual(writes, [])
  assert.deepEqual(form.pulses, [])
  assert.deepEqual(closes, ['name'])
})

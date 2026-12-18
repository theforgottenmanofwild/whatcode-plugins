// Reads a plugin.json with the rules of the app (PluginManifest.kt), so that what is listed here can be installed.
// The insides of "contributes" and "settings" are left to the app, which checks them before anything is installed.
import { isStrong, PERMISSIONS } from './permissions.mjs'

export const MAX_MANIFEST_BYTES = 64 * 1024
export const API = 1

const ID = /^[a-z][a-z0-9]*(\.[a-z0-9][a-z0-9-]*)+$/
const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}(-[0-9A-Za-z.-]{1,30})?$/
const COMMAND_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const WORD = /^[A-Za-z0-9][A-Za-z0-9._+#-]{0,39}$/
const UNSAFE = /[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/
const EVENTS = ['file.opened', 'file.closed', 'file.saved', 'text.changed', 'cursor.moved', 'selection.changed']

export const validId = (id) => typeof id === 'string' && id.length <= 80 && ID.test(id)

class Bad extends Error {}
const bad = (message) => {
  throw new Bad(message)
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function shown(value, what, max) {
  if (value.length > max) bad(`"${what}" is longer than ${max} characters.`)
  if (UNSAFE.test(value)) bad(`"${what}" has a line break or a control character.`)
  return value
}

function text(m, key, max, required) {
  const v = m[key]
  if (v === undefined || v === null) return required ? bad(`"${key}" is missing.`) : ''
  if (typeof v !== 'string') bad(`"${key}" must be text.`)
  const s = v.trim()
  if (required && !s) bad(`"${key}" is empty.`)
  return shown(s, key, max)
}

function items(v, what, max) {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) bad(`"${what}" must be a list.`)
  if (v.length > max) bad(`"${what}" has more than ${max} entries.`)
  return v
}

const unique = (names, message) => {
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  if (twice !== undefined) bad(message(twice))
}

function validHost(host) {
  if (host === '*') return true
  const name = host.replace(/^\*\./, '')
  return name.length > 0 && name.length <= 253 && name.split('.').every((l) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith('-') && !l.endsWith('-'))
}

const validProgram = (p) => p === '*' || (/^[\p{L}\p{Nd}._+-]{1,40}$/u.test(p) && !p.startsWith('-'))

const validLanguage = (l) => l === '*' || (/^[a-z0-9._+# -]{1,30}$/.test(l) && !l.startsWith('-'))

const LIST_CHECKS = { 'net.fetch': validHost, 'editor.complete': validLanguage }

function scopeOf(name, def, v) {
  const absent = v === undefined || v === null
  if (def.kind === 'none') return absent ? [] : bad(`"${name}" does not take a scope.`)
  if (def.kind === 'choice') {
    if (absent) return [def.choices[0]]
    return def.choices.includes(v) ? [v] : bad(`The scope of "${name}" is one of ${def.choices.join(', ')}.`)
  }
  const words = typeof v === 'string' ? [v] : Array.isArray(v) ? v : bad(`"${name}" needs a scope.`)
  if (!words.length) bad(`The scope of "${name}" is empty.`)
  if (words.length > 20) bad(`The scope of "${name}" has more than 20 entries.`)
  const clean = words.map((w) => (typeof w === 'string' ? w.trim() : bad(`Every scope entry of "${name}" must be text.`)))
  const ok = LIST_CHECKS[name] ?? validProgram
  for (const w of clean) if (!ok(w)) bad(`The scope of "${name}" has an entry that is not understood.`)
  return [...new Set(clean)]
}

function permissions(v) {
  const found = items(v, 'permissions', 40).map((p, i) => {
    if (!isObject(p)) bad(`Permission ${i + 1} is not an object.`)
    const name = typeof p.name === 'string' ? p.name.trim() : ''
    if (!Object.hasOwn(PERMISSIONS, name)) bad(name ? `There is no permission called "${shown(name, 'name', 60)}".` : `Permission ${i + 1} has no "name".`)
    if (p.mode !== 'strict' && p.mode !== 'slack') bad(`"${name}" needs a "mode", "strict" or "slack".`)
    text(p, 'reason', 200, true)
    if (p.risky !== undefined && p.risky !== null && typeof p.risky !== 'boolean') bad(`"${name}": "risky" is true or false.`)
    const scope = scopeOf(name, PERMISSIONS[name], p.scope)
    return { name, scope, mode: p.mode, strong: isStrong(PERMISSIONS[name], scope) }
  })
  unique(found.map((p) => p.name), (n) => `The permission "${n}" is listed twice.`)
  return found
}

function build(m) {
  const id = text(m, 'id', 80, true)
  if (!validId(id)) bad('"id" must be lower case words joined by dots.')
  const name = text(m, 'name', 60, true)
  const version = text(m, 'version', 40, true)
  if (!VERSION.test(version)) bad('"version" must look like 1.2.0.')
  if (!Number.isInteger(m.api) || m.api < 1) bad('"api" must be a whole number, 1 or more.')
  if (m.api > API) bad(`It needs api ${m.api}, and the app speaks api ${API}.`)
  const main = text(m, 'main', 200, true).replace(/^\.\//, '')
  if (main.startsWith('/') || main.includes('\\') || main.split('/').some((s) => !s || s === '.' || s === '..')) bad('"main" must be a path inside the plugin.')
  if (!main.endsWith('.js') && !main.endsWith('.mjs')) bad('"main" must be a .js file.')

  const asked = permissions(m.permissions)
  const has = (n) => asked.some((p) => p.name === n)

  const commands = items(m.commands, 'commands', 100).map((c, i) => {
    if (!isObject(c)) bad(`Command ${i + 1} is not an object.`)
    const command = text(c, 'id', 64, true)
    if (!COMMAND_ID.test(command)) bad('A command id is not understood.')
    text(c, 'title', 80, true)
    return command
  })
  unique(commands, (c) => `Two commands are called "${c}".`)
  if (commands.length && !has('ui.commands')) bad('It lists commands, so it needs the "ui.commands" permission.')

  if (!Array.isArray(m.activation) || !m.activation.length) bad('"activation" must list when the plugin starts.')
  for (const raw of items(m.activation, 'activation', 50)) {
    if (typeof raw !== 'string') bad('Every entry of "activation" must be text.')
    const s = shown(raw.trim(), 'activation', 120)
    const at = s.indexOf(':')
    const kind = at < 0 ? s : s.slice(0, at)
    const arg = at < 0 ? '' : s.slice(at + 1)
    if (s === 'onStartup') continue
    if (kind === 'onCommand' && arg) {
      if (!commands.includes(arg)) bad('"activation" names a command that "commands" does not list.')
    } else if (kind === 'onLanguage' && WORD.test(arg)) continue
    else if (kind === 'onFilePattern' && arg && arg.length <= 100 && !arg.startsWith('/') && !arg.includes('..')) continue
    else if (kind === 'onEvent' && EVENTS.includes(arg)) {
      if (!has('editor.events')) bad('An "onEvent" entry needs the "editor.events" permission.')
    } else bad('"activation" has an entry that is not an activation event.')
  }

  if (m.autoUpdate !== undefined && m.autoUpdate !== null && typeof m.autoUpdate !== 'boolean') bad('"autoUpdate" is true or false.')
  let builds = false
  if (m.source !== undefined && m.source !== null) {
    if (!isObject(m.source)) bad('"source" must be an object.')
    const kind = m.source.kind ?? 'release'
    if (kind !== 'release' && kind !== 'build') bad('"source.kind" is "release" or "build".')
    if (kind === 'build') {
      const command = typeof m.source.build === 'string' ? m.source.build.trim() : ''
      if (!command) bad('A plugin that is built from source needs "source.build".')
      shown(command, 'source.build', 500)
      builds = true
    }
  }
  if (m.contributes !== undefined && m.contributes !== null && !isObject(m.contributes)) bad('"contributes" must be an object.')
  if (m.settings !== undefined && m.settings !== null && typeof m.settings !== 'object') bad('"settings" cannot be used.')

  const tags = items(m.tags, 'tags', 10).map((t) => {
    const tag = typeof t === 'string' ? t.trim().toLowerCase() : bad('Every tag must be text.')
    return WORD.test(tag) ? tag : bad('A tag is not understood.')
  })
  return {
    id,
    name,
    version,
    description: text(m, 'description', 500, false),
    author: text(m, 'author', 80, false),
    tags: [...new Set(tags)],
    permissions: asked,
    build: builds || undefined,
  }
}

/** `{ manifest }`, or `{ error }` saying why the file cannot be used. */
export function parseManifest(source) {
  try {
    if (Buffer.byteLength(source, 'utf8') > MAX_MANIFEST_BYTES) bad(`It is larger than ${MAX_MANIFEST_BYTES / 1024} KB.`)
    let root
    try {
      root = JSON.parse(source.replace(/^\uFEFF/, ''))
    } catch {
      bad('It is not valid JSON.')
    }
    if (!isObject(root)) bad('It must be a JSON object.')
    return { manifest: build(root) }
  } catch (e) {
    if (e instanceof Bad) return { error: e.message }
    throw e
  }
}

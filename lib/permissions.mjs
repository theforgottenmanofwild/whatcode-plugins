// The permissions a plugin can ask for, as the app knows them (PluginPermissions.kt). A test compares the two when
// the app's source is beside this repository.
const none = (title, more = {}) => ({ title, kind: 'none', ...more })
const choice = (title, choices, more = {}) => ({ title, kind: 'choice', choices, ...more })
const list = (title, more = {}) => ({ title, kind: 'list', ...more })
const always = { alwaysStrong: true }
const wide = (word) => ({ strongChoices: [word] })

export const PERMISSIONS = {
  'editor.read': choice('Read open files', ['active', 'open'], wide('open')),
  'editor.edit': choice('Change open files', ['active', 'open'], wide('open')),
  'editor.events': choice('Follow what happens in the editor', ['active', 'open'], wide('open')),
  'editor.intercept': none('Stop or change actions before they happen', always),
  'fs.read': choice('Read files', ['project', 'any'], wide('any')),
  'fs.write': choice('Change files', ['project', 'any'], wide('any')),
  'terminal.run': list('Run commands', always),
  'net.fetch': list('Use the internet', always),
  'ui.commands': none('Add commands'),
  'ui.panels': none('Add panels and screens'),
  'ui.webview': none('Show web pages', always),
  'ui.keys': none('Add key row buttons'),
  'ui.status': none('Add status items'),
  'ui.theme': none('Change colors'),
  'settings.read': choice("Read the app's settings", ['app']),
  'settings.write': choice("Change the app's settings", ['app'], always),
  'config.snippets': none('Add snippets'),
  'config.tasks': none('Add project tasks', always),
  'config.lsp': none('Add language servers', always),
  'app.override': none('Replace what the app does', always),
}

export const isStrong = (def, scope) =>
  Boolean(def.alwaysStrong) || scope.some((s) => def.strongChoices?.includes(s)) || (def.kind === 'list' && scope.includes('*'))

// How every built file is written, so that the same data is always the same bytes and a rebuild with nothing new
// commits nothing: keys sorted by code unit (never by locale), two spaces, one array element per line where the
// elements are objects, and a newline at the end.

export const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value).sort(compare)) if (value[key] !== undefined) out[key] = sorted(value[key])
    return out
  }
  return value
}

function emit(value, indent, depth) {
  const pad = ' '.repeat(indent)
  if (Array.isArray(value) && depth <= 2 && value.length && value.every((x) => x && typeof x === 'object')) {
    return '[\n' + value.map((x) => `${pad}  ${JSON.stringify(x)}`).join(',\n') + `\n${pad}]`
  }
  if (value && typeof value === 'object' && !Array.isArray(value) && depth <= 1 && Object.keys(value).length) {
    const rows = Object.keys(value).map((k) => `${pad}  ${JSON.stringify(k)}: ${emit(value[k], indent + 2, depth + 1)}`)
    return '{\n' + rows.join(',\n') + `\n${pad}}`
  }
  return JSON.stringify(value)
}

/** The text of a built file. */
export const stringify = (value) => emit(sorted(value), 0, 0) + '\n'

/** How many bytes a text takes in a file. */
export const sizeOf = (text) => Buffer.byteLength(text, 'utf8')

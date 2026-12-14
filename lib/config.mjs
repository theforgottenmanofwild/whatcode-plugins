// The one hand-written settings file: how large any file of this repository may be.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** The app refuses a file larger than this, so no limit may be set above it. */
export const APP_MAX_BYTES = 512 * 1024
export const MAX_ENTRIES = 1000

export function readConfig(root) {
  const file = join(root, 'config.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  const whole = (key, low, high) => {
    const v = config[key]
    if (!Number.isInteger(v) || v < low || v > high) throw new Error(`config.json: "${key}" must be a whole number from ${low} to ${high}.`)
    return v
  }
  if (config.format !== 1) throw new Error('config.json: "format" must be 1.')
  const maxFileBytes = whole('maxFileBytes', 1024, APP_MAX_BYTES)
  if (statSync(file).size > maxFileBytes) throw new Error('config.json is larger than the limit it sets.')
  return { maxFileBytes, maxFileEntries: whole('maxFileEntries', 1, MAX_ENTRIES) }
}

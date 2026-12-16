// What a pull request from someone other than the owner may change: it may add addresses to the end of the newest
// list in urls/, and nothing else. No network here, so that it can be tested.
import { slugOf } from './urls.mjs'

/**
 * Why the change is not allowed; empty when it is. `files` is what GitHub says the pull request changes, `open` the
 * path of the newest list, `before` and `after` that list where the branch started and at the head of the branch.
 */
export function judge({ files, open, before, after }) {
  const only = `Only ${open} may be changed, by adding lines at its end.`
  if (files.length !== 1 || files[0].filename !== open || files[0].status !== 'modified') {
    return [only, ...files.filter((f) => f.filename !== open || f.status !== 'modified').map((f) => `Not allowed: ${f.filename} (${f.status}).`)]
  }
  const kept = !before || before.endsWith('\n') ? before : `${before}\n`
  if (!after.startsWith(kept)) return [only, 'Lines that were already there were changed or removed.']
  const added = after.slice(kept.length).split('\n').map((l) => l.trim()).filter(Boolean)
  if (!added.length) return [only, 'No address was added.']
  return added.filter((l) => !slugOf(l)).map((l) => `Not an address like https://github.com/owner/name: ${l.slice(0, 120)}`)
}

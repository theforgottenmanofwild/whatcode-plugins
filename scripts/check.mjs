// Fails, with the reasons, when the lists or the built files are not in order.
import { fileURLToPath } from 'node:url'
import { check } from '../lib/check.mjs'
import { github } from '../lib/github.mjs'

const errors = await check(fileURLToPath(new URL('..', import.meta.url)), github({ token: process.env.GITHUB_TOKEN }))
for (const e of errors) console.log(e)
if (errors.length) process.exit(1)
console.log('Everything is in order.')

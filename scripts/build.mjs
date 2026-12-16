// node scripts/build.mjs            look at every listed repository and write data/
// node scripts/build.mjs --offline  write data/ again from what it already lists, without the network
import { fileURLToPath } from 'node:url'
import { build, rebuild } from '../lib/build.mjs'
import { readConfig } from '../lib/config.mjs'
import { github } from '../lib/github.mjs'
import { rollOver } from '../lib/urls.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const next = rollOver(root, readConfig(root))
if (next) console.log(`The newest list is full: started urls/${next}.`)
const { count } = process.argv.includes('--offline')
  ? rebuild(root)
  : await build(root, github({ token: process.env.GITHUB_TOKEN }), (line) => console.log(line))
console.log(`${count} plugins listed.`)

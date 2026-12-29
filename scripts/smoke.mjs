import {strict as assert} from 'node:assert'
import {existsSync} from 'node:fs'
assert(existsSync('dist/ui/index.html'))
assert(existsSync('dist/desktop/main.cjs'))
assert(existsSync('dist/desktop/preload.cjs'))
assert(existsSync('dist/desktop/worker.cjs'))
console.log('smoke bundle PASS')

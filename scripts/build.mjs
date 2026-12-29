import {build} from 'esbuild'
await build({entryPoints:['src/desktop/main.ts','src/desktop/preload.ts','src/desktop/worker.ts'],bundle:true,platform:'node',target:'node22',format:'cjs',outdir:'dist/desktop',outExtension:{'.js':'.cjs'},external:['electron','@larksuiteoapi/node-sdk']})

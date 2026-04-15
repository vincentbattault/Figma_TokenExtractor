import * as esbuild from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const watch = process.argv.includes('--watch')

mkdirSync('dist', { recursive: true })

// 1. Bundle the sandbox plugin code
const codeConfig = {
  entryPoints: ['src/code.ts'],
  outfile: 'dist/code.js',
  bundle: true,
  target: 'es2017',
  format: 'iife',
  legalComments: 'none',
}

// 2. Bundle the UI script, then inline into HTML
const uiConfig = {
  entryPoints: ['src/ui.ts'],
  outfile: 'dist/ui.js',
  bundle: true,
  target: 'es2017',
  format: 'iife',
  legalComments: 'none',
}

async function inlineUI() {
  const html = readFileSync('src/ui.html', 'utf8')
  const css = readFileSync('src/ui.css', 'utf8')
  const js = readFileSync('dist/ui.js', 'utf8')
  const out = html
    .replace('/* INLINE_CSS */', css)
    .replace('/* INLINE_JS */', js)
  writeFileSync('dist/ui.html', out)
}

if (watch) {
  const codeCtx = await esbuild.context(codeConfig)
  const uiCtx = await esbuild.context({
    ...uiConfig,
    plugins: [{
      name: 'inline-ui',
      setup(build) {
        build.onEnd(() => inlineUI())
      },
    }],
  })
  await Promise.all([codeCtx.watch(), uiCtx.watch()])
  console.log('Watching for changes…')
} else {
  await esbuild.build(codeConfig)
  await esbuild.build(uiConfig)
  inlineUI()
  console.log('Build complete.')
}

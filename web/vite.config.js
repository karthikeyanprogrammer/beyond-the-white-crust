import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const worker = readFileSync(new URL('./src/offline-worker.js', import.meta.url), 'utf8')

export default defineConfig({
  plugins: [{
    name: 'white-crust-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_output, bundle) {
      const files = Object.keys(bundle).sort()
      const hash = createHash('sha256')
      for (const filename of files) {
        const entry = bundle[filename]
        hash.update(entry.type === 'chunk' ? entry.code : entry.source)
      }
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: worker.replace('__APP_VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
          .replace('__APP_FILES__', JSON.stringify([...new Set(['index.html', ...files])])),
      })
    },
  }],
})

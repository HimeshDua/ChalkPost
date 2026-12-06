import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const bundledAsset = /^assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:js|mjs|css|woff2?|ttf|otf)$/
const publicDirectories = { dot: /\.png$/, 'class-emblems': /\.svg$/, avatars: /\.svg$/ }
const marker = 'const PRECACHE_MANIFEST = null'

export function offlinePrecache() {
  let outputDirectory
  return {
    name: 'chalkpost-offline-precache',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      if (config.base !== '/') throw new Error('ChalkPost offline support requires the root base path.')
      outputDirectory = resolve(config.root, config.build.outDir)
    },
    async writeBundle(_options, bundle) {
      const manifest = JSON.parse(await readFile(resolve(outputDirectory, '.vite/manifest.json'), 'utf8'))
      const paths = new Set(['/index.html', '/offline.html', '/chalk.svg'])
      for (const entry of Object.values(manifest)) {
        if (!entry || typeof entry.file !== 'string') throw new Error('Invalid Vite output manifest.')
        for (const path of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) {
          if (typeof path === 'string' && bundledAsset.test(path)) paths.add('/' + path)
        }
      }
      // Include emitted workers and fonts, which may be referenced through CSS rather than imports.
      for (const path of Object.keys(bundle)) {
        if (bundledAsset.test(path)) paths.add('/' + path)
      }
      for (const [directory, extension] of Object.entries(publicDirectories)) {
        const entries = await readdir(resolve(outputDirectory, directory), { withFileTypes: true })
        for (const entry of entries) {
          if (entry.isFile() && /^[a-zA-Z0-9_-]+\.[a-z]+$/.test(entry.name) && extension.test(entry.name)) {
            paths.add('/' + directory + '/' + entry.name)
          }
        }
      }
      // PDF import and export are online tools. Keep their lazy chunks and worker
      // out of installation, even when Vite also lists them as emitted assets.
      for (const [source, entry] of Object.entries(manifest)) {
        if (source.includes('pdfjs-dist/') || source === 'src/features/tests/results-pdf.ts') {
          paths.delete('/' + entry.file)
        }
      }
      // The browser requests install icons and additional language fonts as needed.
      const urls = [...paths].filter(path =>
        !/^\/dot\/icon-(180|192|512)\.png$/.test(path) &&
        (!path.startsWith('/assets/inter-') || path.startsWith('/assets/inter-latin-wght-'))
      ).sort()
      if (!urls.some(path => /\/assets\/.*\.m?js$/.test(path))) throw new Error('App shell JavaScript is missing from the Vite manifest.')
      const workerPath = resolve(outputDirectory, 'sw.js')
      const worker = await readFile(workerPath, 'utf8')
      if (!worker.includes(marker)) throw new Error('Offline worker manifest marker is missing.')
      const hash = createHash('sha256').update(worker)
      for (const url of urls) {
        hash.update(url).update(await readFile(resolve(outputDirectory, '.' + url)))
      }
      const precache = { version: hash.digest('hex').slice(0, 24), urls }
      await writeFile(workerPath, worker.replace(marker, 'const PRECACHE_MANIFEST = ' + JSON.stringify(precache)))
    },
  }
}

/**
 * Construit le site GitHub Pages dans dist-web/ :
 *  - dist-web/index.html + site.css : page vitrine statique ;
 *  - dist-web/app/ : version navigateur de CODUNK PRO (build Vite) ;
 *  - dist-web/.nojekyll : sert les fichiers tels quels.
 * Usage : npm run build:web
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'dist-web')
const viteBin = resolve(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

execFileSync(process.execPath, [viteBin, 'build', '--config', 'vite.web.config.mts'], {
  cwd: ROOT,
  stdio: 'inherit',
})

for (const file of ['index.html', 'site.css']) {
  copyFileSync(resolve(ROOT, 'web', file), resolve(OUT, file))
}
copyFileSync(resolve(ROOT, 'LICENSE'), resolve(OUT, 'LICENSE'))
writeFileSync(resolve(OUT, '.nojekyll'), '')

console.log('[CODUNK] Site web généré dans dist-web/')

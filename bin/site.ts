/*
tosijs build entry — wraps the reusable doc-site system from tosijs-ui/site.
Project config lives in tosijs-site.config.ts; the library bundling (esm/cjs/iife)
for the npm package is wired here.

  bun bin/site.ts                  # build, then dev server
  bun bin/site.ts --build          # build and exit (0/1)
*/

import * as path from 'path'
import { existsSync } from 'node:fs'
import { $ } from 'bun'
import {
  BUNDLES,
  exportTargets,
  BundleSpec,
  RETIRED_ENTRY,
  RETIRED_SOURCE,
  sourceFingerprint,
  FINGERPRINT_PATH,
  MIN_HEADROOM,
} from './bundles'
import siteConfig from '../tosijs-site.config'
import { buildSite, devServer, restampSite } from 'tosijs-ui/site'

declare global {
  var Bun: any
}

const buildOnly = process.argv.includes('--build')

/*
The committed dist/ must be reproducible by the publish workflow, and Bun's bundler output
differs between versions (tosijs-ui: 1.4.0 and 1.4.2 built different dist/iife.js from one
lockfile). CI builds with `.bun-version`, so a build here on any other Bun produces a dist/
the publish workflow will reject — refuse it now rather than at publish time. The dev server
only warns.
*/
{
  const pinned = (
    await Bun.file(new URL('../.bun-version', import.meta.url)).text()
  ).trim()
  if (Bun.version !== pinned) {
    const message = `Bun ${Bun.version} is not the pinned ${pinned} (.bun-version): the build would differ from what CI reproduces.`
    if (buildOnly || process.argv.includes('--test')) {
      console.error(
        `🛑 ${message} Run \`bun upgrade --version ${pinned}\`, or update .bun-version deliberately and rebuild.`
      )
      process.exit(1)
    }
    console.warn(`⚠️  ${message}`)
  }
}
const PROJECT_ROOT = path.resolve(import.meta.dir, '..')
const DIST = path.resolve(PROJECT_ROOT, 'dist')
const PUBLIC = path.resolve(PROJECT_ROOT, siteConfig.outputDir ?? 'docs')
const MINIFY = true

// Bun.build can't resolve a package's own name from its root (cycle), so any
// `import 'tosijs'` from inside tosijs-ui needs to be redirected to our local
// source. This keeps the IIFE single-copy: tosijs-ui and our index-iife.ts
// both end up sharing one tosijs.
const tosijsAlias = {
  name: 'tosijs-self-alias',
  setup(build: any) {
    const target = path.resolve(PROJECT_ROOT, 'src/index.ts')
    build.onResolve({ filter: /^tosijs$/ }, () => ({ path: target }))
  },
}

async function writeVersion() {
  const pkg = JSON.parse(await Bun.file('package.json').text())
  await Bun.write('src/version.ts', `export const version = '${pkg.version}'\n`)
  console.log('tosijs package version', pkg.version)
}

/**
 * May this run rewrite a TRACKED SOURCE FILE?
 *
 * Only a real build may. `bun start` must not dirty the tree under the
 * developer — it makes two contributors' checkouts differ from the same
 * commit, and it means a dev server started on a feature branch can stamp
 * generated values measured from uncommitted WIP.
 *
 * Both generators that write into tracked sources call this: the schematic
 * vendoring, which has always had the guard, and the README size block, which
 * shipped without it in rc.2 and rewrote README.md on every `bun start`.
 */
function mayRewriteTrackedSource(what: string, fix: string): boolean {
  if (buildOnly) return true
  console.warn(
    `${what} is out of date. Run \`bun run build\` to regenerate it — the dev ` +
      `server will not rewrite tracked sources. (${fix})`
  )
  return false
}

async function vendorSchematic() {
  // tosijs-floorplan (devDependency; formerly tosijs-schematic — renamed
  // away from the tosijs-schema near-collision) is the SOURCE OF TRUTH for
  // the schematic renderer; tosijs inlines its dependency-free core at
  // build time — batteries included, zero runtime deps, no divergence.
  // tosijs's own doc-system header (the /*{...}*/ and /*# ... */ blocks)
  // is preserved from the current file; everything below it regenerates.
  const upstreamPkg = JSON.parse(
    await Bun.file('node_modules/tosijs-floorplan/package.json').text()
  )
  const upstream = await Bun.file(
    'node_modules/tosijs-floorplan/src/index.ts'
  ).text()
  // NOTICE is the Apache-2.0 §4(d) attribution artifact and it SHIPS in the
  // tarball, so a stale URL there is a licensing defect, not a typo. It
  // already went stale once across the tosijs-schematic → tosijs-floorplan
  // rename and survived on a GitHub redirect that dies the moment anyone
  // claims the old path. Check it against the vendored package's own
  // repository field, here, where the vendoring happens.
  const upstreamRepo = String(upstreamPkg.repository?.url ?? '')
    .replace(/^git\+/, '')
    .replace(/\.git$/, '')
  if (upstreamRepo !== '') {
    const notice = await Bun.file('NOTICE').text()
    if (!notice.includes(upstreamRepo)) {
      throw new Error(
        `vendorSchematic: NOTICE does not name the vendored package's own ` +
          `repository (${upstreamRepo}). NOTICE ships in the published ` +
          `tarball as the Apache-2.0 attribution — update it in this commit.`
      )
    }
  }

  const current = await Bun.file('src/schematic.ts').text()
  const headerStart = current.indexOf('/*#')
  const headerEnd = current.indexOf('*/', headerStart) + 2
  if (headerStart < 0 || headerEnd < 2) {
    throw new Error('vendorSchematic: src/schematic.ts doc header not found')
  }
  const header = current.slice(0, headerEnd + 1)
  const banner =
    `\n// VENDORED from ${upstreamPkg.name}@${upstreamPkg.version} — the upstream package\n` +
    '// is the source of truth. DO NOT EDIT below this line: edit\n' +
    `// ${upstreamPkg.name} and rebuild (this section regenerates at build time).\n` +
    '// tosijs stays ZERO runtime dependencies — the core is inlined, not imported.\n\n'
  const generated = header + banner + upstream
  if (generated === current) return
  if (!buildOnly) {
    // `bun start` must not rewrite a TRACKED SOURCE FILE under the
    // developer — that dirties the tree on every dev-server start and makes
    // two contributors' checkouts differ from the same commit. Report and
    // continue; a real build regenerates it.
    console.warn(
      `src/schematic.ts is out of date with tosijs-floorplan@${upstreamPkg.version}. ` +
        'Run `bun run build` to regenerate it (the dev server will not ' +
        'rewrite tracked sources).'
    )
    return
  }
  await Bun.write('src/schematic.ts', generated)
  console.log('vendored tosijs-floorplan', upstreamPkg.version)
}

async function buildCli() {
  // the scaffolder: `bunx tosijs create …` / `npx tosijs create …` —
  // node-target build (npx runs node), shebang + exec bit stamped here
  await Bun.build({
    entrypoints: ['./bin/cli.ts'],
    format: 'esm',
    target: 'node',
    outdir: DIST,
    naming: 'cli.mjs',
  })
  const cliPath = `${DIST}/cli.mjs`
  const built = await Bun.file(cliPath).text()
  if (!built.startsWith('#!')) {
    await Bun.write(cliPath, '#!/usr/bin/env node\n' + built)
  }
  const { chmodSync } = await import('node:fs')
  chmodSync(cliPath, 0o755)
}

/**
 * `full` = the PUBLISHING gates. Dev serving does not need them.
 *
 * `bun start` used to run all of this before it would serve a page: the
 * whole unit suite, a 53-file `tjs convert`, two extra bundle builds and their
 * smoke imports. The watch rebuild already skipped it "for speed" (see the
 * note above `checkInternalLinks`); the same reasoning simply was never
 * applied to the first run. The convert step and its two bundles are gone
 * (retired, see RETIRED_ENTRY in bin/bundles.ts); the unit suite and the
 * packaging gates are what `full` buys now.
 */
/**
 * PUT BACK EVERY TRACKED dist/ ARTIFACT THIS RUN DID NOT BUILD.
 *
 * `buildSite()`'s prebuild does an unconditional `rm -rf dist` on EVERY run
 * (tosijs-ui#130), and a dev run rebuilds only some of what lives there. Since
 * `dist/` is committed in this repo, the next `git add -A` records deletions
 * nobody made — which has happened three times, twice reaching a release
 * commit.
 *
 * This lived inside `buildLibrary()` and therefore ran ONCE, on the first
 * build. The watcher calls `rebuild()`, which is `buildSite` + docs bundle and
 * never touches `buildLibrary` — so saving any watched file under `bun start`
 * deleted all eight tracked bundles again with no restore, and the comment
 * claiming the problem was "ended by not relying on remembering" was false: it
 * still relied on remembering not to save a file while the dev server ran,
 * which is the ordinary dev loop.
 *
 * Widened past the tjs pair to ANY tracked `dist/*` that is currently missing,
 * because `dist/cli.mjs` is `bin`, not `exports`, and no publish gate covers
 * it.
 */
async function restoreCommittedDist(): Promise<void> {
  const tracked = await $`git ls-files dist`.nothrow().quiet()
  if (tracked.exitCode !== 0) return
  // SKIP UNMERGED PATHS. `git ls-files` lists conflict stages too, and
  // `git checkout -- <path>` on an unmerged path does not restore "the
  // committed copy" — there isn't one — so it would either error or silently
  // pick a stage mid-merge.
  const unmerged = await $`git ls-files -u dist`.nothrow().quiet()
  const conflicted = new Set(
    unmerged.stdout
      .toString()
      .split('\n')
      .map((l) => l.split('\t')[1])
      .filter((f) => f != null && f !== '')
  )
  const missing = tracked.stdout
    .toString()
    .split('\n')
    .filter((f) => f.trim() !== '' && !conflicted.has(f) && !existsSync(f))
  if (conflicted.size > 0) {
    console.warn(
      `dist/ has ${conflicted.size} unmerged path(s); not restoring those — ` +
        'resolve the merge first.'
    )
  }
  if (missing.length === 0) return
  // AND DO NOT ANNOUNCE A RESTORE THAT DID NOT HAPPEN. This ran `.nothrow()`
  // and logged success unconditionally, so a failed checkout reported
  // "restored N" and the deletions stayed — the message was the only signal
  // anyone had.
  const restored = await $`git checkout -- ${missing}`.nothrow().quiet()
  const stillMissing = missing.filter((f) => !existsSync(f))
  if (restored.exitCode !== 0 || stillMissing.length > 0) {
    console.error(
      `FAILED to restore ${stillMissing.length || missing.length} committed ` +
        `dist artifact(s): ${stillMissing.join(', ') || missing.join(', ')}. ` +
        'Do not commit — `git status` will show them deleted.'
    )
    return
  }
  console.log(
    `restored ${missing.length} committed dist artifact(s) — these are the ` +
      `COMMITTED copies, which may be older than your source. Re-run ` +
      `\`bun run build\` before committing (release-doctor's artifact-freshness ` +
      `check catches it if you forget).`
  )
}

async function buildLibrary(full = true) {
  console.time('library')

  if (full) await $`bun test src/`

  await buildCli()

  // THE PUBLISHED ARTIFACTS, DECLARED ONCE.
  //
  // This list used to exist four times — three `Bun.build` loops, `keepJs`,
  // the smoke loop, and the size budgets — and the copies had already drifted:
  // `main.js` was built, kept and budgeted but never executed, so a repeat of
  // the `sideEffects` defect this gate exists to catch would have shipped
  // fully green in the CJS artifact. Everything below derives from BUNDLES,
  // so adding an entry point cannot leave one gate behind.
  //
  // `probe` picks how the artifact is executed, because the three formats
  // cannot be checked the same way: an IIFE has no ESM exports (loading
  // without throwing IS the assertion — that is the failure mode a shaken-away
  // definition produces), CJS needs `require()`, ESM needs `import()`.
  //
  // Budgets are a DECISION, not a measurement: ~1 kB of headroom, so ordinary
  // work fits and the next feature has to be argued for. They were raised
  // deliberately twice — in the round-2 review commit, and for the 1.8.0
  // security pass (+~1.7 kB on module.js: the path-segment guard at the
  // setByPath sink, path-level secret redaction, the write/read posture split,
  // arrow neutralisation, escaped id lookups, contract-validator locking and
  // the WebMCP revocation bookkeeping). The gate caught both on its first run,
  // which is the gate working.
  const buildBundle = async (bundle: BundleSpec) => {
    const result = await Bun.build({
      entrypoints: [bundle.entry],
      format: bundle.format,
      outdir: DIST,
      target: bundle.target ?? 'browser',
      sourcemap: 'linked',
      minify: MINIFY,
      naming: bundle.naming,
    })
    if (!result.success) {
      console.error(`library ${bundle.naming} build failed`)
      for (const m of result.logs) console.error(m)
      throw new Error(`library build failed: ${bundle.naming}`)
    }
    await dropInlinedSources(bundle)
  }

  /**
   * SHIP THE SOURCE ONCE, NOT FIVE TIMES INSIDE JSON.
   *
   * Bun emits `sourcesContent` — the full text of every file that went into a
   * bundle, inlined into its `.map`. Measured on 1.10.2: 2.71 MB of the
   * 4.51 MB tarball, because five bundles each embed the subset of `src/`
   * they compiled, and `module.js.map`/`main.js.map` are byte-identical (the
   * same library built ESM and CJS).
   *
   * Worse, 60% of what was inlined is PROSE — 0.90 MB of `/*#` doc blocks and
   * 0.72 MB of design comments. The doc blocks are already published twice,
   * as tosijs.net and as `llms.txt` (which ships in this same tarball), so
   * every install downloaded the documentation a third time, encoded as JSON
   * strings that nothing reads.
   *
   * `sources` was already `../src/foo.ts`, relative to `dist/` — so shipping
   * `src/` at the package root makes every entry resolve with no rewriting,
   * and a consumer gets the REAL file, docs and rationale included, once.
   *
   * NOT done by deleting the prose from `sourcesContent`: `mappings` encodes
   * line/column offsets into that exact text, so removing 0.9 MB of comments
   * would leave devtools pointing at the wrong lines. Dropping the field is
   * the only edit that keeps the map honest.
   */
  const dropInlinedSources = async (bundle: BundleSpec): Promise<void> => {
    const mapPath = `${DIST}/${bundle.naming}.map`
    const file = Bun.file(mapPath)
    if (!(await file.exists())) return
    const map = JSON.parse(await file.text())
    if (map.sourcesContent == null) return
    delete map.sourcesContent
    await Bun.write(mapPath, JSON.stringify(map))
  }

  for (const bundle of BUNDLES) {
    await buildBundle(bundle)
  }
  // `tosijs/debug` and `tosijs/safe` are retired; both resolve to this alias
  // (see RETIRED_ENTRY in bin/bundles.ts)
  await Bun.write(path.join(DIST, RETIRED_ENTRY), RETIRED_SOURCE)

  // Strip the per-file tsc-emitted .js (kept only so generate-css could
  // resolve `tosijs` mid-buildSite) — the published library is only the
  // bundled outputs above. .d.ts files are kept.
  // (cli.mjs isn't matched by the *.js strip below — .mjs so node runs it as
  // ESM without a package-level "type": "module", which would break main.js's
  // CJS consumers.)
  // A dev run builds every bundle now (the tjs pair it used to skip is
  // retired), so this restores nothing in the ordinary case. It stays as the
  // net for any tracked dist/ file a run fails to produce.
  if (!full) await restoreCommittedDist()

  const BUILT = BUNDLES
  // NEVER DELETE A PUBLISHED FILE THIS RUN DID NOT BUILD.
  //
  // The strip loop exists to remove tsc's per-file emissions, and it once
  // keyed off a FILTERED list of bundles: every `bun start` unlinked the two
  // bundles a dev run skipped while package.json still exported them, and
  // 5229813 committed their deletion as collateral. What may be REMOVED is
  // "not a published file at all", which is the full set below, the retired
  // alias included.
  const keepJs = new Set([...BUNDLES.map((b) => b.naming), RETIRED_ENTRY])
  const fs = await import('fs/promises')
  for (const name of await fs.readdir(DIST)) {
    if (name.endsWith('.js') && !keepJs.has(name)) {
      await fs.unlink(path.join(DIST, name))
    } else if (name.endsWith('.js.map')) {
      const base = name.replace(/\.map$/, '')
      if (!keepJs.has(base)) await fs.unlink(path.join(DIST, name))
    }
  }

  // EXECUTE EVERY PUBLISHED BUNDLE. A `sideEffects` array once produced
  // bundles that exported names whose definitions had been shaken away
  // ("H6 is not declared") — green tests, green tsc, green lint, broken
  // package. Only running the artifact catches that class of defect.
  const DOM_SHIM = `const { Window } = await import('happy-dom')
       const w = new Window()
       globalThis.window = w
       for (const k of Object.getOwnPropertyNames(w)) {
         if (globalThis[k] === undefined) {
           try { globalThis[k] = w[k] } catch {}
         }
       }`
  const ASSERT_EXPORTS = `if (Object.keys(m).length === 0) throw new Error('no exports')
       for (const [name, value] of Object.entries(m)) {
         if (value === undefined) throw new Error(name + ' is undefined')
       }`
  for (const { naming, probe } of BUILT) {
    const body =
      probe === 'load'
        ? `await import('${DIST}/${naming}')`
        : probe === 'require'
          ? `const { createRequire } = await import('node:module')
       const require = createRequire('${DIST}/')
       const m = require('${DIST}/${naming}')
       ${ASSERT_EXPORTS}`
          : `const m = await import('${DIST}/${naming}')
       ${ASSERT_EXPORTS}`
    const result = Bun.spawnSync(['bun', '-e', `${DOM_SHIM}\n       ${body}`], {
      stderr: 'pipe',
      stdout: 'pipe',
    })
    if (result.exitCode !== 0) {
      console.error(`smoke ${probe} FAILED for dist/${naming}:`)
      console.error(result.stderr.toString().slice(0, 800))
      throw new Error(`dist/${naming} does not ${probe} cleanly`)
    }
  }
  // THE RETIRED SUBPATHS, executed like every other published file.
  // `tosijs/debug` and `tosijs/safe` resolve to an alias that must be the
  // SAME module instance as `tosijs` (one state registry, where the bundles
  // it replaces were a second copy) and must say it is retired.
  {
    const body = `const warnings = []
       const warn = console.warn
       console.warn = (...args) => warnings.push(args.join(' '))
       const retired = await import('${DIST}/${RETIRED_ENTRY}')
       console.warn = warn
       const m = await import('${DIST}/module.js')
       if (!warnings.some((w) => w.includes('tosijs/debug') && w.includes('retired')))
         throw new Error('no retirement warning')
       if (Object.keys(retired).length !== Object.keys(m).length)
         throw new Error('export lists differ')
       for (const name of Object.keys(m)) {
         if (retired[name] !== m[name]) throw new Error(name + ' is a second copy')
       }`
    const result = Bun.spawnSync(['bun', '-e', `${DOM_SHIM}\n       ${body}`], {
      stderr: 'pipe',
      stdout: 'pipe',
    })
    if (result.exitCode !== 0) {
      console.error(`smoke FAILED for dist/${RETIRED_ENTRY}:`)
      console.error(result.stderr.toString().slice(0, 800))
      throw new Error(`dist/${RETIRED_ENTRY} is not an alias of module.js`)
    }
  }
  console.log(
    `smoke: ${BUILT.map((b) => `${b.naming} (${b.probe})`).join(
      ', '
    )}, ${RETIRED_ENTRY} (alias of module.js)`
  )

  // THE DOM-FREE GATE (tosijs#18). The smoke probe above injects happy-dom
  // globals before importing, so a top-level `document.` anywhere reachable
  // from index-state.ts would sail through it — and through `bun test`,
  // which runs under happy-dom too. Only a BARE node process can prove the
  // claim, and it has to run after state.js exists.
  // What `node` is actually on PATH? The gate below spawns it, and a machine
  // whose default node predates modern ESM makes the gate lie rather than fail.
  const NODE_FLOOR = 20
  const nodeMajor = Number(
    (
      Bun.spawnSync(['node', '-v'], {
        stdout: 'pipe',
        stderr: 'pipe',
      }).stdout?.toString?.() ?? ''
    )
      .trim()
      .replace(/^v/, '')
      .split('.')[0]
  )

  const domFree = Bun.spawnSync(
    [
      'node',
      '--input-type=module',
      '-e',
      `import { tosi, observe, updates, xin } from '${DIST}/state.js'
       const { buildGate } = tosi({ buildGate: { n: 0 } })
       await updates()
       const seen = []
       observe('buildGate.n', (p) => seen.push(p))
       buildGate.n = 42
       await updates()
       if (seen[0] !== 'buildGate.n' || xin['buildGate.n'] !== 42) process.exit(2)`,
    ],
    { stderr: 'pipe', stdout: 'pipe' }
  )
  if (domFree.exitCode !== 0) {
    // DISTINGUISH "CANNOT RUN" FROM "FOUND A PROBLEM" — practices
    // dependencies.md §2, fail open on inability and closed on findings.
    //
    // This gate spawns whatever `node` is on PATH and used to blame the bundle
    // for any non-zero exit. On a machine whose default node predates modern
    // ESM (node 14 is still `/usr/local/bin/node` on plenty of them) it
    // therefore reported `dist/state.js requires a DOM` — a specific, confident
    // and WRONG diagnosis that sends you to debug the bundle instead of your
    // toolchain. A gate that misdiagnoses is worse than one that abstains.
    if (nodeMajor > 0 && nodeMajor < NODE_FLOOR) {
      console.warn(
        `⚠️  dom-free gate SKIPPED — node ${nodeMajor} is too old to import a ` +
          `modern ESM bundle (need ${NODE_FLOOR}+). This is your PATH, not the ` +
          `artifact: \`node -v\` reports v${nodeMajor}. The gate did NOT run, ` +
          `so tosijs/state is UNVERIFIED in this build.`
      )
    } else {
      console.error('tosijs/state is NOT DOM-free (tosijs#18):')
      console.error(domFree.stderr.toString().slice(0, 800))
      throw new Error('dist/state.js requires a DOM')
    }
  } else {
    console.log('dom-free gate: tosijs/state imports and runs under bare node')
  }

  // SIZE BUDGETS, where the artifacts exist. The suite's copy can't run
  // during a build (buildSite wipes dist before the tests), so a regression
  // would ship green and only trip on the next developer's local run.
  // The figures live on BUNDLES above, beside the entry they measure — they
  // were a fifth copy of the artifact list until the round-3 DRY pass.
  const { gzipSync, brotliCompressSync, constants } = await import('node:zlib')
  // brotli is what most CDNs actually serve; reported beside gzip, budgets
  // stay on gzip so the ledger keeps one comparable history
  const brotliSize = (bytes: Uint8Array): number =>
    brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length
  const fmt = (n: number): string =>
    n.toLocaleString('en-US').replace(/,/g, '_')
  const sizes: string[] = []
  const budgetLedger: string[] = []
  const measured = new Map<string, number>()
  for (const { naming: file, budget } of BUILT) {
    const raw = await Bun.file(`${DIST}/${file}`).bytes()
    const bytes = gzipSync(raw).length
    measured.set(file, bytes)
    sizes.push(
      `${file} ${(bytes / 1024).toFixed(1)}k/${(budget / 1024).toFixed(0)}k`
    )
    // EXACT BYTES AND SPARE, not just the rounded ratio. The delta table below
    // emits what CHANGED; what kept drifting in `bin/bundles.ts`'s comments is
    // the ABSOLUTE size and the headroom — five figures wrong across three
    // releases, twice in a correction that was itself fixing a drift. Those
    // comments now point at this line instead of restating it.
    budgetLedger.push(
      `| \`${file}\` | ${fmt(bytes)} | ${fmt(brotliSize(raw))} | ` +
        `${fmt(budget)} | ${fmt(budget - bytes)} |`
    )
    if (bytes > budget) {
      throw new Error(
        `${file} is ${bytes} gzipped, over its ${budget} budget. Either the ` +
          'growth is worth it (raise the budget deliberately, in the same ' +
          'commit) or it is not.'
      )
    }
    // the same question entries.test.ts asks, which skips itself in this
    // build because dist/ is empty when the suite runs. A dev run may be tight
    if (full && budget - bytes < MIN_HEADROOM) {
      throw new Error(
        `${file} has ${budget - bytes} bytes to spare under its ${budget} ` +
          `budget; each keeps ${MIN_HEADROOM}. Look for duplication in what ` +
          'grew, then ask the owner before raising the budget.'
      )
    }
  }
  /*
   * WHAT A CONSUMER WHO NEVER IMPORTS THE AGENT SURFACE ACTUALLY SHIPS.
   *
   * "The agent surface is opt-in and shakes away if unimported" was a sentence,
   * not a gate. This builds what such a consumer's bundler builds: every
   * non-agent export (the names `index-browser.ts` exports — the library minus
   * the agent surface, by construction) imported from the SHIPPED
   * `dist/module.js`, tree-shaken and minified. If agent code survives that, the
   * claim is false for every ESM consumer, and the build says so.
   */
  {
    const { NO_AGENT_CONSUMER } = await import('./bundles')
    const { tmpdir } = await import('node:os')
    const opts = {
      target: 'browser' as const,
      sourcemap: 'none' as const,
      minify: MINIFY,
      format: 'esm' as const,
    }
    const slim = await Bun.build({
      ...opts,
      entrypoints: ['./src/index-browser.ts'],
    })
    if (!slim.success) throw new Error('no-agent export list: build failed')
    const slimCode = await slim.outputs[0].text()
    const exportList = slimCode.match(/export\s*\{([^}]*)\}\s*;?\s*$/)
    if (exportList == null) {
      throw new Error('no-agent export list: no export statement found')
    }
    const names = exportList[1]
      .split(',')
      .map((item) =>
        item
          .trim()
          .split(/\s+as\s+/)
          .pop()!
          .trim()
      )
      .filter(Boolean)
    const entry = path.join(tmpdir(), `tosijs-no-agent-${process.pid}.ts`)
    await Bun.write(
      entry,
      `export { ${names.join(', ')} } from '${DIST}/module.js'\n`
    )
    // finally: Bun.build throws on failure, and the entry must not be left
    // behind in the OS temp dir when it does
    let consumer: Awaited<ReturnType<typeof Bun.build>>
    try {
      consumer = await Bun.build({ ...opts, entrypoints: [entry] })
    } finally {
      await $`rm -f ${entry}`.quiet()
    }
    if (!consumer.success) throw new Error('no-agent consumer: build failed')
    const consumerRaw = new Uint8Array(await consumer.outputs[0].arrayBuffer())
    const consumerCode = new TextDecoder().decode(consumerRaw)
    // the agent surface's own refusal text: present iff its code survived
    if (consumerCode.includes('agent interface:')) {
      throw new Error(
        'the agent surface did NOT tree-shake out of dist/module.js for a ' +
          'consumer that never imports it — every ESM consumer pays for it. ' +
          'Something on the ordinary path now reaches agent code.'
      )
    }
    const gz = gzipSync(consumerRaw).length
    budgetLedger.push(
      `| module.js, tree-shaken, no agent (${names.length} exports) | ` +
        `${fmt(gz)} | ${fmt(brotliSize(consumerRaw))} | ` +
        `${fmt(NO_AGENT_CONSUMER.budget)} | ${fmt(
          NO_AGENT_CONSUMER.budget - gz
        )} |`
    )
    if (gz > NO_AGENT_CONSUMER.budget) {
      throw new Error(
        `a consumer importing everything but the agent surface ships ${gz} ` +
          `gzipped, over its ${NO_AGENT_CONSUMER.budget} budget.`
      )
    }
  }
  console.log('gzip budgets:', sizes.join(', '))
  console.log(
    [
      'budget ledger — the figures bin/bundles.ts used to restate:',
      '',
      '| bundle | gz | br | budget (gz) | spare |',
      '| --- | --- | --- | --- | --- |',
      ...budgetLedger,
    ].join('\n')
  )

  // EMIT THE DELTA, DO NOT RETYPE IT. Three consecutive pre-release reviews
  // found hand-transcribed byte figures drifted in CHANGELOG.md and
  // bin/bundles.ts, and one of those was a correction that drifted in turn.
  // Both artifacts are on disk (`dist/` is committed) and both are measured
  // by the same Bun zlib, so the release table can be COPIED from here.
  try {
    const prevTag = Bun.spawnSync(
      ['git', 'describe', '--tags', '--abbrev=0', '--match', 'v*'],
      { stdout: 'pipe', stderr: 'pipe' }
    )
    const tag = prevTag.stdout.toString().trim()
    if (tag !== '') {
      const rows: string[] = []
      for (const { naming } of BUILT) {
        const show = Bun.spawnSync(['git', 'show', `${tag}:dist/${naming}`], {
          stdout: 'pipe',
          stderr: 'pipe',
        })
        if (show.exitCode !== 0) continue
        const was = gzipSync(show.stdout).length
        const now = gzipSync(await Bun.file(`${DIST}/${naming}`).bytes()).length
        rows.push(
          `| \`${naming}\` | ${was
            .toLocaleString('en-US')
            .replace(/,/g, '_')} | ` +
            `${now.toLocaleString('en-US').replace(/,/g, '_')} | ` +
            `**${now - was >= 0 ? '+' : ''}${now - was}** |`
        )
      }
      if (rows.length > 0) {
        console.log(`gz delta since ${tag} — paste into the CHANGELOG:`)
        console.log('| bundle | ' + tag + ' | this build | Δ |')
        console.log('| --- | --- | --- | --- |')
        for (const r of rows) console.log(r)
      }
    }
  } catch {
    // a shallow clone or a missing tag is not a build failure
  }

  // EVERY EXPORTS TARGET MUST EXIST. Keyed off package.json's `exports`, not
  // off BUNDLES, because `exports` is the promise made to consumers — and it
  // is the promise that was broken: ./debug and ./safe pointed at bundles a
  // build-speed change had deleted from git and every `bun start` re-deleted,
  // so a publish shipped two subpaths that throw ERR_MODULE_NOT_FOUND. It was
  // invisible to every gate: the smoke loop and budget loop iterate only what
  // THIS run built, and `entries.test.ts` skips a file that is absent.
  //
  // It lives here, not in the suite, for the same reason the size gate does:
  // `bun test src/` runs BEFORE the bundles are rebuilt, so a copy there
  // fires against the previous run's dist and fails a correct build. (Tried
  // it. It did.)
  if (full) {
    const pkgJson = JSON.parse(await Bun.file('package.json').text())
    const missingTargets: string[] = []
    for (const { subpath, condition, file } of exportTargets(pkgJson.exports)) {
      const missing = `${subpath} (${condition}) -> ${file}`
      if (!existsSync(file)) {
        missingTargets.push(missing)
      } else if (
        (await $`git ls-files --error-unmatch ${file}`.nothrow().quiet())
          .exitCode !== 0
      ) {
        // ON DISK IS NOT IN THE COMMIT — dist/ is committed in this repo,
        // so an untracked bundle is missing from the release even though
        // every filesystem check passes. See check-publish-tag.ts.
        missingTargets.push(`${missing} [untracked]`)
      }
    }
    if (missingTargets.length > 0) {
      throw new Error(
        'package.json exports point at files that do not exist, so a publish ' +
          'would ship subpaths that throw ERR_MODULE_NOT_FOUND:\n  ' +
          missingTargets.join('\n  ') +
          '\nEither build them or remove the export.'
      )
    }
    console.log(
      `exports gate: ${Object.keys(pkgJson.exports).length} subpaths resolve`
    )
    // RECORD WHAT THIS dist/ WAS BUILT FROM, so `prepublishOnly` can prove the
    // artifacts match the source being published rather than merely existing.
    await Bun.write(FINGERPRINT_PATH, await sourceFingerprint(PROJECT_ROOT))
  }

  // PACKAGE PAYLOAD BUDGET. The gzip budgets above police what a consumer
  // EXECUTES; nothing policed what they DOWNLOAD. The tarball had reached
  // 5.48 MB unpacked, 4.3 MB of it source maps (1.64 MB of that for two
  // experimental bundles since retired). Measured by packing, because summing
  // dist/ would quietly disagree with whatever npm actually ships.
  // BUDGET WHAT WE PUBLISH, ONLY WHEN WE ARE PUBLISHING. A tarball budget has
  // no business running inside `bun start` — and it did, which is how it took
  // the release gate down (below).
  if (!buildOnly) return

  const packDir = path.resolve(PROJECT_ROOT, '.pack-probe')
  await $`rm -rf ${packDir}`
  await $`mkdir -p ${packDir}`
  // --ignore-scripts: `bun pm pack` runs prepack/prepare, and the day someone
  // adds `"prepare": "bun run build"` this recurses into itself forever.
  const packed = (
    await $`bun pm pack --ignore-scripts --destination ${packDir}`
      .env({ ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' })
      .text()
  )
    // STRIP ANSI ANYWAY. Playwright sets FORCE_COLOR=1 in its webServer child
    // env, so `bun pm pack` coloured its output and the summary line arrived as
    // `\x1b[1m\x1b[34mUnpacked size\x1b[0m: 3.89MB` — the reset sequence sits
    // between `size` and `:`, so a `/Unpacked size:/` regex cannot match.
    //
    // That killed `bun run test:browser` entirely: Playwright's webServer is
    // `bun start`, this gate threw, and Playwright reported only "Process from
    // config.webServer was not able to start" — so the doc-test lane and the
    // per-engine value-commit lane ran ZERO times, on a release that rewrites
    // the attribute accessors. Both a passing lane and a failing one would have
    // been fine; what we got was no lane and a green-looking summary from an
    // earlier run.
    //
    // Note the direction of the damage: the earlier FAIL-OPEN version had the
    // same parse bug and merely skipped the budget silently, so the lane still
    // started. Making the gate fail closed is right, and it is what exposed
    // this — but a gate that can take down another gate needs its input
    // normalised, not just its failure mode hardened.
    // Stripping ANSI IS the point here: the control characters are the thing
    // being removed, so no-control-regex's "you probably didn't mean this"
    // premise is inverted. Disable must sit on the line ABOVE the regex —
    // a wrapped explanatory comment pushed it out of range once already.
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;]*m/g, '')
  await $`rm -rf ${packDir}`
  // FAIL CLOSED ON A PARSE MISS. This was `if (match != null)` with no else —
  // so a unit change (KB/GB), a reword of bun's output, or the line going to
  // stderr silently disabled the budget and the build still exited 0. That is
  // the same fail-open shape removed from the test suite two commits earlier;
  // a gate that cannot measure must say so, not pass.
  const unpackedMatch = packed.match(/Unpacked size:\s*([\d.]+)\s*(KB|MB|GB)/i)
  if (unpackedMatch == null) {
    throw new Error(
      'package payload gate could not parse `bun pm pack` output, so the ' +
        'tarball budget did not run. Fix the parse rather than removing the ' +
        `gate — output was:\n${packed.slice(0, 400)}`
    )
  }
  const scale: Record<string, number> = { kb: 1 / 1024, mb: 1, gb: 1024 }
  const unpackedMb =
    Number(unpackedMatch[1]) * scale[unpackedMatch[2].toLowerCase()]
  // 4.5 -> 4.75 -> 3.0 in 1.10.2. The raise lasted about an hour: Tier 0
  // caught the tarball at 4.511 MB, I raised the ceiling with the measurement,
  // and then the repo owner pointed out that the maps were carrying the
  // documentation. They were — `sourcesContent` was 2.71 MB of the payload and
  // 60% of THAT was prose (0.90 MB of `/*#` doc blocks already published as
  // the website and as llms.txt, plus 0.72 MB of design comments), inlined
  // once per bundle across five bundles.
  //
  // Dropping `sourcesContent` and shipping `src/` ONCE took the tarball to
  // 2.51 MB — smaller than any ceiling this gate has ever had — and consumers
  // gained a readable source tree they never had. So the number comes DOWN,
  // to 3.0, which is ~0.5 MB of headroom over the measurement.
  //
  // Worth remembering when a budget next trips: the first move was to raise
  // it, and the right move was to ask what was inside.
  //
  // 3.0 -> 2.6 when the debug/safe bundles were retired (owner, 2026-11-25):
  // they were 0.51 MB of a tarball that had crept back to 2.85 MB, and the
  // measurement fell to 2.34. Ratcheted down with it, keeping about a quarter
  // of a megabyte of room.
  //
  // 2.6 -> 2.5 with the agent-surface strip (#4795, 1.11.0, 2026-12-05): the
  // measurement fell to 2.28, and the budget follows it, keeping about the
  // same room.
  const PAYLOAD_BUDGET_MB = 2.5
  console.log(`package payload: ${unpackedMb.toFixed(2)} MB unpacked`)
  if (unpackedMb > PAYLOAD_BUDGET_MB) {
    throw new Error(
      `the published tarball is ${unpackedMb.toFixed(2)} MB unpacked, over ` +
        `its ${PAYLOAD_BUDGET_MB} MB budget. Source maps are usually the ` +
        'cause — check what `files` in package.json is admitting, and whether ' +
        'a new bundle brought a map nobody needs.'
    )
  }

  // WRITE THE FIGURES THE DOCS QUOTE, rather than trusting prose to keep up.
  // README advertised 26/24/16/36 kB while the build measured 27/25/16/40, and
  // claimed the release "tree-shakes to about 1.7.x's size" — which measured
  // +13.7% on an identical non-agent consumer app. Numbers that a build can
  // produce should not be maintained by hand (practices/documentation-surface
  // move 1); the surrounding prose is still hand-written, because only the
  // figures are derivable.
  const kb = (name: string): string => {
    const spec = BUNDLES.find((b) => b.naming === name)
    const bytes = measured.get(name)
    if (spec == null || bytes == null) throw new Error(`no size for ${name}`)
    return `~${Math.round(bytes / 1024)} kB`
  }
  const sizeBlock =
    `<!-- sizes:start --><!-- generated by \`bun run build\` — do not hand-edit -->\n` +
    `  ${kb('index.js')} gzipped from a script tag, ${kb(
      'core.js'
    )} for \`tosijs/core\`, ${kb('state.js')} for the\n` +
    `  DOM-free \`tosijs/state\`; the full ESM entry is ${kb('module.js')}.\n` +
    `  <!-- sizes:end -->`
  const readmePath = path.resolve(PROJECT_ROOT, 'README.md')
  const readme = await Bun.file(readmePath).text()
  const withBlock = readme.replace(
    /<!-- sizes:start -->[\s\S]*?<!-- sizes:end -->/,
    sizeBlock
  )
  // ONE MEASUREMENT, EVERY SITE THAT QUOTES IT.
  //
  // The block above was generated while an "Entry points" table eleven lines
  // higher stayed hand-written, and they disagreed on the same page: the table
  // said 36/24/16/26 kB against a measured 42/26/16/28, and the page-metadata
  // string in line 3 (which feeds llms.txt and the site description) said a
  // third number. Generating one figure and hand-maintaining its neighbours is
  // how they drift apart while looking maintained.
  //
  // `<!--gz:module.js-->…<!--/gz-->` substitutes anywhere in the file, so the
  // prose stays in the README and only the numbers come from the build.
  const withTokens = withBlock.replace(
    /<!--gz:([\w.]+)-->[\s\S]*?<!--\/gz-->/g,
    (_match, name: string) => `<!--gz:${name}-->${kb(name)}<!--/gz-->`
  )
  // the agent surface's own weight, derived rather than remembered: it is
  // exactly what the full ESM entry carries over `tosijs/core`
  const agentDelta = (() => {
    const full = measured.get('module.js')
    const core = measured.get('core.js')
    if (full == null || core == null) throw new Error('no agent delta')
    return `~${((full - core) / 1024).toFixed(1)} kB`
  })()
  /*
   * THE MODULE−CORE DELTA IS NOT THE AGENT SURFACE'S COST.
   *
   * `core.js` also drops blueprints, share/sync and hotReload, so that delta
   * charges their bytes to the agent surface — it overstated by ~2.4 kB, and
   * README's sentence opened by calling it "the agent surface". Meanwhile three
   * doc blocks said ~11 kB, a figure measured in 2026-08 and never re-taken.
   * One generated number that answers the wrong question, three hand-typed ones
   * that answer the right question wrongly.
   *
   * The honest measurement is MARGINAL: the same ESM bundle built from
   * `index.ts` and from `index-browser.ts`, which is this library minus the
   * agent surface BY CONSTRUCTION. Both numbers are now emitted, because they
   * are different facts and the page states both.
   */
  const agentMarginal = await (async () => {
    const opts = {
      target: 'browser' as const,
      sourcemap: 'none' as const,
      minify: MINIFY,
      format: 'esm' as const,
    }
    const sizeOf = async (entry: string): Promise<number> => {
      const built = await Bun.build({ ...opts, entrypoints: [entry] })
      if (!built.success) throw new Error(`marginal build failed: ${entry}`)
      const { gzipSync } = await import('node:zlib')
      return gzipSync(new Uint8Array(await built.outputs[0].arrayBuffer()))
        .length
    }
    const withAgent = await sizeOf('./src/index.ts')
    const withoutAgent = await sizeOf('./src/index-browser.ts')
    return `~${((withAgent - withoutAgent) / 1024).toFixed(1)} kB`
  })()
  const replaced = withTokens
    .replace(
      /<!--agentgz-->[\s\S]*?<!--\/agentgz-->/g,
      `<!--agentgz-->${agentDelta}<!--/agentgz-->`
    )
    .replace(
      /<!--agentmarginal-->[\s\S]*?<!--\/agentmarginal-->/g,
      `<!--agentmarginal-->${agentMarginal}<!--/agentmarginal-->`
    )
  console.log(
    `agent surface: ${agentMarginal} marginal, ${agentDelta} as module−core`
  )
  if (
    replaced !== readme &&
    mayRewriteTrackedSource(
      "README.md's sizes block",
      'the figures come from the artifacts this build just measured'
    )
  ) {
    await Bun.write(readmePath, replaced)
    console.log('README sizes block regenerated')
  }

  // THE PUBLISHED BIN, executed as consumers run it: the bundle, under node.
  // src/cli.test.ts spawns the SOURCE under bun, so a lost shebang, a lost
  // exec bit or a bun-only construct would ship green.
  const cliProbe = Bun.spawnSync(['node', `${DIST}/cli.mjs`, 'version'], {
    stderr: 'pipe',
    stdout: 'pipe',
  })
  if (cliProbe.exitCode !== 0 || !cliProbe.stdout.toString().includes('.')) {
    console.error('dist/cli.mjs does not run under node:')
    console.error(cliProbe.stderr.toString().slice(0, 500))
    throw new Error('the published bin is broken')
  }
  console.log('bin gate: node dist/cli.mjs runs')

  console.timeEnd('library')
}

async function buildDocsBundle() {
  console.time('docs iife')
  const result = await Bun.build({
    entrypoints: ['./src/index-iife.ts'],
    outdir: PUBLIC,
    target: 'browser',
    sourcemap: 'linked',
    format: 'iife',
    minify: MINIFY,
    naming: 'iife.js',
    plugins: [tosijsAlias],
  })
  if (!result.success) {
    console.error('docs iife bundle failed')
    for (const m of result.logs) console.error(m)
    throw new Error('docs iife bundle failed')
  }
  // buildSite() stamped every page from the bundle IT wrote, and we have just
  // replaced that bundle. restampSite re-stamps from the files actually served,
  // and under `strict` refuses a bundle that defines no doc system (what a
  // tosijs-ui bump did silently, 1.12 → 1.16) or holds two copies of
  // CodeMirror (blank editors; fix with `bun update @codemirror/state
  // @codemirror/view`).
  await restampSite({ ...config, strict: true })
  console.timeEnd('docs iife')
}

const config = {
  ...siteConfig,
  prebuild: async () => {
    await writeVersion()
    await vendorSchematic()
  },
}

// The dev-server watcher re-runs this on every change. buildSite() starts with
// `rm -rf docs`, which deletes the separately-built docs/iife.js — so the watch
// rebuild must regenerate it, or the page's /iife.js 404s into the SPA fallback
// ("loads as html"). buildLibrary() (tests, bundles and their gates) is only
// needed for publishing, so the watch build skips it for speed.

/**
 * INTERNAL LINK CHECK, against the slugs the site actually generated.
 *
 * Three `](/slug/)` links pointed at pages that do not exist — `/migration/`,
 * `/building-apps/` and `/dom/`. Two were case errors, invisible locally
 * because APFS is case-insensitive while GitHub Pages is not, and there is no
 * `docs/404.html` to make the failure loud. README is the site's home page,
 * so one of them was a 404 from the front door.
 *
 * The slug set is whatever `buildSite` just wrote, so this cannot drift from
 * the real site the way a hand-kept list would.
 *
 * ANCHORS TOO, AND LINKS IN MESSAGES (#4285). The first version matched only
 * `](/slug/)`, so a link with an anchor (`](/component/#value)`, `](#vars)`)
 * was not looked at, not even for its slug. And a console message may now end
 * in a link to the docs section that carries its teaching
 * (`https://tosijs.net/component/#naming-handlers`): rename that heading and
 * the message points nowhere, which no test would notice. So this checks
 * three spellings, against the ids in the page `buildSite` just wrote:
 *
 *   ](/slug/)  ](/slug/#anchor)      a page, and an id on it
 *   ](#anchor)                        an id on the source's own page
 *   https://tosijs.net/slug/#anchor   the same, written in library code
 */
async function checkInternalLinks(): Promise<void> {
  const fs = await import('fs/promises')
  const docsDir = path.resolve(PROJECT_ROOT, 'docs')
  let slugs: Set<string>
  try {
    const entries = await fs.readdir(docsDir, { withFileTypes: true })
    slugs = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name))
  } catch {
    return // no docs/ yet: nothing to check
  }
  // Set: README.md is normally in docPaths already, and reporting the same
  // broken link twice makes a short list look like a big problem
  // EXPAND docPaths THE WAY THE SITE DOES. The first version filtered
  // docPaths for `.md` and then did a non-recursive, `.ts`-only readdir of
  // `src` — which missed `src/docs/**` entirely, because docPaths carries the
  // bare entry `'src'` and buildSite expands that to `src/docs/*.md` as well
  // as the source doc blocks. 21 links lived in the blind spot, INCLUDING
  // `src/docs/history.md`, whose `/migration/` case error is the very bug the
  // commit that added this gate was fixing. A checker with a blind spot over
  // the thing it was written for is worse than none: it reports "no 404s".
  const sources = new Set<string>(['README.md'])
  const addTree = async (dir: string): Promise<void> => {
    let entries: Awaited<ReturnType<typeof fs.readdir>>
    try {
      entries = await fs.readdir(path.resolve(PROJECT_ROOT, dir), {
        withFileTypes: true,
      })
    } catch {
      return
    }
    for (const entry of entries) {
      const rel = `${dir}/${entry.name}`
      if (entry.isDirectory()) {
        await addTree(rel)
      } else if (
        (entry.name.endsWith('.md') || entry.name.endsWith('.ts')) &&
        !entry.name.endsWith('.test.ts')
      ) {
        sources.add(rel)
      }
    }
  }
  for (const entry of siteConfig.docPaths as string[]) {
    if (entry.endsWith('.md')) sources.add(entry)
    else await addTree(entry) // a bare directory: sweep it recursively
  }

  // the ids on a built page; '' is the home page (README)
  const idCache = new Map<string, Set<string> | undefined>()
  const idsOn = async (slug: string): Promise<Set<string> | undefined> => {
    if (!idCache.has(slug)) {
      let ids: Set<string> | undefined
      if (slug === '' || slugs.has(slug)) {
        try {
          const html = await Bun.file(
            path.join(docsDir, slug, 'index.html')
          ).text()
          ids = new Set(
            Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1])
          )
        } catch {
          ids = undefined
        }
      }
      idCache.set(slug, ids)
    }
    return idCache.get(slug)
  }

  const broken: string[] = []
  let anchors = 0
  const check = async (
    rel: string,
    shown: string,
    slug: string,
    anchor: string | undefined
  ): Promise<void> => {
    const ids = await idsOn(slug)
    if (ids === undefined) {
      broken.push(`${rel} → ${shown} (no page /${slug}/)`)
    } else if (anchor !== undefined) {
      anchors += 1
      if (!ids.has(anchor)) {
        broken.push(`${rel} → ${shown} (no id "${anchor}" on that page)`)
      }
    }
  }
  for (const rel of sources) {
    let text: string
    try {
      text = await Bun.file(path.resolve(PROJECT_ROOT, rel)).text()
    } catch {
      continue
    }
    // the page this source becomes: README is the home page, anything else
    // is its file name without the extension (docs.json's `filename`)
    const own =
      rel === 'README.md' ? '' : path.basename(rel).replace(/\.(md|ts)$/, '')
    for (const match of text.matchAll(
      /\]\((?:\/([A-Za-z0-9._-]+)\/)?(?:#([^)\s]+))?\)/g
    )) {
      if (match[1] === undefined && match[2] === undefined) continue // `]()`
      await check(rel, match[0].slice(2, -1), match[1] ?? own, match[2])
    }
    // in library code and in prose: an absolute link to a page of this site.
    // The lookahead keeps `https://tosijs.net/favicon.svg` (a file, not a
    // page) from being read as the page `favicon`.
    for (const match of text.matchAll(
      /https:\/\/tosijs\.net\/([A-Za-z0-9_-]+)(?![A-Za-z0-9_.-])\/?(?:#([A-Za-z0-9_-]+))?/g
    )) {
      await check(rel, match[0], match[1], match[2])
    }
  }
  if (broken.length > 0) {
    console.error('BROKEN INTERNAL LINKS (these 404 on the deployed site):')
    for (const b of broken) console.error(`  ${b}`)
    console.error(
      `  known slugs: ${[...slugs].sort().join(', ')}\n` +
        '  NB slugs are case-SENSITIVE on GitHub Pages but not on APFS, so a ' +
        'case error looks fine locally.'
    )
    throw new Error(`${broken.length} broken internal link(s)`)
  }
  console.log(
    `internal links: ${slugs.size} slugs, ${anchors} anchored links, no 404s`
  )
}

const rebuild = async () => {
  if (!(await buildSite(config))) throw new Error('site build failed')
  await buildDocsBundle()
  // the watcher's rm -rf dist deletes tracked artifacts it will not rebuild
  await restoreCommittedDist()
}

const ok = await buildSite(config)
if (!ok) process.exit(1)

await checkInternalLinks()

// DEV SERVES FAST. The publishing gates (the unit suite, the tarball
// checks) run for --build and --test only. The watch rebuild has always
// skipped them "for speed"; the first run simply never did.
await buildLibrary(
  process.argv.includes('--build') || process.argv.includes('--test')
)
await buildDocsBundle()

if (buildOnly) process.exit(0)

// --test drives the doc `test` fences through a real browser (haltija) and
// exits on a real pass/fail code — the lane for behaviors happy-dom can't
// observe (composed-event retargeting, real <template> cloning).
const testMode = process.argv.includes('--test')

await devServer(config, { build: rebuild, test: testMode })

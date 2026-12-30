# After-action reports

Newest first. **Facts, not analysis** — 3–6 bullets, five minutes. The whys are
asked periodically, by the Tier 3 quarterly audit reading these across projects
(`practices/releasing.md` step 10). Do not root-cause here.

## 1.12.0 — 2026-12-30

- **Went well:** the full review stopped a regression of the day before
  (#5448: each `sync()` connection its own echo tracker, so two passed a
  change round for good). Seven majors were fixed the same day, and
  tosijs-ui's own suites passed on the build before it shipped.
- **Went well:** two bugs were found by asking why a line was there twice: a
  path shared inside another shared path was never saved again, and
  `boxed['name.constructor']` handed out `String`.
- **Didn't:** 1.12.0 was staged with a known minor (a delete took a peer's
  getter with it). The owner asked how, and then for the fix, so it was
  rejected, fixed, reviewed, attested and staged again: about an hour.
- **Didn't:** that fix's first version let a `__proto__` message through
  unrefused, which broke `agent.changes()`; its review found it.
- **Surprised:** npm takes a rejected version's number again; our notes said
  a staged version burns it. And `gh run cancel` can't stop the run that
  waits for approval (it needs force-cancel), so the next publish queued
  behind it (#6171).
- **Friction:** the 1 kB floor stopped the build eight times today, by 1 to 21
  bytes. Most of those led to simpler code, and one to a check moving to the
  file it belonged in.
- **Cycle:** #5448's fix → blocker B1. The getter fix → a minor, fixed before
  the tag.

## 1.11.1 — 2026-12-18

- **Went well:** the lean-and-dry pass the owner asked for before the budget
  raise found real defects by lining up copies: the structural pass missed
  the scope root, `rows[01]` added id-path touches for another row, and the
  two `getItemId` copies had drifted. It took about 235 B gz back before
  asking for 49,700 → 50,050.
- **Went well:** the full-gate review returned GO_WITH_FOLLOWUPS. Its
  fix-before-tag items were fixed in d00ea390, including #5320's compound
  paths, which turned up a `Function.prototype` hand-out and a regex that
  dropped a `[`.
- **Didn't:** 072154d0's `hasWritableProperty` sent SVG's camelCase
  attributes to kebab-case (`view-box`), so every icon on the doc site drew
  at 300px. The unit suite passed; the owner saw the header. The headroom
  gate had also been red since that commit.
- **Didn't:** the staged package waited 60 minutes unapproved and the run
  ended "success" with verify skipped. Approved at 12:10 UTC; a
  `verify_only` re-run verified it (run 50292370240).
- **Didn't:** my first `attest --verify` ran before the attestation was
  committed alone, and failed as designed.

## 1.11.0 — 2026-12-05

- **Went well:** the strip (#4795) took about 1,200 lines out of `agent.ts`
  and 35 tests, made every bundle smaller (module −1,448 B gz, main −1,471 B),
  lowered four budgets and the payload budget, and fixed two UI bugs the
  hardening had caused (a password field in a `<label>` had no name; a button
  holding a hidden input lost its text).
- **Went well:** the full pre-minor review BLOCKed on B1, a light-DOM
  component's password printed by `describe()`. The re-review found the same
  shape had shipped through 1.10.15 in `<tosi-field type="password">`, and it
  is disclosed in the CHANGELOG and SECURITY.md.
- **Didn't:** I told the owner `<tosi-field type="password">` draws a text
  input and filed tosijs-ui #4804. My probe ran in a background tab, where
  rAF never fires and the field never rendered; I retracted the issue.
- **Didn't:** the checklist asked for two doc-accuracy verdicts and a console
  check, and I started the dev server without the tunnel. Three hours of waits
  timed out unanswered and the owner waived it. A wait read through `| tail`
  reported its timeout as exit 0, the same mistake 1.10.14 records, and an
  `attest --verify` earlier in the cycle had done the same.
- **Surprised:** tosijs#41's literal repro (a plain `div` bound over a
  password field) is still not covered by `describe()`, as the docs say. My
  plan said to close it as fixed; re-running the repro before writing the
  close found the difference.
- **Friction:** the dev server's build lock failed release-doctor's build and
  browser lane mid-cycle, as in 1.10.14.

## 1.10.15 — 2026-12-05

- **Went well:** the review cycle ended with an owner decision rather than a
  fourth patch: "the agent surface is a user interface, not a security
  layer". #4312 was reverted (e9970774), tosijs#32 and #52 closed as out of
  scope, and SECURITY.md § Scope became the one list the docs point at.
- **Went well:** what survived was in the engine: `getByPath` and `setByPath`
  are one walk, pinned by a read-after-write differential over 20,000
  distinct generated paths (4,871 land), red against 1.10.14's `by-path.ts`.
- **Didn't:** the first generator claimed 20,000 paths and produced 347
  distinct ones (an LCG taken `% n`); the review caught it (F2).
- **Didn't:** the #4312 revert restored a stale agent-surface doc block that
  promised a "planned fix"; the docs lens blocked on it a second time in the
  cycle (F1), and the practices KB still told reviewers to demand place
  comparison, which was this session's own earlier write-back (F3).
- **Surprised:** the owner's checklist answer arrived after two one-hour waits
  had timed out; it sat in the checklist file unread until the next status.
- **Cycle:** yes. Three BLOCKs across the #4312 attempts, each from treating
  the agent surface as an adversarial boundary; the cycle closed by deciding
  the surface is not one, then stripping the hardening in 1.11.0 (#4795).

## 1.10.14 — 2026-12-04

- **Went well:** the full review BLOCKed on two regressions inside the
  release's own security headline (the #4312 canonicaliser) before the tag.
  Both were reproduced, reverted rather than patched, and pinned by six tests
  that fail against the reverted commit. The revert's re-review took eight
  agents and found the known-open list undercounted, which was fixed before
  the tag.
- **Went well:** the owner checked both Color fixes on the dev site through
  the test checklist, and a downstream check (tosijs-ui's 82 pages built
  against 1.10.13 and 1.10.14, both editors) found no regression and two
  existing editor bugs (tosijs-editor #4737, #4738).
- **Didn't:** the canonicaliser was green over its own generated table (224
  probes) and the unit suite; the table had no state change between learning
  and asking, and no key holding `]`.
- **Didn't:** after the revert my first rewrite of the known-open list left
  out live routes and limited one to "no idPath"; I also wrote a commit hash
  that does not exist into the practices write-back (corrected in the next
  commit).
- **Surprised:** the tunnel registered its hostname before its ssh forward
  succeeded, so a port collision pointed the hostname at another project for
  about three minutes (#1599).
- **Friction:** the dev server's build lock refused `bun run build` and
  release-doctor until it was stopped, several times; a checklist wait's exit
  code read through a pipe looked like a pass when it had timed out.

## 1.10.13 — 2026-11-27

- **Went well:** four defects from the lean plan fixed with tests that fail on
  the unfixed source (30 at first count), a Turkish-locale spec that went red
  and green in Firefox and WebKit as the fix was stashed, and a differential
  test (proxy against path engine) that found six more disagreements (#4261).
- **Went well:** the review BLOCKed on a real hole: a `__proto__` segment in
  the middle of a path still returned the prototype, and under `expose: 'all'`
  `agent.call()` could run `push` on `Array.prototype`. It also found that the
  validator wiring I had just documented was a sampled one.
- **Didn't:** my id-lookup fix sent `[=key]` on arrays to the path engine and
  made `list[=__proto__]` a proxy over `Array.prototype`. I found it probing my
  own change; my first remediation guarded one more spelling at the trap, and
  the review found the next. The fix that held is in `getByPath`.
- **Didn't:** I miscounted two figures I then published in a commit message
  (57 and 463 for 56 and 462: lines of a diff, not entries), and the first
  corpus detected by identity, so removing the trap's guard left it green.
- **Surprised:** CLAUDE.md and the shared testing practice both said the
  browser lane tests the committed bundle. It tests the working tree.
- **Surprised:** one build is not a fixed point when a README size figure
  crosses a rounding boundary (#4310).
- **Friction:** the first review run died on the model usage limit after 25
  minutes with nothing reported; the release waited two days. The rerun was
  scoped to source: the unscoped diff is 8.8 MB, 96 times the source.
- **Friction:** reviewers read the working tree, so a fix found mid-review has
  to be built in a scratch copy and applied afterwards.
- **Friction:** the attestation's first browser run failed once in Firefox on
  a virtual-list spec that passed before and after (#4325).
- **Cycle:** one, flagged by the review with a STOP (BLOCK → remediation →
  re-review GO_WITH_FOLLOWUPS). The blocker was in the guard two earlier
  blockers had patched; the remediation moved it from the spelling to the
  operation and generated the spelling table.
- **Not done:** release step 4 (`stamps`) is red for the fourth release
  (#3567).

## 1.10.12 — 2026-11-18

- **Went well:** three tosijs-ui reports fixed in one patch, each pinned by a
  test that fails with the fix reverted; the always-on review earned its cost
  by finding a regression in the first fix before the tag.
- **Didn't:** the #4160 fix ran handlers twice for slotted light-DOM content
  (B1). Its tests were written in Happy DOM, which does not route slotted
  events through the shadow root, so the suite was green over the bug. Fixed
  with a browser doc test; the trap is now in CLAUDE.md and testing.md.
- **Surprised:** a new HIGH advisory (picomatch, no patched release) blocked
  the build; owner gated it for 30 days. Two tools kept separate exemption
  lists; now one, in `package.json`.
- **Friction:** a Tier 0 browser run failed in 648ms with nothing run: our
  doc-tests spec, a hand copy of tosijs-ui's, had drifted and read the results
  before the runner set them (tosijs-ui #4178).
- **Cycle:** one (BLOCK → remediation → re-review GO_WITH_FOLLOWUPS).

## 1.10.11 — 2026-11-14

- **Went well:** the pre-minor review BLOCKed on two real holes in new code:
  an empty `<script>` bound by markup runs the text set into it later (B1),
  and the #56 fix guarded the raw key, not the one the trap normalises (B2).
  Both fixed with mutation-checked tests; B1 confirmed in Chromium and Firefox.
- **Went well:** the scoped re-review found a fail-open the remediation left
  (a function `actions` grant let a binding above an action overwrite it);
  fixed before the tag with leaf-only writes.
- **Didn't:** I committed and pushed `1bc52432` after a failed build: a `tsc`
  error left per-module `.js` in `dist/` and deleted the bundles. Repaired in
  `9e691159` before attest; never staged. Build bug filed (tosijs-ui #4045).
- **Didn't:** twice the commit ran after a red step (`;` instead of `&&`);
  once it was the headroom test, resolved by an approved budget raise.
- **Surprised:** approval landed inside the 60-minute window this time; the
  verify job ran green on its own.
- **Cycle:** one (BLOCK → remediation → re-review GO_WITH_FOLLOWUPS).

## 1.10.10 — 2026-10-29

- **Went well:** the always-on review found a real prototype-pollution hole
  (`[=key]` skipped the guard, 1.8.0–1.10.9) that every earlier security pass
  missed, because they pinned the dotted spelling only. Fixed with a table over
  every segment syntax, and the scoped re-review found the one regression the
  fix introduced (a guarded read) before the tag.
- **Went well:** the dedupe pass paid off twice in one release: lining up
  share/sync's copy of `extendsPath` found #3544, and the `[=key]` hole is the
  same shape (two implementations of one key access, one guarded).
- **Didn't:** my #3485 change made `unobserve()` call any function it was given;
  the review caught it, not a test.
- **Surprised:** approval again landed after the 60-minute window; `verify_only`
  supplied the verification, as in 1.10.9.
- **Friction:** the review workflow's cached script path wasn't readable by the
  Workflow tool; copying it into the scratchpad worked.
- **Cycle:** one, flagged by the review (a blocker in the guard a previous
  blocker fix created). Root cause: the guard covered spellings, not the
  operation; the table test now enumerates the syntaxes.

## 1.10.9 — 2026-10-15

- **Went well:** the variable-height list rewrite was owner-tested on an iPhone
  through the tunnel's magic link before release, and the WebKit project caught
  a `scrollTop` clamp that Chromium alone would have hidden.
- **Went well:** the pre-release review's two majors (rows moving on an insert
  above the view; the README contradicting the Hot Reload page) were both fixed
  before tagging, the first with a spec case that was red beforehand.
- **Didn't:** the first attestation failed — Firefox measured 11px against an
  8px bound written for an unchanged list, under the attest lane's load.
- **Surprised:** approval landed after the 60-minute window; the run ended
  green with nothing verified, and a `verify_only` run supplied the verification.
- **Friction:** the dev server rewrites `dist/` (stubs and loose files), so it
  had to be stopped before every build, release-doctor and Playwright run.
- **Cycle:** none.

## 1.10.7 — 2026-10-03

- **Went well:** first release through the three-job publish workflow; the
  one untested piece (npm stage publish from the code-free stage job) worked
  first time. Approved inside the window; verify job green.
- **Went well:** the light review earned its keep: a scoping claim in the
  settled() docs that was wrong for two of four signals, and a stated
  mechanism (row recycling) the library does not have.
- **Didn't:** CI on main was red for five commits (a require() in a test;
  `bun run format` hid it because eslint gates prettier and I had silenced
  the output). Found while checking status for the owner, not by any gate.
- **Surprised:** a nested template literal broke `tjs convert` ~470 lines
  later, only in context (tjs-lang #2837); and the long-list warning cost
  480 B gz per bundle until the message was cut to 290.
- **Cycle:** none.

## 1.10.6 — 2026-10-01

- **Went well:** the fixed `verify_only` (audit in warn mode) was proven on the
  release it was written for — 1.10.5's verification is now on record, green.
- **Went well:** every bundle diffed against 1.10.5 before tagging: four
  byte-identical, the rest one version character plus `debugId`.
- **Didn't:** the attestation's browser lane collided with tosijs-ui's on port
  8799, and the aborted dev server deleted `dist/`. Re-attested on
  `E2E_PORT=8812` (#1716).
- **Surprised:** a timed-out approval now ends the run GREEN with nothing
  verified (#2495); and the packument listed 1.10.6 ~220 s before the CDN
  served its tarball, failing the first registry smoke test.
- **Cycle:** none.

## 1.10.5 — 2026-09-29

- **Went well:** docs-only patch; the pre-tag review caught that the CHANGELOG
  claimed a README fix that had not been made.
- **Didn't:** approved after the 60-minute wait, and `verify_only` then failed
  on an advisory published the next day (fixed in the template, #2469).
- **Cycle:** none.

## 1.10.4 — 2026-09-26

- **Went well:** first release through the OIDC + staged-publish workflow with
  local attestation. Tag to served in one run; published bytes identical to
  the staged tarball; registry smoke test green. Staged → served ~26 min,
  approval included.
- **Went well:** the dry runs found three defects no local lane could: two
  tests that only passed on macOS (npm notice captured as `tsc` errors; a
  warn-once latch spent under Linux file order) and `src/index-iife.ts`
  shipping with an undeclared import.
- **Didn't:** `attest.ts` could not attest at all (the browser lane's dev
  server rewrites non-shipped doc stamps). Fixed in the shared tool; the fix's
  first version misparsed the first porcelain line and would have waved a
  shipped file through. Caught by its own output (`ocs/tosijs.epub`).
- **Surprised:** the pre-tag review verified a latent supply-chain gap in the
  template: an unattested publish fails closed only because the job lacks a TLS
  cert. Filed upstream (practices #1751, #1083).
- **Friction:** `git checkout` to undo a mutation check reverted the whole
  uncommitted patch it was testing.
- **Cycle:** none. GO_WITH_FOLLOWUPS, 0 blockers.

## 1.10.3 — 2026-09-19

- **Went well:** the always-on review caught an **inverted condition in the new
  doc page** — it said `!==` where the code means the opposite — in the release
  whose purpose was retracting a false statement from shipped docs. One
  character, in prose, in the one file written to stop this exact thing.
- **Went well:** the release-totals table was right on the first paste, then
  went stale by 10 B on two rows when late doc edits moved the tjs bundles.
  Re-pasting from the emitter at release-final caught it — first cycle the
  discipline worked rather than being discovered after the fact.
- **Didn't:** Tier 0 failed on a **false positive in its own new check** —
  `dist/cli.mjs`'s `./components/${tag}` is a string inside a template literal
  the scaffolder writes into the project it generates, not an import. Fixed in
  the shared tool.
- **Didn't:** `SECURITY.md` declared the version being released unsupported and
  pointed reporters at a 1.11.x that does not exist. Shipped that way in 1.10.2;
  a renumber fixed two references in the file and missed two.
- **Surprised:** the 1.10.2 security remedy was wrong in **all three** known
  shapes, not just the one cited — found by verifying a claim I had already
  written down as narrower.
- **Surprised:** the browser lane reads `dist/` and the dev server restores the
  **committed** copies, so a tripwire written to fail on a new export passed
  against a stale bundle. The lane tests what you committed, not what you built.
- **Friction:** a backtick inside a comment inside a template literal made a
  test file unparseable, and Playwright reported "No tests found" rather than a
  syntax error.
- **Cycle:** none in code. Both blockers were prose; no runtime defect was found
  in the diff.

## 1.10.2 — 2026-09-16

- **Went well:** the budget ledger added this release (build emits
  bundle/gz/budget/spare) caught two bundles falling under the 1 kB headroom
  floor, and later caught the version restamp moving every bundle by a byte or
  two. Post-publish verification was clean first try: 8/8 bundles byte-identical
  to the tag, 7/7 entry points from the registry with 0 undefined exports.
- **Went well:** the `auditView` deletion was proven by executing the deleted
  code against its replacement over a 116,640-record matrix rather than by
  reading the upstream changelog.
- **Didn't:** shipped a false remedy in a security note — *"marking the control
  itself … works in all of these"* is wrong for the first shape in its own
  bullet list, two lines below the bullet that says so. Found by executing the
  published tarball, after release. Fixed on main.
- **Didn't:** #41 was described as "closed completely" mid-session; the
  2-levels-up wrapper still returns cleartext. The issue stays open.
- **Surprised:** three `perl` mutation checks silently matched nothing (prettier
  had rewrapped the conditions), each producing a confident *false* negative
  that pointed at deleting a working guard.
- **Surprised:** `bun -e` and `node -e` disagree ~1% on gzip; measuring with the
  wrong one produced a written accusation that a correct file was careless.
- **Friction:** twelve review rounds under the label 1.11.0, then renumbered to
  1.10.2 at tag time — 70 references across 17 files, two of which were
  historical and would have been corrupted by a blanket replace.
- **Cycle:** yes, three deep. R10 fix (withhold `href`) → R11 blocker
  (`<select>` leaked via flag-vs-decision) → R11 fix (audit gate on `secret`) →
  R12 majors (same flag-vs-decision error, one file over, in both directions).

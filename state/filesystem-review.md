# Filesystem MCP review (origin/main vs local ignore/glob changes)

## Scope and inputs

This review covers:

1. The **filesystem MCP server at** `origin/main` (baseline).
2. The **last local commits** on top of `origin/main`:
   - `25e685d` ("normal ignore") — adds `--ignore <path>` and filters listings.
   - `8c97801` ("glob pattern support for ignore") — expands `--ignore` to accept globs.

The focus requested is the **glob pattern support implementation** and whether it lowers security/quality vs the baseline.

Relevant implementation areas:

- Path allowlisting and symlink defense: [`validatePath()`](../src/filesystem/lib.ts), [`isPathWithinAllowedDirectories()`](../src/filesystem/path-validation.ts)
- CLI parsing and configuration: [`index.ts`](../src/filesystem/index.ts)
- Ignore/glob logic (local commits): [`setIgnoreRules()`](../src/filesystem/lib.ts), `isIgnoredPath()` (internal helper in [`lib.ts`](../src/filesystem/lib.ts))

## Current status (this repo)

This repo currently contains the ignore/glob functionality described in the "Local change set" section:

- Ignore rules are configured via `--ignore` parsing in [`src/filesystem/index.ts`](../src/filesystem/index.ts) and stored via [`setIgnoreRules()`](../src/filesystem/lib.ts).
- Ignore enforcement is applied inside [`validatePath()`](../src/filesystem/lib.ts).
- Listing tools validate each entry via `validatePath()` before returning it (reducing "leak denied entry names").

Items called out below as issues/proposals (and still **not** implemented in the current code) include:

- (none)

## Baseline assessment (origin/main)

### Security posture

**Strengths**

- **Allowlist-first access control**: All tool handlers validate inputs via [`validatePath()`](../src/filesystem/lib.ts), which enforces "inside allowed roots" using [`isPathWithinAllowedDirectories()`](../src/filesystem/path-validation.ts).
- **Symlink escape protection**: `validatePath()` resolves `realpath` and re-checks allowlisting for both the direct path and (for non-existent files) the parent directory. This is the right general approach to prevent "symlink out of sandbox" writes/reads.
- **Write hardening**: [`writeFileContent()`](../src/filesystem/lib.ts) uses `flag: 'wx'` and an atomic temp-file + rename flow on `EEXIST`. This reduces symlink/race-condition risk in the common "validate then write" scenario.

**Gaps / risk notes**

- **Directory listing may leak entries that are later inaccessible**: baseline `list_directory` (origin/main) did not validate each entry before returning names. This means it can reveal filenames of entries that would be denied by `validatePath()` (e.g. symlinks to outside allowed roots). The local "normal ignore" commit addressed this by validating entries (see below). Even though name disclosure is lower impact than content disclosure, it is still an avoidable information leak.
- **`read_media_file` is not truly streaming to base64**: `readFileAsBase64Stream()` buffers the entire file into memory before encoding. For large media files this can cause memory pressure/DoS. (The current design is "stream read" but not "stream encode".) See implementation in [`src/filesystem/index.ts`](../src/filesystem/index.ts).

### Code quality

- The package uses module-level mutable globals for access control configuration (allowed roots). That’s pragmatic, but it complicates testing and makes it easy to accidentally use stale configuration in long-lived processes.
- Some APIs appear redundant or misleading; e.g. [`searchFilesWithValidation()`](../src/filesystem/lib.ts) accepts `allowedDirectories` as a parameter but relies on the module global via `validatePath()`.

### Test coverage (origin/main)

Tests were run on `origin/main` (`vitest run --coverage`).

- 6 test files, 139 tests: **all passed**
- Coverage summary (v8):
  - **All files**: 25.36% statements / 80.53% branches / 75.86% funcs / 25.36% lines
  - [`lib.ts`](../src/filesystem/lib.ts): 84.73% statements / 88.23% branches / 94.11% funcs
  - [`index.ts`](../src/filesystem/index.ts): 0% (expected with current test approach: most execution happens in spawned stdio server processes)

Note: the report contains **duplicate entries for the same filenames** (one with 0%). This looks like a source-map / path-canonicalization artifact (e.g., `file://` vs plain paths). Fixing that would make coverage more reliable as a quality signal.

## Local change set: ignore + glob ignore

### What changed

- `25e685d` added:
  - CLI support for `--ignore <path>` and filtering of ignore paths against allowed roots in [`src/filesystem/index.ts`](../src/filesystem/index.ts).
  - An ignored-directories enforcement check in [`validatePath()`](../src/filesystem/lib.ts).
  - "Hide denied entries" behavior: listing tools validate entries before returning them.
  - A `scripts/stdio-smoke.mjs` smoke test script.

- `8c97801` changed ignore from "directory prefix" to **(directories + glob patterns)**:
  - `--ignore` becomes "path-or-glob".
  - Adds ignore rule storage via [`setIgnoreRules()`](../src/filesystem/lib.ts) / [`getIgnoreRules()`](../src/filesystem/lib.ts).
  - Implements glob matching in `isIgnoredPath()` (internal helper) in [`src/filesystem/lib.ts`](../src/filesystem/lib.ts) and helpers.

### Security impact vs origin/main

**Net effect vs baseline**: mostly **neutral-to-positive**, with a meaningful caveat.

- Adding ignore rules is an *additional restriction*, so it does not expand access beyond origin/main.
- The listing-entry validation (from the "normal ignore" commit) is a **baseline security improvement**: it reduces information disclosure for entries that are denied by `validatePath()`.

**Caveat**: The glob ignore feature introduces new parsing/matching complexity. That complexity can create **bypass bugs** relative to operator expectations ("I configured ignore; why was it accessible?"). That is a security regression **relative to the non-glob ignore implementation**, even if not a regression relative to origin/main (which had no ignore).

### Code quality impact

- Complexity increase is localized but non-trivial: ignore behavior now involves absolute matching + root-relative matching + "directory-style" matching.
- The new logic is implemented as ad-hoc helper functions inside [`src/filesystem/lib.ts`](../src/filesystem/lib.ts), without unit tests.

### Test coverage impact

Tests were run on the local head (with glob ignore).

- 6 test files, 139 tests: **all passed**
- Coverage summary (v8):
  - **All files**: 23.68% statements / 77.23% branches / 69.69% funcs / 23.68% lines
  - [`lib.ts`](../src/filesystem/lib.ts): 74.48% statements / 80.32% branches / 80.95% funcs

This is a measurable regression vs origin/main (25.36% → 23.68% overall; 84.73% → 74.48% for `lib.ts`). The primary reason at the time was that ignore/glob code paths lacked direct unit tests; the current repo has added targeted unit coverage for ignore semantics.

## Focus: glob ignore implementation review (change-only)

### Implementation summary

Glob behavior is driven by:

- CLI splits inputs into "absolute path (no glob magic)" vs "glob" using `Minimatch(...).hasMagic()` via `hasGlobMagic()` in [`src/filesystem/glob-magic.ts`](../src/filesystem/glob-magic.ts).
- Globs are normalized (strip quotes; convert `\\` to `/`) and stored via [`setIgnoreRules()`](../src/filesystem/lib.ts).
- Enforcement occurs inside `validatePath()` via `isIgnoredPath()` (internal helper) in [`src/filesystem/lib.ts`](../src/filesystem/lib.ts).

`isIgnoredPath()` checks:

1. **Ignored directories** using allowlist-style prefix check.
2. **Glob match vs absolute path**.
3. **Glob match vs root-relative path**, including an "ancestor directory" heuristic for "directory-style globs".

### Security/quality issues found (glob ignore only)

1. **Bare-name patterns don’t behave as advertised**

Previously, bare-name patterns like `.svn` would not match nested occurrences under an allowed root (policy bypass). This has been addressed in the current code by treating patterns without a path separator as basenames (effectively matching `**/<name>` and `**/<name>/**`) in [`src/filesystem/lib.ts`](../src/filesystem/lib.ts).

2. **The "glob magic" detector is error-prone on Windows**

Previously, the detector treated parentheses as "magic", which could misclassify literal Windows paths like `Program Files (x86)` as globs. This has been addressed by using `Minimatch(...).hasMagic()` in [`src/filesystem/glob-magic.ts`](../src/filesystem/glob-magic.ts) and applying quote-stripping before detection in [`src/filesystem/index.ts`](../src/filesystem/index.ts).

3. **Potential performance cliffs for large ignore lists**

This has been mitigated in the current repo by pre-compiling ignore patterns into `Minimatch` objects in [`src/filesystem/lib.ts`](../src/filesystem/lib.ts), avoiding per-`validatePath()` parsing overhead.

Remaining worst-case cost is still driven by:

- number of configured patterns
- number of allowed roots
- path depth (for directory-style ancestor checks)

4. **No unit tests for ignore semantics**

This has been addressed with targeted unit coverage in [`src/filesystem/__tests__/lib.test.ts`](../src/filesystem/__tests__/lib.test.ts) and [`src/filesystem/__tests__/glob-magic.test.ts`](../src/filesystem/__tests__/glob-magic.test.ts).

## Does the glob change lower security/quality of origin/main?

- **Security vs origin/main**: does not expand access; net effect is **not a direct security regression**. It *can* cause a security problem in deployments that rely on ignore to enforce additional restrictions, because of bypass bugs (e.g. `.svn` not matching). That is "lower security than intended" for the new feature, but not lower than origin/main’s access model.

- **Code quality / maintainability**: **lower** than origin/main. Complexity went up and semantics are underspecified.

- **Test coverage**: **lower** than origin/main (numbers above).

## Concrete proposals

### Proposals for origin/main (baseline), independent of glob ignore

1. **Reduce information leakage in listings by validating entries**

Adopt the "validate each entry" approach (as done in the local ignore commit) for tools like `list_directory`, `directory_tree`, and `list_directory_with_sizes` in [`src/filesystem/index.ts`](../src/filesystem/index.ts). This hides entries that are denied by `validatePath()` (including symlinks that point outside allowed roots).

2. **Fix coverage double-counting and improve coverage usefulness**

- Investigate why v8 coverage lists duplicate `*.ts` entries with 0%.
- Consider adjusting [`src/filesystem/vitest.config.ts`](../src/filesystem/vitest.config.ts) to exclude the duplicate path forms (or move more logic from `index.ts` into testable library functions).

3. **Make `searchFilesWithValidation` API consistent**

Either:

- Remove the unused `allowedDirectories` parameter from [`searchFilesWithValidation()`](../src/filesystem/lib.ts), or
- Pass `allowedDirectories` explicitly into validation instead of relying on module global state.

4. **Harden `read_media_file` for large files**

Replace "buffer whole file then base64" in `readFileAsBase64Stream()` in [`src/filesystem/index.ts`](../src/filesystem/index.ts) with a true streaming base64 encoder, or enforce a max file size.

### Proposals for the glob ignore feature (local change), change-specific

1. **Define and implement clear glob semantics**

Recommended semantics:

- If a pattern contains a path separator (`/`), treat it as a path-glob relative to allowed roots.
- If a pattern contains **no** separator (e.g. `.svn`, `node_modules`), treat it as a **basename match**, equivalent to `**/<name>` for files and `**/<name>/**` for directories.

This directly fixes the `.svn` bypass in `matchesIgnoredGlobsForRelativePath()` in [`src/filesystem/lib.ts`](../src/filesystem/lib.ts).

2. **Replace `hasGlobMagic` with `minimatch.hasMagic`**

Implemented in this repo using `Minimatch(...).hasMagic()` (see [`src/filesystem/glob-magic.ts`](../src/filesystem/glob-magic.ts)) and used during CLI parsing in [`src/filesystem/index.ts`](../src/filesystem/index.ts).

3. **Pre-compile patterns**

In [`setIgnoreRules()`](../src/filesystem/lib.ts), compile patterns into `Minimatch` objects once and store them. This reduces per-`validatePath()` overhead and centralizes normalization.

4. **Add targeted unit tests**

Add tests to [`src/filesystem/__tests__/lib.test.ts`](../src/filesystem/__tests__/lib.test.ts) covering:

- Absolute ignore directory blocks `validatePath()`.
- Glob `**/.svn` blocks nested directories.
- Bare name `.svn` blocks nested `.svn` directories (after semantics fix).
- Windows paths with parentheses remain correctly treated as literal paths when intended.

5. **Document quoting and Windows examples**

Update [`src/filesystem/README.md`](../src/filesystem/README.md) to include:

- `--ignore` examples for absolute paths, globs, and basename patterns
- Windows quoting guidance (PowerShell vs cmd)
- Clarify whether patterns are matched against absolute paths, root-relative paths, or both

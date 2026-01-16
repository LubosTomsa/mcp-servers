# Filesystem MCP review (origin/main vs local ignore/glob changes)

## Scope & inputs

This review covers:

1. The **filesystem MCP server at** `origin/main` (baseline).
2. The **last local commits** on top of `origin/main`:
   - `25e685d` (“normal ignore”) — adds `--ignore <path>` and filters listings.
   - `8c97801` (“glob pattern support for ignore”) — expands `--ignore` to accept globs.

The focus requested is the **glob pattern support implementation** and whether it lowers security/quality vs the baseline.

Relevant implementation areas:

- Path allowlisting and symlink defense: [`validatePath()`](../src/filesystem/lib.ts:173), [`isPathWithinAllowedDirectories()`](../src/filesystem/path-validation.ts:11)
- CLI parsing and configuration: [`index.ts`](../src/filesystem/index.ts)
- Ignore/glob logic (local commits): [`setIgnoreRules()`](../src/filesystem/lib.ts:28), [`isIgnoredPath()`](../src/filesystem/lib.ts:141)

## Baseline assessment (origin/main)

### Security posture

**Strengths**

- **Allowlist-first access control**: All tool handlers validate inputs via [`validatePath()`](../src/filesystem/lib.ts:173), which enforces “inside allowed roots” using [`isPathWithinAllowedDirectories()`](../src/filesystem/path-validation.ts:11).
- **Symlink escape protection**: `validatePath()` resolves `realpath` and re-checks allowlisting for both the direct path and (for non-existent files) the parent directory. This is the right general approach to prevent “symlink out of sandbox” writes/reads.
- **Write hardening**: [`writeFileContent()`](../src/filesystem/lib.ts:252) uses `flag: 'wx'` and an atomic temp-file + rename flow on `EEXIST`. This reduces symlink/race-condition risk in the common “validate then write” scenario.

**Gaps / risk notes**

- **Directory listing may leak entries that are later inaccessible**: baseline `list_directory` (origin/main) did not validate each entry before returning names. This means it can reveal filenames of entries that would be denied by `validatePath()` (e.g. symlinks to outside allowed roots). The local “normal ignore” commit addressed this by validating entries (see below). Even though name disclosure is lower impact than content disclosure, it is still an avoidable information leak.
- **`read_media_file` is not truly streaming to base64**: [`readFileAsBase64Stream()`](../src/filesystem/index.ts:243) buffers the entire file into memory before encoding. For large media files this can cause memory pressure/DoS. (The current design is “stream read” but not “stream encode”.)

### Code quality

- The package uses module-level mutable globals for access control configuration (allowed roots). That’s pragmatic, but it complicates testing and makes it easy to accidentally use stale configuration in long-lived processes.
- Some APIs appear redundant or misleading; e.g. [`searchFilesWithValidation()`](../src/filesystem/lib.ts:465) accepts `allowedDirectories` as a parameter but relies on the module global via `validatePath()`.

### Test coverage (origin/main)

Tests were run on `origin/main` (`vitest run --coverage`).

- 6 test files, 139 tests: **all passed**
- Coverage summary (v8):
  - **All files**: 25.36% statements / 80.53% branches / 75.86% funcs / 25.36% lines
  - [`lib.ts`](../src/filesystem/lib.ts:1): 84.73% statements / 88.23% branches / 94.11% funcs
  - [`index.ts`](../src/filesystem/index.ts:1): 0% (expected with current test approach: most execution happens in spawned stdio server processes)

Note: the report contains **duplicate entries for the same filenames** (one with 0%). This looks like a source-map / path-canonicalization artifact (e.g., `file://` vs plain paths). Fixing that would make coverage more reliable as a quality signal.

## Local change set: ignore + glob ignore

### What changed

- `25e685d` added:
  - CLI support for `--ignore <path>` and filtering of ignore paths against allowed roots in [`index.ts`](../src/filesystem/index.ts:33).
  - An ignored-directories enforcement check in [`validatePath()`](../src/filesystem/lib.ts:173).
  - “Hide denied entries” behavior: listing tools validate entries before returning them.
  - A `scripts/stdio-smoke.mjs` smoke test script.

- `8c97801` changed ignore from “directory prefix” to **(directories + glob patterns)**:
  - `--ignore` becomes “path-or-glob”.
  - Adds ignore rule storage via [`setIgnoreRules()`](../src/filesystem/lib.ts:28) / [`getIgnoreRules()`](../src/filesystem/lib.ts:42).
  - Implements glob matching in [`isIgnoredPath()`](../src/filesystem/lib.ts:141) and helpers.

### Security impact vs origin/main

**Net effect vs baseline**: mostly **neutral-to-positive**, with a meaningful caveat.

- Adding ignore rules is an *additional restriction*, so it does not expand access beyond origin/main.
- The listing-entry validation (from the “normal ignore” commit) is a **baseline security improvement**: it reduces information disclosure for entries that would be denied by `validatePath()`.

**Caveat**: The glob ignore feature introduces new parsing/matching complexity. That complexity can create **bypass bugs** relative to operator expectations (“I configured ignore; why was it accessible?”). That is a security regression **relative to the non-glob ignore implementation**, even if not a regression relative to origin/main (which had no ignore).

### Code quality impact

- Complexity increase is localized but non-trivial: ignore behavior now involves absolute matching + root-relative matching + “directory-style” matching.
- The new logic is implemented as ad-hoc helper functions inside [`lib.ts`](../src/filesystem/lib.ts:98), without unit tests.

### Test coverage impact

Tests were run on the local head (with glob ignore).

- 6 test files, 139 tests: **all passed**
- Coverage summary (v8):
  - **All files**: 23.68% statements / 77.23% branches / 69.69% funcs / 23.68% lines
  - [`lib.ts`](../src/filesystem/lib.ts:1): 74.48% statements / 80.32% branches / 80.95% funcs

This is a measurable regression vs origin/main (25.36% → 23.68% overall; 84.73% → 74.48% for `lib.ts`). The primary reason is that **ignore/glob code paths are currently untested**.

## Focus: glob ignore implementation review (change-only)

### Implementation summary

Glob behavior is driven by:

- CLI splits inputs into “absolute path (no glob magic)” vs “glob” using a regex in [`hasGlobMagic()`](../src/filesystem/index.ts:116).
- Globs are normalized (strip quotes; convert `\\` to `/`) and stored via [`setIgnoreRules()`](../src/filesystem/lib.ts:28).
- Enforcement occurs inside `validatePath()` via [`isIgnoredPath()`](../src/filesystem/lib.ts:141).

`isIgnoredPath()` checks:

1. **Ignored directories** using allowlist-style prefix check.
2. **Glob match vs absolute path**.
3. **Glob match vs root-relative path**, including an “ancestor directory” heuristic for “directory-style globs”.

### Security/quality issues found (glob ignore only)

1. **Bare-name patterns don’t behave as advertised**

The comments suggest patterns like `.svn` should work, but `.svn` will *not* match a nested `.svn` directory under a root because the current algorithm compares the full relative path (`sub/.svn/entries`) against the pattern `.svn` and then only checks ancestors *as full paths*, not basenames. See matching flow in [`matchesIgnoredGlobsForRelativePath()`](../src/filesystem/lib.ts:111).

Impact: operator believes `.svn` is ignored; it isn’t. That’s a **policy bypass**.

2. **The “glob magic” detector is error-prone on Windows**

[`hasGlobMagic()`](../src/filesystem/index.ts:116) treats parentheses as “magic”. Windows paths commonly include parentheses (e.g. `Program Files (x86)`). This can misclassify a literal absolute path ignore as a glob, potentially changing semantics.

Recommendation: use `minimatch.hasMagic()` instead of a bespoke regex.

3. **Potential performance cliffs for large ignore lists**

`validatePath()` is invoked frequently (per entry in directory traversal and listings). Each call can now perform:

- N minimatch operations for absolute matching
- For each allowed root: relative computation + potentially O(depth) ancestor minimatch checks

This is acceptable for small N, but could become problematic if many patterns are configured.

Recommendation: pre-compile patterns to `Minimatch` objects and short-circuit aggressively.

4. **No unit tests for ignore semantics**

There is no direct testing of:

- absolute ignore directories
- glob ignore matching (absolute and relative)
- `.svn` / `node_modules` style patterns
- Windows path normalization and case-insensitivity behavior

This correlates with the observed coverage regression.

## Does the glob change lower security/quality of origin/main?

- **Security vs origin/main**: does not expand access; net effect is **not a direct security regression**. It *can* cause a security problem in deployments that rely on ignore to enforce additional restrictions, because of bypass bugs (e.g. `.svn` not matching). That is “lower security than intended” for the new feature, but not lower than origin/main’s access model.

- **Code quality / maintainability**: **lower** than origin/main. Complexity went up and semantics are underspecified.

- **Test coverage**: **lower** than origin/main (numbers above).

## Concrete proposals

### Proposals for origin/main (baseline), independent of glob ignore

1. **Reduce information leakage in listings by validating entries**

Adopt the “validate each entry” approach (as done in the local ignore commit) for tools like `list_directory`, `directory_tree`, and `list_directory_with_sizes` in [`index.ts`](../src/filesystem/index.ts:490). This hides entries that are denied by [`validatePath()`](../src/filesystem/lib.ts:173) (including symlinks that point outside allowed roots).

2. **Fix coverage double-counting and improve coverage usefulness**

- Investigate why v8 coverage lists duplicate `*.ts` entries with 0%.
- Consider adjusting [`vitest.config.ts`](../src/filesystem/vitest.config.ts:1) to exclude the duplicate path forms (or move more logic from `index.ts` into testable library functions).

3. **Make `searchFilesWithValidation` API consistent**

Either:

- Remove the unused `allowedDirectories` parameter from [`searchFilesWithValidation()`](../src/filesystem/lib.ts:465), or
- Pass `allowedDirectories` explicitly into validation instead of relying on module global state.

4. **Harden `read_media_file` for large files**

Replace “buffer whole file then base64” in [`readFileAsBase64Stream()`](../src/filesystem/index.ts:243) with a true streaming base64 encoder, or enforce a max file size.

### Proposals for the glob ignore feature (local change), change-specific

1. **Define and implement clear glob semantics**

Recommended semantics:

- If a pattern contains a path separator (`/`), treat it as a path-glob relative to allowed roots.
- If a pattern contains **no** separator (e.g. `.svn`, `node_modules`), treat it as a **basename match**, equivalent to `**/<name>` for files and `**/<name>/**` for directories.

This directly fixes the `.svn` bypass in [`matchesIgnoredGlobsForRelativePath()`](../src/filesystem/lib.ts:111).

2. **Replace `hasGlobMagic` with `minimatch.hasMagic`**

Use `minimatch.hasMagic(pattern, { dot: true, nocase: process.platform === 'win32' })` (or similar) in [`index.ts`](../src/filesystem/index.ts:116) to avoid Windows path false positives.

3. **Pre-compile patterns**

In [`setIgnoreRules()`](../src/filesystem/lib.ts:28), compile patterns into `Minimatch` objects once and store them. This reduces per-`validatePath()` overhead and centralizes normalization.

4. **Add targeted unit tests**

Add tests to [`__tests__/lib.test.ts`](../src/filesystem/__tests__/lib.test.ts:1) covering:

- Absolute ignore directory blocks `validatePath()`.
- Glob `**/.svn` blocks nested directories.
- Bare name `.svn` blocks nested `.svn` directories (after semantics fix).
- Windows paths with parentheses remain correctly treated as literal paths when intended.

5. **Document quoting and Windows examples**

Update [`src/filesystem/README.md`](../src/filesystem/README.md:1) to include:

- `--ignore` examples for absolute paths, globs, and basename patterns
- Windows quoting guidance (PowerShell vs cmd)
- Clarify whether patterns are matched against absolute paths, root-relative paths, or both

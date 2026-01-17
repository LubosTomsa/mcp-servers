Status: DONE

# T4: add unit tests for ignore and glob behavior

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Add targeted unit coverage for ignore/glob code paths to prevent regressions and restore lib.ts coverage.
- Encode expected semantics (including basename patterns) as tests.

In scope files:

- ../../src/filesystem/__tests__/lib.test.ts
- ../../src/filesystem/__tests__/path-validation.test.ts
- ../../src/filesystem/lib.ts

## Checklist

- [x] Add tests for absolute ignore directory blocking validatePath().
- [x] Add tests for glob patterns like **/.svn/** blocking nested directories.
- [x] Add tests for bare-name patterns like .svn and node_modules blocking nested occurrences (after T2).
- [x] Add tests for Windows path normalization edge cases (including parentheses) for ignore detection and matching.
- [x] Run filesystem package tests and ensure coverage is not regressing.

## Notes / decisions

- Prefer deterministic fixture setup under a temporary directory created by tests.

## Action log

- 2026-01-16: Task created.
- 2026-01-16: Added ignore behavior unit tests (ignored directories, glob patterns, basename patterns, parentheses) and verified vitest coverage improved.

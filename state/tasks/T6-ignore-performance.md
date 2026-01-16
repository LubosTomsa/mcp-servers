Status: NEW

# T6: pre-compile ignore patterns and optimize validatePath hot path

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Avoid per-validatePath minimatch re-parsing by compiling ignore patterns once.
- Reduce worst-case overhead when many ignore patterns are configured.

In scope files:

- ../../src/filesystem/lib.ts

## Checklist

- [ ] Change ignore rule storage to keep precompiled Minimatch objects (or an equivalent compiled form).
- [ ] Centralize normalization (quote stripping, slash normalization, dot/nocase options).
- [ ] Ensure validatePath short-circuits quickly on first match.
- [ ] Add a micro-benchmark note or at least a complexity comment describing expected behavior.

## Notes / decisions

- Keep the public API surface stable unless there is strong justification.

## Action log

- 2026-01-16: Task created.

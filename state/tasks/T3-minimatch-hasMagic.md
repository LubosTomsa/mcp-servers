Status: NEW

# T3: replace bespoke hasGlobMagic with minimatch.hasMagic

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Remove Windows-path false positives from glob detection (e.g. parentheses in "Program Files (x86)").
- Align glob detection with the same library used for matching.

In scope files:

- ../../src/filesystem/index.ts

## Checklist

- [ ] Replace custom glob-magic regex with minimatch.hasMagic (or an equivalent supported API).
- [ ] Ensure detection is applied to the original CLI token after quote-stripping, without accidentally treating Windows drive paths as globs.
- [ ] Add/adjust tests around CLI parsing if there is existing coverage harness; otherwise add focused unit coverage for the detector helper.
- [ ] Update the review doc to reference the new detector (T1 follow-up).

## Notes / decisions

- If minimatch.hasMagic options affect dot/nocase behavior, document the chosen options and rationale.

## Action log

- 2026-01-16: Task created.

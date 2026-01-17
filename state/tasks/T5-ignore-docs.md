Status: DONE

# T5: document ignore patterns and Windows quoting

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Update filesystem server documentation to clearly explain --ignore semantics.
- Provide copy/pasteable examples for cmd.exe and PowerShell (and optionally bash).

In scope files:

- ../../src/filesystem/README.md

## Checklist

- [x] Document matching targets (absolute paths vs root-relative paths) and the final semantics from T2.
- [x] Add examples:
  - [x] absolute path ignore
  - [x] glob ignore (with separators)
  - [x] bare-name ignore (.svn, node_modules)
- [x] Add Windows quoting guidance (cmd.exe vs PowerShell) and examples with backslashes.
- [x] Mention performance considerations and practical limits (if added in T6).

## Notes / decisions

- Keep docs aligned with actual implementation; update again if semantics change.

## Action log

- 2026-01-16: Task created.
- 2026-01-16: Documented `--ignore` semantics, examples, and Windows quoting in src/filesystem/README.md.

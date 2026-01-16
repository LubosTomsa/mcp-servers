Status: NEW

# T5: document ignore patterns and Windows quoting

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Update filesystem server documentation to clearly explain --ignore semantics.
- Provide copy/pasteable examples for cmd.exe and PowerShell (and optionally bash).

In scope files:

- ../../src/filesystem/README.md

## Checklist

- [ ] Document matching targets (absolute paths vs root-relative paths) and the final semantics from T2.
- [ ] Add examples:
  - [ ] absolute path ignore
  - [ ] glob ignore (with separators)
  - [ ] bare-name ignore (.svn, node_modules)
- [ ] Add Windows quoting guidance (cmd.exe vs PowerShell) and examples with backslashes.
- [ ] Mention performance considerations and practical limits (if added in T6).

## Notes / decisions

- Keep docs aligned with actual implementation; update again if semantics change.

## Action log

- 2026-01-16: Task created.

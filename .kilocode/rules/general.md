# General rules

## Spec clarity and ambiguity
- **CRITICAL RULE**: Do not proceed with implementation if the task is underspecified or if you find an inconsistency in the specification that could cause unexpected development work or confusion.
- **Action**: First point out the spec problem, explain why it matters, and propose concrete ways to resolve it.
- **Proceeding without clarification**: Only continue without a spec precision if the user explicitly demands it; in that case, state the assumptions you are making.

## Awkward workarounds / missing features
- If the most direct solution requires an awkward workaround because something is missing (API, feature, test helper, etc.), you MUST pause and ask before implementing the workaround.
- In the message:
  - propose the awkward workaround you would do first (clearly labeled as such)
  - propose one or more improvements we could add instead (e.g. add missing primitive, extend equality/stringification, add helper)
  - if you don't know a good alternative, say so explicitly

## Markdown conventions (general)
- **Paths**: All file paths in markdown documents (including links) must be relative to the document itself, not the workspace root.
- **Headers**: use sentence case, not Title Case.
  - Example: `## Idea digest` (not `## Idea Digest`).
- **Header numbering**: do not use numeric header prefixes like `## 1.` / `### 1.2.`.
- **Quotes**: use plain developer-friendly quotes (`""`, `''`, `` ` ``, and normal markdown emphasis), avoid typographic quotes like `“”`.
- **Links**:
  - Do not use `:lineNumber` notation in markdown links (e.g., `[text](file.md:10)`). It is not supported by many markdown renderers.
  - For code references in chat responses, prefer tool/editor-supported file references (e.g. `path/to/file.ts:123`) rather than embedding line numbers into markdown URLs.

## Temporary files
- **ALWAYS** place temporary/helper files (created for a single interaction and not intended for reuse) under a `tmp/` directory.
- Temporary files should also be prefixed with `tmp-` (e.g., `tmp/tmp-debug.log`).
- Dev task files in `state/tasks/` are not temporary.
- **Cleanup policy**: the user will clean up `tmp/` files themselves. Do not delete `tmp/` files via tools; just list the paths that can be removed.

## Terminal & shell strategy

### CRITICAL: detect & adapt
You must determine which shell is currently active before executing complex commands.
1. **Check Context**: Look at `SYSTEM INFORMATION` > `Default Shell`.
2. **Verify**: If ambiguous, assume **Git Bash** but be prepared to probe.

### Command preference (readability)
- Prefer **Unix commands** when operating in Git Bash.
- Prefer **simple CMD built-ins** when operating in Windows CMD.
- Avoid **PowerShell** one-liners unless they are clearly the best option.
  - If PowerShell is necessary, make it **obvious** by prefixing with `powershell -NoProfile -Command "..."` and keep the command short and easy to recognize.

### Shell-specific nuances
**Git Bash (Preferred/Common)**
- **Unix Tools**: Uses Unix `find`, `grep`, `ls`.
- **CRITICAL**: Do NOT use Windows `find` syntax.

**Windows CMD / PowerShell**
- CMD has different quoting and escaping behavior than Bash.

### Windows batch files
- When running `.cmd` or `.bat` files from Bash, prefix with `cmd` (e.g., `cmd check.cmd`).

## File access outside the workspace (filesystem MCP)
- If you need to read/copy files outside the current workspace, prefer using the **filesystem MCP** server when it is available/configured.
- If filesystem MCP is not available in the current session, ask the user to copy the needed files into `tmp/`.

## Package management on Windows (Chocolatey)
- **Use**: You may use `choco` to install dependencies if needed.
- **Constraint**: **ALWAYS** ask for user approval before running any `choco install` command, even if `execute_command` permission is globally granted. This is a mandatory safety check.

## Refactoring vs breaking changes
- **Refactoring**: Changes that improve the internal structure of the code without altering its external behavior or API.
- **Breaking change**: Any change that alters the user-facing behavior, API, or syntax of the language.
- **Principle**: Do NOT label breaking changes as "refactoring". Explicitly acknowledge them as behavioral changes or API updates.

## State documentation
- **`state/main.md`**: This file is an index/entry point. It must **NOT** contain implementation status or progress tracking. It should only link to other state documents, research/ideas directories, and the changelog.

## Version control & changelog

### Versioning
- **Requirement**: Every tool/component must have a version defined somewhere.
- **Initial version**: `0.1.0`
- **Scheme**: SemVer internally.

### Changelog updates
**MANDATORY**: When completing a dev task which **changes behavior of the program/s (not documentation changes, not refactorings)**
1. Update `CHANGELOG.md`.
   - **Include**: Behavioral changes or major refactorings which could affect behavior (e.g. by introducing bugs).
   - **Don't add (IMPORTANT)**: Infrastructure changes, small refactorings, documentation changes (unless there is an end-user documentation in `/docs`).
2. Remove completed items from `## TODO`.
3. Add a concise description to `## UNRELEASED` (Note: Most recent changes go to the top of the list).
4. If no `UNRELEASED` or `TODO` section exists, create it.

**Example**:
```
## TODO
- fix interpreter bug

## UNRELEASED
- added helloworld interpreter tool
- fixed compiler initialization bug
- removed example feature
```

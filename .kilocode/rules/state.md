# State (memory bank)

## Project state & memory bank

### Core philosophy
The `state/` directory is the project's persistent memory and state tracking. It serves two purposes:
1. **Project state**: tracking what is currently being worked on, what is planned, and what is completed.
2. **AI memory bank**: long-term knowledge base for the AI to maintain context across sessions.

### Directory structure (`state/`)
1. **Knowledge files** (`state/*.md`): general project knowledge, architecture, and patterns.
2. **Task files** (`state/tasks/T{N}-short-desc.md`): specific work plans, progress tracking, and session logs.

## Knowledge maintenance
**RULE**: Any **major architectural decision, pattern, or discovery** crucial for future tasks MUST be projected into the State.
- **Target**: `state/main.md` (index) plus a more specific knowledge file (e.g. `state/knowledge.md`).
- **Trigger**: You solve a complex problem, establish a new convention, or learn a significant system constraint.
- **Verification**: Ask yourself, "Will I (or another instance) need this context next week?" If yes, update the State.

### What belongs in state knowledge
Add only high-level concepts that save future time:
- major architectural patterns affecting multiple parts of the codebase
- core library concepts (e.g. VC framework, LiveData patterns)
- critical integration points (client/server/common)
- important conventions that aren't obvious from code
- significant gotchas that cost time to discover

Do **NOT** add:
- individual function implementations
- task-specific implementation details
- temporary debugging info
- step-by-step procedures that belong in `README.md`

## How to update state
When updating `state/*.md` knowledge files:
- Prefer targeted edits (surgical changes) over rewriting whole documents.
- Keep entries concise but informative.
- Focus on "what would save time in the next task?".

When working on dev task files in `state/tasks/`:
- Set `Status: NEW` initially; change to `WIP` when you start work; change to `DONE` only when finished.
- Maintain a checklist and update items with `[x]` as they are completed.
- Append brief bullets to the Action log (append-only).
- Keep task-specific details here, not in knowledge files.

## Dev task management
Dev tasks (`T<N>`) are units of **implementation work** that require planning/tracking.

### Dev task tracking is on-demand only
- Do **NOT** create a dev task file automatically just because the user asks for something.
- Create / use a dev task file in `state/tasks/T<n>-short-name.md` **only when the user explicitly requests task tracking** ("create a task", "track this as a dev task", or they say `do T<n>`).

### Dev task files (`state/tasks/`)
**Format**: `T<n>-short-name.md` (sequential task id + brief task description)
- Subtasks may use `T<N>S<M>-short-desc.md`.
- Alternatives may use `T<N><LETTER>-short-desc.md` where `<LETTER>` is `A`..`E`.

**Required structure**:
- Header with `Status: NEW | WIP | DONE` (optionally `PAUSED`)
- Prompt (exact citation of the initial prompt)
- Objectives / scope
- Checklist (at least one item; `- [ ] ...`, `- [x] ...`)
- Notes / decisions (optional)
- Action log at the end (append-only, brief)

### Immutability of DONE task files
- **CRITICAL RULE**: Do NOT modify completed dev task files (`state/tasks/*` with `Status: DONE`). Treat them as immutable history.
- If behavior/spec changes later, update the relevant knowledge/spec documents instead.

### Dev task execution command: `do T<n>`
When the user says `do T<n>` (e.g. `do T1`, `do T12`), interpret it as: **execute the dev task with id `T<n>` from the State**.
- Locate the matching file in `state/tasks/` (preferred format: `T<n>-*.md`).
- Once found, treat that file as the active task and follow its checklist.
- Set `Status: WIP` when starting implementation work.

## Context loading
**Smart context protocol**:
- **MANDATORY**: When starting a new task, you MUST read `state/main.md`.
- **Task continuation**: Always read the specific `state/tasks/` file if working on an ongoing task.

### Priority order for context
When gathering context for a task, prioritize in this order:
1. `state/main.md`
2. `state/tasks/` (relevant task files)
3. `README.md`
4. `package.json` files / tool manifests
5. files explicitly mentioned by the user
6. related files discovered via code exploration

## Special commands

### US / UMB (Update state)
When the user says `US` (or legacy `UMB`), update State knowledge based on the current context:
1. Review the recent conversation and work completed.
2. Identify significant architectural discoveries or patterns.
3. Update the relevant `state/*.md` file(s) (keep `state/main.md` as an index).

### UT (Update task)
When the user says `UT` or "update task", update **only** the current task file (e.g. `state/tasks/T{N}-....md`) with the latest progress, findings, and logs.
- **Constraint**: Do NOT continue with implementation after updating the file. Stop and wait for further instructions.

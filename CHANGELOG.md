# Changelog

## TODO

- (none)

## UNRELEASED

- server-filesystem: pre-compile `--ignore` glob patterns (avoid per-`validatePath()` minimatch parsing).
- server-filesystem: use `Minimatch(...).hasMagic()` for `--ignore` glob detection (avoid Windows parentheses false positives).
- server-filesystem: `--ignore` glob patterns without a path separator are treated as basenames (e.g. `.svn` matches nested `.svn` directories), and glob matching is performed against normalized root-relative paths.

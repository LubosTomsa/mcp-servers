import fs from "fs/promises";
import path from "path";
import os from 'os';
import { randomBytes } from 'crypto';
import { diffLines, createTwoFilesPatch } from 'diff';
import { minimatch, Minimatch, type MinimatchOptions } from 'minimatch';
import { normalizePath, expandHome } from './path-utils.js';
import { isPathWithinAllowedDirectories } from './path-validation.js';

// Global allowed directories - set by the main module
let allowedDirectories: string[] = [];

// Global ignore rules - set by the main module
let ignoredDirectories: string[] = [];
let ignoredGlobs: string[] = [];

// Pre-compiled ignore globs for validatePath hot path
let ignoredAbsoluteGlobMatchers: Minimatch[] = [];
let ignoredRelativeGlobMatchers: Array<{ mm: Minimatch; dirStyle: boolean }> = [];

const ignoreGlobMatchOptions: MinimatchOptions = {
  dot: true,
  nocase: process.platform === 'win32',
};

// Function to set allowed directories from the main module
export function setAllowedDirectories(directories: string[]): void {
  allowedDirectories = [...directories];
}

// Function to get current allowed directories
export function getAllowedDirectories(): string[] {
  return [...allowedDirectories];
}

// Function to set ignore rules from the main module
export function setIgnoreRules(rules: { directories?: string[]; globs?: string[] }): void {
  if (rules.directories) {
    ignoredDirectories = [...rules.directories];
  }
  if (rules.globs) {
    ignoredGlobs = rules.globs
      .map(normalizeIgnoreGlobInput)
      .filter((p): p is string => Boolean(p));
    compileIgnoreGlobs();
  }
}

// Back-compat helper: set ignored directories only
export function setIgnoredDirectories(directories: string[]): void {
  setIgnoreRules({ directories });
}

export function getIgnoreRules(): { directories: string[]; globs: string[] } {
  return { directories: [...ignoredDirectories], globs: [...ignoredGlobs] };
}

// Type definitions
interface FileInfo {
  size: number;
  created: Date;
  modified: Date;
  accessed: Date;
  isDirectory: boolean;
  isFile: boolean;
  permissions: string;
}

export interface SearchOptions {
  excludePatterns?: string[];
}

export interface SearchResult {
  path: string;
  isDirectory: boolean;
}

// Pure Utility Functions
export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  if (bytes === 0) return '0 B';
  
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  
  if (i < 0 || i === 0) return `${bytes} ${units[0]}`;
  
  const unitIndex = Math.min(i, units.length - 1);
  return `${(bytes / Math.pow(1024, unitIndex)).toFixed(2)} ${units[unitIndex]}`;
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function createUnifiedDiff(originalContent: string, newContent: string, filepath: string = 'file'): string {
  // Ensure consistent line endings for diff
  const normalizedOriginal = normalizeLineEndings(originalContent);
  const normalizedNew = normalizeLineEndings(newContent);

  return createTwoFilesPatch(
    filepath,
    filepath,
    normalizedOriginal,
    normalizedNew,
    'original',
    'modified'
  );
}

// Security & Validation Functions
function normalizePathForGlob(p: string): string {
  return p.replace(/\\/g, '/');
}

function normalizeIgnoreGlobInput(raw: string): string {
  return normalizePathForGlob(raw.trim().replace(/^"|"$/g, '').replace(/^'|'$/g, ''));
}

function isAbsoluteIgnoreGlob(posixPattern: string): boolean {
  // Accept both Windows drive-absolute (C:/...) and POSIX absolute (/...), plus UNC-style (//server/share)
  return (
    posixPattern.startsWith('/') ||
    posixPattern.startsWith('//') ||
    /^[a-zA-Z]:\//.test(posixPattern)
  );
}

function isDirStyleGlob(pattern: string): boolean {
  const normalized = normalizePathForGlob(pattern).replace(/\/+$/g, '');
  const parts = normalized.split('/').filter(Boolean);
  const last = parts.length > 0 ? parts[parts.length - 1] : '';
  // If the basename contains no glob "magic", treat it as a directory-style pattern
  return !/[\\*?\[\]{}()!+@]/.test(last);
}

/**
 * Ignore glob semantics (applies to values passed via --ignore that were classified as "globs"):
 *
 * - Absolute glob patterns (e.g. "/var/**\\/secrets", "C:/Users/**\\/.svn") are matched against
 *   the normalized absolute path.
 * - Non-absolute patterns are matched against normalized, root-relative paths (forward slashes).
 *   - Patterns containing a path separator ('/') are treated as root-relative path patterns.
 *   - Patterns without a path separator are treated as basenames (equivalent to:
 *     "**\\/<pattern>" and "**\\/<pattern>\\/**"). This fixes cases like ".svn" and "node_modules".
 */
function expandRelativeIgnorePatterns(posixPattern: string): string[] {
  const p = normalizePathForGlob(posixPattern).replace(/^\.\//, '').replace(/\/+$/g, '');
  if (!p) return [];

  // If the pattern contains a separator, treat it as a root-relative path pattern.
  if (p.includes('/')) {
    return [p];
  }

  // Basename semantics: match any segment, and also match descendants of matching directories.
  return [`**/${p}`, `**/${p}/**`];
}

function compileIgnoreGlobs(): void {
  // Performance note:
  // validatePath() can be called per-entry during listings/traversals.
  // Pre-compiling here avoids re-parsing patterns on every call.
  ignoredAbsoluteGlobMatchers = [];
  ignoredRelativeGlobMatchers = [];

  for (const rawPattern of ignoredGlobs) {
    const pattern = normalizeIgnoreGlobInput(rawPattern);
    if (!pattern) continue;

    if (isAbsoluteIgnoreGlob(pattern)) {
      ignoredAbsoluteGlobMatchers.push(new Minimatch(pattern, ignoreGlobMatchOptions));
      continue;
    }

    for (const expanded of expandRelativeIgnorePatterns(pattern)) {
      ignoredRelativeGlobMatchers.push({
        mm: new Minimatch(expanded, ignoreGlobMatchOptions),
        dirStyle: isDirStyleGlob(expanded),
      });
    }
  }
}

function matchesIgnoredGlobsForRelativePath(relativePosixPath: string): boolean {
  if (ignoredRelativeGlobMatchers.length === 0) return false;
  if (!relativePosixPath) return false;

  const rel = normalizePathForGlob(relativePosixPath).replace(/^\.\//, '');

  for (const { mm, dirStyle } of ignoredRelativeGlobMatchers) {
    // Direct match against the relative path
    if (mm.match(rel)) {
      return true;
    }

    // If this looks like a directory pattern (e.g. "**/.svn" or "foo/bar"), also match against ancestor directories
    if (dirStyle) {
      let current = rel;
      while (current.includes('/')) {
        current = current.slice(0, current.lastIndexOf('/'));
        if (mm.match(current)) {
          return true;
        }
      }
    }
  }

  return false;
}

function isIgnoredPath(absolutePath: string): boolean {
  // Absolute ignored directories (deny everything under them)
  if (ignoredDirectories.length > 0 && isPathWithinAllowedDirectories(absolutePath, ignoredDirectories)) {
    return true;
  }

  if (ignoredAbsoluteGlobMatchers.length === 0 && ignoredRelativeGlobMatchers.length === 0) {
    return false;
  }

  const absolutePosix = normalizePathForGlob(absolutePath);

  // 1) Absolute glob patterns
  for (const mm of ignoredAbsoluteGlobMatchers) {
    if (mm.match(absolutePosix)) {
      return true;
    }
  }

  if (ignoredRelativeGlobMatchers.length === 0) {
    return false;
  }

  // 2) Relative-to-allowed-roots matching
  for (const root of allowedDirectories) {
    if (!isPathWithinAllowedDirectories(absolutePath, [root])) continue;
    const rel = path.relative(root, absolutePath);
    const relPosix = normalizePathForGlob(rel).replace(/^\.\//, '');
    if (matchesIgnoredGlobsForRelativePath(relPosix)) {
      return true;
    }
  }

  return false;
}

export async function validatePath(requestedPath: string): Promise<string> {
  const expandedPath = expandHome(requestedPath);
  const absolute = path.isAbsolute(expandedPath)
    ? path.resolve(expandedPath)
    : path.resolve(process.cwd(), expandedPath);

  const normalizedRequested = normalizePath(absolute);

  // Security: Check if path is within allowed directories before any file operations
  const isAllowed = isPathWithinAllowedDirectories(normalizedRequested, allowedDirectories);
  if (!isAllowed) {
    throw new Error(`Access denied - path outside allowed directories: ${absolute} not in ${allowedDirectories.join(', ')}`);
  }

  // Security: Enforce ignore rules (deny access)
  if (isIgnoredPath(normalizedRequested)) {
    throw new Error(`Access denied - path is ignored: ${absolute}`);
  }

  // Security: Handle symlinks by checking their real path to prevent symlink attacks
  // This prevents attackers from creating symlinks that point outside allowed directories
  try {
    const realPath = await fs.realpath(absolute);
    const normalizedReal = normalizePath(realPath);
    if (!isPathWithinAllowedDirectories(normalizedReal, allowedDirectories)) {
      throw new Error(`Access denied - symlink target outside allowed directories: ${realPath} not in ${allowedDirectories.join(', ')}`);
    }

    // Security: Enforce ignore rules after resolving symlinks
    if (isIgnoredPath(normalizedReal)) {
      throw new Error(`Access denied - path is ignored: ${realPath}`);
    }

    return realPath;
  } catch (error) {
    // Security: For new files that don't exist yet, verify parent directory
    // This ensures we can't create files in unauthorized locations
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const parentDir = path.dirname(absolute);
      try {
        const realParentPath = await fs.realpath(parentDir);
        const normalizedParent = normalizePath(realParentPath);
        if (!isPathWithinAllowedDirectories(normalizedParent, allowedDirectories)) {
          throw new Error(`Access denied - parent directory outside allowed directories: ${realParentPath} not in ${allowedDirectories.join(', ')}`);
        }

        // Security: Enforce ignore rules when validating parent dir for new files
        if (isIgnoredPath(normalizedParent)) {
          throw new Error(`Access denied - parent directory is ignored: ${realParentPath}`);
        }

        return absolute;
      } catch {
        throw new Error(`Parent directory does not exist: ${parentDir}`);
      }
    }
    throw error;
  }
}


// File Operations
export async function getFileStats(filePath: string): Promise<FileInfo> {
  const stats = await fs.stat(filePath);
  return {
    size: stats.size,
    created: stats.birthtime,
    modified: stats.mtime,
    accessed: stats.atime,
    isDirectory: stats.isDirectory(),
    isFile: stats.isFile(),
    permissions: stats.mode.toString(8).slice(-3),
  };
}

export async function readFileContent(filePath: string, encoding: string = 'utf-8'): Promise<string> {
  return await fs.readFile(filePath, encoding as BufferEncoding);
}

export async function writeFileContent(filePath: string, content: string): Promise<void> {
  try {
    // Security: 'wx' flag ensures exclusive creation - fails if file/symlink exists,
    // preventing writes through pre-existing symlinks
    await fs.writeFile(filePath, content, { encoding: "utf-8", flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      // Security: Use atomic rename to prevent race conditions where symlinks
      // could be created between validation and write. Rename operations
      // replace the target file atomically and don't follow symlinks.
      const tempPath = `${filePath}.${randomBytes(16).toString('hex')}.tmp`;
      try {
        await fs.writeFile(tempPath, content, 'utf-8');
        await fs.rename(tempPath, filePath);
      } catch (renameError) {
        try {
          await fs.unlink(tempPath);
        } catch {}
        throw renameError;
      }
    } else {
      throw error;
    }
  }
}


// File Editing Functions
interface FileEdit {
  oldText: string;
  newText: string;
}

export async function applyFileEdits(
  filePath: string,
  edits: FileEdit[],
  dryRun: boolean = false
): Promise<string> {
  // Read file content and normalize line endings
  const content = normalizeLineEndings(await fs.readFile(filePath, 'utf-8'));

  // Apply edits sequentially
  let modifiedContent = content;
  for (const edit of edits) {
    const normalizedOld = normalizeLineEndings(edit.oldText);
    const normalizedNew = normalizeLineEndings(edit.newText);

    // If exact match exists, use it
    if (modifiedContent.includes(normalizedOld)) {
      modifiedContent = modifiedContent.replace(normalizedOld, normalizedNew);
      continue;
    }

    // Otherwise, try line-by-line matching with flexibility for whitespace
    const oldLines = normalizedOld.split('\n');
    const contentLines = modifiedContent.split('\n');
    let matchFound = false;

    for (let i = 0; i <= contentLines.length - oldLines.length; i++) {
      const potentialMatch = contentLines.slice(i, i + oldLines.length);

      // Compare lines with normalized whitespace
      const isMatch = oldLines.every((oldLine, j) => {
        const contentLine = potentialMatch[j];
        return oldLine.trim() === contentLine.trim();
      });

      if (isMatch) {
        // Preserve original indentation of first line
        const originalIndent = contentLines[i].match(/^\s*/)?.[0] || '';
        const newLines = normalizedNew.split('\n').map((line, j) => {
          if (j === 0) return originalIndent + line.trimStart();
          // For subsequent lines, try to preserve relative indentation
          const oldIndent = oldLines[j]?.match(/^\s*/)?.[0] || '';
          const newIndent = line.match(/^\s*/)?.[0] || '';
          if (oldIndent && newIndent) {
            const relativeIndent = newIndent.length - oldIndent.length;
            return originalIndent + ' '.repeat(Math.max(0, relativeIndent)) + line.trimStart();
          }
          return line;
        });

        contentLines.splice(i, oldLines.length, ...newLines);
        modifiedContent = contentLines.join('\n');
        matchFound = true;
        break;
      }
    }

    if (!matchFound) {
      throw new Error(`Could not find exact match for edit:\n${edit.oldText}`);
    }
  }

  // Create unified diff
  const diff = createUnifiedDiff(content, modifiedContent, filePath);

  // Format diff with appropriate number of backticks
  let numBackticks = 3;
  while (diff.includes('`'.repeat(numBackticks))) {
    numBackticks++;
  }
  const formattedDiff = `${'`'.repeat(numBackticks)}diff\n${diff}${'`'.repeat(numBackticks)}\n\n`;

  if (!dryRun) {
    // Security: Use atomic rename to prevent race conditions where symlinks
    // could be created between validation and write. Rename operations
    // replace the target file atomically and don't follow symlinks.
    const tempPath = `${filePath}.${randomBytes(16).toString('hex')}.tmp`;
    try {
      await fs.writeFile(tempPath, modifiedContent, 'utf-8');
      await fs.rename(tempPath, filePath);
    } catch (error) {
      try {
        await fs.unlink(tempPath);
      } catch {}
      throw error;
    }
  }

  return formattedDiff;
}

// Memory-efficient implementation to get the last N lines of a file
export async function tailFile(filePath: string, numLines: number): Promise<string> {
  const CHUNK_SIZE = 1024; // Read 1KB at a time
  const stats = await fs.stat(filePath);
  const fileSize = stats.size;
  
  if (fileSize === 0) return '';
  
  // Open file for reading
  const fileHandle = await fs.open(filePath, 'r');
  try {
    const lines: string[] = [];
    let position = fileSize;
    let chunk = Buffer.alloc(CHUNK_SIZE);
    let linesFound = 0;
    let remainingText = '';
    
    // Read chunks from the end of the file until we have enough lines
    while (position > 0 && linesFound < numLines) {
      const size = Math.min(CHUNK_SIZE, position);
      position -= size;
      
      const { bytesRead } = await fileHandle.read(chunk, 0, size, position);
      if (!bytesRead) break;
      
      // Get the chunk as a string and prepend any remaining text from previous iteration
      const readData = chunk.slice(0, bytesRead).toString('utf-8');
      const chunkText = readData + remainingText;
      
      // Split by newlines and count
      const chunkLines = normalizeLineEndings(chunkText).split('\n');
      
      // If this isn't the end of the file, the first line is likely incomplete
      // Save it to prepend to the next chunk
      if (position > 0) {
        remainingText = chunkLines[0];
        chunkLines.shift(); // Remove the first (incomplete) line
      }
      
      // Add lines to our result (up to the number we need)
      for (let i = chunkLines.length - 1; i >= 0 && linesFound < numLines; i--) {
        lines.unshift(chunkLines[i]);
        linesFound++;
      }
    }
    
    return lines.join('\n');
  } finally {
    await fileHandle.close();
  }
}

// New function to get the first N lines of a file
export async function headFile(filePath: string, numLines: number): Promise<string> {
  const fileHandle = await fs.open(filePath, 'r');
  try {
    const lines: string[] = [];
    let buffer = '';
    let bytesRead = 0;
    const chunk = Buffer.alloc(1024); // 1KB buffer
    
    // Read chunks and count lines until we have enough or reach EOF
    while (lines.length < numLines) {
      const result = await fileHandle.read(chunk, 0, chunk.length, bytesRead);
      if (result.bytesRead === 0) break; // End of file
      bytesRead += result.bytesRead;
      buffer += chunk.slice(0, result.bytesRead).toString('utf-8');
      
      const newLineIndex = buffer.lastIndexOf('\n');
      if (newLineIndex !== -1) {
        const completeLines = buffer.slice(0, newLineIndex).split('\n');
        buffer = buffer.slice(newLineIndex + 1);
        for (const line of completeLines) {
          lines.push(line);
          if (lines.length >= numLines) break;
        }
      }
    }
    
    // If there is leftover content and we still need lines, add it
    if (buffer.length > 0 && lines.length < numLines) {
      lines.push(buffer);
    }
    
    return lines.join('\n');
  } finally {
    await fileHandle.close();
  }
}

export async function searchFilesWithValidation(
  rootPath: string,
  pattern: string,
  allowedDirectories: string[],
  options: SearchOptions = {}
): Promise<string[]> {
  const { excludePatterns = [] } = options;
  const results: string[] = [];

  async function search(currentPath: string) {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(currentPath, entry.name);

      try {
        await validatePath(fullPath);

        const relativePath = path.relative(rootPath, fullPath);
        const shouldExclude = excludePatterns.some(excludePattern =>
          minimatch(relativePath, excludePattern, { dot: true })
        );

        if (shouldExclude) continue;

        // Use glob matching for the search pattern
        if (minimatch(relativePath, pattern, { dot: true })) {
          results.push(fullPath);
        }

        if (entry.isDirectory()) {
          await search(fullPath);
        }
      } catch {
        continue;
      }
    }
  }

  await search(rootPath);
  return results;
}

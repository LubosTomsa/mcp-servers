import { Minimatch, type MinimatchOptions } from 'minimatch';

/**
 * Determine whether a pattern has glob "magic" (wildcards, extglobs, etc).
 *
 * Notes:
 * - We normalize backslashes to forward slashes before parsing so Windows paths
 *   like "C:\\Program Files (x86)\\App" don't get misinterpreted.
 * - Prefer using the same library for detection and matching.
 */
export function hasGlobMagic(pattern: string, options: MinimatchOptions = {}): boolean {
  const normalized = pattern.replace(/\\/g, '/');
  return new Minimatch(normalized, options).hasMagic();
}

import { describe, it, expect } from 'vitest';
import { hasGlobMagic } from '../glob-magic.js';

describe('hasGlobMagic', () => {
  it('returns false for common Windows paths with parentheses', () => {
    expect(hasGlobMagic('C:\\Program Files (x86)\\My App')).toBe(false);
    expect(hasGlobMagic('C:/Program Files (x86)/My App')).toBe(false);
  });

  it('returns false for bare names used for basename ignore semantics', () => {
    expect(hasGlobMagic('.svn')).toBe(false);
    expect(hasGlobMagic('node_modules')).toBe(false);
  });

  it('returns true for patterns with wildcard glob magic', () => {
    expect(hasGlobMagic('*.log')).toBe(true);
    expect(hasGlobMagic('file?.txt')).toBe(true);
    expect(hasGlobMagic('**/.svn')).toBe(true);
  });
});

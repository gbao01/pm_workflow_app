import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isAllowedEmail } from '@/lib/allowed-email';

describe('isAllowedEmail', () => {
  const old = process.env.PM_EMAIL;
  beforeEach(() => {
    process.env.PM_EMAIL = 'pm@acme.com';
  });
  afterEach(() => {
    process.env.PM_EMAIL = old;
  });
  it('matches case-insensitively', () => {
    expect(isAllowedEmail('PM@acme.com')).toBe(true);
  });
  it('rejects other emails', () => {
    expect(isAllowedEmail('x@acme.com')).toBe(false);
  });
  it('rejects null/undefined/empty', () => {
    expect(isAllowedEmail(null)).toBe(false);
    expect(isAllowedEmail(undefined)).toBe(false);
    expect(isAllowedEmail('')).toBe(false);
  });
});

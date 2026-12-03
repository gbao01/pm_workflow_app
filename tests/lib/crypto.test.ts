import { beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { decrypt, encrypt } from '@/lib/crypto';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
});

describe('crypto', () => {
  it('round-trips', () => {
    expect(decrypt(encrypt('abc'))).toBe('abc');
  });
  it('produces different tokens for the same input', () => {
    expect(encrypt('abc')).not.toBe(encrypt('abc'));
  });
  it('uses iv.tag.ciphertext format', () => {
    expect(encrypt('abc').split('.')).toHaveLength(3);
  });
  it('throws on tampered token', () => {
    const [iv, tag, ct] = encrypt('abc').split('.');
    const bad = Buffer.from(ct, 'base64');
    bad[0] ^= 1;
    expect(() => decrypt(`${iv}.${tag}.${bad.toString('base64')}`)).toThrow();
  });
});

describe('crypto token validation', () => {
  it('rejects a truncated auth tag', () => {
    const [iv, tag, ct] = encrypt('abc').split('.');
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    expect(() => decrypt(`${iv}.${short}.${ct}`)).toThrow('Invalid encrypted token');
  });
  it('rejects a wrong-length iv', () => {
    const [, tag, ct] = encrypt('abc').split('.');
    expect(() => decrypt(`${Buffer.alloc(8).toString('base64')}.${tag}.${ct}`)).toThrow('Invalid encrypted token');
  });
});

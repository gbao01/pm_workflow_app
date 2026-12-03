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

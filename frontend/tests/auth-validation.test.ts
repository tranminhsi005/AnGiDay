import assert from 'node:assert/strict';
import test from 'node:test';
import { validateGmail, validateOtpCode } from '../src/utils/authValidation.ts';

test('validateGmail normalizes valid Gmail addresses and rejects others', () => {
  assert.deepEqual(validateGmail('  Tran.Minh_Si+1@Gmail.COM '), {
    normalized: 'tran.minh_si+1@gmail.com',
    error: null,
  });

  for (const invalid of [
    '',
    '   ',
    'user@yahoo.com',
    'user@gmail.com.evil.com',
    '.user@gmail.com',
    'user.@gmail.com',
    'us..er@gmail.com',
    'us er@gmail.com',
    '@gmail.com',
  ]) {
    assert.ok(validateGmail(invalid).error !== null, `expected error for "${invalid}"`);
  }
});

test('validateOtpCode accepts exactly 6 ASCII digits', () => {
  assert.deepEqual(validateOtpCode(' 012345 '), { normalized: '012345', error: null });
  for (const invalid of ['', '12345', '1234567', '12a456', '123 456']) {
    assert.ok(validateOtpCode(invalid).error !== null, `expected error for "${invalid}"`);
  }
});

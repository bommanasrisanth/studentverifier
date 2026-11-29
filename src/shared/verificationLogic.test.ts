import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleInput,
  validateStudentId,
  interpretVerificationStatus,
  maskStudentName,
  formatSafeError,
  type StoredStudentMinimal,
} from './verificationLogic.ts';

test('TC04: handleInput rejects empty and whitespace-only input', () => {
  const empty = handleInput('');
  assert.equal(empty.ok, false);
  assert.equal(empty.errorCode, 'EMPTY_INPUT');

  const spaces = handleInput('    ');
  assert.equal(spaces.ok, false);
  assert.equal(spaces.errorCode, 'EMPTY_INPUT');
});

test('TC06: handleInput trims leading and trailing spaces and normalises case', () => {
  const res = handleInput('  stu2026001  ');
  assert.equal(res.ok, true);
  assert.equal(res.cleanId, 'STU2026001');
});

test('TC05: validateStudentId rejects malformed IDs before lookup', () => {
  const symbols = validateStudentId('!!!');
  assert.equal(symbols.valid, false);
  assert.equal(symbols.errorCode, 'INVALID_CHARACTERS');

  const wrongPrefix = validateStudentId('ABC2026001');
  assert.equal(wrongPrefix.valid, false);
  assert.equal(wrongPrefix.errorCode, 'INVALID_FORMAT');

  const wrongLength = validateStudentId('STU2026');
  assert.equal(wrongLength.valid, false);
  assert.equal(wrongLength.errorCode, 'INVALID_LENGTH');
});

test('validateStudentId accepts valid institutional format', () => {
  const ok = validateStudentId('  STU2026001  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.cleanId, 'STU2026001');
});

test('TC01: interpretVerificationStatus returns verified for Active record with masked name', () => {
  const activeStudent: StoredStudentMinimal = {
    studentId: 'STU2026001',
    displayName: 'Demo Student A',
    department: 'CSE',
    program: 'B.Tech',
    academicYear: '2026-2027',
    status: 'Active',
  };

  const result = interpretVerificationStatus('STU2026001', activeStudent);
  assert.equal(result.outcome, 'verified');
  assert.equal(result.headline, 'Student ID verified');
  assert.equal(result.department, 'CSE');
  assert.equal(result.maskedName, 'D*** S****** A');
});

test('TC03: interpretVerificationStatus returns inactive for Inactive record and never labels verified', () => {
  const inactiveStudent: StoredStudentMinimal = {
    studentId: 'STU2026003',
    displayName: 'Demo Student C',
    department: 'MECH',
    program: 'B.Tech',
    academicYear: '2026-2027',
    status: 'Inactive',
  };

  const result = interpretVerificationStatus('STU2026003', inactiveStudent);
  assert.equal(result.outcome, 'inactive');
  assert.equal(result.headline, 'Record found — inactive');
  assert.ok(!result.headline.toLowerCase().includes('verified'));
});

test('TC02: interpretVerificationStatus returns not_found when no record matches', () => {
  const result = interpretVerificationStatus('STU2026999', null);
  assert.equal(result.outcome, 'not_found');
  assert.equal(result.headline, 'No matching student record found');
  assert.equal(result.maskedName, null);
});

test('maskStudentName hides full identity details cleanly', () => {
  assert.equal(maskStudentName('Ananya Sharma'), 'A***** S*****');
  assert.equal(maskStudentName('Li'), 'L*');
  assert.equal(maskStudentName('A'), 'A');
});

test('TC10: formatSafeError produces user-safe guidance without internal details', () => {
  const msg = formatSafeError('DATABASE_UNAVAILABLE');
  assert.ok(!msg.includes('SQL'));
  assert.ok(!msg.includes('SELECT'));
  assert.ok(msg.toLowerCase().includes('unavailable'));
});

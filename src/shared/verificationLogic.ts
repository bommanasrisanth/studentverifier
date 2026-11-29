/**
 * Shared pure domain logic implementing the Student ID Verification System modules:
 * - Module 6.1: Input Handling
 * - Module 6.2: ID Validation
 * - Module 6.3: Verification Engine (interpretation + data minimisation)
 * - Module 6.8: Error Handling (safe user-facing messages)
 */

export interface IdFormatConfig {
  pattern: string;
  example: string;
  minLength: number;
  maxLength: number;
  description: string;
}

export const DEFAULT_ID_FORMAT: IdFormatConfig = {
  pattern: '^STU\\d{7}$',
  example: 'STU2026001',
  minLength: 10,
  maxLength: 10,
  description: 'Prefix "STU" followed by 7 digits (e.g. STU2026001)',
};

export interface InputHandlingResult {
  ok: boolean;
  cleanId: string;
  errorCode?: 'EMPTY_INPUT';
  message?: string;
}

/**
 * Module 6.1: Input Handling Module
 * Trims leading/trailing whitespace, normalises casing, and checks for empty input.
 * Does not decide whether the ID belongs to a student.
 */
export function handleInput(rawInput: string | null | undefined): InputHandlingResult {
  if (typeof rawInput !== 'string') {
    return {
      ok: false,
      cleanId: '',
      errorCode: 'EMPTY_INPUT',
      message: 'Please enter a student ID before submitting.',
    };
  }

  const trimmed = rawInput.trim().toUpperCase();
  if (trimmed.length === 0) {
    return {
      ok: false,
      cleanId: '',
      errorCode: 'EMPTY_INPUT',
      message: 'Please enter a student ID before submitting.',
    };
  }

  return {
    ok: true,
    cleanId: trimmed,
  };
}

export interface ValidationResult {
  valid: boolean;
  cleanId: string;
  errorCode?: 'EMPTY_INPUT' | 'INVALID_CHARACTERS' | 'INVALID_LENGTH' | 'INVALID_FORMAT';
  message?: string;
}

/**
 * Module 6.2: ID Validation Module
 * Validates permitted characters, length, and configured institutional pattern.
 * Rejects malformed input before any database lookup occurs.
 */
export function validateStudentId(
  rawOrCleanId: string,
  config: IdFormatConfig = DEFAULT_ID_FORMAT
): ValidationResult {
  const handled = handleInput(rawOrCleanId);
  if (!handled.ok) {
    return {
      valid: false,
      cleanId: '',
      errorCode: 'EMPTY_INPUT',
      message: handled.message,
    };
  }

  const cleanId = handled.cleanId;

  if (!/^[A-Z0-9]+$/.test(cleanId)) {
    return {
      valid: false,
      cleanId,
      errorCode: 'INVALID_CHARACTERS',
      message: `Invalid characters detected. Use only letters and digits matching ${config.description}.`,
    };
  }

  if (cleanId.length < config.minLength || cleanId.length > config.maxLength) {
    return {
      valid: false,
      cleanId,
      errorCode: 'INVALID_LENGTH',
      message: `Student ID must be ${config.minLength} characters long (${config.description}).`,
    };
  }

  const regex = new RegExp(config.pattern);
  if (!regex.test(cleanId)) {
    return {
      valid: false,
      cleanId,
      errorCode: 'INVALID_FORMAT',
      message: `Invalid student ID format. Expected ${config.description}.`,
    };
  }

  return {
    valid: true,
    cleanId,
  };
}

export type StudentRecordStatus = 'Active' | 'Inactive';

export interface StoredStudentMinimal {
  studentId: string;
  displayName: string;
  department: string;
  program: string;
  academicYear: string;
  status: StudentRecordStatus;
}

export type VerificationOutcome = 'verified' | 'inactive' | 'not_found';

export interface VerificationInterpretation {
  outcome: VerificationOutcome;
  studentId: string;
  headline: string;
  detail: string;
  maskedName: string | null;
  department: string | null;
  program: string | null;
  academicYear: string | null;
  disclaimer: string;
}

export const PROTOTYPE_DISCLAIMER =
  'Record matching confirms only that this ID exists in the institutional dataset; it does not independently prove the presenter’s physical identity.';

/**
 * Data Minimisation helper (Section 5.4 & 9.2):
 * Masks personal name characters so public verification never exposes full names or PII.
 */
export function maskStudentName(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return '';

  return cleaned
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 1) return part;
      if (part.length === 2) return `${part[0]}*`;
      return `${part[0]}${'*'.repeat(Math.min(part.length - 1, 6))}`;
    })
    .join(' ');
}

/**
 * Module 6.3: Verification Engine Module (Interpretation)
 * Maps an exact database lookup result to verified, inactive, or not_found without leaking full PII.
 */
export function interpretVerificationStatus(
  queriedId: string,
  record: StoredStudentMinimal | null
): VerificationInterpretation {
  if (!record) {
    return {
      outcome: 'not_found',
      studentId: queriedId,
      headline: 'No matching student record found',
      detail: 'The submitted ID conforms to the institutional format but does not match any record on file.',
      maskedName: null,
      department: null,
      program: null,
      academicYear: null,
      disclaimer: PROTOTYPE_DISCLAIMER,
    };
  }

  if (record.status === 'Inactive') {
    return {
      outcome: 'inactive',
      studentId: record.studentId,
      headline: 'Record found — inactive',
      detail: 'An institutional record exists for this ID, but its current status is Inactive and cannot be treated as verified.',
      maskedName: maskStudentName(record.displayName),
      department: record.department,
      program: record.program,
      academicYear: record.academicYear,
      disclaimer: PROTOTYPE_DISCLAIMER,
    };
  }

  return {
    outcome: 'verified',
    studentId: record.studentId,
    headline: 'Student ID verified',
    detail: 'An active student record matching this exact identification number was found in the authorised registry.',
    maskedName: maskStudentName(record.displayName),
    department: record.department,
    program: record.program,
    academicYear: record.academicYear,
    disclaimer: PROTOTYPE_DISCLAIMER,
  };
}

export type SafeErrorCategory =
  | 'VALIDATION'
  | 'DUPLICATE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'DATABASE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

/**
 * Module 6.8: Error Handling Module
 * Converts internal failure states into safe, plain-language user messages without exposing SQL or stack traces.
 */
export function formatSafeError(category: SafeErrorCategory, customGuidance?: string): string {
  switch (category) {
    case 'VALIDATION':
      return customGuidance || 'Please check the submitted information and try again.';
    case 'DUPLICATE':
      return customGuidance || 'A student record with this ID already exists. Each student ID must be unique.';
    case 'UNAUTHORIZED':
      return 'Administrator authentication is required to perform this action. Please sign in and try again.';
    case 'FORBIDDEN':
      return 'Your current account role does not have permission to modify student records.';
    case 'NOT_FOUND':
      return customGuidance || 'The requested student record could not be found.';
    case 'DATABASE_UNAVAILABLE':
      return 'The verification record store is temporarily unavailable. Please try again shortly or contact the system maintainer.';
    case 'INTERNAL_ERROR':
    default:
      return 'An unexpected service error occurred while processing your request. No internal data was altered.';
  }
}

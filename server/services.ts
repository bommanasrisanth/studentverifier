import crypto from 'node:crypto';
import {
  DEFAULT_ID_FORMAT,
  formatSafeError,
  interpretVerificationStatus,
  validateStudentId,
  type IdFormatConfig,
  type StudentRecordStatus,
} from '../src/shared/verificationLogic.ts';
import type { AdminStats, AuthSession, StudentRecord, UserRole, VerifyResponse } from '../src/types/system.ts';
import {
  AuditLogger,
  CampusDatabase,
  StudentRepository,
  hashPassword,
  hashSessionToken,
  verifyPassword,
  type AdminAccountRow,
  type SessionRow,
} from './db.ts';

export const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes (FR10)

/**
 * Class: IDValidator (Chapter 8, Table 8.2 & Module 6.2)
 */
export class IDValidator {
  private readonly config: IdFormatConfig;

  constructor(config: IdFormatConfig = DEFAULT_ID_FORMAT) {
    this.config = config;
  }

  public getConfig(): IdFormatConfig {
    return this.config;
  }

  public validate(rawId: string) {
    return validateStudentId(rawId, this.config);
  }
}

/**
 * Class: VerificationService (Chapter 8, Table 8.2 & Module 6.3)
 */
export class VerificationService {
  private readonly studentRepo: StudentRepository;
  private readonly auditLogger: AuditLogger;

  constructor(studentRepo: StudentRepository, auditLogger: AuditLogger) {
    this.studentRepo = studentRepo;
    this.auditLogger = auditLogger;
  }

  public verify(cleanId: string, operatorRef = 'public-portal'): VerifyResponse {
    const record = this.studentRepo.findById(cleanId);
    const interpretation = interpretVerificationStatus(cleanId, record);

    const outcomeTag =
      interpretation.outcome === 'verified'
        ? 'VERIFIED'
        : interpretation.outcome === 'inactive'
          ? 'INACTIVE'
          : 'NOT_FOUND';

    this.auditLogger.recordEvent({
      actionType: 'VERIFY_ID',
      outcome: outcomeTag,
      targetStudentId: cleanId,
      operatorRef,
      details: `Lookup performed for ${cleanId}: ${interpretation.headline}`,
    });

    return {
      ok: true,
      outcome: interpretation.outcome,
      studentId: interpretation.studentId,
      headline: interpretation.headline,
      detail: interpretation.detail,
      maskedName: interpretation.maskedName,
      department: interpretation.department,
      program: interpretation.program,
      academicYear: interpretation.academicYear,
      disclaimer: interpretation.disclaimer,
      checkedAt: new Date().toISOString(),
    };
  }
}

/**
 * Class: VerificationController (Chapter 8, Table 8.2)
 * Coordinates input handling, IDValidator, VerificationService, and safe error handling.
 */
export class VerificationController {
  private readonly validator: IDValidator;
  private readonly verificationService: VerificationService;
  private readonly auditLogger: AuditLogger;

  constructor(validator: IDValidator, verificationService: VerificationService, auditLogger: AuditLogger) {
    this.validator = validator;
    this.verificationService = verificationService;
    this.auditLogger = auditLogger;
  }

  public handleVerifyRequest(rawId: string, operatorRef = 'public-portal', simulateDbFailure = false): {
    statusCode: number;
    body: VerifyResponse;
  } {
    const validation = this.validator.validate(rawId);
    if (!validation.valid) {
      this.auditLogger.recordEvent({
        actionType: 'VERIFY_ID',
        outcome: 'INVALID_FORMAT',
        targetStudentId: validation.cleanId ? validation.cleanId.slice(0, 24) : null,
        operatorRef,
        details: `Rejected before database lookup (${validation.errorCode ?? 'VALIDATION'}).`,
      });

      return {
        statusCode: 400,
        body: {
          ok: false,
          errorCode: validation.errorCode,
          headline: 'Invalid Student ID Format',
          detail: validation.message ?? formatSafeError('VALIDATION'),
          checkedAt: new Date().toISOString(),
        },
      };
    }

    try {
      if (simulateDbFailure) {
        throw new Error('Simulated database outage for TC10 verification');
      }
      const response = this.verificationService.verify(validation.cleanId, operatorRef);
      return {
        statusCode: 200,
        body: response,
      };
    } catch {
      return {
        statusCode: 503,
        body: {
          ok: false,
          errorCode: 'DATABASE_UNAVAILABLE',
          headline: 'Verification Service Temporarily Unavailable',
          detail: formatSafeError('DATABASE_UNAVAILABLE'),
          checkedAt: new Date().toISOString(),
        },
      };
    }
  }
}

/**
 * Class: AdminService (Chapter 8, Table 8.2 & Modules 6.4, 6.5)
 * Handles authentication, session lifecycle, RBAC authorisation, and student record mutations.
 */
export class AdminService {
  private readonly database: CampusDatabase;
  private readonly studentRepo: StudentRepository;
  private readonly auditLogger: AuditLogger;
  private readonly validator: IDValidator;

  constructor(
    database: CampusDatabase,
    studentRepo: StudentRepository,
    auditLogger: AuditLogger,
    validator: IDValidator
  ) {
    this.database = database;
    this.studentRepo = studentRepo;
    this.auditLogger = auditLogger;
    this.validator = validator;
  }

  public authenticate(usernameRaw: string, passwordRaw: string): {
    ok: boolean;
    session?: AuthSession;
    message?: string;
  } {
    const username = typeof usernameRaw === 'string' ? usernameRaw.trim().toLowerCase() : '';
    const password = typeof passwordRaw === 'string' ? passwordRaw : '';

    if (!username || !password) {
      return { ok: false, message: 'Username and password are required.' };
    }

    const row = this.database.db
      .prepare('SELECT id, username, display_name, role, password_hash, created_at FROM admins WHERE username = ?')
      .get(username) as
      | {
          id: number;
          username: string;
          display_name: string;
          role: UserRole;
          password_hash: string;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      this.auditLogger.recordEvent({
        actionType: 'ADMIN_LOGIN',
        outcome: 'DENIED',
        operatorRef: username || 'unknown',
        details: `Failed sign-in attempt for username "${username || 'blank'}".`,
      });
      return { ok: false, message: 'Invalid username or password.' };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    // Clean expired sessions opportunistically
    this.database.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);

    this.database.db
      .prepare(`
        INSERT INTO sessions (token_hash, admin_id, username, display_name, role, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(tokenHash, row.id, row.username, row.display_name, row.role, expiresAt, now);

    this.auditLogger.recordEvent({
      actionType: 'ADMIN_LOGIN',
      outcome: 'SUCCESS',
      operatorRef: row.username,
      details: `${row.role.toUpperCase()} session started for ${row.display_name}.`,
    });

    return {
      ok: true,
      session: {
        token: rawToken,
        user: {
          username: row.username,
          displayName: row.display_name,
          role: row.role,
        },
        expiresAt,
      },
    };
  }

  public authorise(rawToken: string | undefined): SessionRow | null {
    if (!rawToken) return null;
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();

    const row = this.database.db
      .prepare(`
        SELECT token_hash, admin_id, username, display_name, role, expires_at, created_at
        FROM sessions
        WHERE token_hash = ?
      `)
      .get(tokenHash) as
      | {
          token_hash: string;
          admin_id: number;
          username: string;
          display_name: string;
          role: UserRole;
          expires_at: number;
          created_at: number;
        }
      | undefined;

    if (!row) return null;

    if (row.expires_at <= now) {
      this.database.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    return {
      tokenHash: row.token_hash,
      adminId: row.admin_id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    };
  }

  public refreshSession(rawToken: string): number | null {
    const session = this.authorise(rawToken);
    if (!session) return null;
    const nextExpiry = Date.now() + SESSION_TTL_MS;
    this.database.db
      .prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .run(nextExpiry, session.tokenHash);
    return nextExpiry;
  }

  public logout(rawToken: string | undefined): boolean {
    if (!rawToken) return false;
    const session = this.authorise(rawToken);
    const tokenHash = hashSessionToken(rawToken);
    this.database.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    if (session) {
      this.auditLogger.recordEvent({
        actionType: 'ADMIN_LOGOUT',
        outcome: 'SUCCESS',
        operatorRef: session.username,
        details: `Operator ${session.username} signed out.`,
      });
    }
    return true;
  }

  public changePassword(
    session: SessionRow,
    currentPassword: string,
    newPassword: string
  ): { ok: boolean; statusCode: number; message: string } {
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      return {
        ok: false,
        statusCode: 400,
        message: 'New password must be at least 8 characters long.',
      };
    }

    const row = this.database.db
      .prepare('SELECT id, username, display_name, role, password_hash, created_at FROM admins WHERE id = ?')
      .get(session.adminId) as AdminAccountRow | undefined;

    const dbRow = row as unknown as { password_hash: string } | undefined;
    if (!dbRow || !verifyPassword(currentPassword, dbRow.password_hash)) {
      return {
        ok: false,
        statusCode: 400,
        message: 'Current password is incorrect.',
      };
    }

    this.database.db
      .prepare('UPDATE admins SET password_hash = ? WHERE id = ?')
      .run(hashPassword(newPassword), session.adminId);

    this.auditLogger.recordEvent({
      actionType: 'CHANGE_PASSWORD',
      outcome: 'SUCCESS',
      operatorRef: session.username,
      details: `Password updated for account "${session.username}".`,
    });

    return {
      ok: true,
      statusCode: 200,
      message: 'Password updated successfully.',
    };
  }

  public createStudent(
    session: SessionRow,
    payload: {
      studentId: string;
      displayName: string;
      department: string;
      program?: string;
      academicYear?: string;
      status?: StudentRecordStatus;
    }
  ): { ok: boolean; statusCode: number; record?: StudentRecord; message?: string } {
    if (session.role !== 'admin') {
      this.auditLogger.recordEvent({
        actionType: 'CREATE_STUDENT',
        outcome: 'DENIED',
        targetStudentId: payload.studentId ?? null,
        operatorRef: session.username,
        details: 'Forbidden: non-admin operator attempted to create a student record.',
      });
      return { ok: false, statusCode: 403, message: formatSafeError('FORBIDDEN') };
    }

    const validation = this.validator.validate(payload.studentId);
    if (!validation.valid) {
      return {
        ok: false,
        statusCode: 400,
        message: validation.message ?? formatSafeError('VALIDATION'),
      };
    }

    const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim() : '';
    const department = typeof payload.department === 'string' ? payload.department.trim().toUpperCase() : '';
    const program = typeof payload.program === 'string' && payload.program.trim() ? payload.program.trim() : 'B.Tech';
    const academicYear =
      typeof payload.academicYear === 'string' && payload.academicYear.trim()
        ? payload.academicYear.trim()
        : '2026-2027';
    const status: StudentRecordStatus = payload.status === 'Inactive' ? 'Inactive' : 'Active';

    if (!displayName || displayName.length < 2) {
      return { ok: false, statusCode: 400, message: 'Student full name must be at least 2 characters.' };
    }
    if (!department || department.length < 2) {
      return { ok: false, statusCode: 400, message: 'Department is required.' };
    }

    const existing = this.studentRepo.findById(validation.cleanId);
    if (existing) {
      this.auditLogger.recordEvent({
        actionType: 'CREATE_STUDENT',
        outcome: 'DUPLICATE_REJECTED',
        targetStudentId: validation.cleanId,
        operatorRef: session.username,
        details: `Rejected duplicate student ID ${validation.cleanId}.`,
      });
      return { ok: false, statusCode: 409, message: formatSafeError('DUPLICATE') };
    }

    const created = this.studentRepo.save({
      studentId: validation.cleanId,
      displayName,
      department,
      program,
      academicYear,
      status,
    });

    this.auditLogger.recordEvent({
      actionType: 'CREATE_STUDENT',
      outcome: 'SUCCESS',
      targetStudentId: created.studentId,
      operatorRef: session.username,
      details: `Added record ${created.studentId} (${created.department}, ${created.status}).`,
    });

    return { ok: true, statusCode: 201, record: created };
  }

  public updateStudent(
    session: SessionRow,
    studentIdRaw: string,
    payload: {
      displayName: string;
      department: string;
      program?: string;
      academicYear?: string;
      status?: StudentRecordStatus;
    }
  ): { ok: boolean; statusCode: number; record?: StudentRecord; message?: string } {
    if (session.role !== 'admin') {
      this.auditLogger.recordEvent({
        actionType: 'UPDATE_STUDENT',
        outcome: 'DENIED',
        targetStudentId: studentIdRaw,
        operatorRef: session.username,
        details: 'Forbidden: non-admin operator attempted to update a student record.',
      });
      return { ok: false, statusCode: 403, message: formatSafeError('FORBIDDEN') };
    }

    const validation = this.validator.validate(studentIdRaw);
    if (!validation.valid) {
      return { ok: false, statusCode: 400, message: validation.message ?? formatSafeError('VALIDATION') };
    }

    const existing = this.studentRepo.findById(validation.cleanId);
    if (!existing) {
      return { ok: false, statusCode: 404, message: formatSafeError('NOT_FOUND') };
    }

    const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim() : '';
    const department = typeof payload.department === 'string' ? payload.department.trim().toUpperCase() : '';
    const program = typeof payload.program === 'string' && payload.program.trim() ? payload.program.trim() : existing.program;
    const academicYear =
      typeof payload.academicYear === 'string' && payload.academicYear.trim()
        ? payload.academicYear.trim()
        : existing.academicYear;
    const status: StudentRecordStatus =
      payload.status === 'Inactive' || payload.status === 'Active' ? payload.status : existing.status;

    if (!displayName || displayName.length < 2) {
      return { ok: false, statusCode: 400, message: 'Student full name must be at least 2 characters.' };
    }
    if (!department || department.length < 2) {
      return { ok: false, statusCode: 400, message: 'Department is required.' };
    }

    const updated = this.studentRepo.update(validation.cleanId, {
      displayName,
      department,
      program,
      academicYear,
      status,
    });

    if (!updated) {
      return { ok: false, statusCode: 404, message: formatSafeError('NOT_FOUND') };
    }

    this.auditLogger.recordEvent({
      actionType: 'UPDATE_STUDENT',
      outcome: 'SUCCESS',
      targetStudentId: updated.studentId,
      operatorRef: session.username,
      details: `Updated record ${updated.studentId} (${updated.department}, ${updated.status}).`,
    });

    return { ok: true, statusCode: 200, record: updated };
  }

  public toggleStatus(
    session: SessionRow,
    studentIdRaw: string,
    targetStatus: StudentRecordStatus
  ): { ok: boolean; statusCode: number; record?: StudentRecord; message?: string } {
    if (session.role !== 'admin') {
      this.auditLogger.recordEvent({
        actionType: targetStatus === 'Inactive' ? 'DEACTIVATE_STUDENT' : 'REACTIVATE_STUDENT',
        outcome: 'DENIED',
        targetStudentId: studentIdRaw,
        operatorRef: session.username,
        details: 'Forbidden: non-admin operator attempted status transition.',
      });
      return { ok: false, statusCode: 403, message: formatSafeError('FORBIDDEN') };
    }

    const validation = this.validator.validate(studentIdRaw);
    if (!validation.valid) {
      return { ok: false, statusCode: 400, message: validation.message ?? formatSafeError('VALIDATION') };
    }

    const updated = this.studentRepo.setStatus(validation.cleanId, targetStatus);
    if (!updated) {
      return { ok: false, statusCode: 404, message: formatSafeError('NOT_FOUND') };
    }

    this.auditLogger.recordEvent({
      actionType: targetStatus === 'Inactive' ? 'DEACTIVATE_STUDENT' : 'REACTIVATE_STUDENT',
      outcome: 'SUCCESS',
      targetStudentId: updated.studentId,
      operatorRef: session.username,
      details: `Changed status of ${updated.studentId} to ${updated.status}.`,
    });

    return { ok: true, statusCode: 200, record: updated };
  }

  public getStats(): AdminStats {
    const studentCounts = this.studentRepo.countSummary();
    const auditCounts = this.auditLogger.countSummary();
    return {
      totalStudents: studentCounts.total,
      activeStudents: studentCounts.active,
      inactiveStudents: studentCounts.inactive,
      totalVerifications: auditCounts.totalVerifications,
      totalAuditEvents: auditCounts.totalEvents,
    };
  }
}

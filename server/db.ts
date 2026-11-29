import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_ID_FORMAT, type StudentRecordStatus } from '../src/shared/verificationLogic.ts';
import type { AuditActionType, AuditLogEntry, StudentRecord, UserRole } from '../src/types/system.ts';

export interface AdminAccountRow {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

export interface SessionRow {
  tokenHash: string;
  adminId: number;
  username: string;
  displayName: string;
  role: UserRole;
  expiresAt: number;
  createdAt: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expectedBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (expectedBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, derivedBuffer);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export class CampusDatabase {
  public readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath ?? path.resolve(process.cwd(), 'data', 'campus_verify.db');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initializeSchema();
    this.seedDefaults();
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS students (
        student_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        department TEXT NOT NULL,
        program TEXT NOT NULL DEFAULT 'B.Tech',
        academic_year TEXT NOT NULL DEFAULT '2026-2027',
        status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        admin_id INTEGER NOT NULL,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        event_id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        action_type TEXT NOT NULL,
        outcome TEXT NOT NULL,
        target_student_id TEXT,
        operator_ref TEXT NOT NULL,
        details TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_students_status ON students(status);
      CREATE INDEX IF NOT EXISTS idx_students_dept ON students(department);
    `);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();

    const studentCountRow = this.db.prepare('SELECT COUNT(*) AS count FROM students').get() as { count: number };
    if (studentCountRow.count === 0) {
      const insertStudent = this.db.prepare(`
        INSERT INTO students (student_id, display_name, department, program, academic_year, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const initialStudents: Array<[string, string, string, string, string, StudentRecordStatus]> = [
        ['STU2026001', 'Demo Student A', 'CSE', 'B.Tech', '2026-2027', 'Active'],
        ['STU2026002', 'Demo Student B', 'ECE', 'B.Tech', '2026-2027', 'Active'],
        ['STU2026003', 'Demo Student C', 'MECH', 'B.Tech', '2026-2027', 'Inactive'],
        ['STU2026004', 'Aarav Kulkarni', 'CSE', 'B.Tech', '2026-2027', 'Active'],
        ['STU2026005', 'Meera Krishnan', 'IT', 'B.Tech', '2026-2027', 'Active'],
        ['STU2026006', 'Rohan Deshmukh', 'ECE', 'M.Tech', '2026-2027', 'Active'],
        ['STU2026007', 'Neha Verma', 'CIVIL', 'B.Tech', '2025-2026', 'Inactive'],
        ['STU2026008', 'Siddharth Rao', 'CSE', 'M.Tech', '2026-2027', 'Active'],
      ];

      for (const [id, name, dept, program, year, status] of initialStudents) {
        insertStudent.run(id, name, dept, program, year, status, now, now);
      }
    }

    const adminPassword = process.env.ADMIN_DEFAULT_PASSWORD?.trim() || 'Admin@2026';
    const staffPassword = process.env.STAFF_DEFAULT_PASSWORD?.trim() || 'Staff@2026';

    const existingAdmin = this.db.prepare('SELECT id FROM admins WHERE username = ?').get('admin') as
      | { id: number }
      | undefined;

    if (!existingAdmin) {
      this.db
        .prepare(
          'INSERT INTO admins (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run('admin', 'Chief Registrar', 'admin', hashPassword(adminPassword), now);
    } else if (process.env.ADMIN_DEFAULT_PASSWORD?.trim()) {
      this.db
        .prepare('UPDATE admins SET password_hash = ? WHERE username = ?')
        .run(hashPassword(adminPassword), 'admin');
    }

    const existingStaff = this.db.prepare('SELECT id FROM admins WHERE username = ?').get('staff') as
      | { id: number }
      | undefined;

    if (!existingStaff) {
      this.db
        .prepare(
          'INSERT INTO admins (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run('staff', 'Help-Desk Officer', 'staff', hashPassword(staffPassword), now);
    } else if (process.env.STAFF_DEFAULT_PASSWORD?.trim()) {
      this.db
        .prepare('UPDATE admins SET password_hash = ? WHERE username = ?')
        .run(hashPassword(staffPassword), 'staff');
    }

    const existingConfig = this.db
      .prepare('SELECT value FROM system_config WHERE key = ?')
      .get('id_format') as { value: string } | undefined;

    if (!existingConfig) {
      this.db
        .prepare('INSERT INTO system_config (key, value) VALUES (?, ?)')
        .run('id_format', JSON.stringify(DEFAULT_ID_FORMAT));
    }

    const auditCountRow = this.db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get() as { count: number };
    if (auditCountRow.count === 0) {
      this.db
        .prepare(`
          INSERT INTO audit_logs (event_id, timestamp, action_type, outcome, target_student_id, operator_ref, details)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          `EVT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          now,
          'ADMIN_LOGIN',
          'SYSTEM_SEED',
          null,
          'system',
          'Initial demonstration dataset and role accounts initialised.'
        );
    }
  }
}

/**
 * Class: StudentRepository (Chapter 8, Table 8.2)
 * Performs parameterised database operations on student records.
 */
export class StudentRepository {
  private readonly db: DatabaseSync;

  constructor(database: CampusDatabase) {
    this.db = database.db;
  }

  public findById(studentId: string): StudentRecord | null {
    const row = this.db
      .prepare(`
        SELECT student_id, display_name, department, program, academic_year, status, created_at, updated_at
        FROM students
        WHERE student_id = ?
      `)
      .get(studentId) as
      | {
          student_id: string;
          display_name: string;
          department: string;
          program: string;
          academic_year: string;
          status: StudentRecordStatus;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;

    return {
      studentId: row.student_id,
      displayName: row.display_name,
      department: row.department,
      program: row.program,
      academicYear: row.academic_year,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public list(filters?: { search?: string; status?: string; department?: string }): StudentRecord[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters?.status && filters.status !== 'ALL') {
      conditions.push('status = ?');
      params.push(filters.status);
    }

    if (filters?.department && filters.department !== 'ALL') {
      conditions.push('department = ?');
      params.push(filters.department);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const term = `%${filters.search.trim()}%`;
      conditions.push('(student_id LIKE ? OR display_name LIKE ? OR department LIKE ? OR program LIKE ?)');
      params.push(term, term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`
        SELECT student_id, display_name, department, program, academic_year, status, created_at, updated_at
        FROM students
        ${whereClause}
        ORDER BY student_id ASC
      `)
      .all(...params) as Array<{
      student_id: string;
      display_name: string;
      department: string;
      program: string;
      academic_year: string;
      status: StudentRecordStatus;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map((row) => ({
      studentId: row.student_id,
      displayName: row.display_name,
      department: row.department,
      program: row.program,
      academicYear: row.academic_year,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  public save(record: {
    studentId: string;
    displayName: string;
    department: string;
    program: string;
    academicYear: string;
    status: StudentRecordStatus;
  }): StudentRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO students (student_id, display_name, department, program, academic_year, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.studentId,
        record.displayName,
        record.department,
        record.program,
        record.academicYear,
        record.status,
        now,
        now
      );

    return this.findById(record.studentId)!;
  }

  public update(
    studentId: string,
    updates: {
      displayName: string;
      department: string;
      program: string;
      academicYear: string;
      status: StudentRecordStatus;
    }
  ): StudentRecord | null {
    const now = new Date().toISOString();
    const info = this.db
      .prepare(`
        UPDATE students
        SET display_name = ?, department = ?, program = ?, academic_year = ?, status = ?, updated_at = ?
        WHERE student_id = ?
      `)
      .run(
        updates.displayName,
        updates.department,
        updates.program,
        updates.academicYear,
        updates.status,
        now,
        studentId
      );

    if (info.changes === 0) return null;
    return this.findById(studentId);
  }

  public setStatus(studentId: string, status: StudentRecordStatus): StudentRecord | null {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE students SET status = ?, updated_at = ? WHERE student_id = ?')
      .run(status, now, studentId);

    if (info.changes === 0) return null;
    return this.findById(studentId);
  }

  public countSummary(): { total: number; active: number; inactive: number } {
    const row = this.db
      .prepare(`
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END), 0) AS active,
          COALESCE(SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END), 0) AS inactive
        FROM students
      `)
      .get() as { total: number; active: number; inactive: number };
    return row;
  }
}

/**
 * Class: AuditLogger (Chapter 8, Table 8.2 & Module 6.7)
 * Stores verification attempts and administrative events for traceability.
 */
export class AuditLogger {
  private readonly db: DatabaseSync;

  constructor(database: CampusDatabase) {
    this.db = database.db;
  }

  public recordEvent(input: {
    actionType: AuditActionType;
    outcome: string;
    targetStudentId?: string | null;
    operatorRef: string;
    details: string;
  }): AuditLogEntry {
    const eventId = `EVT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const timestamp = new Date().toISOString();
    const target = input.targetStudentId ?? null;

    this.db
      .prepare(`
        INSERT INTO audit_logs (event_id, timestamp, action_type, outcome, target_student_id, operator_ref, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(eventId, timestamp, input.actionType, input.outcome, target, input.operatorRef, input.details);

    return {
      eventId,
      timestamp,
      actionType: input.actionType,
      outcome: input.outcome,
      targetStudentId: target,
      operatorRef: input.operatorRef,
      details: input.details,
    };
  }

  public listEvents(filters?: {
    actionType?: string;
    outcome?: string;
    search?: string;
    limit?: number;
  }): AuditLogEntry[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filters?.actionType && filters.actionType !== 'ALL') {
      conditions.push('action_type = ?');
      params.push(filters.actionType);
    }

    if (filters?.outcome && filters.outcome !== 'ALL') {
      conditions.push('outcome = ?');
      params.push(filters.outcome);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const term = `%${filters.search.trim()}%`;
      conditions.push('(event_id LIKE ? OR target_student_id LIKE ? OR operator_ref LIKE ? OR details LIKE ?)');
      params.push(term, term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 500);
    params.push(limit);

    const rows = this.db
      .prepare(`
        SELECT event_id, timestamp, action_type, outcome, target_student_id, operator_ref, details
        FROM audit_logs
        ${whereClause}
        ORDER BY timestamp DESC
        LIMIT ?
      `)
      .all(...params) as Array<{
      event_id: string;
      timestamp: string;
      action_type: AuditActionType;
      outcome: string;
      target_student_id: string | null;
      operator_ref: string;
      details: string;
    }>;

    return rows.map((row) => ({
      eventId: row.event_id,
      timestamp: row.timestamp,
      actionType: row.action_type,
      outcome: row.outcome,
      targetStudentId: row.target_student_id,
      operatorRef: row.operator_ref,
      details: row.details,
    }));
  }

  public countSummary(): { totalEvents: number; totalVerifications: number } {
    const row = this.db
      .prepare(`
        SELECT
          COUNT(*) AS totalEvents,
          COALESCE(SUM(CASE WHEN action_type = 'VERIFY_ID' THEN 1 ELSE 0 END), 0) AS totalVerifications
        FROM audit_logs
      `)
      .get() as { totalEvents: number; totalVerifications: number };
    return row;
  }
}

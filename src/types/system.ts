import type {
  IdFormatConfig,
  StudentRecordStatus,
  VerificationOutcome,
} from '../shared/verificationLogic.ts';

export type UserRole = 'admin' | 'staff';

export interface AuthUser {
  username: string;
  displayName: string;
  role: UserRole;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  expiresAt: number;
}

export interface VerifyResponse {
  ok: boolean;
  outcome?: VerificationOutcome;
  studentId?: string;
  headline: string;
  detail: string;
  maskedName?: string | null;
  department?: string | null;
  program?: string | null;
  academicYear?: string | null;
  disclaimer?: string;
  checkedAt?: string;
  errorCode?: string;
}

export interface StudentRecord {
  studentId: string;
  displayName: string;
  department: string;
  program: string;
  academicYear: string;
  status: StudentRecordStatus;
  createdAt: string;
  updatedAt: string;
}

export type AuditActionType =
  | 'VERIFY_ID'
  | 'ADMIN_LOGIN'
  | 'ADMIN_LOGOUT'
  | 'CREATE_STUDENT'
  | 'UPDATE_STUDENT'
  | 'DEACTIVATE_STUDENT'
  | 'REACTIVATE_STUDENT'
  | 'CHANGE_PASSWORD'
  | 'UNAUTHORIZED_ACCESS';

export interface AuditLogEntry {
  eventId: string;
  timestamp: string;
  actionType: AuditActionType;
  outcome: string;
  targetStudentId: string | null;
  operatorRef: string;
  details: string;
}

export interface AdminStats {
  totalStudents: number;
  activeStudents: number;
  inactiveStudents: number;
  totalVerifications: number;
  totalAuditEvents: number;
}

export interface HealthResponse {
  status: 'ok';
  database: 'connected';
  idFormat: IdFormatConfig;
}

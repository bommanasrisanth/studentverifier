import type {
  AdminStats,
  AuditLogEntry,
  AuthSession,
  HealthResponse,
  StudentRecord,
  VerifyResponse,
} from '../types/system.ts';
import type { StudentRecordStatus } from '../shared/verificationLogic.ts';

async function parseJsonSafe<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    throw new Error('Empty response received from server.');
  }
  return JSON.parse(text) as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Unable to reach verification service.');
  }
  return parseJsonSafe<HealthResponse>(res);
}

export async function verifyStudentIdApi(
  studentId: string,
  options?: { simulateDbFailure?: boolean; source?: 'portal' | 'test-suite' }
): Promise<{ status: number; data: VerifyResponse }> {
  const res = await fetch('/api/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studentId,
      simulateDbFailure: options?.simulateDbFailure === true,
      source: options?.source ?? 'portal',
    }),
  });
  const data = await parseJsonSafe<VerifyResponse>(res);
  return { status: res.status, data };
}

export async function loginAdminApi(
  username: string,
  password: string
): Promise<{ ok: boolean; session?: AuthSession; message?: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return parseJsonSafe<{ ok: boolean; session?: AuthSession; message?: string }>(res);
}

export async function logoutAdminApi(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function refreshSessionApi(token: string): Promise<{ ok: boolean; expiresAt?: number }> {
  const res = await fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonSafe<{ ok: boolean; expiresAt?: number }>(res);
}

export async function changePasswordApi(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return parseJsonSafe<{ ok: boolean; message: string }>(res);
}

export async function fetchAdminStatsApi(token: string): Promise<{ ok: boolean; stats?: AdminStats; message?: string }> {
  const res = await fetch('/api/admin/stats', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonSafe<{ ok: boolean; stats?: AdminStats; message?: string }>(res);
}

export async function fetchStudentsApi(
  token: string,
  filters?: { search?: string; status?: string; department?: string }
): Promise<{ ok: boolean; records?: StudentRecord[]; message?: string }> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters?.department && filters.department !== 'ALL') params.set('department', filters.department);

  const query = params.toString();
  const res = await fetch(`/api/admin/students${query ? `?${query}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonSafe<{ ok: boolean; records?: StudentRecord[]; message?: string }>(res);
}

export async function createStudentApi(
  token: string,
  payload: {
    studentId: string;
    displayName: string;
    department: string;
    program: string;
    academicYear: string;
    status: StudentRecordStatus;
  }
): Promise<{ status: number; ok: boolean; record?: StudentRecord; message?: string }> {
  const res = await fetch('/api/admin/students', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<{ ok: boolean; record?: StudentRecord; message?: string }>(res);
  return { status: res.status, ...data };
}

export async function updateStudentApi(
  token: string,
  studentId: string,
  payload: {
    displayName: string;
    department: string;
    program: string;
    academicYear: string;
    status: StudentRecordStatus;
  }
): Promise<{ ok: boolean; record?: StudentRecord; message?: string }> {
  const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<{ ok: boolean; record?: StudentRecord; message?: string }>(res);
}

export async function toggleStudentStatusApi(
  token: string,
  studentId: string,
  status: StudentRecordStatus
): Promise<{ ok: boolean; record?: StudentRecord; message?: string }> {
  const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  return parseJsonSafe<{ ok: boolean; record?: StudentRecord; message?: string }>(res);
}

export async function fetchAuditLogsApi(
  token: string,
  filters?: { actionType?: string; outcome?: string; search?: string }
): Promise<{ ok: boolean; events?: AuditLogEntry[]; message?: string }> {
  const params = new URLSearchParams();
  if (filters?.actionType && filters.actionType !== 'ALL') params.set('actionType', filters.actionType);
  if (filters?.outcome && filters.outcome !== 'ALL') params.set('outcome', filters.outcome);
  if (filters?.search) params.set('search', filters.search);

  const query = params.toString();
  const res = await fetch(`/api/admin/audit-logs${query ? `?${query}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonSafe<{ ok: boolean; events?: AuditLogEntry[]; message?: string }>(res);
}

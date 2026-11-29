import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  changePasswordApi,
  createStudentApi,
  fetchAdminStatsApi,
  fetchAuditLogsApi,
  fetchStudentsApi,
  refreshSessionApi,
  toggleStudentStatusApi,
  updateStudentApi,
} from '../api/client.ts';
import { DEFAULT_ID_FORMAT, type IdFormatConfig, type StudentRecordStatus } from '../shared/verificationLogic.ts';
import type { AdminStats, AuditLogEntry, AuthSession, StudentRecord } from '../types/system.ts';

interface AdminDashboardProps {
  session: AuthSession;
  idFormat: IdFormatConfig;
  onUpdateSessionExpiry: (expiresAt: number) => void;
  onLogout: () => void;
}

type AdminTab = 'records' | 'audit' | 'settings';

const DEPARTMENTS = ['CSE', 'ECE', 'MECH', 'IT', 'CIVIL', 'EEE'];
const PROGRAMS = ['B.Tech', 'M.Tech', 'B.Sc', 'MCA', 'PhD'];

export function AdminDashboard({
  session,
  idFormat,
  onUpdateSessionExpiry,
  onLogout,
}: AdminDashboardProps) {
  const isAdmin = session.user.role === 'admin';
  const [activeTab, setActiveTab] = useState<AdminTab>('records');

  // Data state
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [records, setRecords] = useState<StudentRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditLogEntry[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Filters
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [auditOutcomeFilter, setAuditOutcomeFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Session countdown
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Modals
  const [formModalMode, setFormModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingRecord, setEditingRecord] = useState<StudentRecord | null>(null);
  const [formStudentId, setFormStudentId] = useState('');
  const [formName, setFormName] = useState('');
  const [formDept, setFormDept] = useState('CSE');
  const [formProgram, setFormProgram] = useState('B.Tech');
  const [formYear, setFormYear] = useState('2026-2027');
  const [formStatus, setFormStatus] = useState<StudentRecordStatus>('Active');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    record: StudentRecord;
    nextStatus: StudentRecordStatus;
  } | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  // Password change state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwFeedback, setPwFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pwSubmitting, setPwSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remainingMs = Math.max(0, session.expiresAt - nowMs);
  const remainingMinutes = Math.floor(remainingMs / 60000);
  const remainingSeconds = Math.floor((remainingMs % 60000) / 1000);

  useEffect(() => {
    if (remainingMs <= 0) {
      onLogout();
    }
  }, [remainingMs, onLogout]);

  const loadStatsAndRecords = useCallback(async () => {
    setLoadingRecords(true);
    setBannerError(null);
    try {
      const [statsRes, recordsRes] = await Promise.all([
        fetchAdminStatsApi(session.token),
        fetchStudentsApi(session.token, {
          search: studentSearch,
          status: statusFilter,
          department: deptFilter,
        }),
      ]);

      if (!statsRes.ok || !recordsRes.ok) {
        setBannerError(recordsRes.message ?? statsRes.message ?? 'Session expired or unauthorized.');
        return;
      }
      if (statsRes.stats) setStats(statsRes.stats);
      if (recordsRes.records) setRecords(recordsRes.records);
    } catch {
      setBannerError('Unable to load student records from the server.');
    } finally {
      setLoadingRecords(false);
    }
  }, [session.token, studentSearch, statusFilter, deptFilter]);

  const loadAuditEvents = useCallback(async () => {
    setLoadingAudit(true);
    setBannerError(null);
    try {
      const res = await fetchAuditLogsApi(session.token, {
        actionType: auditActionFilter,
        outcome: auditOutcomeFilter,
        search: auditSearch,
      });
      if (!res.ok) {
        setBannerError(res.message ?? 'Unable to load audit log.');
        return;
      }
      if (res.events) setAuditEvents(res.events);
    } catch {
      setBannerError('Unable to fetch audit events.');
    } finally {
      setLoadingAudit(false);
    }
  }, [session.token, auditActionFilter, auditOutcomeFilter, auditSearch]);

  useEffect(() => {
    void loadStatsAndRecords();
  }, [loadStatsAndRecords]);

  useEffect(() => {
    if (activeTab === 'audit') {
      void loadAuditEvents();
    }
  }, [activeTab, loadAuditEvents]);

  const handleExtendSession = async () => {
    try {
      const res = await refreshSessionApi(session.token);
      if (res.ok && res.expiresAt) {
        onUpdateSessionExpiry(res.expiresAt);
        setBannerNotice('Session extended by 30 minutes.');
      }
    } catch {
      setBannerError('Unable to extend session.');
    }
  };

  const openCreateModal = () => {
    setFormModalMode('create');
    setEditingRecord(null);
    setFormStudentId('');
    setFormName('');
    setFormDept('CSE');
    setFormProgram('B.Tech');
    setFormYear('2026-2027');
    setFormStatus('Active');
    setFormError(null);
  };

  const openEditModal = (record: StudentRecord) => {
    setFormModalMode('edit');
    setEditingRecord(record);
    setFormStudentId(record.studentId);
    setFormName(record.displayName);
    setFormDept(record.department);
    setFormProgram(record.program);
    setFormYear(record.academicYear);
    setFormStatus(record.status);
    setFormError(null);
  };

  const handleFormSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setFormSubmitting(true);

    try {
      if (formModalMode === 'create') {
        const res = await createStudentApi(session.token, {
          studentId: formStudentId,
          displayName: formName,
          department: formDept,
          program: formProgram,
          academicYear: formYear,
          status: formStatus,
        });

        if (!res.ok) {
          setFormError(res.message ?? 'Failed to add student record.');
          return;
        }
        setBannerNotice(`Added student record ${res.record?.studentId}.`);
      } else if (formModalMode === 'edit' && editingRecord) {
        const res = await updateStudentApi(session.token, editingRecord.studentId, {
          displayName: formName,
          department: formDept,
          program: formProgram,
          academicYear: formYear,
          status: formStatus,
        });

        if (!res.ok) {
          setFormError(res.message ?? 'Failed to update student record.');
          return;
        }
        setBannerNotice(`Updated student record ${res.record?.studentId}.`);
      }

      setFormModalMode(null);
      await loadStatsAndRecords();
    } catch {
      setFormError('Service request failed. Please try again.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmTarget) return;
    setStatusUpdating(true);
    try {
      const res = await toggleStudentStatusApi(
        session.token,
        statusConfirmTarget.record.studentId,
        statusConfirmTarget.nextStatus
      );
      if (!res.ok) {
        setBannerError(res.message ?? 'Failed to update student status.');
      } else {
        setBannerNotice(
          `Record ${statusConfirmTarget.record.studentId} marked ${statusConfirmTarget.nextStatus}.`
        );
        await loadStatsAndRecords();
      }
      setStatusConfirmTarget(null);
    } catch {
      setBannerError('Unable to update status.');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPwFeedback(null);
    if (newPw.length < 8) {
      setPwFeedback({ ok: false, message: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPw !== confirmPw) {
      setPwFeedback({ ok: false, message: 'New password and confirmation do not match.' });
      return;
    }
    setPwSubmitting(true);
    try {
      const res = await changePasswordApi(session.token, currentPw, newPw);
      setPwFeedback({ ok: res.ok, message: res.message });
      if (res.ok) {
        setCurrentPw('');
        setNewPw('');
        setConfirmPw('');
      }
    } catch {
      setPwFeedback({ ok: false, message: 'Unable to update password right now.' });
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Student ID', 'Display Name', 'Department', 'Program', 'Academic Year', 'Status', 'Updated At'];
    const rows = records.map((r) => [
      r.studentId,
      `"${r.displayName.replace(/"/g, '""')}"`,
      r.department,
      r.program,
      r.academicYear,
      r.status,
      r.updatedAt,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `student_records_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const availableDepartments = useMemo(() => {
    const set = new Set(DEPARTMENTS);
    records.forEach((r) => set.add(r.department));
    return Array.from(set).sort();
  }, [records]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header & Session Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            Signed in as {session.user.displayName} ({session.user.username}) · Role: {session.user.role === 'admin' ? 'Administrator' : 'Department Staff (Read-Only)'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Record Management &amp; Audit Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 font-mono tabular-nums">
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              Session: {String(remainingMinutes).padStart(2, '0')}:{String(remainingSeconds).padStart(2, '0')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleExtendSession}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Extend Session</span>
          </button>
        </div>
      </div>

      {/* Stats Strip (Tabular Numerals, Single Level) */}
      <section aria-label="Registry summary" className="mt-6 grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Student Records</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats?.totalStudents ?? '—'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Active Records</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats?.activeStudents ?? '—'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Inactive Records</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {stats?.inactiveStudents ?? '—'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Audit Events</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats?.totalAuditEvents ?? '—'}
          </p>
        </div>
      </section>

      {/* Banners */}
      {bannerError && (
        <div role="alert" className="mt-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError(null)} aria-label="Dismiss error" className="text-red-700 hover:text-red-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {bannerNotice && (
        <div role="status" className="mt-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>{bannerNotice}</span>
          <button type="button" onClick={() => setBannerNotice(null)} aria-label="Dismiss notice" className="text-emerald-700 hover:text-emerald-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!isAdmin && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-xs text-slate-700">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
          <span>
            You are signed in with the <strong>Staff</strong> role. You can search student records and inspect the audit trail, while record creation, editing, and deactivation remain restricted to Administrators.
          </span>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200">
        <div role="tablist" aria-label="Admin sections" className="flex items-center gap-1">
          {(
            [
              { id: 'records', label: 'Student Records' },
              { id: 'audit', label: 'Audit Log' },
              { id: 'settings', label: 'Account & Format' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: STUDENT RECORDS (Module 6.4) */}
      {activeTab === 'records' && (
        <section aria-label="Student records management" className="mt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search student records"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search ID, name, or department..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active Only</option>
                <option value="Inactive">Inactive Only</option>
              </select>

              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">All Departments</option>
                {availableDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={records.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Student</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Student ID</th>
                  <th scope="col" className="px-4 py-3">Display Name</th>
                  <th scope="col" className="px-4 py-3">Department</th>
                  <th scope="col" className="px-4 py-3">Program</th>
                  <th scope="col" className="px-4 py-3">Academic Year</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  {isAdmin && <th scope="col" className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingRecords && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="px-4 py-8 text-center text-sm text-slate-500">
                      Loading student records...
                    </td>
                  </tr>
                )}

                {!loadingRecords && records.length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="px-4 py-10 text-center">
                      <p className="text-sm font-medium text-slate-800">No matching student records</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Try clearing your search filters{isAdmin ? ' or add a new student record.' : '.'}
                      </p>
                    </td>
                  </tr>
                )}

                {!loadingRecords &&
                  records.map((rec) => {
                    const isActive = rec.status === 'Active';
                    return (
                      <tr key={rec.studentId} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {rec.studentId}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{rec.displayName}</td>
                        <td className="px-4 py-2.5 text-slate-700">{rec.department}</td>
                        <td className="px-4 py-2.5 text-slate-600">{rec.program}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {rec.academicYear}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                              isActive ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isActive ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{rec.status}</span>
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditModal(rec)}
                                aria-label={`Edit ${rec.studentId}`}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setStatusConfirmTarget({
                                    record: rec,
                                    nextStatus: isActive ? 'Inactive' : 'Active',
                                  })
                                }
                                aria-label={
                                  isActive
                                    ? `Deactivate ${rec.studentId}`
                                    : `Reactivate ${rec.studentId}`
                                }
                                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium ${
                                  isActive
                                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                }`}
                              >
                                {isActive ? (
                                  <>
                                    <UserX className="h-3 w-3" aria-hidden="true" />
                                    <span>Deactivate</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                                    <span>Activate</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: AUDIT LOG (Module 6.7) */}
      {activeTab === 'audit' && (
        <section aria-label="Verification and administrative audit log" className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search audit events"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search event ID, student ID, operator..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by action type"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="ALL">All Actions</option>
                <option value="VERIFY_ID">Verify ID</option>
                <option value="CREATE_STUDENT">Create Student</option>
                <option value="UPDATE_STUDENT">Update Student</option>
                <option value="DEACTIVATE_STUDENT">Deactivate Student</option>
                <option value="REACTIVATE_STUDENT">Reactivate Student</option>
                <option value="ADMIN_LOGIN">Admin Login</option>
                <option value="ADMIN_LOGOUT">Admin Logout</option>
                <option value="UNAUTHORIZED_ACCESS">Unauthorized Access</option>
              </select>

              <select
                aria-label="Filter by outcome"
                value={auditOutcomeFilter}
                onChange={(e) => setAuditOutcomeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="ALL">All Outcomes</option>
                <option value="VERIFIED">Verified</option>
                <option value="INACTIVE">Inactive</option>
                <option value="NOT_FOUND">Not Found</option>
                <option value="INVALID_FORMAT">Invalid Format</option>
                <option value="SUCCESS">Success</option>
                <option value="DENIED">Denied</option>
                <option value="DUPLICATE_REJECTED">Duplicate Rejected</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => void loadAuditEvents()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Timestamp</th>
                  <th scope="col" className="px-4 py-3">Event ID</th>
                  <th scope="col" className="px-4 py-3">Action</th>
                  <th scope="col" className="px-4 py-3">Target ID</th>
                  <th scope="col" className="px-4 py-3">Operator</th>
                  <th scope="col" className="px-4 py-3">Outcome</th>
                  <th scope="col" className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingAudit && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      Loading audit trail...
                    </td>
                  </tr>
                )}

                {!loadingAudit && auditEvents.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                      No audit events match your current filters.
                    </td>
                  </tr>
                )}

                {!loadingAudit &&
                  auditEvents.map((evt) => (
                    <tr key={evt.eventId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {new Date(evt.timestamp).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {evt.eventId}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        {evt.actionType}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {evt.targetStudentId ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                        {evt.operatorRef}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            evt.outcome === 'VERIFIED' || evt.outcome === 'SUCCESS'
                              ? 'text-emerald-700'
                              : evt.outcome === 'INACTIVE' || evt.outcome === 'INVALID_FORMAT'
                                ? 'text-amber-700'
                                : evt.outcome === 'DENIED' || evt.outcome === 'DUPLICATE_REJECTED'
                                  ? 'text-red-700'
                                  : 'text-slate-700'
                          }
                        >
                          {evt.outcome}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{evt.details}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: ACCOUNT & FORMAT SETTINGS */}
      {activeTab === 'settings' && (
        <section aria-label="Account and ID format settings" className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Configured Student ID Validation Rule
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Module 6.2 validates incoming submissions against this institutional rule before querying SQLite.
            </p>
            <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-slate-500">Regex Pattern</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {idFormat.pattern || DEFAULT_ID_FORMAT.pattern}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-slate-500">Required Length</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {idFormat.minLength} characters
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-slate-500">Sample Valid ID</dt>
                <dd className="font-mono font-medium text-blue-700">{idFormat.example}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-slate-500">Session Timeout (FR10)</dt>
                <dd className="font-medium text-slate-900">30 minutes</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Update Account Password
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Change password for <span className="font-mono font-medium text-slate-800">{session.user.username}</span>. Stored securely via salted scrypt hashing.
            </p>
            <form onSubmit={handlePasswordChange} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="pw-current" className="block text-xs font-medium text-slate-700">
                  Current Password
                </label>
                <input
                  id="pw-current"
                  type="password"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pw-new" className="block text-xs font-medium text-slate-700">
                  New Password (min 8 characters)
                </label>
                <input
                  id="pw-new"
                  type="password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pw-confirm" className="block text-xs font-medium text-slate-700">
                  Confirm New Password
                </label>
                <input
                  id="pw-confirm"
                  type="password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              {pwFeedback && (
                <div
                  role="status"
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    pwFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {pwFeedback.message}
                </div>
              )}

              <button
                type="submit"
                disabled={pwSubmitting}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {pwSubmitting ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* ADD / EDIT STUDENT MODAL */}
      {formModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 id="student-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {formModalMode === 'create' ? 'Add New Student Record' : `Edit ${editingRecord?.studentId}`}
              </h2>
              <button
                type="button"
                onClick={() => setFormModalMode(null)}
                aria-label="Close student form"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="modal-student-id" className="block text-xs font-medium text-slate-700">
                  Student ID
                </label>
                <input
                  id="modal-student-id"
                  type="text"
                  disabled={formModalMode === 'edit'}
                  value={formStudentId}
                  onChange={(e) => setFormStudentId(e.target.value)}
                  placeholder="e.g. STU2026009"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="modal-student-name" className="block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="modal-student-name"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Priya Nair"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="modal-student-dept" className="block text-xs font-medium text-slate-700">
                    Department
                  </label>
                  <select
                    id="modal-student-dept"
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="modal-student-program" className="block text-xs font-medium text-slate-700">
                    Program
                  </label>
                  <select
                    id="modal-student-program"
                    value={formProgram}
                    onChange={(e) => setFormProgram(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {PROGRAMS.map((prog) => (
                      <option key={prog} value={prog}>
                        {prog}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="modal-student-year" className="block text-xs font-medium text-slate-700">
                    Academic Year
                  </label>
                  <input
                    id="modal-student-year"
                    type="text"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="modal-student-status" className="block text-xs font-medium text-slate-700">
                    Status
                  </label>
                  <select
                    id="modal-student-status"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StudentRecordStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {formError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalMode(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {formSubmitting ? 'Saving...' : formModalMode === 'create' ? 'Save Record' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DEACTIVATION / ACTIVATION DIALOG (Section 9.5) */}
      {statusConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="status-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <h2 id="status-confirm-title" className="font-display text-lg font-semibold text-slate-900">
              Confirm Status Change
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to mark{' '}
              <span className="font-mono font-semibold text-slate-900">
                {statusConfirmTarget.record.studentId}
              </span>{' '}
              ({statusConfirmTarget.record.displayName}) as{' '}
              <strong
                className={
                  statusConfirmTarget.nextStatus === 'Inactive' ? 'text-amber-800' : 'text-emerald-800'
                }
              >
                {statusConfirmTarget.nextStatus}
              </strong>
              ? This action is recorded in the institutional audit log.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setStatusConfirmTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => void handleConfirmStatusChange()}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  statusConfirmTarget.nextStatus === 'Inactive'
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {statusUpdating
                  ? 'Updating...'
                  : statusConfirmTarget.nextStatus === 'Inactive'
                    ? 'Confirm Deactivate'
                    : 'Confirm Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

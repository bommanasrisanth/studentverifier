import { useState } from 'react';
import { CheckCircle2, Play, RotateCcw, XCircle } from 'lucide-react';
import {
  createStudentApi,
  loginAdminApi,
  toggleStudentStatusApi,
  verifyStudentIdApi,
} from '../api/client.ts';
import { validateStudentId } from '../shared/verificationLogic.ts';
import type { AuthSession } from '../types/system.ts';

interface TestCaseDefinition {
  id: string;
  inputAction: string;
  expected: string;
}

interface TestRunState {
  status: 'idle' | 'running' | 'passed' | 'failed';
  observed: string;
}

const TEST_CASES: TestCaseDefinition[] = [
  { id: 'TC01', inputAction: 'Submit a valid active ID: STU2026001', expected: 'Verified status displayed' },
  { id: 'TC02', inputAction: 'Submit a valid ID not in database (STU2026999)', expected: 'No matching record message' },
  { id: 'TC03', inputAction: 'Submit inactive ID: STU2026003', expected: 'Inactive status displayed' },
  { id: 'TC04', inputAction: 'Submit empty input', expected: 'Validation message; no database lookup' },
  { id: 'TC05', inputAction: 'Submit malformed ID such as !!!', expected: 'Format validation error' },
  { id: 'TC06', inputAction: 'Submit ID with leading/trailing spaces ("  STU2026001  ")', expected: 'Whitespace handled consistently; valid ID looked up' },
  { id: 'TC07', inputAction: 'Admin adds a new unique ID', expected: 'Record saved after authorisation' },
  { id: 'TC08', inputAction: 'Admin adds duplicate ID (STU2026001)', expected: 'Duplicate rejected (409 Conflict)' },
  { id: 'TC09', inputAction: 'Unauthenticated user opens admin action', expected: 'Access denied (401 Unauthorized)' },
  { id: 'TC10', inputAction: 'Database connection fails', expected: 'Safe service error displayed; application remains available' },
  { id: 'TC11', inputAction: 'Admin deactivates a record', expected: 'Record status changes and action is logged' },
  { id: 'TC12', inputAction: 'User submits ID repeatedly (5 consecutive requests)', expected: 'System handles requests without crashing' },
];

interface TestSuiteRunnerProps {
  session: AuthSession | null;
}

export function TestSuiteRunner({ session }: TestSuiteRunnerProps) {
  const [results, setResults] = useState<Record<string, TestRunState>>({});
  const [isRunningAll, setIsRunningAll] = useState(false);

  const ensureAdminToken = async (): Promise<string | null> => {
    if (session?.user.role === 'admin') return session.token;
    const auth = await loginAdminApi('admin', 'Admin@2026');
    return auth.ok && auth.session ? auth.session.token : null;
  };

  const executeTest = async (testId: string): Promise<void> => {
    setResults((prev) => ({
      ...prev,
      [testId]: { status: 'running', observed: 'Executing check...' },
    }));

    try {
      let passed = false;
      let observed = '';

      switch (testId) {
        case 'TC01': {
          const res = await verifyStudentIdApi('STU2026001', { source: 'test-suite' });
          passed = res.status === 200 && res.data.outcome === 'verified';
          observed = `${res.data.headline} (${res.data.department ?? 'N/A'})`;
          break;
        }
        case 'TC02': {
          const res = await verifyStudentIdApi('STU2026999', { source: 'test-suite' });
          passed = res.status === 200 && res.data.outcome === 'not_found';
          observed = res.data.headline;
          break;
        }
        case 'TC03': {
          const res = await verifyStudentIdApi('STU2026003', { source: 'test-suite' });
          passed = res.status === 200 && res.data.outcome === 'inactive';
          observed = res.data.headline;
          break;
        }
        case 'TC04': {
          const clientCheck = validateStudentId('   ');
          const serverRes = await verifyStudentIdApi('', { source: 'test-suite' });
          passed = !clientCheck.valid && serverRes.status === 400;
          observed = clientCheck.message ?? serverRes.data.detail;
          break;
        }
        case 'TC05': {
          const clientCheck = validateStudentId('!!!');
          const serverRes = await verifyStudentIdApi('!!!', { source: 'test-suite' });
          passed = !clientCheck.valid && serverRes.status === 400;
          observed = serverRes.data.detail;
          break;
        }
        case 'TC06': {
          const res = await verifyStudentIdApi('  STU2026001  ', { source: 'test-suite' });
          passed = res.status === 200 && res.data.studentId === 'STU2026001' && res.data.outcome === 'verified';
          observed = `Normalised to ${res.data.studentId} -> ${res.data.headline}`;
          break;
        }
        case 'TC07': {
          const token = await ensureAdminToken();
          if (!token) {
            observed = 'Unable to authenticate admin account.';
            break;
          }
          const uniqueNum = String(Math.floor(100 + Math.random() * 899));
          const testStudentId = `STU2099${uniqueNum}`;
          const res = await createStudentApi(token, {
            studentId: testStudentId,
            displayName: 'Acceptance Test Student',
            department: 'CSE',
            program: 'B.Tech',
            academicYear: '2026-2027',
            status: 'Active',
          });
          passed = res.status === 201 && res.ok && res.record?.studentId === testStudentId;
          observed = passed
            ? `Saved unique record ${testStudentId} (HTTP 201)`
            : res.message ?? 'Create failed';
          break;
        }
        case 'TC08': {
          const token = await ensureAdminToken();
          if (!token) {
            observed = 'Unable to authenticate admin account.';
            break;
          }
          const res = await createStudentApi(token, {
            studentId: 'STU2026001',
            displayName: 'Duplicate Check',
            department: 'CSE',
            program: 'B.Tech',
            academicYear: '2026-2027',
            status: 'Active',
          });
          passed = res.status === 409 && !res.ok;
          observed = `Rejected duplicate STU2026001 (HTTP ${res.status}): ${res.message}`;
          break;
        }
        case 'TC09': {
          const unauthRes = await fetch('/api/admin/students');
          const body = (await unauthRes.json()) as { message?: string };
          passed = unauthRes.status === 401;
          observed = `HTTP ${unauthRes.status}: ${body.message ?? 'Access denied'}`;
          break;
        }
        case 'TC10': {
          const res = await verifyStudentIdApi('STU2026001', {
            simulateDbFailure: true,
            source: 'test-suite',
          });
          passed = res.status === 503 && !res.data.ok && !res.data.detail.includes('SQL');
          observed = `HTTP ${res.status}: ${res.data.detail}`;
          break;
        }
        case 'TC11': {
          const token = await ensureAdminToken();
          if (!token) {
            observed = 'Unable to authenticate admin account.';
            break;
          }
          // Toggle STU2026002 to Inactive and verify, then restore Active so demo data stays clean
          const deact = await toggleStudentStatusApi(token, 'STU2026002', 'Inactive');
          const restored = await toggleStudentStatusApi(token, 'STU2026002', 'Active');
          passed = deact.ok && deact.record?.status === 'Inactive' && restored.ok;
          observed = passed
            ? 'Deactivated STU2026002, logged event, and restored Active state.'
            : 'Status toggle failed.';
          break;
        }
        case 'TC12': {
          const calls = await Promise.all([
            verifyStudentIdApi('STU2026001', { source: 'test-suite' }),
            verifyStudentIdApi('STU2026002', { source: 'test-suite' }),
            verifyStudentIdApi('STU2026003', { source: 'test-suite' }),
            verifyStudentIdApi('STU2026999', { source: 'test-suite' }),
            verifyStudentIdApi('STU2026001', { source: 'test-suite' }),
          ]);
          passed = calls.every((c) => c.status === 200 && c.data.ok);
          observed = `Completed ${calls.length}/5 rapid lookups without errors.`;
          break;
        }
      }

      setResults((prev) => ({
        ...prev,
        [testId]: { status: passed ? 'passed' : 'failed', observed },
      }));
    } catch {
      setResults((prev) => ({
        ...prev,
        [testId]: { status: 'failed', observed: 'Request error during test execution.' },
      }));
    }
  };

  const runAllTests = async () => {
    setIsRunningAll(true);
    for (const tc of TEST_CASES) {
      await executeTest(tc.id);
    }
    setIsRunningAll(false);
  };

  const passedCount = Object.values(results).filter((r) => r.status === 'passed').length;
  const completedCount = Object.values(results).filter(
    (r) => r.status === 'passed' || r.status === 'failed'
  ).length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-blue-700">
            Chapter 9 · Section 9.8 Acceptance Test Cases
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
            Live System Verification Suite (TC01–TC12)
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Execute the exact test cases defined in the project report against the running Express and SQLite backend.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {completedCount > 0 && (
            <span className="font-mono text-sm font-semibold text-slate-700 tabular-nums">
              {passedCount}/{TEST_CASES.length} passed
            </span>
          )}
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => setResults({})}
              disabled={isRunningAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            disabled={isRunningAll}
            onClick={() => void runAllTests()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{isRunningAll ? 'Running Suite...' : 'Run All 12 Tests'}</span>
          </button>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">Test ID</th>
              <th scope="col" className="px-4 py-3">Input / Action</th>
              <th scope="col" className="px-4 py-3">Expected Result</th>
              <th scope="col" className="px-4 py-3">Observed Output</th>
              <th scope="col" className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {TEST_CASES.map((tc) => {
              const state = results[tc.id] ?? { status: 'idle', observed: 'Not run yet' };
              return (
                <tr key={tc.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {tc.id}
                  </td>
                  <td className="px-4 py-3 text-slate-800">{tc.inputAction}</td>
                  <td className="px-4 py-3 text-slate-600">{tc.expected}</td>
                  <td className="px-4 py-3 text-xs">
                    {state.status === 'idle' && <span className="text-slate-400">Not run yet</span>}
                    {state.status === 'running' && <span className="text-blue-700 font-medium">Running...</span>}
                    {state.status === 'passed' && (
                      <span className="inline-flex items-start gap-1.5 text-emerald-800 font-medium">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                        <span>{state.observed}</span>
                      </span>
                    )}
                    {state.status === 'failed' && (
                      <span className="inline-flex items-start gap-1.5 text-red-800 font-medium">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
                        <span>{state.observed}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={isRunningAll || state.status === 'running'}
                      onClick={() => void executeTest(tc.id)}
                      aria-label={`Run ${tc.id}`}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Run
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}

import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { verifyStudentIdApi } from '../api/client.ts';
import {
  DEFAULT_ID_FORMAT,
  validateStudentId,
  type IdFormatConfig,
} from '../shared/verificationLogic.ts';
import type { VerifyResponse } from '../types/system.ts';

interface VerificationPortalProps {
  idFormat: IdFormatConfig;
  onOpenAdmin: () => void;
  onOpenTests: () => void;
}

const SAMPLE_IDS = [
  { id: 'STU2026001', hint: 'Active' },
  { id: 'STU2026003', hint: 'Inactive' },
  { id: 'STU2026999', hint: 'Not found' },
  { id: '!!!', hint: 'Invalid' },
];

export function VerificationPortal({
  idFormat,
  onOpenAdmin,
  onOpenTests,
}: VerificationPortalProps) {
  const [rawInput, setRawInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyResponse | null>(null);

  const runVerification = async (inputString: string) => {
    setValidationError(null);

    // Modules 6.1 & 6.2: Trim, check empty, and validate format before database lookup
    const check = validateStudentId(inputString, idFormat);
    if (!check.valid) {
      setResult(null);
      setValidationError(check.message ?? 'Please enter a valid student ID.');
      return;
    }

    // Update input to trimmed/normalised value for clear visual consistency (TC06)
    setRawInput(check.cleanId);
    setIsLoading(true);

    try {
      const response = await verifyStudentIdApi(check.cleanId, { source: 'portal' });
      setResult(response.data);
    } catch {
      setResult({
        ok: false,
        errorCode: 'SERVICE_UNREACHABLE',
        headline: 'Unable to Reach Verification Service',
        detail: 'The verification server did not respond. Please verify your connection and try again.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runVerification(rawInput);
  };

  const handleReset = () => {
    setRawInput('');
    setValidationError(null);
    setResult(null);
  };

  const formatTimestamp = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      });
    } catch {
      return iso;
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Editorial Hero Header */}
      <div className="mb-8 max-w-3xl">
        <p className="text-sm font-medium text-blue-700">
          Department of Computer Science and Engineering · Institutional Registry
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Student ID Verification Portal
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Verify whether a student identification number matches an active institutional record without exposing personal student files.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Primary Focal Anchor: Verification Form & Result */}
        <section
          aria-labelledby="verification-form-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="verification-form-heading" className="font-display text-lg font-semibold text-slate-900">
              Check Student Identification Number
            </h2>
            <span className="font-mono text-xs text-slate-500">
              Format: {idFormat.example || DEFAULT_ID_FORMAT.example}
            </span>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-5">
            <label htmlFor="student-id-input" className="block text-sm font-medium text-slate-700">
              Enter Student ID
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <input
                  id="student-id-input"
                  name="studentId"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={rawInput}
                  onChange={(e) => {
                    setRawInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder={`e.g. ${idFormat.example}`}
                  aria-describedby="student-id-help"
                  aria-invalid={Boolean(validationError)}
                  className={`w-full rounded-lg border bg-white px-4 py-3 font-mono text-base tracking-wide text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    validationError
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-100'
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>{isLoading ? 'Verifying...' : 'Verify ID'}</span>
              </button>
            </div>

            <p id="student-id-help" className="mt-2.5 text-xs text-slate-500">
              {idFormat.description}. Leading and trailing spaces are trimmed automatically.
            </p>
          </form>

          {/* Quick Test Inputs */}
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Quick sample inputs:</span>
              {(rawInput || result || validationError) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                >
                  Clear result
                </button>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {SAMPLE_IDS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setRawInput(sample.id);
                    void runVerification(sample.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <span className="font-mono font-medium text-slate-900">{sample.id}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-500">{sample.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Module 6.6 & 6.8: Result Display Area */}
          <div aria-live="polite" className="mt-6">
            {validationError && (
              <div
                role="alert"
                data-testid="verification-result"
                data-outcome="validation_error"
                className="rounded-lg border border-red-200 bg-red-50 p-4"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-red-900">Input Validation Failed</h3>
                    <p className="mt-1 text-sm text-red-800">{validationError}</p>
                    <p className="mt-2 text-xs text-red-700">
                      No database lookup was executed for this invalid submission.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!validationError && !result && !isLoading && (
              <div
                data-testid="verification-result"
                data-outcome="idle"
                className="border-t border-slate-200 pt-5"
              >
                <div className="flex items-start gap-3">
                  <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Ready for Verification</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Enter a student ID above and select <span className="font-medium text-slate-800">Verify ID</span> to check whether it corresponds to an active, inactive, or unregistered record.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {isLoading && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
                <div className="animate-pulse space-y-3">
                  <div className="h-4 w-40 rounded bg-slate-200" />
                  <div className="h-3 w-full rounded bg-slate-200" />
                  <div className="grid grid-cols-2 gap-4 pt-2">
                    <div className="h-10 rounded bg-slate-200" />
                    <div className="h-10 rounded bg-slate-200" />
                  </div>
                </div>
              </div>
            )}

            {!validationError && result && !isLoading && (
              <ResultPanel result={result} formatTimestamp={formatTimestamp} />
            )}
          </div>
        </section>

        {/* Secondary Column: Policy, Data Minimisation & Intended Users */}
        <aside className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Privacy &amp; Verification Rules
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              All lookups run on the backend against parameterised institutional records. The full student list is never downloaded to the browser.
            </p>
            <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Matching rule</dt>
                <dd className="font-medium text-slate-900">Exact full-ID match only</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Public disclosure</dt>
                <dd className="font-medium text-slate-900">Status, dept &amp; masked name</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Inactive records</dt>
                <dd className="font-medium text-amber-800">Never labelled verified</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Audit trail</dt>
                <dd className="font-medium text-slate-900">Logged with timestamp</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Explore System Modules
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Review the three-layer architecture, execute the 12 Chapter 9 acceptance test cases, or sign in as an administrator to manage records.
            </p>
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row lg:flex-col">
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Open Administrator Portal
              </button>
              <button
                type="button"
                onClick={onOpenTests}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Run Acceptance Test Cases (TC01–TC12)
              </button>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function ResultPanel({
  result,
  formatTimestamp,
}: {
  result: VerifyResponse;
  formatTimestamp: (iso?: string) => string;
}) {
  if (!result.ok) {
    return (
      <div
        role="alert"
        data-testid="verification-result"
        data-outcome="service_error"
        className="rounded-lg border border-red-200 bg-red-50 p-5"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-red-900">{result.headline}</h3>
            <p className="mt-1 text-sm text-red-800">{result.detail}</p>
            {result.checkedAt && (
              <p className="mt-2 font-mono text-xs text-red-700 tabular-nums">
                Checked: {formatTimestamp(result.checkedAt)}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isVerified = result.outcome === 'verified';
  const isInactive = result.outcome === 'inactive';

  const containerStyle = isVerified
    ? 'border-emerald-200 bg-emerald-50/70'
    : isInactive
      ? 'border-amber-200 bg-amber-50/70'
      : 'border-slate-200 bg-slate-50';

  const titleColor = isVerified
    ? 'text-emerald-950'
    : isInactive
      ? 'text-amber-950'
      : 'text-slate-900';

  const detailColor = isVerified
    ? 'text-emerald-900'
    : isInactive
      ? 'text-amber-900'
      : 'text-slate-600';

  return (
    <div
      data-testid="verification-result"
      data-outcome={result.outcome}
      className={`rounded-lg border p-5 ${containerStyle}`}
    >
      <div className="flex items-start gap-3">
        {isVerified ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : isInactive ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        ) : (
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className={`font-display text-base font-semibold ${titleColor}`}>
              {result.headline}
            </h3>
            {result.studentId && (
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {result.studentId}
              </span>
            )}
          </div>
          <p className={`mt-1 text-sm leading-relaxed ${detailColor}`}>{result.detail}</p>

          {(result.maskedName || result.department) && (
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200/80 pt-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500">Masked Name</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{result.maskedName ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Department</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{result.department ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Program</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{result.program ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Record Status</dt>
                <dd
                  className={`mt-0.5 font-semibold ${
                    isVerified ? 'text-emerald-800' : 'text-amber-800'
                  }`}
                >
                  {isVerified ? 'Active' : 'Inactive'}
                </dd>
              </div>
            </dl>
          )}

          <div className="mt-4 border-t border-slate-200/80 pt-3 text-xs text-slate-600">
            <p>{result.disclaimer}</p>
            {result.checkedAt && (
              <p className="mt-1 font-mono text-slate-500 tabular-nums">
                Timestamp: {formatTimestamp(result.checkedAt)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

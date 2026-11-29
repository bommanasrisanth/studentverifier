import { useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';

interface LayerInfo {
  id: 'presentation' | 'application' | 'data';
  title: string;
  subtitle: string;
  components: string;
  responsibility: string;
  files: string[];
}

const LAYERS: LayerInfo[] = [
  {
    id: 'presentation',
    title: '01. Presentation Layer',
    subtitle: 'Student & Admin Web Interface',
    components: 'Verification Portal, Admin Sign-In, Record Management Console, Audit Log Viewer',
    responsibility:
      'Collects user input, applies client-side pre-validation feedback, and renders clear, accessible status messages without exposing full student records.',
    files: ['src/components/VerificationPortal.tsx', 'src/components/AdminDashboard.tsx'],
  },
  {
    id: 'application',
    title: '02. Application Layer',
    subtitle: 'Validation · Verification · Access Control',
    components: 'VerificationController, IDValidator, VerificationService, AdminService, AuditLogger',
    responsibility:
      'Enforces institutional ID format rules, performs exact-match status interpretation, hashes passwords with scrypt, checks session roles, and records audit events.',
    files: ['server/services.ts', 'src/shared/verificationLogic.ts'],
  },
  {
    id: 'data',
    title: '03. Data Layer',
    subtitle: 'Student Records · Admin Accounts · Audit Logs',
    components: 'StudentRepository, SQLite Tables (students, admins, sessions, audit_logs)',
    responsibility:
      'Persists authoritative records in SQLite using strictly parameterised queries and enforces unique student IDs and valid status constraints.',
    files: ['server/db.ts'],
  },
];

const MODULES = [
  {
    code: '6.1',
    name: 'Input Handling Module',
    mainFunction: 'Receives submitted ID, trims leading/trailing spaces, and rejects blank submissions.',
    input: 'Form data (raw string)',
    output: 'Clean normalised ID',
    umlClass: 'VerificationController',
  },
  {
    code: '6.2',
    name: 'ID Validation Module',
    mainFunction: 'Validates permitted characters, length, and institutional pattern (^STU\\d{7}$) prior to lookup.',
    input: 'Clean ID',
    output: 'Valid / invalid decision',
    umlClass: 'IDValidator',
  },
  {
    code: '6.3',
    name: 'Verification Engine Module',
    mainFunction: 'Executes exact lookup and interprets Active, Inactive, or missing status with data minimisation.',
    input: 'Validated ID',
    output: 'Verified / Inactive / Not Found',
    umlClass: 'VerificationService',
  },
  {
    code: '6.4',
    name: 'Student Record Management Module',
    mainFunction: 'Allows authenticated administrators to add, update, search, and deactivate unique records.',
    input: 'Admin actions & record fields',
    output: 'Persisted record update',
    umlClass: 'StudentRepository',
  },
  {
    code: '6.5',
    name: 'Authentication & Access Control Module',
    mainFunction: 'Verifies credentials via scrypt, enforces RBAC roles (admin/staff), session expiry, and logout.',
    input: 'Credentials / Bearer token',
    output: 'Authorised session or denied',
    umlClass: 'AdminService',
  },
  {
    code: '6.6',
    name: 'Result Display Module',
    mainFunction: 'Presents verification outcome clearly with masked name, department, and prototype disclaimer.',
    input: 'Verification response',
    output: 'Accessible status banner',
    umlClass: 'VerificationPortal',
  },
  {
    code: '6.7',
    name: 'Audit Log Module',
    mainFunction: 'Records verification attempts, logins, record mutations, and denied access events with timestamps.',
    input: 'System event details',
    output: 'Immutable audit entry',
    umlClass: 'AuditLogger',
  },
  {
    code: '6.8',
    name: 'Error Handling Module',
    mainFunction: 'Catches malformed input, duplicates, unauthorised calls, and DB outages without leaking internals.',
    input: 'Error condition',
    output: 'Safe user-facing message',
    umlClass: 'formatSafeError()',
  },
];

const SEQUENCE_STEPS = [
  { step: '1', actor: 'Student / Staff', action: 'Submits Student ID in portal' },
  { step: '2', actor: 'Input & Validation', action: 'Trims spaces & verifies format' },
  { step: '3', actor: 'Verification Service', action: 'Requests exact ID match from DB' },
  { step: '4', actor: 'Student Repository', action: 'Returns Active, Inactive, or none' },
  { step: '5', actor: 'Audit Logger', action: 'Records outcome & timestamp' },
  { step: '6', actor: 'Result Display', action: 'Shows minimal verified/not-found status' },
];

export function ArchitectureExplorer() {
  const [selectedLayer, setSelectedLayer] = useState<LayerInfo['id']>('application');
  const activeLayer = LAYERS.find((l) => l.id === selectedLayer) ?? LAYERS[1];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="max-w-3xl">
        <p className="text-sm font-medium text-blue-700">
          Chapters 5, 6 &amp; 8 · System Architecture and Design
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
          Three-Layer Architecture &amp; 8 System Modules
        </h1>
        <p className="mt-2 text-base text-slate-600">
          Every module specified in the project report is implemented cleanly across the browser interface, Express application services, and SQLite repository.
        </p>
      </div>

      {/* Three-Layer Interactive Architecture */}
      <section aria-labelledby="layers-heading" className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <h2 id="layers-heading" className="font-display text-base font-semibold text-slate-900">
            Select an Architecture Layer
          </h2>
          {LAYERS.map((layer, idx) => {
            const isSelected = layer.id === selectedLayer;
            return (
              <div key={layer.id}>
                <button
                  type="button"
                  onClick={() => setSelectedLayer(layer.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-slate-900">{layer.title}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{layer.subtitle}</div>
                </button>
                {idx < LAYERS.length - 1 && (
                  <div className="flex justify-center py-1 text-slate-400" aria-hidden="true">
                    <ArrowDown className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <p className="text-xs font-medium text-blue-700">Selected Layer Specification</p>
          <h3 className="mt-1 font-display text-xl font-bold text-slate-900">{activeLayer.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{activeLayer.responsibility}</p>

          <dl className="mt-5 divide-y divide-slate-100 border-t border-slate-100 text-sm">
            <div className="py-3">
              <dt className="text-xs font-medium text-slate-500">Key Components &amp; Classes</dt>
              <dd className="mt-1 font-medium text-slate-900">{activeLayer.components}</dd>
            </div>
            <div className="py-3">
              <dt className="text-xs font-medium text-slate-500">Implementation Files</dt>
              <dd className="mt-1 flex flex-wrap gap-2">
                {activeLayer.files.map((file) => (
                  <code key={file} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-800">
                    {file}
                  </code>
                ))}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Sequence Diagram Workflow (Figure 8.3) */}
      <section aria-labelledby="sequence-heading" className="mt-10 border-t border-slate-200 pt-8">
        <h2 id="sequence-heading" className="font-display text-lg font-semibold text-slate-900">
          Verification Request Sequence Flow (Figure 8.3)
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {SEQUENCE_STEPS.map((item, index) => (
            <div key={item.step} className="relative rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-blue-700">Step {item.step}</span>
                {index < SEQUENCE_STEPS.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2 text-xs font-semibold text-slate-900">{item.actor}</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-600">{item.action}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Module Summary Table (Table 6.1 & Section 6.1–6.8) */}
      <section aria-labelledby="modules-table-heading" className="mt-10">
        <h2 id="modules-table-heading" className="font-display text-lg font-semibold text-slate-900">
          Implemented System Modules (Sections 6.1 – 6.8)
        </h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Module</th>
                <th scope="col" className="px-4 py-3">Main Function</th>
                <th scope="col" className="px-4 py-3">Input</th>
                <th scope="col" className="px-4 py-3">Output</th>
                <th scope="col" className="px-4 py-3">Design Class</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {MODULES.map((mod) => (
                <tr key={mod.code} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                    <span className="font-mono text-xs text-blue-700 mr-2">{mod.code}</span>
                    {mod.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{mod.mainFunction}</td>
                  <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">{mod.input}</td>
                  <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">{mod.output}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">{mod.umlClass}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

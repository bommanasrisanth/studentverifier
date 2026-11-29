import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { loginAdminApi } from '../api/client.ts';
import type { AuthSession } from '../types/system.ts';

interface AdminLoginProps {
  onSuccess: (session: AuthSession) => void;
}

const DEFAULT_ACCOUNTS = [
  {
    roleLabel: 'Administrator',
    username: 'admin',
    password: 'Admin@2026',
    permissions: 'Add, update, deactivate/reactivate student records, view audit logs, change password.',
  },
  {
    roleLabel: 'Department / Help-Desk Staff',
    username: 'staff',
    password: 'Staff@2026',
    permissions: 'Search student records and review audit logs (read-only least-privilege role).',
  },
];

export function AdminLogin({ onSuccess }: AdminLoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submitCredentials = async (user: string, pass: string) => {
    setErrorMsg(null);
    if (!user.trim() || !pass) {
      setErrorMsg('Please enter both username and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await loginAdminApi(user.trim(), pass);
      if (!response.ok || !response.session) {
        setErrorMsg(response.message ?? 'Invalid username or password.');
        return;
      }
      onSuccess(response.session);
    } catch {
      setErrorMsg('Unable to reach authentication service. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitCredentials(username, password);
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8 max-w-2xl">
        <p className="text-sm font-medium text-blue-700">
          Module 6.5 · Authentication and Access Control
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
          Administrator &amp; Staff Sign In
        </h1>
        <p className="mt-2 text-base text-slate-600">
          Record maintenance and audit trail review are protected by server-side session authentication and role checks.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Login Form */}
        <section
          aria-labelledby="login-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-6"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <h2 id="login-heading" className="font-display text-lg font-semibold text-slate-900">
              Sign In to Portal
            </h2>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-username" className="block text-sm font-medium text-slate-700">
                Username
              </label>
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-r-lg"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </section>

        {/* Default Demonstration Accounts */}
        <section
          aria-labelledby="default-accounts-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-6"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 id="default-accounts-heading" className="font-display text-lg font-semibold text-slate-900">
              Default Demonstration Accounts
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Use either pre-seeded account below to test role-based access control. Passwords are stored on the server using salted scrypt hashes.
          </p>

          <div className="mt-5 divide-y divide-slate-200 border-t border-b border-slate-200">
            {DEFAULT_ACCOUNTS.map((acct) => (
              <div key={acct.username} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{acct.roleLabel}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUsername(acct.username);
                        setPassword(acct.password);
                        setErrorMsg(null);
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        setUsername(acct.username);
                        setPassword(acct.password);
                        void submitCredentials(acct.username, acct.password);
                      }}
                      className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      Sign In as {acct.username}
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs text-slate-700">
                  <span>
                    Username: <strong className="text-slate-900">{acct.username}</strong>
                  </span>
                  <span>
                    Password: <strong className="text-slate-900">{acct.password}</strong>
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{acct.permissions}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-start gap-2.5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <p>
              Sessions automatically expire after 30 minutes of inactivity and can be extended or ended manually inside the Admin Portal.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}

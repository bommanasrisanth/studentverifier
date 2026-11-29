import { useCallback, useEffect, useState } from 'react';
import { fetchHealth, logoutAdminApi } from './api/client.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AdminLogin } from './components/AdminLogin.tsx';
import { ArchitectureExplorer } from './components/ArchitectureExplorer.tsx';
import { TestSuiteRunner } from './components/TestSuiteRunner.tsx';
import { TopBar, type AppView } from './components/TopBar.tsx';
import { VerificationPortal } from './components/VerificationPortal.tsx';
import { DEFAULT_ID_FORMAT, type IdFormatConfig } from './shared/verificationLogic.ts';
import type { AuthSession } from './types/system.ts';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('verify');
  const [idFormat, setIdFormat] = useState<IdFormatConfig>(DEFAULT_ID_FORMAT);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchHealth()
      .then((health) => {
        if (mounted && health.idFormat) {
          setIdFormat(health.idFormat);
        }
      })
      .catch(() => {
        // Keep DEFAULT_ID_FORMAT if initial health check fails
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = useCallback(async () => {
    const token = session?.token;
    setSession(null);
    if (token) {
      try {
        await logoutAdminApi(token);
      } catch {
        // Ignore network errors during logout cleanup
      }
    }
  }, [session?.token]);

  const handleUpdateSessionExpiry = useCallback((expiresAt: number) => {
    setSession((prev) => (prev ? { ...prev, expiresAt } : null));
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        session={session}
        onLogout={() => void handleLogout()}
      />

      <div className="flex-1">
        {activeView === 'verify' && (
          <VerificationPortal
            idFormat={idFormat}
            onOpenAdmin={() => setActiveView('admin')}
            onOpenTests={() => setActiveView('tests')}
          />
        )}

        {activeView === 'architecture' && <ArchitectureExplorer />}

        {activeView === 'tests' && <TestSuiteRunner session={session} />}

        {activeView === 'admin' &&
          (session ? (
            <AdminDashboard
              session={session}
              idFormat={idFormat}
              onUpdateSessionExpiry={handleUpdateSessionExpiry}
              onLogout={() => void handleLogout()}
            />
          ) : (
            <AdminLogin onSuccess={(newSession) => setSession(newSession)} />
          ))}
      </div>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            CampusVerify · Student ID Verification System · Software Engineering Project (2026–2027)
          </p>
          <p>
            Academic demonstration dataset only · Record match does not prove physical identity
          </p>
        </div>
      </footer>
    </div>
  );
}

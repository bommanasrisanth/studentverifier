import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { formatSafeError } from './src/shared/verificationLogic.ts';
import { AuditLogger, CampusDatabase, StudentRepository, type SessionRow } from './server/db.ts';
import { AdminService, IDValidator, VerificationController, VerificationService } from './server/services.ts';

interface AuthenticatedRequest extends Request {
  session?: SessionRow;
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : undefined;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '64kb' }));

  const database = new CampusDatabase();
  const studentRepo = new StudentRepository(database);
  const auditLogger = new AuditLogger(database);
  const validator = new IDValidator();
  const verificationService = new VerificationService(studentRepo, auditLogger);
  const verificationController = new VerificationController(validator, verificationService, auditLogger);
  const adminService = new AdminService(database, studentRepo, auditLogger, validator);

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    const session = adminService.authorise(token);
    if (!session) {
      auditLogger.recordEvent({
        actionType: 'UNAUTHORIZED_ACCESS',
        outcome: 'DENIED',
        operatorRef: 'anonymous',
        details: `Blocked unauthenticated request to ${req.method} ${req.path}.`,
      });
      res.status(401).json({
        ok: false,
        errorCode: 'UNAUTHORIZED',
        message: formatSafeError('UNAUTHORIZED'),
      });
      return;
    }
    req.session = session;
    next();
  };

  // Health & configured format metadata
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      database: 'connected',
      idFormat: validator.getConfig(),
    });
  });

  // Public Student ID Verification endpoint (Modules 6.1, 6.2, 6.3, 6.6, 6.8)
  app.post('/api/verify', (req: Request, res: Response) => {
    const rawId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const simulateDbFailure = req.body?.simulateDbFailure === true;
    const operatorRef = typeof req.body?.source === 'string' && req.body.source === 'test-suite'
      ? 'acceptance-test-suite'
      : 'public-portal';

    const result = verificationController.handleVerifyRequest(rawId, operatorRef, simulateDbFailure);
    res.status(result.statusCode).json(result.body);
  });

  // Authentication endpoints (Module 6.5)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const authResult = adminService.authenticate(username, password);
    if (!authResult.ok || !authResult.session) {
      res.status(401).json({
        ok: false,
        message: authResult.message ?? 'Invalid credentials.',
      });
      return;
    }

    res.json({
      ok: true,
      session: authResult.session,
    });
  });

  app.get('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    res.json({
      ok: true,
      user: {
        username: session.username,
        displayName: session.displayName,
        role: session.role,
      },
      expiresAt: session.expiresAt,
    });
  });

  app.post('/api/auth/refresh', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const token = extractBearerToken(req)!;
    const nextExpiry = adminService.refreshSession(token);
    if (!nextExpiry) {
      res.status(401).json({ ok: false, message: formatSafeError('UNAUTHORIZED') });
      return;
    }
    res.json({ ok: true, expiresAt: nextExpiry });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    adminService.logout(token);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const result = adminService.changePassword(req.session!, currentPassword, newPassword);
    res.status(result.statusCode).json({ ok: result.ok, message: result.message });
  });

  // Protected Student Record Management endpoints (Module 6.4)
  app.get('/api/admin/stats', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ ok: true, stats: adminService.getStats() });
  });

  app.get('/api/admin/students', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const department = typeof req.query.department === 'string' ? req.query.department : undefined;
    const records = studentRepo.list({ search, status, department });
    res.json({ ok: true, records });
  });

  app.post('/api/admin/students', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = adminService.createStudent(req.session!, {
      studentId: typeof req.body?.studentId === 'string' ? req.body.studentId : '',
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
      department: typeof req.body?.department === 'string' ? req.body.department : '',
      program: typeof req.body?.program === 'string' ? req.body.program : 'B.Tech',
      academicYear: typeof req.body?.academicYear === 'string' ? req.body.academicYear : '2026-2027',
      status: req.body?.status === 'Inactive' ? 'Inactive' : 'Active',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, message: result.message });
      return;
    }

    res.status(201).json({ ok: true, record: result.record });
  });

  app.patch('/api/admin/students/:studentId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = adminService.updateStudent(req.session!, String(req.params.studentId || ''), {
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
      department: typeof req.body?.department === 'string' ? req.body.department : '',
      program: typeof req.body?.program === 'string' ? req.body.program : undefined,
      academicYear: typeof req.body?.academicYear === 'string' ? req.body.academicYear : undefined,
      status: req.body?.status,
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, message: result.message });
      return;
    }

    res.json({ ok: true, record: result.record });
  });

  app.post('/api/admin/students/:studentId/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetStatus = req.body?.status === 'Inactive' ? 'Inactive' : req.body?.status === 'Active' ? 'Active' : null;
    if (!targetStatus) {
      res.status(400).json({ ok: false, message: 'Status must be Active or Inactive.' });
      return;
    }

    const result = adminService.toggleStatus(req.session!, String(req.params.studentId || ''), targetStatus);
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, message: result.message });
      return;
    }

    res.json({ ok: true, record: result.record });
  });

  // Protected Audit Log endpoint (Module 6.7)
  app.get('/api/admin/audit-logs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actionType = typeof req.query.actionType === 'string' ? req.query.actionType : undefined;
    const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 150;

    const events = auditLogger.listEvents({
      actionType,
      outcome,
      search,
      limit: Number.isFinite(limit) ? limit : 150,
    });

    res.json({ ok: true, events });
  });

  // Safe fallback for unknown API routes (never return stack traces)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      message: formatSafeError('NOT_FOUND', 'The requested API endpoint does not exist.'),
    });
  });

  // Safe error middleware (Module 6.8)
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({
      ok: false,
      message: formatSafeError('INTERNAL_ERROR'),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CampusVerify server running at http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start CampusVerify server:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});

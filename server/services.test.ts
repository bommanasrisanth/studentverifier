import test from 'node:test';
import assert from 'node:assert/strict';
import { AuditLogger, CampusDatabase, StudentRepository } from './db.ts';
import { AdminService, IDValidator, VerificationController, VerificationService } from './services.ts';

function createTestContext() {
  const database = new CampusDatabase(':memory:');
  const studentRepo = new StudentRepository(database);
  const auditLogger = new AuditLogger(database);
  const validator = new IDValidator();
  const verificationService = new VerificationService(studentRepo, auditLogger);
  const controller = new VerificationController(validator, verificationService, auditLogger);
  const adminService = new AdminService(database, studentRepo, auditLogger, validator);
  return { database, studentRepo, auditLogger, validator, controller, adminService };
}

test('TC01, TC02, TC03, TC05, TC06, TC10 via VerificationController', () => {
  const { controller, auditLogger } = createTestContext();

  // TC01 + TC06: Valid active ID with whitespace
  const tc01 = controller.handleVerifyRequest('  STU2026001  ');
  assert.equal(tc01.statusCode, 200);
  assert.equal(tc01.body.outcome, 'verified');
  assert.equal(tc01.body.department, 'CSE');

  // TC02: Valid ID not in DB
  const tc02 = controller.handleVerifyRequest('STU2026999');
  assert.equal(tc02.statusCode, 200);
  assert.equal(tc02.body.outcome, 'not_found');

  // TC03: Inactive ID
  const tc03 = controller.handleVerifyRequest('STU2026003');
  assert.equal(tc03.statusCode, 200);
  assert.equal(tc03.body.outcome, 'inactive');

  // TC05: Malformed ID
  const tc05 = controller.handleVerifyRequest('!!!');
  assert.equal(tc05.statusCode, 400);
  assert.equal(tc05.body.ok, false);

  // TC10: Database outage handled safely
  const tc10 = controller.handleVerifyRequest('STU2026001', 'test-suite', true);
  assert.equal(tc10.statusCode, 503);
  assert.equal(tc10.body.errorCode, 'DATABASE_UNAVAILABLE');

  const events = auditLogger.listEvents({ actionType: 'VERIFY_ID' });
  assert.ok(events.length >= 4);
});

test('TC07, TC08, TC09, TC11 via AdminService and RBAC', () => {
  const { adminService, auditLogger } = createTestContext();

  // TC09: Invalid token denied
  assert.equal(adminService.authorise('invalid-token'), null);

  // Login with default admin credentials
  const loginRes = adminService.authenticate('admin', 'Admin@2026');
  assert.equal(loginRes.ok, true);
  assert.ok(loginRes.session?.token);

  const session = adminService.authorise(loginRes.session!.token);
  assert.ok(session);

  // TC07: Add new unique student ID
  const addRes = adminService.createStudent(session!, {
    studentId: 'STU2026020',
    displayName: 'Kavya Menon',
    department: 'ECE',
    program: 'B.Tech',
    academicYear: '2026-2027',
    status: 'Active',
  });
  assert.equal(addRes.ok, true);
  assert.equal(addRes.statusCode, 201);

  // TC08: Duplicate ID rejected
  const dupRes = adminService.createStudent(session!, {
    studentId: 'STU2026020',
    displayName: 'Duplicate Person',
    department: 'CSE',
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.statusCode, 409);

  // TC11: Deactivate student and verify audit log
  const deactRes = adminService.toggleStatus(session!, 'STU2026020', 'Inactive');
  assert.equal(deactRes.ok, true);
  assert.equal(deactRes.record?.status, 'Inactive');

  const logs = auditLogger.listEvents({ actionType: 'DEACTIVATE_STUDENT' });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].targetStudentId, 'STU2026020');

  // Staff role cannot mutate records (least privilege)
  const staffLogin = adminService.authenticate('staff', 'Staff@2026');
  assert.equal(staffLogin.ok, true);
  const staffSession = adminService.authorise(staffLogin.session!.token);
  const forbiddenRes = adminService.createStudent(staffSession!, {
    studentId: 'STU2026021',
    displayName: 'Test User',
    department: 'CSE',
  });
  assert.equal(forbiddenRes.ok, false);
  assert.equal(forbiddenRes.statusCode, 403);
});

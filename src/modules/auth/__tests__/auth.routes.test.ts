/**
 * Auth module integration tests.
 *
 * Strategy: the Express app is loaded normally; only the database layer and
 * bcrypt are mocked so the full middleware → controller → service → response
 * chain runs for real (including Zod validation, JWT sign/verify, error handler).
 */

// ── mocks are hoisted by Jest before any import ──────────────────────────────

jest.mock('../../../config/env', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 3000,
    DB_HOST: 'localhost',
    DB_PORT: 5432,
    DB_NAME: 'test_db',
    DB_USER: 'test',
    DB_PASS: 'test',
    JWT_SECRET: 'test-secret-key-for-jest-suite-32ch',
    JWT_EXPIRES_IN: '1h',
  },
}));

jest.mock('../../../config/database', () => ({
  AppDataSource: { getRepository: jest.fn() },
}));

// Prevent swagger-jsdoc from scanning the filesystem during test runs
jest.mock('../../../config/swagger', () => ({
  swaggerSpec: { openapi: '3.0.0', info: { title: 'Test', version: '1.0.0' }, paths: {} },
}));

jest.mock('bcryptjs', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

// ── imports (after mocks are declared) ───────────────────────────────────────

import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import app from '../../../app';
import { AppDataSource } from '../../../config/database';

// ── helpers ───────────────────────────────────────────────────────────────────

const JWT_SECRET = 'test-secret-key-for-jest-suite-32ch';

const getRepo = AppDataSource.getRepository as jest.Mock;
const mockHash = bcrypt.hash as jest.Mock;
const mockCompare = bcrypt.compare as jest.Mock;

const USER = {
  id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  name: 'Jane Doe',
  email: 'jane@example.com',
  password: '$2b$12$HASHED_PASSWORD_FIXTURE',
  role: 'member',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function makeRepo(overrides: Record<string, jest.Mock> = {}) {
  return {
    findOne: jest.fn(),
    create: jest.fn().mockReturnValue({ ...USER }),
    save: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function validToken() {
  return jwt.sign(
    { sub: USER.id, email: USER.email, role: USER.role },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

// ── test suite ────────────────────────────────────────────────────────────────

describe('Auth Module', () => {
  let repo: ReturnType<typeof makeRepo>;

  beforeEach(() => {
    repo = makeRepo();
    getRepo.mockReturnValue(repo);
    mockHash.mockResolvedValue('$2b$12$HASHED_PASSWORD_FIXTURE');
  });

  afterEach(() => jest.clearAllMocks());

  // ══════════════════════════════════════════════════════════════════════════════
  // POST /api/auth/register
  // ══════════════════════════════════════════════════════════════════════════════
  describe('POST /api/auth/register', () => {

    // ── 201 happy path ────────────────────────────────────────────────────────
    describe('201 Created', () => {
      beforeEach(() => repo.findOne.mockResolvedValue(null));

      it('returns success:true with user and token', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane Doe', email: 'jane@example.com', password: 'Secret123' });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toMatchObject({
          user: { email: 'jane@example.com', name: 'Jane Doe', role: 'member' },
        });
        expect(typeof res.body.data.token).toBe('string');
        expect(res.body.data.token.split('.')).toHaveLength(3); // valid JWT structure
      });

      it('password is NEVER present anywhere in the response', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'Secret123' });

        expect(res.body.data.user.password).toBeUndefined();
        expect(JSON.stringify(res.body)).not.toContain('HASHED_PASSWORD_FIXTURE');
        expect(JSON.stringify(res.body)).not.toContain('Secret123');
      });

      it('normalises email to lowercase before persisting', async () => {
        await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: '  JANE@EXAMPLE.COM  ', password: 'Secret123' });

        expect(repo.findOne).toHaveBeenCalledWith(
          expect.objectContaining({ where: { email: 'jane@example.com' } })
        );
        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({ email: 'jane@example.com' })
        );
      });

      it('hashes password with bcrypt (cost 12) and never stores plaintext', async () => {
        await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'Secret123' });

        expect(mockHash).toHaveBeenCalledWith('Secret123', 12);
        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({ password: '$2b$12$HASHED_PASSWORD_FIXTURE' })
        );
      });
    });

    // ── 400 validation errors ─────────────────────────────────────────────────
    describe('400 Validation', () => {
      it('rejects an empty body', async () => {
        const res = await request(app).post('/api/auth/register').send({});
        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.errors).toBeInstanceOf(Array);
        expect(res.body.errors.length).toBeGreaterThan(0);
      });

      it('rejects missing name → errors contains field=name', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ email: 'jane@example.com', password: 'Secret123' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'name')).toBe(true);
      });

      it('rejects name shorter than 2 characters', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'J', email: 'jane@example.com', password: 'Secret123' });

        expect(res.status).toBe(400);
        expect(
          res.body.errors.some((e: { message: string }) => /2 characters/.test(e.message))
        ).toBe(true);
      });

      it('rejects missing email', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', password: 'Secret123' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'email')).toBe(true);
      });

      it('rejects an invalid email format', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'not-an-email', password: 'Secret123' });

        expect(res.status).toBe(400);
      });

      it('rejects password shorter than 8 characters', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'Sh0rt' });

        expect(res.status).toBe(400);
        expect(
          res.body.errors.some((e: { message: string }) => /8 characters/.test(e.message))
        ).toBe(true);
      });

      it('rejects password with no uppercase letter', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'alllower1' });

        expect(res.status).toBe(400);
        expect(
          res.body.errors.some((e: { message: string }) => /uppercase/.test(e.message))
        ).toBe(true);
      });

      it('rejects password with no digit', async () => {
        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'NoDigitsHere' });

        expect(res.status).toBe(400);
        expect(
          res.body.errors.some((e: { message: string }) => /number/.test(e.message))
        ).toBe(true);
      });
    });

    // ── 409 conflict ──────────────────────────────────────────────────────────
    describe('409 Conflict', () => {
      it('returns 409 when email is already taken', async () => {
        repo.findOne.mockResolvedValue(USER);

        const res = await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'Secret123' });

        expect(res.status).toBe(409);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/already registered/i);
      });

      it('does not call bcrypt.hash when email is taken (early exit)', async () => {
        repo.findOne.mockResolvedValue(USER);

        await request(app)
          .post('/api/auth/register')
          .send({ name: 'Jane', email: 'jane@example.com', password: 'Secret123' });

        expect(mockHash).not.toHaveBeenCalled();
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // POST /api/auth/login
  // ══════════════════════════════════════════════════════════════════════════════
  describe('POST /api/auth/login', () => {

    // ── 200 happy path ────────────────────────────────────────────────────────
    describe('200 OK', () => {
      beforeEach(() => {
        repo.findOne.mockResolvedValue({ ...USER });
        mockCompare.mockResolvedValue(true);
      });

      it('returns success:true with user and token on valid credentials', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com', password: 'Secret123' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.user.email).toBe('jane@example.com');
        expect(typeof res.body.data.token).toBe('string');
      });

      it('the returned JWT decodes to correct sub and role', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com', password: 'Secret123' });

        const decoded = jwt.verify(res.body.data.token, JWT_SECRET) as Record<string, string>;
        expect(decoded.sub).toBe(USER.id);
        expect(decoded.role).toBe('member');
      });

      it('password is NEVER present anywhere in the response', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com', password: 'Secret123' });

        expect(res.body.data.user.password).toBeUndefined();
        expect(JSON.stringify(res.body)).not.toContain('HASHED_PASSWORD_FIXTURE');
      });
    });

    // ── 400 validation ────────────────────────────────────────────────────────
    describe('400 Validation', () => {
      it('rejects missing email', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ password: 'Secret123' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'email')).toBe(true);
      });

      it('rejects missing password', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'password')).toBe(true);
      });

      it('rejects a malformed email', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'not@@valid', password: 'Secret123' });

        expect(res.status).toBe(400);
      });
    });

    // ── 401 unauthorized ──────────────────────────────────────────────────────
    describe('401 Unauthorized', () => {
      it('returns 401 when user is not found', async () => {
        repo.findOne.mockResolvedValue(null);

        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'ghost@example.com', password: 'Secret123' });

        expect(res.status).toBe(401);
        expect(res.body.message).toMatch(/invalid email or password/i);
      });

      it('returns 401 when password is wrong', async () => {
        repo.findOne.mockResolvedValue({ ...USER });
        mockCompare.mockResolvedValue(false);

        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com', password: 'WrongPass1' });

        expect(res.status).toBe(401);
        expect(res.body.message).toMatch(/invalid email or password/i);
      });

      it('returns identical message for wrong email vs wrong password (no user enumeration)', async () => {
        repo.findOne.mockResolvedValue(null);
        const res1 = await request(app)
          .post('/api/auth/login')
          .send({ email: 'nobody@example.com', password: 'Secret123' });

        repo.findOne.mockResolvedValue({ ...USER });
        mockCompare.mockResolvedValue(false);
        const res2 = await request(app)
          .post('/api/auth/login')
          .send({ email: 'jane@example.com', password: 'WrongPass1' });

        expect(res1.status).toBe(401);
        expect(res2.status).toBe(401);
        expect(res1.body.message).toBe(res2.body.message);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // GET /api/auth/me — JWT middleware
  // ══════════════════════════════════════════════════════════════════════════════
  describe('GET /api/auth/me — JWT middleware', () => {

    it('401 — no Authorization header', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/no token/i);
    });

    it('401 — wrong scheme (Basic instead of Bearer)', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Basic dXNlcjpwYXNz');
      expect(res.status).toBe(401);
    });

    it('401 — garbage string in the Bearer slot', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer this.is.garbage');
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/invalid or expired/i);
    });

    it('401 — token signed with the wrong secret', async () => {
      const badToken = jwt.sign(
        { sub: USER.id, email: USER.email, role: USER.role },
        'completely-wrong-secret-that-does-not-match'
      );
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${badToken}`);
      expect(res.status).toBe(401);
    });

    it('401 — expired token', async () => {
      const expiredToken = jwt.sign(
        { sub: USER.id, email: USER.email, role: USER.role },
        JWT_SECRET,
        { expiresIn: -1 } // already expired
      );
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(res.status).toBe(401);
    });

    it('200 — valid token attaches req.user and returns profile without password', async () => {
      repo.findOne.mockResolvedValue({ ...USER });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${validToken()}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(USER.id);
      expect(res.body.data.email).toBe(USER.email);
      expect(res.body.data.role).toBe('member');
      expect(res.body.data.password).toBeUndefined();
    });

    it('200 — token payload is correctly decoded into req.user', async () => {
      repo.findOne.mockResolvedValue({ ...USER });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${validToken()}`);

      // The service was called with the id extracted from the JWT sub claim
      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: USER.id } })
      );
      expect(res.status).toBe(200);
    });
  });
});

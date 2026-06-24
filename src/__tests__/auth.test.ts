/**
 * Auth integration tests
 * Covers: POST /api/auth/register, POST /api/auth/login, GET /api/auth/me
 */
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import app from '../app';
import { AppDataSource } from '../config/database';

// ─── module mocks (must be before any imports that pull these) ───────────────
jest.mock('../config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret-key-for-jest-suite-32ch',
    JWT_EXPIRES_IN: '7d',
    NODE_ENV: 'test',
    PORT: 3000,
    DB_HOST: 'localhost',
    DB_PORT: 5432,
    DB_NAME: 'test_db',
    DB_USER: 'test',
    DB_PASS: 'test',
  },
}));

jest.mock('../config/database', () => ({
  AppDataSource: { getRepository: jest.fn() },
}));

jest.mock('../config/swagger', () => ({ swaggerSpec: {} }));

jest.mock('bcryptjs', () => ({
  hash:    jest.fn(),
  compare: jest.fn(),
}));

// ─── constants ──────────────────────────────────────────────────────────────
const JWT_SECRET = 'test-secret-key-for-jest-suite-32ch';
const USER_ID    = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

// ─── fixtures ───────────────────────────────────────────────────────────────
const mockUserWithPassword = {
  id:        USER_ID,
  name:      'Alice',
  email:     'alice@example.com',
  password:  '$2b$12$hashedpassword_for_testing_only',
  role:      'member',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

// strip() in the service removes password, projects, and tasks before responding
const mockSafeUser = (({ password: _pw, ...rest }) => rest)(mockUserWithPassword);

// ─── repo setup ─────────────────────────────────────────────────────────────
const getRepo = AppDataSource.getRepository as jest.Mock;
const userRepo = {
  findOne: jest.fn(),
  create:  jest.fn(),
  save:    jest.fn(),
};

beforeAll(() => {
  // Auth only touches the User entity — wire getRepository once
  getRepo.mockReturnValue(userRepo);
});

afterAll(() => jest.clearAllMocks());

beforeEach(() => {
  // Clear call counts/return values; re-wire getRepository so it survives clearAllMocks
  jest.clearAllMocks();
  getRepo.mockReturnValue(userRepo);
});

// ────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  const endpoint = '/api/auth/register';
  const validBody = {
    name:     'Alice',
    email:    'alice@example.com',
    password: 'Password123',
  };

  it('201 – registers a new user and returns user + JWT', async () => {
    userRepo.findOne.mockResolvedValue(null);                        // no duplicate
    (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$hashed');
    userRepo.create.mockReturnValue(mockUserWithPassword);
    userRepo.save.mockResolvedValue(mockUserWithPassword);

    const res = await request(app).post(endpoint).send(validBody);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.role).toBe('member');
    // password must never be returned
    expect(res.body.data.user.password).toBeUndefined();
  });

  it('409 – rejects a duplicate email', async () => {
    userRepo.findOne.mockResolvedValue(mockUserWithPassword); // already exists

    const res = await request(app).post(endpoint).send(validBody);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/already registered/i);
  });

  it('400 – rejects password shorter than 8 characters', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, password: 'Ab1' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'password')).toBe(true);
  });

  it('400 – rejects password with no uppercase letter', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, password: 'password123' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'password')).toBe(true);
  });

  it('400 – rejects password with no digit', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, password: 'PasswordOnly' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'password')).toBe(true);
  });

  it('400 – rejects missing email', async () => {
    const { email: _e, ...body } = validBody;

    const res = await request(app).post(endpoint).send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'email')).toBe(true);
  });

  it('400 – rejects invalid email format', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'email')).toBe(true);
  });

  it('400 – rejects missing name', async () => {
    const { name: _n, ...body } = validBody;

    const res = await request(app).post(endpoint).send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'name')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  const endpoint = '/api/auth/login';
  const validBody = { email: 'alice@example.com', password: 'Password123' };

  it('200 – returns JWT on valid credentials', async () => {
    // login selects password explicitly — mock must include it
    userRepo.findOne.mockResolvedValue(mockUserWithPassword);
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const res = await request(app).post(endpoint).send(validBody);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.password).toBeUndefined();

    // token must be a valid JWT signed with the test secret
    const decoded = jwt.verify(res.body.data.token, JWT_SECRET) as jwt.JwtPayload;
    expect(decoded.sub).toBe(USER_ID);
    expect(decoded.email).toBe('alice@example.com');
    expect(decoded.role).toBe('member');
  });

  it('401 – rejects wrong password (identical message — no user enumeration)', async () => {
    userRepo.findOne.mockResolvedValue(mockUserWithPassword);
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, password: 'WrongPassword9' });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
    expect(res.body.data).toBeUndefined();
  });

  it('401 – rejects unknown email (identical message — no user enumeration)', async () => {
    userRepo.findOne.mockResolvedValue(null); // user not in DB

    const res = await request(app)
      .post(endpoint)
      .send({ ...validBody, email: 'nobody@example.com' });

    expect(res.status).toBe(401);
    // Must be the exact same message as wrong-password to prevent enumeration
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('400 – rejects missing email field', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ password: 'Password123' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });

  it('400 – rejects empty password field', async () => {
    const res = await request(app)
      .post(endpoint)
      .send({ email: 'alice@example.com', password: '' });

    expect(res.status).toBe(400);
  });

  it('400 – rejects completely empty body', async () => {
    const res = await request(app).post(endpoint).send({});

    expect(res.status).toBe(400);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2); // email + password
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  const endpoint = '/api/auth/me';

  // Helper: sign a JWT the same way the service does
  const makeToken = (sub = USER_ID) =>
    jwt.sign({ sub, email: mockSafeUser.email, role: 'member' }, JWT_SECRET);

  it('200 – returns the authenticated user (no password)', async () => {
    userRepo.findOne.mockResolvedValue(mockSafeUser);

    const res = await request(app)
      .get(endpoint)
      .set('Authorization', `Bearer ${makeToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(USER_ID);
    expect(res.body.data.email).toBe('alice@example.com');
    expect(res.body.data.password).toBeUndefined();
  });

  it('200 – token obtained via /login is accepted by /me', async () => {
    // Perform a real login to prove end-to-end token issuance
    userRepo.findOne.mockResolvedValueOnce(mockUserWithPassword); // login lookup
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'Password123' });

    const token = loginRes.body.data.token as string;
    expect(token).toBeDefined();

    // Use that token on /me
    userRepo.findOne.mockResolvedValueOnce(mockSafeUser); // getMe lookup
    const meRes = await request(app)
      .get(endpoint)
      .set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.id).toBe(USER_ID);
  });

  it('401 – rejects a missing Authorization header', async () => {
    const res = await request(app).get(endpoint);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('401 – rejects a malformed Bearer token', async () => {
    const res = await request(app)
      .get(endpoint)
      .set('Authorization', 'Bearer this.is.not.valid');

    expect(res.status).toBe(401);
  });

  it('401 – rejects a token signed with a different secret', async () => {
    const badToken = jwt.sign({ sub: USER_ID }, 'wrong-secret');

    const res = await request(app)
      .get(endpoint)
      .set('Authorization', `Bearer ${badToken}`);

    expect(res.status).toBe(401);
  });

  it('404 – returns 404 when the user no longer exists in DB', async () => {
    userRepo.findOne.mockResolvedValue(null); // deleted mid-session

    const res = await request(app)
      .get(endpoint)
      .set('Authorization', `Bearer ${makeToken()}`);

    expect(res.status).toBe(404);
  });
});

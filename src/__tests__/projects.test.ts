/**
 * Projects integration tests
 * Covers: GET /api/projects, POST /api/projects, GET/PATCH/DELETE /api/projects/:id
 *
 * beforeAll performs a real login call (with mocked DB) to obtain a JWT that is
 * reused across every test in this file — mirroring production client flow.
 */
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../app';
import { AppDataSource } from '../config/database';

// ─── module mocks ────────────────────────────────────────────────────────────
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

// ─── constants ───────────────────────────────────────────────────────────────
const USER_ID       = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const OTHER_USER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const PROJECT_ID    = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

// ─── fixtures ────────────────────────────────────────────────────────────────
const mockUserWithPassword = {
  id:       USER_ID,
  name:     'Bob',
  email:    'bob@electropi.dev',
  password: '$2b$12$hashedpassword_for_testing',
  role:     'member',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockProject = {
  id:          PROJECT_ID,
  title:       'ElectroPi Core',
  description: 'Main project',
  status:      'active',
  ownerId:     USER_ID,
  createdAt:   new Date().toISOString(),
  updatedAt:   new Date().toISOString(),
};

// ─── query-builder factory (Proxy makes every chained method return `this`) ──
function makeQb(result: [unknown[], number] = [[], 0]) {
  const qb: Record<string, jest.Mock> = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where:             jest.fn().mockReturnThis(),
    andWhere:          jest.fn().mockReturnThis(),
    orderBy:           jest.fn().mockReturnThis(),
    skip:              jest.fn().mockReturnThis(),
    take:              jest.fn().mockReturnThis(),
    getManyAndCount:   jest.fn().mockResolvedValue(result),
  };
  return new Proxy(qb, {
    get: (t, k) => (k in t ? t[k as string] : jest.fn().mockReturnThis()),
  });
}

// ─── repo objects (created once, methods reset per test) ─────────────────────
const getRepo = AppDataSource.getRepository as jest.Mock;

const userRepo = {
  findOne: jest.fn(),
  create:  jest.fn(),
  save:    jest.fn(),
};

const projectRepo = {
  findOne:            jest.fn(),
  create:             jest.fn(),
  save:               jest.fn(),
  remove:             jest.fn(),
  createQueryBuilder: jest.fn(),
};

// Dispatch getRepository() calls to the right repo by entity class name
const wireRepos = () =>
  getRepo.mockImplementation((entity: { name: string }) =>
    entity.name === 'Project' ? projectRepo : userRepo,
  );

// ─── shared JWT (obtained via login in beforeAll) ────────────────────────────
let authToken: string;

beforeAll(async () => {
  wireRepos();

  // Simulate a real login to acquire a JWT the way a client would
  userRepo.findOne.mockResolvedValue(mockUserWithPassword);
  (bcrypt.compare as jest.Mock).mockResolvedValue(true);

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'bob@electropi.dev', password: 'Password123' });

  authToken = loginRes.body.data?.token as string;

  if (!authToken) {
    throw new Error('beforeAll: failed to obtain JWT from /api/auth/login');
  }
});

afterAll(() => jest.clearAllMocks());

beforeEach(() => {
  jest.clearAllMocks();
  wireRepos(); // re-apply after clearAllMocks
});

// ─── helpers ─────────────────────────────────────────────────────────────────
const auth = () => ({ Authorization: `Bearer ${authToken}` });

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/projects', () => {
  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).get('/api/projects');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('200 – authenticated user receives their project list', async () => {
    projectRepo.createQueryBuilder.mockReturnValue(makeQb([[mockProject], 1]));

    const res = await request(app)
      .get('/api/projects')
      .set(auth());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('ElectroPi Core');
  });

  it('200 – returns empty list when the user has no projects', async () => {
    projectRepo.createQueryBuilder.mockReturnValue(makeQb([[], 0]));

    const res = await request(app)
      .get('/api/projects')
      .set(auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('200 – response includes pagination meta', async () => {
    const items = Array(3).fill(mockProject);
    projectRepo.createQueryBuilder.mockReturnValue(makeQb([items, 15]));

    const res = await request(app)
      .get('/api/projects?page=2&limit=3')
      .set(auth());

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 3, total: 15, totalPages: 5 });
  });

  it('200 – supports sorting by title ascending', async () => {
    const qb = makeQb([[mockProject], 1]);
    projectRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get('/api/projects?sortBy=title&order=asc')
      .set(auth());

    expect(res.status).toBe(200);
    expect(qb.orderBy).toHaveBeenCalledWith('project.title', 'ASC');
  });

  it('400 – rejects invalid sortBy value', async () => {
    const res = await request(app)
      .get('/api/projects?sortBy=nonexistent_column')
      .set(auth());

    expect(res.status).toBe(400);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('POST /api/projects', () => {
  it('201 – creates a project and returns it', async () => {
    projectRepo.create.mockReturnValue(mockProject);
    projectRepo.save.mockResolvedValue(mockProject);

    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ title: 'ElectroPi Core', description: 'Main project' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('ElectroPi Core');
    expect(res.body.data.id).toBe(PROJECT_ID);
  });

  it('201 – creates a project with archived status', async () => {
    const archived = { ...mockProject, status: 'archived' };
    projectRepo.create.mockReturnValue(archived);
    projectRepo.save.mockResolvedValue(archived);

    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ title: 'Old Project', status: 'archived' });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('archived');
  });

  it('400 – rejects a missing title', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ description: 'No title here' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'title')).toBe(true);
  });

  it('400 – rejects an invalid status value', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ title: 'Bad Status', status: 'draft' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'status')).toBe(true);
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app)
      .post('/api/projects')
      .send({ title: 'Will Fail' });

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/projects/:id', () => {
  const path = `/api/projects/${PROJECT_ID}`;

  it('200 – returns the caller\'s own project', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject); // ownerId === USER_ID

    const res = await request(app).get(path).set(auth());

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(PROJECT_ID);
    expect(res.body.data.title).toBe('ElectroPi Core');
  });

  it('403 – returns 403 for another user\'s project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).get(path).set(auth());

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).get(path).set(auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).get(path);

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('PATCH /api/projects/:id', () => {
  const path = `/api/projects/${PROJECT_ID}`;

  it('200 – updates project title', async () => {
    const updated = { ...mockProject, title: 'Renamed Project' };
    projectRepo.findOne.mockResolvedValue({ ...mockProject });
    projectRepo.save.mockResolvedValue(updated);

    const res = await request(app)
      .patch(path)
      .set(auth())
      .send({ title: 'Renamed Project' });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Renamed Project');
  });

  it('200 – updates project status to archived', async () => {
    const updated = { ...mockProject, status: 'archived' };
    projectRepo.findOne.mockResolvedValue({ ...mockProject });
    projectRepo.save.mockResolvedValue(updated);

    const res = await request(app)
      .patch(path)
      .set(auth())
      .send({ status: 'archived' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('archived');
  });

  it('400 – rejects invalid status in patch body', async () => {
    const res = await request(app)
      .patch(path)
      .set(auth())
      .send({ status: 'in_review' });

    expect(res.status).toBe(400);
  });

  it('403 – ownership check: cannot update another user\'s project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app)
      .patch(path)
      .set(auth())
      .send({ title: 'Hijacked' });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .patch(path)
      .set(auth())
      .send({ title: 'Ghost Project' });

    expect(res.status).toBe(404);
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).patch(path).send({ title: 'No Auth' });

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('DELETE /api/projects/:id', () => {
  const path = `/api/projects/${PROJECT_ID}`;

  it('204 – deletes project successfully (no response body)', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    projectRepo.remove.mockResolvedValue(undefined);

    const res = await request(app).delete(path).set(auth());

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(projectRepo.remove).toHaveBeenCalledTimes(1);
  });

  it('403 – returns 403 when deleting another user\'s project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).delete(path).set(auth());

    expect(res.status).toBe(403);
    expect(projectRepo.remove).not.toHaveBeenCalled();
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).delete(path).set(auth());

    expect(res.status).toBe(404);
    expect(projectRepo.remove).not.toHaveBeenCalled();
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).delete(path);

    expect(res.status).toBe(401);
  });
});

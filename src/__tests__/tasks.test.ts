/**
 * Tasks integration tests
 * Covers: POST/GET/PATCH/DELETE /api/projects/:projectId/tasks
 *
 * beforeAll logs in (with mocked DB) to obtain a JWT, then reuses it across
 * all tests. The task service does a project-ownership check before every
 * operation, so projectRepo is always mocked alongside taskRepo.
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
const USER_ID       = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const OTHER_USER_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const PROJECT_ID    = '11111111-1111-1111-1111-111111111111';
const TASK_ID       = '22222222-2222-2222-2222-222222222222';

const basePath = `/api/projects/${PROJECT_ID}/tasks`;
const taskPath = `${basePath}/${TASK_ID}`;

// ─── fixtures ────────────────────────────────────────────────────────────────
const mockUserWithPassword = {
  id:       USER_ID,
  name:     'Carol',
  email:    'carol@electropi.dev',
  password: '$2b$12$hashedpassword_for_testing',
  role:     'member',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockProject = {
  id:      PROJECT_ID,
  title:   'IoT Sensor Dashboard',
  ownerId: USER_ID,
  status:  'active',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockTask = {
  id:          TASK_ID,
  title:       'Connect sensors',
  description: 'Wire up the DHT22 sensor',
  status:      'pending',
  priority:    'high',
  projectId:   PROJECT_ID,
  dueDate:     null,
  createdAt:   new Date().toISOString(),
  updatedAt:   new Date().toISOString(),
};

// ─── query-builder factory ────────────────────────────────────────────────────
function makeQb(result: [unknown[], number] = [[], 0]) {
  const qb: Record<string, jest.Mock> = {
    where:           jest.fn().mockReturnThis(),
    andWhere:        jest.fn().mockReturnThis(),
    orderBy:         jest.fn().mockReturnThis(),
    skip:            jest.fn().mockReturnThis(),
    take:            jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue(result),
  };
  return new Proxy(qb, {
    get: (t, k) => (k in t ? t[k as string] : jest.fn().mockReturnThis()),
  });
}

// ─── repo objects ─────────────────────────────────────────────────────────────
const getRepo = AppDataSource.getRepository as jest.Mock;

const userRepo = {
  findOne: jest.fn(),
  create:  jest.fn(),
  save:    jest.fn(),
};

const projectRepo = {
  findOne: jest.fn(),
};

const taskRepo = {
  findOne:            jest.fn(),
  create:             jest.fn(),
  save:               jest.fn(),
  remove:             jest.fn(),
  createQueryBuilder: jest.fn(),
};

// Route entity calls to the correct mock repo
const wireRepos = () =>
  getRepo.mockImplementation((entity: { name: string }) => {
    switch (entity.name) {
      case 'User':    return userRepo;
      case 'Project': return projectRepo;
      default:        return taskRepo; // Task
    }
  });

// ─── shared JWT (obtained via login in beforeAll) ────────────────────────────
let authToken: string;

beforeAll(async () => {
  wireRepos();

  // Login with mocked credentials to get a real signed JWT
  userRepo.findOne.mockResolvedValue(mockUserWithPassword);
  (bcrypt.compare as jest.Mock).mockResolvedValue(true);

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'carol@electropi.dev', password: 'Password123' });

  authToken = loginRes.body.data?.token as string;

  if (!authToken) {
    throw new Error('beforeAll: failed to obtain JWT from /api/auth/login');
  }
});

afterAll(() => jest.clearAllMocks());

beforeEach(() => {
  jest.clearAllMocks();
  wireRepos();
});

// ─── helpers ─────────────────────────────────────────────────────────────────
const auth = () => ({ Authorization: `Bearer ${authToken}` });

// ────────────────────────────────────────────────────────────────────────────
describe('POST /api/projects/:projectId/tasks', () => {
  it('201 – creates a task under the given project', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.create.mockReturnValue(mockTask);
    taskRepo.save.mockResolvedValue(mockTask);

    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ title: 'Connect sensors', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Connect sensors');
    expect(res.body.data.projectId).toBe(PROJECT_ID);
    expect(res.body.data.status).toBe('pending');
  });

  it('201 – creates a task with all optional fields', async () => {
    const full = { ...mockTask, description: 'Full task', priority: 'low', dueDate: '2026-12-31T00:00:00.000Z' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.create.mockReturnValue(full);
    taskRepo.save.mockResolvedValue(full);

    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ title: 'Full task', description: 'Full task', priority: 'low', dueDate: '2026-12-31' });

    expect(res.status).toBe(201);
    expect(res.body.data.priority).toBe('low');
  });

  it('404 – rejects when projectId does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null); // project not in DB

    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ title: 'Orphan task' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
    expect(taskRepo.save).not.toHaveBeenCalled();
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ title: 'Sneaky task' });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('400 – rejects missing title', async () => {
    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ priority: 'high' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'title')).toBe(true);
  });

  it('400 – rejects invalid status value', async () => {
    const res = await request(app)
      .post(basePath)
      .set(auth())
      .send({ title: 'Bad status', status: 'backlog' });

    expect(res.status).toBe(400);
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).post(basePath).send({ title: 'No auth' });

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/projects/:projectId/tasks', () => {
  it('200 – returns all tasks for the project', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.createQueryBuilder.mockReturnValue(makeQb([[mockTask], 1]));

    const res = await request(app).get(basePath).set(auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('200 – ?status=done filters tasks by status', async () => {
    const doneTask = { ...mockTask, status: 'done' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[doneTask], 1]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?status=done`)
      .set(auth());

    expect(res.status).toBe(200);
    expect(qb.andWhere).toHaveBeenCalledWith('task.status = :status', { status: 'done' });
  });

  it('200 – ?priority=high filters tasks by priority', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[mockTask], 1]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?priority=high`)
      .set(auth());

    expect(res.status).toBe(200);
    expect(qb.andWhere).toHaveBeenCalledWith('task.priority = :priority', { priority: 'high' });
  });

  it('200 – can combine status and priority filters', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[mockTask], 1]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?status=in_progress&priority=high`)
      .set(auth());

    expect(res.status).toBe(200);
    expect(qb.andWhere).toHaveBeenCalledWith('task.status = :status', { status: 'in_progress' });
    expect(qb.andWhere).toHaveBeenCalledWith('task.priority = :priority', { priority: 'high' });
  });

  it('200 – supports pagination', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.createQueryBuilder.mockReturnValue(makeQb([Array(5).fill(mockTask), 20]));

    const res = await request(app)
      .get(`${basePath}?page=3&limit=5`)
      .set(auth());

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 3, limit: 5, total: 20, totalPages: 4 });
  });

  it('200 – supports sortBy=priority order=asc', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[], 0]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?sortBy=priority&order=asc`)
      .set(auth());

    expect(res.status).toBe(200);
    expect(qb.orderBy).toHaveBeenCalledWith('task.priority', 'ASC');
  });

  it('400 – rejects invalid status filter value', async () => {
    const res = await request(app)
      .get(`${basePath}?status=blocked`)
      .set(auth());

    expect(res.status).toBe(400);
  });

  it('400 – rejects invalid priority filter value', async () => {
    const res = await request(app)
      .get(`${basePath}?priority=urgent`)
      .set(auth());

    expect(res.status).toBe(400);
  });

  it('403 – rejects access to another user\'s project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).get(basePath).set(auth());

    expect(res.status).toBe(403);
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).get(basePath).set(auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).get(basePath);

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('PATCH /api/projects/:projectId/tasks/:id — status transitions', () => {
  it('200 – advances task status: pending → in_progress', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask, status: 'pending' });
    taskRepo.save.mockResolvedValue({ ...mockTask, status: 'in_progress' });

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_progress');
  });

  it('200 – advances task status: in_progress → done', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask, status: 'in_progress' });
    taskRepo.save.mockResolvedValue({ ...mockTask, status: 'done' });

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'done' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('done');
  });

  it('200 – updates title, priority, and dueDate together', async () => {
    const updated = { ...mockTask, title: 'Updated sensor task', priority: 'low', dueDate: '2026-09-01T00:00:00.000Z' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask });
    taskRepo.save.mockResolvedValue(updated);

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ title: 'Updated sensor task', priority: 'low', dueDate: '2026-09-01' });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Updated sensor task');
    expect(res.body.data.priority).toBe('low');
  });

  it('400 – rejects invalid status value', async () => {
    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'wont_do' });

    expect(res.status).toBe(400);
    expect(res.body.errors.some((e: { field: string }) => e.field === 'status')).toBe(true);
  });

  it('400 – rejects invalid priority value', async () => {
    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ priority: 'urgent' });

    expect(res.status).toBe(400);
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'done' });

    expect(res.status).toBe(403);
  });

  it('404 – returns 404 when the project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'done' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('404 – returns 404 when the task does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .patch(taskPath)
      .set(auth())
      .send({ status: 'done' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Task not found');
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).patch(taskPath).send({ status: 'done' });

    expect(res.status).toBe(401);
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('DELETE /api/projects/:projectId/tasks/:id', () => {
  it('204 – deletes the task successfully', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(mockTask);
    taskRepo.remove.mockResolvedValue(undefined);

    const res = await request(app).delete(taskPath).set(auth());

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(taskRepo.remove).toHaveBeenCalledTimes(1);
  });

  it('403 – rejects deletion of another user\'s project tasks', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).delete(taskPath).set(auth());

    expect(res.status).toBe(403);
    expect(taskRepo.remove).not.toHaveBeenCalled();
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).delete(taskPath).set(auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('404 – returns 404 when task does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(null);

    const res = await request(app).delete(taskPath).set(auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Task not found');
    expect(taskRepo.remove).not.toHaveBeenCalled();
  });

  it('401 – rejects unauthenticated request', async () => {
    const res = await request(app).delete(taskPath);

    expect(res.status).toBe(401);
  });
});

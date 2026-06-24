import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../app';
import { AppDataSource } from '../../../config/database';

jest.mock('../../../config/env', () => ({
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

jest.mock('../../../config/database', () => ({
  AppDataSource: { getRepository: jest.fn() },
}));

jest.mock('../../../config/swagger', () => ({ swaggerSpec: {} }));

// ─── constants ──────────────────────────────────────────────────────────────
const JWT_SECRET    = 'test-secret-key-for-jest-suite-32ch';
const USER_ID       = '11111111-1111-1111-1111-111111111111';
const OTHER_USER_ID = '22222222-2222-2222-2222-222222222222';
const PROJECT_ID    = '33333333-3333-3333-3333-333333333333';
const TASK_ID       = '44444444-4444-4444-4444-444444444444';

const basePath = `/api/projects/${PROJECT_ID}/tasks`;
const taskPath = `${basePath}/${TASK_ID}`;

function makeToken(sub = USER_ID, role = 'member'): string {
  return jwt.sign({ sub, email: 'user@test.com', role }, JWT_SECRET);
}

const auth = () => `Bearer ${makeToken()}`;

// ─── fixtures ───────────────────────────────────────────────────────────────
const mockProject = {
  id: PROJECT_ID,
  title: 'Test Project',
  ownerId: USER_ID,
  status: 'active',
};

const mockTask = {
  id: TASK_ID,
  title: 'Fix bug #123',
  description: 'Urgent fix',
  status: 'pending',
  priority: 'high',
  projectId: PROJECT_ID,
  dueDate: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

// ─── query builder factory ───────────────────────────────────────────────────
function makeQb(result: [unknown[], number] = [[], 0]) {
  const qb: Record<string, jest.Mock> = {
    where:           jest.fn().mockReturnThis(),
    andWhere:        jest.fn().mockReturnThis(),
    orderBy:         jest.fn().mockReturnThis(),
    skip:            jest.fn().mockReturnThis(),
    take:            jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue(result),
  };
  return new Proxy(qb, { get: (t, k) => (k in t ? t[k as string] : jest.fn().mockReturnThis()) });
}

// ─── setup ──────────────────────────────────────────────────────────────────
const getRepo = AppDataSource.getRepository as jest.Mock;
let projectRepo: Record<string, jest.Mock>;
let taskRepo: Record<string, jest.Mock>;

beforeEach(() => {
  jest.clearAllMocks();

  projectRepo = {
    findOne: jest.fn(),
  };

  taskRepo = {
    findOne:            jest.fn(),
    create:             jest.fn(),
    save:               jest.fn(),
    remove:             jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  // TasksService accesses Project repo first (verifyProjectAccess), then Task repo
  getRepo.mockImplementation((entity: { name: string }) =>
    entity.name === 'Project' ? projectRepo : taskRepo,
  );
});

// ────────────────────────────────────────────────────────────────────────────
describe('POST /api/projects/:projectId/tasks', () => {
  it('201 – creates task with all fields', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.create.mockReturnValue(mockTask);
    taskRepo.save.mockResolvedValue(mockTask);

    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Fix bug #123', description: 'Urgent fix', status: 'pending', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Fix bug #123');
    expect(res.body.data.projectId).toBe(PROJECT_ID);
  });

  it('201 – creates task with title only (defaults apply)', async () => {
    const minimal = { ...mockTask, description: undefined, priority: 'medium', status: 'pending' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.create.mockReturnValue(minimal);
    taskRepo.save.mockResolvedValue(minimal);

    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Quick task' });

    expect(res.status).toBe(201);
    expect(res.body.data).toBeDefined();
  });

  it('201 – creates task with dueDate', async () => {
    const withDue = { ...mockTask, dueDate: '2026-12-31T00:00:00.000Z' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.create.mockReturnValue(withDue);
    taskRepo.save.mockResolvedValue(withDue);

    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Deadline task', dueDate: '2026-12-31' });

    expect(res.status).toBe(201);
    expect(res.body.data.dueDate).toBeDefined();
  });

  it('400 – rejects missing title', async () => {
    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ priority: 'high' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors[0].field).toBe('title');
  });

  it('400 – rejects invalid status value', async () => {
    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Task', status: 'done_and_archived' });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('status');
  });

  it('400 – rejects invalid priority value', async () => {
    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Task', priority: 'critical' });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('priority');
  });

  it('401 – rejects request with no token', async () => {
    const res = await request(app).post(basePath).send({ title: 'Task' });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('401 – rejects request with invalid token', async () => {
    const res = await request(app)
      .post(basePath)
      .set('Authorization', 'Bearer totally.invalid.token')
      .send({ title: 'Task' });
    expect(res.status).toBe(401);
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Task' });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – rejects when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post(basePath)
      .set('Authorization', auth())
      .send({ title: 'Task' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/projects/:projectId/tasks', () => {
  it('200 – returns empty list with meta', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.createQueryBuilder.mockReturnValue(makeQb([[], 0]));

    const res = await request(app).get(basePath).set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });

  it('200 – returns task list with correct meta', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.createQueryBuilder.mockReturnValue(makeQb([[mockTask], 1]));

    const res = await request(app).get(basePath).set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('200 – filters by status', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[mockTask], 1]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?status=pending`)
      .set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(qb.andWhere).toHaveBeenCalledWith('task.status = :status', { status: 'pending' });
  });

  it('200 – filters by priority', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[mockTask], 1]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?priority=high`)
      .set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(qb.andWhere).toHaveBeenCalledWith('task.priority = :priority', { priority: 'high' });
  });

  it('200 – applies custom pagination and returns correct meta', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const tasks = Array(5).fill(mockTask);
    const qb = makeQb([tasks, 25]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?page=2&limit=5`)
      .set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 5, total: 25, totalPages: 5 });
    expect(qb.skip).toHaveBeenCalledWith(5);
    expect(qb.take).toHaveBeenCalledWith(5);
  });

  it('200 – applies custom sortBy and order', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[], 0]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?sortBy=priority&order=asc`)
      .set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(qb.orderBy).toHaveBeenCalledWith('task.priority', 'ASC');
  });

  it('200 – sorts by dueDate', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    const qb = makeQb([[], 0]);
    taskRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await request(app)
      .get(`${basePath}?sortBy=dueDate&order=asc`)
      .set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(qb.orderBy).toHaveBeenCalledWith('task.dueDate', 'ASC');
  });

  it('200 – admin can access another user\'s project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });
    taskRepo.createQueryBuilder.mockReturnValue(makeQb([[mockTask], 1]));

    const adminToken = `Bearer ${makeToken(USER_ID, 'admin')}`;
    const res = await request(app).get(basePath).set('Authorization', adminToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('400 – rejects invalid status query param', async () => {
    const res = await request(app)
      .get(`${basePath}?status=invalid_status`)
      .set('Authorization', auth());

    expect(res.status).toBe(400);
  });

  it('400 – rejects invalid priority query param', async () => {
    const res = await request(app)
      .get(`${basePath}?priority=urgent`)
      .set('Authorization', auth());

    expect(res.status).toBe(400);
  });

  it('400 – rejects invalid sortBy value', async () => {
    const res = await request(app)
      .get(`${basePath}?sortBy=unknown_col`)
      .set('Authorization', auth());

    expect(res.status).toBe(400);
  });

  it('401 – rejects missing token', async () => {
    const res = await request(app).get(basePath);
    expect(res.status).toBe(401);
  });

  it('403 – rejects project belonging to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).get(basePath).set('Authorization', auth());

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).get(basePath).set('Authorization', auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('GET /api/projects/:projectId/tasks/:id', () => {
  it('200 – returns the task', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(mockTask);

    const res = await request(app).get(taskPath).set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(TASK_ID);
    expect(res.body.data.title).toBe('Fix bug #123');
  });

  it('401 – rejects missing token', async () => {
    const res = await request(app).get(taskPath);
    expect(res.status).toBe(401);
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).get(taskPath).set('Authorization', auth());

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).get(taskPath).set('Authorization', auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('404 – returns 404 when task does not exist in this project', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(null);

    const res = await request(app).get(taskPath).set('Authorization', auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Task not found');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('PATCH /api/projects/:projectId/tasks/:id', () => {
  it('200 – updates task status to done', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask });
    taskRepo.save.mockResolvedValue({ ...mockTask, status: 'done' });

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'done' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('done');
  });

  it('200 – updates title and priority', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask });
    taskRepo.save.mockResolvedValue({ ...mockTask, title: 'Renamed task', priority: 'low' });

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ title: 'Renamed task', priority: 'low' });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Renamed task');
    expect(res.body.data.priority).toBe('low');
  });

  it('200 – updates status to in_progress', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask });
    taskRepo.save.mockResolvedValue({ ...mockTask, status: 'in_progress' });

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_progress');
  });

  it('200 – updates dueDate', async () => {
    const updated = { ...mockTask, dueDate: '2026-12-31T00:00:00.000Z' };
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue({ ...mockTask });
    taskRepo.save.mockResolvedValue(updated);

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ dueDate: '2026-12-31' });

    expect(res.status).toBe(200);
  });

  it('400 – rejects invalid status', async () => {
    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'not_valid' });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('status');
  });

  it('400 – rejects invalid priority', async () => {
    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ priority: 'critical' });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('priority');
  });

  it('401 – rejects missing token', async () => {
    const res = await request(app).patch(taskPath).send({ status: 'done' });
    expect(res.status).toBe(401);
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'done' });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'done' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('404 – returns 404 when task does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(null);

    const res = await request(app)
      .patch(taskPath)
      .set('Authorization', auth())
      .send({ status: 'done' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Task not found');
  });
});

// ────────────────────────────────────────────────────────────────────────────
describe('DELETE /api/projects/:projectId/tasks/:id', () => {
  it('204 – deletes task successfully', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(mockTask);
    taskRepo.remove.mockResolvedValue(undefined);

    const res = await request(app).delete(taskPath).set('Authorization', auth());

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
  });

  it('204 – admin can delete task in any project', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });
    taskRepo.findOne.mockResolvedValue(mockTask);
    taskRepo.remove.mockResolvedValue(undefined);

    const adminToken = `Bearer ${makeToken(USER_ID, 'admin')}`;
    const res = await request(app).delete(taskPath).set('Authorization', adminToken);

    expect(res.status).toBe(204);
  });

  it('401 – rejects missing token', async () => {
    const res = await request(app).delete(taskPath);
    expect(res.status).toBe(401);
  });

  it('403 – rejects when project belongs to another user', async () => {
    projectRepo.findOne.mockResolvedValue({ ...mockProject, ownerId: OTHER_USER_ID });

    const res = await request(app).delete(taskPath).set('Authorization', auth());

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Access denied');
  });

  it('404 – returns 404 when project does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(null);

    const res = await request(app).delete(taskPath).set('Authorization', auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('404 – returns 404 when task does not exist', async () => {
    projectRepo.findOne.mockResolvedValue(mockProject);
    taskRepo.findOne.mockResolvedValue(null);

    const res = await request(app).delete(taskPath).set('Authorization', auth());

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Task not found');
  });
});

/**
 * Projects module integration tests.
 *
 * Mocks: database repository + query-builder chain, env (JWT secret), swagger.
 * Real: Express app, Zod validation, JWT sign/verify, asyncHandler, errorHandler.
 */

// ── hoisted mocks ─────────────────────────────────────────────────────────────

jest.mock('../../../config/env', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 3000,
    DB_HOST: 'localhost',
    DB_PORT: 5432,
    DB_NAME: 'test_db',
    DB_USER: 'test',
    DB_PASS: 'test',
    JWT_SECRET: 'projects-test-secret-32-chars-min!',
    JWT_EXPIRES_IN: '1h',
  },
}));

jest.mock('../../../config/database', () => ({
  AppDataSource: { getRepository: jest.fn() },
}));

jest.mock('../../../config/swagger', () => ({
  swaggerSpec: { openapi: '3.0.0', info: { title: 'Test', version: '1.0.0' }, paths: {} },
}));

// ── imports ───────────────────────────────────────────────────────────────────

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../app';
import { AppDataSource } from '../../../config/database';

// ── fixtures & helpers ────────────────────────────────────────────────────────

const JWT_SECRET = 'projects-test-secret-32-chars-min!';

const USER = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'owner@example.com',
  role: 'member' as const,
};

const OTHER_USER_ID = '99999999-9999-9999-9999-999999999999';

const PROJECT = {
  id:          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  title:       'ElectroPi Dashboard',
  description: 'Realtime IoT dashboard',
  status:      'active',
  ownerId:     USER.id,
  owner:       { id: USER.id, name: 'Owner', email: USER.email },
  tasks:       [],
  createdAt:   new Date('2026-06-01T00:00:00.000Z'),
  updatedAt:   new Date('2026-06-01T00:00:00.000Z'),
};

const validToken = () =>
  jwt.sign({ sub: USER.id, email: USER.email, role: USER.role }, JWT_SECRET, { expiresIn: '1h' });

const auth = () => ({ Authorization: `Bearer ${validToken()}` });

// ── query-builder factory ─────────────────────────────────────────────────────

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
  // make every unknown method a no-op that returns `this`
  return new Proxy(qb, {
    get: (t, k) => (k in t ? t[k as string] : jest.fn().mockReturnThis()),
  });
}

function makeRepo() {
  return {
    createQueryBuilder: jest.fn(),
    findOne:            jest.fn(),
    create:             jest.fn().mockReturnValue({ ...PROJECT }),
    save:               jest.fn().mockImplementation((p) => Promise.resolve(p)),
    remove:             jest.fn().mockResolvedValue(undefined),
  };
}

// ── suite ─────────────────────────────────────────────────────────────────────

describe('Projects Module', () => {
  let repo: ReturnType<typeof makeRepo>;
  const getRepo = AppDataSource.getRepository as jest.Mock;

  beforeEach(() => {
    repo = makeRepo();
    getRepo.mockReturnValue(repo);
  });

  afterEach(() => jest.clearAllMocks());

  // ══════════════════════════════════════════════════════════════════════════
  // POST /api/projects
  // ══════════════════════════════════════════════════════════════════════════
  describe('POST /api/projects', () => {

    describe('201 Created', () => {
      it('returns the created project with success:true', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: 'New Project', description: 'Desc', status: 'active' });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.data.title).toBe('ElectroPi Dashboard'); // from fixture
        expect(res.body.data.ownerId).toBe(USER.id);
      });

      it('stamps the authenticated user as ownerId', async () => {
        await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: 'My Project' });

        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({ ownerId: USER.id })
        );
      });

      it('accepts a project with title only (description and status optional)', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: 'Minimal' });

        expect(res.status).toBe(201);
      });

      it('trims whitespace from title', async () => {
        await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: '  Padded Title  ' });

        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Padded Title' })
        );
      });
    });

    describe('400 Validation', () => {
      it('rejects missing title', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ description: 'No title' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'title')).toBe(true);
      });

      it('rejects an empty-string title', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: '   ' }); // whitespace-only becomes '' after trim

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { message: string }) => /required/i.test(e.message))).toBe(true);
      });

      it('rejects an invalid status value', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: 'X', status: 'in-progress' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'status')).toBe(true);
      });

      it('rejects a description exceeding 2000 characters', async () => {
        const res = await request(app)
          .post('/api/projects')
          .set(auth())
          .send({ title: 'X', description: 'x'.repeat(2001) });

        expect(res.status).toBe(400);
      });
    });

    describe('401 Unauthorized', () => {
      it('rejects a request with no Authorization header', async () => {
        const res = await request(app).post('/api/projects').send({ title: 'X' });
        expect(res.status).toBe(401);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /api/projects
  // ══════════════════════════════════════════════════════════════════════════
  describe('GET /api/projects', () => {

    describe('200 OK', () => {
      it('returns empty list with meta when user has no projects', async () => {
        repo.createQueryBuilder.mockReturnValue(makeQb([[], 0]));

        const res = await request(app).get('/api/projects').set(auth());

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toEqual([]);
        expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 0, totalPages: 0 });
      });

      it('returns projects list with correct meta shape', async () => {
        repo.createQueryBuilder.mockReturnValue(makeQb([[PROJECT, PROJECT], 2]));

        const res = await request(app).get('/api/projects').set(auth());

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(2);
        expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 });
      });

      it('calculates totalPages correctly for multiple pages', async () => {
        repo.createQueryBuilder.mockReturnValue(makeQb([Array(5).fill(PROJECT), 23]));

        const res = await request(app).get('/api/projects?page=2&limit=5').set(auth());

        expect(res.status).toBe(200);
        expect(res.body.meta).toMatchObject({ page: 2, limit: 5, total: 23, totalPages: 5 });
      });

      it('passes page and limit to the query builder', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects?page=3&limit=5').set(auth());

        expect(qb.skip).toHaveBeenCalledWith(10); // (3-1)*5
        expect(qb.take).toHaveBeenCalledWith(5);
      });

      it('applies status filter when provided', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects?status=archived').set(auth());

        expect(qb.andWhere).toHaveBeenCalledWith(
          expect.stringContaining('status'),
          expect.objectContaining({ status: 'archived' })
        );
      });

      it('sorts by title ascending when ?sortBy=title&order=asc', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects?sortBy=title&order=asc').set(auth());

        expect(qb.orderBy).toHaveBeenCalledWith('project.title', 'ASC');
      });

      it('sorts by createdAt descending by default', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects').set(auth());

        expect(qb.orderBy).toHaveBeenCalledWith('project.createdAt', 'DESC');
      });

      it('sorts by updatedAt descending', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects?sortBy=updatedAt&order=desc').set(auth());

        expect(qb.orderBy).toHaveBeenCalledWith('project.updatedAt', 'DESC');
      });

      it('scopes query to authenticated user (non-admin)', async () => {
        const qb = makeQb([[], 0]);
        repo.createQueryBuilder.mockReturnValue(qb);

        await request(app).get('/api/projects').set(auth());

        expect(qb.where).toHaveBeenCalledWith(
          expect.stringContaining('ownerId'),
          expect.objectContaining({ userId: USER.id })
        );
      });

      it('rejects an invalid sortBy value with 400', async () => {
        const res = await request(app).get('/api/projects?sortBy=hacked').set(auth());
        expect(res.status).toBe(400);
      });

      it('rejects an invalid order value with 400', async () => {
        const res = await request(app).get('/api/projects?order=random').set(auth());
        expect(res.status).toBe(400);
      });
    });

    describe('401 Unauthorized', () => {
      it('rejects unauthenticated requests', async () => {
        const res = await request(app).get('/api/projects');
        expect(res.status).toBe(401);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /api/projects/:id
  // ══════════════════════════════════════════════════════════════════════════
  describe('GET /api/projects/:id', () => {

    describe('200 OK', () => {
      it('returns the project when it belongs to the caller', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });

        const res = await request(app)
          .get(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.id).toBe(PROJECT.id);
        expect(res.body.data.title).toBe(PROJECT.title);
      });

      it('response has no meta key for single-resource endpoints', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });

        const res = await request(app)
          .get(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.body.meta).toBeUndefined();
      });
    });

    describe('403 Forbidden', () => {
      it('returns 403 when the project belongs to a different user', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: OTHER_USER_ID });

        const res = await request(app)
          .get(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(403);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/access denied/i);
      });
    });

    describe('404 Not Found', () => {
      it('returns 404 when the project does not exist', async () => {
        repo.findOne.mockResolvedValue(null);

        const res = await request(app)
          .get(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(404);
        expect(res.body.message).toMatch(/not found/i);
      });
    });

    describe('401 Unauthorized', () => {
      it('rejects unauthenticated requests', async () => {
        const res = await request(app).get(`/api/projects/${PROJECT.id}`);
        expect(res.status).toBe(401);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /api/projects/:id
  // ══════════════════════════════════════════════════════════════════════════
  describe('PATCH /api/projects/:id', () => {

    describe('200 OK', () => {
      beforeEach(() => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });
      });

      it('applies partial update — title only', async () => {
        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ title: 'Renamed Dashboard' });

        expect(res.status).toBe(200);
        expect(res.body.data.title).toBe('Renamed Dashboard');
        expect(res.body.data.status).toBe('active'); // unchanged
      });

      it('applies partial update — status only', async () => {
        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ status: 'archived' });

        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('archived');
        expect(res.body.data.title).toBe('ElectroPi Dashboard'); // unchanged
      });

      it('applies partial update — description only', async () => {
        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ description: 'Updated description' });

        expect(res.status).toBe(200);
        expect(res.body.data.description).toBe('Updated description');
      });

      it('calls repo.save with the mutated project', async () => {
        await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ title: 'Saved Title' });

        expect(repo.save).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Saved Title' })
        );
      });
    });

    describe('400 Validation', () => {
      it('rejects an invalid status value', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });

        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ status: 'deleted' });

        expect(res.status).toBe(400);
        expect(res.body.errors.some((e: { field: string }) => e.field === 'status')).toBe(true);
      });

      it('rejects an empty-string title', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });

        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ title: '' });

        expect(res.status).toBe(400);
      });
    });

    describe('403 Forbidden', () => {
      it('returns 403 when the project belongs to a different user', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: OTHER_USER_ID });

        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ title: 'Hijack Attempt' });

        expect(res.status).toBe(403);
        expect(repo.save).not.toHaveBeenCalled();
      });
    });

    describe('404 Not Found', () => {
      it('returns 404 when the project does not exist', async () => {
        repo.findOne.mockResolvedValue(null);

        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .set(auth())
          .send({ title: 'Ghost Update' });

        expect(res.status).toBe(404);
        expect(repo.save).not.toHaveBeenCalled();
      });
    });

    describe('401 Unauthorized', () => {
      it('rejects unauthenticated requests', async () => {
        const res = await request(app)
          .patch(`/api/projects/${PROJECT.id}`)
          .send({ title: 'No auth' });
        expect(res.status).toBe(401);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /api/projects/:id
  // ══════════════════════════════════════════════════════════════════════════
  describe('DELETE /api/projects/:id', () => {

    describe('204 No Content', () => {
      it('deletes the project and returns 204 with no body', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: USER.id });

        const res = await request(app)
          .delete(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(204);
        expect(res.body).toEqual({});
        expect(repo.remove).toHaveBeenCalledWith(
          expect.objectContaining({ id: PROJECT.id })
        );
      });

      it('tasks are cascade-deleted by the FK — remove is called on the project entity', async () => {
        const projectWithTasks = { ...PROJECT, ownerId: USER.id, tasks: [{ id: 't1' }] };
        repo.findOne.mockResolvedValue(projectWithTasks);

        const res = await request(app)
          .delete(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(204);
        // The service calls repo.remove(project); cascade is handled by DB constraint
        expect(repo.remove).toHaveBeenCalledTimes(1);
      });
    });

    describe('403 Forbidden', () => {
      it('returns 403 when the project belongs to a different user', async () => {
        repo.findOne.mockResolvedValue({ ...PROJECT, ownerId: OTHER_USER_ID });

        const res = await request(app)
          .delete(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(403);
        expect(repo.remove).not.toHaveBeenCalled();
      });
    });

    describe('404 Not Found', () => {
      it('returns 404 when the project does not exist', async () => {
        repo.findOne.mockResolvedValue(null);

        const res = await request(app)
          .delete(`/api/projects/${PROJECT.id}`)
          .set(auth());

        expect(res.status).toBe(404);
        expect(repo.remove).not.toHaveBeenCalled();
      });
    });

    describe('401 Unauthorized', () => {
      it('rejects unauthenticated requests', async () => {
        const res = await request(app).delete(`/api/projects/${PROJECT.id}`);
        expect(res.status).toBe(401);
      });
    });
  });
});

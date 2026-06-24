import path from 'path';
import swaggerJsdoc from 'swagger-jsdoc';
import { env } from './env';

// Explicit file list — avoids glob/space-in-path issues on Windows.
// __dirname resolves to src/config (dev) or dist/config (prod).
const modulesDir = path.join(__dirname, '..', 'modules');
const ext = __filename.endsWith('.ts') ? 'ts' : 'js';
const routeFiles = [
  path.join(modulesDir, 'auth',     `auth.routes.${ext}`),
  path.join(modulesDir, 'projects', `projects.routes.${ext}`),
  path.join(modulesDir, 'tasks',    `tasks.routes.${ext}`),
];

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Project & Task Management API',
      version: '1.0.0',
      description:
        'REST API for managing projects and tasks. ' +
        'All protected routes require a `Bearer <token>` header obtained from ' +
        '`POST /auth/login` or `POST /auth/register`.',
      contact: { name: 'ElectroPi', email: 'admin@electropi.dev' },
    },
    servers: [
      { url: `http://localhost:${env.PORT}/api`, description: 'Development server' },
    ],
    // Controls display order in Swagger UI
    tags: [
      { name: 'Auth',     description: 'Registration, login, and identity (public)' },
      { name: 'Projects', description: 'Project management — JWT required' },
      { name: 'Tasks',    description: 'Task management nested under projects — JWT required' },
    ],
    components: {
      // ── Security ─────────────────────────────────────────────────────
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Paste the JWT (without the `Bearer ` prefix) into the field below.',
        },
      },
      // ── Schemas ───────────────────────────────────────────────────────
      schemas: {
        // ── Entities ─────────────────────────────────────────────────
        User: {
          type: 'object',
          required: ['id', 'name', 'email', 'role', 'createdAt', 'updatedAt'],
          properties: {
            id:        { type: 'string', format: 'uuid',      example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
            name:      { type: 'string',                      example: 'Jane Doe' },
            email:     { type: 'string', format: 'email',     example: 'jane@example.com' },
            role:      { type: 'string', enum: ['admin', 'member'], example: 'member' },
            createdAt: { type: 'string', format: 'date-time', example: '2026-01-01T00:00:00.000Z' },
            updatedAt: { type: 'string', format: 'date-time', example: '2026-06-01T12:00:00.000Z' },
          },
        },

        Project: {
          type: 'object',
          required: ['id', 'title', 'status', 'ownerId', 'createdAt', 'updatedAt'],
          properties: {
            id:          { type: 'string', format: 'uuid',      example: 'b2c3d4e5-f6a7-8901-bcde-f12345678901' },
            title:       { type: 'string',                      example: 'ElectroPi Dashboard' },
            description: { type: 'string',  nullable: true,     example: 'Sensor data visualisation platform' },
            status:      { type: 'string',  enum: ['active', 'archived'], example: 'active' },
            ownerId:     { type: 'string',  format: 'uuid',     example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
            createdAt:   { type: 'string',  format: 'date-time' },
            updatedAt:   { type: 'string',  format: 'date-time' },
          },
        },

        Task: {
          type: 'object',
          required: ['id', 'title', 'status', 'priority', 'projectId', 'createdAt', 'updatedAt'],
          properties: {
            id:          { type: 'string', format: 'uuid',      example: 'c3d4e5f6-a7b8-9012-cdef-123456789012' },
            title:       { type: 'string',                      example: 'Fix DHT22 sensor reading' },
            description: { type: 'string', nullable: true,      example: 'Returns NaN on rapid polling' },
            status:      { type: 'string', enum: ['pending', 'in_progress', 'done'], example: 'pending' },
            priority:    { type: 'string', enum: ['low', 'medium', 'high'],          example: 'high' },
            dueDate:     { type: 'string', format: 'date-time', nullable: true,      example: null },
            projectId:   { type: 'string', format: 'uuid',      example: 'b2c3d4e5-f6a7-8901-bcde-f12345678901' },
            createdAt:   { type: 'string', format: 'date-time' },
            updatedAt:   { type: 'string', format: 'date-time' },
          },
        },

        // ── Pagination ────────────────────────────────────────────────
        PaginatedMeta: {
          type: 'object',
          required: ['page', 'limit', 'total', 'totalPages'],
          properties: {
            page:       { type: 'integer', minimum: 1, example: 1 },
            limit:      { type: 'integer', minimum: 1, example: 10 },
            total:      { type: 'integer', minimum: 0, example: 42 },
            totalPages: { type: 'integer', minimum: 0, example: 5 },
          },
        },

        // ── Error responses ───────────────────────────────────────────
        // Generic: 401, 403, 404, 409, 500
        ErrorResponse: {
          type: 'object',
          required: ['success', 'message'],
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string',  example: 'Resource not found' },
          },
        },

        // 400 – Zod validation failures (field-level detail)
        ValidationErrorResponse: {
          type: 'object',
          required: ['success', 'message', 'errors'],
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string',  example: 'Validation failed' },
            errors: {
              type: 'array',
              items: {
                type: 'object',
                required: ['field', 'message'],
                properties: {
                  field:   { type: 'string', example: 'email' },
                  message: { type: 'string', example: 'Invalid email format' },
                },
              },
            },
          },
        },
      },
    },
    // Global security default — public endpoints override with `security: []`
    security: [{ BearerAuth: [] }],
  },
  apis: routeFiles,
};

export const swaggerSpec = swaggerJsdoc(options);

import { z } from 'zod';
import { ProjectStatus } from './projects.types';

export const CreateProjectSchema = z.object({
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(1, 'Title is required')
    .max(255, 'Title must be at most 255 characters'),
  description: z.string().trim().max(2000).optional(),
  status: z.nativeEnum(ProjectStatus, {
    errorMap: () => ({ message: `Status must be one of: ${Object.values(ProjectStatus).join(', ')}` }),
  }).optional(),
});

export const UpdateProjectSchema = CreateProjectSchema.partial();

export const SORT_COLUMNS = ['title', 'status', 'createdAt', 'updatedAt'] as const;
export type SortColumn = (typeof SORT_COLUMNS)[number];

export const ProjectQuerySchema = z.object({
  page:    z.coerce.number().int().positive().default(1),
  limit:   z.coerce.number().int().positive().max(100).default(10),
  status:  z.nativeEnum(ProjectStatus).optional(),
  ownerId: z.string().uuid('ownerId must be a valid UUID').optional(),
  sortBy:  z.enum(SORT_COLUMNS).default('createdAt'),
  order:   z.enum(['asc', 'desc']).default('desc'),
});

export type CreateProjectDto = z.infer<typeof CreateProjectSchema>;
export type UpdateProjectDto = z.infer<typeof UpdateProjectSchema>;
export type ProjectQueryDto  = z.infer<typeof ProjectQuerySchema>;

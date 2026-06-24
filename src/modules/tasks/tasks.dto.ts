import { z } from 'zod';
import { TaskStatus, TaskPriority } from './tasks.types';

export const CreateTaskSchema = z.object({
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(1, 'Title is required')
    .max(255, 'Title must be at most 255 characters'),
  description: z.string().trim().max(2000).optional(),
  status: z.nativeEnum(TaskStatus, {
    errorMap: () => ({ message: `Status must be one of: ${Object.values(TaskStatus).join(', ')}` }),
  }).optional(),
  priority: z.nativeEnum(TaskPriority, {
    errorMap: () => ({ message: `Priority must be one of: ${Object.values(TaskPriority).join(', ')}` }),
  }).optional(),
  dueDate: z.coerce.date().optional(),
});

export const UpdateTaskSchema = CreateTaskSchema.partial();

export const TASK_SORT_COLUMNS = ['title', 'status', 'priority', 'dueDate', 'createdAt', 'updatedAt'] as const;
export type TaskSortColumn = (typeof TASK_SORT_COLUMNS)[number];

export const TaskQuerySchema = z.object({
  page:     z.coerce.number().int().positive().default(1),
  limit:    z.coerce.number().int().positive().max(100).default(10),
  status:   z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  sortBy:   z.enum(TASK_SORT_COLUMNS).default('createdAt'),
  order:    z.enum(['asc', 'desc']).default('desc'),
});

export type CreateTaskDto = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskDto = z.infer<typeof UpdateTaskSchema>;
export type TaskQueryDto  = z.infer<typeof TaskQuerySchema>;

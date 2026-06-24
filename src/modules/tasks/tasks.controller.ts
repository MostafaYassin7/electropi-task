import { Request, Response } from 'express';
import { TasksService } from './tasks.service';
import { CreateTaskSchema, UpdateTaskSchema, TaskQuerySchema } from './tasks.dto';
import { sendSuccess, sendCreated, sendNoContent, buildMeta } from '../../common/utils/response.util';
import { AppError } from '../../common/utils/appError';

const service = new TasksService();

const requireUser = (req: Request) => {
  if (!req.user) throw new AppError('Authentication required', 401);
  return req.user;
};

export const getAll = async (req: Request, res: Response): Promise<void> => {
  const { id: userId, role } = requireUser(req);
  const { projectId } = req.params;
  const query = TaskQuerySchema.parse(req.query);
  const { data, total } = await service.findAll(projectId, query, userId, role);
  sendSuccess(res, data, 'Tasks retrieved', 200, buildMeta(query.page, query.limit, total));
};

export const getOne = async (req: Request, res: Response): Promise<void> => {
  const { id: userId, role } = requireUser(req);
  const { projectId, id: taskId } = req.params;
  const task = await service.findOne(projectId, taskId, userId, role);
  sendSuccess(res, task);
};

export const create = async (req: Request, res: Response): Promise<void> => {
  const { id: userId, role } = requireUser(req);
  const { projectId } = req.params;
  const dto = CreateTaskSchema.parse(req.body);
  const task = await service.create(projectId, dto, userId, role);
  sendCreated(res, task, 'Task created successfully');
};

export const update = async (req: Request, res: Response): Promise<void> => {
  const { id: userId, role } = requireUser(req);
  const { projectId, id: taskId } = req.params;
  const dto = UpdateTaskSchema.parse(req.body);
  const task = await service.update(projectId, taskId, dto, userId, role);
  sendSuccess(res, task, 'Task updated successfully');
};

export const remove = async (req: Request, res: Response): Promise<void> => {
  const { id: userId, role } = requireUser(req);
  const { projectId, id: taskId } = req.params;
  await service.remove(projectId, taskId, userId, role);
  sendNoContent(res);
};

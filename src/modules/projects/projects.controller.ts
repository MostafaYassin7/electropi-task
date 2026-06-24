import { Request, Response } from 'express';
import { ProjectsService } from './projects.service';
import { CreateProjectSchema, UpdateProjectSchema, ProjectQuerySchema } from './projects.dto';
import { sendSuccess, sendCreated, sendNoContent, buildMeta } from '../../common/utils/response.util';
import { AppError } from '../../common/utils/appError';

const service = new ProjectsService();

const requireUser = (req: Request) => {
  if (!req.user) throw new AppError('Authentication required', 401);
  return req.user;
};

export const getAll = async (req: Request, res: Response): Promise<void> => {
  const { id, role } = requireUser(req);
  const query = ProjectQuerySchema.parse(req.query);
  const { data, total } = await service.findAll(query, id, role);
  sendSuccess(res, data, 'Projects retrieved', 200, buildMeta(query.page, query.limit, total));
};

export const getOne = async (req: Request, res: Response): Promise<void> => {
  const { id, role } = requireUser(req);
  const project = await service.findOne(req.params.id, id, role);
  sendSuccess(res, project);
};

export const create = async (req: Request, res: Response): Promise<void> => {
  const { id } = requireUser(req);
  const dto = CreateProjectSchema.parse(req.body);
  const project = await service.create(dto, id);
  sendCreated(res, project, 'Project created successfully');
};

export const update = async (req: Request, res: Response): Promise<void> => {
  const { id, role } = requireUser(req);
  const dto = UpdateProjectSchema.parse(req.body);
  const project = await service.update(req.params.id, dto, id, role);
  sendSuccess(res, project, 'Project updated successfully');
};

export const remove = async (req: Request, res: Response): Promise<void> => {
  const { id, role } = requireUser(req);
  await service.remove(req.params.id, id, role);
  sendNoContent(res);
};

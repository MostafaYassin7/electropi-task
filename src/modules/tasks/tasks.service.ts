import { Repository } from 'typeorm';
import { AppDataSource } from '../../config/database';
import { AppError } from '../../common/utils/appError';
import { UserRole } from '../auth/auth.types';
import { Project } from '../projects/project.entity';
import { Task } from './task.entity';
import { CreateTaskDto, UpdateTaskDto, TaskQueryDto } from './tasks.dto';

const QB_SORT_MAP: Record<string, string> = {
  title:     'task.title',
  status:    'task.status',
  priority:  'task.priority',
  dueDate:   'task.dueDate',
  createdAt: 'task.createdAt',
  updatedAt: 'task.updatedAt',
};

export class TasksService {
  private get taskRepo(): Repository<Task> {
    return AppDataSource.getRepository(Task);
  }

  private get projectRepo(): Repository<Project> {
    return AppDataSource.getRepository(Project);
  }

  private async verifyProjectAccess(
    projectId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<void> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new AppError('Project not found', 404);
    if (userRole !== UserRole.ADMIN && project.ownerId !== userId) {
      throw new AppError('Access denied', 403);
    }
  }

  async findAll(
    projectId: string,
    query: TaskQueryDto,
    userId: string,
    userRole: UserRole,
  ): Promise<{ data: Task[]; total: number }> {
    await this.verifyProjectAccess(projectId, userId, userRole);

    const { page, limit, status, priority, sortBy, order } = query;

    const qb = this.taskRepo
      .createQueryBuilder('task')
      .where('task.projectId = :projectId', { projectId });

    if (status)   qb.andWhere('task.status = :status', { status });
    if (priority) qb.andWhere('task.priority = :priority', { priority });

    const column    = QB_SORT_MAP[sortBy] ?? 'task.createdAt';
    const direction = order.toUpperCase() as 'ASC' | 'DESC';

    const [data, total] = await qb
      .orderBy(column, direction)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { data, total };
  }

  async findOne(
    projectId: string,
    taskId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<Task> {
    await this.verifyProjectAccess(projectId, userId, userRole);

    const task = await this.taskRepo.findOne({ where: { id: taskId, projectId } });
    if (!task) throw new AppError('Task not found', 404);
    return task;
  }

  async create(
    projectId: string,
    dto: CreateTaskDto,
    userId: string,
    userRole: UserRole,
  ): Promise<Task> {
    await this.verifyProjectAccess(projectId, userId, userRole);

    const task = this.taskRepo.create({ ...dto, projectId });
    return this.taskRepo.save(task);
  }

  async update(
    projectId: string,
    taskId: string,
    dto: UpdateTaskDto,
    userId: string,
    userRole: UserRole,
  ): Promise<Task> {
    const task = await this.findOne(projectId, taskId, userId, userRole);
    Object.assign(task, dto);
    return this.taskRepo.save(task);
  }

  async remove(
    projectId: string,
    taskId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<void> {
    const task = await this.findOne(projectId, taskId, userId, userRole);
    await this.taskRepo.remove(task);
  }
}

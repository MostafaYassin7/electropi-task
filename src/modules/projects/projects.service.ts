import { Repository } from 'typeorm';
import { AppDataSource } from '../../config/database';
import { AppError } from '../../common/utils/appError';
import { UserRole } from '../auth/auth.types';
import { Project } from './project.entity';
import { CreateProjectDto, UpdateProjectDto, ProjectQueryDto } from './projects.dto';

// Allowlist prevents ORDER BY injection
const QB_SORT_MAP: Record<string, string> = {
  title:     'project.title',
  status:    'project.status',
  createdAt: 'project.createdAt',
  updatedAt: 'project.updatedAt',
};

export class ProjectsService {
  private get repo(): Repository<Project> {
    return AppDataSource.getRepository(Project);
  }

  async findAll(
    query: ProjectQueryDto,
    userId: string,
    userRole: UserRole
  ): Promise<{ data: Project[]; total: number }> {
    const { page, limit, status, ownerId, sortBy, order } = query;

    const qb = this.repo
      .createQueryBuilder('project')
      .leftJoinAndSelect('project.owner', 'owner');

    // Scope: non-admins see only their own projects
    if (userRole !== UserRole.ADMIN) {
      qb.where('project.ownerId = :userId', { userId });
    } else if (ownerId) {
      qb.where('project.ownerId = :ownerId', { ownerId });
    }

    if (status) {
      qb.andWhere('project.status = :status', { status });
    }

    const column    = QB_SORT_MAP[sortBy] ?? 'project.createdAt';
    const direction = order.toUpperCase() as 'ASC' | 'DESC';

    const [data, total] = await qb
      .orderBy(column, direction)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { data, total };
  }

  async findOne(id: string, userId: string, userRole: UserRole): Promise<Project> {
    const project = await this.repo.findOne({ where: { id }, relations: ['owner'] });

    if (!project) throw new AppError('Project not found', 404);
    if (userRole !== UserRole.ADMIN && project.ownerId !== userId) {
      throw new AppError('Access denied', 403);
    }

    return project;
  }

  async create(dto: CreateProjectDto, userId: string): Promise<Project> {
    const project = this.repo.create({ ...dto, ownerId: userId });
    return this.repo.save(project);
  }

  async update(
    id: string,
    dto: UpdateProjectDto,
    userId: string,
    userRole: UserRole
  ): Promise<Project> {
    const project = await this.findOne(id, userId, userRole);
    Object.assign(project, dto);
    return this.repo.save(project);
  }

  async remove(id: string, userId: string, userRole: UserRole): Promise<void> {
    const project = await this.findOne(id, userId, userRole);
    // Tasks are cascade-deleted by the FK constraint (ON DELETE CASCADE)
    await this.repo.remove(project);
  }
}

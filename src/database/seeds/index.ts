import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import { AppDataSource } from '../../config/database';
import { User } from '../../modules/auth/user.entity';
import { Project } from '../../modules/projects/project.entity';
import { Task } from '../../modules/tasks/task.entity';
import { UserRole } from '../../modules/auth/auth.types';
import { ProjectStatus } from '../../modules/projects/projects.types';
import { TaskStatus, TaskPriority } from '../../modules/tasks/tasks.types';

const seed = async (): Promise<void> => {
  await AppDataSource.initialize();
  console.log('Database connected — running seed...');

  const userRepo    = AppDataSource.getRepository(User);
  const projectRepo = AppDataSource.getRepository(Project);
  const taskRepo    = AppDataSource.getRepository(Task);

  // ── 1. Admin user ──────────────────────────────────────────────────────────
  let admin = await userRepo.findOne({ where: { email: 'admin@electropi.dev' } });
  if (!admin) {
    admin = userRepo.create({
      name:     'Admin User',
      email:    'admin@electropi.dev',
      password: await bcrypt.hash('Admin@123', 12),
      role:     UserRole.ADMIN,
    });
    await userRepo.save(admin);
    console.log('  ✓ Admin user created  →  admin@electropi.dev / Admin@123');
  } else {
    console.log('  – Admin user already exists, skipping.');
  }

  // ── 2. Projects ────────────────────────────────────────────────────────────
  let [project1, project2] = await Promise.all([
    projectRepo.findOne({ where: { title: 'ElectroPi Core Platform' } }),
    projectRepo.findOne({ where: { title: 'IoT Sensor Dashboard' } }),
  ]);

  if (!project1) {
    project1 = await projectRepo.save(
      projectRepo.create({
        title:       'ElectroPi Core Platform',
        description: 'Main platform powering the ElectroPi ecosystem — APIs, auth, and device management.',
        status:      ProjectStatus.ACTIVE,
        ownerId:     admin.id,
      })
    );
    console.log('  ✓ Project 1 created  →  ElectroPi Core Platform');
  } else {
    console.log('  – Project 1 already exists, skipping.');
  }

  if (!project2) {
    project2 = await projectRepo.save(
      projectRepo.create({
        title:       'IoT Sensor Dashboard',
        description: 'Real-time dashboard for visualising data streams from IoT sensors.',
        status:      ProjectStatus.ACTIVE,
        ownerId:     admin.id,
      })
    );
    console.log('  ✓ Project 2 created  →  IoT Sensor Dashboard');
  } else {
    console.log('  – Project 2 already exists, skipping.');
  }

  // ── 3. Tasks ───────────────────────────────────────────────────────────────
  const taskDefs = [
    // Project 1 — ElectroPi Core Platform
    {
      title:       'Set up JWT authentication',
      description: 'Implement register / login endpoints and protect routes with JWT middleware.',
      status:      TaskStatus.DONE,
      priority:    TaskPriority.HIGH,
      projectId:   project1.id,
      dueDate:     new Date('2026-06-10'),
    },
    {
      title:       'Design PostgreSQL schema',
      description: 'Create TypeORM entities and migration files for users, projects, and tasks.',
      status:      TaskStatus.DONE,
      priority:    TaskPriority.HIGH,
      projectId:   project1.id,
      dueDate:     new Date('2026-06-15'),
    },
    {
      title:       'Integrate Swagger / OpenAPI docs',
      description: 'Add JSDoc annotations to all route files and expose /api-docs endpoint.',
      status:      TaskStatus.IN_PROGRESS,
      priority:    TaskPriority.MEDIUM,
      projectId:   project1.id,
      dueDate:     new Date('2026-06-30'),
    },
    // Project 2 — IoT Sensor Dashboard
    {
      title:       'Build WebSocket event pipeline',
      description: 'Stream live sensor readings to connected browser clients via Socket.io.',
      status:      TaskStatus.PENDING,
      priority:    TaskPriority.HIGH,
      projectId:   project2.id,
      dueDate:     new Date('2026-07-15'),
    },
    {
      title:       'Create time-series chart components',
      description: 'Render temperature, humidity, and voltage readings with Chart.js.',
      status:      TaskStatus.PENDING,
      priority:    TaskPriority.LOW,
      projectId:   project2.id,
      dueDate:     new Date('2026-07-31'),
    },
  ];

  let created = 0;
  for (const def of taskDefs) {
    const exists = await taskRepo.findOne({ where: { title: def.title, projectId: def.projectId } });
    if (!exists) {
      await taskRepo.save(taskRepo.create(def));
      created++;
    }
  }
  console.log(`  ✓ ${created} task(s) created  (${taskDefs.length - created} already existed)`);

  await AppDataSource.destroy();
  console.log('\nSeed complete.');
};

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

import 'reflect-metadata';
import path from 'path';
import { DataSource } from 'typeorm';
import { env } from './env';
import { User } from '../modules/auth/user.entity';
import { Project } from '../modules/projects/project.entity';
import { Task } from '../modules/tasks/task.entity';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASS,
  database: env.DB_NAME,
  synchronize: env.NODE_ENV === 'development',
  logging: env.NODE_ENV === 'development',
  entities: [User, Project, Task],
  migrations: [path.join(__dirname, '../database/migrations/*.{ts,js}')],
  subscribers: [],
});

export const connectDatabase = async (): Promise<void> => {
  await AppDataSource.initialize();
  console.log('Database connected successfully');
};

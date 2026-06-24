import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Repository } from 'typeorm';
import { AppDataSource } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../common/utils/appError';
import { User } from './user.entity';
import { RegisterDto, LoginDto } from './auth.dto';
import { JwtPayload, UserRole } from './auth.types';

export type SafeUser = Omit<User, 'password' | 'projects' | 'tasks'>;

export class AuthService {
  private get repo(): Repository<User> {
    return AppDataSource.getRepository(User);
  }

  async register(dto: RegisterDto): Promise<{ user: SafeUser; token: string }> {
    const existing = await this.repo.findOne({ where: { email: dto.email } });
    if (existing) throw new AppError('Email already registered', 409);

    const hashed = await bcrypt.hash(dto.password, 12);
    const user = this.repo.create({ name: dto.name, email: dto.email, password: hashed, role: UserRole.MEMBER });
    await this.repo.save(user);

    return { user: this.strip(user), token: this.sign(user) };
  }

  async login(dto: LoginDto): Promise<{ user: SafeUser; token: string }> {
    // Explicitly select password — it's excluded by default (select: false on entity)
    const user = await this.repo.findOne({
      where: { email: dto.email },
      select: { id: true, name: true, email: true, password: true, role: true, createdAt: true, updatedAt: true },
    });

    // Identical message for "not found" and "wrong password" — prevents user enumeration
    if (!user) throw new AppError('Invalid email or password', 401);

    const valid = await bcrypt.compare(dto.password, user.password);
    if (!valid) throw new AppError('Invalid email or password', 401);

    return { user: this.strip(user), token: this.sign(user) };
  }

  async getMe(userId: string): Promise<SafeUser> {
    const user = await this.repo.findOne({ where: { id: userId } });
    if (!user) throw new AppError('User not found', 404);
    return this.strip(user);
  }

  private strip(user: User): SafeUser {
    const { password: _pw, projects: _p, tasks: _t, ...safe } = user as User & {
      password: string;
      projects: unknown;
      tasks: unknown;
    };
    return safe as SafeUser;
  }

  private sign(user: User): string {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    // Cast needed: @types/jsonwebtoken expects branded StringValue from ms, not plain string
    return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
  }
}

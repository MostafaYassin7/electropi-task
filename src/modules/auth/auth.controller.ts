import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterSchema, LoginSchema } from './auth.dto';
import { sendSuccess, sendCreated } from '../../common/utils/response.util';
import { AppError } from '../../common/utils/appError';

const service = new AuthService();

export const register = async (req: Request, res: Response): Promise<void> => {
  const dto = RegisterSchema.parse(req.body);
  const result = await service.register(dto);
  sendCreated(res, result, 'User registered successfully');
};

export const login = async (req: Request, res: Response): Promise<void> => {
  const dto = LoginSchema.parse(req.body);
  const result = await service.login(dto);
  sendSuccess(res, result, 'Login successful');
};

export const getMe = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) throw new AppError('Authentication required', 401);
  const user = await service.getMe(req.user.id);
  sendSuccess(res, user, 'Profile retrieved');
};

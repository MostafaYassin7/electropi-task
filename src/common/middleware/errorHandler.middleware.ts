import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { QueryFailedError } from 'typeorm';
import { AppError } from '../utils/appError';
import { env } from '../../config/env';

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof QueryFailedError) {
    const pg = (err as any).driverError;
    if (pg?.code === '23505') {
      res.status(409).json({ success: false, message: 'Resource already exists' });
      return;
    }
    if (pg?.code === '23503') {
      res.status(400).json({ success: false, message: 'Referenced resource does not exist' });
      return;
    }
  }

  if (err instanceof AppError) {
    const body: Record<string, unknown> = { success: false, message: err.message };
    if (env.NODE_ENV === 'development') body.stack = err.stack;
    res.status(err.statusCode).json(body);
    return;
  }

  console.error('Unhandled error:', err);
  const body: Record<string, unknown> = {
    success: false,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  };
  if (env.NODE_ENV === 'development') body.stack = err.stack;
  res.status(500).json(body);
};

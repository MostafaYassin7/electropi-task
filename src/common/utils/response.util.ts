import { Response } from 'express';

export interface Meta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  meta?: Meta;
}

export const sendSuccess = <T>(
  res: Response,
  data: T,
  message = 'Success',
  statusCode = 200,
  meta?: Meta
): void => {
  const body: ApiResponse<T> = { success: true, message, data };
  if (meta) body.meta = meta;
  res.status(statusCode).json(body);
};

export const sendCreated = <T>(res: Response, data: T, message = 'Created successfully'): void => {
  sendSuccess(res, data, message, 201);
};

export const sendNoContent = (res: Response): void => {
  res.status(204).send();
};

export const buildMeta = (page: number, limit: number, total: number): Meta => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

/** @deprecated use buildMeta */
export const buildPagination = buildMeta;

/** @deprecated use Meta */
export type PaginationMeta = Meta;

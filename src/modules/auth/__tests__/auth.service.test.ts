import { AuthService } from '../auth.service';
import { AppDataSource } from '../../../config/database';
import { AppError } from '../../../common/utils/appError';

const mockRepo = {
  findOne: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
};

jest.mock('../../../config/database', () => ({
  AppDataSource: {
    getRepository: jest.fn(() => mockRepo),
  },
}));

jest.mock('../../../config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret',
    JWT_EXPIRES_IN: '7d',
    NODE_ENV: 'test',
  },
}));

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    service = new AuthService();
    jest.clearAllMocks();
  });

  describe('register', () => {
    it('throws 409 when email is already taken', async () => {
      mockRepo.findOne.mockResolvedValue({ id: '1', email: 'test@example.com' });

      await expect(
        service.register({ name: 'Test', email: 'test@example.com', password: 'Secret123' })
      ).rejects.toThrow(AppError);

      await expect(
        service.register({ name: 'Test', email: 'test@example.com', password: 'Secret123' })
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('creates a user and returns a token when email is free', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      mockRepo.create.mockReturnValue({
        id: 'uuid-1',
        email: 'new@example.com',
        name: 'New User',
        role: 'user',
        password: 'hashed',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockRepo.save.mockResolvedValue(undefined);

      const result = await service.register({
        name: 'New User',
        email: 'new@example.com',
        password: 'Secret123',
      });

      expect(result).toHaveProperty('token');
      expect(result.user).not.toHaveProperty('password');
      expect(mockRepo.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('login', () => {
    it('throws 401 when user is not found', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'any' })
      ).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('getMe', () => {
    it('throws 404 when user does not exist', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(service.getMe('non-existent-id')).rejects.toMatchObject({ statusCode: 404 });
    });

    it('returns the user when found', async () => {
      const user = { id: 'uuid-1', email: 'a@b.com', name: 'A' };
      mockRepo.findOne.mockResolvedValue(user);

      const result = await service.getMe('uuid-1');
      expect(result).toEqual(user);
    });
  });
});

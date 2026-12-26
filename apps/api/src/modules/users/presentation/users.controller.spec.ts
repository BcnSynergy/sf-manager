import {
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { CreateUserUseCase } from '../application/use-cases/create-user.use-case';
import { DeactivateUserUseCase } from '../application/use-cases/deactivate-user.use-case';
import { ListDeactivatedUsersUseCase } from '../application/use-cases/list-deactivated-users.use-case';
import { ListUsersUseCase } from '../application/use-cases/list-users.use-case';
import { UpdateUserUseCase } from '../application/use-cases/update-user.use-case';
import { EmailAlreadyInUseError } from '../domain/errors/email-already-in-use.error';
import { InvalidMaintenanceCompanyAssignmentError } from '../domain/errors/invalid-maintenance-company-assignment.error';
import { InvalidManagerCapabilityAssignmentError } from '../domain/errors/invalid-manager-capability-assignment.error';
import { LastSystemAdminError } from '../domain/errors/last-system-admin.error';
import { MaintenanceCompanyNotFoundError } from '../domain/errors/maintenance-company-not-found.error';
import { TransactionConflictError } from '../domain/errors/transaction-conflict.error';
import { UserNotFoundError } from '../domain/errors/user-not-found.error';
import { WeakPasswordError } from '../domain/errors/weak-password.error';
import { MANAGER_CAPABILITIES } from '../domain/manager-capability';
import { fullNameSchema, passwordSchema } from '@sf-manager/validation';
import { UsersController } from './users.controller';

describe('UsersController', () => {
  const createUserUseCase = { execute: jest.fn() };
  const listUsersUseCase = { execute: jest.fn() };
  const listDeactivatedUsersUseCase = { execute: jest.fn() };
  const updateUserUseCase = { execute: jest.fn() };
  const deactivateUserUseCase = { execute: jest.fn() };

  let controller: UsersController;
  let module: TestingModule;

  beforeEach(async () => {
    jest.clearAllMocks();
    module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: CreateUserUseCase, useValue: createUserUseCase },
        { provide: ListUsersUseCase, useValue: listUsersUseCase },
        {
          provide: ListDeactivatedUsersUseCase,
          useValue: listDeactivatedUsersUseCase,
        },
        { provide: UpdateUserUseCase, useValue: updateUserUseCase },
        { provide: DeactivateUserUseCase, useValue: deactivateUserUseCase },
      ],
    }).compile();

    controller = module.get(UsersController);
  });

  describe('create', () => {
    it('delegates to CreateUserUseCase and returns its result', async () => {
      createUserUseCase.execute.mockResolvedValue({
        id: 'user-1',
        email: 'new@example.com',
        fullName: 'Ada Lovelace',
        role: 'MANAGER',
      });

      const result = await controller.create({
        fullName: 'Ada Lovelace',
        email: 'new@example.com',
        password: 'Str0ngPassw0rd',
        role: 'MANAGER',
      });

      expect(createUserUseCase.execute).toHaveBeenCalledWith({
        fullName: 'Ada Lovelace',
        email: 'new@example.com',
        password: 'Str0ngPassw0rd',
        role: 'MANAGER',
      });
      expect(result).toEqual({
        id: 'user-1',
        email: 'new@example.com',
        fullName: 'Ada Lovelace',
        role: 'MANAGER',
      });
    });

    it('maps WeakPasswordError to 400', async () => {
      createUserUseCase.execute.mockRejectedValue(new WeakPasswordError());

      await expect(
        controller.create({
          fullName: 'Test User',
          email: 'new@example.com',
          password: 'weak',
          role: 'MANAGER',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('maps EmailAlreadyInUseError to 409', async () => {
      createUserUseCase.execute.mockRejectedValue(new EmailAlreadyInUseError());

      await expect(
        controller.create({
          fullName: 'Test User',
          email: 'taken@example.com',
          password: 'Str0ngPassw0rd',
          role: 'MANAGER',
        }),
      ).rejects.toThrow(HttpException);
    });

    it('maps EmailAlreadyInUseError to a 409 body with code EMAIL_ALREADY_IN_USE', async () => {
      const domainError = new EmailAlreadyInUseError();
      createUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .create({
          fullName: 'Test User',
          email: 'taken@example.com',
          password: 'Str0ngPassw0rd',
          role: 'MANAGER',
        })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: domainError.message,
        code: 'EMAIL_ALREADY_IN_USE',
      });
    });

    it('maps a REQUIRED InvalidMaintenanceCompanyAssignmentError to a 400 body with code MAINTENANCE_COMPANY_REQUIRED', async () => {
      const domainError = new InvalidMaintenanceCompanyAssignmentError(
        'MAINTENANCE_TECHNICIAN',
        null,
      );
      createUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .create({
          fullName: 'Test User',
          email: 'tech@example.com',
          password: 'Str0ngPassw0rd',
          role: 'MAINTENANCE_TECHNICIAN',
        })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_REQUIRED',
      });
    });

    it('maps a NOT_ALLOWED InvalidMaintenanceCompanyAssignmentError to a 400 body with code MAINTENANCE_COMPANY_NOT_ALLOWED', async () => {
      const domainError = new InvalidMaintenanceCompanyAssignmentError(
        'MANAGER',
        'company-1',
      );
      createUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .create({
          fullName: 'Test User',
          email: 'manager@example.com',
          password: 'Str0ngPassw0rd',
          role: 'MANAGER',
          maintenanceCompanyId: 'company-1',
        })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      });
    });

    it('maps MaintenanceCompanyNotFoundError to a 400 body with code MAINTENANCE_COMPANY_NOT_FOUND', async () => {
      const domainError = new MaintenanceCompanyNotFoundError();
      createUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .create({
          fullName: 'Test User',
          email: 'tech@example.com',
          password: 'Str0ngPassw0rd',
          role: 'MAINTENANCE_TECHNICIAN',
          maintenanceCompanyId: 'ghost',
        })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_NOT_FOUND',
      });
    });
  });

  describe('list', () => {
    it('delegates to ListUsersUseCase and returns its result', async () => {
      listUsersUseCase.execute.mockResolvedValue([
        { id: 'user-1', email: 'a@example.com', role: 'SYSTEM_ADMIN' },
      ]);

      const result = await controller.list();

      expect(listUsersUseCase.execute).toHaveBeenCalledWith();
      expect(result).toEqual([
        { id: 'user-1', email: 'a@example.com', role: 'SYSTEM_ADMIN' },
      ]);
    });
  });

  describe('update', () => {
    it('delegates to UpdateUserUseCase with the id merged into the body', async () => {
      updateUserUseCase.execute.mockResolvedValue({
        id: 'user-1',
        email: 'updated@example.com',
        role: 'MANAGER',
      });

      const result = await controller.update('user-1', {
        email: 'updated@example.com',
      });

      expect(updateUserUseCase.execute).toHaveBeenCalledWith({
        id: 'user-1',
        email: 'updated@example.com',
      });
      expect(result).toEqual({
        id: 'user-1',
        email: 'updated@example.com',
        role: 'MANAGER',
      });
    });

    it('maps UserNotFoundError to 404', async () => {
      updateUserUseCase.execute.mockRejectedValue(new UserNotFoundError());

      await expect(
        controller.update('missing-id', { email: 'x@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('maps LastSystemAdminError to 409', async () => {
      updateUserUseCase.execute.mockRejectedValue(new LastSystemAdminError());

      await expect(
        controller.update('last-admin', { role: 'MANAGER' }),
      ).rejects.toThrow(HttpException);
    });

    it('maps LastSystemAdminError to a 409 body with code LAST_SYSTEM_ADMIN', async () => {
      const domainError = new LastSystemAdminError();
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('last-admin', { role: 'MANAGER' })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: domainError.message,
        code: 'LAST_SYSTEM_ADMIN',
      });
    });

    it('maps TransactionConflictError to 409', async () => {
      updateUserUseCase.execute.mockRejectedValue(
        new TransactionConflictError(),
      );

      await expect(
        controller.update('user-1', { role: 'MANAGER' }),
      ).rejects.toThrow(HttpException);
    });

    it('maps TransactionConflictError to a 409 body with code TRANSACTION_CONFLICT', async () => {
      const domainError = new TransactionConflictError();
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('user-1', { role: 'MANAGER' })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: domainError.message,
        code: 'TRANSACTION_CONFLICT',
      });
    });

    it('maps a REQUIRED InvalidMaintenanceCompanyAssignmentError to a 400 body with code MAINTENANCE_COMPANY_REQUIRED', async () => {
      const domainError = new InvalidMaintenanceCompanyAssignmentError(
        'MAINTENANCE_TECHNICIAN',
        null,
      );
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('grandfathered-1', { email: 'renamed@example.com' })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_REQUIRED',
      });
    });

    it('maps a NOT_ALLOWED InvalidMaintenanceCompanyAssignmentError to a 400 body with code MAINTENANCE_COMPANY_NOT_ALLOWED', async () => {
      const domainError = new InvalidMaintenanceCompanyAssignmentError(
        'COMMUNITY_REPRESENTATIVE',
        'company-1',
      );
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('user-1', {
          role: 'COMMUNITY_REPRESENTATIVE',
          maintenanceCompanyId: 'company-1',
        })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      });
    });

    it('maps MaintenanceCompanyNotFoundError to a 400 body with code MAINTENANCE_COMPANY_NOT_FOUND', async () => {
      const domainError = new MaintenanceCompanyNotFoundError();
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('tech-1', { maintenanceCompanyId: 'ghost' })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MAINTENANCE_COMPANY_NOT_FOUND',
      });
    });

    // review-history-manager-capability/design.md File Changes: without
    // this mapping, the non-payload-decidable case (capability set with no
    // `role` in the payload) would surface as an unmapped 500.
    it('maps InvalidManagerCapabilityAssignmentError to a 400 body with code MANAGER_CAPABILITIES_NOT_ALLOWED', async () => {
      const domainError = new InvalidManagerCapabilityAssignmentError(
        'SYSTEM_ADMIN',
      );
      updateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .update('admin-1', { managerCapabilities: ['VIEW_ALL_REVIEWS'] })
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: domainError.message,
        code: 'MANAGER_CAPABILITIES_NOT_ALLOWED',
      });
    });
  });

  describe('deactivate', () => {
    it('delegates to DeactivateUserUseCase with the id', async () => {
      deactivateUserUseCase.execute.mockResolvedValue(undefined);

      const result = await controller.deactivate('user-1');

      expect(deactivateUserUseCase.execute).toHaveBeenCalledWith('user-1');
      expect(result).toBeUndefined();
    });

    it('maps UserNotFoundError to 404', async () => {
      deactivateUserUseCase.execute.mockRejectedValue(new UserNotFoundError());

      await expect(controller.deactivate('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('maps LastSystemAdminError to 409', async () => {
      deactivateUserUseCase.execute.mockRejectedValue(
        new LastSystemAdminError(),
      );

      await expect(controller.deactivate('last-admin')).rejects.toThrow(
        HttpException,
      );
    });

    it('maps LastSystemAdminError to a 409 body with code LAST_SYSTEM_ADMIN', async () => {
      const domainError = new LastSystemAdminError();
      deactivateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .deactivate('last-admin')
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: domainError.message,
        code: 'LAST_SYSTEM_ADMIN',
      });
    });

    it('maps TransactionConflictError to 409', async () => {
      deactivateUserUseCase.execute.mockRejectedValue(
        new TransactionConflictError(),
      );

      await expect(controller.deactivate('user-1')).rejects.toThrow(
        HttpException,
      );
    });

    it('maps TransactionConflictError to a 409 body with code TRANSACTION_CONFLICT', async () => {
      const domainError = new TransactionConflictError();
      deactivateUserUseCase.execute.mockRejectedValue(domainError);

      const response = await controller
        .deactivate('user-1')
        .catch((error: HttpException) => error);

      expect(response).toBeInstanceOf(HttpException);
      expect((response as HttpException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: domainError.message,
        code: 'TRANSACTION_CONFLICT',
      });
    });
  });

  // EN-45: the OpenAPI schema lists the manager capabilities from
  // MANAGER_CAPABILITIES, so a new ManagerCapability cannot leave it stale.
  describe('OpenAPI schema', () => {
    type Schema = {
      properties?: Record<string, { items?: { enum?: unknown[] } }>;
    };

    it('lists MANAGER_CAPABILITIES for managerCapabilities in the update body and the user response', async () => {
      const app = module.createNestApplication();
      await app.init();
      let document: OpenAPIObject;
      try {
        document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder().build(),
        );
      } finally {
        await app.close();
      }
      const patchBody = document.paths['/users/{id}']?.patch?.requestBody as
        { content: Record<string, { schema: Schema }> } | undefined;
      const responseSchema = document.components?.schemas?.[
        'UserResponseDto'
      ] as Schema | undefined;

      expect(
        patchBody?.content['application/json'].schema.properties
          ?.managerCapabilities?.items?.enum,
      ).toEqual([...MANAGER_CAPABILITIES]);
      expect(
        responseSchema?.properties?.managerCapabilities?.items?.enum,
      ).toEqual([...MANAGER_CAPABILITIES]);
    });

    // EN-291: the documented limits are the ones the shared schemas enforce.
    it('documents the full name and password limits the shared schemas enforce', async () => {
      const app = module.createNestApplication();
      await app.init();
      let document: OpenAPIObject;
      try {
        document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder().build(),
        );
      } finally {
        await app.close();
      }
      type Limits = Record<string, { minLength?: number; maxLength?: number }>;
      const bodyProperties = (method: 'post' | 'patch', path: string) =>
        (
          document.paths[path]?.[method]?.requestBody as
            | { content: Record<string, { schema: { properties?: Limits } }> }
            | undefined
        )?.content['application/json'].schema.properties ?? {};
      const createBody = bodyProperties('post', '/users');
      const updateBody = bodyProperties('patch', '/users/{id}');

      for (const body of [createBody, updateBody]) {
        const max = body.fullName?.maxLength ?? 0;
        expect(fullNameSchema.safeParse('a'.repeat(max)).success).toBe(true);
        expect(fullNameSchema.safeParse('a'.repeat(max + 1)).success).toBe(
          false,
        );
      }
      const min = createBody.password?.minLength ?? 0;
      expect(passwordSchema.safeParse(`a1${'b'.repeat(min - 2)}`).success).toBe(
        true,
      );
      expect(passwordSchema.safeParse(`a1${'b'.repeat(min - 3)}`).success).toBe(
        false,
      );
    });
  });
});

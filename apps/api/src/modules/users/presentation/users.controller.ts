import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createUserSchema,
  FULL_NAME_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  updateUserSchema,
} from '@sf-manager/validation';
import { RequirePermission } from '../../../shared/presentation/decorators/require-permission.decorator';
import { buildCodedError } from '../../../shared/presentation/http/coded-error';
import { uuidParamPipe } from '../../../shared/presentation/http/uuid-param.pipe';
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
import type { UserErrorCode } from '@sf-manager/api-contracts';
import type { CreateUserRequestDto } from './dto/create-user-request.dto';
import type { UpdateUserRequestDto } from './dto/update-user-request.dto';
import { DeactivatedUserResponseDto } from './dto/deactivated-user-response.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UserCodedZodValidationPipe } from './pipes/user-coded-zod-validation.pipe';

const ROLE_ENUM = [
  'SYSTEM_ADMIN',
  'MANAGER',
  'MAINTENANCE_COMPANY_MANAGER',
  'MAINTENANCE_TECHNICIAN',
  'COMMUNITY_REPRESENTATIVE',
];

// design.md Data Flow: every route sits behind AuthenticatedGuard (401 on no
// session) then PermissionsGuard (403 unless the caller's role has the
// route's @RequirePermission), both wired globally by AuthModule (PR 3) —
// this controller only declares the required permission per route
// (authorization spec "Permission Check on Protected Endpoints"). Domain
// errors thrown by the use cases are mapped to HTTP responses here, never
// leaked as raw 500s (ADR-013: presentation never imports @prisma/client).
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly listUsersUseCase: ListUsersUseCase,
    private readonly listDeactivatedUsersUseCase: ListDeactivatedUsersUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly deactivateUserUseCase: DeactivateUserUseCase,
  ) {}

  @Post()
  @RequirePermission('user:create')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'fullName', 'password', 'role'],
      properties: {
        email: { type: 'string', format: 'email' },
        // EN-291: the limits come from the shared schemas, never repeated here.
        fullName: {
          type: 'string',
          minLength: 1,
          maxLength: FULL_NAME_MAX_LENGTH,
        },
        password: { type: 'string', minLength: PASSWORD_MIN_LENGTH },
        role: { type: 'string', enum: ROLE_ENUM },
        maintenanceCompanyId: {
          type: 'string',
          description:
            'Required iff role is MAINTENANCE_COMPANY_MANAGER or MAINTENANCE_TECHNICIAN; must be absent otherwise.',
        },
      },
    },
  })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:create.' })
  @ApiConflictResponse({
    description:
      'Email already in use. Body carries code: EMAIL_ALREADY_IN_USE.',
  })
  @ApiBadRequestResponse({
    description:
      'Maintenance-company assignment invalid (code: MAINTENANCE_COMPANY_REQUIRED ' +
      'or MAINTENANCE_COMPANY_NOT_ALLOWED) or the referenced company is ' +
      'missing/soft-deleted (code: MAINTENANCE_COMPANY_NOT_FOUND).',
  })
  async create(
    @Body(new UserCodedZodValidationPipe(createUserSchema))
    body: CreateUserRequestDto,
  ): Promise<UserResponseDto> {
    try {
      return await this.createUserUseCase.execute(body);
    } catch (error) {
      if (error instanceof WeakPasswordError) {
        throw new BadRequestException(error.message);
      }
      if (error instanceof EmailAlreadyInUseError) {
        throw buildCodedError(
          HttpStatus.CONFLICT,
          error.message,
          'EMAIL_ALREADY_IN_USE',
        );
      }
      throw this.mapMaintenanceCompanyError(error) ?? error;
    }
  }

  @Get()
  @RequirePermission('user:read')
  @ApiOkResponse({ type: UserResponseDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:read.' })
  async list(): Promise<UserResponseDto[]> {
    return this.listUsersUseCase.execute();
  }

  @Get('deactivated')
  @RequirePermission('user:read')
  @ApiOkResponse({ type: DeactivatedUserResponseDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:read.' })
  async listDeactivated(): Promise<DeactivatedUserResponseDto[]> {
    return this.listDeactivatedUsersUseCase.execute();
  }

  @Patch(':id')
  @RequirePermission('user:update')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        email: { type: 'string', format: 'email' },
        // EN-291: the limits come from the shared schemas, never repeated here.
        fullName: {
          type: 'string',
          minLength: 1,
          maxLength: FULL_NAME_MAX_LENGTH,
        },
        role: { type: 'string', enum: ROLE_ENUM },
        maintenanceCompanyId: {
          type: 'string',
          description:
            'Present iff this request assigns/reassigns a maintenance ' +
            'company; the resulting role/company pair is always validated, ' +
            'even when this field is absent (spec.md "Grandfathered ' +
            'Maintenance-Role Users").',
        },
        managerCapabilities: {
          type: 'array',
          items: { type: 'string', enum: [...MANAGER_CAPABILITIES] },
          description:
            'Present iff this request grants/revokes a manager capability. ' +
            'Absent leaves the value unchanged; an explicit empty array is ' +
            'always a legal revoke; a non-empty array is legal only when ' +
            'the resulting role is MANAGER (review-history-manager-capability/' +
            'design.md Decision 6). A role change away from MANAGER clears ' +
            'this field server-side regardless of payload shape.',
        },
      },
    },
  })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:update.' })
  @ApiBadRequestResponse({
    description:
      'id is not a well-formed UUID (code: INVALID_USER_ID); or the ' +
      'maintenance-company assignment is invalid (code: ' +
      'MAINTENANCE_COMPANY_REQUIRED or MAINTENANCE_COMPANY_NOT_ALLOWED), ' +
      'the referenced company is missing/soft-deleted (code: ' +
      'MAINTENANCE_COMPANY_NOT_FOUND), or a managerCapabilities grant was ' +
      'requested for a non-MANAGER resulting role (code: ' +
      'MANAGER_CAPABILITIES_NOT_ALLOWED).',
  })
  @ApiNotFoundResponse({ description: 'User not found.' })
  @ApiConflictResponse({
    description:
      'Would leave zero active SYSTEM_ADMIN users (code: LAST_SYSTEM_ADMIN), ' +
      'or a concurrent conflicting update occurred (code: TRANSACTION_CONFLICT).',
  })
  async update(
    @Param('id', uuidParamPipe('INVALID_USER_ID', 'Malformed user id.'))
    id: string,
    @Body(new UserCodedZodValidationPipe(updateUserSchema))
    body: UpdateUserRequestDto,
  ): Promise<UserResponseDto> {
    try {
      return await this.updateUserUseCase.execute({ id, ...body });
    } catch (error) {
      throw this.mapMutationError(error);
    }
  }

  @Delete(':id')
  @RequirePermission('user:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'User deactivated.' })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:delete.' })
  @ApiBadRequestResponse({
    description:
      'id is not a well-formed UUID. Body carries code: INVALID_USER_ID.',
  })
  @ApiNotFoundResponse({ description: 'User not found.' })
  @ApiConflictResponse({
    description:
      'Would leave zero active SYSTEM_ADMIN users (code: LAST_SYSTEM_ADMIN), ' +
      'or a concurrent conflicting update occurred (code: TRANSACTION_CONFLICT).',
  })
  async deactivate(
    @Param('id', uuidParamPipe('INVALID_USER_ID', 'Malformed user id.'))
    id: string,
  ): Promise<void> {
    try {
      await this.deactivateUserUseCase.execute(id);
    } catch (error) {
      throw this.mapMutationError(error);
    }
  }

  // Shared by update() and deactivate() — both mutate an existing user
  // looked up by id and both run the same Last-Admin Lockout /
  // SERIALIZABLE-conflict path (design.md Decision 3, Data Flow).
  //
  // maintenance-company design.md Decision 1/5: the three
  // MAINTENANCE_COMPANY_* 400 causes are only reachable through update()
  // (UpdateUserUseCase) — deactivate() never touches role/company, so this
  // branch is simply unreached for that call site, not dead code.
  private mapMutationError(error: unknown): unknown {
    if (error instanceof UserNotFoundError) {
      return new NotFoundException(error.message);
    }
    if (error instanceof LastSystemAdminError) {
      return buildCodedError(
        HttpStatus.CONFLICT,
        error.message,
        'LAST_SYSTEM_ADMIN',
      );
    }
    if (error instanceof TransactionConflictError) {
      return buildCodedError(
        HttpStatus.CONFLICT,
        error.message,
        'TRANSACTION_CONFLICT',
      );
    }
    // review-history-manager-capability/design.md File Changes: without
    // this branch, the non-payload-decidable case (capability set with no
    // `role` in the payload, resulting role non-MANAGER) would surface as
    // an unmapped 500 — the schema's own refinement only catches the
    // payload-decidable shape (role present + non-MANAGER in the same
    // request).
    if (error instanceof InvalidManagerCapabilityAssignmentError) {
      return buildCodedError(
        HttpStatus.BAD_REQUEST,
        error.message,
        'MANAGER_CAPABILITIES_NOT_ALLOWED',
      );
    }
    return this.mapMaintenanceCompanyError(error) ?? error;
  }

  // Shared by create() and mapMutationError() — both may receive the two
  // maintenance-company domain errors (design.md Decision 5). Returns
  // undefined for any other error so callers fall through to their own
  // handling/rethrow. `InvalidMaintenanceCompanyAssignmentError.reason`
  // discriminates the two 400 codes (user-management spec.md "Last-Admin
  // Lockout", MODIFIED — MAINTENANCE_COMPANY_REQUIRED /
  // MAINTENANCE_COMPANY_NOT_ALLOWED).
  private mapMaintenanceCompanyError(error: unknown): unknown {
    if (error instanceof InvalidMaintenanceCompanyAssignmentError) {
      const code: UserErrorCode =
        error.reason === 'REQUIRED'
          ? 'MAINTENANCE_COMPANY_REQUIRED'
          : 'MAINTENANCE_COMPANY_NOT_ALLOWED';
      return buildCodedError(HttpStatus.BAD_REQUEST, error.message, code);
    }
    if (error instanceof MaintenanceCompanyNotFoundError) {
      return buildCodedError(
        HttpStatus.BAD_REQUEST,
        error.message,
        'MAINTENANCE_COMPANY_NOT_FOUND',
      );
    }
    return undefined;
  }
}

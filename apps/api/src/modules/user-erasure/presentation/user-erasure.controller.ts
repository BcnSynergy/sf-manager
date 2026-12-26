import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermission } from '../../../shared/presentation/decorators/require-permission.decorator';
import { buildCodedError } from '../../../shared/presentation/http/coded-error';
import { uuidParamPipe } from '../../../shared/presentation/http/uuid-param.pipe';
import { TransactionConflictError } from '../../users/domain/errors/transaction-conflict.error';
import { UserNotFoundError } from '../../users/domain/errors/user-not-found.error';
import type { UserErrorCode } from '../../users/presentation/user-error-code';
import { EraseUserDataUseCase } from '../application/use-cases/erase-user-data.use-case';

@ApiTags('users')
@Controller('users')
export class UserErasureController {
  constructor(private readonly eraseUserDataUseCase: EraseUserDataUseCase) {}

  @Delete(':id/personal-data')
  @RequirePermission('user:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Personal data erased. This cannot be undone.',
  })
  @ApiUnauthorizedResponse({ description: 'No valid session.' })
  @ApiForbiddenResponse({ description: 'Caller lacks user:delete.' })
  @ApiBadRequestResponse({
    description:
      'id is not a well-formed UUID. Body carries code: INVALID_USER_ID.',
  })
  @ApiNotFoundResponse({
    description:
      'No deactivated user with this id: unknown, still active or already erased.',
  })
  @ApiConflictResponse({
    description:
      'Collided with a concurrent change; nothing was erased (code: TRANSACTION_CONFLICT).',
  })
  async erase(
    @Param('id', uuidParamPipe('INVALID_USER_ID', 'Malformed user id.'))
    id: string,
  ): Promise<void> {
    try {
      await this.eraseUserDataUseCase.execute(id);
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof TransactionConflictError) {
        throw buildCodedError<UserErrorCode>(
          HttpStatus.CONFLICT,
          error.message,
          'TRANSACTION_CONFLICT',
        );
      }
      throw error;
    }
  }
}

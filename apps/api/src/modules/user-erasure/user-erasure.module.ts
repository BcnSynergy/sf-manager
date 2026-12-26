import { Module } from '@nestjs/common';
import { USER_DATA_ERASER } from './application/ports/user-data-eraser.port';
import { EraseUserDataUseCase } from './application/use-cases/erase-user-data.use-case';
import { PrismaUserDataEraser } from './infrastructure/persistence/prisma-user-data-eraser.adapter';
import { UserErasureController } from './presentation/user-erasure.controller';

// TD-63: erases a deactivated user's personal data. Its own module because the
// erasure spans the tables of users, auth, review-session and
// reviewer-signature, and UsersModule imports nothing. PrismaService, CLOCK
// and FILE_STORAGE come from global modules.
@Module({
  controllers: [UserErasureController],
  providers: [
    { provide: USER_DATA_ERASER, useClass: PrismaUserDataEraser },
    EraseUserDataUseCase,
  ],
})
export class UserErasureModule {}

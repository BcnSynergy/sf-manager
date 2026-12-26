import { ApiProperty, PickType } from '@nestjs/swagger';
import { UserResponseDto } from './user-response.dto';

export class DeactivatedUserResponseDto extends PickType(UserResponseDto, [
  'id',
  'email',
  'fullName',
  'role',
]) {
  @ApiProperty({ type: String, format: 'date-time' })
  deactivatedAt!: Date;
}

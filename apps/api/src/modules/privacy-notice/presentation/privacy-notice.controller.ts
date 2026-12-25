import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/presentation/decorators/public.decorator';
import { PRIVACY_NOTICE, type PrivacyNotice } from '../privacy-notice.token';

// TD-62 (spec `privacy-notice`). Like `demo`, a single read with no domain
// behind it, so no application layer. Public: people must be able to read the
// notice before they sign in.
@ApiTags('privacy-notice')
@Controller('privacy-notice')
export class PrivacyNoticeController {
  constructor(@Inject(PRIVACY_NOTICE) private readonly notice: PrivacyNotice) {}

  @Public()
  @Get()
  @ApiOkResponse({
    description:
      'Whether this installation publishes a privacy notice and, if so, its details.',
  })
  read(): PrivacyNotice {
    return this.notice;
  }
}

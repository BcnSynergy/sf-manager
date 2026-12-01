import { ApiProperty } from '@nestjs/swagger';
import type { ReviewFrequency } from '@sf-manager/validation';

// spec.md "Open a Review Session Against a Community and a Specific
// Template" — the response shape for POST /review-sessions. The list item
// below extends it (EN-270): the names are never part of this one.
export class ReviewSessionResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  communityId!: string;

  @ApiProperty()
  templateId!: string;

  @ApiProperty()
  performedById!: string;

  @ApiProperty({ enum: ['draft', 'completed'] })
  status!: string;

  @ApiProperty()
  startedAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  completedAt!: Date | null;
}

// Each item of GET /review-sessions (design.md: no entries/coverage on the
// list shape, mirroring ReviewTemplateListItemResponseDto's precedent).
export class OwnReviewSessionResponseDto extends ReviewSessionResponseDto {
  @ApiProperty({ type: String, nullable: true })
  communityName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  templateName!: string | null;

  @ApiProperty({
    enum: ['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL'],
    nullable: true,
  })
  frequency!: ReviewFrequency | null;
}

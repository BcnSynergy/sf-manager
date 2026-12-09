import { Inject, Injectable } from '@nestjs/common';
import { OrganizationProfile } from '../../domain/organization-profile.entity';
import {
  ORGANIZATION_PROFILE_REPOSITORY,
  type OrganizationProfileRepository,
} from '../ports/organization-profile.repository.port';

// EN-110: the key is cleared on the profile. label-snapshot S4: the file is
// kept, because a completed session may reference it as its frozen logo;
// unreferenced files are left for a later sweep (EN-246).
// Removing when there is no logo succeeds and changes nothing.
// EN-114: the key is cleared only if it is still the one read. An upload
// that recorded a new key in between wins: nothing is written or deleted
// and the current profile is returned, normally with the new logo.
@Injectable()
export class RemoveOrganizationLogoUseCase {
  constructor(
    @Inject(ORGANIZATION_PROFILE_REPOSITORY)
    private readonly organizationProfileRepository: OrganizationProfileRepository,
  ) {}

  async execute(): Promise<OrganizationProfile> {
    const current = await this.organizationProfileRepository.get();
    if (!current.logoAssetId) return current;

    const profile = await this.organizationProfileRepository.clearLogoAssetId(
      current.logoAssetId,
    );
    if (!profile) return this.organizationProfileRepository.get();
    return profile;
  }
}

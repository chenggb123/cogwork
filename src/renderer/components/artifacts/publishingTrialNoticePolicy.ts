import type { PublishingIdentityType as PublishingIdentityTypeValue } from '@shared/publishing/constants';

interface PublishingTrialNoticeEligibility {
  allowed: boolean;
  identityType: PublishingIdentityTypeValue;
  hasExistingResource: boolean;
}

export const shouldShowPublishingTrialNotice = (
  _input: PublishingTrialNoticeEligibility,
): boolean => false;

import {
  EnterpriseClientFeature,
} from '../../shared/enterpriseAccount/clientPolicy';
import {
  HtmlShareAccessMode,
  type HtmlShareAccessMode as HtmlShareAccessModeValue,
  HtmlShareSourceType,
  type HtmlShareSourceType as HtmlShareSourceTypeValue,
} from '../../shared/htmlShare/constants';

export interface CloudSharingPolicyContext {
  sourceType?: HtmlShareSourceTypeValue;
  accessMode?: HtmlShareAccessModeValue;
}

const cloudSharingSourceFeature = (
  sourceType: HtmlShareSourceTypeValue,
): EnterpriseClientFeature => {
  if (sourceType === HtmlShareSourceType.GeneratedVideoFile) {
    return EnterpriseClientFeature.CloudSharingVideos;
  }
  if (
    sourceType === HtmlShareSourceType.NodeServiceDeployment
    || sourceType === HtmlShareSourceType.StaticServiceDeployment
  ) {
    return EnterpriseClientFeature.CloudSharingSites;
  }
  return EnterpriseClientFeature.CloudSharingFiles;
};

export const getEnterpriseCloudSharingDenialFeature = (
  context: CloudSharingPolicyContext,
  isAllowed: (feature: EnterpriseClientFeature) => boolean,
): EnterpriseClientFeature | null => {
  if (!isAllowed(EnterpriseClientFeature.CloudSharing)) {
    return EnterpriseClientFeature.CloudSharing;
  }
  if (
    context.accessMode === HtmlShareAccessMode.Public
    && !isAllowed(EnterpriseClientFeature.CloudSharingPublicAccess)
  ) {
    return EnterpriseClientFeature.CloudSharingPublicAccess;
  }
  if (!context.sourceType) return null;
  const sourceFeature = cloudSharingSourceFeature(context.sourceType);
  return isAllowed(sourceFeature) ? null : sourceFeature;
};

export const hasCloudSharingSourceRestriction = (
  isAllowed: (feature: EnterpriseClientFeature) => boolean,
): boolean => (
  !isAllowed(EnterpriseClientFeature.CloudSharingFiles)
  || !isAllowed(EnterpriseClientFeature.CloudSharingVideos)
  || !isAllowed(EnterpriseClientFeature.CloudSharingSites)
);

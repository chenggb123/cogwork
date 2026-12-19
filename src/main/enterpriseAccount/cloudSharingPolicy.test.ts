import { describe, expect, test } from 'vitest';

import {
  EnterpriseClientFeature,
  type EnterpriseClientFeature as EnterpriseClientFeatureValue,
} from '../../shared/enterpriseAccount/clientPolicy';
import {
  HtmlShareAccessMode,
  HtmlShareSourceType,
} from '../../shared/htmlShare/constants';
import {
  getEnterpriseCloudSharingDenialFeature,
  hasCloudSharingSourceRestriction,
} from './cloudSharingPolicy';

const allowedExcept = (
  denied: EnterpriseClientFeatureValue[] = [],
): ((feature: EnterpriseClientFeatureValue) => boolean) => (
  feature => !denied.includes(feature)
);

describe('enterprise cloud sharing policy', () => {
  test('keeps the master cloud sharing switch authoritative', () => {
    expect(getEnterpriseCloudSharingDenialFeature(
      {
        sourceType: HtmlShareSourceType.GeneratedVideoFile,
        accessMode: HtmlShareAccessMode.Public,
      },
      allowedExcept([EnterpriseClientFeature.CloudSharing]),
    )).toBe(EnterpriseClientFeature.CloudSharing);
  });

  test('restricts public links without blocking code-protected shares', () => {
    const isAllowed = allowedExcept([EnterpriseClientFeature.CloudSharingPublicAccess]);
    expect(getEnterpriseCloudSharingDenialFeature({
      sourceType: HtmlShareSourceType.HtmlFile,
      accessMode: HtmlShareAccessMode.Public,
    }, isAllowed)).toBe(EnterpriseClientFeature.CloudSharingPublicAccess);
    expect(getEnterpriseCloudSharingDenialFeature({
      sourceType: HtmlShareSourceType.HtmlFile,
      accessMode: HtmlShareAccessMode.Code,
    }, isAllowed)).toBeNull();
  });

  test.each([
    [HtmlShareSourceType.HtmlFile, EnterpriseClientFeature.CloudSharingFiles],
    [HtmlShareSourceType.ImageFile, EnterpriseClientFeature.CloudSharingFiles],
    [HtmlShareSourceType.MarkdownFile, EnterpriseClientFeature.CloudSharingFiles],
    [HtmlShareSourceType.GeneratedVideoFile, EnterpriseClientFeature.CloudSharingVideos],
    [HtmlShareSourceType.StaticServiceDeployment, EnterpriseClientFeature.CloudSharingSites],
    [HtmlShareSourceType.NodeServiceDeployment, EnterpriseClientFeature.CloudSharingSites],
  ])('maps %s to %s', (sourceType, feature) => {
    expect(getEnterpriseCloudSharingDenialFeature(
      { sourceType, accessMode: HtmlShareAccessMode.Code },
      allowedExcept([feature]),
    )).toBe(feature);
  });

  test('reports whether existing shares need a source-type lookup', () => {
    expect(hasCloudSharingSourceRestriction(allowedExcept())).toBe(false);
    expect(hasCloudSharingSourceRestriction(
      allowedExcept([EnterpriseClientFeature.CloudSharingVideos]),
    )).toBe(true);
  });
});

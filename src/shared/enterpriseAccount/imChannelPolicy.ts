import {
  EnterpriseClientFeature,
  type EnterpriseClientPolicy,
} from './clientPolicy';

export const ENTERPRISE_IM_PLATFORM_FEATURES = [
  { platform: 'weixin', feature: EnterpriseClientFeature.ImWeixin },
  { platform: 'wecom', feature: EnterpriseClientFeature.ImWecom },
  { platform: 'qq', feature: EnterpriseClientFeature.ImQq },
  { platform: 'dingtalk', feature: EnterpriseClientFeature.ImDingtalk },
  { platform: 'feishu', feature: EnterpriseClientFeature.ImFeishu },
] as const;

export const getBlockedEnterpriseImPlatforms = (
  features: EnterpriseClientPolicy['features'],
): string[] => ENTERPRISE_IM_PLATFORM_FEATURES
  .filter(item => features?.[item.feature] === false)
  .map(item => item.platform);

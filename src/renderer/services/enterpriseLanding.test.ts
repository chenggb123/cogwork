import { describe, expect, test } from 'vitest';

import {
  type EnterpriseClientPolicy,
  EnterpriseLandingView,
} from '../../shared/enterpriseAccount/clientPolicy';
import { MainView } from '../types/navigation';
import { resolveEnterpriseLandingView } from './enterpriseLanding';

describe('enterprise landing view', () => {
  test.each([
    [EnterpriseLandingView.Cowork, MainView.Cowork],
    [EnterpriseLandingView.Experts, MainView.Experts],
    [EnterpriseLandingView.Projects, MainView.Cowork],
    [EnterpriseLandingView.Kits, MainView.Kits],
    [EnterpriseLandingView.Skills, MainView.Skills],
    [EnterpriseLandingView.Connectors, MainView.Connectors],
    [EnterpriseLandingView.ScheduledTasks, MainView.ScheduledTasks],
    [EnterpriseLandingView.Library, MainView.Library],
    [EnterpriseLandingView.EnterpriseCustomMenu, MainView.EnterpriseCustomMenu],
  ])('maps %s to the matching desktop view', (landingView, expected) => {
    const policy: EnterpriseClientPolicy = { defaultLandingView: landingView };
    expect(resolveEnterpriseLandingView(policy)).toBe(expected);
  });

  test('uses no override when the server did not provide a policy', () => {
    expect(resolveEnterpriseLandingView(null)).toBeNull();
    expect(resolveEnterpriseLandingView(undefined)).toBeNull();
  });
});

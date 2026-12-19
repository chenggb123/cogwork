import {
  type EnterpriseClientPolicy,
  EnterpriseLandingView,
} from '../../shared/enterpriseAccount/clientPolicy';
import { MainView } from '../types/navigation';

const LANDING_VIEW_TO_MAIN_VIEW: Record<EnterpriseLandingView, MainView> = {
  [EnterpriseLandingView.Cowork]: MainView.Cowork,
  [EnterpriseLandingView.Experts]: MainView.Experts,
  // Projects no longer have a standalone desktop page. Keep legacy server
  // policies landing on the primary task surface instead of a missing view.
  [EnterpriseLandingView.Projects]: MainView.Cowork,
  [EnterpriseLandingView.Kits]: MainView.Kits,
  [EnterpriseLandingView.Skills]: MainView.Skills,
  [EnterpriseLandingView.Connectors]: MainView.Connectors,
  [EnterpriseLandingView.ScheduledTasks]: MainView.ScheduledTasks,
  [EnterpriseLandingView.Library]: MainView.Library,
  [EnterpriseLandingView.EnterpriseCustomMenu]: MainView.EnterpriseCustomMenu,
};

export const resolveEnterpriseLandingView = (
  clientPolicy: EnterpriseClientPolicy | null | undefined,
): MainView | null => (
  clientPolicy?.defaultLandingView
    ? LANDING_VIEW_TO_MAIN_VIEW[clientPolicy.defaultLandingView]
    : null
);

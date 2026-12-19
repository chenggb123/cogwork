import { ipcMain } from 'electron';

import type { EnterpriseQuotaRequestType } from '../../../shared/enterpriseAccount/constants';
import { EnterpriseAccountIpcChannel } from '../../../shared/enterpriseAccount/constants';
import {
  emptyPlatformModelCatalog,
  type PlatformModelCatalogResult,
} from '../../../shared/enterpriseAccount/platformModels';
import type {
  QuotaGovernanceApiResult,
  QuotaGovernanceRequestInput,
  QuotaGovernanceRequestRecord,
  QuotaGovernanceSummary,
} from '../../../shared/enterpriseAccount/quotaGovernance';
import type {
  EnterpriseAccountContextResult,
  EnterpriseAccountIdentitiesResult,
  EnterpriseCustomMenuLoginUrlResult,
  EnterpriseQuotaRequestResult,
} from '../../../shared/enterpriseAccount/types';
import type { EnterpriseUsageOverviewResult } from '../../../shared/enterpriseAccount/usageAnalytics';

export interface EnterpriseAccountHandlerDeps {
  getContext: () => Promise<EnterpriseAccountContextResult>;
  getIdentities: () => Promise<EnterpriseAccountIdentitiesResult>;
  requestQuotaIncrease: (
    enterpriseId: number,
    requestType: EnterpriseQuotaRequestType,
  ) => Promise<EnterpriseQuotaRequestResult>;
  getCustomMenuLoginUrl: (menuId: string) => Promise<EnterpriseCustomMenuLoginUrlResult>;
  getPlatformModelCatalog?: () => Promise<PlatformModelCatalogResult>;
  getQuotaGovernanceSummary?: () => Promise<QuotaGovernanceApiResult<QuotaGovernanceSummary>>;
  getQuotaGovernanceRequests?: () => Promise<
    QuotaGovernanceApiResult<QuotaGovernanceRequestRecord[]>
  >;
  submitQuotaGovernanceRequest?: (
    input: QuotaGovernanceRequestInput,
  ) => Promise<QuotaGovernanceApiResult<unknown>>;
  getUsageOverview?: (days: number) => Promise<EnterpriseUsageOverviewResult>;
}

export function registerEnterpriseAccountHandlers(
  deps: EnterpriseAccountHandlerDeps,
): void {
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetContext,
    () => deps.getContext(),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetIdentities,
    () => deps.getIdentities(),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.RequestQuotaIncrease,
    (_event, enterpriseId: number, requestType: EnterpriseQuotaRequestType) => (
      deps.requestQuotaIncrease(enterpriseId, requestType)
    ),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetCustomMenuLoginUrl,
    (_event, menuId: string) => deps.getCustomMenuLoginUrl(menuId),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetPlatformModelCatalog,
    () => deps.getPlatformModelCatalog?.() ?? Promise.resolve({
      success: false,
      error: 'Platform model catalog handler is unavailable',
      catalog: emptyPlatformModelCatalog(),
    }),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetQuotaGovernanceSummary,
    () => deps.getQuotaGovernanceSummary?.() ?? Promise.resolve({
      success: false,
      error: 'Quota summary handler is unavailable',
    }),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetQuotaGovernanceRequests,
    () => deps.getQuotaGovernanceRequests?.() ?? Promise.resolve({
      success: false,
      error: 'Quota request handler is unavailable',
    }),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.SubmitQuotaGovernanceRequest,
    (_event, input: QuotaGovernanceRequestInput) => (
      deps.submitQuotaGovernanceRequest?.(input) ?? Promise.resolve({
        success: false,
        error: 'Quota submit handler is unavailable',
      })
    ),
  );
  ipcMain.handle(
    EnterpriseAccountIpcChannel.GetUsageOverview,
    (_event, days: number) => (
      deps.getUsageOverview?.(days) ?? Promise.resolve({
        success: false,
        error: 'Usage overview handler is unavailable',
      })
    ),
  );
}

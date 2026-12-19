import { ipcMain } from 'electron';

import { LocalResourceIpcChannel } from '../../../shared/resources/constants';
import type { LocalResourceKind as LocalResourceKindType } from '../../../shared/resources/localInstances';
import type { LocalResourceStore } from '../../resources/localResourceStore';

export interface LocalResourceHandlerDeps {
  getLocalResourceStore: () => LocalResourceStore;
}

export function registerLocalResourceHandlers(deps: LocalResourceHandlerDeps): void {
  ipcMain.handle(LocalResourceIpcChannel.List, (_event, kind?: LocalResourceKindType) => {
    try {
      return { success: true, instances: deps.getLocalResourceStore().list(kind) };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list local resources',
      };
    }
  });

}

import { useCallback, useEffect, useRef, useState } from 'react';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import { listLocalResources, onLocalResourcesChanged } from '../../services/localResources';
import { localResourceKindForSkill } from './skillUpdateEligibility';

export interface LocalSkillInstancesState {
  instances: Record<string, LocalResourceInstance>;
  refresh: () => Promise<void>;
}

export const useLocalSkillInstances = (): LocalSkillInstancesState => {
  const [instances, setInstances] = useState<Record<string, LocalResourceInstance>>({});
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const items = await listLocalResources(localResourceKindForSkill);
      if (mountedRef.current) {
        setInstances(Object.fromEntries(items.map(item => [item.id, item])));
      }
    } catch {
      // Preserve the last known view when the local registry is unavailable.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const unsubscribe = onLocalResourcesChanged(() => {
      void refresh();
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [refresh]);

  return { instances, refresh };
};

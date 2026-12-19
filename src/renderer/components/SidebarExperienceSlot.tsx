import React from 'react';
import { useSelector } from 'react-redux';

import {
  type EnterpriseOperationInternalView,
  EnterpriseOperationSlotMode,
  resolveEnterpriseOperationSlotMode,
} from '../../shared/enterpriseAccount/operationSlot';
import { selectEnterpriseAccountContext } from '../features/enterpriseAccount/selectors';
import EnterpriseSidebarOperationSlot from './EnterpriseSidebarOperationSlot';

interface SidebarExperienceSlotProps {
  hidden?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  onNavigate?: (view: EnterpriseOperationInternalView) => void;
}

const SidebarExperienceSlot: React.FC<SidebarExperienceSlotProps> = ({
  hidden = false,
  onVisibleChange,
  onNavigate,
}) => {
  const enterpriseContext = useSelector(selectEnterpriseAccountContext);
  const policy = enterpriseContext?.clientPolicy?.operationSlot;
  const mode = resolveEnterpriseOperationSlotMode(policy);
  if (mode !== EnterpriseOperationSlotMode.Enterprise || !policy || !enterpriseContext) {
    return null;
  }

  return (
    <EnterpriseSidebarOperationSlot
      policy={policy}
      enterpriseId={enterpriseContext.enterpriseId}
      hidden={hidden}
      onVisibleChange={onVisibleChange}
      onNavigate={onNavigate ?? (() => {})}
    />
  );
};

export default SidebarExperienceSlot;

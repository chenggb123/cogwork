import { CoworkCollaborationMode } from '../../../shared/cowork/collaborationMode';

export interface CollaborationModeOption {
  value: CoworkCollaborationMode;
  labelKey: string;
  shortLabelKey: string;
  descriptionKey: string;
  accentClass: string;
}

export const COLLABORATION_MODE_OPTIONS: readonly CollaborationModeOption[] = [
  {
    value: CoworkCollaborationMode.Default,
    labelKey: 'coworkWorkModeDefault',
    shortLabelKey: 'coworkWorkModeDefaultShort',
    descriptionKey: 'coworkWorkModeDefaultDescription',
    accentClass: 'text-secondary',
  },
  {
    value: CoworkCollaborationMode.Ask,
    labelKey: 'coworkWorkModeAsk',
    shortLabelKey: 'coworkWorkModeAskShort',
    descriptionKey: 'coworkWorkModeAskDescription',
    accentClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    value: CoworkCollaborationMode.Plan,
    labelKey: 'coworkWorkModePlan',
    shortLabelKey: 'coworkWorkModePlanShort',
    descriptionKey: 'coworkWorkModePlanDescription',
    accentClass: 'text-primary',
  },
];

export const getCollaborationModeOption = (
  value: CoworkCollaborationMode,
): CollaborationModeOption => (
  COLLABORATION_MODE_OPTIONS.find(option => option.value === value)
  ?? COLLABORATION_MODE_OPTIONS[0]!
);

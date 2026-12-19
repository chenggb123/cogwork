import { describe, expect, test } from 'vitest';

import { CoworkCollaborationMode } from '../../../shared/cowork/collaborationMode';
import {
  COLLABORATION_MODE_OPTIONS,
  getCollaborationModeOption,
} from './collaborationModeOptions';

describe('collaboration mode selector options', () => {
  test('presents Default, Ask and Plan in the WorkBuddy order', () => {
    expect(COLLABORATION_MODE_OPTIONS.map(option => option.value)).toEqual([
      CoworkCollaborationMode.Default,
      CoworkCollaborationMode.Ask,
      CoworkCollaborationMode.Plan,
    ]);
  });

  test('resolves labels and descriptions for every mode', () => {
    for (const option of COLLABORATION_MODE_OPTIONS) {
      expect(getCollaborationModeOption(option.value)).toBe(option);
      expect(option.labelKey).toMatch(/^coworkWorkMode/);
      expect(option.descriptionKey).toMatch(/Description$/);
    }
  });
});

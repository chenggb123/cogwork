import { isPlanImplementationApproval } from './planMode';

export const CoworkCollaborationMode = {
  Default: 'default',
  Ask: 'ask',
  Plan: 'plan',
} as const;

export type CoworkCollaborationMode =
  typeof CoworkCollaborationMode[keyof typeof CoworkCollaborationMode];

export const isCoworkCollaborationMode = (
  value: unknown,
): value is CoworkCollaborationMode => (
  typeof value === 'string'
  && Object.values(CoworkCollaborationMode).some(mode => mode === value)
);

/**
 * Resolve the mode that should govern this turn. Goal commands and an explicit
 * implementation approval take precedence over the draft's collaboration mode.
 */
export const resolveEffectiveCoworkCollaborationMode = (input: {
  requestedMode: CoworkCollaborationMode;
  goalInputActive: boolean;
  prompt: string;
}): CoworkCollaborationMode => {
  if (input.goalInputActive) return CoworkCollaborationMode.Default;
  if (input.requestedMode === CoworkCollaborationMode.Plan) {
    return isPlanImplementationApproval(input.prompt)
      ? CoworkCollaborationMode.Default
      : CoworkCollaborationMode.Plan;
  }
  return input.requestedMode === CoworkCollaborationMode.Ask
    ? CoworkCollaborationMode.Ask
    : CoworkCollaborationMode.Default;
};

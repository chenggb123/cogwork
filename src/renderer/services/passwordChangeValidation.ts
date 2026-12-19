export const PasswordChangeValidationCode = {
  CurrentRequired: 'current_required',
  TooShort: 'too_short',
  TooLong: 'too_long',
  SameAsCurrent: 'same_as_current',
  TooWeak: 'too_weak',
  ConfirmMismatch: 'confirm_mismatch',
} as const;
export type PasswordChangeValidationCode = (
  typeof PasswordChangeValidationCode
)[keyof typeof PasswordChangeValidationCode];

const characterCategories = (value: string): number => [
  /[a-z]/u.test(value),
  /[A-Z]/u.test(value),
  /\d/u.test(value),
  /[^A-Za-z0-9]/u.test(value),
].filter(Boolean).length;

export const validatePasswordChangeForm = (input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): PasswordChangeValidationCode | null => {
  if (!input.currentPassword) return PasswordChangeValidationCode.CurrentRequired;
  if (input.newPassword.length < 10) return PasswordChangeValidationCode.TooShort;
  if (input.newPassword.length > 128) return PasswordChangeValidationCode.TooLong;
  if (input.newPassword === input.currentPassword) {
    return PasswordChangeValidationCode.SameAsCurrent;
  }
  if (characterCategories(input.newPassword) < 3) {
    return PasswordChangeValidationCode.TooWeak;
  }
  if (input.newPassword !== input.confirmPassword) {
    return PasswordChangeValidationCode.ConfirmMismatch;
  }
  return null;
};

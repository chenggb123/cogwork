import { describe, expect, test } from 'vitest';

import {
  PasswordChangeValidationCode,
  validatePasswordChangeForm,
} from './passwordChangeValidation';

describe('password change validation', () => {
  test('requires a different strong password and matching confirmation', () => {
    expect(validatePasswordChangeForm({
      currentPassword: 'Temporary1!',
      newPassword: 'NewStrongPass1!',
      confirmPassword: 'NewStrongPass1!',
    })).toBeNull();
    expect(validatePasswordChangeForm({
      currentPassword: '',
      newPassword: 'NewStrongPass1!',
      confirmPassword: 'NewStrongPass1!',
    })).toBe(PasswordChangeValidationCode.CurrentRequired);
    expect(validatePasswordChangeForm({
      currentPassword: 'Temporary1!',
      newPassword: 'short',
      confirmPassword: 'short',
    })).toBe(PasswordChangeValidationCode.TooShort);
    expect(validatePasswordChangeForm({
      currentPassword: 'Temporary1!',
      newPassword: 'Temporary1!',
      confirmPassword: 'Temporary1!',
    })).toBe(PasswordChangeValidationCode.SameAsCurrent);
    expect(validatePasswordChangeForm({
      currentPassword: 'Temporary1!',
      newPassword: 'alllowercaseonly',
      confirmPassword: 'alllowercaseonly',
    })).toBe(PasswordChangeValidationCode.TooWeak);
    expect(validatePasswordChangeForm({
      currentPassword: 'Temporary1!',
      newPassword: 'NewStrongPass1!',
      confirmPassword: 'NewStrongPass2!',
    })).toBe(PasswordChangeValidationCode.ConfirmMismatch);
  });
});

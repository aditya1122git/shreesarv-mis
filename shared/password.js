export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_HELP = 'At least 8 characters with uppercase, lowercase, number and special character.';
export const PASSWORD_PATTERN = '(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^A-Za-z0-9\\s]).{8,128}';
export function passwordIsStrong(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128 && /[A-Z]/.test(value) && /[a-z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
}

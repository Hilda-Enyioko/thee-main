export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

// Returns an error message, or null when the pair is usable.
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}

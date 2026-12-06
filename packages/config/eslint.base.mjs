/** Shared ESLint flat config helper for AstroDev workspace packages. */
export const baseRules = {
  'no-console': ['warn', { allow: ['warn', 'error'] }],
  'prefer-const': 'error',
  'no-var': 'error',
};

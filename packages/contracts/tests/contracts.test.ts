import { describe, it, expect } from 'vitest';
import { ThemeConfigSchema, THEME_PRESETS, isModuleEnabled } from '../src';

describe('contracts', () => {
  it('every preset is a valid theme', () => {
    for (const p of Object.values(THEME_PRESETS)) expect(ThemeConfigSchema.safeParse(p).success).toBe(true);
  });
  it('rejects bad HEX', () => {
    expect(ThemeConfigSchema.safeParse({ ...THEME_PRESETS['dt-purple'], primary: 'purple' }).success).toBe(false);
  });
  it('core modules cannot be disabled', () => {
    expect(isModuleEnabled([], 'backup')).toBe(true);
    expect(isModuleEnabled([], 'sales')).toBe(false);
    expect(isModuleEnabled(['sales'], 'sales')).toBe(true);
  });
});

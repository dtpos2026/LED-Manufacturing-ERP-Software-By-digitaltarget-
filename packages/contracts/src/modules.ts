import { z } from 'zod';

/** Module keys used by the Super Admin (enable/disable) AND enforced inside the Windows app. */
export const ERP_MODULES = [
  'dashboard', 'parties', 'purchases', 'rawMaterials', 'warehouses', 'products', 'bom', 'production',
  'finishedStock', 'sales', 'pos', 'whatsapp', 'salesReturn', 'replacement', 'warranty', 'accounts', 'reports', 'settings',
  'backup', 'auditLogs',
] as const;
export const ModuleKeySchema = z.enum(ERP_MODULES);
export type ModuleKey = z.infer<typeof ModuleKeySchema>;
/** Modules that can never be disabled so a company can always reach its own data and backups. */
export const CORE_MODULES: ModuleKey[] = ['dashboard', 'settings', 'backup'];

export const ModuleConfigSchema = z.object({
  companyId: z.string().min(1),
  productId: z.string().min(1),
  enabled: z.array(ModuleKeySchema),
  version: z.number().int().nonnegative(),
});
export type ModuleConfig = z.infer<typeof ModuleConfigSchema>;

export function isModuleEnabled(enabled: readonly ModuleKey[], key: ModuleKey): boolean {
  return CORE_MODULES.includes(key) || enabled.includes(key);
}

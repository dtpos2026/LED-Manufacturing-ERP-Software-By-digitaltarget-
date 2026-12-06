/** Firestore collection names shared by admin web, Cloud Functions and the Windows app. */
export const COLLECTIONS = {
  companies: 'companies', softwareProducts: 'softwareProducts', licenses: 'licenses', devices: 'devices',
  themes: 'themes', moduleConfigurations: 'moduleConfigurations', billing: 'billing', payments: 'payments',
  supportTickets: 'supportTickets', activityLogs: 'activityLogs', admins: 'admins', systemSettings: 'systemSettings', appDevices: 'appDevices',
} as const;

export const ADMIN_ROLES = ['superAdmin', 'admin', 'support', 'billing'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

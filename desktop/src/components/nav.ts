import { ShoppingBag, MessageCircle, Headphones, Home, ShoppingCart, Box, Settings, Factory, Warehouse, FileText, Undo2, ShieldCheck, Truck, Users, Landmark, Wallet, BarChart3, TrendingUp, Cog, Package, ListTree, RefreshCw, type LucideIcon } from 'lucide-react';
import type { ModuleKey } from '@dt/contracts';

export interface NavEntry { to: string; label: string; icon: LucideIcon }
export interface Module { to: string; label: string; module: ModuleKey; phase: number }

/** Every screen of the app. Layouts below choose which of these appear in their menu. */
export const MODULES: Module[] = [
  { to: '/', label: 'Dashboard', module: 'dashboard', phase: 1 }, { to: '/parties', label: 'Parties', module: 'parties', phase: 2 },
  { to: '/suppliers', label: 'Suppliers', module: 'parties', phase: 2 }, { to: '/customers', label: 'Customers', module: 'parties', phase: 2 },
  { to: '/purchases', label: 'Purchases', module: 'purchases', phase: 3 }, { to: '/raw-materials', label: 'Raw Materials', module: 'rawMaterials', phase: 2 },
  { to: '/warehouses', label: 'Warehouses', module: 'warehouses', phase: 2 }, { to: '/products', label: 'Products & BOM', module: 'products', phase: 2 },
  { to: '/bom', label: 'BOM', module: 'bom', phase: 3 }, { to: '/production', label: 'Production', module: 'production', phase: 4 },
  { to: '/finished-stock', label: 'Finished Stock', module: 'finishedStock', phase: 4 }, { to: '/sales', label: 'Sales & Invoices', module: 'sales', phase: 5 },
  { to: '/pos', label: 'POS Counter', module: 'pos', phase: 5 }, { to: '/whatsapp', label: 'WhatsApp', module: 'whatsapp', phase: 5 }, { to: '/sales-return', label: 'Sales Returns', module: 'salesReturn', phase: 5 }, { to: '/replacement', label: 'Replacement', module: 'replacement', phase: 5 },
  { to: '/warranty', label: 'Warranty & Replacements', module: 'warranty', phase: 6 }, { to: '/accounts', label: 'Accounts', module: 'accounts', phase: 6 },
  { to: '/expenses', label: 'Expenses', module: 'accounts', phase: 6 }, { to: '/reports', label: 'Reports', module: 'reports', phase: 7 },
  { to: '/settings', label: 'Settings', module: 'settings', phase: 1 },
];

const e = (to: string, label: string, icon: LucideIcon): NavEntry => ({ to, label, icon });

/** Menus exactly as in the approved designs (groups are separated by a divider line). */
export const NAV_VIBRANT: NavEntry[][] = [
  [e('/', 'Dashboard', Home), e('/purchases', 'Purchases', ShoppingCart), e('/raw-materials', 'Raw Materials', Box), e('/products', 'Products & BOM', Cog),
    e('/production', 'Production', Factory), e('/warehouses', 'Warehouses', Warehouse), e('/sales', 'Sales & Invoices', FileText), e('/pos', 'POS Counter', ShoppingBag),
    e('/sales-return', 'Sales Returns', Undo2), e('/warranty', 'Warranty & Replacements', ShieldCheck)],
  [e('/whatsapp', 'WhatsApp', MessageCircle), e('/support', 'Support', Headphones), e('/suppliers', 'Suppliers', Truck), e('/customers', 'Customers', Users), e('/accounts', 'Accounts', Landmark), e('/expenses', 'Expenses', Wallet)],
  [e('/reports', 'Reports', BarChart3), e('/settings', 'Settings', Settings)],
];
export const NAV_VIBRANT_DARK: NavEntry[][] = NAV_VIBRANT.map((g, i) => (i === 0
  ? g.map((x) => (x.to === '/' ? e('/', 'Overview', Home) : x.to === '/sales-return' ? e(x.to, 'Sales Return', Undo2) : x.to === '/warranty' ? e(x.to, 'Warranty & Replacement', ShieldCheck) : x))
  : g));
export const NAV_SIMPLE: NavEntry[][] = [[
  e('/', 'Dashboard', Home), e('/purchases', 'Purchases', ShoppingCart), e('/sales', 'Sales', TrendingUp), e('/pos', 'POS', ShoppingBag), e('/whatsapp', 'WhatsApp', MessageCircle), e('/support', 'Support', Headphones), e('/production', 'Production', Cog),
  e('/warehouses', 'Warehouse', Package), e('/accounts', 'Accounts', Wallet), e('/reports', 'Reports', BarChart3), e('/settings', 'Settings', Settings),
]];
export { ListTree, RefreshCw };

/** Permission needed for each screen. The same rule is enforced again in the main process for every call. */
export const PERM: Record<string, string> = {
  '/': 'dashboard.view', '/suppliers': 'parties.manage', '/customers': 'parties.manage', '/raw-materials': 'rawMaterials.manage', '/products': 'products.manage',
  '/warehouses': 'warehouses.view', '/purchases': 'purchases.manage', '/production': 'production.manage', '/sales': 'sales.manage', '/sales-return': 'salesReturn.manage',
  '/pos': 'sales.manage', '/whatsapp': '', '/support': '', '/warranty': 'warranty.manage', '/accounts': 'accounts.view', '/expenses': 'expenses.manage', '/reports': 'reports.view',
};

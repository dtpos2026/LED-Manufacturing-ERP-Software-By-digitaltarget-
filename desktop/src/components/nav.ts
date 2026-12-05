import { LayoutDashboard, Users, ShoppingCart, Boxes, Warehouse, Package, ListTree, Factory, PackageCheck, Receipt, Undo2, RefreshCw, ShieldCheck, Landmark, BarChart3, Settings, type LucideIcon } from 'lucide-react';
import type { ModuleKey } from '@dt/contracts';

export interface NavItem { to: string; label: string; icon: LucideIcon; module: ModuleKey; phase: number }
export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, module: 'dashboard', phase: 1 },
  { to: '/parties', label: 'Parties', icon: Users, module: 'parties', phase: 2 },
  { to: '/purchases', label: 'Purchases', icon: ShoppingCart, module: 'purchases', phase: 3 },
  { to: '/raw-materials', label: 'Raw Materials', icon: Boxes, module: 'rawMaterials', phase: 2 },
  { to: '/warehouses', label: 'Warehouses', icon: Warehouse, module: 'warehouses', phase: 2 },
  { to: '/products', label: 'Products', icon: Package, module: 'products', phase: 2 },
  { to: '/bom', label: 'BOM', icon: ListTree, module: 'bom', phase: 3 },
  { to: '/production', label: 'Production', icon: Factory, module: 'production', phase: 4 },
  { to: '/finished-stock', label: 'Finished Stock', icon: PackageCheck, module: 'finishedStock', phase: 4 },
  { to: '/sales', label: 'Sales', icon: Receipt, module: 'sales', phase: 5 },
  { to: '/sales-return', label: 'Sales Return', icon: Undo2, module: 'salesReturn', phase: 5 },
  { to: '/replacement', label: 'Replacement', icon: RefreshCw, module: 'replacement', phase: 5 },
  { to: '/warranty', label: 'Warranty', icon: ShieldCheck, module: 'warranty', phase: 6 },
  { to: '/accounts', label: 'Accounts', icon: Landmark, module: 'accounts', phase: 6 },
  { to: '/reports', label: 'Reports', icon: BarChart3, module: 'reports', phase: 7 },
  { to: '/settings', label: 'Settings', icon: Settings, module: 'settings', phase: 1 },
];

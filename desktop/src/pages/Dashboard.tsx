import { useTheme } from '@/lib/theme';
import VibrantLightDashboard from '@/dashboards/VibrantLightDashboard';
import VibrantDarkDashboard from '@/dashboards/VibrantDarkDashboard';
import SimpleDashboard from '@/dashboards/SimpleDashboard';

/** Each of the three approved designs has its own page, not just a recolour. */
export default function Dashboard() {
  const { theme } = useTheme();
  return theme.dashboardLayout === 'simple' ? <SimpleDashboard /> : theme.dashboardLayout === 'vibrant-dark' ? <VibrantDarkDashboard /> : <VibrantLightDashboard />;
}

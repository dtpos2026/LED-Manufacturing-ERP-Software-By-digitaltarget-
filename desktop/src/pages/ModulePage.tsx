import { Construction } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { MODULES } from '@/components/nav';
import { PageTitle } from '@/components/ui';

export default function ModulePage() {
  const { pathname } = useLocation();
  const item = MODULES.find((n) => n.to === pathname);
  return (<><PageTitle title={item?.label ?? 'Module'} />
    <div className="card p-10 flex flex-col items-center text-center gap-3"><Construction size={40} className="text-primary" />
      <div className="font-bold text-lg">Scheduled for development Phase {item?.phase}</div>
      <p className="text-muted text-sm max-w-md">The database tables and rules for this module already exist. Its screens and business logic are built in the phase above.</p></div></>);
}

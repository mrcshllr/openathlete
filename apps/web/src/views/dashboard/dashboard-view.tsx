import { useSpaceContext } from '@/contexts/space';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTaskNavigation } from '@/hooks/use-navigation-style';
import { Navigate } from 'react-router-dom';

export function DashboardView() {
  const { space } = useSpaceContext();
  const isMobile = useIsMobile();
  const byTask = useTaskNavigation();

  if (space === 'COACH') {
    return <Navigate to="/dashboard/coach" replace />;
  }

  return (
    <Navigate
      to={isMobile || byTask ? '/dashboard/today' : '/dashboard/calendar'}
      replace
    />
  );
}

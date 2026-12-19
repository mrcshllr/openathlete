import { coachedAthleteId } from '@/components/mobile/app-navigation';
import { AppSectionTabs } from '@/components/mobile/app-section-tabs';
import { useSpaceContext } from '@/contexts/space';
import { useTaskNavigation } from '@/hooks/use-navigation-style';
import { useLocation } from 'react-router-dom';

/**
 * Progress on a large screen, by task: the statistics, records, metrics and
 * questionnaires as the tabs of one entry, as on the phone. A coach looking at
 * an athlete has the athlete's own tabs instead.
 */
export function ProgressTabs() {
  const byTask = useTaskNavigation();
  const { space } = useSpaceContext();
  const { pathname } = useLocation();
  if (!byTask || space !== 'ATHLETE' || coachedAthleteId(pathname)) {
    return null;
  }
  return <AppSectionTabs className="px-4 pt-4 pb-0 md:px-8 md:pt-6" />;
}

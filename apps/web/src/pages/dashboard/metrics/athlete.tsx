import { term } from '@/utils/terms';
import { MetricsView } from '@/views/dashboard';
import { useParams } from 'react-router-dom';

export function AthleteMetricsPage() {
  const { athleteId } = useParams<{ athleteId: string }>();

  return (
    <>
      <title>{term.metrics()}</title>
      <MetricsView
        athleteId={athleteId ? Number.parseInt(athleteId, 10) : undefined}
      />
    </>
  );
}

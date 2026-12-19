import { useGetMyAthleteQuery } from '@/api/athlete';
import { LoadingScreen } from '@/components/loading-screen';
import { term } from '@/utils/terms';
import { MetricsView } from '@/views/dashboard';

export function MetricsPage() {
  const { data: athlete } = useGetMyAthleteQuery();

  if (!athlete) {
    return <LoadingScreen />;
  }

  return (
    <>
      <title>{term.metrics()}</title>
      <MetricsView athleteId={athlete.athleteId} />
    </>
  );
}

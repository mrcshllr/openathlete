import { term } from '@/utils/terms';
import { TrainingPlansView } from '@/views/dashboard/training-plans-view';

export function TrainingPlansPage() {
  return (
    <>
      <title>{term.trainingPlans()}</title>
      <TrainingPlansView />
    </>
  );
}

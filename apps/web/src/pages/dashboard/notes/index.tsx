import { term } from '@/utils/terms';
import { NotesView } from '@/views/dashboard';
import { useParams } from 'react-router-dom';

export function NotesPage() {
  return (
    <>
      <title>{term.coachNotes()}</title>
      <NotesView />
    </>
  );
}

export function AthleteNotesPage() {
  const { athleteId } = useParams<{ athleteId: string }>();

  return (
    <>
      <title>{term.coachNotes()}</title>
      <NotesView
        athleteId={athleteId ? Number.parseInt(athleteId, 10) : undefined}
      />
    </>
  );
}

import { useFeaturePaywall } from '@/components/supporter-perks/feature-paywall';
import { ButtonLock } from '@/components/supporter-perks/locks';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFeature } from '@/hooks/use-feature';
import { m } from '@/paraglide/messages';
import { getPath } from '@/routes/paths';
import { term } from '@/utils/terms';
import {
  Bell,
  ChevronDown,
  ClipboardList,
  NotebookPen,
  Ruler,
  TableProperties,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { Feature } from '@openathlete/shared';

type Tool = Pick<ReturnType<typeof useFeature>, 'hidden' | 'locked'>;

interface P {
  onThresholds: () => void;
  onMeasures: () => void;
  thresholdsTool: Tool;
  measuresTool: Tool;
  bulkTool: Tool;
  reportTool: Tool;
}

/**
 * The coach dashboard's tools, by task: alerts, measures, bulk entry, the
 * weekly report and notes in one menu, beside the one main action (invite).
 * Locks show as on the buttons they replace, and a locked tool still explains
 * itself on the click.
 */
export function CoachToolsMenu({
  onThresholds,
  onMeasures,
  thresholdsTool,
  measuresTool,
  bulkTool,
  reportTool,
}: P) {
  const paywall = useFeaturePaywall();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" data-coach-tools>
          <Wrench className="h-4 w-4" />
          {m.coach_toolbar_tools()}
          <ChevronDown className="h-4 w-4 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {!thresholdsTool.hidden && (
          <DropdownMenuItem onSelect={onThresholds} data-coach-thresholds>
            <Bell />
            {m.coach_thresholds_button()}
            {thresholdsTool.locked && (
              <ButtonLock feature={Feature.COACH_THRESHOLDS} />
            )}
          </DropdownMenuItem>
        )}
        {!measuresTool.hidden && (
          <DropdownMenuItem onSelect={onMeasures} data-custom-metrics-button>
            <Ruler />
            {m.custom_metrics_button()}
            {measuresTool.locked && (
              <ButtonLock feature={Feature.CUSTOM_METRICS} />
            )}
          </DropdownMenuItem>
        )}
        {bulkTool.locked ? (
          <DropdownMenuItem
            data-bulk-measures-button
            onSelect={() =>
              paywall.open(Feature.COACH_BULK_MEASURES, 'coach_dashboard')
            }
          >
            <TableProperties />
            {m.bulk_button()}
            <ButtonLock feature={Feature.COACH_BULK_MEASURES} />
          </DropdownMenuItem>
        ) : bulkTool.hidden ? null : (
          <DropdownMenuItem asChild data-bulk-measures-button>
            <Link to={getPath(['dashboard', 'coachMeasures'])}>
              <TableProperties />
              {m.bulk_button()}
            </Link>
          </DropdownMenuItem>
        )}
        {reportTool.locked ? (
          <DropdownMenuItem
            data-staff-report-button
            onSelect={() =>
              paywall.open(Feature.COACH_READINESS, 'coach_dashboard')
            }
          >
            <ClipboardList />
            {m.staff_report_button()}
            <ButtonLock feature={Feature.COACH_READINESS} />
          </DropdownMenuItem>
        ) : reportTool.hidden ? null : (
          <DropdownMenuItem asChild data-staff-report-button>
            <Link to={getPath(['dashboard', 'coachReport'])}>
              <ClipboardList />
              {m.staff_report_button()}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={getPath(['dashboard', 'notes'])}>
            <NotebookPen />
            {term.coachNotes()}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

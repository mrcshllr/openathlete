import { ImportFitDialog } from '@/components/import-fit-dialog/import-fit-dialog';
import { ImportIcsPlanDialog } from '@/components/import-ics-plan-dialog/import-ics-plan-dialog';
import { Button } from '@/components/ui/button';
import { useUserRoles } from '@/contexts/auth';
import { m } from '@/paraglide/messages';
import { getPath } from '@/routes/paths';
import { ArrowRightLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

import { DuplicateActivitiesSection } from './duplicate-activities-section';
import { SettingsSection } from './settings-section';

/**
 * Everything that brings data in from elsewhere: activity files, another
 * platform's history, a training plan, and the duplicates an import can leave.
 */
export function ImportSections() {
  const roles = useUserRoles();
  return (
    <>
      {roles?.includes('ATHLETE') && (
        <SettingsSection
          title={m.fit_import_title()}
          description={m.fit_import_help()}
        >
          <ImportFitDialog />
        </SettingsSection>
      )}

      <SettingsSection
        title={m.migration_settings_title()}
        description={m.migration_settings_help()}
      >
        <Button asChild variant="outline" className="min-h-11">
          <Link
            to={`${getPath(['dashboard', 'migration'])}?from=settings`}
            data-migration-open
          >
            <ArrowRightLeft className="size-4" />
            {m.migration_settings_open()}
          </Link>
        </Button>
      </SettingsSection>

      {roles?.includes('ATHLETE') && (
        <SettingsSection
          title={m.plan_import_title()}
          description={m.plan_import_help()}
        >
          <ImportIcsPlanDialog />
        </SettingsSection>
      )}

      {roles?.includes('ATHLETE') && <DuplicateActivitiesSection />}
    </>
  );
}

/** Settings, Connections, Import: the page of its own, by task. */
export function ImportTab() {
  return (
    <div className="space-y-8">
      <ImportSections />
    </div>
  );
}

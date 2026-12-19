import { getNavigationStyle } from '@/hooks/use-navigation-style';
import { m } from '@/paraglide/messages';

/**
 * Names that change with the navigation by task (the UX audit's table of
 * terms): one name per thing, in everyday words, the same on every device.
 * The classic navigation keeps its names. Read while rendering: switching
 * the navigation goes back to the start page, which renders them again.
 */
const pick = (classic: () => string, byTask: () => string) => (): string =>
  getNavigationStyle() === 'tasks' ? byTask() : classic();

export const term = {
  metrics: pick(m.metrics, m.term_health),
  modeledMetrics: pick(
    m.dashboard_header_modeled_metrics,
    m.term_estimated_thresholds,
  ),
  recentMetrics: pick(
    m.dashboard_header_recent_metrics,
    m.term_last_night_today,
  ),
  loadTab: pick(m.statistics_view_load, m.term_load_and_form),
  capacities: pick(m.statistics_view_capacities, m.term_strengths),
  physiology: pick(m.statistics_capacity_physiology, m.term_thresholds_zones),
  myStatistics: pick(m.my_statistics, m.statistics),
  trainingPlans: pick(m.training_plans, m.term_plans),
  coachNotes: pick(m.coach_notes, m.term_coach_notes),
  connectors: pick(m.connectors, m.term_devices_apps),
  contribute: pick(m.contribute, m.term_support_project),
  injuries: pick(m.injury_logs, m.term_injuries),
  spaces: pick(m.spaces, m.term_view_as),
};

/** Fitness, fatigue and form, with the abbreviation kept for those who know */
export const loadTerms = () =>
  getNavigationStyle() === 'tasks'
    ? {
        ctl: m.term_fitness(),
        atl: m.term_fatigue(),
        tsb: m.term_form(),
        abbreviated: true,
      }
    : { ctl: 'CTL', atl: 'ATL', tsb: 'TSB', abbreviated: false };

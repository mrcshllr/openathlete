import { useAdminAccessQuery } from '@/api/admin';
import { useCurrentSubscription } from '@/api/subscription';
import { outdoorMapsEnabled } from '@/components/outdoor-map/tile-maps';
import { useUserRoles } from '@/contexts/auth';
import { useTaskNavigation } from '@/hooks/use-navigation-style';
import { m } from '@/paraglide/messages';
import { purchaseChannel } from '@/utils/capacitor';
import { term } from '@/utils/terms';
import {
  Bike,
  Bot,
  CreditCard,
  Download,
  Heart,
  type LucideIcon,
  Mail,
  Map,
  Plug,
  Route,
  ServerCog,
  Shield,
  ShieldUser,
  Sparkles,
  UserRound,
  Users,
  Watch,
  Zap,
} from 'lucide-react';

export const SETTINGS_TAB_ICONS: Record<string, LucideIcon> = {
  connectors: Plug,
  import: Download,
  watch: Watch,
  routes: Route,
  maps: Map,
  profile: UserRound,
  equipment: Bike,
  training_zones: Zap,
  ai: Sparkles,
  agents: Bot,
  athletes: Users,
  coaches: ShieldUser,
  clubs: Shield,
  invitations: Mail,
  subscription: CreditCard,
  contribute: Heart,
  administration: ServerCog,
};

const TRAINING_TABS = [
  'connectors',
  'import',
  'watch',
  'routes',
  'maps',
  'training_zones',
  'equipment',
  'coaches',
  'athletes',
  'clubs',
  'invitations',
];

// By task: what the account is, how one trains, what brings data in, and who
// one trains with. The profile has its own card above the groups
const TASK_GROUPS: { id: string; tabs: string[] }[] = [
  { id: 'account', tabs: ['subscription', 'contribute'] },
  {
    id: 'training',
    tabs: ['training_zones', 'equipment', 'maps', 'ai', 'agents'],
  },
  { id: 'connections', tabs: ['connectors', 'import', 'watch', 'routes'] },
  { id: 'team', tabs: ['coaches', 'athletes', 'clubs', 'invitations'] },
  { id: 'administration', tabs: ['administration'] },
];

/** The settings pages this user has, on this build of the app. */
export function useSettingsTabs() {
  const roles = useUserRoles();
  const byTask = useTaskNavigation();
  const { data: subscription, isPending: isLoadingSubscription } =
    useCurrentSubscription();
  // The instance's administrators only: nothing to see for the others
  const { data: adminAccess } = useAdminAccessQuery();
  // Nothing to subscribe to on instances without billing; a mobile app
  // sells through its store when the instance is set up for it (the
  // Android app has no channel at all until then)
  const channel = purchaseChannel();
  const showSubscription =
    Boolean(subscription?.billingEnabled) &&
    (channel === 'stripe' ||
      (channel === 'app-store' && Boolean(subscription?.appStoreEnabled)) ||
      (channel === 'play-store' && Boolean(subscription?.playStoreEnabled)));

  const allowedTabs = [
    'connectors',
    // By task, the imports leave the connectors for a page of their own
    ...(byTask ? ['import'] : []),
    // Only an athlete records with a watch
    ...(roles?.includes('ATHLETE') ? ['watch', 'routes'] : []),
    // Nothing to choose from on a build without them
    ...(outdoorMapsEnabled() ? ['maps'] : []),
    'profile',
    'equipment',
    'training_zones',
    'ai',
    'agents',
    ...(roles?.includes('COACH') ? ['athletes'] : []),
    ...(roles?.includes('ATHLETE') ? ['coaches'] : []),
    // Anyone can belong to a club, or create one
    'clubs',
    'invitations',
    ...(showSubscription ? ['subscription'] : []),
    'contribute',
    ...(adminAccess?.admin ? ['administration'] : []),
  ];
  const tabLabels: Record<string, string> = {
    connectors: term.connectors(),
    import: m.settings_import(),
    watch: m.watch_tab(),
    routes: m.routes_tab(),
    maps: m.maps_tab(),
    profile: m.profile(),
    equipment: m.equipment(),
    training_zones: m.training_zones(),
    ai: m.ai_settings_tab(),
    agents: m.mcp_tab(),
    athletes: m.athletes(),
    coaches: m.coaches(),
    clubs: m.clubs(),
    invitations: m.invitations(),
    subscription: m.subscription(),
    contribute: term.contribute(),
    administration: m.admin_tab(),
  };
  const tabDescriptions: Record<string, string> = {
    connectors: m.connect_activity_tracking_services(),
    import: m.settings_import_description(),
    watch: m.watch_tab_description(),
    routes: m.routes_tab_description(),
    maps: m.maps_tab_description(),
    profile: m.update_profile_information(),
    equipment: m.equipment_tab_description(),
    training_zones: m.training_zones_tab_description(),
    ai: m.ai_settings_description(),
    agents: m.mcp_intro_description(),
    athletes: m.athletes_tab_description(),
    coaches: m.coaches_tab_description(),
    clubs: m.clubs_tab_description(),
    invitations: m.pending_invitations_description(),
    administration: m.admin_tab_description(),
  };

  // Same order and groups on the Me tab and the desktop sidebar
  const trainingTabs = TRAINING_TABS.filter((tab) => allowedTabs.includes(tab));
  const appTabs = allowedTabs.filter(
    (tab) => !TRAINING_TABS.includes(tab) && tab !== 'profile',
  );

  const groupTitles: Record<string, string> = {
    account: m.settings_group_account(),
    training: m.me_section_training(),
    connections: m.settings_group_connections(),
    team: m.settings_group_team(),
    administration: m.admin_tab(),
  };
  const taskGroups = TASK_GROUPS.map((group) => ({
    id: group.id,
    title: groupTitles[group.id],
    tabs: group.tabs.filter((tab) => allowedTabs.includes(tab)),
  })).filter((group) => group.tabs.length > 0);

  return {
    allowedTabs,
    taskGroups,
    trainingTabs,
    appTabs,
    tabLabels,
    tabDescriptions,
    isLoadingSubscription,
  };
}

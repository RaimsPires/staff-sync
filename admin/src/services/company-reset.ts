import { syncPlannerCalendar } from "@/features/schedules/model";
import { DEFAULT_SCOPE } from "@/lib/permissions";
import { EMPTY_GRANT } from "@/lib/scope";
import { useChat } from "@/services/chat";
import { useData } from "@/store/data";
import { useEmployees } from "@/store/employees";
import { useLeave } from "@/store/leave";
import { useLiveFeed } from "@/store/live-feed";
import { usePlans } from "@/store/plans";
import { usePreview } from "@/store/preview";
import { useProfile } from "@/store/profile";
import { usePublishConflicts } from "@/store/publish-conflicts";
import { useReports } from "@/store/reports";
import { useSchedule } from "@/store/schedule";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSites } from "@/store/sites";
import { useSyncError } from "@/store/sync-error";
import { useUsers } from "@/store/users";

/** Stores that hold one company's (or one user's) data; each goes back to its empty initial state. */
const COMPANY_STORES = [useData, useEmployees, useLeave, useSchedule, useUsers, useSites, useSettings, useReports, usePlans, useProfile, useChat, useLiveFeed, usePreview, usePublishConflicts, useSyncError];

/**
 * Forget everything the previous company or user loaded: on sign-out and when switching company. Without it, a
 * loader skipped for lack of permission would leave the previous company's data on screen.
 */
export function resetCompanyStores(): void {
  for (const store of COMPANY_STORES) (store as { setState: (s: unknown, replace: true) => void; getInitialState: () => unknown }).setState(store.getInitialState(), true);
  syncPlannerCalendar([], {});
  // The persisted session (role, scope, grant) goes back to the defaults too, in memory and in storage; the
  // sidebar preference is the browser's, not the company's, so it stays.
  useSession.setState({ role: "admin", scope: DEFAULT_SCOPE.admin, grant: EMPTY_GRANT });
}

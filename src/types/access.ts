export type AccessRole = 'full_access' | 'viewer';

export interface PasswordSlotConfigState {
  ownerEnabled: boolean;
  ownerHash: string;
}

export interface SharedDashboardStatePayload {
  toneOverrides: Record<string, import('./monitoring').ToneOverrideRecord>;
  crisisDismissals: Record<string, import('./monitoring').CrisisDismissalRecord>;
  narrativeOverrides: Record<string, import('./monitoring').DailyNarrativeOverrideRecord>;
  updatedBy: string;
  updatedAt?: unknown;
}

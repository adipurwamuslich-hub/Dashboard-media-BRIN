/**
 * Phase 0 Payload-First Security TDD Spec for Firestore Rules.
 * Verifies that all Dirty Dozen attack payloads are denied by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'anonymous' | 'unverified_owner' | 'non_owner_user' | 'owner';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Anonymous user attempting to update dashboardState/shared',
    collectionPath: 'dashboardState/shared',
    operation: 'update',
    actor: 'anonymous',
    payload: {
      toneOverrides: {},
      crisisDismissals: {},
      narrativeOverrides: {},
      updatedBy: 'Anon',
      updatedAt: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Signed-in non-owner attempting to update dashboardState/shared',
    collectionPath: 'dashboardState/shared',
    operation: 'update',
    actor: 'non_owner_user',
    payload: {
      toneOverrides: {},
      crisisDismissals: {},
      narrativeOverrides: {},
      updatedBy: 'other@example.com',
      updatedAt: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email owner spoof writing dashboardState/shared',
    collectionPath: 'dashboardState/shared',
    operation: 'update',
    actor: 'unverified_owner',
    payload: {
      toneOverrides: {},
      crisisDismissals: {},
      narrativeOverrides: {},
      updatedBy: 'Spoof',
      updatedAt: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email owner spoof writing passwordMeta/owner',
    collectionPath: 'passwordMeta/owner',
    operation: 'create',
    actor: 'unverified_owner',
    payload: {
      slot: 'owner',
      enabled: true,
      activeHash: 'a'.repeat(64),
      updatedAt: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Anonymous list query on dashboardState',
    collectionPath: 'dashboardState',
    operation: 'list',
    actor: 'anonymous',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Reading arbitrary docId other than shared in dashboardState',
    collectionPath: 'dashboardState/private',
    operation: 'get',
    actor: 'anonymous',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Non-owner reading passwordMeta/owner',
    collectionPath: 'passwordMeta/owner',
    operation: 'get',
    actor: 'non_owner_user',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-owner listing passwordVault',
    collectionPath: 'passwordVault',
    operation: 'list',
    actor: 'non_owner_user',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Legacy collection accessMembers denied by default-deny',
    collectionPath: 'accessMembers/anyUid',
    operation: 'create',
    actor: 'non_owner_user',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Shadow ghost field injection on dashboardState/shared',
    collectionPath: 'dashboardState/shared',
    operation: 'update',
    actor: 'owner',
    payload: {
      toneOverrides: {},
      crisisDismissals: {},
      narrativeOverrides: {},
      updatedBy: 'Pemilik Dasbor BRIN',
      ghost: true,
      updatedAt: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged timestamp on passwordMeta/owner',
    collectionPath: 'passwordMeta/owner',
    operation: 'create',
    actor: 'owner',
    payload: {
      slot: 'owner',
      enabled: true,
      activeHash: 'b'.repeat(64),
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID poisoning in passwordVault path',
    collectionPath: 'passwordVault/bad..id$poison',
    operation: 'create',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
  },
];

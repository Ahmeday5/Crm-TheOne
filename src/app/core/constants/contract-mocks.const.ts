/**
 * Contract-first switches for the "Client Portal v2" backend work.
 *
 * Every area below already has its real HTTP adapter written against the
 * agreed contract (`backend-prompt-client-portal-v2.md`). While the backend
 * is being built, an area marked `true` runs on an in-memory mock adapter
 * with the exact same interface, so the screens can be used and reviewed now.
 *
 * When the backend ships an area: flip it to `false`. Nothing else changes.
 * A small "بيانات تجريبية" ribbon is shown on screens running on a mock.
 */
export const CONTRACT_MOCKS = {
  /** `ClientPortal/*` — magic-link session + the whole client portal. */
  clientPortal: false,
  /** `ClientPortalLinks/*` + `ManagerProjects/{id}/client-link` — the admin link card. */
  clientLinks: false,
  /** `…/{id}/credentials` + `…/{id}/releases` — the deliverables tab. */
  deliverables: false,
  /** `DeveloperProjects/{id}/milestones` — developers editing milestones (admin side is live). */
  developerMilestones: false,
  /** `PaymentMethods/*`, `PaymentRequests/*`, `PublicPayments/*` — payment links from the chat (`docs/api/payments.md`). */
  payments: false,
  /**
   * Client requests v3 — target picker + Admin triage gate
   * (`docs/backend-prompt-client-requests-triage.md`): `ClientPortal/…/requests*`,
   * `ClientPortal/Projects/{id}/request-options`, `ClientRequests/*`,
   * `ManagerProjects/{id}/client-requests*`, `ManagerProjects/{id}/surfaces*`.
   * Portal + staff share ONE mock store (localStorage, synced across tabs).
   */
  clientRequestsTriage: false,
  /**
   * Goals v2 (`docs/backend-prompt-goals-v2.md`): `Status` (expired hidden by
   * default) + `Year`/`Month` on `Goals` / `Goals/my`, `Goals/status-counts`,
   * and the fixed `Goals/Leaderboard`. While `true`, the same filters run
   * client-side on the real goal lists and the board is built from them
   * (`features/goals/data/goals-v2.fallback.ts` — delete it after the flip).
   */
  goalsV2: false,
} as const;

export type ContractArea = keyof typeof CONTRACT_MOCKS;

export function isMocked(area: ContractArea): boolean {
  return CONTRACT_MOCKS[area];
}

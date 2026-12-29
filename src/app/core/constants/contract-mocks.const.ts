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
  /**
   * `CustomerFollowUps/*` — the customer follow-up page (buyers + contracts +
   * follow-up log). The mock lives in `features/customer-follow-up/data/mock`.
   */
  customerFollowUps: false,

  /**
   * Dynamic roles & permissions (RBAC) — `docs/backend-prompt-rbac-and-marketing-routing.md` §A:
   * `Rbac/permissions/catalog`, `Rbac/permissions/me`, `Rbac/roles*`, `Auth/users/{id}/role`.
   * While `true`, the catalog + a seed matrix that reproduces today's behaviour
   * run from an in-memory store (`core/data/rbac-mock.store.ts`), so the admin
   * roles screen and the global `*appCan` work end-to-end before the backend ships.
   */
  rbac: false,
  /**
   * Marketing request routing (requester picks an assignee) + task replies
   * (file + comment, not just status) — `docs/backend-prompt-rbac-and-marketing-routing.md` §B.
   * Shares the marketing mock DB; independent of `marketingWork` so it can flip alone.
   */
  marketingRequestsRouting: false,

  // ── Marketing Hub (`docs/backend-prompt-marketing-hub.md` §29) ──
  // One shared mock DB (`features/marketing/data/mock`) — synced across tabs.
  /** §3 permissions/titles, §4 settings, §5 media, §20.2 team members. */
  marketingCore: false,
  /** §11 requests, §12 content/categories/calendar, §18 tasks, §19 projects, §20 team, §25 ideas. */
  marketingWork: false,
  /** §21 budgets + expenses, §7.1/7.6 campaign actual spend. */
  marketingBudget: false,
  /** §6 overview, §7.2–7.5 campaigns extras, §8 performance, §9 lead stats, §22 reports, §23 sales analysis, §24 competitors. */
  marketingAnalytics: false,
  /** §26 automations. */
  marketingAutomation: false,
  /** §27 AI assistant. */
  marketingAi: false,
  /** §10 lead forms (+ public `Leads/WebForm`). */
  marketingLeadForms: false,
  /** §13 social accounts, §14 platform connections (OAuth). */
  marketingSocialAccounts: false,
  /** §15 publishing. */
  marketingPublishing: false,
  /** §16 social inbox. */
  marketingSocialInbox: false,
  /** §17 ad launches. */
  marketingAds: false,
} as const;

export type ContractArea = keyof typeof CONTRACT_MOCKS;

export function isMocked(area: ContractArea): boolean {
  return CONTRACT_MOCKS[area];
}

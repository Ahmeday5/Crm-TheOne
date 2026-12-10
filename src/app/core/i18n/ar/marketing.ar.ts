import { TranslationFile } from '../i18n.types';
import common from './marketing/common.ar';
import nav from './marketing/nav.ar';
import enums from './marketing/enums.ar';
import overview from './marketing/overview.ar';
import campaigns from './marketing/campaigns.ar';
import performance from './marketing/performance.ar';
import leads from './marketing/leads.ar';
import leadForms from './marketing/leadForms.ar';
import requests from './marketing/requests.ar';
import content from './marketing/content.ar';
import calendar from './marketing/calendar.ar';
import social from './marketing/social.ar';
import connections from './marketing/connections.ar';
import publishing from './marketing/publishing.ar';
import ads from './marketing/ads.ar';
import tasks from './marketing/tasks.ar';
import projects from './marketing/projects.ar';
import team from './marketing/team.ar';
import budget from './marketing/budget.ar';
import reports from './marketing/reports.ar';
import salesAnalysis from './marketing/salesAnalysis.ar';
import competitors from './marketing/competitors.ar';
import ideas from './marketing/ideas.ar';
import automation from './marketing/automation.ar';
import assistant from './marketing/assistant.ar';
import permissions from './marketing/permissions.ar';
import settings from './marketing/settings.ar';

/**
 * Marketing Hub (`/marketing`) — one namespace, one part file per page so
 * each screen owns its strings (`marketing/<part>.ar.ts`).
 */
const marketing: TranslationFile<'marketing'> = {
  marketing: {
    common,
    nav,
    enums,
    overview,
    campaigns,
    performance,
    leads,
    leadForms,
    requests,
    content,
    calendar,
    social,
    connections,
    publishing,
    ads,
    tasks,
    projects,
    team,
    budget,
    reports,
    salesAnalysis,
    competitors,
    ideas,
    automation,
    assistant,
    permissions,
    settings,
  },
};

export default marketing;

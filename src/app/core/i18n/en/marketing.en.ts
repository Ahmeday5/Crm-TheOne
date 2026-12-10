import { TranslationFile } from '../i18n.types';
import common from './marketing/common.en';
import nav from './marketing/nav.en';
import enums from './marketing/enums.en';
import overview from './marketing/overview.en';
import campaigns from './marketing/campaigns.en';
import performance from './marketing/performance.en';
import leads from './marketing/leads.en';
import leadForms from './marketing/leadForms.en';
import requests from './marketing/requests.en';
import content from './marketing/content.en';
import calendar from './marketing/calendar.en';
import social from './marketing/social.en';
import connections from './marketing/connections.en';
import publishing from './marketing/publishing.en';
import ads from './marketing/ads.en';
import tasks from './marketing/tasks.en';
import projects from './marketing/projects.en';
import team from './marketing/team.en';
import budget from './marketing/budget.en';
import reports from './marketing/reports.en';
import salesAnalysis from './marketing/salesAnalysis.en';
import competitors from './marketing/competitors.en';
import ideas from './marketing/ideas.en';
import automation from './marketing/automation.en';
import assistant from './marketing/assistant.en';
import permissions from './marketing/permissions.en';
import settings from './marketing/settings.en';

/**
 * Marketing Hub (`/marketing`) — one namespace, one part file per page so
 * each screen owns its strings (`marketing/<part>.en.ts`).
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

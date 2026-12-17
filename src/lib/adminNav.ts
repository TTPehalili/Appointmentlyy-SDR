import type { Permission } from '@/lib/permissions';
import type { AdminControlSection } from '@/components/AdminControlCentre';

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  permission: Permission;
  /** Section rendered by the shared AdminControlCentre instance (kept mounted across sections). */
  controlSection?: AdminControlSection;
  /** Old names, so ⌘K finds them. */
  keywords?: string;
  /** Only for platform staff signed in to the Appointmentlyy workspace itself (not while viewing a client). */
  ownerWorkspaceOnly?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

/**
 * Admin settings shell (redesign spec 3.4). Every management tool lives here, at most
 * two clicks away: Admin, then the section.
 * DESIGN-NOTE: sections without an existing tool (General, Teams, Pipeline stages,
 * Buyer personas, Cadences, Import/export) are left out until they exist, rather
 * than shipping empty pages.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'members', label: 'Members', href: '/admin/members', permission: 'adminOrg', controlSection: 'people', keywords: 'people seats users invite' },
      { id: 'rep-roster', label: 'Rep roster', href: '/admin/rep-roster', permission: 'admin', controlSection: 'reps', keywords: 'sales reps floor performance' },
      { id: 'certification', label: 'Certification', href: '/admin/reps', permission: 'admin', keywords: 'reps certification trials certificate' },
      { id: 'roles', label: 'Roles & permissions', href: '/admin/roles', permission: 'adminOrg', controlSection: 'access', keywords: 'module access permission matrix' },
    ],
  },
  {
    label: 'Sales setup',
    items: [
      { id: 'playbooks', label: 'Playbooks', href: '/admin/frameworks', permission: 'admin', keywords: 'upload playbook ingestion ai vectorizer frameworks' },
      { id: 'call-outcomes', label: 'Call outcomes', href: '/admin/call-outcomes', permission: 'admin', keywords: 'call dispositions campaign rules' },
      { id: 'company-profile', label: 'Company profile', href: '/admin/company-profile', permission: 'adminOrg', keywords: 'company profile services usp offer meeting plans one-pager what we sell' },
      { id: 'training', label: 'Training modules', href: '/admin/training', permission: 'admin', controlSection: 'modules', keywords: 'modules courses' },
    ],
  },
  {
    label: 'Data',
    items: [
      { id: 'lead-credits', label: 'Lead credits & quota', href: '/admin/lead-credits', permission: 'admin', keywords: 'icp quota top up credits records stage master engine key' },
      { id: 'leads', label: 'Leads & cadences', href: '/admin/leads', permission: 'admin', controlSection: 'leads', keywords: 'leads cadence crm csv' },
      { id: 'campaign-leads', label: 'Campaign leads', href: '/admin/campaigns/enterprise-outbound/leads', permission: 'admin', keywords: 'campaign batch assign' },
      { id: 'do-not-contact', label: 'Do Not Contact', href: '/admin/do-not-contact', permission: 'adminOrg', keywords: 'dnc do not call suppression opt out unsubscribe compliance tcpa' },
    ],
  },
  {
    label: 'Automation',
    items: [{ id: 'workflows', label: 'Workflows', href: '/admin/workflows', permission: 'adminOrg', keywords: 'workflow studio automation assistant' }],
  },
  {
    label: 'Integrations',
    items: [
      { id: 'integrations', label: 'Integrations', href: '/admin/integrations', permission: 'adminOrg', keywords: 'webhooks zapier make crm sync delivery log zoho hubspot gohighlevel salesforce signing secret' },
      { id: 'crm', label: 'CRM & field mapping', href: '/admin/crm', permission: 'adminOrg', keywords: 'universal crm mapper hubspot salesforce' },
      { id: 'mcp', label: 'MCP server & webhooks', href: '/admin/mcp', permission: 'platform', keywords: 'mcp ingress api developer gateway' },
      { id: 'ai-providers', label: 'AI providers', href: '/admin/ai-providers', permission: 'adminOrg', keywords: 'byok ai vault keys' },
      { id: 'phone-system', label: 'Phone system', href: '/admin/phone-system', permission: 'adminOrg', keywords: 'vicidial dialer telephony calls sip click to call' },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'domains', label: 'Branding & domains', href: '/admin/domains', permission: 'adminOrg', keywords: 'custom domains white-label dns' },
      { id: 'appearance', label: 'Appearance', href: '/admin/appearance', permission: 'adminOrg', keywords: 'selection colour color selected state toggles tabs chips theme light dark mode' },
      { id: 'billing', label: 'Billing', href: '/admin/billing', permission: 'platform', keywords: 'billing invoicing invoices plan' },
      { id: 'support', label: 'Support', href: '/admin/support', permission: 'admin', keywords: 'support tickets help desk' },
      { id: 'audit', label: 'Audit log', href: '/admin/audit', permission: 'adminOrg', controlSection: 'audit', keywords: 'audit trail security events' },
    ],
  },
];

/** Platform Console (Super Admin only): cross-tenant tools. */
export const PLATFORM_NAV: AdminNavGroup[] = [
  {
    label: 'Platform',
    items: [
      { id: 'tenants', label: 'Tenants', href: '/platform/tenants', permission: 'platform', controlSection: 'tenants', keywords: 'tenants client access provisioning new workspace' },
      { id: 'support-desk', label: 'Support desk', href: '/platform/support', permission: 'platform', keywords: 'ticket triage admin desk' },
      { id: 'ops-intel', label: 'Operations intel', href: '/platform/ops-intel', permission: 'platform', keywords: 'executive assistant' },
      { id: 'job-signals', label: 'Job signals radar', href: '/platform/job-signals', permission: 'platform', keywords: 'job radar hiring signals' },
      { id: 'agreements', label: 'Agreements', href: '/platform/agreements', permission: 'platform', ownerWorkspaceOnly: true, keywords: 'agreements e-signature esign sign contract proposal uat certificate delivery report countersign docusign' },
      { id: 'client-projects', label: 'Client Projects', href: '/platform/client-projects', permission: 'platform', ownerWorkspaceOnly: true, keywords: 'client projects onboarding project board roadmap sop tasks milestones uat defects delivery jira trello kanban' },
      { id: 'calendar', label: 'Calendar & Booking', href: '/platform/calendar', permission: 'platform', ownerWorkspaceOnly: true, keywords: 'calendar booking calendly google meet recurring invites wbr schedule reminders availability' },
      { id: 'announcements', label: 'Announcements', href: '/platform/announcements', permission: 'platform', keywords: 'announcements release notes updates maintenance ribbon banner' },
      { id: 'flags', label: 'Feature flags', href: '/platform/flags', permission: 'platform', keywords: 'flags rollout' },
    ],
  },
];

export function findNavItem(groups: AdminNavGroup[], pathname: string): AdminNavItem | undefined {
  const all = groups.flatMap((g) => g.items);
  // Longest matching prefix wins (e.g. /admin/campaigns/... vs /admin).
  return all
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`) || (i.id === 'campaign-leads' && pathname.startsWith('/admin/campaigns')))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

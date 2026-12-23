export interface DemoCompany {
  id: string;
  companyName: string;
  companyDomain: string;
  linkedinIndustry: string;
  country: string;
  workplace: 'remote' | 'hybrid' | 'onsite';
  matchedTerms: string[];
  jobTitle: string;
  location: string;
  postedAt: string;
  jobUrl: string;
  excerpt: string;
  decisionMakers: Array<{
    name: string;
    title: string;
    email: string;
    phone: string;
    linkedinUrl: string;
  }>;
}

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    id: 'demo_co_1',
    companyName: 'Harborview Realty Partners',
    companyDomain: 'harborviewrealty.com',
    linkedinIndustry: 'Real Estate',
    country: 'US',
    workplace: 'remote',
    matchedTerms: ['Executive Assistant', 'Follow Up Boss', 'GoHighLevel'],
    jobTitle: 'Remote Executive Assistant & Operations Coordinator',
    location: 'Austin, TX (Remote US)',
    postedAt: '2 days ago',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'Seeking a proactive Executive Assistant to manage calendar, inbox triage, listing coordination, and CRM workflows inside Follow Up Boss and GoHighLevel...',
    decisionMakers: [
      {
        name: 'Rachel Simmons',
        title: 'Managing Partner & Founder',
        email: 'rachel@harborviewrealty.com',
        phone: '+1 (512) 555-0148',
        linkedinUrl: 'https://www.linkedin.com/in/rachel-simmons-demo',
      },
      {
        name: 'Marcus Vance',
        title: 'Director of Operations',
        email: 'mvance@harborviewrealty.com',
        phone: '+1 (512) 555-0192',
        linkedinUrl: 'https://www.linkedin.com/in/marcus-vance-demo',
      },
    ],
  },
  {
    id: 'demo_co_2',
    companyName: 'BrightLedger Advisory Group',
    companyDomain: 'brightledger.com.au',
    linkedinIndustry: 'Accounting',
    country: 'AU',
    workplace: 'remote',
    matchedTerms: ['Bookkeeper', 'Xero', 'QuickBooks'],
    jobTitle: 'Senior Bookkeeper (Xero & QuickBooks Cloud)',
    location: 'Sydney, NSW (Remote AU)',
    postedAt: 'Yesterday',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'Growing Australian advisory firm hiring an experienced Bookkeeper to handle BAS prep, bank reconciliations, payroll, and monthly Xero/QuickBooks reporting...',
    decisionMakers: [
      {
        name: 'Callum Reid',
        title: 'Principal & Founder',
        email: 'callum@brightledger.com.au',
        phone: '+61 2 8000 4120',
        linkedinUrl: 'https://www.linkedin.com/in/callum-reid-demo',
      },
    ],
  },
  {
    id: 'demo_co_3',
    companyName: 'ScalePulse Growth Studio',
    companyDomain: 'scalepulse.io',
    linkedinIndustry: 'Marketing Services',
    country: 'US',
    workplace: 'remote',
    matchedTerms: ['GoHighLevel Specialist', 'Zapier', 'Klaviyo'],
    jobTitle: 'GoHighLevel & Marketing Automation Specialist',
    location: 'Denver, CO (Remote)',
    postedAt: '1 day ago',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'Looking for a hands-on GoHighLevel Specialist to build client pipelines, SMS/email follow-up automations, Zapier webhooks, and Klaviyo flows...',
    decisionMakers: [
      {
        name: 'Devon Brooks',
        title: 'CEO & Co-Founder',
        email: 'devon@scalepulse.io',
        phone: '+1 (303) 555-0174',
        linkedinUrl: 'https://www.linkedin.com/in/devon-brooks-demo',
      },
      {
        name: 'Hannah Park',
        title: 'Head of Client Delivery',
        email: 'hannah@scalepulse.io',
        phone: '+1 (303) 555-0181',
        linkedinUrl: 'https://www.linkedin.com/in/hannah-park-demo',
      },
    ],
  },
  {
    id: 'demo_co_4',
    companyName: 'Velvet & Pine E-Commerce',
    companyDomain: 'velvetandpine.co',
    linkedinIndustry: 'Retail',
    country: 'GB',
    workplace: 'remote',
    matchedTerms: ['Shopify Manager', 'Klaviyo', 'Video Editor'],
    jobTitle: 'Shopify Store Manager & Content Coordinator',
    location: 'London, UK (Remote)',
    postedAt: '3 days ago',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'DTC lifestyle brand hiring a Shopify Manager to oversee product launches, Klaviyo email campaigns, customer support macros, and short-form video assets...',
    decisionMakers: [
      {
        name: 'Olivia Bennett',
        title: 'Founder & Creative Director',
        email: 'olivia@velvetandpine.co',
        phone: '+44 20 7946 0821',
        linkedinUrl: 'https://www.linkedin.com/in/olivia-bennett-demo',
      },
    ],
  },
  {
    id: 'demo_co_5',
    companyName: 'CloudMetric SaaS Inc.',
    companyDomain: 'cloudmetric.ai',
    linkedinIndustry: 'Software Development',
    country: 'US',
    workplace: 'remote',
    matchedTerms: ['Appointment Setter', 'HubSpot', 'Apollo'],
    jobTitle: 'Outbound B2B Appointment Setter / SDR',
    location: 'New York, NY (Remote US)',
    postedAt: 'Today',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'Series A B2B SaaS team hiring outbound Appointment Setters to book 15+ qualified founder demos/month using HubSpot, Apollo, and LinkedIn outreach...',
    decisionMakers: [
      {
        name: 'Jason Morales',
        title: 'VP of Sales',
        email: 'jmorales@cloudmetric.ai',
        phone: '+1 (646) 555-0133',
        linkedinUrl: 'https://www.linkedin.com/in/jason-morales-demo',
      },
    ],
  },
  {
    id: 'demo_co_6',
    companyName: 'ClearSmile Dental Collective',
    companyDomain: 'clearsmilegroup.com',
    linkedinIndustry: 'Dentists',
    country: 'CA',
    workplace: 'hybrid',
    matchedTerms: ['Virtual Assistant', 'Social Media Manager', 'Admin'],
    jobTitle: 'Virtual Assistant & Patient Intake Coordinator',
    location: 'Toronto, ON (Hybrid / Remote)',
    postedAt: '2 days ago',
    jobUrl: 'https://www.linkedin.com/jobs/',
    excerpt:
      'Multi-clinic dental group seeking a reliable Virtual Assistant to manage patient scheduling, insurance follow-ups, Google reviews, and weekly social posts...',
    decisionMakers: [
      {
        name: 'Dr. Priya Nair',
        title: 'Founder & Clinical Director',
        email: 'pnair@clearsmilegroup.com',
        phone: '+1 (416) 555-0165',
        linkedinUrl: 'https://www.linkedin.com/in/priya-nair-demo',
      },
    ],
  },
];

export const INITIAL_DEMO_WATCHERS = [
  {
    id: 'demo_w_1',
    name: 'Executive Assistant',
    industries: ['Real Estate', 'Software Development'],
    countries: ['US', 'AU'],
    workplace_type: 'remote',
    frequency: 'daily',
    is_active: true,
  },
  {
    id: 'demo_w_2',
    name: 'Bookkeeper (Xero / QuickBooks)',
    industries: ['Accounting', 'Financial Services'],
    countries: ['AU', 'US'],
    workplace_type: 'any',
    frequency: 'daily',
    is_active: true,
  },
  {
    id: 'demo_w_3',
    name: 'GoHighLevel Specialist',
    industries: ['Marketing Services'],
    countries: ['US', 'GB'],
    workplace_type: 'remote',
    frequency: 'daily',
    is_active: true,
  },
];

export const INITIAL_DEMO_LEADS = [
  {
    id: 'demo_lead_1',
    company_name: 'Harborview Realty Partners',
    company_domain: 'harborviewrealty.com',
    linkedin_industry: 'Real Estate',
    job_title: 'Remote Executive Assistant & Operations Coordinator',
    job_url: 'https://www.linkedin.com/jobs/',
    matched_terms: ['Executive Assistant', 'GoHighLevel'],
    job_excerpt:
      'Seeking a proactive Executive Assistant to manage calendar, inbox triage, listing coordination, and CRM workflows inside Follow Up Boss and GoHighLevel...',
    contact_name: 'Rachel Simmons',
    contact_title: 'Managing Partner & Founder',
    email: 'rachel@harborviewrealty.com',
    phone: '+1 (512) 555-0148',
    linkedin_url: 'https://www.linkedin.com/in/rachel-simmons-demo',
  },
  {
    id: 'demo_lead_2',
    company_name: 'BrightLedger Advisory Group',
    company_domain: 'brightledger.com.au',
    linkedin_industry: 'Accounting',
    job_title: 'Senior Bookkeeper (Xero & QuickBooks Cloud)',
    job_url: 'https://www.linkedin.com/jobs/',
    matched_terms: ['Bookkeeper', 'Xero', 'QuickBooks'],
    job_excerpt:
      'Growing Australian advisory firm hiring an experienced Bookkeeper to handle BAS prep, bank reconciliations, payroll, and monthly Xero/QuickBooks reporting...',
    contact_name: 'Callum Reid',
    contact_title: 'Principal & Founder',
    email: 'callum@brightledger.com.au',
    phone: '+61 2 8000 4120',
    linkedin_url: 'https://www.linkedin.com/in/callum-reid-demo',
  },
];

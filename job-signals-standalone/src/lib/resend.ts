const RESEND_API = 'https://api.resend.com/emails';

async function sendEmail(params: { to: string | string[]; subject: string; html: string }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.RESEND_FROM_EMAIL || 'Job Signals <alerts@appointmentlyy.com>').trim();
  if (!apiKey) {
    console.warn('[Resend] RESEND_API_KEY not configured; skipping email:', params.subject);
    return { ok: false, skipped: true };
  }

  const res = await fetch(RESEND_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(params.to) ? params.to : [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[Resend] send failed:', res.status, errText);
    return { ok: false, status: res.status };
  }
  return { ok: true };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendSignalDigestEmail(params: {
  to: string;
  watcherId: string;
  watcherName: string;
  postings: Array<{
    companyName: string;
    jobTitle: string;
    linkedinIndustry: string;
    jobExcerpt: string;
    jobUrl: string;
  }>;
}) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3005').replace(/\/$/, '');
  const dashboardUrl = `${appUrl}/dashboard?watcher=${encodeURIComponent(params.watcherId)}&onlyNew=1`;
  const preview = params.postings.slice(0, 6);

  const rowsHtml = preview
    .map(
      (p) => `
      <tr>
        <td style="padding:14px 0;border-bottom:1px solid #E7E5E4;">
          <div style="font-weight:600;color:#1C1917;font-size:15px;">${escapeHtml(p.companyName)}${
            p.linkedinIndustry
              ? ` <span style="font-weight:500;font-size:12px;color:#57534D;background:#F5F5F4;padding:2px 8px;border-radius:99px;">${escapeHtml(p.linkedinIndustry)}</span>`
              : ''
          }</div>
          <div style="color:#D90036;font-size:14px;font-weight:600;margin-top:2px;">${escapeHtml(p.jobTitle)}</div>
          ${
            p.jobExcerpt
              ? `<div style="color:#57534D;font-size:13px;line-height:1.5;margin-top:6px;">${escapeHtml(p.jobExcerpt.slice(0, 200))}</div>`
              : ''
          }
        </td>
      </tr>`,
    )
    .join('');

  const html = `
  <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#FAF9F5;color:#1C1917;">
    <div style="background:#FFFFFF;border:1px solid #E7E5E4;border-radius:12px;padding:28px;">
      <div style="font-size:12px;font-weight:600;color:#D90036;text-transform:uppercase;letter-spacing:0.04em;">Job Signals Alert</div>
      <h1 style="font-size:22px;margin:8px 0 4px;color:#1C1917;">${params.postings.length} new hiring signal${
        params.postings.length === 1 ? '' : 's'
      } for “${escapeHtml(params.watcherName)}”</h1>
      <p style="font-size:14px;color:#57534D;margin:0 0 18px;">Reach out before 100+ applicants flood the job post. Open your dashboard to enrich decision-makers and export to CSV.</p>
      <table style="width:100%;border-collapse:collapse;">${rowsHtml}</table>
      ${
        params.postings.length > preview.length
          ? `<p style="font-size:13px;color:#57534D;margin:14px 0 0;">+ ${params.postings.length - preview.length} more new hiring signals in your dashboard.</p>`
          : ''
      }
      <div style="margin-top:24px;">
        <a href="${dashboardUrl}" style="display:inline-block;background:#D90036;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:999px;">
          Open Dashboard &amp; Enrich Leads &rarr;
        </a>
      </div>
    </div>
  </div>`;

  return sendEmail({
    to: params.to,
    subject: `${params.postings.length} new "${params.watcherName}" hiring signals`,
    html,
  });
}

export async function sendAdminPaymentNotice(params: {
  referenceCode: string;
  planName: string;
  amountUsd: number;
  buyerEmail: string;
  payerName: string;
  transferId?: string;
}) {
  const admins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!admins.length) return { ok: false, skipped: true };

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3005').replace(/\/$/, '');
  const html = `
  <div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:0 auto;padding:24px;">
    <h2 style="margin:0 0 12px;">New Wise QR Payment Submitted (${escapeHtml(params.referenceCode)})</h2>
    <p style="margin:4px 0;"><strong>Plan:</strong> ${escapeHtml(params.planName)} ($${params.amountUsd} USD)</p>
    <p style="margin:4px 0;"><strong>User Gmail:</strong> ${escapeHtml(params.buyerEmail)}</p>
    <p style="margin:4px 0;"><strong>Wise Sender Name:</strong> ${escapeHtml(params.payerName)}</p>
    ${params.transferId ? `<p style="margin:4px 0;"><strong>Wise Transfer ID:</strong> ${escapeHtml(params.transferId)}</p>` : ''}
    <div style="margin-top:20px;">
      <a href="${appUrl}/admin/payments" style="display:inline-block;background:#1C1917;color:#FFFFFF;text-decoration:none;font-weight:600;padding:10px 20px;border-radius:999px;">
        Review Screenshot &amp; Approve &rarr;
      </a>
    </div>
  </div>`;

  return sendEmail({
    to: admins,
    subject: `[Wise ${params.referenceCode}] $${params.amountUsd} ${params.planName} — ${params.payerName}`,
    html,
  });
}

export async function sendActivationWelcomeEmail(params: {
  to: string;
  planName: string;
  isUnlimited: boolean;
}) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3005').replace(/\/$/, '');
  const html = `
  <div style="font-family:Inter,system-ui,sans-serif;max-width:580px;margin:0 auto;padding:24px;background:#FAF9F5;">
    <div style="background:#FFFFFF;border:1px solid #E7E5E4;border-radius:12px;padding:28px;">
      <div style="font-size:12px;font-weight:600;color:#0E744A;text-transform:uppercase;">Account Activated</div>
      <h1 style="font-size:22px;margin:8px 0 8px;color:#1C1917;">Your ${escapeHtml(params.planName)} access is live!</h1>
      <p style="font-size:14px;color:#57534D;line-height:1.6;">
        Your Wise payment has been verified. You now have 30 days of access to the Job Signals Dashboard${
          params.isUnlimited ? ' with Unlimited Pro enrichments (up to 150/day) and 8 daily Gmail alerts' : ' with 100 enrichment credits and 2 Gmail alerts'
        }, plus your Cold Outreach AI Prompts PDF.
      </p>
      <div style="margin-top:22px;">
        <a href="${appUrl}/dashboard" style="display:inline-block;background:#D90036;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:999px;margin-right:10px;">
          Open Job Signals Dashboard &rarr;
        </a>
        <a href="${appUrl}/api/playbook/download" style="display:inline-block;background:#1C1917;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:999px;">
          Download AI Prompts PDF
        </a>
      </div>
    </div>
  </div>`;

  return sendEmail({
    to: params.to,
    subject: `Your Job Signals ${params.planName} account + AI Prompts PDF are ready!`,
    html,
  });
}

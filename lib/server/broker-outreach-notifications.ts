import 'server-only';

import { escapeEmailHtml, getEmailConfig, getPublicSiteUrl, getResendClient } from '@/lib/email';

function shell(content: string): string {
  return `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">${content}</div>`;
}

function button(url: string, label: string): string {
  return `<p><a href="${escapeEmailHtml(url)}" style="display:inline-block;background:#047857;color:white;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeEmailHtml(label)}</a></p>`;
}

function label(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function sendEmail(input: { to: string; subject: string; html: string }) {
  const config = getEmailConfig();
  await getResendClient().emails.send({
    from: config.from,
    to: input.to,
    replyTo: config.replyTo,
    subject: input.subject,
    html: input.html,
  });
}

export async function sendBrokerSubmissionConfirmationEmail(input: {
  to: string;
  businessName: string;
}) {
  const dashboardUrl = `${getPublicSiteUrl()}/loan-packaging`;
  await sendEmail({
    to: input.to,
    subject: 'Your broker package was submitted for lender outreach',
    html: shell(`
      <h2 style="margin:0 0 12px">Your package is in the lender-outreach queue</h2>
      <p>We received the completed broker package for <strong>${escapeEmailHtml(input.businessName)}</strong>.</p>
      <p>What happens next:</p>
      <ol>
        <li>We review the package for completeness and lender-readiness.</li>
        <li>We send concise lender feelers to potential lending partners.</li>
        <li>When a lender is interested, we coordinate the full-package handoff and next steps.</li>
      </ol>
      ${button(dashboardUrl, 'View Outreach Status')}
      <p style="color:#64748b;font-size:13px">Your borrower dashboard will show borrower-safe outreach milestones as the file progresses.</p>
    `),
  });
}

export async function sendBrokerOutreachStageEmail(input: {
  to: string;
  businessName: string;
  status: string;
  note?: string | null;
}) {
  const dashboardUrl = `${getPublicSiteUrl()}/loan-packaging`;
  const statusLabel = label(input.status);
  const note = input.note?.trim()
    ? `<p><strong>Update note:</strong> ${escapeEmailHtml(input.note.trim())}</p>`
    : '';

  await sendEmail({
    to: input.to,
    subject: `Lender outreach update: ${statusLabel}`,
    html: shell(`
      <h2 style="margin:0 0 12px">Lender outreach update</h2>
      <p>The broker package for <strong>${escapeEmailHtml(input.businessName)}</strong> is now at <strong>${escapeEmailHtml(statusLabel)}</strong>.</p>
      ${note}
      ${button(dashboardUrl, 'View Current Status')}
      <p style="color:#64748b;font-size:13px">You can reply to this email if you have updated information that may affect lender outreach.</p>
    `),
  });
}

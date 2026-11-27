import 'server-only';

import { escapeEmailHtml, getEmailConfig, getPublicSiteUrl, getResendClient } from '@/lib/email';
import { serializeDocumentRequest, type PartnerDocumentRequest } from '@/lib/partner/document-requests';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AnyRow = Record<string, unknown>;

type RequestNotificationContext = {
  request: PartnerDocumentRequest;
  clientEmail: string;
  clientName: string;
  businessName: string;
  organizationName: string;
};

function emailShell(content: string): string {
  return `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">${content}</div>`;
}

function button(url: string, label: string): string {
  return `<p><a href="${escapeEmailHtml(url)}" style="display:inline-block;background:#1d4ed8;color:white;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeEmailHtml(label)}</a></p>`;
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

async function loadRequestNotificationContext(requestId: string): Promise<RequestNotificationContext | null> {
  const admin = getSupabaseAdmin();
  const { data: requestRow } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle();
  if (!requestRow) return null;

  const request = serializeDocumentRequest(requestRow as AnyRow);
  const [{ data: clientRow }, { data: organizationRow }] = await Promise.all([
    admin
      .from('client_accounts')
      .select('email,full_name,business_name')
      .eq('id', request.clientAccountId)
      .maybeSingle(),
    admin
      .from('organizations')
      .select('name')
      .eq('id', request.organizationId)
      .maybeSingle(),
  ]);

  const clientEmail = typeof (clientRow as AnyRow | null)?.email === 'string' ? String((clientRow as AnyRow).email) : '';
  if (!clientEmail) return null;

  return {
    request,
    clientEmail,
    clientName: typeof (clientRow as AnyRow | null)?.full_name === 'string' ? String((clientRow as AnyRow).full_name) : clientEmail,
    businessName: typeof (clientRow as AnyRow | null)?.business_name === 'string' ? String((clientRow as AnyRow).business_name) : '',
    organizationName: typeof (organizationRow as AnyRow | null)?.name === 'string' ? String((organizationRow as AnyRow).name) : 'Your financing partner',
  };
}

export async function sendClientAddedEmail(input: {
  email: string;
  organizationName: string;
  fullName?: string | null;
  businessName?: string | null;
}) {
  const siteUrl = getPublicSiteUrl();
  const loginUrl = `${siteUrl}/login?redirectTo=${encodeURIComponent('/customer-dashboard')}`;
  const org = escapeEmailHtml(input.organizationName);
  const business = input.businessName ? `<p><strong>Business:</strong> ${escapeEmailHtml(input.businessName)}</p>` : '';

  await sendEmail({
    to: input.email,
    subject: `${input.organizationName} added you to their financing workspace`,
    html: emailShell(`
      <h2 style="color:#1d4ed8">${org} added you to their financing workspace</h2>
      <p>They are using Business Lending Advocate to organize loan-readiness documents and financing evidence.</p>
      ${business}
      <p>Create or sign in to your workspace with this email address to see requested documents, complete guided templates, and track next steps.</p>
      ${button(loginUrl, 'Open Your Workspace')}
    `),
  });
}

export async function sendClientInvitationEmail(input: {
  email: string;
  organizationName: string;
  invitationUrl: string;
  fullName?: string | null;
  businessName?: string | null;
}) {
  const org = escapeEmailHtml(input.organizationName);
  const business = input.businessName ? `<p><strong>Business:</strong> ${escapeEmailHtml(input.businessName)}</p>` : '';

  await sendEmail({
    to: input.email,
    subject: `${input.organizationName} invited you to their secure financing workspace`,
    html: emailShell(`
      <h2 style="color:#1d4ed8">${org} invited you to collaborate securely</h2>
      <p>They are using Business Lending Advocate to organize loan-readiness documents and financing evidence.</p>
      ${business}
      <p>For your security, this invitation must be explicitly accepted while signed in with this email address. The link expires in 14 days.</p>
      ${button(input.invitationUrl, 'Accept Secure Invitation')}
    `),
  });
}

export async function sendClientInvitationAcceptedEmail(input: {
  inviterEmail: string;
  clientEmail: string;
  clientName?: string | null;
  organizationName: string;
}) {
  const org = escapeEmailHtml(input.organizationName);
  const client = escapeEmailHtml(input.clientName || input.clientEmail);
  await sendEmail({
    to: input.inviterEmail,
    subject: `${client} accepted your workspace invitation`,
    html: emailShell(`
      <h2 style="color:#047857">Client invitation accepted</h2>
      <p>${client} securely connected their workspace to ${org}.</p>
      <p>You can now create document requests, track evidence, and review submissions from the Partner Portal.</p>
      ${button(`${getPublicSiteUrl()}/partner`, 'Open Partner Portal')}
    `),
  });
}

export async function sendDocumentRequestSubmittedEmail(requestId: string) {
  const context = await loadRequestNotificationContext(requestId);
  if (!context) return false;

  const admin = getSupabaseAdmin();
  const userResult = await admin.auth.admin.getUserById(context.request.requestedBy);
  const partnerEmail = userResult.data.user?.email;
  if (!partnerEmail) return false;

  const title = escapeEmailHtml(context.request.title);
  const client = escapeEmailHtml(context.clientName);
  await sendEmail({
    to: partnerEmail,
    subject: `${context.clientName} submitted ${context.request.title}`,
    html: emailShell(`
      <h2 style="color:#1d4ed8">Document submitted for review</h2>
      <p>${client} submitted evidence for <strong>${title}</strong>.</p>
      ${context.businessName ? `<p><strong>Business:</strong> ${escapeEmailHtml(context.businessName)}</p>` : ''}
      <p>Open the Partner Portal to review the evidence and approve it or request corrections.</p>
      ${button(`${getPublicSiteUrl()}/partner`, 'Review Submission')}
    `),
  });
  return true;
}

export async function sendDocumentRequestReviewedEmail(requestId: string) {
  const context = await loadRequestNotificationContext(requestId);
  if (!context || (context.request.status !== 'approved' && context.request.status !== 'rejected')) return false;

  const approved = context.request.status === 'approved';
  const title = escapeEmailHtml(context.request.title);
  const org = escapeEmailHtml(context.organizationName);
  await sendEmail({
    to: context.clientEmail,
    subject: approved ? `Approved: ${context.request.title}` : `Correction needed: ${context.request.title}`,
    html: emailShell(`
      <h2 style="color:${approved ? '#047857' : '#be123c'}">${approved ? 'Document approved' : 'Document correction needed'}</h2>
      <p>${org} reviewed <strong>${title}</strong>.</p>
      <p><strong>Status:</strong> ${approved ? 'Approved' : 'Correction requested'}</p>
      ${context.request.reviewNote ? `<p><strong>Review note:</strong> ${escapeEmailHtml(context.request.reviewNote)}</p>` : ''}
      ${button(`${getPublicSiteUrl()}/customer-dashboard`, 'Open Your Dashboard')}
    `),
  });
  return true;
}

export async function sendDocumentRequestNoteEmail(requestId: string, actorRole: 'partner' | 'borrower') {
  const context = await loadRequestNotificationContext(requestId);
  if (!context) return false;

  let recipient: string | null = null;
  let subject: string;
  let heading: string;
  let message: string;

  if (actorRole === 'borrower') {
    const admin = getSupabaseAdmin();
    const userResult = await admin.auth.admin.getUserById(context.request.requestedBy);
    recipient = userResult.data.user?.email ?? null;
    subject = `${context.clientName} added a note to ${context.request.title}`;
    heading = 'Borrower note added';
    message = `${escapeEmailHtml(context.clientName)} added a note to <strong>${escapeEmailHtml(context.request.title)}</strong>. Sign in to read the note and review the request.`;
  } else {
    recipient = context.clientEmail;
    subject = `${context.organizationName} added a note to ${context.request.title}`;
    heading = 'Partner note added';
    message = `${escapeEmailHtml(context.organizationName)} added a note to <strong>${escapeEmailHtml(context.request.title)}</strong>. Sign in to read it in your dashboard.`;
  }

  if (!recipient) return false;
  await sendEmail({
    to: recipient,
    subject,
    html: emailShell(`
      <h2 style="color:#1d4ed8">${heading}</h2>
      <p>${message}</p>
      ${button(`${getPublicSiteUrl()}${actorRole === 'borrower' ? '/partner' : '/customer-dashboard'}`, actorRole === 'borrower' ? 'Open Partner Portal' : 'Open Your Dashboard')}
    `),
  });
  return true;
}

export async function sendDocumentRequestReminderEmail(requestId: string) {
  const context = await loadRequestNotificationContext(requestId);
  if (!context) return false;

  const title = escapeEmailHtml(context.request.title);
  const org = escapeEmailHtml(context.organizationName);
  await sendEmail({
    to: context.clientEmail,
    subject: `Reminder: ${context.request.title}`,
    html: emailShell(`
      <h2 style="color:#1d4ed8">Document reminder</h2>
      <p>${org} is still waiting on <strong>${title}</strong> for your financing file.</p>
      ${context.request.description ? `<p><strong>Instructions:</strong> ${escapeEmailHtml(context.request.description)}</p>` : ''}
      ${context.request.dueDate ? `<p><strong>Due date:</strong> ${escapeEmailHtml(context.request.dueDate)}</p>` : ''}
      ${button(`${getPublicSiteUrl()}/customer-dashboard`, 'Open Your Dashboard')}
    `),
  });
  return true;
}

import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { createTableClient } from 'zitejs/runtime';
import { zite } from 'zitejs/db';
import { effectiveRoles, isPendingStaffRow } from '@project/components/platform/permissions';
import { findAuthUser, listAuthUsers } from './platform-core.server';
import { isSafeAssetUrl, UNSAFE_ASSET_URL_MESSAGE } from '@project/components/platform/asset-urls';
const safeAsset = () => z.string().url().max(2000).refine(isSafeAssetUrl, { error: UNSAFE_ASSET_URL_MESSAGE });

const tickets = createTableClient<any, any>('SupportTickets');
const ticketMessages = createTableClient<any, any>('SupportTicketMessages');
const reports = createTableClient<any, any>('PlatformReports');
const copyrightComplaints = createTableClient<any, any>('CopyrightComplaints');
const counterNotices = createTableClient<any, any>('CopyrightCounterNotices');
const policies = createTableClient<any, any>('PolicyDocuments');
const acceptances = createTableClient<any, any>('PolicyAcceptances');
const notifications = createTableClient<any, any>('PlatformNotifications');

async function staffRole(userId: string) {
  const { records } = await zite.platformRoles.findAll({ filters: { userId, active: true }, limit: 30 });
  // Resolve delegated designations and honour staff suspension through the shared engine.
  const roles = effectiveRoles(records as any[]);
  const role = ['Owner', 'Co-owner', 'Admin', 'Moderator'].find(r => roles.includes(r)) ?? (roles.includes('Secondary Admin') ? 'Admin' : roles.includes('Supermoderator') ? 'Moderator' : undefined);
  if (!role) throw new ZiteError('FORBIDDEN', 'Authorized support or moderation staff access is required');
  if (role !== 'Owner' && role !== 'Co-owner') {
    const { records: active } = await zite.accountEnforcement.findAll({ filters: { targetUserId: userId, status: 'Active' }, limit: 50 });
    const restricted = active.some(r => ['Suspension', 'Temporary Ban', 'Permanent Ban'].includes(r.enforcementType ?? '') && (r.enforcementType === 'Permanent Ban' || !r.expiresAt || new Date(r.expiresAt).getTime() > Date.now()));
    if (restricted) throw new ZiteError('FORBIDDEN', 'This staff account is restricted and cannot exercise staff permissions');
  }
  return role;
}
async function notifyStaff(title: string, message: string, url = '/') {
  const { records } = await zite.platformRoles.findAll({ filters: { active: true }, limit: 1000 });
  const ids = [...new Set(records.filter(r => !isPendingStaffRow(r) && ['Owner', 'Co-owner', 'Admin', 'Moderator'].includes(r.role ?? '')).map(r => r.userId).filter(Boolean))] as string[];
  if (ids.length) await notifications.bulkCreate({ records: ids.map(recipientUserId => ({
    notificationTitle: title, notificationMessage: message, recipientUserId,
    notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + url, read: false,
  })) });
}
const ticketCategory = z.enum(['General', 'Reader Support', 'Author Support', 'Safety', 'Technical', 'Payment', 'Account Appeal', 'Legal']);
const ticketStatus = z.enum(['Open', 'Awaiting Support', 'Awaiting User', 'Under Review', 'Escalated', 'Resolved', 'Closed']);
const reportCategory = z.enum(['Copyright infringement', 'Plagiarism', 'Stolen artwork', 'Harassment', 'Bullying', 'Threats', 'Hate or discrimination', 'Impersonation', 'Spam', 'Fake reviews', 'Fraud or scams', 'Privacy violation', 'Inappropriate content', 'Incorrect age rating', 'Unsafe content', 'Technical issue', 'Payment issue', 'Other']);

export const submitSupportTicket = signedInFn({ method: 'POST', description: 'Creates a private support ticket for the signed-in account' })
.validator(z.object({ category: ticketCategory, subject: z.string().trim().min(4).max(180), description: z.string().trim().min(10).max(6000), priority: z.enum(['Normal', 'High', 'Urgent']).default('Normal') }))
.handler(async ({ data, context }) => {
  const { records: active } = await zite.accountEnforcement.findAll({ filters: { targetUserId: context.user.id, status: 'Active' }, limit: 50 });
  if (active.some(r => ['Suspension', 'Temporary Ban', 'Permanent Ban'].includes(r.enforcementType ?? '') && (r.enforcementType === 'Permanent Ban' || !r.expiresAt || new Date(r.expiresAt).getTime() > Date.now()))) throw new ZiteError('FORBIDDEN', 'This account cannot create a new support ticket while access is restricted. Use the appeal route on the restriction notice.');
  const recent = await tickets.findAll({ filters: { requesterUserId: context.user.id }, limit: 30 });
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  if (recent.records.filter(t => new Date(t.createdAt ?? 0).getTime() > dayAgo).length >= 10) throw new ZiteError('RATE_LIMITED', 'You have reached the support ticket limit for today. Reply to an existing ticket if it is about the same issue.');
  const now = new Date().toISOString();
  const reference = 'IR-SUP-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  const ticket = await tickets.create({ record: { ticketReference: reference, requesterUserId: context.user.id, requesterEmail: context.user.email ?? '', category: data.category, subject: data.subject, description: data.description, priority: data.priority, status: 'Open', assignedAgentUserId: null, resolutionDetails: null, lastUpdatedAt: now } });
  await ticketMessages.create({ record: { messageReference: 'MSG-' + crypto.randomUUID().slice(0, 8).toUpperCase(), ticketId: ticket.id, senderUserId: context.user.id, senderRole: 'User', message: data.description, internalNote: false } });
  await notifyStaff('New INKREALM support ticket', reference + ' · ' + data.category + ' · ' + data.subject, '/');
  return { submitted: true, ticketId: ticket.id, reference };
});

export const listMySupportTickets = signedInFn({ method: 'GET', description: 'Lists only support tickets belonging to the signed-in user' }).handler(async ({ context }) => {
  const { records } = await tickets.findAll({ filters: { requesterUserId: context.user.id }, sort: [{ field: 'lastUpdatedAt', direction: 'desc' }], limit: 100 });
  return records.map(t => ({ id: t.id, reference: t.ticketReference ?? '', category: t.category ?? 'General', subject: t.subject ?? '', description: t.description ?? '', priority: t.priority ?? 'Normal', status: t.status ?? 'Open', createdAt: t.createdAt ?? '', updatedAt: t.lastUpdatedAt ?? '', resolution: t.resolutionDetails ?? '' }));
});

export const listSupportTicketMessages = signedInFn({ method: 'GET', description: 'Lists messages on a ticket after checking requester ownership or staff access' })
.validator(z.object({ ticketId: z.string() }))
.handler(async ({ data, context }) => {
  const ticket = await tickets.findOne({ id: data.ticketId });
  if (!ticket) throw new ZiteError('NOT_FOUND', 'Support ticket not found');
  const isOwner = ticket.requesterUserId === context.user.id;
  if (!isOwner) await staffRole(context.user.id);
  const { records } = await ticketMessages.findAll({ filters: { ticketId: ticket.id }, sort: [{ field: 'createdAt', direction: 'asc' }], limit: 300 });
  return records.filter(m => !isOwner || !m.internalNote).map(m => ({ id: m.id, senderRole: m.senderRole ?? 'User', message: m.message ?? '', internal: Boolean(m.internalNote), createdAt: m.createdAt ?? '' }));
});

export const replySupportTicket = signedInFn({ method: 'POST', description: 'Adds a user reply or staff response to an authorized support ticket' })
.validator(z.object({ ticketId: z.string(), message: z.string().trim().min(2).max(6000), internalNote: z.boolean().default(false) }))
.handler(async ({ data, context }) => {
  const ticket = await tickets.findOne({ id: data.ticketId });
  if (!ticket || ['Closed', 'Resolved'].includes(ticket.status ?? '')) throw new ZiteError('NOT_FOUND', 'An open support ticket was not found');
  const isOwner = ticket.requesterUserId === context.user.id;
  let role = 'User';
  if (!isOwner) role = await staffRole(context.user.id);
  if (isOwner && data.internalNote) throw new ZiteError('FORBIDDEN', 'Only authorized staff can add internal notes');
  await ticketMessages.create({ record: { messageReference: 'MSG-' + crypto.randomUUID().slice(0, 8).toUpperCase(), ticketId: ticket.id, senderUserId: context.user.id, senderRole: isOwner ? 'User' : role, message: data.message, internalNote: data.internalNote } });
  const now = new Date().toISOString();
  const nextStatus = isOwner ? 'Awaiting Support' : data.internalNote ? ticket.status : 'Awaiting User';
  await tickets.update({ id: ticket.id, record: { status: nextStatus, lastUpdatedAt: now } });
  if (isOwner) await notifyStaff('Support ticket updated', (ticket.ticketReference ?? ticket.id) + ' received a new user reply');
  else if (!data.internalNote) await notifications.create({ record: { notificationTitle: 'Support replied to your ticket', notificationMessage: 'A support agent replied to ' + (ticket.ticketReference ?? 'your ticket') + '.', recipientUserId: ticket.requesterUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
  return { sent: true, status: nextStatus };
});

export const listSupportQueueV2 = signedInFn({ method: 'GET', description: 'Lists support tickets for authorized staff with real ticket statuses' }).handler(async ({ context }) => {
  await staffRole(context.user.id);
  const { records } = await tickets.findAll({ sort: [{ field: 'lastUpdatedAt', direction: 'desc' }], limit: 500 });
  return records.map(t => ({ id: t.id, reference: t.ticketReference ?? '', requesterId: t.requesterUserId ?? '', email: t.requesterEmail ?? '', category: t.category ?? 'General', subject: t.subject ?? '', description: t.description ?? '', priority: t.priority ?? 'Normal', status: t.status ?? 'Open', assignedTo: t.assignedAgentUserId ?? '', createdAt: t.createdAt ?? '', updatedAt: t.lastUpdatedAt ?? '' }));
});

export const listSupportStaffDirectory = signedInFn({ method: 'GET', description: 'Lists only staff names and roles eligible for support-ticket assignment' }).handler(async ({ context }) => {
  await staffRole(context.user.id);
  const [users, roles] = await Promise.all([
    listAuthUsers().then(records=>({records})),
    zite.platformRoles.findAll({ filters: { active: true }, limit: 2000 }),
  ]);
  const staffRoles = roles.records.filter(r => !isPendingStaffRow(r) && ['Owner', 'Co-owner', 'Admin', 'Moderator'].includes(r.role ?? ''));
  const names = new Map(users.records.map(u => [u.id, u.name || u.email || 'Staff member']));
  return staffRoles.map(r => ({ userId: r.userId ?? '', name: names.get(r.userId ?? '') ?? 'Staff member', role: r.role ?? 'Moderator' }));
});

export const updateSupportTicket = signedInFn({ method: 'POST', description: 'Updates ticket assignment, priority or status for authorized support staff' })
.validator(z.object({ ticketId: z.string(), status: ticketStatus.optional(), priority: z.enum(['Normal', 'High', 'Urgent']).optional(), assignedAgentUserId: z.string().nullable().optional(), resolutionDetails: z.string().max(4000).optional() }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  const ticket = await tickets.findOne({ id: data.ticketId });
  if (!ticket) throw new ZiteError('NOT_FOUND', 'Support ticket not found');
  const record: any = { lastUpdatedAt: new Date().toISOString() };
  if (data.status) record.status = data.status;
  if (data.priority) record.priority = data.priority;
  if (data.assignedAgentUserId !== undefined) {
    if (data.assignedAgentUserId) await staffRole(data.assignedAgentUserId);
    record.assignedAgentUserId = data.assignedAgentUserId;
  }
  if (data.resolutionDetails !== undefined) record.resolutionDetails = data.resolutionDetails;
  await tickets.update({ id: ticket.id, record });
  await zite.moderationAndAudit.create({ record: { targetType: 'Support Ticket', targetId: ticket.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Support ticket updated by authorized staff.', decisionNotes: JSON.stringify({ status: data.status, priority: data.priority, assignedAgentUserId: data.assignedAgentUserId, resolutionDetails: data.resolutionDetails }), reviewedBy: context.user.id } });
  if (data.status && data.status !== ticket.status) await notifications.create({ record: { notificationTitle: 'Support ticket status updated', notificationMessage: (ticket.ticketReference ?? 'Your ticket') + ' is now ' + data.status + '.', recipientUserId: ticket.requesterUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
  if (data.assignedAgentUserId && data.assignedAgentUserId !== ticket.assignedAgentUserId) await notifications.create({ record: { notificationTitle: 'Support ticket assigned', notificationMessage: (ticket.ticketReference ?? 'A support ticket') + ' has been assigned to you.', recipientUserId: data.assignedAgentUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
  return { updated: true, actorRole: role };
});

export const submitPlatformReport = signedInFn({ method: 'POST', description: 'Submits a private report about content or account conduct' })
.validator(z.object({ category: reportCategory, targetType: z.enum(['Story', 'Chapter', 'Comment', 'Review', 'User', 'Profile', 'Artwork', 'Other']), targetId: z.string().max(200).default(''), targetUrl: safeAsset().or(z.literal('')).default(''), reportedUserId: z.string().max(200).default(''), description: z.string().trim().min(20).max(6000), evidenceUrls: z.string().max(4000).default('').refine(value=>String(value).split(/\r?\n/).map(line=>line.trim()).filter(Boolean).every(isSafeAssetUrl),{error:'Every evidence link must be an https:// URL or an app path starting with /.'}) }))
.handler(async ({ data, context }) => {
  const recent = await reports.findAll({ filters: { reporterUserId: context.user.id }, limit: 50 });
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  if (recent.records.filter(r => new Date(r.createdAt ?? 0).getTime() > dayAgo).length >= 20) throw new ZiteError('RATE_LIMITED', 'You have reached the report submission limit for today.');
  const reference = 'IR-REP-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  const row = await reports.create({ record: { reportReference: reference, reporterUserId: context.user.id, reportedUserId: data.reportedUserId || null, targetType: data.targetType, targetId: data.targetId || null, targetUrl: data.targetUrl || null, category: data.category, description: data.description, evidenceUrls: data.evidenceUrls, status: 'New', assignedReviewerUserId: null, decision: null, resolvedAt: null } });
  await notifyStaff('New INKREALM report', reference + ' · ' + data.category, '/');
  return { submitted: true, id: row.id, reference };
});

export const listMyPlatformReports = signedInFn({ method: 'GET', description: 'Lists only the reports submitted by the signed-in user without exposing internal staff notes' }).handler(async ({ context }) => {
  const { records } = await reports.findAll({ filters: { reporterUserId: context.user.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 100 });
  return records.map(r => ({ id: r.id, reference: r.reportReference ?? '', category: r.category ?? 'Other', targetType: r.targetType ?? 'Other', targetUrl: r.targetUrl ?? '', description: r.description ?? '', status: r.status ?? 'New', submittedAt: r.createdAt ?? '', decision: r.decision ?? '' }));
});

export const listPlatformReports = signedInFn({ method: 'GET', description: 'Lists private reports for authorized moderation staff' }).handler(async ({ context }) => {
  await staffRole(context.user.id);
  const { records } = await reports.findAll({ sort: [{ field: 'createdAt', direction: 'desc' }], limit: 500 });
  return records.map(r => ({ id: r.id, reference: r.reportReference ?? '', reporterId: r.reporterUserId ?? '', reportedUserId: r.reportedUserId ?? '', targetType: r.targetType ?? 'Other', targetId: r.targetId ?? '', targetUrl: r.targetUrl ?? '', category: r.category ?? 'Other', description: r.description ?? '', evidence: r.evidenceUrls ?? '', status: r.status ?? 'New', decision: r.decision ?? '', createdAt: r.createdAt ?? '' }));
});

export const updatePlatformReport = signedInFn({ method: 'POST', description: 'Updates a report investigation status and records its reviewer decision' })
.validator(z.object({ reportId: z.string(), status: z.enum(['New', 'Under Investigation', 'Awaiting Review', 'Escalated', 'Resolved', 'Dismissed']), decision: z.string().trim().min(3).max(4000).optional() }))
.handler(async ({ data, context }) => {
  await staffRole(context.user.id);
  const item = await reports.findOne({ id: data.reportId });
  if (!item) throw new ZiteError('NOT_FOUND', 'Report not found');
  await reports.update({ id: item.id, record: { status: data.status, decision: data.decision ?? item.decision ?? null, assignedReviewerUserId: context.user.id, resolvedAt: ['Resolved', 'Dismissed'].includes(data.status) ? new Date().toISOString() : null } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Platform Report', targetId: item.id, caseType: 'Community Report', caseStatus: 'Actioned', reasonAndEvidence: item.category ?? '', decisionNotes: data.status + ': ' + (data.decision ?? 'Status updated'), reviewedBy: context.user.id } });
  if (data.status !== item.status) await notifications.create({ record: { notificationTitle: 'Your INKREALM report was updated', notificationMessage: (item.reportReference ?? 'Your report') + ' is now ' + data.status + '.', recipientUserId: item.reporterUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
  return { updated: true };
});

export const submitCopyrightComplaint = publicFn({ method: 'POST', description: 'Receives a private copyright complaint with required identifying details and declarations' })
.validator(z.object({ fullName: z.string().trim().min(2).max(180), email: z.string().email().max(254), mailingAddress: z.string().trim().min(5).max(1200), authority: z.enum(['Copyright owner', 'Authorized representative']), originalWork: z.string().trim().min(20).max(6000), ownershipEvidence: z.string().trim().min(10).max(6000), infringingUrl: safeAsset(), explanation: z.string().trim().min(20).max(6000), goodFaith: z.literal(true), legalDeclaration: z.literal(true), signature: z.string().trim().min(2).max(180) }))
.handler(async ({ data }) => {
  const recent = await copyrightComplaints.findAll({ filters: { contactEmail: data.email }, limit: 30 });
  const hourAgo = Date.now() - 60 * 60 * 1000;
  if (recent.records.filter(c => new Date(c.submittedAt ?? c.createdAt ?? 0).getTime() > hourAgo).length >= 5) throw new ZiteError('RATE_LIMITED', 'This contact email has reached the copyright complaint submission limit for this hour.');
  const reference = 'IR-COPY-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  const row = await copyrightComplaints.create({ record: { complaintReference: reference, complainantFullName: data.fullName, contactEmail: data.email, mailingAddress: data.mailingAddress, authority: data.authority, originalWorkDescription: data.originalWork, ownershipEvidence: data.ownershipEvidence, infringingUrl: data.infringingUrl, explanation: data.explanation, goodFaithStatement: true, legalDeclaration: true, electronicSignature: data.signature, status: 'Received', reviewNotes: null, submittedAt: new Date().toISOString() } });
  await notifyStaff('New copyright complaint', reference + ' · received for human review', '/');
  return { submitted: true, id: row.id, reference };
});

export const listCopyrightComplaints = signedInFn({ method: 'GET', description: 'Lists confidential copyright complaints for authorized staff review' }).handler(async ({ context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Copyright complaints require Administrator or Owner access');
  const { records } = await copyrightComplaints.findAll({ sort: [{ field: 'createdAt', direction: 'desc' }], limit: 500 });
  return records.map(c => ({ id: c.id, reference: c.complaintReference ?? '', name: c.complainantFullName ?? '', email: c.contactEmail ?? '', address: c.mailingAddress ?? '', authority: c.authority ?? '', originalWork: c.originalWorkDescription ?? '', evidence: c.ownershipEvidence ?? '', url: c.infringingUrl ?? '', explanation: c.explanation ?? '', status: c.status ?? 'Received', notes: c.reviewNotes ?? '', affectedUserId: c.affectedUserId ?? '', confirmedInfringement: Boolean(c.confirmedInfringement), submittedAt: c.submittedAt ?? '' }));
});

export const updateCopyrightComplaint = signedInFn({ method: 'POST', description: 'Updates the status of a confidential copyright complaint after human review' })
.validator(z.object({ complaintId: z.string(), status: z.enum(['Received', 'Awaiting Information', 'Under Review', 'Access Restricted', 'Author Notified', 'Counter-Notice Received', 'Legal Review', 'Restored', 'Removed', 'Closed']), notes: z.string().trim().min(3).max(6000), affectedUserId: z.string().max(200).optional(), confirmedInfringement: z.boolean().default(false) }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Copyright complaint decisions require Administrator or Owner access');
  const complaint = await copyrightComplaints.findOne({ id: data.complaintId });
  if (!complaint) throw new ZiteError('NOT_FOUND', 'Copyright complaint not found');
  const affectedUserId = data.affectedUserId ?? complaint.affectedUserId;
  if (data.confirmedInfringement && (data.status !== 'Removed' || !affectedUserId)) throw new ZiteError('CONFLICT', 'A confirmed infringement record requires a completed removal decision and a verified affected account.');
  await copyrightComplaints.update({ id: complaint.id, record: { status: data.status, reviewNotes: data.notes, confirmedInfringement: data.confirmedInfringement, ...(data.affectedUserId !== undefined ? { affectedUserId: data.affectedUserId } : {}) } });
  if (data.confirmedInfringement) {
    const existing = await repeatInfringerRecords.findAll({ filters: { userId: affectedUserId, confirmedComplaintReference: complaint.complaintReference }, limit: 1 });
    if (!existing.records.length) await repeatInfringerRecords.create({ record: { recordReference: 'IR-REPEAT-' + crypto.randomUUID().slice(0,8).toUpperCase(), userId: affectedUserId, confirmedComplaintReference: complaint.complaintReference, confirmedIncident: data.notes, evidenceReference: complaint.infringingUrl ?? '', enforcementOutcome: 'Confirmed copyright infringement; any account enforcement is a separate proportionate staff decision.', confirmedByUserId: context.user.id, status: 'Active', reviewNotes: data.notes, createdAt: new Date().toISOString() } });
  }
  if (data.affectedUserId && data.affectedUserId !== complaint.affectedUserId) await notifications.create({ record: { notificationTitle: 'Copyright case update', notificationMessage: 'A copyright case may affect content associated with your account. Case reference: ' + (complaint.complaintReference ?? complaint.id) + '. Review the notice and use the Help Centre counter-notice route if you are the affected publisher.', recipientUserId: data.affectedUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Copyright Complaint', targetId: complaint.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: complaint.infringingUrl ?? '', decisionNotes: data.status + ': ' + data.notes, reviewedBy: context.user.id } });
  return { updated: true };
});

export const submitCopyrightCounterNotice = signedInFn({ method: 'POST', description: 'Submits a private counter-notice for review by authorized copyright staff' })
.validator(z.object({ complaintReference: z.string().trim().min(5).max(80), email: z.string().email().max(254), mailingAddress: z.string().trim().min(5).max(1200), materialUrl: safeAsset(), explanation: z.string().trim().min(30).max(6000), goodFaith: z.literal(true), declaration: z.literal(true), signature: z.string().trim().min(2).max(180) }))
.handler(async ({ data, context }) => {
  const { records } = await copyrightComplaints.findAll({ filters: { complaintReference: data.complaintReference }, limit: 1 });
  if (!records[0] || records[0].affectedUserId !== context.user.id || records[0].infringingUrl !== data.materialUrl) throw new ZiteError('NOT_FOUND', 'No matching copyright case and material URL assigned to this account was found. Contact support if you believe you are the affected publisher.');
  const existingCounter = await counterNotices.findAll({ filters: { originalComplaintReference: data.complaintReference, submittingUserId: context.user.id }, limit: 10 });
  if (existingCounter.records.length) throw new ZiteError('CONFLICT', 'A counter-notice has already been recorded for this complaint and account. Contact copyright support if you need to add information.');
  const reference = 'IR-COUNTER-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  await counterNotices.create({ record: { counterNoticeReference: reference, originalComplaintReference: data.complaintReference, submittingUserId: context.user.id, contactEmail: data.email, mailingAddress: data.mailingAddress, affectedMaterialUrl: data.materialUrl, explanation: data.explanation, goodFaithStatement: true, legalDeclaration: true, electronicSignature: data.signature, status: 'Received', submittedAt: new Date().toISOString() } });
  await copyrightComplaints.update({ id: records[0].id, record: { status: 'Counter-Notice Received' } });
  await notifyStaff('Copyright counter-notice received', reference + ' · requires legal review', '/');
  return { submitted: true, reference };
});

export const createPolicyStarterSet = signedInFn({ method: 'POST', description: 'Creates missing original policy starter drafts for the Owner to complete and send for legal review' }).handler(async ({ context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Only the Owner or an Administrator can create policy starter drafts');
  const starters = [
    ['terms-of-service','Terms of Service','These draft terms explain account eligibility, acceptable use, user content, platform licences, moderation, availability and changes. The final contracting entity, legal notices, governing law and dispute process must be completed after jurisdiction-specific legal review.\n\nAccounts and access\nUsers must provide accurate account information, protect sign-in credentials and use only accounts they are authorized to control. Access may be restricted for security, legal or policy reasons.\n\nUser content and rights\nAuthors retain ownership of original work, subject to applicable law and separate written agreements. Users grant only the limited operational permission needed to host, store, format, display and distribute content through features they choose to use. No automatic exclusivity or copyright transfer is created.\n\nAcceptable use and enforcement\nUsers must follow Community Guidelines, Publishing Guidelines, safety rules and applicable law. INKREALM may review reports, restrict content, suspend accounts or terminate access proportionately, with explanations and appeals where appropriate.\n\nPayments and changes\nPaid features are unavailable until verified payment arrangements and separate terms are published. Material changes will be versioned and renewed acceptance requested where required. Add the actual business identity, contact route and governing terms only after qualified review.'],
    ['privacy-policy','Privacy Policy','This is a privacy notice framework and must be completed against the actual operating entity, services and data flows before publication. Do not publish assumptions about providers or legal bases.\n\nInformation handled\nIdentify account identifiers, profile details, user content, reading and publishing activity, reports, support conversations, security records, transaction details if payments are enabled, and technical logs actually collected.\n\nPurposes and access\nExplain the purposes and applicable legal bases for account operation, publishing, reader features, support, moderation, safety, security, analytics and legal compliance. Describe which staff roles can access private drafts, reports, tickets and legal notices.\n\nService providers and transfers\nList only providers actually integrated, the information each receives, locations of processing and any international transfer safeguards required by applicable law.\n\nRetention and rights\nSet realistic retention periods for each category, including backups, legal holds and moderation evidence. Explain access, correction, deletion, objection, portability and complaint routes where applicable. Identify the real data controller and verified privacy contact before publication.'],
    ['community-guidelines','Community Guidelines','These standards apply to profiles, comments, reviews, messages, discussions and other community activity.\n\nRespect and safety\nDo not harass, threaten, stalk, intimidate, doxx or repeatedly contact a person who has asked you to stop. Discriminatory abuse, credible threats, coercion, blackmail and retaliation for good-faith reports are prohibited. Criticism of a story is allowed when it addresses the work rather than attacking its author or readers.\n\nIntegrity\nDo not impersonate users or staff, run scams, phish for credentials, post repetitive spam or manipulate views, follows, reviews, ratings or rankings. Do not use alternate accounts to evade blocks or enforcement.\n\nReporting and action\nUse the report tools with the exact content or account reference. Reports are allegations, not findings. Authorized staff review evidence and may issue proportionate actions. Knowingly malicious reporting and retaliation may themselves violate these standards. Eligible decisions may be appealed.'],
    ['author-terms','Author Terms & Publishing Agreement','This draft governs author participation and must be reconciled with the final Terms of Service and applicable law. It is not an exclusive publishing contract.\n\nOwnership and licence\nAuthors retain copyright in original work. By choosing to publish, an author grants INKREALM a limited, non-exclusive, platform-operation licence to host, store, format, display and distribute the selected content through InkRealm features. No ownership transfer or automatic exclusivity is created.\n\nAuthor responsibilities\nPublish only work the author created or is authorized to publish. Provide accurate metadata, content ratings, warnings, rights declarations and AI disclosures where requested. Authors remain responsible for their submissions and third-party permissions.\n\nModeration and changes\nSubmissions may be reviewed before publication. Published material may be restricted for legal, safety or policy reasons. Authors should receive a reason and an appeal route where appropriate.\n\nMonetization and contracts\nEarnings, paid chapters, payouts and exclusivity are inactive unless a separate verified arrangement and explicit agreement are introduced. Any future contract must state scope, duration, territory, compensation, termination and rights reversion.'],
    ['copyright-ip-policy','Copyright & Intellectual Property Policy','Authors retain ownership of original work they create. Uploading content does not transfer copyright to INKREALM. The platform receives only the limited licence needed to operate features selected by the user.\n\nPermission and responsibility\nUsers must own or have permission to publish stories, translations, adaptations, covers, illustrations, portraits, logos and other third-party material. Credit alone does not create permission. Fanfiction and derivative works must be identified accurately and must comply with applicable law and rights-holder requirements.\n\nComplaints\nRights holders or authorized representatives should identify the original work, exact allegedly infringing URL, authority, evidence and required declarations. Staff assess notices and may request clarification or restrict access where required. Receipt of a complaint is not proof of infringement.\n\nCounter-notices and repeat incidents\nEligible affected authors may submit a counter-notice. Decisions require human review and jurisdiction-specific legal assessment. Only substantiated incidents should count toward repeat-infringer enforcement. Do not claim DMCA agent registration or safe-harbour status unless separately verified.'],
    ['copyright-notice-procedure','Copyright Notice and Counter-Notice Procedure','This procedure is a general operational framework, not a declaration that any specific statutory safe harbour applies. Applicable deadlines and required wording depend on jurisdiction and legal eligibility.\n\nA notice should identify the complainant, authority, contact details, original copyrighted work, exact InkRealm URL, basis of the complaint, good-faith statement and signature. Staff assign a reference, review completeness, request missing information where needed and record each action.\n\nWhere applicable law requires access restriction, staff restrict only the identified material and notify the affected publisher as permitted. The publisher may submit an eligible counter-notice identifying the affected material and explaining the alleged mistake or misidentification.\n\nAll notices, counter-notices, notifications and outcomes are logged with restricted access. Restoration is not automatic. Legal review must determine applicable timelines, required disclosures and whether the statutory process applies. Do not insert invented agent details or registration numbers.'],
    ['content-rating-warning-policy','Content Rating & Warning Policy','Authors must select an accurate audience classification and relevant content warnings at story level and, where necessary, chapter level. Suggested labels are General Audience, Teen and Mature. Restricted Adult content must not be enabled unless suitable age assurance, legal review and operational controls are in place.\n\nWarnings may include profanity, violence, graphic violence, disturbing themes, sexual themes, mature romance, substance-related themes, abuse, discrimination, psychological distress, death and grief, and other potentially distressing themes.\n\nWarnings inform readers; they do not authorize prohibited content. Authors must not conceal significant warnings or use misleading ratings to attract readers. Readers may report missing or inaccurate classifications. Moderators may request correction or restrict access after human review. A self-declared birthday alone is not reliable age assurance for restricted material.'],
    ['prohibited-content-policy','Prohibited Content Policy','INKREALM prohibits content and conduct that is unlawful or creates unacceptable safety risks. This includes child sexual abuse material, sexualized depictions of minors, sexual exploitation of minors, non-consensual intimate imagery, credible threats, targeted incitement, doxxing, human-trafficking promotion, terrorist recruitment and content that facilitates serious real-world harm.\n\nDo not use fictional framing, role labels, disclaimers or coded language to evade these restrictions. Fictional violence and mature themes remain subject to audience classifications and warnings.\n\nContent involving exploitation or sexualization of minors or credible imminent threats requires urgent restricted review and handling under applicable law. Staff must preserve only records necessary for safety, legal obligations and investigations, with access restricted to authorized personnel.'],
    ['moderation-enforcement-policy','Moderation & Enforcement Policy','Moderation is evidence-based, proportionate and documented. Reports are allegations, not proof. Automated signals may prioritize review but must not alone establish plagiarism, authorship or guilt.\n\nPossible actions include educational notices, formal warnings, metadata correction, content restriction, comment removal, publishing restrictions, temporary suspension, temporary ban or permanent account termination where justified. Serious legal or safety concerns may require urgent action.\n\nEvery case should record the relevant account or content, policy category, evidence references, reviewer, decision, reason, timestamp, enforcement and appeal status. Users should receive an understandable explanation unless disclosure is unlawful or unsafe.\n\nModerators, administrators and the Platform Owner have different permission limits. Privileged actions must be checked server-side and logged. Users may appeal eligible decisions; independent review should be used where practical.'],
    ['appeals-policy','Appeals Policy','Users may appeal eligible account or content enforcement decisions through the appeal route shown in InkRealm. An appeal should identify the decision reference, explain why the user believes the decision was incorrect or disproportionate, and provide relevant supporting information.\n\nAppeal states may include Submitted, Under Review, Awaiting Additional Information, Approved, Rejected and Closed. The user should be able to see the reference and permitted status updates. Internal notes and confidential evidence remain staff-only.\n\nWhere practical, a reviewer other than the original decision-maker should review the appeal. The original restriction remains active while review is pending unless an authorized reviewer changes it. Approval triggers the applicable restoration process and is recorded without deleting the original case. Appeals do not guarantee reinstatement or override urgent legal restrictions.'],
    ['reader-safety-policy','Reader Safety Policy','Readers should be able to discover and read stories with clear information and practical controls. Story and chapter audience labels and content warnings should be accurate and visible before access where appropriate.\n\nReaders may use available block, mute and report controls to manage unwanted contact and report harassment, scams, impersonation, unsafe content, stolen work or inaccurate ratings. Reports should identify the exact story, chapter, comment, review or account.\n\nDo not share passwords, recovery codes or payment credentials in messages or tickets. Paid features must display the full price, currency, renewal and cancellation terms before a transaction is authorized. Paid features remain unavailable until payment and consumer-protection requirements are verified.\n\nAge-related restrictions must rely on suitable assurance and permissions, not merely hidden buttons or self-declared age where stronger controls are required.'],
    ['author-protection-policy','Author Protection Policy','Authors retain ownership of original work and should receive clear information about the licence InkRealm needs to operate selected publishing features. No automatic exclusivity applies. Any future exclusive agreement must be separate, explicit and state rights, duration, territory, compensation, termination and reversion.\n\nAuthors should retain access to drafts and available revision history, receive clear moderation explanations, and have a route to appeal. Do not promise permanent backup or recovery unless the platform infrastructure supports it. Authors should keep independent manuscript copies.\n\nInkRealm prohibits threats, harassment, review manipulation, impersonation, malicious reports and retaliation against authors. Authors may moderate comments, block or mute users where supported, and report stolen work or artwork through the relevant process.'],
    ['payments-refunds-policy','Payments, Refunds & Subscription Policy — Not Active','Paid chapters, subscriptions, wallet purchases, advertising revenue shares and creator payouts are not active unless the Platform Owner enables a verified provider and completes applicable legal, tax, consumer and payout setup. This draft must not be published as an active offer while those systems are disabled.\n\nBefore activation, the final policy must state the seller or contracting entity, provider, accepted payment methods, price and currency, what each purchase includes, taxes and fees, recurring renewal terms, cancellation steps, refund eligibility and process, chargeback handling, author revenue calculation, payout thresholds, payout timing and account restrictions.\n\nNo payment may be taken without valid user authorization. Do not describe promotional credits as cash earnings. Do not use hidden recurring charges, misleading countdowns or fabricated balances. Obtain jurisdiction-specific legal review before publication.'],
    ['cookie-policy','Cookie Policy — Applicability Review Required','This document is a framework only. Confirm which cookies, local storage entries, analytics tools, embedded services and similar technologies the application actually uses before publication. Do not claim that a consent banner or preference centre exists unless implemented.\n\nThe final policy should identify each technology, provider, purpose, duration and whether it is essential or optional. Explain how users can manage browser settings and any in-product consent preferences.\n\nIf analytics, advertising or third-party embeds are introduced, describe their actual data collection and sharing. Obtain consent where required by applicable law before setting non-essential technologies. Keep this document marked for legal review until the actual technology inventory and user controls are verified.'],
    ['data-retention-deletion-policy','Data Retention & Account Deletion Policy','This framework must be completed against the actual database, storage, backup and legal-hold configuration. Identify retention periods for account profiles, published content, private drafts, reading progress, reports, support tickets, copyright notices, payment records if enabled, security logs and moderation evidence.\n\nExplain how users request access, correction, export or deletion, how identity is verified, which records may be retained for legal or safety reasons, and how backups age out. Deleting an account may not instantly remove immutable audit records, legal notices or backups.\n\nRestrict exports and deletion actions to authorized workflows, preserve author ownership, and do not promise permanent recovery or immediate deletion where infrastructure cannot guarantee it. Publish the actual retention schedule and responsible contact only after legal and technical verification.'],
    ['ai-assisted-content-policy','AI-Assisted Content Policy','Authors remain responsible for content they publish, including AI-assisted writing, images and metadata. Where InkRealm requests disclosure, authors must describe the assistance accurately. AI assistance is not automatically plagiarism.\n\nDo not use AI to generate fake reviews, comments, views or follows; impersonate another author or staff member; misrepresent another person’s work as your own; or upload private manuscripts, personal data or confidential material to an external service without authorization.\n\nDo not request or publish content that violates the Prohibited Content Policy. Similarity and AI-detection tools are imperfect investigative signals and must not be treated as conclusive proof of authorship or infringement. Human review, evidence and appeal are required before consequential enforcement.'],
    ['trademark-impersonation-policy','Trademark & Impersonation Policy','Do not use InkRealm branding, another author’s name, a publisher identity or a protected trademark in a way that falsely suggests official affiliation, endorsement or authorship. Do not create fake staff accounts, fraudulent publishing offers or misleading announcements.\n\nA complaint should identify the protected mark or person, the complainant’s authority where relevant, the exact InkRealm URL, the allegedly misleading use and supporting information. Trademark, privacy, defamation and impersonation complaints must be assessed under the appropriate process rather than automatically treated as copyright matters.\n\nStaff should review reports, preserve relevant evidence, restrict misleading content where justified and record the decision. Users should receive an explanation and appeal route where appropriate. Do not publish unverified legal contact details or claim ownership of third-party marks.']
  ];
  const { records: existing } = await policies.findAll({ limit: 500 });
  const existingKeys = new Set(existing.map(p => p.policyKey ?? ''));
  const missing = starters.filter(([key]) => !existingKeys.has(key));
  if (!missing.length) return { created: 0, alreadyPresent: starters.length, message: 'All policy starter drafts already exist.' };
  const now = new Date().toISOString();
  const result = await policies.bulkCreate({ records: missing.map(([policyKey, title, body]) => ({ policyKey, title, version: '0.1-draft', body, status: 'Draft', effectiveAt: null, updatedByUserId: context.user.id, legalReviewRequired: true, legalReviewNotes: 'Draft starter text only. Complete jurisdiction-specific review before publication.' })) });
  await zite.moderationAndAudit.create({ record: { targetType: 'Policy Starter Set', targetId: 'policy-starters', caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Original starter drafts created for the Policy Centre.', decisionNotes: 'Created ' + result.records.length + ' missing draft documents; none were published.', reviewedBy: context.user.id } });
  return { created: result.records.length, alreadyPresent: existingKeys.size, message: 'Draft templates created. None were published; qualified legal review is required before publication.' };
});

export const listPublishedPolicies = publicFn({ method: 'GET', description: 'Lists published INKREALM policy documents and clearly labels legal review status' }).handler(async () => {
  const { records } = await policies.findAll({ filters: { status: 'Published' }, sort: [{ field: 'title', direction: 'asc' }], limit: 200 });
  return records.map(p => ({ id: p.id, key: p.policyKey ?? '', title: p.title ?? '', version: p.version ?? '', body: p.body ?? '', effectiveAt: p.effectiveAt ?? '', legalReviewRequired: Boolean(p.legalReviewRequired) }));
});

export const acceptPublishedPolicy = signedInFn({ method: 'POST', description: 'Records acceptance of a currently published policy version' })
.validator(z.object({ policyKey: z.string().trim().min(2).max(100), version: z.string().trim().min(1).max(40), method: z.enum(['Registration', 'Author Onboarding', 'First Publication', 'Renewed Acceptance', 'Help Centre Acknowledgement']) }))
.handler(async ({ data, context }) => {
  const policy = await policies.findOne({ filters: { policyKey: data.policyKey, version: data.version, status: 'Published' } });
  if (!policy) throw new ZiteError('CONFLICT', 'This policy version is not currently published');
  const reference = 'IR-ACK-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  await acceptances.create({ record: { acceptanceReference: reference, userId: context.user.id, policyKey: data.policyKey, policyVersion: data.version, acceptedAt: new Date().toISOString(), acceptanceMethod: data.method, accountContext: 'User accepted from authenticated INKREALM account.' } });
  return { accepted: true, reference };
});

export const listMyPolicyAcceptances = signedInFn({ method: 'GET', description: 'Lists policy versions accepted by the signed-in user' }).handler(async ({ context }) => {
  const { records } = await acceptances.findAll({ filters: { userId: context.user.id }, sort: [{ field: 'acceptedAt', direction: 'desc' }], limit: 200 });
  return records.map(a => ({ reference: a.acceptanceReference ?? '', key: a.policyKey ?? '', version: a.policyVersion ?? '', acceptedAt: a.acceptedAt ?? '', method: a.acceptanceMethod ?? '' }));
});


export const listPolicyDocumentsForStaff = signedInFn({ method: 'GET', description: 'Lists policy versions for authorized policy administrators' }).handler(async ({ context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Only the Owner or an Administrator can manage platform policies');
  const { records } = await policies.findAll({ sort: [{ field: 'title', direction: 'asc' }], limit: 500 });
  return records.map(p => ({ id: p.id, key: p.policyKey ?? '', title: p.title ?? '', version: p.version ?? '', body: p.body ?? '', status: p.status ?? 'Draft', effectiveAt: p.effectiveAt ?? '', updatedBy: p.updatedByUserId ?? '', legalReviewRequired: Boolean(p.legalReviewRequired), legalReviewNotes: p.legalReviewNotes ?? '' }));
});

export const savePolicyDraft = signedInFn({ method: 'POST', description: 'Creates or updates a draft policy version without publishing it' })
.validator(z.object({ id: z.string().optional(), key: z.string().trim().min(2).max(100), title: z.string().trim().min(3).max(180), version: z.string().trim().min(1).max(40), body: z.string().trim().min(80).max(30000) }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Only the Owner or an Administrator can edit policy drafts');
  let row;
  if (data.id) {
    row = await policies.findOne({ id: data.id });
    if (!row) throw new ZiteError('NOT_FOUND', 'Policy draft not found');
    if (row.status !== 'Draft') throw new ZiteError('CONFLICT', 'Published or archived policy versions are immutable. Create a new version instead.');
    await policies.update({ id: row.id, record: { policyKey: data.key, title: data.title, version: data.version, body: data.body, status: 'Draft', effectiveAt: null, updatedByUserId: context.user.id, legalReviewRequired: true } });
  } else {
    row = await policies.create({ record: { policyKey: data.key, title: data.title, version: data.version, body: data.body, status: 'Draft', effectiveAt: null, updatedByUserId: context.user.id, legalReviewRequired: true, legalReviewNotes: null } });
  }
  await zite.moderationAndAudit.create({ record: { targetType: 'Policy Document', targetId: row.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Policy draft created or revised.', decisionNotes: data.key + ' · ' + data.version, reviewedBy: context.user.id } });
  return { saved: true, id: row.id };
});

export const confirmPolicyLegalReview = signedInFn({ method: 'POST', description: 'Records the Owner confirmation of external legal review for a policy draft' })
.validator(z.object({ policyId: z.string(), reviewNotes: z.string().trim().min(20).max(4000) }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  if (role !== 'Owner' && role !== 'Co-owner') throw new ZiteError('FORBIDDEN', 'Only the Platform Owner or Co-owner can record legal review completion');
  const row = await policies.findOne({ id: data.policyId });
  if (!row || row.status === 'Archived') throw new ZiteError('NOT_FOUND', 'Active policy draft not found');
  await policies.update({ id: row.id, record: { legalReviewRequired: false, legalReviewNotes: data.reviewNotes, updatedByUserId: context.user.id } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Policy Legal Review', targetId: row.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Owner recorded external legal review confirmation.', decisionNotes: data.reviewNotes, reviewedBy: context.user.id } });
  return { recorded: true };
});

export const publishPolicyDocument = signedInFn({ method: 'POST', description: 'Publishes a policy only after the Owner records external legal review completion' })
.validator(z.object({ policyId: z.string(), effectiveAt: z.string().datetime() }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  if (role !== 'Owner' && role !== 'Co-owner') throw new ZiteError('FORBIDDEN', 'Only the Platform Owner or Co-owner can publish platform-wide policies');
  const row = await policies.findOne({ id: data.policyId });
  if (!row || row.status === 'Archived') throw new ZiteError('NOT_FOUND', 'Policy draft not found');
  if (row.legalReviewRequired || String(row.legalReviewNotes ?? '').trim().length < 20) throw new ZiteError('CONFLICT', 'Record qualified external legal review before publishing this policy');
  if (!row.policyKey || !row.version || String(row.body ?? '').trim().length < 80) throw new ZiteError('BAD_REQUEST', 'Policy key, version and complete body are required');
  await policies.update({ id: row.id, record: { status: 'Published', effectiveAt: data.effectiveAt, updatedByUserId: context.user.id } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Policy Published', targetId: row.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Owner published a versioned policy after recording external legal review.', decisionNotes: row.policyKey + ' · ' + row.version, reviewedBy: context.user.id } });
  return { published: true };
});

export const archivePolicyDocument = signedInFn({ method: 'POST', description: 'Archives an older policy version without deleting its acceptance history' })
.validator(z.object({ policyId: z.string() }))
.handler(async ({ data, context }) => {
  const role = await staffRole(context.user.id);
  if (role !== 'Owner' && role !== 'Co-owner') throw new ZiteError('FORBIDDEN', 'Only the Platform Owner or Co-owner can archive platform policy versions');
  const row = await policies.findOne({ id: data.policyId });
  if (!row) throw new ZiteError('NOT_FOUND', 'Policy version not found');
  await policies.update({ id: row.id, record: { status: 'Archived', updatedByUserId: context.user.id } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Policy Archived', targetId: row.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Policy version archived.', decisionNotes: row.policyKey + ' · ' + row.version, reviewedBy: context.user.id } });
  return { archived: true };
});


export const listCopyrightCounterNotices = signedInFn({ method: 'GET', description: 'Lists private counter-notices for authorized copyright staff' }).handler(async ({ context }) => {
  const role = await staffRole(context.user.id);
  if (!['Owner', 'Co-owner', 'Admin'].includes(role)) throw new ZiteError('FORBIDDEN', 'Counter-notice review requires Administrator or Owner access');
  const { records } = await counterNotices.findAll({ sort: [{ field: 'createdAt', direction: 'desc' }], limit: 500 });
  return records.map(n => ({ id:n.id, reference:n.counterNoticeReference??'', complaintReference:n.originalComplaintReference??'', userId:n.submittingUserId??'', email:n.contactEmail??'', address:n.mailingAddress??'', url:n.affectedMaterialUrl??'', explanation:n.explanation??'', status:n.status??'Received', notes:n.reviewNotes??'', submittedAt:n.submittedAt??'' }));
});

export const updateCopyrightCounterNotice = signedInFn({ method:'POST', description:'Updates a counter-notice review status and records staff notes' })
.validator(z.object({ counterNoticeId:z.string(), status:z.enum(['Received','Under Review','Forwarded to Complainant','Legal Review','Closed']), notes:z.string().trim().min(3).max(6000) }))
.handler(async ({data,context}) => {
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Counter-notice review requires Administrator or Owner access');
 const item=await counterNotices.findOne({id:data.counterNoticeId});
 if(!item)throw new ZiteError('NOT_FOUND','Counter-notice not found');
 await counterNotices.update({id:item.id,record:{status:data.status,reviewNotes:data.notes}});
 await zite.moderationAndAudit.create({record:{targetType:'Copyright Counter-Notice',targetId:item.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:item.affectedMaterialUrl??'',decisionNotes:data.status+': '+data.notes,reviewedBy:context.user.id}});
 return {updated:true};
});


const userSafetyControls = createTableClient<any, any>('UserSafetyControls');

export const listMyUserSafetyControls = signedInFn({method:'GET',description:'Lists only the signed-in user’s block and mute controls'}).handler(async({context})=>{
 const {records}=await userSafetyControls.findAll({filters:{ownerUserId:context.user.id},sort:[{field:'createdAt',direction:'desc'}],limit:500});
 return records.map(r=>({id:r.id,targetUserId:r.targetUserId??'',type:r.controlType??'Block',reason:r.reason??'',createdAt:r.createdAt??''}));
});

export const setMyUserSafetyControl = signedInFn({method:'POST',description:'Creates a block or mute preference for another existing INKREALM account'}).validator(z.object({targetUserId:z.string().trim().min(1),type:z.enum(['Block','Mute']),reason:z.string().max(1000).default('')})).handler(async({data,context})=>{
 if(data.targetUserId===context.user.id)throw new ZiteError('BAD_REQUEST','You cannot block or mute your own account');
 const targetAccount=await findAuthUser(data.targetUserId);
 if(!targetAccount)throw new ZiteError('NOT_FOUND','That INKREALM account could not be found');
 const existing=await userSafetyControls.findAll({filters:{ownerUserId:context.user.id,targetUserId:data.targetUserId,controlType:data.type},limit:10});
 if(existing.records.length)return {saved:true,existing:true};
 await userSafetyControls.create({record:{ownerUserId:context.user.id,targetUserId:data.targetUserId,controlType:data.type,reason:data.reason,createdAt:new Date().toISOString()}});
 return {saved:true,existing:false};
});

export const removeMyUserSafetyControl = signedInFn({method:'POST',description:'Removes a block or mute control owned by the signed-in account'}).validator(z.object({controlId:z.string()})).handler(async({data,context})=>{
 const item=await userSafetyControls.findOne({id:data.controlId});
 if(!item||item.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Safety control not found');
 await userSafetyControls.delete({id:item.id});
 return {removed:true};
});


const plagiarismInvestigations = createTableClient<any, any>('PlagiarismInvestigations');
const repeatInfringerRecords = createTableClient<any, any>('RepeatInfringerRecords');

const makeFiveWordShingles = (body:string) => {
 const words=body.toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>2);
 const set=new Set<string>();
 for(let i=0;i<=words.length-5;i++)set.add(words.slice(i,i+5).join(' '));
 return set;
};

export const scanStoryForInternalSimilarity = signedInFn({method:'POST',description:'Compares submitted story chapters against the published INKREALM catalogue and records human-review signals only'})
.validator(z.object({storyId:z.string()}))
.handler(async({data,context})=>{
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Internal similarity investigations require Administrator or Owner access');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||!['Submitted','Published','In Review'].includes(story.storyStatus??''))throw new ZiteError('NOT_FOUND','A submitted or published story is required for this scan');
 const [targetChapters,publishedStories,sourceChapters]=await Promise.all([
  zite.chapters.findAll({filters:{storyId:story.id},limit:100}),
  zite.stories.findAll({filters:{storyStatus:'Published'},limit:1000}),
  zite.chapters.findAll({filters:{publicationStatus:'Published'},limit:2000})
 ]);
 const publishedIds=new Set(publishedStories.records.map(s=>s.id));
 const sources=sourceChapters.records.filter(ch=>ch.storyId!==story.id&&publishedIds.has(ch.storyId??'')&&String(ch.chapterBody??'').length>250);
 const index=new Map<string,number[]>();
 const sourceSets=sources.map((ch,i)=>makeFiveWordShingles(ch.chapterBody??''));
 sourceSets.forEach((set,i)=>{for(const phrase of set){const arr=index.get(phrase)??[];arr.push(i);index.set(phrase,arr);}});
 const results:any[]=[];
 for(const target of targetChapters.records.filter(ch=>['Submitted','Published','Approved'].includes(ch.publicationStatus??'')&&String(ch.chapterBody??'').length>250)){
  const targetSet=makeFiveWordShingles(target.chapterBody??'');
  if(targetSet.size<20)continue;
  const counts=new Map<number,number>();
  for(const phrase of targetSet)for(const i of index.get(phrase)??[])counts.set(i,(counts.get(i)??0)+1);
  const ranked=[...counts.entries()].filter(([,count])=>count>=15).map(([i,count])=>({i,count,percent:Math.round(count/targetSet.size*100)})).filter(x=>x.percent>=25).sort((a,b)=>b.percent-a.percent).slice(0,5);
  for(const match of ranked){
   const source=sources[match.i];
   const common=[...targetSet].find(phrase=>sourceSets[match.i].has(phrase))??'';
   const row=await plagiarismInvestigations.create({record:{scanReference:'IR-PLAG-'+crypto.randomUUID().slice(0,8).toUpperCase(),targetStoryId:story.id,targetChapterId:target.id,sourceStoryId:source.storyId??'',sourceChapterId:source.id,similarityPercent:match.percent,matchedPassage:common,status:'Flagged',reviewedByUserId:null,reviewerNotes:'Automated internal-catalogue similarity signal only. Human review required; this is not a plagiarism finding.',createdAt:new Date().toISOString()}});
   results.push({id:row.id,targetChapterId:target.id,sourceStoryId:source.storyId??'',sourceChapterId:source.id,similarityPercent:match.percent,matchedPassage:common,status:'Flagged'});
  }
 }
 await zite.moderationAndAudit.create({record:{targetType:'Plagiarism Investigation',targetId:story.id,caseType:'Community Report',caseStatus:'Actioned',reasonAndEvidence:'Internal INKREALM published-catalogue similarity scan; no external internet scan was performed.',decisionNotes:'Created '+results.length+' human-review signal(s). Automated similarity is not proof of plagiarism.',reviewedBy:context.user.id}});
 return {scanned:true,sourceChapterCount:sources.length,targetChapterCount:targetChapters.records.length,signals:results.length,results};
});

export const listPlagiarismInvestigations = signedInFn({method:'GET',description:'Lists internal similarity signals for authorized copyright and moderation staff'}).handler(async({context})=>{
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Plagiarism investigation access requires Administrator or Owner access');
 const {records}=await plagiarismInvestigations.findAll({sort:[{field:'createdAt',direction:'desc'}],limit:1000});
 return records.map(r=>({id:r.id,reference:r.scanReference??'',targetStoryId:r.targetStoryId??'',targetChapterId:r.targetChapterId??'',sourceStoryId:r.sourceStoryId??'',sourceChapterId:r.sourceChapterId??'',similarityPercent:r.similarityPercent??0,matchedPassage:r.matchedPassage??'',status:r.status??'Flagged',reviewedBy:r.reviewedByUserId??'',notes:r.reviewerNotes??'',createdAt:r.createdAt??''}));
});

export const updatePlagiarismInvestigation = signedInFn({method:'POST',description:'Records a human review outcome for an internal similarity signal; never deletes content automatically'})
.validator(z.object({investigationId:z.string(),status:z.enum(['Under Review','No Violation','Substantiated','Escalated']),notes:z.string().trim().min(10).max(6000)}))
.handler(async({data,context})=>{
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Plagiarism review decisions require Administrator or Owner access');
 const row=await plagiarismInvestigations.findOne({id:data.investigationId});
 if(!row)throw new ZiteError('NOT_FOUND','Investigation not found');
 await plagiarismInvestigations.update({id:row.id,record:{status:data.status,reviewedByUserId:context.user.id,reviewerNotes:data.notes}});
 await zite.moderationAndAudit.create({record:{targetType:'Plagiarism Review',targetId:row.id,caseType:'Community Report',caseStatus:'Actioned',reasonAndEvidence:row.matchedPassage??'',decisionNotes:data.status+': '+data.notes,reviewedBy:context.user.id}});
 return {updated:true};
});

export const listRepeatInfringerRecords = signedInFn({method:'GET',description:'Lists confirmed infringement history for authorized administrators'}).handler(async({context})=>{
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Repeat-infringer records require Administrator or Owner access');
 const {records}=await repeatInfringerRecords.findAll({sort:[{field:'createdAt',direction:'desc'}],limit:1000});
 return records.map(r=>({id:r.id,reference:r.recordReference??'',userId:r.userId??'',complaintReference:r.confirmedComplaintReference??'',incident:r.confirmedIncident??'',evidence:r.evidenceReference??'',outcome:r.enforcementOutcome??'',confirmedBy:r.confirmedByUserId??'',status:r.status??'Active',notes:r.reviewNotes??'',createdAt:r.createdAt??''}));
});

export const updateRepeatInfringerRecord = signedInFn({method:'POST',description:'Updates a confirmed infringement record after appeal or review'})
.validator(z.object({recordId:z.string(),status:z.enum(['Active','Appealed','Reversed','Closed']),notes:z.string().trim().min(5).max(4000)}))
.handler(async({data,context})=>{
 const role=await staffRole(context.user.id);
 if(!['Owner','Co-owner','Admin'].includes(role))throw new ZiteError('FORBIDDEN','Repeat-infringer records require Administrator or Owner access');
 const row=await repeatInfringerRecords.findOne({id:data.recordId});
 if(!row)throw new ZiteError('NOT_FOUND','Repeat-infringer record not found');
 await repeatInfringerRecords.update({id:row.id,record:{status:data.status,reviewNotes:data.notes}});
 await zite.moderationAndAudit.create({record:{targetType:'Repeat Infringer Record',targetId:row.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:row.confirmedComplaintReference??'',decisionNotes:data.status+': '+data.notes,reviewedBy:context.user.id}});
 return {updated:true};
});

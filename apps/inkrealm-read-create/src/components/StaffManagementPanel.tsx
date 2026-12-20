import { useEffect, useMemo, useState } from 'react';
import { listStaffMembers, saveStaffMember, setStaffStatus, listStaffAuditLog } from '../lib/staff.functions';
import { PERMISSION_GROUPS, permissionLabel, SENSITIVE_PERMISSIONS } from '@project/components/platform/permissions';

type Directory = Awaited<ReturnType<typeof listStaffMembers>>;
type AuditLog = Awaited<ReturnType<typeof listStaffAuditLog>>;
type StaffMember = Directory['members'][number];

const ROLE_GUIDE: { role: string; summary: string }[] = [
  { role: 'Owner', summary: 'Ultimate authority. Ownership transfer is Owner-only. Immutable through staff management.' },
  { role: 'Co-owner', summary: 'Same operational capability as the Owner except ownership transfer and changing the Owner.' },
  { role: 'Secondary Admin', summary: 'Delegated platform administrator: operations, users, announcements and guild oversight. No automatic owner privileges.' },
  { role: 'Chief Editor', summary: 'Editorial lead: reviews submissions, assigns editors and manages editorial work. Cannot bypass the approval workflow.' },
  { role: 'Editor', summary: 'Reviews assigned stories and chapters, requests revisions and recommends approval. Final approval only with the finalize permission.' },
  { role: 'Supermoderator', summary: 'Moderation lead: supervises moderators, escalations and assigned guilds. No platform configuration access.' },
  { role: 'Moderator', summary: 'Day-to-day moderation of assigned communities: reports, warnings and limited suspensions.' },
];

export default function StaffManagementPanel() {
  const [data, setData] = useState<Directory | null>(null);
  const [audit, setAudit] = useState<AuditLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All roles');
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [form, setForm] = useState({
    userId: '',
    role: 'Editor',
    extraPermissions: [] as string[],
    department: '',
    guildIds: '',
    categories: '',
    status: 'Active' as 'Active' | 'Invited' | 'Suspended',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [directory, log] = await Promise.all([listStaffMembers(), listStaffAuditLog({ data: { limit: 40 } }).catch(() => null)]);
      setData(directory);
      setAudit(log);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Staff management could not be loaded.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const startAppoint = (member?: StaffMember) => {
    if (member) {
      setEditing(member);
      setForm({
        userId: member.userId,
        role: member.primaryRole === 'Owner' || member.primaryRole === 'Co-owner' ? 'Secondary Admin' : member.primaryRole,
        extraPermissions: member.extraPermissions.filter(key => !(member.permissions as string[]).includes(key) || member.extraPermissions.length > 0),
        department: member.department ?? '',
        guildIds: (member.assignedGuildIds ?? []).join(', '),
        categories: (member.contentCategories ?? []).join(', '),
        status: member.status === 'Suspended' ? 'Suspended' : member.status === 'Invited' ? 'Invited' : 'Active',
        notes: member.note ?? '',
      });
    } else {
      setEditing(null);
      setForm({ userId: '', role: 'Editor', extraPermissions: [], department: '', guildIds: '', categories: '', status: 'Invited', notes: '' });
    }
  };

  const togglePermission = (key: string) => {
    setForm(prev => ({ ...prev, extraPermissions: prev.extraPermissions.includes(key) ? prev.extraPermissions.filter(item => item !== key) : [...prev.extraPermissions, key] }));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await saveStaffMember({
        data: {
          userId: form.userId,
          role: form.role,
          extraPermissions: form.extraPermissions,
          department: form.department,
          assignedGuildIds: form.guildIds.split(',').map(value => value.trim()).filter(Boolean),
          contentCategories: form.categories.split(',').map(value => value.trim()).filter(Boolean),
          status: form.status,
          notes: form.notes.trim().length >= 3 ? form.notes.trim() : 'Appointment recorded from Staff Management.',
        },
      });
      setNotice(`${result.role} appointed (${result.status}). Notifications sent: ${result.notified + result.leadersNotified}.`);
      setEditing(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The staff change was rejected.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (member: StaffMember, action: 'Suspend' | 'Restore' | 'Remove') => {
    const reason = window.prompt(action === 'Remove' ? `Remove ${member.name}'s staff authority? Their account and content are kept. Enter a reason:` : `${action} ${member.name}? Enter a reason:`);
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await setStaffStatus({ data: { userId: member.userId, action, notes: reason.trim() } });
      setNotice(`${member.name}: ${action.toLowerCase()} recorded and audited.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The staff status change was rejected.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.members.filter(member => {
      const matchesSearch = !search.trim() || member.name.toLowerCase().includes(search.toLowerCase()) || member.email.toLowerCase().includes(search.toLowerCase());
      const matchesRole = roleFilter === 'All roles' || member.primaryRole === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [data, search, roleFilter]);

  const roleOptions = data?.roleOptions ?? ['Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'];

  return (
    <div className="inkrealm-ds space-y-5 text-[#ece9f8]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Owner / Co-owner · Staff Management</p>
          <h2 className="mt-1 text-2xl font-black">Staff Management</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#aaa5c0]">Appoint delegated staff, configure least-privilege permissions, assign work areas and guilds, and suspend or remove authority without deleting any account or content. Every change is audited.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="rounded-xl border border-[#393052] px-3 py-2 text-xs font-bold">Refresh</button>
          <button type="button" onClick={() => startAppoint()} className="rounded-xl bg-[#5D3FD3] px-4 py-2 text-xs font-bold text-white">+ Appoint staff</button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-700 bg-rose-950/40 p-3 text-sm text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-700 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</p>}
      {loading && !data && <p className="rounded-2xl border border-[#302752] bg-[#101027] p-6 text-sm text-[#aaa5c0]">Loading staff directory…</p>}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Staff appointed', data.totals.staff],
              ['Active', data.totals.active],
              ['Suspended', data.totals.suspended],
              ['Pending invitations', data.totals.pendingInvitations],
            ].map(([label, value]) => (
              <article key={String(label)} className="rounded-2xl border border-[#302752] bg-[#12122b] p-4">
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#a6a0be]">{label}</p>
                <p className="mt-1 text-2xl font-black tabular-nums">{Number(value).toLocaleString()}</p>
              </article>
            ))}
          </div>

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <h3 className="text-sm font-black">Staff by role</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'].map(role => (
                <div key={role} className="rounded-xl border border-[#302752] p-3">
                  <p className="text-[12px] font-bold uppercase tracking-wider text-[#a6a0be]">{role}</p>
                  <p className="mt-1 text-xl font-black tabular-nums">{data.totalsByRole[role] ?? 0}</p>
                </div>
              ))}
            </div>
          </section>

          {(editing || form.userId || editing === null) && (
            <form onSubmit={submit} className="rounded-2xl border border-[#4c3a85] bg-[#15122e] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-black">{editing ? `Change role & permissions — ${editing.name}` : 'Appoint a staff member'}</h3>
                {editing && <button type="button" onClick={() => startAppoint()} className="text-xs font-bold text-[#b9a9e6] underline">Start fresh appointment</button>}
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {!editing && (
                  <label className="text-xs font-bold md:col-span-2 xl:col-span-1">Existing user account
                    <select required value={form.userId} onChange={e => setForm(prev => ({ ...prev, userId: e.target.value }))} className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm">
                      <option value="">Search or select an account…</option>
                      {data.directory.filter(user => !data.members.some(member => member.userId === user.id && ['Owner', 'Co-owner'].includes(member.primaryRole))).map(user => (
                        <option key={user.id} value={user.id}>{user.name} · {user.email}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-xs font-bold">Staff role
                  <select value={form.role} onChange={e => setForm(prev => ({ ...prev, role: e.target.value }))} className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm">
                    {roleOptions.map(role => <option key={role} value={role}>{role}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold">Status
                  <select value={form.status} onChange={e => setForm(prev => ({ ...prev, status: e.target.value as typeof form.status }))} className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm">
                    {['Active', 'Invited', 'Suspended'].map(status => <option key={status}>{status}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold">Department / work area
                  <input value={form.department} onChange={e => setForm(prev => ({ ...prev, department: e.target.value }))} placeholder="e.g. Editorial, Community Safety" className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm" />
                </label>
                <label className="text-xs font-bold">Assigned guild IDs (comma-separated)
                  <input value={form.guildIds} onChange={e => setForm(prev => ({ ...prev, guildIds: e.target.value }))} placeholder="Guild record ids" className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm" />
                </label>
                <label className="text-xs font-bold">Content categories
                  <input value={form.categories} onChange={e => setForm(prev => ({ ...prev, categories: e.target.value }))} placeholder="e.g. Fantasy, Science Fiction" className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm" />
                </label>
                <label className="text-xs font-bold md:col-span-2 xl:col-span-3">Appointment reason / note (required, min 3 characters)
                  <textarea required minLength={3} rows={2} value={form.notes} onChange={e => setForm(prev => ({ ...prev, notes: e.target.value }))} placeholder="Why this appointment is being made" className="mt-1 w-full rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm" />
                </label>
              </div>
              <div className="mt-4">
                <p className="text-xs font-black uppercase tracking-wider text-[#a6a0be]">Extra delegated permissions (least privilege — role defaults apply first)</p>
                <div className="mt-2 grid gap-3 md:grid-cols-2">
                  {PERMISSION_GROUPS.map(group => (
                    <fieldset key={group.group} className="rounded-xl border border-[#302752] p-3">
                      <legend className="px-1 text-[13px] font-black uppercase tracking-wider text-[#d8bf76]">{group.group}</legend>
                      <div className="space-y-1.5">
                        {group.permissions.map(permission => (
                          <label key={permission.key} className="flex items-start gap-2 text-[13px] leading-4">
                            <input type="checkbox" checked={form.extraPermissions.includes(permission.key)} onChange={() => togglePermission(permission.key)} className="mt-0.5" />
                            <span>
                              <b>{permission.label}</b>{SENSITIVE_PERMISSIONS.includes(permission.key) && <span className="ml-1 rounded bg-amber-500/20 px-1 text-[11px] font-black uppercase text-amber-300">sensitive</span>}
                              <span className="block text-[12px] text-[#a6a0be]">{permission.description}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy || (!editing && !form.userId)} className="rounded-xl bg-[#5D3FD3] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : editing ? 'Apply role change' : 'Appoint staff member'}</button>
                <p className="text-[13px] text-[#a6a0be]">An invitation notification is sent to the account. Owner/Co-owner roles cannot be granted here — they use the protected claim procedures.</p>
              </div>
            </form>
          )}

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black">Appointed staff</h3>
              <div className="flex flex-wrap gap-2">
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or email" className="rounded-xl border border-[#3c3260] bg-[#0f0d20] px-3 py-1.5 text-xs" />
                <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="rounded-xl border border-[#3c3260] bg-[#0f0d20] px-3 py-1.5 text-xs">
                  {['All roles', 'Owner', 'Co-owner', ...roleOptions].map(role => <option key={role}>{role}</option>)}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-xs">
                <thead className="text-[12px] uppercase tracking-wider text-[#a6a0be]">
                  <tr><th className="p-2">Staff member</th><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Work area</th><th className="p-2">Permissions</th><th className="p-2">Actions</th></tr>
                </thead>
                <tbody>
                  {filtered.map(member => {
                    const senior = ['Owner', 'Co-owner'].includes(member.primaryRole);
                    return (
                      <tr key={member.userId} className="border-t border-[#2a2545]">
                        <td className="p-2"><b className="block">{member.name}</b><span className="text-[12px] text-[#a6a0be]">{member.email}</span></td>
                        <td className="p-2"><span className="rounded-full border border-[#4c3a85] px-2 py-0.5 font-bold">{member.primaryRole}</span></td>
                        <td className="p-2">{member.status}</td>
                        <td className="p-2">{member.department || '—'}</td>
                        <td className="p-2">{senior ? 'All permissions' : `${member.permissions.length} granted${member.extraPermissions.length ? ` · extra: ${member.extraPermissions.map(permissionLabel).join(', ')}` : ''}`}</td>
                        <td className="p-2">
                          {senior ? <span className="text-[12px] text-[#a6a0be]">Protected role</span> : (
                            <div className="flex flex-wrap gap-1.5">
                              <button type="button" onClick={() => startAppoint(member)} disabled={busy} className="rounded-lg border border-[#4c3a85] px-2 py-1 font-bold">Change</button>
                              {member.status === 'Suspended'
                                ? <button type="button" onClick={() => void changeStatus(member, 'Restore')} disabled={busy} className="rounded-lg border border-emerald-500/60 px-2 py-1 font-bold text-emerald-300">Restore</button>
                                : member.status === 'Invited'
                                  ? <span className="text-[12px] text-[#e9cd7d]" title="Staff access stays locked until the invited account accepts from its Staff Access page.">Awaiting acceptance</span>
                                  : <button type="button" onClick={() => void changeStatus(member, 'Suspend')} disabled={busy} className="rounded-lg border border-amber-500/60 px-2 py-1 font-bold text-amber-300">Suspend</button>}
                              <button type="button" onClick={() => void changeStatus(member, 'Remove')} disabled={busy} className="rounded-lg border border-rose-500/60 px-2 py-1 font-bold text-rose-300">Remove</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!filtered.length && <tr><td colSpan={6} className="p-5 text-center text-[#a6a0be]">No staff match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[13px] leading-4 text-[#a6a0be]">{data.schemaNote}</p>
          </section>

          {data.pendingInvites.length > 0 && (
            <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
              <h3 className="text-sm font-black">Pending staff invitations</h3>
              <ul className="mt-2 space-y-2 text-xs">
                {data.pendingInvites.map(invite => (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2a2545] p-2.5">
                    <span><b>{invite.email}</b> · {invite.role} · expires {invite.expiresAt ? new Date(invite.expiresAt).toLocaleString() : '—'}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[12px] font-black uppercase ${invite.expired ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>{invite.expired ? 'Expired' : 'Pending'}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-[#a6a0be]">Manage invitations (revoke, resend, delete) on the Invitations page; this list is read-only supervision.</p>
            </section>
          )}

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <h3 className="text-sm font-black">Role & permission matrix</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[13px]">
                <thead className="text-[12px] uppercase tracking-wider text-[#a6a0be]"><tr><th className="p-2">Role</th><th className="p-2">Default permissions</th><th className="p-2">Dashboard</th></tr></thead>
                <tbody>
                  {data.matrix.map(row => (
                    <tr key={row.role} className="border-t border-[#2a2545]">
                      <td className="p-2 font-bold">{row.role}</td>
                      <td className="p-2 text-[#aaa5c0]">{row.permissions.length === (data.matrix.find(item => item.role === 'Owner')?.permissions.length ?? 0) && ['Owner', 'Co-owner'].includes(row.role) ? 'All permissions' : row.permissions.map(permissionLabel).join(' · ') || '—'}</td>
                      <td className="p-2">{({ Owner: 'Owner Control Center', 'Co-owner': 'Owner Control Center', 'Secondary Admin': '/administrator', 'Chief Editor': '/chief-editor', Editor: '/editor', Supermoderator: '/supermoderator', Moderator: '/moderator' } as Record<string, string>)[row.role] ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <h3 className="text-sm font-black">Role guide & lifecycle</h3>
            <div className="mt-2 space-y-1.5 text-[13px] leading-4 text-[#aaa5c0]">
              {ROLE_GUIDE.map(item => <p key={item.role}><b className="text-[#ece9f8]">{item.role}:</b> {item.summary}</p>)}
              <p className="pt-1">Lifecycle: select an existing account → assign role → configure extra permissions, work area and guilds → appoint/invite → the account signs in (or accepts an invitation) → their dashboard is available → change responsibilities at any time → suspend or remove authority (account and content are retained) → every step is written to the audit trail below.</p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black">Recent staff activity (audit trail)</h3>
              {audit && <span className="text-[13px] text-[#a6a0be]">{audit.entries.length} entries</span>}
            </div>
            {!audit && <p className="mt-2 text-xs text-[#a6a0be]">The staff audit log requires Owner/Co-owner supervision access.</p>}
            {audit && (
              <div className="mt-3 max-h-80 overflow-auto">
                <table className="w-full min-w-[760px] text-left text-[13px]">
                  <thead className="sticky top-0 bg-[#101027] text-[12px] uppercase tracking-wider text-[#a6a0be]">
                    <tr><th className="p-2">When</th><th className="p-2">Staff member</th><th className="p-2">Action</th><th className="p-2">Affected record</th><th className="p-2">Previous → new</th><th className="p-2">Reason</th></tr>
                  </thead>
                  <tbody>
                    {audit.entries.map(entry => (
                      <tr key={entry.id} className="border-t border-[#2a2545]">
                        <td className="p-2 whitespace-nowrap">{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}</td>
                        <td className="p-2">{entry.actorName || entry.actorUserId || '—'}</td>
                        <td className="p-2 font-bold">{entry.action.replace('Staff Authority · ', '')}</td>
                        <td className="p-2">{entry.targetName || entry.targetUserId || '—'}</td>
                        <td className="p-2 text-[#aaa5c0]">{[entry.previousState, entry.newState].filter(Boolean).join(' → ') || '—'}</td>
                        <td className="p-2 text-[#aaa5c0]">{entry.reason || '—'}</td>
                      </tr>
                    ))}
                    {!audit.entries.length && <tr><td colSpan={6} className="p-5 text-center text-[#a6a0be]">No staff audit entries recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

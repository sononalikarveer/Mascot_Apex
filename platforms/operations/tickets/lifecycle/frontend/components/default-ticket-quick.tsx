'use client';

// Default tickets, as a quick pop-up (Quick access panel and Axel's wheel):
// - the list: how many you have, search, pick one;
// - picking one shows a form already filled from it (title, department, task
//   type, priority, time, assignees, project, due date and time). Only what is
//   yours to say is highlighted (the description), then "Raise ticket".
// - "Open full form" takes the same default ticket to the New ticket page
//   (attachments, start date, reminders...).
// Raising follows the New ticket page's rules: same payload, same checks.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, Inbox, Pin, Send, Sparkles, Ticket } from 'lucide-react';
import { api, unwrap } from '@apex/shared-auth';
import { useAuthStore } from '@apex/core-identity';
import { departmentsApi } from '@apex/core-organization-departments/api';
import { projectsApi } from '@apex/operations-projects/api';
import { signalMascot } from '@apex/shared-ui/components/mascot-signal';
import { ticketsApi, ticketTemplatesApi } from '../api/tickets-api';
import { companyPlanningNow, companyWallClockToIso } from '../../shared/ticket-planning-date';
import { isActiveWorkdayRequiredError, PUNCH_IN_TO_CREATE_MESSAGE, WORKDAY_TODAY_QUERY_KEY } from '../../shared/ticket-creation-gate';
import { useTicketCreationGate } from './ticket-creation-gate';
import type { QuickTicketTemplate } from './quick-ticket-tags';

const BLUE = '#2f5bea';
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const duration = (m?: number | null) => (!m ? 'Not set' : `${Math.floor(m / 60) ? `${Math.floor(m / 60)}h ` : ''}${m % 60 ? `${m % 60}m` : ''}`.trim());

/** Due: now + the expected time (1 hour if none), on the next quarter hour, company time. */
function defaultDue(estimatedMinutes?: number | null) {
  const at = new Date(Date.now() + (estimatedMinutes || 60) * 60_000);
  const { date, time } = companyPlanningNow(at);
  const [h, m] = time.split(':').map(Number);
  const up = Math.ceil(m / 15) * 15;
  if (up === 60 && h === 23) return { date, time: '23:45' };
  const hh = up === 60 ? h + 1 : h;
  return { date, time: `${String(hh).padStart(2, '0')}:${String(up % 60).padStart(2, '0')}` };
}

const listOf = (raw: any): any[] => (Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.items) ? raw.items : []);

type View = { kind: 'list' } | { kind: 'form'; id: string } | { kind: 'done'; id: string; code: string };

export function DefaultTicketsQuick({ startWith, carry, onOpenPage, onStatus }: {
  /** Open straight on this default ticket's form. */
  startWith?: string;
  /** Text from the brain dump: it goes into the description; onUsed once the ticket is raised. */
  carry?: { text: string; onUsed: () => void };
  /** Leave for a page (the pop-up closes). */
  onOpenPage: (href: string) => void;
  /** A line for the pop-up header. */
  onStatus?: (line: string) => void;
}) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['quick-ticket-templates'],
    queryFn: () => ticketTemplatesApi.list() as Promise<{ templates: QuickTicketTemplate[] }>,
    staleTime: 60_000,
  });
  const templates = useMemo(
    () => [...(data?.templates ?? [])].sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || a.displayOrder - b.displayOrder),
    [data],
  );
  const [view, setView] = useState<View>(startWith ? { kind: 'form', id: startWith } : { kind: 'list' });
  useEffect(() => {
    if (!data) return;
    onStatus?.(view.kind === 'form' ? 'Pre-filled form · fill the highlighted fields, then raise it'
      : view.kind === 'done' ? 'Raised'
      : `${templates.length} default ${templates.length === 1 ? 'ticket' : 'tickets'} · pick one for a pre-filled form`);
  }, [data, templates.length, onStatus, view.kind]);

  if (isPending) return <p className="py-6 text-center text-sm text-slate-500">Loading your default tickets…</p>;
  if (isError) return <p className="py-6 text-center text-sm text-rose-600">Your default tickets could not be loaded. <button type="button" onClick={() => refetch()} className="underline">Retry</button></p>;

  if (view.kind === 'done') {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 size={44} className="text-emerald-500" aria-hidden />
        <p className="text-base font-bold text-slate-900 dark:text-slate-100">{view.code || 'Your ticket'} is raised</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">It is open and waiting for work.</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => setView({ kind: 'list' })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">Raise another</button>
          <button type="button" onClick={() => onOpenPage(`/tickets/${view.id}`)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">Open the ticket</button>
        </div>
      </div>
    );
  }

  if (view.kind === 'form') {
    const t = templates.find((x) => x.id === view.id);
    if (!t) return <p className="py-6 text-center text-sm text-slate-500">That default ticket is gone. <button type="button" onClick={() => setView({ kind: 'list' })} className="underline">See all</button></p>;
    return <PrefilledForm key={t.id} template={t} carry={carry?.text} onBack={() => setView({ kind: 'list' })} onOpenPage={onOpenPage} onRaised={(id, code) => { carry?.onUsed(); setView({ kind: 'done', id, code }); }} />;
  }

  // just the list: name, title and the first line of the description; it scrolls
  const firstLine = (d?: string | null) => (d ?? '').split('\n').map((x) => x.trim()).find(Boolean) ?? '';
  return (
    <div>
      {carry && (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          <Inbox size={15} className="mt-px shrink-0" aria-hidden />
          <span>From your brain dump: <strong>“{carry.text.length > 120 ? `${carry.text.slice(0, 119)}…` : carry.text}”</strong><br />Pick a default ticket. This text goes into its description.</span>
        </p>
      )}
      {templates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-600">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">No default tickets yet</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Save the tickets you raise often on the New ticket page (Default Tickets → New). They show up here, ready to raise.</p>
          <button type="button" onClick={() => onOpenPage('/tickets/new')} className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Open the New ticket page</button>
        </div>
      ) : (
        <ul className="-mx-1 flex max-h-[58vh] flex-col divide-y divide-slate-100 overflow-y-auto px-1 dark:divide-slate-800">
          {templates.map((t) => {
            const ready = t.validation.status === 'READY';
            const line = firstLine(t.description);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setView({ kind: 'form', id: t.id })}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-blue-50/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 dark:hover:bg-slate-800"
                >
                  <Ticket size={15} className="mt-0.5 shrink-0 text-blue-600" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.isPinned && <Pin size={11} className="shrink-0 text-blue-600" aria-label="Pinned" />}
                      <span className="truncate">{t.name}</span>
                      {!ready && <AlertTriangle size={12} className="shrink-0 text-amber-600" aria-label="Needs an update" />}
                    </span>
                    <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{t.title}</span>
                    {line && <span className="block truncate text-[11px] text-slate-400">{line}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PrefilledForm({ template: t, carry, onBack, onOpenPage, onRaised }: {
  template: QuickTicketTemplate;
  carry?: string;
  onBack: () => void;
  onOpenPage: (href: string) => void;
  onRaised: (id: string, code: string) => void;
}) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user) as any;
  const gate = useTicketCreationGate();
  const roleName = String(user?.role?.name ?? user?.role ?? '').toUpperCase();
  const selfOnly = roleName === 'EMPLOYEE' || roleName === 'INTERN';
  // team leads, employees and interns raise tickets in their own department (as on the New ticket page)
  const myDeptId: string = user?.department?.id ?? user?.departmentId ?? '';
  const deptLocked = selfOnly || roleName === 'TEAM_LEAD';
  const assigneeIds: string[] = selfOnly || !t.assigneeIds?.length ? (user?.id ? [user.id] : []) : t.assigneeIds;
  const toMe = assigneeIds.length === 1 && assigneeIds[0] === user?.id;

  const due0 = useMemo(() => defaultDue(t.estimatedMinutes), [t.estimatedMinutes]);
  const [title, setTitle] = useState(t.title);
  const [description, setDescription] = useState(carry ? (t.description ? [carry, t.description].join('\n\n') : carry) : (t.description ?? ''));
  const [priority, setPriority] = useState(t.priority ?? 'MEDIUM');
  const [dueDate, setDueDate] = useState(due0.date);
  const [dueTime, setDueTime] = useState(due0.time);
  // a default ticket may leave department / task type open: then they are yours to pick
  const askDept = !t.departmentId && !(deptLocked && myDeptId);
  const askType = !t.taskTypeId;
  const [deptId, setDeptId] = useState<string>(t.departmentId || (deptLocked ? myDeptId : ''));
  const [typeId, setTypeId] = useState<string>(t.taskTypeId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!t.description) window.setTimeout(() => descRef.current?.focus(), 60); }, [t.description]);

  // names for what the default ticket points at
  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => departmentsApi.getAll() as Promise<any>, staleTime: 5 * 60_000 });
  const { data: projectsRaw } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.getAll() as Promise<any>, enabled: !!t.projectId, staleTime: 5 * 60_000 });
  const { data: taskTypes } = useQuery({
    queryKey: ['task-types', deptId],
    queryFn: () => unwrap(api.get(`/task-types?departmentId=${encodeURIComponent(deptId)}`)) as Promise<any>,
    enabled: !!deptId,
    staleTime: 5 * 60_000,
  });
  const deptList = listOf(departments);
  const typeList = listOf(taskTypes);
  const deptName = deptList.find((d) => d.id === deptId)?.name;
  const projectName = t.projectId ? listOf(projectsRaw).find((p) => p.id === t.projectId)?.name : null;
  const type = typeList.find((x) => x.id === typeId);
  const subtype = (type?.subtypes ?? type?.taskSubtypes ?? []).find((s: any) => s.id === t.taskSubtypeId);
  const typeName = type ? `${type.name}${subtype ? ` › ${subtype.name}` : ''}` : '…';

  const ready = t.validation.status === 'READY';
  const needs = [
    ...(askDept ? [{ key: 'department', done: !!deptId }] : []),
    ...(askType ? [{ key: 'taskType', done: !!typeId }] : []),
    { key: 'description', done: !!description.trim() },
  ];
  const filled = needs.filter((n) => n.done).length;
  const autoCount = 9 - needs.length;
  const dueIso = companyWallClockToIso(dueDate, dueTime);
  const dueOk = !!dueIso && new Date(dueIso).getTime() > Date.now() - 60_000;
  const canRaise = ready && gate.allowed && !!title.trim() && filled === needs.length && dueOk && assigneeIds.length > 0 && !busy;

  const raise = async () => {
    if (!canRaise) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        type: 'TASK',
        title: title.trim(),
        description: description.trim() || undefined,
        category: 'OPERATIONS',
        departmentId: deptId || undefined,
        taskTypeId: typeId || undefined,
        taskSubtypeId: (typeId === t.taskTypeId && t.taskSubtypeId) || undefined,
        assignedToId: assigneeIds[0],
        assigneeIds,
        priority,
        dueDate: dueIso,
        estimatedMinutes: t.estimatedMinutes || undefined,
        projectId: t.projectId || undefined,
      };
      const created = await ticketsApi.createBulk([payload]) as any[];
      const first = created?.[0] ?? {};
      qc.invalidateQueries({ queryKey: ['tickets'] });
      signalMascot({ kind: 'ack', text: `${first.ticketId ?? 'Ticket'} is live. Let's get it done.` });
      onRaised(first.id ?? '', first.ticketId ?? '');
    } catch (err: any) {
      if (isActiveWorkdayRequiredError(err)) {
        setError(err?.message || PUNCH_IN_TO_CREATE_MESSAGE);
        qc.invalidateQueries({ queryKey: WORKDAY_TODAY_QUERY_KEY });
      } else {
        const rowError = Array.isArray(err?.errors) ? err.errors[0]?.error : null;
        setError(rowError || err?.message || 'The ticket could not be raised');
      }
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
  const ro = 'w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';
  const Tag = ({ you }: { you?: boolean }) => (
    <span className={`ml-1.5 rounded px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide ${you ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'}`}>{you ? 'You fill' : 'Auto'}</span>
  );
  const Label = ({ children, you }: { children: React.ReactNode; you?: boolean }) => (
    <span className="mb-1 flex items-center text-xs font-semibold text-slate-700 dark:text-slate-200">{children}<Tag you={you} /></span>
  );

  return (
    <div className="flex flex-col">
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 dark:border-blue-900 dark:bg-blue-950/40">
        <Sparkles size={20} className="shrink-0 text-blue-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">Pre-filled from “{t.name}”</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{autoCount} fields are ready. {filled === needs.length ? 'Check them and raise it.' : `Fill the highlighted ${needs.length - filled === 1 ? 'one' : 'ones'} and raise it.`}</p>
        </div>
        <div className="shrink-0 text-center">
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">{filled}/{needs.length}</p>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Filled</p>
        </div>
      </div>

      {!ready && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>{t.validation.messages[0] ?? 'This default ticket needs an update.'} Fix it on the New ticket page before raising.</span>
        </p>
      )}

      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Needs you</p>
      {(askDept || askType) && (
        <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {askDept && (
            <label className={`block rounded-xl p-2.5 ${deptId ? 'bg-slate-50 dark:bg-slate-800/60' : 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-700'}`}>
              <Label you>Department</Label>
              <select value={deptId} onChange={(e) => { setDeptId(e.target.value); setTypeId(''); }} className={field}>
                <option value="">Pick a department</option>
                {deptList.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          )}
          {askType && (
            <label className={`block rounded-xl p-2.5 ${typeId ? 'bg-slate-50 dark:bg-slate-800/60' : 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-700'}`}>
              <Label you>Task type</Label>
              <select value={typeId} onChange={(e) => setTypeId(e.target.value)} disabled={!deptId} className={`${field} disabled:opacity-60`}>
                <option value="">{deptId ? 'Pick a task type' : 'Pick a department first'}</option>
                {typeList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      <label className={`mb-4 block rounded-xl p-2.5 ${description.trim() ? 'bg-slate-50 dark:bg-slate-800/60' : 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-700'}`}>
        <Label you>Description</Label>
        <textarea ref={descRef} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} rows={3} placeholder="What is it about this time? Details the team needs." className={field} />
      </label>

      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pre-filled <span className="font-medium normal-case tracking-normal">· change only if needed</span></p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2"><Label>Title</Label><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={field} /></label>
        {!askDept && <div><Label>Department</Label><p className={ro}>{deptName ?? '…'}</p></div>}
        {!askType && <div><Label>Task type</Label><p className={`${ro} truncate`}>{typeName}</p></div>}
        <label className="block"><Label>Priority</Label>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={field}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{cap(p)}</option>)}
          </select>
        </label>
        <div><Label>Estimated time</Label><p className={ro}>{duration(t.estimatedMinutes)}</p></div>
        <label className="block"><Label>Due date</Label><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} /></label>
        <label className="block"><Label>Due time</Label><input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} className={field} /></label>
        <div><Label>Assigned to</Label><p className={ro}>{toMe ? 'You' : `${assigneeIds.length} ${assigneeIds.length === 1 ? 'person' : 'people'} from the default ticket`}</p></div>
        <div><Label>Project</Label><p className={`${ro} truncate`}>{t.projectId ? (projectName ?? 'Linked project') : 'None'}</p></div>
      </div>
      {!dueOk && <p className="mt-2 text-xs text-rose-600">Pick a due date and time that is not in the past.</p>}

      <div className="sticky bottom-0 -mx-5 -mb-4 mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 dark:border-slate-700 dark:bg-slate-900">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowLeft size={15} aria-hidden /> All default tickets</button>
        <span className="flex-1" />
        {(error || !gate.allowed) && <span className="w-full text-xs text-rose-600 sm:order-last">{error ?? gate.reason}</span>}
        <button type="button" onClick={() => onOpenPage(`/tickets/new?defaultTicket=${encodeURIComponent(t.id)}`)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"><ExternalLink size={14} aria-hidden /> Open full form</button>
        <button type="button" disabled={!canRaise} onClick={raise} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Send size={14} aria-hidden /> {busy ? 'Raising…' : 'Raise ticket'}</button>
      </div>
    </div>
  );
}

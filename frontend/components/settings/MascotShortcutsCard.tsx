'use client';

// Settings → Mascot → Keyboard shortcuts: Apex's own, and up to 4 of yours.

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Keyboard, Plus, Trash2 } from 'lucide-react';
import { checkShortcut, readWheelSlotLabels, shortcutActions, shortcutLabel } from '@/components/mascot/mascot-shortcuts';
import { behaviourOf, MAX_SHORTCUTS, type MascotSettings, type MascotShortcut } from '@/components/mascot/mascot-settings';

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[64px] items-center justify-center rounded-md border px-2 py-1 font-mono text-xs font-semibold"
      style={{ borderColor: 'var(--border-primary)', backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}>
      {children}
    </kbd>
  );
}

/** A button that records the next Alt combination you press. */
function KeyRecorder({ value, onKey, others }: {
  value: { code: string; shift: boolean } | null;
  onKey: (k: { code: string; shift: boolean }) => void;
  others: MascotShortcut[];
}) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => { setListening(true); setError(null); setNote(null); }}
        onBlur={() => setListening(false)}
        onKeyDown={(e) => {
          if (!listening) return;
          // keep the keys away from the page (and from Apex's own shortcuts) while recording
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') { setListening(false); return; }
          if (['Alt', 'Shift', 'Control', 'Meta', 'AltGraph'].includes(e.key)) return; // wait for the letter
          if (!e.altKey) { setError('Hold Alt, then press a letter or number.'); return; }
          if (e.ctrlKey || e.metaKey) { setError('Use Alt (and Shift if you like), not Ctrl or Windows.'); return; }
          const k = { code: e.code, shift: e.shiftKey };
          const check = checkShortcut(k, others);
          if ('reason' in check) { setError(check.reason); return; }
          setError(null);
          setNote(check.warning ?? null);
          setListening(false);
          onKey(k);
        }}
        className="inline-flex min-w-[150px] items-center justify-center gap-2 rounded-lg border-2 px-3 py-1.5 text-xs font-semibold"
        style={{ borderColor: listening ? 'var(--accent)' : 'var(--border-primary)', color: listening ? 'var(--accent)' : 'var(--text-primary)' }}
        aria-label={listening ? 'Press Alt and a key now' : value ? `Shortcut ${shortcutLabel(value)}, click to change` : 'Click, then press Alt and a key'}
      >
        <Keyboard size={14} />
        {listening ? 'Press Alt + a key…' : value ? shortcutLabel(value) : 'Click, then press keys'}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {note && !error && <p className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>{note}</p>}
    </div>
  );
}

export function MascotShortcutsCard({ userId, settings, update, off }: {
  userId: string | undefined;
  settings: MascotSettings;
  update: (changes: Partial<MascotSettings>) => void;
  off: boolean;
}) {
  const [slotLabels, setSlotLabels] = useState<string[]>([]);
  useEffect(() => { if (userId) setSlotLabels(readWheelSlotLabels(userId)); }, [userId]);
  const actions = shortcutActions(slotLabels.length ? slotLabels : Array(8).fill(''));
  const actionName = (id: string) => actions.find((a) => a.id === id)?.label ?? id;

  const list = settings.shortcuts;
  const [draft, setDraft] = useState<{ key: { code: string; shift: boolean } | null; action: string } | null>(null);
  const builtInOn = behaviourOf(settings).shortcuts;

  const setKey = (id: string, k: { code: string; shift: boolean }) =>
    update({ shortcuts: list.map((s) => (s.id === id ? { ...s, ...k } : s)) });

  return (
    <section className="apex-card p-6" aria-labelledby="mascot-shortcuts">
      <h3 id="mascot-shortcuts" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Keyboard shortcuts</h3>
      <p className="mb-3 mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
        Always Alt plus a letter G–Z or a number 1–9 (add Shift for more), so they never clash with Windows or the browser. They do nothing while you type in a text box.
      </p>

      <p className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Built into Apex</p>
      <ul className="mb-4 space-y-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <li className="flex items-center gap-3"><Kbd>Alt+K</Kbd> Quick actions</li>
        <li className="flex items-center gap-3"><Kbd>Ctrl+K</Kbd> Search</li>
        <li className="flex items-center gap-3"><Kbd>Alt+A</Kbd> Call Axel over {!builtInOn && <span className="text-xs">(off: Customise → Shortcuts)</span>}</li>
        <li className="flex items-center gap-3"><Kbd>Alt+W</Kbd> Axel’s quick-access wheel {!builtInOn && <span className="text-xs">(off)</span>}</li>
      </ul>

      <p className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Yours ({list.length} of {MAX_SHORTCUTS})</p>
      <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {list.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <KeyRecorder value={s} others={list.filter((o) => o.id !== s.id)} onKey={(k) => setKey(s.id, k)} />
            <select
              aria-label={`What ${shortcutLabel(s)} does`}
              className="apex-input min-w-[220px] flex-1 py-1.5 text-sm"
              disabled={off}
              value={s.action}
              onChange={(e) => update({ shortcuts: list.map((o) => (o.id === s.id ? { ...o, action: e.target.value } : o)) })}
            >
              {actions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            <button
              type="button" aria-label={`Delete ${shortcutLabel(s)}`}
              onClick={() => { update({ shortcuts: list.filter((o) => o.id !== s.id) }); toast.success(`${shortcutLabel(s)} removed`); }}
              className="rounded p-1.5" style={{ color: 'var(--text-secondary)' }}
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      {list.length === 0 && !draft && <p className="py-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>No shortcuts yet. For example: Alt+N for a new ticket, Alt+Z for Do not disturb.</p>}

      {draft ? (
        <div className="mt-2 flex flex-wrap items-start gap-3 rounded-xl border p-3" style={{ borderColor: 'var(--border-primary)' }}>
          <KeyRecorder value={draft.key} others={list} onKey={(key) => setDraft((d) => (d ? { ...d, key } : d))} />
          <select
            aria-label="What the new shortcut does"
            className="apex-input min-w-[220px] flex-1 py-1.5 text-sm"
            value={draft.action}
            onChange={(e) => setDraft((d) => (d ? { ...d, action: e.target.value } : d))}
          >
            {actions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <div className="flex gap-2">
            <button
              type="button" disabled={!draft.key}
              onClick={() => {
                if (!draft.key) return;
                update({ shortcuts: [...list, { id: `k-${Date.now()}`, ...draft.key, action: draft.action }] });
                toast.success(`${shortcutLabel(draft.key)}: ${actionName(draft.action)}`);
                setDraft(null);
              }}
              className="apex-btn-primary px-4 py-1.5 text-sm font-medium disabled:opacity-50"
            >
              Save
            </button>
            <button type="button" onClick={() => setDraft(null)} className="apex-btn apex-btn-secondary px-4 py-1.5 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <button
          type="button" disabled={off || list.length >= MAX_SHORTCUTS}
          onClick={() => setDraft({ key: null, action: actions[0]?.id ?? 'slot:0' })}
          className="apex-btn apex-btn-secondary mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
        >
          <Plus size={14} /> Add a shortcut {list.length >= MAX_SHORTCUTS && `(up to ${MAX_SHORTCUTS})`}
        </button>
      )}
    </section>
  );
}

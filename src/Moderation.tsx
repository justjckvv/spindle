import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {db} from './backend';

type Action = 'ban' | 'unban' | 'delete_thread' | 'delete_reply' | 'delete_im';
type Overview = {administrators: string[]; banned: string[]};
const empty: Overview = {administrators: [], banned: []};
const Context = createContext({overview: empty, isAdmin: false, refresh: () => {}});

export function ModerationProvider({member, children}: {member: string; children: React.ReactNode}) {
  const [overview, setOverview] = useState<Overview>(empty);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(x => x + 1), []);
  useEffect(() => {
    let active = true;
    db.rpc('spindle_moderation_overview').then(({data, error}) => {
      if (active) setOverview(error || !data ? empty : data);
    });
    return () => { active = false; };
  }, [member, revision]);
  return <Context.Provider value={{overview, isAdmin: overview.administrators.includes(member), refresh}}>
    {children}
  </Context.Provider>;
}

export function AdministratorBadge({member}: {member: string}) {
  const {overview} = useContext(Context);
  return overview.administrators.includes(member)
    ? <span className="inline-block align-middle ml-2 px-2 py-0.5 bg-[#000080] text-white text-xs font-bold border border-[#829ab1]">Administrator</span>
    : null;
}

const labels: Record<Action,string> = {
  ban: 'Ban account', unban: 'Lift ban', delete_thread: 'Delete topic',
  delete_reply: 'Delete reply', delete_im: 'Delete message'
};
const prompts: Record<Action,string> = {
  ban: 'Ban this collector from using their SPINDLE account? You can lift this ban later.',
  unban: 'Lift this collector’s SPINDLE ban?',
  delete_thread: 'Permanently delete this topic and all its replies?',
  delete_reply: 'Permanently delete this forum reply?',
  delete_im: 'Permanently delete this AIM message for both participants?'
};

export function ModerationButton({action,target,onDone,subject}: {
  action: Action; target: string; onDone?: () => void; subject?: string;
}) {
  const {isAdmin, refresh} = useContext(Context);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  if (!isAdmin) return null;
  async function apply() {
    if (lock.current || !window.confirm(subject ? prompts[action] + '\n\n' + subject : prompts[action])) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const {data, error} = await db.rpc('spindle_moderate', {action_name: action, target_key: target});
      if (error) throw error;
      if (action === 'ban' || action === 'unban') refresh();
      if (data || action.startsWith('delete_')) onDone?.();
      if (!data && !action.startsWith('delete_')) setError('No change. The account may already be in that state.');
    } catch (e) {
      setError(e.message || 'Could not complete this moderation action.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <span className="inline-flex flex-wrap items-center gap-1">
    <button type="button" className="bevel-btn px-2 py-1 text-xs ml-1" disabled={busy}
      onClick={apply} aria-label={subject ? labels[action] + ' ' + subject : undefined}>{busy ? 'Working…' : labels[action]}</button>
    {error && <span role="alert" className="text-xs text-red-900">{error}</span>}
  </span>;
}

export function MemberModeration({member, username}: {member: string; username: string}) {
  const {overview, isAdmin} = useContext(Context);
  if (!isAdmin || overview.administrators.includes(member)) return null;
  const banned = overview.banned.includes(member);
  return <div className="my-2">
    {banned && <strong className="text-red-900 text-xs">Account banned</strong>}
    <ModerationButton key={banned ? 'banned' : 'active'} action={banned ? 'unban' : 'ban'}
      target={member} subject={'@' + username}/>
  </div>;
}

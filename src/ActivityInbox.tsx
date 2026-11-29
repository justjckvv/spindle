import React,{useCallback,useEffect,useRef,useState} from 'react';
import {db} from './backend';
import TradeDesk from './TradeDesk';
import Replies from './Replies';
import './activityInbox.css';

const categories={trade:'Trades',im:'AIM IMs',buddy:'Buddy requests',forum:'Forum replies'};
const symbols={trade:'⇄',im:'✉',buddy:'♟',forum:'▤'};
export function useInbox(member){
 const [count,setCount]=useState(0),[version,setVersion]=useState(0);
 const refresh=useCallback(()=>setVersion(v=>v+1),[]);
 useEffect(()=>{
   if(!member)return;
   const channel=db.channel('inbox-'+member).on('postgres_changes',{event:'*',schema:'public',table:'inbox_events',filter:'recipient=eq.'+member},refresh).subscribe(status=>{if(status==='SUBSCRIBED')refresh()});
   const timer=setInterval(refresh,20000);return ()=>{clearInterval(timer);db.removeChannel(channel)}
 },[member,refresh]);
 useEffect(()=>{if(!member)return;let active=true;
   db.from('inbox_events').select('id',{count:'exact',head:true}).eq('recipient',member).eq('is_read',false).then(r=>{if(active&&!r.error)setCount(r.count)});
   return ()=>{active=false}
 },[member,version]);
 return {count,version,refresh};
}
function InboxThread({threadId,me,close}){
 const modal=useRef(null),[thread,set]=useState(null),[error,fail]=useState('');
 useEffect(()=>{let active=true;modal.current.showModal();db.from('threads').select('title,body,crate,profiles!threads_user_id_fkey(username)').eq('id',threadId).maybeSingle().then(r=>{if(active){set(r.data);fail(r.error?.message||(!r.data?'This thread is unavailable.':''))}});return ()=>{active=false}},[threadId]);
 return <dialog ref={modal} onCancel={close} aria-label="Forum thread" className="m-auto p-4 w-[min(94vw,42rem)] max-h-[88vh] overflow-auto bg-[#ece9d8]"><button className="bevel-btn px-2 float-right" onClick={close}>Close thread</button>{thread?<><small>{thread.crate} · @{thread.profiles?.username}</small><h2 className="font-bold">{thread.title}</h2><p className="whitespace-pre-wrap">{thread.body}</p><Replies threadId={threadId} userId={me} initiallyOpen/></>:<p role="status">{error||'Loading thread…'}</p>}</dialog>
}
export default function ActivityInbox({account,inbox}){
 const me=account.id,[kind,setKind]=useState('all'),[unread,setUnread]=useState(false),[limit,setLimit]=useState(30),[rows,setRows]=useState([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,fail]=useState(''),[busy,setBusy]=useState(false),[detail,setDetail]=useState(null),[reply,setReply]=useState(null),[draft,setDraft]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let active=true;
   let q=db.from('inbox_events').select('*,from:profiles!actor(username)').eq('recipient',me).order('happened_at',{ascending:false}).order('id',{ascending:false}).limit(limit+1);
   if(kind!=='all')q=q.eq('kind',kind);if(unread)q=q.eq('is_read',false);
   q.then(r=>{if(!active)return;setLoading(false);if(r.error){fail(r.error.message);return}setRows(r.data.slice(0,limit));setMore(r.data.length>limit)});
   return ()=>{active=false};
 },[me,kind,unread,limit,inbox.version]);
 async function run(fn){if(lock.current)return;lock.current=true;setBusy(true);fail('');try{await fn()}catch(e){fail(e.message||'Please try again.')}finally{lock.current=false;setBusy(false);inbox.refresh()}}
 async function checked(query){const r=await query;if(r.error)throw r.error;return r.data}
 function mark(row,value=true){return checked(db.from('inbox_events').update({is_read:value}).eq('recipient',me).eq('id',row.id))}
 function view(row){setDetail(row);if(!row.is_read)run(()=>mark(row))}
 async function respond(row,accept){
   const table=db.from('buddies');await checked((accept?table.update({accepted:true}):table.delete()).eq('id',row.target).eq('recipient',me).eq('accepted',false).select('id').single());
 }
 function filter(category,onlyUnread){setKind(category);setUnread(onlyUnread);setLimit(30);setLoading(true);setRows([]);setMore(false);setReply(null);setDraft('')}
 return <section className="activity-inbox"><div className="win-window"><header className="win-titlebar"><strong>✉ Spindle Activity Inbox · @{account.username}</strong><span className="title-unread-pill">{inbox.count} unread</span></header>
 <div className="inbox-toolbar"><div className="filter-group">{['All','Unread'].map((s,i)=><button className={'btn-98 '+(unread===!!i?'active-tab':'')} aria-pressed={unread===!!i} key={s} onClick={()=>{if(unread!==!!i)filter(kind,!!i)}}>{s}</button>)}</div>
 <button className="btn-98" disabled={busy||!inbox.count} onClick={()=>run(()=>checked(db.from('inbox_events').update({is_read:true}).eq('recipient',me).eq('is_read',false)))}>Mark all read</button></div>
 <div className="category-subbar">{Object.entries({all:'All types',...categories}).map(([k,label])=><button className={'cat-chip '+(kind===k?'active-cat':'')} key={k} aria-pressed={kind===k} onClick={()=>{if(kind!==k)filter(k,unread)}}>{label}</button>)}</div>
 <div className="inbox-scroll-pane" aria-label="Activity">{rows.map(row=><article key={row.id} className={'activity-row '+(row.is_read?'':'is-unread')}>
 <button className="unread-toggle-btn" aria-label={row.is_read?'Mark unread':'Mark read'} disabled={busy} onClick={()=>run(()=>mark(row,!row.is_read))}><span className={row.is_read?'read-dot':'unread-dot'}/></button>
 <span className="icon-box-16" aria-hidden="true">{symbols[row.kind]}</span><div className="row-main-content"><div className="row-header-line"><b className="actor-handle">@{row.from?.username}</b><span className={'type-tag tag-'+row.kind}>{categories[row.kind]}</span><time className="row-timestamp">{new Date(row.happened_at).toLocaleString()}</time></div><p className="row-description">{row.summary}</p>{row.detail&&<p className="row-meta-callout whitespace-pre-wrap">{row.detail}</p>}
 {reply===row.id&&<form className="inline-reply-drawer" onSubmit={e=>{e.preventDefault();if(!draft.trim())return;run(async()=>{await checked(db.from('messages').insert({sender_id:me,recipient_id:row.actor,body:draft.trim()}));setReply(null);setDraft('');await mark(row)})}}><label>Private reply <input autoFocus className="input-98" required maxLength={4000} value={draft} onChange={e=>setDraft(e.target.value)}/></label><button className="btn-98" disabled={busy||!draft.trim()}>Send IM</button></form>}</div>
 <div className="row-actions-col">{row.kind==='buddy'?(row.decision?<strong>{row.decision}</strong>:['Accept','Decline'].map((label,i)=><button key={label} className="btn-98" disabled={busy} onClick={()=>run(()=>respond(row,!i))}>{label}</button>)):row.kind==='im'?<button className="btn-98" onClick={()=>{setReply(reply===row.id?null:row.id);setDraft('')}}>{reply===row.id?'Cancel reply':'Reply'}</button>:<button className="btn-98" onClick={()=>view(row)}>{row.kind==='trade'?'Open Trade Desk':'View thread'}</button>}</div></article>)}
 {!rows.length&&<p className="empty-state-box">{loading?'Loading activity…':unread?'You’re caught up.':'No activity here yet.'}</p>}{more&&<button className="btn-98" onClick={()=>setLimit(n=>n+30)}>Show older activity</button>}</div>
 {error&&<p role="alert" className="p-2">{error}</p>}</div>
 {detail?.kind==='trade'&&<TradeDesk me={me} peer={{id:detail.actor,username:detail.from?.username}} initialOffer={detail.target} onClose={()=>setDetail(null)}/>}
 {detail?.kind==='forum'&&<InboxThread threadId={detail.target} me={me} close={()=>setDetail(null)}/>}</section>
}

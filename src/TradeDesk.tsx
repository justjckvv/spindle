import {PackingSlip} from './Rituals';
import {Grading} from './CopyWorkshop';
import React,{useEffect,useRef,useState} from 'react';
import {db} from './backend';
import './tradeDesk.css';

const description=c=>[c?.artist,c?.title,c?.pressing,c?.condition].filter(Boolean).join(' · ');
function Side({label,handle,card,choices,editing,choose}){
  return <section className="trade-side-card"><header className={'side-header '+(label==='You give'?'side-header-give':'side-header-get')}><strong>{label}</strong><span>{handle}</span></header>
    <div className="side-body">{editing&&<label>Choose a copy<select className="input-98" aria-label={label} value={card?.id||''} onChange={e=>choose(e.target.value)}>
      <option value="">Select a pressing</option>{choices.map(c=><option key={c.id} value={c.id}>{description(c)}</option>)}</select></label>}
    {card?<><div className="disc-showcase-row"><div className="jewel-case-wrapper" aria-hidden="true"><div className="peeking-cd"/><div className="jewel-case-box"><i className="jewel-spine-ribs"/><div className="jewel-cover-art">{card.cover?<img src={card.cover} alt=""/>:<b>{card.title}</b>}<span className="jewel-glare"/></div></div></div>
    <div className="disc-meta-block"><h3 className="disc-album-title">{card.title}</h3><p>{card.artist} {card.year}</p><dl className="spec-grid">{[['Format',card.format],['Pressing / Cat#',card.pressing],['Discogs',card.discogsId&&'r'+card.discogsId],['Condition',card.condition]].map(([k,v])=>v&&<React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl></div></div>
    <div className={/missing|cracked|scratched|damaged/i.test(card.notes||'')?'defect-banner':'copy-notes-box'}><strong>Copy notes &amp; inserts</strong><p>{card.notes||'No notes supplied.'}</p></div></>:<p>{choices.length?'Choose a copy above.':'No available copies marked open to trade.'}</p>}
    </div></section>
}
function ReviewCondition({id,me,onSaved}){
 const [copy,C]=useState(null),[issue,I]=useState(''),[draft,D]=useState(null),[busy,B]=useState(false);
 useEffect(()=>{let active=true;C(null);D(null);I('');db.from('shelf_items').select('payload').eq('id',id).eq('user_id',me).single().then(({data,error})=>{if(active){if(error)I(error.message);else {C(data.payload);D(data.payload)}}});return ()=>{active=false}},[id,me]);
 async function save(){B(true);const {data,error}=await db.from('shelf_items').update({payload:draft,condition:draft.condition}).eq('id',id).eq('user_id',me).eq('payload',JSON.stringify(copy)).select('id');B(false);if(error||!data.length)return I(error?.message||'Copy changed. Reopen the trade desk.');C(draft);I('Condition saved.');await onSaved()}
 return <div>{draft&&<><Grading condition={draft.condition} value={draft.findings||[]} onChange={(findings,condition)=>D(p=>({...p,findings,condition}))}/>{draft!==copy&&<button disabled={busy} onClick={save}>Save condition · {draft.condition}</button>}</>}<p role="status">{issue}</p></div>
}
function changes(previous,current){
  if(!previous||!current)return [];
  const lines=[];
  for(const side of ['maker_copy','buddy_copy']){
    const a=previous[side],b=current[side];
    if(JSON.stringify(a.extras||[])!==JSON.stringify(b.extras||[]))lines.push('Bundle: '+[b,...(b.extras||[])].map(description).join(' + '));
    if(side==='maker_copy' && a.shipping!==b.shipping)lines.push('Shipping / top-up: '+(b.shipping||'Removed'));
    if(a.id!==b.id)lines.push(description(a)+' → '+description(b));
    for(const field of ['condition','pressing','notes'])if(a[field]!==b[field])lines.push(b.title+' · '+field+': '+(a[field]||'None')+' → '+(b[field]||'None'));
  }
  if(current.note)lines.push('Counter note: '+current.note);
  return lines;
}
export default function TradeDesk({me,peer,onClose,initialGet='',initialOffer='latest'}){
  const [giveMore,GM]=useState([]),[getMore,TM]=useState([]),[shipping,SH]=useState('');
  const dialog=useRef(null),request=useRef(0),lock=useRef(false);
  const [inventory,setInventory]=useState([]),[offers,setOffers]=useState([]),[ready,setReady]=useState(false),[selected,select]=useState(initialOffer),[editing,edit]=useState(null),[give,setGive]=useState(''),[get,setGet]=useState(initialGet),[note,setNote]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function refresh(){
    const n=++request.current;
    const [a,b]=await Promise.all([db.rpc('desk_inventory',{peer:peer.id}),db.from('desk_offers').select('*').or('and(maker.eq.'+me+',buddy.eq.'+peer.id+'),and(maker.eq.'+peer.id+',buddy.eq.'+me+')').order('updated_at',{ascending:false})]);
    if(n!==request.current)return;
    if(a.error||b.error){setError((a.error||b.error).message);return}
    setInventory(a.data);setOffers(b.data);setReady(true);
  }
  useEffect(()=>{dialog.current.showModal();refresh();const timer=setInterval(refresh,5000);return ()=>{request.current++;clearInterval(timer)}},[]);
  const offer=selected==='latest'?offers[0]:offers.find(o=>o.id===selected);
  const mine=inventory.filter(r=>r.owner_id===me).map(r=>r.card),theirs=inventory.filter(r=>r.owner_id===peer.id).map(r=>r.card);
  const ownKey=offer?.maker===me?'maker_copy':'buddy_copy',otherKey=ownKey==='maker_copy'?'buddy_copy':'maker_copy';
  const picking=!offer||editing===offer.revision;
  const own=picking?mine.find(c=>c.id===give):offer[ownKey],other=picking?theirs.find(c=>c.id===get):offer[otherKey];
  const pending=offer?.status==='pending',myTurn=pending&&offer.turn_id===me;
  const latest=offer?.history.at(-1),diff=latest?.action==='counter'?changes(offer.history.at(-2),latest):[];
  function switchOffer(id){select(id);edit(null);setNote('');setError('');setGive('');setGet('');GM([]);TM([]);SH('')}
  async function act(op){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    const id=offer?.id||crypto.randomUUID();
    try{const {error}=await db.rpc('desk_bundle_action',{desk_id:id,peer:peer.id,op,expected:offer?.revision||0,give_ids:[own?.id,...giveMore.filter(id=>id!==own?.id)],get_ids:[other?.id,...getMore.filter(id=>id!==other?.id)],note,shipping});
      if(error)throw error;edit(null);setNote('');select(id)
    }catch(e){setError(e.code==='23505'?'A pending swap or reservation already exists. Review the latest offer.':e.message)}finally{await refresh();lock.current=false;setBusy(false)}
  }
  const done=offer?.maker===me?offer?.maker_done:offer?.buddy_done;
  return <dialog className="trade-desk" aria-label="Physical CD Trade Desk" ref={dialog} onCancel={onClose}><div className="win-window">
    <header className="win-titlebar"><strong>💿 Spindle Trade Desk · @{peer.username}</strong><button aria-label="Close Trade Desk" onClick={onClose}>✕</button></header>
    <div className="status-ribbon">{!ready?'Loading trade desk…':!offer?'Draft an offer':pending?(myTurn?'Your turn to respond':'Waiting for @'+peer.username):'Trade '+offer.status}
      {!!offers.length&&<select aria-label="Trade history" value={offer?.id||'new'} onChange={e=>switchOffer(e.target.value)}>{!offers.some(o=>o.status==='pending')&&<option value="new">New offer</option>}{offers.map(o=><option key={o.id} value={o.id}>{o.status} · {o.maker_copy.title} ⇄ {o.buddy_copy.title}</option>)}</select>}</div>
    {diff.length>0&&<div className="diff-log-box"><strong>What changed</strong>{diff.map((line,i)=><p key={i}>{line}</p>)}</div>}
    <div className="desk-mat-arena"><Side label="You give" handle="Your shelf" card={own} choices={mine} editing={picking} choose={setGive}/>
    <div className="desk-center-divider"><span className="swap-medallion">⇄ {1+(picking?giveMore.filter(id=>id!==give).length:own?.extras?.length||0)}-for-{1+(picking?getMore.filter(id=>id!==get).length:other?.extras?.length||0)}</span></div><Side label="You get" handle={'@'+peer.username} card={other} choices={theirs} editing={picking} choose={setGet}/></div>
    <div className="trade-footer-panel">{picking&&own&&<ReviewCondition key={own.id} id={own.id} me={me} onSaved={refresh}/>} {[[own,mine,giveMore,GM,'Additional copies you give'],[other,theirs,getMore,TM,'Additional copies you get']].map(([card,inventory,extra,setExtra,label])=><fieldset key={label}><legend>{label}</legend>{picking?inventory.filter(c=>c.id!==card?.id).map(c=><label className="block" key={c.id}><input type="checkbox" checked={extra.includes(c.id)} onChange={e=>setExtra(e.target.checked?[...extra,c.id]:extra.filter(x=>x!==c.id))}/> {description(c)} · {c.notes}</label>):(card?.extras||[]).map(c=><p key={c.id}>{description(c)} · {c.notes}</p>)}</fieldset>)}{picking?<label>Cash top-up or shipping split terms <input value={shipping} maxLength={200} onChange={e=>SH(e.target.value)} placeholder="Who pays whom, amount, and method"/></label>:own?.shipping&&<p>Agreed payment terms · {own.shipping}</p>}<strong>Trade notes &amp; offer history</strong>{offer&&<ol className="message-thread">{offer.history.map((e,i)=><li key={i}>{e.by===me?'You':'@'+peer.username} · {e.action} · {new Date(e.at).toLocaleString()} {e.note&&'— '+e.note}</li>)}</ol>}
    {(!offer||pending)&&<label>Offer note <input maxLength={500} className="input-98" value={note} onChange={e=>setNote(e.target.value)}/></label>}
    <fieldset disabled={!ready||busy} className="action-buttons-group">
    {!offer&&<button className="btn-98" disabled={!own||!other} onClick={()=>act('send')}>Send offer</button>}
    {myTurn&&(picking?<><button className="btn-98" disabled={!own||!other} onClick={()=>act('counter')}>Send counteroffer</button><button className="btn-98" onClick={()=>edit(null)}>Cancel edit</button></>:<><button className="btn-98 btn-98-accept" onClick={()=>act('accept')}>{latest?.action==='counter'?'Accept counteroffer':'Accept offer'}</button>
    <button className="btn-98" onClick={()=>{setGive(own.id);setGet(other.id);GM((own.extras||[]).map(c=>c.id));TM((other.extras||[]).map(c=>c.id));SH(own.shipping||'');edit(offer.revision)}}>Counter</button><button className="btn-98" onClick={()=>act('decline')}>Decline</button></>)}
    {pending&&!myTurn&&<button className="btn-98" onClick={()=>act('withdraw')}>Withdraw offer</button>}
    {offer?.status==='completed'&&[other,...(other?.extras||[])].map((copy,i)=><a className="btn-98" key={copy.id} target="_blank" rel="noreferrer" href={'/mystery-mailer.html#'+new URLSearchParams({artist:copy.artist,album:copy.title,catalog:copy.pressing||'',from:'@'+peer.username,reviewTrade:offer.id,reviewPeer:peer.id})}>Open mailer{other.extras?.length?' · Disc '+(i+1):''}</a>)}
    {['accepted','completed'].includes(offer?.status)&&<PackingSlip offer={offer} me={me} peer={peer}/>}
    {offer?.status==='accepted'&&<button className="btn-98" disabled={done} onClick={()=>act('complete')}>{done?'Your exchange is confirmed':'Confirm physical exchange'}</button>}
    </fieldset><p role="status">{error}</p></div></div></dialog>
}
export function TradeDeskButton({me,peer,initialGet=''}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="bevel-btn px-2 my-2" onClick={()=>setOpen(true)}>Open Trade Desk</button>{open&&<TradeDesk me={me} peer={peer} initialGet={initialGet} onClose={()=>setOpen(false)}/>}</>
}

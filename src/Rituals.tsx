import React,{useEffect,useState} from 'react';
import {db} from './backend';
export function MysterySwap({me,onForum,onChat}){
 const [rows,R]=useState([]),[clue,C]=useState(''),[review,V]=useState(''),[busy,B]=useState(false),[error,E]=useState(''),[month,K]=useState('');
 async function refresh(){const [a,b]=await Promise.all([db.from('mystery_entries').select('*,profiles!mystery_entries_member_fkey(username)').order('month',{ascending:false}),db.rpc('room_clock')]);if(a.error||b.error){E((a.error||b.error).message);return}R(a.data);K(b.data.slice(0,7)+'-01')}
 useEffect(()=>{refresh();const timer=setInterval(refresh,12000);return ()=>clearInterval(timer)},[me]);
 async function act(op,m,detail=''){B(true);E('');try{const {error}=await db.rpc('mystery_action',{op,entry_month:m,detail});if(error)throw error;V('');await refresh()}catch(e){E(e.message)}finally{B(false)}}
 const mine=rows.filter(r=>r.member===me);
 return <section className="ritual"><h3 className="font-bold">Blind Dollar-Bin Mystery Swap</h3><p>Each month, mail one $1–$5 thrift CD with a handwritten clue. Spindle pairs you with an opted-in, accepted AIM buddy. Arrange delivery in your private chat.</p>
 {month&&!mine.some(r=>r.month===month)&&<form onSubmit={e=>{e.preventDefault();act('join',month,clue)}}><label>Your clue <input required maxLength={200} value={clue} onChange={e=>C(e.target.value)}/></label><button disabled={busy}>Opt in for {month.slice(0,7)}</button></form>}
 {mine.map(r=>{const peer=rows.find(p=>p.member===r.buddy&&p.month===r.month);return <article key={r.month}><b>{r.month.slice(0,7)}</b>{peer?<><p>Matched with @{peer.profiles.username} · Their clue: {peer.clue}</p><button onClick={()=>onChat(peer.member)}>Open buddy IM</button> {r.sent?'Your CD was mailed.':<button disabled={busy} onClick={()=>act('sent',r.month)}>Mark my CD mailed</button>}
 {r.review?<button onClick={onForum}>Read c/BlindRatings</button>:peer.sent?<form onSubmit={e=>{e.preventDefault();act('review',r.month,review)}}><label>Unwrap and review<textarea required maxLength={4000} value={review} onChange={e=>V(e.target.value)}/></label><button disabled={busy}>Publish review in c/BlindRatings</button></form>:<p>Waiting for your buddy to mail their CD.</p>}</>:<p>{r.month===month?'Waiting for an opted-in buddy.':'No match that month.'} <button disabled={busy} onClick={()=>act('leave',r.month)}>Remove entry</button></p>}</article>})}<small role="status">{error}</small></section>
}
export function TradingBoard({me,shelf,onDesk}){
 const [rows,R]=useState([]),[kind,K]=useState('Holy grail'),[error,E]=useState(''),[busy,B]=useState(false);
 async function refresh(){const {data,error}=await db.from('trade_pins').select('*,profiles(username)').eq('kind',kind).order('created_at',{ascending:false}).limit(100);if(error)E(error.message);else R(data)}
 useEffect(()=>{refresh()},[kind]);
 async function pin(e){e.preventDefault();const form=e.currentTarget,f=new FormData(form);B(true);const {error}=await db.from('trade_pins').insert({kind,title:f.get('title'),terms:f.get('terms'),copies:f.getAll('copy')});B(false);if(error)return E(error.message);form.reset();E('');refresh()}
 return <section className="ritual"><h3 className="font-bold">Collector exchange board</h3>{['Holy grail','Spare parts'].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>K(k)}>{k}</button>)}<form key={kind} onSubmit={pin}><label>{kind==='Holy grail'?'Exact pressing wanted':'Part offered or wanted'} <input name="title" required maxLength={120}/></label><label>Trade terms <textarea name="terms" required maxLength={500}/></label><details><summary>Offer copies from my shelf</summary>{shelf.filter(c=>c.openToTrade).map(c=><label key={c.id}><input type="checkbox" name="copy" value={c.artist+' — '+c.title+' · '+(c.pressing||c.format)}/> {c.artist} — {c.title}</label>)}</details><button disabled={busy}>Pin to board</button></form>
 {rows.map(r=><article key={r.id}><b>{r.title}</b> · @{r.profiles.username}<p>{r.terms}</p>{r.copies.map((c,i)=><p key={i}>{c}</p>)}{r.member===me?<button onClick={async()=>{const {error}=await db.from('trade_pins').delete().eq('id',r.id);if(error)E(error.message);else refresh()}}>Take down my pin</button>:<button onClick={()=>onDesk(r.profiles.username)}>Find @{r.profiles.username} in AIM</button>}</article>)}<small role="status">{error}</small></section>
}
export function PackingSlip({offer,me,peer}){
 const [error,E]=useState('');
 async function print(){const w=window.open('','_blank','width=720,height=800');if(!w)return E('Allow the print window to open.');w.opener=null;
 const result=await db.from('profiles').select('username').eq('id',me).single();if(result.error){w.close();return E(result.error.message)}
 const doc=w.document;doc.title='SPINDLE · Packing slip';doc.body.style.cssText='font:15px monospace;padding:24px;color:#171717';
 function add(tag,txt){const el=doc.createElement(tag);el.textContent=txt;doc.body.append(el)}
 add('h1','SPINDLE / PACKING SLIP');add('p','Trade '+offer.id);
 for(const [card,handle] of [[offer.maker_copy,offer.maker===me?result.data.username:peer.username],[offer.buddy_copy,offer.buddy===me?result.data.username:peer.username]]){add('h2','From @'+handle);for(const c of [card,...(card.extras||[])]){add('p',[c.artist,c.title,c.pressing,c.discogsId&&'Discogs r'+c.discogsId,c.condition,c.notes].filter(Boolean).join(' · '))}}
 if(offer.maker_copy.shipping)add('p',offer.maker_copy.shipping);add('p','□ Packed in a bubble mailer with a cardboard stiffener');w.focus();w.print()}
 return <><button onClick={print}>Print packing slip</button><small>{error}</small></>
}

import React,{useState} from 'react';
import {createPortal} from 'react-dom';
import './workshop.css';

const findings=['Disc hairlines','Booklet tab dents','Cracked jewel case','Obi / hype sticker present'];
export function Grading({value=[],condition,onChange}){
 const [wear,setWear]=useState(condition==='VG'?'Moderate':condition==='G+'?'Heavy':'Light');
 function apply(marks,severity){
   const grade=marks.includes(findings[0])?({'Light':'VG+','Moderate':'VG','Heavy':'G+'}[severity]):'NM';
   onChange(marks,grade,severity);
 }
 return <details className="bevel-in p-2"><summary>Grade this copy</summary>
 {findings.map(f=><label key={f} className="block"><input type="checkbox" checked={value.includes(f)} onChange={e=>apply(e.target.checked?[...value,f]:value.filter(x=>x!==f),wear)}/> {f}</label>)}
 <label>Disc wear <select value={wear} onChange={e=>{setWear(e.target.value);apply(value,e.target.value)}}>{['Light','Moderate','Heavy'].map(s=><option key={s}>{s}</option>)}</select></label>
 <button type="button" onClick={()=>apply(value,wear)}>Use suggested grade</button><p>Play-test the disc and confirm the suggested grade. Packaging findings travel with the copy.</p></details>
}
export function assessLog(raw){
 const log=raw.replace(/\r/g,'');
 if(!/Exact Audio Copy|X Lossless Decoder|XLD (?:extraction|AccurateRip checking) logfile/i.test(log))throw Error('Choose an EAC or XLD extraction log.');
 if(!/All tracks accurately ripped/i.test(log)||/cannot be verified|not accurately ripped|timing problem|suspicious position|there were errors|copy aborted/i.test(log))throw Error('The log does not confirm every track.');
 if(!/Exact Audio Copy/i.test(log)){
   const summary=log.split(/AccurateRip Summary/i).at(-1).split(/All tracks accurately ripped/i)[0];
   const lines=summary.split('\n').filter(line=>/^\s*Track\s+\d+\s*:/i.test(line));
   if(!lines.length||lines.some((line,i)=>!new RegExp('^\\s*Track\\s+0*'+(i+1)+'\\s*:\\s*OK\\s*\\([^)]*confidence\\s+[1-9]','i').test(line)))throw Error('Incomplete XLD AccurateRip summary.');
   return {tracks:lines.length,source:'XLD'};
 }
 const headings=[...log.matchAll(/^\s*Track\s+(\d+)\s*$/gmi)];
 if(!headings.length)throw Error('Missing EAC track reports.');
 for(const [i,h] of headings.entries()){
   const block=log.slice(h.index,headings[i+1]?.index).split(/AccurateRip summary|All tracks accurately ripped/i)[0];
   if(Number(h[1])!==i+1||!/accurately ripped[^\n]*confidence\s*[:(]?\s*[1-9]/i.test(block))throw Error('Missing per-track AccurateRip confirmation.');
 }
 return {tracks:headings.length,source:/Exact Audio Copy/i.test(log)?'EAC':'XLD'};
}
export function RipLog({result,onChange}){
 const [error,setError]=useState('');
 return <section className="bevel-in p-2"><label>Check EAC / XLD rip log <input type="file" accept=".log,.txt" onChange={async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{if(file.size>2000000)throw Error('Choose a log under 2 MB.');const b=new Uint8Array(await file.arrayBuffer());const enc=b[0]===255?'utf-16le':b[0]===254?'utf-16be':'utf-8';onChange(assessLog(new TextDecoder(enc).decode(b)));setError('')}catch(err){setError(err.message)}
 }}/></label>{result&&<p>💿 Log reports 100% AccurateRip · {result.tracks} tracks · {result.source} <button type="button" onClick={()=>onChange(null)}>Remove badge</button></p>}
 <details><summary>Rip a physical CD</summary><p>On a computer with Python 3, cdparanoia, and a CD drive, download the <a href="/spindle-rip.py" download className="underline">Spindle WAV ripper</a> and run <code>python3 spindle-rip.py "My Album"</code>. It writes each track to a new folder.</p></details><p>For an AccurateRip log, rip the disc with <a className="underline" href="https://www.exactaudiocopy.de/" target="_blank" rel="noreferrer">EAC</a> or <a className="underline" href="https://tmkk.undo.jp/xld/index_e.html" target="_blank" rel="noreferrer">XLD</a>, then select its extraction log.</p><small>Checks the uploaded report. Disc condition and log authenticity require separate inspection.</small><p role="alert">{error}</p></section>
}
export function Jacket({shelf}){
 const [title,T]=useState(''),[artist,A]=useState(''),[tracks,L]=useState(''),[notes,N]=useState(''),[theme,S]=useState('Photocopy'),[error,E]=useState('');
 function choose(id){const s=shelf.find(s=>s.id===id);if(!s)return;T(s.title);A(s.artist);L((s.tracks||[]).map(t=>t.title||t).join('\n'));N('')}
 function print(){const panels=[...document.querySelectorAll('.jacket-paper .fit-panel')];if(panels.some(p=>p.scrollHeight>p.clientHeight+1||p.scrollWidth>p.clientWidth+1)){E('Shorten the text so it fits the printed panels.');return}E('');document.body.classList.add('printing-jacket');try{window.print()}finally{document.body.classList.remove('printing-jacket')}}
 return <details className="bevel-out p-3"><summary>Print a jewel case booklet &amp; tray card</summary><div className="case-editor">
 <label>Start from a shelf copy <select defaultValue="" onChange={e=>choose(e.target.value)}><option value="">Custom CD-R / playlist</option>{shelf.map(s=><option key={s.id} value={s.id}>{s.artist} — {s.title}</option>)}</select></label>
 <label>Import playlist <input type="file" accept=".m3u,.m3u8" onChange={async e=>{
 const file=e.target.files?.[0];if(!file)return;if(file.size>200000)return E('Choose a playlist under 200 KB.');
 try{const lines=(await file.text()).split(/\r?\n/),titles=[];let label='';for(const raw of lines){const line=raw.trim();if(line.startsWith('#EXTINF:')){label=line.slice(line.indexOf(',')+1);continue}if(line&&!line.startsWith('#')){titles.push(label||line.split(/[\\/]/).pop().replace(/\.[a-z0-9]+$/i,''));label=''}}if(!titles.length)return E('No tracks found in that playlist.');L(titles.join('\n'));T(file.name.replace(/\.m3u8?$/i,''));A('');N('');E('')}catch{E('Could not read the playlist.')}}
 }/></label><label>Album or playlist title <input value={title} onChange={e=>T(e.target.value)}/></label><label>Artist or compiler <input value={artist} onChange={e=>A(e.target.value)}/></label>
 <label>Tracks, one per line<textarea value={tracks} onChange={e=>L(e.target.value)}/></label><label>Liner notes<textarea value={notes} onChange={e=>N(e.target.value)}/></label>
 <label>Template <select value={theme} onChange={e=>S(e.target.value)}><option>Photocopy</option><option>Midnight FM</option></select></label>
 <button disabled={!title.trim()} onClick={print}>Print at 100% · landscape</button><p role="alert">{error}</p></div>
 {createPortal(<div className={'jacket-paper '+(theme==='Photocopy'?'':'midnight')}><div className="booklet"><div className="fit-panel">{notes}</div><div className="fit-panel"><h1>{title}</h1>{artist}</div></div><div className="tray"><span>{title}</span><div className="fit-panel"><b>{artist} — {title}</b><ol>{tracks.split('\n').filter(Boolean).map((t,i)=><li key={i}>{t}</li>)}</ol></div><span>{title}</span></div></div>,document.body)}</details>
}

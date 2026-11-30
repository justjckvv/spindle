import BinMap from './BinMap';
import React,{useState,useEffect} from 'react';
import {db} from './backend';
export function BinBoard({me}){
 const [coords,setCoords]=useState(['','']);
 const [rows,R]=useState([]),[sel,S]=useState(null),[msg,M]=useState(''),[busy,B]=useState(false);
 async function load(){const {data,error}=await db.from('bin_sightings').select('*').order('created_at',{ascending:false}).limit(100);if(error)M(error.message);else R(data)}
 useEffect(()=>{load()},[]);
 async function post(e){e.preventDefault();const f=e.currentTarget;B(true);const v=Object.fromEntries(new FormData(f));const {data,error}=await db.from('bin_sightings').insert(v).select().single();B(false);if(error)return M(error.message);f.reset();setCoords(['','']);S(data.id);M('Sighting pinned.');load()}
 const pin=rows.find(r=>r.id===sel)||rows[0];
 return <section className="bevel-out p-4 space-y-2"><h2>Bin sightings</h2>
 <BinMap rows={rows} selected={sel} coordinates={coords} onPick={setCoords} onSelect={S}/><small>Click the map to place a store pin, or enter coordinates below.</small>
 {!rows.length&&<p>No sightings yet. Pin the first shop find.</p>}{rows.map(r=><article key={r.id}><button className="underline" onClick={()=>S(r.id)}>{r.shop} · {r.town}</button> · {new Date(r.created_at).toLocaleDateString()}<p>{r.note}</p>{r.member===me&&<button onClick={async()=>{const {error}=await db.from('bin_sightings').delete().eq('id',r.id);if(error)M(error.message);else load()}}>Remove my pin</button>}</article>)}
 <form className="case-editor" onSubmit={post}><label>Store <input required name="shop" maxLength={100}/></label><label>City <input required name="town" maxLength={100}/></label>
 <fieldset><legend>Store map coordinates</legend>{[['lat','Latitude',90],['lng','Longitude',180]].map(([key,label,max],i)=><label key={key}>{label} <input required value={coords[i]} onChange={e=>setCoords(c=>c.map((v,j)=>i===j?e.target.value:v))} name={key} type="number" step="any" min={-max} max={max}/></label>)}</fieldset>
 <label>What did you spot?<textarea name="note" required maxLength={400} placeholder="3 Sub Pop CDs in the $3 bin"/></label><button disabled={busy}>Pin sighting</button></form><p role="status">{msg}</p></section>
}
async function thumbnail(file){if(file.size>12000000)throw Error('Choose a photo under 12 MB.');const img=await createImageBitmap(file);try{const c=document.createElement('canvas'),ratio=Math.min(1,1000/Math.max(img.width,img.height));c.width=img.width*ratio;c.height=img.height*ratio;c.getContext('2d').drawImage(img,0,0,c.width,c.height);const url=c.toDataURL('image/jpeg',.65);if(url.length>=300000)throw Error('Crop the photo closer to the ring.');return url}finally{img.close()}}
export function MatrixLab({releaseKey,discogsId,me}){
 const [rows,R]=useState([]),[mark,T]=useState(''),[photo,P]=useState(null),[msg,M]=useState(''),[busy,B]=useState(false),[reference,F]=useState(null);
 useEffect(()=>{let active=true;R([]);F(null);db.from('matrix_evidence').select('*').eq('release_key',releaseKey).then(({data,error})=>{if(active){R(data||[]);M(error?.message||'')}});if(discogsId)fetch('/api/discogs?id='+discogsId).then(r=>r.json()).then(d=>{if(active)F(d)}).catch(()=>{});return ()=>{active=false}},[releaseKey,discogsId]);
 function decode(s){const norm=t=>t.trim().toUpperCase().replace(/\s+/g,' ');if(/\bBMG\b|COLUMBIA HOUSE|\bCRC\b/i.test(s))return 'Club edition indicator';const match=reference?.matrices?.some(v=>norm(v)===norm(s));if(match)return 'Discogs matrix match · '+(reference.editions?.join(', ')||'pressing order undetermined');return /\bIFPI\b/i.test(s)?'SID code · pressing order undetermined':'Unclassified marking'}
 async function submit(e){e.preventDefault();B(true);try{const image=photo?await thumbnail(photo):null;const {data,error}=await db.from('matrix_evidence').insert({release_key:releaseKey,mark:mark.trim()||'Photo only',photo:image}).select().single();if(error)throw error;R(r=>[data,...r]);T('');P(null);e.target.reset();M('Evidence contributed.')}catch(err){M(err.message)}finally{B(false)}}
 return <section className="bevel-in p-3"><h3>Matrix decoder</h3><form onSubmit={submit} className="case-editor"><label>Inner-ring text <input value={mark} onChange={e=>T(e.target.value)} maxLength={180}/></label><label>Hub photo <input type="file" accept="image/*" onChange={e=>P(e.target.files[0])}/></label>
 {photo&&<button type="button" disabled={busy} onClick={async()=>{B(true);M('Reading the hub photo…');try{const {readMatrix}=await import('./readMatrix');const text=await readMatrix(await thumbnail(photo));if(text)T(text);M(text?'Check the transcription before submitting.':'No legible marking found. Enter it manually.')}catch{M('Could not read this photo. Type the marking or submit the photo.')}finally{B(false)}}}>Read text from photo</button>}{mark&&<output>{decode(mark)}</output>}<button disabled={busy||(!mark.trim()&&!photo)}>Submit evidence</button></form>{rows.map(r=><div key={r.id}>{r.mark} · {decode(r.mark)}{r.photo&&<details><summary>View hub photo</summary><img src={r.photo} alt={'Hub marking '+r.mark}/></details>}</div>)}<p role="status">{msg}</p></section>
}

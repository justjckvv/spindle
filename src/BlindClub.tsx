import React,{useEffect,useState,useRef} from 'react';
import {db} from './backend';
// Render a metadata-free, mono PCM stream so tags, artwork and filenames cannot reveal the album.
async function renderTrack(file,ctx){
 if(file.size>50000000)throw Error('Choose audio files under 50 MB each.');
 const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
 if(decoded.duration>600||decoded.duration<1)throw Error('Each track must be 1 second to 10 minutes.');
 const rate=22050,frames=Math.ceil(decoded.duration*rate),offline=new OfflineAudioContext(1,frames,rate);
 const source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();
 const pcm=(await offline.startRendering()).getChannelData(0),buf=new ArrayBuffer(44+frames*2),view=new DataView(buf);
 const str=(offset,s)=>[...s].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
 str(0,'RIFF');view.setUint32(4,36+frames*2,true);str(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,frames*2,true);
 for(let i=0;i<frames;i++)view.setInt16(44+2*i,Math.max(-1,Math.min(1,pcm[i]))*32767,true);
 return {blob:new Blob([buf],{type:'audio/wav'}),seconds:Math.ceil(decoded.duration)};
}
export default function BlindClub({me}){
 const [state,S]=useState(null),[time,T]=useState(Date.now()),[busy,B]=useState(false),[msg,M]=useState(''),[listen,L]=useState(false),[score,V]=useState('7'),[url,U]=useState('');const delta=useRef(0),audio=useRef(null),bucket=db.storage.from('blind-audio');
 async function load(){const {data,error}=await db.rpc('blind_state');if(error)return M(error.message);if(data)delta.current=Date.parse(data.clock)-Date.now();S(data);T(Date.now()+delta.current)}
 useEffect(()=>{load();const p=setInterval(load,3000),t=setInterval(()=>T(Date.now()+delta.current),400);return ()=>{clearInterval(p);clearInterval(t)}},[]);
 let elapsed=(time-Date.parse(state?.starts))/1000,i=0;while(state&&i<state.tracks.length&&elapsed>=state.tracks[i].seconds){elapsed-=state.tracks[i++].seconds}
 const path=elapsed>=0&&state?.tracks[i]?.path;
 useEffect(()=>{let live=true;U('');if(path&&listen)bucket.createSignedUrl(path,1200).then(({data,error})=>{if(live){if(error)M(error.message);else U(data.signedUrl)}});return ()=>{live=false}},[path,listen]);
 useEffect(()=>{const el=audio.current;if(el&&url&&el.readyState>=1&&Math.abs(el.currentTime-elapsed)>1)el.currentTime=Math.min(el.duration,Math.max(0,elapsed))},[elapsed,url]);
 async function start(e){e.preventDefault();const form=e.currentTarget,f=new FormData(form),files=f.getAll('files');if(files.length>16)return M('Choose up to 16 tracks.');B(true);const uploaded=[],playlist=[];let ctx;try{ctx=new AudioContext();for(const file of files){M('Preparing track '+(playlist.length+1)+' of '+files.length);const {blob,seconds}=await renderTrack(file,ctx),path=me+'/'+crypto.randomUUID()+'.wav';const {error}=await bucket.upload(path,blob);if(error)throw error;uploaded.push(path);playlist.push({path,seconds})}
 const {error}=await db.rpc('start_blind',{artist_name:f.get('artist'),album_name:f.get('title'),playlist});if(error)throw error;M('Session scheduled.');await load()}catch(err){if(uploaded.length)await bucket.remove(uploaded);M(err.message)}finally{ctx?.close();B(false)}}
 return <section className="bevel-in p-3"><h3>c/BlindRatings · listening club</h3>
 {state?.reveal&&<p>Reveal · {state.reveal.artist} — {state.reveal.title} · {state.reveal.average??'No scores'} ({state.reveal.votes} votes)</p>}
 {state&&!state.reveal?<><p>{time<Date.parse(state.starts)?'Starting shortly':path?'Mystery track '+(i+1)+' / '+state.tracks.length:'Revealing album…'}</p><button onClick={()=>L(!listen)}>{listen?'Mute blind session':'Listen blind'}</button>
 {url&&<audio ref={audio} src={url} autoPlay controls onLoadedMetadata={e=>{e.currentTarget.currentTime=Math.max(0,elapsed)}}/>}
 {me!==state.host&&<label>Score <select value={score} onChange={e=>V(e.target.value)}>{Array.from({length:10},(_,j)=><option key={j}>{j+1}</option>)}</select> <button onClick={async()=>{const {error}=await db.rpc('blind_vote',{session:state.id,rating:Number(score)});M(error?.message||'Score saved.');load()}}>Save rating</button> {state.mine&&'Your score: '+state.mine}</label>}</>:<details><summary>Host a blind album</summary><form className="case-editor" onSubmit={start}><label>Artist (revealed at the end)<input required maxLength={140} name="artist"/></label><label>Album title<input required maxLength={140} name="title"/></label><label>Audio tracks in playing order <input name="files" type="file" accept="audio/*" multiple required/></label><small>Upload audio you have permission to share. Playback starts 15 seconds after submission.</small><button disabled={busy}>Start listening club</button></form></details>}<p role="status">{msg}</p></section>
}

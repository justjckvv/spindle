import React,{useRef,useState,useEffect} from 'react';
const hz=[31,62,125,250,500,1000,2000,4000,8000,16000];
const presets={Flat:Array(10).fill(0),Rock:[4,3,1,-1,-2,0,2,3,3,2],'Shoegaze Wall of Sound':[2,2,1,2,3,2,0,-1,1,2],'Bass Boost':[7,6,4,2,0,0,0,0,0,0]};
export default function Deck({publish,playerRef,setPlaying}){
 const audio=playerRef,graph=useRef(null),url=useRef(''),[gains,G]=useState(presets.Flat),[preset,P]=useState('Flat'),[title,T]=useState(''),[error,E]=useState('');
 useEffect(()=>()=>{if(url.current)URL.revokeObjectURL(url.current);graph.current?.ctx.close()},[]);
 function init(){if(!graph.current){const ctx=new AudioContext(),filters=hz.map((h,i)=>{const f=ctx.createBiquadFilter();f.type='peaking';f.frequency.value=Math.min(h,ctx.sampleRate/2-1);f.Q.value=1.4;f.gain.value=gains[i];return f});let last=ctx.createMediaElementSource(audio.current);for(const f of filters){last.connect(f);last=f}last.connect(ctx.destination);graph.current={ctx,filters}}return graph.current.ctx.resume()}
 function change(name,values){P(name);G(values);graph.current?.filters.forEach((f,i)=>f.gain.setTargetAtTime(values[i],graph.current.ctx.currentTime,.02))}
 return <details className="deck-controls"><summary>Deck &amp; 10-band EQ</summary><section><label>Open an audio file <input type="file" accept="audio/*" onChange={e=>{const f=e.target.files[0];if(!f)return;if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(f);T(f.name.replace(/\.[^.]+$/,''));audio.current.src=url.current;E('');init().catch(err=>E(err.message))}}/></label>
 <small>Playing a file shares its name as your Now Spinning status.</small><audio controls ref={audio} onPause={e=>{if(e.currentTarget.getAttribute("src"))setPlaying(false)}} onPlay={()=>{init().catch(err=>E(err.message));if(title)publish(title)}} onError={()=>E('This audio file could not be played.')}/>
 <label>EQ preset <select value={preset} onChange={e=>change(e.target.value,presets[e.target.value])}>{Object.keys(presets).map(p=><option key={p}>{p}</option>)}{preset==='Custom'&&<option>Custom</option>}</select></label>
 <div className="grid grid-cols-2 gap-1">{hz.map((h,i)=><label key={h}>{h} Hz <input aria-label={h+' Hz gain'} type="range" min="-12" max="12" value={gains[i]} onChange={e=>change('Custom',gains.map((g,j)=>j===i?Number(e.target.value):g))}/>{gains[i]} dB</label>)}</div><p role="status">{error}</p></section></details>
}

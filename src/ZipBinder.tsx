import React,{useState} from 'react';
import './binder.css';

export function sleeveOrder(items, saved) {
  const remaining=new Set(items.map(item=>item.id));
  const slots=saved.map(id=>remaining.delete(id)?id:null);
  let index=0;
  for(const id of remaining){
    while(slots[index])index++;
    slots[index++]=id;
  }
  return slots;
}

export default function ZipBinder({items,order,saveOrder,page,setPage,filtered,onAdd,onDetails,onSpin,playing}){
  const [moving,setMoving]=useState(false),[source,setSource]=useState(null),[selected,setSelected]=useState(null);
  const byId=new Map(items.map(item=>[item.id,item]));
  const slots=filtered?order.filter(id=>byId.has(id)):order;
  const pages=Math.max(filtered?1:8,Math.ceil(slots.length/8));
  const spread=Math.min(page,pages-1),active=byId.get(selected);
  function swap(id,to){
    const from=order.indexOf(id);
    if(filtered||from<0)return;
    const next=Array.from({length:Math.max(order.length,to+1)},(_,i)=>order[i]??null);
    [next[from],next[to]]=[next[to],next[from]];
    saveOrder(next);setSource(null);
  }
  function pocket(index){
    const disc=byId.get(slots[index]);
    return <button key={index} type="button" className={'cd-pocket '+(disc&&disc.id===source?'move-source':'')+(disc&&disc.id===selected?' active-playing':'')+(!playing?' paused-disc':'')}
      aria-label={'Pocket '+(index+1)+': '+(disc?disc.artist+' — '+disc.title:'empty')}
      disabled={filtered&&!disc} draggable={!!disc&&!filtered}
      onDragStart={e=>{if(disc)e.dataTransfer.setData('application/x-spindle-copy',disc.id)}}
      onDragOver={e=>{if(!filtered&&e.dataTransfer.types.includes('application/x-spindle-copy'))e.preventDefault()}}
      onDrop={e=>{e.preventDefault();swap(e.dataTransfer.getData('application/x-spindle-copy'),index)}}
      onClick={()=>{
        if(moving&&!filtered){if(source)swap(source,index);else if(disc)setSource(disc.id);return}
        if(disc){setSelected(disc.id);onSpin(disc)}else onAdd(index);
      }}>
      <span className="pocket-number">{String(index+1).padStart(2,'0')}</span>
      {disc?<><span className="cd-disc-wrapper"><span className="cd-disc-svg binder-disc" style={{'--hue':String([...String(disc.artist)].reduce((v,c)=>v+c.charCodeAt(0),0)%360)} as React.CSSProperties}>{disc.cover&&<img src={disc.cover} alt=""/>}</span></span>
        <span className="pocket-caption">{disc.artist} — {disc.title}</span></>:<span className="text-xs text-slate-300">{moving?'Empty sleeve':filtered?'Empty sleeve':'+ Add CD'}</span>}
      <span className="sleeve-glare"/>
    </button>
  }
  return <section aria-label="Zip binder"><div className="flex flex-wrap gap-2 items-center my-3">
    <button className="bevel-btn px-2" disabled={!spread} onClick={()=>setPage(spread-1)}>Prev</button>
    <span>Spread {spread+1} of {pages}</span>
    <button className="bevel-btn px-2" disabled={spread+1>=pages} onClick={()=>setPage(spread+1)}>Next</button>
    {!filtered&&<button className="bevel-btn px-2" aria-pressed={moving} onClick={()=>{setMoving(!moving);setSource(null)}}>{moving?'Done moving':'Move CDs'}</button>}
    {moving&&!filtered&&<span role="status">{source?'Choose a destination pocket.':'Choose a CD to move.'}</span>}
  </div>
  <div className="zip-binder-outer"><div className="binder-spread" key={spread}>
    <div className="binder-page sleeve-page">{Array.from({length:4},(_,i)=>pocket(spread*8+i))}</div>
    <div className="binder-spine" aria-hidden="true">{[1,2,3].map(n=><i className="binder-ring" key={n}/>)}</div>
    <div className="binder-page sleeve-page">{Array.from({length:4},(_,i)=>pocket(spread*8+4+i))}</div>
  </div></div>
  {active&&<div className="mt-3 bevel-in bg-white p-2"><strong>{active.artist} — {active.title}</strong> · {[active.format,active.pressing,active.condition].filter(Boolean).join(' · ')} <button className="bevel-btn px-2" onClick={()=>onDetails(active)}>Copy details</button></div>}
  </section>
}

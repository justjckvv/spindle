import React,{useEffect,useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export default function BinMap({rows,selected,coordinates,onPick,onSelect}){
 const host=useRef(null),map=useRef(null),pins=useRef(null);
 const actions=useRef({onPick,onSelect});actions.current={onPick,onSelect};
 useEffect(()=>{
   const view=L.map(host.current,{scrollWheelZoom:false}).setView([39,-96],3);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(view);
   pins.current=L.layerGroup().addTo(view);map.current=view;
   view.on('click',e=>actions.current.onPick([e.latlng.lat.toFixed(5),e.latlng.lng.toFixed(5)]));
   return ()=>view.remove();
 },[]);
 useEffect(()=>{
   pins.current.clearLayers();
   for(const row of rows){const text=document.createElement('span');text.textContent=row.shop+' · '+row.town;
     L.circleMarker([row.lat,row.lng],{radius:8,color:'#163651',fillColor:'#f5b62f',fillOpacity:1}).bindTooltip(text).on('click',()=>actions.current.onSelect(row.id)).addTo(pins.current)}
   if(rows.length&&!selected)map.current.fitBounds(rows.map(r=>[r.lat,r.lng]),{padding:[20,20],maxZoom:14});
 },[rows,selected]);
 useEffect(()=>{const row=rows.find(r=>r.id===selected);if(row)map.current.setView([row.lat,row.lng],15)},[selected,rows]);
 useEffect(()=>{if(!coordinates.every(v=>v!=='')||Math.abs(+coordinates[0])>90||Math.abs(+coordinates[1])>180)return;
   const marker=L.circleMarker(coordinates,{radius:7,color:'#9e2222',fillOpacity:.8}).addTo(map.current);
   return ()=>marker.remove();
 },[coordinates]);
 return <div ref={host} role="region" aria-label="Store sightings map" style={{height:300,zIndex:0}}/>;
}

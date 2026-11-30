export const lines={pink:['#db2777','Pink Shoegaze'],green:['#16803c','Green Boom-Bap'],blue:['#2563eb','Blue Post-Punk'],amber:['#c7760a','Amber Ambient Express']};
const text=(v,n=100)=>typeof v==='string'?v.slice(0,n):'';
const position=n=>Number.isFinite(n)&&n>=0&&n<=100;
const line=v=>Object.hasOwn(lines,v)?v:'pink';
export function layout(input){
 if(!input||!Array.isArray(input.stations)||input.stations.length>150)throw Error('Choose a map with up to 150 stations.');
 const stations=input.stations.map(s=>{
   if(!s||!text(s.id)||!text(s.album)||!position(s.x)||!position(s.y))throw Error('A station needs an ID, album and valid map coordinates.');
   return {id:text(s.id),artist:text(s.artist),album:text(s.album),track:text(s.track),connection:text(s.connection,300),x:s.x,y:s.y,line:line(s.line),isHub:s.isHub===true,year:text(s.year),catNo:text(s.catNo),portal:text(s.portal)};
 });
 if(new Set(stations.map(s=>s.id)).size!==stations.length)throw Error('Station IDs must be unique.');
 const tracks=(input.tracks||[]).slice(0,250).map(t=>{if(!Array.isArray(t.points)||t.points.length>160||!t.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(position)))throw Error('Invalid rail coordinates.');return {line:line(t.line),points:t.points}});
 const trains=(input.trains||[]).slice(0,8).map(t=>{if(![t.x1,t.y1,t.x2,t.y2].every(position))throw Error('Invalid train route.');return {id:text(t.id),name:text(t.name),line:line(t.line),x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2}});
 const bgImage=input.bgImage||null;if(bgImage&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(bgImage)||bgImage.length>740000))throw Error('Use a smaller PNG, JPEG or WebP map.');
 return {stations,tracks,trains,bgImage,showRivers:input.showRivers===true};
}
export async function mapPicture(file){
 if(file.size>12000000)throw Error('Choose an image under 12 MB.');
 const bitmap=await createImageBitmap(file);try{const canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/webp',.7)}finally{bitmap.close()}
}

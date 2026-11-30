import { discogsGenres } from '../shared/discogsGenres.js';
export default async function handler(req,res) {
  if(req.method!=='GET') return res.status(405).end();
  const {id,q = '',kind,format,country,genre,style,page='1'}=req.query;
  const token=process.env.DISCOGS_TOKEN;
  let url;
  if(typeof id==='string' && /^\d{1,10}$/.test(id)) {
    url=new URL('https://api.discogs.com/releases/'+id);
  } else if(typeof q==='string' && (q.trim() || (kind==='text' && (genre || style))) && q.length<=100 && ['text','barcode','catno'].includes(kind)) {
    if (typeof page !== 'string' || !/^[1-9]\d{0,4}$/.test(page) ||
        (genre !== undefined && !discogsGenres.includes(genre)) ||
        (style !== undefined && (typeof style !== 'string' || !style.trim() || style.length > 100)) ||
        (format !== undefined && !['CD','Vinyl','Cassette'].includes(format)) ||
        (country !== undefined && (typeof country !== 'string' || country.length > 80))) {
      return res.status(400).json({error:'Invalid search filters or page.'});
    }
    if(!token) return res.status(503).json({error:'Release search needs the site’s Discogs token. You can import by release ID now.'});
    url=new URL('https://api.discogs.com/database/search');
    url.search=new URLSearchParams({type:'release',per_page:'10',page});
    if (q.trim()) url.searchParams.set(kind==='text'?'q':kind,q.trim());
    if (genre) url.searchParams.set('genre',genre);
    if (style) url.searchParams.set('style',style.trim());
    if (format) url.searchParams.set('format',format);
    if (country?.trim()) url.searchParams.set('country',country.trim());
  } else return res.status(400).json({error:'Enter a valid release ID or search term.'});
  try {
    const upstream=await fetch(url,{headers:{'User-Agent':'Spindle/1.0 (+https://spindle-seven.vercel.app)',...(token?{Authorization:'Discogs token='+token}:{})},signal:AbortSignal.timeout(10000)});
    if(!upstream.ok) return res.status(upstream.status).json({error:upstream.status===429?'Discogs is busy. Try again shortly.':upstream.status===404?'Release not found.':'Discogs could not complete the lookup.'});
    const data=await upstream.json();
    res.setHeader('Cache-Control','public, s-maxage=300');
    if(url.pathname === '/database/search') return res.json({nextPage:Number(page)<Math.min(data.pagination?.pages||0,99999)?Number(page)+1:null,results:data.results.map(r=>({id:r.id,title:r.title,year:r.year,country:r.country,format:r.format,catalogNumber:r.catno,genres:r.genre||[],styles:r.style||[]}))});
    return res.json({discogsId:data.id,matrices:(data.identifiers||[]).filter(i=>i.type==="Matrix / Runout").map(i=>i.value),editions:(data.formats||[]).flatMap(f=>f.descriptions||[]).filter(d=>/repress|club edition|first press/i.test(d)),genres:data.genres||[],styles:data.styles||[],title:data.title,artist:data.artists_sort,year:data.year||'',format:data.formats?.[0]?.name||'Other',pressing:data.labels?.[0]?.catno||'',cover:data.images?.[0]?.uri||'',tracks:(data.tracklist||[]).map(t=>({position:t.position,title:t.title,duration:t.duration}))});
  } catch {return res.status(502).json({error:'Discogs is temporarily unavailable.'});}
}

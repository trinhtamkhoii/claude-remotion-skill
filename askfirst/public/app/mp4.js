/* Tiny MP4 writer for one H.264 track and an optional AAC track. Written for this project (MIT).
   AFMp4.mux({video:{width,height,fps,description,samples:[{data,key,pts}]}, audio:{rate,channels,description,samples:[{data}]}|null}) -> Blob
   pts is the frame number in presentation order. moov is written before mdat (fast start). */
(function(){
"use strict";
const u8=(...a)=>new Uint8Array(a);
const u16=v=>u8(v>>>8&255,v&255);
const u32=v=>u8(v>>>24&255,v>>>16&255,v>>>8&255,v&255);
const str=s=>new Uint8Array([...s].map(c=>c.charCodeAt(0)));
function cat(list){let n=0;for(const a of list)n+=a.length;const o=new Uint8Array(n);let p=0;for(const a of list){o.set(a,p);p+=a.length}return o}
const box=(type,...p)=>{const b=cat(p);return cat([u32(b.length+8),str(type),b])};
const full=(type,ver,flags,...p)=>box(type,u8(ver,flags>>16&255,flags>>8&255,flags&255),...p);
const MATRIX=cat([u32(0x10000),u32(0),u32(0),u32(0),u32(0x10000),u32(0),u32(0),u32(0),u32(0x40000000)]);
const zeros=n=>new Uint8Array(n);
function desc(tag,body){return cat([u8(tag,0x80,0x80,0x80,body.length),body])}
function track(t,id,offset,movieScale){
  const n=t.samples.length,dur=n*t.delta,isV=t.kind==='v';
  let entry;
  if(isV)entry=box('avc1',zeros(6),u16(1),zeros(16),u16(t.width),u16(t.height),u32(0x480000),u32(0x480000),u32(0),u16(1),zeros(32),u16(24),u16(0xffff),box('avcC',t.description));
  else{
    const dsi=desc(5,t.description);
    const dcd=desc(4,cat([u8(0x40,0x15,0,0,0),u32(160000),u32(160000),dsi]));
    entry=box('mp4a',zeros(6),u16(1),zeros(8),u16(t.channels),u16(16),u32(0),u32(t.scale<<16>>>0),full('esds',0,0,desc(3,cat([u16(id),u8(0),dcd,desc(6,u8(2))]))));
  }
  const tables=[full('stsd',0,0,u32(1),entry),full('stts',0,0,u32(1),u32(n),u32(t.delta))];
  if(isV){
    if(t.samples.some((s,i)=>s.pts!==i))tables.push(full('ctts',1,0,u32(n),...t.samples.map((s,i)=>cat([u32(1),u32((s.pts-i)*t.delta>>>0)]))));
    const keys=t.samples.map((s,i)=>s.key?i+1:0).filter(Boolean);
    tables.push(full('stss',0,0,u32(keys.length),...keys.map(u32)));
  }
  tables.push(full('stsc',0,0,u32(1),u32(1),u32(n),u32(1)),full('stsz',0,0,u32(0),u32(n),...t.samples.map(s=>u32(s.data.length))),full('stco',0,0,u32(1),u32(offset)));
  const mdur=Math.round(dur/t.scale*movieScale);
  return box('trak',
    full('tkhd',0,3,u32(0),u32(0),u32(id),u32(0),u32(mdur),zeros(8),u16(0),u16(0),u16(isV?0:0x100),u16(0),MATRIX,u32(isV?t.width<<16:0),u32(isV?t.height<<16:0)),
    box('mdia',
      full('mdhd',0,0,u32(0),u32(0),u32(t.scale),u32(dur),u16(0x55c4),u16(0)),
      full('hdlr',0,0,u32(0),str(isV?'vide':'soun'),zeros(12),str((isV?'Video':'Audio')+'\0')),
      box('minf',isV?full('vmhd',0,1,zeros(8)):full('smhd',0,0,zeros(4)),
        box('dinf',full('dref',0,0,u32(1),full('url ',0,1))),
        box('stbl',...tables))));
}
function mux({video,audio}){
  const tracks=[{kind:'v',scale:video.fps*1000,delta:1000,...video}];
  if(audio&&audio.samples.length)tracks.push({kind:'a',scale:audio.rate,delta:1024,...audio});
  const scale=1000,dur=Math.round(video.samples.length/video.fps*scale);
  const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
  const sizes=tracks.map(t=>t.samples.reduce((s,x)=>s+x.data.length,0));
  const moov=start=>{let at=start;return box('moov',
    full('mvhd',0,0,u32(0),u32(0),u32(scale),u32(dur),u32(0x10000),u16(0x100),zeros(10),MATRIX,zeros(24),u32(tracks.length+1)),
    ...tracks.map((t,i)=>{const b=track(t,i+1,at,scale);at+=sizes[i];return b}))};
  const head=ftyp.length+moov(0).length+8;
  const parts=[ftyp,moov(head),u32(8+sizes.reduce((a,b)=>a+b,0)),str('mdat')];
  for(const t of tracks)for(const s of t.samples)parts.push(s.data);
  return new Blob(parts,{type:'video/mp4'});
}
window.AFMp4={mux};
})();

const crcTable=new Uint32Array(256);
for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);crcTable[i]=c>>>0;}
export function crc32(bytes){
  let c=0xffffffff;
  for(let i=0;i<bytes.length;i++)c=crcTable[(c^bytes[i])&0xff]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
async function transformStream(bytes,stream){
  const writer=stream.writable.getWriter();
  writer.write(bytes);writer.close();
  const chunks=[];const reader=stream.readable.getReader();
  while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);}
  const total=chunks.reduce((n,c)=>n+c.length,0),out=new Uint8Array(total);
  let off=0;for(const c of chunks){out.set(c,off);off+=c.length;}
  return out;
}
export async function readZip(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
    if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}
  }
  if(eocd<0)throw new Error('Not a valid ZIP/Office file.');
  const total=view.getUint16(eocd+10,true);
  let offset=view.getUint32(eocd+16,true);
  const dec=new TextDecoder(),entries=new Map();
  for(let i=0;i<total;i++){
    if(view.getUint32(offset,true)!==0x02014b50)break;
    const method=view.getUint16(offset+10,true);
    const compSize=view.getUint32(offset+20,true);
    const nameLen=view.getUint16(offset+28,true);
    const extraLen=view.getUint16(offset+30,true);
    const commentLen=view.getUint16(offset+32,true);
    const localOffset=view.getUint32(offset+42,true);
    const name=dec.decode(bytes.subarray(offset+46,offset+46+nameLen));
    offset+=46+nameLen+extraLen+commentLen;
    if(name.endsWith('/'))continue;
    const lNameLen=view.getUint16(localOffset+26,true);
    const lExtraLen=view.getUint16(localOffset+28,true);
    const dataStart=localOffset+30+lNameLen+lExtraLen;
    const raw=bytes.subarray(dataStart,dataStart+compSize);
    if(method===0)entries.set(name,raw);
    else if(method===8){
      if(typeof DecompressionStream==='undefined')throw new Error('Deflate decompression is not supported in this browser.');
      entries.set(name,await transformStream(raw,new DecompressionStream('deflate-raw')));
    }
  }
  return entries;
}
export async function writeZip(files){
  const enc=new TextEncoder();
  const localParts=[],centralParts=[];
  let offset=0;
  for(const [name,content] of files){
    const nameBytes=enc.encode(name);
    const raw=typeof content==='string'?enc.encode(content):content instanceof Uint8Array?content:new Uint8Array(content);
    const crc=crc32(raw);
    let comp=raw,method=0;
    if(typeof CompressionStream!=='undefined'&&raw.length>64){
      const deflated=await transformStream(raw,new CompressionStream('deflate-raw'));
      if(deflated.length<raw.length){comp=deflated;method=8;}
    }
    const lh=new ArrayBuffer(30),lv=new DataView(lh);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);
    lv.setUint16(8,method,true);lv.setUint32(14,crc,true);lv.setUint32(18,comp.length,true);lv.setUint32(22,raw.length,true);
    lv.setUint16(26,nameBytes.length,true);
    localParts.push(new Uint8Array(lh),nameBytes,comp);
    const ch=new ArrayBuffer(46),cv=new DataView(ch);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);
    cv.setUint16(10,method,true);cv.setUint32(16,crc,true);cv.setUint32(20,comp.length,true);cv.setUint32(24,raw.length,true);
    cv.setUint16(28,nameBytes.length,true);cv.setUint32(42,offset,true);
    centralParts.push(new Uint8Array(ch),nameBytes);
    offset+=30+nameBytes.length+comp.length;
  }
  const centralSize=centralParts.reduce((n,p)=>n+p.length,0);
  const eocd=new ArrayBuffer(22),ev=new DataView(eocd);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);
  ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
  const all=[...localParts,...centralParts,new Uint8Array(eocd)];
  const total=all.reduce((n,p)=>n+p.length,0),out=new Uint8Array(total);
  let pos=0;for(const p of all){out.set(p,pos);pos+=p.length;}
  return out;
}

// Minimal ISO/IEC 18004 QR Code (Byte mode, EC Level L, Versions 1-6) SVG generator
const GF_EXP=new Uint8Array(512),GF_LOG=new Uint8Array(256);
for(let i=0,x=1;i<255;i++){GF_EXP[i]=x;GF_LOG[x]=i;x<<=1;if(x&0x100)x^=0x11d;}
for(let i=255;i<512;i++)GF_EXP[i]=GF_EXP[i-255];
const gfMul=(a,b)=>a&&b?GF_EXP[GF_LOG[a]+GF_LOG[b]]:0;
function rsPoly(deg){let p=[1];for(let i=0;i<deg;i++){const next=new Array(p.length+1).fill(0),f=GF_EXP[i];for(let j=0;j<p.length;j++){next[j]^=p[j];next[j+1]^=gfMul(p[j],f);}p=next;}return p;}
function rsEncode(data,ecLen){const gen=rsPoly(ecLen),res=new Array(data.length+ecLen).fill(0);for(let i=0;i<data.length;i++)res[i]=data[i];for(let i=0;i<data.length;i++){const coef=res[i];if(coef)for(let j=0;j<gen.length;j++)res[i+j]^=gfMul(gen[j],coef);}return res.slice(data.length);}
const VERSIONS=[[1,19,7,[]],[2,34,10,[6,18]],[3,55,15,[6,22]],[4,80,20,[6,26]],[5,108,26,[6,30]],[6,136,18,[6,34]]];
const FORMAT_INFO=[0x77c4,0x72f3,0x7daa,0x789d,0x662f,0x6318,0x6c41,0x6976];
function encodeQR(text){
  const bytes=new TextEncoder().encode(text);
  const ver=VERSIONS.find(v=>bytes.length+2<=v[1])||VERSIONS[VERSIONS.length-1];
  const [v,dataCap,ecLen,align]=ver,size=17+v*4,clipped=bytes.subarray(0,dataCap-2);
  const bits=[];const push=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1);};
  push(4,4);push(clipped.length,8);for(const b of clipped)push(b,8);push(0,Math.min(4,dataCap*8-bits.length));
  while(bits.length%8)bits.push(0);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));
  for(let i=0;data.length<dataCap;i++)data.push(i%2?0x11:0xec);
  const blocks=v===6?2:1,bLen=Math.floor(data.length/blocks),allData=[];
  for(let b=0;b<blocks;b++){const slice=data.slice(b*bLen,(b+1)*bLen);allData.push({d:slice,e:rsEncode(slice,ecLen)});}
  const codewords=[];
  for(let i=0;i<bLen;i++)for(const b of allData)codewords.push(b.d[i]);
  for(let i=0;i<ecLen;i++)for(const b of allData)codewords.push(b.e[i]);
  const grid=Array.from({length:size},()=>new Int8Array(size).fill(-1));
  const fixed=Array.from({length:size},()=>new Uint8Array(size));
  const set=(r,c,val,isFixed=true)=>{if(r>=0&&r<size&&c>=0&&c<size){grid[r][c]=val;if(isFixed)fixed[r][c]=1;}};
  const finder=(r0,c0)=>{for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){const in7=r>=0&&r<=6&&c>=0&&c<=6;const dark=in7&&(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4));set(r0+r,c0+c,dark?1:0);}};
  finder(0,0);finder(0,size-7);finder(size-7,0);
  for(let i=8;i<size-8;i++){set(6,i,i%2===0?1:0);set(i,6,i%2===0?1:0);}
  set(size-8,8,1);
  if(align.length){for(const r of align)for(const c of align){if(fixed[r][c])continue;for(let dr=-2;dr<=2;dr++)for(let dc=-2;dc<=2;dc++)set(r+dr,c+dc,(Math.abs(dr)===2||Math.abs(dc)===2||(dr===0&&dc===0))?1:0);}}
  for(let i=0;i<15;i++){fixed[8][i<6?i:i===6?7:8]=1;fixed[i<6?i:i===6?7:8][8]=1;if(i<8)fixed[8][size-1-i]=1;if(i<7)fixed[size-1-i][8]=1;}
  let bitIdx=0,dir=-1,col=size-1;
  while(col>0){
    if(col===6)col--;
    for(let row=dir===-1?size-1:0;dir===-1?row>=0:row<size;row+=dir){
      for(let dc=0;dc<2;dc++){
        const c=col-dc;if(fixed[row][c])continue;
        const byte=codewords[bitIdx>>>3]??0,bit=(byte>>>(7-(bitIdx&7)))&1;
        grid[row][c]=bit^(((row+c)%2===0)?1:0);bitIdx++;
      }
    }
    col-=2;dir=-dir;
  }
  const fmt=FORMAT_INFO[0];
  const fCoords1=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  const fCoords2=[[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1]];
  for(let i=0;i<15;i++){const bit=(fmt>>>(14-i))&1;grid[fCoords1[i][0]][fCoords1[i][1]]=bit;grid[fCoords2[i][0]][fCoords2[i][1]]=bit;}
  return grid;
}
export function qrSVG(text,px=200){
  const grid=encodeQR(text),n=grid.length,pad=2,total=n+pad*2;
  let d='';
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(grid[r][c]===1)d+=`M${c+pad},${r+pad}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" class="share-qr" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#182b25"/></svg>`;
}

import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {dirname,extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import online from './online-server.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'public');
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const prefix=(process.env.STUDIO_BASE_PATH||'').replace(/\/+$/,'');
createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(req.headers['x-forwarded-proto']==='https')res.setHeader('Strict-Transport-Security','max-age=63072000');
  let path;try{path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400).end();return;}
  if(prefix&&path===prefix){res.writeHead(302,{Location:`${prefix}/`}).end();return;}
  if(prefix&&!path.startsWith(`${prefix}/`)){res.writeHead(404).end('Not found');return;}
  path=path.slice(prefix.length);
  if(path==='/api/online'){await online(req,res);return;}
  if(path==='/api/ai/deck'){const {default:deck}=await import('./api/ai/deck.mjs');await deck(req,res);return;}
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
  if(path==='/dashboard/'){res.writeHead(308,{Location:`${prefix}/dashboard${new URL(req.url,'http://localhost').search}`}).end();return;}
  if(path==='/dashboard')path='/dashboard.html';
  else if(path.endsWith('/'))path+='index.html';
  const file=resolve(root,`.${path}`),type=mime[extname(file)];
  if(!file.startsWith(root+sep)||!type){res.writeHead(404).end('Not found');return;}
  try{const info=await stat(file);if(!info.isFile())throw new Error();res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,'Cache-Control':'no-cache'});if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);}catch{res.writeHead(404).end('Not found');}
}).listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.info('Canvas workspace listening'));

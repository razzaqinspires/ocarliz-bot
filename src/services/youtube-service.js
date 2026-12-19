import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const ROOT=path.resolve(process.cwd(),'data','downloads','youtube');
const VIDEO_ID=/^[\w-]{11}$/;
const HOSTS=new Set(['youtube.com','www.youtube.com','m.youtube.com','youtu.be','youtube-nocookie.com','www.youtube-nocookie.com']);
export function normalizeYouTubeUrl(input){const raw=String(input||'').trim();if(VIDEO_ID.test(raw))return 'https://www.youtube.com/watch?v='+raw;let u;try{u=new URL(raw)}catch{throw new Error('URL YouTube tidak valid.')}if(!['http:','https:'].includes(u.protocol)||!HOSTS.has(u.hostname.toLowerCase()))throw new Error('Hanya URL YouTube yang didukung.');let id=u.hostname==='youtu.be'?u.pathname.split('/').filter(Boolean)[0]:u.searchParams.get('v');if(!id){const p=u.pathname.split('/').filter(Boolean);if(['shorts','embed','live'].includes(p[0]))id=p[1]}if(!VIDEO_ID.test(id||''))throw new Error('ID video YouTube tidak ditemukan.');return 'https://www.youtube.com/watch?v='+id}
function run(args,{timeoutMs=180000,onProgress}={}){return new Promise((resolve,reject)=>{const child=spawn(process.env.YT_DLP_BIN||'yt-dlp',args,{stdio:['ignore','pipe','pipe'],windowsHide:true});let stdout='',stderr='',buffer='',done=false;const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(v)};const timer=setTimeout(()=>{child.kill('SIGTERM');finish(new Error('Proses YouTube melewati batas waktu.'))},timeoutMs);child.stdout.on('data',d=>{const s=d.toString();stdout+=s;buffer+=s;const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';for(const line of lines){const m=line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);if(m)onProgress?.(Number(m[1]))}});child.stderr.on('data',d=>{stderr+=d.toString();if(stderr.length>12000)stderr=stderr.slice(-12000)});child.on('error',e=>finish(new Error('yt-dlp tidak ditemukan. Pasang yt-dlp dan pastikan tersedia di PATH. '+e.message)));child.on('close',code=>code===0?finish(null,{stdout,stderr}):finish(new Error('yt-dlp gagal ('+code+'): '+(stderr.trim()||stdout.trim()).slice(-1200))))})}
function item(raw) {
  const thumbnails = Array.isArray(raw.thumbnails) ? raw.thumbnails : [];
  const bestThumbnail = thumbnails
    .filter(entry => entry?.url)
    .sort((a, b) => (Number(b.width) * Number(b.height)) - (Number(a.width) * Number(a.height)))
    .at(0);
  return {
    id: raw.id || null,
    title: raw.title || 'Tanpa judul',
    url: raw.webpage_url || raw.original_url || raw.url || (raw.id ? 'https://www.youtube.com/watch?v=' + raw.id : null),
    channel: raw.channel || raw.uploader || raw.channel_id || 'Unknown',
    channelUrl: raw.channel_url || raw.uploader_url || null,
    description: String(raw.description || raw.description_snippet || '').trim().slice(0, 2200),
    durationSec: raw.duration || null,
    views: raw.view_count ?? null,
    likes: raw.like_count ?? null,
    uploadDate: raw.upload_date || null,
    thumbnail: raw.thumbnail || bestThumbnail?.url || null,
    liveStatus: raw.live_status || null
  };
}
export class YouTubeService{
 constructor({outputDir=ROOT,maxFileBytes=50*1024*1024}={}){this.outputDir=path.resolve(outputDir);this.maxFileBytes=maxFileBytes;this.cache=new Map()}
 async search(query,{limit=5,page=1}={}) {
  const q=String(query||'').trim();
  if(!q)throw new Error('Masukkan kata kunci pencarian.');
  const n=Math.max(1,Math.min(10,Number(limit)||5));
  const safePage=Math.max(1,Math.min(20,Number(page)||1));
  const start=(safePage-1)*n+1;
  const end=start+n;
  const key=q.toLowerCase()+'|'+n+'|'+safePage;
  const hit=this.cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.data;
  // Full metadata mode (not --flat-playlist) yields the thumbnail, views and description.
  const {stdout}=await run([
    '--dump-json','--skip-download','--no-warnings','--no-progress','--ignore-errors',
    '--playlist-start',String(start),'--playlist-end',String(end),
    'ytsearch'+end+':'+q
  ],{timeoutMs:90000});
  const extracted=stdout.split(/\r?\n/).filter(Boolean).map(line=>{
    try{return item(JSON.parse(line));}catch{return null;}
  }).filter(entry=>entry?.url);
  const hasNextPage=extracted.length>n;
  const items=extracted.slice(0,n);
  Object.defineProperty(items,'hasNextPage',{value:hasNextPage,enumerable:false});
  this.cache.set(key,{expires:Date.now()+180000,data:items});
  return items;
}
 async info(input){const url=normalizeYouTubeUrl(input),{stdout}=await run(['--dump-single-json','--skip-download','--no-warnings','--no-playlist',url],{timeoutMs:60000}),raw=JSON.parse(stdout);return{...item(raw),description:String(raw.description||'').slice(0,1800),uploadDate:raw.upload_date||null,availableHeights:[...new Set((raw.formats||[]).map(x=>x.height).filter(Boolean))].sort((a,b)=>b-a)}}
 async download(input,{type='mp3',quality='720p',bitrate='192k',onProgress}={}){const url=normalizeYouTubeUrl(input);if(!['mp3','mp4'].includes(type))throw new Error('Format tidak didukung.');fs.mkdirSync(this.outputDir,{recursive:true});const id=randomUUID(),template=path.join(this.outputDir,id+'.%(ext)s'),args=['--no-warnings','--no-playlist','--no-part','--newline','-o',template,'--print','after_move:filepath'];if(type==='mp3'){if(!['128k','192k','256k','320k'].includes(bitrate))throw new Error('Bitrate gunakan 128k, 192k, 256k, atau 320k.');args.push('-x','--audio-format','mp3','--audio-quality',bitrate.replace('k','K'),'--add-metadata')}else{if(!['360p','480p','720p','1080p','1440p','2160p','best'].includes(quality))throw new Error('Kualitas gunakan 360p sampai 2160p atau best.');const h=quality==='best'?null:Number.parseInt(quality,10);const selector=h?'bestvideo[height<='+h+'][ext=mp4]+bestaudio[ext=m4a]/best[height<='+h+'][ext=mp4]/best[height<='+h+']':'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best';args.push('-f',selector,'--merge-output-format','mp4')}args.push(url);try{const {stdout}=await run(args,{timeoutMs:900000,onProgress});const candidates=stdout.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&path.isAbsolute(x));let filePath=candidates.at(-1);if(!filePath||!fs.existsSync(filePath))filePath=fs.readdirSync(this.outputDir).filter(n=>n.startsWith(id+'.')).map(n=>path.join(this.outputDir,n))[0];if(!filePath||!fs.existsSync(filePath))throw new Error('File hasil tidak ditemukan.');const stat=fs.statSync(filePath);if(stat.size>this.maxFileBytes){fs.rmSync(filePath,{force:true});throw new Error('File '+(stat.size/1048576).toFixed(1)+' MB melewati batas WhatsApp '+(this.maxFileBytes/1048576).toFixed(0)+' MB.')}return{filePath,size:stat.size,type,url}}catch(e){for(const n of fs.readdirSync(this.outputDir).filter(n=>n.startsWith(id+'.')))fs.rmSync(path.join(this.outputDir,n),{force:true});throw e}}
 doctor(){return new Promise(resolve=>{const checks={};let pending=2;for(const [name,args] of [['yt-dlp',['--version']],['ffmpeg',['-version']]]){const p=spawn(name,args,{stdio:['ignore','pipe','pipe']});let out='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>out+=d);p.on('error',()=>{checks[name]={available:false};if(!--pending)resolve(checks)});p.on('close',code=>{checks[name]={available:code===0,version:code===0?out.trim().split(/\r?\n/)[0]:null};if(!--pending)resolve(checks)})}})}
}

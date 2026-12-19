import fs from 'node:fs';
import { YouTubeService } from '../../services/youtube-service.js';
const yt=new YouTubeService();
function formatDuration(seconds){if(!Number.isFinite(Number(seconds)))return '-';const n=Number(seconds);return [Math.floor(n/3600),Math.floor(n%3600/60),Math.floor(n%60)].map((v,i)=>i===0?String(v):String(v).padStart(2,'0')).filter((v,i)=>i!==0||v!=='0').join(':')}
function formatSize(bytes){return(bytes/1048576).toFixed(1)+' MB'}
function parse(args){const a=[...args];let quality='720p',bitrate='192k',limit=5;for(let i=0;i<a.length;i++){const k=String(a[i]).toLowerCase();if(k==='--quality'&&a[i+1]){quality=String(a[i+1]);a.splice(i,2);i--}else if(k==='--bitrate'&&a[i+1]){bitrate=String(a[i+1]);a.splice(i,2);i--}else if(k==='--limit'&&a[i+1]){limit=Number(a[i+1]);a.splice(i,2);i--}}return{query:a.join(' ').trim(),quality,bitrate,limit}}
export default{
 name:'ytsearch',aliases:['youtube','yt','ytmp3','ytmp4','ytinfo','ytstatus'],category:'SEARCH',
 commandCategories:{ytsearch:'SEARCH',youtube:'SEARCH',yt:'SEARCH',ytmp3:'DOWNLOADER',ytmp4:'DOWNLOADER',ytinfo:'DOWNLOADER',ytstatus:'DOWNLOADER'},
 usage:'.ytsearch <kata kunci> | .ytmp3 <url> | .ytmp4 <url> [--quality 720p] | .ytinfo <url> | .ytstatus',
 description:'Cari video YouTube, lihat metadata, unduh MP3 atau MP4.',
 capabilities:['network','media'],complexity:3,cooldown:12,
 async execute(ctx){
  const command=ctx.serialized.command||ctx.plugin.name;
  try{
   if(command==='ytstatus'){const d=await yt.doctor();return ctx.reply('*YOUTUBE TOOLKIT*\nyt-dlp: '+(d['yt-dlp']?.available?'READY '+d['yt-dlp'].version:'NOT INSTALLED')+'\nFFmpeg: '+(d.ffmpeg?.available?'READY':'NOT INSTALLED')+'\nBatas file: 50 MB');}
   if(command==='ytsearch'||command==='youtube'||command==='yt'){
    const {query,limit}=parse(ctx.args);
    if(!query)return ctx.reply('Gunakan: .ytsearch <kata kunci> [--limit 5]');
    await ctx.react('🔎');
    const items=await yt.search(query,{limit});
    if(!items.length)return ctx.reply('Tidak ditemukan video untuk: '+query);
    const cards=items.slice(0,5).map((v,i)=>({
     title:(i+1)+'. '+String(v.title||'YouTube video').slice(0,52),
     subtitle:String(v.channel||'YouTube').slice(0,60),
     body:[
      'Durasi: '+formatDuration(v.durationSec),
      'Views: '+(v.views??'-'),
      '',
      'Video: '+v.url
     ].join('\\n'),
     url:v.url,
     imageUrl:v.thumbnail,
     buttons:[
      {type:'url',text:'Tonton',url:v.url},
      {type:'quick_reply',text:'Download MP3',id:'.ytmp3 '+v.url},
      {type:'quick_reply',text:'Download MP4',id:'.ytmp4 '+v.url}
     ],
     footer:'OCARLIZ BOT · YOUTUBE SEARCH'
    }));
    if(cards.length===1){
     cards.push({
      title:'SEARCH SUMMARY',
      subtitle:'Satu video ditemukan',
      body:'Query: '+query+'\\nGeser kembali untuk melihat video yang ditemukan.',
      buttons:[{type:'quick_reply',text:'Cari lagi',id:'.ytsearch '+query}],
      footer:'OCARLIZ BOT · YOUTUBE TOOLKIT'
     });
    }
    return ctx.carousel({
     title:'YouTube Search',
     body:'Halo '+(ctx.senderName||'User')+', hasil video untuk: *'+query+'*\\n'
      +items.length+' video ditemukan. Geser kartu untuk memilih video.',
     footer:'OCARLIZ BOT · YOUTUBE TOOLKIT',
     cards,
     fallbackText:cards.map(card=>card.title+'\\n'+(card.url||'')).join('\\n\\n')
    });
   }
   const parsed=parse(ctx.args);const raw=parsed.query;if(!raw)return ctx.reply('Sertakan URL YouTube. Contoh: .ytmp3 https://youtu.be/VIDEO_ID');
   if(command==='ytinfo'){
    const info=await yt.info(raw);return ctx.reply('*YOUTUBE VIDEO INFO*\nJudul: '+info.title+'\nChannel: '+info.channel+'\nDurasi: '+formatDuration(info.durationSec)+'\nViews: '+(info.views??'-')+'\nUpload: '+(info.uploadDate||'-')+'\nKualitas tersedia: '+info.availableHeights.join(', ')+'\n\n'+info.url);
   }
   if(!['ytmp3','ytmp4'].includes(command))return ctx.reply('Perintah tidak dikenal. Gunakan .ytsearch, .ytinfo, .ytmp3, .ytmp4, atau .ytstatus.');
   const {quality,bitrate}=parsed;const type=command==='ytmp3'?'mp3':'mp4';
   await ctx.react('⏳');await ctx.reply('Permintaan '+type.toUpperCase()+' diterima. Mengunduh dari YouTube; proses dapat memerlukan beberapa menit.');
   const result=await yt.download(raw,{type,quality,bitrate});
   try{
    const payload=type==='mp3'?{audio:fs.readFileSync(result.filePath),mimetype:'audio/mpeg',fileName:'YouTube-'+Date.now()+'.mp3'}:{video:fs.readFileSync(result.filePath),mimetype:'video/mp4',fileName:'YouTube-'+Date.now()+'.mp4',caption:'*YOUTUBE VIDEO*\nUkuran: '+formatSize(result.size)};
    await ctx.sock.sendMessage(ctx.chatId,payload,{quoted:ctx.message});
    await ctx.react('✅');
   }finally{fs.rmSync(result.filePath,{force:true})}
  }catch(error){ctx.app.logger.warn({err:error,command},'YouTube command failed');return ctx.reply('YouTube Toolkit: '+String(error.message||error).slice(0,900));}
 }
};

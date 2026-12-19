import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatBytes } from '../utils/text.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const BANNER = path.join(ROOT, 'ocarliz-banner.png');
const LOGO = path.join(ROOT, 'ocarliz-logo.svg');
const FONT_REGULAR = path.join(ROOT, 'fonts', 'OcarlizSans-Regular.ttf');
const FONT_BOLD = path.join(ROOT, 'fonts', 'OcarlizSans-Bold.ttf');
if (existsSync(FONT_REGULAR)) GlobalFonts.registerFromPath(FONT_REGULAR, 'OcarlizSans');
if (existsSync(FONT_BOLD)) GlobalFonts.registerFromPath(FONT_BOLD, 'OcarlizSans');
const CANVAS_FONT = 'OcarlizSans, OcarlizSans, sans-serif';

export class CanvasService {
  async #base(width = 1280, height = 720) {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(BANNER); ctx.drawImage(bg, 0, 0, width, height); }
    catch { const gradient = ctx.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, '#06142c'); gradient.addColorStop(1, '#15103a'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height); }
    ctx.fillStyle = 'rgba(3, 9, 26, 0.26)'; ctx.fillRect(0, 0, width, height);
    return { canvas, ctx };
  }
  async #landscape({ title, kicker = 'OCARLIZ BOT  /  SYSTEM OVERVIEW', subtitle = '', metrics = [], cards = [], footer = 'OCARLIZ BOT  •  SYSTEM READY', accent = '#54d6ff' }) {
    const width = 1600, cardW = 480, gap = 22, cols = 3;
    const rows = Math.max(1, Math.ceil(cards.length / cols));
    const cardH = 218;
    const height = Math.max(900, 390 + rows * (cardH + 18) + 76);
    const { canvas, ctx } = await this.#base(width, height);
    const clamp = value => Math.max(0, Math.min(100, Number(value) || 0));
    const panel = (x,y,w,h,r,fill,stroke='rgba(96,190,255,.25)') => {
      ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fillStyle=fill; ctx.fill();
      if (stroke) { ctx.lineWidth=1.5; ctx.strokeStyle=stroke; ctx.stroke(); }
    };
    const label = (value,x,y,font='17px OcarlizSans, sans-serif',color='#dceeff',max=Infinity) => {
      ctx.font=font; ctx.fillStyle=color;
      let text=String(value ?? '—');
      while(text.length>4 && ctx.measureText(text).width>max) text=text.slice(0,-2)+'…';
      ctx.fillText(text,x,y);
    };
    ctx.save();
    const wash=ctx.createLinearGradient(0,0,width,height);
    wash.addColorStop(0,'rgba(2,10,28,.92)'); wash.addColorStop(.52,'rgba(5,18,43,.82)'); wash.addColorStop(1,'rgba(12,10,38,.94)');
    ctx.fillStyle=wash; ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='rgba(75,170,255,.055)'; ctx.lineWidth=1;
    for(let x=0;x<width;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();}
    for(let y=0;y<height;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    for(const [x,y,r] of [[1450,100,250],[120,650,210]]) {
      const glow=ctx.createRadialGradient(x,y,0,x,y,r); glow.addColorStop(0,'rgba(29,160,255,.17)'); glow.addColorStop(1,'rgba(29,160,255,0)'); ctx.fillStyle=glow; ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    panel(38,30,1524,174,24,'rgba(3,14,35,.94)','rgba(81,192,255,.45)');
    try { const logo=await loadImage(LOGO); ctx.drawImage(logo,62,58,112,112); } catch {}
    label(kicker.toUpperCase(),202,74,'bold 16px OcarlizSans, sans-serif',accent,1250);
    label(title.toUpperCase(),198,132,'bold 43px OcarlizSans, sans-serif','#ffffff',1320);
    label(subtitle,202,170,'17px OcarlizSans, sans-serif','#a9c8e4',1320);
    const metricList=metrics.slice(0,5);
    const mx=40,my=224,mw=(1520-(metricList.length-1)*14)/Math.max(1,metricList.length);
    metricList.forEach((item,i)=>{
      const x=mx+i*(mw+14);
      panel(x,my,mw,94,16,'rgba(5,22,49,.91)','rgba(80,172,238,.25)');
      label(String(item.label||'METRIC').toUpperCase(),x+17,my+29,'bold 12px OcarlizSans, sans-serif','#8faeca',mw-30);
      label(item.value ?? '—',x+17,my+68,'bold 26px OcarlizSans, sans-serif',item.color||'#f2f8ff',mw-32);
      if(item.progress!==undefined){ panel(x+17,my+78,mw-34,5,3,'rgba(255,255,255,.13)',null); panel(x+17,my+78,(mw-34)*clamp(item.progress)/100,5,3,item.color||accent,null); }
    });
    const gx=40,gy=344;
    cards.forEach((card,i)=>{
      const col=i%cols,row=Math.floor(i/cols),x=gx+col*(cardW+gap),y=gy+row*(cardH+18);
      panel(x,y,cardW,cardH,18,'rgba(4,17,41,.94)','rgba(83,174,239,.30)');
      label(card.kicker||'OVERVIEW',x+20,y+27,'bold 11px OcarlizSans, sans-serif',card.accent||accent,cardW-40);
      label(card.title||'DETAILS',x+20,y+59,'bold 21px OcarlizSans, sans-serif','#f4f9ff',cardW-40);
      ctx.fillStyle='rgba(104,188,246,.22)';ctx.fillRect(x+20,y+73,cardW-40,1);
      const lines=(card.lines||[]).slice(0,6);
      lines.forEach((line,j)=>{
        const text=typeof line==='string'?line:line.text;
        const color=typeof line==='string'?'#c0d7eb':line.color||'#c0d7eb';
        label(text,x+22,y+101+j*18,'14px OcarlizSans, sans-serif',color,cardW-44);
      });
      if(card.progress!==undefined){ panel(x+20,y+191,cardW-40,7,4,'rgba(255,255,255,.12)',null); panel(x+20,y+191,(cardW-40)*clamp(card.progress)/100,7,4,card.accent||accent,null); }
    });
    label(footer,48,height-24,'13px OcarlizSans, sans-serif','#8eacc8',1500);
    ctx.restore();
    return canvas.toBuffer('image/png');
  }

  async menu({ name, owner = 'Arifi Razzaq', level = 1, progress = 0, weather, menuGroups = [], total = 0, categoryCount = menuGroups.length, time, status = 'ONLINE', energy = 100, xp = 0, coins = 0, points = 0, rank = 'BRONZE', warnings = 0, uptime = '—' }) {
    const hasOwnerCommands = menuGroups.some(group =>
      (group.commands || []).some(command => typeof command === 'object' && command.ownerOnly)
    );
    return this.#landscape({
      title: 'Command Center',
      kicker: 'OCARLIZ BOT  /  INTERACTIVE COMMAND DIRECTORY',
      subtitle: 'Welcome ' + name + '  •  Owner ' + owner + '  •  ' + time,
      metrics: [
        {label:'COMMANDS',value:total,color:'#65d8ff'},
        {label:'CATEGORIES',value:categoryCount,color:'#a78bfa'},
        {label:'LEVEL / RANK',value:'Lv.'+level+' / '+rank,color:'#f4ca70'},
        {label:'ENERGY',value:Number(energy).toFixed(1)+'%',progress:energy,color:'#35d5c2'},
        {label:'XP / COINS',value:Number(xp).toLocaleString('id-ID')+' / '+Number(coins).toLocaleString('id-ID'),color:'#8ec7ff'}
      ],
      cards: menuGroups.map(group => {
        const commands = group.commands || [];
        const lines = commands.slice(0, 5).map(command => {
          const name = typeof command === 'string' ? command : command.name;
          return '›  ' + name + (typeof command === 'object' && command.ownerOnly ? '  ◆' : '');
        });
        if (commands.length > 5) lines.push('+ ' + (commands.length - 5) + ' more commands');
        return {
          kicker: group.icon + '  ' + group.label,
          title: commands.length + ' available commands',
          lines: [
            ...lines,
            ...(group.key === 'OWNER' && hasOwnerCommands ? ['◆  OWNER ONLY'] : [])
          ],
          accent: '#59d4ff'
        };
      }),
      footer: 'STATUS '+status+'  •  '+Number(points).toLocaleString('id-ID')+' POINTS  •  WARNING '+warnings+'/5  •  UPTIME '+uptime+'  •  WEATHER '+weather+(hasOwnerCommands?'  •  ◆ KHUSUS OWNER':'')
    });
  }

  async profile({ name, level, progress, closeness, mood, energy, coins, points, xp = 0, rank = 'BRONZE', warnings = 0, commandHits = 0, messages = 0, relationship = 1 }) {
    return this.#landscape({
      title:'Player Identity',
      kicker:'USER PROFILE  /  ACCOUNT ANALYTICS',
      subtitle:String(name||'User')+'  •  Personal progression and activity overview',
      metrics:[
        {label:'LEVEL',value:'Lv.'+level,color:'#68d8ff'},
        {label:'RANK',value:rank,color:'#f4ca70'},
        {label:'TOTAL XP',value:Number(xp).toLocaleString('id-ID'),color:'#8fc8ff'},
        {label:'ENERGY',value:Number(energy||0).toFixed(1)+'%',progress:energy,color:'#35d5c2'},
        {label:'AI RELATIONSHIP',value:'Lv.'+relationship,color:'#c0a4ff'}
      ],
      cards:[
        {kicker:'PROGRESSION',title:'Experience & rank',lines:['XP: '+Number(xp).toLocaleString('id-ID'),'Level progress: '+progress+'%','Next milestone: '+(100-Number(progress||0))+'% remaining'],progress},
        {kicker:'WALLET',title:'Economy overview',lines:['Coins: '+Number(coins||0).toLocaleString('id-ID'),'Points: '+Number(points||0).toLocaleString('id-ID'),'Warnings: '+warnings+'/5']},
        {kicker:'AI COMPANION',title:'Relationship status',lines:['Closeness: '+closeness,'Relationship level: '+relationship,'Current mood: '+String(mood||'calm').toUpperCase()]},
        {kicker:'ACTIVITY',title:'Usage statistics',lines:['Command hits: '+Number(commandHits||0).toLocaleString('id-ID'),'Messages: '+Number(messages||0).toLocaleString('id-ID'),'Account status: ACTIVE']}
      ],
      footer:'OCARLIZ BOT  •  PROFILE CARD  •  DATA IS PERSONAL TO THIS ACCOUNT'
    });
  }

  async status({ name, level, progress, xp, energy, coins, points, warnings, banned, banText, drop, mood, closeness, relationship }) {
    return this.#landscape({
      title:'Account Status',
      kicker:'USER STATUS  /  LIVE ACCOUNT SNAPSHOT',
      subtitle:String(name||'User')+'  •  Current account health and progression',
      metrics:[
        {label:'ACCOUNT',value:banned?'RESTRICTED':'ACTIVE',color:banned?'#ff879b':'#35d5c2'},
        {label:'LEVEL',value:'Lv.'+level,color:'#68d8ff'},
        {label:'XP',value:Number(xp||0).toLocaleString('id-ID'),color:'#8fc8ff'},
        {label:'ENERGY',value:Number(energy||0).toFixed(1)+'%',progress:energy,color:'#35d5c2'},
        {label:'WARNING',value:Number(warnings||0)+'/5',color:Number(warnings||0)>2?'#ff9b78':'#f4ca70'}
      ],
      cards:[
        {kicker:'ACCOUNT SECURITY',title:'Moderation state',lines:['Ban: '+(banned?'ACTIVE':'Not active'),banText||'No active restriction','Warnings: '+warnings+'/5']},
        {kicker:'PROGRESSION',title:'Level & experience',lines:['Level: '+level,'XP: '+Number(xp||0).toLocaleString('id-ID'),'Progress: '+progress+'%'],progress},
        {kicker:'WALLET',title:'Balance',lines:['Coins: '+Number(coins||0).toLocaleString('id-ID'),'Points: '+Number(points||0).toLocaleString('id-ID'),'Energy: '+Number(energy||0).toFixed(1)+'%']},
        {kicker:'AI COMPANION',title:'Relationship',lines:['Closeness: '+closeness,'Relationship: Lv.'+relationship,'Mood: '+String(mood||'calm').toUpperCase()]},
        {kicker:'GROUP EVENT',title:'Next drop',lines:[drop||'Not available','Check group activity for live events']}
      ],
      footer:'OCARLIZ BOT  •  PRIVATE ACCOUNT STATUS'
    });
  }

  async dashboard({ clock, bot, cpu, ram, workers, db, cache, weather, speedtest, runSpeed = false }) {
    const records=db.reduce((sum,item)=>sum+(item.records||0),0);
    return this.#landscape({
      title:'System Operations',
      kicker:'SYSTEM DASHBOARD  /  LIVE TELEMETRY',
      subtitle:(clock?.formatted||'')+'  •  '+(clock?.timezone||'Asia/Jakarta')+'  •  Node '+(bot?.node||process.version),
      metrics:[
        {label:'CPU LOAD',value:Number(cpu?.usagePercent||0).toFixed(1)+'%',progress:cpu?.usagePercent,color:'#64d7ff'},
        {label:'SYSTEM RAM',value:Number(ram?.usagePercent||0).toFixed(1)+'%',progress:ram?.usagePercent,color:'#f4ca70'},
        {label:'PROCESS RAM',value:formatBytes(ram?.processRss||0),color:'#a78bfa'},
        {label:'WORKERS',value:(workers?.busy||0)+' / '+(workers?.threads||0),color:'#35d5c2'},
        {label:'DATABASE',value:db.length+' NS / '+records,color:'#8fc8ff'}
      ],
      cards:[
        {kicker:'HARDWARE',title:'CPU & system load',lines:['Processor: '+(cpu?.model||'Unknown'),'Cores: '+(cpu?.cores||0),'Load average: '+(cpu?.loadAverage||[]).map(v=>Number(v).toFixed(2)).join(' / ')]},
        {kicker:'MEMORY',title:'RAM & Node process',lines:['System: '+formatBytes(ram?.used||0)+' / '+formatBytes(ram?.total||0),'Process RSS: '+formatBytes(ram?.processRss||0),'Heap: '+formatBytes(ram?.heapUsed||0)+' / '+formatBytes(ram?.heapTotal||0)]},
        {kicker:'RUNTIME',title:'Node.js process',lines:['Uptime: '+(bot?.uptime||'—'),'Node: '+(bot?.node||process.version),'PID: '+(bot?.pid||process.pid)]},
        {kicker:'WORKERS',title:'Task processing',lines:['Active: '+(workers?.busy||0)+' / '+(workers?.threads||0),'Queue: '+(workers?.queued||0),'Group cache: '+(cache?.entries||0)+' entries']},
        {kicker:'DATABASE',title:'Storage overview',lines:[db.length+' namespaces',records+' total records','Persistent JSON database']},
        {kicker:'ENVIRONMENT',title:'Weather & network',lines:['Weather: '+(weather||'Unavailable'),'Speed test: '+(runSpeed?(speedtest?.error||((speedtest?.downloadMbps||0)+' Mbps down / '+(speedtest?.uploadMbps||0)+' Mbps up')):'Not run'),'Use .dashboard speedtest for network test']}
      ],
      footer:'OCARLIZ BOT  •  LIVE SNAPSHOT  •  REFRESH WITH .DASHBOARD'
    });
  }

  async leaderboard({ title='User XP Leaderboard', rows=[], mode='users' }) {
    const cards=[];
    for(let i=0;i<rows.length;i+=5){
      const chunk=rows.slice(i,i+5);
      cards.push({
        kicker:mode==='commands'?'COMMAND PERFORMANCE':'TOP CONTRIBUTORS',
        title:'Rank '+(i+1)+'–'+(i+chunk.length),
        lines:chunk.map(row=>mode==='commands'
          ? '#'+(row.rank||i+chunk.indexOf(row)+1)+'  '+row.name+'  •  '+row.hits+' hits / '+row.users+' users'
          : '#'+row.rank+'  '+(row.name||row.id)+'  •  Lv.'+row.level+'  •  '+row.xp+' XP  •  '+row.coins+' coins')
      });
    }
    return this.#landscape({
      title,
      kicker:'LEADERBOARD  /  COMMUNITY RANKINGS',
      subtitle:mode==='commands'?'Command usage and engagement':'User experience, progression and contribution',
      metrics:[
        {label:'ENTRIES',value:rows.length,color:'#68d8ff'},
        {label:'LEADERBOARD',value:mode.toUpperCase(),color:'#c0a4ff'},
        {label:'RANKING',value:'LIVE SNAPSHOT',color:'#35d5c2'}
      ],
      cards:cards.length?cards:[{kicker:'NO DATA',title:'No leaderboard data',lines:['There are no ranked entries yet.']}],
      footer:'OCARLIZ BOT  •  FAIR RANKING  •  DATA ORDERED BY XP / USAGE'
    });
  }

  async levelUpNotification({ name, previousLevel, level, rank, xp, currentXp, nextLevelXp, progress }) {
    return this.#landscape({
      title: 'Level Up Achieved',
      kicker: 'PLAYER PROGRESSION  /  MILESTONE UNLOCKED',
      subtitle: String(name || 'Player') + '  •  Your activity advanced your account progression',
      accent: '#75d8ff',
      metrics: [
        { label: 'PREVIOUS LEVEL', value: 'LV.' + previousLevel, color: '#9ab8d5' },
        { label: 'NEW LEVEL', value: 'LV.' + level, color: '#65e0ff' },
        { label: 'CURRENT RANK', value: String(rank || 'BRONZE'), color: '#f4ca70' },
        { label: 'TOTAL XP', value: Number(xp || 0).toLocaleString('id-ID'), color: '#a78bfa' },
        { label: 'NEXT LEVEL', value: Number(nextLevelXp || 0).toLocaleString('id-ID') + ' XP', color: '#35d5c2' }
      ],
      cards: [
        { kicker: 'MILESTONE CONFIRMED', title: 'Level ' + level + ' unlocked', lines: ['Your progression has been saved.','Rank: ' + String(rank || 'BRONZE'),'Total experience: ' + Number(xp || 0).toLocaleString('id-ID') + ' XP'], accent: '#65d8ff' },
        { kicker: 'NEXT OBJECTIVE', title: 'Continue progressing', lines: ['Progress to next level: ' + Number(progress || 0).toFixed(1) + '%','Remaining XP: ' + Math.max(0, Number(nextLevelXp || 0) - Number(currentXp || 0)).toLocaleString('id-ID'),'Your next milestone is ready.'], progress, accent: '#35d5c2' }
      ],
      footer: 'OCARLIZ BOT  •  LEVEL PROGRESSION  •  PERSONAL NOTIFICATION'
    });
  }

  async welcome({ name, group, action, pictureUrl }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 54px OcarlizSans, sans-serif'; ctx.fillText(action === 'add' ? 'WELCOME' : 'GOODBYE', 80, 150);
    ctx.fillStyle = '#a7ddff'; ctx.font = 'bold 38px OcarlizSans, sans-serif'; ctx.fillText(String(name).slice(0, 32), 82, 220);
    ctx.fillStyle = '#eaf5ff'; ctx.font = '27px OcarlizSans, sans-serif'; ctx.fillText(String(group).slice(0, 42), 82, 285);
    ctx.font = '22px OcarlizSans, sans-serif'; ctx.fillText(action === 'add' ? 'Selamat bergabung di komunitas.' : 'Terima kasih telah menjadi bagian dari grup.', 82, 355);
    if (pictureUrl) {
      try { const image = await loadImage(pictureUrl); ctx.save(); ctx.beginPath(); ctx.arc(1045, 330, 115, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(image, 930, 215, 230, 230); ctx.restore(); }
      catch { /* profile picture URLs are optional */ }
    }
    ctx.fillStyle = '#98c9eb'; ctx.font = '20px OcarlizSans, sans-serif'; ctx.fillText('OCARLIZ BOT  •  COMMUNITY SYSTEM', 82, 650);
    return canvas.toBuffer('image/png');
  }
  async itemDrop({ item, group, rarity }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 52px OcarlizSans, sans-serif'; ctx.fillText('ITEM DROP DETECTED', 75, 130);
    ctx.fillStyle = '#83d5ff'; ctx.font = 'bold 44px OcarlizSans, sans-serif'; ctx.fillText(String(item).slice(0, 30), 80, 260);
    ctx.fillStyle = '#fff'; ctx.font = '28px OcarlizSans, sans-serif'; ctx.fillText(`RARITY: ${String(rarity).toUpperCase()}`, 80, 335);
    ctx.fillText(String(group).slice(0, 45), 80, 395);
    ctx.fillStyle = '#9ec5df'; ctx.font = '22px OcarlizSans, sans-serif'; ctx.fillText('Gunakan .claim untuk mengambil item ini.', 80, 600);
    return canvas.toBuffer('image/png');
  }
  async ticTacToe({ board = Array(9).fill(null), turn = 'X', title = 'TIC-TAC-TOE', mode = 'AI', creator = 'PLAYER X', opponent = 'OCARLIZ AI', status = 'active', revision = 0 }) {
    const width=1280,height=720;
    const {canvas,ctx}=await this.#base(width,height);
    const rounded=(x,y,w,h,r,fill,stroke='rgba(85,190,255,.4)')=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}};
    const glow=(x,y,r,color)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);};
    glow(1050,120,300,'rgba(25,117,255,.26)');glow(180,600,260,'rgba(23,202,255,.16)');
    ctx.fillStyle='rgba(2,9,26,.66)';ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='rgba(66,178,255,.08)';ctx.lineWidth=1;
    for(let x=0;x<width;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();}
    for(let y=0;y<height;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    rounded(34,28,1212,112,22,'rgba(4,16,39,.95)','rgba(67,185,255,.55)');
    try{const logo=await loadImage(LOGO);ctx.drawImage(logo,58,45,76,76);}catch{}
    ctx.fillStyle='#65d9ff';ctx.font='bold 16px OcarlizSans, sans-serif';ctx.fillText('OCARLIZ BOT  /  GAME ARENA',160,67);
    ctx.fillStyle='#ffffff';ctx.font='bold 34px OcarlizSans, sans-serif';ctx.fillText(String(title).toUpperCase().slice(0,32),158,111);
    ctx.fillStyle='#a8c7e5';ctx.font='15px OcarlizSans, sans-serif';ctx.fillText('SESSION '+String(revision).padStart(3,'0')+'  •  '+String(mode).toUpperCase()+' MODE',870,82);
    rounded(870,94,330,22,11,'rgba(255,255,255,.12)',null);
    ctx.fillStyle=status==='active'?'#42d7b1':status==='pending'?'#f3c66c':'#9baec4';
    ctx.beginPath();ctx.arc(888,105,5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#e8f6ff';ctx.font='bold 13px OcarlizSans, sans-serif';ctx.fillText(String(status).toUpperCase(),902,110);
    // Player cards.
    rounded(52,178,250,92,16,'rgba(5,21,48,.94)',turn==='X'&&status==='active'?'#43d3ff':'rgba(83,173,236,.25)');
    rounded(978,178,250,92,16,'rgba(5,21,48,.94)',turn==='O'&&status==='active'?'#a78bfa':'rgba(83,173,236,.25)');
    ctx.fillStyle='#53d5ff';ctx.font='bold 13px OcarlizSans, sans-serif';ctx.fillText('PLAYER X',74,207);
    ctx.fillStyle='#f2f8ff';ctx.font='bold 21px OcarlizSans, sans-serif';ctx.fillText(String(creator).slice(0,18),74,242);
    ctx.fillStyle='#b39aff';ctx.font='bold 13px OcarlizSans, sans-serif';ctx.fillText('PLAYER O',1000,207);
    ctx.fillStyle='#f2f8ff';ctx.font='bold 21px OcarlizSans, sans-serif';ctx.fillText(String(opponent).slice(0,18),1000,242);
    // Board frame and cells.
    const left=390,top=178,size=150,gap=9;
    rounded(left-16,top-16,size*3+gap*2+32,size*3+gap*2+32,24,'rgba(4,15,38,.97)','rgba(63,185,255,.5)');
    for(let i=0;i<9;i++){
      const x=left+(i%3)*(size+gap),y=top+Math.floor(i/3)*(size+gap),mark=board[i];
      rounded(x,y,size,size,15,mark==='X'?'rgba(10,79,112,.78)':mark==='O'?'rgba(59,40,112,.82)':'rgba(13,32,62,.88)',mark==='X'?'rgba(64,211,255,.65)':mark==='O'?'rgba(177,139,255,.65)':'rgba(96,171,225,.23)');
      ctx.textAlign='center';ctx.textBaseline='middle';
      if(mark){
        ctx.font='bold 78px OcarlizSans, sans-serif';ctx.fillStyle=mark==='X'?'#63e0ff':'#c3a8ff';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=18;ctx.fillText(mark,x+size/2,y+size/2+2);ctx.shadowBlur=0;
      }else{
        ctx.font='17px OcarlizSans, sans-serif';ctx.fillStyle='#7399bd';ctx.fillText('POSITION '+(i+1),x+size/2,y+size/2);
      }
    }
    ctx.textAlign='left';ctx.textBaseline='alphabetic';
    rounded(52,616,1176,66,15,'rgba(4,16,39,.94)','rgba(73,173,239,.3)');
    const state=status==='finished'?(board.every(Boolean)&&!board.some(Boolean)?'MATCH FINISHED':'MATCH FINISHED'):status==='pending'?'WAITING FOR PLAYER CONFIRMATION':'TURN '+turn+'  •  '+(turn==='X'?creator:opponent);
    ctx.fillStyle='#72dcff';ctx.font='bold 18px OcarlizSans, sans-serif';ctx.fillText(state.slice(0,64),76,656);
    ctx.fillStyle='#9ab8d5';ctx.font='14px OcarlizSans, sans-serif';ctx.textAlign='right';ctx.fillText('TAP A POSITION IN WEB ARENA OR USE WHATSAPP LIST  •  '+new Date().toLocaleTimeString('id-ID',{hour12:false}),1202,656);
    return canvas.toBuffer('image/png');
  }
}

import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatBytes } from '../utils/text.js';
import { drawItemDropIcon } from './item-drop-visuals.js';
import { renderProfileCard, renderLoadoutCard, listProfileSkins, resolveProfileSkin, listProfileFonts as getProfileFonts, normalizeProfileFont as normalizeFont } from './profile-card-renderer.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const QUEST_BACKGROUND = path.join(ROOT, 'quest', 'quest-journal-shell.svg');
const QUEST_ELEMENTS = path.join(ROOT, 'quest', 'elements.svg');
const FIZZO_CARD_SHELL = path.join(ROOT, 'fizzo', 'fizzo-card-shell.svg');
const FIZZO_ELEMENTS = path.join(ROOT, 'fizzo', 'fizzo-elements.svg');
const FIZZO_LIST_SHELL = path.join(ROOT, 'fizzo', 'fizzo-list-shell.svg');
const FIZZO_LIBRARY_SHELL = path.join(ROOT, 'fizzo', 'fizzo-library-shell.svg');
const FIZZO_LIBRARY_ELEMENTS = path.join(ROOT, 'fizzo', 'fizzo-library-elements.svg');
const FIZZO_LIBRARY_COORDINATES = path.join(ROOT, 'fizzo', 'fizzo-library-coordinates.json');
const FIZZO_LIBRARY_LAYOUT = JSON.parse(readFileSync(FIZZO_LIBRARY_COORDINATES, 'utf8'));
const GROUP_TOOLS_SHELL = path.join(ROOT, 'group-tools', 'group-tools-shell.svg');
const GROUP_TOOLS_ELEMENTS = path.join(ROOT, 'group-tools', 'group-tools-elements.svg');
const ITEM_DROP_BACKGROUND_PNG = path.join(ROOT, 'item-drop', 'templates', 'item-drop-notification-background.png');
const ITEM_DROP_BACKGROUND_SVG = path.join(ROOT, 'item-drop', 'templates', 'item-drop-notification-background.svg');
let questElementSheetPromise;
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

  async questJournal(payload = {}) {
    const width = 1600;
    const height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try {
      const background = await loadImage(QUEST_BACKGROUND);
      ctx.drawImage(background, 0, 0, width, height);
    } catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#06152c');
      gradient.addColorStop(1, '#111a3d');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }

    let elements = null;
    try {
      questElementSheetPromise ||= loadImage(QUEST_ELEMENTS);
      elements = await questElementSheetPromise;
    } catch {
      questElementSheetPromise = null;
    }

    const palette = {
      fire: '#ff9b68', water: '#63dfff', earth: '#9cdda1', wind: '#a9eeee',
      lightning: '#ffe27a', ice: '#a8e4ff', light: '#ffedb1', shadow: '#c4a4ff'
    };
    const elementIndex = { fire:0, water:1, earth:2, wind:3, lightning:4, ice:5, light:6, shadow:7 };
    const categoryElement = {
      activity:'lightning', knowledge:'light', community:'earth', exploration:'wind',
      game:'fire', collection:'ice', mastery:'shadow', quest:'water'
    };
    const clamp = value => Math.max(0, Math.min(100, Number(value) || 0));
    const percentage = (progress, goal) => Number(goal) > 0 ? clamp((Number(progress) || 0) / Number(goal) * 100) : 0;

    const fit = (value, font, maxWidth) => {
      let text = String(value ?? '—').replace(/[\r\n]+/g, ' ').trim();
      ctx.font = font;
      while (text.length > 1 && ctx.measureText(text).width > maxWidth) text = text.slice(0, -2).trimEnd() + '…';
      return text;
    };
    const drawText = (value, x, y, options = {}) => {
      const font = options.font || '16px OcarlizSans, Arial, sans-serif';
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = options.color || '#f0f6ff';
      ctx.textAlign = options.align || 'left';
      ctx.textBaseline = 'alphabetic';
      if (options.shadow) { ctx.shadowColor = options.shadow; ctx.shadowBlur = 8; }
      ctx.fillText(fit(value, font, options.maxWidth || 1000), x, y);
      ctx.restore();
    };
    const wrapText = (value, font, maxWidth, maxLines = 2) => {
      ctx.font = font;
      const words = String(value || '').replace(/[\r\n]+/g, ' ').split(/\s+/).filter(Boolean);
      const lines = [];
      let line = '';
      for (const word of words) {
        const candidate = line ? line + ' ' + word : word;
        if (ctx.measureText(candidate).width <= maxWidth) line = candidate;
        else {
          if (line) lines.push(line);
          line = word;
          if (lines.length >= maxLines) break;
        }
      }
      if (line && lines.length < maxLines) lines.push(line);
      if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
        lines[maxLines - 1] = fit(lines[maxLines - 1] + '…', font, maxWidth);
      }
      return lines;
    };
    const drawBar = (x, y, barWidth, value, color, barHeight = 8) => {
      const amount = clamp(value) / 100;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x, y, barWidth, barHeight, barHeight / 2);
      ctx.fillStyle = 'rgba(220,237,255,.16)'; ctx.fill();
      if (amount > 0) {
        const gradient = ctx.createLinearGradient(x, y, x + barWidth, y);
        gradient.addColorStop(0, color); gradient.addColorStop(1, '#f0fbff');
        ctx.beginPath(); ctx.roundRect(x, y, Math.max(barHeight, barWidth * amount), barHeight, barHeight / 2);
        ctx.fillStyle = gradient; ctx.fill();
      }
      ctx.restore();
    };
    const drawElement = (element, x, y, size = 42) => {
      const selected = elementIndex[element] === undefined ? 'water' : element;
      if (elements) {
        ctx.drawImage(elements, elementIndex[selected] * 96, 0, 96, 96, x, y, size, size);
        return;
      }
      ctx.save();
      ctx.beginPath(); ctx.arc(x + size/2, y + size/2, size/2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6,25,52,.9)'; ctx.fill();
      ctx.strokeStyle = palette[selected]; ctx.lineWidth = 2; ctx.stroke();
      drawText(selected[0].toUpperCase(), x + size/2, y + size*.69, {
        font:'bold 21px OcarlizSans, Arial, sans-serif', color:palette[selected], align:'center'
      });
      ctx.restore();
    };

    drawText('OCARLIZ BOT · PLAYER ADVENTURE SYSTEM', 800, 101, {
      font:'bold 14px OcarlizSans, Arial, sans-serif', color:'#8fe2ff', align:'center', maxWidth:1050
    });
    drawText('QUEST JOURNAL', 800, 145, {
      font:'bold 43px OcarlizSans, Arial, sans-serif', color:'#ffffff', align:'center',
      maxWidth:1100, shadow:'rgba(61,183,255,.52)'
    });
    drawText(String(payload.name || 'Player') + ' · ' + String(payload.timezone || 'Asia/Jakarta') + ' · LIVE PLAYER RECORD', 800, 174, {
      font:'14px OcarlizSans, Arial, sans-serif', color:'#b8d6ee', align:'center', maxWidth:1200
    });

    const dailySummary = payload.dailySummary || {};
    const weeklySummary = payload.weeklySummary || {};
    const chain = payload.workChain || {};
    const allTime = payload.allTime || {};
    const unlockedCount = Number(payload.unlockedAchievementCount) || 0;
    const totalCount = Number(payload.totalAchievementCount) || 0;
    const metricItems = [
      {label:'DAILY QUESTS',value:(Number(dailySummary.completed)||0)+'/'+(Number(dailySummary.total)||0),color:'#6cddfa'},
      {label:'WEEKLY QUESTS',value:(Number(weeklySummary.completed)||0)+'/'+(Number(weeklySummary.total)||0),color:'#c1a7ff'},
      {label:'ACHIEVEMENTS',value:unlockedCount+'/'+totalCount,color:'#f5d79e'},
      {label:'WORK CHAIN',value:(Array.isArray(chain.steps)?chain.steps.length:0)+'/4',color:'#83e3c2'},
      {label:'COMMUNITY',value:(Number(allTime.groupContributions)||0).toLocaleString('id-ID'),color:'#9ed4ff'}
    ];
    [215,520,824,1128,1433].forEach((center,index)=>{
      const item=metricItems[index];
      drawText(item.label,center,250,{font:'bold 11px OcarlizSans, Arial, sans-serif',color:'#a9cbe5',align:'center',maxWidth:230});
      drawText(item.value,center,282,{font:'bold 25px OcarlizSans, Arial, sans-serif',color:item.color,align:'center',maxWidth:230,shadow:'rgba(59,167,255,.42)'});
    });

    const drawMissionPanel = (panelX,panelWidth,heading,period,accent)=>{
      drawText(heading,panelX+panelWidth/2,360,{font:'bold 19px OcarlizSans, Arial, sans-serif',color:accent,align:'center',maxWidth:panelWidth-80});
      drawText('PERIOD · '+String(period?.key||'CURRENT').toUpperCase(),panelX+panelWidth/2,383,{font:'11px OcarlizSans, Arial, sans-serif',color:'#a9c9e3',align:'center',maxWidth:panelWidth-60});
      const quests=Array.isArray(period?.quests)?period.quests.slice(0,3):[];
      if(!quests.length){drawText('Belum ada misi untuk periode ini.',panelX+28,472,{font:'15px OcarlizSans, Arial, sans-serif',color:'#d1e1ef',maxWidth:panelWidth-56});return;}
      quests.forEach((item,index)=>{
        const top=393+index*128;
        const element=categoryElement[String(item.category||'quest').toLowerCase()]||'water';
        const color=palette[element];
        const goal=Math.max(0,Number(item.goal)||0);
        const progress=Math.min(goal,Math.max(0,Number(item.progress)||0));
        const percent=percentage(progress,goal);
        const left=panelX+26;
        const textX=left+58;
        const textWidth=panelWidth-106;
        if(index>0){ctx.save();ctx.strokeStyle='rgba(171,210,239,.18)';ctx.beginPath();ctx.moveTo(panelX+24,top-9);ctx.lineTo(panelX+panelWidth-24,top-9);ctx.stroke();ctx.restore();}
        drawElement(element,left,top+6,42);
        drawText((item.completedAt?'✓ ':'◇ ')+item.title,textX,top+23,{font:'bold 16px OcarlizSans, Arial, sans-serif',color:item.completedAt?'#9af0c5':'#f5f9ff',maxWidth:textWidth});
        drawText(String(item.category||'quest').toUpperCase()+' · '+String(item.difficulty||'NORMAL').toUpperCase(),textX,top+43,{font:'10px OcarlizSans, Arial, sans-serif',color,maxWidth:textWidth});
        wrapText(item.description||'Selesaikan target misi ini.','12px OcarlizSans, Arial, sans-serif',textWidth,2).forEach((line,lineIndex)=>drawText(line,textX,top+61+lineIndex*14,{font:'12px OcarlizSans, Arial, sans-serif',color:'#c5d9e9',maxWidth:textWidth}));
        drawBar(textX,top+91,textWidth-12,percent,color,7);
        drawText(progress+' / '+goal+' · '+(item.completedAt?'COMPLETED':Math.round(percent)+'%'),textX,top+111,{font:'10px OcarlizSans, Arial, sans-serif',color:'#e4eff9',maxWidth:textWidth});
      });
    };
    drawMissionPanel(42,520,'DAILY QUESTS',payload.daily,'#70def2');
    drawMissionPanel(577,500,'WEEKLY QUESTS',payload.weekly,'#c2a5ff');

    const panelX=1090;
    const panelWidth=500;
    drawText('ACHIEVEMENT TRACKER',panelX+panelWidth/2,360,{font:'bold 19px OcarlizSans, Arial, sans-serif',color:'#f1d49d',align:'center',maxWidth:panelWidth-64});
    drawText('UNLOCKED · '+unlockedCount+' / '+totalCount,panelX+panelWidth/2,383,{font:'11px OcarlizSans, Arial, sans-serif',color:'#c6d8e9',align:'center',maxWidth:panelWidth-80});
    const achievements=Array.isArray(payload.achievementProgress)?payload.achievementProgress.slice(0,3):[];
    if(!achievements.length)drawText('Semua milestone telah terbuka.',panelX+30,455,{font:'14px OcarlizSans, Arial, sans-serif',color:'#d6e2ef',maxWidth:panelWidth-60});
    achievements.forEach((item,index)=>{
      const top=395+index*88;
      const element=categoryElement[String(item.category||'quest').toLowerCase()]||'light';
      const color=String(item.rarity).toUpperCase()==='LEGENDARY'?'#ffe0a1':palette[element]||'#d3c5ff';
      const textX=panelX+76;
      const textWidth=panelWidth-110;
      drawElement(element,panelX+26,top+6,38);
      drawText(item.title||'Milestone',textX,top+21,{font:'bold 14px OcarlizSans, Arial, sans-serif',color:'#f5f8ff',maxWidth:textWidth});
      drawText(String(item.rarity||'COMMON').toUpperCase()+' · '+(item.progress||0)+'/'+(item.goal||0),textX,top+39,{font:'10px OcarlizSans, Arial, sans-serif',color,maxWidth:textWidth});
      const description=wrapText(item.description||'','10px OcarlizSans, Arial, sans-serif',textWidth,1)[0]||'';
      if(description)drawText(description,textX,top+52,{font:'10px OcarlizSans, Arial, sans-serif',color:'#c2d5e6',maxWidth:textWidth});
      drawBar(textX,top+61,textWidth-12,percentage(item.progress,item.goal),color,6);
    });

    const chainTop=676;
    ctx.save();ctx.strokeStyle='rgba(216,190,142,.38)';ctx.beginPath();ctx.moveTo(panelX+24,chainTop-7);ctx.lineTo(panelX+panelWidth-24,chainTop-7);ctx.stroke();ctx.restore();
    drawText('WORK CHAIN · '+(Array.isArray(chain.steps)?chain.steps.length:0)+' / 4',panelX+28,chainTop+16,{font:'bold 14px OcarlizSans, Arial, sans-serif',color:'#f5dfb0',maxWidth:panelWidth-56});
    const stepNames=['COMMAND','AI','GAME','CLAIM'];
    const completedSteps=new Set(Array.isArray(chain.steps)?chain.steps.map(step=>String(step).toLowerCase()):[]);
    stepNames.forEach((name,index)=>{
      const x=panelX+27+index*109;
      const done=completedSteps.has(name.toLowerCase());
      ctx.save();ctx.beginPath();ctx.roundRect(x,chainTop+28,98,28,9);ctx.fillStyle=done?'rgba(48,139,119,.45)':'rgba(8,30,58,.86)';ctx.fill();ctx.strokeStyle=done?'rgba(112,236,194,.72)':'rgba(173,211,240,.28)';ctx.stroke();ctx.restore();
      drawText((done?'✓ ':'')+name,x+49,chainTop+47,{font:'bold 10px OcarlizSans, Arial, sans-serif',color:done?'#a1efcb':'#bfd5e9',align:'center',maxWidth:92});
    });
    drawBar(panelX+28,chainTop+68,panelWidth-56,Number(chain.percent)||0,'#68d8ed',7);
    drawText('NEXT · '+String(chain.nextStep||'command').toUpperCase(),panelX+28,chainTop+92,{font:'10px OcarlizSans, Arial, sans-serif',color:'#c7dded',maxWidth:panelWidth-56});

    drawText('OCARLIZ BOT · QUEST JOURNAL · LIVE PROGRESSION SNAPSHOT',800,866,{font:'bold 12px OcarlizSans, Arial, sans-serif',color:'#e2edf7',align:'center',maxWidth:1100});
    drawText('MISSIONS / ACHIEVEMENTS / REWARDS / COMMUNITY',800,887,{font:'10px OcarlizSans, Arial, sans-serif',color:'#b3cce1',align:'center',maxWidth:900});
    return canvas.toBuffer('image/png');
  }

  async fizzoNovelCard(payload = {}) {
    const width = 1600;
    const height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    try {
      const background = await loadImage(FIZZO_CARD_SHELL);
      ctx.drawImage(background, 0, 0, width, height);
    } catch (error) {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#061327');
      gradient.addColorStop(.58, '#091a34');
      gradient.addColorStop(1, '#1b132d');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#cda96a';
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 18, width - 36, height - 36);
    }

    let icons = null;
    try { icons = await loadImage(FIZZO_ELEMENTS); } catch {}
    const drawIcon = (index, x, y, size = 38) => {
      if (!icons) return;
      ctx.drawImage(icons, index * 128, 0, 128, 128, x, y, size, size);
    };
    const panel = (x, y, w, h, radius = 20, fill = 'rgba(3,12,28,.78)', stroke = 'rgba(213,174,108,.34)') => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };
    const fit = (value, font, maxWidth) => {
      let text = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
      ctx.font = font;
      while (text.length > 1 && ctx.measureText(text).width > maxWidth) {
        text = text.slice(0, -2).trimEnd() + '…';
      }
      return text;
    };
    const draw = (value, x, y, font, color = '#f7f0e5', maxWidth = 700) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(fit(value, font, maxWidth), x, y);
      ctx.restore();
    };
    const wrap = (value, font, maxWidth, maxLines = 2) => {
      ctx.font = font;
      const words = String(value || '').replace(/[\r\n]+/g, ' ').split(/\s+/).filter(Boolean);
      const output = [];
      let line = '';
      for (const word of words) {
        const next = line ? line + ' ' + word : word;
        if (ctx.measureText(next).width <= maxWidth) line = next;
        else {
          if (line) output.push(line);
          line = word;
          if (output.length >= maxLines) break;
        }
      }
      if (line && output.length < maxLines) output.push(line);
      if (output.length === maxLines && words.join(' ').length > output.join(' ').length) {
        output[maxLines - 1] = fit(output[maxLines - 1] + '…', font, maxWidth);
      }
      return output;
    };

    const mode = String(payload.mode || 'catalog').toLowerCase();
    const title = String(payload.title || (mode === 'catalog' ? 'Explore the public novel catalog' : 'Fizzo Novel')).trim();
    const author = String(payload.author || '').trim();
    const category = String(payload.category || '').trim();
    const bookId = String(payload.bookId || '').trim();
    const synopsis = String(payload.synopsis || '').trim();
    const chapterCount = payload.chapterCount === null || payload.chapterCount === undefined
      ? null : Math.max(0, Number(payload.chapterCount) || 0);
    const limit = Math.max(1, Math.min(23, Number(payload.limit) || 23));

    // The right-side information panel is a Canvas layer over the generated SVG shell.
    panel(758, 330, 770, 420, 24, 'rgba(3,11,26,.79)', 'rgba(211,171,103,.45)');
    ctx.fillStyle = '#d7b273';
    ctx.font = 'bold 16px OcarlizSans, Arial, sans-serif';
    ctx.fillText(mode === 'chapters' ? 'CHAPTER PREVIEW' : mode === 'detail' ? 'PUBLIC BOOK DETAIL' : mode === 'error' ? 'PROVIDER STATUS' : 'FEATURE OVERVIEW', 804, 382);

    draw(title, 804, 438, 'bold 37px OcarlizSans, Arial, sans-serif', '#fff6e8', 680);
    if (author) {
      drawIcon(2, 804, 466, 34);
      draw('AUTHOR  /  ' + author, 852, 491, 'bold 17px OcarlizSans, Arial, sans-serif', '#e5c995', 620);
    } else {
      draw('PUBLIC CATALOG · BOOK INFORMATION', 804, 491, '17px OcarlizSans, Arial, sans-serif', '#c9b38e', 660);
    }

    const firstMetricY = author ? 548 : 536;
    const metricItems = [
      { icon: 0, label: 'BOOK ID', value: bookId ? bookId : 'Paste a public Fizzo ID or share link' },
      { icon: 3, label: 'CATEGORY', value: category || 'Public novel metadata' },
      { icon: 1, label: mode === 'chapters' ? 'PREVIEW TITLES' : 'CHAPTER PREVIEW', value: chapterCount === null ? (mode === 'catalog' ? 'Detail + chapter preview' : 'Not available') : String(chapterCount) + ' titles available' }
    ];
    metricItems.forEach((item, index) => {
      const y = firstMetricY + index * 58;
      drawIcon(item.icon, 804, y - 28, 30);
      draw(item.label, 848, y - 8, 'bold 11px OcarlizSans, Arial, sans-serif', '#b28b52', 150);
      draw(item.value, 1004, y - 8, '16px OcarlizSans, Arial, sans-serif', '#f0e5d2', 480);
    });

    const description = synopsis || (mode === 'catalog'
      ? 'Open a public Fizzo share link to see novel details, categories, and chapter-title previews.'
      : mode === 'chapters'
        ? 'Preview titles only. Full chapter text is not fetched by this integration.'
        : mode === 'error'
          ? 'The upstream provider did not return usable public catalog data.'
          : 'Public catalog metadata supplied by Fizzo.');
    const synopsisLines = wrap(description, '14px OcarlizSans, Arial, sans-serif', 670, 2);
    synopsisLines.forEach((line, index) => draw(line, 804, 704 + index * 23, '14px OcarlizSans, Arial, sans-serif', '#c9d2dc', 670));

    panel(802, 782, 682, 56, 14, 'rgba(129,83,37,.25)', 'rgba(225,189,126,.4)');
    draw('.fizzo <book_id/link> [--chapters] [--limit 1-23]', 826, 817,
      'bold 17px OcarlizSans, Arial, sans-serif', '#f3d8a9', 635);

    try {
      const logo = await loadImage(LOGO);
      ctx.drawImage(logo, 1450, 54, 88, 88);
    } catch {}

    draw('OCARLIZ BOT  ·  FIZZO NOVEL', 804, 868,
      'bold 13px OcarlizSans, Arial, sans-serif', '#bba47d', 700);
    draw('PUBLIC METADATA ONLY  ·  WATERMARK PRESERVED  ·  MAX 23 PREVIEW TITLES', 804, 889,
      '11px OcarlizSans, Arial, sans-serif', '#9ba8b8', 700);

    return canvas.toBuffer('image/png');
  }

  async fizzoNovelListCard(payload = {}) {
    const width = 1600, height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const mode = String(payload.mode || 'list').toLowerCase();
    const libraryMode = ['home', 'categories', 'curated', 'search'].includes(mode);
    try {
      const background = await loadImage(libraryMode ? FIZZO_LIBRARY_SHELL : FIZZO_LIST_SHELL);
      ctx.drawImage(background, 0, 0, width, height);
    } catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#080f2b');
      gradient.addColorStop(.55, '#11153a');
      gradient.addColorStop(1, '#241735');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }
    const fit = (value, font, maxWidth) => {
      const chars = Array.from(String(value ?? '').replace(/[\\r\\n]+/g, ' ').trim());
      ctx.font = font;
      let output = chars.join('');
      while (chars.length > 1 && ctx.measureText(output).width > maxWidth) {
        chars.pop();
        output = chars.join('').trimEnd() + '…';
      }
      return output;
    };
    const draw = (value, x, y, font, color, maxWidth = 800, align = 'left') => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'alphabetic';
      ctx.shadowColor = 'rgba(0,0,0,.42)';
      ctx.shadowBlur = 3;
      ctx.fillText(fit(value, font, maxWidth), x, y);
      ctx.restore();
    };
    const wrap = (value, font, maxWidth, maxLines = 3) => {
      ctx.font = font;
      const words = String(value || '').replace(/[\\r\\n]+/g, ' ').split(/\\s+/).filter(Boolean);
      const lines = [];
      let line = '';
      for (const word of words) {
        const next = line ? line + ' ' + word : word;
        if (ctx.measureText(next).width <= maxWidth) line = next;
        else {
          if (line) lines.push(line);
          line = word;
          if (lines.length >= maxLines) break;
        }
      }
      if (line && lines.length < maxLines) lines.push(line);
      if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
        lines[maxLines - 1] = fit(lines[maxLines - 1] + '…', font, maxWidth);
      }
      return lines;
    };
    const roundedPanel = (x, y, w, h, radius = 22) => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fillStyle = 'rgba(5, 17, 39, .985)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(211, 173, 109, .82)';
      ctx.stroke();
      ctx.restore();
    };

    const title = String(payload.title || 'FIZZO LIST');
    const bookId = String(payload.bookId || '');
    const items = Array.isArray(payload.items) ? payload.items.slice(0, 6) : [];
    const page = Math.max(1, Number(payload.page) || 1);
    const pageCount = Math.max(1, Number(payload.pageCount) || 1);
    const modeHeading = mode === 'home' ? 'FIZZO NOVEL · CURATED LIBRARY'
      : mode === 'categories' ? 'FIZZO NOVEL · CATEGORY DIRECTORY'
        : mode === 'curated' ? 'FIZZO NOVEL · BOOK ID DIRECTORY'
          : mode === 'search' || mode === 'catalog' ? 'FIZZO NOVEL · PUBLIC SEARCH RESULTS'
            : mode === 'copy' ? 'CHAPTER ID READY'
              : mode === 'action' ? 'CHAPTER ACTION CENTER'
                : mode === 'open' ? 'OPEN READING IN FIZZO' : 'FIZZO LIST · CHAPTER ID DIRECTORY';

    if (libraryMode) {
      const layout = FIZZO_LIBRARY_LAYOUT;
      const header = layout.header;
      const rows = layout.rows;
      const footer = layout.footer;
      const subtitle = String(payload.subtitle || (mode === 'search'
        ? 'PUBLIC SHARE PAGE INDEX'
        : '21 CURATED TITLES · 7 NOVEL CATEGORIES'));
      draw(modeHeading, header.left, header.headingBaseline,
        'bold 23px OcarlizSans, Arial, sans-serif', '#f4d7a0', header.maxWidth);
      draw(title, header.left, header.titleBaseline,
        'bold 19px OcarlizSans, Arial, sans-serif', '#fff7e9', header.titleMaxWidth || header.maxWidth);
      draw(subtitle, header.left, header.subtitleBaseline,
        'bold 13px OcarlizSans, Arial, sans-serif', '#d5b879', header.subtitleMaxWidth || header.maxWidth);
      draw('PAGE ' + page + (payload.hasNext ? ' / MORE' : ' / ' + pageCount),
        header.pageRight, header.pageBaseline,
        'bold 13px OcarlizSans, Arial, sans-serif', '#e8c98f', header.pageMaxWidth, 'right');

      let elementSheet = null;
      try { elementSheet = await loadImage(FIZZO_LIBRARY_ELEMENTS); } catch {}
      if (!items.length) {
        const empty = layout.empty;
        roundedPanel(empty.left, empty.top, empty.width, empty.height, 20);
        draw(payload.emptyTitle || 'NO PUBLIC RESULTS', empty.centerX, empty.titleBaseline,
          'bold 23px OcarlizSans, Arial, sans-serif', '#f4d7a0', empty.textWidth, 'center');
        const messageLines = wrap(
          payload.emptyMessage || 'Tidak ada hasil publik yang dapat ditampilkan pada halaman ini.',
          '16px OcarlizSans, Arial, sans-serif',
          empty.textWidth,
          empty.maxMessageLines
        );
        messageLines.forEach((line, index) => draw(line, empty.centerX,
          empty.messageBaseline + index * empty.lineHeight,
          '16px OcarlizSans, Arial, sans-serif', '#d7e1ec', empty.textWidth, 'center'));
        draw(payload.emptyHint || 'BROWSE THE CURATED LIBRARY · .fizzo catalog',
          empty.centerX, empty.hintBaseline,
          'bold 12px OcarlizSans, Arial, sans-serif', '#d8b875', empty.textWidth, 'center');
      } else {
        items.forEach((item, index) => {
          const y = rows.top + index * rows.step;
          const iconIndex = Math.max(0, Math.min(6, Number(item.iconIndex) || 0));
          if (elementSheet) {
            ctx.drawImage(elementSheet, iconIndex * 128, 0, 128, 128,
              rows.iconX, y + rows.iconOffsetY, rows.iconSize, rows.iconSize);
          }
          const isBook = mode === 'curated' || mode === 'search' || mode === 'catalog';
          const itemLabel = String(item.title || (isBook ? 'Novel Fizzo' : 'Category'))
            .replace(/[\\r\\n]+/g, ' ').trim();
          const idLabel = isBook
            ? 'BOOK ID  ' + String(item.itemId || '')
            : String(item.itemId || item.subtitle || '');
          draw(itemLabel, rows.textX, y + rows.titleBaselineOffset,
            'bold 17px OcarlizSans, Arial, sans-serif', '#fff7e9', rows.textMaxWidth);
          draw(idLabel, rows.textX, y + rows.metaBaselineOffset,
            '13px OcarlizSans, Arial, sans-serif', '#d6bd91', rows.textMaxWidth);
          if (item.subtitle && isBook) {
            draw(item.subtitle, rows.textX, y + rows.subtitleBaselineOffset,
              '11px OcarlizSans, Arial, sans-serif', '#aebfd1', rows.textMaxWidth);
          }
        });
      }
      draw('SELECT A ROW IN WHATSAPP TO OPEN THE CATEGORY OR COPY A BOOK ID',
        footer.left, footer.hintBaseline,
        'bold 12px OcarlizSans, Arial, sans-serif', '#d9bf8f', footer.maxWidth);
      draw('OCARLIZ BOT  ·  FIZZO NOVEL  ·  PUBLIC BOOK DIRECTORY',
        footer.left, footer.brandBaseline,
        'bold 11px OcarlizSans, Arial, sans-serif', '#c5a875', footer.maxWidth);
    } else {
      draw(modeHeading, 625, 177, 'bold 22px OcarlizSans, Arial, sans-serif', '#f5d9a5', 850);
      draw(title, 625, 207, 'bold 18px OcarlizSans, Arial, sans-serif', '#fff8eb', 820);
      draw('BOOK ID  ' + bookId, 625, 232, 'bold 13px OcarlizSans, Arial, sans-serif', '#d9b878', 820);
      draw('PAGE ' + page + ' / ' + pageCount, 1390, 207,
        'bold 13px OcarlizSans, Arial, sans-serif', '#e8c98f', 170, 'right');
      items.forEach((item, index) => {
        const y = 225 + index * 90;
        const itemLabel = mode === 'catalog'
          ? 'BOOK ' + String(item.no || index + 1).padStart(2, '0') + '  ·  ' + String(item.title || 'Novel Fizzo')
          : 'CHAPTER ' + String(item.no || index + 1).padStart(2, '0') + '  ·  ' + String(item.title || 'Untitled chapter');
        const idLabel = (mode === 'catalog' ? 'BOOK ID  ' : 'ID  ') + String(item.itemId || '');
        draw(itemLabel, 665, y + 30, 'bold 17px OcarlizSans, Arial, sans-serif', '#fff7e9', 700);
        draw(idLabel, 665, y + 53, '13px OcarlizSans, Arial, sans-serif', '#d6bd91', 700);
      });
      draw(mode === 'copy' && items[0]?.itemId
        ? 'READY TO COPY  ·  ' + items[0].itemId
        : mode === 'action'
          ? 'CHOOSE READ IN FIZZO OR COPY BOOK / CHAPTER ID'
          : mode === 'open'
            ? 'OPEN THE OFFICIAL SHARE PAGE TO CONTINUE READING IN FIZZO'
            : 'SELECT A ROW IN WHATSAPP TO OPEN THE CHAPTER ACTIONS',
        625, 790, 'bold 13px OcarlizSans, Arial, sans-serif', '#d9bf8f', 850);
      draw('OCARLIZ BOT  ·  FIZZO NOVEL', 625, 850,
        'bold 12px OcarlizSans, Arial, sans-serif', '#c5a875', 880);
    }
    return canvas.toBuffer('image/png');
  }
  async menuBanner({ template = 'purple', menuGroups = [], total = 0, categoryCount = menuGroups.length }) {
    // The supplied PNG remains the full composition. Draw only live values
    // into the intentionally blank title, catalogue and category-tab zones.
    const allowed = new Set(['purple', 'red', 'green']);
    if (!allowed.has(template)) {
      throw new Error('Unknown official menu template: ' + String(template));
    }
    const file = path.join(ROOT, 'menu', 'templates', 'ocarliz-menu-' + template + '.png');
    let image;
    try {
      image = await loadImage(file);
    } catch {
      return null;
    }
    if (image.width !== 1536 || image.height !== 864) {
      throw new Error('Official menu template must be 1536x864: ' + file);
    }
    const canvas = createCanvas(1536, 864);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);

    // Theme colors match the three original user-provided PNG files.
    const themes = {
      purple: { accent: '#c99aff', glow: 'rgba(170,112,255,.22)', soft: '#e6c9ff' },
      red: { accent: '#ff9877', glow: 'rgba(255,112,86,.20)', soft: '#ffd0bb' },
      green: { accent: '#60e6b7', glow: 'rgba(60,220,165,.18)', soft: '#b2ffe2' }
    };
    const theme = themes[template];
    const W = 1536;
    const fit = (text, font, maxWidth) => {
      let output = String(text ?? '');
      ctx.font = font;
      while (output.length > 1 && ctx.measureText(output).width > maxWidth) {
        output = output.slice(0, -2) + '…';
      }
      return output;
    };
    const draw = (text, x, y, font, color, align = 'left', maxWidth = Infinity) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'alphabetic';
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 7;
      ctx.fillText(fit(text, font, maxWidth), x, y);
      ctx.restore();
    };

    // Main product identity: occupies the empty center strip between the
    // pre-printed architecture captions. The reference artwork remains intact.
    draw('OCARLIZ BOT', 497, 450, 'bold 76px OcarlizSans, Arial, sans-serif', '#f8fbff', 'left', 550);

    // Live command catalogue inside the outlined right panel.
    // The header and panel frame are already part of the original background.
    draw(String(Math.max(0, Number(total) || 0)) + ' COMMANDS', 1126, 410,
      'bold 28px OcarlizSans, Arial, sans-serif', '#f5f8ff', 'left', 315);
    draw(String(Math.max(0, Number(categoryCount) || 0)) + ' CATEGORIES',
      1126, 449, 'bold 16px OcarlizSans, Arial, sans-serif', theme.accent, 'left', 310);
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = .48;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1126, 462);
    ctx.lineTo(1435, 462);
    ctx.stroke();
    ctx.restore();
    draw('VISIBLE COMMANDS: ' + String(Math.max(0, Number(total) || 0)),
      1126, 486, '13px OcarlizSans, Arial, sans-serif', '#c3d2e2', 'left', 310);
    draw('TYPE /MENU OR /HELP TO INITIALIZE',
      1126, 519, '13px OcarlizSans, Arial, sans-serif', '#c3d2e2', 'left', 310);

    // Seven category tabs: sorted by real canonical-command count.
    // Centers and widths follow the seven blank capsules in the supplied PNG.
    const slots = [
      { center: 259, width: 126 },
      { center: 418, width: 142 },
      { center: 595, width: 160 },
      { center: 774, width: 142 },
      { center: 944, width: 142 },
      { center: 1123, width: 158 },
      { center: 1285, width: 110 }
    ];
    const topCategories = [...menuGroups]
      .sort((a, b) => (b.commands?.length || 0) - (a.commands?.length || 0))
      .slice(0, slots.length);
    topCategories.forEach((group, index) => {
      const slot = slots[index];
      const label = String(group.label || group.key || 'CATEGORY').toUpperCase();
      const preferred = label.length > 15 ? 11 : label.length > 11 ? 12 : 13;
      draw(label, slot.center, 757,
        'bold ' + preferred + 'px OcarlizSans, Arial, sans-serif',
        index === 0 ? theme.soft : '#d7e4f0',
        'center',
        slot.width
      );
    });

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

  async profileCard(profile) { return renderProfileCard(profile); }
  async listProfileSkins(type = null) { return listProfileSkins(type); }
  async resolveProfileSkin(type, selection = 1) { return resolveProfileSkin(type, selection); }
  async loadoutCard(payload) { return renderLoadoutCard(payload); }
  listProfileFonts() { return getProfileFonts(); }
  resolveProfileFont(value) { return normalizeFont(value); }

  async status({ name, level, rank = 'BRONZE', progress, xp, energy, coins, points, warnings, banned, banText, drop, mood, closeness, relationship }) {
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
        {kicker:'PROGRESSION',title:'Level & experience',lines:['Rank: '+rank,'Level: '+level,'XP: '+Number(xp||0).toLocaleString('id-ID'),'Progress: '+progress+'%'],progress},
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
          : '#'+row.rank+'  '+(row.name||row.id)+'  •  '+(row.rankName ? row.rankName+'  •  ' : '')+'Lv.'+row.level+'  •  '+row.xp+' XP  •  '+row.coins+' coins')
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

  async welcome({
    name, group, action, pictureUrl, jid = '', level = 1, rank = 'BRONZE',
    xp = 0, currentXp = 0, nextLevelXp = 100, progress = 0,
    totalMessages = 0, points = 0
  }) {
    // 16:9 reference template. All content coordinates scale from W/H.
    const W = 1536, H = 864;
    const { canvas, ctx } = await this.#base(W, H);
    const pxX = ratio => W * ratio;
    const pxY = ratio => H * ratio;
    const clamp01 = value => Math.max(0, Math.min(1, Number(value) / 100 || 0));
    const rounded = (x, y, w, h, r, fill, stroke = null, lineWidth = 1) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };
    const fitText = (value, maxWidth, font) => {
      let output = String(value ?? '—');
      ctx.font = font;
      if (ctx.measureText(output).width <= maxWidth) return output;
      while (output.length > 2 && ctx.measureText(output + '…').width > maxWidth) {
        output = output.slice(0, -1);
      }
      return output + '…';
    };
    const drawText = (value, x, y, {
      font = '20px OcarlizSans, sans-serif',
      color = '#f4f8ff',
      align = 'left',
      maxWidth = Infinity
    } = {}) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(fitText(value, maxWidth, font), x, y);
      ctx.restore();
    };

    // The SVG is the clean background asset; all member-specific content is drawn at runtime.
    try {
      const template = await loadImage(path.join(ROOT, 'welcome-template.svg'));
      ctx.drawImage(template, 0, 0, W, H);
    } catch {
      const fallback = ctx.createLinearGradient(0, 0, W, H);
      fallback.addColorStop(0, '#050b18');
      fallback.addColorStop(1, '#102b45');
      ctx.fillStyle = fallback;
      ctx.fillRect(0, 0, W, H);
    }

    // Brand signature and title.
    ctx.save();
    ctx.translate(pxX(.30), pxY(.205));
    ctx.strokeStyle = '#55e1ed';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 7, Math.PI / 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 7, -Math.PI / 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#a2f7ff';
    ctx.fill();
    ctx.restore();
    drawText('OCARLIZ BOT / COMMUNITY SYSTEM', pxX(.33), pxY(.22), {
      font: 'bold 22px OcarlizSans, sans-serif', color: '#65dce9', maxWidth: pxX(.42)
    });
    drawText(action === 'add' ? 'NEW MEMBER ARRIVED' : 'MEMBER DEPARTED',
      pxX(.30), pxY(.303), {
        font: 'bold 47px OcarlizSans, sans-serif', color: '#f7fbff', maxWidth: pxX(.48)
      });

    // Circular avatar, clipped to the reference ring. Use initials if no photo is available.
    const avX = pxX(.16);
    const avY = pxY(.37);
    const avR = pxY(.125);
    let avatarLoaded = false;
    if (pictureUrl) {
      try {
        const avatar = await loadImage(pictureUrl);
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        const side = Math.min(avatar.width, avatar.height);
        const sx = (avatar.width - side) / 2;
        const sy = (avatar.height - side) / 2;
        ctx.drawImage(avatar, sx, sy, side, side, avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
        avatarLoaded = true;
      } catch {}
    }
    if (!avatarLoaded) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.clip();
      const fallback = ctx.createLinearGradient(avX - avR, avY - avR, avX + avR, avY + avR);
      fallback.addColorStop(0, '#101c32');
      fallback.addColorStop(1, '#17152d');
      ctx.fillStyle = fallback;
      ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
      const initials = String(name || 'U').trim().split(/\\s+/).slice(0, 2)
        .map(part => part[0] || '').join('').toUpperCase() || 'U';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 88px OcarlizSans, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(initials, avX, avY + 4);
      ctx.restore();
    }

    // Member identity block. Baselines follow the supplied proportional coordinate guide.
    const left = pxX(.30);
    const groupText = String(group || 'WhatsApp Community');
    rounded(left, pxY(.307), Math.min(pxX(.27), Math.max(220, groupText.length * 11 + 34)),
      pxY(.047), 22, 'rgba(19,53,76,.76)', 'rgba(110,206,237,.34)', 1.5);
    drawText(groupText, left + 18, pxY(.34), {
      font: '20px OcarlizSans, sans-serif', color: '#8bdcf1', maxWidth: pxX(.25) - 20
    });
    drawText(name || 'Anggota', left, pxY(.43), {
      font: 'bold 52px OcarlizSans, sans-serif', color: '#ffffff', maxWidth: pxX(.34)
    });
    drawText('PHONE JID: ' + (jid || 'Nomor tidak tersedia'), left, pxY(.49), {
      font: '21px OcarlizSans, sans-serif', color: '#a9bdce', maxWidth: pxX(.36)
    });
    const status = action === 'add' ? 'WELCOME / ACTIVE' : 'LEFT THE COMMUNITY';
    ctx.save();
    ctx.font = 'bold 19px OcarlizSans, sans-serif';
    const badgeW = Math.min(pxX(.25), ctx.measureText(status).width + 42);
    ctx.restore();
    const badgeY = pxY(.542);
    rounded(left, badgeY - 30, badgeW, 42, 21,
      'rgba(24,61,83,.78)', 'rgba(105,220,237,.78)', 2);
    drawText(status, left + badgeW / 2, badgeY - 3, {
      font: 'bold 18px OcarlizSans, sans-serif', color: '#9ceafa', align: 'center', maxWidth: badgeW - 24
    });

    // Player progression panel: left/right anchors and bar width are proportional to W.
    const progressPct = Math.max(0, Math.min(100, Number(progress) || 0));
    const levelX = pxX(.70);
    const rightX = pxX(.92);
    drawText('LEVEL ' + level, levelX, pxY(.382), {
      font: 'bold 37px OcarlizSans, sans-serif', color: '#f5fbff', maxWidth: pxX(.16)
    });
    drawText('RANK ' + String(rank || 'BRONZE').toUpperCase(), rightX, pxY(.382), {
      font: 'bold 26px OcarlizSans, sans-serif', color: '#d49a70', align: 'right', maxWidth: pxX(.19)
    });
    drawText(Number(currentXp).toLocaleString('id-ID') + ' / ' +
      Number(nextLevelXp).toLocaleString('id-ID') + ' XP', levelX, pxY(.451), {
        font: 'bold 22px OcarlizSans, sans-serif', color: '#f0f7fc', maxWidth: pxX(.16)
      });
    drawText(progressPct.toFixed(1) + '% PROGRESS', rightX, pxY(.451), {
      font: '19px OcarlizSans, sans-serif', color: '#b2c7d5', align: 'right', maxWidth: pxX(.18)
    });
    const barX = pxX(.70);
    const barY = pxY(.47);
    const barMaxW = pxX(.22);
    const barH = pxY(.015);
    rounded(barX, barY, barMaxW, barH, barH / 2, 'rgba(4,20,35,.72)', 'rgba(145,195,215,.42)', 1);
    const fillW = Math.max(0, (barMaxW - 8) * clamp01(progressPct));
    if (fillW > 0) {
      const barGradient = ctx.createLinearGradient(barX, 0, barX + barMaxW, 0);
      barGradient.addColorStop(0, '#42b9ee');
      barGradient.addColorStop(1, '#63f0e5');
      rounded(barX + 4, barY + 4, fillW, Math.max(2, barH - 8), 6, barGradient);
    }

    // Five bottom statistic tiles; values are center-aligned on the same baseline.
    const stats = [
      { label: 'LEVEL', value: String(level), color: '#ffffff' },
      { label: 'RANK', value: String(rank || 'BRONZE').toUpperCase(), color: '#d69a72' },
      { label: 'TOTAL XP', value: Number(xp).toLocaleString('id-ID'), color: '#ffffff' },
      { label: 'MESSAGES', value: Number(totalMessages).toLocaleString('id-ID'), color: '#ffffff' },
      { label: 'POINTS', value: Number(points).toLocaleString('id-ID'), color: '#ffffff' }
    ];
    const statY = pxY(.80);
    stats.forEach((item, index) => {
      const centerX = pxX([.14, .32, .50, .68, .86][index]);
      drawText(item.value, centerX, statY, {
        font: item.label === 'RANK' ? 'bold 40px OcarlizSans, sans-serif' : 'bold 43px OcarlizSans, sans-serif',
        color: item.color,
        align: 'center',
        maxWidth: pxX(.15)
      });
    });

    // Tiny photo fallback disclosure, placed unobtrusively without changing the template hierarchy.
    if (!avatarLoaded) {
      drawText('DEFAULT AVATAR', pxX(.16), pxY(.565), {
        font: '12px OcarlizSans, sans-serif', color: 'rgba(174,211,230,.78)', align: 'center', maxWidth: pxX(.16)
      });
    }
    return canvas.toBuffer('image/png');
  }
  async leave({
    name, group, pictureUrl, jid = '', level = 1, rank = 'BRONZE',
    xp = 0, totalMessages = 0, points = 0
  }) {
    // Dedicated 16:9 farewell renderer. It intentionally does not load welcome-template.svg.
    const W = 1280, H = 720;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const pxX = ratio => W * ratio;
    const pxY = ratio => H * ratio;
    const rounded = (x, y, w, h, r, fill, stroke = null, lineWidth = 1) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };
    const fitText = (value, maxWidth, font) => {
      let output = String(value ?? '—');
      ctx.font = font;
      if (ctx.measureText(output).width <= maxWidth) return output;
      while (output.length > 2 && ctx.measureText(output + '…').width > maxWidth) {
        output = output.slice(0, -1);
      }
      return output + '…';
    };
    const drawText = (value, x, y, {
      font = '20px OcarlizSans, sans-serif',
      color = '#f4f0ee',
      align = 'left',
      maxWidth = Infinity
    } = {}) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(fitText(value, maxWidth, font), x, y);
      ctx.restore();
    };

    // Dedicated warm burgundy / copper leave-card asset.
    try {
      const template = await loadImage(path.join(ROOT, 'leave-template.svg'));
      ctx.drawImage(template, 0, 0, W, H);
    } catch (error) {
      const fallback = ctx.createLinearGradient(0, 0, W, H);
      fallback.addColorStop(0, '#10070d');
      fallback.addColorStop(1, '#35130f');
      ctx.fillStyle = fallback;
      ctx.fillRect(0, 0, W, H);
      this.logger?.warn?.({ err: error }, 'Leave template asset unavailable; using fallback background');
    }

    // Avatar placement from the supplied leave-card coordinate guide.
    const avX = pxX(.305);
    const avY = pxY(.45);
    const avR = pxY(.115);
    let avatarLoaded = false;
    if (pictureUrl) {
      try {
        const avatar = await loadImage(pictureUrl);
        const side = Math.min(avatar.width, avatar.height);
        const sx = (avatar.width - side) / 2;
        const sy = (avatar.height - side) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        // Slightly muted color treatment makes the farewell card visually distinct.
        ctx.filter = 'grayscale(.58) saturate(.68) brightness(.86)';
        ctx.drawImage(avatar, sx, sy, side, side, avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
        avatarLoaded = true;
      } catch {
        // Private/expired profile photos fall back to a monogram avatar.
      }
    }
    if (!avatarLoaded) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avR, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      const avatarBg = ctx.createLinearGradient(avX - avR, avY - avR, avX + avR, avY + avR);
      avatarBg.addColorStop(0, '#281117');
      avatarBg.addColorStop(1, '#10090d');
      ctx.fillStyle = avatarBg;
      ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
      const initials = String(name || 'U').trim().split(/\\s+/).slice(0, 2)
        .map(part => part[0] || '').join('').toUpperCase() || 'U';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 54px OcarlizSans, sans-serif';
      ctx.fillStyle = '#f2b79a';
      ctx.fillText(initials, avX, avY + 2);
      ctx.restore();
    }

    // Member identity: x/y anchors follow the user-supplied proportional formulas.
    const identityX = pxX(.42);
    drawText(name || 'Anggota', identityX, pxY(.41), {
      font: 'bold 40px OcarlizSans, sans-serif',
      color: '#fffaf8',
      maxWidth: pxX(.39)
    });
    drawText('PHONE JID: ' + (jid || 'Nomor tidak tersedia'), identityX, pxY(.465), {
      font: '18px OcarlizSans, sans-serif',
      color: '#e2c9c5',
      maxWidth: pxX(.42)
    });

    const status = 'DEPARTED / INACTIVE';
    const statusFont = 'bold 17px OcarlizSans, sans-serif';
    ctx.font = statusFont;
    const badgeW = Math.min(pxX(.31), ctx.measureText(status).width + 34);
    const badgeH = pxY(.044);
    const badgeY = pxY(.515);
    rounded(identityX, badgeY - badgeH + 5, badgeW, badgeH, badgeH / 2,
      'rgba(112,44,48,.42)', 'rgba(238,139,117,.72)', 1.5);
    drawText(status, identityX + badgeW / 2, badgeY, {
      font: statusFont,
      color: '#f3a58d',
      align: 'center',
      maxWidth: badgeW - 18
    });

    // Final member record values are center-aligned at the supplied shared baseline.
    const stats = [
      { value: 'LEVEL ' + String(level), color: '#fffaf8' },
      { value: String(rank || 'BRONZE').toUpperCase(), color: '#e8a06f' },
      { value: Number(xp).toLocaleString('id-ID'), color: '#fffaf8' },
      { value: Number(totalMessages).toLocaleString('id-ID'), color: '#fffaf8' },
      { value: Number(points).toLocaleString('id-ID'), color: '#fffaf8' }
    ];
    const statsY = pxY(.815);
    const centers = [.245, .372, .5, .628, .755];
    stats.forEach((item, index) => {
      drawText(item.value, pxX(centers[index]), statsY, {
        font: index < 2 ? 'bold 22px OcarlizSans, sans-serif' : 'bold 27px OcarlizSans, sans-serif',
        color: item.color,
        align: 'center',
        maxWidth: pxX(.115)
      });
    });

    return canvas.toBuffer('image/png');
  }

  async groupCommandCard({ mode = 'info', title = 'GROUP OPERATIONS', groupName = 'WhatsApp Group', memberCount = 0, detail = '' } = {}) {
    const width = 1600, height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try {
      const background = await loadImage(GROUP_TOOLS_SHELL);
      ctx.drawImage(background, 0, 0, width, height);
    } catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#071526');
      gradient.addColorStop(1, '#151b34');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }
    try {
      const icons = await loadImage(GROUP_TOOLS_ELEMENTS);
      ctx.drawImage(icons, 1000, 255, 460, 82);
    } catch {
      // The vector icon atlas is optional; the main SVG shell remains usable.
    }
    const clean = value => String(value ?? '').replace(/[\\r\\n]+/g, ' ').trim();
    const fit = (value, font, maxWidth) => {
      let output = clean(value);
      ctx.font = font;
      while (output.length > 1 && ctx.measureText(output).width > maxWidth) {
        output = output.slice(0, -2).trimEnd() + '…';
      }
      return output;
    };
    const draw = (value, x, y, font, color, maxWidth = 1100) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(0,0,0,.4)';
      ctx.shadowBlur = 6;
      ctx.fillText(fit(value, font, maxWidth), x, y);
      ctx.restore();
    };
    const palette = mode === 'error' || mode === 'warning'
      ? '#fbbf75'
      : mode === 'success'
        ? '#5eead4'
        : '#7dd3fc';
    draw('OCARLIZ BOT  /  GROUP MANAGEMENT', 116, 132,
      'bold 22px OcarlizSans, Arial, sans-serif', '#5eead4', 760);
    draw(String(title).toUpperCase(), 116, 285,
      'bold 52px OcarlizSans, Arial, sans-serif', '#f5fbff', 820);
    draw('GROUP  ·  ' + clean(groupName), 116, 350,
      'bold 23px OcarlizSans, Arial, sans-serif', '#d8eafa', 780);
    draw('PARTICIPANTS  ·  ' + Number(memberCount || 0).toLocaleString('id-ID'),
      116, 398, 'bold 19px OcarlizSans, Arial, sans-serif', '#8fb5cf', 760);
    ctx.save();
    ctx.fillStyle = palette;
    ctx.globalAlpha = .14;
    ctx.beginPath();
    ctx.roundRect(116, 455, 710, 86, 18);
    ctx.fill();
    ctx.strokeStyle = palette;
    ctx.globalAlpha = .55;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    draw(clean(detail || mode).toUpperCase(), 148, 510,
      'bold 22px OcarlizSans, Arial, sans-serif', palette, 650);
    draw('MEMBERSHIP  ·  ADMIN ROLES  ·  INVITE SECURITY  ·  PRIVATE DELIVERY',
      116, 626, 'bold 17px OcarlizSans, Arial, sans-serif', '#b7d1e4', 1190);
    draw('Use the highlighted WhatsApp action list to open the supported group commands.',
      116, 672, '17px OcarlizSans, Arial, sans-serif', '#88a9c2', 1190);
    draw('OCARLIZ BOT  ·  GROUP OPERATIONS  ·  ACTIONS REQUIRE VERIFIED GROUP PERMISSIONS',
      116, 820, 'bold 15px OcarlizSans, Arial, sans-serif', '#a9c9dc', 1360);
    return canvas.toBuffer('image/png');
  }

  async itemDrop({item,group,rarity,expiresAt}) {
    const width=1920,height=1080,canvas=createCanvas(width,height),ctx=canvas.getContext('2d');
    const bgPath=existsSync(ITEM_DROP_BACKGROUND_PNG)?ITEM_DROP_BACKGROUND_PNG:ITEM_DROP_BACKGROUND_SVG;
    try{const bg=await loadImage(bgPath);ctx.drawImage(bg,0,0,width,height);}catch{const g=ctx.createLinearGradient(0,0,width,height);g.addColorStop(0,'#06112c');g.addColorStop(1,'#1e123e');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);}
    const record=item&&typeof item==='object'?item:{name:String(item||'Unknown Item'),rarity:rarity||'common',points:1};
    const rarityColor=/^#[0-9a-f]{6}$/i.test(String(record.rarityColor||''))?record.rarityColor:'#75cfff';
    const fit=(value,x,y,font,fill,maxWidth,align='left')=>{let text=String(value??'—');ctx.save();ctx.font=font;while(text.length>4&&ctx.measureText(text).width>maxWidth)text=text.slice(0,-2)+'…';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=fill;ctx.shadowColor='rgba(4,7,20,.85)';ctx.shadowBlur=8;ctx.fillText(text,x,y);ctx.restore();};
    const iconId=record.itemId||record.id;
    const safeId=/^[a-z0-9_-]{1,48}$/i.test(String(iconId||''))?String(iconId):'';
    const spritePath=path.join(ROOT,'item-drop','item-icons.svg');
    let iconDrawn=false;
    if(safeId&&existsSync(spritePath)){
      try{
        const sprite=readFileSync(spritePath,'utf8');
        const symbolStart=sprite.indexOf('<symbol id="'+safeId+'"');
        const symbolEnd=symbolStart>=0?sprite.indexOf('</symbol>',symbolStart):-1;
        if(symbolStart>=0&&symbolEnd>symbolStart){
          const inner=sprite.slice(sprite.indexOf('>',symbolStart)+1,symbolEnd);
          const icon=await loadImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'+inner+'</svg>'));
          ctx.drawImage(icon,790,248,340,340);iconDrawn=true;
        }
      }catch(error){this.logger?.warn?.({err:error,itemId:safeId},'Item Drop SVG symbol could not be rendered');}
    }
    const pngPath=safeId?path.join(ROOT,'item-drop','icons',safeId+'.png'):'';
    if(!iconDrawn&&pngPath&&existsSync(pngPath)){try{const icon=await loadImage(pngPath);ctx.drawImage(icon,790,248,340,340);iconDrawn=true;}catch{}}
    if(!iconDrawn)drawItemDropIcon(ctx,record,790,248,340);
    fit('OCARLIZ BOT  ·  ITEM DROP',960,92,'bold 42px OcarlizSans, sans-serif','#fff0c4',1180,'center');
    fit(String(group||'Group Drop').toUpperCase(),960,153,'bold 16px OcarlizSans, sans-serif','#a9c9ec',1100,'center');
    const buff=record.buff&&typeof record.buff==='object'?record.buff:{};
    fit(String(record.name||'Unknown Item'),960,812,'bold 32px OcarlizSans, sans-serif','#ffffff',470,'center');
    fit(String(record.rarityLabel||record.rarity||rarity||'common').toUpperCase(),960,870,'bold 21px OcarlizSans, sans-serif',rarityColor,430,'center');
    fit('BUFF / EFEK KLAIM',106,824,'bold 17px OcarlizSans, sans-serif','#9edcff',480);
    fit(buff.description||'Tidak ada bonus klaim tambahan',106,870,'18px OcarlizSans, sans-serif','#f0f6ff',480);
    fit('REWARD DASAR',1306,824,'bold 17px OcarlizSans, sans-serif','#ffdb8a',480);
    fit(Math.max(0,Number(record.points)||0)+' POIN',1306,870,'bold 28px OcarlizSans, sans-serif','#ffffff',470);
    const deadline=Number(expiresAt||record.expiresAt)>0?new Date(Number(expiresAt||record.expiresAt)).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'}):'—';
    fit('Gunakan .claim sebelum '+deadline,960,991,'bold 27px OcarlizSans, sans-serif','#fff0c2',1320,'center');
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

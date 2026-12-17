import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const BANNER = path.join(ROOT, 'ocarliz-banner.png');
const LOGO = path.join(ROOT, 'ocarliz-logo.svg');\nconst FONT_REGULAR = path.join(ROOT, 'fonts', 'OcarlizSans-Regular.ttf');\nconst FONT_BOLD = path.join(ROOT, 'fonts', 'OcarlizSans-Bold.ttf');\nif (existsSync(FONT_REGULAR)) GlobalFonts.registerFromPath(FONT_REGULAR, 'OcarlizSans');\nif (existsSync(FONT_BOLD)) GlobalFonts.registerFromPath(FONT_BOLD, 'OcarlizSans');\nconst CANVAS_FONT = 'OcarlizSans, OcarlizSans, sans-serif';

export class CanvasService {
  async #base(width = 1280, height = 720) {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(BANNER); ctx.drawImage(bg, 0, 0, width, height); }
    catch { const gradient = ctx.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, '#06142c'); gradient.addColorStop(1, '#15103a'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height); }
    ctx.fillStyle = 'rgba(3, 9, 26, 0.26)'; ctx.fillRect(0, 0, width, height);
    return { canvas, ctx };
  }
  async menu({ name, owner = 'Arifi Razzaq', level = 1, progress = 0, weather, menuGroups = [], total = 0, categoryCount = menuGroups.length, time, status = 'ONLINE', energy = 100, xp = 0, coins = 0, points = 0, rank = 'BRONZE', warnings = 0, uptime = '—' }) {
    const width = 1600, height = 900;
    const { canvas, ctx } = await this.#base(width, height);
    const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, Number(value) || 0));
    const round = (x,y,w,h,r,fill,stroke='rgba(99,190,255,.28)') => {
      ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fillStyle=fill; ctx.fill();
      if (stroke) { ctx.lineWidth=2; ctx.strokeStyle=stroke; ctx.stroke(); }
    };
    const text = (value,x,y,font='20px OcarlizSans, sans-serif',color='#eaf6ff',maxWidth=Infinity) => {
      ctx.font=font; ctx.fillStyle=color;
      let out=String(value ?? '—');
      while(out.length>4 && ctx.measureText(out).width>maxWidth) out=out.slice(0,-2)+'…';
      ctx.fillText(out,x,y);
    };
    ctx.save();
    const shade=ctx.createLinearGradient(0,0,width,height);
    shade.addColorStop(0,'rgba(2,10,28,.76)'); shade.addColorStop(.55,'rgba(3,13,35,.58)'); shade.addColorStop(1,'rgba(4,8,29,.82)');
    ctx.fillStyle=shade; ctx.fillRect(0,0,width,height);
    // Fine technical grid and restrained orbital accents.
    ctx.strokeStyle='rgba(72,170,255,.075)'; ctx.lineWidth=1;
    for(let x=0;x<width;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();}
    for(let y=0;y<height;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    ctx.globalAlpha=.28; ctx.strokeStyle='#21bfff'; ctx.lineWidth=3;
    for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(1390,165,145+i*28,62+i*22,-.45,0,Math.PI*2);ctx.stroke();}
    ctx.globalAlpha=1;
    // Header.
    round(42,34,1516,188,28,'rgba(4,15,37,.94)','rgba(73,190,255,.62)');
    try { const logo=await loadImage(LOGO); ctx.drawImage(logo,72,68,112,112); } catch {}
    text('WHATSAPP AUTOMATION PLATFORM',220,82,'bold 19px OcarlizSans, sans-serif','#61d7ff');
    text('OCARLIZ BOT',216,145,'bold 58px OcarlizSans, sans-serif','#ffffff');
    text(`by ${owner}  •  Welcome, ${name}`,220,188,'23px OcarlizSans, sans-serif','#b8d5ef',560);
    text(`LEVEL ${level}  /  ${rank}`,875,82,'bold 23px OcarlizSans, sans-serif','#8fe5ff');
    round(875,103,600,14,7,'rgba(255,255,255,.15)',null);
    round(875,103,600*clamp(progress)/100,14,7,'#32caff',null);
    text(`XP ${Number(xp).toLocaleString('en-US')}  •  ${Math.round(clamp(progress))}% TO NEXT LEVEL`,875,151,'17px OcarlizSans, sans-serif','#c6e7fa');
    text(`● ${status}   •   ${total} COMMANDS   •   ${categoryCount} CATEGORIES`,875,190,'bold 17px OcarlizSans, sans-serif','#a9e7ff');
    // Compact player status rail.
    const stats=[['ENERGY',clamp(energy).toFixed(1)+'%','#35d5c2'],['TOTAL XP',Number(xp).toLocaleString('en-US'),'#42c9ff'],['COINS',Number(coins).toLocaleString('en-US'),'#f6c96b'],['POINTS',Number(points).toLocaleString('en-US'),'#a78bfa'],['WARNINGS',String(warnings)+'/5','#ff879b']];
    const sx=60, sy=252, sw=284, sh=92, sg=17;
    stats.forEach((item,i)=>{const x=sx+i*(sw+sg);round(x,sy,sw,sh,17,'rgba(6,22,48,.91)','rgba(85,177,245,.32)');text(item[0],x+18,sy+29,'bold 13px OcarlizSans, sans-serif','#91aecb');text(item[1],x+18,sy+68,'bold 27px OcarlizSans, sans-serif',item[2],sw-34);});
    // Command categories, adaptive rows and full readable command list.
    text('COMMAND DIRECTORY',60,402,'bold 27px OcarlizSans, sans-serif','#ffffff');
    text('Pilih kategori, lalu gunakan .help nama-command untuk dokumentasi lengkap.',62,431,'17px OcarlizSans, sans-serif','#a7c6e2');
    const groups=menuGroups.slice(0,6), cols=3, gapX=18, gapY=14, cardW=480, cardH=196, gridX=60, gridY=455;
    groups.forEach((group,index)=>{
      const col=index%cols,row=Math.floor(index/cols),x=gridX+col*(cardW+gapX),y=gridY+row*(cardH+gapY);
      round(x,y,cardW,cardH,19,'rgba(4,16,39,.94)','rgba(83,176,246,.38)');
      text(`${group.icon||'◈'}  ${group.label}`,x+22,y+38,'bold 21px OcarlizSans, sans-serif','#70dcff',cardW-44);
      ctx.fillStyle='rgba(103,194,255,.3)';ctx.fillRect(x+22,y+54,cardW-44,2);
      const commands=group.commands||[];
      const lineCount=Math.min(commands.length,5);
      const colCount=lineCount>3?2:1;
      const perCol=Math.ceil(lineCount/colCount);
      commands.slice(0,10).forEach((command,i)=>{
        const column=colCount===2?Math.floor(i/perCol):0,rowIndex=i%perCol;
        text('›',x+24+column*220,y+82+rowIndex*22,'bold 19px OcarlizSans, sans-serif','#48d0ff');
        text(command,x+47+column*220,y+87+rowIndex*27,'17px OcarlizSans, sans-serif','#e8f5ff',195);
      });
      if(commands.length>10) text(`+${commands.length-10} MORE`,x+22,y+182,'bold 12px OcarlizSans, sans-serif','#8caecc');
      else text(`${commands.length} COMMANDS`,x+cardW-142,y+174,'bold 11px OcarlizSans, sans-serif','#7398b8');
    });
    // Footer telemetry.
    text(`WEATHER  ${weather||'Unavailable'}`,60,884,'16px OcarlizSans, sans-serif','#a9cce7',520);
    text(`UPTIME  ${uptime}`,640,884,'16px OcarlizSans, sans-serif','#a9cce7',300);
    ctx.textAlign='right';text(`${time||''}  •  OCARLIZ BOT  •  SYSTEM READY`,1540,884,'16px OcarlizSans, sans-serif','#a9cce7',650);
    ctx.restore();
    return canvas.toBuffer('image/png');
  }
  async profile({ name, level, progress, closeness, mood, energy, coins, points }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 46px OcarlizSans, sans-serif'; ctx.fillText('USER PROFILE', 70, 100);
    ctx.fillStyle = '#9edcff'; ctx.font = '30px OcarlizSans, sans-serif'; ctx.fillText(String(name).slice(0, 34), 70, 160);
    const rows = [`LEVEL ${level}  •  XP PROGRESS ${progress}%`, `AI CLOSENESS ${closeness}  •  RELATIONSHIP ${Math.floor(closeness / 100) + 1}`, `MOOD ${String(mood).toUpperCase()}  •  ENERGY ${energy}%`, `COINS ${coins}  •  POINTS ${points}`];
    ctx.fillStyle = '#edf7ff'; ctx.font = '28px OcarlizSans, sans-serif';
    rows.forEach((row, i) => ctx.fillText(row, 72, 270 + i * 80));
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(72, 600, 650, 22);
    ctx.fillStyle = '#28c5ff'; ctx.fillRect(72, 600, 650 * Math.max(0, Math.min(100, progress)) / 100, 22);
    return canvas.toBuffer('image/png');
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

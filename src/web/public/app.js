const $ = selector => document.querySelector(selector);
const fmtBytes = value => { if (!Number.isFinite(value)) return '—'; const units=['B','KB','MB','GB','TB']; let i=0; while(value>=1024&&i<units.length-1){value/=1024;i++;} return `${value.toFixed(i?1:0)} ${units[i]}`; };
const fmtTime = value => value ? new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}) : '—';
let commands = [];

async function getJson(url) { const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }
function metric(label,value,hint){return `<article class="metric"><div class="label">${label}</div><div class="value">${value}</div><div class="hint">${hint}</div></article>`;}
function row(label,value){const el=document.createElement('div');el.className='data-row';const a=document.createElement('span');a.textContent=label;const b=document.createElement('b');b.textContent=value;el.append(a,b);return el;}
async function loadDashboard(){
  try{
    const data=await getJson('/api/dashboard'); const s=data.system;
    $('#connection').textContent='SYSTEM ONLINE'; $('#connection').style.color='#69e3bd';
    $('#metrics').innerHTML=[metric('CPU LOAD',`${s.cpu.usagePercent}%`,`${s.cpu.cores} cores`),metric('SYSTEM RAM',`${s.ram.usagePercent}%`,`${fmtBytes(s.ram.used)} / ${fmtBytes(s.ram.total)}`),metric('BOT RUNTIME',s.bot.uptime,`PID ${s.bot.pid}`),metric('ACTIVE WORKERS',`${s.workers.busy}/${s.workers.threads}`,`${s.workers.queued} queued`)].join('');
    const runtime=$('#runtime');runtime.replaceChildren();[['Platform',s.bot.platform],['Node.js',s.bot.node],['Architecture',s.bot.arch],['Started',fmtTime(s.bot.startedAt)],['Timezone',s.clock.timezone],['Local time',s.clock.formatted],['Process RSS',fmtBytes(s.ram.processRss)],['Heap',`${fmtBytes(s.ram.heapUsed)} / ${fmtBytes(s.ram.heapTotal)}`],['Database namespaces',s.db.length]].forEach(x=>runtime.append(row(...x)));
    const w=data.weather;const temp=document.createElement('div');temp.className='weather-temp';temp.textContent=`${w.temperature??'—'}°C`;const summary=document.createElement('p');summary.textContent=`${w.location||'Configured location'} · Feels like ${w.feelsLike??'—'}°C`;const weatherRows=document.createElement('div');weatherRows.className='data-list';$('#weather').replaceChildren(temp,summary,weatherRows);
    const weatherList=$('#weather .data-list');[['Humidity',`${w.humidity??'—'}%`],['Precipitation',`${w.precipitation??'—'} mm`],['Wind',`${w.windSpeed??'—'} km/h`],['Data time',w.time||'—']].forEach(x=>weatherList.append(row(...x)));
    const workers=$('#workers');workers.replaceChildren();[['Threads',s.workers.threads],['Busy',s.workers.busy],['Queue',s.workers.queued],['Groups cached',data.cache.entries],['Group cache hit rate',`${data.cache.hitRate}%`]].forEach(x=>workers.append(row(...x)));
    const ai=$('#ai');ai.replaceChildren();
    ai.append(row('Active provider',String(data.ai.active||data.ai.provider||'offline').toUpperCase()));
    ai.append(row('Fallback order',(data.ai.fallbackOrder||['ollama','tgpt','gemini']).join(' → ')));
    for(const [name,provider] of Object.entries(data.ai.providers||{})){
      ai.append(row(name.toUpperCase(),provider.available?'ONLINE':'OFFLINE'));
      if(provider.model)ai.append(row(name+' model',provider.model));
      if(provider.error)ai.append(row(name+' detail',provider.error));
      if(provider.models?.length)ai.append(row('Local models',provider.models.join(', ')));
    }
  }catch(error){$('#connection').textContent='API OFFLINE';$('#metrics').textContent='Dashboard data is temporarily unavailable. Please refresh in a moment.';}
}
function renderCommands(filter=''){
  const root=$('#command-groups');root.replaceChildren();
  const visible=commands.filter(c=>`${c.name} ${c.category} ${c.description}`.toLowerCase().includes(filter.toLowerCase()));
  const categories=[...new Set(visible.map(c=>c.category))].sort();
  for(const category of categories){
    const section=document.createElement('section');section.className='command-category';const heading=document.createElement('h3');heading.textContent=category;section.append(heading);
    const grid=document.createElement('div');grid.className='command-grid';
    for(const command of visible.filter(c=>c.category===category)){
      const card=document.createElement('article');card.className='command-card';const name=document.createElement('h4');name.textContent=`.${command.name}`;const desc=document.createElement('p');desc.textContent=command.description;const foot=document.createElement('div');foot.className='card-foot';const usage=document.createElement('span');usage.className='usage';usage.textContent=command.usage||'No query';const button=document.createElement('a');button.className='btn small-btn';button.textContent='Open preview';button.href=`/commands/${encodeURIComponent(command.name)}`;foot.append(usage,button);card.append(name,desc,foot);grid.append(card);
    }
    section.append(grid);root.append(section);
  }
  if(!visible.length){const p=document.createElement('p');p.className='muted';p.textContent='No commands found.';root.append(p);}
}
async function showCommand(name){ location.href = `/commands/${encodeURIComponent(name)}`; }
async function renderCommandPage(name){
  document.body.classList.add('command-detail-mode');
  const main=$('main');
  main.replaceChildren();
  const page=document.createElement('section');page.id='command-page';page.className='command-page section';
  const loading=document.createElement('p');loading.className='muted';loading.textContent='Loading command specification…';page.append(loading);main.append(page);
  try{
    const c=await getJson(`/api/commands/${encodeURIComponent(name)}`);
    document.title=`.${c.name} — Ocarliz BOT Command Center`;
    const back=document.createElement('a');back.className='btn btn-ghost';back.href='/#commands';back.textContent='← Back to command directory';
    const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='OCARLIZ BOT / COMMAND SPECIFICATION';
    const heading=document.createElement('h1');heading.textContent='.'+c.name;
    const description=document.createElement('p');description.className='command-lead';description.textContent=c.description;
    const header=document.createElement('div');header.className='command-detail-header';header.append(back,eyebrow,heading,description);
    const meta=document.createElement('div');meta.className='command-meta-grid';
    const access=[c.ownerOnly?'Owner only':null,c.groupOnly?'Group chat only':null,c.adminOnly?'Group admin required':null].filter(Boolean);
    const metaItems=[['Category',c.category],['Access',access.join(' · ')||'All users'],['Cooldown',c.cooldown==null?'Dynamic policy':c.cooldown+' seconds'],['Complexity',String(c.complexity||1)+'/5'],['Aliases',(c.aliases||[]).join(', ')||'None'],['Capabilities',(c.capabilities||[]).join(' · ')||'Basic'] ,['Energy',c.freeEnergy?'No energy cost':'Policy-based']];
    for(const [label,value] of metaItems){const card=document.createElement('article');card.className='command-meta-card';const l=document.createElement('span');l.textContent=label;const v=document.createElement('b');v.textContent=value;card.append(l,v);meta.append(card);}
    const usage=document.createElement('article');usage.className='command-spec-panel';const uh=document.createElement('h2');uh.textContent='Usage & syntax';const code=document.createElement('pre');code.className='command-code';const prefix='.';code.textContent=prefix+c.name+(c.usage?' '+c.usage:'');const copy=document.createElement('button');copy.className='btn btn-primary';copy.textContent='Copy command syntax';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code.textContent);copy.textContent='Copied';}catch{copy.textContent='Select syntax to copy';}});const hint=document.createElement('p');hint.className='muted';hint.textContent='Jalankan perintah ini di WhatsApp. Argumen dalam tanda <> wajib diisi; argumen dalam tanda [] bersifat opsional.';usage.append(uh,code,copy,hint);
    const guide=document.createElement('article');guide.className='command-spec-panel';const gh=document.createElement('h2');gh.textContent='How it works';const steps=document.createElement('ol');['Buka chat WhatsApp dengan Ocarliz BOT.','Ketik sintaks di atas menggunakan prefix yang aktif.','Ikuti respons bot dan tombol interaktif jika tersedia.'].forEach(t=>{const li=document.createElement('li');li.textContent=t;steps.append(li);});guide.append(gh,steps);
    const note=document.createElement('p');note.className='command-detail-note';note.textContent='Preview ini menjelaskan kontrak command berdasarkan metadata plugin aktif. Ketersediaan fitur tetap mengikuti mode bot, izin chat, kondisi grup, dan kebijakan runtime.';
    page.replaceChildren(header,meta,usage,guide,note);
  }catch(error){
    const title=document.createElement('h1');title.textContent='Command tidak tersedia';
    const message=document.createElement('p');message.className='muted';message.textContent='Command ini tidak ditemukan, disembunyikan, atau tidak dapat diakses melalui direktori publik.';
    const back=document.createElement('a');back.className='btn btn-primary';back.href='/#commands';back.textContent='Kembali ke directory';
    page.replaceChildren(title,message,back);
  }
}

async function renderGamePage(gameId,token){
  document.body.classList.add('command-detail-mode');
  const main=$('main');main.replaceChildren();
  const page=document.createElement('section');page.className='command-page section game-session-page';
  const title=document.createElement('h1');title.textContent='Tic-Tac-Toe Web Arena';
  const subtitle=document.createElement('p');subtitle.className='command-lead';subtitle.textContent='Satu sesi pertandingan untuk WhatsApp dan browser. Setiap langkah akan diteruskan ke grup.';
  const status=document.createElement('p');status.className='game-session-status';status.textContent='Connecting to match…';
  const meta=document.createElement('div');meta.className='command-meta-grid';
  const board=document.createElement('div');board.className='web-game-board';board.setAttribute('role','grid');board.setAttribute('aria-label','Tic Tac Toe live board');
  const notice=document.createElement('p');notice.className='command-detail-note';notice.setAttribute('aria-live','polite');notice.textContent='Menunggu data pertandingan…';
  const back=document.createElement('a');back.className='btn btn-ghost';back.href='/';back.textContent='← Control Center';
  page.append(back,title,subtitle,status,meta,board,notice);main.append(page);
  let lastRevision=-1,loading=false,finished=false;
  const render=game=>{
    lastRevision=game.revision;
    status.textContent=game.status==='pending'?'Menunggu konfirmasi lawan':game.status==='finished'?(game.winner==='draw'?'Pertandingan seri':'Pemenang: '+game.winner):'Giliran '+game.turn+' · '+(game.turn===game.playerMark?'Anda':'Lawan');
    meta.replaceChildren();
    for(const [label,value] of [['MODE',game.mode.toUpperCase()],['YOU PLAY AS',game.playerMark],['PLAYER X',game.creator],['PLAYER O',game.opponent],['BET',game.bet+' coin'],['REVISION',String(game.revision)]]){const card=document.createElement('article');card.className='command-meta-card';const l=document.createElement('span');l.textContent=label;const v=document.createElement('b');v.textContent=value;card.append(l,v);meta.append(card);}
    board.replaceChildren();
    game.board.forEach((mark,index)=>{
      const button=document.createElement('button');button.className='web-game-cell'+(mark?' marked mark-'+mark.toLowerCase():'');button.textContent=mark||String(index+1);button.disabled=Boolean(mark)||game.status!=='active'||game.turn!==game.playerMark||loading;
      button.setAttribute('aria-label','Position '+(index+1)+(mark?' occupied by '+mark:' empty'));
      button.addEventListener('click',()=>play(index));board.append(button);
    });
    notice.textContent=game.status==='finished'?'Match finished · '+(game.winner==='draw'?'Draw':game.winner+' wins')+'. WhatsApp group has been notified.':game.status==='pending'?'Open WhatsApp and accept the invitation to start.':game.turn===game.playerMark?'Your turn. Tap an empty cell.':'Waiting for opponent move. The board refreshes automatically.';
  };
  async function refresh(){
    if(loading)return;
    try{const game=await getJson('/api/game/'+encodeURIComponent(gameId)+'/'+encodeURIComponent(token));if(game.revision!==lastRevision||!board.children.length)render(game);finished=game.status==='finished';}
    catch(error){status.textContent='Match connection unavailable';notice.textContent=error.message;}
  }
  async function play(index){
    if(loading||finished)return;loading=true;
    try{
      const response=await fetch('/api/game/'+encodeURIComponent(gameId)+'/'+encodeURIComponent(token)+'/move',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({index,expectedRevision:lastRevision})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Move rejected');
      notice.textContent='Move accepted · updating WhatsApp group…';await refresh();
    }catch(error){notice.textContent=error.message;await refresh();}
    finally{loading=false;await refresh();}
  }
  await refresh();
  const poll=setInterval(async()=>{await refresh();if(finished)clearInterval(poll);},1600);
}
async function renderStatusPage(token){
  document.body.classList.add('command-detail-mode');
  const main=$('main');main.replaceChildren();
  const page=document.createElement('section');page.className='command-page section';
  const loading=document.createElement('p');loading.className='muted';loading.textContent='Mengambil status akun terbaru…';page.append(loading);main.append(page);
  try{
    const data=await getJson('/api/status/'+encodeURIComponent(token));const p=data.profile;
    document.title='My Status — Ocarliz BOT';
    const back=document.createElement('a');back.className='btn btn-ghost';back.href='/';back.textContent='← Dashboard';
    const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='PERSONAL ACCOUNT / LIVE STATUS';
    const title=document.createElement('h1');title.textContent=p.name;
    const subtitle=document.createElement('p');subtitle.className='command-lead';subtitle.textContent=p.rank+' · LEVEL '+p.level+' · '+p.xp.toLocaleString('id-ID')+' XP';
    const header=document.createElement('div');header.className='command-detail-header';header.append(back,eyebrow,title,subtitle);
    const cards=document.createElement('div');cards.className='command-meta-grid';
    const items=[['ENERGY',p.energy.toFixed(2)+'%'],['EXPERIENCE',p.xp.toLocaleString('id-ID')+' XP'],['LEVEL PROGRESS',p.progress+'%'],['COINS',p.coins.toLocaleString('id-ID')],['POINTS',p.points.toLocaleString('id-ID')],['WARNINGS',p.warnings+'/5'],['ACCOUNT BAN',p.banned?'ACTIVE':'CLEAR'],['COMMAND HITS',p.commandHits.toLocaleString('id-ID')],['AI RELATIONSHIP','Lv.'+p.aiRelationshipLevel+' · '+p.aiMood],['AI MESSAGES',p.totalMessages.toLocaleString('id-ID')]];
    for(const [label,value] of items){const card=document.createElement('article');card.className='command-meta-card';const l=document.createElement('span');l.textContent=label;const v=document.createElement('b');v.textContent=value;card.append(l,v);cards.append(card);}
    const progress=document.createElement('article');progress.className='command-spec-panel';const h=document.createElement('h2');h.textContent='Progress to next level';const track=document.createElement('div');track.className='status-progress-track';const fill=document.createElement('div');fill.className='status-progress-fill';fill.style.width=Math.max(0,Math.min(100,p.progress))+'%';track.append(fill);const note=document.createElement('p');note.className='muted';note.textContent=p.progress+'% complete · Updated '+fmtTime(p.updatedAt);progress.append(h,track,note);
    const expiry=document.createElement('p');expiry.className='command-detail-note';expiry.textContent='Private status link expires '+fmtTime(data.expiresAt)+'. Run .status again in WhatsApp to create a new link.';
    page.replaceChildren(header,cards,progress,expiry);
  }catch(error){const h=document.createElement('h1');h.textContent='Status unavailable';const p=document.createElement('p');p.className='muted';p.textContent=error.message;const back=document.createElement('a');back.className='btn btn-primary';back.href='/';back.textContent='Open dashboard';page.replaceChildren(h,p,back);}
}
async function loadCommands(){try{const data=await getJson('/api/commands');commands=data.commands;renderCommands();}catch(error){$('#command-groups').textContent=`Cannot load commands: ${error.message}`;}}
let suggestTimer;async function loadTypoSuggestions(value){clearTimeout(suggestTimer);const root=$('#typo-suggestions');root.replaceChildren();if(value.trim().length<2)return;suggestTimer=setTimeout(async()=>{try{const data=await getJson(`/api/suggest?q=${encodeURIComponent(value.trim().replace(/^\./,''))}`);const exact=commands.some(c=>c.name===value.trim().replace(/^\./,'').toLowerCase());if(exact)return;for(const item of data.suggestions){const button=document.createElement('button');button.className='suggestion';button.textContent=`Mungkin maksud Anda .${item.name} — kemiripan ${item.percent}%`;button.addEventListener('click',()=>showCommand(item.name));root.append(button);}}catch(error){console.debug(error);}},180);}
async function loadLeaderboards(){try{const data=await getJson('/api/leaderboard');const list=(items,render)=>items.length?items.map(render).join(''):'<p class="muted">No records yet.</p>';$('#top-users').innerHTML=list(data.users,u=>`<div class="leader-row"><b>${u.rank}. ${escapeHtml(u.name||u.id)}</b><span>Lv.${u.level} · ${u.xp} XP · ${u.coins} coin</span></div>`);$('#top-commands').innerHTML=list(data.commands,(c,i)=>`<div class="leader-row"><b>.${escapeHtml(c.name)}</b><span>${c.hits} hits</span></div>`);}catch(error){console.error(error);}}
async function loadGameLeaderboard(){try{const data=await getJson('/api/game-leaderboard');$('#game-leaderboard').innerHTML=data.users.map((u,i)=>`<div class="leader-row"><b>${i+1}. ${escapeHtml(u.name||'Player')}</b><span>${u.wins} wins / ${u.played} played</span></div>`).join('')||'<p class="muted">No games yet.</p>';}catch(error){$('#game-leaderboard').textContent='Leaderboard unavailable.';}}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

let board=Array(9).fill(null),turn='X',finished=false,wins=0;
const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function winner(){for(const [a,b,c] of lines)if(board[a]&&board[a]===board[b]&&board[a]===board[c])return board[a];return board.every(Boolean)?'draw':null;}
function minimax(b,max){const w=lines.map(([a,c,d])=>b[a]&&b[a]===b[c]&&b[a]===b[d]?b[a]:null).find(Boolean);if(w==='O')return {score:10};if(w==='X')return {score:-10};if(b.every(Boolean))return {score:0};const moves=[];for(let i=0;i<9;i++)if(!b[i]){b[i]=max?'O':'X';const result=minimax(b,!max);b[i]=null;moves.push({index:i,score:result.score});}return max?moves.reduce((a,x)=>x.score>a.score?x:a,{score:-Infinity}):moves.reduce((a,x)=>x.score<a.score?x:a,{score:Infinity});}
function renderBoard(){const root=$('#board');root.replaceChildren();board.forEach((mark,i)=>{const button=document.createElement('button');button.className='square';button.textContent=mark||'';button.disabled=Boolean(mark)||finished;button.setAttribute('aria-label',`Square ${i+1} ${mark||'empty'}`);button.addEventListener('click',()=>play(i));root.append(button);});}
function endGame(result){finished=true;$('#game-status').textContent=result==='draw'?'Draw game.':result==='X'?'You won.':'AI won.';renderBoard();}
function play(index){if(finished||board[index])return;board[index]='X';let result=winner();if(result)return endGame(result);turn='O';renderBoard();$('#game-status').textContent='AI is thinking…';const move=minimax([...board],true).index;if(move!==undefined)board[move]='O';result=winner();if(result)return endGame(result);turn='X';$('#game-status').textContent='Your turn.';renderBoard();}
function reset(){board=Array(9).fill(null);turn='X';finished=false;$('#game-status').textContent='Your turn. Select an empty square.';renderBoard();}
$('#refresh').addEventListener('click',loadDashboard);$('#command-search').addEventListener('input',event=>{renderCommands(event.target.value);loadTypoSuggestions(event.target.value);});$('#close-dialog').addEventListener('click',()=>$('#command-dialog').close());$('#restart-game').addEventListener('click',reset);$('#give-up').addEventListener('click',()=>{if(!finished)endGame('O');});$('#view-game-leaderboard').addEventListener('click',loadGameLeaderboard);$('#year').textContent=new Date().getFullYear();
function addChatBubble(text,role='assistant'){
  const feed=$('#chat-feed');const bubble=document.createElement('article');bubble.className='chat-bubble '+role;bubble.textContent=text;feed.append(bubble);feed.scrollTop=feed.scrollHeight;return bubble;
}
function openWebChat(){const panel=$('#chat-panel');panel.classList.add('open');panel.setAttribute('aria-hidden','false');$('#chat-input').focus();}
function closeWebChat(){const panel=$('#chat-panel');panel.classList.remove('open');panel.setAttribute('aria-hidden','true');}
async function sendWebChat(event){
  event?.preventDefault();const input=$('#chat-input');const send=$('#chat-send');const message=input.value.trim();if(!message||send.disabled)return;
  addChatBubble(message,'user');input.value='';send.disabled=true;const pending=addChatBubble('Sedang memproses…','assistant pending');
  try{const response=await fetch('/api/web-chat',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({message})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Request gagal');pending.textContent=data.reply;$('#chat-provider').textContent=(data.provider||'AI').toUpperCase();}
  catch(error){pending.textContent=error.message;$('#chat-provider').textContent='OFFLINE';}
  finally{pending.classList.remove('pending');send.disabled=false;input.focus();}
}
function renderAntiSpamPage(){
  document.body.classList.add('command-detail-mode');const main=$('main');main.replaceChildren();
  const page=document.createElement('section');page.className='command-page section antispam-page';
  const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='ACCOUNT PROTECTION / RATE LIMIT';
  const title=document.createElement('h1');title.textContent='Anti-Spam Center';
  const lead=document.createElement('p');lead.className='command-lead';lead.textContent='Peringatan anti-spam melindungi layanan dan menjaga kestabilan sesi bot.';
  const cards=document.createElement('div');cards.className='command-meta-grid';
  for(const [label,value] of [['THRESHOLD','5 pesan / 5 detik'],['WARNING LIMIT','5 peringatan'],['RESTRICTION','24 jam setelah pelanggaran kelima'],['RECOVERY','Tunggu masa pembatasan atau hubungi admin']]){const card=document.createElement('article');card.className='command-meta-card';const l=document.createElement('span');l.textContent=label;const v=document.createElement('b');v.textContent=value;card.append(l,v);cards.append(card);}
  const panel=document.createElement('article');panel.className='command-spec-panel';const h=document.createElement('h2');h.textContent='Cara menghindari pembatasan';const list=document.createElement('ol');['Hindari mengirim command berulang kali dalam waktu singkat.','Tunggu respons bot sebelum mengirim command berikutnya.','Gunakan .status untuk memeriksa status akun dan sisa pembatasan.','Jika pembatasan terjadi karena kesalahan, hubungi administrator bot.'].forEach(value=>{const li=document.createElement('li');li.textContent=value;list.append(li);});panel.append(h,list);
  const back=document.createElement('a');back.className='btn btn-primary';back.href='/';back.textContent='Kembali ke Control Center';page.append(eyebrow,title,lead,cards,panel,back);main.append(page);
}
$('#chat-launcher')?.addEventListener('click',openWebChat);$('#chat-close')?.addEventListener('click',closeWebChat);$('#chat-form')?.addEventListener('submit',sendWebChat);
$('#chat-input')?.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendWebChat(event);}});
const gameMatch=location.pathname.match(/^\/play\/([^/]+)\/([a-f0-9]{64})$/);const statusMatch=location.pathname.match(/^\/status\/([a-f0-9]{64})$/);const match=location.pathname.match(/^\/commands\/([^/]+)/);if(location.pathname==='/antispam'){renderAntiSpamPage();}else if(gameMatch){renderGamePage(decodeURIComponent(gameMatch[1]),gameMatch[2]);}else if(statusMatch){renderStatusPage(statusMatch[1]);}else if(match){renderCommandPage(decodeURIComponent(match[1]));}else{renderBoard();loadDashboard();loadCommands();loadLeaderboards();loadGameLeaderboard();setInterval(loadDashboard,30000);setInterval(loadLeaderboards,60000);}

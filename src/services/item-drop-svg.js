export function renderItemDropSvg(item) {
  const id=String(item.id||"itm_001"),n=Number(id.replace(/\D/g,""))||1,cat=String(item.category||"artifact");
  let seed=0;for(const ch of id+String(item.name||""))seed=(seed*33+ch.charCodeAt(0))>>>0;
  const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const c=/^#[0-9a-f]{6}$/i.test(item.color||"")?item.color:"#65cfff";
  const r=/^#[0-9a-f]{6}$/i.test(item.rarityColor||"")?item.rarityColor:"#a78bfa";
  const g="#ebc77f",w="#fff4d1",d="#101a38",suffix=id.toLowerCase().replace(/[^a-z0-9]/g,"");
  const star=(x,y,s)=>'<path d="M'+x+' '+(y-s)+' L'+(x+s*.24)+' '+(y-s*.24)+' L'+(x+s)+' '+y+' L'+(x+s*.24)+' '+(y+s*.24)+' L'+x+' '+(y+s)+' L'+(x-s*.24)+' '+(y+s*.24)+' L'+(x-s)+' '+y+' L'+(x-s*.24)+' '+(y-s*.24)+' Z" fill="'+w+'"/>';
  const pts=(count,rx,ry,rot=0)=>Array.from({length:count},(_,i)=>{const a=rot+i*Math.PI*2/count;return (256+Math.cos(a)*rx).toFixed(1)+","+(256+Math.sin(a)*ry).toFixed(1);}).join(" ");
  const deco=Array.from({length:9+n%7},()=>{const x=58+rand()*396,y=55+rand()*398,s=2+rand()*4;return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+s.toFixed(1)+'" fill="'+(rand()>.5?r:w)+'" opacity="'+(.32+rand()*.6).toFixed(2)+'"/>';}).join("");
  const defs='<defs>'
    +'<linearGradient id="metal-'+suffix+'" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff4d2"/><stop offset=".24" stop-color="#9fb4cc"/><stop offset=".52" stop-color="#35496d"/><stop offset=".79" stop-color="#d3aa69"/><stop offset="1" stop-color="#fff1bf"/></linearGradient>'
    +'<linearGradient id="gem-'+suffix+'" x1=".08" y1=".02" x2=".9" y2="1"><stop stop-color="#fff"/><stop offset=".2" stop-color="'+c+'"/><stop offset=".62" stop-color="'+r+'"/><stop offset="1" stop-color="#151a37"/></linearGradient>'
    +'<radialGradient id="aura-'+suffix+'"><stop stop-color="'+c+'" stop-opacity=".56"/><stop offset=".58" stop-color="'+r+'" stop-opacity=".14"/><stop offset="1" stop-color="'+d+'" stop-opacity="0"/></radialGradient>'
    +'<linearGradient id="liquid-'+suffix+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+c+'"/><stop offset="1" stop-color="'+r+'"/></linearGradient>'
    +'<linearGradient id="paper-'+suffix+'" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff2c5"/><stop offset="1" stop-color="#89613f"/></linearGradient>'
    +'<filter id="glow-'+suffix+'" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
    +'</defs>';
  const metal='url(#metal-'+suffix+')',gem='url(#gem-'+suffix+')',aura='url(#aura-'+suffix+')',liquid='url(#liquid-'+suffix+')',paper='url(#paper-'+suffix+')';
  const shape=(path,fill=gem,stroke=g,sw=10)=>'<path d="'+path+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/>';
  const v=n%8,ar=v%6;
  let art="";
  if(cat==="crystal"){
    const count=5+(v%4),outer=pts(count,112+v*4,164+v*5,v*.13);
    art='<polygon points="'+outer+'" fill="'+gem+'" stroke="'+g+'" stroke-width="12" stroke-linejoin="round" filter="url(#glow-'+suffix+')"/>'
      +'<path d="M256 92 L'+(159+v*4)+' 332 L256 418 L'+(353-v*3)+' 332 Z" fill="'+c+'" opacity=".26"/>'
      +'<path d="M256 92 V418 M'+(159+v*4)+' 332 L256 92 L'+(353-v*3)+' 332" fill="none" stroke="'+w+'" stroke-width="6" opacity=".76"/>'
      +'<polygon points="132,235 170,139 209,231 172,312" fill="'+gem+'" stroke="'+g+'" stroke-width="8"/>'
      +'<polygon points="324,332 359,237 398,327 359,399" fill="'+gem+'" stroke="'+g+'" stroke-width="8"/>';
  }else if(cat==="potion"){
    const bodies=[
      "M205 110 H307 V167 Q358 214 345 359 Q256 442 167 359 Q154 214 205 167 Z",
      "M220 92 H292 V173 Q352 208 348 294 V370 Q256 438 164 370 V294 Q160 208 220 173 Z",
      "M188 126 H324 V188 Q374 242 323 386 Q256 439 189 386 Q138 242 188 188 Z",
      "M214 100 H298 V162 Q338 206 329 358 Q256 432 183 358 Q174 206 214 162 Z",
      "M194 115 H318 V176 Q362 225 334 366 Q256 447 178 366 Q150 225 194 176 Z",
      "M226 88 H286 V163 Q339 196 346 303 L326 370 Q256 430 186 370 L166 303 Q173 196 226 163 Z"
    ][ar];
    const level=246+(v%5)*22;
    art=shape(bodies,aura,g,13)
      +'<path d="M171 '+level+' Q256 '+(level-28-v*3)+' 341 '+level+' L330 365 Q256 429 182 365 Z" fill="'+liquid+'" opacity=".96"/>'
      +'<path d="M214 102 H298 V164 H214 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="8"/>'
      +'<path d="M200 76 H312 V112 H200 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="9"/>'
      +'<path d="M195 204 Q174 278 202 340" fill="none" stroke="'+w+'" stroke-width="11" stroke-linecap="round" opacity=".7"/>'
      +Array.from({length:3+v%4},(_,i)=>'<circle cx="'+(211+i*23+v)+'" cy="'+(level+15+(i*29)%68)+'" r="'+(6+i%3)+'" fill="'+w+'" opacity=".75"/>').join("");
  }else if(cat==="artifact"){
    const designs=[
      '<circle cx="256" cy="252" r="145" fill="'+metal+'" stroke="'+g+'" stroke-width="16"/><circle cx="256" cy="252" r="106" fill="'+d+'" stroke="'+r+'" stroke-width="10"/><path d="M256 115 L291 252 L256 389 L221 252 Z" fill="'+gem+'" stroke="'+w+'" stroke-width="5"/>'+star(256,252,24),
      '<circle cx="188" cy="204" r="78" fill="none" stroke="'+metal+'" stroke-width="24"/><path d="M188 281 V392 H252 V416 H286 V382 H228 V281" stroke="'+g+'" stroke-width="23" fill="none"/><circle cx="188" cy="204" r="33" fill="'+gem+'" stroke="'+w+'" stroke-width="8"/>',
      '<path d="M162 112 H350 V154 L302 214 V315 L356 380 V416 H156 V380 L210 315 V214 L162 154 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M213 214 H299 V315 H213 Z" fill="'+gem+'"/>',
      '<circle cx="256" cy="256" r="132" fill="'+metal+'" stroke="'+g+'" stroke-width="17"/><circle cx="256" cy="256" r="72" fill="'+d+'" stroke="'+r+'" stroke-width="12"/><path d="M256 176 L276 256 L256 336 L236 256 Z" fill="'+gem+'"/>',
      '<path d="M142 208 Q140 103 256 97 Q372 103 370 208 L338 347 Q256 432 174 347 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M186 218 Q256 145 326 218 L300 313 H212 Z" fill="'+gem+'"/><circle cx="220" cy="240" r="12" fill="'+w+'"/><circle cx="292" cy="240" r="12" fill="'+w+'"/>',
      '<path d="M150 190 Q256 72 362 190 L334 345 Q256 414 178 345 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M195 204 L256 330 L317 204" fill="none" stroke="'+r+'" stroke-width="15"/><circle cx="256" cy="250" r="42" fill="'+gem+'" stroke="'+w+'" stroke-width="7"/>'
    ];
    art=designs[ar];
  }else if(cat==="weapon"){
    const bladeW=34+(v%5)*5,tip=215+(v%4)*17;
    const designs=[
      '<path d="M'+(256-bladeW)+' 74 L'+(256+bladeW)+' 74 L'+(256+bladeW*.72)+' '+tip+' L256 365 L'+(256-bladeW*.72)+' '+tip+' Z" fill="'+metal+'" stroke="'+g+'" stroke-width="11"/><path d="M256 74 V365 L'+(256-bladeW*.72)+' '+tip+' Z" fill="'+gem+'" opacity=".78"/><path d="M158 330 L354 330 M256 365 V444" stroke="'+g+'" stroke-width="22" stroke-linecap="round"/><path d="M216 444 H296" stroke="'+r+'" stroke-width="16"/>',
      '<path d="M256 60 L294 184 L276 346 L256 392 L236 346 L218 184 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="11"/><path d="M256 60 V392 M218 184 H294" stroke="'+w+'" stroke-width="6"/><path d="M152 242 Q256 192 360 242 Q256 294 152 242 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="11"/>',
      '<path d="M256 86 L310 206 L280 340 L256 382 L232 340 L202 206 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="12"/><path d="M256 86 V382 M190 222 H322" stroke="'+w+'" stroke-width="6"/><path d="M235 382 H277 V451 H235 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="8"/>',
      '<path d="M128 346 Q256 58 384 346" fill="none" stroke="'+metal+'" stroke-width="'+(18+v*2)+'" stroke-linecap="round"/><path d="M128 346 L256 256 L384 346 M256 256 V442" fill="none" stroke="'+r+'" stroke-width="12"/><circle cx="256" cy="256" r="22" fill="'+gem+'" stroke="'+g+'" stroke-width="7"/>',
      '<path d="M256 84 L336 157 L302 242 L256 277 L210 242 L176 157 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="12"/><path d="M256 277 V446 M216 442 H296" stroke="'+g+'" stroke-width="22" stroke-linecap="round"/>',
      '<path d="M350 80 Q135 86 134 270 Q148 390 290 350 Q204 424 142 380" fill="none" stroke="'+metal+'" stroke-width="31" stroke-linecap="round"/><path d="M350 80 L280 218 L252 380 L220 438" fill="none" stroke="'+gem+'" stroke-width="20"/>'
    ];
    art=designs[ar]+'<circle cx="'+(230+v*6)+'" cy="'+(250+v*3)+'" r="'+(13+v)+'" fill="'+r+'" stroke="'+g+'" stroke-width="6"/>';
  }else if(cat==="armor"){
    const designs=[
      '<path d="M256 68 L382 130 L360 286 Q330 377 256 438 Q182 377 152 286 L130 130 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="15"/><path d="M256 104 L338 145 L320 279 L256 365 Z" fill="'+gem+'" opacity=".7"/><path d="M256 104 V365 M155 164 L256 198 L357 164" stroke="'+w+'" stroke-width="7"/>',
      '<path d="M164 190 L210 112 L256 162 L302 112 L348 190 L326 360 L256 408 L186 360 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M210 112 L256 238 L302 112 M186 360 L256 282 L326 360" fill="none" stroke="'+r+'" stroke-width="11"/>',
      '<path d="M150 160 Q156 78 256 78 Q356 78 362 160 L337 253 H175 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M175 250 H337 L320 375 Q256 425 192 375 Z" fill="'+gem+'" stroke="'+r+'" stroke-width="9"/>',
      '<path d="M170 130 H330 L312 285 Q306 367 256 421 Q206 367 200 285 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="13"/><path d="M196 292 H316 L300 360 L256 398 L212 360 Z" fill="'+gem+'"/>',
      '<path d="M160 174 Q256 110 352 174 L326 350 L256 412 L186 350 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="13"/><path d="M160 174 L256 246 L352 174 M186 350 L256 246 L326 350" fill="none" stroke="'+r+'" stroke-width="10"/>',
      '<path d="M256 74 Q384 126 352 290 Q324 389 256 434 Q188 389 160 290 Q128 126 256 74 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M256 112 Q310 210 256 390 Q202 210 256 112 Z" fill="'+gem+'" stroke="'+w+'" stroke-width="6"/>'
    ];
    art=designs[ar];
  }else if(cat==="accessory"){
    const designs=[
      '<ellipse cx="256" cy="270" rx="124" ry="150" transform="rotate(-20 256 270)" fill="none" stroke="'+metal+'" stroke-width="34"/><ellipse cx="256" cy="270" rx="91" ry="115" transform="rotate(-20 256 270)" fill="none" stroke="'+r+'" stroke-width="10"/><polygon points="256,70 330,176 256,260 182,176" fill="'+gem+'" stroke="'+g+'" stroke-width="11"/>',
      '<path d="M138 214 L174 126 L224 192 L256 90 L288 192 L338 126 L374 214 L342 352 H170 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="13"/><path d="M138 214 H374 L342 352 H170 Z" fill="'+gem+'" opacity=".6"/><circle cx="256" cy="279" r="25" fill="'+r+'" stroke="'+g+'" stroke-width="8"/>',
      '<path d="M256 84 L356 194 L256 405 L156 194 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="13"/><circle cx="256" cy="248" r="48" fill="'+metal+'" stroke="'+w+'" stroke-width="8"/>',
      '<circle cx="256" cy="254" r="146" fill="'+metal+'" stroke="'+g+'" stroke-width="16"/><circle cx="256" cy="254" r="104" fill="'+d+'" stroke="'+r+'" stroke-width="11"/><path d="M256 172 L291 254 L256 336 L221 254 Z" fill="'+gem+'"/>',
      '<path d="M150 255 Q256 112 362 255 Q256 398 150 255 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M190 255 Q256 160 322 255 Q256 350 190 255 Z" fill="'+gem+'" stroke="'+w+'" stroke-width="7"/>',
      '<path d="M172 185 Q256 86 340 185 L340 309 Q256 423 172 309 Z" fill="none" stroke="'+metal+'" stroke-width="27"/><circle cx="256" cy="246" r="75" fill="'+gem+'" stroke="'+g+'" stroke-width="14"/><path d="M205 340 L256 396 L307 340" fill="none" stroke="'+r+'" stroke-width="13"/>'
    ];
    art=designs[ar];
  }else if(cat==="flora"){
    const petals=5+v%6;
    const designs=[
      Array.from({length:petals},(_,i)=>'<ellipse cx="256" cy="154" rx="'+(31+v*2)+'" ry="92" transform="rotate('+(i*360/petals)+' 256 256)" fill="'+gem+'" stroke="'+g+'" stroke-width="7"/>').join("")+'<circle cx="256" cy="256" r="48" fill="'+metal+'" stroke="'+w+'" stroke-width="8"/><path d="M256 300 V438 M256 368 Q176 315 144 365 M256 392 Q330 315 374 350" fill="none" stroke="#4acb87" stroke-width="17" stroke-linecap="round"/>',
      '<path d="M256 95 C160 110 133 242 204 313 Q250 355 312 310 C380 240 352 112 256 95 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="13"/><path d="M256 114 V404 M256 210 Q190 172 178 225 M256 286 Q326 232 340 284" fill="none" stroke="'+w+'" stroke-width="9"/>',
      '<path d="M256 84 C184 178 150 244 180 337 Q206 421 306 390 Q370 347 332 240 Q304 152 256 84 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="12"/><path d="M256 120 Q212 258 256 392 Q300 258 256 120" fill="none" stroke="'+w+'" stroke-width="8"/>',
      '<path d="M256 110 C150 157 148 260 205 294 Q256 323 307 294 C364 260 362 157 256 110 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="13"/><path d="M205 296 Q256 360 307 296 Q300 394 256 434 Q212 394 205 296 Z" fill="'+gem+'" stroke="'+r+'" stroke-width="8"/>',
      '<path d="M256 82 Q330 190 300 310 Q282 380 256 425 Q230 380 212 310 Q182 190 256 82 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="12"/><path d="M256 92 V425 M256 190 Q187 221 167 278 M256 286 Q325 247 345 205" fill="none" stroke="'+w+'" stroke-width="7"/>',
      '<path d="M256 118 Q367 100 350 242 Q330 362 256 390 Q182 362 162 242 Q145 100 256 118 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><circle cx="256" cy="252" r="61" fill="'+gem+'" stroke="'+r+'" stroke-width="9"/><path d="M256 390 V448" stroke="#4acb87" stroke-width="16"/>'
    ];
    art=designs[ar];
  }else if(cat==="scroll"){
    const lines=Array.from({length:4+v%3},(_,i)=>'<path d="M'+(210+v%12)+' '+(165+i*43)+' H'+(300-(i%2)*19)+'" stroke="#7b5b38" stroke-width="7" stroke-linecap="round"/>').join("");
    const designs=[
      '<path d="M158 108 H354 V402 H158 Z" fill="'+paper+'" stroke="'+g+'" stroke-width="13"/><path d="M142 94 H190 V420 H142 Q112 400 142 374 Z M322 94 H370 V420 H322 Q352 400 322 374 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="9"/>'+lines+'<polygon points="256,190 300,244 256,298 212,244" fill="'+gem+'" stroke="'+r+'" stroke-width="8"/>',
      '<path d="M148 150 Q148 110 190 110 H362 V380 Q362 410 330 410 H172 Q148 410 148 380 Z" fill="'+paper+'" stroke="'+g+'" stroke-width="14"/><path d="M190 110 Q220 220 190 410" stroke="'+r+'" stroke-width="12" fill="none"/>'+lines+'<circle cx="286" cy="285" r="42" fill="'+gem+'" stroke="'+g+'" stroke-width="8"/>',
      '<path d="M166 110 H346 V405 H166 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M200 154 H312 V360 H200 Z" fill="'+paper+'" stroke="'+r+'" stroke-width="8"/>'+lines,
      '<path d="M152 142 Q258 85 365 160 L345 378 Q256 420 166 378 Z" fill="'+paper+'" stroke="'+g+'" stroke-width="14"/><path d="M180 190 Q256 130 330 195 M184 246 Q260 189 324 246 M190 306 Q256 265 318 306" fill="none" stroke="'+r+'" stroke-width="9"/>',
      '<path d="M164 116 L348 116 L370 378 L256 423 L142 378 Z" fill="'+paper+'" stroke="'+g+'" stroke-width="13"/><path d="M190 166 H322 M184 218 H328 M178 270 H334 M172 322 H340" stroke="#806542" stroke-width="8"/><path d="M220 160 L256 118 L292 160" fill="none" stroke="'+r+'" stroke-width="9"/>',
      '<path d="M146 138 L338 92 L378 370 L188 416 Z" fill="'+paper+'" stroke="'+g+'" stroke-width="14"/><path d="M188 200 L330 166 M196 252 L338 218 M204 304 L346 270" stroke="'+r+'" stroke-width="9"/>'
    ];
    art=designs[ar];
  }else if(cat==="orb"){
    art='<circle cx="256" cy="252" r="'+(123+v*3)+'" fill="'+gem+'" stroke="'+g+'" stroke-width="15" filter="url(#glow-'+suffix+')"/>'
      +'<ellipse cx="256" cy="252" rx="'+(185+v*3)+'" ry="'+(47+v*2)+'" transform="rotate('+(n*17%180)+' 256 252)" fill="none" stroke="'+r+'" stroke-width="16"/>'
      +'<ellipse cx="256" cy="252" rx="154" ry="'+(29+v*2)+'" transform="rotate('+(n*19%170)+' 256 252)" fill="none" stroke="'+w+'" stroke-opacity=".65" stroke-width="6"/>'
      +'<path d="M256 118 L286 252 L256 388 L226 252 Z" fill="'+c+'" opacity=".65"/>'
      +'<circle cx="'+(226+v*4)+'" cy="'+(225+v*2)+'" r="'+(29+v*3)+'" fill="'+metal+'" stroke="'+w+'" stroke-width="6"/>'+star(256,252,22+v%10);
  }else{
    const designs=[
      '<path d="M110 218 L145 160 H367 L402 218 L384 390 Q256 448 128 390 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="15"/><path d="M110 218 Q256 150 402 218 L370 296 H142 Z" fill="'+gem+'" stroke="'+g+'" stroke-width="12"/><rect x="221" y="236" width="70" height="126" rx="16" fill="'+gem+'" stroke="'+r+'" stroke-width="9"/>',
      '<circle cx="256" cy="256" r="153" fill="'+metal+'" stroke="'+g+'" stroke-width="15"/><circle cx="256" cy="256" r="112" fill="'+gem+'" stroke="'+r+'" stroke-width="10"/><path d="M256 155 V357 M155 256 H357" stroke="'+w+'" stroke-width="8"/>',
      '<path d="M256 70 L380 166 L336 356 L256 426 L176 356 L132 166 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M256 112 L332 176 L300 335 L256 386 L212 335 L180 176 Z" fill="'+gem+'" stroke="'+w+'" stroke-width="7"/>',
      '<path d="M135 165 Q256 95 377 165 L352 345 Q256 428 160 345 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="15"/><path d="M166 218 H346 L326 326 H186 Z" fill="'+gem+'" stroke="'+r+'" stroke-width="9"/>',
      '<path d="M150 200 L200 115 H312 L362 200 L330 376 L256 425 L182 376 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><path d="M195 220 H317 L300 336 L256 373 L212 336 Z" fill="'+gem+'" stroke="'+r+'" stroke-width="10"/>',
      '<path d="M152 190 Q256 72 360 190 L334 347 Q256 416 178 347 Z" fill="'+metal+'" stroke="'+g+'" stroke-width="14"/><circle cx="256" cy="255" r="74" fill="'+gem+'" stroke="'+r+'" stroke-width="11"/><path d="M256 120 V390 M185 255 H327" stroke="'+w+'" stroke-width="6"/>'
    ];
    art=designs[ar];
  }
  const ornaments=Array.from({length:4},(_,i)=>star(88+i*112,85+(n*i%4)*23,8+(v+i)%8)).join("");
  return '<symbol id="'+id+'" viewBox="0 0 512 512">'+defs
    +'<ellipse cx="256" cy="449" rx="128" ry="24" fill="'+r+'" opacity=".18"/>'
    +'<circle cx="256" cy="256" r="210" fill="'+aura+'"/>'
    +'<ellipse cx="256" cy="256" rx="'+(186+v*2)+'" ry="'+(158+v*3)+'" transform="rotate('+(n*13%33-16)+' 256 256)" fill="none" stroke="'+r+'" stroke-opacity=".52" stroke-width="5" stroke-dasharray="'+(24+v*3)+' 18"/>'
    +'<ellipse cx="256" cy="256" rx="194" ry="60" transform="rotate('+(n*29%180)+' 256 256)" fill="none" stroke="'+g+'" stroke-opacity=".38" stroke-width="4"/>'
    +'<g>'+art+'</g><g>'+ornaments+deco+'</g>'
    +'<path d="M256 26 L265 50 L290 60 L265 70 L256 94 L247 70 L222 60 L247 50 Z" fill="'+metal+'" opacity=".94"/>'
    +'</symbol>';
}

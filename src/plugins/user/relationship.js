import {getRelationshipProfile} from '../../systems/relationship/engine.js';
export default {
 name:'relationship',aliases:['bond','closeness','airank'],category:'USER',usage:'',
 description:'Melihat kedekatan dan persona adaptif Ocarliz AI.',capabilities:['database-heavy'],complexity:1,freeEnergy:true,
 async execute(ctx){
  const p=getRelationshipProfile(ctx.user),m={reserved:'Menjaga jarak',calm:'Tenang',warm:'Hangat',excited:'Antusias',empathetic:'Empatik',defensive:'Defensif',irritated:'Terganggu',angry:'Marah'};
  await ctx.reply(['*OCARLIZ AI · RELATIONSHIP*','Role: *'+p.role+'* · Level '+p.level+'/7','Closeness: '+p.closeness+'/1000','Trust: '+Math.round(p.trust)+'/100','Warmth: '+Math.round(p.warmth)+'/100','Extroversion: '+Math.round(p.extroversion)+'/100','Excitement: '+Math.round(p.excitement)+'/100','Irritation: '+Math.round(p.irritation)+'/100','Mood: '+(m[p.mood]||p.mood),'','Relasi mengubah ekspresi AI, bukan hak akses atau kualitas informasi. Tekanan berulang dapat membuatnya tegas, tanpa hinaan balasan atau penahanan informasi.'].join('\n'),{footer:'OCARLIZ BOT · ADAPTIVE AI PERSONALITY',quickReplies:[{text:'Quest',id:'.quest'},{text:'Profile',id:'.profile'}]});
 }
};
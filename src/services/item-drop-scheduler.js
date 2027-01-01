import { sendCommandMessage } from '../core/command-context.js';
import { pickRandomItem } from './item-drop-catalog.js';
export class ItemDropScheduler {
 constructor({app,databases,groups,canvas,config,logger}){this.app=app;this.databases=databases;this.groups=groups;this.canvas=canvas;this.config=config;this.logger=logger;this.timer=null;}
 start(getSockets){if(this.timer)return;this.timer=setInterval(()=>this.tick(getSockets()).catch(error=>this.logger.error({err:error},'Item drop scheduler failed')),60_000);this.timer.unref?.();}
 async tick(sockets){
  const records=this.databases.get('group-metadata').entries();if(!records.length)return;
  for(const [jid,record] of records){
   if(record.botMuted||record.activeDrop||!record.nextDropAt||Date.now()<record.nextDropAt)continue;
   const item=pickRandomItem(),now=Date.now();
   record.activeDrop={...item,itemId:item.id,id:`${now}-${Math.random().toString(36).slice(2,7)}`,droppedAt:now,expiresAt:now+10*60*1000,claimedBy:null};
   record.nextDropAt=now+(6+Math.floor(Math.random()*12))*60*60*1000;
   await this.groups.save(record);
   const sock=sockets.find(candidate=>candidate.user);if(!sock)continue;
   try{
    const image=await this.canvas.itemDrop({item:record.activeDrop,group:record.subject,expiresAt:record.activeDrop.expiresAt});
    const baseUrl=this.app.publicBaseUrl||(this.app.cloudflareTunnel?.enabled?'':this.config.publicBaseUrl);
    const deadline=new Date(record.activeDrop.expiresAt).toLocaleTimeString('id-ID',{timeZone:this.config.timezone});
    await sendCommandMessage({app:this.app,sock,chatId:jid,commandUrl:baseUrl?baseUrl+'/commands/claim':undefined,
     text:['ITEM DROP: '+item.name,'Rarity: '+item.rarityLabel,'Reward dasar: '+item.points+' poin','Buff klaim: '+(item.buff?.description||'Tidak ada bonus klaim tambahan'),'Gunakan .claim sebelum '+deadline+'.'].join('\n'),
     options:{image,quickReplies:[{text:'Klaim item',id:'.claim'}]}});
   }catch(error){this.logger.warn({jid,itemId:item.id,err:error},'Item drop notification failed');}
  }
 }
 close(){if(this.timer)clearInterval(this.timer);this.timer=null;}
}

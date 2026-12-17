import { formatBytes } from '../../utils/text.js';

export default {
  name:'dashboard',aliases:['dash','system'],category:'SYSTEM',usage:'[speedtest]',
  description:'Dashboard visual landscape untuk telemetry sistem, runtime, worker, database, dan jaringan.',
  capabilities:['network','database-heavy','render'],complexity:4,
  async execute(ctx){
    const runSpeed=ctx.args[0]?.toLowerCase()==='speedtest';
    if(runSpeed&&!ctx.isOwner)return ctx.reply('Speed test jaringan hanya dapat dijalankan oleh owner karena memakai bandwidth host.');
    const data=await ctx.app.diagnostics.snapshot({speedtest:runSpeed});
    let weather='Unavailable';
    try{const w=await ctx.app.weather.current();weather=w.location+' '+w.temperature+'°C | feels '+w.feelsLike+'°C | humidity '+w.humidity+'% | wind '+w.windSpeed+' km/h';}
    catch(error){weather='Offline: '+error.message;}
    const image=await ctx.app.canvas.dashboard({
      clock:data.clock,bot:data.bot,cpu:data.cpu,ram:data.ram,workers:data.workers,db:data.db,
      cache:ctx.app.groups.stats(),weather,speedtest:data.speedtest,runSpeed
    });
    const ram=data.ram;
    const base=ctx.publicUrl||ctx.app.publicBaseUrl||(ctx.app.cloudflareTunnel?.enabled?'':'');
    const text=[
      '*'+ctx.app.config.botName+' — SYSTEM DASHBOARD*',
      'Timestamp: '+data.clock.formatted+' · '+data.clock.timezone,
      'Runtime: '+data.bot.uptime+' · Node '+data.bot.node+' · PID '+data.bot.pid,
      '',
      'CPU: '+data.cpu.usagePercent+'% · '+data.cpu.cores+' cores',
      'System RAM: '+formatBytes(ram.used)+' / '+formatBytes(ram.total)+' ('+ram.usagePercent+'%)',
      'Process RAM: '+formatBytes(ram.processRss)+' · Heap '+formatBytes(ram.heapUsed)+' / '+formatBytes(ram.heapTotal),
      'Workers: '+data.workers.busy+'/'+data.workers.threads+' · queue '+data.workers.queued,
      'Database: '+data.db.length+' namespaces · '+data.db.reduce((n,item)=>n+item.records,0)+' records',
      'Weather: '+weather,
      'Speed test: '+(runSpeed?(data.speedtest?.error||((data.speedtest?.downloadMbps||0)+' Mbps down / '+(data.speedtest?.uploadMbps||0)+' Mbps up / '+(data.speedtest?.latencyMs||0)+' ms')):'Not run. Use .dashboard speedtest.')
    ].join('\\n');
    const options={
      image,
      footer:'OCARLIZ BOT  •  SYSTEM TELEMETRY',
      quickReplies:ctx.isOwner?[{text:'Run speed test',id:'.dashboard speedtest'},{text:'Check ping',id:'.ping'}]:[]
    };
    if(base)options.urlButton={text:'Open Dashboard',url:base+'/'};
    await ctx.reply(text,options);
  }
};

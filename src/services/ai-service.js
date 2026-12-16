export class AIService {
  constructor(config, databases, logger) { this.config=config; this.logger=logger; this.failures=0; this.openUntil=0; this.inflight=new Map(); }
  async chat(userId,userName,message) {
    if(!this.config.ai.enabled) return 'Layanan OCARLIZ AI sedang dinonaktifkan.';
    if(Date.now()<this.openUntil) throw new Error('ocarliz_ai_circuit_open');
    const key=String(userId); if(this.inflight.has(key)) throw new Error('ai_request_already_running');
    const task=this.#request(key,userName,message); this.inflight.set(key,task);
    try { const result=await task; this.failures=0; return result.answer; }
    catch(error) { this.failures++; if(this.failures>=this.config.ai.circuitThreshold) this.openUntil=Date.now()+this.config.ai.circuitResetMs; this.logger.warn({error:error.message,failures:this.failures},'OCARLIZ AI request failed'); throw error; }
    finally { this.inflight.delete(key); }
  }
  async #request(userId,userName,message) {
    if(!this.config.ai.apiToken) throw new Error('ai_api_token_not_configured');
    const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),this.config.ai.timeoutMs);
    try {
      let lastError;
      for(let attempt=0;attempt<=this.config.ai.retries;attempt++) {
        try {
          const response=await fetch(`${this.config.ai.baseUrl}/v1/chat`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${this.config.ai.apiToken}`},body:JSON.stringify({userId,userName:String(userName||'').slice(0,80),message:String(message||'').slice(0,5000)}),signal:controller.signal});
          if(!response.ok) throw new Error(`ocarliz_ai_http_${response.status}`);
          const payload=await response.json(); if(!payload.ok||typeof payload.answer!=='string'||!payload.answer.trim()) throw new Error('ocarliz_ai_invalid_payload');
          return payload;
        } catch(error) { lastError=error; if(controller.signal.aborted||attempt>=this.config.ai.retries) break; await new Promise(resolve=>setTimeout(resolve,250*(attempt+1))); }
      }
      throw lastError||new Error('ocarliz_ai_unavailable');
    } finally { clearTimeout(timer); }
  }
  async health() { try { const r=await fetch(`${this.config.ai.baseUrl}/health`,{signal:AbortSignal.timeout(2500)}); const d=await r.json().catch(()=>({})); return {available:r.ok&&Boolean(d.ok),service:'ocarliz-ai',providers:d.providers||[]}; } catch(e) { return {available:false,service:'ocarliz-ai',error:e.message}; } }
}

// Read-only public WebSocket relay. No streams, credentials or visitor identifiers.
const ORIGINS=new Set(['https://chestcoafterdark.com','https://www.chestcoafterdark.com','https://zillasdavinci.github.io']);
const CAP=500; // Conservative per-site connection cap; overflow uses HTTP polling.
const room='field-surveillance';
const stateFromRow=row=>({blackout:row?.blackout===1,disabled:Array.from({length:15},(_,i)=>i).filter(i=>(Number(row?.disabled_mask||0)&(1<<i))!==0).map(i=>'CAM-'+String(i+1).padStart(2,'0')),updated:Number(row?.updated||0)});
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname!=='/broadcast'||request.method!=='GET')return new Response('Not found',{status:404});
    if(!ORIGINS.has(request.headers.get('Origin')))return new Response('Forbidden',{status:403});
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
    const relay=env.RELAY.get(env.RELAY.idFromName(room));
    // Do not pass client headers into the private signal endpoint.
    return relay.fetch(new Request('https://broadcast.internal/connect',request));
  }
};
export class BroadcastRelay {
  constructor(state,env){this.state=state;this.env=env;this.latest=null;}
  async refresh(){
    const row=await this.env.INSTALL_DB.prepare('SELECT blackout,disabled_mask,updated FROM broadcast_control WHERE id=1').first();
    const next=stateFromRow(row);
    // Concurrent admin writes have strictly increasing revisions in D1.
    // Never allow a slow previous read to replace a newer state.
    if(!this.latest||next.updated>this.latest.updated){
      this.latest=next;
      const payload=JSON.stringify(next);
      for(const ws of this.state.getWebSockets()){
        try{ws.send(payload);}catch{try{ws.close(1011,'Reconnect');}catch{}}
      }
    }
    return this.latest;
  }
  async fetch(request){
    const path=new URL(request.url).pathname;
    if(path==='/signal'&&request.method==='POST'){
      try{await this.refresh();return new Response(null,{status:204});}catch{return new Response('Unavailable',{status:503});}
    }
    if(path!=='/connect'||request.method!=='GET'||request.headers.get('Upgrade')!=='websocket')return new Response('Not found',{status:404});
    if(this.state.getWebSockets().length>=CAP)return new Response('Busy; use polling',{status:503});
    let snapshot;try{snapshot=await this.refresh();}catch{return new Response('Unavailable',{status:503});}
    if(this.state.getWebSockets().length>=CAP)return new Response('Busy; use polling',{status:503});
    const [client,server]=Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server);
    // No await between acceptance and initial state, preventing missed changes.
    server.send(JSON.stringify(this.latest||snapshot));
    return new Response(null,{status:101,webSocket:client});
  }
  webSocketMessage(ws){try{ws.close(1008,'Read only');}catch{}}
  webSocketClose(ws,code,reason){try{ws.close(code,reason);}catch{}}
  webSocketError(ws){try{ws.close(1011,'Reconnect');}catch{}}
}

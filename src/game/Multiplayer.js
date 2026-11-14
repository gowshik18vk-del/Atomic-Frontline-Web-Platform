import * as THREE from 'three';
export class Multiplayer {
  constructor(game) {
    this.g=game; this.id=''; this.room=''; this.ws=null; this.peers=new Map(); this.remote=new Map(); this.last=0; this.mic=null;this.hostId='';this.playerCount=1;this.playerName='Soldier';
    this.panel=document.createElement('section'); this.panel.className='mp-panel'; this.panel.setAttribute('role','dialog'); this.panel.setAttribute('aria-label','Play with friends');
    this.panel.innerHTML=`
      <header class="mp-head"><span class="mp-mark">A</span><div><b>PLAY WITH FRIENDS</b><small>PRIVATE PARTY · UP TO 2 PLAYERS</small></div><button class="mp-close" data-close aria-label="Close multiplayer">×</button></header>
      <div class="mp-entry" data-entry>
        <div class="mp-intro"><span>NO MATCHMAKING SETUP</span><h2>Get in a match<br>with one invite.</h2><p>Host a private room, share the link, and choose a mode together.</p></div>
        <button class="mp-primary" data-create><span class="mp-plus">＋</span><span><b>HOST & INVITE</b><small>Create a room and get a share link</small></span><i>→</i></button>
        <div class="mp-divider"><span>OR JOIN A FRIEND</span></div>
        <form class="mp-join" data-join-form><label class="mp-code-label" for="mpRoomCode">INVITE LINK OR ROOM CODE</label><div><input id="mpRoomCode" data-room maxlength="200" placeholder="Paste a link or enter code" autocomplete="off" spellcheck="false"><button type="submit" data-connect>JOIN</button></div></form>
        <label class="mp-name">YOUR CALLSIGN <input data-name maxlength="20" value="Soldier" placeholder="Soldier" autocomplete="nickname"></label>
        <p class="mp-status" data-status role="status" aria-live="polite">Invite links join automatically when opened.</p>
      </div>
      <div class="mp-lobby" data-lobby hidden>
        <div class="mp-room-heading"><div><span class="mp-overline">PRIVATE PARTY</span><h2>Squad lobby</h2></div><span class="mp-lock">INVITE ONLY</span></div>
        <div class="mp-code-card"><div><span>ROOM CODE</span><strong data-room-code>------</strong></div><button data-copy-code>Copy code</button></div>
        <div class="mp-actions"><button class="mp-share" data-copy>Copy invite link <span>↗</span></button><button class="mp-voice" data-voice aria-pressed="false">VOICE OFF</button></div>
        <div class="mp-party-label"><span>FIRETEAM</span><span data-count>1 / 2 READY</span></div>
        <div class="mp-roster" data-roster></div>
        <div class="mp-lobby-state" data-lobby-state><i></i><span>Waiting for your friend to join…</span></div>
        <div class="lobby-modes"><strong>YOUR FRIEND IS HERE · PICK A MODE</strong><button data-mode="duel">1 VS 1<small>Go head-to-head · no bots</small></button><button data-mode="tdm">TEAM DEATHMATCH<small>Fight together with AI reinforcements</small></button></div>
        <p class="mp-status" data-status role="status" aria-live="polite">Connecting…</p>
        <small class="mp-id" data-id></small>
        <button class="mp-leave" data-leave>Leave party</button>
      </div>`;
    const invite=new URLSearchParams(location.search).get('room');if(invite)this.panel.querySelector('[data-room]').value=invite;
    document.body.append(this.panel);
    this.panel.addEventListener('click',e=>{const a=e.target.closest('[data-create],[data-copy],[data-copy-code],[data-voice],[data-close],[data-leave],[data-mode]');if(!a)return;if(a.hasAttribute('data-close'))this.close();else if(a.hasAttribute('data-create'))this.createRoom();else if(a.hasAttribute('data-copy'))this.copyInvite();else if(a.hasAttribute('data-copy-code'))this.copyCode();else if(a.hasAttribute('data-voice'))this.voice();else if(a.hasAttribute('data-leave'))this.leaveRoom();else if(a.hasAttribute('data-mode')&&this.id===this.hostId)this.send({type:'choose-mode',mode:a.dataset.mode});});
    this.panel.querySelector('[data-join-form]').addEventListener('submit',e=>{e.preventDefault();this.connect();});
    const btn=document.createElement('button');btn.className='mp-launch';btn.innerHTML='<span aria-hidden="true">＋</span> PLAY WITH FRIENDS';btn.onclick=()=>this.toggle();btn.setAttribute('aria-expanded','false');document.body.append(btn);this.launchButton=btn;
    this.onKeyDown=e=>{if(e.key==='Escape'&&this.panel.classList.contains('open'))this.close();};window.addEventListener('keydown',this.onKeyDown);
    if(invite)setTimeout(()=>{this.g.menu?.close();this.open();this.connect(invite);},250);
  }
  status(t){this.panel.querySelectorAll('[data-status]').forEach(node=>node.textContent=t);}
  open(){this.panel.classList.add('open');this.launchButton?.setAttribute('aria-expanded','true');}
  close(){this.panel.classList.remove('open');this.launchButton?.setAttribute('aria-expanded','false');}
  toggle(){this.panel.classList.contains('open')?this.close():this.open();}
  makeRoomCode(){const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',bytes=new Uint8Array(6);crypto.getRandomValues(bytes);return [...bytes].map(n=>chars[n%chars.length]).join('');}
  createRoom(){this.panel.querySelector('[data-room]').value=this.makeRoomCode();this.connect();}
  normalizeRoom(value){const raw=String(value||'').trim();try{const u=new URL(raw,location.href);const fromUrl=u.searchParams.get('room');if(fromUrl)return fromUrl.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);}catch{}return raw.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);}
  async copyText(value,success){try{await navigator.clipboard.writeText(value);this.status(success);}catch{const input=document.createElement('textarea');input.value=value;input.style.cssText='position:fixed;opacity:0;';document.body.append(input);input.select();const ok=document.execCommand('copy');input.remove();this.status(ok?success:`Copy this: ${value}`);}}
  async copyInvite(){if(!this.room)return this.status('Host or join a party first.');const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('room',this.room);await this.copyText(u.href,'Invite link copied — send it to your friend.');}
  async copyCode(){if(!this.room)return;await this.copyText(this.room,'Room code copied.');}
  connect(input){
    const room=this.normalizeRoom(input??this.panel.querySelector('[data-room]').value);if(!room)return this.status('Paste your friend’s invite link or room code.');if(room.length<4)return this.status('That code looks too short. Check it and try again.');
    this.panel.querySelector('[data-room]').value=room;this.playerName=this.panel.querySelector('[data-name]').value.trim().slice(0,20)||'Soldier';
    if(this.ws?.readyState===WebSocket.OPEN){this.ws.send(JSON.stringify({type:'join',room,name:this.playerName}));return;}
    if(this.ws?.readyState===WebSocket.CONNECTING)return this.status('Connecting… one moment.');
    this.status('Connecting to your party…');const protocol=location.protocol==='https:'?'wss:':'ws:';const socket=new WebSocket(`${protocol}//${location.host}/multiplayer`);this.ws=socket;
    socket.onopen=()=>socket.send(JSON.stringify({type:'join',room,name:this.playerName}));
    socket.onmessage=e=>this.message(JSON.parse(e.data));socket.onerror=()=>this.status('Could not reach the room server. Check that the host’s share link is online.');socket.onclose=()=>{if(this.ws!==socket)return;this.ws=null;if(this.room)this.status('Connection ended. You can rejoin with the same link or code.');};
  }
  message(m){
    if(m.type==='welcome'){this.id=m.id;this.panel.querySelector('[data-id]').textContent=`YOUR PLAYER ID · ${this.id}`;this.renderRoster();}
    if(m.type==='joined'){this.room=m.room;this.hostId=m.hostId;this.playerCount=m.count;this.team=m.team;this.g.player.team=m.team;this.panel.dataset.connected='true';this.panel.querySelector('[data-entry]').hidden=true;this.panel.querySelector('[data-lobby]').hidden=false;this.panel.querySelector('[data-room-code]').textContent=this.room;this.panel.querySelector('[data-voice]').textContent=this.mic?'VOICE ON':'VOICE OFF';this.renderLobby();this.status('Room connected. Share the invite link with your friend.');for(const p of m.roster){this.makeAvatar(p.id,p.name,p.team);this.ensureVoice(p.id,true);}}
    if(m.type==='peer-joined'){this.playerCount=m.count;this.hostId=m.hostId;this.panel.dataset.connected='true';this.makeAvatar(m.id,m.name,m.team);this.ensureVoice(m.id,true);this.renderLobby();this.status(`${m.name} joined your party.`);}
    if(m.type==='peer-left'){this.remove(m.id);this.playerCount=m.count;this.hostId=m.hostId;this.renderLobby();this.status('Your friend left the party. The room is still open.');}
    if(m.type==='state'){const p=this.remote.get(m.id);if(p&&m.state){p.target.set(m.state.x,m.state.y,m.state.z);p.yaw=m.state.yaw;}}
    if(m.type==='shot')this.receiveShot(m.id,m.team,m.shot);
    if(m.type==='player-down'&&m.killer===this.id){const team=this.g.player.team===0?0:1;this.g.mode.score[team]++;this.g.matchStats.kills++;this.g.hud.score('ENEMY PLAYER KILLED',100);if(this.g.mode.score[team]>=this.g.mode.scoreLimit)this.g.match.end();}
    if(m.type==='voice-ready'&&this.mic&&this.id<m.id)this.ensureVoice(m.id,true);
    if(m.type==='match-mode'){this.status(m.mode==='duel'?'1 VS 1 · DUEL STARTING':'TEAM DEATHMATCH · STARTING');this.panel.classList.remove('open');this.g.menu?.close();this.g.paused=false;this.g.startMatch(m.mode==='duel'?'duel':'tdm');}
    if(m.type==='signal')this.signal(m.from,m.signal);
    if(m.type==='error')this.status(m.message);
  }
  makeAvatar(id,name,team=1){if(this.remote.has(id))return;const character=this.g.charTemplate.instance(team),root=character.root,proxy={position:new THREE.Vector3(),team,alive:true,health:100,stats:{kills:0,deaths:0,assists:0,score:0}};this.g.renderer.scene.add(root);this.remote.set(id,{root,character,target:new THREE.Vector3(),yaw:0,name,team,proxy});this.renderRoster();}
  renderRoster(){const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const remote=[...this.remote].map(([id,p])=>`<div class="mp-player"><span><i></i>${esc(p.name)}</span><small>PLAYER ID · ${esc(id)}</small></div>`);const local=`<div class="mp-player own"><span><i></i>${esc(this.playerName)} <b>YOU</b></span><small>${this.id?'PLAYER ID · '+esc(this.id):'CONNECTING…'}</small></div>`;const waiting=this.playerCount<2?'<div class="mp-player empty"><span><i></i>Friend’s seat</span><small>SHARE YOUR INVITE</small></div>':'';this.panel.querySelector('[data-roster]').innerHTML=local+remote.join('')+waiting;this.panel.querySelector('[data-count]').textContent=`${this.playerCount} / 2 ${this.playerCount===2?'CONNECTED':'CONNECTED'}`;}
  renderLobby(){const full=this.playerCount>=2;this.panel.classList.toggle('ready',full);this.panel.querySelectorAll('[data-mode]').forEach(b=>{b.disabled=!full||this.id!==this.hostId;b.title=this.id!==this.hostId?'Waiting for the host to choose':!full?'Waiting for your friend':'';});this.panel.querySelector('.lobby-modes strong').textContent=!full?'WAITING FOR YOUR FRIEND':this.id===this.hostId?'BOTH PLAYERS IN · CHOOSE A MODE':'BOTH PLAYERS IN · WAITING FOR HOST';this.panel.querySelector('[data-lobby-state]').classList.toggle('joined',full);this.panel.querySelector('[data-lobby-state] span').textContent=full?(this.id===this.hostId?'Friend joined. Pick a match mode below.':'Friend joined. Waiting for the host to start…'):'Waiting for your friend to join…';this.renderRoster();}
  leaveRoom(){const socket=this.ws;this.ws=null;socket?.close();if(this.mic){this.mic.getTracks().forEach(t=>t.stop());this.mic=null;}for(const pc of this.peers.values())pc.close();this.peers.clear();this.panel.querySelector('[data-voice]').textContent='VOICE OFF';this.panel.querySelector('[data-voice]').setAttribute('aria-pressed','false');this.room='';this.id='';this.hostId='';this.playerCount=1;this.playerName='Soldier';this.panel.dataset.connected='false';this.panel.classList.remove('ready');for(const id of [...this.remote.keys()])this.remove(id);this.panel.querySelector('[data-lobby]').hidden=true;this.panel.querySelector('[data-entry]').hidden=false;this.panel.querySelector('[data-room]').value='';this.panel.querySelector('[data-name]').value='Soldier';this.panel.querySelector('[data-id]').textContent='';this.status('Party closed. Host a new room or join with a friend’s link.');}
  remove(id){const p=this.remote.get(id);if(p){this.g.renderer.scene.remove(p.root);p.character.mixer.stopAllAction();this.remote.delete(id);}const pc=this.peers.get(id);pc?.close();this.peers.delete(id);this.renderRoster();}
  async voice(){try{if(!this.mic){this.mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});this.panel.querySelector('[data-voice]').textContent='VOICE ON';this.panel.querySelector('[data-voice]').setAttribute('aria-pressed','true');this.send({type:'voice-ready'});for(const id of this.remote.keys())this.ensureVoice(id,true);this.status('Microphone enabled. Voice is shared with room players.');}else{this.mic.getTracks().forEach(t=>t.stop());this.mic=null;for(const pc of this.peers.values())pc.close();this.peers.clear();this.panel.querySelector('[data-voice]').textContent='VOICE OFF';this.panel.querySelector('[data-voice]').setAttribute('aria-pressed','false');this.status('Voice disabled.');}}catch{this.status('Microphone permission was denied or unavailable.');}}
  ensureVoice(id,renegotiate=false){if(!this.mic)return;let pc=this.peers.get(id);if(!pc){pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});this.peers.set(id,pc);for(const t of this.mic.getTracks())pc.addTrack(t,this.mic);pc.onicecandidate=e=>{if(e.candidate)this.send({type:'signal',to:id,signal:{candidate:e.candidate}});};pc.ontrack=e=>{const a=new Audio();a.srcObject=e.streams[0];a.autoplay=true;a.play().catch(()=>{});};}if(renegotiate&&this.id<id)this.offer(id,pc);}
  async offer(id,pc){const offer=await pc.createOffer();await pc.setLocalDescription(offer);this.send({type:'signal',to:id,signal:{description:pc.localDescription}});}
  async signal(id,s){try{this.ensureVoice(id);const pc=this.peers.get(id);if(!pc)return;if(s.description){await pc.setRemoteDescription(s.description);if(s.description.type==='offer'){const a=await pc.createAnswer();await pc.setLocalDescription(a);this.send({type:'signal',to:id,signal:{description:pc.localDescription}});}else this.ensureVoice(id,true);}else if(s.candidate)await pc.addIceCandidate(s.candidate);}catch(e){console.warn('Voice negotiation:',e);}}
  send(m){if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify(m));}
  sendShot(origin,dir,near,far,range,team){if(!this.room||!this.g.started)return;this.send({type:'shot',shot:{origin:origin.toArray(),dir:dir.toArray(),near,far,range,team}});}
  receiveShot(id,team,shot){const r=this.remote.get(id),p=this.g.player;if(!r||!p.alive||!shot||this.g.mode.teams&&team===p.team)return;const origin=new THREE.Vector3(...shot.origin),dir=new THREE.Vector3(...shot.dir).normalize(),target=p.position.clone().add(new THREE.Vector3(0,1.05,0)),to=target.sub(origin),along=to.dot(dir);if(along<0||along>Math.min(220,Number(shot.range)||120))return;const closest=origin.clone().addScaledVector(dir,along);if(closest.distanceTo(target)>.62||!this.g.physics.lineOfSight(origin,target))return;const value=Number.isFinite(along<35?shot.near:shot.far)?(along<35?shot.near:shot.far):20,damage=Math.max(1,Math.min(100,value)),wasAlive=p.alive;r.proxy.position.copy(r.target);p.takeDamage(damage,r.proxy,{type:'bullet',origin,point:closest,dir,weapon:null,distance:along});if(wasAlive&&!p.alive)this.send({type:'player-down',killer:id});}
  update(dt){if(!this.room||this.ws?.readyState!==WebSocket.OPEN)return;this.last+=dt;if(this.last>=.05){this.last=0;const p=this.g.player.position;this.send({type:'state',state:{x:p.x,y:p.y,z:p.z,yaw:this.g.player.yaw}});}for(const r of this.remote.values()){r.root.position.lerp(r.target,Math.min(1,dt*12));r.root.rotation.y=r.yaw;r.proxy.position.copy(r.root.position);r.character.mixer.update(dt);}}
}

import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
const wss = new WebSocketServer({ host: '0.0.0.0', port: 8081 });
const rooms = new Map();
const send = (ws, data) => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };
function broadcast(room, data, except) { for (const p of rooms.get(room)?.values() || []) if (p.ws !== except) send(p.ws, data); }

function joinRoom(ws, roomCode, playerName, mode = 'tdm') {
  const room = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
  if (!room) return send(ws, { type: 'error', message: 'Enter a valid room code or select quick match.' });
  if (ws.room) rooms.get(ws.room)?.delete(ws.id);
  ws.room = room;
  if (!rooms.has(room)) {
    const r = new Map();
    r.mode = mode;
    rooms.set(room, r);
  }
  const players = rooms.get(room);
  if (players.size >= 8) return send(ws, { type: 'error', message: 'Battlefield is full (8 players maximum).' });
  const roster = [...players.values()].map(p => ({ id: p.id, name: p.name, state: p.state, team: p.team }));
  const team = players.size % 2;
  players.set(ws.id, { id: ws.id, name: String(playerName || 'Soldier').slice(0, 20), ws, state: null, team });
  players.hostId ||= ws.id;
  send(ws, { type: 'joined', room, roster, hostId: players.hostId, count: players.size, team, mode: players.mode || mode });
  broadcast(room, { type: 'peer-joined', id: ws.id, name: String(playerName || 'Soldier').slice(0, 20), count: players.size, hostId: players.hostId, team }, ws);
}

wss.on('connection', ws => {
  ws.id = randomUUID().slice(0, 8).toUpperCase(); ws.room = null;
  send(ws, { type: 'welcome', id: ws.id });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'quick-match') {
      const mode = ['duel', 'tdm', 'ffa', 'gungame'].includes(m.mode) ? m.mode : 'tdm';
      let foundRoom = null;
      for (const [key, r] of rooms.entries()) {
        if (key.startsWith(`PUB_${mode.toUpperCase()}`) && r.size < 8) {
          foundRoom = key;
          break;
        }
      }
      if (!foundRoom) {
        foundRoom = `PUB_${mode.toUpperCase()}_${Math.floor(Math.random() * 900 + 100)}`;
      }
      joinRoom(ws, foundRoom, m.name, mode);
      return;
    }
    if (m.type === 'join') {
      joinRoom(ws, m.room, m.name, m.mode || 'tdm');
      return;
    }
    const room = rooms.get(ws.room), me = room?.get(ws.id); if (!me) return;
    if (m.type === 'state') { me.state = m.state; broadcast(ws.room, { type: 'state', id: ws.id, state: m.state }, ws); }
    if (m.type === 'voice-ready') broadcast(ws.room, { type: 'voice-ready', id: ws.id }, ws);
    if (m.type === 'voice-active') broadcast(ws.room, { type: 'voice-active', id: ws.id, active: !!m.active }, ws);
    if (m.type === 'choose-mode' && ws.id === room.hostId && ['duel', 'tdm', 'ffa', 'gungame'].includes(m.mode)) {
      room.mode = m.mode;
      broadcast(ws.room, { type: 'match-mode', mode: m.mode, by: ws.id });
    }
    if (m.type === 'shot' && m.shot && ['origin','dir'].every(k=>Array.isArray(m.shot[k])&&m.shot[k].length===3&&m.shot[k].every(Number.isFinite))) broadcast(ws.room,{type:'shot',id:ws.id,team:me.team,shot:m.shot},ws);
    if (m.type === 'player-down' && typeof m.killer === 'string' && room.has(m.killer) && m.killer !== ws.id) broadcast(ws.room,{type:'player-down',victim:ws.id,killer:m.killer},ws);
    if (m.type === 'signal' && typeof m.to === 'string') { const target = room.get(m.to); if (target) send(target.ws, { type: 'signal', from: ws.id, signal: m.signal }); }
  });
  ws.on('close', () => { if (ws.room) { const r = rooms.get(ws.room); r?.delete(ws.id); if(r?.hostId===ws.id)r.hostId=r.keys().next().value||null; broadcast(ws.room, { type: 'peer-left', id: ws.id, count:r?.size||0, hostId:r?.hostId }); if (!r?.size) rooms.delete(ws.room); } });
});
console.log('Atomic Frontline multiplayer relay listening on :8081');

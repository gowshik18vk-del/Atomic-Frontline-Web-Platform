import 'dotenv/config';
import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { OAuth2Client } from 'google-auth-library';
const PORT = Number(process.env.PORT || 8081);
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;
const FIREBASE_API_KEY = process.env.VITE_FIREBASE_API_KEY || '';
const FIREBASE_PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID || '';
const profilesPath = resolve(process.env.ATOMIC_PROFILE_STORE || 'data/operator-profiles.json');
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
let profiles = {};
let profileWrite = Promise.resolve();
try { profiles = JSON.parse(await readFile(profilesPath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') console.error('Unable to read operator profiles:', error.message); }

function reply(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(data));
}
async function bodyJson(req) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 16_384) throw new Error('Request too large'); }
  return JSON.parse(body || '{}');
}
async function verifiedGoogleUser(credential) {
  if (!GOOGLE_CLIENT_ID) throw Object.assign(new Error('Google sign-in is not configured. Set GOOGLE_CLIENT_ID.'), { status: 503 });
  if (typeof credential !== 'string' || credential.length > 12_000) throw Object.assign(new Error('Invalid Google credential.'), { status: 400 });
  const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email_verified) throw Object.assign(new Error('Google account could not be verified.'), { status: 401 });
  return { id: payload.sub, email: payload.email || '', picture: payload.picture || '', googleName: payload.name || '' };
}
async function verifiedFirebasePlayer(idToken, requestedName) {
  if (!FIREBASE_API_KEY || !FIREBASE_PROJECT_ID) throw Object.assign(new Error('Firebase multiplayer identity is not configured.'), { status: 503 });
  if (typeof idToken !== 'string' || idToken.length > 12_000) throw Object.assign(new Error('Invalid Firebase sign-in token.'), { status: 400 });
  const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  const authData = await lookup.json();
  const user = authData?.users?.[0];
  if (!lookup.ok || !user?.localId) throw Object.assign(new Error('Firebase sign-in expired. Sign in again.'), { status: 401 });
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/players/${encodeURIComponent(user.localId)}?key=${encodeURIComponent(FIREBASE_API_KEY)}`;
  const response = await fetch(url, { headers: { authorization: `Bearer ${idToken}` } });
  const document = await response.json();
  const fields = document?.fields || {};
  const profileName = fields.nickname?.stringValue || '';
  const savedUid = fields.uid?.stringValue || '';
  if (!response.ok || savedUid !== user.localId || profileName.toLocaleLowerCase() !== String(requestedName || '').toLocaleLowerCase()) {
    throw Object.assign(new Error('Finish player setup or sign in again to use this callsign.'), { status: 401 });
  }
  return { id: user.localId, name: profileName, email: user.email || '', picture: user.photoUrl || '' };
}
async function saveProfiles() {
  const tmp = `${profilesPath}.tmp`;
  await mkdir(dirname(profilesPath), { recursive: true });
  await writeFile(tmp, JSON.stringify(profiles, null, 2), { encoding: 'utf8', mode: 0o600 });
  await rename(tmp, profilesPath);
}
const api = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && pathname === '/api/config') return reply(res, 200, { googleClientId: GOOGLE_CLIENT_ID || '' });
  if (req.method === 'GET' && pathname === '/api/players/search') {
    const q = (new URL(req.url, 'http://localhost').searchParams.get('q') || '').trim().toLowerCase();
    if (!q || q.length < 2) return reply(res, 200, { results: [] });
    const matches = [];
    for (const [id, prof] of Object.entries(profiles)) {
      if (prof.name && prof.name.toLowerCase().includes(q)) {
        matches.push({ id, name: prof.name, isOnline: onlineNames.has(prof.name.toLowerCase()), level: prof.stats?.wins ? Math.max(1, Math.floor(prof.stats.wins / 2) + 1) : 1 });
      }
    }
    for (const [nameKey, ws] of onlineNames.entries()) {
      if (nameKey.includes(q) && !matches.some(m => m.name.toLowerCase() === nameKey)) {
        matches.push({ id: ws.id, name: ws.playerName, isOnline: true, level: 1 });
      }
    }
    return reply(res, 200, { results: matches.slice(0, 10) });
  }
  if (req.method !== 'POST' || !['/api/auth/google', '/api/profile/name'].includes(pathname)) return reply(res, 404, { error: 'Not found' });
  try {
    const input = await bodyJson(req);
    if (req.url.startsWith('/api/auth/google')) {
      const user = await verifiedGoogleUser(input.credential);
      let profile = profiles[user.id];
      if (!profile) profile = { id: user.id, name: '', createdAt: new Date().toISOString(), stats: { matches: 0, wins: 0, kills: 0 } };
      profile.email = user.email; profile.picture = user.picture; profile.googleName = user.googleName; profile.lastLoginAt = new Date().toISOString();
      profiles[user.id] = profile;
      profileWrite = profileWrite.then(saveProfiles);
      await profileWrite;
      return reply(res, 200, { profile, needsName: !profile.name });
    }
    const user = await verifiedGoogleUser(input.credential);
    const name = String(input.name || '').trim().replace(/\s+/g, '_');
    if (!/^[\p{L}\p{N}_-]{3,20}$/u.test(name)) return reply(res, 400, { error: 'Choose a callsign of 3–20 letters, numbers, underscores, or hyphens.' });
    const existing = Object.values(profiles).find(p => p.name?.toLocaleLowerCase() === name.toLocaleLowerCase() && p.id !== user.id);
    if (existing) return reply(res, 409, { error: 'That callsign is already in use. Try another one.' });
    const profile = profiles[user.id];
    if (!profile) return reply(res, 401, { error: 'Sign in with Google first.' });
    profile.name = name;
    profileWrite = profileWrite.then(saveProfiles);
    await profileWrite;
    return reply(res, 200, { profile });
  } catch (error) {
    console.warn('Operator authentication request rejected:', error.message);
    return reply(res, error.status || (error instanceof SyntaxError ? 400 : 401), { error: error.status === 503 ? error.message : error.status === 400 ? error.message : 'Google sign-in could not be verified. Please try again.' });
  }
});
const wss = new WebSocketServer({ server: api, path: '/multiplayer', maxPayload: 16_384 });
const rooms = new Map();
const onlineNames = new Map();
const parties = new Map();
const send = (ws, data) => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };
function broadcast(room, data, except) { for (const p of rooms.get(room)?.values() || []) if (p.ws !== except) send(p.ws, data); }
function onlineList() { return [...onlineNames.values()].filter(ws => ws.playerName).map(ws => ws.playerName); }
function broadcastOnline() { const players = onlineList(); for (const ws of onlineNames.values()) send(ws, { type: 'online-list', players }); }

function joinRoom(ws, roomCode, playerName, mode = 'tdm', mapKey = 'dockyard') {
  const room = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
  if (!room) return send(ws, { type: 'error', message: 'The squad match could not be created. Please try again.' });
  if (ws.room === room) return;
  if (!rooms.has(room)) {
    const r = new Map();
    r.mode = mode;
    r.mapKey = mapKey === 'airdrop' ? 'airdrop' : 'dockyard';
    rooms.set(room, r);
  }
  const players = rooms.get(room);
  if (players.size >= 8) return send(ws, { type: 'error', message: 'Battlefield is full (8 players maximum).' });
  if (ws.room) rooms.get(ws.room)?.delete(ws.id);
  ws.room = room;
  const roster = [...players.values()].map(p => ({ id: p.id, name: p.name, state: p.state, team: p.team }));
  const team = players.size % 2;
  players.set(ws.id, { id: ws.id, name: String(playerName || 'Soldier').slice(0, 20), ws, state: null, team });
  players.hostId ||= ws.id;
  send(ws, { type: 'joined', room, roster, hostId: players.hostId, count: players.size, team, mode: players.mode || mode, mapKey: players.mapKey });
  broadcast(room, { type: 'peer-joined', id: ws.id, name: String(playerName || 'Soldier').slice(0, 20), count: players.size, hostId: players.hostId, team }, ws);
}

wss.on('connection', ws => {
  ws.id = randomUUID().slice(0, 8).toUpperCase(); ws.room = null;
  send(ws, { type: 'welcome', id: ws.id });
  ws.on('message', async raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'identify') {
      let name = String(m.name || '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 20);
      if (name.length < 3) return send(ws, { type: 'error', message: 'Choose a callsign with at least 3 characters.' });
      if (m.credential) {
        let user;
        if (m.provider === 'firebase') {
          try { user = await verifiedFirebasePlayer(m.credential, name); }
          catch (error) { return send(ws, { type: 'error', message: error.status === 503 ? error.message : error.status === 401 ? error.message : 'Firebase account verification failed. Sign in again.' }); }
          ws.userId = user.id; name = user.name;
        } else {
          try { user = await verifiedGoogleUser(m.credential); }
          catch { return send(ws, { type: 'error', message: 'Google account verification failed. Sign in again.' }); }
          const profile = profiles[user.id];
          const profileName = String(profile?.name || '').replace(/\s+/g, '_');
          if (!profileName || profileName.toLowerCase() !== name.toLowerCase()) return send(ws, { type: 'error', message: 'Your Google account has no saved callsign. Finish account setup first.' });
          ws.userId = user.id; name = profileName;
        }
      } else {
        const claimed = Object.values(profiles).find(profile => profile.name?.replace(/\s+/g, '_').toLowerCase() === name.toLowerCase());
        if (claimed) return send(ws, { type: 'error', message: 'That callsign is registered. Sign in with its Google account.' });
        ws.userId = null;
      }
      const key = name.toLocaleLowerCase();
      const current = onlineNames.get(key);
      if (current && current !== ws) return send(ws, { type: 'error', message: 'That callsign is already online. Choose a different one.' });
      if (ws.playerKey && ws.playerKey !== key && onlineNames.get(ws.playerKey) === ws) onlineNames.delete(ws.playerKey);
      ws.playerName = name; ws.playerKey = key; onlineNames.set(key, ws);
      broadcastOnline();
      return;
    }
    if (m.type === 'party-invite') {
      const targetName = String(m.to || '').trim().toLocaleLowerCase();
      const target = onlineNames.get(targetName);
      if (!ws.playerName) return send(ws, { type: 'error', message: 'Connect to the squad service first.' });
      if (!target || target === ws) return send(ws, { type: 'error', message: 'Friend is offline or unavailable.' });
      if (target.room) return send(ws, { type: 'error', message: `${target.playerName} is already in a match.` });
      let party = [...parties.values()].find(p => p.host === ws);
      if (!party) {
        const id = randomUUID().slice(0, 10).toUpperCase();
        party = { id, room: `PARTY_${id}`, host: ws, mode: ['duel','tdm','ffa','gungame'].includes(m.mode) ? m.mode : 'tdm', mapKey: m.mapKey === 'airdrop' ? 'airdrop' : 'dockyard', invited: new Set(), started: false };
        parties.set(id, party);
      }
      party.invited.add(target);
      send(target, { type: 'party-invitation', party: party.id, from: ws.playerName, mode: party.mode, mapKey: party.mapKey });
      send(ws, { type: 'party-invite-sent', to: target.playerName, party: party.id });
      return;
    }
    if (m.type === 'party-response') {
      const party = parties.get(String(m.party || ''));
      if (!party || !party.invited.has(ws)) return send(ws, { type: 'error', message: 'That squad invite has expired.' });
      party.invited.delete(ws);
      if (!m.accept) { send(party.host, { type: 'party-declined', name: ws.playerName }); return; }
      if (party.host.readyState !== 1) return send(ws, { type: 'error', message: 'The party host disconnected.' });
      if (!party.started) {
        party.started = true;
        joinRoom(party.host, party.room, party.host.playerName, party.mode, party.mapKey);
      }
      joinRoom(ws, party.room, ws.playerName, party.mode, party.mapKey);
      send(party.host, { type: 'party-member-joined', name: ws.playerName });
      return;
    }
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
      joinRoom(ws, foundRoom, m.name, mode, m.mapKey);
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
  ws.on('close', () => {
    if (ws.playerKey && onlineNames.get(ws.playerKey) === ws) onlineNames.delete(ws.playerKey);
    for (const [id, party] of parties) {
      if (party.host === ws) { for (const invited of party.invited) send(invited, { type: 'party-expired' }); parties.delete(id); }
      else party.invited.delete(ws);
    }
    broadcastOnline();
    if (ws.room) { const r = rooms.get(ws.room); r?.delete(ws.id); if(r?.hostId===ws.id)r.hostId=r.keys().next().value||null; broadcast(ws.room, { type: 'peer-left', id: ws.id, count:r?.size||0, hostId:r?.hostId }); if (!r?.size) rooms.delete(ws.room); }
  });
});
api.listen(PORT, '0.0.0.0', () => console.log(`Atomic Frontline API and multiplayer relay listening on :${PORT}`));

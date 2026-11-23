// Direct WebSocket protocol test against the relay (no browser): exercises identify + quick-match +
// state broadcast + timestamp.
import { WebSocket } from 'ws';
import { spawn } from 'child_process';

const NODE = 'C:/Users/Akshaya-Gowshik/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe';
const PORT = 8098;

const server = spawn(NODE, ['server/multiplayer.js'], {
  cwd: process.cwd(), env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', d => process.stdout.write('[server] ' + d));
server.stderr.on('data', d => process.stdout.write('[server:err] ' + d));
await new Promise(r => setTimeout(r, 2500));

let fail = 0;
function check(name, cond, detail) {
  if (!cond) { fail++; console.log('FAIL', name, detail ?? ''); }
  else console.log('PASS', name, detail ?? '');
}

function client(name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/multiplayer`);
  const msgs = [];
  ws.on('message', d => { try { msgs.push(JSON.parse(d.toString())); } catch {} });
  const ready = new Promise(res => ws.on('open', res));
  return { ws, msgs, ready, name };
}

const a = client('OPAL');
const b = client('NOVA');
await Promise.all([a.ready, b.ready]);
await new Promise(r => setTimeout(r, 200));

check('welcome received', a.msgs.some(m => m.type === 'welcome'), JSON.stringify(a.msgs[0]));

a.ws.send(JSON.stringify({ type: 'identify', name: 'OPAL' }));
b.ws.send(JSON.stringify({ type: 'identify', name: 'NOVA' }));
await new Promise(r => setTimeout(r, 300));

check('online-list received after identify', a.msgs.some(m => m.type === 'online-list'),
  JSON.stringify(a.msgs.filter(m => m.type === 'online-list').pop()));

a.ws.send(JSON.stringify({ type: 'quick-match', mode: 'tdm', name: 'OPAL', mapKey: 'dockyard' }));
await new Promise(r => setTimeout(r, 400));
const joinedA = a.msgs.find(m => m.type === 'joined');
check('A joined a room', !!joinedA, JSON.stringify(joinedA));
check('A roster excludes A itself', joinedA && !joinedA.roster.some(p => p.name === 'OPAL'),
  JSON.stringify(joinedA?.roster));

b.ws.send(JSON.stringify({ type: 'quick-match', mode: 'tdm', name: 'NOVA', mapKey: 'dockyard' }));
await new Promise(r => setTimeout(r, 500));
const joinedB = b.msgs.find(m => m.type === 'joined');
check('B joined the SAME room', joinedA && joinedB && joinedA.room === joinedB.room,
  `A=${joinedA?.room} B=${joinedB?.room}`);
check('B roster contains A', joinedB?.roster?.some(p => p.name === 'OPAL'), JSON.stringify(joinedB?.roster));
check('teams are balanced', joinedA && joinedB && joinedA.team !== joinedB.team,
  `A.team=${joinedA?.team} B.team=${joinedB?.team}`);
check('A got peer-joined for B', a.msgs.some(m => m.type === 'peer-joined' && m.name === 'NOVA'));

// State broadcast with timestamp
b.msgs.length = 0;
a.ws.send(JSON.stringify({ type: 'state', state: { x: 10, y: 0, z: 20, yaw: 1.5 } }));
await new Promise(r => setTimeout(r, 300));
const stateMsg = b.msgs.filter(m => m.type === 'state').pop();
check('B received A state', !!stateMsg, JSON.stringify(stateMsg));
check('state carries a server timestamp', stateMsg && typeof stateMsg.ts === 'number' && stateMsg.ts > 0,
  `ts=${stateMsg?.ts}`);
check('state values are intact', stateMsg?.state?.x === 10 && stateMsg?.state?.z === 20,
  JSON.stringify(stateMsg?.state));

// Peer-left
b.msgs.length = 0;
a.ws.close();
await new Promise(r => setTimeout(r, 400));
check('B got peer-left when A disconnected', b.msgs.some(m => m.type === 'peer-left'),
  JSON.stringify(b.msgs));

// Server must still be alive after all of that
check('relay process still running', !server.killed && server.exitCode === null, `exitCode=${server.exitCode}`);

console.log(fail === 0 ? '\nALL RELAY PROTOCOL TESTS PASS' : `\n${fail} FAILURES`);
b.ws.close();
await new Promise(r => setTimeout(r, 200));
server.kill();

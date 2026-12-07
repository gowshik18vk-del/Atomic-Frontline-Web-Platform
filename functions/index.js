const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const crypto = require('node:crypto');
const { scryptSync, timingSafeEqual } = crypto;
admin.initializeApp();
const db = admin.firestore();
const rtdb = admin.database();
const FieldValue = admin.firestore.FieldValue;
const MODES = new Set(['br-solo', 'br-duo', 'br-squad', 'strike-squad']);
const MAPS = new Set(['airdrop', 'dockyard', 'ashfall']);
const fail = (code, message) => { throw new HttpsError(code, message); };
function uidOf(req) { if (!req.auth) fail('unauthenticated', 'Sign in required.'); return req.auth.uid; }
function clean(v, max = 32) { return String(v || '').trim().slice(0, max); }
function shortId() { return crypto.randomBytes(4).toString('hex').toUpperCase(); }
function roomCode() { return crypto.randomBytes(3).toString('hex').toUpperCase(); }
function validMode(mode, map) { if (!MODES.has(mode) || !MAPS.has(map)) fail('invalid-argument', 'Choose a supported mode and map.'); }
async function player(uid) { const s = await db.doc(`users/${uid}`).get(); if (!s.exists) fail('failed-precondition', 'Finish setting up your operator profile first.'); return s.data(); }
async function squadFor(uid) {
  const s = await db.collection('squadMembers').doc(uid).get();
  if (!s.exists) fail('failed-precondition', 'You are not in a squad.');
  const ref = db.doc(`squads/${s.data().squadId}`), snap = await ref.get();
  if (!snap.exists) fail('not-found', 'Squad no longer exists.');
  return { ref, data: snap.data(), id: snap.id };
}
function liveSquad(data) { return { hostUid: data.hostUid, mode: data.mode, map: data.map, maxSize: data.maxSize, members: data.members || {}, createdAt: data.createdAt?.toMillis?.() || Date.now() }; }

exports.ensurePublicProfile = onCall(async (req) => {
  const uid = uidOf(req), userRef = db.doc(`users/${uid}`), supplied = clean(req.data?.displayName, 20), avatar = clean(req.data?.avatar, 20);
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(userRef);
    if (existing.exists && existing.data().playerId) {
      const data = existing.data();
      if (data.ruby === undefined || data.gold === undefined) tx.set(userRef, { ruby: data.ruby ?? 1000, gold: data.gold ?? 25000, ownedSkins: data.ownedSkins || [], inventory: data.inventory || [] }, { merge: true });
      return { ...data, ruby: data.ruby ?? 1000, gold: data.gold ?? 25000, uid };
    }
    let id, idRef, taken;
    for (let i = 0; i < 8; i++) { id = `AF-${shortId()}`; idRef = db.doc(`playerIds/${id}`); taken = await tx.get(idRef); if (!taken.exists) break; id = null; }
    if (!id) fail('resource-exhausted', 'Could not assign a Player ID. Try again.');
    const profile = { uid, playerId: id, displayName: supplied || req.auth.token.name || 'Operator', avatar: ['recon','vanguard','phantom','sentinel'].includes(avatar) ? avatar : 'recon', level: 1, ruby: 1000, gold: 25000, ownedSkins: [], inventory: [], pity: 0, lastFreeDraw: '', createdAt: FieldValue.serverTimestamp() };
    tx.set(userRef, profile, { merge: true }); tx.set(idRef, { uid });
    return profile;
  });
});

exports.sendFriendRequest = onCall(async (req) => {
  const uid = uidOf(req), playerId = clean(req.data?.playerId, 16).toUpperCase();
  if (!/^AF-[A-F0-9]{8}$/.test(playerId)) fail('invalid-argument', 'Enter a valid Player ID.');
  const target = await db.doc(`playerIds/${playerId}`).get();
  if (!target.exists) fail('not-found', 'Player ID not found.');
  const toUid = target.data().uid;
  if (toUid === uid) fail('invalid-argument', 'You cannot add yourself.');
  const id = [uid, toUid].sort().join('_'); const ref = db.doc(`friendRequests/${id}`);
  await db.runTransaction(async (tx) => {
    const [friend, prior] = await Promise.all([tx.get(db.doc(`friends/${uid}/list/${toUid}`)), tx.get(ref)]);
    if (friend.exists) fail('already-exists', 'This operator is already your friend.');
    const since = prior.exists ? prior.data().createdAt?.toMillis?.() : 0;
    if (since && Date.now() - since < 30_000) fail('resource-exhausted', 'Please wait before sending another request.');
    tx.set(ref, { fromUid: uid, toUid, status: 'pending', createdAt: FieldValue.serverTimestamp() });
  }); return { requestId: id };
});

exports.respondFriendRequest = onCall(async (req) => {
  const uid = uidOf(req), id = clean(req.data?.requestId, 160), accept = req.data?.accept === true, ref = db.doc(`friendRequests/${id}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists || s.data().toUid !== uid || s.data().status !== 'pending') fail('not-found', 'Request is no longer available.');
    const from = s.data().fromUid;
    tx.update(ref, { status: accept ? 'accepted' : 'declined', respondedAt: FieldValue.serverTimestamp() });
    if (accept) {
      const [a,b] = await Promise.all([tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(`users/${from}`))]);
      tx.set(db.doc(`friends/${uid}/list/${from}`), { uid: from, playerId: b.data()?.playerId || '', displayName: b.data()?.displayName || 'Operator', since: FieldValue.serverTimestamp() });
      tx.set(db.doc(`friends/${from}/list/${uid}`), { uid, playerId: a.data()?.playerId || '', displayName: a.data()?.displayName || 'Operator', since: FieldValue.serverTimestamp() });
    }
  }); return { status: accept ? 'accepted' : 'declined' };
});

exports.createSquad = onCall(async (req) => {
  const uid = uidOf(req), mode = clean(req.data?.mode), map = clean(req.data?.map); validMode(mode, map); const profile = await player(uid);
  const existing = await db.doc(`squadMembers/${uid}`).get(); if (existing.exists) return { squadId: existing.data().squadId };
  const id = shortId(), squadRef = db.doc(`squads/${id}`);
  const data = { hostUid: uid, mode, map, maxSize: mode === 'br-solo' ? 1 : mode === 'br-duo' ? 2 : 4, members: { [uid]: { ready: true, displayName: profile.displayName || 'Operator', joinedAt: Date.now() } }, createdAt: FieldValue.serverTimestamp() };
  await db.runTransaction(async (tx) => { if ((await tx.get(db.doc(`squadMembers/${uid}`))).exists) fail('already-exists', 'Already in a squad.'); tx.create(squadRef, data); tx.create(db.doc(`squadMembers/${uid}`), { squadId: id }); });
  await rtdb.ref(`squads/${id}`).set(liveSquad(data)); await rtdb.ref(`status/${uid}/squadId`).set(id); return { squadId: id };
});
exports.getMySquad = onCall(async (req) => { const uid=uidOf(req), member=await db.doc(`squadMembers/${uid}`).get(); if(!member.exists)return {squadId:null,squad:null}; const squadId=member.data().squadId, squad=await db.doc(`squads/${squadId}`).get(); return squad.exists?{squadId,squad:squad.data()}:{squadId:null,squad:null}; });

exports.sendInvite = onCall(async (req) => {
  const uid = uidOf(req), toUid = clean(req.data?.toUid, 128); if (!toUid || toUid === uid) fail('invalid-argument', 'Choose another player.');
  const { id: squadId, data } = await squadFor(uid); if (data.hostUid !== uid) fail('permission-denied', 'Only the host can invite players.');
  if (Object.keys(data.members || {}).length >= data.maxSize) fail('resource-exhausted', 'Your squad is full.');
  const friend = await db.doc(`friends/${uid}/list/${toUid}`).get(); if (!friend.exists) fail('permission-denied', 'Add this player as a friend first.');
  const inviteId = `${squadId}_${uid}_${toUid}`, now = Date.now(), inviteRef = db.doc(`invites/${inviteId}`), previous = await inviteRef.get();
  const previousAt = previous.data()?.createdAt?.toMillis?.() || 0;
  if (previous.exists && (previous.data().status === 'pending' && previous.data().expiresAt > now || now - previousAt < 30_000)) fail('resource-exhausted', 'An invite is already pending or was sent recently.');
  await inviteRef.set({ fromUid: uid, toUid, squadId, status: 'pending', createdAt: FieldValue.serverTimestamp(), expiresAt: now + 60_000 });
  return { inviteId, expiresAt: now + 60_000 };
});

exports.respondInvite = onCall(async (req) => {
  const uid = uidOf(req), inviteId = clean(req.data?.inviteId, 180), accept = req.data?.accept === true, ref = db.doc(`invites/${inviteId}`);
  let squadId;
  await db.runTransaction(async (tx) => {
    const inv = await tx.get(ref); if (!inv.exists || inv.data().toUid !== uid || inv.data().status !== 'pending' || inv.data().expiresAt < Date.now()) fail('deadline-exceeded', 'This invite expired.');
    squadId = inv.data().squadId; const sqRef = db.doc(`squads/${squadId}`), sq = await tx.get(sqRef), profile = accept ? await tx.get(db.doc(`users/${uid}`)) : null, membership = accept ? await tx.get(db.doc(`squadMembers/${uid}`)) : null;
    if (accept && membership?.exists) fail('failed-precondition', 'Leave your current squad before accepting this invite.');
    if (accept && (!sq.exists || Object.keys(sq.data().members || {}).length >= sq.data().maxSize)) fail('resource-exhausted', 'That squad is no longer available.');
    tx.update(ref, { status: accept ? 'accepted' : 'declined', respondedAt: FieldValue.serverTimestamp() });
    if (!accept) return;
    tx.set(sqRef, { members: { ...sq.data().members, [uid]: { ready: false, displayName: profile?.data()?.displayName || 'Operator', joinedAt: Date.now() } } }, { merge: true }); tx.set(db.doc(`squadMembers/${uid}`), { squadId });
  });
  if (accept) { const s = await db.doc(`squads/${squadId}`).get(); await rtdb.ref(`squads/${squadId}`).set(liveSquad(s.data())); await rtdb.ref(`status/${uid}/squadId`).set(squadId); }
  return { status: accept ? 'accepted' : 'declined', squadId: accept ? squadId : undefined };
});

exports.joinByCode = onCall(async (req) => {
  const uid = uidOf(req), code = clean(req.data?.code, 12).toUpperCase(), ref = db.doc(`squads/${code}`), profile = await player(uid);
  await db.runTransaction(async (tx) => { const [sq, m] = await Promise.all([tx.get(ref), tx.get(db.doc(`squadMembers/${uid}`))]); if (!sq.exists) fail('not-found','Squad not found.'); if (m.exists) fail('already-exists','Leave your current squad first.'); if (Object.keys(sq.data().members||{}).length >= sq.data().maxSize) fail('resource-exhausted','Squad is full.'); tx.update(ref,{members:{...sq.data().members,[uid]:{ready:false,displayName:profile.displayName||'Operator',joinedAt:Date.now()}}}); tx.create(db.doc(`squadMembers/${uid}`),{squadId:code}); });
  await rtdb.ref(`squads/${code}`).set(liveSquad((await ref.get()).data())); await rtdb.ref(`status/${uid}/squadId`).set(code); return { squadId: code };
});

async function removeMember(uid, targetUid, force = false) {
  const { ref, data, id } = await squadFor(uid);
  if (!force && uid !== targetUid && data.hostUid !== uid) fail('permission-denied','Only the host can remove a member.');
  if (!data.members?.[targetUid]) fail('not-found','Member not found.');
  const members = { ...data.members }; delete members[targetUid]; const nextHost = data.hostUid === targetUid ? Object.keys(members)[0] || null : data.hostUid;
  await db.runTransaction(async (tx) => { tx.delete(db.doc(`squadMembers/${targetUid}`)); if (!Object.keys(members).length) tx.delete(ref); else tx.update(ref,{members,hostUid:nextHost}); });
  if (!Object.keys(members).length) await rtdb.ref(`squads/${id}`).remove(); else await rtdb.ref(`squads/${id}`).set(liveSquad({ ...data, members, hostUid: nextHost }));
  await rtdb.ref(`status/${targetUid}/squadId`).set(null);
}
exports.leaveSquad = onCall(async (req) => { const uid=uidOf(req); await removeMember(uid,uid,true); return { left:true }; });
exports.kickMember = onCall(async (req) => { const uid=uidOf(req), target=clean(req.data?.uid,128); if(uid===target) fail('invalid-argument','Use Leave Squad.'); await removeMember(uid,target); return { kicked:true }; });
exports.setMode = onCall(async (req) => { const uid=uidOf(req), mode=clean(req.data?.mode), map=clean(req.data?.map); validMode(mode,map); const {ref,data,id}=await squadFor(uid); if(data.hostUid!==uid) fail('permission-denied','Only the host can change the mode.'); const maxSize=mode==='br-solo'?1:mode==='br-duo'?2:4; if(Object.keys(data.members).length>maxSize) fail('failed-precondition','Remove members before selecting this mode.'); await ref.update({mode,map,maxSize}); await rtdb.ref(`squads/${id}`).update({mode,map,maxSize}); return {mode,map,maxSize}; });
exports.setReady = onCall(async (req) => { const uid=uidOf(req), ready=req.data?.ready===true, {ref,data,id}=await squadFor(uid); const members={...data.members,[uid]:{...data.members[uid],ready}}; await ref.update({members}); await rtdb.ref(`squads/${id}/members`).set(members); return {ready}; });

exports.createPrivateMatch = onCall(async (req) => {
  const uid=uidOf(req), d=req.data||{}, mode=clean(d.mode), map=clean(d.map); validMode(mode,map);
  const size=Number(d.teamSize||4), maxPlayers=Number(d.maxPlayers||16), spectators=Number(d.spectatorSlots||2), speed=Number(d.movementSpeed||1), hp=Number(d.hp||200), jump=Number(d.jumpHeight||1);
  if(![1,2,4].includes(size)||maxPlayers<2||maxPlayers>32||spectators<0||spectators>8||speed<0.75||speed>1.25||hp<100||hp>300||jump<0.75||jump>1.25) fail('invalid-argument','Private match settings are outside supported limits.');
  const password=String(d.password||'').slice(0,32); if(password&&password.length<4)fail('invalid-argument','Use at least four characters for a room password.');
  const today=new Date().toISOString().slice(0,10), userRef=db.doc(`users/${uid}`), code=roomCode(), salt=password?crypto.randomBytes(16).toString('hex'):null, passHash=password?`${salt}:${scryptSync(password,salt,32).toString('hex')}`:null;
  await db.runTransaction(async(tx)=>{ const user=await tx.get(userRef); if(!user.exists) fail('failed-precondition','Complete your profile first.'); const userData=user.data(), inventory=[...(userData.inventory||[])]; const used=userData.roomPassDate===today; const purchasedPass=inventory.findIndex((x)=>x.id==='room_pass'); if(used&&purchasedPass<0) fail('failed-precondition','Your daily Room Pass has already been used.'); if(used) inventory.splice(purchasedPass,1); tx.update(userRef,{roomPassDate:used?userData.roomPassDate:today,inventory}); tx.create(db.doc(`rooms/${code}`),{code,hostUid:uid,mode,map,teamSize:size,maxPlayers,spectatorSlots:spectators,settings:{movementSpeed:speed,hp,jumpHeight:jump},passwordHash:passHash,players:{[uid]:{team:1,ready:true}},createdAt:FieldValue.serverTimestamp(),expiresAt:Date.now()+6*60*60*1000}); });
  return {code};
});
exports.joinPrivateMatch = onCall(async(req)=>{const uid=uidOf(req),code=clean(req.data?.code,8).toUpperCase(),password=String(req.data?.password||'').slice(0,32),ref=db.doc(`rooms/${code}`);await player(uid);let result;await db.runTransaction(async(tx)=>{const s=await tx.get(ref);if(!s.exists||s.data().expiresAt<Date.now())fail('not-found','Room not found or expired.');const d=s.data();let valid=d.passwordHash===null&&!password;if(d.passwordHash&&password){const [salt,hash]=d.passwordHash.split(':');if(salt&&hash){const actual=scryptSync(password,salt,32),expected=Buffer.from(hash,'hex');valid=actual.length===expected.length&&timingSafeEqual(actual,expected);}}if(!valid)fail('permission-denied','Incorrect room password.');const players={...d.players};if(!players[uid]&&Object.keys(players).length>=d.maxPlayers)fail('resource-exhausted','Room is full.');players[uid]={team:Object.keys(players).length%d.teamSize+1,ready:false};tx.update(ref,{players});result={code,mode:d.mode,map:d.map,players};});return result;});

exports.atomicDraw = onCall(async(req) => {
  const uid=uidOf(req), free=req.data?.free===true, ref=db.doc(`users/${uid}`), skins=['redline_ak','longwatch_awm','ironveil_ak'], outfits=['nightglass_recon'];
  let result;
  await db.runTransaction(async(tx)=>{
    const snap=await tx.get(ref);if(!snap.exists)fail('failed-precondition','Complete your profile first.');const d=snap.data(),today=new Date().toISOString().slice(0,10);
    if(free&&d.lastFreeDraw===today)fail('failed-precondition','Your daily free draw has already been used.');
    if(!free&&(d.ruby||0)<250)fail('failed-precondition','You need 250 Ruby for a draw.');
    const owned=d.ownedSkins||[], ownedOutfits=d.ownedOutfits||[], pity=d.pity||0; let prize;
    if(pity>=9){const available=[...skins.filter((x)=>!owned.includes(x)).map((id)=>({type:'skin',id})),...outfits.filter((x)=>!ownedOutfits.includes(x)).map((id)=>({type:'outfit',id}))], pool=available.length?available:[...skins.map((id)=>({type:'skin',id})),...outfits.map((id)=>({type:'outfit',id}))];prize=pool[crypto.randomInt(pool.length)];}
    else {const n=crypto.randomInt(1000);prize=n<500?{type:'ruby',amount:50}:n<800?{type:'ruby',amount:125}:n<950?{type:'ruby',amount:250}:n<965?{type:'skin',id:skins[0]}:n<980?{type:'skin',id:skins[1]}:n<995?{type:'skin',id:skins[2]}:n<998?{type:'outfit',id:outfits[0]}:{type:'ruby',amount:1000};}
    let ruby=(d.ruby||0)-(free?0:250), nextOwned=[...owned], nextOutfits=[...ownedOutfits], nextEquippedOutfit=d.equippedOutfit||null, converted=false;
    if(prize.type==='skin'){if(nextOwned.includes(prize.id)){ruby+=500;prize={type:'ruby',amount:500,duplicate:prize.id};converted=true;}else nextOwned.push(prize.id);}
    if(prize.type==='outfit'){if(nextOutfits.includes(prize.id)){ruby+=500;prize={type:'ruby',amount:500,duplicate:prize.id};converted=true;}else {nextOutfits.push(prize.id);nextEquippedOutfit ||= prize.id;}}
    if(prize.type==='ruby') ruby+=prize.amount;
    const nextPity=converted||['skin','outfit'].includes(prize.type)?0:Math.min(9,pity+1);
    tx.update(ref,{ruby,ownedSkins:nextOwned,ownedOutfits:nextOutfits,equippedOutfit:nextEquippedOutfit,pity:nextPity,lastFreeDraw:free?today:(d.lastFreeDraw||'')});
    result={prize,ruby,ownedSkins:nextOwned,ownedOutfits:nextOutfits,equippedOutfit:nextEquippedOutfit,pity:nextPity,lastFreeDraw:free?today:(d.lastFreeDraw||'')};
  });return result;
});

exports.purchaseItem = onCall(async(req)=>{
  const uid=uidOf(req), id=clean(req.data?.itemId,32), catalog={room_pass:{currency:'gold',cost:5000},field_crate:{currency:'gold',cost:1200}}, item=catalog[id];if(!item)fail('invalid-argument','Item is not available.');
  const ref=db.doc(`users/${uid}`);let result;
  await db.runTransaction(async(tx)=>{const s=await tx.get(ref);if(!s.exists)fail('failed-precondition','Complete your profile first.');const d=s.data(),balance=Number(d[item.currency]||0);if(balance<item.cost)fail('failed-precondition',`Not enough ${item.currency}.`);const inventory=[...(d.inventory||[]),{id,grantedAt:Date.now()}];tx.update(ref,{[item.currency]:balance-item.cost,inventory});result={currency:item.currency,balance:balance-item.cost,inventory};});return result;
});

exports.scheduledCleanup = onSchedule('every 5 minutes', async () => {
  const now=Date.now(); const rooms=await db.collection('rooms').where('expiresAt','<',now).limit(200).get(); const batch=db.batch(); rooms.docs.forEach((d)=>batch.delete(d.ref));
  const invites=await db.collection('invites').where('status','==','pending').where('expiresAt','<',now).limit(200).get(); invites.docs.forEach((d)=>batch.update(d.ref,{status:'expired'})); await batch.commit();
  const squads=await db.collection('squads').where('createdAt','<',admin.firestore.Timestamp.fromMillis(now-24*60*60*1000)).limit(200).get();
  for(const s of squads.docs){for(const memberUid of Object.keys(s.data().members||{})){await db.doc(`squadMembers/${memberUid}`).delete();await rtdb.ref(`status/${memberUid}/squadId`).set(null);}await s.ref.delete();await rtdb.ref(`squads/${s.id}`).remove();}
});

const ADMIN_CODE_SALT = 'atomic-frontline-admin-v1:';
const DEFAULT_ADMIN_CODE_HASH = 'b4e5359e6bc03c9587aaa3d100ba22d92664c1fde934e83df278a75cbbfa419b';

function hashAdminCode(code) {
  return crypto.createHash('sha256').update(ADMIN_CODE_SALT + String(code || '')).digest();
}

exports.claimAdminAccess = onCall(async (req) => {
  const uid = uidOf(req);
  const submitted = String(req.data?.code || '').trim();
  if (!submitted || submitted.length > 64) fail('invalid-argument', 'Invalid admin access code.');
  const expectedHex = process.env.ADMIN_ACCESS_CODE
    ? crypto.createHash('sha256').update(ADMIN_CODE_SALT + process.env.ADMIN_ACCESS_CODE).digest('hex')
    : DEFAULT_ADMIN_CODE_HASH;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = hashAdminCode(submitted);
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    fail('permission-denied', 'Invalid admin access code.');
  }
  await db.doc(`admins/${uid}`).set({
    uid,
    email: req.auth.token.email || '',
    grantedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await admin.auth().setCustomUserClaims(uid, { ...(req.auth.token || {}), admin: true });
  return { authorized: true, uid };
});

exports.createPlaySession = onCall(async (req) => {
  const uid = uidOf(req);
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 60 * 60 * 1000;
  const sessionId = crypto.randomUUID();
  return {
    authorized: true,
    uid,
    email: req.auth.token.email || '',
    sessionId,
    issuedAt,
    expiresAt,
  };
});

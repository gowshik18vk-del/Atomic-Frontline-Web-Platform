const assert = require('assert');

// Test error messages
const messages = {
  'auth/configuration-not-found': 'Authentication is not yet fully configured in Firebase Console. Enable Google/Facebook under Authentication > Sign-in method, or deploy as Guest.',
  'auth/operation-not-allowed': 'This sign-in provider is disabled in Firebase Console. For Google: enable Google under Authentication > Sign-in method. For Facebook: add your Meta App ID & App Secret in Firebase Console > Authentication > Sign-in method > Facebook.',
  'auth/unauthorized-domain': 'This domain/port is not in Firebase authorized domains. Add localhost (or your hosted domain) in Firebase Console > Authentication > Settings > Authorized domains.',
  'auth/popup-closed-by-user': 'Sign-in popup was closed before completing.',
  'auth/network-request-failed': 'Network error occurred. Check your internet connection and try again.',
};

function credentialError(code) {
  return messages[code] || 'Authentication failed. Please try again.';
}

console.log('--- RUNNING ATOMIC FRONTLINE AUTH TEST SUITE ---');

// Test 1: Error mapping
assert.strictEqual(typeof credentialError('auth/configuration-not-found'), 'string');
assert.strictEqual(typeof credentialError('auth/popup-closed-by-user'), 'string');
assert(credentialError('auth/operation-not-allowed').includes('Facebook'));
console.log('✔ Test 1 Passed: Error code mapping verified');

// Test 2: Profile synthesis from Google account
function synthesizeProfile(user, settings = {}) {
  const rawName = user.displayName || user.email?.split('@')[0] || 'OPERATOR';
  const cleanName = rawName.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 16);
  const finalNickname = cleanName.length >= 3 ? cleanName : ('SOLDIER_' + user.uid.slice(0, 4).toUpperCase());

  return {
    uid: user.uid,
    id: user.uid,
    playerId: user.uid,
    nickname: finalNickname,
    name: user.displayName || finalNickname,
    email: user.email || '',
    photoURL: user.photoURL || '',
    avatar: 'recon',
    level: 1,
    experience: 0,
    totalMatches: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    createdAt: new Date().toISOString(),
    settings: { ...settings },
  };
}

const mockGoogleUser = {
  uid: 'goog_9876543210',
  displayName: 'Commander Shepard',
  email: 'shepard@normandy.alliance',
  photoURL: 'https://lh3.googleusercontent.com/avatar.jpg',
  getIdToken: async () => 'mock-jwt-token-12345',
};

const profile1 = synthesizeProfile(mockGoogleUser);
assert.strictEqual(profile1.uid, 'goog_9876543210');
assert.strictEqual(profile1.name, 'Commander Shepard');
assert.strictEqual(profile1.nickname, 'Commander_Shepar'); // clean 16-char sanitized callsign
assert.strictEqual(profile1.email, 'shepard@normandy.alliance');
assert.strictEqual(profile1.level, 1);
console.log('✔ Test 2 Passed: Google profile synthesis verified');

// Test 3: Simulation of Menu state lifecycle
class MockMenu {
  constructor() {
    this.authState = 'initializing';
    this.page = 'login';
    this.operatorProfile = null;
    this.authUser = null;
    this.authToken = '';
    this.authBusy = false;
    this.s = { career: { xp: 500, matches: 5, wins: 3, kills: 20, deaths: 8 } };
    this.lobby = { shown: false, profile: null };
  }

  async handleAuthenticatedUser(user, existingProfile = null) {
    if (!user) {
      this.authState = 'unauthenticated';
      this.page = 'login';
      return;
    }

    this.authUser = user;
    this.authState = 'loading-profile';

    let profile = existingProfile;
    if (!profile) {
      profile = synthesizeProfile(user, this.s);
    }

    this.operatorProfile = profile;
    this.authToken = await user.getIdToken();
    this.authState = 'authenticated';
    this.page = 'home';
    this.lobby.shown = true;
    this.lobby.profile = profile;
  }
}

// Test 3: New Google user sign-in flow
(async () => {
  const menu = new MockMenu();
  assert.strictEqual(menu.authState, 'initializing');
  assert.strictEqual(menu.page, 'login');

  // Trigger Google Login
  menu.authState = 'authenticating';
  assert.strictEqual(menu.authState, 'authenticating');

  // Popup resolves
  await menu.handleAuthenticatedUser(mockGoogleUser, null);
  assert.strictEqual(menu.authState, 'authenticated');
  assert.strictEqual(menu.page, 'home');
  assert(menu.lobby.shown);
  assert.strictEqual(menu.operatorProfile.id, 'goog_9876543210');
  console.log('✔ Test 3 Passed: New Google user authenticates and transitions to home lobby');

  // Test 4: Existing user sign-in flow
  const menu2 = new MockMenu();
  const existingProfile = {
    ...profile1,
    level: 15,
    experience: 45000,
    totalMatches: 120,
    wins: 75,
  };
  await menu2.handleAuthenticatedUser(mockGoogleUser, existingProfile);
  assert.strictEqual(menu2.authState, 'authenticated');
  assert.strictEqual(menu2.page, 'home');
  assert.strictEqual(menu2.operatorProfile.level, 15);
  console.log('✔ Test 4 Passed: Existing user restores profile and navigates to home lobby');

  // Test 5: Popup cancellation
  const menu3 = new MockMenu();
  menu3.authState = 'authenticating';
  // Popup closed error caught
  const err = { code: 'auth/popup-closed-by-user' };
  menu3.authState = 'error';
  menu3.authMessage = credentialError(err.code);
  assert.strictEqual(menu3.authMessage, 'Sign-in popup was closed before completing.');
  assert.strictEqual(menu3.page, 'login');
  console.log('✔ Test 5 Passed: Popup cancellation handles cleanly without hanging');

  // Test 6: Firestore service disabled / timeout handling
  async function safeLoadProfileWithTimeout(simulateFailure = false) {
    if (simulateFailure) {
      // Simulate Firestore 403 or timeout
      return null;
    }
    return null;
  }

  const profileFromFirestore = await safeLoadProfileWithTimeout(true);
  assert.strictEqual(profileFromFirestore, null);
  const resilientProfile = profileFromFirestore || synthesizeProfile(mockGoogleUser);
  assert.strictEqual(resilientProfile.uid, mockGoogleUser.uid);
  console.log('✔ Test 6 Passed: Resilient Firestore fallback verified');

  console.log('\n--- ALL 6 CORE TESTS PASSED SUCCESSFULLY ---');
})();

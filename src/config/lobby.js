/** Original lobby labels and supported mode/map settings. */
export const LOBBY_CONFIG = Object.freeze({
  colors: { ink: '#080b0d', panel: '#121719', gold: '#efbd46', orange: '#ed762d' },
  maps: [
    { id: 'airdrop', name: 'AIRDROP WARZONE', type: 'BATTLE ROYALE' },
    { id: 'dockyard', name: 'DOCKYARD HARBOR', type: 'STRIKE SQUAD' },
  ],
  modes: [
    { id: 'br-solo', label: 'Battle Royale · Solo', map: 'airdrop', maxSize: 1 },
    { id: 'br-duo', label: 'Battle Royale · Duo', map: 'airdrop', maxSize: 2 },
    { id: 'br-squad', label: 'Battle Royale · Squad', map: 'airdrop', maxSize: 4 },
    { id: 'strike-squad', label: 'Strike Squad · 4v4', map: 'dockyard', maxSize: 4, rounds: 7, wins: 4, buyPhaseSeconds: 18, startingCoins: 500 },
  ],
  events: [
    { title: 'REDLINE OPERATION', detail: 'Deploy to the warzone · limited-time objectives' },
    { title: 'DAILY REQUISITION', detail: 'Sign in to claim your field supply' },
  ],
});

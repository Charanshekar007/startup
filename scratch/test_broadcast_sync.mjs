/**
 * Test Suite: EZKORA Broadcast Sync & Latest-Snapshot Offline Queue
 *
 * Verifies:
 * 1. Empty config stays 'idle' without throwing or calling fetch.
 * 2. Offline failure transitions broadcastSyncService into 'retrying' without throwing.
 * 3. Multiple rapid updates while offline collapse into ONLY the latest snapshot on recovery.
 * 4. deliverySequence and lastEvent are preserved in the final delivered payload.
 * 5. Overlay URL generation respects apiBaseUrl and overlayBaseUrl.
 */

// Polyfill window.localStorage for Node test runner before importing AsyncStorage
if (typeof window === 'undefined') {
  const store = {};
  global.window = {
    localStorage: {
      getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
      setItem: (key, val) => { store[key] = String(val); },
      removeItem: (key) => { delete store[key]; },
      clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
    },
  };
}

import assert from 'assert';
import { broadcastSyncService } from '../src/services/broadcastSyncService.js';

async function runTests() {
  console.log('===============================================================');
  console.log('EZKORA — BROADCAST SYNC & LATEST-SNAPSHOT QUEUE TEST SUITE');
  console.log('===============================================================\n');

  const matchId = 'match_broadcast_test_1';
  const recordedRequests = [];
  let isOnline = true;

  global.fetch = async (url, options = {}) => {
    const parsedBody = options.body ? JSON.parse(options.body) : null;
    if (!isOnline) {
      throw new Error('Network request failed (simulated offline)');
    }
    recordedRequests.push({ url, method: options.method, body: parsedBody });
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true };
      },
    };
  };

  // 1. Unconfigured broadcast URL stays idle without throwing
  await broadcastSyncService.setBroadcastConfig({ apiBaseUrl: '', overlayBaseUrl: '' });
  await broadcastSyncService.pushSnapshot(matchId, {
    status: 'Live',
    scoreA: '0/0',
    oversA: '0.0 Ov',
    liveState: { deliverySequence: 1, lastEvent: { id: 'evt_1', type: 'RUN', label: '0 RUNS', runs: 0 } },
  });
  assert.strictEqual(broadcastSyncService.getSyncStatus(matchId).status, 'idle', 'Unconfigured URL must remain idle');
  assert.strictEqual(recordedRequests.length, 0, 'Unconfigured URL must not call fetch');
  console.log('  ✅ [PASS] Unconfigured broadcast URL remains idle without throwing');

  // 2. Configure broadcast URL & verify overlay URL generation
  const cfg = await broadcastSyncService.setBroadcastConfig({
    apiBaseUrl: 'http://192.168.1.5:4000/',
  });
  assert.strictEqual(cfg.apiBaseUrl, 'http://192.168.1.5:4000');
  assert.strictEqual(
    broadcastSyncService.getOverlayUrl(matchId),
    'http://192.168.1.5:4000/overlay/match_broadcast_test_1'
  );
  console.log('  ✅ [PASS] Broadcast config normalizes trailing slash and builds overlay URL');

  // 3. Offline failure puts broadcastSyncService into 'retrying' without throwing
  const statusHistory = [];
  const unsub = broadcastSyncService.subscribeSyncStatus(matchId, (st) => {
    statusHistory.push(st.status);
  });

  isOnline = false;
  await broadcastSyncService.pushSnapshot(matchId, {
    status: 'Live',
    scoreA: '1/0',
    oversA: '0.1 Ov',
    matchSituationText: 'Team A batting (1/0, 0.1 Ov)',
    liveState: {
      deliverySequence: 1,
      lastEvent: { id: 'evt_1_100', type: 'RUN', label: '1 RUN', runs: 1 },
    },
  });

  const offlineStatus = broadcastSyncService.getSyncStatus(matchId);
  assert.strictEqual(offlineStatus.status, 'retrying', 'Offline failure must put status into retrying');
  assert.ok(offlineStatus.lastError, 'Offline failure must record lastError');
  console.log('  ✅ [PASS] Offline failure puts broadcastSyncService into retrying without throwing');

  // 4. Rapid updates while offline collapse into ONLY the latest snapshot
  await broadcastSyncService.pushSnapshot(matchId, {
    status: 'Live',
    scoreA: '5/0',
    oversA: '0.2 Ov',
    liveState: {
      deliverySequence: 2,
      lastEvent: { id: 'evt_2_200', type: 'FOUR', label: 'FOUR', runs: 4 },
    },
  });
  await broadcastSyncService.pushSnapshot(matchId, {
    status: 'Live',
    scoreA: '5/1',
    oversA: '0.3 Ov',
    liveState: {
      deliverySequence: 3,
      lastEvent: { id: 'evt_3_300', type: 'WICKET', label: 'WICKET', runs: 0 },
    },
  });
  await broadcastSyncService.pushSnapshot(matchId, {
    status: 'Live',
    scoreA: '11/1',
    oversA: '0.4 Ov',
    matchSituationText: 'Team A batting (11/1, 0.4 Ov)',
    liveState: {
      deliverySequence: 4,
      lastEvent: { id: 'evt_4_400', type: 'SIX', label: 'SIX', runs: 6 },
    },
  });

  assert.strictEqual(recordedRequests.length, 0, 'No successful requests should be recorded while offline');

  // Recover connectivity and wait for single 2500ms retry timer
  isOnline = true;
  await new Promise((resolve) => setTimeout(resolve, 2750));

  assert.strictEqual(recordedRequests.length, 1, 'Multiple offline updates must collapse into ONLY 1 delivered snapshot');
  const delivered = recordedRequests[0];
  assert.strictEqual(delivered.url, 'http://192.168.1.5:4000/api/matches/match_broadcast_test_1/state');
  assert.strictEqual(delivered.method, 'POST');
  assert.strictEqual(delivered.body.deliverySequence, 4, 'Latest deliverySequence (4) must be preserved');
  assert.deepStrictEqual(
    delivered.body.liveState.lastEvent,
    { id: 'evt_4_400', type: 'SIX', label: 'SIX', runs: 6 },
    'Latest lastEvent must be preserved in final delivered payload'
  );
  assert.strictEqual(delivered.body.scoreA, '11/1');

  const recoveredStatus = broadcastSyncService.getSyncStatus(matchId);
  assert.strictEqual(recoveredStatus.status, 'synced', 'Status must transition to synced after recovery');
  assert.strictEqual(recoveredStatus.lastError, null, 'lastError must clear after synced');
  assert.ok(typeof recoveredStatus.lastSyncedAt === 'number', 'lastSyncedAt timestamp must be set');
  assert.ok(statusHistory.includes('retrying') && statusHistory.includes('synced'));

  unsub();
  console.log('  ✅ [PASS] Rapid offline updates collapsed into ONLY latest snapshot (seq 4, SIX)');
  console.log('  ✅ [PASS] Status transitioned cleanly to synced with deliverySequence & lastEvent preserved');
  console.log('\n===============================================================');
  console.log('ALL BROADCAST SYNC TESTS PASSED SUCCESSFULLY!');
  console.log('===============================================================');
}

runTests().catch((err) => {
  console.error('\n❌ Broadcast sync test failed:', err);
  process.exit(1);
});

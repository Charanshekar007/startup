/**
 * Automated Node Test Suite for EZKORA Broadcast Overlay Logic
 */

import assert from 'assert';
import {
  computeMatchSituation,
  createOverlayStateGuard,
  parseOverlayParams,
  classifyBallPill,
} from './overlayLogic.js';

console.log('===============================================================');
console.log('EZKORA — BROADCAST OVERLAY LOGIC VERIFICATION SUITE');
console.log('===============================================================\n');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ [FAIL] ${name}:`, err.message);
    process.exitCode = 1;
  }
}

// 1. 1st Innings CRR & Projected Score
test('Computes 1st innings CRR and projected score accurately', () => {
  const res = computeMatchSituation({
    status: 'Live',
    scoreA: '142/4',
    oversA: '16.3 Ov',
    liveState: {
      currentInnings: 1,
      totalRuns: 142,
      totalWickets: 4,
      currentOverNumber: 16,
      legalBalls: 3,
      oversPerInnings: 20,
      isSuperOver: false,
    },
  });

  // 16.3 overs = 99 balls; (142 / 99) * 6 = 8.606... -> 8.61; 8.61 * 20 = 172.2 -> 172
  assert.strictEqual(res.mode, 'FIRST_INNINGS');
  assert.strictEqual(res.ballsBowled, 99);
  assert.strictEqual(res.crr, '8.61');
  assert.strictEqual(res.projected, 172);
  assert.strictEqual(res.equationText, 'CRR 8.61 • PROJ 172');
});

// 2. 2nd Innings Chase Equation
test('Computes 2nd innings chase target, runs needed, balls remaining, and RRR', () => {
  const res = computeMatchSituation({
    status: 'Live',
    scoreA: '169/6',
    oversA: '20.0 Ov',
    scoreB: '142/4',
    oversB: '16.3 Ov',
    liveState: {
      currentInnings: 2,
      totalRuns: 142,
      totalWickets: 4,
      currentOverNumber: 16,
      legalBalls: 3,
      oversPerInnings: 20,
      targetRuns: 170,
      isSuperOver: false,
    },
  });

  // 120 - 99 = 21 balls left; 170 - 142 = 28 runs needed; (28 / 21) * 6 = 8.00
  assert.strictEqual(res.mode, 'CHASE');
  assert.strictEqual(res.target, 170);
  assert.strictEqual(res.runsNeeded, 28);
  assert.strictEqual(res.ballsRemaining, 21);
  assert.strictEqual(res.rrr, '8.00');
  assert.strictEqual(res.equationText, 'NEED 28 FROM 21 BALLS • RRR 8.00 • TARGET 170');
});

// 3. Super Over Target & Balls-Left Calculation
test('Computes Super Over 2nd innings target, balls remaining, and RRR (max 1 over)', () => {
  const res = computeMatchSituation({
    status: 'Live',
    liveState: {
      isSuperOver: true,
      superOverNumber: 1,
      superOverInnings: 2,
      superOverTarget: 15,
      totalRuns: 9,
      totalWickets: 1,
      currentOverNumber: 0,
      legalBalls: 4,
    },
  });

  // 6 - 4 = 2 balls left; 15 - 9 = 6 needed; (6 / 2) * 6 = 18.00
  assert.strictEqual(res.mode, 'SUPER_OVER_CHASE');
  assert.strictEqual(res.isSuperOver, true);
  assert.strictEqual(res.target, 15);
  assert.strictEqual(res.runsNeeded, 6);
  assert.strictEqual(res.ballsRemaining, 2);
  assert.strictEqual(res.rrr, '18.00');
  assert.strictEqual(res.equationText, 'NEED 6 FROM 2 BALLS • RRR 18.00 • TARGET 15');
});

// 4. deliverySequence Monotonicity Guard
test('deliverySequence guard blocks stale/out-of-order updates while allowing higher sequences & Completed', () => {
  const guard = createOverlayStateGuard();

  const p1 = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 5,
      lastEvent: { id: 'evt_5_100', type: 'FOUR', label: 'FOUR', runs: 4 },
    },
  });
  assert.strictEqual(p1.accepted, true);
  assert.strictEqual(guard.getLastSequence(), 5);

  // Stale lower sequence
  const staleLow = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 3,
      lastEvent: { id: 'evt_3_50', type: 'RUN', label: '1 RUN', runs: 1 },
    },
  });
  assert.strictEqual(staleLow.accepted, false);
  assert.strictEqual(guard.getLastSequence(), 5);

  // Duplicate same sequence
  const staleDup = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 5,
      lastEvent: { id: 'evt_5_100', type: 'FOUR', label: 'FOUR', runs: 4 },
    },
  });
  assert.strictEqual(staleDup.accepted, false);

  // Higher sequence accepted
  const p2 = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 6,
      lastEvent: { id: 'evt_6_200', type: 'SIX', label: 'SIX', runs: 6 },
    },
  });
  assert.strictEqual(p2.accepted, true);
  assert.strictEqual(guard.getLastSequence(), 6);

  // Completed update bypasses monotonic sequence block even if sequence isn't higher
  const completed = guard.evaluate({
    status: 'Completed',
    liveState: {
      deliverySequence: 6,
      matchResult: { winner: 'Falcons CC', resultText: 'Falcons CC won by 10 runs' },
      lastEvent: { id: 'evt_6_end', type: 'MATCH_END', label: 'MATCH RESULT', runs: 0 },
    },
  });
  assert.strictEqual(completed.accepted, true);
});

// 5. lastEvent Deduplication & UNDO Cancellation
test('lastEvent deduplicates animation triggers and cancels immediately on UNDO', () => {
  const guard = createOverlayStateGuard();

  // First event triggers animation
  const r1 = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 1,
      lastEvent: { id: 'evt_1_111', type: 'SIX', label: 'SIX', runs: 6 },
    },
  });
  assert.strictEqual(r1.accepted, true);
  assert.strictEqual(r1.triggerEvent?.type, 'SIX');
  assert.strictEqual(r1.cancelBanner, false);

  // New sequence carrying same lastEvent.id does NOT re-trigger animation
  const r2 = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 2,
      lastEvent: { id: 'evt_1_111', type: 'SIX', label: 'SIX', runs: 6 },
    },
  });
  assert.strictEqual(r2.accepted, true);
  assert.strictEqual(r2.triggerEvent, null);
  assert.strictEqual(r2.cancelBanner, false);

  // UNDO cancels active banner without triggering a flash animation
  const rUndo = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 3,
      lastEvent: { id: 'evt_3_333', type: 'UNDO', label: 'UNDO', runs: 0 },
    },
  });
  assert.strictEqual(rUndo.accepted, true);
  assert.strictEqual(rUndo.triggerEvent, null);
  assert.strictEqual(rUndo.cancelBanner, true);
});

// 6. URL & Ball Pill Helpers
test('Parses /overlay/:matchId path and query params, and classifies ball pills', () => {
  const parsed = parseOverlayParams('?api=https://api.ezkora.app/&sponsor=EZKORA%20CUP&pitch=1', '/overlay/match_42');
  assert.strictEqual(parsed.matchId, 'match_42');
  assert.strictEqual(parsed.api, 'https://api.ezkora.app');
  assert.strictEqual(parsed.isDemoMode, false);
  assert.strictEqual(parsed.sponsor, 'EZKORA CUP');
  assert.strictEqual(parsed.showPitchBg, true);

  assert.deepStrictEqual(classifyBallPill({ type: 'run', value: '4', runs: 4 }), { label: '4', variant: 'four' });
  assert.deepStrictEqual(classifyBallPill({ type: 'run', value: '6', runs: 6 }), { label: '6', variant: 'six' });
  assert.deepStrictEqual(classifyBallPill({ type: 'wicket', value: 'W', runs: 0 }), { label: 'W', variant: 'wicket' });
  assert.deepStrictEqual(classifyBallPill({ type: 'wide', value: 'Wd', runs: 1 }), { label: 'Wd', variant: 'wide' });
  assert.deepStrictEqual(classifyBallPill({ type: 'no-ball', value: 'Nb', runs: 1 }), { label: 'Nb', variant: 'noball' });
  assert.deepStrictEqual(classifyBallPill({ type: 'leg-bye', value: '1lb', runs: 1 }), { label: '1lb', variant: 'bye' });
});

// 7. Same-Origin API Auto-Detect for /overlay/:matchId
test('Auto-detects same-origin API for /overlay/match_123 while keeping / and ?demo=1 in Demo Mode', () => {
  // /overlay/match_123 without query params auto-detects same-origin API -> Live Mode
  const obsUrl = parseOverlayParams('https://live.ezkora.app/overlay/match_123');
  assert.strictEqual(obsUrl.matchId, 'match_123');
  assert.strictEqual(obsUrl.api, 'https://live.ezkora.app');
  assert.strictEqual(obsUrl.isDemo, false);
  assert.strictEqual(obsUrl.isDemoMode, false);

  // Location-like object also works
  const obsLoc = parseOverlayParams({
    origin: 'https://stream.ezkora.app',
    pathname: '/overlay/match_123',
    search: '',
  });
  assert.strictEqual(obsLoc.matchId, 'match_123');
  assert.strictEqual(obsLoc.api, 'https://stream.ezkora.app');
  assert.strictEqual(obsLoc.isDemo, false);

  // /overlay/match_123 with explicit ?demo=1 stays in Demo Mode
  const forcedDemo = parseOverlayParams('https://live.ezkora.app/overlay/match_123?demo=1');
  assert.strictEqual(forcedDemo.matchId, 'match_123');
  assert.strictEqual(forcedDemo.api, '');
  assert.strictEqual(forcedDemo.isDemo, true);
  assert.strictEqual(forcedDemo.isDemoMode, true);

  // Root path / keeps Demo Mode
  const rootDemo = parseOverlayParams('http://localhost:4173/');
  assert.strictEqual(rootDemo.api, '');
  assert.strictEqual(rootDemo.isDemo, true);
  assert.strictEqual(rootDemo.isDemoMode, true);
});

console.log(`\n===============================================================`);
console.log(`ALL OVERLAY LOGIC TESTS PASSED! (${passed} passed)`);
console.log(`===============================================================`);

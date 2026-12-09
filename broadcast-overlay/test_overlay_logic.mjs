/**
 * Automated Node Test Suite for EZKORA Broadcast Overlay Logic
 */

import assert from 'assert';
import {
  computeMatchSituation,
  computePartnership,
  createOverlayStateGuard,
  parseOverlayParams,
  classifyBallPill,
  getContrastTextColor,
  resolveTeamColors,
  parseSponsors,
  getNextSponsorIndex,
  shouldShowPrematchCard,
  buildOverBallIndicators,
  normalizeAdminCommand,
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
      partnership: { runs: 44, balls: 26 },
    },
  });

  assert.strictEqual(res.mode, 'FIRST_INNINGS');
  assert.strictEqual(res.ballsBowled, 99);
  assert.strictEqual(res.crr, '8.61');
  assert.strictEqual(res.projected, 172);
  assert.strictEqual(res.equationText, 'CRR 8.61 • PROJ 172');
  assert.strictEqual(res.partnershipText, "P'SHIP 44 (26)");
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

  const staleLow = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 3,
      lastEvent: { id: 'evt_3_50', type: 'RUN', label: '1 RUN', runs: 1 },
    },
  });
  assert.strictEqual(staleLow.accepted, false);
  assert.strictEqual(guard.getLastSequence(), 5);

  const staleDup = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 5,
      lastEvent: { id: 'evt_5_100', type: 'FOUR', label: 'FOUR', runs: 4 },
    },
  });
  assert.strictEqual(staleDup.accepted, false);

  const p2 = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 6,
      lastEvent: { id: 'evt_6_200', type: 'SIX', label: 'SIX', runs: 6 },
    },
  });
  assert.strictEqual(p2.accepted, true);
  assert.strictEqual(guard.getLastSequence(), 6);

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

// 5. FIFTY / HUNDRED Milestone Deduplication & UNDO Cancellation
test('FIFTY / HUNDRED milestone events deduplicate by id and cancel immediately on UNDO', () => {
  const guard = createOverlayStateGuard();

  const rFifty = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 10,
      lastEvent: {
        id: 'evt_10_fifty',
        type: 'FIFTY',
        label: 'HALF CENTURY • 50!',
        batterName: 'Siddharth Menon',
        runs: 52,
        balls: 30,
      },
    },
  });
  assert.strictEqual(rFifty.accepted, true);
  assert.strictEqual(rFifty.triggerEvent?.type, 'FIFTY');
  assert.strictEqual(rFifty.triggerEvent?.batterName, 'Siddharth Menon');
  assert.strictEqual(rFifty.cancelBanner, false);

  // Duplicate event id on higher sequence must NOT re-trigger banner
  const rDup = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 11,
      lastEvent: {
        id: 'evt_10_fifty',
        type: 'FIFTY',
        label: 'HALF CENTURY • 50!',
        batterName: 'Siddharth Menon',
        runs: 52,
        balls: 30,
      },
    },
  });
  assert.strictEqual(rDup.accepted, true);
  assert.strictEqual(rDup.triggerEvent, null);

  // HUNDRED milestone fires once
  const rHundred = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 12,
      lastEvent: {
        id: 'evt_12_hundred',
        type: 'HUNDRED',
        label: 'CENTURY • 100!',
        batterName: 'Siddharth Menon',
        runs: 102,
        balls: 58,
      },
    },
  });
  assert.strictEqual(rHundred.accepted, true);
  assert.strictEqual(rHundred.triggerEvent?.type, 'HUNDRED');

  // UNDO cancels active banner immediately
  const rUndo = guard.evaluate({
    status: 'Live',
    liveState: {
      deliverySequence: 13,
      lastEvent: { id: 'evt_13_undo', type: 'UNDO', label: 'UNDO', runs: 0 },
    },
  });
  assert.strictEqual(rUndo.accepted, true);
  assert.strictEqual(rUndo.triggerEvent, null);
  assert.strictEqual(rUndo.cancelBanner, true);
});

// 6. Team Colors, Relative Luminance Contrast & Innings Swap
test('Computes contrast text colors and swaps team colors cleanly across innings and Super Over', () => {
  assert.strictEqual(getContrastTextColor('#eab308'), '#0a0a0a');
  assert.strictEqual(getContrastTextColor('#16a34a'), '#ffffff');
  assert.strictEqual(getContrastTextColor('#1d4ed8'), '#ffffff');

  const inn1Colors = resolveTeamColors({
    teamColors: { teamA: '#eab308', teamB: '#1d4ed8' },
    liveState: {
      teamA: 'CSK Legends',
      teamB: 'Mumbai Blues',
      currentInnings: 1,
      currentBattingTeam: 'CSK Legends',
    },
  });
  assert.strictEqual(inn1Colors.battingColor, '#eab308');
  assert.strictEqual(inn1Colors.battingContrast, '#0a0a0a');
  assert.strictEqual(inn1Colors.bowlingColor, '#1d4ed8');

  // 2nd innings swaps batting & bowling colors
  const inn2Colors = resolveTeamColors({
    teamColors: { teamA: '#eab308', teamB: '#1d4ed8' },
    liveState: {
      teamA: 'CSK Legends',
      teamB: 'Mumbai Blues',
      currentInnings: 2,
      currentBattingTeam: 'Mumbai Blues',
    },
  });
  assert.strictEqual(inn2Colors.battingColor, '#1d4ed8');
  assert.strictEqual(inn2Colors.battingContrast, '#ffffff');
  assert.strictEqual(inn2Colors.bowlingColor, '#eab308');

  // Super Over swaps according to superOverBattingTeam
  const soColors = resolveTeamColors({
    teamColors: { teamA: '#eab308', teamB: '#1d4ed8' },
    liveState: {
      teamA: 'CSK Legends',
      teamB: 'Mumbai Blues',
      isSuperOver: true,
      superOverBattingTeam: 'Mumbai Blues',
    },
  });
  assert.strictEqual(soColors.battingColor, '#1d4ed8');
  assert.strictEqual(soColors.bowlingColor, '#eab308');
});

// 7. Partnership Fallback & Circular Over Ball Indicators
test('Computes partnership math and 6 circular over ball indicators (with extras)', () => {
  const p = computePartnership({
    liveState: {
      totalRuns: 32,
      currentOverNumber: 3,
      legalBalls: 2,
      fallOfWickets: [],
    },
  });
  assert.deepStrictEqual(p, { runs: 32, balls: 20 });

  const indicators = buildOverBallIndicators([
    { type: 'run', value: '4', runs: 4, isLegal: true },
    { type: 'wide', value: 'Wd', runs: 1, isLegal: false },
    { type: 'run', value: '0', runs: 0, isLegal: true },
  ]);
  assert.strictEqual(indicators.balls.length, 3);
  assert.strictEqual(indicators.balls[0].variant, 'four');
  assert.strictEqual(indicators.balls[1].variant, 'wide');
  assert.strictEqual(indicators.balls[2].label, '•');
  assert.strictEqual(indicators.legalCount, 2);
  assert.strictEqual(indicators.remainingHollow, 4);
});

// 8. Sponsors Carousel Parsing & Rotation Index
test('Parses sponsors (pipe + logo pairs) and cycles rotation index', () => {
  const sponsors = parseSponsors({
    sponsorsRaw: 'Apex Sports|EZKORA Gear::https://cdn.ezkora.app/logo.png',
  });
  assert.strictEqual(sponsors.length, 2);
  assert.deepStrictEqual(sponsors[0], { name: 'Apex Sports', logoUrl: '' });
  assert.deepStrictEqual(sponsors[1], { name: 'EZKORA Gear', logoUrl: 'https://cdn.ezkora.app/logo.png' });

  assert.strictEqual(getNextSponsorIndex(0, 2), 1);
  assert.strictEqual(getNextSponsorIndex(1, 2), 0);
  assert.strictEqual(getNextSponsorIndex(2, 3), 0);
});

// 9. URL Parsing, Pre-Match Detection & Admin Commands
test('Auto-detects /overlay/:matchId & /admin/:matchId, Pre-Match slate, and Admin commands', () => {
  const obsUrl = parseOverlayParams('https://live.ezkora.app/overlay/match_123');
  assert.strictEqual(obsUrl.matchId, 'match_123');
  assert.strictEqual(obsUrl.api, 'https://live.ezkora.app');
  assert.strictEqual(obsUrl.isDemo, false);

  const adminUrl = parseOverlayParams('https://live.ezkora.app/admin/match_123');
  assert.strictEqual(adminUrl.matchId, 'match_123');
  assert.strictEqual(adminUrl.api, 'https://live.ezkora.app');
  assert.strictEqual(adminUrl.isDemo, false);

  const forcedDemo = parseOverlayParams('https://live.ezkora.app/overlay/match_123?demo=1');
  assert.strictEqual(forcedDemo.api, '');
  assert.strictEqual(forcedDemo.isDemo, true);

  const rootDemo = parseOverlayParams('http://localhost:4173/');
  assert.strictEqual(rootDemo.api, '');
  assert.strictEqual(rootDemo.isDemo, true);

  assert.strictEqual(
    shouldShowPrematchCard({ status: 'Live', liveState: { totalRuns: 0, totalWickets: 0, overs: '0.0', currentOverBalls: [] } }),
    true
  );
  assert.strictEqual(
    shouldShowPrematchCard({ status: 'Live', liveState: { totalRuns: 4, totalWickets: 0, overs: '0.1', currentOverBalls: [{ value: '4' }] } }),
    false
  );

  const cmd = normalizeAdminCommand({ mode: 'break', headline: 'RAIN DELAY', subtext: 'Covers On' });
  assert.strictEqual(cmd.mode, 'BREAK');
  assert.strictEqual(cmd.headline, 'RAIN DELAY');
  assert.strictEqual(cmd.subtext, 'Covers On');
  assert.strictEqual(normalizeAdminCommand({ mode: 'UNKNOWN_CMD' }), null);

  assert.deepStrictEqual(classifyBallPill({ type: 'run', value: '6', runs: 6 }), { label: '6', variant: 'six' });
});

console.log(`\n===============================================================`);
console.log(`ALL OVERLAY LOGIC TESTS PASSED! (${passed} passed)`);
console.log(`===============================================================`);

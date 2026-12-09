/**
 * EZKORA Broadcast Overlay — Interactive Mock Cricket Simulator
 *
 * Emits authentic EZKORA broadcastSyncService / LiveScoringScreen payloads
 * including teamColors, partnership, Playing XIs, battersScorecard,
 * bowlerStatsMap, and 50/100 milestone events.
 */

const FALCONS_SQUAD = [
  { id: 'f1', name: 'Arjun Rao', role: 'Batter' },
  { id: 'f2', name: 'Vikram Nair', role: 'Batter' },
  { id: 'f3', name: 'Rohan Kulkarni', role: 'Batter' },
  { id: 'f4', name: 'Siddharth Menon', role: 'All-Rounder' },
  { id: 'f5', name: 'Devansh Joshi', role: 'WK-Batter' },
  { id: 'f6', name: 'Kabir Verma', role: 'All-Rounder' },
  { id: 'f7', name: 'Aditya Sharma', role: 'Bowler' },
  { id: 'f8', name: 'Karthikeya S', role: 'Bowler' },
  { id: 'f9', name: 'Rishabh Bhat', role: 'Bowler' },
  { id: 'f10', name: 'Anirudh Das', role: 'Bowler' },
  { id: 'f11', name: 'Harsha Hegde', role: 'Bowler' },
];

const WARRIORS_SQUAD = [
  { id: 'w1', name: 'Pranav Iyer', role: 'Batter' },
  { id: 'w2', name: 'Aakash Malhotra', role: 'Batter' },
  { id: 'w3', name: 'Nikhil Shetty', role: 'WK-Batter' },
  { id: 'w4', name: 'Yashwant Gowda', role: 'Batter' },
  { id: 'w5', name: 'Tanmay Deshmukh', role: 'All-Rounder' },
  { id: 'w6', name: 'Harshil Patel', role: 'All-Rounder' },
  { id: 'w7', name: 'Varun Reddy', role: 'Bowler' },
  { id: 'w8', name: 'Samarth Hegde', role: 'Bowler' },
  { id: 'w9', name: 'Prateek Jain', role: 'Bowler' },
  { id: 'w10', name: 'Kiran Deshpande', role: 'Bowler' },
  { id: 'w11', name: 'Manish Kamath', role: 'Bowler' },
];

const BOWLERS_A = [
  { id: 'f8', name: 'Karthikeya S' },
  { id: 'f9', name: 'Rishabh Bhat' },
  { id: 'f10', name: 'Anirudh Das' },
];

const BOWLERS_B = [
  { id: 'w7', name: 'Varun Reddy' },
  { id: 'w8', name: 'Samarth Hegde' },
  { id: 'w9', name: 'Prateek Jain' },
];

function buildInitialBattersScorecard(squad, striker, nonStriker) {
  return squad.map((p, idx) => {
    if (p.id === striker.id) {
      return {
        ...p,
        runs: striker.runs,
        balls: striker.balls,
        fours: striker.fours || 0,
        sixes: striker.sixes || 0,
        status: 'not out',
        dismissal: 'batting',
      };
    }
    if (p.id === nonStriker.id) {
      return {
        ...p,
        runs: nonStriker.runs,
        balls: nonStriker.balls,
        fours: nonStriker.fours || 0,
        sixes: nonStriker.sixes || 0,
        status: 'not out',
        dismissal: 'batting',
      };
    }
    if (idx < 3) {
      return {
        ...p,
        runs: 24 - idx * 4,
        balls: 16 - idx * 2,
        fours: 2,
        sixes: idx === 0 ? 1 : 0,
        status: 'out',
        dismissal: 'c Shetty b Reddy',
      };
    }
    return { ...p, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet to bat', dismissal: '' };
  });
}

function buildInitialBowlerMap(bowlersPool, activeBowler) {
  const map = {};
  bowlersPool.forEach((b, idx) => {
    if (b.id === activeBowler.id) {
      const parts = String(activeBowler.overs || '0.0').split('.');
      map[b.id] = {
        id: b.id,
        name: b.name,
        overs: parseInt(parts[0], 10) || 0,
        balls: parseInt(parts[1], 10) || 0,
        maidens: activeBowler.maidens || 0,
        runsConceded: activeBowler.runsConceded || 0,
        wickets: activeBowler.wickets || 0,
      };
    } else {
      map[b.id] = {
        id: b.id,
        name: b.name,
        overs: 3 + (idx % 2),
        balls: 0,
        maidens: idx === 1 ? 1 : 0,
        runsConceded: 24 + idx * 7,
        wickets: idx === 1 ? 1 : 0,
      };
    }
  });
  return map;
}

export function createMockMatchSimulator(matchId = 'demo_match_1') {
  let seq = 1;
  const history = [];

  const initialStriker = { id: 'f4', name: 'Siddharth Menon', runs: 48, balls: 29, fours: 5, sixes: 2 };
  const initialNonStriker = { id: 'f5', name: 'Devansh Joshi', runs: 22, balls: 15, fours: 2, sixes: 1 };
  const initialBowler = { id: 'w7', name: 'Varun Reddy', overs: '3.3', maidens: 0, runsConceded: 27, wickets: 2 };

  let state = {
    matchId,
    teamA: 'Falcons CC',
    teamB: 'Warriors XI',
    teamColors: { teamA: '#16a34a', teamB: '#0284c7' },
    format: 'T20',
    venue: 'Chinnaswamy Annexe Ground',
    tossInfo: 'Falcons CC won the toss and elected to Bat',
    tournamentName: 'EZKORA PREMIER T20',
    oversPerInnings: 20,
    status: 'Live',
    currentInnings: 1,
    totalRuns: 142,
    totalWickets: 4,
    currentOverNumber: 16,
    legalBalls: 3,
    extrasTotal: 8,
    targetRuns: null,
    isSuperOver: false,
    superOverNumber: 1,
    superOverInnings: 1,
    superOverTarget: null,
    superOverBattingTeam: 'Warriors XI',
    superOverBowlingTeam: 'Falcons CC',
    superOverInnings1Summary: null,
    superOvers: [],
    firstInningsSummary: null,
    secondInningsSummary: null,
    matchResult: null,
    striker: { ...initialStriker },
    nonStriker: { ...initialNonStriker },
    bowler: { ...initialBowler },
    partnership: { runs: 44, balls: 26 },
    battersScorecard: buildInitialBattersScorecard(FALCONS_SQUAD, initialStriker, initialNonStriker),
    bowlerStatsMap: buildInitialBowlerMap(BOWLERS_B, initialBowler),
    playingXI_A: FALCONS_SQUAD,
    playingXI_B: WARRIORS_SQUAD,
    nextBatterIdx: 5,
    currentOverBalls: [
      { type: 'run', value: '1', runs: 1, isLegal: true },
      { type: 'run', value: '4', runs: 4, isLegal: true },
      { type: 'run', value: '0', runs: 0, isLegal: true },
    ],
    commentaryList: [
      { id: 'c_init', over: '16.3', text: 'Varun Reddy to Siddharth Menon, no run, good length delivery.' },
    ],
    lastEvent: null,
  };

  const cloneState = () => JSON.parse(JSON.stringify(state));

  const pushHistory = () => {
    history.push(cloneState());
    if (history.length > 40) history.shift();
  };

  const formatOvers = (overNum, balls) => `${overNum}.${balls}`;

  const syncScorecardWithActive = () => {
    state.battersScorecard = state.battersScorecard.map((b) => {
      if (b.id === state.striker.id) {
        return {
          ...b,
          runs: state.striker.runs,
          balls: state.striker.balls,
          fours: state.striker.fours || 0,
          sixes: state.striker.sixes || 0,
          status: 'not out',
          dismissal: 'batting',
        };
      }
      if (b.id === state.nonStriker.id) {
        return {
          ...b,
          runs: state.nonStriker.runs,
          balls: state.nonStriker.balls,
          fours: state.nonStriker.fours || 0,
          sixes: state.nonStriker.sixes || 0,
          status: 'not out',
          dismissal: 'batting',
        };
      }
      return b;
    });

    const parts = String(state.bowler.overs || '0.0').split('.');
    state.bowlerStatsMap[state.bowler.id] = {
      id: state.bowler.id,
      name: state.bowler.name,
      overs: parseInt(parts[0], 10) || 0,
      balls: parseInt(parts[1], 10) || 0,
      maidens: state.bowler.maidens || 0,
      runsConceded: state.bowler.runsConceded || 0,
      wickets: state.bowler.wickets || 0,
    };
  };

  const toBroadcastPayload = () => {
    syncScorecardWithActive();
    const oversFormatted = formatOvers(state.currentOverNumber, state.legalBalls);
    const currentBattingTeam = state.isSuperOver
      ? state.superOverBattingTeam
      : state.currentInnings === 1
      ? state.teamA
      : state.teamB;
    const currentBowlingTeam = state.isSuperOver
      ? state.superOverBowlingTeam
      : state.currentInnings === 1
      ? state.teamB
      : state.teamA;

    const scoreA =
      state.currentInnings === 1 && !state.isSuperOver
        ? `${state.totalRuns}/${state.totalWickets}`
        : state.firstInningsSummary
        ? `${state.firstInningsSummary.totalRuns}/${state.firstInningsSummary.totalWickets}`
        : '174/6';
    const oversA =
      state.currentInnings === 1 && !state.isSuperOver
        ? `${oversFormatted} Ov`
        : state.firstInningsSummary
        ? `${state.firstInningsSummary.overs} Ov`
        : '20.0 Ov';

    const scoreB =
      state.currentInnings === 2 && !state.isSuperOver
        ? `${state.totalRuns}/${state.totalWickets}`
        : state.secondInningsSummary
        ? `${state.secondInningsSummary.totalRuns}/${state.secondInningsSummary.totalWickets}`
        : '-/-';
    const oversB =
      state.currentInnings === 2 && !state.isSuperOver
        ? `${oversFormatted} Ov`
        : state.secondInningsSummary
        ? `${state.secondInningsSummary.overs} Ov`
        : 'Yet to bat';

    return {
      matchId: state.matchId,
      updatedAt: Date.now(),
      deliverySequence: seq,
      status: state.status,
      scoreA,
      oversA,
      scoreB,
      oversB,
      teamColors: { ...state.teamColors },
      venue: state.venue,
      tossInfo: state.tossInfo,
      tournamentName: state.tournamentName,
      matchSituationText: `${currentBattingTeam} ${state.totalRuns}/${state.totalWickets} (${oversFormatted})`,
      liveState: {
        deliverySequence: seq,
        updatedAt: Date.now(),
        teamA: state.teamA,
        teamB: state.teamB,
        teamColors: { ...state.teamColors },
        currentBattingTeam,
        currentBowlingTeam,
        oversPerInnings: state.oversPerInnings,
        venue: state.venue,
        format: state.format,
        tossInfo: state.tossInfo,
        tournamentName: state.tournamentName,
        status: state.status,
        currentInnings: state.currentInnings,
        totalRuns: state.totalRuns,
        totalWickets: state.totalWickets,
        legalBalls: state.legalBalls,
        currentOverNumber: state.currentOverNumber,
        overs: oversFormatted,
        extrasTotal: state.extrasTotal,
        targetRuns: state.targetRuns,
        striker: { ...state.striker },
        nonStriker: { ...state.nonStriker },
        bowler: { ...state.bowler },
        partnership: { ...state.partnership },
        battersScorecard: JSON.parse(JSON.stringify(state.battersScorecard)),
        bowlerStatsMap: JSON.parse(JSON.stringify(state.bowlerStatsMap)),
        playingXI_A: state.playingXI_A,
        playingXI_B: state.playingXI_B,
        currentOverBalls: [...state.currentOverBalls],
        commentaryList: [...state.commentaryList],
        firstInningsSummary: state.firstInningsSummary,
        secondInningsSummary: state.secondInningsSummary,
        isSuperOver: state.isSuperOver,
        superOverNumber: state.superOverNumber,
        superOverInnings: state.superOverInnings,
        superOverTarget: state.superOverTarget,
        superOverBattingTeam: state.superOverBattingTeam,
        superOverBowlingTeam: state.superOverBowlingTeam,
        superOverInnings1Summary: state.superOverInnings1Summary,
        superOvers: [...state.superOvers],
        matchResult: state.matchResult,
        lastEvent: state.lastEvent,
      },
    };
  };

  const makeEvent = (type, label, runs = 0, extra = {}) => ({
    id: `evt_${seq}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type,
    label,
    runs,
    ...extra,
  });

  const advanceLegalBall = () => {
    state.legalBalls += 1;
    let overCompleted = false;
    if (state.legalBalls >= 6) {
      state.legalBalls = 0;
      state.currentOverNumber += 1;
      overCompleted = true;
    }
    const bowlerParts = String(state.bowler.overs || '0.0').split('.');
    let bOv = parseInt(bowlerParts[0], 10) || 0;
    let bBalls = (parseInt(bowlerParts[1], 10) || 0) + 1;
    if (bBalls >= 6) {
      bOv += 1;
      bBalls = 0;
    }
    state.bowler.overs = `${bOv}.${bBalls}`;
    return overCompleted;
  };

  const rotateStrike = () => {
    const tmp = state.striker;
    state.striker = state.nonStriker;
    state.nonStriker = tmp;
  };

  const scoreRun = (runs) => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    if (state.currentInnings === 1 && state.firstInningsSummary) {
      state.firstInningsSummary = null;
    }

    const prevRuns = state.striker.runs || 0;
    const batterName = state.striker.name;
    state.totalRuns += runs;
    state.partnership.runs += runs;
    state.partnership.balls += 1;

    state.striker.runs = prevRuns + runs;
    state.striker.balls += 1;
    if (runs === 4) state.striker.fours += 1;
    if (runs === 6) state.striker.sixes += 1;
    state.bowler.runsConceded += runs;

    const newBatterRuns = state.striker.runs;
    const newBatterBalls = state.striker.balls;

    state.currentOverBalls.push({ type: 'run', value: String(runs), runs, isLegal: true });
    const overEnded = advanceLegalBall();

    const overLabel = formatOvers(state.currentOverNumber, state.legalBalls);
    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: overLabel,
      text:
        runs === 4
          ? `${state.bowler.name} to ${batterName}, FOUR! Cracked through the covers!`
          : runs === 6
          ? `${state.bowler.name} to ${batterName}, SIX! Launched high over long-on!`
          : `${state.bowler.name} to ${batterName}, ${runs} run${runs === 1 ? '' : 's'}.`,
    });

    if (runs % 2 !== 0) rotateStrike();
    if (overEnded) {
      rotateStrike();
      state.currentOverBalls = [];
      if (!state.isSuperOver) {
        const pool = state.currentInnings === 1 ? BOWLERS_B : BOWLERS_A;
        const nextB = pool[state.currentOverNumber % pool.length];
        state.bowler = { id: nextB.id, name: nextB.name, overs: '0.0', maidens: 0, runsConceded: 0, wickets: 0 };
      }
    }

    if (prevRuns < 100 && newBatterRuns >= 100) {
      state.lastEvent = makeEvent('HUNDRED', 'CENTURY • 100!', runs, {
        batterName,
        runs: newBatterRuns,
        balls: newBatterBalls,
      });
    } else if (prevRuns < 50 && newBatterRuns >= 50) {
      state.lastEvent = makeEvent('FIFTY', 'HALF CENTURY • 50!', runs, {
        batterName,
        runs: newBatterRuns,
        balls: newBatterBalls,
      });
    } else {
      const evtType = runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : 'RUN';
      const evtLabel = runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : `${runs} RUN${runs === 1 ? '' : 'S'}`;
      state.lastEvent = makeEvent(evtType, evtLabel, runs);
    }

    return { payload: toBroadcastPayload(), reset: false };
  };

  const scoreWide = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    state.totalRuns += 1;
    state.extrasTotal += 1;
    state.partnership.runs += 1;
    state.bowler.runsConceded += 1;
    state.currentOverBalls.push({ type: 'wide', value: 'Wd', runs: 1, isLegal: false });
    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: formatOvers(state.currentOverNumber, state.legalBalls),
      text: `${state.bowler.name} to ${state.striker.name}, WIDE down the leg side.`,
    });
    state.lastEvent = makeEvent('WIDE', 'WIDE', 1);
    return { payload: toBroadcastPayload(), reset: false };
  };

  const scoreNoBall = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    state.totalRuns += 1;
    state.extrasTotal += 1;
    state.partnership.runs += 1;
    state.bowler.runsConceded += 1;
    state.currentOverBalls.push({ type: 'no-ball', value: 'Nb', runs: 1, isLegal: false });
    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: formatOvers(state.currentOverNumber, state.legalBalls),
      text: `${state.bowler.name} to ${state.striker.name}, NO BALL! Free hit coming up!`,
    });
    state.lastEvent = makeEvent('NOBALL', 'NO BALL', 1);
    return { payload: toBroadcastPayload(), reset: false };
  };

  const scoreWicket = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    state.totalWickets += 1;
    state.striker.balls += 1;
    state.bowler.wickets += 1;
    state.partnership = { runs: 0, balls: 0 };

    const outBatterName = state.striker.name;
    const bowlerName = state.bowler.name;
    state.battersScorecard = state.battersScorecard.map((b) =>
      b.id === state.striker.id
        ? { ...b, runs: state.striker.runs, balls: state.striker.balls, status: 'out', dismissal: `c Fielder b ${bowlerName}` }
        : b
    );

    state.currentOverBalls.push({ type: 'wicket', value: 'W', runs: 0, isLegal: true });
    const overEnded = advanceLegalBall();

    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: formatOvers(state.currentOverNumber, state.legalBalls),
      text: `${bowlerName} to ${outBatterName}, OUT! ${outBatterName} dismissed (Caught)!`,
    });

    const squad = state.currentInnings === 1 && !state.isSuperOver ? FALCONS_SQUAD : WARRIORS_SQUAD;
    const nextRaw = squad[state.nextBatterIdx % squad.length];
    state.nextBatterIdx += 1;
    state.striker = { id: nextRaw.id, name: nextRaw.name, runs: 0, balls: 0, fours: 0, sixes: 0 };

    if (overEnded) {
      rotateStrike();
      state.currentOverBalls = [];
    }

    state.lastEvent = makeEvent('WICKET', 'WICKET', 0);
    return { payload: toBroadcastPayload(), reset: false };
  };

  const undo = () => {
    if (history.length > 0) {
      state = history.pop();
    }
    seq += 1;
    state.lastEvent = makeEvent('UNDO', 'UNDO', 0);
    return { payload: toBroadcastPayload(), reset: false };
  };

  const triggerMilestone50 = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    if (state.striker.runs >= 50) {
      state.striker.runs = 48;
      state.striker.balls = Math.max(25, state.striker.balls);
    }
    const runsToAdd = 4;
    state.totalRuns += runsToAdd;
    state.partnership.runs += runsToAdd;
    state.partnership.balls += 1;
    state.striker.runs += runsToAdd;
    state.striker.balls += 1;
    state.striker.fours += 1;
    state.bowler.runsConceded += runsToAdd;
    state.currentOverBalls.push({ type: 'run', value: '4', runs: 4, isLegal: true });
    advanceLegalBall();
    state.lastEvent = makeEvent('FIFTY', 'HALF CENTURY • 50!', 4, {
      batterName: state.striker.name,
      runs: state.striker.runs,
      balls: state.striker.balls,
    });
    return { payload: toBroadcastPayload(), reset: false };
  };

  const triggerPreMatch = () => {
    pushHistory();
    seq += 1;
    state.status = 'Scheduled';
    state.isSuperOver = false;
    state.currentInnings = 1;
    state.totalRuns = 0;
    state.totalWickets = 0;
    state.currentOverNumber = 0;
    state.legalBalls = 0;
    state.partnership = { runs: 0, balls: 0 };
    state.currentOverBalls = [];
    state.firstInningsSummary = null;
    state.secondInningsSummary = null;
    state.matchResult = null;
    state.lastEvent = null;
    return { payload: toBroadcastPayload(), reset: true };
  };

  const triggerInningsBreak = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.isSuperOver = false;
    state.currentInnings = 1;
    state.matchResult = null;
    const oversStr = formatOvers(state.currentOverNumber, state.legalBalls);
    state.firstInningsSummary = {
      battingTeam: state.teamA,
      bowlingTeam: state.teamB,
      totalRuns: state.totalRuns,
      totalWickets: state.totalWickets,
      overs: oversStr,
      target: state.totalRuns + 1,
    };
    state.targetRuns = state.totalRuns + 1;
    state.lastEvent = makeEvent('INNINGS_END', 'INNINGS BREAK', 0);
    return { payload: toBroadcastPayload(), reset: false };
  };

  const startSecondInnings = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.isSuperOver = false;
    state.matchResult = null;

    if (!state.firstInningsSummary) {
      state.firstInningsSummary = {
        battingTeam: state.teamA,
        bowlingTeam: state.teamB,
        totalRuns: 169,
        totalWickets: 6,
        overs: '20.0',
        target: 170,
      };
      state.totalRuns = 142;
      state.totalWickets = 4;
      state.currentOverNumber = 16;
      state.legalBalls = 3;
      state.targetRuns = 170;
      state.partnership = { runs: 38, balls: 22 };
    } else {
      state.targetRuns = state.firstInningsSummary.target;
      state.totalRuns = 0;
      state.totalWickets = 0;
      state.currentOverNumber = 0;
      state.legalBalls = 0;
      state.partnership = { runs: 0, balls: 0 };
    }

    state.currentInnings = 2;
    state.striker = { id: 'w1', name: 'Pranav Iyer', runs: state.totalRuns > 0 ? 54 : 0, balls: state.totalRuns > 0 ? 34 : 0, fours: 6, sixes: 2 };
    state.nonStriker = { id: 'w2', name: 'Aakash Malhotra', runs: state.totalRuns > 0 ? 19 : 0, balls: state.totalRuns > 0 ? 14 : 0, fours: 2, sixes: 0 };
    state.bowler = { id: 'f8', name: 'Karthikeya S', overs: state.totalRuns > 0 ? '3.3' : '0.0', maidens: 0, runsConceded: 24, wickets: 1 };
    state.battersScorecard = buildInitialBattersScorecard(WARRIORS_SQUAD, state.striker, state.nonStriker);
    state.bowlerStatsMap = buildInitialBowlerMap(BOWLERS_A, state.bowler);
    state.nextBatterIdx = 2;
    state.currentOverBalls = state.totalRuns > 0
      ? [
          { type: 'run', value: '2', runs: 2, isLegal: true },
          { type: 'wide', value: 'Wd', runs: 1, isLegal: false },
          { type: 'run', value: '4', runs: 4, isLegal: true },
        ]
      : [];
    state.lastEvent = null;
    return { payload: toBroadcastPayload(), reset: false };
  };

  const startSuperOver = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    state.firstInningsSummary = state.firstInningsSummary || {
      battingTeam: state.teamA,
      bowlingTeam: state.teamB,
      totalRuns: 174,
      totalWickets: 6,
      overs: '20.0',
      target: 175,
    };
    state.secondInningsSummary = {
      battingTeam: state.teamB,
      bowlingTeam: state.teamA,
      totalRuns: 174,
      totalWickets: 7,
      overs: '20.0',
    };
    state.isSuperOver = true;
    state.superOverNumber = 1;
    state.superOverInnings = 2;
    state.superOverTarget = 15;
    state.superOverBattingTeam = state.teamB;
    state.superOverBowlingTeam = state.teamA;
    state.superOverInnings1Summary = {
      battingTeam: state.teamA,
      bowlingTeam: state.teamB,
      totalRuns: 14,
      totalWickets: 1,
      overs: '1.0',
    };
    state.totalRuns = 8;
    state.totalWickets = 1;
    state.currentOverNumber = 0;
    state.legalBalls = 3;
    state.partnership = { runs: 2, balls: 1 };
    state.striker = { id: 'w3', name: 'Nikhil Shetty', runs: 6, balls: 2, fours: 0, sixes: 1 };
    state.nonStriker = { id: 'w4', name: 'Yashwant Gowda', runs: 2, balls: 1, fours: 0, sixes: 0 };
    state.bowler = { id: 'f8', name: 'Karthikeya S', overs: '0.3', maidens: 0, runsConceded: 8, wickets: 1 };
    state.currentOverBalls = [
      { type: 'run', value: '6', runs: 6, isLegal: true },
      { type: 'wicket', value: 'W', runs: 0, isLegal: true },
      { type: 'run', value: '2', runs: 2, isLegal: true },
    ];
    state.lastEvent = null;
    return { payload: toBroadcastPayload(), reset: false };
  };

  const triggerMatchResult = () => {
    pushHistory();
    seq += 1;
    state.status = 'Completed';

    const inn1 = state.firstInningsSummary || {
      battingTeam: state.teamA,
      bowlingTeam: state.teamB,
      totalRuns: 174,
      totalWickets: 6,
      overs: '20.0',
      target: 175,
    };
    const inn2 = state.secondInningsSummary || {
      battingTeam: state.teamB,
      bowlingTeam: state.teamA,
      totalRuns: state.isSuperOver ? 174 : state.currentInnings === 2 ? state.totalRuns : 162,
      totalWickets: state.isSuperOver ? 7 : state.currentInnings === 2 ? state.totalWickets : 8,
      overs: state.isSuperOver ? '20.0' : state.currentInnings === 2 ? formatOvers(state.currentOverNumber, state.legalBalls) : '20.0',
    };

    const superOversList = state.isSuperOver
      ? [
          {
            superOverNumber: state.superOverNumber || 1,
            innings1: state.superOverInnings1Summary || { battingTeam: state.teamA, totalRuns: 14, totalWickets: 1 },
            innings2: { battingTeam: state.teamB, totalRuns: 16, totalWickets: 1 },
            winner: state.teamB,
            isTied: false,
          },
        ]
      : [];

    state.firstInningsSummary = inn1;
    state.secondInningsSummary = inn2;
    state.superOvers = superOversList;
    state.matchResult = state.isSuperOver
      ? {
          winner: state.teamB,
          margin: 'Super Over',
          result: 'WIN',
          resultText: `${state.teamB} won via Super Over!`,
          firstInnings: inn1,
          secondInnings: inn2,
          superOvers: superOversList,
        }
      : {
          winner: state.teamA,
          margin: '12 runs',
          result: 'WIN',
          resultText: `${state.teamA} won by 12 runs`,
          firstInnings: inn1,
          secondInnings: inn2,
          superOvers: [],
        };

    state.lastEvent = makeEvent('MATCH_END', 'MATCH RESULT', 0);
    return { payload: toBroadcastPayload(), reset: false };
  };

  return {
    getInitialPayload: () => toBroadcastPayload(),
    scoreRun,
    scoreWide,
    scoreNoBall,
    scoreWicket,
    undo,
    triggerMilestone50,
    triggerPreMatch,
    triggerInningsBreak,
    startSecondInnings,
    startSuperOver,
    triggerMatchResult,
  };
}

/**
 * EZKORA Broadcast Overlay — Interactive Mock Cricket Simulator
 *
 * Emits authentic EZKORA broadcastSyncService / LiveScoringScreen payloads
 * for standalone browser preview and OBS Studio overlay verification.
 */

const FALCONS_BATTERS = [
  { id: 'f1', name: 'Arjun Rao' },
  { id: 'f2', name: 'Vikram Nair' },
  { id: 'f3', name: 'Rohan Kulkarni' },
  { id: 'f4', name: 'Siddharth Menon' },
  { id: 'f5', name: 'Devansh Joshi' },
  { id: 'f6', name: 'Kabir Verma' },
];

const WARRIORS_BATTERS = [
  { id: 'w1', name: 'Pranav Iyer' },
  { id: 'w2', name: 'Aakash Malhotra' },
  { id: 'w3', name: 'Nikhil Shetty' },
  { id: 'w4', name: 'Yashwant Gowda' },
  { id: 'w5', name: 'Tanmay Deshmukh' },
  { id: 'w6', name: 'Harshil Patel' },
];

const BOWLERS_A = [
  { id: 'ba1', name: 'Karthikeya S' },
  { id: 'ba2', name: 'Rishabh Bhat' },
  { id: 'ba3', name: 'Anirudh Das' },
];

const BOWLERS_B = [
  { id: 'bb1', name: 'Varun Reddy' },
  { id: 'bb2', name: 'Samarth Hegde' },
  { id: 'bb3', name: 'Prateek Jain' },
];

export function createMockMatchSimulator(matchId = 'demo_match_1') {
  let seq = 1;
  const history = [];

  let state = {
    matchId,
    teamA: 'Falcons CC',
    teamB: 'Warriors XI',
    format: 'T20',
    venue: 'Chinnaswamy Annexe Ground',
    oversPerInnings: 20,
    status: 'Live',
    currentInnings: 1,
    totalRuns: 142,
    totalWickets: 4,
    currentOverNumber: 16,
    legalBalls: 3,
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
    striker: { id: 'f4', name: 'Siddharth Menon', runs: 48, balls: 29, fours: 5, sixes: 2 },
    nonStriker: { id: 'f5', name: 'Devansh Joshi', runs: 22, balls: 15, fours: 2, sixes: 1 },
    bowler: { id: 'bb1', name: 'Varun Reddy', overs: '3.3', maidens: 0, runsConceded: 27, wickets: 2 },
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

  const toBroadcastPayload = () => {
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
      matchSituationText: `${currentBattingTeam} ${state.totalRuns}/${state.totalWickets} (${oversFormatted})`,
      liveState: {
        deliverySequence: seq,
        updatedAt: Date.now(),
        teamA: state.teamA,
        teamB: state.teamB,
        currentBattingTeam,
        currentBowlingTeam,
        oversPerInnings: state.oversPerInnings,
        venue: state.venue,
        format: state.format,
        status: state.status,
        currentInnings: state.currentInnings,
        totalRuns: state.totalRuns,
        totalWickets: state.totalWickets,
        legalBalls: state.legalBalls,
        currentOverNumber: state.currentOverNumber,
        overs: oversFormatted,
        targetRuns: state.targetRuns,
        striker: { ...state.striker },
        nonStriker: { ...state.nonStriker },
        bowler: { ...state.bowler },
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

  const makeEvent = (type, label, runs = 0) => ({
    id: `evt_${seq}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type,
    label,
    runs,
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

    state.totalRuns += runs;
    state.striker.runs += runs;
    state.striker.balls += 1;
    if (runs === 4) state.striker.fours += 1;
    if (runs === 6) state.striker.sixes += 1;
    state.bowler.runsConceded += runs;

    state.currentOverBalls.push({ type: 'run', value: String(runs), runs, isLegal: true });
    const overEnded = advanceLegalBall();

    const overLabel = formatOvers(state.currentOverNumber, state.legalBalls);
    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: overLabel,
      text:
        runs === 4
          ? `${state.bowler.name} to ${state.striker.name}, FOUR! Cracked through the covers!`
          : runs === 6
          ? `${state.bowler.name} to ${state.striker.name}, SIX! Launched high over long-on!`
          : `${state.bowler.name} to ${state.striker.name}, ${runs} run${runs === 1 ? '' : 's'}.`,
    });

    if (runs % 2 !== 0) rotateStrike();
    if (overEnded) {
      rotateStrike();
      state.currentOverBalls = [];
      if (!state.isSuperOver) {
        const pool = state.currentInnings === 1 ? BOWLERS_B : BOWLERS_A;
        const nextB = pool[(state.currentOverNumber) % pool.length];
        state.bowler = { id: nextB.id, name: nextB.name, overs: '0.0', maidens: 0, runsConceded: 0, wickets: 0 };
      }
    }

    const evtType = runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : 'RUN';
    const evtLabel = runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : `${runs} RUN${runs === 1 ? '' : 'S'}`;
    state.lastEvent = makeEvent(evtType, evtLabel, runs);

    return { payload: toBroadcastPayload(), reset: false };
  };

  const scoreWide = () => {
    pushHistory();
    seq += 1;
    state.status = 'Live';
    state.matchResult = null;
    state.totalRuns += 1;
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

    const outBatterName = state.striker.name;
    const bowlerName = state.bowler.name;
    state.currentOverBalls.push({ type: 'wicket', value: 'W', runs: 0, isLegal: true });
    const overEnded = advanceLegalBall();

    state.commentaryList.unshift({
      id: `c_${seq}`,
      over: formatOvers(state.currentOverNumber, state.legalBalls),
      text: `${bowlerName} to ${outBatterName}, OUT! ${outBatterName} dismissed (Caught)!`,
    });

    const squad = state.currentInnings === 1 && !state.isSuperOver ? FALCONS_BATTERS : WARRIORS_BATTERS;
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
      const prev = history.pop();
      state = prev;
    }
    seq += 1;
    state.lastEvent = makeEvent('UNDO', 'UNDO', 0);
    return { payload: toBroadcastPayload(), reset: false };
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
    } else {
      state.targetRuns = state.firstInningsSummary.target;
      state.totalRuns = 0;
      state.totalWickets = 0;
      state.currentOverNumber = 0;
      state.legalBalls = 0;
    }

    state.currentInnings = 2;
    state.striker = { id: 'w1', name: 'Pranav Iyer', runs: state.totalRuns > 0 ? 54 : 0, balls: state.totalRuns > 0 ? 34 : 0, fours: 6, sixes: 2 };
    state.nonStriker = { id: 'w2', name: 'Aakash Malhotra', runs: state.totalRuns > 0 ? 19 : 0, balls: state.totalRuns > 0 ? 14 : 0, fours: 2, sixes: 0 };
    state.bowler = { id: 'ba1', name: 'Karthikeya S', overs: state.totalRuns > 0 ? '3.3' : '0.0', maidens: 0, runsConceded: 24, wickets: 1 };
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
    state.striker = { id: 'w3', name: 'Nikhil Shetty', runs: 6, balls: 2, fours: 0, sixes: 1 };
    state.nonStriker = { id: 'w4', name: 'Yashwant Gowda', runs: 2, balls: 1, fours: 0, sixes: 0 };
    state.bowler = { id: 'ba1', name: 'Karthikeya S', overs: '0.3', maidens: 0, runsConceded: 8, wickets: 1 };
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
    triggerInningsBreak,
    startSecondInnings,
    startSuperOver,
    triggerMatchResult,
  };
}

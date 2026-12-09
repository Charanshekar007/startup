/**
 * EZKORA Broadcast Overlay — Pure Logic & State Guard (ES Module)
 *
 * Zero DOM or Node-specific dependencies so it runs identically in OBS/browser
 * and under Node ESM unit tests.
 */

export function oversToBalls(oversStr) {
  if (oversStr === null || oversStr === undefined || oversStr === '') return 0;
  const clean = String(oversStr).replace(/[^0-9.]/g, '');
  if (!clean) return 0;
  const parts = clean.split('.');
  const overs = parseInt(parts[0], 10) || 0;
  const balls = parseInt(parts[1], 10) || 0;
  return overs * 6 + Math.min(balls, 6);
}

export function parseScore(scoreStr) {
  if (!scoreStr || scoreStr === '-/-') return { runs: 0, wickets: 0 };
  const parts = String(scoreStr).split('/');
  return {
    runs: parseInt(parts[0], 10) || 0,
    wickets: parseInt(parts[1], 10) || 0,
  };
}

/**
 * Compute cricket match situation (CRR, RRR, projected score, chase equation,
 * and Super Over equation) from the broadcast snapshot emitted by
 * broadcastSyncService.js / LiveScoringScreen.js.
 */
export function computeMatchSituation(payload) {
  if (!payload) {
    return {
      mode: 'IDLE',
      innings: 1,
      crr: '0.00',
      rrr: null,
      projected: 0,
      target: null,
      runsNeeded: 0,
      ballsBowled: 0,
      ballsRemaining: 120,
      maxOvers: 20,
      isSuperOver: false,
      superOverNumber: 1,
      superOverInnings: 1,
      equationText: 'WAITING FOR MATCH DATA',
    };
  }

  const live = payload.liveState || payload;
  const isSuperOver = Boolean(live.isSuperOver);

  if (isSuperOver) {
    const superOverNumber = live.superOverNumber ?? 1;
    const superOverInnings = live.superOverInnings ?? 1;
    const maxOvers = 1;
    const maxBalls = 6;
    const maxWickets = 2;

    const totalRuns = live.totalRuns !== undefined ? Number(live.totalRuns) : 0;
    const totalWickets = live.totalWickets !== undefined ? Number(live.totalWickets) : 0;
    const ballsBowled =
      live.currentOverNumber !== undefined && live.legalBalls !== undefined
        ? Math.min(maxBalls, Number(live.currentOverNumber) * 6 + Number(live.legalBalls))
        : Math.min(maxBalls, oversToBalls(live.overs));
    const ballsRemaining = Math.max(0, maxBalls - ballsBowled);
    const crr = ballsBowled > 0 ? ((totalRuns / ballsBowled) * 6).toFixed(2) : '0.00';

    if (superOverInnings === 2) {
      const target =
        live.superOverTarget ??
        (live.superOverInnings1Summary ? Number(live.superOverInnings1Summary.totalRuns || 0) + 1 : 1);
      const runsNeeded = Math.max(0, target - totalRuns);
      const rrr = ballsRemaining > 0 ? ((runsNeeded / ballsRemaining) * 6).toFixed(2) : null;

      let equationText;
      if (totalRuns >= target) {
        equationText = `TARGET REACHED • SUPER OVER #${superOverNumber}`;
      } else if (ballsRemaining === 0 || totalWickets >= maxWickets) {
        equationText =
          runsNeeded === 1
            ? `SUPER OVER TIED • ${totalRuns}/${totalWickets}`
            : `SHORT BY ${runsNeeded} RUN${runsNeeded === 1 ? '' : 'S'}`;
      } else {
        equationText = `NEED ${runsNeeded} FROM ${ballsRemaining} BALL${
          ballsRemaining === 1 ? '' : 'S'
        } • RRR ${rrr} • TARGET ${target}`;
      }

      return {
        mode: 'SUPER_OVER_CHASE',
        innings: 2,
        crr,
        rrr: totalRuns >= target ? '0.00' : rrr,
        projected: null,
        target,
        runsNeeded: totalRuns >= target ? 0 : runsNeeded,
        ballsBowled,
        ballsRemaining,
        maxOvers,
        isSuperOver: true,
        superOverNumber,
        superOverInnings,
        equationText,
      };
    }

    const projected = ballsBowled > 0 ? Math.round(parseFloat(crr) * maxOvers) : 0;
    const equationText =
      ballsBowled > 0
        ? `SUPER OVER #${superOverNumber} • CRR ${crr} • ${ballsRemaining} BALL${
            ballsRemaining === 1 ? '' : 'S'
          } LEFT`
        : `SUPER OVER #${superOverNumber} • 1 OVER • MAX 2 WICKETS`;

    return {
      mode: 'SUPER_OVER_1ST',
      innings: 1,
      crr,
      rrr: null,
      projected,
      target: null,
      runsNeeded: 0,
      ballsBowled,
      ballsRemaining,
      maxOvers,
      isSuperOver: true,
      superOverNumber,
      superOverInnings,
      equationText,
    };
  }

  const maxOvers = Number(live.oversPerInnings || payload.oversPerInnings || 20) || 20;
  const maxBalls = maxOvers * 6;

  const isSecondInnings = Boolean(
    live.currentInnings === 2 ||
      live.targetRuns ||
      payload.targetRuns ||
      payload.target ||
      (payload.scoreB && payload.scoreB !== '-/-' && payload.scoreB !== 'Yet to bat')
  );

  if (isSecondInnings) {
    const scoreBFallback = parseScore(payload.scoreB);
    const totalRuns = live.totalRuns !== undefined ? Number(live.totalRuns) : scoreBFallback.runs;
    const totalWickets = live.totalWickets !== undefined ? Number(live.totalWickets) : scoreBFallback.wickets;

    const inn1Runs =
      live.firstInningsSummary?.totalRuns ??
      payload.firstInnings?.totalRuns ??
      parseScore(payload.scoreA).runs;
    const target = Number(live.targetRuns ?? payload.targetRuns ?? payload.target ?? inn1Runs + 1);

    const ballsBowled =
      live.currentOverNumber !== undefined && live.legalBalls !== undefined
        ? Number(live.currentOverNumber) * 6 + Number(live.legalBalls)
        : oversToBalls(live.overs || payload.oversB);
    const ballsRemaining = Math.max(0, maxBalls - ballsBowled);
    const runsNeeded = Math.max(0, target - totalRuns);

    const crr = ballsBowled > 0 ? ((totalRuns / ballsBowled) * 6).toFixed(2) : '0.00';
    const rrr = ballsRemaining > 0 ? ((runsNeeded / ballsRemaining) * 6).toFixed(2) : null;

    let equationText;
    if (totalRuns >= target) {
      equationText = `TARGET ${target} REACHED`;
    } else if (ballsRemaining === 0 || totalWickets >= 10) {
      equationText =
        runsNeeded === 1
          ? 'SCORES LEVEL • MATCH TIED'
          : `INNINGS CONCLUDED • SHORT BY ${runsNeeded} RUN${runsNeeded === 1 ? '' : 'S'}`;
    } else {
      equationText = `NEED ${runsNeeded} FROM ${ballsRemaining} BALL${
        ballsRemaining === 1 ? '' : 'S'
      } • RRR ${rrr} • TARGET ${target}`;
    }

    return {
      mode: 'CHASE',
      innings: 2,
      crr,
      rrr: totalRuns >= target ? '0.00' : rrr,
      projected: null,
      target,
      runsNeeded: totalRuns >= target ? 0 : runsNeeded,
      ballsBowled,
      ballsRemaining,
      maxOvers,
      isSuperOver: false,
      superOverNumber: 1,
      superOverInnings: 1,
      equationText,
    };
  }

  // 1st Innings
  const scoreAFallback = parseScore(payload.scoreA);
  const totalRuns = live.totalRuns !== undefined ? Number(live.totalRuns) : scoreAFallback.runs;
  const ballsBowled =
    live.currentOverNumber !== undefined && live.legalBalls !== undefined
      ? Number(live.currentOverNumber) * 6 + Number(live.legalBalls)
      : oversToBalls(live.overs || payload.oversA);
  const ballsRemaining = Math.max(0, maxBalls - ballsBowled);
  const crr = ballsBowled > 0 ? ((totalRuns / ballsBowled) * 6).toFixed(2) : '0.00';
  const projected = ballsBowled > 0 ? Math.round(parseFloat(crr) * maxOvers) : 0;

  const equationText =
    ballsBowled > 0
      ? `CRR ${crr} • PROJ ${projected}`
      : `1ST INNINGS • ${maxOvers} OVERS`;

  return {
    mode: 'FIRST_INNINGS',
    innings: 1,
    crr,
    rrr: null,
    projected,
    target: null,
    runsNeeded: 0,
    ballsBowled,
    ballsRemaining,
    maxOvers,
    isSuperOver: false,
    superOverNumber: 1,
    superOverInnings: 1,
    equationText,
  };
}

/**
 * Monotonic deliverySequence + lastEvent.id deduplication guard.
 */
export function createOverlayStateGuard() {
  let lastSequence = 0;
  let lastUpdatedAt = 0;
  let lastEventId = null;
  let hasAcceptedState = false;

  const reset = () => {
    lastSequence = 0;
    lastUpdatedAt = 0;
    lastEventId = null;
    hasAcceptedState = false;
  };

  const evaluate = (payload, options = {}) => {
    if (!payload) {
      return { accepted: false, reason: 'empty_payload', triggerEvent: null, cancelBanner: false };
    }

    if (options.reset === true) {
      reset();
    }

    const live = payload.liveState || payload;
    const isCompleted =
      payload.status === 'Completed' ||
      live.status === 'Completed' ||
      Boolean(live.matchResult || payload.matchResult);

    const seq = Number(live.deliverySequence ?? payload.deliverySequence ?? 0) || 0;
    const ts = Number(live.updatedAt ?? payload.updatedAt ?? 0) || 0;

    if (!isCompleted && !options.reset) {
      if (seq > 0 && seq <= lastSequence) {
        return { accepted: false, reason: 'stale_sequence', triggerEvent: null, cancelBanner: false };
      }
      if (seq === 0 && lastSequence > 0) {
        return { accepted: false, reason: 'unsequenced_stale', triggerEvent: null, cancelBanner: false };
      }
      if (seq === 0 && hasAcceptedState && ts > 0 && ts <= lastUpdatedAt) {
        return { accepted: false, reason: 'stale_timestamp', triggerEvent: null, cancelBanner: false };
      }
      if (seq === 0 && hasAcceptedState && ts === 0) {
        return { accepted: false, reason: 'duplicate_initial', triggerEvent: null, cancelBanner: false };
      }
    }

    lastSequence = Math.max(lastSequence, seq);
    lastUpdatedAt = Math.max(lastUpdatedAt, ts);
    hasAcceptedState = true;

    const evt = live.lastEvent || null;
    let triggerEvent = null;
    let cancelBanner = false;

    if (evt) {
      const evtKey = evt.id || `seq_${seq}_${evt.type}`;
      if (evt.type === 'UNDO') {
        if (evtKey !== lastEventId) {
          lastEventId = evtKey;
          cancelBanner = true;
        }
      } else if (evtKey !== lastEventId) {
        lastEventId = evtKey;
        triggerEvent = evt;
      }
    }

    return {
      accepted: true,
      reason: isCompleted ? 'completed' : 'applied',
      sequence: lastSequence,
      triggerEvent,
      cancelBanner,
    };
  };

  return {
    evaluate,
    reset,
    getLastSequence: () => lastSequence,
    getLastEventId: () => lastEventId,
  };
}

/**
 * Parse overlay query parameters and path (/overlay/:matchId).
 * Accepts either a URL string / Location-like object ({ search, pathname, origin })
 * or positional arguments (searchStr, pathnameStr, originStr).
 */
export function parseOverlayParams(urlOrLocation = '', pathnameArg = '', originArg = '') {
  let searchStr = '';
  let pathnameStr = '';
  let originStr = '';

  if (urlOrLocation && typeof urlOrLocation === 'object') {
    searchStr = urlOrLocation.search || '';
    pathnameStr = urlOrLocation.pathname || '';
    originStr = urlOrLocation.origin || '';
  } else if (typeof urlOrLocation === 'string' && /^(https?:)?\/\//i.test(urlOrLocation)) {
    const parsedUrl = new URL(urlOrLocation);
    searchStr = parsedUrl.search || '';
    pathnameStr = parsedUrl.pathname || '';
    originStr = parsedUrl.origin || '';
  } else if (
    typeof urlOrLocation === 'string' &&
    urlOrLocation.startsWith('/') &&
    !pathnameArg
  ) {
    const parsedUrl = new URL(urlOrLocation, originArg || 'http://localhost');
    searchStr = parsedUrl.search || '';
    pathnameStr = parsedUrl.pathname || '';
    originStr = originArg || '';
  } else {
    searchStr = String(urlOrLocation || '');
    pathnameStr = String(pathnameArg || '');
    originStr = String(originArg || '');
  }

  const params = new URLSearchParams(searchStr || '');
  const pathMatch = pathnameStr ? String(pathnameStr).match(/\/overlay\/([^/?#]+)/i) : null;
  let matchId = params.get('matchId') || '';

  if (!matchId && pathMatch && pathMatch[1]) {
    matchId = decodeURIComponent(pathMatch[1]);
  }

  const normalize = (v) => String(v || '').trim().replace(/\/+$/, '');
  let api = normalize(params.get('api'));
  const ws = normalize(params.get('ws'));
  const sse = normalize(params.get('sse'));
  const demoParam = params.get('demo');
  const controlsParam = params.get('controls');
  const pitchParam = params.get('pitch');
  const sponsor = String(params.get('sponsor') || '').trim();

  const resolvedOrigin = normalize(
    originStr || (typeof window !== 'undefined' && window.location ? window.location.origin : '')
  );

  if (pathMatch && pathMatch[1] && demoParam !== '1' && !api && !ws && !sse && resolvedOrigin && resolvedOrigin !== 'null') {
    api = resolvedOrigin;
  }

  const hasTransport = Boolean(api || ws || sse);
  const isDemo = demoParam === '1' || !hasTransport;

  return {
    matchId: matchId || 'demo_match_1',
    api,
    ws,
    sse,
    isDemo,
    isDemoMode: isDemo,
    showControls: controlsParam !== '0',
    showPitchBg: pitchParam === '1',
    sponsor,
  };
}

/**
 * Classify a currentOverBalls entry into visual pill style + label.
 */
export function classifyBallPill(ball) {
  if (!ball) return { label: '•', variant: 'run' };
  const label = String(ball.value ?? ball.label ?? ball.runs ?? '0');
  const lowerType = String(ball.type || '').toLowerCase();

  if (lowerType === 'wicket' || label === 'W' || label.includes('+W')) {
    return { label, variant: 'wicket' };
  }
  if (lowerType === 'wide' || label.includes('Wd')) {
    return { label, variant: 'wide' };
  }
  if (lowerType === 'no-ball' || lowerType === 'noball' || label.includes('Nb')) {
    return { label, variant: 'noball' };
  }
  if (lowerType === 'bye' || lowerType === 'leg-bye' || lowerType === 'legbye' || /\d+(b|lb)$/i.test(label)) {
    return { label, variant: 'bye' };
  }
  if (ball.runs === 6 || label === '6') {
    return { label: '6', variant: 'six' };
  }
  if (ball.runs === 4 || label === '4') {
    return { label: '4', variant: 'four' };
  }
  return { label, variant: 'run' };
}

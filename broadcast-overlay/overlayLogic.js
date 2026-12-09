/**
 * EZKORA Broadcast Overlay — Pure Logic & State Guard (ES Module)
 *
 * Zero DOM or Node-specific dependencies so it runs identically in OBS/browser
 * and under Node ESM unit tests.
 */

export const DEFAULT_TEAM_A_COLOR = '#16a34a';
export const DEFAULT_TEAM_B_COLOR = '#0284c7';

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
 * Normalize a hex color string (#rgb or #rrggbb) and compute sRGB relative
 * luminance so bright jersey colors (e.g. #eab308 gold) receive dark text
 * (#0a0a0a) and darker jersey colors receive crisp white (#ffffff).
 */
export function normalizeHexColor(hex, fallback = DEFAULT_TEAM_A_COLOR) {
  if (!hex || typeof hex !== 'string') return fallback;
  let cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    cleaned = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return `#${cleaned.toLowerCase()}`;
}

export function getContrastTextColor(hex) {
  const normalized = normalizeHexColor(hex, '#16a34a');
  const r8 = parseInt(normalized.slice(1, 3), 16) / 255;
  const g8 = parseInt(normalized.slice(3, 5), 16) / 255;
  const b8 = parseInt(normalized.slice(5, 7), 16) / 255;

  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);

  return luminance > 0.42 ? '#0a0a0a' : '#ffffff';
}

/**
 * Resolve active batting & bowling colors from payload.teamColors, query
 * overrides (?colorA=...&colorB=...), or defaults, swapping automatically
 * whenever Team B bats (2nd innings or Super Over).
 */
export function resolveTeamColors(payload, params = {}) {
  const live = payload?.liveState || payload || {};
  const payloadColors = payload?.teamColors || live.teamColors || {};

  const teamAColor = normalizeHexColor(
    params?.colorA || payloadColors.teamA,
    DEFAULT_TEAM_A_COLOR
  );
  const teamBColor = normalizeHexColor(
    params?.colorB || payloadColors.teamB,
    DEFAULT_TEAM_B_COLOR
  );

  const teamA = String(live.teamA || payload?.teamA || 'Team A').trim().toLowerCase();
  const teamB = String(live.teamB || payload?.teamB || 'Team B').trim().toLowerCase();
  const isSuperOver = Boolean(live.isSuperOver);

  const currentBatting = String(
    live.currentBattingTeam ||
      (isSuperOver
        ? live.superOverBattingTeam
        : Number(live.currentInnings || 1) === 2
        ? live.teamB || payload?.teamB
        : live.teamA || payload?.teamA) ||
      ''
  )
    .trim()
    .toLowerCase();

  const isTeamBBatting = Boolean(
    (currentBatting && teamB && currentBatting === teamB && currentBatting !== teamA) ||
      (!currentBatting && !isSuperOver && Number(live.currentInnings || 1) === 2)
  );

  const battingColor = isTeamBBatting ? teamBColor : teamAColor;
  const bowlingColor = isTeamBBatting ? teamAColor : teamBColor;

  return {
    teamAColor,
    teamBColor,
    battingColor,
    battingContrast: getContrastTextColor(battingColor),
    bowlingColor,
    bowlingContrast: getContrastTextColor(bowlingColor),
  };
}

/**
 * Extract or derive current batting partnership { runs, balls }.
 */
export function computePartnership(payload) {
  const live = payload?.liveState || payload || {};
  const explicit = live.partnership || payload?.partnership;
  if (explicit && (explicit.runs !== undefined || explicit.balls !== undefined)) {
    return {
      runs: Math.max(0, Number(explicit.runs) || 0),
      balls: Math.max(0, Number(explicit.balls) || 0),
    };
  }

  const fows = Array.isArray(live.fallOfWickets) ? live.fallOfWickets : [];
  if (fows.length === 0 && live.totalRuns !== undefined) {
    const balls =
      live.currentOverNumber !== undefined && live.legalBalls !== undefined
        ? Number(live.currentOverNumber) * 6 + Number(live.legalBalls)
        : oversToBalls(live.overs);
    return {
      runs: Math.max(0, Number(live.totalRuns) || 0),
      balls: Math.max(0, balls),
    };
  }

  return { runs: 0, balls: 0 };
}

/**
 * Compute cricket match situation (CRR, RRR, projected score, chase equation,
 * partnership, and Super Over equation).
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
      partnership: { runs: 0, balls: 0 },
      partnershipText: "P'SHIP 0 (0)",
      equationText: 'WAITING FOR MATCH DATA',
    };
  }

  const live = payload.liveState || payload;
  const isSuperOver = Boolean(live.isSuperOver);
  const partnership = computePartnership(payload);
  const partnershipText = `P'SHIP ${partnership.runs} (${partnership.balls})`;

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
        partnership,
        partnershipText,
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
      partnership,
      partnershipText,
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
      partnership,
      partnershipText,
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
    partnership,
    partnershipText,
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
 * Parse overlay or admin query parameters and path (/overlay/:matchId or /admin/:matchId).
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
  const overlayMatch = pathnameStr ? String(pathnameStr).match(/\/overlay\/([^/?#]+)/i) : null;
  const adminMatch = pathnameStr ? String(pathnameStr).match(/\/admin\/([^/?#]+)/i) : null;
  const pathMatch = overlayMatch || adminMatch;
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
  const prematchParam = params.get('prematch');
  const sponsor = String(params.get('sponsor') || '').trim();
  const sponsorsRaw = String(params.get('sponsors') || '').trim();
  const colorA = params.get('colorA') ? normalizeHexColor(params.get('colorA'), '') : '';
  const colorB = params.get('colorB') ? normalizeHexColor(params.get('colorB'), '') : '';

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
    prematch: prematchParam === '1' ? 'force' : prematchParam === '0' ? 'off' : 'auto',
    sponsor,
    sponsorsRaw,
    colorA,
    colorB,
  };
}

/**
 * Parse sponsor configurations from query params (?sponsors=A|B or Name::LogoURL)
 * and/or payload.sponsors array.
 */
export function parseSponsors(params = {}, payload = null) {
  const results = [];
  const addEntry = (item) => {
    if (!item) return;
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (!trimmed) return;
      const sepIdx = trimmed.indexOf('::');
      if (sepIdx !== -1) {
        const name = trimmed.slice(0, sepIdx).trim();
        const logoUrl = trimmed.slice(sepIdx + 2).trim();
        if (name || logoUrl) results.push({ name: name || 'SPONSOR', logoUrl });
      } else {
        results.push({ name: trimmed, logoUrl: '' });
      }
      return;
    }
    if (typeof item === 'object') {
      const name = String(item.name || item.title || '').trim();
      const logoUrl = String(item.logoUrl || item.logo || '').trim();
      if (name || logoUrl) results.push({ name: name || 'SPONSOR', logoUrl });
    }
  };

  if (params?.sponsorsRaw) {
    String(params.sponsorsRaw)
      .split('|')
      .forEach((seg) => addEntry(seg));
  } else if (params?.sponsor) {
    addEntry(params.sponsor);
  }

  if (results.length === 0) {
    const live = payload?.liveState || payload || {};
    const payloadSponsors = payload?.sponsors || live?.sponsors;
    if (Array.isArray(payloadSponsors)) {
      payloadSponsors.forEach((entry) => addEntry(entry));
    }
  }

  return results;
}

export function getNextSponsorIndex(currentIndex, totalCount) {
  if (!totalCount || totalCount <= 0) return 0;
  return (Math.max(0, Number(currentIndex) || 0) + 1) % totalCount;
}

/**
 * Determine whether the Pre-Match Fixture Slate should display automatically.
 */
export function shouldShowPrematchCard(payload, params = {}) {
  if (params?.prematch === 'off') return false;
  if (params?.prematch === 'force') return true;
  if (!payload) return false;

  const live = payload.liveState || payload;
  const statusLower = String(payload.status || live.status || '').toLowerCase();
  if (statusLower === 'scheduled' || statusLower === 'upcoming') {
    return true;
  }
  if (statusLower === 'completed' || Boolean(live.matchResult || payload.matchResult)) {
    return false;
  }
  if (Boolean(live.isSuperOver) || Number(live.currentInnings || 1) === 2) {
    return false;
  }

  const oversStr = String(live.overs || `${live.currentOverNumber ?? 0}.${live.legalBalls ?? 0}`);
  const ballsBowled = oversToBalls(oversStr);
  const totalRuns = Number(live.totalRuns || 0);
  const totalWickets = Number(live.totalWickets || 0);
  const currentBalls = Array.isArray(live.currentOverBalls) ? live.currentOverBalls : [];
  const pastOvers = Array.isArray(live.pastOvers) ? live.pastOvers : [];

  return (
    ballsBowled === 0 &&
    totalRuns === 0 &&
    totalWickets === 0 &&
    currentBalls.length === 0 &&
    pastOvers.length === 0 &&
    !live.lastEvent
  );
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

/**
 * Build 6 circular over ball indicators (filled circles for bowled balls +
 * hollow rings for remaining legal balls in the 6-ball over).
 */
export function buildOverBallIndicators(currentOverBalls = []) {
  const list = Array.isArray(currentOverBalls) ? currentOverBalls : [];
  let legalCount = 0;

  const balls = list.map((b) => {
    const classified = classifyBallPill(b);
    const lowerType = String(b?.type || '').toLowerCase();
    const isExtraNonLegal =
      b?.isLegal === false ||
      lowerType === 'wide' ||
      lowerType === 'no-ball' ||
      lowerType === 'noball' ||
      classified.variant === 'wide' ||
      classified.variant === 'noball';

    if (!isExtraNonLegal) {
      legalCount += 1;
    }

    return {
      label: classified.label === '0' ? '•' : classified.label,
      variant: classified.variant,
      isFilled: true,
    };
  });

  const remainingHollow = Math.max(0, 6 - legalCount);
  return { balls, remainingHollow, legalCount };
}

/**
 * Validate & normalize an operator command sent from admin.html or backend.
 */
export const ALLOWED_OVERLAY_MODES = new Set([
  'LIVE',
  'PREMATCH',
  'SCORECARD',
  'BOWLING',
  'LINEUPS',
  'BREAK',
]);

export function normalizeAdminCommand(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const mode = String(raw.mode || raw.type || 'LIVE').trim().toUpperCase();
  if (!ALLOWED_OVERLAY_MODES.has(mode)) return null;

  return {
    id: String(raw.id || `cmd_${raw.timestamp || Date.now()}_${mode}`),
    mode,
    headline: String(raw.headline || '').trim(),
    subtext: String(raw.subtext || '').trim(),
    innings: raw.innings ? Number(raw.innings) : null,
    timestamp: Number(raw.timestamp || Date.now()),
  };
}

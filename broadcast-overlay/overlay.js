/**
 * EZKORA Broadcast Overlay — Browser Controller
 *
 * Manages 1920x1080 responsive stage scaling, live WS/SSE/HTTP-polling transport,
 * Demo Scorer Dock wiring, 3.2s event-driven banners, and lower-third cards.
 */

import {
  computeMatchSituation,
  createOverlayStateGuard,
  parseOverlayParams,
  classifyBallPill,
} from './overlayLogic.js';
import { createMockMatchSimulator } from './mockSimulator.js';

const BANNER_DURATION_MS = 3200;
const POLL_INTERVAL_MS = 2000;
const MAX_BACKOFF_MS = 15000;

const params = parseOverlayParams(window.location.search, window.location.pathname, window.location.origin);
const guard = createOverlayStateGuard();

// DOM references
const stageEl = document.getElementById('overlay-stage');
const topLiveBugEl = document.getElementById('top-live-bug');
const liveBugTextEl = document.getElementById('live-bug-text');
const liveConnDotEl = document.getElementById('live-conn-dot');
const sponsorBadgeEl = document.getElementById('sponsor-badge');
const sponsorTextEl = document.getElementById('sponsor-text');
const demoDockEl = document.getElementById('demo-dock');

const scorebugEl = document.getElementById('scorebug');
const teamBadgeEl = document.getElementById('team-badge');
const teamNameEl = document.getElementById('team-name');
const inningsLabelEl = document.getElementById('innings-label');
const scoreTextEl = document.getElementById('score-text');
const oversTextEl = document.getElementById('overs-text');
const equationTextEl = document.getElementById('equation-text');

const strikerNameEl = document.getElementById('striker-name');
const strikerStatsEl = document.getElementById('striker-stats');
const nonStrikerNameEl = document.getElementById('nonstriker-name');
const nonStrikerStatsEl = document.getElementById('nonstriker-stats');

const bowlerNameEl = document.getElementById('bowler-name');
const bowlerFiguresEl = document.getElementById('bowler-figures');
const thisOverBallsEl = document.getElementById('this-over-balls');

const eventBannerEl = document.getElementById('event-banner');
const eventBannerKickerEl = document.getElementById('event-banner-kicker');
const eventBannerTitleEl = document.getElementById('event-banner-title');
const eventBannerSubtitleEl = document.getElementById('event-banner-subtitle');

const inningsBreakCardEl = document.getElementById('innings-break-card');
const ibTeamEl = document.getElementById('ib-team');
const ibScoreEl = document.getElementById('ib-score');
const ibOversEl = document.getElementById('ib-overs');
const ibTargetEl = document.getElementById('ib-target');

const matchResultCardEl = document.getElementById('match-result-card');
const mrHeadlineEl = document.getElementById('mr-headline');
const mrTeamAEl = document.getElementById('mr-team-a');
const mrScoreAEl = document.getElementById('mr-score-a');
const mrTeamBEl = document.getElementById('mr-team-b');
const mrScoreBEl = document.getElementById('mr-score-b');
const mrSuperOversEl = document.getElementById('mr-super-overs');

let bannerTimerId = null;

// Responsive 1920x1080 Stage Scaling
function updateStageScale() {
  if (!stageEl) return;
  const vw = window.innerWidth || 1920;
  const vh = window.innerHeight || 1080;
  const scale = Math.min(vw / 1920, vh / 1080);
  stageEl.style.transform = `scale(${scale})`;
}

window.addEventListener('resize', updateStageScale);
updateStageScale();

// Sponsor Badge Setup
if (params.sponsor && sponsorBadgeEl && sponsorTextEl) {
  sponsorTextEl.textContent = params.sponsor;
  sponsorBadgeEl.classList.remove('is-hidden');
}

// Pitch Background Contrast Setup
if (params.showPitchBg && stageEl) {
  stageEl.classList.add('has-pitch-bg');
}

function getTeamMonogram(teamName) {
  const words = String(teamName || 'TM').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return String(words[0] || 'TM').slice(0, 2).toUpperCase();
}

function cancelBanner() {
  if (bannerTimerId) {
    clearTimeout(bannerTimerId);
    bannerTimerId = null;
  }
  if (!eventBannerEl) return;
  eventBannerEl.className = 'event-banner';
  eventBannerEl.setAttribute('aria-hidden', 'true');
}

function extractWicketContext(live) {
  const latestComm = Array.isArray(live.commentaryList) ? live.commentaryList[0]?.text : '';
  if (latestComm) {
    return latestComm;
  }
  const strikerName = live.striker?.name || '';
  const bowlerName = live.bowler?.name || '';
  if (strikerName && bowlerName) {
    return `${strikerName} dismissed • b ${bowlerName}`;
  }
  return '';
}

function triggerEventBanner(evt, live) {
  if (!evt || !eventBannerEl) return;
  const type = String(evt.type || '').toUpperCase();

  const bannerStyles = {
    FOUR: {
      cls: 'event-banner--four',
      kicker: '4',
      title: 'BOUNDARY • FOUR!',
      subtitle: live?.striker?.name ? `${live.striker.name} finds the fence` : '',
    },
    SIX: {
      cls: 'event-banner--six',
      kicker: '6',
      title: 'MAXIMUM • SIX!',
      subtitle: live?.striker?.name ? `${live.striker.name} sends it over the ropes` : '',
    },
    WICKET: {
      cls: 'event-banner--wicket',
      kicker: 'OUT',
      title: 'WICKET!',
      subtitle: extractWicketContext(live),
    },
    WIDE: {
      cls: 'event-banner--wide',
      kicker: 'EXTRA',
      title: 'WIDE',
      subtitle: evt.runs > 1 ? `+${evt.runs} RUNS` : '+1 RUN',
    },
    NOBALL: {
      cls: 'event-banner--noball',
      kicker: 'EXTRA',
      title: 'NO BALL • FREE HIT',
      subtitle: evt.runs > 1 ? `+${evt.runs} RUNS` : '+1 PENALTY',
    },
  };

  const config = bannerStyles[type];
  if (!config) return;

  cancelBanner();

  eventBannerKickerEl.textContent = config.kicker;
  eventBannerTitleEl.textContent = config.title;
  if (config.subtitle) {
    eventBannerSubtitleEl.textContent = config.subtitle;
    eventBannerSubtitleEl.classList.remove('is-hidden');
  } else {
    eventBannerSubtitleEl.textContent = '';
    eventBannerSubtitleEl.classList.add('is-hidden');
  }

  eventBannerEl.className = `event-banner ${config.cls} is-visible`;
  eventBannerEl.setAttribute('aria-hidden', 'false');

  bannerTimerId = setTimeout(() => {
    cancelBanner();
  }, BANNER_DURATION_MS);
}

function renderThisOverBalls(balls) {
  if (!thisOverBallsEl) return;
  const list = Array.isArray(balls) ? balls.slice(-10) : [];
  thisOverBallsEl.innerHTML = '';

  if (list.length === 0) {
    const emptyEl = document.createElement('span');
    emptyEl.className = 'ball-pill ball-pill--empty';
    emptyEl.textContent = 'NEW OVER';
    thisOverBallsEl.appendChild(emptyEl);
    return;
  }

  list.forEach((b) => {
    const { label, variant } = classifyBallPill(b);
    const pill = document.createElement('span');
    pill.className = `ball-pill ball-pill--${variant}`;
    pill.textContent = label;
    thisOverBallsEl.appendChild(pill);
  });
}

function renderPayload(payload) {
  const live = payload.liveState || payload;
  const situation = computeMatchSituation(payload);
  const isSuperOver = Boolean(live.isSuperOver);

  const isCompleted =
    payload.status === 'Completed' ||
    live.status === 'Completed' ||
    Boolean(live.matchResult || payload.matchResult);

  const completedSuperOvers =
    live.matchResult?.superOvers || payload.matchResult?.superOvers || live.superOvers || [];
  const hasSuperOvers = Array.isArray(completedSuperOvers) && completedSuperOvers.length > 0;

  // Top-left Live / Final Bug
  if (topLiveBugEl && liveBugTextEl) {
    topLiveBugEl.classList.toggle('is-completed', isCompleted);
    if (isCompleted) {
      topLiveBugEl.classList.toggle('is-super-over', hasSuperOvers);
      liveBugTextEl.textContent = hasSuperOvers ? 'FINAL • SUPER OVER' : 'FINAL • RESULT';
    } else {
      topLiveBugEl.classList.toggle('is-super-over', isSuperOver);
      if (isSuperOver) {
        liveBugTextEl.textContent = `SUPER OVER #${live.superOverNumber || 1}`;
      } else {
        const fmt = live.format || payload.format || 'T20';
        liveBugTextEl.textContent = `EZKORA LIVE • ${fmt}`;
      }
    }
  }

  const isInningsBreak =
    !isCompleted &&
    !isSuperOver &&
    (live.lastEvent?.type === 'INNINGS_END' ||
      (Boolean(live.firstInningsSummary) && Number(live.currentInnings || 1) === 1));

  // 1. Match Result Card
  if (isCompleted) {
    cancelBanner();
    scorebugEl.classList.add('is-hidden-card');
    inningsBreakCardEl.classList.add('is-hidden');
    matchResultCardEl.classList.remove('is-hidden');

    const res = live.matchResult || payload.matchResult || {};
    const inn1 = res.firstInnings || live.firstInningsSummary || {};
    const inn2 = res.secondInnings || live.secondInningsSummary || {};
    const teamA = live.teamA || inn1.battingTeam || 'Team A';
    const teamB = live.teamB || inn2.battingTeam || 'Team B';

    mrHeadlineEl.textContent =
      res.resultText || (res.winner ? `${res.winner} WON` : 'MATCH COMPLETED');
    mrTeamAEl.textContent = inn1.battingTeam || teamA;
    mrScoreAEl.textContent =
      inn1.totalRuns !== undefined
        ? `${inn1.totalRuns}/${inn1.totalWickets ?? 0} (${inn1.overs || '20.0'})`
        : `${payload.scoreA || '0/0'} (${String(payload.oversA || '0.0').replace(/\s*Ov/i, '')})`;
    mrTeamBEl.textContent = inn2.battingTeam || teamB;
    mrScoreBEl.textContent =
      inn2.totalRuns !== undefined
        ? `${inn2.totalRuns}/${inn2.totalWickets ?? 0} (${inn2.overs || '20.0'})`
        : `${payload.scoreB || '-/-'} (${String(payload.oversB || '').replace(/\s*Ov/i, '')})`;

    const superOvers = res.superOvers || live.superOvers || [];
    if (Array.isArray(superOvers) && superOvers.length > 0) {
      const soText = superOvers
        .map((so) => {
          const s1 = so.innings1 ? `${so.innings1.battingTeam} ${so.innings1.totalRuns}/${so.innings1.totalWickets}` : '';
          const s2 = so.innings2 ? `${so.innings2.battingTeam} ${so.innings2.totalRuns}/${so.innings2.totalWickets}` : '';
          return `SO #${so.superOverNumber || 1}: ${s1} vs ${s2}`;
        })
        .join('  •  ');
      mrSuperOversEl.textContent = soText;
      mrSuperOversEl.classList.remove('is-hidden');
    } else {
      mrSuperOversEl.textContent = '';
      mrSuperOversEl.classList.add('is-hidden');
    }
    return;
  }

  // 2. Innings Break Card
  if (isInningsBreak) {
    cancelBanner();
    scorebugEl.classList.add('is-hidden-card');
    matchResultCardEl.classList.add('is-hidden');
    inningsBreakCardEl.classList.remove('is-hidden');

    const inn1 = live.firstInningsSummary || {};
    const batTeam = inn1.battingTeam || live.teamA || 'TEAM A';
    const bowlTeam = inn1.bowlingTeam || live.teamB || 'TEAM B';
    const runs = inn1.totalRuns ?? live.totalRuns ?? 0;
    const wickets = inn1.totalWickets ?? live.totalWickets ?? 0;
    const overs = inn1.overs || live.overs || `${live.currentOverNumber || 0}.${live.legalBalls || 0}`;
    const target = inn1.target || live.targetRuns || runs + 1;

    ibTeamEl.textContent = batTeam;
    ibScoreEl.textContent = `${runs}/${wickets}`;
    ibOversEl.textContent = `(${overs} OV)`;
    ibTargetEl.textContent = `${bowlTeam.toUpperCase()} NEED ${target} TO WIN`;
    return;
  }

  // 3. Main Lower-Third Live Scorebug
  inningsBreakCardEl.classList.add('is-hidden');
  matchResultCardEl.classList.add('is-hidden');
  scorebugEl.classList.remove('is-hidden-card');
  scorebugEl.classList.toggle('is-super-over', isSuperOver);

  const battingTeam =
    live.currentBattingTeam ||
    (isSuperOver
      ? live.superOverBattingTeam
      : Number(live.currentInnings || 1) === 2
      ? live.teamB
      : live.teamA) ||
    'Falcons CC';
  const bowlingTeam =
    live.currentBowlingTeam ||
    (isSuperOver
      ? live.superOverBowlingTeam
      : Number(live.currentInnings || 1) === 2
      ? live.teamA
      : live.teamB) ||
    'Warriors XI';

  teamBadgeEl.textContent = getTeamMonogram(battingTeam);
  teamNameEl.textContent = battingTeam;

  if (isSuperOver) {
    inningsLabelEl.textContent = `SUPER OVER #${live.superOverNumber || 1} • INN ${
      live.superOverInnings || 1
    } • VS ${bowlingTeam.toUpperCase()}`;
  } else {
    const innPrefix = Number(live.currentInnings || 1) === 2 ? '2ND INNINGS' : '1ST INNINGS';
    inningsLabelEl.textContent = `${innPrefix} • VS ${bowlingTeam.toUpperCase()}`;
  }

  const runs = live.totalRuns ?? 0;
  const wickets = live.totalWickets ?? 0;
  const oversStr =
    live.overs || `${live.currentOverNumber ?? 0}.${live.legalBalls ?? 0}`;
  const maxOvers = isSuperOver ? 1 : live.oversPerInnings || payload.oversPerInnings || 20;

  scoreTextEl.textContent = `${runs}/${wickets}`;
  oversTextEl.textContent = `${oversStr} / ${maxOvers}`;
  equationTextEl.textContent = situation.equationText;

  // Batters
  const striker = live.striker || { name: 'Striker', runs: 0, balls: 0 };
  const nonStriker = live.nonStriker || { name: 'Non-Striker', runs: 0, balls: 0 };
  strikerNameEl.textContent = striker.name || 'Striker';
  strikerStatsEl.textContent = `${striker.runs ?? 0} (${striker.balls ?? 0})`;
  nonStrikerNameEl.textContent = nonStriker.name || 'Non-Striker';
  nonStrikerStatsEl.textContent = `${nonStriker.runs ?? 0} (${nonStriker.balls ?? 0})`;

  // Bowler & This Over
  const bowler = live.bowler || { name: 'Bowler', wickets: 0, runsConceded: 0, overs: '0.0' };
  bowlerNameEl.textContent = bowler.name || 'Bowler';
  bowlerFiguresEl.textContent = `${bowler.wickets ?? 0}-${bowler.runsConceded ?? 0} (${
    bowler.overs || '0.0'
  })`;

  renderThisOverBalls(live.currentOverBalls);
}

function applyPayload(payload, options = {}) {
  const result = guard.evaluate(payload, options);
  if (!result.accepted) return;

  const live = payload.liveState || payload;
  renderPayload(payload);

  if (result.cancelBanner) {
    cancelBanner();
  } else if (result.triggerEvent) {
    triggerEventBanner(result.triggerEvent, live);
  }
}

// =========================================================================
// TRANSPORT MODES: LIVE MODE vs DEMO MODE
// =========================================================================

function setConnectionIndicator(isConnected) {
  if (!liveConnDotEl) return;
  if (params.isDemoMode) {
    liveConnDotEl.classList.add('is-hidden');
    return;
  }
  liveConnDotEl.classList.toggle('is-hidden', Boolean(isConnected));
}

function startLiveTransport() {
  if (demoDockEl) demoDockEl.classList.add('is-hidden');

  let pollTimer = null;
  let wsReconnectTimer = null;
  let wsAttempt = 0;
  let wsSocket = null;
  let sseSource = null;

  const stateEndpoint = params.api
    ? `${params.api}/api/matches/${encodeURIComponent(params.matchId)}/state`
    : '';

  const fetchLatestSnapshot = async () => {
    if (!stateEndpoint) return;
    try {
      const res = await fetch(stateEndpoint, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      applyPayload(data);
      setConnectionIndicator(true);
    } catch (err) {
      setConnectionIndicator(false);
    }
  };

  const startPolling = () => {
    if (!stateEndpoint || pollTimer) return;
    pollTimer = setInterval(fetchLatestSnapshot, POLL_INTERVAL_MS);
  };

  const stopPolling = () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  // Immediate HTTP hydration
  if (stateEndpoint) {
    fetchLatestSnapshot();
  }

  // Optional SSE Transport
  if (params.sse && typeof EventSource !== 'undefined') {
    try {
      sseSource = new EventSource(params.sse);
      sseSource.onopen = () => {
        setConnectionIndicator(true);
        stopPolling();
      };
      sseSource.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          applyPayload(parsed);
          setConnectionIndicator(true);
        } catch (err) {}
      };
      sseSource.onerror = () => {
        setConnectionIndicator(false);
        startPolling();
      };
    } catch (err) {
      startPolling();
    }
  }

  // WebSocket Transport with Exponential Backoff + Polling Fallback
  const wsUrl =
    params.ws ||
    (params.api
      ? `${params.api.replace(/^http/i, 'ws')}/ws/matches/${encodeURIComponent(params.matchId)}`
      : '');

  const connectWebSocket = () => {
    if (!wsUrl || typeof WebSocket === 'undefined') {
      startPolling();
      return;
    }
    try {
      wsSocket = new WebSocket(wsUrl);
      wsSocket.onopen = () => {
        wsAttempt = 0;
        setConnectionIndicator(true);
        stopPolling();
      };
      wsSocket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          applyPayload(parsed);
          setConnectionIndicator(true);
        } catch (err) {}
      };
      wsSocket.onerror = () => {
        setConnectionIndicator(false);
      };
      wsSocket.onclose = () => {
        setConnectionIndicator(false);
        startPolling();
        if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, wsAttempt));
        wsAttempt += 1;
        wsReconnectTimer = setTimeout(connectWebSocket, delay);
      };
    } catch (err) {
      setConnectionIndicator(false);
      startPolling();
    }
  };

  if (wsUrl) {
    connectWebSocket();
  } else if (!params.sse) {
    startPolling();
  }
}

function startDemoMode() {
  setConnectionIndicator(true);
  const simulator = createMockMatchSimulator(params.matchId);
  applyPayload(simulator.getInitialPayload(), { reset: true });

  if (!demoDockEl) return;

  if (params.showControls) {
    demoDockEl.classList.remove('is-hidden');
  } else {
    demoDockEl.classList.add('is-hidden');
  }

  const togglePitchBg = () => {
    if (!stageEl) return;
    stageEl.classList.toggle('has-pitch-bg');
  };

  const toggleDockVisibility = () => {
    if (!demoDockEl) return;
    demoDockEl.classList.toggle('is-hidden');
  };

  demoDockEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const val = btn.getAttribute('data-value');

    let result = null;
    if (action === 'run') result = simulator.scoreRun(parseInt(val || '0', 10));
    else if (action === 'wide') result = simulator.scoreWide();
    else if (action === 'noball') result = simulator.scoreNoBall();
    else if (action === 'wicket') result = simulator.scoreWicket();
    else if (action === 'undo') result = simulator.undo();
    else if (action === 'innings-break') result = simulator.triggerInningsBreak();
    else if (action === 'second-innings') result = simulator.startSecondInnings();
    else if (action === 'super-over') result = simulator.startSuperOver();
    else if (action === 'match-result') result = simulator.triggerMatchResult();
    else if (action === 'toggle-pitch') togglePitchBg();
    else if (action === 'hide-dock') toggleDockVisibility();

    if (result && result.payload) {
      applyPayload(result.payload, { reset: result.reset });
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.target && ['INPUT', 'TEXTAREA'].includes(event.target.tagName)) return;
    const key = String(event.key || '').toLowerCase();
    if (key === 'g') {
      togglePitchBg();
    } else if (key === 'm') {
      toggleDockVisibility();
    }
  });
}

if (params.isDemoMode) {
  startDemoMode();
} else {
  startLiveTransport();
}

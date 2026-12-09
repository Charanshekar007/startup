/**
 * EZKORA Broadcast Overlay — Browser Controller
 *
 * Manages 1920x1080 responsive stage scaling, Fox-style dynamic team colors,
 * live WS/SSE/HTTP-polling transport, Sponsor Carousel, Admin Command Panel
 * integration, Demo Scorer Dock, 3.2s/4.0s event banners, and Pre-Match slates.
 */

import {
  computeMatchSituation,
  createOverlayStateGuard,
  parseOverlayParams,
  resolveTeamColors,
  parseSponsors,
  getNextSponsorIndex,
  shouldShowPrematchCard,
  buildOverBallIndicators,
  normalizeAdminCommand,
  getContrastTextColor,
} from './overlayLogic.js';
import { createMockMatchSimulator } from './mockSimulator.js';

const BANNER_DURATION_MS = 3200;
const MILESTONE_BANNER_DURATION_MS = 4000;
const SPONSOR_ROTATION_MS = 12000;
const POLL_INTERVAL_MS = 2000;
const MAX_BACKOFF_MS = 15000;

const params = parseOverlayParams(window.location);
const guard = createOverlayStateGuard();

// DOM references
const stageEl = document.getElementById('overlay-stage');
const topLiveBugEl = document.getElementById('top-live-bug');
const liveBugTextEl = document.getElementById('live-bug-text');
const liveConnDotEl = document.getElementById('live-conn-dot');
const sponsorBadgeEl = document.getElementById('sponsor-badge');
const sponsorLogoEl = document.getElementById('sponsor-logo');
const sponsorTextEl = document.getElementById('sponsor-text');
const demoDockEl = document.getElementById('demo-dock');

const scorebugEl = document.getElementById('scorebug');
const teamBadgeEl = document.getElementById('team-badge');
const teamCodeEl = document.getElementById('team-code');
const scoreTextEl = document.getElementById('score-text');
const targetTagEl = document.getElementById('target-tag');
const oversTextEl = document.getElementById('overs-text');
const inningsLabelEl = document.getElementById('innings-label');
const equationTextEl = document.getElementById('equation-text');
const partnershipTextEl = document.getElementById('partnership-text');

const strikerNameEl = document.getElementById('striker-name');
const strikerStatsEl = document.getElementById('striker-stats');
const nonStrikerNameEl = document.getElementById('nonstriker-name');
const nonStrikerStatsEl = document.getElementById('nonstriker-stats');

const bowlerNameEl = document.getElementById('bowler-name');
const bowlerFiguresEl = document.getElementById('bowler-figures');
const thisOverBallsEl = document.getElementById('this-over-balls');

const bowlingBadgeEl = document.getElementById('bowling-badge');
const bowlingCodeEl = document.getElementById('bowling-code');

const eventBannerEl = document.getElementById('event-banner');
const eventBannerKickerEl = document.getElementById('event-banner-kicker');
const eventBannerTitleEl = document.getElementById('event-banner-title');
const eventBannerSubtitleEl = document.getElementById('event-banner-subtitle');

const prematchCardEl = document.getElementById('prematch-card');
const pmTournamentEl = document.getElementById('pm-tournament');
const pmBadgeAEl = document.getElementById('pm-badge-a');
const pmNameAEl = document.getElementById('pm-name-a');
const pmBadgeBEl = document.getElementById('pm-badge-b');
const pmNameBEl = document.getElementById('pm-name-b');
const pmMetaEl = document.getElementById('pm-meta');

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

const adminPanelCardEl = document.getElementById('admin-panel-card');
const adminPanelKickerEl = document.getElementById('admin-panel-kicker');
const adminPanelTitleEl = document.getElementById('admin-panel-title');
const adminPanelMetaEl = document.getElementById('admin-panel-meta');
const adminPanelBodyEl = document.getElementById('admin-panel-body');

let bannerTimerId = null;
let latestPayload = null;
let activeAdminCommand = null;
let lastCommandId = null;

// Sponsor Carousel State
let activeSponsors = [];
let currentSponsorIndex = 0;
let sponsorTimerId = null;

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

function getTeamCode(teamName) {
  const clean = String(teamName || 'TM').replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'TM';
  if (words[0].length >= 3) return words[0].slice(0, 3).toUpperCase();
  return clean.replace(/\s+/g, '').slice(0, 3).toUpperCase();
}

// =========================================================================
// TIMED SPONSOR CAROUSEL (12s FADE ROTATION)
// =========================================================================
function renderSponsorPill(entry) {
  if (!sponsorBadgeEl || !sponsorTextEl || !entry) return;
  sponsorTextEl.textContent = entry.name || '';
  if (sponsorLogoEl) {
    if (entry.logoUrl) {
      sponsorLogoEl.src = entry.logoUrl;
      sponsorLogoEl.classList.remove('is-hidden');
    } else {
      sponsorLogoEl.removeAttribute('src');
      sponsorLogoEl.classList.add('is-hidden');
    }
  }
  sponsorBadgeEl.classList.remove('is-hidden');
}

function syncSponsorCarousel(payload) {
  const nextList = parseSponsors(params, payload);
  const serializedNext = JSON.stringify(nextList);
  const serializedCurr = JSON.stringify(activeSponsors);
  if (serializedNext === serializedCurr) return;

  activeSponsors = nextList;
  currentSponsorIndex = 0;

  if (sponsorTimerId) {
    clearInterval(sponsorTimerId);
    sponsorTimerId = null;
  }

  if (activeSponsors.length === 0) {
    if (sponsorBadgeEl) sponsorBadgeEl.classList.add('is-hidden');
    return;
  }

  renderSponsorPill(activeSponsors[0]);

  if (activeSponsors.length > 1) {
    sponsorTimerId = setInterval(() => {
      if (!sponsorBadgeEl || activeSponsors.length <= 1) return;
      sponsorBadgeEl.classList.add('is-fading');
      setTimeout(() => {
        currentSponsorIndex = getNextSponsorIndex(currentSponsorIndex, activeSponsors.length);
        renderSponsorPill(activeSponsors[currentSponsorIndex]);
        sponsorBadgeEl.classList.remove('is-fading');
      }, 320);
    }, SPONSOR_ROTATION_MS);
  }
}

syncSponsorCarousel(null);

// =========================================================================
// EVENT BANNERS (3.2s STANDARD / 4.0s MILESTONES / CANCEL ON UNDO)
// =========================================================================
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
  if (latestComm) return latestComm;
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

  const milestoneName = evt.batterName || live?.striker?.name || 'Batter';
  const milestoneRuns = evt.runs ?? live?.striker?.runs ?? 50;
  const milestoneBalls = evt.balls ?? live?.striker?.balls ?? 0;

  const bannerStyles = {
    FOUR: {
      cls: 'event-banner--four',
      kicker: '4',
      title: 'BOUNDARY • FOUR!',
      subtitle: live?.striker?.name ? `${live.striker.name} finds the fence` : '',
      duration: BANNER_DURATION_MS,
    },
    SIX: {
      cls: 'event-banner--six',
      kicker: '6',
      title: 'MAXIMUM • SIX!',
      subtitle: live?.striker?.name ? `${live.striker.name} sends it over the ropes` : '',
      duration: BANNER_DURATION_MS,
    },
    WICKET: {
      cls: 'event-banner--wicket',
      kicker: 'OUT',
      title: 'WICKET!',
      subtitle: extractWicketContext(live),
      duration: BANNER_DURATION_MS,
    },
    WIDE: {
      cls: 'event-banner--wide',
      kicker: 'EXTRA',
      title: 'WIDE',
      subtitle: evt.runs > 1 ? `+${evt.runs} RUNS` : '+1 RUN',
      duration: BANNER_DURATION_MS,
    },
    NOBALL: {
      cls: 'event-banner--noball',
      kicker: 'EXTRA',
      title: 'NO BALL • FREE HIT',
      subtitle: evt.runs > 1 ? `+${evt.runs} RUNS` : '+1 PENALTY',
      duration: BANNER_DURATION_MS,
    },
    FIFTY: {
      cls: 'event-banner--fifty',
      kicker: '50',
      title: 'HALF CENTURY • 50!',
      subtitle: `${milestoneName} • ${milestoneRuns} (${milestoneBalls})`,
      duration: MILESTONE_BANNER_DURATION_MS,
    },
    HUNDRED: {
      cls: 'event-banner--hundred',
      kicker: '100',
      title: 'CENTURY • 100!',
      subtitle: `${milestoneName} • ${milestoneRuns} (${milestoneBalls})`,
      duration: MILESTONE_BANNER_DURATION_MS,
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
  }, config.duration);
}

// =========================================================================
// 6 CIRCULAR OVER BALL INDICATORS
// =========================================================================
function renderThisOverBalls(balls) {
  if (!thisOverBallsEl) return;
  const { balls: filledBalls, remainingHollow } = buildOverBallIndicators(balls);
  thisOverBallsEl.innerHTML = '';

  filledBalls.forEach((b) => {
    const circle = document.createElement('span');
    circle.className = `ball-circle ball-circle--${b.variant}`;
    circle.textContent = b.label;
    thisOverBallsEl.appendChild(circle);
  });

  for (let i = 0; i < remainingHollow; i += 1) {
    const hollow = document.createElement('span');
    hollow.className = 'ball-circle ball-circle--hollow';
    hollow.setAttribute('aria-hidden', 'true');
    thisOverBallsEl.appendChild(hollow);
  }
}

// =========================================================================
// ADMIN FULL-SCREEN / OPERATOR PANEL RENDERING
// =========================================================================
function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAdminOverlayPanel(cmd, payload) {
  if (!adminPanelCardEl || !cmd || ['LIVE', 'PREMATCH'].includes(cmd.mode)) {
    if (adminPanelCardEl) adminPanelCardEl.classList.add('is-hidden');
    return;
  }

  const live = payload?.liveState || payload || {};
  const colors = resolveTeamColors(payload, params);
  const battingTeam =
    live.currentBattingTeam ||
    (Number(live.currentInnings || 1) === 2 ? live.teamB : live.teamA) ||
    'Team A';

  if (cmd.mode === 'SCORECARD') {
    const batters = Array.isArray(live.battersScorecard) ? live.battersScorecard : [];
    const totalRuns = live.totalRuns ?? 0;
    const totalWickets = live.totalWickets ?? 0;
    const overs = live.overs || `${live.currentOverNumber ?? 0}.${live.legalBalls ?? 0}`;
    const extras = live.extrasTotal ?? 0;

    adminPanelKickerEl.textContent = live.tournamentName || payload?.tournamentName || 'MATCH CENTRE';
    adminPanelTitleEl.textContent = `${battingTeam.toUpperCase()} — BATTING SCORECARD`;
    adminPanelMetaEl.textContent = `${totalRuns}-${totalWickets} (${overs} OV)`;

    const rowsHtml = batters
      .slice(0, 11)
      .map((b) => {
        const r = Number(b.runs || 0);
        const balls = Number(b.balls || 0);
        const sr = balls > 0 ? ((r / balls) * 100).toFixed(1) : '0.0';
        const isNotOut = b.status === 'not out';
        const dismissal = isNotOut ? 'not out' : (b.dismissal || b.status || 'yet to bat');
        return `
          <tr class="${isNotOut ? 'is-not-out' : ''}">
            <td>${escapeHtml(b.name || 'Batter')}${isNotOut ? ' *' : ''}</td>
            <td class="dismissal">${escapeHtml(dismissal)}</td>
            <td class="num">${r}</td>
            <td class="num">${balls}</td>
            <td class="num">${Number(b.fours || 0)}</td>
            <td class="num">${Number(b.sixes || 0)}</td>
            <td class="num">${sr}</td>
          </tr>`;
      })
      .join('');

    adminPanelBodyEl.innerHTML = `
      <table class="broadcast-table">
        <thead>
          <tr>
            <th>Batter</th>
            <th>Dismissal</th>
            <th class="num">R</th>
            <th class="num">B</th>
            <th class="num">4s</th>
            <th class="num">6s</th>
            <th class="num">SR</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7">No batting entries yet.</td></tr>'}</tbody>
      </table>
      <div class="scorecard-footer-strip">
        <span>EXTRAS: ${extras}</span>
        <span>TOTAL: ${totalRuns}-${totalWickets} (${escapeHtml(overs)} OVERS)</span>
      </div>`;
    adminPanelCardEl.classList.remove('is-hidden');
    return;
  }

  if (cmd.mode === 'BOWLING') {
    const bowlingTeam =
      live.currentBowlingTeam ||
      (Number(live.currentInnings || 1) === 2 ? live.teamA : live.teamB) ||
      'Bowling Team';
    const bMap = live.bowlerStatsMap || {};
    const bowlers = Object.values(bMap).filter((b) => b && (b.overs > 0 || b.balls > 0 || b.runsConceded > 0 || b.wickets > 0));
    const situation = computeMatchSituation(payload);

    adminPanelKickerEl.textContent = 'BOWLING & PARTNERSHIP SUMMARY';
    adminPanelTitleEl.textContent = `${bowlingTeam.toUpperCase()} — BOWLING`;
    adminPanelMetaEl.textContent = situation.partnershipText;

    const rowsHtml = bowlers
      .slice(0, 8)
      .map((b) => {
        const oversNum = Number(b.overs || 0);
        const ballsNum = Number(b.balls || 0);
        const totalOvers = oversNum + ballsNum / 6;
        const econ = totalOvers > 0 ? (Number(b.runsConceded || 0) / totalOvers).toFixed(2) : '0.00';
        return `
          <tr>
            <td>${escapeHtml(b.name || 'Bowler')}</td>
            <td class="num">${oversNum}.${ballsNum}</td>
            <td class="num">${Number(b.maidens || 0)}</td>
            <td class="num">${Number(b.runsConceded || 0)}</td>
            <td class="num">${Number(b.wickets || 0)}</td>
            <td class="num">${econ}</td>
          </tr>`;
      })
      .join('');

    adminPanelBodyEl.innerHTML = `
      <table class="broadcast-table">
        <thead>
          <tr>
            <th>Bowler</th>
            <th class="num">O</th>
            <th class="num">M</th>
            <th class="num">R</th>
            <th class="num">W</th>
            <th class="num">ECON</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="6">No bowling spells recorded yet.</td></tr>'}</tbody>
      </table>
      <div class="scorecard-footer-strip">
        <span>CURRENT PARTNERSHIP: ${situation.partnership.runs} RUNS (${situation.partnership.balls} BALLS)</span>
        <span>${escapeHtml(situation.equationText)}</span>
      </div>`;
    adminPanelCardEl.classList.remove('is-hidden');
    return;
  }

  if (cmd.mode === 'LINEUPS') {
    const teamA = live.teamA || 'Team A';
    const teamB = live.teamB || 'Team B';
    const xiA = Array.isArray(live.playingXI_A) ? live.playingXI_A : [];
    const xiB = Array.isArray(live.playingXI_B) ? live.playingXI_B : [];

    adminPanelKickerEl.textContent = live.tournamentName || payload?.tournamentName || 'OFFICIAL LINEUPS';
    adminPanelTitleEl.textContent = 'PLAYING XIs';
    adminPanelMetaEl.textContent = `${teamA} v ${teamB}`;

    const renderList = (list) =>
      list
        .slice(0, 11)
        .map((p, idx) => `<li class="lineup-item">${idx + 1}. ${escapeHtml(p.name || p)}</li>`)
        .join('') || '<li class="lineup-item">Squad pending</li>';

    adminPanelBodyEl.innerHTML = `
      <div class="lineups-grid">
        <div class="lineup-col">
          <div class="lineup-header" style="background:${colors.teamAColor};color:${
      colors.battingColor === colors.teamAColor ? colors.battingContrast : '#ffffff'
    };">${escapeHtml(teamA)}</div>
          <ul class="lineup-list">${renderList(xiA)}</ul>
        </div>
        <div class="lineup-col">
          <div class="lineup-header" style="background:${colors.teamBColor};color:${
      colors.bowlingColor === colors.teamBColor ? colors.bowlingContrast : '#ffffff'
    };">${escapeHtml(teamB)}</div>
          <ul class="lineup-list">${renderList(xiB)}</ul>
        </div>
      </div>`;
    adminPanelCardEl.classList.remove('is-hidden');
    return;
  }

  if (cmd.mode === 'BREAK') {
    adminPanelKickerEl.textContent = live.tournamentName || payload?.tournamentName || 'BROADCAST NOTICE';
    adminPanelTitleEl.textContent = 'MATCH UPDATE';
    adminPanelMetaEl.textContent = `${live.teamA || 'Team A'} v ${live.teamB || 'Team B'}`;

    const headline = cmd.headline || 'INNINGS BREAK';
    const subtext = cmd.subtext || payload?.matchSituationText || 'Play will resume shortly';

    adminPanelBodyEl.innerHTML = `
      <div class="break-slate">
        <div class="break-headline">${escapeHtml(headline)}</div>
        <div class="break-subtext">${escapeHtml(subtext)}</div>
      </div>`;
    adminPanelCardEl.classList.remove('is-hidden');
  }
}

// =========================================================================
// MAIN PAYLOAD RENDERING
// =========================================================================
function renderPayload(payload) {
  if (!payload) return;
  latestPayload = payload;

  if (params.isDemoMode) {
    try {
      localStorage.setItem(`ezkora_overlay_state_${params.matchId}`, JSON.stringify(payload));
    } catch (err) {}
  }

  const live = payload.liveState || payload;
  const situation = computeMatchSituation(payload);
  const colors = resolveTeamColors(payload, params);
  const isSuperOver = Boolean(live.isSuperOver);

  // Apply dynamic CSS team colors to stage
  if (stageEl) {
    stageEl.style.setProperty('--team-a-color', colors.teamAColor);
    stageEl.style.setProperty('--team-b-color', colors.teamBColor);
    stageEl.style.setProperty('--batting-color', colors.battingColor);
    stageEl.style.setProperty('--batting-contrast', colors.battingContrast);
    stageEl.style.setProperty('--bowling-color', colors.bowlingColor);
    stageEl.style.setProperty('--bowling-contrast', colors.bowlingContrast);
  }

  syncSponsorCarousel(payload);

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

  // Render Operator Panel if active (SCORECARD / BOWLING / LINEUPS / BREAK)
  renderAdminOverlayPanel(activeAdminCommand, payload);

  const forcePrematch = activeAdminCommand?.mode === 'PREMATCH';
  const showPrematch =
    forcePrematch ||
    ((!activeAdminCommand || activeAdminCommand.mode === 'LIVE') &&
      shouldShowPrematchCard(payload, params));

  const isInningsBreak =
    !forcePrematch &&
    !isCompleted &&
    !isSuperOver &&
    (live.lastEvent?.type === 'INNINGS_END' ||
      (Boolean(live.firstInningsSummary) && Number(live.currentInnings || 1) === 1));

  // 1. Pre-Match Fixture Slate
  if (showPrematch) {
    cancelBanner();
    scorebugEl.classList.add('is-hidden-card');
    inningsBreakCardEl.classList.add('is-hidden');
    matchResultCardEl.classList.add('is-hidden');
    prematchCardEl.classList.remove('is-hidden');

    const tA = live.teamA || payload.teamA || 'Team A';
    const tB = live.teamB || payload.teamB || 'Team B';
    const fmt = live.format || payload.format || 'T20';
    const tourney = live.tournamentName || payload.tournamentName || `EZKORA ${fmt}`;
    const venue = live.venue || payload.venue || 'Match Venue';
    const toss = live.tossInfo || payload.tossInfo || `${live.oversPerInnings || 20} Overs`;

    pmTournamentEl.textContent = tourney;
    pmBadgeAEl.textContent = getTeamMonogram(tA);
    pmBadgeAEl.style.color = getContrastTextColor(colors.teamAColor);
    pmNameAEl.textContent = tA;
    pmBadgeBEl.textContent = getTeamMonogram(tB);
    pmBadgeBEl.style.color = getContrastTextColor(colors.teamBColor);
    pmNameBEl.textContent = tB;
    pmMetaEl.textContent = `${venue} • ${fmt} • ${toss}`;
    return;
  }

  prematchCardEl.classList.add('is-hidden');

  // 2. Match Result Card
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
        ? `${inn1.totalRuns}-${inn1.totalWickets ?? 0} (${inn1.overs || '20.0'})`
        : `${String(payload.scoreA || '0/0').replace('/', '-')} (${String(payload.oversA || '0.0').replace(/\s*Ov/i, '')})`;
    mrTeamBEl.textContent = inn2.battingTeam || teamB;
    mrScoreBEl.textContent =
      inn2.totalRuns !== undefined
        ? `${inn2.totalRuns}-${inn2.totalWickets ?? 0} (${inn2.overs || '20.0'})`
        : `${String(payload.scoreB || '-/-').replace('/', '-')} (${String(payload.oversB || '').replace(/\s*Ov/i, '')})`;

    const superOvers = res.superOvers || live.superOvers || [];
    if (Array.isArray(superOvers) && superOvers.length > 0) {
      const soText = superOvers
        .map((so) => {
          const s1 = so.innings1 ? `${so.innings1.battingTeam} ${so.innings1.totalRuns}-${so.innings1.totalWickets}` : '';
          const s2 = so.innings2 ? `${so.innings2.battingTeam} ${so.innings2.totalRuns}-${so.innings2.totalWickets}` : '';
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

  // 3. Innings Break Card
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
    ibScoreEl.textContent = `${runs}-${wickets}`;
    ibOversEl.textContent = `(${overs} OV)`;
    ibTargetEl.textContent = `${bowlTeam.toUpperCase()} NEED ${target} TO WIN`;
    return;
  }

  // 4. Fox-Style Lower-Third Live Scorebug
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
  teamCodeEl.textContent = getTeamCode(battingTeam);
  bowlingBadgeEl.textContent = getTeamMonogram(bowlingTeam);
  bowlingCodeEl.textContent = getTeamCode(bowlingTeam);

  const runs = live.totalRuns ?? 0;
  const wickets = live.totalWickets ?? 0;
  const oversStr = live.overs || `${live.currentOverNumber ?? 0}.${live.legalBalls ?? 0}`;

  scoreTextEl.textContent = `${runs}-${wickets}`;
  oversTextEl.textContent = `OVERS ${oversStr}`;

  if (situation.target) {
    targetTagEl.textContent = `TARGET ${situation.target}`;
    targetTagEl.classList.remove('is-hidden');
  } else {
    targetTagEl.classList.add('is-hidden');
  }

  if (isSuperOver) {
    inningsLabelEl.textContent = `SO #${live.superOverNumber || 1} • INN ${live.superOverInnings || 1}`;
  } else {
    inningsLabelEl.textContent = Number(live.currentInnings || 1) === 2 ? '2ND INN' : '1ST INN';
  }

  equationTextEl.textContent = situation.equationText;
  partnershipTextEl.textContent = situation.partnershipText;

  // Batters
  const striker = live.striker || { name: 'Striker', runs: 0, balls: 0 };
  const nonStriker = live.nonStriker || { name: 'Non-Striker', runs: 0, balls: 0 };
  strikerNameEl.textContent = striker.name || 'Striker';
  strikerStatsEl.textContent = `${striker.runs ?? 0} (${striker.balls ?? 0})`;
  nonStrikerNameEl.textContent = nonStriker.name || 'Non-Striker';
  nonStrikerStatsEl.textContent = `${nonStriker.runs ?? 0} (${nonStriker.balls ?? 0})`;

  // Bowler & 6 Circular Ball Indicators
  const bowler = live.bowler || { name: 'Bowler', wickets: 0, runsConceded: 0, overs: '0.0' };
  bowlerNameEl.textContent = bowler.name || 'Bowler';
  bowlerFiguresEl.textContent = `${bowler.wickets ?? 0}-${bowler.runsConceded ?? 0} ${bowler.overs || '0.0'}`;

  renderThisOverBalls(live.currentOverBalls);
}

function handleOverlayCommand(rawCmd) {
  const cmd = normalizeAdminCommand(rawCmd);
  if (!cmd || cmd.id === lastCommandId) return;
  lastCommandId = cmd.id;
  activeAdminCommand = cmd.mode === 'LIVE' ? null : cmd;
  if (latestPayload) {
    renderPayload(latestPayload);
  }
}

function applyPayload(payload, options = {}) {
  if (payload?.overlayCommand) {
    handleOverlayCommand(payload.overlayCommand);
  }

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
// ADMIN COMMAND TRANSPORT (BroadcastChannel + localStorage fallback)
// =========================================================================
function initLocalAdminCommandListener() {
  const channelName = `ezkora_overlay_${params.matchId}`;
  const storageKey = `ezkora_overlay_cmd_${params.matchId}`;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(channelName);
      bc.onmessage = (event) => {
        if (event?.data) handleOverlayCommand(event.data);
      };
    } catch (err) {}
  }

  window.addEventListener('storage', (event) => {
    if (event.key === storageKey && event.newValue) {
      try {
        handleOverlayCommand(JSON.parse(event.newValue));
      } catch (err) {}
    }
  });
}

initLocalAdminCommandListener();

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

  if (stateEndpoint) {
    fetchLatestSnapshot();
  }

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

  const openAdminPanel = () => {
    const adminUrl = `./admin.html?matchId=${encodeURIComponent(params.matchId)}&demo=1`;
    window.open(adminUrl, '_blank', 'noopener');
  };

  demoDockEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const val = btn.getAttribute('data-value');

    let result = null;
    if (action === 'run') {
      activeAdminCommand = null;
      result = simulator.scoreRun(parseInt(val || '0', 10));
    } else if (action === 'wide') {
      activeAdminCommand = null;
      result = simulator.scoreWide();
    } else if (action === 'noball') {
      activeAdminCommand = null;
      result = simulator.scoreNoBall();
    } else if (action === 'wicket') {
      activeAdminCommand = null;
      result = simulator.scoreWicket();
    } else if (action === 'undo') {
      activeAdminCommand = null;
      result = simulator.undo();
    } else if (action === 'milestone-50') {
      activeAdminCommand = null;
      result = simulator.triggerMilestone50();
    } else if (action === 'prematch') {
      activeAdminCommand = null;
      result = simulator.triggerPreMatch();
    } else if (action === 'innings-break') {
      activeAdminCommand = null;
      result = simulator.triggerInningsBreak();
    } else if (action === 'second-innings') {
      activeAdminCommand = null;
      result = simulator.startSecondInnings();
    } else if (action === 'super-over') {
      activeAdminCommand = null;
      result = simulator.startSuperOver();
    } else if (action === 'match-result') {
      activeAdminCommand = null;
      result = simulator.triggerMatchResult();
    } else if (action === 'toggle-pitch') {
      togglePitchBg();
    } else if (action === 'hide-dock') {
      toggleDockVisibility();
    } else if (action === 'open-admin') {
      openAdminPanel();
    }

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

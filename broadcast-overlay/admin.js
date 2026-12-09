/**
 * EZKORA Broadcast Ticker Admin Panel Controller
 *
 * Dual transport:
 * 1. Local same-origin BroadcastChannel('ezkora_overlay_' + matchId) + localStorage fallback
 *    for instant control in Chrome or OBS Custom Browser Dock without any backend.
 * 2. Optional remote POST ${api}/api/matches/${matchId}/command + GET .../state polling
 *    when api query param or /admin/:matchId same-origin is active.
 */

import { parseOverlayParams, normalizeAdminCommand } from './overlayLogic.js';

const params = parseOverlayParams(window.location);

const matchLabelEl = document.getElementById('admin-match-label');
const transportPillEl = document.getElementById('transport-pill');
const activeModePillEl = document.getElementById('active-mode-pill');
const openOverlayLinkEl = document.getElementById('open-overlay-link');
const previewScoreEl = document.getElementById('preview-score');
const previewSituationEl = document.getElementById('preview-situation');
const breakHeadlineEl = document.getElementById('break-headline');
const breakSubtextEl = document.getElementById('break-subtext');
const pushBreakBtnEl = document.getElementById('push-break-btn');
const feedbackEl = document.getElementById('command-feedback');
const opCards = Array.from(document.querySelectorAll('.op-card[data-mode]'));
const presetChips = Array.from(document.querySelectorAll('.preset-chip'));

const channelName = `ezkora_overlay_${params.matchId}`;
const cmdStorageKey = `ezkora_overlay_cmd_${params.matchId}`;
const demoStateStorageKey = `ezkora_overlay_state_${params.matchId}`;

const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;

if (matchLabelEl) {
  matchLabelEl.textContent = `Match: ${params.matchId}${params.api ? ` • API: ${params.api}` : ' • Demo / Local'}`;
}

if (transportPillEl) {
  transportPillEl.textContent = params.api && !params.isDemoMode ? 'LIVE + LOCAL SYNC' : 'LOCAL BROADCAST SYNC';
}

if (openOverlayLinkEl) {
  const targetHref =
    params.api && !params.isDemoMode
      ? `./index.html?matchId=${encodeURIComponent(params.matchId)}&api=${encodeURIComponent(params.api)}`
      : `./index.html?matchId=${encodeURIComponent(params.matchId)}&demo=1`;
  openOverlayLinkEl.setAttribute('href', targetHref);
}

function setSelectedModeUI(mode) {
  if (activeModePillEl) {
    activeModePillEl.textContent = `OVERLAY: ${mode}`;
  }
  opCards.forEach((card) => {
    card.classList.toggle('is-selected', card.getAttribute('data-mode') === mode);
  });
}

async function dispatchOverlayCommand(mode, extra = {}) {
  const command = normalizeAdminCommand({
    id: `cmd_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    mode,
    timestamp: Date.now(),
    ...extra,
  });
  if (!command) return;

  setSelectedModeUI(command.mode);

  // 1. Same-origin BroadcastChannel + localStorage fallback
  if (bc) {
    try {
      bc.postMessage(command);
    } catch (err) {}
  }
  try {
    localStorage.setItem(cmdStorageKey, JSON.stringify(command));
  } catch (err) {}

  let remoteStatus = 'Sent to local overlay';

  // 2. Remote backend POST if API is configured
  if (params.api && !params.isDemoMode) {
    try {
      const res = await fetch(
        `${params.api}/api/matches/${encodeURIComponent(params.matchId)}/command`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchId: params.matchId,
            command,
            updatedAt: Date.now(),
          }),
        }
      );
      remoteStatus = res.ok ? 'Synced to Live Overlay + Local' : `Local sent (API HTTP ${res.status})`;
    } catch (err) {
      remoteStatus = 'Local sent (API unreachable)';
    }
  }

  if (feedbackEl) {
    feedbackEl.textContent = `${command.mode} active • ${remoteStatus}`;
  }
}

opCards.forEach((card) => {
  card.addEventListener('click', () => {
    const mode = card.getAttribute('data-mode') || 'LIVE';
    dispatchOverlayCommand(mode);
  });
});

presetChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    if (breakHeadlineEl) breakHeadlineEl.value = chip.getAttribute('data-headline') || '';
    if (breakSubtextEl) breakSubtextEl.value = chip.getAttribute('data-subtext') || '';
  });
});

if (pushBreakBtnEl) {
  pushBreakBtnEl.addEventListener('click', () => {
    dispatchOverlayCommand('BREAK', {
      headline: breakHeadlineEl?.value || 'INNINGS BREAK',
      subtext: breakSubtextEl?.value || 'Play will resume shortly',
    });
  });
}

function updatePreviewFromPayload(payload) {
  if (!payload || !previewScoreEl || !previewSituationEl) return;
  const live = payload.liveState || payload;
  const teamA = live.teamA || payload.teamA || 'Team A';
  const teamB = live.teamB || payload.teamB || 'Team B';
  const batting = live.currentBattingTeam || teamA;
  const runs = live.totalRuns ?? 0;
  const wickets = live.totalWickets ?? 0;
  const overs = live.overs || `${live.currentOverNumber ?? 0}.${live.legalBalls ?? 0}`;

  previewScoreEl.textContent = `${teamA} vs ${teamB} • ${batting} ${runs}-${wickets} (${overs} Ov)`;
  previewSituationEl.textContent = payload.matchSituationText || `Status: ${payload.status || 'Live'}`;
}

async function pollPreview() {
  if (params.api && !params.isDemoMode) {
    try {
      const res = await fetch(
        `${params.api}/api/matches/${encodeURIComponent(params.matchId)}/state`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        updatePreviewFromPayload(data);
        if (data?.overlayCommand?.mode) {
          setSelectedModeUI(data.overlayCommand.mode);
        }
      }
    } catch (err) {}
    return;
  }

  try {
    const raw = localStorage.getItem(demoStateStorageKey);
    if (raw) {
      updatePreviewFromPayload(JSON.parse(raw));
    }
  } catch (err) {}
}

pollPreview();
setInterval(pollPreview, 2000);

/**
 * EZKORA Broadcast Sync Service
 *
 * Non-blocking snapshot replication to an external OBS / broadcast server with
 * a single-slot latest-snapshot offline retry queue per matchId.
 */

import AsyncStorageRaw from '@react-native-async-storage/async-storage';
import {
  DEFAULT_BROADCAST_API_URL,
  DEFAULT_OVERLAY_BASE_URL,
  BROADCAST_CONFIG_STORAGE_KEY,
  BROADCAST_API_URL_STORAGE_KEY,
  BROADCAST_OVERLAY_URL_STORAGE_KEY,
  BROADCAST_TEAM_COLORS_STORAGE_PREFIX,
  DEFAULT_TEAM_COLORS,
} from '../config/broadcastConfig.js';

const AsyncStorage = AsyncStorageRaw?.default || AsyncStorageRaw;

const REQUEST_TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 2500;

const normalizeBaseUrl = (url) => String(url || '').trim().replace(/\/+$/, '');

let cachedConfig = {
  apiBaseUrl: normalizeBaseUrl(DEFAULT_BROADCAST_API_URL),
  overlayBaseUrl: normalizeBaseUrl(DEFAULT_OVERLAY_BASE_URL),
};
let configLoaded = false;

// Per-match jersey color cache & broadcast sync state
const teamColorsCache = new Map(); // matchId -> { teamA, teamB }
const syncStatusMap = new Map(); // matchId -> { status, lastSyncedAt, lastError }
const statusSubscribers = new Map(); // matchId -> Set<Function>
const pendingSnapshots = new Map(); // matchId -> latest matchData
const inFlightMatches = new Set(); // matchId
const retryTimers = new Map(); // matchId -> timeoutId

const DEFAULT_STATUS = Object.freeze({
  status: 'idle',
  lastSyncedAt: null,
  lastError: null,
});

function setSyncStatus(matchId, nextStatus) {
  if (!matchId) return;
  const normalized = {
    status: nextStatus.status || 'idle',
    lastSyncedAt: nextStatus.lastSyncedAt ?? null,
    lastError: nextStatus.lastError ?? null,
  };
  syncStatusMap.set(matchId, normalized);
  const subs = statusSubscribers.get(matchId);
  if (subs && subs.size > 0) {
    subs.forEach((cb) => {
      try {
        cb({ ...normalized });
      } catch (err) {}
    });
  }
}

function clearRetryTimer(matchId) {
  const existingTimer = retryTimers.get(matchId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    retryTimers.delete(matchId);
  }
}

function scheduleRetry(matchId) {
  if (!matchId || retryTimers.has(matchId)) return;
  const timerId = setTimeout(() => {
    retryTimers.delete(matchId);
    if (inFlightMatches.has(matchId)) return;
    if (!pendingSnapshots.has(matchId)) return;
    const latest = pendingSnapshots.get(matchId);
    pendingSnapshots.delete(matchId);
    pushSnapshot(matchId, latest).catch(() => {});
  }, RETRY_DELAY_MS);
  retryTimers.set(matchId, timerId);
}

export async function getBroadcastConfig() {
  if (configLoaded) {
    return { ...cachedConfig };
  }
  try {
    const rawCombined = await AsyncStorage.getItem(BROADCAST_CONFIG_STORAGE_KEY);
    if (rawCombined) {
      const parsed = JSON.parse(rawCombined);
      cachedConfig = {
        apiBaseUrl: normalizeBaseUrl(parsed?.apiBaseUrl ?? DEFAULT_BROADCAST_API_URL),
        overlayBaseUrl: normalizeBaseUrl(parsed?.overlayBaseUrl ?? DEFAULT_OVERLAY_BASE_URL),
      };
    } else {
      const [rawApi, rawOverlay] = await Promise.all([
        AsyncStorage.getItem(BROADCAST_API_URL_STORAGE_KEY),
        AsyncStorage.getItem(BROADCAST_OVERLAY_URL_STORAGE_KEY),
      ]);
      cachedConfig = {
        apiBaseUrl: normalizeBaseUrl(rawApi ?? DEFAULT_BROADCAST_API_URL),
        overlayBaseUrl: normalizeBaseUrl(rawOverlay ?? DEFAULT_OVERLAY_BASE_URL),
      };
    }
  } catch (err) {
    cachedConfig = {
      apiBaseUrl: normalizeBaseUrl(DEFAULT_BROADCAST_API_URL),
      overlayBaseUrl: normalizeBaseUrl(DEFAULT_OVERLAY_BASE_URL),
    };
  }
  configLoaded = true;
  return { ...cachedConfig };
}

export async function setBroadcastConfig({ apiBaseUrl, overlayBaseUrl } = {}) {
  const current = await getBroadcastConfig();
  const nextConfig = {
    apiBaseUrl: apiBaseUrl !== undefined ? normalizeBaseUrl(apiBaseUrl) : current.apiBaseUrl,
    overlayBaseUrl: overlayBaseUrl !== undefined ? normalizeBaseUrl(overlayBaseUrl) : current.overlayBaseUrl,
  };
  cachedConfig = nextConfig;
  configLoaded = true;

  try {
    await Promise.all([
      AsyncStorage.setItem(BROADCAST_CONFIG_STORAGE_KEY, JSON.stringify(nextConfig)),
      AsyncStorage.setItem(BROADCAST_API_URL_STORAGE_KEY, nextConfig.apiBaseUrl),
      AsyncStorage.setItem(BROADCAST_OVERLAY_URL_STORAGE_KEY, nextConfig.overlayBaseUrl),
    ]);
  } catch (err) {}

  // Clear pending retry timers if endpoint configuration changed so manual saves can push immediately
  if (nextConfig.apiBaseUrl !== current.apiBaseUrl) {
    Array.from(retryTimers.keys()).forEach((mId) => clearRetryTimer(mId));
    if (!nextConfig.apiBaseUrl) {
      pendingSnapshots.clear();
      Array.from(syncStatusMap.keys()).forEach((mId) => {
        setSyncStatus(mId, { ...DEFAULT_STATUS });
      });
    }
  }

  return { ...nextConfig };
}

export async function getTeamColors(matchId) {
  if (!matchId) return { ...DEFAULT_TEAM_COLORS };
  if (teamColorsCache.has(matchId)) {
    return { ...teamColorsCache.get(matchId) };
  }
  try {
    const raw = await AsyncStorage.getItem(`${BROADCAST_TEAM_COLORS_STORAGE_PREFIX}${matchId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      const colors = {
        teamA: parsed?.teamA || DEFAULT_TEAM_COLORS.teamA,
        teamB: parsed?.teamB || DEFAULT_TEAM_COLORS.teamB,
      };
      teamColorsCache.set(matchId, colors);
      return { ...colors };
    }
  } catch (err) {}
  return { ...DEFAULT_TEAM_COLORS };
}

export async function setTeamColors(matchId, colors = {}) {
  const current = await getTeamColors(matchId);
  const nextColors = {
    teamA: colors.teamA || current.teamA || DEFAULT_TEAM_COLORS.teamA,
    teamB: colors.teamB || current.teamB || DEFAULT_TEAM_COLORS.teamB,
  };
  if (matchId) {
    teamColorsCache.set(matchId, nextColors);
    try {
      await AsyncStorage.setItem(
        `${BROADCAST_TEAM_COLORS_STORAGE_PREFIX}${matchId}`,
        JSON.stringify(nextColors)
      );
    } catch (err) {}
  }
  return { ...nextColors };
}

export function getOverlayUrl(matchId, configOverride = null) {
  if (!matchId) return '';
  const cfg = configOverride || cachedConfig;
  const base = normalizeBaseUrl(cfg?.overlayBaseUrl || cfg?.apiBaseUrl);
  if (!base) return '';
  return `${base}/overlay/${matchId}`;
}

export function getSyncStatus(matchId) {
  if (!matchId) return { ...DEFAULT_STATUS };
  return { ...(syncStatusMap.get(matchId) || DEFAULT_STATUS) };
}

export function subscribeSyncStatus(matchId, callback) {
  if (!matchId || typeof callback !== 'function') return () => {};
  if (!statusSubscribers.has(matchId)) {
    statusSubscribers.set(matchId, new Set());
  }
  const set = statusSubscribers.get(matchId);
  set.add(callback);

  try {
    callback(getSyncStatus(matchId));
  } catch (err) {}

  return () => {
    set.delete(callback);
    if (set.size === 0) {
      statusSubscribers.delete(matchId);
    }
  };
}

async function executePush(matchId, matchData, apiBaseUrl) {
  const endpoint = `${apiBaseUrl}/api/matches/${matchId}/state`;
  const storedColors = await getTeamColors(matchId);
  const teamColors =
    matchData?.teamColors ||
    matchData?.liveState?.teamColors ||
    storedColors;

  const venue = matchData?.venue || matchData?.liveState?.venue || '';
  const tossInfo =
    matchData?.tossInfo ||
    matchData?.liveState?.tossInfo ||
    (matchData?.tossWinner
      ? `${matchData.tossWinner} won the toss and elected to ${matchData.decision || 'Bat'}`
      : '');
  const tournamentName =
    matchData?.tournamentName || matchData?.liveState?.tournamentName || '';

  const enrichedLiveState = matchData?.liveState
    ? {
        ...matchData.liveState,
        teamColors,
        ...(venue ? { venue } : {}),
        ...(tossInfo ? { tossInfo } : {}),
        ...(tournamentName ? { tournamentName } : {}),
      }
    : matchData?.liveState;

  const payload = {
    matchId,
    updatedAt: Date.now(),
    deliverySequence: matchData?.liveState?.deliverySequence || 0,
    status: matchData?.status,
    scoreA: matchData?.scoreA,
    oversA: matchData?.oversA,
    scoreB: matchData?.scoreB,
    oversB: matchData?.oversB,
    matchSituationText: matchData?.matchSituationText,
    teamColors,
    venue,
    tossInfo,
    tournamentName,
    liveState: enrichedLiveState,
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

  inFlightMatches.add(matchId);
  const prevStatus = getSyncStatus(matchId);
  setSyncStatus(matchId, {
    status: 'syncing',
    lastSyncedAt: prevStatus.lastSyncedAt,
    lastError: null,
  });

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    });
    if (!response || !response.ok) {
      throw new Error(`Broadcast sync HTTP ${response ? response.status : 'error'}`);
    }

    inFlightMatches.delete(matchId);

    // If a newer snapshot arrived while in flight, immediately flush only the newest one
    if (pendingSnapshots.has(matchId)) {
      const newestSnapshot = pendingSnapshots.get(matchId);
      pendingSnapshots.delete(matchId);
      clearRetryTimer(matchId);
      await executePush(matchId, newestSnapshot, apiBaseUrl);
      return;
    }

    clearRetryTimer(matchId);
    setSyncStatus(matchId, {
      status: 'synced',
      lastSyncedAt: Date.now(),
      lastError: null,
    });
  } catch (err) {
    inFlightMatches.delete(matchId);
    // Keep any newer snapshot that arrived while in flight; otherwise store this failed one
    if (!pendingSnapshots.has(matchId)) {
      pendingSnapshots.set(matchId, matchData);
    }
    const latestPrev = getSyncStatus(matchId);
    setSyncStatus(matchId, {
      status: 'retrying',
      lastSyncedAt: latestPrev.lastSyncedAt,
      lastError: err?.message || 'Broadcast sync failed',
    });
    scheduleRetry(matchId);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function pushSnapshot(matchId, matchData) {
  if (!matchId) return;

  const cfg = await getBroadcastConfig();
  const apiBaseUrl = normalizeBaseUrl(cfg?.apiBaseUrl);

  if (!apiBaseUrl) {
    clearRetryTimer(matchId);
    pendingSnapshots.delete(matchId);
    setSyncStatus(matchId, { ...DEFAULT_STATUS });
    return;
  }

  // Single-slot queue: if a push is already in flight or a retry is pending,
  // overwrite with ONLY the newest snapshot and ensure a single retry timer.
  if (inFlightMatches.has(matchId) || retryTimers.has(matchId)) {
    pendingSnapshots.set(matchId, matchData);
    const prev = getSyncStatus(matchId);
    setSyncStatus(matchId, {
      status: 'retrying',
      lastSyncedAt: prev.lastSyncedAt,
      lastError: prev.lastError,
    });
    scheduleRetry(matchId);
    return;
  }

  await executePush(matchId, matchData, apiBaseUrl);
}

export const broadcastSyncService = {
  getBroadcastConfig,
  setBroadcastConfig,
  getTeamColors,
  setTeamColors,
  getOverlayUrl,
  pushSnapshot,
  subscribeSyncStatus,
  getSyncStatus,
};

export default broadcastSyncService;

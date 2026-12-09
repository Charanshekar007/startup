/**
 * EZKORA Broadcast Sync Configuration
 *
 * Defaults to empty strings (or EXPO_PUBLIC_* environment overrides) so local
 * scoring works offline out-of-the-box and the scorer can configure a laptop
 * or cloud broadcast server URL at runtime without rebuilding the app.
 */

export const DEFAULT_BROADCAST_API_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_BROADCAST_API_URL) || '';

export const DEFAULT_OVERLAY_BASE_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_OVERLAY_BASE_URL) || '';

export const BROADCAST_CONFIG_STORAGE_KEY = '@ezkora_broadcast_config_v1';
export const BROADCAST_API_URL_STORAGE_KEY = '@ezkora_broadcast_api_url_v1';
export const BROADCAST_OVERLAY_URL_STORAGE_KEY = '@ezkora_broadcast_overlay_url_v1';

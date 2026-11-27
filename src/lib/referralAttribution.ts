import { phase5Api } from './phase5Api';
import type { PublicReferrerCardDTO } from '../types/phase5';

const STORAGE_KEY = 'lunar_referral_attribution_v1';
const ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface StoredReferralAttribution {
  code: string;
  capturedAt: number;
  expiresAt: number;
  referrer: PublicReferrerCardDTO | null;
}

export function getStoredReferralAttribution(): StoredReferralAttribution | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredReferralAttribution;
    if (!parsed?.code || typeof parsed.expiresAt !== 'number') {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (Date.now() > parsed.expiresAt) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredReferralAttribution(
  code: string,
  referrer: PublicReferrerCardDTO | null,
  expiresAtIso?: string
): StoredReferralAttribution {
  const normalized = code.trim().toUpperCase();
  const expiresAt = expiresAtIso
    ? new Date(expiresAtIso).getTime()
    : Date.now() + ATTRIBUTION_TTL_MS;
  const payload: StoredReferralAttribution = {
    code: normalized,
    capturedAt: Date.now(),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + ATTRIBUTION_TTL_MS,
    referrer,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues; HttpOnly backend cookie still preserves attribution
  }
  return payload;
}

export function clearStoredReferralAttribution(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function captureAndTrackReferralCode(
  rawCode: string,
  landingPath?: string
): Promise<StoredReferralAttribution | null> {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized || normalized.length < 3) return null;

  try {
    const visit = await phase5Api.trackReferralVisit(normalized, landingPath);
    if (visit.valid) {
      return saveStoredReferralAttribution(visit.code, visit.referrer, visit.expiresAt);
    }
  } catch {
    // Fallback to resolve-only if rate limited or transient error
    try {
      const resolved = await phase5Api.resolveReferralCode(normalized);
      if (resolved.valid) {
        return saveStoredReferralAttribution(resolved.code, resolved.referrer);
      }
    } catch {
      return null;
    }
  }
  return null;
}

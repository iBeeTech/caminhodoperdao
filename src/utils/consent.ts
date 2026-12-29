export const CONSENT_STORAGE_KEY = "cpd_consent_v1";
export const CONSENT_CHANGE_EVENT = "cpd:consent-changed";

type ConsentState = {
  analytics: boolean;
  timestamp: string;
  version: number;
};

const CONSENT_VERSION = 1;

export const getConsentState = (): ConsentState | null => {
  if (typeof window === "undefined" || !window.localStorage) return null;

  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as ConsentState;
    if (typeof parsed?.analytics !== "boolean") return null;
    return parsed;
  } catch {
    return null;
  }
};

export const hasStoredConsent = (): boolean => {
  return getConsentState() !== null;
};

export const canTrackAnalytics = (): boolean => {
  return getConsentState()?.analytics === true;
};

/** Quem recusa (ou volta atrás) não fica com o identificador de estatística no aparelho. */
const removeAnalyticsData = (): void => {
  Object.keys(window.localStorage)
    .filter(key => key.startsWith("AMP_") || key === "anonymous_user_id")
    .forEach(key => window.localStorage.removeItem(key));
  const dominio = window.location.hostname.replace(/^www\./, "");
  document.cookie
    .split(";")
    .map(cookie => cookie.split("=")[0].trim())
    .filter(name => name.startsWith("AMP_"))
    .forEach(name => {
      document.cookie = `${name}=; Max-Age=0; path=/`;
      document.cookie = `${name}=; Max-Age=0; path=/; domain=.${dominio}`;
    });
};

export const saveConsent = (analytics: boolean): void => {
  if (typeof window === "undefined" || !window.localStorage) return;

  const state: ConsentState = {
    analytics,
    timestamp: new Date().toISOString(),
    version: CONSENT_VERSION,
  };

  window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(state));
  if (!analytics) removeAnalyticsData();
  window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
};

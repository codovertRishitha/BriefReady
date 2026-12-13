/**
 * Conservative maximum encoded URL length for Gmail Web Compose handoff.
 * Browsers and proxies safely handle URLs within ~2,000 characters.
 * When a full draft exceeds this threshold, the body is omitted (never silently truncated)
 * and the user is prompted to copy the complete body and paste it into Gmail.
 */
export const MAX_GMAIL_URL_LENGTH = 2000;

export const GMAIL_COMPOSE_BASE_URL = 'https://mail.google.com/mail/?view=cm&fs=1';

export interface GmailComposeBuildResult {
  url: string;
  bodyTooLong: boolean;
  fullUrlLength: number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

function dedupeEmails(emails: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of emails) {
    const clean = raw.trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Builds a properly encoded Gmail Web Compose URL.
 * Supports To, CC, BCC, subject, and body. Never silently truncates subject or body.
 */
export function buildGmailComposeUrl(params: {
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  maxLength?: number;
}): GmailComposeBuildResult {
  const threshold = params.maxLength ?? MAX_GMAIL_URL_LENGTH;

  // Enforce cross-category uniqueness: To takes precedence over CC, CC over BCC
  const toList = dedupeEmails(params.to ?? []);
  const toSet = new Set(toList);
  const ccList = dedupeEmails(params.cc ?? []).filter((e) => !toSet.has(e));
  const usedSet = new Set([...toList, ...ccList]);
  const bccList = dedupeEmails(params.bcc ?? []).filter((e) => !usedSet.has(e));

  const queryParts: string[] = ['view=cm', 'fs=1'];
  if (toList.length > 0) queryParts.push(`to=${encodeURIComponent(toList.join(','))}`);
  if (ccList.length > 0) queryParts.push(`cc=${encodeURIComponent(ccList.join(','))}`);
  if (bccList.length > 0) queryParts.push(`bcc=${encodeURIComponent(bccList.join(','))}`);
  if (params.subject) queryParts.push(`su=${encodeURIComponent(params.subject)}`);

  const baseUrl = `https://mail.google.com/mail/?${queryParts.join('&')}`;
  const fullUrl = params.body
    ? `${baseUrl}&body=${encodeURIComponent(params.body)}`
    : baseUrl;

  if (fullUrl.length > threshold && params.body) {
    return {
      url: baseUrl,
      bodyTooLong: true,
      fullUrlLength: fullUrl.length,
    };
  }

  return {
    url: fullUrl,
    bodyTooLong: false,
    fullUrlLength: fullUrl.length,
  };
}

export function formatFullEmailForClipboard(subject: string, body: string): string {
  return subject ? `Subject: ${subject}\n\n${body}` : body;
}

/**
 * Opens Gmail Web Compose in a new browser tab.
 * Returns `false` if the browser blocked the popup or failed to open the tab.
 */
export function openGmailComposeWindow(url: string): boolean {
  try {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    return Boolean(win);
  } catch {
    return false;
  }
}

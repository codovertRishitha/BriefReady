export const MAX_MAILTO_URI_LENGTH = 1900;

export interface MailtoBuildResult {
  uri: string;
  tooLong: boolean;
}

/**
 * Builds a properly encoded mailto: URI for opening the user's configured email client.
 * Never claims an email was sent. Leaves recipient empty unless explicitly entered.
 */
export function buildMailtoUri(params: {
  subject: string;
  body: string;
  recipient?: string;
}): MailtoBuildResult {
  const recipient = (params.recipient || '').trim();
  const encodedRecipient = recipient ? encodeURIComponent(recipient) : '';
  const query = `subject=${encodeURIComponent(params.subject)}&body=${encodeURIComponent(
    params.body
  )}`;
  const uri = `mailto:${encodedRecipient}?${query}`;
  return {
    uri,
    tooLong: uri.length > MAX_MAILTO_URI_LENGTH,
  };
}

export function formatEmailForClipboard(subject: string, body: string): string {
  return `Subject: ${subject}\n\n${body}`;
}

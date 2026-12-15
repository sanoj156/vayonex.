import { getAccessToken } from './firebaseAuth';
import { EmailMessage } from '../types';

export async function fetchRecentEmails(maxResults: number = 10): Promise<EmailMessage[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated with Google');

  const listUrl = `https://www.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!listRes.ok) {
    const errorText = await listRes.text();
    throw new Error(`Gmail API error: ${listRes.status} - ${errorText}`);
  }

  const listData = await listRes.json();
  const messagesList = listData.messages || [];

  const emails: EmailMessage[] = [];

  for (const item of messagesList.slice(0, maxResults)) {
    try {
      const msgUrl = `https://www.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`;
      const msgRes = await fetch(msgUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!msgRes.ok) continue;

      const data = await msgRes.json();
      const headers = data.payload?.headers || [];

      const getHeader = (name: string) => {
        const h = headers.find((x: any) => x.name.toLowerCase() === name.toLowerCase());
        return h ? h.value : '';
      };

      const subject = getHeader('Subject') || '(No Subject)';
      const from = getHeader('From') || 'Unknown Sender';
      const to = getHeader('To') || '';
      const date = getHeader('Date') || '';
      const isUnread = (data.labelIds || []).includes('UNREAD');

      // Extract body text snippet
      let bodyText = data.snippet || '';
      if (data.payload?.parts) {
        const textPart = data.payload.parts.find((p: any) => p.mimeType === 'text/plain');
        if (textPart?.body?.data) {
          try {
            bodyText = decodeURIComponent(
              escape(atob(textPart.body.data.replace(/-/g, '+').replace(/_/g, '/')))
            );
          } catch {
            bodyText = data.snippet || '';
          }
        }
      }

      emails.push({
        id: data.id,
        threadId: data.threadId,
        snippet: data.snippet || '',
        subject,
        from,
        to,
        date,
        bodyText,
        isUnread,
      });
    } catch (err) {
      console.warn('Failed to parse email message:', err);
    }
  }

  return emails;
}

export async function sendEmail(emailData: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ id: string }> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated with Google');

  // Construct RFC 2822 email format
  const rawEmail = [
    `To: ${emailData.to}`,
    `Subject: =?utf-8?B?${btoa(unescape(encodeURIComponent(emailData.subject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(unescape(encodeURIComponent(emailData.body))),
  ].join('\r\n');

  // Convert to base64url encoding
  const base64Url = btoa(unescape(encodeURIComponent(rawEmail)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const sendUrl = 'https://www.googleapis.com/gmail/v1/users/me/messages/send';
  const response = await fetch(sendUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: base64Url }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to send email: ${response.status} - ${errorText}`);
  }

  return response.json();
}

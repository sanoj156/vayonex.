import { getAccessToken } from './firebaseAuth';
import { CalendarEvent } from '../types';

export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated with Google');

  const now = new Date().toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    now
  )}&singleEvents=true&orderBy=startTime&maxResults=20`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google Calendar API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return (data.items || []).map((item: any) => ({
    id: item.id,
    summary: item.summary || '(Untitled Event)',
    description: item.description || '',
    start: item.start || {},
    end: item.end || {},
    location: item.location || '',
  }));
}

export async function createCalendarEvent(eventData: {
  summary: string;
  description?: string;
  startDateTime: string;
  endDateTime: string;
  location?: string;
}): Promise<CalendarEvent> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated with Google');

  const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  const body = {
    summary: eventData.summary,
    description: eventData.description || 'Scheduled via J.A.R.V.I.S. Command Core',
    location: eventData.location,
    start: {
      dateTime: new Date(eventData.startDateTime).toISOString(),
    },
    end: {
      dateTime: new Date(eventData.endDateTime).toISOString(),
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to create calendar event: ${response.status} - ${errorText}`);
  }

  const created = await response.json();
  return {
    id: created.id,
    summary: created.summary,
    description: created.description,
    start: created.start,
    end: created.end,
    location: created.location,
  };
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated with Google');

  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;

  const response = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok && response.status !== 204) {
    const errorText = await response.text();
    throw new Error(`Failed to delete calendar event: ${response.status} - ${errorText}`);
  }
}

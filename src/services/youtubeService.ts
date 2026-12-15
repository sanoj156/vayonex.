export interface YouTubeTrack {
  id: string;
  title: string;
  channelTitle?: string;
  thumbnailUrl?: string;
  duration?: string;
  category?: string;
}

export interface YouTubePlaylist {
  id: string;
  title: string;
  itemCount: number;
  thumbnailUrl?: string;
}

/**
 * Search YouTube using backend resolver to guarantee real video ID and metadata
 */
export async function searchYouTubeTrack(query: string): Promise<YouTubeTrack | null> {
  try {
    const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    if (data.videoId) {
      return {
        id: data.videoId,
        title: data.title || query,
        channelTitle: data.channelTitle || 'YouTube Music',
        thumbnailUrl: data.thumbnailUrl || `https://i.ytimg.com/vi/${data.videoId}/hqdefault.jpg`,
        duration: data.duration || '3:45',
        category: 'Search Result',
      };
    }
  } catch (err) {
    console.warn('YouTube search fallback:', err);
  }
  return null;
}

/**
 * Fetch authenticated user's YouTube & YouTube Music Playlists
 */
export async function getUserPlaylists(accessToken: string): Promise<YouTubePlaylist[]> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=25',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) {
      console.warn('Could not fetch user playlists:', res.statusText);
      return [];
    }

    const data = await res.json();
    if (!data.items) return [];

    return data.items.map((item: any) => ({
      id: item.id,
      title: item.snippet?.title || 'Untitled Playlist',
      itemCount: item.contentDetails?.itemCount || 0,
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        '',
    }));
  } catch (err) {
    console.error('Error fetching user playlists:', err);
    return [];
  }
}

/**
 * Fetch items from a specific user playlist
 */
export async function getPlaylistTracks(playlistId: string, accessToken: string): Promise<YouTubeTrack[]> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${playlistId}&maxResults=25`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) return [];
    const data = await res.json();
    if (!data.items) return [];

    return data.items
      .map((item: any) => {
        const vidId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
        if (!vidId) return null;
        return {
          id: vidId,
          title: item.snippet?.title || 'Track',
          channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'Artist',
          thumbnailUrl:
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
          category: 'User Playlist',
        };
      })
      .filter(Boolean) as YouTubeTrack[];
  } catch (err) {
    console.error('Error fetching playlist items:', err);
    return [];
  }
}

/**
 * Fetch user's liked music / videos
 */
export async function getLikedTracks(accessToken: string): Promise<YouTubeTrack[]> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&myRating=like&maxResults=25',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) return [];
    const data = await res.json();
    if (!data.items) return [];

    return data.items.map((item: any) => ({
      id: item.id,
      title: item.snippet?.title || 'Liked Track',
      channelTitle: item.snippet?.channelTitle || 'Artist',
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      category: 'Liked Music',
    }));
  } catch (err) {
    console.error('Error fetching liked tracks:', err);
    return [];
  }
}

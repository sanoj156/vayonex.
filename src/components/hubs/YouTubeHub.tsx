import React, { useState, useEffect, useRef } from 'react';
import {
  Youtube,
  Search,
  Play,
  Pause,
  ExternalLink,
  Radio,
  Disc,
  Music,
  ListMusic,
  Heart,
  Sparkles,
  Volume2,
  RefreshCw,
  LogIn,
  CheckCircle2,
} from 'lucide-react';
import { audioFx } from '../../services/audioFx';
import {
  searchYouTubeTrack,
  getUserPlaylists,
  getPlaylistTracks,
  getLikedTracks,
  YouTubeTrack,
  YouTubePlaylist,
} from '../../services/youtubeService';
import { auth, getAccessToken, googleSignIn } from '../../services/firebaseAuth';
import { logUserSearchQuery } from '../../services/firestoreDb';

interface YouTubeHubProps {
  initialQuery?: string;
  onVoiceCommandHint?: (hint: string) => void;
  onTrackChanged?: (title: string, videoId: string) => void;
}

export const YouTubeHub: React.FC<YouTubeHubProps> = ({
  initialQuery = '',
  onVoiceCommandHint,
  onTrackChanged,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [activeVideoId, setActiveVideoId] = useState('pAgnJDJN4VA'); // AC/DC Back in Black
  const [activeTitle, setActiveTitle] = useState('AC/DC - Back in Black (Stark Industries Workshop Anthem)');
  const [activeChannel, setActiveChannel] = useState('AC/DC Official');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isLoadingSearch, setIsLoadingSearch] = useState(false);
  const [activeTab, setActiveTab] = useState<'presets' | 'userPlaylists' | 'liked'>('presets');

  // User Google / YouTube Music Auth & Playlists
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userPlaylists, setUserPlaylists] = useState<YouTubePlaylist[]>([]);
  const [playlistTracks, setPlaylistTracks] = useState<YouTubeTrack[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [likedTracks, setLikedTracks] = useState<YouTubeTrack[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);

  // Check auth and load YouTube Music playlists if token is available
  useEffect(() => {
    getAccessToken().then((token) => {
      if (token) {
        setAccessToken(token);
        loadUserData(token);
      }
    });
  }, []);

  const loadUserData = async (token: string) => {
    setIsLoadingLibrary(true);
    try {
      const [playlists, liked] = await Promise.all([
        getUserPlaylists(token),
        getLikedTracks(token),
      ]);
      setUserPlaylists(playlists);
      setLikedTracks(liked);
    } catch (err) {
      console.warn('Error loading user YouTube data:', err);
    } finally {
      setIsLoadingLibrary(false);
    }
  };

  const handleConnectGoogle = async () => {
    try {
      audioFx.playClick();
      const res = await googleSignIn();
      if (res?.accessToken) {
        setAccessToken(res.accessToken);
        loadUserData(res.accessToken);
        audioFx.playAcknowledge();
      }
    } catch (err) {
      console.error('Failed to sign in for YouTube Music:', err);
    }
  };

  const curatedPlaylists: YouTubeTrack[] = [
    {
      id: 'pAgnJDJN4VA',
      title: 'AC/DC - Back in Black (Official Video)',
      channelTitle: 'AC/DC',
      category: 'Stark Anthem',
      duration: '4:15',
    },
    {
      id: 'xRQnJyP77tY',
      title: 'AC/DC - Shoot to Thrill (Iron Man 2 Live)',
      channelTitle: 'AC/DC',
      category: 'Flight Protocol',
      duration: '5:24',
    },
    {
      id: 'sYflkZ7iTjM',
      title: 'Iron Man Theme - Ramin Djawadi (Driving with the Top Down)',
      channelTitle: 'Ramin Djawadi',
      category: 'Original Score',
      duration: '3:10',
    },
    {
      id: 'BddP6PYo2gs',
      title: 'Kesariya - Brahmāstra | Arijit Singh',
      channelTitle: 'Sony Music India',
      category: 'Bollywood Anthem',
      duration: '4:28',
    },
    {
      id: '7wtfhZwyrcc',
      title: 'Imagine Dragons - Believer (Official Music Video)',
      channelTitle: 'Imagine Dragons',
      category: 'High Energy',
      duration: '3:36',
    },
    {
      id: 'yRWdchy43zY',
      title: 'Kokaina / Lara Lappa - BADSHAH (Trending Hit)',
      channelTitle: 'Badshah Official',
      category: 'Desi Trending Hit',
      duration: '3:15',
    },
    {
      id: 'ThUgphLRGJ0',
      title: 'Soulmate - Badshah & Arijit Singh',
      channelTitle: 'Badshah Official',
      category: 'Bollywood Trending',
      duration: '3:50',
    },
    {
      id: '6qF_fzET46Q',
      title: 'Tony Stark Lab & Arc Reactor Ambience with Hologram Hum',
      channelTitle: 'Marvel Soundtracks',
      category: 'Lab Focus',
      duration: '3:00:00',
    },
  ];

  // Resolve and auto-play track whenever initialQuery changes
  const lastResolvedQueryRef = useRef<string>('');

  const playSong = (videoId: string, title: string, channel: string = 'YouTube Music') => {
    audioFx.playAcknowledge();
    setActiveVideoId(videoId);
    setActiveTitle(title);
    setActiveChannel(channel);
    setIsPlaying(true);
    if (onTrackChanged) {
      onTrackChanged(title, videoId);
    }
  };

  const executeSongSearch = async (queryToSearch: string) => {
    const trimmed = queryToSearch.trim();
    if (!trimmed) return;
    void logUserSearchQuery(auth.currentUser, trimmed, 'youtube');

    setIsLoadingSearch(true);
    try {
      // 1. Check local curated matches first
      const lower = trimmed.toLowerCase();
      const localMatch = curatedPlaylists.find(
        (p) =>
          p.title.toLowerCase().includes(lower) ||
          p.category?.toLowerCase().includes(lower) ||
          p.channelTitle?.toLowerCase().includes(lower)
      );

      if (localMatch) {
        playSong(localMatch.id, localMatch.title, localMatch.channelTitle);
        setIsLoadingSearch(false);
        return;
      }

      // 2. Fetch real video ID & metadata from YouTube resolver API
      const result = await searchYouTubeTrack(trimmed);
      if (result && result.id) {
        playSong(result.id, result.title, result.channelTitle || 'YouTube Artist');
      } else {
        // Fallback: embed search query list which auto-resolves in YouTube iframe
        setActiveVideoId(`search?listType=search&list=${encodeURIComponent(trimmed)}`);
        setActiveTitle(`Playing: ${trimmed}`);
        setActiveChannel('YouTube Top Result');
        setIsPlaying(true);
      }
    } catch (err) {
      console.error('Song resolution failed:', err);
    } finally {
      setIsLoadingSearch(false);
    }
  };

  useEffect(() => {
    if (initialQuery && initialQuery !== lastResolvedQueryRef.current) {
      lastResolvedQueryRef.current = initialQuery;
      setSearchQuery(initialQuery);
      executeSongSearch(initialQuery);
    }
  }, [initialQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    executeSongSearch(searchQuery);
  };

  const handleSelectPlaylist = async (playlist: YouTubePlaylist) => {
    if (!accessToken) return;
    setSelectedPlaylistId(playlist.id);
    audioFx.playClick();
    setIsLoadingLibrary(true);
    try {
      const tracks = await getPlaylistTracks(playlist.id, accessToken);
      setPlaylistTracks(tracks);
      if (tracks.length > 0) {
        playSong(tracks[0].id, tracks[0].title, tracks[0].channelTitle);
      }
    } finally {
      setIsLoadingLibrary(false);
    }
  };

  // Build real embed URL with autoplay enabled
  const embedUrl = activeVideoId.startsWith('search?')
    ? `https://www.youtube.com/embed?${activeVideoId.replace('search?', '')}&autoplay=1&enablejsapi=1&rel=0`
    : `https://www.youtube.com/embed/${activeVideoId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1`;

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="p-4 rounded-xl bg-slate-900/90 border border-red-500/30 flex flex-wrap items-center justify-between gap-4 shadow-[0_0_20px_rgba(239,68,68,0.15)]">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-red-600/20 border border-red-500/40 text-red-400">
            <Youtube className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono-tech text-red-400 uppercase tracking-widest">
                REAL AUDIO-VISUAL RELAY
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-mono-tech flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                AUTOPLAY ACTIVE
              </span>
            </div>
            <div className="font-hud text-lg text-slate-100 uppercase tracking-wider font-semibold">
              YouTube & YouTube Music Neural Player
            </div>
          </div>
        </div>

        {/* User Permission & Google Connection Status */}
        <div className="flex items-center gap-2">
          {accessToken ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs font-mono-tech text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>YT Music Access: Permitted</span>
            </div>
          ) : (
            <button
              onClick={handleConnectGoogle}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-600/30 hover:bg-red-600/50 border border-red-500/50 text-xs font-mono-tech text-red-200 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5 text-red-400" />
              <span>Allow YouTube Music Access</span>
            </button>
          )}

          <a
            href="https://music.youtube.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono-tech uppercase bg-slate-800 hover:bg-slate-700 text-red-400 border border-red-500/30 rounded-lg transition-colors"
          >
            <span>YT Music Web</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Instant Search Bar */}
      <form onSubmit={handleSearchSubmit} className="relative">
        <div className="relative flex items-center">
          <Search className="absolute left-4 w-5 h-5 text-red-400" />
          <input
            type="text"
            placeholder="Search any song, artist, or playlist (e.g., 'Kesariya', 'Arijit Singh', 'AC/DC')..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-32 py-3.5 bg-slate-900/90 border border-red-500/30 rounded-lg text-slate-100 placeholder-slate-500 font-sans focus:outline-none focus:border-red-400 text-base"
          />
          <button
            type="submit"
            disabled={isLoadingSearch}
            className="absolute right-2 px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-hud text-xs uppercase font-bold rounded transition-all flex items-center gap-1.5"
          >
            {isLoadingSearch ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{isLoadingSearch ? 'Locating...' : 'Play Song'}</span>
          </button>
        </div>
      </form>

      {/* Main Grid: Player + Music Library */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Embedded Screen & Player Control */}
        <div className="lg:col-span-2 space-y-4">
          <div className="relative aspect-video rounded-xl overflow-hidden border border-cyan-500/40 bg-black shadow-[0_0_35px_rgba(0,0,0,0.9)]">
            <iframe
              key={activeVideoId}
              src={embedUrl}
              title={activeTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>

          {/* Now Playing Banner with Equalizer */}
          <div className="p-4 bg-slate-900/90 rounded-xl border border-cyan-500/30 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative flex items-center justify-center w-10 h-10 rounded-lg bg-cyan-950/80 border border-cyan-500/50">
                <Disc className="w-5 h-5 text-cyan-400 animate-spin" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-mono-tech text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                  <span>NOW PLAYING AUDIO STREAM</span>
                  {/* Equalizer animation */}
                  <span className="flex items-end gap-0.5 h-3">
                    <span className="w-1 bg-cyan-400 h-2 animate-bounce" />
                    <span className="w-1 bg-red-400 h-3 animate-bounce delay-75" />
                    <span className="w-1 bg-amber-400 h-1.5 animate-bounce delay-150" />
                  </span>
                </div>
                <div className="text-sm font-hud text-slate-100 font-bold truncate">
                  {activeTitle}
                </div>
                <div className="text-xs text-slate-400 font-mono-tech truncate">
                  Channel: {activeChannel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <a
                href={
                  activeVideoId.startsWith('search?')
                    ? 'https://www.youtube.com'
                    : `https://www.youtube.com/watch?v=${activeVideoId}`
                }
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono-tech text-cyan-300 border border-cyan-500/30 flex items-center gap-1.5 transition-colors"
              >
                <span>Full Video</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Right: Music Library & Playlists */}
        <div className="space-y-4">
          {/* Library Tab Switcher */}
          <div className="flex rounded-lg bg-slate-950/80 p-1 border border-cyan-500/30">
            <button
              onClick={() => {
                audioFx.playClick();
                setActiveTab('presets');
              }}
              className={`flex-1 py-1.5 text-xs font-mono-tech uppercase tracking-wider rounded transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'presets'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Stark Hits</span>
            </button>

            <button
              onClick={() => {
                audioFx.playClick();
                setActiveTab('userPlaylists');
              }}
              className={`flex-1 py-1.5 text-xs font-mono-tech uppercase tracking-wider rounded transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'userPlaylists'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>YT Playlists</span>
            </button>

            <button
              onClick={() => {
                audioFx.playClick();
                setActiveTab('liked');
              }}
              className={`flex-1 py-1.5 text-xs font-mono-tech uppercase tracking-wider rounded transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'liked'
                  ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              <span>Liked ({likedTracks.length})</span>
            </button>
          </div>

          {/* Tab 1: Stark Curated Presets */}
          {activeTab === 'presets' && (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {curatedPlaylists.map((track) => {
                const isCurrent = activeVideoId === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => playSong(track.id, track.title, track.channelTitle)}
                    className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between group ${
                      isCurrent
                        ? 'bg-red-950/40 border-red-500 text-red-200 shadow-[0_0_15px_rgba(239,68,68,0.2)]'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-red-500/50 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`p-2 rounded-full ${
                          isCurrent ? 'bg-red-500 text-white animate-pulse' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate group-hover:text-red-300">
                          {track.title}
                        </div>
                        <div className="text-[10px] font-mono-tech text-slate-400">
                          {track.category} // {track.channelTitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-tech text-slate-500">{track.duration}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: User YouTube Playlists */}
          {activeTab === 'userPlaylists' && (
            <div className="space-y-3">
              {!accessToken ? (
                <div className="p-6 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
                  <ListMusic className="w-8 h-8 text-red-400 mx-auto" />
                  <div className="text-xs text-slate-300 font-hud">
                    Allow YouTube Music Access to load your personal playlists
                  </div>
                  <button
                    onClick={handleConnectGoogle}
                    className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-hud text-xs uppercase font-bold"
                  >
                    Connect Music Account
                  </button>
                </div>
              ) : isLoadingLibrary ? (
                <div className="p-8 text-center text-xs font-mono-tech text-cyan-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Loading your YouTube Music playlists...</span>
                </div>
              ) : userPlaylists.length === 0 ? (
                <div className="p-4 text-center text-xs font-mono-tech text-slate-400">
                  No playlists found on your account. Create one on YouTube Music to access it here!
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {userPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => handleSelectPlaylist(pl)}
                      className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-red-500/50 hover:bg-slate-800/80 cursor-pointer flex items-center justify-between group transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {pl.thumbnailUrl ? (
                          <img
                            src={pl.thumbnailUrl}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded object-cover border border-slate-700"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-red-950/60 flex items-center justify-center text-red-400">
                            <Music className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-200 truncate group-hover:text-red-300">
                            {pl.title}
                          </div>
                          <div className="text-[10px] font-mono-tech text-slate-500">
                            {pl.itemCount} Tracks
                          </div>
                        </div>
                      </div>
                      <Play className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-400" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Liked Music Tracks */}
          {activeTab === 'liked' && (
            <div className="space-y-3">
              {!accessToken ? (
                <div className="p-6 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
                  <Heart className="w-8 h-8 text-pink-400 mx-auto" />
                  <div className="text-xs text-slate-300 font-hud">
                    Sign in to sync your YouTube Music liked songs
                  </div>
                  <button
                    onClick={handleConnectGoogle}
                    className="px-4 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white font-hud text-xs uppercase font-bold"
                  >
                    Connect Account
                  </button>
                </div>
              ) : isLoadingLibrary ? (
                <div className="p-8 text-center text-xs font-mono-tech text-cyan-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Fetching your liked songs...</span>
                </div>
              ) : likedTracks.length === 0 ? (
                <div className="p-4 text-center text-xs font-mono-tech text-slate-400">
                  No liked music found on your account.
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {likedTracks.map((track) => (
                    <div
                      key={track.id}
                      onClick={() => playSong(track.id, track.title, track.channelTitle)}
                      className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-pink-500/50 hover:bg-slate-800/80 cursor-pointer flex items-center justify-between group transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-full bg-pink-500/20 text-pink-400 group-hover:bg-pink-500 group-hover:text-white transition-colors">
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-200 truncate group-hover:text-pink-300">
                            {track.title}
                          </div>
                          <div className="text-[10px] font-mono-tech text-slate-500 truncate">
                            {track.channelTitle}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Voice Prompt Suggestions */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-950/60 rounded-xl border border-cyan-500/20 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase font-semibold">Voice Playback Directives:</span>
          <div className="flex flex-wrap gap-2">
            {[
              'Vayonex, play Kesariya song',
              'Vayonex, play Believer',
              'Vayonex, play AC/DC on YouTube',
              'Vayonex, play trending music hits',
            ].map((cmd, i) => (
              <button
                key={i}
                onClick={() => onVoiceCommandHint(cmd)}
                className="px-2.5 py-1 rounded-md bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/30 transition-colors"
              >
                "{cmd}"
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

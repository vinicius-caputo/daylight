export interface Task {
  id: string;
  title: string;
  due: string;
  completed: boolean;
  createdAt: number;
}
export interface Settings {
  fullscreen: boolean;
  ambientArtwork: boolean;
  backgroundBlur: number;
  progressEnabled: boolean;
}
export type Service = "spotify" | "discord";
export interface Media {
  title: string;
  artist: string;
  album: string;
  artwork: string | null;
  playing: boolean;
  source: "web" | "system";
  canPlayPause: boolean;
  canNext: boolean;
  canPrevious: boolean;
}
export interface VoiceMember {
  id: string;
  name: string;
  avatar: string | null;
  speaking: boolean;
  muted: boolean;
  deafened: boolean;
}
export interface Voice {
  channel: string;
  members: VoiceMember[];
}
export interface DiscordAudio {
  microphoneMuted: boolean | null;
  deafened: boolean | null;
  canToggleMicrophone: boolean;
  canToggleAudio: boolean;
}
export interface DiscordNotifications {
  unreadDirectMessages: boolean;
}
export interface ServiceState {
  created: boolean;
  loading: boolean;
  loaded: boolean;
  title: string;
  audible: boolean;
  error: string | null;
  media: Media | null;
  mediaStatus: string;
  voice: Voice | null;
  audio: DiscordAudio | null;
  notifications: DiscordNotifications | null;
}
export interface Services {
  active: Service | null;
  spotify: ServiceState;
  discord: ServiceState;
}
const emptyService: ServiceState = {
  created: false,
  loading: false,
  loaded: false,
  title: "",
  audible: false,
  error: null,
  media: null,
  mediaStatus: "",
  voice: null,
  audio: null,
  notifications: null,
};
export const emptyServices: Services = {
  active: null,
  spotify: { ...emptyService },
  discord: { ...emptyService },
};

export interface Timeline {
  title: string;
  artist: string;
  source: "web" | "system";
  positionMs: number;
  durationMs: number;
  capturedAtMs: number;
  playing: boolean;
  rate: number;
}

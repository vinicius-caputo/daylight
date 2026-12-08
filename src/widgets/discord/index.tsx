import {
  ChevronRight,
  Headphones,
  HeadphoneOff,
  Mic,
  MicOff,
  Settings as SettingsIcon,
} from "lucide-react";
import { BrandIcon } from "../../BrandIcon";
import { VoiceAvatar } from "../../VoiceAvatar";
import { IconButton } from "../../IconButton";
import { isDesktop } from "../../bridge";
import { useWidgetHost, type WidgetDefinition } from "../host";
function DiscordWidget() {
  const {
    services,
    busy,
    gameMode,
    run,
    openService,
    discordControl,
    openDiscordDevices,
  } = useWidgetHost();
  const voice = services.discord.voice,
    discordAudio = services.discord.audio;
  const micOff =
    discordAudio?.microphoneMuted === true || discordAudio?.deafened === true;
  const audioOff = discordAudio?.deafened === true;

  return (
    <section className="glass service-card discord-card" aria-label="Discord">
      <div className="discord-heading">
        <button
          className="service-heading service-open"
          data-widget-title
          title="Hold to change widget"
          aria-label="Open Discord"
          onClick={() => void run(() => openService("discord"))}
        >
          <span className="service-icon discord-icon">
            <BrandIcon service="discord" size={29} />
            {services.discord.notifications?.unreadDirectMessages && (
              <span
                className="discord-unread-indicator"
                role="img"
                aria-label="Unread direct messages"
                title="Unread direct messages"
              />
            )}
          </span>
          <strong className="widget-title-text">Discord</strong>
        </button>
        <div className="discord-audio-controls" aria-label="Your Discord audio">
          <IconButton
            label="Discord audio devices"
            disabled={!isDesktop || busy || gameMode}
            onClick={openDiscordDevices}
          >
            <SettingsIcon size={20} />
          </IconButton>

          <IconButton
            label={
              discordAudio?.microphoneMuted == null
                ? "Discord microphone unavailable"
                : micOff
                  ? "Unmute Discord microphone"
                  : "Mute Discord microphone"
            }
            pressed={discordAudio?.microphoneMuted != null ? micOff : undefined}
            disabled={!isDesktop || busy || !discordAudio?.canToggleMicrophone}
            onClick={() => void discordControl("toggle_microphone")}
          >
            {micOff ? <MicOff size={21} /> : <Mic size={21} />}
          </IconButton>
          <IconButton
            label={
              discordAudio?.deafened == null
                ? "Discord audio unavailable"
                : audioOff
                  ? "Undeafen Discord"
                  : "Deafen Discord"
            }
            pressed={discordAudio?.deafened ?? undefined}
            disabled={!isDesktop || busy || !discordAudio?.canToggleAudio}
            onClick={() => void discordControl("toggle_audio")}
          >
            {audioOff ? <HeadphoneOff size={21} /> : <Headphones size={21} />}
          </IconButton>
        </div>
      </div>
      <button
        className="channel-heading service-open"
        aria-label="Expand Discord"
        onClick={() => void run(() => openService("discord"))}
      >
        <h3>{voice?.channel || "Open your voice channel"}</h3>
        {voice && (
          <span>
            {voice.members.length}{" "}
            {voice.members.length === 1 ? "person" : "people"}
          </span>
        )}
      </button>
      {voice?.members.length ? (
        <div className="voice-members">
          {voice.members.map((member) => (
            <div
              key={member.id}
              className={`voice-member ${member.speaking ? "speaking" : ""}`}
            >
              <VoiceAvatar avatar={member.avatar} name={member.name} />
              <span className="voice-name">{member.name}</span>
              {member.muted && (
                <span
                  className="member-audio-state"
                  role="img"
                  aria-label={`${member.name}: microphone muted`}
                  title="Microphone muted"
                >
                  <MicOff size={17} />
                </span>
              )}
              {member.deafened && (
                <span
                  className="member-audio-state"
                  role="img"
                  aria-label={`${member.name}: deafened`}
                  title="Deafened"
                >
                  <HeadphoneOff size={17} />
                </span>
              )}
              {member.speaking && (
                <span
                  className="speaking-indicator"
                  aria-label={`${member.name} is speaking`}
                >
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <button
          className="voice-empty service-open"
          onClick={() => void run(() => openService("discord"))}
        >
          {services.discord.loaded
            ? "Join a Discord voice channel to see participants"
            : "Sign in to Discord"}
          <ChevronRight size={20} />
        </button>
      )}
    </section>
  );
}
export default {
  id: "discord",
  name: "Discord",
  description: "Voice participants and audio controls",
  icon: Headphones,
  Component: DiscordWidget,
  expansion: "discord",
} satisfies WidgetDefinition;

import { memo, useState } from "react";

type AvatarProps = { avatar: string | null; name: string };

function AvatarContent({ avatar, name }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  return avatar && !failed ? (
    <img
      src={avatar}
      alt={`Avatar for ${name}`}
      decoding="async"
      onError={() => setFailed(true)}
    />
  ) : (
    name.slice(0, 2).toUpperCase()
  );
}

export const VoiceAvatar = memo(function VoiceAvatar({
  avatar,
  name,
}: AvatarProps) {
  return (
    <span className="voice-avatar">
      {/* A new URL gets fresh state in the same commit. A passive effect must
          not reset a load error that already happened for the new image. */}
      <AvatarContent key={avatar} avatar={avatar} name={name} />
    </span>
  );
});

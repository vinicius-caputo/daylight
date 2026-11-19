import { memo, useEffect, useState } from "react";
export const VoiceAvatar = memo(function VoiceAvatar({
  avatar,
  name,
}: {
  avatar: string | null;
  name: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatar]);
  return (
    <span className="voice-avatar">
      {avatar && !failed ? (
        <img
          src={avatar}
          alt={`Avatar for ${name}`}
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
});

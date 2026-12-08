import { useEffect, useState } from "react";
import {
  imageKind,
  taskTitleParts,
  type TagConfig,
  type TagIcon,
} from "./dashboard";
function TagImage({
  icon,
  raw,
  localImages,
}: {
  icon: TagIcon;
  raw: string;
  localImages: Record<string, string>;
}) {
  const src =
    imageKind(icon.image) === "local" ? localImages[icon.image] : icon.image;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <>{raw}</>;
  return (
    <img
      className="task-tag-icon"
      src={src}
      alt={icon.label || raw}
      title={raw}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
export function TaskTitle({
  title,
  tags,
  localImages,
}: {
  title: string;
  tags: TagConfig;
  localImages: Record<string, string>;
}) {
  return (
    <>
      {taskTitleParts(title, tags).map((part, i) =>
        typeof part === "string" ? (
          part
        ) : (
          <TagImage
            key={i}
            icon={part.icon}
            raw={part.raw}
            localImages={localImages}
          />
        ),
      )}
    </>
  );
}

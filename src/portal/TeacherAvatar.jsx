import React, { useState } from "react";
import { usePortal } from "./portalStore.js";

export function TeacherAvatar() {
  const { data, avatarUrl } = usePortal();
  const [failed, setFailed] = useState(null);
  const initials = data.profile.name.split(/\s+/).filter(Boolean).slice(-2)
    .map((word) => word[0]).join("");
  return (
    <span className="teacher-avatar overflow-hidden">
      {avatarUrl && failed !== avatarUrl ? (
        <img
          className="h-full w-full rounded-full object-cover"
          src={avatarUrl}
          alt=""
          onError={() => setFailed(avatarUrl)}
        />
      ) : initials}
    </span>
  );
}

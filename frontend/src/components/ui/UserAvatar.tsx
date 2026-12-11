import { useEffect, useState } from "react";
import { AVATAR_UPDATED_EVENT, getCustomAvatar } from "../../lib/avatar";
import type { UserRole } from "../../types/api";

const SIZE_CLASSES: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "h-9 w-9",
  md: "h-11 w-11",
  lg: "h-[52px] w-[52px]",
  xl: "h-16 w-16",
};

export function UserAvatar({
  name,
  role = "karyawan",
  userId,
  size = "md",
  className = "",
}: {
  name: string;
  role?: UserRole;
  userId?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const [customUrl, setCustomUrl] = useState<string | null>(() =>
    getCustomAvatar(userId)
  );

  useEffect(() => {
    setCustomUrl(getCustomAvatar(userId));
    const sync = () => setCustomUrl(getCustomAvatar(userId));
    window.addEventListener(AVATAR_UPDATED_EVENT, sync);
    return () => window.removeEventListener(AVATAR_UPDATED_EVENT, sync);
  }, [userId]);

  const baseClass = `relative inline-block shrink-0 overflow-hidden rounded-full border-2 border-pr bg-card ${SIZE_CLASSES[size]} ${className}`;

  if (customUrl) {
    return (
      <span className={baseClass} aria-label={name}>
        <img
          src={customUrl}
          alt={name}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={`Avatar ${name}`}
      className={baseClass}
      style={{
        backgroundImage: "url('/brand/avatar-sprite.png')",
        backgroundSize: "200% 100%",
        backgroundPosition: role === "direktur" ? "100% 0" : "0% 0",
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}

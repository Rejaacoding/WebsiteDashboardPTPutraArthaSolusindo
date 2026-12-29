import { useEffect, useState } from "react";
import { AVATAR_UPDATED_EVENT, getSyncedAvatar } from "../../lib/avatar";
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
  avatarUrl,
  size = "md",
  className = "",
}: {
  name: string;
  role?: UserRole;
  userId?: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const [syncedUrl, setSyncedUrl] = useState<string | null>(
    () => (avatarUrl !== undefined ? avatarUrl : getSyncedAvatar(userId, name))
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setSyncedUrl(
      avatarUrl !== undefined ? avatarUrl : getSyncedAvatar(userId, name)
    );
  }, [userId, name, avatarUrl]);

  useEffect(() => {
    const normalizedName = name.trim().toLowerCase();
    const sync = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          bulk?: boolean;
          userId?: string;
          fullName?: string;
          url?: string | null;
        }>
      ).detail;

      if (detail?.bulk) {
        if (avatarUrl === undefined) {
          setImgFailed(false);
          setSyncedUrl(getSyncedAvatar(userId, name));
        }
        return;
      }

      const matchesId = Boolean(userId && detail?.userId === userId);
      const matchesName = Boolean(
        !userId && detail?.fullName && detail.fullName === normalizedName
      );
      if (matchesId || matchesName) {
        setImgFailed(false);
        setSyncedUrl(detail.url ?? null);
      }
    };
    window.addEventListener(AVATAR_UPDATED_EVENT, sync);
    return () => window.removeEventListener(AVATAR_UPDATED_EVENT, sync);
  }, [userId, name, avatarUrl]);

  const baseClass = `relative inline-block shrink-0 overflow-hidden rounded-full border-2 border-pr bg-card ${SIZE_CLASSES[size]} ${className}`;

  if (syncedUrl && !imgFailed) {
    return (
      <span className={baseClass} aria-label={name}>
        <img
          src={syncedUrl}
          alt={name}
          onError={() => setImgFailed(true)}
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
        backgroundImage: "url('/brand/avatar-sprite-v4.webp')",
        backgroundSize: "200% 100%",
        backgroundPosition: role === "direktur" ? "100% 0" : "0% 0",
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}

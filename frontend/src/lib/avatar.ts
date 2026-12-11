export const AVATAR_UPDATED_EVENT = "pas:avatar-updated";

const avatarCache = new Map<string, string | null>();

export function getSyncedAvatar(userId?: string): string | null {
  if (!userId) return null;
  return avatarCache.get(userId) ?? null;
}

export function setSyncedAvatar(userId: string, url: string | null): void {
  avatarCache.set(userId, url);
  window.dispatchEvent(
    new CustomEvent(AVATAR_UPDATED_EVENT, { detail: { userId, url } })
  );
}

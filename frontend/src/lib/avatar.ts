import { apiRequest } from "./api";

export const AVATAR_UPDATED_EVENT = "pas:avatar-updated";

const avatarById = new Map<string, string | null>();
const avatarByName = new Map<string, string | null>();
let lastFetchedAt = 0;
let inflightFetch: Promise<void> | null = null;
const CACHE_TTL_MS = 2 * 60 * 1000;

function normalizeName(name?: string): string {
  return (name || "").trim().toLowerCase();
}

export function getSyncedAvatar(userId?: string, name?: string): string | null {
  if (userId && avatarById.has(userId)) {
    return avatarById.get(userId) ?? null;
  }
  const key = normalizeName(name);
  if (key && avatarByName.has(key)) {
    return avatarByName.get(key) ?? null;
  }
  return null;
}

export function setSyncedAvatar(
  userId: string,
  url: string | null,
  fullName?: string
): void {
  avatarById.set(userId, url);
  const key = normalizeName(fullName);
  if (key) {
    avatarByName.set(key, url);
  }
  window.dispatchEvent(
    new CustomEvent(AVATAR_UPDATED_EVENT, {
      detail: { userId, fullName: key || undefined, url },
    })
  );
}

export async function fetchAllSyncedAvatars(force = false): Promise<void> {
  if (!force && Date.now() - lastFetchedAt < CACHE_TTL_MS && avatarById.size > 0) {
    return;
  }
  if (inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = apiRequest<{
    data?: Record<string, string>;
    by_name?: Record<string, string>;
  }>("/api/auth/avatars")
    .then((res) => {
      avatarById.clear();
      avatarByName.clear();
      const byId = res.data || {};
      const byName = res.by_name || {};
      for (const [id, url] of Object.entries(byId)) {
        avatarById.set(id, url);
      }
      for (const [nameKey, url] of Object.entries(byName)) {
        avatarByName.set(nameKey.trim().toLowerCase(), url);
      }
      lastFetchedAt = Date.now();
      window.dispatchEvent(
        new CustomEvent(AVATAR_UPDATED_EVENT, { detail: { bulk: true } })
      );
    })
    .catch(() => {
      // Abaikan jika gagal memuat cache avatar; tetap gunakan maskot bawaan
    })
    .finally(() => {
      inflightFetch = null;
    });

  return inflightFetch;
}

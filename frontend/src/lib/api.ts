const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const TOKEN_KEY = "pas_auth_token";
const USER_KEY = "pas_auth_user";

const GET_CACHE_TTL_MS = 45_000;
const SIGNED_URL_CACHE_TTL_MS = 60_000;

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const getResponseCache = new Map<string, CacheEntry>();
const inflightGetRequests = new Map<string, Promise<unknown>>();

export function invalidateApiCache(): void {
  getResponseCache.clear();
  inflightGetRequests.clear();
}

export function saveSession(token: string, user: unknown): void {
  invalidateApiCache();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  invalidateApiCache();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser<T>(): T | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function executeFetch<T>(path: string, options: RequestInit, token: string | null): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(
      payload.message || `Permintaan gagal (${response.status})`,
      response.status
    );
  }

  return payload as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const method = (options.method || "GET").toUpperCase();

  if (method !== "GET") {
    const result = await executeFetch<T>(path, options, token);
    getResponseCache.clear();
    return result;
  }

  const cacheKey = `${token || "anon"}:${path}`;
  const cached = getResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as T;
  }

  const inflight = inflightGetRequests.get(cacheKey);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const ttlMs = path.startsWith("/api/storage/signed-url")
    ? SIGNED_URL_CACHE_TTL_MS
    : GET_CACHE_TTL_MS;

  const requestPromise = executeFetch<T>(path, options, token)
    .then((data) => {
      getResponseCache.set(cacheKey, {
        expiresAt: Date.now() + ttlMs,
        data,
      });
      return data;
    })
    .finally(() => {
      inflightGetRequests.delete(cacheKey);
    });

  inflightGetRequests.set(cacheKey, requestPromise);
  return requestPromise;
}
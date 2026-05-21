export function getApiBaseUrl(): string {
  return process.env.API_BASE_URL || "http://localhost:8080";
}

export async function apiFetch<T>(path: string, init?: RequestInit & { token?: string }): Promise<T> {
  const url = new URL(path.replace(/^\//, ""), getApiBaseUrl().replace(/\/$/, "") + "/");
  const headers = new Headers(init?.headers);
  if (init?.token) headers.set("Authorization", `Bearer ${init.token}`);

  const res = await fetch(url.toString(), { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}


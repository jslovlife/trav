import { createCookieSessionStorage, redirect } from "@remix-run/node";

type SessionData = {
  token?: string;
  memberId?: string;
  name?: string;
};

const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET || "dev_secret_change_me";

export const sessionStorage = createCookieSessionStorage<SessionData>({
  cookie: {
    name: "__trav",
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
    sameSite: "lax",
    secrets: [secret],
    secure: process.env.NODE_ENV === "production"
  }
});

export async function requireUser(request: Request): Promise<{ token: string; memberId: string; name: string }> {
  const session = await sessionStorage.getSession(request.headers.get("Cookie"));
  const token = session.get("token");
  const memberId = session.get("memberId");
  const name = session.get("name");
  if (!token || !memberId || !name) throw redirect("/login");
  return { token, memberId, name };
}


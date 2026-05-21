import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData } from "@remix-run/react";
import { apiFetch } from "../api.server";
import { sessionStorage } from "../session.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const session = await sessionStorage.getSession(request.headers.get("Cookie"));
  if (session.get("token")) throw redirect("/");
  return json({});
}

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const name = String(form.get("name") || "").trim();
  const code = String(form.get("code") || "").trim();
  const password = String(form.get("password") || "").trim();

  if (!name || !code || !password) {
    return json({ ok: false, error: "请填写完整" }, { status: 400 });
  }

  try {
    const data = await apiFetch<{ token: string; memberId: string; name: string }>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, code, password })
    });

    const session = await sessionStorage.getSession(request.headers.get("Cookie"));
    session.set("token", data.token);
    session.set("memberId", data.memberId);
    session.set("name", data.name);

    return redirect("/", {
      headers: { "Set-Cookie": await sessionStorage.commitSession(session) }
    });
  } catch {
    return json({ ok: false, error: "登录失败，请检查信息" }, { status: 401 });
  }
}

export default function LoginRoute() {
  const data = useActionData<typeof action>();

  return (
    <div className="authBg">
      <div className="authCard">
        <div className="authLogo">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
            <line x1="9" y1="3" x2="9" y2="18" />
            <line x1="15" y1="6" x2="15" y2="21" />
          </svg>
        </div>

        <div className="authTitle">Travel Assistant</div>
        <div className="authSub">专属旅行助手 · 请登录继续</div>

        <Form method="post" className="stack12">
          <div className="formField">
            <div className="formLabel">名字</div>
            <input className="input" name="name" placeholder="例如：Jason" autoComplete="name" />
          </div>

          <div className="formField">
            <div className="formLabel">Couple Code</div>
            <input className="input" name="code" placeholder="在 .env 里配置" autoComplete="off" />
          </div>

          <div className="formField">
            <div className="formLabel">密码</div>
            <input className="input" name="password" type="password" placeholder="在 .env 里配置" autoComplete="current-password" />
          </div>

          {data?.error ? <div className="error">{data.error}</div> : null}

          <button className="btn btnPrimary" type="submit" style={{ width: "100%", padding: "12px", fontSize: 14 }}>
            进入
          </button>
        </Form>
      </div>
    </div>
  );
}

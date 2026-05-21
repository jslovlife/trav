import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData } from "@remix-run/react";
import { apiFetch, getApiBaseUrl } from "../api.server";
import { Nav } from "../components/Nav";
import { requireUser } from "../session.server";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireUser(request);
  return json({});
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const file = form.get("file");
  const replace = String(form.get("replace") || "0") === "1";
  if (!(file instanceof File)) return json({ ok: false, error: "请选择 xlsx 文件" }, { status: 400 });

  const fd = new FormData();
  fd.append("file", file, file.name);

  try {
    const url = new URL(`/imports/xlsx?replace=${replace ? "1" : "0"}`, getApiBaseUrl().replace(/\/$/, "") + "/");
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: { Authorization: `Bearer ${user.token}` },
      body: fd
    });
    if (!res.ok) return json({ ok: false, error: "导入失败，请检查文件格式" }, { status: 500 });
    return redirect("/trips");
  } catch {
    return json({ ok: false, error: "导入失败，请重试" }, { status: 500 });
  }
}

export default function ImportRoute() {
  const data = useActionData<typeof action>();

  return (
    <div className="app">
      <div className="panelPage">
        <div className="pageHeader">
          <div>
            <div className="pageTitle">导入行程</div>
            <div className="pageSubtitle">上传 Excel 文件自动解析行程</div>
          </div>
        </div>

        <div className="importCard">
          <div className="importIconWrap">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          <div className="importTitle">上传 行程.xlsx</div>
          <div className="importSub">支持标准行程格式·自动解析日期、地点与联系电话</div>

          <Form method="post" encType="multipart/form-data" className="stack10">
            <input
              className="input"
              type="file"
              name="file"
              accept=".xlsx"
              style={{ cursor: "pointer" }}
            />

            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: "10px 12px", background: "var(--danger-dim)", border: "1px solid var(--danger-glow)", borderRadius: 12 }}>
              <input type="checkbox" name="replace" value="1" style={{ width: 16, height: 16, flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--danger)" }}>覆盖全部现有旅途</div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>危险操作 · 原有数据将被清空</div>
              </div>
            </label>

            {data?.error ? <div className="error">{data.error}</div> : null}

            <button className="btn btnPrimary" type="submit" style={{ width: "100%", padding: "13px", fontSize: 14 }}>
              开始导入
            </button>
          </Form>
        </div>

        <div className="panelCard" style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>文件格式说明</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              ["日期", "第一列，格式 2026-05-01 或空（继承上一行）"],
              ["时间", "开始/结束时间，如 09:00"],
              ["地点", "地点名称，会自动查询高德坐标"],
              ["标题", "行程点名称"],
              ["联系电话", "可选，预定电话"]
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", gap: 10, fontSize: 12 }}>
                <span style={{ fontWeight: 700, color: "var(--brand)", flexShrink: 0, width: 56 }}>{k}</span>
                <span style={{ color: "var(--muted)" }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Nav />
    </div>
  );
}

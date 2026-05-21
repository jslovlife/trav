import type { LinksFunction, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData } from "@remix-run/react";
import stylesheet from "./styles/app.css?url";
import { ensureEnvLoaded } from "./env.server";
import { sessionStorage } from "./session.server";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: stylesheet }];

export async function loader({ request }: LoaderFunctionArgs) {
  ensureEnvLoaded();
  const session = await sessionStorage.getSession(request.headers.get("Cookie"));
  return json({
    session: {
      token: session.get("token") || "",
      memberId: session.get("memberId") || "",
      name: session.get("name") || ""
    },
    runtime: {
      amapJsKey: process.env.AMAP_JS_KEY || "",
      amapSecurityJsCode: process.env.AMAP_SECURITY_JS_CODE || "",
      wsBaseUrl: process.env.WS_BASE_URL || ""
    }
  });
}

export default function App() {
  const data = useLoaderData<typeof loader>();

  return (
    <html lang="zh-Hans">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        <Meta />
        <Links />
      </head>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `window.__RUNTIME__=${JSON.stringify(data.runtime)};window.__SESSION__=${JSON.stringify(data.session)};`
          }}
        />
        <Outlet />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

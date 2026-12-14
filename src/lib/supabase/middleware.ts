import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

const AUTH_PAGES = ["/login", "/register", "/forgot-password"];
const PUBLIC_PREFIXES = ["/auth/", "/api/radar/cron", "/api/muse/", "/api/hotmart/",
  "/api/webhooks/", "/api/vendas", "/api/pixel/event", ...AUTH_PAGES];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Leve p/ não estourar timeout do middleware (504 intermitente):
  // sem cookie de auth não há sessão — nem chama a rede. Com cookie,
  // getUser() valida no Supabase com teto de 2,5s; se a rede travar,
  // deixa passar e a página/API valida a sessão de verdade.
  const hasAuthCookie = request.cookies.getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
  let user: { id: string } | null = null;
  if (hasAuthCookie) {
    try {
      const result = await Promise.race([
        supabase.auth.getUser(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      user = result?.data.user ?? { id: "cookie-presente" };
    } catch {
      user = { id: "cookie-presente" };
    }
  }

  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return redirectWithCookies(url, response);
  }

  if (user && AUTH_PAGES.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectWithCookies(url, response);
  }

  return response;
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

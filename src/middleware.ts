import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Toutes les pages exigent une session, sauf /connexion et l'API de synchro (protégée par CRON_SECRET).
 * Le middleware rafraîchit aussi le cookie de session Supabase.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/connexion") || pathname.startsWith("/api/synchro") || pathname === "/api/sante") {
    return NextResponse.next();
  }
  if (process.env.NODE_ENV !== "production" && process.env.AUTH_DESACTIVEE === "1") return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (liste) => {
        for (const { name, value } of liste) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of liste) res.cookies.set(name, value, options);
      },
    },
  });
  // getClaims : vérification locale de la signature (pas d'aller-retour vers Supabase à chaque clic).
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) {
    const url = req.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo-.*\\.png).*)"],
};

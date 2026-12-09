import { NextResponse } from "next/server";
import { clientIp } from "@/lib/client-ip";
import { finishGoogleLogin, loginOrigin } from "@/modules/identity/google";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = await loginOrigin();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError || !code || !state) {
    return NextResponse.redirect(new URL("/login?error=oauth_failed", origin));
  }

  const result = await finishGoogleLogin(code, state, {
    ipAddress: clientIp(request.headers.get("x-forwarded-for")) || null,
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    return NextResponse.redirect(new URL(`/login?error=${result.error}`, origin));
  }

  return NextResponse.redirect(new URL("/dashboard", origin));
}

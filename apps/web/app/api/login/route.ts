import { NextResponse } from "next/server";
import { createSession, verifyPassword } from "../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const form = await request.formData();
  const password = String(form.get("password") ?? "");
  if (!(await verifyPassword(password))) return NextResponse.redirect(new URL("/login?error=1", request.url));
  const response = NextResponse.redirect(new URL("/", request.url));
  await createSession(response.cookies);
  return response;
}

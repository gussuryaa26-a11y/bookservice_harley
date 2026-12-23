import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { RiderProfile } from "@/lib/types";

export const RIDER_COOKIE = "hd_rider_session";

/** Bentuk profil rider yang aman dikirim ke klien (tanpa passwordHash). */
export function toRiderProfile(rider: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  homeAreaId: string | null;
  homeCity: string | null;
  homeLatitude: number | null;
  homeLongitude: number | null;
}): RiderProfile {
  return {
    id: rider.id,
    name: rider.name,
    email: rider.email,
    phone: rider.phone,
    homeAreaId: rider.homeAreaId,
    homeCity: rider.homeCity,
    homeLatitude: rider.homeLatitude,
    homeLongitude: rider.homeLongitude,
  };
}
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface RiderSession {
  riderId: string;
  email: string;
  name: string;
  phone: string | null;
}

interface TokenPayload extends RiderSession {
  exp: number;
}

function sessionSecret(): string {
  return process.env.SESSION_SECRET || "hd-service-hub-dev-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

/** Token sesi rider bertanda tangan HMAC-SHA256: base64url(payload).signature */
export function createRiderToken(session: RiderSession): string {
  const payload: TokenPayload = { ...session, exp: Date.now() + SESSION_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifyRiderToken(token: string | undefined | null): RiderSession | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  try {
    const expected = Buffer.from(sign(encoded));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<TokenPayload>;
    if (!payload.riderId || !payload.email || !payload.name || typeof payload.exp !== "number" || payload.exp < Date.now()) {
      return null;
    }
    return {
      riderId: payload.riderId,
      email: payload.email,
      name: payload.name,
      phone: payload.phone ?? null,
    };
  } catch {
    return null;
  }
}

/** Baca sesi rider dari cookie HttpOnly. Mengembalikan null bila belum/tidak valid. */
export async function getRiderSession(): Promise<RiderSession | null> {
  const jar = await cookies();
  return verifyRiderToken(jar.get(RIDER_COOKIE)?.value);
}

export async function setRiderSessionCookie(session: RiderSession): Promise<void> {
  const jar = await cookies();
  jar.set(RIDER_COOKIE, createRiderToken(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function clearRiderSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(RIDER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

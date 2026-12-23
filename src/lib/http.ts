import { NextResponse } from "next/server";

export class ApiError extends Error {
  status: number;
  extra?: Record<string, unknown>;

  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.extra = extra;
  }
}

export function jsonError(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...(extra ?? {}) }, { status });
}

export function adminPin(): string {
  return process.env.ADMIN_PIN || "1234";
}

/** Verifikasi PIN admin dari header. PIN demo default: 1234. */
export function isAdminRequest(request: Request): boolean {
  return request.headers.get("x-admin-pin") === adminPin();
}

/**
 * Verifikasi admin + kepemilikan dealer.
 * Mengembalikan NextResponse error bila gagal, atau null bila lolos.
 */
export function requireAdmin(request: Request, dealerId?: string | null): NextResponse | null {
  if (!isAdminRequest(request)) {
    return jsonError("PIN admin tidak valid. Silakan masuk kembali sebagai Admin Dealer.", 401);
  }
  const headerDealer = request.headers.get("x-dealer-id");
  if (dealerId) {
    if (!headerDealer) {
      return jsonError("Sesi dealer tidak ditemukan. Silakan masuk kembali sebagai Admin Dealer.", 401);
    }
    if (headerDealer !== dealerId) {
      return jsonError("Anda tidak memiliki akses ke data dealer lain.", 403);
    }
  }
  return null;
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

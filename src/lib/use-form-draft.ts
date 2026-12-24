"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Penyimpanan draf formulir di sessionStorage per tab.
 * - Bertahan saat halaman di-refresh.
 * - Dihapus otomatis bila pengguna meninggalkan tab/form lebih dari 2 menit.
 * - Tidak boleh dipakai untuk password/PIN/data sensitif.
 */

const PREFIX = "hd-draft:v1:";
/** Draf boleh hilang setelah pengguna keluar dari tab/form maksimal 2 menit. */
export const DRAFT_LEAVE_MS = 2 * 60 * 1000;

interface StoredDraft<T> {
  data: T;
  savedAt: number;
  expiresAt: number | null;
}

function hasStorage(): boolean {
  try {
    return typeof window !== "undefined" && Boolean(window.sessionStorage);
  } catch {
    return false;
  }
}

function storageKey(key: string): string {
  return `${PREFIX}${key}`;
}

function parseStored<T>(raw: string | null): StoredDraft<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) return null;
    if (typeof parsed.expiresAt === "number" && Date.now() > parsed.expiresAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readDraft<T>(key: string): T | null {
  if (!hasStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(key));
    const parsed = parseStored<T>(raw);
    if (!parsed) {
      if (raw !== null) window.sessionStorage.removeItem(storageKey(key));
      return null;
    }
    // Pengguna kembali sebelum 2 menit: hapus batas kedaluwarsa, draf aktif lagi.
    if (parsed.expiresAt !== null) {
      window.sessionStorage.setItem(
        storageKey(key),
        JSON.stringify({ ...parsed, expiresAt: null, savedAt: Date.now() }),
      );
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, data: T): void {
  if (!hasStorage()) return;
  try {
    const payload: StoredDraft<T> = { data, savedAt: Date.now(), expiresAt: null };
    window.sessionStorage.setItem(storageKey(key), JSON.stringify(payload));
  } catch {
    /* storage penuh / diblokir: abaikan */
  }
}

export function clearDraft(key: string): void {
  if (!hasStorage()) return;
  try {
    window.sessionStorage.removeItem(storageKey(key));
  } catch {
    /* ignore */
  }
}

/** Tandai draf agar kedaluwarsa 2 menit sejak saat ini (tab/form ditinggalkan). */
export function markDraftLeft(key: string): void {
  if (!hasStorage()) return;
  try {
    const k = storageKey(key);
    const parsed = parseStored<unknown>(window.sessionStorage.getItem(k));
    if (!parsed) return;
    const expiresAt = parsed.expiresAt ?? Date.now() + DRAFT_LEAVE_MS;
    window.sessionStorage.setItem(k, JSON.stringify({ ...parsed, expiresAt }));
  } catch {
    /* ignore */
  }
}

/** Hapus draf jika sudah melewati batas 2 menit sejak ditinggalkan. */
export function purgeExpiredDraft(key: string): void {
  if (!hasStorage()) return;
  try {
    const k = storageKey(key);
    const raw = window.sessionStorage.getItem(k);
    if (raw === null) return;
    const parsed = parseStored<unknown>(raw);
    if (!parsed) window.sessionStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** Bersihkan seluruh draf (mis. saat logout). */
export function clearAllDrafts(): void {
  if (!hasStorage()) return;
  try {
    const remove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) remove.push(k);
    }
    for (const k of remove) window.sessionStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

interface UseFormDraftOptions<T> {
  /** Hidrasi & autosave hanya aktif bila true (mis. data master sudah dimuat). */
  enabled: boolean;
  /** Dipanggil sekali saat draf valid ditemukan untuk mengisi state form. */
  onRestore: (draft: T) => void;
  /** Bila true, draf dihapus (tidak menyimpan form kosong/default). */
  isEmpty?: (value: T) => boolean;
  debounceMs?: number;
}

/**
 * Sinkronkan state form ke sessionStorage sebagai draf.
 * Refresh mempertahankan draf; meninggalkan tab/form > 2 menit menghapus draf.
 */
export function useFormDraft<T>(key: string | null, value: T, options: UseFormDraftOptions<T>) {
  const { enabled, onRestore, isEmpty, debounceMs = 300 } = options;
  const [restored, setRestored] = useState(false);

  const keyRef = useRef(key);
  const valueRef = useRef(value);
  const enabledRef = useRef(enabled);
  const isEmptyRef = useRef(isEmpty);
  const onRestoreRef = useRef(onRestore);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const expiryTimerRef = useRef<number | null>(null);

  keyRef.current = key;
  valueRef.current = value;
  enabledRef.current = enabled;
  isEmptyRef.current = isEmpty;
  onRestoreRef.current = onRestore;

  // Hidrasi saat form siap (key/enabled berubah menjadi aktif).
  useEffect(() => {
    hydratedRef.current = false;
    if (!key || !enabled) {
      setRestored(false);
      return;
    }
    const draft = readDraft<T>(key);
    if (draft !== null && draft !== undefined) {
      onRestoreRef.current(draft);
      setRestored(true);
    }
    // Tunda penanda hydrated satu tick agar autosave tidak menimpa draf dengan state awal.
    const timer = window.setTimeout(() => {
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key, enabled]);

  // Autosave dengan debounce.
  useEffect(() => {
    if (!key || !enabled || !hydratedRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const k = keyRef.current;
      if (!k || !enabledRef.current) return;
      const current = valueRef.current;
      if (isEmptyRef.current?.(current)) {
        clearDraft(k);
        return;
      }
      writeDraft(k, current);
    }, debounceMs);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [value, key, enabled, debounceMs]);

  // Saat tab/form ditinggalkan, tandai draf kedaluwarsa 2 menit sejak ditinggalkan.
  useEffect(() => {
    if (!key || !enabled) return;
    const activeKey = key;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        markDraftLeft(activeKey);
        if (expiryTimerRef.current) window.clearTimeout(expiryTimerRef.current);
        expiryTimerRef.current = window.setTimeout(() => {
          if (document.visibilityState === "hidden") purgeExpiredDraft(activeKey);
        }, DRAFT_LEAVE_MS + 50);
      } else {
        if (expiryTimerRef.current) window.clearTimeout(expiryTimerRef.current);
        // Bila kembali dalam <= 2 menit, draf tetap; bila sudah lewat, readDraft akan menghapusnya.
        readDraft(activeKey);
      }
    };
    const onPageHide = () => markDraftLeft(activeKey);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      if (expiryTimerRef.current) window.clearTimeout(expiryTimerRef.current);
      markDraftLeft(activeKey);
    };
  }, [key, enabled]);

  const clear = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    if (keyRef.current) clearDraft(keyRef.current);
    setRestored(false);
  }, []);

  const dismissRestored = useCallback(() => setRestored(false), []);

  return { restored, clear, dismissRestored };
}

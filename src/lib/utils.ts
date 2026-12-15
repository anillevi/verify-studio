import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeCountdown(expSeconds: number, nowMs = Date.now()): {
  label: string;
  isExpired: boolean;
  secondsRemaining: number;
} {
  const diff = Math.floor(expSeconds - nowMs / 1000);
  if (diff <= 0) {
    const abs = Math.abs(diff);
    if (abs < 60) return { label: `Expired ${abs}s ago`, isExpired: true, secondsRemaining: diff };
    if (abs < 3600) return { label: `Expired ${Math.floor(abs / 60)}m ago`, isExpired: true, secondsRemaining: diff };
    if (abs < 86400) return { label: `Expired ${Math.floor(abs / 3600)}h ago`, isExpired: true, secondsRemaining: diff };
    return { label: `Expired ${Math.floor(abs / 86400)}d ago`, isExpired: true, secondsRemaining: diff };
  }
  if (diff < 60) return { label: `Expires in ${diff}s`, isExpired: false, secondsRemaining: diff };
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return { label: `Expires in ${m}m ${s}s`, isExpired: false, secondsRemaining: diff };
  }
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  return { label: `Expires in ${h}h ${m}m`, isExpired: false, secondsRemaining: diff };
}

export function formatTimestamp(unixSeconds: number): string {
  try {
    return new Date(unixSeconds * 1000).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return String(unixSeconds);
  }
}

export function normalizeTenantUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

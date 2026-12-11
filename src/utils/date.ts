import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

/** Data local no formato yyyy-MM-dd (sem fuso UTC). */
export function toDateKey(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function todayKey(): string {
  return toDateKey(new Date());
}

/** Converte "yyyy-MM-dd" em Date local (evita deslocamento de fuso). */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatDateKey(key: string | null, pattern = "dd MMM"): string {
  if (!key) return "";
  return format(parseDateKey(key), pattern, { locale: ptBR });
}

export function formatDateTime(iso: string): string {
  const d = parseISO(iso);
  return isValid(d) ? format(d, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : "";
}

export function timeAgo(iso: string): string {
  const d = parseISO(iso);
  return isValid(d) ? formatDistanceToNowStrict(d, { locale: ptBR, addSuffix: true }) : "";
}

export function formatTime(time: string | null): string {
  return time ? time.slice(0, 5) : "";
}

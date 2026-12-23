import { STATUS_LABELS, statusBadgeClass } from "@/lib/constants";

export function StatusBadge({ status, className = "" }: { status: string; className?: string }) {
  return <span className={`${statusBadgeClass(status)} ${className}`}>{STATUS_LABELS[status] ?? status}</span>;
}

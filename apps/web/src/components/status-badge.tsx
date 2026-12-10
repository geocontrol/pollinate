const styles = {
  draft: "bg-stone-100 text-stone-700",
  active: "bg-green-100 text-green-800",
  closed: "bg-blue-100 text-blue-800",
  archived: "bg-stone-100 text-stone-500",
} as const;

const labels = {
  draft: "Draft",
  active: "Published",
  closed: "Closed",
  archived: "Archived",
} as const;

export function StatusBadge({ status }: { status: keyof typeof styles }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>{labels[status]}</span>;
}

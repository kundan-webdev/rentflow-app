import { cn } from "@/lib/utils";

export function Badge({ className, variant = "default", ...props }) {
  const variants = {
    default: "bg-[var(--accent-strong)] text-[var(--accent-on)]",
    outline: "border border-[var(--line)] text-[var(--ink)] bg-[var(--surface-input)]",
    muted: "bg-[var(--surface-alt)] text-[var(--ink-2)]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
        variants[variant] || variants.default,
        className,
      )}
      {...props}
    />
  );
}

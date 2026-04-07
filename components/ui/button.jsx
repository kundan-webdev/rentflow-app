import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "border border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-on)] hover:border-[var(--accent-strong-hover)] hover:bg-[var(--accent-strong-hover)]",
        outline:
          "border border-[var(--line)] bg-[var(--surface-input)] text-[var(--ink)] hover:bg-[var(--surface-alt)]",
        ghost: "text-[var(--ink)] hover:bg-[var(--surface-alt)]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-6",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export function Button({ className, variant, size, ...props }) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

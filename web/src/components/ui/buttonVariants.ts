import { cva } from "class-variance-authority";

/**
 * The app's one button hierarchy (S7). Each view has at most one `primary` action; `secondary`
 * for the alternatives, `ghost` for quiet controls, `destructive` for actions that remove
 * something. Links that look like buttons use `buttonVariants(...)` as their className.
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        primary:
          "bg-primary bg-linear-to-br from-primary to-[oklch(0.55_0.22_310)] text-primary-foreground shadow-md shadow-primary/25 hover:brightness-110 dark:to-[oklch(0.76_0.15_310)]",
        secondary: "border border-primary/20 bg-card text-foreground shadow-sm hover:border-primary/40 hover:bg-secondary",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive: "bg-red-600 text-white shadow-sm hover:bg-red-700",
      },
      size: {
        sm: "px-3 py-1.5 text-sm",
        md: "px-4 py-2 text-sm",
        lg: "px-6 py-2.5 text-base",
        icon: "p-2",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

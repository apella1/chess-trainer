import { useId, type ReactNode } from "react";
import { useModal } from "@/hooks/useModal";
import { Button } from "@/components/ui/Button";

/**
 * The app's confirmation modal (S7), used instead of window.confirm for every destructive or
 * significant action. Escape, the backdrop, and Cancel all cancel; focus starts on Cancel so a
 * stray Enter never confirms.
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useModal(open, onCancel);
  const titleId = useId();
  const bodyId = useId();
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border bg-background p-5 text-foreground shadow-lg backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <h2 id={titleId} className="text-base font-semibold">{title}</h2>
      {children && <div id={bodyId} className="mt-2 text-sm text-muted-foreground">{children}</div>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} autoFocus>Cancel</Button>
        <Button variant={destructive ? "destructive" : "primary"} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}

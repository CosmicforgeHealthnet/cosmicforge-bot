import { useLayoutEffect, useRef, type ReactNode } from "react";

export function DetailDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-full w-full max-w-md border-l border-border bg-card p-0 text-foreground shadow-2xl"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full flex-col overflow-hidden">{children}</div>
    </dialog>
  );
}

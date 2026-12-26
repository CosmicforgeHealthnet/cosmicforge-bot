import { AnimatePresence, motion } from "framer-motion";
import { useLayoutEffect, useRef, type ReactNode } from "react";

interface ModalContentProps {
    label: string;
    children: ReactNode;
    className?: string;
}

function ModalContent({ label, children, className = "" }: ModalContentProps) {
    const ref = useRef<HTMLDialogElement>(null);

    useLayoutEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    return (
        <motion.dialog
            ref={ref}
            aria-label={label}
            onCancel={(event) => event.preventDefault()}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className={`fixed inset-0 m-auto flex max-h-[90vh] w-[calc(100%_-_2rem)] max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm ${className}`}
        >
            {children}
        </motion.dialog>
    );
}

export default function Modal({ isOpen, ...content }: ModalContentProps & { isOpen: boolean }) {
    return (
        <AnimatePresence>
            {isOpen && <ModalContent {...content} />}
        </AnimatePresence>
    );
}

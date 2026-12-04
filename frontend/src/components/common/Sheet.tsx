import { useEffect, type ReactNode } from "react";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** 底部固定操作区，如「保存」 */
  footer?: ReactNode;
}

/** 底部抽屉：编辑资料、纠错问题详情共用（设计说明 §5.3.6） */
export default function Sheet({ open, onClose, title, children, footer }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-mobile rounded-t-3xl bg-white shadow-xl animate-slide-up max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="h-9 w-9 -mr-1 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4 no-scrollbar">{children}</div>
        {footer && <div className="border-t border-gray-100 px-4 py-3 safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

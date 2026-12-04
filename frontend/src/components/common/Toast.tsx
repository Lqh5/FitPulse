import type { ToastKind, ToastState } from "../../hooks/useToast";

const STYLE: Record<ToastKind, string> = {
  success: "bg-gray-900/90 text-white",
  error: "bg-red-600/95 text-white",
  info: "bg-gray-900/90 text-white",
};

export default function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-6">
      <div
        role="status"
        aria-live="polite"
        className={`animate-fade-up rounded-full px-4 py-2 text-xs shadow-lg backdrop-blur ${STYLE[toast.kind]}`}
      >
        {toast.message}
      </div>
    </div>
  );
}

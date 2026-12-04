import { useCallback, useEffect, useRef, useState } from "react";

export type ToastKind = "success" | "error" | "info";

export interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
}

/** 全局轻提示：2 秒自动消失（设计说明 §4.3） */
export function useToast(duration = 2000) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | null>(null);

  const show = useCallback(
    (message: string, kind: ToastKind = "success") => {
      if (timer.current) window.clearTimeout(timer.current);
      setToast({ id: Date.now(), message, kind });
      timer.current = window.setTimeout(() => setToast(null), duration);
    },
    [duration]
  );

  const hide = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setToast(null);
  }, []);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  return { toast, show, hide };
}

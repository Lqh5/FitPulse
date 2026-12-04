interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

export default function ErrorBanner({ message, onRetry, className = "" }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 ${className}`}
    >
      <span className="leading-relaxed">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-full border border-red-300 px-3 py-1 font-medium hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-300"
        >
          重试
        </button>
      )}
    </div>
  );
}

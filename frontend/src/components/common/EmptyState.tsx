import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export default function EmptyState({ icon = "🗂️", title, description, action, className = "" }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-12 text-center ${className}`}>
      <div className="text-4xl" aria-hidden>
        {icon}
      </div>
      <p className="mt-4 text-sm font-medium text-gray-700">{title}</p>
      {description && <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-gray-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

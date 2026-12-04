/**
 * 极简线性图标 — 避免为了几个图标新增依赖
 * 统一 24 网格、1.8 描边、currentColor
 */

export type IconName =
  | "camera"
  | "image"
  | "send"
  | "check"
  | "chevron"
  | "arrow-left"
  | "refresh"
  | "close"
  | "clock"
  | "alert"
  | "spark"
  | "plus"
  | "trash"
  | "edit";

const PATHS: Record<IconName, string> = {
  camera:
    "M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l.8-1.4h5l.8 1.4h1.2A2.5 2.5 0 0 1 18 8.5v7A2.5 2.5 0 0 1 15.5 18h-9A2.5 2.5 0 0 1 4 15.5v-7Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  image:
    "M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11Z M4 15l4.5-4.5 3 3L15 10l5 5 M9 9.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  send: "M4 12 20 4l-4 16-4-6-8-2Z",
  check: "m5 12.5 4.5 4.5L19 7",
  chevron: "m6 9 6 6 6-6",
  "arrow-left": "M19 12H5m0 0 6-6m-6 6 6 6",
  refresh: "M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5",
  close: "m6 6 12 12M18 6 6 18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2",
  alert: "M12 3 2.5 20h19L12 3Z M12 9v5m0 3h.01",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8M8.4 15.6l-2.8 2.8",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16v4Z",
};

interface IconProps {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}

export default function Icon({ name, className = "h-5 w-5", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

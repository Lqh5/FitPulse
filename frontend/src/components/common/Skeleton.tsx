interface SkeletonProps {
  className?: string;
}

/** 骨架块：形状与最终内容一致（设计说明 §4.3） */
export default function Skeleton({ className = "" }: SkeletonProps) {
  return <div aria-hidden className={`animate-pulse rounded-xl bg-gray-100 ${className}`} />;
}

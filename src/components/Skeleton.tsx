export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
      <div className="h-10 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800" />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 px-4 flex items-center gap-6 border-b border-slate-100 dark:border-slate-800 last:border-b-0 animate-pulse"
        >
          <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded hidden md:block" />
          <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800 rounded ml-auto" />
        </div>
      ))}
    </div>
  );
}

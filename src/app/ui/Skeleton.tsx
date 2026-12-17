// Squelettes de chargement à la forme exacte des vues (cahier §2.2) : supprime
// les sauts de mise en page pendant le chargement local ou réseau.

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

export function OverviewSkeleton({ label }: { label: string }) {
  return (
    <div className="@container mt-6 space-y-4" role="status" aria-label={label}>
      <div className="grid gap-4 @4xl:grid-cols-12">
        <div className="panel h-56 p-5 @4xl:col-span-4">
          <Skeleton className="h-3 w-24" />
          <div className="mt-4 flex items-center gap-4">
            <Skeleton className="size-16 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-2">
            <Skeleton className="h-12 rounded-lg" />
            <Skeleton className="h-12 rounded-lg" />
          </div>
        </div>
        <div className="panel h-56 p-5 @4xl:col-span-8">
          <Skeleton className="h-3 w-44" />
          <Skeleton className="mt-4 h-40 w-full rounded-lg" />
        </div>
      </div>
      <div className="panel grid grid-cols-2 gap-6 p-5 @3xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: squelette fixe.
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 @4xl:grid-cols-12">
        <div className="panel h-72 space-y-3 p-5 @4xl:col-span-7">
          <Skeleton className="h-4 w-40" />
          {Array.from({ length: 5 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: squelette fixe.
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
        <div className="panel h-72 p-5 @4xl:col-span-5">
          <Skeleton className="h-4 w-36" />
          <div className="mt-4 grid grid-cols-5 gap-2">
            {Array.from({ length: 15 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: squelette fixe.
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TablePanelSkeleton({ label, rows = 8 }: { label: string; rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label={label}>
      <p className="text-sm text-muted">{label}</p>
      <div className="panel space-y-2.5 p-5">
        <Skeleton className="h-4 w-56" />
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: squelette fixe.
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

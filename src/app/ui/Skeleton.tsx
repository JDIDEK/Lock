// Forme grise à la place du contenu qui arrive : la mise en page ne saute pas.
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

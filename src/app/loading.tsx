export default function Loading() {
  return (
    <div className="wrap page" role="status" aria-label="Loading titles">
      <div className="skeleton h-11 w-48 mb-6" />
      <div className="skeleton h-12 mb-5" />
      <div className="skeleton h-8 w-2/3 mb-12" />
      <div className="grid grid-cols-2 lg:grid-cols-4 cards" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <div className="skeleton aspect-[5/7]" />
            <div className="skeleton h-3 mt-4 w-1/2" />
            <div className="skeleton h-5 mt-2 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LoadingTitle() {
  return (
    <div className="wrap page" role="status" aria-label="Loading title details">
      <div className="skeleton h-6 w-32 mb-7" />
      <div className="detail">
        <div className="detail-cover skeleton" />
        <div className="w-full">
          <div className="skeleton h-4 w-1/2" />
          <div className="skeleton h-12 w-3/4 mt-3" />
          <div className="skeleton h-36 mt-6" />
          <div className="skeleton h-12 w-48 mt-6" />
        </div>
      </div>
    </div>
  );
}

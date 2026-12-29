export default function LoadingReader() {
  return (
    <div className="reader" role="status" aria-label="Loading chapter">
      <div className="reader-info">
        <div className="skeleton h-5 w-1/3" />
        <div className="skeleton mt-5 h-9 w-2/3" />
      </div>
      <div className="skeleton page-stack h-[75svh]" />
    </div>
  );
}

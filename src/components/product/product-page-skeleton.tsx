// Matches the product page layout, so nothing jumps when the product arrives
export default function ProductPageSkeleton() {
  return (
    <div className="flex flex-col lg:flex-row w-full mx-auto lg:px-12 p-4 gap-8 lg:gap-10 min-h-screen animate-pulse max-w-[1450px]">
      {/* Image gallery skeleton */}
      <div className="flex gap-4 lg:w-[55%] ml-0 flex-col-reverse md:flex-row">
        {/* Thumbnails */}
        <div className="flex flex-row md:flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="w-20 rounded-lg bg-fill" style={{ aspectRatio: '1000/1500' }} />
          ))}
        </div>
        {/* Main image */}
        <div className="relative w-full rounded-lg bg-fill" style={{ aspectRatio: '1000/1500' }} />
      </div>
      {/* Product info skeleton */}
      <div className="lg:w-[45%] space-y-6">
        <div className="h-8 bg-fill rounded w-3/4" />
        <div className="h-4 bg-fill rounded w-1/4" />
        <div className="h-10 bg-fill rounded w-1/3" />
        <div className="flex gap-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="w-8 h-8 rounded-full bg-fill" />)}
        </div>
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => <div key={i} className="w-12 h-10 bg-fill rounded" />)}
        </div>
        <div className="h-14 bg-fill rounded" />
      </div>
    </div>
  );
}

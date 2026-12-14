import React from 'react';

export const LibrarySkeleton: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#141414] animate-pulse">
      {/* Hero Skeleton */}
      <div className="w-full h-[78vh] bg-[#1C1C1C] flex items-end">
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 pb-20 space-y-4">
          <div className="h-4 w-36 bg-white/10 rounded" />
          <div className="h-12 w-2/3 max-w-xl bg-white/10 rounded" />
          <div className="h-4 w-64 bg-white/10 rounded" />
          <div className="flex gap-3 pt-2">
            <div className="h-11 w-28 bg-white/20 rounded" />
            <div className="h-11 w-32 bg-white/10 rounded" />
          </div>
        </div>
      </div>

      {/* Rows Skeleton */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-10">
        {[1, 2].map((row) => (
          <div key={row} className="space-y-4">
            <div className="h-6 w-44 bg-white/10 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((card) => (
                <div key={card} className="bg-[#1C1C1C] rounded overflow-hidden">
                  <div className="aspect-video bg-white/5" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-4 w-3/4 bg-white/10 rounded" />
                    <div className="h-3 w-1/2 bg-white/10 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

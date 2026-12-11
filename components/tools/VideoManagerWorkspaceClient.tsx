"use client";

import dynamic from "next/dynamic";

const VideoManagerWorkspace = dynamic(
  () => import("@/components/tools/VideoManagerWorkspace"),
  {
    ssr: false,
    loading: () => (
      <main dir="rtl" className="mx-auto flex min-h-[50vh] max-w-3xl items-center justify-center px-4">
        <p className="text-sm text-[var(--text-muted)]">در حال آماده‌سازی محیط ویرایش ویدیو…</p>
      </main>
    ),
  },
);

export default VideoManagerWorkspace;

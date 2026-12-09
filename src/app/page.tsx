"use client";

import dynamic from "next/dynamic";

const Desk = dynamic(() => import("@/components/desk/Desk"), {
  ssr: false,
  loading: () => (
    <div className="desk">
      <p className="wait">Loading trading desk…</p>
    </div>
  ),
});

export default function HomePage() {
  return <Desk />;
}

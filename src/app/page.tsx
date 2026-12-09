"use client";

import dynamic from "next/dynamic";

const Desk = dynamic(() => import("@/components/desk/Desk"), {
  ssr: false,
  loading: () => (
    <div className="sheet" aria-hidden="true">
      <div className="decision">
        <div className="skel line" />
        <div className="skel line wide" />
      </div>
    </div>
  ),
});

export default function HomePage() {
  return <Desk />;
}

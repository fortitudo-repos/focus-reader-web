"use client";

import dynamic from "next/dynamic";

// pdf.js touches the DOM/Worker, so the reader must be client-only.
// `ssr: false` is only allowed inside a Client Component in Next 16.
const PdfReader = dynamic(() => import("./PdfReader"), { ssr: false });

export default function Home() {
  return <PdfReader />;
}

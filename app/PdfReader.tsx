"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer"];
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3.0;
const ZOOM_STEP = 0.2;
const KEY_STORAGE = "reader-web-openai-key";
const VOICE_STORAGE = "reader-web-voice";

export default function PdfReader() {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.2);
  const [dark, setDark] = useState(true);
  const [rendering, setRendering] = useState(false);

  // TTS state
  const [apiKey, setApiKey] = useState("");
  const [voice, setVoice] = useState("alloy");
  const [showKey, setShowKey] = useState(false);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<ReturnType<PDFDocumentProxy["getPage"]> extends never ? never : any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Restore saved key/voice (client-side only — never leaves the browser except per TTS call).
  useEffect(() => {
    try {
      const k = localStorage.getItem(KEY_STORAGE);
      const v = localStorage.getItem(VOICE_STORAGE);
      if (k) setApiKey(k);
      if (v) setVoice(v);
    } catch {
      /* ignore */
    }
  }, []);

  const loadFile = useCallback(async (file: File) => {
    setStatus("");
    const buf = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: buf });
    const pdf = await loadingTask.promise;
    setDoc(pdf);
    setNumPages(pdf.numPages);
    setPage(1);
    setFileName(file.name);
  }, []);

  // Render the current page whenever doc/page/scale changes.
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      setRendering(true);
      try {
        const pdfPage = await doc.getPage(page);
        const viewport = pdfPage.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${viewport.width / (window.devicePixelRatio || 1)}px`;
        canvas.style.height = `${viewport.height / (window.devicePixelRatio || 1)}px`;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            /* ignore */
          }
        }
        const task = pdfPage.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;
      } catch (e: unknown) {
        if (!(e instanceof Error && e.name === "RenderingCancelledException")) {
          // eslint-disable-next-line no-console
          console.error(e);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, page, scale]);

  const onFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) loadFile(f);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f && f.type === "application/pdf") loadFile(f);
  };

  const zoomIn = () => setScale((s) => Math.min(ZOOM_MAX, +(s + ZOOM_STEP).toFixed(2)));
  const zoomOut = () => setScale((s) => Math.max(ZOOM_MIN, +(s - ZOOM_STEP).toFixed(2)));
  const prev = () => setPage((p) => Math.max(1, p - 1));
  const next = () => setPage((p) => Math.min(numPages, p + 1));

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const readAloud = useCallback(async () => {
    if (!doc) return;
    if (!apiKey.trim()) {
      setStatus("Enter your OpenAI API key first.");
      setShowKey(true);
      return;
    }
    stopAudio();
    setTtsBusy(true);
    setStatus("Extracting page text…");
    try {
      const pdfPage = await doc.getPage(page);
      const content = await pdfPage.getTextContent();
      const text = content.items
        .map((it) => ("str" in it ? it.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) {
        setStatus("No selectable text on this page (it may be a scanned image).");
        setTtsBusy(false);
        return;
      }
      try {
        localStorage.setItem(KEY_STORAGE, apiKey.trim());
        localStorage.setItem(VOICE_STORAGE, voice);
      } catch {
        /* ignore */
      }
      setStatus("Generating audio…");
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, apiKey: apiKey.trim(), voice }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Request failed" }));
        setStatus(`Error: ${err.error}`);
        setTtsBusy(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setStatus("");
      await audio.play();
      setStatus(`Reading page ${page} (${voice})…`);
    } catch (e) {
      setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setTtsBusy(false);
    }
  }, [doc, page, apiKey, voice, stopAudio]);

  // Stop audio when navigating away from a page.
  useEffect(() => {
    stopAudio();
  }, [page, stopAudio]);

  return (
    <div className={dark ? "app dark" : "app"}>
      <header className="toolbar">
        <div className="brand">
          <span className="logo">◐</span> Focus Reader
        </div>

        <div className="group">
          <label className="btn file-btn">
            Open PDF
            <input type="file" accept="application/pdf" onChange={onFileInput} hidden />
          </label>
        </div>

        <div className="group">
          <button className="btn" onClick={prev} disabled={!doc || page <= 1} title="Previous page">
            ‹
          </button>
          <span className="pageinfo">
            {doc ? `${page} / ${numPages}` : "— / —"}
          </span>
          <button className="btn" onClick={next} disabled={!doc || page >= numPages} title="Next page">
            ›
          </button>
        </div>

        <div className="group">
          <button className="btn" onClick={zoomOut} disabled={scale <= ZOOM_MIN} title="Zoom out">
            −
          </button>
          <span className="pageinfo">{Math.round(scale * 100)}%</span>
          <button className="btn" onClick={zoomIn} disabled={scale >= ZOOM_MAX} title="Zoom in">
            +
          </button>
        </div>

        <div className="group">
          <button className="btn toggle" onClick={() => setDark((d) => !d)} title="Toggle dark mode">
            {dark ? "☾ Dark" : "☀ Light"}
          </button>
        </div>

        <div className="group grow">
          <button className="btn read" onClick={readAloud} disabled={!doc || ttsBusy} title="Read this page aloud">
            {ttsBusy ? "…" : "▶ Read aloud"}
          </button>
          <button className="btn" onClick={() => { stopAudio(); setStatus(""); }} disabled={!doc} title="Stop">
            ◼
          </button>
          <button className="btn ghost" onClick={() => setShowKey((s) => !s)} title="OpenAI key & voice">
            ⚙
          </button>
        </div>
      </header>

      {showKey && (
        <div className="keybar">
          <input
            className="keyinput"
            type="password"
            placeholder="sk-… your OpenAI API key (stored only in this browser)"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <select className="select" value={voice} onChange={(e) => setVoice(e.target.value)}>
            {VOICES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <span className="hint">Key never leaves your browser except to call OpenAI directly.</span>
        </div>
      )}

      {status && <div className="status">{status}</div>}

      <main className="stage" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        {!doc ? (
          <div className="dropzone">
            <div className="dz-icon">⤓</div>
            <p>Drop a PDF here or click <strong>Open PDF</strong></p>
            <p className="dz-sub">Dark mode · zoom · read-aloud with your own OpenAI key</p>
          </div>
        ) : (
          <div className="canvas-wrap">
            <canvas ref={canvasRef} className={dark ? "page-canvas inverted" : "page-canvas"} />
            {rendering && <div className="spinner">rendering…</div>}
          </div>
        )}
      </main>
    </div>
  );
}

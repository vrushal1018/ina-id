"use client";

import { useEffect, useState, useCallback } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  X,
} from "lucide-react";

export interface TutorialStep {
  id: string;
  selector: string;
  title: string;
  description: string;
  tip?: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: "template",
    selector: '[data-tour="template-btn"]',
    title: "1. Start with the Standard Excel Template",
    description:
      "Download the official .xlsx template if you need a fresh sheet. Keep your employee photos embedded in the Photo column and include a Branch / Location column.",
    tip: "Each location in your Excel sheet is automatically grouped into its own batch.",
  },
  {
    id: "upload",
    selector: '[data-tour="upload-panel"]',
    title: "2. Upload Your Excel Sheet",
    description:
      "Select your .xlsx workbook and click Upload & Validate Batch. Every photo is automatically background-cleaned to pure white, face-aligned, and HD-upscaled.",
    tip: "Re-uploading the exact same unchanged sheet won't duplicate entries.",
  },
  {
    id: "batches",
    selector: '[data-tour="batches-panel"]',
    title: "3. Switch by Location or View All Entries",
    description:
      "Filter cards by city (Mumbai, Pune, Hyderabad, Kolkata, etc.) or click All Entries to see every employee from the active sheet in one list.",
    tip: "Only the currently uploaded sheet is shown so old batches never clutter your view.",
  },
  {
    id: "office",
    selector: '[data-tour="office-selector"]',
    title: "4. Verify Back-Side Office Address",
    description:
      "The reverse side of each ID card automatically picks the office address from your Excel location. You can also override it anytime from this dropdown.",
  },
  {
    id: "preview",
    selector: '[data-tour="employee-table"]',
    title: "5. Preview, Zoom & Diagonal Photo Adjust",
    description:
      "Click Preview / Adjust on any employee to inspect the 55×85mm Front & Back card. Use Zoom, Left/Right/Up/Down, Diagonal (↖ ↗ ↙ ↘), and Tilt (-25° to +25°) controls.",
    tip: "Use keyboard ← / → arrows inside Preview to jump between cards — changes auto-save!",
  },
  {
    id: "export",
    selector: '[data-tour="pdf-actions"]',
    title: "6. Download Print-Ready PDFs",
    description:
      "Click Combined Printable PDF to download all ID cards in a single print-ready 55×85mm PDF, or generate individual PDFs and a ZIP archive.",
    tip: "You can reopen this walkthrough anytime from the Tutorial button in the top bar.",
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function InteractiveTutorial({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  const step = TUTORIAL_STEPS[stepIdx];

  const measureTarget = useCallback(() => {
    if (!open || !step) return;
    const el = document.querySelector(step.selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setTargetRect(null);
      return;
    }
    const pad = 6;
    setTargetRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
  }, [open, step]);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      return;
    }
    const el = document.querySelector(step.selector) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const t = setTimeout(measureTarget, 220);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [open, step, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (stepIdx < TUTORIAL_STEPS.length - 1) setStepIdx((i) => i + 1);
        else onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (stepIdx > 0) setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIdx, onClose]);

  if (!open) return null;

  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;
  const winW = typeof window !== "undefined" ? window.innerWidth : 1200;
  const winH = typeof window !== "undefined" ? window.innerHeight : 800;

  let cardStyle: React.CSSProperties;
  if (targetRect) {
    const cardW = Math.min(380, winW - 24);
    const spaceBelow = winH - (targetRect.top + targetRect.height);
    const placeBelow = spaceBelow >= 230 || targetRect.top < 240;
    const top = placeBelow
      ? Math.min(winH - 240, targetRect.top + targetRect.height + 12)
      : Math.max(12, targetRect.top - 235);
    const left = Math.min(
      winW - cardW - 12,
      Math.max(12, targetRect.left)
    );
    cardStyle = { top, left, width: cardW };
  } else {
    cardStyle = {
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      width: Math.min(400, winW - 24),
    };
  }

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Tutorial"
    >
      {/* Clickable backdrop */}
      {!targetRect && (
        <div
          className="absolute inset-0 bg-slate-900/60 backdrop-blur-[1px]"
          onClick={onClose}
        />
      )}

      {/* Spotlight highlight around target element */}
      {targetRect && (
        <>
          <div
            className="absolute inset-0"
            onClick={onClose}
          />
          <div
            className="fixed rounded-xl ring-2 ring-[#0089C7] pointer-events-none transition-all duration-200"
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
              boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.58)",
            }}
          />
        </>
      )}

      {/* Tutorial Card */}
      <div
        className="fixed z-[75] bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 transition-all duration-200"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#0089C7]">
            <Sparkles className="h-3 w-3" />
            Step {stepIdx + 1} of {TUTORIAL_STEPS.length}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close Tutorial"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="text-sm font-bold text-slate-900 mt-3">{step.title}</h3>
        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
          {step.description}
        </p>

        {step.tip && (
          <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700 flex items-start gap-2">
            <HelpCircle className="h-3.5 w-3.5 text-[#0089C7] shrink-0 mt-0.5" />
            <span>{step.tip}</span>
          </div>
        )}

        {/* Progress dots */}
        <div className="flex items-center justify-center gap-1.5 mt-4">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={`Go to step ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === stepIdx
                  ? "w-5 bg-[#0089C7]"
                  : "w-1.5 bg-slate-300 hover:bg-slate-400"
              }`}
            />
          ))}
        </div>

        {/* Navigation buttons */}
        <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setStepIdx((i) => i + 1);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0089C7] hover:bg-[#0074aa] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Finish
                </>
              ) : (
                <>
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

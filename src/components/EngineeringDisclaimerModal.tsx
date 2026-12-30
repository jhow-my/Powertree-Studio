import React, { useEffect } from 'react';
import { Info, X } from 'lucide-react';

interface EngineeringDisclaimerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DISCLAIMER_CLAUSES = [
  {
    number: '01',
    title: 'ENGINEERING & CALCULATION TOOL ONLY (NO PROFESSIONAL ADVICE)',
    body: 'This application is provided as a general preliminary calculation and reference tool for low-voltage (LV) electrical load estimation, cable/breaker sizing, voltage drop, phase balancing, and schematic generation. It does not constitute professional engineering advice and does not replace independent engineering judgment, detailed site-specific design, or review and verification by a qualified / licensed professional engineer.',
  },
  {
    number: '02',
    title: 'COMPLIANCE WITH LOCAL CODES & STANDARDS',
    body: 'Users are solely responsible for verifying all design assumptions, diversity factors, power factors, load inputs, cable and protective device specifications, voltage drop limits, fault levels, and resulting designs against applicable local electrical codes, national standards (such as IEC 60364 / BS 7671), utility/authority requirements, manufacturer data, and actual project conditions.',
  },
  {
    number: '03',
    title: 'NO WARRANTY & LIMITATION OF LIABILITY',
    body: 'Because POWERTREE STUDIO is offered free of charge on an "as-is" and "as-available" basis, there is no warranty (express or implied) of accuracy, completeness, reliability, or fitness for a particular purpose. Neither the author/developer nor the application providers shall be liable for any errors, omissions, losses, damages, or misuse arising from reliance on this tool or any of its calculations, diagrams, or exported reports.',
  },
];

export const EngineeringDisclaimerModal: React.FC<EngineeringDisclaimerModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="engineering-disclaimer-title"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0f1623] max-w-3xl w-full border border-slate-300 dark:border-white/28 max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 text-amber-700 dark:text-[#ffb800] flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="engineering-disclaimer-title"
                className="text-xs sm:text-sm font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white leading-snug"
              >
                POWERTREE STUDIO · ENGINEERING NOTICE &amp; DISCLAIMER
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-white/60 font-mono mt-0.5">
                Free Public Web Edition · Developed by J.H.WONG
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 p-1.5 border border-transparent hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer shrink-0"
            aria-label="Close Engineering Notice and Disclaimer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Intro Banner */}
          <div className="bg-amber-50/70 dark:bg-[#070a0f] border border-amber-300 dark:border-[#ffb800]/35 px-4 py-3 text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-[#f0f4f8]/90">
            POWERTREE STUDIO is provided free of charge for public use as a preliminary
            electrical load calculation, sizing, and schematic aid. By using this application or
            exporting its outputs, you acknowledge and agree to the following terms:
          </div>

          {/* Three Numbered Cards */}
          <div className="space-y-3">
            {DISCLAIMER_CLAUSES.map((clause) => (
              <div
                key={clause.number}
                className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-4 space-y-2"
              >
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 text-amber-800 dark:text-[#ffb800] text-xs font-mono font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                    {clause.number}
                  </span>
                  <h3 className="text-xs sm:text-[13px] font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white leading-snug pt-0.5">
                    {clause.title}
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-slate-700 dark:text-white/75 pl-8">
                  {clause.body}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-100 dark:bg-black border-t border-slate-300 dark:border-white/28 flex items-center justify-between flex-wrap gap-3 shrink-0">
          <p className="text-[11px] font-mono text-slate-600 dark:text-white/60">
            Provided &quot;as-is&quot; for preliminary reference only · Always verify outputs
            independently.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#ffb800] hover:bg-amber-300 text-black text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};

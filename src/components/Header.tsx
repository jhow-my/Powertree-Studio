import React from 'react';
import { Zap, FileText, HelpCircle, Cable, Shield, LayoutTemplate, Network } from 'lucide-react';

interface HeaderProps {
  activeTab: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB' | 'SCH';
  setActiveTab: (tab: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB' | 'SCH') => void;
  onSelectLvDistribution?: () => void;
  onOpenTemplateModal: () => void;
  onOpenFormulaModal: () => void;
  onOpenReportModal: () => void;
  onOpenCableScheduleModal: () => void;
  onOpenBreakerScheduleModal: () => void;
  selectedDbCode?: string;
  selectedSubDbCode?: string;
  onSelectPreset?: (preset: 'commercial' | 'residential' | 'blank') => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  onSelectLvDistribution,
  onOpenTemplateModal,
  onOpenFormulaModal,
  onOpenReportModal,
  onOpenCableScheduleModal,
  onOpenBreakerScheduleModal,
}) => {
  const isLvDistributionActive =
    activeTab === 'MSB' ||
    activeTab === 'CABLE_BUSDUCT' ||
    activeTab === 'SUBDB' ||
    activeTab === 'DB';

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-white dark:bg-[#0f1623] border-b-2 border-slate-900 dark:border-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] shadow-xs dark:shadow-none no-print">
      <div className="w-full px-3 sm:px-4 lg:px-5">
        <div className="min-h-14 py-2 flex items-center justify-between gap-2 sm:gap-4 flex-wrap xl:flex-nowrap">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 bg-amber-50 dark:bg-black border-[1.5px] border-amber-600 dark:border-[#ffb800] flex items-center justify-center text-amber-700 dark:text-[#ffb800] shadow-[2px_2px_0px_#d97706] dark:shadow-[2px_2px_0px_#ffb800]">
              <Zap className="w-4 h-4 sm:w-5 sm:h-5 fill-amber-500/20 dark:fill-[#ffb800]/20" />
            </div>
            <div>
              <span className="font-display text-sm sm:text-[15px] font-extrabold tracking-tight uppercase text-slate-900 dark:text-[#f0f4f8] whitespace-nowrap block leading-tight">
                POWERTREE STUDIO
              </span>
            </div>
          </div>

          {/* Center: Primary Workspace Mode Switcher */}
          <nav
            aria-label="Primary workspace modes"
            className="flex items-center gap-1 font-mono text-[11px] bg-slate-100 dark:bg-black p-1 border border-slate-300 dark:border-white/28 overflow-x-auto scrollbar-none shrink-0 max-w-full"
          >
            <button
              type="button"
              onClick={() => {
                if (onSelectLvDistribution) {
                  onSelectLvDistribution();
                } else if (!isLvDistributionActive) {
                  setActiveTab('DB');
                }
              }}
              className={`px-3 py-1.5 border font-bold tracking-[0.03em] transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                isLvDistributionActive
                  ? 'bg-[#ffb800] text-black border-amber-600 dark:border-[#ffb800]'
                  : 'bg-transparent border-transparent text-slate-700 dark:text-[#f0f4f8]/75 hover:border-slate-300 dark:hover:border-white/28 hover:text-slate-900 dark:hover:text-[#f0f4f8]'
              }`}
              title="LV Distribution Hierarchy Editor (MSB, Branch-Cable, Sub-DBs, DBs)"
            >
              <span>LV DISTRIBUTION</span>
            </button>

            <span className="text-slate-300 dark:text-white/20 font-bold shrink-0 select-none" aria-hidden="true">|</span>

            <button
              type="button"
              onClick={() => setActiveTab('SCH')}
              className={`px-3 py-1.5 border font-bold tracking-[0.03em] transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                activeTab === 'SCH'
                  ? 'bg-[#ffb800] text-black border-amber-600 dark:border-[#ffb800]'
                  : 'bg-transparent border-transparent text-slate-700 dark:text-[#f0f4f8]/75 hover:border-slate-300 dark:hover:border-white/28 hover:text-slate-900 dark:hover:text-[#f0f4f8]'
              }`}
              title="Interactive Riser & Floor Schematic Design (SCH)"
            >
              <Network className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'SCH' ? 'text-black' : 'text-amber-700 dark:text-[#ffb800]'}`} />
              <span>SCHEMATIC DESIGN</span>
            </button>
          </nav>

          {/* Top-Right Action Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenTemplateModal}
              className="flex items-center gap-1.5 bg-slate-50 dark:bg-black hover:bg-slate-100 dark:hover:bg-[#1a2233] text-slate-800 dark:text-[#f0f4f8] hover:text-amber-800 dark:hover:text-[#ffb800] border border-slate-300 dark:border-white/28 hover:border-amber-600 dark:hover:border-[#ffb800] px-2.5 py-1.5 font-mono text-[11px] font-bold tracking-[0.02em] transition-colors cursor-pointer min-h-[34px] whitespace-nowrap"
              title="Project Templates & Saved Configurations"
              aria-label="Project Templates"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
              <span>Templates</span>
            </button>

            <button
              type="button"
              onClick={onOpenCableScheduleModal}
              className="bg-slate-50 dark:bg-black hover:bg-slate-100 dark:hover:bg-[#1a2233] text-amber-700 dark:text-[#ffb800] border border-slate-300 dark:border-white/28 hover:border-amber-600 dark:hover:border-[#ffb800] p-1.5 transition-colors cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
              title="Cable Schedule"
              aria-label="Cable Schedule"
            >
              <Cable className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenBreakerScheduleModal}
              className="bg-slate-50 dark:bg-black hover:bg-slate-100 dark:hover:bg-[#1a2233] text-sky-700 dark:text-[#38bdf8] border border-slate-300 dark:border-white/28 hover:border-sky-500 dark:hover:border-[#38bdf8] p-1.5 transition-colors cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
              title="Breaker Schedule"
              aria-label="Breaker Schedule"
            >
              <Shield className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenFormulaModal}
              className="bg-slate-50 dark:bg-black hover:bg-slate-100 dark:hover:bg-[#1a2233] text-amber-700 dark:text-[#ffb800] border border-slate-300 dark:border-white/28 hover:border-amber-600 dark:hover:border-[#ffb800] p-1.5 transition-colors cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
              title="Formulas & Sizing Guide"
              aria-label="Formulas & Sizing Guide"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenReportModal}
              className="flex items-center gap-1.5 bg-slate-50 dark:bg-black hover:bg-slate-100 dark:hover:bg-[#1a2233] text-slate-800 dark:text-[#f0f4f8] hover:text-amber-800 dark:hover:text-[#ffb800] border border-slate-300 dark:border-white/28 hover:border-amber-600 dark:hover:border-[#ffb800] px-2.5 py-1.5 font-mono text-[11px] font-bold tracking-[0.02em] transition-colors cursor-pointer min-h-[34px] whitespace-nowrap"
              title="View & Print Report"
              aria-label="Report"
            >
              <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
              <span>Report</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

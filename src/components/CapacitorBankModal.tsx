import React from 'react';
import {
  X,
  BatteryCharging,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { MainSwitchBoard } from '../types/electrical';
import { autoConfigureCapacitorSteps } from '../utils/electricalCalculations';
import { NumericInput } from './NumericInput';

interface CapacitorBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  msb: MainSwitchBoard;
  onUpdateMsb: (updated: MainSwitchBoard) => void;
}

export const CapacitorBankModal: React.FC<CapacitorBankModalProps> = ({
  isOpen,
  onClose,
  msb,
  onUpdateMsb,
}) => {
  if (!isOpen) return null;

  const cap = msb.capacitorBankSizing;
  const vSupply = msb.vSupply ?? 420;
  const vRated = msb.vRated ?? 525;
  const stepsCount = msb.capacitorStepsCount ?? 12;
  const initialPF = msb.initialPowerFactor ?? 0.80;
  const targetPF = msb.targetPowerFactor ?? 0.99;

  // Step quantity update handler
  const handleUpdateStepQty = (sizeKVAr: number, newQty: number) => {
    const qty = Math.max(0, Math.min(32, newQty));
    const currentSteps = cap?.steps || [];
    const updated = currentSteps.map((s) =>
      s.sizeKVAr === sizeKVAr ? { sizeKVAr: s.sizeKVAr, quantity: qty } : { sizeKVAr: s.sizeKVAr, quantity: s.quantity }
    );
    onUpdateMsb({
      ...msb,
      customCapacitorSteps: updated,
    });
  };

  // Reset to auto-configured steps
  const handleAutoConfigure = () => {
    const autoAllocations = autoConfigureCapacitorSteps(
      cap?.requiredKVArRated || 0,
      stepsCount
    );
    onUpdateMsb({
      ...msb,
      customCapacitorSteps: autoAllocations,
    });
  };

  const isCovered = (cap?.totalConfiguredKVArRated || 0) >= (cap?.requiredKVArRated || 0) * 0.98;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#0f1623] max-w-4xl w-full border border-slate-300 dark:border-white/28 max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-sky-50 dark:bg-[#03142e] border border-sky-400 dark:border-[#38bdf8]/50 text-sky-700 dark:text-[#38bdf8] flex items-center justify-center">
              <BatteryCharging className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  PFC Capacitor Bank Engineering & Step Sizing
                </h3>
                <span className="font-mono text-xs bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 px-2 py-0.5 text-amber-800 dark:text-[#ffb800] font-bold">
                  {msb.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-white/55 font-mono">
                IEC 60831 & BS 7671 Automatic Step Ladder (5, 10, 20, 40, 80, 160, 320, 640 kVAr)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white p-1.5 border border-transparent hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
          {/* Top Control Bar: Vsupply, Vrated, APFC Steps, Initial PF, Target PF in a single horizontal row */}
          <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3 shrink-0">
            <div className="overflow-x-auto pb-0.5">
              <div className="grid grid-cols-5 gap-2.5 items-center text-xs min-w-[700px] sm:min-w-0">
                {/* 1. Vsupply */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-slate-600 dark:text-white/65 font-mono uppercase text-[11px] whitespace-nowrap shrink-0">
                    V<sub>supply</sub>:
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <NumericInput
                      min={100}
                      max={1000}
                      step={5}
                      allowDecimals={false}
                      fallbackValue={420}
                      value={vSupply}
                      onChange={(val) =>
                        onUpdateMsb({
                          ...msb,
                          vSupply: val,
                        })
                      }
                      className="w-full font-mono font-semibold bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1 text-slate-900 dark:text-[#f0f4f8] text-xs tabular-nums focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] pr-5"
                      aria-label="Vsupply voltage in Volts"
                    />
                    <span className="absolute right-1.5 top-1 text-[11px] text-slate-400 dark:text-white/40 font-mono pointer-events-none">
                      V
                    </span>
                  </div>
                </div>

                {/* 2. Vrated */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-slate-600 dark:text-white/65 font-mono uppercase text-[11px] whitespace-nowrap shrink-0">
                    V<sub>rated</sub>:
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <NumericInput
                      min={100}
                      max={1000}
                      step={5}
                      allowDecimals={false}
                      fallbackValue={525}
                      value={vRated}
                      onChange={(val) =>
                        onUpdateMsb({
                          ...msb,
                          vRated: val,
                        })
                      }
                      className="w-full font-mono font-semibold bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1 text-slate-900 dark:text-[#f0f4f8] text-xs tabular-nums focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] pr-5"
                      aria-label="Vrated voltage in Volts"
                    />
                    <span className="absolute right-1.5 top-1 text-[11px] text-slate-400 dark:text-white/40 font-mono pointer-events-none">
                      V
                    </span>
                  </div>
                </div>

                {/* 3. APFC Steps */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-slate-600 dark:text-white/65 font-mono uppercase text-[11px] whitespace-nowrap shrink-0">
                    APFC Steps:
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <NumericInput
                      min={1}
                      max={32}
                      step={1}
                      allowDecimals={false}
                      fallbackValue={12}
                      value={stepsCount}
                      onChange={(val) =>
                        onUpdateMsb({
                          ...msb,
                          capacitorStepsCount: val,
                        })
                      }
                      className="w-full font-mono font-semibold bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1 text-slate-900 dark:text-[#f0f4f8] text-xs tabular-nums focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] pr-8"
                      aria-label="APFC Steps Count"
                    />
                    <span className="absolute right-1.5 top-1 text-[11px] text-slate-400 dark:text-white/40 font-mono pointer-events-none">
                      steps
                    </span>
                  </div>
                </div>

                {/* 4. Initial PF */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-slate-600 dark:text-white/65 font-mono uppercase text-[11px] whitespace-nowrap shrink-0" title="Initial Power Factor">
                    PF<sub>initial</sub>:
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <NumericInput
                      min={0.50}
                      max={0.99}
                      step={0.01}
                      allowDecimals={true}
                      fallbackValue={0.80}
                      value={initialPF}
                      onChange={(val) =>
                        onUpdateMsb({
                          ...msb,
                          initialPowerFactor: val,
                        })
                      }
                      className="w-full font-mono font-semibold bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1 text-slate-900 dark:text-[#f0f4f8] text-xs tabular-nums focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800]"
                      aria-label="Initial Power Factor PFinitial"
                    />
                  </div>
                </div>

                {/* 5. Target PF */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="text-slate-600 dark:text-white/65 font-mono uppercase text-[11px] whitespace-nowrap shrink-0" title="Target Power Factor">
                    PF<sub>target</sub>:
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <NumericInput
                      min={0.70}
                      max={1.00}
                      step={0.01}
                      allowDecimals={true}
                      fallbackValue={0.99}
                      value={targetPF}
                      onChange={(val) =>
                        onUpdateMsb({
                          ...msb,
                          targetPowerFactor: val,
                        })
                      }
                      className="w-full font-mono font-semibold bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1 text-slate-900 dark:text-[#f0f4f8] text-xs tabular-nums focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800]"
                      aria-label="Target Power Factor PFtarget"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <div className="flex items-center gap-3 flex-wrap text-slate-600 dark:text-white/70">
                <span>
                  Required Q @ {vSupply}V:{' '}
                  <strong className="text-slate-900 dark:text-white">{cap?.requiredKVArSupply.toFixed(1)} kVAr</strong>
                </span>
                <span className="text-slate-300 dark:text-white/25">•</span>
                <span>
                  Ratio (V<sub>sup</sub>/V<sub>rat</sub>)<sup>2</sup>:{' '}
                  <strong className="text-sky-700 dark:text-[#38bdf8]">{cap?.ratio.toFixed(2)}</strong>
                </span>
                <span className="text-slate-300 dark:text-white/25">•</span>
                <span>
                  Required Q @ {vRated}V:{' '}
                  <strong className="text-amber-700 dark:text-[#ffb800]">{cap?.requiredKVArRated.toFixed(1)} kVAr</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 text-[11px] font-bold flex items-center gap-1 border ${
                    isCovered
                      ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                      : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                  }`}
                >
                  {isCovered ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" />
                  )}
                  {cap?.totalConfiguredKVArRated} kVAr Configured
                </span>
                <button
                  type="button"
                  onClick={handleAutoConfigure}
                  className="px-2.5 py-1 bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-[#f0f4f8] border border-slate-300 dark:border-white/28 text-[11px] font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Automatically configure optimal 5..320 kVAr step ladder based on APFC controller steps"
                >
                  <RotateCcw className="w-3 h-3 text-sky-600 dark:text-[#38bdf8]" />
                  Auto-Configure
                </button>
              </div>
            </div>
          </div>

          {/* Section Header: Capacitor Steps & MCCB Sizing Table */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/20 shrink-0">
            <div className="px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider border-b-2 border-sky-600 dark:border-[#38bdf8] text-sky-700 dark:text-[#38bdf8] flex items-center gap-1.5">
              <BatteryCharging className="w-3.5 h-3.5" />
              <span>Capacitor Steps & MCCB Sizing Table</span>
            </div>
          </div>

          {/* Step Schedule Table */}
          <div className="overflow-x-auto border border-slate-300 dark:border-white/28 bg-white dark:bg-[#070a0f]">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="bg-slate-100 dark:bg-[#080c14] text-slate-700 dark:text-white/70 font-mono uppercase tracking-wider border-b border-slate-300 dark:border-white/28 text-[10px]">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 w-28 text-center">Qty</th>
                  <th className="py-2.5 px-4 text-right">
                    Cap. Size Q <span className="text-[10px] text-slate-500 dark:text-white/45 font-normal">(@{vRated}V)</span>
                  </th>
                  <th className="py-2.5 px-4 text-right">
                    Effective Q <span className="text-[10px] text-slate-500 dark:text-white/45 font-normal">(@{vSupply}V)</span>
                  </th>
                  <th className="py-2.5 px-4 text-right font-bold text-slate-900 dark:text-white">
                    Total Q <span className="text-[10px] text-slate-500 dark:text-white/45 font-normal">(@{vRated}V)</span>
                  </th>
                  <th className="py-2.5 px-4 text-right text-slate-700 dark:text-white/70">
                    Operating Current <span className="text-[10px] text-slate-500 dark:text-white/45 font-normal">(1.5× FLC)</span>
                  </th>
                  <th className="py-2.5 px-4 text-center font-bold text-sky-700 dark:text-[#38bdf8]">
                    Proposed MCCB
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/12 text-[11px]">
                {cap?.steps.map((step, idx) => (
                  <tr
                    key={step.sizeKVAr}
                    className={`transition-colors ${
                      step.quantity > 0 ? 'bg-white dark:bg-[#0f1623] hover:bg-slate-50 dark:hover:bg-white/[0.04]' : 'bg-slate-50/70 dark:bg-[#070a0f] text-slate-400 dark:text-white/35'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center text-slate-400 dark:text-white/45">{idx + 1}</td>
                    {/* Qty with increment/decrement buttons */}
                    <td className="py-2.5 px-3 text-center">
                      <div className="inline-flex items-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleUpdateStepQty(step.sizeKVAr, step.quantity - 1)}
                          disabled={step.quantity <= 0}
                          className="px-2 py-0.5 text-slate-600 dark:text-white/60 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min="0"
                          max="32"
                          value={step.quantity}
                          onChange={(e) =>
                            handleUpdateStepQty(step.sizeKVAr, parseInt(e.target.value) || 0)
                          }
                          className="w-10 text-center font-bold text-slate-900 dark:text-white bg-white dark:bg-black text-xs py-0.5 border-x border-slate-200 dark:border-white/20 focus:outline-none no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateStepQty(step.sizeKVAr, step.quantity + 1)}
                          className="px-2 py-0.5 text-slate-600 dark:text-white/60 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 dark:text-[#f0f4f8]">
                      {step.sizeKVAr} kVAr
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-600 dark:text-white/65">
                      {step.quantity > 0
                        ? `${(step.sizeKVAr * cap.ratio).toFixed(1)} kVAr`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-amber-700 dark:text-[#ffb800]">
                      {step.quantity > 0 ? `${step.totalKVArRated} kVAr` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-700 dark:text-white/75">
                      {step.quantity > 0 ? `${step.operatingCurrentAmps.toFixed(2)} A` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      {step.quantity > 0 ? (
                        <span className="inline-block px-2.5 py-0.5 font-bold text-sky-700 dark:text-[#38bdf8] bg-sky-50 dark:bg-[#03142e] border border-sky-400 dark:border-[#38bdf8]/50">
                          {step.proposedMCCBRating} A
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-white/25">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* Totals & Main Breaker Row */}
              <tfoot>
                <tr className="bg-slate-100 dark:bg-black font-bold text-slate-900 dark:text-white border-t border-slate-300 dark:border-white/28">
                  <td colSpan={2} className="py-3 px-3 text-center">
                    Total: {cap?.totalConfiguredSteps} / {stepsCount} Steps
                  </td>
                  <td className="py-3 px-4 text-right text-slate-500 dark:text-white/60">
                    Req: {cap?.requiredKVArRated.toFixed(1)}k
                  </td>
                  <td className="py-3 px-4 text-right text-slate-600 dark:text-white/65">
                    {cap?.totalConfiguredKVArSupply.toFixed(1)} kVAr
                  </td>
                  <td className="py-3 px-4 text-right text-amber-700 dark:text-[#ffb800] text-sm">
                    {cap?.totalConfiguredKVArRated} kVAr
                  </td>
                  <td className="py-3 px-4 text-right text-slate-900 dark:text-white">
                    I<sub>cap</sub> = {cap?.mainIncomerCurrentAmps.toFixed(1)} A
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className="inline-flex items-center gap-1 px-3 py-1 bg-[#ffb800] text-black font-bold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {cap?.mainIncomerBreakerRating} A
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Engineering Summary Card */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-sky-50 dark:bg-[#03142e] border border-sky-400 dark:border-[#38bdf8]/50 p-3 space-y-1">
              <span className="text-[10px] font-mono font-bold text-sky-700 dark:text-[#38bdf8] uppercase tracking-wider block">
                Main Breaker & Incomer
              </span>
              <span className="text-lg font-bold font-mono text-slate-900 dark:text-white block tabular-nums">
                {cap?.mainIncomerBreakerRating} A MCCB / ACB
              </span>
              <span className="text-xs text-sky-700/90 dark:text-[#38bdf8]/80 font-mono block tabular-nums">
                I<sub>cap</sub> = {cap?.mainIncomerCurrentAmps.toFixed(1)} A (F = 1.5 Safety Factor)
              </span>
            </div>

            <div className="bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 p-3 space-y-1">
              <span className="text-[10px] font-mono font-bold text-emerald-700 dark:text-[#34d399] uppercase tracking-wider block">
                Effective Reactive Output
              </span>
              <span className="text-lg font-bold font-mono text-slate-900 dark:text-white block tabular-nums">
                {cap?.totalConfiguredKVArSupply.toFixed(1)} kVAr @ {vSupply}V
              </span>
              <span className="text-xs text-emerald-700/90 dark:text-[#34d399]/80 font-mono block tabular-nums">
                Target: {cap?.requiredKVArSupply.toFixed(1)} kVAr ({initialPF.toFixed(2)} → {targetPF.toFixed(2)})
              </span>
            </div>

            <div className="bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 p-3 space-y-1">
              <span className="text-[10px] font-mono font-bold text-amber-800 dark:text-[#ffb800] uppercase tracking-wider block">
                Harmonic Reactor Filter
              </span>
              <span className="text-sm font-bold font-mono text-slate-900 dark:text-white block mt-1">
                7% Detuned (189 Hz)
              </span>
              <span className="text-xs text-amber-800/85 dark:text-[#ffb800]/80 block">
                Protects 525V capacitors from 5th/7th harmonic resonance
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-100 dark:bg-black border-t border-slate-300 dark:border-white/28 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-600 dark:text-white/60 font-mono tabular-nums">
            Configured: <strong className="text-slate-900 dark:text-white">{cap?.totalConfiguredKVArRated} kVAr</strong> ({cap?.totalConfiguredSteps} steps)
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

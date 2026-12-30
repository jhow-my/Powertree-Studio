import React from 'react';
import { X, BookOpen, Layers, ShieldCheck, Zap } from 'lucide-react';

interface FormulaExplainerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FormulaExplainerModal: React.FC<FormulaExplainerModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#0f1623] max-w-3xl w-full border border-slate-300 dark:border-white/28 max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 text-amber-700 dark:text-[#ffb800] flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Electrical Maximum Demand & Sizing Methodology
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-white/55 font-mono">
                Standard Engineering Hierarchy: DB → Sub-DB → MSB Plant
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 p-1.5 border border-transparent hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Section 1: DB Level */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              <span className="w-5 h-5 bg-[#ffb800] text-black text-xs flex items-center justify-center font-mono font-bold">
                1
              </span>
              <span>Level 1: Final Distribution Board (DB) Calculation</span>
            </div>

            <div className="bg-slate-50 dark:bg-[#070a0f] p-4 border border-slate-200 dark:border-white/20 text-xs space-y-2.5 font-mono">
              <p className="text-slate-700 dark:text-white/75 font-sans">
                <strong className="text-slate-900 dark:text-white">Process:</strong> Group final sub-circuits (lighting, socket outlets, HVAC,
                appliances), apply circuit-specific diversity factor (DF), and aggregate to obtain DB
                Maximum Demand.
              </p>

              <div className="bg-white dark:bg-[#0f1623] p-3 border border-slate-200 dark:border-white/15 space-y-1.5 text-slate-800 dark:text-[#f0f4f8]">
                <div>
                  <span className="text-slate-500 dark:text-white/55">Connected Load (CL):</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">CL_kW = (Quantity × Unit_Watts) / 1000</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Circuit Maximum Demand:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">MD_circuit_kW = CL_kW × DF_circuit</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Circuit Design Current (Ib):</span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/70">
                    1-Phase: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Ib = (MD_kVA × 1000) / V_LN</code>
                  </span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/70">
                    3-Phase: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Ib = (MD_kVA × 1000) / (√3 × V_LL)</code>
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Automatic Breaker Sizing Rule:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">In ≥ Ib</code> (Nearest standard rating e.g., 10A, 16A, 20A, 32A).
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">DB Maximum Demand & Design Current (Ib):</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">DB_MD_kW = (∑ MD_circuit_kW) × DF_board</code>
                  <span className="block text-[11px] text-slate-500 dark:text-white/50 font-sans mt-0.5">
                    Design Current (Ib) strictly represents diversified operational demand without artificial inflation.
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Overcurrent Protective Device (Breaker) Sizing:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Required Breaker Capacity ≥ Ib / Utilization</code>
                  <span className="block text-[11px] text-slate-500 dark:text-white/50 font-sans mt-0.5">
                    Utilization factor (e.g., 0.80 = 80%) ensures protective devices operate safely within continuous capacity without nuisance tripping while allowing controlled headroom.
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">DB Incomer Sizing (3-Phase vs 1-Phase Option):</span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/70">
                    3-Phase DB: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_incomer = max(I_balanced, max(I_R, I_Y, I_B))</code> where <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_balanced = (DB_MD_kVA × 1000) / (√3 × V_LL)</code>. Sized to accommodate the heaviest loaded phase to prevent individual breaker poles from tripping.
                  </span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/70">
                    1-Phase DB: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_incomer = (DB_MD_kVA × 1000) / V_LN</code> → 2-Pole Incomer (Phase + Neutral) & 3-Core Cable.
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Phase Unbalance % (3-Phase Boards):</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Unbalance = [(I_max - I_min) / I_avg] × 100%</code>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-white/15">
                  <span className="font-bold text-amber-700 dark:text-[#ffb800]">Cable Voltage Drop (ΔV) Calculation (BS 7671 Appendix 4 / IEC 60364-5-52):</span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/80">
                    Absolute Drop: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">ΔV (Volts) = (mV/A/m × Ib × L) / 1000</code>
                  </span>
                  <br />
                  <span className="pl-4 text-slate-700 dark:text-white/80">
                    Percentage Drop: <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">% Drop = (ΔV / V_system) × 100%</code>
                  </span>
                  <div className="mt-2 pl-4 text-[11px] text-slate-700 dark:text-white/75 font-sans space-y-1 bg-amber-50 dark:bg-[#1a1303] p-2.5 border border-amber-300 dark:border-[#ffb800]/40">
                    <span className="font-semibold text-amber-800 dark:text-[#ffb800] block font-mono text-xs">
                      Hierarchical Upstream Voltage Drop Validation (≤ 4.0% Overall Budget from MSB):
                    </span>
                    <div>
                      • <strong className="text-slate-900 dark:text-white">Sub-DBs (fed directly from MSB):</strong> Maximum allowable voltage drop check figure remains <code className="bg-white dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">≤ 4.0% OK</code>.
                    </div>
                    <div>
                      • <strong className="text-slate-900 dark:text-white">DBs fed directly from MSB:</strong> Maximum allowable voltage drop check figure remains <code className="bg-white dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">≤ 4.0% OK</code>.
                    </div>
                    <div>
                      • <strong className="text-slate-900 dark:text-white">DBs fed from Sub-DBs:</strong> Maximum allowable check figure is dynamically adjusted:
                      <code className="block mt-1 ml-2 bg-white dark:bg-black px-2 py-1 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">
                        Allowable DB Limit = 4.0% - (Parent Sub-DB % Voltage Drop)
                      </code>
                      <span className="text-slate-600 dark:text-white/55 text-[10.5px] block mt-1 ml-2">
                        e.g., if parent Sub-DB drop is 1.20%, DB allowable limit is <strong className="text-emerald-700 dark:text-[#34d399]">≤ 2.80% OK</strong>, ensuring cumulative drop (1.20% + 2.80%) ≤ 4.00% from MSB.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Sub-DB Level */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              <span className="w-5 h-5 bg-[#38bdf8] text-black text-xs flex items-center justify-center font-mono font-bold">
                2
              </span>
              <span>Level 2: Sub-Distribution Board (SB / Sub-DB) Calculation</span>
            </div>

            <div className="bg-slate-50 dark:bg-[#070a0f] p-4 border border-slate-200 dark:border-white/20 text-xs space-y-2.5 font-mono">
              <p className="text-slate-700 dark:text-white/75 font-sans">
                <strong className="text-slate-900 dark:text-white">Process:</strong> Sum all linked DB Maximum Demands, then apply the Sub-DB group
                diversity factor (typically 0.75 to 0.90) to account for non-coincident peak hours
                between different floor areas or tenant zones.
              </p>

              <div className="bg-white dark:bg-[#0f1623] p-3 border border-slate-200 dark:border-white/15 space-y-1.5 text-slate-800 dark:text-[#f0f4f8]">
                <div>
                  <span className="text-slate-500 dark:text-white/55">Sub-DB Maximum Demand:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">SubDB_MD_kW = (∑ DB_MD_kW) × DF_group</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Sub-DB Incomer Current (Ib):</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_SB = (SubDB_MD_kVA × 1000) / (√3 × V_LL)</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Sub-DB Incomer Breaker Sizing:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Required Breaker Capacity ≥ I_SB / Utilization</code>
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: MSB Level */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              <span className="w-5 h-5 bg-[#34d399] text-black text-xs flex items-center justify-center font-mono font-bold">
                3
              </span>
              <span>Level 3: Main Switch Board (MSB) & Plant Sizing</span>
            </div>

            <div className="bg-slate-50 dark:bg-[#070a0f] p-4 border border-slate-200 dark:border-white/20 text-xs space-y-2.5 font-mono">
              <p className="text-slate-700 dark:text-white/75 font-sans">
                <strong className="text-slate-900 dark:text-white">Process:</strong> Sum Sub-DB Maximum Demands + Add Direct Major Equipment (Central
                Chillers, Elevators, Fire Pumps) → Apply Overall Building Diversity Factor → Total Plant
                Maximum Demand.
              </p>

              <div className="bg-white dark:bg-[#0f1623] p-3 border border-slate-200 dark:border-white/15 space-y-2 text-slate-800 dark:text-[#f0f4f8]">
                <div>
                  <span className="text-slate-500 dark:text-white/55">Total Plant Maximum Demand:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Plant_MD_kW = (∑ SubDB_MD_kW + ∑ MajorLoads_MD_kW) × DF_building</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Main Busbar Current:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_MSB = (Plant_MD_kVA × 1000) / (√3 × V_LL)</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Main Incomer Breaker Sizing:</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Required Breaker Capacity ≥ I_MSB / TX_Utilization</code> (e.g., at 0.80 (80%) utilization, sized In ≥ I_MSB / 0.80 across MCB, MCCB, ACB range).
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500 dark:text-white/55">Main Busbar Sizing & Thermal Withstand (IEC 61439 & IEC 60865):</span>
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 1 (Continuous Ampacity): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">A_req = I_D / J</code> (Target Current Density: Cu = 1.4 A/mm², Al = 0.7 A/mm²).
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 2 (Short-Circuit Thermal Withstand): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">A_min ≥ (I_cw × √t) / k</code> (Default I_cw = 65 kA, t = 1.0 s, k_Cu = 143, k_Al = 110).
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 3 (Sizing Selection): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">A_design = max(A_req, A_min)</code>. Sized to standard busbar reference table (e.g. 1200 mm² = 2 × 100 × 6mm). Thinner parallel bars enhance heat dissipation and mitigate skin effect at 50/60 Hz.
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-white/55">Transformer Sizing (IEC 60076):</span>{' '}
                  <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">kVA_target = Plant_MD_kVA / TX_Utilization</code>. Sized to standard ratings
                  [500, 630, 800, 1000, 1250, 1600, 2000, 2500 kVA] operating at target utilization.
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-600 dark:text-white/55 font-semibold">Emergency Diesel Generator Sizing (ISO 8528 / NFPA 110):</span>
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 1 (Basis Load S_basis across Scopes):
                    <div className="pl-3 space-y-0.5 mt-0.5 text-[11px]">
                      <div>• <b className="text-slate-900 dark:text-white">Scope A (Fire Lift-Safety + Essential):</b> <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_basis = Σ(Fire Lift-Safety Feeders) + Σ(Essential Feeders) + Σ(Essential Major Loads)</code>.</div>
                      <div>• <b className="text-slate-900 dark:text-white">Scope B (Fire Lift-Safety Load ONLY):</b> <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_basis = Σ(Fire Lift-Safety Feeders & Fire Pump/Elevator Loads)</code>.</div>
                      <div>• <b className="text-slate-900 dark:text-white">Scope C (Essential Load ONLY):</b> <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_basis = Σ(Essential Feeders & Essential Facility Loads)</code>.</div>
                      <div>• <b className="text-slate-900 dark:text-white">Scope D (100% Full Plant Standby):</b> <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_basis = Total Plant Maximum Demand kVA</code>.</div>
                    </div>
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 2 (Motor Inrush & Headroom): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_required = S_basis × 1.25</code> (+25% safety margin accommodates motor DOL/soft starting inrush currents and Class G2/G3 step-load voltage dip mitigation).
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 3 (Standard Commercial Rating): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_prime = min&#123; r ∈ STANDARD_RATINGS | r ≥ S_required &#125;</code> from standard commercial ratings [50, 75, 100, 150, 200, 250, 300, 350, 400, 500, 650, 800, 1000, 1250, 1500, 1750, 2000, 2500, 3000, 3500 kVA].
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 4 (Standby Rating): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">S_standby = round(S_prime × 1.10)</code> (Standby power ESP rating provides 10% emergency overload capacity).
                  </div>
                  <div className="pl-4 text-slate-700 dark:text-white/70">
                    Step 5 (Full Load Current): <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_FLC = (S_prime × 1000) / (√3 × V_LL)</code>.
                  </div>
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500 dark:text-white/55">Capacitor Bank (PFC) Base Reactive Sizing:</span>{' '}
                    <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Q_supply (kVAr) = Plant_MD_kW × [tan(θ1) - tan(θ2)]</code> where <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">θ1 = arccos(PF_initial)</code>, <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">θ2 = arccos(PF_target)</code>.
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white/55">Voltage De-rating & Rated Nameplate Rating:</span>{' '}
                    <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">Q_rated = Q_supply × (V_rated / V_supply)²</code> (e.g. at V_rated = 525V & V_supply = 420V, Ratio = 0.64, so 525V capacitors require 1.5625x nameplate rating).
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white/55">Automatic APFC Step Ladder (Binary Stepping):</span>{' '}
                    Configures 5, 10, 20, 40, 80, 160, 320, 640 kVAr stages according to controller steps (default 12 steps) with fine-tuning stages and bulk stages.
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white/55">Step & Main Incomer Breaker Sizing (IEC 60831):</span>{' '}
                    <code className="bg-amber-50 dark:bg-black px-1 py-0.5 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-white/15 font-mono">I_cap = (V_supply / V_rated)² × [Q_rated × 1000 / (√3 × V_supply)] × 1.5</code> (1.5x safety factor accounts for harmonics, tolerance, and inrush). MCCBs selected to standard ratings [15, 30, 60, 125, 250, 500, 1600 A].
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

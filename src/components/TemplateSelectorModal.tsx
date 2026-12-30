import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Check,
  LayoutTemplate,
  Building2,
  Building,
  Home,
  FileCode,
  Sliders,
  Info,
  FileUp,
  FileDown,
  Sparkles,
  ChevronDown,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { ElectricalProject } from '../types/electrical';
import {
  getStandardPresets,
  prepareProjectFromTemplate,
  computeTemplateStats,
} from '../utils/templateManager';
import {
  exportProjectToExcel,
  parseExcelToProject,
} from '../utils/excelProjectHandler';
import {
  exportProjectToCSV,
  parseCSVToProject,
} from '../utils/csvProjectHandler';
import { createBlankProject } from '../utils/sampleProjects';

interface TemplateSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProject?: ElectricalProject;
  activePresetId?: string;
  isModified?: boolean;
  onApplyTemplate: (project: ElectricalProject, templateId?: string) => void;
}

export const TemplateSelectorModal: React.FC<TemplateSelectorModalProps> = ({
  isOpen,
  onClose,
  currentProject,
  activePresetId = 'preset-blank',
  isModified = false,
  onApplyTemplate,
}) => {
  const standardPresets = getStandardPresets();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() =>
    isModified ? 'custom' : activePresetId || 'preset-blank'
  );

  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);

  const [notification, setNotification] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(null);
    }, 4500);
  };

  // Close export dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    if (isExportMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExportMenuOpen]);

  // Automatically shift selection when modal opens:
  useEffect(() => {
    if (isOpen) {
      if (isModified) {
        setSelectedTemplateId('custom');
      } else {
        setSelectedTemplateId(activePresetId || 'preset-blank');
      }
      setNotification(null);
      setIsExportMenuOpen(false);
    }
  }, [isOpen, isModified, activePresetId]);

  if (!isOpen) return null;

  const isCustomSelected = selectedTemplateId === 'custom';

  // Handle Apply Template (only on clicking Apply button)
  const handleApplySelected = () => {
    if (isCustomSelected) {
      // Keep currently active modified configuration
      onClose();
      return;
    }
    const targetPreset = standardPresets.find((t) => t.id === selectedTemplateId);
    if (!targetPreset) return;
    const readyProject = prepareProjectFromTemplate(targetPreset, {
      cableSchedule: currentProject?.cableSchedule,
      cableDefinitions: currentProject?.cableDefinitions,
    });
    onApplyTemplate(readyProject, targetPreset.id);
    onClose();
  };

  // 1. Export Project to Excel (.xlsx) with all sheets, multiple MSBs, and cable schedules
  const handleExportExcel = () => {
    setIsExportMenuOpen(false);
    if (!currentProject) {
      showNotification('No project data available to export.', 'error');
      return;
    }
    try {
      const projName = currentProject.name || 'Electrical_Project';
      const sanitized = projName.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 30);
      exportProjectToExcel(currentProject, `${sanitized}_Load_Schedule.xlsx`);
      showNotification('Project exported to Excel.', 'success');
    } catch (err: any) {
      showNotification(`Export failed: ${err.message || 'Unknown error'}`, 'error');
    }
  };

  // 2. Export Project Template as JSON (.json)
  const handleExportJSON = () => {
    setIsExportMenuOpen(false);
    if (!currentProject) {
      showNotification('No project data available to export.', 'error');
      return;
    }
    try {
      const projName = currentProject.name || 'Electrical_Project';
      const sanitized = projName.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 30);
      const {
        cableSchedule: _omittedCableSchedule,
        cableDefinitions: _omittedCableDefinitions,
        ...projectWithoutSchedules
      } = currentProject;
      const templateData = {
        version: '2.0',
        exportedAt: new Date().toISOString(),
        name: currentProject.name,
        description: currentProject.description,
        projectData: projectWithoutSchedules,
        stats: computeTemplateStats(currentProject),
      };
      const jsonStr = JSON.stringify(templateData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${sanitized}_Template.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showNotification('Project template exported as JSON file.', 'success');
    } catch (err: any) {
      showNotification(`JSON export failed: ${err.message || 'Unknown error'}`, 'error');
    }
  };

  // 3. Export Project as CSV (.csv)
  const handleExportCSVFile = () => {
    setIsExportMenuOpen(false);
    if (!currentProject) {
      showNotification('No project data available to export.', 'error');
      return;
    }
    try {
      const projName = currentProject.name || 'Electrical_Project';
      const sanitized = projName.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 30);
      exportProjectToCSV(currentProject, `${sanitized}_Load_Schedule.csv`);
      showNotification('Project exported as CSV file.', 'success');
    } catch (err: any) {
      showNotification(`CSV export failed: ${err.message || 'Unknown error'}`, 'error');
    }
  };

  // Open file selector for Import (.xlsx, .xls, .csv, .json)
  const handleImportClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fallback = currentProject || createBlankProject();
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.json')) {
      const textReader = new FileReader();
      textReader.onload = (evt) => {
        try {
          const jsonText = evt.target?.result as string;
          if (!jsonText) {
            throw new Error('Unable to read the uploaded JSON template file.');
          }
          const parsed = JSON.parse(jsonText);
          const projectPayload: ElectricalProject = parsed.projectData || parsed;
          if (!projectPayload || (!projectPayload.dbs && !projectPayload.msb && !projectPayload.msbs)) {
            throw new Error('Invalid project template JSON: missing electrical distribution structure.');
          }
          if (projectPayload.dbs) {
            projectPayload.dbs.forEach((d) => {
              d.name = d.name !== undefined && d.name !== null ? String(d.name).trim() : '';
              if (d.circuits) {
                d.circuits.forEach((c) => {
                  if (c.quantity !== undefined && c.quantity !== null && String(c.quantity).trim() !== '' && !isNaN(Number(c.quantity))) {
                    c.quantity = Math.max(0, Math.round(Number(c.quantity)));
                  }
                });
              }
            });
          }
          if (projectPayload.subDbs) {
            projectPayload.subDbs.forEach((s) => {
              s.name = s.name !== undefined && s.name !== null ? String(s.name).trim() : '';
            });
          }
          if (projectPayload.msb) {
            projectPayload.msb.name = projectPayload.msb.name !== undefined && projectPayload.msb.name !== null ? String(projectPayload.msb.name).trim() : '';
          }
          if (projectPayload.msbs) {
            projectPayload.msbs.forEach((m) => {
              m.name = m.name !== undefined && m.name !== null ? String(m.name).trim() : '';
            });
          }
          const readyProject = prepareProjectFromTemplate(
            {
              id: parsed.id || 'template-imported',
              name: parsed.name || projectPayload.name || 'Imported Template',
              description: parsed.description || projectPayload.description || '',
              category: 'USER',
              dateCreated: parsed.dateCreated || new Date().toISOString(),
              projectData: projectPayload,
              stats: computeTemplateStats(projectPayload),
            },
            {
              cableSchedule: fallback.cableSchedule,
              cableDefinitions: fallback.cableDefinitions,
            }
          );
          onApplyTemplate(readyProject, 'custom');
          setSelectedTemplateId('custom');
          showNotification(
            `Template "${readyProject.name}" imported successfully (${readyProject.dbs?.length || 0} DBs restored).`,
            'success'
          );
        } catch (err: any) {
          showNotification(`Import failed: ${err.message || 'Invalid JSON template file.'}`, 'error');
        }
      };
      textReader.onerror = () => {
        showNotification('Error reading JSON template file.', 'error');
      };
      textReader.readAsText(file, 'utf-8');
    } else if (fileName.endsWith('.csv')) {
      const textReader = new FileReader();
      textReader.onload = (evt) => {
        try {
          const csvText = evt.target?.result as string;
          if (!csvText) {
            throw new Error('Unable to read the uploaded CSV template file.');
          }
          const { project: importedProject, summary } = parseCSVToProject(csvText, fallback);
          onApplyTemplate(importedProject, 'custom');
          setSelectedTemplateId('custom');
          showNotification(summary || 'CSV template imported successfully.', 'success');
        } catch (err: any) {
          showNotification(`Import failed: ${err.message || 'Invalid CSV template file.'}`, 'error');
        }
      };
      textReader.onerror = () => {
        showNotification('Error reading CSV template file.', 'error');
      };
      textReader.readAsText(file, 'utf-8');
    } else {
      const binaryReader = new FileReader();
      binaryReader.onload = (evt) => {
        try {
          const arrayBuffer = evt.target?.result as ArrayBuffer;
          if (!arrayBuffer) {
            throw new Error('Unable to read the uploaded template file.');
          }
          const { project: importedProject, summary } = parseExcelToProject(arrayBuffer, fallback);

          // Apply imported project as custom template data while preserving active cable & breaker schedules
          onApplyTemplate(importedProject, 'custom');
          setSelectedTemplateId('custom');
          showNotification(summary || 'Excel template imported successfully.', 'success');
        } catch (err: any) {
          showNotification(`Import failed: ${err.message || 'Invalid Excel template file.'}`, 'error');
        }
      };
      binaryReader.onerror = () => {
        showNotification('Error reading Excel template file.', 'error');
      };
      binaryReader.readAsArrayBuffer(file);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-[#0f1623] max-w-2xl w-full border border-slate-300 dark:border-white/28 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Hidden File Input for Excel/CSV/JSON Import */}
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept=".xlsx,.xls,.csv,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/json"
          className="hidden"
        />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 flex items-center justify-center text-amber-700 dark:text-[#ffb800]">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                Project Templates
              </h3>
              <p className="text-[11px] font-mono text-slate-500 dark:text-white/55">
                Select a template, import (.xlsx / .csv / .json), or export your current project.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white p-1.5 border border-transparent hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3 min-h-0">
          {/* Notification Toast */}
          {notification && (
            <div
              className={`p-2.5 text-xs font-mono flex items-center gap-2 transition-all shrink-0 border ${
                notification.type === 'success'
                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60'
              }`}
            >
              <Sparkles
                className={`w-4 h-4 shrink-0 ${
                  notification.type === 'success' ? 'text-emerald-700 dark:text-[#34d399]' : 'text-rose-700 dark:text-[#fb7185]'
                }`}
              />
              <span className="truncate">{notification.message}</span>
            </div>
          )}

          {/* Scrollable Templates List */}
          <div className="overflow-y-auto space-y-2.5 pr-1 flex-1 min-h-0">
            {/* Built-in Presets */}
            {standardPresets.map((template) => {
              const isSelected = selectedTemplateId === template.id;

              return (
                <div
                  key={template.id}
                  onClick={() => setSelectedTemplateId(template.id)}
                  className={`group relative p-3.5 sm:p-4 border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'border-amber-500 dark:border-[#ffb800] bg-amber-50 dark:bg-[#1a1303]'
                      : 'border-slate-200 dark:border-white/20 bg-slate-50 dark:bg-[#070a0f] hover:border-slate-400 dark:hover:border-white/40 hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {/* Left Column: Icon + Info */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    {/* Icon */}
                    <div
                      className={`w-10 h-10 flex items-center justify-center shrink-0 border ${
                        template.id.includes('commercial')
                          ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/40'
                          : template.id.includes('management')
                          ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/40'
                          : template.id.includes('residential')
                          ? 'bg-indigo-50 dark:bg-[#171538] text-indigo-700 dark:text-[#a5b4fc] border-indigo-400 dark:border-[#818cf8]/40'
                          : 'bg-white dark:bg-black text-slate-600 dark:text-white/60 border-slate-300 dark:border-white/20'
                      }`}
                    >
                      {template.id.includes('commercial') ? (
                        <Building2 className="w-5 h-5" />
                      ) : template.id.includes('management') ? (
                        <Building className="w-5 h-5" />
                      ) : template.id.includes('residential') ? (
                        <Home className="w-5 h-5" />
                      ) : (
                        <FileCode className="w-5 h-5" />
                      )}
                    </div>

                    {/* Template Title & Description */}
                    <div className="min-w-0">
                      <span
                        className={`text-sm font-display font-bold block ${
                          isSelected ? 'text-amber-800 dark:text-[#ffb800]' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {template.name}
                      </span>
                      <p className="text-xs text-slate-600 dark:text-white/60 mt-0.5 leading-relaxed">
                        {template.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Custom Template State/Option */}
            <div
              onClick={() => {
                if (isModified) {
                  setSelectedTemplateId('custom');
                }
              }}
              className={`group relative p-3.5 sm:p-4 border transition-all flex items-center justify-between gap-3 ${
                !isModified
                  ? 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#070a0f] opacity-50 cursor-not-allowed'
                  : isCustomSelected
                  ? 'border-amber-500 dark:border-[#ffb800] bg-amber-50 dark:bg-[#1a1303] cursor-pointer'
                  : 'border-slate-200 dark:border-white/20 bg-slate-50 dark:bg-[#070a0f] hover:border-slate-400 dark:hover:border-white/40 hover:bg-slate-100 dark:hover:bg-white/[0.04] cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {/* Icon */}
                <div
                  className={`w-10 h-10 flex items-center justify-center shrink-0 border ${
                    isCustomSelected || isModified
                      ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-700 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                      : 'bg-white dark:bg-black text-slate-400 dark:text-white/35 border-slate-200 dark:border-white/15'
                  }`}
                >
                  <Sliders className="w-5 h-5" />
                </div>

                {/* Info */}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-display font-bold block ${
                        isCustomSelected ? 'text-amber-800 dark:text-[#ffb800]' : isModified ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-white/45'
                      }`}
                    >
                      Custom
                    </span>
                    {isModified && (
                      <span className="text-[10px] font-mono font-bold uppercase bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] px-2 py-0.5 border border-amber-400 dark:border-[#ffb800]/50">
                        Modified
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-white/60 mt-0.5 leading-relaxed">
                    {isModified
                      ? 'Active working configuration with user-modified electrical parameters and distribution layout.'
                      : 'Automatically activates when changes are made to any preset template or an external file is imported.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer: Import, Export, and Apply buttons */}
        <div className="px-5 py-3 bg-slate-100 dark:bg-black border-t border-slate-300 dark:border-white/28 flex items-center justify-between text-xs text-slate-600 dark:text-white/60 shrink-0 flex-wrap gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <Info className="w-3.5 h-3.5 text-slate-400 dark:text-white/40 shrink-0" />
            <span className="text-[11px] truncate">
              Export captures all MSB tabs, Branch-Cables, Sub-DBs, DBs, and schedules.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Import Button */}
            <button
              type="button"
              onClick={handleImportClick}
              className="px-3 py-1.5 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border bg-white dark:bg-[#0f1623] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/28"
              title="Import project from Excel (.xlsx), JSON template (.json), or CSV file"
            >
              <FileUp className="w-3.5 h-3.5 text-sky-700 dark:text-[#38bdf8] shrink-0" />
              <span>Import</span>
            </button>

            {/* Export Dropdown Button */}
            <div className="relative" ref={exportMenuRef}>
              <div className="inline-flex">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="px-3 py-1.5 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-[#34d399]/20 text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50"
                  title="Export complete project data to Excel (.xlsx)"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsExportMenuOpen((prev) => !prev)}
                  className="px-1.5 py-1.5 text-xs font-semibold flex items-center transition-colors cursor-pointer border-t border-r border-b border-l-0 bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-[#34d399]/20 text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50"
                  title="Choose export format (Excel, JSON template, CSV)"
                  aria-expanded={isExportMenuOpen}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      isExportMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {/* Dropdown Menu */}
              {isExportMenuOpen && (
                <div className="absolute right-0 bottom-full mb-1.5 w-60 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-lg py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1 text-[10px] font-mono font-bold text-slate-500 dark:text-white/45 uppercase tracking-wider border-b border-slate-200 dark:border-white/15">
                    Export Options
                  </div>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-[#f0f4f8] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-[#34d399] shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Excel Workbook (.xlsx)</div>
                      <div className="text-[10px] text-slate-500 dark:text-white/50 font-mono">7 sheets, project data &amp; presets</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJSON}
                    className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-[#f0f4f8] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileCode className="w-4 h-4 text-amber-700 dark:text-[#ffb800] shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Project Template (.json)</div>
                      <div className="text-[10px] text-slate-500 dark:text-white/50 font-mono">Lossless template backup & restore</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCSVFile}
                    className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-[#f0f4f8] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FileText className="w-4 h-4 text-sky-700 dark:text-[#38bdf8] shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">CSV Spreadsheet (.csv)</div>
                      <div className="text-[10px] text-slate-500 dark:text-white/50 font-mono">Plain text tabular schedule</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Apply Button */}
            <button
              type="button"
              onClick={handleApplySelected}
              disabled={isCustomSelected && isModified}
              className={`px-4 py-1.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                isCustomSelected && isModified
                  ? 'bg-slate-200 dark:bg-white/10 text-slate-400 dark:text-white/35 cursor-default border border-slate-300 dark:border-white/15'
                  : 'bg-[#ffb800] hover:bg-amber-300 text-black cursor-pointer'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isCustomSelected && isModified ? 'Current' : 'Apply'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

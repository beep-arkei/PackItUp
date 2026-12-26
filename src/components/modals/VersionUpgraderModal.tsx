import React, { useMemo, useState } from 'react';
import { KNOWN_PACK_FORMATS } from '../../core/minecraftVersions';
import {
  UPGRADE_RULE_META,
  analyzePackUpgrade,
  executePackUpgrade,
  type UpgradeRuleId,
  type UpgradeTarget,
} from '../../core/packUpgrader';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

export const VersionUpgraderModal: React.FC = () => {
  const {
    activeProject,
    editsMap,
    jars,
    saveDeltaProject,
    applyBatchEdits,
    updateActiveProject,
    setMigrationIssues,
    setNavMode,
    setActiveModal,
    pushToast,
  } = useProject();

  const targetOptions = useMemo<UpgradeTarget[]>(() => {
    const out: UpgradeTarget[] = [];
    const seen = new Set<string>();
    for (const j of jars) {
      const key = `${j.versionName}:${j.packFormat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        versionLabel: j.versionName,
        packFormat: j.packFormat,
        minFormat: j.minFormat,
        maxFormat: j.maxFormat,
      });
    }
    for (const k of KNOWN_PACK_FORMATS) {
      const key = `${k.label}:${k.packFormat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        versionLabel: k.label,
        packFormat: k.packFormat,
        minFormat: k.isRangeFormat ? [k.packFormat, 0] : undefined,
        maxFormat: k.isRangeFormat ? [k.packFormat, 0] : undefined,
      });
    }
    return out;
  }, [jars]);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [enabledRules, setEnabledRules] = useState<Set<UpgradeRuleId>>(
    () => new Set(UPGRADE_RULE_META.map((r) => r.id))
  );
  const [expandedRule, setExpandedRule] = useState<UpgradeRuleId | null>(null);
  const [saveBackup, setSaveBackup] = useState(true);
  const [running, setRunning] = useState(false);

  const selectedTarget = targetOptions[selectedIdx] ?? targetOptions[0];

  const plan = useMemo(() => {
    if (!activeProject || !selectedTarget) return null;
    return analyzePackUpgrade(activeProject, editsMap, selectedTarget);
  }, [activeProject, editsMap, selectedTarget]);

  const toggleRule = (id: UpgradeRuleId) => {
    setEnabledRules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRunUpgrade = async () => {
    if (!activeProject || !plan) return;
    setRunning(true);
    try {
      if (saveBackup) {
        await saveDeltaProject();
      }
      const res = await executePackUpgrade(plan, enabledRules, editsMap, activeProject);
      if (res.updates.length > 0 || res.deletions.length > 0) {
        await applyBatchEdits(res.updates, res.deletions, `Upgrade → fmt ${plan.target.packFormat}`);
      }
      if (Object.keys(res.projectPatch).length > 0) {
        await updateActiveProject(res.projectPatch);
      }
      setMigrationIssues(res.manualReviewIssues);
      if (res.manualReviewIssues.length > 0) {
        setNavMode('issues');
        pushToast(`Upgrade finished: ${res.summary}. Check Issues & Validation View.`, 'warning');
      } else {
        pushToast(`Upgrade finished: ${res.summary}.`, 'success');
      }
      setActiveModal(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upgrade migration failed.', 'error');
    } finally {
      setRunning(false);
    }
  };

  if (!activeProject || !plan) return null;

  const activeActionCount = plan.actions.filter((a) => enabledRules.has(a.ruleId)).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[740px] max-w-[95vw] max-h-[90vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden">
        {/* Header */}
        <header className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <h2 className="text-xs font-semibold text-[#f4f4f5]">
            Version Upgrader &amp; Porting Assistant
          </h2>
          <ToolButton size="xs" variant="ghost" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto p-4 flex flex-col gap-4">
          {/* Target Version Selector */}
          <div className="p-3 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
              <span className="font-mono-tech text-[10px] uppercase text-[#71717a]">
                Target Minecraft Version
              </span>
              <select
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                className="h-8 px-2 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] text-xs font-mono-tech text-[#f4f4f5]"
              >
                {targetOptions.map((opt, idx) => (
                  <option key={`${opt.versionLabel}-${opt.packFormat}-${idx}`} value={idx}>
                    {opt.versionLabel} (fmt {opt.packFormat})
                  </option>
                ))}
              </select>
            </div>
            <div className="px-3 py-1.5 bg-[#18181b] border border-[#2e2e33] font-mono-tech text-[11px] flex items-center gap-2">
              <span className="text-[#a1a1aa]">fmt {plan.sourceFormat}</span>
              <span className="text-[#d99b38]">→</span>
              <span className="text-[#3ea66b]">fmt {plan.target.packFormat}</span>
            </div>
          </div>

          {/* Pre-Flight Dry-Run Checklist */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] uppercase text-[#a1a1aa]">
                Pre-Flight Dry-Run Migration Report
              </span>
              <span className="font-mono-tech text-[10px] text-[#71717a]">
                {activeActionCount} action{activeActionCount === 1 ? '' : 's'} queued
              </span>
            </div>

            <div className="border border-[#2e2e33] divide-y divide-[#2e2e33] bg-[#121214]">
              {UPGRADE_RULE_META.map((rule) => {
                const count = plan.ruleCounts[rule.id];
                const ruleActions = plan.actions.filter((a) => a.ruleId === rule.id);
                const applicable = plan.target.packFormat >= rule.minFormat;
                const isExpanded = expandedRule === rule.id;
                const checked = enabledRules.has(rule.id);

                return (
                  <div key={rule.id} className={!applicable ? 'opacity-45' : ''}>
                    <div className="px-3 py-2.5 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked && count > 0}
                        disabled={!applicable || count === 0}
                        onChange={() => toggleRule(rule.id)}
                        className="mt-0.5 accent-[var(--accent)] cursor-pointer disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#f4f4f5]">{rule.title}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono-tech text-[10px] px-1.5 py-px border ${
                                count > 0
                                  ? 'border-[#d99b38]/60 text-[#d99b38]'
                                  : 'border-[#2e2e33] text-[#71717a]'
                              }`}
                            >
                              {count} {count === 1 ? 'change' : 'changes'}
                            </span>
                            {count > 0 && (
                              <button
                                type="button"
                                onClick={() => setExpandedRule(isExpanded ? null : rule.id)}
                                className="font-mono-tech text-[9px] text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
                              >
                                {isExpanded ? 'Hide' : 'Details'}
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-[#71717a] mt-0.5 leading-snug">
                          {rule.description}
                        </p>
                      </div>
                    </div>

                    {isExpanded && ruleActions.length > 0 && (
                      <div className="px-9 pb-2.5 flex flex-col gap-1 max-h-[150px] overflow-auto">
                        {ruleActions.map((a, i) => (
                          <div
                            key={`${a.sourcePath}-${i}`}
                            className="font-mono-tech text-[10px] text-[#a1a1aa] flex items-center justify-between gap-2"
                          >
                            <span className="truncate">{a.sourcePath}</span>
                            <span className="text-[#d99b38] shrink-0">→</span>
                            <span className="truncate text-[#3ea66b]">
                              {a.targetPaths.length > 1
                                ? `${a.targetPaths.length} files`
                                : a.targetPaths[0]}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Unresolvable / Manual Review Panel */}
          {plan.manualReviewIssues.length > 0 && (
            <div className="p-3 bg-[#221d14] border border-[#d99b38]/50 rounded-[2px] flex flex-col gap-1.5">
              <div className="font-mono-tech text-[10px] uppercase text-[#d99b38]">
                Manual Review Required ({plan.manualReviewIssues.length}) — Kept Untouched
              </div>
              <p className="text-[11px] text-[#d4d4d8]">
                These files cannot be safely auto-converted. They will NOT be deleted and will be flagged in the Issues &amp; Validation View.
              </p>
              <div className="max-h-[110px] overflow-auto flex flex-col gap-0.5 mt-1">
                {plan.manualReviewIssues.map((iss) => (
                  <div key={iss.id} className="font-mono-tech text-[10px] text-[#a1a1aa] truncate">
                    • {iss.path}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3 bg-[#121214] border-t border-[#2e2e33]">
          <label className="flex items-center gap-2 text-[11px] text-[#f4f4f5] cursor-pointer">
            <input
              type="checkbox"
              checked={saveBackup}
              onChange={(e) => setSaveBackup(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Save Backup <span className="font-mono-tech text-[#d99b38]">.packitup</span> Before Upgrading
          </label>

          <div className="flex items-center gap-2">
            <ToolButton size="xs" variant="ghost" onClick={() => setActiveModal(null)}>
              Cancel
            </ToolButton>
            <ToolButton
              size="xs"
              variant="primary"
              disabled={running || activeActionCount === 0}
              onClick={() => void handleRunUpgrade()}
            >
              <PixelIcon name="refresh" size={16} />
              {running ? 'Upgrading...' : `Run Upgrade (${activeActionCount})`}
            </ToolButton>
          </div>
        </footer>
      </div>
    </div>
  );
};

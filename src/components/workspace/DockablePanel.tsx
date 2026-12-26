import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { DockPanelId } from '../../core/workspaceLayout';
import { useWorkspaceLayout } from '../../state/WorkspaceLayoutContext';

interface DockablePanelProps {
  id: DockPanelId;
  title: string;
  children: React.ReactNode;
}

/**
 * Registers a dockable panel and portals its live React subtree into the slot
 * rendered by `<DockZoneContainer />` for the panel's current dock zone.
 * Preserves component state and refs across drags, tab-stacking, and floating.
 */
export const DockablePanel: React.FC<DockablePanelProps> = ({ id, title, children }) => {
  const { registerPanel, unregisterPanel, getPortalSlot, slotVersion } = useWorkspaceLayout();

  useEffect(() => {
    registerPanel(id, title);
    return () => unregisterPanel(id);
  }, [id, title, registerPanel, unregisterPanel]);

  // `slotVersion` ensures re-render right after DockZoneContainer registers its DOM ref
  void slotVersion;
  const slot = getPortalSlot(id);
  if (!slot) return null;

  return createPortal(children, slot);
};

import { describe, expect, it } from 'vitest';
import {
  MIN_RIGHT_WIDTH,
  createPresetLayout,
  movePanelToZoneReducer,
  popOutPanelReducer,
  redockPanelReducer,
  sanitizeWorkspaceLayout,
  stackPanelAsTabReducer,
  unstackPanelReducer,
} from '../workspaceLayout';

describe('workspaceLayout reducers & persistence', () => {
  it('builds valid default, wide-canvas, and 3d-focus presets', () => {
    const def = createPresetLayout('default');
    expect(def.panels.explorer.zone).toBe('left');
    expect(def.panels['media-bin'].zone).toBe('left');
    expect(def.panels.explorer.tabGroup).toBe('left-nav');
    expect(def.panels['media-bin'].tabGroup).toBe('left-nav');
    expect(def.activeTabByGroup['left-nav']).toBe('explorer');
    expect(def.panels.color.zone).toBe('right');
    expect(def.panels.layers.zone).toBe('right');
    expect(def.panels.preview3d.zone).toBe('bottom');
    expect(def.rightWidth).toBeGreaterThanOrEqual(MIN_RIGHT_WIDTH);

    const wide = createPresetLayout('wide-canvas');
    expect(wide.panels.color.tabGroup).toBe('right-stack');
    expect(wide.panels.layers.tabGroup).toBe('right-stack');
    expect(wide.panels.preview3d.tabGroup).toBe('right-stack');

    const focus3d = createPresetLayout('3d-focus');
    expect(focus3d.panels.preview3d.zone).toBe('right');
    expect(focus3d.panels.color.zone).toBe('bottom');
  });

  it('moves, tab-stacks, unstacks, pops out, and re-docks panels cleanly', () => {
    let state = createPresetLayout('default');

    // Move color to left dock
    state = movePanelToZoneReducer(state, 'color', 'left', 0);
    expect(state.panels.color.zone).toBe('left');
    expect(state.panels.color.order).toBe(0);
    expect(state.panels.explorer.order).toBe(1);

    // Stack layers onto explorer as tabs
    state = stackPanelAsTabReducer(state, 'layers', 'explorer');
    expect(state.panels.layers.zone).toBe('left');
    expect(state.panels.layers.tabGroup).toBe(state.panels.explorer.tabGroup);
    expect(state.panels.layers.tabGroup).not.toBeNull();

    // Unstack layers back to its lastDockedZone
    state = unstackPanelReducer(state, 'layers');
    expect(state.panels.layers.tabGroup).toBeNull();

    // Pop out preview3d to floating and re-dock back to bottom
    state = popOutPanelReducer(state, 'preview3d');
    expect(state.panels.preview3d.zone).toBe('floating');
    expect(state.panels.preview3d.lastDockedZone).toBe('bottom');
    expect(state.zOrder[state.zOrder.length - 1]).toBe('preview3d');

    state = redockPanelReducer(state, 'preview3d');
    expect(state.panels.preview3d.zone).toBe('bottom');
  });

  it('clamps rightWidth >= 268 on deserialize so Opacity never truncates', () => {
    const sanitized = sanitizeWorkspaceLayout({
      leftWidth: 50,
      rightWidth: 180,
      bottomHeight: 20,
      panels: {
        explorer: { zone: 'invalid-zone', order: 0 },
      },
    });
    expect(sanitized.leftWidth).toBe(220);
    expect(sanitized.rightWidth).toBe(MIN_RIGHT_WIDTH);
    expect(sanitized.bottomHeight).toBe(180);
    expect(sanitized.panels.explorer.zone).toBe('left');
    expect(sanitized.panels.explorer.tabGroup).toBe('left-nav');
    expect(sanitized.panels['media-bin'].zone).toBe('left');
    expect(sanitized.panels['media-bin'].tabGroup).toBe('left-nav');
    expect(sanitized.activeTabByGroup['left-nav']).toBe('explorer');
    expect(sanitized.hiddenPanels).toEqual([]);
    expect(sanitized.panels['related-files'].zone).toBe('right');
    expect(sanitized.panels['item-preview3d'].zone).toBe('right');
    expect(sanitized.panels['model-inspector'].zone).toBe('right');
  });

  it('migrates legacy saved layouts without media-bin and preserves valid hiddenPanels', () => {
    const legacy = sanitizeWorkspaceLayout({
      leftWidth: 280,
      rightWidth: 304,
      bottomHeight: 265,
      panels: {
        explorer: { zone: 'left', order: 0, collapsed: false, tabGroup: null, weight: 1 },
      },
      hiddenPanels: ['media-bin', 'nonexistent-panel'],
    });
    expect(legacy.panels.explorer.tabGroup).toBe('left-nav');
    expect(legacy.panels['media-bin'].tabGroup).toBe('left-nav');
    expect(legacy.activeTabByGroup['left-nav']).toBe('explorer');
    expect(legacy.hiddenPanels).toEqual(['media-bin']);
  });
});

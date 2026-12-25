import { useEffect, useRef } from 'react';
import { useProject } from '../state/ProjectContext';

/**
 * Registers the currently active editor's dirty state and save callback with
 * ProjectContext so file switches, navigation to Home, and window exit
 * prompt the user to save before losing unsaved work.
 */
export function useEditorDirtyGuard(
  path: string,
  isDirty: boolean,
  saveFn: () => Promise<boolean>
): void {
  const { registerActiveEditorGuard } = useProject();
  const saveRef = useRef(saveFn);
  saveRef.current = saveFn;

  useEffect(() => {
    registerActiveEditorGuard({
      path,
      isDirty,
      save: () => saveRef.current(),
    });
  }, [path, isDirty, registerActiveEditorGuard]);

  useEffect(() => {
    return () => {
      registerActiveEditorGuard(null);
    };
  }, [registerActiveEditorGuard]);
}

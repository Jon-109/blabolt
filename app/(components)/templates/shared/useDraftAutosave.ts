import { useCallback, useEffect, useRef } from 'react';

export function useDraftAutosave(saveDraft: () => Promise<unknown>, draftId: string | null, delay: number) {
  const latestSave = useRef(saveDraft);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Input handlers queue a save before React commits the edited form.
  useEffect(() => {
    latestSave.current = saveDraft;
  }, [saveDraft]);

  const cancelSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancelSave, [cancelSave, draftId]);

  const queueSave = useCallback(() => {
    cancelSave();
    timer.current = setTimeout(() => {
      timer.current = null;
      void latestSave.current();
    }, delay);
  }, [cancelSave, delay]);

  return { queueSave, cancelSave };
}

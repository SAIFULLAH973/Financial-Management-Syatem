import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface UnsavedChangesContextValue {
  hasUnsavedChanges: boolean;
  setFormDirty: (formKey: string, isDirty: boolean) => void;
}

const UnsavedChangesContext = createContext<UnsavedChangesContextValue>({
  hasUnsavedChanges: false,
  setFormDirty: () => {},
});

export const UnsavedChangesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const dirtyMapRef = useRef<Set<string>>(new Set());
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const setFormDirty = useCallback((formKey: string, isDirty: boolean) => {
    const prevSize = dirtyMapRef.current.size;
    if (isDirty) {
      dirtyMapRef.current.add(formKey);
    } else {
      dirtyMapRef.current.delete(formKey);
    }
    const nextSize = dirtyMapRef.current.size;
    if ((prevSize > 0) !== (nextSize > 0)) {
      setHasUnsavedChanges(nextSize > 0);
    }
  }, []);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  return (
    <UnsavedChangesContext.Provider value={{ hasUnsavedChanges, setFormDirty }}>
      {children}
    </UnsavedChangesContext.Provider>
  );
};

export function useReportUnsavedChanges(formKey: string, isDirty: boolean): void {
  const { setFormDirty } = useContext(UnsavedChangesContext);
  useEffect(() => {
    setFormDirty(formKey, isDirty);
    return () => {
      setFormDirty(formKey, false);
    };
  }, [formKey, isDirty, setFormDirty]);
}

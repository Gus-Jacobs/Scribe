import React, { useCallback, useEffect, useState } from 'react';
import ReactDOM from 'react-dom';

// --- Toast notifications -------------------------------------------------
export type ToastType = 'info' | 'success' | 'error';
interface ToastAction { label: string; onClick: () => void; }
interface ToastItem { id: number; message: string; type: ToastType; action?: ToastAction; duration: number; }

const toastListeners = new Set<(t: ToastItem) => void>();
let toastSeq = 0;
export const toast = (message: string, opts: { type?: ToastType; action?: ToastAction; duration?: number } = {}): void => {
    const item: ToastItem = {
        id: ++toastSeq,
        message,
        type: opts.type ?? 'info',
        action: opts.action,
        duration: opts.duration ?? 4000,
    };
    toastListeners.forEach(listener => listener(item));
};

const TOAST_STYLES: Record<ToastType, string> = {
    info: 'bg-gray-900 border-gray-700',
    success: 'bg-emerald-600 border-emerald-500',
    error: 'bg-red-600 border-red-500',
};

export const Toaster = () => {
    const [items, setItems] = useState<ToastItem[]>([]);
    const dismiss = useCallback((id: number) => setItems(prev => prev.filter(i => i.id !== id)), []);
    useEffect(() => {
        const add = (t: ToastItem) => {
            setItems(prev => [...prev, t]);
            if (t.duration > 0) window.setTimeout(() => dismiss(t.id), t.duration);
        };
        toastListeners.add(add);
        return () => { toastListeners.delete(add); };
    }, [dismiss]);

    return ReactDOM.createPortal(
        <div className="fixed bottom-5 right-5 z-[70] flex flex-col items-end space-y-2 print:hidden">
            {items.map(t => (
                <div
                    key={t.id}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-2xl border text-white text-sm max-w-sm animate-[fadeIn_120ms_ease-out] ${TOAST_STYLES[t.type]}`}
                >
                    <span className="flex-1">{t.message}</span>
                    {t.action && (
                        <button
                            onClick={() => { t.action!.onClick(); dismiss(t.id); }}
                            className="px-2 py-1 rounded bg-white/20 hover:bg-white/30 font-medium whitespace-nowrap"
                        >
                            {t.action.label}
                        </button>
                    )}
                    <button onClick={() => dismiss(t.id)} className="text-white/70 hover:text-white" aria-label="Dismiss">✕</button>
                </div>
            ))}
        </div>,
        document.body
    );
};

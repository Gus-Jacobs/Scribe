import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';

const SIZES = { md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' } as const;

/** A dialog. Escape or a click on the backdrop closes it. */
const Modal = ({
  children,
  onClose,
  size = 'md',
  title,
  labelledBy,
}: {
  children: React.ReactNode;
  onClose: () => void;
  size?: keyof typeof SIZES;
  title?: string;
  labelledBy?: string;
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    // Remember and restore focus (usually the editor) when the dialog closes.
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey);
      try {
        previous?.focus?.({ preventScroll: true });
      } catch {
        /* element gone */
      }
    };
  }, []);

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 bg-black/50 z-50 flex justify-center items-center p-4 animate-[fadeIn_120ms_ease-out]"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-labelledby={labelledBy}
        className={`relative bg-white dark:bg-gray-800 p-6 rounded-xl shadow-2xl w-full ${SIZES[size]} text-gray-900 dark:text-gray-100 max-h-[88vh] overflow-y-auto`}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          title="Close (Esc)"
          className="absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 dark:hover:text-gray-200"
        >
          ✕
        </button>
        {title && <h2 className="text-lg font-bold mb-3 pr-8">{title}</h2>}
        {children}
      </div>
    </div>,
    document.body
  );
};

export default Modal;

/** Shared form styles. */
export const inputClass =
  'w-full p-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500';
export const primaryButton =
  'px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium';
export const secondaryButton =
  'px-4 py-2 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600';

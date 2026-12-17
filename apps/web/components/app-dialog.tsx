'use client';

import { useEffect, useRef, useId, type ReactNode } from 'react';

type AppDialogProps = {
  open: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children?: ReactNode;
};

export function AppDialog({
  open,
  eyebrow = 'FEEDBACKTRACE',
  title,
  description,
  tone = 'default',
  confirmLabel,
  cancelLabel,
  busy = false,
  confirmDisabled = false,
  onClose,
  onConfirm,
  children,
}: AppDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    closeButtonRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open, busy]);

  if (!open) return null;

  return (
    <div
      className="app-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className={`app-dialog app-dialog-${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="app-dialog-heading">
          <span className="app-dialog-symbol" aria-hidden="true">
            {tone === 'danger' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" />
              </svg>
            )}
          </span>
          <div className="app-dialog-heading-copy">
            <p className="app-dialog-eyebrow">{eyebrow}</p>
            <h2 className="app-dialog-title" id={titleId}>{title}</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="app-dialog-close"
            type="button"
            aria-label={cancelLabel}
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {description && <p className="app-dialog-description" id={descriptionId}>{description}</p>}
        {children && <div className="app-dialog-content">{children}</div>}
        <footer className="app-dialog-footer">
          <button type="button" className="app-dialog-cancel" disabled={busy} onClick={onClose}>{cancelLabel}</button>
          <button
            type="button"
            className={tone === 'danger' ? 'danger' : 'primary'}
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
          >
            {busy ? '…' : confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}

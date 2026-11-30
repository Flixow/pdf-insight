import type { ReactNode } from 'react';

export type NoticeTone = 'danger' | 'warn' | 'info';

interface Props {
  tone: NoticeTone;
  role: 'alert' | 'status';
  icon: ReactNode;
  title?: string;
  children: ReactNode;
}

export function Notice({ tone, role, icon, title, children }: Props) {
  return (
    <section className={`notice ${tone}`} role={role}>
      <span className="notice-icon">{icon}</span>
      <div className="notice-body">
        {title !== undefined && (
          <strong className="notice-title">{title}</strong>
        )}
        {children}
      </div>
    </section>
  );
}

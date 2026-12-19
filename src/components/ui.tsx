import { type ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import { flagBase } from './MapView';

export function flagUrl(c: { flag?: string; iso3?: string; id?: string } | null | undefined): string {
  if (!c) return `${flagBase()}xx.svg`;
  if (c.flag) {
    const base = import.meta.env.BASE_URL || './';
    return `${base}${c.flag.replace(/^\.?\//, '')}`;
  }
  const key = (c.iso3 ?? c.id ?? 'xx').toLowerCase();
  return `${flagBase()}${key}.svg`;
}

export function Flag({ country, size = 'md', className = '' }: { country: { flag?: string; iso3?: string; id?: string; name?: string } | null | undefined; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  return (
    <img
      className={`flag flag-${size} ${className}`}
      src={flagUrl(country)}
      alt={country?.name ? `${country.name} flag` : ''}
      loading="lazy"
      onError={(e) => {
        const img = e.currentTarget;
        if (!img.dataset.fallback) {
          img.dataset.fallback = '1';
          img.src = `${flagBase()}xx.svg`;
        }
      }}
    />
  );
}

export function Meter({ value, max = 100, tone = 'accent', label, showValue = true }: { value: number; max?: number; tone?: 'accent' | 'good' | 'warn' | 'bad' | 'teal' | 'blue' | 'purple'; label?: string; showValue?: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="meter-row">
      {label && <span className="meter-label">{label}</span>}
      <div className="meter">
        <div className={`meter-fill tone-${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {showValue && <span className="meter-value">{typeof value === 'number' ? Math.round(value * 10) / 10 : value}</span>}
    </div>
  );
}

export function Stat({ label, value, sub, tone, mono = true }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' | 'warn' | 'accent' | 'teal' | 'blue' | 'purple'; mono?: boolean }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${mono ? 'mono' : ''} ${tone ? `tone-text-${tone}` : ''}`}>{value}</div>
      {sub !== undefined && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Section({ title, subtitle, right, children, className = '' }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`section ${className}`}>
      <header className="section-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {right && <div className="section-right">{right}</div>}
      </header>
      <div className="section-body">{children}</div>
    </section>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent' | 'teal' | 'blue' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Modal({
  title,
  onClose,
  children,
  size = 'md',
  footer,
  dismissable = true,
  kicker,
}: {
  title: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: ReactNode;
  dismissable?: boolean;
  kicker?: ReactNode;
}) {
  useEffect(() => {
    if (!dismissable || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismissable, onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true">
        <header className="modal-head">
          <div>
            {kicker && <div className="modal-kicker">{kicker}</div>}
            <h2>{title}</h2>
          </div>
          {dismissable && onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
  hint,
  accent,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
  hint?: string;
  accent?: string;
}) {
  return (
    <label className="slider-row">
      <span className="slider-head">
        <span>{label}</span>
        <strong style={accent ? { color: accent } : undefined}>
          {step < 1 ? value.toFixed(step < 0.1 ? 2 : 1) : Math.round(value)}
          {suffix}
        </strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={accent ? ({ '--range-accent': accent } as React.CSSProperties) : undefined}
      />
      {hint && <span className="slider-hint">{hint}</span>}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';
import { LIMITS } from '../content/questions';

export function Field({
  label, optional, error, id, ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; optional?: boolean; error?: string; id: string }) {
  return (
    <div className="field" data-invalid={error ? true : undefined}>
      <label htmlFor={id}>
        {label}
        {optional && <small> opcional</small>}
      </label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-erro` : undefined} {...rest} />
      <span className="field__line" />
      {error && (
        <p className="error" id={`${id}-erro`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextArea({
  id, value, onChange, labelledBy, describedBy, label, placeholder, invalid, rows = 3,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  labelledBy?: string;
  describedBy?: string;
  label?: string;
  placeholder?: string;
  invalid?: boolean;
  rows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <div className="field" data-invalid={invalid || undefined}>
      {label && <label htmlFor={id}>{label}</label>}
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        value={value}
        maxLength={LIMITS.text}
        placeholder={placeholder ?? 'Escreva do seu jeito…'}
        aria-labelledby={label ? undefined : labelledBy}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="field__line" />
      {value.length > LIMITS.text * 0.85 && (
        <p className="count">
          {value.length} de {LIMITS.text} caracteres
        </p>
      )}
    </div>
  );
}

export function Choices({
  name, legend, options, value, onChange, hideLegend,
}: {
  name: string;
  legend: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  hideLegend?: boolean;
}) {
  return (
    <fieldset className="choices">
      <legend className={hideLegend ? 'sr-only' : undefined}>{legend}</legend>
      <div className="choices__row">
        {options.map((option) => (
          <label key={option.value} className="choice">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

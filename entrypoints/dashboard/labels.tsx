import { useId, useRef, useState } from 'react';

interface LabelInputProps {
  value: string;
  // The id of a datalist to suggest values from.
  suggestions?: string;
  onSave: (value: string) => void;
  onClose: () => void;
}

// Enter or leaving the field saves, Escape cancels.
export function LabelInput({ value, suggestions, onSave, onClose }: LabelInputProps) {
  const cancelled = useRef(false);
  return (
    <input
      className="list-name-input"
      autoFocus
      defaultValue={value}
      list={suggestions}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancelled.current = true;
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
      onBlur={(event) => {
        if (!cancelled.current) onSave(event.currentTarget.value);
        cancelled.current = false;
        onClose();
      }}
    />
  );
}

interface LabelChipsProps {
  labels: string[];
  // Labels already in use, suggested when adding one.
  inUse: string[];
  // Absent for labels the user cannot change, such as a group-mate's.
  onSave?: (labels: string[]) => void;
}

export function LabelChips({ labels, inUse, onSave }: LabelChipsProps) {
  const [adding, setAdding] = useState(false);
  const suggestions = useId();
  if (!onSave) {
    return (
      <span className="label-chips">
        {labels.map((label) => (
          <span key={label} className="list-tag">
            {label}
          </span>
        ))}
      </span>
    );
  }
  const add = (value: string) => {
    const label = value.trim();
    if (label && !labels.includes(label)) onSave([...labels, label]);
  };

  return (
    <span className="label-chips">
      {labels.map((label) => (
        <span key={label} className="list-tag">
          {label}
          <button
            type="button"
            className="remove-label"
            aria-label={`Remove ${label}`}
            onClick={() => onSave(labels.filter((other) => other !== label))}
          >
            ×
          </button>
        </span>
      ))}
      {adding ? (
        <LabelInput value="" suggestions={suggestions} onSave={add} onClose={() => setAdding(false)} />
      ) : (
        <button type="button" className="list-tag muted" onClick={() => setAdding(true)}>
          + label
        </button>
      )}
      <datalist id={suggestions}>
        {inUse
          .filter((label) => !labels.includes(label))
          .map((label) => (
            <option key={label} value={label} />
          ))}
      </datalist>
    </span>
  );
}

interface LabelPickerProps {
  title: string;
  options: string[];
  picked: ReadonlySet<string>;
  onPick: (picked: ReadonlySet<string>) => void;
}

// Games with any picked label stay; with none picked, every game does.
export function LabelPicker({ title, options, picked, onPick }: LabelPickerProps) {
  const toggle = (label: string) => {
    const next = new Set(picked);
    if (!next.delete(label)) next.add(label);
    onPick(next);
  };

  return (
    <details className="label-picker">
      <summary>
        <span className="muted">{title}</span> {picked.size ? [...picked].join(', ') : 'All'}
      </summary>
      <div className="label-options">
        {[...new Set([...options, ...picked])].map((label) => (
          <label key={label}>
            <input type="checkbox" checked={picked.has(label)} onChange={() => toggle(label)} />
            {label}
          </label>
        ))}
      </div>
    </details>
  );
}

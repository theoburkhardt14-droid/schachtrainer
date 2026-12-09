/** Kippschalter (an/aus) mit Beschriftung. */
export default function Switch({ checked, onChange, label, title }) {
  return (
    <label className="switch" title={title}>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden>
        <span className="switch-thumb" />
      </span>
      {label && <span className="switch-label">{label}</span>}
    </label>
  );
}

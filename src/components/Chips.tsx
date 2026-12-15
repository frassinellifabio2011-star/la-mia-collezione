/** Scelta tra poche voci, a pastiglie */
export const Chips = <T extends string | number>({ list, value, onPick, label }: { list: [T, string][]; value: T | undefined; onPick: (v: T) => void; label: string }) => (
  <div className="buy-where" role="radiogroup" aria-label={label}>
    {list.map(([v, t]) => (
      <button key={v} role="radio" aria-checked={v === value} className={`chip ${v === value ? 'active' : ''}`} onClick={() => onPick(v)}>
        {t}
      </button>
    ))}
  </div>
)

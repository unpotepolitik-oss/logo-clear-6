/**
 * Multi-select color palette used by the recolor module.
 * Stored value is an array of color names (matching the backend keys).
 */
const PALETTE = [
  { value: "noir", label: "Noir", swatch: "#111111" },
  { value: "blanc", label: "Blanc", swatch: "#FFFFFF" },
  { value: "rouge", label: "Rouge", swatch: "#D7263D" },
  { value: "bleu", label: "Bleu", swatch: "#0F4C81" },
  { value: "vert", label: "Vert", swatch: "#2E5E3D" },
  { value: "jaune", label: "Jaune", swatch: "#E8B931" },
  { value: "rose", label: "Rose", swatch: "#E89BAC" },
  { value: "violet", label: "Violet", swatch: "#5A3E85" },
  { value: "marron", label: "Marron", swatch: "#5A3A22" },
  { value: "beige", label: "Beige", swatch: "#C8AD86" },
  { value: "gris", label: "Gris", swatch: "#3F3F3F" },
  { value: "orange", label: "Orange", swatch: "#D6602A" },
];

const MAX_COLORS = 6;

export default function ColorPalette({ values, onChange, disabled }) {
  const toggle = (v) => {
    if (disabled) return;
    const next = values.includes(v)
      ? values.filter((x) => x !== v)
      : values.length < MAX_COLORS
      ? [...values, v]
      : values;
    onChange(next);
  };

  return (
    <fieldset
      className="card-sharp p-6 space-y-4 border-accentblue/30"
      data-testid="color-palette"
      disabled={disabled}
    >
      <legend className="px-2 text-xs uppercase tracking-[0.18em] text-accentblue font-medium">
        Couleurs souhaitées
      </legend>
      <p className="text-xs text-mutedink">
        Sélectionnez jusqu'à {MAX_COLORS} couleurs. Une déclinaison est produite par couleur.
      </p>
      <div className="flex flex-wrap gap-3">
        {PALETTE.map((p) => {
          const active = values.includes(p.value);
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => toggle(p.value)}
              className={`flex items-center gap-2 pl-2 pr-4 py-1.5 rounded-full border text-xs transition-all ${
                active
                  ? "border-anthracite bg-anthracite text-white"
                  : "border-surfaceborder bg-white text-anthracite hover:border-anthracite"
              }`}
              data-testid={`color-${p.value}`}
              data-active={active}
            >
              <span
                className="h-5 w-5 rounded-full ring-1 ring-anthracite/10"
                style={{ background: p.swatch }}
              />
              {p.label}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-mutedink">
        Sélectionnées : {values.length} / {MAX_COLORS}
      </p>
    </fieldset>
  );
}

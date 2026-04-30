/**
 * Options spécifiques au module "Mannequin réaliste".
 * Apparaissent uniquement quand l'utilisateur a sélectionné ce module
 * depuis la page d'accueil. Les choix sont envoyés au backend en
 * multipart/form-data (champs `gender`, `skin_tone`, `environment`).
 */

const GENDER_OPTIONS = [
  { value: "femme", label: "Femme" },
  { value: "homme", label: "Homme" },
];

const SKIN_TONE_OPTIONS = [
  { value: "claire", label: "Claire" },
  { value: "métisse", label: "Métisse" },
  { value: "mate", label: "Mate" },
  { value: "foncée", label: "Foncée" },
];

const ENVIRONMENT_OPTIONS = [
  { value: "studio", label: "Studio" },
  { value: "extérieur", label: "Extérieur" },
  { value: "urbain", label: "Urbain" },
  { value: "minimaliste", label: "Minimaliste" },
];

function ChipGroup({ name, value, onChange, options, testIdPrefix }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-4 py-2 rounded-full text-xs transition-all border ${
              active
                ? "bg-anthracite text-white border-anthracite"
                : "bg-white text-anthracite border-surfaceborder hover:border-anthracite"
            }`}
            data-testid={`${testIdPrefix}-${opt.value}`}
            data-active={active}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function MannequinOptions({ values, onChange, disabled }) {
  const set = (k) => (v) => {
    if (disabled) return;
    onChange({ ...values, [k]: v });
  };

  return (
    <fieldset
      className="card-sharp p-6 space-y-6 border-accentblue/30"
      data-testid="mannequin-options"
      disabled={disabled}
    >
      <legend className="px-2 text-xs uppercase tracking-[0.18em] text-accentblue font-medium">
        Options du mannequin
      </legend>

      <div>
        <p className="text-sm font-medium text-anthracite mb-3">Genre</p>
        <ChipGroup
          name="gender"
          value={values.gender}
          onChange={set("gender")}
          options={GENDER_OPTIONS}
          testIdPrefix="opt-gender"
        />
      </div>

      <div>
        <p className="text-sm font-medium text-anthracite mb-3">Carnation</p>
        <ChipGroup
          name="skin_tone"
          value={values.skin_tone}
          onChange={set("skin_tone")}
          options={SKIN_TONE_OPTIONS}
          testIdPrefix="opt-skin"
        />
      </div>

      <div>
        <p className="text-sm font-medium text-anthracite mb-3">Environnement</p>
        <ChipGroup
          name="environment"
          value={values.environment}
          onChange={set("environment")}
          options={ENVIRONMENT_OPTIONS}
          testIdPrefix="opt-env"
        />
      </div>
    </fieldset>
  );
}

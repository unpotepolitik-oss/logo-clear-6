/**
 * Free-form prompt textarea used by lifestyle and enhancement modules.
 * Shown in addition to the default module prompt — sent to the backend as
 * `custom_prompt` and merged with the prompt server-side.
 */
export default function PromptField({ value, onChange, disabled, placeholder, testId }) {
  return (
    <fieldset
      className="card-sharp p-6 space-y-3 border-accentblue/30"
      data-testid={testId || "custom-prompt"}
      disabled={disabled}
    >
      <legend className="px-2 text-xs uppercase tracking-[0.18em] text-accentblue font-medium">
        Direction artistique (optionnel)
      </legend>
      <p className="text-xs text-mutedink">
        Décrivez l'ambiance ou les détails que vous souhaitez voir apparaître. Vide = direction par défaut du module.
      </p>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        maxLength={400}
        className="w-full rounded-md border border-surfaceborder px-4 py-3 text-sm outline-none focus:border-accentblue transition-colors resize-none"
        data-testid={`${testId || "custom-prompt"}-input`}
      />
      <p className="text-[11px] text-mutedink text-right">{value.length} / 400</p>
    </fieldset>
  );
}

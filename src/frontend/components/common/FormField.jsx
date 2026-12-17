import React, { useId } from "react";
export function FormField({
  label,
  error,
  as: Input = "input",
  id: providedId,
  ...props
}) {
  const generated = useId(),
    id = providedId || generated;
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <Input
        {...props}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id + "-error" : undefined}
      />
      {error && (
        <p className="field-error" id={id + "-error"}>
          {error}
        </p>
      )}
    </div>
  );
}

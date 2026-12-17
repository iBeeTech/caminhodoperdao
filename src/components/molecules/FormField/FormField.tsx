import React, { useId } from "react";
import { ErrorText, Field, Label, RequiredMark } from "./FormField.styles";

type SupportedFieldElement = React.ReactElement<
  React.InputHTMLAttributes<HTMLInputElement> |
  React.SelectHTMLAttributes<HTMLSelectElement> |
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>;

// Um único controle (input/select/textarea) recebe id, aria-* e required.
// Vários filhos (ex.: grupo de radios + texto de ajuda) são renderizados como
// vieram — o próprio grupo cuida dos seus ids.

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  required?: boolean;
  children: SupportedFieldElement | React.ReactNode;
}

const FormField: React.FC<FormFieldProps> = ({ label, htmlFor, error, required = false, children }) => {
  const generatedId = useId();
  const childProps: Record<string, unknown> = React.isValidElement(children)
    ? (children.props as Record<string, unknown>)
    : {};
  const rawId = htmlFor ?? (typeof childProps.id === "string" ? childProps.id : undefined);
  const controlId = rawId ?? generatedId;
  const controlIdString = String(controlId);
  const errorId = error ? `${controlIdString}-error` : undefined;
  // Com vários filhos ninguém recebe o id gerado; o label só aponta para um id
  // que exista de fato (o htmlFor que o chamador passou).
  const labelFor = React.isValidElement(children) ? controlIdString : rawId;

  const enhancedChild = React.isValidElement(children)
    ? (() => {
        const describedBy = [childProps["aria-describedby"], errorId]
          .filter(Boolean)
          .join(" ") || undefined;
        const requiredValue =
          typeof childProps.required === "boolean"
            ? childProps.required
            : required
              ? true
              : undefined;

        return React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
          id: controlIdString,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
          required: requiredValue,
        });
      })()
    : children;

  return (
    <Field>
      <Label htmlFor={labelFor}>
        {label}
        {required && <RequiredMark aria-hidden="true">*</RequiredMark>}
      </Label>
      {enhancedChild}
      {error && (
        <ErrorText id={errorId} role="alert" aria-live="assertive">
          {error}
        </ErrorText>
      )}
    </Field>
  );
};

export default FormField;

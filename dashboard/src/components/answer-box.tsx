import type { Ref } from "react";
import { inputClass } from "@/components/ui";

/** The longest answer the gateway takes. */
const MAX_ANSWER = 4000;

/** Where a person answers what CoderHelm asked. Command or Ctrl with Enter sends the form it is in. */
export function AnswerBox({
  id,
  value,
  onChange,
  label = "Your answer",
  placeholder = "Type your answer",
  disabled,
  errorId,
  invalid,
  boxRef,
  children,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  /** The element that says what is wrong with it, while something is. */
  errorId?: string;
  invalid?: boolean;
  boxRef?: Ref<HTMLTextAreaElement>;
  /** Answers to pick from, between the label and the box. */
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-3">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-fg">
        {label}
      </label>
      {children}
      <textarea
        id={id}
        ref={boxRef}
        rows={3}
        maxLength={MAX_ANSWER}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
        aria-describedby={errorId}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        placeholder={placeholder}
        className={`${inputClass} min-h-20 resize-y`}
      />
    </div>
  );
}

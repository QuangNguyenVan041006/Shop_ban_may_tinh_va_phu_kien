import React from "react";
import { FormField } from "./FormField.jsx";
export function SelectField(props) {
  return <FormField {...props} as="select" />;
}

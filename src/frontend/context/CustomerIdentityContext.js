import { createContext, useContext } from "react";
export const CustomerIdentityContext = createContext(null);
export function useCustomerIdentity() {
  return useContext(CustomerIdentityContext);
}

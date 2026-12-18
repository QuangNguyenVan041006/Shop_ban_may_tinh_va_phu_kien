import { accountContext } from "./account-context.js";
import { authenticationRoutes } from "./authentication.js";
import { addressRoutes } from "./addresses.js";
import { customerOrderRoutes } from "./customer-orders.js";
import { adminAccountRoutes } from "./admin-accounts.js";
export function accountRoutes(router, db, sessions) {
  const context = accountContext(db, sessions);
  authenticationRoutes(router, db, sessions, context);
  addressRoutes(router, db, sessions, context);
  customerOrderRoutes(router, db, sessions, context);
  adminAccountRoutes(router, db, sessions, context);
}

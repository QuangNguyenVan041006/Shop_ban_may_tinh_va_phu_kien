import "./styles/admin.css";
import "./styles/experience.css";
import React from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { App } from "./App";
import { StoreProvider } from "./context/StoreContext";
import "./style.css";
import "./styles/base.css";
import "./styles/storefront.css";
import "./styles/responsive.css";
import "./styles/admin-workspace.css";
import "./styles/staff-workspaces.css";
import "./styles/store-header.css";
import "./styles/support-contacts.css";
import "./styles/product-content.css";
import "./styles/quick-categories.css";
import "./styles/floating-support.css";
import "./styles/search-refinements.css";
import "./styles/tet-offer.css";
import "./styles/tet-fonts.css";
import "./styles/home-carousel.css";
import "./styles/product-footer.css";
import "./styles/pc-builder.css";
import "./styles/store-theme.css";
import "./styles/pc-advisor.css";
import "./styles/build-quote.css";
import "./styles/upgrade-advice.css";
import { initializeTheme } from "./services/theme.js";

initializeTheme();

createRoot(document.getElementById("root")).render(
  <HashRouter>
    <StoreProvider>
      <App />
    </StoreProvider>
  </HashRouter>,
);

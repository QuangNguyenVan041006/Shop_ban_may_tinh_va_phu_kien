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
import "./styles/store-banners.css";
import "./styles/store-header.css";

createRoot(document.getElementById("root")).render(
  <HashRouter>
    <StoreProvider>
      <App />
    </StoreProvider>
  </HashRouter>,
);

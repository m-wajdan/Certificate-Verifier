import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/jetbrains-mono";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { isContractConfigured } from "./lib/contract";
import { IssuePage } from "./pages/IssuePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegistryPage } from "./pages/RegistryPage";
import { VerifyPage } from "./pages/VerifyPage";
import { WalletProvider } from "./wallet/WalletProvider";
import "./styles.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 3_000 } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isContractConfigured ? (
      <QueryClientProvider client={queryClient}>
        <WalletProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<VerifyPage />} />
                <Route path="registry" element={<RegistryPage />} />
                <Route path="issue" element={<IssuePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </WalletProvider>
      </QueryClientProvider>
    ) : (
      <main className="app gate">
        <h1>Certificate Verifier</h1>
        <p className="lede">The app doesn't know which contract to use yet.</p>
        <p>
          Deploy the contract (<code>npm run deploy:local</code> or <code>npm run deploy:sepolia</code>), run <code>npm run export:local</code> or{" "}
          <code>npm run export</code>, then restart the frontend.
        </p>
      </main>
    )}
  </StrictMode>,
);

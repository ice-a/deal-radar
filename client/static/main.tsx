import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StaticApp } from "../src/StaticApp";

const root = document.getElementById("root");
if (!root) throw new Error("页面根节点缺失");

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000 } },
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <StaticApp />
    </QueryClientProvider>
  </StrictMode>,
);

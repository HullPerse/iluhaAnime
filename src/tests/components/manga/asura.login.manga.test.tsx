import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type { ReactNode } from "react";

import { AsuraMyAccountPanel } from "@/routes/components/manga/sources/login.sources";
import { AsuraMyAuthPrompt } from "@/routes/components/manga/sources/auth.prompt.sources";
import { mockInvoke } from "@/tests/mocks";

afterEach(() => {
  cleanup();
  mockInvoke.mockReset();
});

function renderWithClient(node: ReactNode) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {node}
    </QueryClientProvider>,
  );
}

it("signs in from the reader prompt and retries the chapter", async () => {
  let signedIn = false;
  const commands: string[] = [];
  mockInvoke.mockImplementation(async (command: string) => {
    commands.push(command);

    if (command === "asurascansmy_check_session") return signedIn;

    if (command === "asurascansmy_webview_login") return "ok";

    if (command === "asurascansmy_finish_webview_login") {
      signedIn = true;

      return "ok";
    }

    return null;
  });
  const retry = vi.fn();
  renderWithClient(<AsuraMyAuthPrompt onRetry={retry} />);

  expect(
    await screen.findByText("Для чтения глав войдите в аккаунт AsuraScans (my)."),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Войти" }));

  await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
  expect(commands).toContain("asurascansmy_webview_login");
  expect(commands).toContain("asurascansmy_finish_webview_login");
});

it("reports a closed login window", async () => {
  mockInvoke.mockImplementation(async (command: string) => {
    if (command === "asurascansmy_check_session") return false;

    if (command === "asurascansmy_webview_login") return "ok";

    if (command === "asurascansmy_finish_webview_login") {
      throw new Error("webview_closed");
    }

    return null;
  });
  renderWithClient(<AsuraMyAuthPrompt onRetry={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Войти" }));
  expect(await screen.findByText("Окно входа закрыто.")).toBeTruthy();
});

it("shows the account status in source settings and signs out", async () => {
  let signedIn = true;
  mockInvoke.mockImplementation(async (command: string) => {
    if (command === "asurascansmy_check_session") return signedIn;

    if (command === "asurascansmy_logout") {
      signedIn = false;

      return null;
    }

    return null;
  });
  renderWithClient(<AsuraMyAccountPanel />);

  expect(await screen.findByText("Вы вошли на AsuraScans (my).")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Выйти" }));
  expect(await screen.findByText("Вход на AsuraScans (my) не выполнен.")).toBeTruthy();
});

// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import Install from "./Install";
test("the private manifest uses credentials and the fallback explains shortcuts", () => {
  expect(readFileSync("index.html", "utf8")).toContain(
    'rel="manifest" crossorigin="use-credentials"',
  );
  render(<Install show />);
  fireEvent.click(
    screen.getByRole("button", { name: "Install LearningGoals" }),
  );
  expect(screen.getByText(/shortcut may/)).toBeTruthy();
  cleanup();
});
test("install uses the browser prompt when available", async () => {
  const prompt = vi.fn();
  window.dispatchEvent(
    Object.assign(new Event("beforeinstallprompt"), {
      prompt,
      userChoice: Promise.resolve({ outcome: "accepted" }),
    }),
  );
  render(<Install show />);
  fireEvent.click(
    screen.getByRole("button", { name: "Install LearningGoals" }),
  );
  await screen.findByText("Running as an installed app.");
  expect(prompt).toHaveBeenCalledOnce();
  cleanup();
});

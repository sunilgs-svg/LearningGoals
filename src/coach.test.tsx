// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { useState } from "react";
import { test, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import Coach from "./Coach";
import { empty, fresh, schema, type Data } from "./model";
test("offline assessment to revision queue needs approval and survives backup", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("offline")));
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const goal = fresh("Goal", "Planets");
  let saved: Data = { ...empty, items: [goal] };
  function Harness() {
    const [data, set] = useState(saved);
    return (
      <Coach
        planner={data}
        data={data}
        now={new Date()}
        save={async (d) => {
          saved = schema.parse(d);
          set(saved);
          return true;
        }}
        create={() => {}}
        go={() => {}}
      />
    );
  }
  try {
    render(<Harness />);
    await screen.findByText(/Ollama unavailable/);
    fireEvent.click(screen.getByText("Quiz"));
    fireEvent.change(screen.getByPlaceholderText(/Paste an excerpt/), {
      target: {
        value:
          "Earth orbits the Sun. Jupiter has many satellites. Venus has a thick atmosphere.",
      },
    });
    fireEvent.click(screen.getByText("Generate quiz"));
    await waitFor(() => expect(screen.getAllByText(/^A ·/).length).toBe(3));
    for (const a of screen.getAllByText(/^A ·/)) fireEvent.click(a);
    fireEvent.click(screen.getByText("Grade quiz"));
    await screen.findByText("Plan revision");
    fireEvent.click(screen.getAllByText("Exclude question from score")[0]);
    await waitFor(() => expect(saved.attempts?.[0].questions).toHaveLength(2));
    fireEvent.click(screen.getByText("Plan revision"));
    fireEvent.click(screen.getByText("Generate revision schedule"));
    const add = await screen.findByText("Add to planner");
    expect(saved.attempts?.length).toBe(1);
    expect(saved.items).toHaveLength(1);
    fireEvent.click(add);
    await screen.findByText(/Three sessions saved/);
    expect(
      schema
        .parse(JSON.parse(JSON.stringify(saved)))
        .items.filter((i) => i.practice === "review"),
    ).toHaveLength(3);
  } finally {
    cleanup();
    vi.unstubAllGlobals();
  }
});

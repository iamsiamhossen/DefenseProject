import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Statement } from "./Statement";

describe("problem statements", () => {
  it("renders Markdown structure and keeps single line breaks", () => {
    const { container } = render(
      <Statement text={"## Input\nThe first line has **n**.\nThe second line has `n` integers.\n\n- one\n- two\n\n| n | answer |\n|---|---|\n| 1 | 2 |"} />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Input" })).toBeTruthy();
    expect(container.querySelector("strong")?.textContent).toBe("n");
    expect(container.querySelector("code")?.textContent).toBe("n");
    expect(container.querySelectorAll("p br")).toHaveLength(1);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["one", "two"]);
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("typesets inline and display math", () => {
    const { container } = render(<Statement text={"Print $a + b$ where $1 \\le a, b \\le 10^9$.\n\n$$\n\\sum_{i=1}^{n} a_i\n$$"} />);

    expect(container.querySelectorAll(".katex")).toHaveLength(3);
    expect(container.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(container.querySelector("annotation")?.textContent).toBe("a + b");
  });

  it("shows invalid math as an error instead of failing", () => {
    const { container } = render(<Statement text={"Broken $\\frac{1}{$ formula"} />);

    expect(container.textContent).toContain("Broken");
    expect(container.textContent).toContain("formula");
  });

  it("does not interpret raw HTML or unsafe links", () => {
    const { container } = render(<Statement text={'<img src=x onerror="alert(1)"> <b>bold</b>\n\n[click](javascript:alert(1))'} />);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("a")?.getAttribute("href") ?? "").not.toContain("javascript");
  });
});

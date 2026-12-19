// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { canFormat, clangStyle, createCodeFormatter, findUnbalancedLine, loadFailedMessage, ruffOptions, syntaxErrorMessage, type FormatterLoaders } from "./codeFormatter";

const realLoaders: FormatterLoaders = {
  clang: async () => {
    const { format } = await import("@wasm-fmt/clang-format/node");
    return (source, fileName) => format(source, fileName, clangStyle);
  },
  ruff: async () => {
    const { format } = await import("@wasm-fmt/ruff_fmt/node");
    return (source, fileName) => format(source, fileName, ruffOptions);
  },
};

const formatCode = createCodeFormatter(realLoaders);

describe("code formatter", () => {
  it("formats C++ with four-space indentation and keeps the include order", async () => {
    const result = await formatCode("cpp", "#include <vector>\n#include <bits/stdc++.h>\nusing namespace std;\nint main(){int n;cin>>n;for(int i=0;i<n;i++){cout<<i<<\"\\n\";}return 0;}\n");
    expect(result).toEqual({
      ok: true,
      code: [
        "#include <vector>",
        "#include <bits/stdc++.h>",
        "using namespace std;",
        "int main() {",
        "    int n;",
        "    cin >> n;",
        "    for (int i = 0; i < n; i++) {",
        '        cout << i << "\\n";',
        "    }",
        "    return 0;",
        "}",
        "",
      ].join("\n"),
    });
  });

  it("formats C and Java", async () => {
    expect(await formatCode("c", "int main(){printf(\"%d\",1);return 0;}\n")).toEqual({ ok: true, code: 'int main() {\n    printf("%d", 1);\n    return 0;\n}\n' });
    const java = await formatCode("java", "public class Main{public static void main(String[] args){System.out.println(1);}}\n");
    expect(java).toEqual({ ok: true, code: "public class Main {\n    public static void main(String[] args) {\n        System.out.println(1);\n    }\n}\n" });
  });

  it("formats Python", async () => {
    expect(await formatCode("python", "def f( a,b ):\n  return a+b\nprint( f(1,2) )\n")).toEqual({ ok: true, code: "def f(a, b):\n    return a + b\n\n\nprint(f(1, 2))\n" });
  });

  it("leaves Python with a syntax error unchanged", async () => {
    expect(await formatCode("python", "def f(:\n    return 1\n")).toEqual({ ok: false, message: syntaxErrorMessage });
  });

  it("leaves C-family code with unbalanced brackets unchanged and names the line", async () => {
    const clang = vi.fn(realLoaders.clang);
    const format = createCodeFormatter({ clang, ruff: realLoaders.ruff });
    expect(await format("cpp", "int main() {\n    if (x) {\n        y();\n}\n")).toEqual({ ok: false, message: "Fix the syntax error near line 1, then format." });
    expect(await format("java", "class Main {\n    void f() { g(); ) }\n}\n")).toEqual({ ok: false, message: "Fix the syntax error near line 2, then format." });
    expect(clang).not.toHaveBeenCalled();
  });

  it("only offers formatting for C, C++, Java and Python", async () => {
    expect(["c", "cpp", "java", "python"].every(canFormat)).toBe(true);
    expect(canFormat("plaintext")).toBe(false);
    expect(await formatCode("plaintext", "x")).toEqual({ ok: false, message: "Formatting isn't available for this language." });
  });

  it("loads each formatter once, and tries again after a failed load", async () => {
    const clang = vi.fn<FormatterLoaders["clang"]>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue((source) => source.trim());
    const ruff = vi.fn<FormatterLoaders["ruff"]>();
    const format = createCodeFormatter({ clang, ruff });

    expect(await format("c", " int x; ")).toEqual({ ok: false, message: loadFailedMessage });
    expect(await format("c", " int x; ")).toEqual({ ok: true, code: "int x;" });
    expect(await format("cpp", " int y; ")).toEqual({ ok: true, code: "int y;" });
    expect(clang).toHaveBeenCalledTimes(2);
    expect(ruff).not.toHaveBeenCalled();
  });
});

describe("bracket check", () => {
  it("ignores brackets in strings, characters and comments", () => {
    const code = [
      'printf("{(");',
      "char c = '}';",
      "char q = '\\'';",
      "// unclosed ( in a comment",
      "/* and ] here",
      "   across lines */",
      'puts("escaped \\" quote {");',
    ].join("\n");
    expect(findUnbalancedLine(code, "c")).toBeNull();
  });

  it("handles C++ digit separators and raw strings", () => {
    expect(findUnbalancedLine("long long n = 1'000'000;\nauto s = R\"x(a ) \" ( b)x\";\nint main() {}\n", "cpp")).toBeNull();
  });

  it("handles Java text blocks", () => {
    expect(findUnbalancedLine('String s = """\n  { not code\n  """;\nclass A {}\n', "java")).toBeNull();
  });

  it("finds unclosed strings, comments and brackets", () => {
    expect(findUnbalancedLine('int a;\nputs("oops);\n', "c")).toBe(2);
    expect(findUnbalancedLine("int a;\n/* never closed\nint b;\n", "c")).toBe(2);
    expect(findUnbalancedLine("int main() {\n    return 0;\n", "cpp")).toBe(1);
    expect(findUnbalancedLine("int main() {\n    f(1]);\n}\n", "cpp")).toBe(2);
  });
});

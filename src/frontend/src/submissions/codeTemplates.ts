interface CodeTemplate {
  fileName: string;
  code: string;
}

const indent = "    ";

const templates: Record<string, CodeTemplate> = {
  c: {
    fileName: "main.c",
    code: `#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
${indent}
    return 0;
}
`,
  },
  cpp17: {
    fileName: "main.cpp",
    code: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

${indent}
    return 0;
}
`,
  },
  java: {
    fileName: "Main.java",
    code: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        PrintWriter out = new PrintWriter(new BufferedWriter(new OutputStreamWriter(System.out)));

${indent}${indent}
        out.flush();
    }
}
`,
  },
  python3: {
    fileName: "main.py",
    code: `import sys

input = sys.stdin.readline


def main():
    pass


if __name__ == "__main__":
    main()
`,
  },
};

export function starterCode(language: string): string {
  return templates[language]?.code ?? "";
}

export function sourceFileName(language: string): string {
  return templates[language]?.fileName ?? "solution.txt";
}

export function isStarterCode(sourceCode: string): boolean {
  return Object.values(templates).some((template) => template.code.trim() === sourceCode.trim());
}

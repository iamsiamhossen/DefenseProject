import { describe, expect, it } from "vitest";
import { composeStatement, parseStatement } from "./statementSections";
import { classifyTestFile, expandFiles, pairInOrder, pairTestFiles, type NamedBlob } from "./testFiles";
import { readZip, ZipError } from "./zipReader";

const file = (name: string, text = "x"): NamedBlob => ({ name, blob: new Blob([text]) });

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Response(data as Uint8Array<ArrayBuffer>).body!.pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function makeZip(entries: { name: string; text: string; store?: boolean; listedSize?: number }[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const raw = encoder.encode(entry.text);
    const data = entry.store ? raw : await deflate(raw);
    const method = entry.store ? 0 : 8;
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, entry.listedSize ?? raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, end] as BlobPart[]);
}

describe("statement sections", () => {
  it("composes the sections in a fixed order and skips empty ones", () => {
    expect(composeStatement({ legend: " Story. ", input: "One line.", output: "", constraints: "- $n \\le 5$", note: "" })).toBe(
      "Story.\n\n## Input\nOne line.\n\n## Constraints\n- $n \\le 5$",
    );
  });

  it("reads statements back into sections, accepting common heading spellings", () => {
    expect(parseStatement("Story.\n\n## Input format\nA.\n\n## Output Format\nB.\n\n## Notes\nC.")).toEqual({
      legend: "Story.",
      input: "A.",
      output: "B.",
      constraints: "",
      note: "C.",
    });
  });

  it("keeps a statement without known headings in the legend and round-trips composed text", () => {
    expect(parseStatement("Just a story.\n\n## Example\nText.").legend).toBe("Just a story.\n\n## Example\nText.");
    const text = "Story.\n\n## Input\nA.\n\n## Output\nB.\n\n## Constraints\n- C\n\n## Note\nD.";
    expect(composeStatement(parseStatement(text))).toBe(text);
  });
});

describe("test file pairing", () => {
  it.each([
    ["01.in", "01.out"],
    ["1.in", "1.ans"],
    ["input/input00.txt", "output/output00.txt"],
    ["tests/input00.txt", "tests/output00.txt"],
    ["1_in.txt", "1_out.txt"],
    ["test1-input.txt", "test1-output.txt"],
    ["in1.txt", "out1.txt"],
    ["3.in.txt", "3.out.txt"],
    ["01", "01.a"],
    ["case 7 input.txt", "case 7 expected.txt"],
  ])("pairs %s with %s", (input, output) => {
    const { pairs, unmatched } = pairTestFiles([file(output), file(input)]);
    expect(pairs.map((pair) => [pair.input.name, pair.output.name])).toEqual([[input, output]]);
    expect(unmatched).toEqual([]);
  });

  it("orders tests naturally and reports files it can't use", () => {
    const { pairs, unmatched } = pairTestFiles([file("10.in"), file("2.out"), file("2.in"), file("10.out"), file("1.in"), file("1.out"), file("3.in"), file("readme.md"), file("sol.cpp")]);
    expect(pairs.map((pair) => pair.input.name)).toEqual(["1.in", "2.in", "10.in"]);
    expect(unmatched.map((f) => f.name).sort()).toEqual(["3.in", "readme.md", "sol.cpp"]);
  });

  it("classifies roles from extensions, name words and folders", () => {
    expect(classifyTestFile("data/inputs/05.txt")).toEqual({ key: "05", role: "input" });
    expect(classifyTestFile("data/answers/05.txt")).toEqual({ key: "05", role: "output" });
    expect(classifyTestFile("notes.md")).toBeNull();
  });

  it("pairs separately chosen inputs and outputs in sorted order", () => {
    const { pairs, unmatched } = pairInOrder([file("b.txt"), file("a10.txt"), file("a2.txt")], [file("r2.txt"), file("r1.txt")]);
    expect(pairs.map((pair) => [pair.input.name, pair.output.name])).toEqual([
      ["a2.txt", "r1.txt"],
      ["a10.txt", "r2.txt"],
    ]);
    expect(unmatched.map((f) => f.name)).toEqual(["b.txt"]);
  });
});

describe("zip reader", () => {
  it("unpacks stored and deflated entries, skipping folders and system files", async () => {
    const zip = await makeZip([
      { name: "tests/", text: "", store: true },
      { name: "tests/1.in", text: "1 2\n" },
      { name: "tests/1.out", text: "3\n", store: true },
      { name: "__MACOSX/tests/._1.in", text: "junk" },
      { name: "tests/.DS_Store", text: "junk", store: true },
    ]);

    const entries = await readZip(zip);
    expect(entries.map((entry) => entry.name)).toEqual(["tests/1.in", "tests/1.out"]);
    expect(await entries[0]!.blob.text()).toBe("1 2\n");
    expect(await entries[1]!.blob.text()).toBe("3\n");
  });

  it("expands a chosen ZIP next to loose files and pairs everything", async () => {
    const zip = await makeZip([
      { name: "input/input00.txt", text: "5\n" },
      { name: "output/output00.txt", text: "25\n" },
    ]);
    const expanded = await expandFiles([new File([zip], "tests.zip", { type: "application/zip" }), new File(["7\n"], "01.in"), new File(["49\n"], "01.out")]);
    expect(pairTestFiles(expanded).pairs.map((pair) => [pair.input.name, pair.output.name])).toEqual([
      ["input/input00.txt", "output/output00.txt"],
      ["01.in", "01.out"],
    ]);
  });

  it("rejects files that aren't ZIP archives", async () => {
    await expect(readZip(new Blob(["not a zip"]))).rejects.toBeInstanceOf(ZipError);
  });

  it.each([
    ["deflated entry that unpacks past its listed size", { name: "bomb.in", text: "0".repeat(1_000_000), listedSize: 16 }],
    ["deflated entry that unpacks short of its listed size", { name: "short.in", text: "1 2\n", listedSize: 4_096 }],
    ["stored entry whose data doesn't match its listed size", { name: "stored.in", text: "1 2\n", store: true, listedSize: 1 }],
  ])("rejects a %s", async (_case, entry) => {
    const failure = readZip(await makeZip([entry]));
    await expect(failure).rejects.toBeInstanceOf(ZipError);
    await expect(failure).rejects.toThrow(`"${entry.name}" doesn't unpack to the size the ZIP lists.`);
  });
});

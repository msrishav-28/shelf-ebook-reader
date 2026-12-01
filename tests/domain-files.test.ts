import { describe, expect, it } from "bun:test";
import {
  kindFromFile,
  mimeForKind,
  titleFromFileName,
  sortTitleFromTitle,
  naturalCompare,
  formatKindLabel,
} from "@/domain/files";

describe("Domain: files and formats", () => {
  it("detects PDF kind correctly", () => {
    expect(kindFromFile({ name: "book.pdf", type: "" })).toBe("local_pdf");
    expect(kindFromFile({ name: "book", type: "application/pdf" })).toBe("local_pdf");
    expect(kindFromFile({ name: "book.PDF", type: "" })).toBe("local_pdf");
  });

  it("detects EPUB kind correctly", () => {
    expect(kindFromFile({ name: "novel.epub", type: "" })).toBe("local_epub");
    expect(kindFromFile({ name: "novel", type: "application/epub+zip" })).toBe("local_epub");
  });

  it("detects CBZ kind correctly", () => {
    expect(kindFromFile({ name: "comic.cbz", type: "" })).toBe("local_cbz");
    expect(kindFromFile({ name: "comic", type: "application/vnd.comicbook+zip" })).toBe(
      "local_cbz",
    );
    expect(kindFromFile({ name: "comic", type: "application/x-cbz" })).toBe("local_cbz");
  });

  it("returns null for unsupported formats", () => {
    expect(kindFromFile({ name: "unknown.txt", type: "text/plain" })).toBeNull();
    expect(kindFromFile({ name: "archive.zip", type: "application/zip" })).toBeNull();
    expect(kindFromFile({ name: "image.png", type: "image/png" })).toBeNull();
  });

  it("derives clean titles from file names", () => {
    expect(titleFromFileName("My Great Novel.epub")).toBe("My Great Novel");
    expect(titleFromFileName("path/to/my/Book Title.pdf")).toBe("Book Title");
    expect(titleFromFileName("windows\\path\\Comic Issue 01.cbz")).toBe("Comic Issue 01");
    expect(titleFromFileName(".pdf")).toBe("Untitled");
  });

  it("sortTitle is lowercased", () => {
    expect(sortTitleFromTitle("The Great Gatsby")).toBe("the great gatsby");
  });

  it("naturally compares numbered titles", () => {
    const list = ["Chapter 10", "Chapter 1", "Chapter 2"];
    list.sort(naturalCompare);
    expect(list).toEqual(["Chapter 1", "Chapter 2", "Chapter 10"]);
  });

  it("formats human-readable labels", () => {
    expect(formatKindLabel("local_pdf")).toBe("PDF");
    expect(formatKindLabel("local_epub")).toBe("EPUB");
    expect(formatKindLabel("local_cbz")).toBe("CBZ");
    expect(formatKindLabel("local_images")).toBe("Images");
  });

  it("returns appropriate MIME fallback", () => {
    expect(mimeForKind("local_pdf", "")).toBe("application/pdf");
    expect(mimeForKind("local_epub", "")).toBe("application/epub+zip");
    expect(mimeForKind("local_cbz", "")).toBe("application/vnd.comicbook+zip");
    expect(mimeForKind("local_images", "")).toBe("application/octet-stream");
  });
});

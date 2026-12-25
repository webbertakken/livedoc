// objects.md "Pictures", images.md "What a stored picture holds": a photo's own bytes go into a file with its picture
// alone, whichever door they came in by.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PDF } from "@libpdf/core";
import { phonePhoto, png, toldBy } from "@livedoc/api-schema/testing-photos";
import { describe, expect, it } from "vitest";
import { embedPicture, pictureBytesForFile } from "./embed-picture";

/** The engine's own sources that name one of the writers' ways to take a picture's bytes. */
const takingBytesBy = (ways: RegExp): string[] =>
  readdirSync(import.meta.dirname)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .filter((name) => ways.test(readFileSync(join(import.meta.dirname, name), "utf8")));

describe("a picture put into a file", () => {
  it("holds a photo’s picture and nothing of where and with what it was taken", async () => {
    const photo = phonePhoto();
    expect(toldBy(photo)).not.toEqual([]);
    const pdf = PDF.create();
    const image = embedPicture(pdf, "jpeg", photo);
    pdf.addPage().drawImage(image, { x: 0, y: 0, width: 80, height: 80 });
    const file = await pdf.save();
    expect(new TextDecoder("latin1").decode(file)).toContain("/DCTDecode");
    expect(toldBy(file)).toEqual([]);
  });

  it("is the bytes it came in where they are a PNG, or hold no picture that can be read", () => {
    const cut = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0);
    expect(pictureBytesForFile("png", png())).toEqual(png());
    expect(pictureBytesForFile("jpeg", cut)).toBe(cut);
  });

  it("goes in by the one way that strips it, whatever draws it", () => {
    expect(takingBytesBy(/\.embed(Jpeg|Png|Image)\(/)).toEqual(["embed-picture.ts"]);
    expect(takingBytesBy(/EPDFImageObj_Set(Jpeg|Png)/)).toEqual(["object-pictures.ts"]);
  });
});

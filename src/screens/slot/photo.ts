/**
 * A photo made ready to send: drawn again at a size a screen needs, as a JPEG. That shrinks it before it uses anybody's
 * data, leaves behind where and with what it was taken, and turns an iPhone's HEIC into a picture every shop can open,
 * wherever the browser itself can read one.
 */
export const MOST_PHOTOS = 4;
export const MOST_BYTES = 10_485_760;
const EDGE = 2000;

export type PhotoProblem = "big" | "kind";
export class PhotoError extends Error {
  readonly problem: PhotoProblem;
  constructor(problem: PhotoProblem) {
    super(`the photo is not taken: ${problem}`);
    this.problem = problem;
  }
}
/** What is asked of the browser's file chooser. */
export const ACCEPT = "image/jpeg,image/png,image/heic,image/heif,image/webp";

export interface Drawn {
  width: number;
  height: number;
  source: CanvasImageSource;
  done: () => void;
}
async function decode(file: Blob): Promise<Drawn> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { width: bitmap.width, height: bitmap.height, source: bitmap, done: () => bitmap.close() };
  } catch {
    // Some browsers read a HEIC only as a picture on the page.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight, source: img, done: () => URL.revokeObjectURL(url) };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
}
function draw({ source }: Drawn, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) return Promise.resolve(null);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
}
export const fitted = (width: number, height: number, edge = EDGE): [number, number] => {
  const scale = Math.min(1, edge / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
};

/** The photo as it is sent, or a `PhotoError` that says why it is not. */
export async function readied(file: Blob, tools: { decode: typeof decode; draw: typeof draw } = { decode, draw }): Promise<Blob> {
  let drawn: Drawn;
  try {
    drawn = await tools.decode(file);
  } catch {
    throw new PhotoError("kind");
  }
  try {
    if (drawn.width < 1 || drawn.height < 1) throw new PhotoError("kind");
    const small = await tools.draw(drawn, ...fitted(drawn.width, drawn.height)).catch(() => null);
    if (small !== null) {
      if (small.size > MOST_BYTES) throw new PhotoError("big");
      return small;
    }
    // Drawn again nowhere (too large for this phone's memory): as it is, when Adminium takes it so.
    if (file.size > MOST_BYTES) throw new PhotoError("big");
    if (file.type === "image/jpeg" || file.type === "image/png") return file;
    throw new PhotoError("kind");
  } finally {
    drawn.done();
  }
}
/** The name it is sent under: never the phone's own, which can say when and where. */
export const nameOf = (n: number, blob: Blob): string => `photo-${String(n)}.${blob.type === "image/png" ? "png" : "jpg"}`;

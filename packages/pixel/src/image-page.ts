import {
  IDENTITY,
  RecordingContext,
  Renderer,
  Scene,
  deserializeDocument,
  replayDocument,
  serializeDocument,
} from "canvas-ir";

const width = 1920;

const height = 1080;

function surface() {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("No 2D canvas");
  }
  return ctx;
}

type Draw = (ctx: CanvasRenderingContext2D | RecordingContext) => void;

function compare(image: HTMLImageElement, draw: Draw) {
  const direct = surface();
  draw(direct);
  const recorder = new RecordingContext();
  draw(recorder);
  const doc = deserializeDocument(serializeDocument(recorder.getDocument()));
  const replayed = surface();
  replayDocument(replayed, doc, { images: () => image });
  const expected = direct.getImageData(0, 0, width, height).data;
  const actual = replayed.getImageData(0, 0, width, height).data;
  if (!expected.some((value) => value > 0)) {
    throw new Error("Empty reference image");
  }
  return expected.every((value, index) => value === actual[index]);
}

// At this size the renderer builds a reduced copy. The white mark in the
// bottom right must survive even when that copy is an OffscreenCanvas.
function checkThumbnail(image: HTMLImageElement) {
  const recorder = new RecordingContext();
  recorder.drawImage(image, 0, 0, 96, 54);
  const ctx = surface();
  const renderer = new Renderer(new Scene(recorder.getDocument()), ctx, { images: () => image });
  renderer.setView(IDENTITY, width, height);
  renderer.render();
  renderer.dispose();
  return ctx.getImageData(92, 50, 1, 1).data.every((value) => value > 240);
}

async function checkImages() {
  const image = new Image();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540">
    <rect width="960" height="540" fill="navy"/>
    <rect width="70" height="70" fill="red"/>
    <rect x="890" width="70" height="70" fill="yellow"/>
    <rect y="470" width="70" height="70" fill="lime"/>
    <rect x="890" y="470" width="70" height="70" fill="white"/>
  </svg>`;
  image.src = "data:image/svg+xml," + encodeURIComponent(svg);
  await image.decode();
  return {
    thumbnail: checkThumbnail(image),
    natural: compare(image, (ctx) => {
      ctx.drawImage(image, 0, 0);
    }),
    scaled: compare(image, (ctx) => {
      ctx.drawImage(image, 0, 0, width, height);
    }),
    crop: compare(image, (ctx) => {
      ctx.drawImage(image, 24, 35, 97, 54, 0, 0, width, height);
    }),
    explicit: compare(image, (ctx) => {
      ctx.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight, 0, 0, width, height);
    }),
  };
}

declare global {
  interface Window {
    checkImages: typeof checkImages;
  }
}

window.checkImages = checkImages;

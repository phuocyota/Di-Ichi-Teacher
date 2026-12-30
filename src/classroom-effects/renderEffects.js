export function drawCover(context, source, width, height) {
  const inputWidth = source.videoWidth || source.naturalWidth || source.width;
  const inputHeight = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.max(width / inputWidth, height / inputHeight);
  const w = inputWidth * scale;
  const h = inputHeight * scale;
  context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
}

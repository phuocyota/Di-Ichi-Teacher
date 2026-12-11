const lipsOuter = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const lipsInner = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

export function drawCover(context, source, width, height) {
  const inputWidth = source.videoWidth || source.naturalWidth || source.width;
  const inputHeight = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.max(width / inputWidth, height / inputHeight);
  const w = inputWidth * scale;
  const h = inputHeight * scale;
  context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
}

function facePath(context, points, indices, w, h) {
  indices.forEach((index, position) => {
    const { x, y } = points[index];
    if (position === 0) context.moveTo(x * w, y * h);
    else context.lineTo(x * w, y * h);
  });
  context.closePath();
}

export function renderFace(context, video, points, makeup, sticker, image, w, h) {
  const faceWidth = Math.hypot((points[454].x - points[234].x) * w, (points[454].y - points[234].y) * h);
  if (makeup) {
    const strength = makeup / 100;
    const highlight = (point, width, height, color, alpha) => {
      const x = point.x * w, y = point.y * h;
      context.save();
      context.translate(x, y);
      context.scale(width, height);
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, 'transparent');
      context.fillStyle = gradient;
      context.globalAlpha = alpha;
      context.fillRect(-1, -1, 2, 2);
      context.restore();
    };
    const chin = points[152], forehead = points[10], nose = points[1];
    context.save();
    context.beginPath();
    context.ellipse(nose.x * w, (chin.y + forehead.y) * h / 2,
      Math.max(1, faceWidth * 0.42), Math.max(1, Math.abs(chin.y - forehead.y) * h * 0.44), 0, 0, Math.PI * 2);
    context.clip();
    context.globalAlpha = 0.38 * strength;
    context.filter = 'blur(2px)';
    context.drawImage(video, 0, 0, w, h);
    context.restore();
    for (const index of [50, 280]) highlight(points[index], faceWidth * 0.19, faceWidth * 0.12, '#f0668e', strength * 0.36);
    context.save();
    context.globalAlpha = strength * 0.38;
    context.fillStyle = '#c85276';
    context.beginPath();
    facePath(context, points, lipsOuter, w, h);
    facePath(context, points, lipsInner, w, h);
    context.fill('evenodd');
    context.restore();
  }

  if (sticker && image) {
    const position = points[sticker.anchor];
    const width = faceWidth * sticker.width;
    const height = width * image.naturalHeight / image.naturalWidth;
    const angle = Math.atan2((points[263].y - points[33].y) * h, (points[263].x - points[33].x) * w);
    context.save();
    context.translate(position.x * w, position.y * h);
    context.rotate(angle);
    context.drawImage(image, -width / 2, -height / 2 + sticker.offset * faceWidth, width, height);
    context.restore();
  }
}

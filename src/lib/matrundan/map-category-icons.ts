import type { PlaceCategory } from "./types";

export function drawCategoryIcon(category: PlaceCategory, color: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = 56;
  canvas.height = 56;
  const context = canvas.getContext("2d");
  if (!context) return new ImageData(56, 56);

  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 4;
  context.lineCap = "round";
  context.lineJoin = "round";

  const line = (x1: number, y1: number, x2: number, y2: number) => {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  };

  switch (category) {
    case "café":
      context.strokeRect(14, 23, 25, 16);
      context.beginPath();
      context.arc(40, 30, 7, -Math.PI / 2, Math.PI / 2);
      context.stroke();
      line(18, 17, 18, 11);
      line(27, 17, 27, 9);
      line(36, 17, 36, 11);
      line(12, 44, 43, 44);
      break;
    case "bageri":
      context.beginPath();
      context.moveTo(12, 35);
      context.bezierCurveTo(13, 19, 23, 13, 28, 13);
      context.bezierCurveTo(39, 13, 45, 22, 44, 35);
      context.bezierCurveTo(40, 42, 17, 42, 12, 35);
      context.closePath();
      context.stroke();
      line(22, 19, 18, 29);
      line(31, 18, 27, 29);
      line(39, 22, 35, 31);
      break;
    case "snabbmat":
      context.beginPath();
      context.arc(28, 25, 15, Math.PI, 0);
      context.stroke();
      line(12, 27, 44, 27);
      line(14, 34, 42, 34);
      context.beginPath();
      context.arc(28, 34, 14, 0, Math.PI);
      context.stroke();
      break;
    case "pub":
      context.strokeRect(14, 18, 24, 25);
      context.beginPath();
      context.arc(39, 29, 8, -Math.PI / 2, Math.PI / 2);
      context.stroke();
      context.beginPath();
      context.arc(21, 18, 5, Math.PI, 0);
      context.arc(30, 18, 5, Math.PI, 0);
      context.stroke();
      break;
    case "matvagn":
      context.strokeRect(10, 18, 30, 20);
      line(40, 25, 47, 25);
      line(47, 25, 47, 38);
      line(40, 38, 47, 38);
      line(14, 24, 36, 24);
      line(15, 18, 15, 24);
      line(22, 18, 22, 24);
      line(29, 18, 29, 24);
      line(36, 18, 36, 24);
      context.beginPath();
      context.arc(18, 43, 4, 0, Math.PI * 2);
      context.arc(40, 43, 4, 0, Math.PI * 2);
      context.fill();
      break;
    case "restaurang":
    default:
      line(17, 11, 17, 45);
      line(12, 11, 12, 23);
      line(22, 11, 22, 23);
      context.beginPath();
      context.moveTo(12, 23);
      context.quadraticCurveTo(17, 28, 22, 23);
      context.stroke();
      context.beginPath();
      context.moveTo(36, 11);
      context.quadraticCurveTo(45, 19, 38, 29);
      context.lineTo(38, 45);
      context.stroke();
      break;
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
}

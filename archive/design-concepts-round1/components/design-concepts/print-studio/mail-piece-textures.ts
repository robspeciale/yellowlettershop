'use client';

import * as React from 'react';
import * as THREE from 'three';

/**
 * PRINT STUDIO — procedural "printed proof" textures for the 3D mail piece.
 *
 * Rather than shipping static image assets, the front/back faces are drawn
 * onto <canvas> at runtime with the current ink color. Alongside the color
 * map we draw a second, grayscale canvas used as a `bumpMap`: white where
 * ink sits, black elsewhere, fed through a negative bumpScale so the type
 * reads as debossed — pressed into the sheet — under the scene's raking
 * key light, the way real letterpress plates strike paper.
 */

const CANVAS_WIDTH = 1536;
const CANVAS_HEIGHT = 1024;

interface Canvas2D {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function makeCanvas(): Canvas2D {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return { canvas, ctx };
}

/** Draws the recipient-facing front panel: greeting, body rule lines, sig. */
function drawFrontColor(ctx: CanvasRenderingContext2D, paperHex: string, inkHex: string): void {
  ctx.fillStyle = paperHex;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const marginX = 120;
  ctx.fillStyle = inkHex;
  ctx.textBaseline = 'alphabetic';

  ctx.font = '600 96px Georgia, "Times New Roman", serif';
  ctx.fillText('Dear Neighbor,', marginX, 260);

  ctx.font = 'italic 400 44px Georgia, "Times New Roman", serif';
  ctx.globalAlpha = 0.82;
  ctx.fillText('a note about the house on Maple —', marginX, 340);
  ctx.globalAlpha = 1;

  // Body copy rendered as rule lines (illustrative — a real card carries text)
  ctx.strokeStyle = inkHex;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  const lineLengths = [980, 1040, 860, 940, 640];
  lineLengths.forEach((len, i) => {
    const y = 460 + i * 74;
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(marginX + len, y);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  ctx.font = '600 52px Georgia, "Times New Roman", serif';
  ctx.fillText('— Rob, Yellow Letter Shop', marginX, 900);

  // Registration mark, top-right — a print-craft signature detail
  drawCropMark(ctx, CANVAS_WIDTH - 80, 80, inkHex);
}

/** Draws the mailing-facing back panel: indicia box + address block. */
function drawBackColor(ctx: CanvasRenderingContext2D, paperHex: string, inkHex: string): void {
  ctx.fillStyle = paperHex;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Center fold rule
  ctx.strokeStyle = inkHex;
  ctx.globalAlpha = 0.18;
  ctx.setLineDash([10, 14]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH * 0.52, 60);
  ctx.lineTo(CANVAS_WIDTH * 0.52, CANVAS_HEIGHT - 60);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Indicia (postage stamp box), top-right
  const boxX = CANVAS_WIDTH - 340;
  const boxY = 70;
  ctx.strokeStyle = inkHex;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 4;
  ctx.strokeRect(boxX, boxY, 260, 190);
  ctx.font = '600 30px "Courier New", monospace';
  ctx.globalAlpha = 1;
  ctx.fillStyle = inkHex;
  ctx.fillText('FIRST CLASS', boxX + 34, boxY + 90);
  ctx.fillText('U.S. POSTAGE', boxX + 26, boxY + 128);
  ctx.font = '600 24px "Courier New", monospace';
  ctx.fillText('PAID · YLS', boxX + 60, boxY + 164);

  // Address block, lower-right
  const addrX = CANVAS_WIDTH - 700;
  let addrY = 560;
  const addressLines = ['Current Resident', '128 Maple Street', 'Springfield, ST 00000'];
  ctx.font = '600 46px Georgia, serif';
  addressLines.forEach((line) => {
    ctx.fillText(line, addrX, addrY);
    addrY += 66;
  });

  // Return address, upper-left
  ctx.font = '400 30px Georgia, serif';
  ctx.globalAlpha = 0.65;
  ctx.fillText('Yellow Letter Shop', 90, 110);
  ctx.fillText('4400 Print Row Ave', 90, 148);
  ctx.globalAlpha = 1;

  drawCropMark(ctx, 80, CANVAS_HEIGHT - 80, inkHex);
}

function drawCropMark(ctx: CanvasRenderingContext2D, x: number, y: number, inkHex: string): void {
  ctx.strokeStyle = inkHex;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 22, y);
  ctx.lineTo(x + 22, y);
  ctx.moveTo(x, y - 22);
  ctx.lineTo(x, y + 22);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Grayscale height-map twin of a color canvas — reused for the bump map. */
function buildBumpFromDrawing(draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  draw(ctx);
  return canvas;
}

export interface MailPieceTextures {
  front: THREE.CanvasTexture;
  frontBump: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
}

function configureTexture(tex: THREE.CanvasTexture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
}

/**
 * Builds the three canvas textures for the mail piece. Must only ever run
 * client-side (canvas/document access) — callers gate this behind mount.
 */
export function createMailPieceTextures(paperHex: string, inkHex: string): MailPieceTextures {
  const frontCanvas = makeCanvas();
  drawFrontColor(frontCanvas.ctx, paperHex, inkHex);

  const backCanvas = makeCanvas();
  drawBackColor(backCanvas.ctx, paperHex, inkHex);

  const bumpCanvas = buildBumpFromDrawing((ctx) => {
    ctx.font = '600 96px Georgia, "Times New Roman", serif';
    ctx.fillText('Dear Neighbor,', 120, 260);
    ctx.font = 'italic 400 44px Georgia, "Times New Roman", serif';
    ctx.fillText('a note about the house on Maple —', 120, 340);
    ctx.lineWidth = 3;
    [460, 534, 608, 682, 756].forEach((y, i) => {
      const len = [980, 1040, 860, 940, 640][i];
      ctx.beginPath();
      ctx.moveTo(120, y);
      ctx.lineTo(120 + len, y);
      ctx.stroke();
    });
    ctx.font = '600 52px Georgia, "Times New Roman", serif';
    ctx.fillText('— Rob, Yellow Letter Shop', 120, 900);
  });

  const front = new THREE.CanvasTexture(frontCanvas.canvas);
  const back = new THREE.CanvasTexture(backCanvas.canvas);
  const frontBump = new THREE.CanvasTexture(bumpCanvas);
  configureTexture(front);
  configureTexture(back);
  frontBump.needsUpdate = true;

  return { front, frontBump, back };
}

/** React hook wrapper: memoizes + disposes GPU texture memory on change. */
export function useMailPieceTextures(paperHex: string, inkHex: string): MailPieceTextures {
  const textures = React.useMemo(
    () => createMailPieceTextures(paperHex, inkHex),
    [paperHex, inkHex]
  );

  React.useEffect(() => {
    return () => {
      textures.front.dispose();
      textures.frontBump.dispose();
      textures.back.dispose();
    };
  }, [textures]);

  return textures;
}

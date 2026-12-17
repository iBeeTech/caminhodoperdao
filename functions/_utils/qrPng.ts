/// <reference types="@cloudflare/workers-types" />
import { create } from "qrcode/lib/core/qrcode";

/**
 * QR code como PNG, gerado no servidor, para ir DENTRO do e-mail.
 *
 * Por que à mão: os renderizadores do pacote `qrcode` usam canvas (navegador)
 * ou pngjs + zlib do Node, e nenhum dos dois existe no Workers. O núcleo do
 * pacote só calcula a matriz; daqui para frente é um PNG em tons de cinza,
 * comprimido com o `CompressionStream("deflate")` do próprio runtime.
 *
 * Mesmas escolhas do QR da tela (CredencialQr.tsx): correção M e borda de 2
 * módulos, preto no branco. Assim o leitor do credenciamento lê os dois igual.
 */

const MARGIN_MODULES = 2;
const PIXELS_PER_MODULE = 8;

/** Matriz do QR (true = módulo escuro), com a borda já incluída. */
export function qrMatrix(text: string): boolean[][] {
  const { modules } = create(text, { errorCorrectionLevel: "M" });
  const total = modules.size + MARGIN_MODULES * 2;
  const rows: boolean[][] = [];
  for (let y = 0; y < total; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < total; x += 1) {
      const my = y - MARGIN_MODULES;
      const mx = x - MARGIN_MODULES;
      const inside = my >= 0 && mx >= 0 && my < modules.size && mx < modules.size;
      row.push(inside ? Boolean(modules.get(my, mx)) : false);
    }
    rows.push(row);
  }
  return rows;
}

/** PNG do QR. Devolve os bytes do arquivo. */
export async function qrPng(text: string): Promise<Uint8Array> {
  const matrix = qrMatrix(text);
  const side = matrix.length * PIXELS_PER_MODULE;

  // Cada linha do PNG: 1 byte de filtro (0 = nenhum) + 1 byte por pixel (cinza 8 bits).
  const stride = side + 1;
  const raw = new Uint8Array(stride * side);
  for (let y = 0; y < side; y += 1) {
    const row = matrix[Math.floor(y / PIXELS_PER_MODULE)];
    const offset = y * stride;
    raw[offset] = 0;
    for (let x = 0; x < side; x += 1) {
      raw[offset + 1 + x] = row[Math.floor(x / PIXELS_PER_MODULE)] ? 0x00 : 0xff;
    }
  }

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, side);
  view.setUint32(4, side);
  header[8] = 8; // bits por canal
  header[9] = 0; // tons de cinza
  header[10] = 0; // compressão deflate
  header[11] = 0; // filtro padrão
  header[12] = 0; // sem entrelaçamento

  const idat = await deflate(raw);
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

/** Base64 dos bytes, em pedaços para não estourar a pilha com arquivos grandes. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  // "deflate" = formato zlib (cabeçalho + adler32), que é o que o PNG exige no IDAT.
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

let CRC_TABLE: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

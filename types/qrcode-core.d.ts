/**
 * Só o "núcleo" do pacote qrcode (a matriz de módulos), sem renderizadores.
 * O servidor desenha o PNG à mão (functions/_utils/qrPng.ts): os renderizadores
 * do pacote dependem de canvas ou de módulos do Node que o Workers não tem.
 */
declare module "qrcode/lib/core/qrcode" {
  export interface QrModules {
    size: number;
    data: Uint8Array;
    get(row: number, col: number): number | boolean;
  }
  export function create(
    text: string,
    options?: { errorCorrectionLevel?: "L" | "M" | "Q" | "H" }
  ): { modules: QrModules; version: number };
}

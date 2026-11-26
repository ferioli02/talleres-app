// Supabase da el QR como "data:image/svg+xml;utf-8,<svg…>" sin codificar; algunos navegadores lo cortan en el "#".
export function qrComoUrl(qr: string): string {
  const coma = qr.indexOf(',');
  return qr.slice(0, coma + 1) + encodeURIComponent(qr.slice(coma + 1));
}

export function agruparSecreto(secreto: string): string {
  return (secreto.match(/.{1,4}/g) ?? []).join(' ');
}

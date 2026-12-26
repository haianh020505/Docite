export function formatSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb < 1024 ? `${kb} KB` : `${formatMB(bytes / 1024 / 1024)} MB`;
}

export function formatMB(mb: number): string {
  return mb.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

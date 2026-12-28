/** Opens the share sheet, or downloads the file where sharing files is not possible. */
export async function shareFile(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return false; throw e }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a')
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
